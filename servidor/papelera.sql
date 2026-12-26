-- ============================================================================
-- Safe2door · Papelera, y quién puede borrar qué
--
-- DE DÓNDE SALE
-- El 24-12-2026 desapareció una oferta aceptada. No cambió de estado: la fila
-- ya no estaba en la tabla. Nadie recordaba haberla borrado, y no había manera
-- de averiguarlo, porque un borrado no dejaba ningún rastro en ninguna parte.
--
-- Buscando por dónde se pudo ir apareció algo peor, y es lo que arregla sobre
-- todo este fichero:
--
--   · Las ASISTENCIAS y los CLIENTES solo los podía borrar el administrador.
--   · Las PUERTAS las podía borrar CUALQUIER TÉCNICO.
--   · Y borrar una puerta se lleva en cascada sus avisos, sus fotos, sus
--     componentes, sus documentos, las comprobaciones de normativa y la
--     conversación del equipo sobre ella.
--
-- Es decir: un técnico sin permiso para borrar ni una sola asistencia podía
-- llevarse el historial entero de una puerta de un clic, porque una cascada no
-- pregunta por las políticas de la tabla de al lado. Y eso en la época en que
-- más altas de puerta se están haciendo, que es cuando más fácil es dar una mal
-- y querer deshacerla.
--
-- TRES DECISIONES DE DAVID, 24-12-2026, preguntado expresamente:
--   1. Puertas y ofertas las borran el administrador y la oficina. Los técnicos
--      no. (Las asistencias y los clientes siguen siendo solo del administrador,
--      como estaban.)
--   2. Una puerta con historial NO se borra: se archiva. Desaparece de las
--      listas y conserva todo, porque dentro de dos años puede haber que
--      responder por un trabajo hecho en ella.
--   3. Lo que se borra deja copia en una papelera, con quién y cuándo, y se
--      puede reponer.
--
-- QUÉ AÑADE
--   · puertas.archivada, archivada_el, archivada_por, archivada_motivo
--   · tabla papelera, con la fila entera guardada en JSON
--   · a_la_papelera(), el disparador que la rellena
--   · puerta_con_historial(), que impide el borrado y dice qué hay que archivar
--   · reponer_de_papelera(), para devolver una fila a su sitio
--   · vaciar_papelera(), para no guardar basura de hace dos años
--
-- CÓMO SE EJECUTA
-- Entero, de una vez, en el editor SQL de Supabase. Se puede repetir.
-- ============================================================================


-- ============================================================================
-- 1. Archivar una puerta en vez de borrarla
-- ============================================================================
alter table public.puertas add column if not exists archivada boolean not null default false;
alter table public.puertas add column if not exists archivada_el timestamptz;
alter table public.puertas add column if not exists archivada_por text;
alter table public.puertas add column if not exists archivada_motivo text;

comment on column public.puertas.archivada is
  'La puerta ya no está en servicio (se retiró, se cambió, el cliente se fue). Sale de las listas y conserva todo su historial.';

create index if not exists puertas_archivada_idx on public.puertas(archivada) where archivada;


-- ============================================================================
-- 2. La papelera
--
-- Guarda la fila ENTERA en JSON. Ocupa poco y es lo único que permite reponer:
-- un registro que solo diga «se borró la puerta tal» sirve para saber qué pasó,
-- no para arreglarlo, y lo que hacía falta el 24-12 era arreglarlo.
-- ============================================================================
create table if not exists public.papelera (
  id          uuid primary key default gen_random_uuid(),
  tabla       text not null,
  fila_id     uuid,
  datos       jsonb not null,
  -- quién lo borró. El nombre escrito además del identificador: si mañana esa
  -- persona ya no está en Equipo, el rastro tiene que seguir diciendo quién fue.
  quien       text,
  perfil_id   uuid,
  borrado_el  timestamptz not null default now(),
  -- si se repuso, cuándo y quién: reponer también es un movimiento que contar
  repuesto_el timestamptz,
  repuesto_por text
);

create index if not exists papelera_tabla_idx  on public.papelera(tabla, borrado_el desc);
create index if not exists papelera_fila_idx   on public.papelera(fila_id);
create index if not exists papelera_sin_reponer on public.papelera(borrado_el desc) where repuesto_el is null;

comment on table public.papelera is
  'Copia de lo que se borra, con quién y cuándo. Permite reponerlo.';


-- ============================================================================
-- 3. El disparador que la rellena
--
-- Es uno solo para todas las tablas: tg_table_name dice de cuál viene y
-- to_jsonb(old) guarda la fila entera sin tener que enumerar columnas. Así, el
-- día que una tabla gane una columna, la papelera se la lleva sola.
--
-- Si esto fallara NO se impide el borrado: devolver old pase lo que pase. Una
-- papelera rota no puede dejar la aplicación sin poder borrar nada.
-- ============================================================================
create or replace function public.a_la_papelera()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'auth'
as $function$
declare
  v_quien text;
begin
  begin
    select p.nombre into v_quien from public.perfiles p where p.id = auth.uid();
    insert into public.papelera (tabla, fila_id, datos, quien, perfil_id)
    values (tg_table_name,
            (to_jsonb(old) ->> 'id')::uuid,
            to_jsonb(old),
            coalesce(nullif(btrim(coalesce(v_quien, '')), ''),
                     case when auth.uid() is null then 'script de administración'
                          else 'sin nombre en Equipo' end),
            auth.uid());
  exception when others then
    /* Ni una papelera llena ni un fallo tonto pueden bloquear un borrado
       legítimo. Se pierde el rastro de ESE borrado, no el trabajo del día. */
    null;
  end;
  return old;
end $function$;

-- Las tablas que duelen. No están todas a propósito: las que se regeneran
-- solas (movimientos, envíos, visitas al presupuesto) llenarían la papelera de
-- ruido y no hay nada que reponer en ellas.
do $$
declare t text;
begin
  foreach t in array array['puertas','avisos','clientes','contratos',
                           'presupuestos','presupuesto_lineas',
                           'componentes','documentos']
  loop
    /* Si la tabla todavía no existe se pasa de largo en vez de reventar: este
       fichero se ejecuta también sobre bases a medio montar (el banco de
       pruebas monta los ficheros de servidor/ en orden, y algunas tablas solo
       nacen en el instalador). Lo encontró el banco el 24-12-2026 con
       «documentos». */
    if to_regclass('public.'||t) is null then continue; end if;
    execute format('drop trigger if exists %I on public.%I', 'tr_papelera_'||t, t);
    execute format(
      'create trigger %I before delete on public.%I for each row execute function public.a_la_papelera()',
      'tr_papelera_'||t, t);
  end loop;
end $$;


-- ============================================================================
-- 4. Una puerta con historial no se borra
--
-- Esto es lo que de verdad protege el trabajo: la cascada desde puertas se
-- lleva avisos, fotos, componentes, documentos, conformidades y mensajes, y una
-- cascada NO pregunta por las políticas de esas tablas. Así que el sitio donde
-- hay que pararlo es aquí.
--
-- El mensaje dice qué hay y qué hacer en su lugar, porque un error que solo
-- dice «no puedes» hace que la gente lo intente otra vez por otro camino.
-- ============================================================================
create or replace function public.puerta_con_historial()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'auth'
as $function$
declare
  /* tabla, cómo se llama en singular, y el plural */
  cuales text[][] := array[
    ['avisos',      'asistencia', 'asistencias'],
    ['fotos',       'foto',       'fotos'],
    ['componentes', 'componente', 'componentes'],
    ['documentos',  'documento',  'documentos'],
    ['expedientes', 'expediente', 'expedientes']
  ];
  i int; n int; partes text[] := '{}';
begin
  /* Se cuenta con SQL dinámico y mirando antes si la tabla existe. Parece un
     rodeo, pero una función que nombra una tabla directamente REVIENTA si esa
     tabla no está, y entonces no se puede borrar ninguna puerta aunque todo lo
     demás esté bien. Lo encontró el banco de pruebas el 24-12-2026, donde
     «documentos» solo la monta el instalador: el borrado de una puerta de otra
     prueba falló con «relation public.documentos does not exist». En
     producción están todas, pero una base a medio montar no puede quedarse sin
     poder borrar. */
  for i in 1 .. array_length(cuales, 1) loop
    if to_regclass('public.'||cuales[i][1]) is null then continue; end if;
    execute format('select count(*) from public.%I where puerta_id = $1', cuales[i][1])
      into n using old.id;
    if n > 0 then
      partes := partes || (n || ' ' || case when n = 1 then cuales[i][2] else cuales[i][3] end);
    end if;
  end loop;

  if array_length(partes, 1) is null then
    return old;   -- un alta recién hecha y mal: esa sí se borra
  end if;

  raise exception
    'Esta puerta tiene historial (%) y borrarla se lo llevaría todo por delante. Archívala: sale de las listas y se conserva entero.',
    array_to_string(partes, ', ')
    using errcode = '42501';
end $function$;

drop trigger if exists tr_puerta_con_historial on public.puertas;
create trigger tr_puerta_con_historial
  before delete on public.puertas
  for each row execute function public.puerta_con_historial();


-- ============================================================================
-- 5. Quién puede borrar
--
-- La política de puertas era una sola «for ALL» con es_equipo(), y ALL incluye
-- DELETE. Se parte en dos: el trabajo de todos los días lo sigue haciendo todo
-- el equipo, y el borrado pasa a gestión.
-- ============================================================================
drop policy if exists "equipo puertas" on public.puertas;

drop policy if exists puertas_ver on public.puertas;
create policy puertas_ver on public.puertas
  for select to authenticated using (public.es_equipo());

drop policy if exists puertas_alta on public.puertas;
create policy puertas_alta on public.puertas
  for insert to authenticated with check (public.es_equipo());

drop policy if exists puertas_cambiar on public.puertas;
create policy puertas_cambiar on public.puertas
  for update to authenticated using (public.es_equipo()) with check (public.es_equipo());

-- Lo único que cambia de manos: el borrado
drop policy if exists puertas_borrar on public.puertas;
create policy puertas_borrar on public.puertas
  for delete to authenticated using (public.es_gestion());

-- Las ofertas ya estaban en es_gestion() (administrador y oficina), que es lo
-- que David ha decidido, así que ahí no se toca nada.


-- ============================================================================
-- 6. Quién ve la papelera y quién repone
--
-- La ve la gestión, porque ahí dentro hay importes y datos de clientes. Reponer
-- lo hace el administrador: devolver una fila a la vida es una decisión, no una
-- limpieza. Y de la papelera no se borra nada a mano: para eso está la función
-- de vaciado por antigüedad.
-- ============================================================================
alter table public.papelera enable row level security;

drop policy if exists papelera_ver on public.papelera;
create policy papelera_ver on public.papelera
  for select to authenticated using (public.es_gestion());

grant select on public.papelera to authenticated;


-- ============================================================================
-- 7. Reponer
--
-- Devuelve la fila a su tabla tal como estaba. Si algo de lo que colgaba se fue
-- en cascada (las líneas de un presupuesto, por ejemplo), hay que reponer
-- también esas filas: la función se llama una vez por cada una, y el orden lo
-- marca el sentido común: primero el presupuesto, después sus líneas.
--
-- No repone encima de algo que ya existe: si alguien volvió a crear esa ficha a
-- mano, machacarla sería cambiar un problema por otro.
-- ============================================================================
create or replace function public.reponer_de_papelera(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'auth'
as $function$
declare
  r public.papelera%rowtype;
  v_quien text;
  v_existe boolean;
  v_cols text;
begin
  if not public.es_admin() then
    return jsonb_build_object('ok', false, 'motivo', 'solo_admin');
  end if;
  select * into r from public.papelera where id = p_id;
  if not found then
    return jsonb_build_object('ok', false, 'motivo', 'no_existe');
  end if;
  if r.repuesto_el is not null then
    return jsonb_build_object('ok', false, 'motivo', 'ya_repuesto');
  end if;

  /* Que la tabla sea una de las nuestras y no un nombre venido de fuera: esto
     construye SQL con texto, así que el nombre no puede salir de ningún sitio
     que no sea esta lista. */
  if r.tabla not in ('puertas','avisos','clientes','contratos',
                     'presupuestos','presupuesto_lineas',
                     'componentes','documentos') then
    return jsonb_build_object('ok', false, 'motivo', 'tabla_no_permitida');
  end if;

  execute format('select exists (select 1 from public.%I where id = $1)', r.tabla)
    into v_existe using r.fila_id;
  if v_existe then
    return jsonb_build_object('ok', false, 'motivo', 'ya_existe');
  end if;

  /* Solo las columnas que esa tabla tiene HOY: si la fila se borró antes de un
     cambio de estructura, las columnas que ya no existen se dejan fuera en vez
     de reventar. */
  select string_agg(quote_ident(c.column_name), ', ')
    into v_cols
    from information_schema.columns c
   where c.table_schema = 'public' and c.table_name = r.tabla
     and r.datos ? c.column_name;

  if v_cols is null then
    return jsonb_build_object('ok', false, 'motivo', 'sin_columnas');
  end if;

  execute format('insert into public.%I (%s) select %s from jsonb_populate_record(null::public.%I, $1)',
                 r.tabla, v_cols, v_cols, r.tabla)
    using r.datos;

  select p.nombre into v_quien from public.perfiles p where p.id = auth.uid();
  update public.papelera
     set repuesto_el = now(),
         repuesto_por = coalesce(nullif(btrim(coalesce(v_quien, '')), ''), 'administrador')
   where id = p_id;

  return jsonb_build_object('ok', true, 'tabla', r.tabla, 'fila_id', r.fila_id);
end $function$;

revoke all on function public.reponer_de_papelera(uuid) from public, anon;
grant execute on function public.reponer_de_papelera(uuid) to authenticated;


-- ============================================================================
-- 8. Vaciar lo viejo
--
-- La papelera no es un archivo histórico: es una red para los días siguientes a
-- un borrado. Lo que lleva más de un año ahí no lo va a reponer nadie, y
-- mientras tanto ocupa sitio en una base que está en el plan gratuito.
--
-- No se ejecuta sola: la llama quien quiera, cuando quiera.
-- ============================================================================
create or replace function public.vaciar_papelera(p_meses int default 12)
returns int
language plpgsql
security definer
set search_path to 'public', 'auth'
as $function$
declare n int;
begin
  if not public.es_admin() then return 0; end if;
  delete from public.papelera
   where borrado_el < now() - make_interval(months => greatest(p_meses, 1));
  get diagnostics n = row_count;
  return n;
end $function$;

revoke all on function public.vaciar_papelera(int) from public, anon;
grant execute on function public.vaciar_papelera(int) to authenticated;


-- ============================================================================
-- 9. Una puerta archivada no pide revisiones
--
-- Sin esto, la puerta saldría de las listas pero el generador de preventivas
-- seguiría creándole asistencias cada vez que le tocara revisión, y la oficina
-- se encontraría visitas programadas de una puerta que ya no existe en la
-- calle. La función se copia tal cual del instalador y se le añade una línea.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.generar_preventivas(p_dias integer DEFAULT 21)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  r record;
  n int := 0;
begin
  -- desde la app solo la puede llamar alguien del equipo; el cron entra sin sesión y pasa
  if auth.uid() is not null and not public.es_equipo() then
    raise exception 'no autorizado';
  end if;
  for r in
    select pu.id, pu.codigo, pu.cliente_id, pu.proxima_revision
      from public.puertas pu
     where pu.sin_mantenimiento = false
       -- Añadido el 24-12-2026: una puerta archivada ya no está en la calle
       and coalesce(pu.archivada, false) = false
       and pu.proxima_revision is not null
       and pu.proxima_revision <= current_date + p_dias
       and not exists (
         select 1 from public.avisos a
          where a.puerta_id = pu.id
            and a.tipo = 'mantenimiento'
            and a.cerrado is null
       )
  loop
    insert into public.avisos
      (puerta_id, cliente_id, tipo, estado, origen, prioridad, fecha_prevista,
       descripcion, notas_oficina, creado_por)
    values
      (r.id, r.cliente_id, 'mantenimiento', 'recibido', 'interno', 'programada', r.proxima_revision,
       'Revisión periódica programada',
       'Generada automáticamente. Rellena el guión de revisión al cerrar la visita.',
       'sistema');
    n := n + 1;
  end loop;
  return n;
end $function$
;

CREATE OR REPLACE FUNCTION public.marco_maquinas(p_fecha date)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
AS $function$
  select case
    when p_fecha is null then 'pendiente'
    when p_fecha < date '2027-01-20' then 'directiva'
    else 'reglamento'
  end;
$function$
;


-- ============================================================================
-- 10. Lo que ya está borrado no vuelve
--
-- Esto no recupera la oferta del 24-12-2026 ni nada de lo que se fuera antes de
-- hoy: la papelera empieza a guardar desde que se ejecuta este fichero. Lo de
-- antes solo se puede reponer de una copia de seguridad de la aplicación.
-- ============================================================================
