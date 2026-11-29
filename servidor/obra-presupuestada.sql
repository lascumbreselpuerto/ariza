-- ================================================================
-- SAFE2DOOR · LA OBRA PRESUPUESTADA SE FACTURA UNA VEZ
--
-- QUÉ RESUELVE
--
-- Una obra vendida con presupuesto no se cobra por visitas: se cobra lo
-- pactado, una vez, cuando la obra está terminada. Hasta hoy la aplicación
-- hacía lo contrario sin querer.
--
-- Un presupuesto aceptado abre UNA asistencia. Si la obra se alarga, salen
-- más: la puesta en servicio que remata lo que faltaba, la segunda vuelta
-- cuando llegó el material. Cada una de esas visitas se cierra, se valora por
-- sus horas y su material, y cae por su cuenta en «Pendiente de facturar».
--
-- Resultado: una obra de 3.200 € pactados aparecía como tres líneas de 400 y
-- pico euros cada una. Si se facturaban las tres, se cobraba de menos y por
-- triplicado; si se facturaba el presupuesto y se olvidaban las tres, se
-- quedaban ahí para siempre ensuciando la lista.
--
-- LO QUE DECIDIÓ DAVID (25-11-2026, confirmado el 28-11-2026)
--
--   1. La obra presupuestada se factura una vez, no por visita.
--   2. El material y las horas se vuelcan en la última visita: es la que
--      cierra la obra y la que lleva el importe.
--   3. Cuando no quedan asistencias abiertas, aviso a la oficina y al grupo
--      de Telegram: esa obra ya se puede facturar.
--   4. Demasías: lo que se hizo de más, fuera de lo presupuestado, sale
--      aparte para que la oficina decida si se cobra o se come. Lo que sí
--      venía en la oferta no se vuelve a cobrar.
--   5. Una sola lista de pendiente de facturar, con marca de origen.
--
-- QUÉ ES UNA OBRA, AQUÍ
--
-- El conjunto de asistencias que cuelgan del mismo presupuesto: la que nació
-- al aceptarlo (avisos.presupuesto_id) y los remates que cuelgan de ella
-- (avisos.instalacion_id). No hay tabla nueva de obras a propósito: la obra ya
-- existe en los datos, solo que nadie la había mirado entera.
--
-- CÓMO SE VUELCA, Y POR QUÉ ASÍ
--
-- No se toca valorar_aviso. Cada visita se sigue valorando como siempre, con
-- sus horas, su ruta y su material, y su COSTE sigue contando entero: eso es
-- lo que hace que el margen de la obra sea verdad.
--
-- Lo que se escribe es el importe a mano que ya existe desde el 27-11-2026
-- (valoraciones.imp_manual), que es justo el campo que un recálculo no pisa:
--
--   · la última visita cerrada de la obra lleva lo pactado más las demasías;
--   · las anteriores llevan cero, con su nota diciendo en qué obra se cobran.
--
-- Así la suma del mes sigue cuadrando, el margen se calcula contra el coste
-- real de todas las visitas, y la oficina puede cambiar el importe encima si
-- hace falta, exactamente igual que en cualquier otra visita.
--
-- CÓMO SE VALORA UNA DEMASÍA
--
--   · Material: el que NO está marcado como de la oferta, a su precio de
--     venta, que ya lleva el recargo y el descuento del contrato.
--   · Horas: las apuntadas como horas fuera del presupuesto, por el precio
--     de la hora de Tarifas y por el número de técnicos. SIN mínimo
--     facturable: el mínimo ya se cobró en la visita, y volver a aplicarlo
--     convertiría media hora de más en dos horas de más.
--
-- No se inventa ningún recargo nuevo y no se toca ninguna fórmula existente.
--
-- LO QUE ESTO NO HACE
--
--   · No factura nada ni decide por nadie: deja el importe propuesto y avisa.
--   · No toca ninguna obra ya facturada.
--   · No marca ninguna demasía como cobrada: eso lo decide la oficina.
--
-- Se puede ejecutar las veces que haga falta.
--
-- 28-11-2026
-- ================================================================

-- ============================================================================
-- 1. El material que venía en la oferta
--
-- Una obra presupuestada lleva material de dos clases, y hasta hoy eran
-- indistinguibles: el que se ofertó y ya está dentro del precio pactado, y el
-- que hizo falta de más. Cobrar el primero otra vez es cobrarlo dos veces.
-- ============================================================================
alter table public.materiales
  add column if not exists de_oferta boolean not null default false;

comment on column public.materiales.de_oferta is
  'Esta línea de material ya iba en el presupuesto, así que está dentro del '
  'precio pactado y no se vuelve a cobrar. Lo que no está marcado, en una obra '
  'presupuestada, es demasía. La aplicación lo marca sola cuando el material '
  'sale de lo previsto en el presupuesto; el técnico puede cambiarlo.';

-- Solo interesa buscar las líneas de la oferta, que son pocas frente al total
create index if not exists materiales_de_oferta_idx
  on public.materiales (aviso_id) where de_oferta;

-- ============================================================================
-- 2. Las horas de más
--
-- Van en la jornada, que es donde se apuntan las horas de cada día, y también
-- en la asistencia, para la visita de un solo día que no abre jornadas.
-- ============================================================================
alter table public.jornadas add column if not exists horas_demasia numeric;
alter table public.avisos   add column if not exists horas_demasia numeric;

comment on column public.jornadas.horas_demasia is
  'De las horas de este día, las que fueron trabajo fuera de lo presupuestado. '
  'No se restan de las horas: las horas son las que son y su coste cuenta '
  'entero. Esto solo dice cuántas de ellas se pueden reclamar aparte.';
comment on column public.avisos.horas_demasia is
  'Lo mismo que en jornadas, para la visita de un solo día que no abre '
  'jornadas. Si la visita tiene jornadas, mandan las de las jornadas.';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'jornadas_demasia_positiva') then
    alter table public.jornadas add constraint jornadas_demasia_positiva
      check (horas_demasia is null or horas_demasia >= 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'avisos_demasia_positiva') then
    alter table public.avisos add constraint avisos_demasia_positiva
      check (horas_demasia is null or horas_demasia >= 0);
  end if;
end $$;

-- ============================================================================
-- 3. De qué obra se cobra cada visita
--
-- Dos columnas en la valoración, que es la pantalla del dinero:
--   obra_presupuesto  esta visita se cobra dentro de esa obra
--   obra_factura      y además es la que lleva el importe de todas
-- ============================================================================
alter table public.valoraciones
  add column if not exists obra_presupuesto uuid references public.presupuestos(id) on delete set null;
alter table public.valoraciones
  add column if not exists obra_factura boolean not null default false;

comment on column public.valoraciones.obra_presupuesto is
  'La obra en cuya factura entra esta visita. Puesto por valorar_obra() cuando '
  'la obra se da por terminada. Mientras está vacío, la visita se factura sola, '
  'como siempre.';
comment on column public.valoraciones.obra_factura is
  'Esta es la visita que lleva el importe de toda la obra: la última que se '
  'cerró. Las demás de la misma obra van a cero y lo dicen en su nota.';

create index if not exists valoraciones_obra_idx
  on public.valoraciones (obra_presupuesto) where obra_presupuesto is not null;

-- ============================================================================
-- 4. Qué asistencias son de una obra
--
-- La que nació del presupuesto, y los remates que cuelgan de ella. Las
-- anuladas quedan fuera: no se hicieron.
-- ============================================================================
create or replace function public.obra_avisos(p_presupuesto uuid)
returns table (aviso_id uuid)
language sql
stable
security definer
set search_path = public
as $$
  with raiz as (
    select a.id from public.avisos a
     where a.presupuesto_id = p_presupuesto
       and not coalesce(a.anulada, false)
  )
  select id from raiz
  union
  select a.id from public.avisos a
    join raiz r on r.id = a.instalacion_id
   where not coalesce(a.anulada, false)
$$;

comment on function public.obra_avisos(uuid) is
  'Las asistencias de una obra presupuestada: la que nació al aceptar el '
  'presupuesto y los remates que cuelgan de ella. Sin las anuladas.';

-- ============================================================================
-- 5. Las demasías de una obra
--
-- Material que no venía en la oferta, más las horas apuntadas como de más.
-- Devuelve el importe sin IVA, como todo lo demás de la valoración.
-- ============================================================================
create or replace function public.obra_demasias(p_presupuesto uuid)
returns numeric
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  t      public.tarifas%rowtype;
  v_mat  numeric := 0;
  v_hor  numeric := 0;
begin
  select * into t from public.tarifas where id = 1;

  /* Material de más: a su precio de venta, que ya lleva el recargo y el
     descuento del contrato aplicados por valorar_aviso. El que no tiene precio
     suma cero, igual que en el resto de la aplicación, y sale señalado en
     Gestión para que alguien le ponga precio. */
  select coalesce(sum(m.precio * m.cantidad), 0) into v_mat
    from public.materiales m
   where m.aviso_id in (select aviso_id from public.obra_avisos(p_presupuesto))
     and not m.de_oferta;

  if t.id is null then return round(v_mat, 2); end if;

  /* Horas de más: las de las jornadas, y las de la propia asistencia cuando no
     tiene jornadas. Sin mínimo facturable, que ya se cobró en la visita. */
  select coalesce(sum(h), 0) into v_hor from (
    select j.horas_demasia * coalesce(j.num_tecnicos, 1) as h
      from public.jornadas j
     where j.aviso_id in (select aviso_id from public.obra_avisos(p_presupuesto))
       and j.horas_demasia is not null
    union all
    select a.horas_demasia * coalesce(a.num_tecnicos, 1)
      from public.avisos a
     where a.id in (select aviso_id from public.obra_avisos(p_presupuesto))
       and a.horas_demasia is not null
       and not exists (select 1 from public.jornadas j2
                        where j2.aviso_id = a.id and j2.horas_demasia is not null)
  ) x;

  return round(v_mat + v_hor * coalesce(t.precio_hora, 0), 2);
end $$;

comment on function public.obra_demasias(uuid) is
  'Lo que se hizo de más en una obra, fuera del presupuesto: el material no '
  'marcado como de la oferta, a su precio, más las horas apuntadas como de más '
  'por el precio de la hora. Sin IVA y sin mínimo facturable.';

-- ============================================================================
-- 6. Volcar la obra en su última visita
--
-- Solo cuando la obra está terminada, es decir, cuando no le queda ninguna
-- asistencia abierta. Devuelve true si ha volcado.
-- ============================================================================
create or replace function public.valorar_obra(p_presupuesto uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  p        public.presupuestos%rowtype;
  v_ultima uuid;
  v_dem    numeric;
  v_total  numeric;
  v_abierta integer;
  v_quien  text := 'obra';
begin
  select * into p from public.presupuestos where id = p_presupuesto;
  if p.id is null then return false; end if;

  /* Si queda una sola visita por cerrar, la obra no está terminada y aquí no
     se toca nada: volcar antes de tiempo dejaría una factura propuesta a la
     que todavía le falta trabajo por delante. */
  select count(*) into v_abierta
    from public.avisos a
   where a.id in (select aviso_id from public.obra_avisos(p_presupuesto))
     and a.cerrado is null;
  if v_abierta > 0 then return false; end if;

  select a.id into v_ultima
    from public.avisos a
   where a.id in (select aviso_id from public.obra_avisos(p_presupuesto))
   order by a.cerrado desc nulls last, a.creado desc
   limit 1;
  if v_ultima is null then return false; end if;

  /* Antes de escribir nada, que todas las visitas tengan su valoración. Una
     visita cerrada siempre la tiene, pero una obra vieja traída a mano puede
     no tenerla, y entonces el update de abajo no encontraría fila y la obra se
     volcaría a medias sin decir nada. */
  perform public.valorar_aviso(a.id)
     from public.avisos a
    where a.id in (select aviso_id from public.obra_avisos(p_presupuesto));

  v_dem   := public.obra_demasias(p_presupuesto);
  v_total := round(coalesce(p.base, 0) + coalesce(v_dem, 0), 2);

  /* Las que no llevan la factura: a cero, diciendo dónde se cobran. El coste
     se queda entero, que es lo que hace que el margen de la obra sea verdad. */
  update public.valoraciones v
     set imp_manual       = 0,
         manual_nota      = 'Va en la factura de la obra '
                            || coalesce(nullif(p.referencia, ''), p.titulo),
         manual_por       = v_quien,
         manual_en        = now(),
         obra_presupuesto = p_presupuesto,
         obra_factura     = false
   where v.aviso_id in (select aviso_id from public.obra_avisos(p_presupuesto))
     and v.aviso_id <> v_ultima
     and not coalesce(v.facturado, false)
     and (v.manual_por is null or v.manual_por = v_quien);

  /* Y la última, con lo pactado más las demasías. */
  update public.valoraciones v
     set imp_manual       = v_total,
         manual_nota      = 'Obra ' || coalesce(nullif(p.referencia, ''), p.titulo)
                            || ': ' || to_char(coalesce(p.base, 0), 'FM999999990.00')
                            || ' € pactados'
                            || case when coalesce(v_dem, 0) <> 0
                                 then ' + ' || to_char(v_dem, 'FM999999990.00') || ' € de más'
                                 else '' end,
         manual_por       = v_quien,
         manual_en        = now(),
         obra_presupuesto = p_presupuesto,
         obra_factura     = true
   where v.aviso_id = v_ultima
     and not coalesce(v.facturado, false)
     and (v.manual_por is null or v.manual_por = v_quien);

  /* Y que los importes y los márgenes se rehagan con lo escrito. */
  perform public.valorar_aviso(a.id)
     from public.avisos a
    where a.id in (select aviso_id from public.obra_avisos(p_presupuesto));

  return true;
end $$;

comment on function public.valorar_obra(uuid) is
  'Vuelca una obra presupuestada terminada en su última visita: lo pactado más '
  'las demasías en la última, cero en las anteriores. No toca lo ya facturado '
  'ni un importe que haya puesto la oficina a mano. Devuelve true si ha '
  'volcado; false si la obra todavía tiene alguna visita abierta.';

grant execute on function public.obra_avisos(uuid)    to authenticated;
grant execute on function public.obra_demasias(uuid)  to authenticated;
grant execute on function public.valorar_obra(uuid)   to authenticated;

-- ============================================================================
-- 7. La lista de obras a facturar
--
-- Una fila por obra, con lo pactado, lo de más, el coste de todas sus visitas
-- y si ya está terminada. La lee gestión, como el resto del dinero.
-- ============================================================================
create or replace view public.obras_a_facturar as
select
  p.id                                   as presupuesto_id,
  p.referencia,
  p.titulo,
  p.cliente_id,
  coalesce(p.base, 0)                    as pactado,
  public.obra_demasias(p.id)             as demasias,
  round(coalesce(p.base, 0) + coalesce(public.obra_demasias(p.id), 0), 2) as total,
  (select count(*)  from public.obra_avisos(p.id))                    as visitas,
  (select count(*)  from public.avisos a
    where a.id in (select aviso_id from public.obra_avisos(p.id))
      and a.cerrado is null)                                          as abiertas,
  (select max(a.cerrado) from public.avisos a
    where a.id in (select aviso_id from public.obra_avisos(p.id)))    as terminada_el,
  (select coalesce(sum(v.coste_total), 0) from public.valoraciones v
    where v.aviso_id in (select aviso_id from public.obra_avisos(p.id))) as coste,
  (select bool_and(coalesce(v.facturado, false)) from public.valoraciones v
    where v.aviso_id in (select aviso_id from public.obra_avisos(p.id))) as facturada
from public.presupuestos p
where p.estado = 'convertido'
  and exists (select 1 from public.obra_avisos(p.id))
  /* Precios, coste y margen son de administración y oficina. Esta vista los
     lleva todos, así que el filtro va DENTRO: una vista no pregunta por RLS
     cuando la ha creado el dueño de la base, y sin esto un técnico con la
     dirección de la tabla vería el margen de cada obra. */
  and public.es_gestion();

comment on view public.obras_a_facturar is
  'Una fila por obra presupuestada: lo pactado, las demasías, el total, el '
  'coste de todas sus visitas, cuántas quedan abiertas y si ya se facturó. '
  'Con «abiertas» a cero, la obra está terminada y se puede facturar.';

revoke all on public.obras_a_facturar from anon, authenticated;
grant select on public.obras_a_facturar to authenticated;

-- ============================================================================
-- 8. El aviso de obra terminada
--
-- Al cerrar una visita que pertenece a una obra, se mira si queda alguna
-- abierta. Si no queda ninguna, se vuelca y se avisa: a la oficina por correo
-- y al grupo de Telegram, por la misma función de avisos que ya manda el
-- cierre del parte y la llegada.
-- ============================================================================
create or replace function public.avisar_obra_lista()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_presu uuid;
  v_quedan integer;
begin
  if new.cerrado is null or old.cerrado is not null
     or coalesce(new.anulada, false) then
    return new;
  end if;

  /* De qué obra es esta visita: la suya, o la de la instalación que remata. */
  v_presu := new.presupuesto_id;
  if v_presu is null and new.instalacion_id is not null then
    select a.presupuesto_id into v_presu
      from public.avisos a where a.id = new.instalacion_id;
  end if;
  if v_presu is null then return new; end if;

  select count(*) into v_quedan
    from public.avisos a
   where a.id in (select aviso_id from public.obra_avisos(v_presu))
     and a.cerrado is null;
  if v_quedan > 0 then return new; end if;

  perform public.valorar_obra(v_presu);
  perform public.avisar_grupo(
    jsonb_build_object('tipo','obra_lista','presupuesto_id', v_presu,
                       'aviso_id', new.id));
  return new;
exception when others then
  /* Que el aviso no salga no puede impedir cerrar el parte. Nunca. */
  return new;
end $$;

drop trigger if exists avisos_avisar_obra_lista on public.avisos;
create trigger avisos_avisar_obra_lista
  after update of cerrado on public.avisos
  for each row execute function public.avisar_obra_lista();

comment on function public.avisar_obra_lista() is
  'Al cerrar la última visita de una obra presupuestada: vuelca el importe en '
  'ella y avisa a la oficina y al grupo de que esa obra ya se puede facturar.';

-- ============================================================================
-- Comprobación rápida:
--
--   select * from public.obras_a_facturar order by terminada_el desc;
--   select public.obra_demasias('<id del presupuesto>');
--   select public.valorar_obra('<id del presupuesto>');
-- ============================================================================
