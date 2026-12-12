-- ============================================================================
-- ARIZA SAT · Productos en kit
--                                                                11-12-2026
--
-- DE DÓNDE SALE
-- David, 09-12-2026, el último punto de su lista de aquel día:
--   «En almacén tengo unos productos que son en kit y quiero poder crear
--    productos en kit, los cuales estarán compuestos de varios productos, y a
--    la hora de seleccionarlos tanto para presupuestos como para facturas,
--    incluir o no incluir estos productos, incluso aumentar su cantidad.»
--
-- Y el 11-12-2026, preguntado por cómo los tiene de verdad:
--   · El almacén: «Tengo las piezas y monto el kit yo.»
--   · El precio: propio, con la opción de recalcularlo desde las piezas, y
--     decide él si lo aplica.
--   · En la oferta: una línea con el kit y debajo lo que lleva, sin precio por
--     pieza.
--   · Al cerrar la visita: lo que diga cada kit.
--
-- QUÉ ES UN KIT AQUÍ, Y ES LO QUE LO DECIDE TODO
--
-- Un kit es UNA RECETA, no una caja. En el almacén están el motor, el cuadro y
-- la cremallera; el kit es la lista de lo que lleva un automatismo de corredera
-- con sus cantidades. Por eso:
--
--   · UN KIT-RECETA NO TIENE EXISTENCIAS PROPIAS. No se puede comprar, ni
--     traspasar, ni gastar un kit: se gastan sus piezas. Si se pudiera, el
--     almacén diría que hay 3 kits y 0 motores, lo cual es imposible y es
--     exactamente el tipo de dato falso que hace que nadie se fíe del almacén.
--     Lo impide un disparador, no la buena voluntad de la pantalla.
--
--   · El COSTE del kit sale de sus piezas y no se teclea. Es la suma de
--     cantidad × coste de cada una. Si mañana sube el motor, sube el coste del
--     kit sin que nadie se acuerde de tocarlo.
--
--   · El PRECIO DE VENTA es propio y cerrado, porque un kit se vende a un
--     precio que no es la suma de los precios sueltos. La aplicación calcula
--     cuánto sería sumando piezas y lo enseña al lado, pero no lo aplica sola:
--     eso lo decide David.
--
-- Queda la puerta abierta a kits que SÍ vienen en caja: la columna
-- kit_descuenta dice, por cada kit, si al gastarlo se descuentan sus piezas o
-- el kit entero. Hoy todos los de esta casa son 'piezas'; el día que compre uno
-- montado, se marca 'kit' y ese sí lleva existencias.
--
-- LO QUE NO SE PERMITE, Y ES A PROPÓSITO: UN KIT DENTRO DE OTRO KIT.
-- Suena útil y no lo es: un kit anidado multiplica los casos en el presupuesto
-- (¿se despliega el de dentro?, ¿su precio es el suyo o el de sus piezas?) y en
-- el descuento del almacén, y cada caso es un sitio donde el margen puede salir
-- mal. Si algún día hace falta, se piensa entonces con un caso real delante, no
-- ahora por si acaso. Lo impide un disparador con su mensaje explicado.
--
-- SE PUEDE RELANZAR: las columnas y la tabla se crean si no están, y los
-- disparadores se borran antes de crearse.
-- ============================================================================

-- ---- El artículo que es un kit ----
alter table public.articulos add column if not exists es_kit boolean not null default false;
alter table public.articulos add column if not exists kit_descuenta text not null default 'piezas';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'articulos_kit_descuenta_ok') then
    alter table public.articulos add constraint articulos_kit_descuenta_ok
      check (kit_descuenta in ('piezas', 'kit'));
  end if;
end $$;

comment on column public.articulos.es_kit is
  'El artículo es un kit: no es material suelto, es la lista de lo que lleva un conjunto.';
comment on column public.articulos.kit_descuenta is
  'piezas: el kit se monta en casa y al gastarlo se descuentan sus componentes. '
  'kit: el kit se compra montado y tiene existencias propias.';

-- ---- Lo que lleva cada kit ----
create table if not exists public.articulo_kit (
  id          uuid primary key default gen_random_uuid(),
  kit_id      uuid not null references public.articulos(id) on delete cascade,
  articulo_id uuid not null references public.articulos(id) on delete restrict,
  cantidad    numeric not null default 1,
  orden       integer not null default 0,
  creado      timestamptz not null default now(),
  creado_por  text default '',
  constraint articulo_kit_cantidad_ok check (cantidad > 0),
  constraint articulo_kit_no_si_mismo check (kit_id <> articulo_id),
  constraint articulo_kit_una_vez unique (kit_id, articulo_id)
);

comment on table public.articulo_kit is
  'Lo que lleva cada kit: una fila por pieza, con su cantidad. Un kit no puede '
  'llevar otro kit, y una pieza no puede estar dos veces en el mismo kit.';

create index if not exists articulo_kit_kit_idx on public.articulo_kit(kit_id);
create index if not exists articulo_kit_art_idx on public.articulo_kit(articulo_id);

alter table public.articulo_kit enable row level security;

-- Las piezas de un kit son precio y coste: solo el equipo las ve, y solo
-- gestión las cambia. Mismo criterio que el resto del almacén.
drop policy if exists articulo_kit_ver on public.articulo_kit;
create policy articulo_kit_ver on public.articulo_kit
  for select to authenticated using (public.es_equipo());
drop policy if exists articulo_kit_tocar on public.articulo_kit;
create policy articulo_kit_tocar on public.articulo_kit
  for all to authenticated using (public.es_gestion()) with check (public.es_gestion());

grant select on public.articulo_kit to authenticated;
grant insert, update, delete on public.articulo_kit to authenticated;
grant all on public.articulo_kit to service_role;

-- ============================================================================
-- Ni un kit dentro de otro, ni un kit convertido en pieza
-- ============================================================================
create or replace function public.articulo_kit_sin_anidar()
returns trigger
language plpgsql
as $$
declare
  v_es_kit boolean;
  v_desc   text;
begin
  -- El que hace de kit tiene que estar marcado como kit.
  select es_kit, descripcion into v_es_kit, v_desc
    from public.articulos where id = new.kit_id;
  if not coalesce(v_es_kit, false) then
    raise exception 'El artículo «%» no está marcado como kit, así que no puede '
      'llevar piezas dentro. Márcalo como kit primero.', coalesce(v_desc, '?');
  end if;
  -- Y la pieza NO puede ser a su vez un kit.
  select es_kit, descripcion into v_es_kit, v_desc
    from public.articulos where id = new.articulo_id;
  if coalesce(v_es_kit, false) then
    raise exception 'No se puede meter el kit «%» dentro de otro kit. Un kit dentro '
      'de otro kit hace que el precio y el descuento de almacén dependan de dos '
      'reglas a la vez, y es donde se cuela el error. Mete sus piezas una a una.',
      coalesce(v_desc, '?');
  end if;
  return new;
end;
$$;

drop trigger if exists articulo_kit_sin_anidar on public.articulo_kit;
create trigger articulo_kit_sin_anidar
  before insert or update on public.articulo_kit
  for each row execute function public.articulo_kit_sin_anidar();

-- El otro lado de lo mismo: un artículo que ya es pieza de un kit no se puede
-- convertir en kit. Si no, el kit que lo lleva acabaría anidado por la puerta
-- de atrás, sin pasar por el disparador de arriba.
create or replace function public.articulos_kit_coherente()
returns trigger
language plpgsql
as $$
declare n integer;
begin
  if new.es_kit and not coalesce(old.es_kit, false) then
    select count(*) into n from public.articulo_kit where articulo_id = new.id;
    if n > 0 then
      raise exception 'Este artículo es pieza de % kit(s), así que no puede convertirse '
        'en kit: sería un kit dentro de otro. Sácalo de esos kits primero.', n;
    end if;
  end if;
  -- Dejar de ser kit no borra sus piezas a escondidas: se avisa.
  if coalesce(old.es_kit, false) and not new.es_kit then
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

-- ============================================================================
-- Un kit-receta no tiene existencias
-- ============================================================================
-- Esta es la guarda que hace que el almacén no mienta. Se permite el motivo
-- 'ajuste' a propósito: un artículo que tenía existencias y se convierte en
-- kit-receta tiene que poder regularizarse a cero. Sin esa salida, quedaría con
-- unas existencias congeladas que nadie podría tocar.
create or replace function public.movimiento_no_de_kit()
returns trigger
language plpgsql
as $$
declare
  v_kit boolean;
  v_mod text;
  v_desc text;
begin
  select es_kit, kit_descuenta, descripcion into v_kit, v_mod, v_desc
    from public.articulos where id = new.articulo_id;
  if coalesce(v_kit, false) and coalesce(v_mod, 'piezas') = 'piezas'
     and new.motivo <> 'ajuste' then
    raise exception '«%» es un kit que se monta en casa: no tiene existencias propias, '
      'las tienen sus piezas. Mueve las piezas, no el kit. (Si lo que quieres es '
      'regularizar lo que tenía apuntado, usa un ajuste.)', coalesce(v_desc, '?');
  end if;
  return new;
end;
$$;

drop trigger if exists movimiento_no_de_kit on public.movimientos_material;
create trigger movimiento_no_de_kit
  before insert on public.movimientos_material
  for each row execute function public.movimiento_no_de_kit();

-- ============================================================================
-- La VISTA del catálogo tiene que saber qué es un kit
-- ============================================================================
-- ESTO LO ENCONTRÓ DAVID PROBANDO, Y ES EL FALLO QUE MÁS ME ENSEÑA DE HOY.
--
-- DAVID, 11-12-2026: «he ido a almacén, he editado un producto, le he marcado
-- kit y no hace nada diferente, e incluso si vuelves a entrar en editar de
-- nuevo esa marca de kit sale desmarcado.»
--
-- En esta base hay dos sitios donde viven los materiales: la TABLA «articulos»,
-- con todas sus columnas, y la VISTA «catalogo», que es lo que la aplicación
-- lee en casi todas las pantallas y que enumera sus columnas A MANO. La marca de
-- kit se guardaba en la tabla y se leía de la vista, donde no existía: se
-- guardaba bien y al repintar la ficha salía desmarcada.
--
-- Y el fallo gordo era el otro: el descuento del material al cerrar la visita
-- también lee del catálogo, y lo cierra UN TÉCNICO, que no carga la tabla
-- entera. Sin estas dos columnas en la vista, al cerrar no se reconocía el kit y
-- se habría descontado el kit entero en vez de sus piezas. Eso no se ve hasta
-- que no cuadra el inventario, que es la peor forma de enterarse.
--
-- Van en la vista y no se resuelven en la aplicación porque el técnico NO tiene
-- la tabla cargada: solo el catálogo. Y saber que algo es un kit no es un dato
-- sensible: no es un precio ni un coste, es la forma del material.
--
-- SI ALGÚN DÍA SE AÑADE OTRA COLUMNA A ESTA VISTA, hay que añadirla también en
-- pruebas/mock-supabase.js, en COLUMNAS_CATALOGO. Hay una comprobación que
-- compara las dos listas y se pone en rojo si se separan.
create or replace view public.catalogo as
  select id, descripcion, referencia, unidad, codigo, token, familia, marca,
         proveedor, proveedor_id, minimo, ubicacion, ean, notas, activo,
         detalle, foto_ruta,
         es_kit, kit_descuenta
    from public.articulos a;

grant select on public.catalogo to anon, authenticated, service_role;

-- ============================================================================
-- Qué piezas van en CADA línea de presupuesto y en cada material de una visita
-- ============================================================================
-- DAVID: «a la hora de seleccionarlos tanto para presupuestos como para
-- facturas, incluir o no incluir estos productos, incluso aumentar su cantidad.»
--
-- O sea que el kit del catálogo es la receta de FÁBRICA, y lo que va en un
-- presupuesto concreto puede ser otra cosa: ese cliente no quiere las
-- fotocélulas y lleva dos mandos en vez de uno. Eso no se puede guardar en el
-- catálogo, porque el catálogo es el mismo para todos los presupuestos.
--
-- Por eso cada línea se lleva su propia lista, escrita en el momento. Y no es un
-- adorno para el papel: es lo que permite que, al cerrar la visita, se
-- descuenten del almacén LAS PIEZAS QUE DE VERDAD SE PUSIERON y no las de la
-- receta. Sin esto, un presupuesto sin fotocélulas descontaría fotocélulas.
--
-- Se guarda como jsonb y no en una tabla aparte a propósito: es una foto del
-- momento, como el precio congelado de la línea, y no tiene que seguir al
-- catálogo si mañana el kit cambia. Un presupuesto mandado no se altera porque
-- alguien edite una receta.
alter table public.presupuesto_lineas add column if not exists kit_piezas jsonb;
alter table public.materiales add column if not exists kit_piezas jsonb;

comment on column public.presupuesto_lineas.kit_piezas is
  'Si la línea es un kit: las piezas que van en ESTA oferta, con su cantidad, '
  'tal como se eligieron. Es una foto del momento, no sigue al catálogo.';
comment on column public.materiales.kit_piezas is
  'Si el material es un kit: las piezas que de verdad se pusieron, que son las '
  'que se descuentan del almacén al cerrar la visita.';

-- ============================================================================
-- Lo que lleva un kit, y lo que cuesta
-- ============================================================================
-- Se devuelve con el coste de cada pieza porque es lo que la oficina necesita
-- ver al montar el kit. El PRECIO DE VENTA no sale de aquí: lo calcula la
-- aplicación, que es donde vive el recargo propio de cada artículo y el general
-- de la tarifa. Tener el recargo en dos sitios es cómo se acaba vendiendo con un
-- margen que no es el que se cree.
create or replace function public.piezas_del_kit(p_kit uuid)
returns table (
  articulo_id uuid,
  descripcion text,
  codigo      text,
  unidad      text,
  cantidad    numeric,
  coste       numeric,
  coste_linea numeric,
  orden       integer
)
language sql
stable
security definer
set search_path = public
as $$
  select a.id, a.descripcion, a.codigo, coalesce(a.unidad, 'ud'),
         k.cantidad, a.coste,
         round(coalesce(a.coste, 0) * k.cantidad, 2),
         k.orden
    from public.articulo_kit k
    join public.articulos a on a.id = k.articulo_id
   where k.kit_id = p_kit
   order by k.orden, a.descripcion;
$$;

grant execute on function public.piezas_del_kit(uuid) to authenticated, service_role;

-- El coste del kit: la suma de sus piezas. Devuelve null si el kit no tiene
-- piezas, y null también si alguna pieza no tiene coste cargado, porque una
-- suma a la que le falta un sumando no es un coste: es un número que engaña.
create or replace function public.coste_del_kit(p_kit uuid)
returns numeric
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  n_piezas integer;
  n_sin    integer;
  v_total  numeric;
begin
  select count(*), count(*) filter (where a.coste is null), sum(coalesce(a.coste,0) * k.cantidad)
    into n_piezas, n_sin, v_total
    from public.articulo_kit k
    join public.articulos a on a.id = k.articulo_id
   where k.kit_id = p_kit;
  if coalesce(n_piezas, 0) = 0 then return null; end if;
  if coalesce(n_sin, 0) > 0 then return null; end if;
  return round(v_total, 2);
end;
$$;

grant execute on function public.coste_del_kit(uuid) to authenticated, service_role;

-- ============================================================================
-- El coste del kit se mantiene solo
-- ============================================================================
-- articulos.coste es la columna de la que cuelga el margen de cada presupuesto
-- y de cada visita, así que en un kit tiene que ser siempre la suma de sus
-- piezas. Se recalcula cuando cambian sus piezas y cuando cambia el coste de
-- una pieza que está en algún kit.
create or replace function public.recalcular_coste_kit(p_kit uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.articulos
     set coste = public.coste_del_kit(p_kit)
   where id = p_kit and es_kit;
end;
$$;

grant execute on function public.recalcular_coste_kit(uuid) to authenticated, service_role;

create or replace function public.articulo_kit_tras_cambio()
returns trigger
language plpgsql
as $$
begin
  perform public.recalcular_coste_kit(coalesce(new.kit_id, old.kit_id));
  if old.kit_id is not null and new.kit_id is not null and old.kit_id <> new.kit_id then
    perform public.recalcular_coste_kit(old.kit_id);
  end if;
  return null;
end;
$$;

drop trigger if exists articulo_kit_tras_cambio on public.articulo_kit;
create trigger articulo_kit_tras_cambio
  after insert or update or delete on public.articulo_kit
  for each row execute function public.articulo_kit_tras_cambio();

-- Y cuando sube el precio de un motor, suben los kits que lo llevan. Esto es lo
-- que hace que el coste de un kit no se quede viejo sin que nadie se entere.
--
-- SIN «of coste» A PROPÓSITO (11-12-2026): en Postgres, «after update of coste»
-- se dispara cuando el UPDATE MENCIONA esa columna, no cuando su valor cambia. Y
-- el coste de un artículo no se teclea: lo calcula el disparador de
-- coste-producto.sql a partir de precio_compra y logistica. Así que al subir el
-- precio de compra de un motor el UPDATE no menciona «coste», el disparador no
-- saltaba, y el kit se quedaba con el coste viejo sin que nada avisara. Lo cazó
-- la prueba. Ahora salta en cualquier cambio del artículo y lo primero que hace
-- es irse si el coste no ha cambiado, que es lo que pasa casi siempre.
create or replace function public.articulo_coste_propaga()
returns trigger
language plpgsql
as $$
declare r record;
begin
  if coalesce(old.coste, -1) = coalesce(new.coste, -1) then return null; end if;
  for r in select distinct kit_id from public.articulo_kit where articulo_id = new.id loop
    perform public.recalcular_coste_kit(r.kit_id);
  end loop;
  return null;
end;
$$;

drop trigger if exists articulo_coste_propaga on public.articulos;
create trigger articulo_coste_propaga
  after update on public.articulos
  for each row execute function public.articulo_coste_propaga();

-- ============================================================================
-- Qué kits hay, para la pantalla
-- ============================================================================
create or replace function public.kits_con_piezas()
returns table (
  kit_id      uuid,
  descripcion text,
  piezas      integer,
  coste       numeric,
  sin_coste   integer
)
language sql
stable
security definer
set search_path = public
as $$
  select a.id, a.descripcion,
         count(k.id)::integer,
         public.coste_del_kit(a.id),
         count(*) filter (where p.coste is null)::integer
    from public.articulos a
    left join public.articulo_kit k on k.kit_id = a.id
    left join public.articulos p on p.id = k.articulo_id
   where a.es_kit
   group by a.id, a.descripcion
   order by a.descripcion;
$$;

grant execute on function public.kits_con_piezas() to authenticated, service_role;
