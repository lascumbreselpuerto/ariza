-- ============================================================================
-- LO QUE HAY QUE HACER: fotos y audios para el técnico   Safe2door · 17-12-2026
-- ============================================================================
-- DAVID, 17-12-2026: «otra cosa que echo de menos es poder añadir un par de
-- fotos o tres, incluso un vídeo o un audio en las asistencias, nos ayudaría
-- mucho para que el técnico tenga datos gráficos de la reparación, instalación
-- o lo que tenga que hacer en la asistencia asignada.»
--
-- QUÉ EXISTÍA YA, Y POR QUÉ NO VALE
-- Las fotos de las asistencias existen desde el 07-11-2026, pero son las que
-- hace EL TÉCNICO MIENTRAS TRABAJA: lo que me encontré, cómo queda, la pieza
-- sustituida. Son prueba de lo hecho y salen en el parte del cliente.
--
-- Lo que pide David es lo contrario: material que el técnico ve ANTES de ir,
-- puesto por la oficina al crear o asignar la asistencia. No es prueba de nada
-- y NO puede salir en el parte del cliente.
--
-- DOS DECISIONES DE DAVID, 17-12-2026
--   · Lo sube la oficina, al crear o asignar. El técnico lo ve, no lo pone.
--   · Fotos y audio sí; vídeo no. Un minuto de vídeo de móvil son 60-150 MB, y
--     en una nave con mala cobertura el técnico no llega a verlo. Un audio de
--     treinta segundos explicando la avería pesa 1 MB y dice lo mismo.
--
-- QUÉ AÑADE
--   · fotos.etapa admite 'instruccion'  → de qué lado está la foto
--   · fotos.clase       foto | audio
--   · fotos.segundos    cuánto dura el audio, para enseñarlo sin descargarlo
--   · un disparador: las instrucciones solo las pone y las quita la oficina
--
-- POR QUÉ UN DISPARADOR Y NO UNA POLÍTICA
-- La política de la tabla fotos es «todo el equipo, todo», y el técnico la
-- necesita para sus propias fotos. En Postgres las políticas permisivas se
-- suman, así que añadir otra no quita permiso a nadie: para que el técnico vea
-- las instrucciones pero no las toque hace falta un disparador.
--
-- Se puede ejecutar las veces que haga falta.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Las columnas
-- ---------------------------------------------------------------------------
alter table public.fotos add column if not exists clase text;
alter table public.fotos add column if not exists segundos integer;

comment on column public.fotos.clase is
  'foto | audio. Un audio es un fichero más del almacén, pero no se enseña '
  'como miniatura: se escucha. (17-12-2026)';
comment on column public.fotos.segundos is
  'Duración del audio, para poder decir «0:38» sin bajarse el fichero. '
  '(17-12-2026)';

-- Las de antes son todas fotos: ninguna se queda sin clase.
update public.fotos set clase = 'foto' where clase is null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'fotos_clase_valida') then
    alter table public.fotos
      add constraint fotos_clase_valida check (clase is null or clase in ('foto','audio'));
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 2. La etapa nueva
-- ---------------------------------------------------------------------------
-- El check de etapas se rehace entero: añadir un valor a una restricción que ya
-- existe no se puede, hay que quitarla y volver a ponerla.
alter table public.fotos drop constraint if exists fotos_etapa_valida;
alter table public.fotos
  add constraint fotos_etapa_valida check (
    etapa is null or etapa in ('encontrado','hecho','sustituido','otra','instruccion'));

comment on column public.fotos.etapa is
  'encontrado | hecho | sustituido | otra: lo que hizo el técnico en la visita, '
  'y sale en el parte del cliente. instruccion: lo que la oficina le deja al '
  'técnico para que lo vea antes de ir, y NO sale en ningún documento. '
  '(17-12-2026)';

-- ---------------------------------------------------------------------------
-- 3. Las instrucciones las pone y las quita la oficina
-- ---------------------------------------------------------------------------
create or replace function public.instruccion_solo_gestion()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public', 'auth'
as $$
declare
  v_viejo text := null;
  v_nuevo text := null;
begin
  -- Un script de administración o una tarea programada no tienen sesión de
  -- usuario. Igual que en rol_del_alta: ahí el permiso lo tiene quien ejecuta.
  -- Sin esto, la siembra del banco de pruebas no podría crear instrucciones.
  if auth.uid() is null or auth.role() = 'service_role' then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  -- Se miran LAS DOS etapas, la de antes y la de después. Mirar solo la nueva
  -- dejaba un agujero que encontró la prueba el 17-12-2026: el técnico no podía
  -- crear una instrucción, pero sí cambiarle la etapa a «otra», y con eso se la
  -- llevaba al parte del cliente.
  if tg_op <> 'INSERT' then v_viejo := old.etapa; end if;
  if tg_op <> 'DELETE' then v_nuevo := new.etapa; end if;

  if v_viejo is distinct from 'instruccion' and v_nuevo is distinct from 'instruccion' then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  if not public.es_gestion() then
    raise exception 'Las instrucciones de una asistencia las pone la oficina. '
      'Tus fotos de la visita van en su sitio, y esas sí las pones tú.'
      using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; else return new; end if;
end $$;

comment on function public.instruccion_solo_gestion() is
  'Las fotos y audios de etapa «instruccion» los crea, cambia y borra solo la '
  'oficina. El técnico los ve, porque la política de la tabla deja leer a todo '
  'el equipo. (17-12-2026)';

drop trigger if exists tr_instruccion_solo_gestion on public.fotos;
create trigger tr_instruccion_solo_gestion
  before insert or update or delete on public.fotos
  for each row execute function public.instruccion_solo_gestion();

-- ---------------------------------------------------------------------------
-- 4. Comprobación
-- ---------------------------------------------------------------------------
-- select column_name, data_type from information_schema.columns
--  where table_name = 'fotos' and column_name in ('clase','segundos','etapa');
-- select conname, pg_get_constraintdef(oid) from pg_constraint
--  where conname in ('fotos_clase_valida','fotos_etapa_valida');
