-- ============================================================================
-- ARIZA SAT · El coste de un producto: compra + logística
--                                                                09-12-2026
--
-- DE DÓNDE SALE
-- David, 09-12-2026, dos puntos de su lista:
--   «Quiero que salga el precio de compra y coste en cada producto.»
--   «En producto también tendríamos que incluir el coste de logística de estos
--    productos de alguna manera. Ponerle una cantidad que se sume al coste.»
--
-- QUÉ HABÍA
-- Un solo campo, articulos.coste, que la ficha llamaba «precio de compra» y que
-- además NO SE ENSEÑABA: el recuadro salía vacío y debajo ponía que no se
-- mostraba por seguridad. O sea que ni se veía lo que había puesto ni se podía
-- separar lo que cuesta el material de lo que cuesta traerlo.
--
-- QUÉ QUEDA
--   precio_compra   lo que factura el proveedor, por unidad
--   logistica       portes, aduana o lo que sea, por unidad
--   coste           la SUMA de los dos, y ya no se teclea: se calcula
--
-- POR QUÉ UN DISPARADOR Y NO UN CAMPO CALCULADO
-- Porque coste es el campo del que cuelga todo lo demás (el precio de venta, el
-- margen de cada presupuesto, el de cada visita) y hay artículos viejos que
-- tienen coste y no van a tener desglose nunca. Una columna generada obligaría
-- a rellenar los dos campos en los 300 artículos de golpe. Con el disparador,
-- el que tenga desglose lleva la suma y el que no, se queda como estaba.
--
-- LA MIGRACIÓN NO MUEVE NI UN IMPORTE: a cada artículo que ya tiene coste se le
-- pone ese mismo número como precio de compra y cero de logística. La suma da
-- exactamente lo que había. Ningún presupuesto ni ninguna valoración cambia.
--
-- EL PRECIO DE VENTA no hace falta tocarlo: la aplicación ya lo calcula como
-- coste más recargo cuando no hay un precio de venta fijo puesto a mano. Al
-- subir la logística sube el coste, y con él la venta, manteniendo el margen.
-- El que tenga precio fijo no se mueve, que es lo suyo en un precio pactado.
--
-- Se puede ejecutar varias veces sin romper nada.
-- ============================================================================

-- ---- 1. Las dos columnas ----
alter table public.articulos
  add column if not exists precio_compra numeric(10,2);
alter table public.articulos
  add column if not exists logistica numeric(10,2);

comment on column public.articulos.precio_compra is
  'Lo que factura el proveedor por unidad, sin IVA. Con la logística suma el coste.';
comment on column public.articulos.logistica is
  'Portes, aduana o manipulación, por unidad. Se suma al precio de compra para '
  'dar el coste. Es un importe fijo por unidad, no un porcentaje.';

-- ---- 2. La migración, que no mueve ningún importe ----
-- A lo que ya tiene coste se le pone ese mismo número como precio de compra.
-- La logística se queda a cero, así que la suma da lo mismo que había.
update public.articulos
   set precio_compra = coste
 where precio_compra is null and coste is not null;

-- ---- 3. El coste pasa a ser la suma ----
-- Solo cuando hay desglose. Un artículo sin precio de compra conserva su coste
-- tal cual: no se le pone a cero por no tener desglose, que sería borrarle el
-- único dato que tenía.
create or replace function public.articulo_coste()
returns trigger language plpgsql as $$
begin
  if new.precio_compra is not null then
    new.coste := round(coalesce(new.precio_compra, 0) + coalesce(new.logistica, 0), 2);
  end if;
  return new;
end $$;

drop trigger if exists articulos_coste on public.articulos;
create trigger articulos_coste
  before insert or update of precio_compra, logistica, coste on public.articulos
  for each row execute function public.articulo_coste();

comment on function public.articulo_coste() is
  'El coste de un artículo es su precio de compra más su logística. Se calcula '
  'aquí y no en la pantalla para que valga igual venga de donde venga el cambio: '
  'de la ficha, de una importación o de un SQL a mano.';

select 'Listo: articulos.precio_compra y articulos.logistica, con el coste '
    || 'calculado como la suma. Artículos con desglose: '
    || (select count(*) from public.articulos where precio_compra is not null)::text as resultado;
