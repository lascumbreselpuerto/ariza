-- ================================================================
-- Pruebas de servidor/coste-producto.sql y de
--          servidor/sin-dueno-automatico.sql, contra Postgres de verdad.
--
-- QUÉ SE VIGILA, Y POR QUÉ CADA COSA
--
--  1. Que la migración NO MUEVA NI UN IMPORTE. Es lo que más me preocupa de
--     esta entrega: el coste de un artículo cuelga del precio de venta, del
--     margen de cada presupuesto y del de cada visita. Si la migración cambia
--     un coste, cambia un margen que ya estaba dado por bueno.
--
--  2. Que el coste pase a ser la suma de compra y logística, venga el cambio
--     de donde venga. Si solo lo sumara la pantalla, cualquier importación o
--     cualquier SQL a mano dejaría costes mentirosos sin que nadie se entere.
--
--  3. Que un artículo SIN desglose conserve su coste. Poner a cero el coste de
--     los que no tienen precio de compra sería borrarles el único dato que
--     tienen.
--
--  4. Que el disparador que asignaba las averías al administrador esté QUITADO.
--     David lo vio tres veces: dos se arreglaron en la aplicación y seguía
--     pasando, porque estaba en la base.
--
--  5. Y que quitarlo no se lleve por delante lo que sí tiene que seguir: una
--     asistencia creada con técnico lo conserva.
--
-- 09-12-2026
-- ================================================================

-- ---- Siembra ------------------------------------------------------------
insert into public.articulos (id, descripcion, unidad, coste, recargo) values
  ('ee000000-0000-0000-0000-0000000000a1','Banda de seguridad de antes','ud', 38.50, 40),
  ('ee000000-0000-0000-0000-0000000000a2','Fotocélula sin coste cargado','ud', null, null)
on conflict (id) do update set coste = excluded.coste, recargo = excluded.recargo;

-- La migración se ejecuta aquí otra vez a propósito: el fichero ya la hizo al
-- cargarse, pero estos dos artículos nacen después. Es la misma sentencia.
update public.articulos
   set precio_compra = coste
 where precio_compra is null and coste is not null;

-- ---- Las comprobaciones -------------------------------------------------
do $$
declare
  A1 constant uuid := 'ee000000-0000-0000-0000-0000000000a1';
  A2 constant uuid := 'ee000000-0000-0000-0000-0000000000a2';
  v  public.articulos;
  v_n int;
begin
  -- 1. La migración no mueve el importe
  select * into v from public.articulos where id = A1;
  if v.coste <> 38.50 then
    raise exception 'La migración ha cambiado el coste de un artículo que ya existía: era 38,50 y es %',
      v.coste;
  end if;
  if v.precio_compra <> 38.50 then
    raise exception 'Al artículo de antes hay que ponerle su coste como precio de compra, y tiene %',
      coalesce(v.precio_compra::text, 'nada');
  end if;
  if v.logistica is not null then
    raise exception 'La logística de un artículo migrado tiene que quedar vacía, y vale %', v.logistica;
  end if;
  raise notice 'la migración no mueve el coste: lo copia al precio de compra y deja la logística vacía';

  -- 2. El coste es la suma, la calcule quien la calcule
  update public.articulos set logistica = 2.50 where id = A1;
  select * into v from public.articulos where id = A1;
  if v.coste <> 41.00 then
    raise exception 'Con 38,50 de compra y 2,50 de logística el coste son 41,00, y da %', v.coste;
  end if;
  raise notice 'al poner logística, el coste pasa a ser la suma: 38,50 + 2,50 = 41,00';

  update public.articulos set precio_compra = 40 where id = A1;
  select * into v from public.articulos where id = A1;
  if v.coste <> 42.50 then
    raise exception 'Al cambiar la compra el coste tiene que seguirla: 40 + 2,50 = 42,50, y da %', v.coste;
  end if;
  raise notice 'y al cambiar el precio de compra, el coste también';

  -- Y un intento de escribir el coste a mano teniendo desglose: manda la suma
  update public.articulos set coste = 999 where id = A1;
  select * into v from public.articulos where id = A1;
  if v.coste <> 42.50 then
    raise exception 'Con desglose, el coste no se teclea: tenía que seguir en 42,50 y vale %', v.coste;
  end if;
  raise notice 'con desglose puesto, un coste escrito a mano no manda: manda la suma';

  -- 3. Sin desglose, el coste se respeta
  update public.articulos set coste = 25 where id = A2;
  select * into v from public.articulos where id = A2;
  if v.coste <> 25 then
    raise exception 'Un artículo sin precio de compra conserva su coste, y el suyo vale %',
      coalesce(v.coste::text,'nada');
  end if;
  if v.precio_compra is not null then
    raise exception 'A un artículo sin desglose no se le inventa un precio de compra';
  end if;
  raise notice 'un artículo sin desglose conserva su coste y no se le inventa nada';

  -- 4. El disparador que asignaba las averías al administrador, fuera
  select count(*) into v_n from pg_trigger
   where tgrelid = 'public.avisos'::regclass and tgname = 'avisos_dueno' and not tgisinternal;
  if v_n > 0 then
    raise exception 'El disparador avisos_dueno sigue puesto: las averías se asignarán solas al admin';
  end if;
  raise notice 'el disparador que asignaba las averías al administrador ya no está';
end $$;

-- 5. Una avería nueva nace sin dueño, y una con técnico lo conserva
do $$
declare
  C1 constant uuid := 'ee000000-0000-0000-0000-0000000000c1';
  V1 constant uuid := 'ee000000-0000-0000-0000-0000000000e1';
  V2 constant uuid := 'ee000000-0000-0000-0000-0000000000e2';
  T1 constant uuid := 'ee000000-0000-0000-0000-0000000000b1';
  v_tec uuid;
  v_est text;
begin
  insert into public.clientes (id, nombre) values (C1, 'Cliente de la prueba del dueño')
    on conflict (id) do nothing;
  insert into public.perfiles (id, nombre, rol, activo) values (T1, 'Técnico de prueba', 'tecnico', true)
    on conflict (id) do nothing;

  insert into public.avisos (id, cliente_id, tipo, estado, descripcion)
    values (V1, C1, 'averia', 'recibido', 'Avería sin técnico');
  select tecnico_id, estado into v_tec, v_est from public.avisos where id = V1;
  if v_tec is not null then
    raise exception 'Una avería nueva no puede asignarse sola a nadie, y se ha asignado a %', v_tec;
  end if;
  if v_est <> 'recibido' then
    raise exception 'Y tiene que quedarse en recibido, no en asignado. Está en %', v_est;
  end if;
  raise notice 'una avería nueva sin técnico se queda sin dueño y en recibido';

  insert into public.avisos (id, cliente_id, tipo, estado, tecnico_id, descripcion)
    values (V2, C1, 'averia', 'asignado', T1, 'Avería con técnico puesto');
  select tecnico_id into v_tec from public.avisos where id = V2;
  if v_tec is distinct from T1 then
    raise exception 'La que se crea CON técnico tiene que conservarlo, y tiene %', coalesce(v_tec::text,'nada');
  end if;
  raise notice 'y la que se crea con técnico lo conserva';
end $$;

-- ---- Se recoge ----------------------------------------------------------
delete from public.avisos where id in (
  'ee000000-0000-0000-0000-0000000000e1','ee000000-0000-0000-0000-0000000000e2');
delete from public.perfiles where id = 'ee000000-0000-0000-0000-0000000000b1';
delete from public.clientes where id = 'ee000000-0000-0000-0000-0000000000c1';
delete from public.articulos where id in (
  'ee000000-0000-0000-0000-0000000000a1','ee000000-0000-0000-0000-0000000000a2');
