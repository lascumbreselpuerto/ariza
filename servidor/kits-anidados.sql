-- ============================================================================
-- UN KIT DENTRO DE OTRO KIT                      Safe2door · 17-12-2026
-- ============================================================================
-- DAVID, 17-12-2026: «un kit sí puede llevar dentro otro kit. Por ejemplo, una
-- puerta corredera se puede ofertar tal cual como puerta manual o le podemos
-- incorporar el automatismo, y ese automatismo lo debemos de poder incorporar
-- como kit de automatismos; de tal manera tendríamos un kit dentro de un kit.»
--
-- Y tiene razón. El 11-12-2026 se prohibió anidar, con este motivo escrito en
-- el propio código: «un kit dentro de otro kit hace que el precio y el
-- descuento de almacén dependan de dos reglas a la vez, y es donde se cuela el
-- error». El motivo describía una dificultad de programación, no el negocio: la
-- corredera manual ES un kit (hoja, guías, herrajes) y el automatismo ES otro
-- (motor, cuadro, fotocélulas, cremallera), y la puerta automática es el
-- primero con el segundo dentro. Prohibirlo obligaba a montar dos kits
-- distintos que repiten las mismas piezas, y a cambiarlos los dos cada vez.
--
-- QUÉ CAMBIA
--   · Una pieza de un kit puede ser otro kit.
--   · Lo que NO se puede es formar un bucle: si el kit de puerta lleva el de
--     automatismo, el de automatismo no puede llevar el de puerta. Eso no es
--     una restricción de programación: es que no existe. Y si se permitiera, el
--     cálculo del coste no terminaría nunca.
--   · El coste sube por todos los niveles: cambia el precio del motor, cambia
--     el coste del kit de automatismo, y cambia el de la puerta automática.
--   · Para el almacén hay una función nueva que baja hasta las piezas de
--     verdad: de la estantería no sale «un kit de automatismo», salen el motor,
--     el cuadro y los cuatro metros de cremallera.
--
-- Se puede ejecutar las veces que haga falta.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Anidar sí; bucles no
-- ---------------------------------------------------------------------------
-- Sustituye a articulo_kit_sin_anidar. Comprueba tres cosas:
--   a) quien hace de kit está marcado como kit;
--   b) nada se mete dentro de sí mismo;
--   c) lo que se mete no contiene, por ningún camino, al kit que lo recibe.
create or replace function public.articulo_kit_sin_bucles()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_es_kit boolean;
  v_desc   text;
  v_kit    text;
  v_camino text;
begin
  -- a) El que hace de kit tiene que estar marcado como kit.
  select es_kit, descripcion into v_es_kit, v_kit
    from public.articulos where id = new.kit_id;
  if not coalesce(v_es_kit, false) then
    raise exception 'El artículo «%» no está marcado como kit, así que no puede '
      'llevar piezas dentro. Márcalo como kit primero.', coalesce(v_kit, '?');
  end if;

  -- b) Nada dentro de sí mismo.
  if new.articulo_id = new.kit_id then
    raise exception 'Un kit no puede llevarse a sí mismo dentro.';
  end if;

  select es_kit, descripcion into v_es_kit, v_desc
    from public.articulos where id = new.articulo_id;

  -- c) Si lo que se mete es otro kit, no puede contener al que lo recibe. Se
  --    recorre hacia abajo todo lo que lleva la pieza, por todos los niveles,
  --    buscando el kit de destino. El «cycle» de Postgres corta si ya hubiera
  --    un bucle guardado de antes: sin él, esta consulta no terminaría.
  if coalesce(v_es_kit, false) then
    with recursive dentro (id, camino) as (
      select new.articulo_id, array[new.articulo_id]
      union all
      select k.articulo_id, d.camino || k.articulo_id
        from public.articulo_kit k
        join dentro d on d.id = k.kit_id
       where not k.articulo_id = any (d.camino)
    )
    select string_agg(a.descripcion, ' → ')
      into v_camino
      from dentro d
      join public.articulos a on a.id = d.id
     where d.id = new.kit_id;

    if v_camino is not null then
      raise exception 'No se puede meter «%» dentro de «%»: «%» ya lleva «%» dentro, '
        'y entonces cada uno estaría dentro del otro. Eso no se puede montar en el '
        'taller ni calcular aquí.',
        coalesce(v_desc, '?'), coalesce(v_kit, '?'),
        coalesce(v_desc, '?'), coalesce(v_kit, '?');
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists articulo_kit_sin_anidar on public.articulo_kit;
drop trigger if exists articulo_kit_sin_bucles on public.articulo_kit;
create trigger articulo_kit_sin_bucles
  before insert or update on public.articulo_kit
  for each row execute function public.articulo_kit_sin_bucles();

-- La vieja se va: ya no la llama nadie y dejarla ahí haría creer, a quien mire
-- la base dentro de un año, que el anidamiento sigue prohibido.
drop function if exists public.articulo_kit_sin_anidar();

comment on function public.articulo_kit_sin_bucles() is
  'Deja anidar kits y solo impide los bucles. Sustituye a articulo_kit_sin_anidar, '
  'que prohibía anidar del todo: una puerta corredera con su automatismo es un kit '
  'dentro de otro, y eso es un caso normal del oficio. 17-12-2026.';

-- ---------------------------------------------------------------------------
-- 2. Un artículo que es pieza de un kit SÍ puede ser kit
-- ---------------------------------------------------------------------------
-- articulos_kit_coherente impedía marcar como kit a un artículo que ya era
-- pieza de otro, para que no se colara el anidamiento por la puerta de atrás.
-- Ahora el anidamiento es la puerta principal. Lo que sí se mantiene es lo
-- demás que comprobaba: un kit no lleva existencias propias cuando descuenta
-- por piezas, y hay que avisar si las tiene.
create or replace function public.articulos_kit_coherente()
returns trigger
language plpgsql
set search_path = public
as $$
declare n integer;
begin
  -- LO QUE SE QUITA (17-12-2026): antes, un artículo que era pieza de un kit no
  -- podía convertirse en kit, para que no se colara el anidamiento por la
  -- puerta de atrás. Ahora el anidamiento está permitido, así que esa
  -- comprobación sobra. Lo único que sigue vigilándose son los bucles, y de eso
  -- se encarga articulo_kit_sin_bucles.

  -- LO QUE SE MANTIENE: dejar de ser kit llevando piezas dentro no las borra a
  -- escondidas. Se avisa y se para, que es lo que ya hacía: borrar en silencio
  -- el contenido de un kit por marcar una casilla es de las cosas que uno
  -- descubre tres semanas después.
  if coalesce(old.es_kit, false) and not coalesce(new.es_kit, false) then
    select count(*) into n from public.articulo_kit where kit_id = new.id;
    if n > 0 then
      raise exception 'Este kit todavía lleva % pieza(s). Quítalas antes de dejar de '
        'ser kit, para que no se queden colgadas.', n;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists articulos_kit_coherente on public.articulos;
create trigger articulos_kit_coherente
  before update on public.articulos
  for each row execute function public.articulos_kit_coherente();

-- ---------------------------------------------------------------------------
-- 3. Las piezas de verdad, bajando todos los niveles
-- ---------------------------------------------------------------------------
-- Esta es la que necesita el almacén. piezas_del_kit sigue devolviendo UN nivel,
-- que es lo que se enseña en la ficha («este kit lleva el kit de automatismo»);
-- esta baja hasta lo que de verdad hay en la estantería, multiplicando las
-- cantidades por el camino: si la puerta lleva 1 automatismo y el automatismo
-- lleva 4 metros de cremallera, salen 4 metros.
create or replace function public.piezas_finales_del_kit(p_kit uuid)
returns table (
  articulo_id uuid,
  descripcion text,
  codigo      text,
  unidad      text,
  cantidad    numeric,
  coste       numeric,
  coste_linea numeric
)
language sql
stable
security definer
set search_path = public
as $$
  with recursive baja (articulo_id, cantidad, camino) as (
    select k.articulo_id, k.cantidad, array[p_kit, k.articulo_id]
      from public.articulo_kit k
     where k.kit_id = p_kit
    union all
    select k.articulo_id, b.cantidad * k.cantidad, b.camino || k.articulo_id
      from baja b
      join public.articulo_kit k on k.kit_id = b.articulo_id
     -- El camino evita dar vueltas si alguna vez quedara un bucle guardado.
     where not k.articulo_id = any (b.camino)
  )
  select a.id, a.descripcion, a.codigo, coalesce(a.unidad, 'ud'),
         sum(b.cantidad),
         a.coste,
         round(coalesce(a.coste, 0) * sum(b.cantidad), 2)
    from baja b
    join public.articulos a on a.id = b.articulo_id
   -- Solo lo que de verdad está en la estantería: los kits intermedios no
   -- tienen existencias propias, las tienen sus piezas.
   where not coalesce(a.es_kit, false)
   group by a.id, a.descripcion, a.codigo, a.unidad, a.coste
   order by a.descripcion;
$$;

grant execute on function public.piezas_finales_del_kit(uuid) to authenticated, service_role;
revoke execute on function public.piezas_finales_del_kit(uuid) from public, anon;

comment on function public.piezas_finales_del_kit(uuid) is
  'Lo que de verdad sale del almacén al montar este kit, bajando por todos los '
  'niveles y multiplicando las cantidades. Los kits intermedios no salen: no '
  'tienen existencias, las tienen sus piezas. 17-12-2026.';

-- ---------------------------------------------------------------------------
-- 4. El coste, por todos los niveles
-- ---------------------------------------------------------------------------
-- coste_del_kit sigue sumando UN nivel y no hace falta que haga más: el coste de
-- un kit-pieza ya está guardado y al día en su propia columna, porque se
-- recalcula en cascada (punto 5). Lo único que cambia aquí es que un kit-pieza
-- sin coste (porque a ALGUNA de sus piezas le falta) deja sin coste al de
-- arriba, igual que una pieza suelta sin coste. Eso ya lo hacía.
--
-- Lo que sí hay que arreglar es la cascada: hasta hoy el recálculo subía un solo
-- escalón.
create or replace function public.recalcular_coste_kit(p_kit uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sube uuid;
  v_nuevo numeric;
  v_antes numeric;
begin
  select coste into v_antes from public.articulos where id = p_kit;
  v_nuevo := public.coste_del_kit(p_kit);
  update public.articulos set coste = v_nuevo where id = p_kit and es_kit;

  -- Y hacia arriba: los kits que llevan este. Solo si el coste ha cambiado de
  -- verdad, que es lo que corta la cascada y evita dar vueltas.
  if v_nuevo is distinct from v_antes then
    for v_sube in
      select distinct k.kit_id from public.articulo_kit k where k.articulo_id = p_kit
    loop
      perform public.recalcular_coste_kit(v_sube);
    end loop;
  end if;
end;
$$;

grant execute on function public.recalcular_coste_kit(uuid) to authenticated, service_role;
revoke execute on function public.recalcular_coste_kit(uuid) from public, anon;

comment on function public.recalcular_coste_kit(uuid) is
  'Recalcula el coste de un kit y, si ha cambiado, el de los kits que lo llevan, '
  'nivel a nivel hacia arriba. Antes subía un solo escalón: con kits anidados eso '
  'dejaba la puerta automática con el coste viejo. 17-12-2026.';

-- ---------------------------------------------------------------------------
-- 5. Qué kits hay que recalcular cuando cambia el coste de un artículo
-- ---------------------------------------------------------------------------
-- articulo_coste_propaga ya llamaba a recalcular_coste_kit por cada kit que
-- lleva el artículo; como ahora esa función sube sola por los niveles, no hay
-- que tocarla. Se deja dicho aquí para que quien lea esto no la busque.

-- ---------------------------------------------------------------------------
-- 6. Que lo guardado se ponga al día
-- ---------------------------------------------------------------------------
-- Los kits que ya existen tienen su coste calculado con las reglas de antes.
-- Se recalculan todos de abajo arriba: primero los que solo llevan piezas
-- sueltas, luego los que llevan kits.
do $$
declare r record;
begin
  for r in
    with recursive hondura (id, nivel) as (
      select a.id, 0
        from public.articulos a
       where coalesce(a.es_kit, false)
         and not exists (
           select 1 from public.articulo_kit k
             join public.articulos p on p.id = k.articulo_id
            where k.kit_id = a.id and coalesce(p.es_kit, false))
      union all
      select k.kit_id, h.nivel + 1
        from hondura h
        join public.articulo_kit k on k.articulo_id = h.id
       where h.nivel < 20
    )
    select id, max(nivel) as nivel from hondura group by id order by max(nivel)
  loop
    perform public.recalcular_coste_kit(r.id);
  end loop;
end $$;

select 'Listo: un kit ya puede llevar otro kit dentro, y el coste sube por todos los niveles.' as resultado;
