-- ================================================================
-- Pruebas de servidor/tarifa-cliente.sql, contra Postgres de verdad.
--
-- QUÉ SE VIGILA, Y POR QUÉ CADA COSA
--
--  1. Que la hora se cobre según el TIPO del cliente. Es el fallo que vio
--     David: un industrial pagaba el precio de referencia porque el trabajo
--     entró por una avería y no por un presupuesto.
--
--  2. Que el precio propio del cliente MANDE sobre la tarifa de su tipo. Es
--     el cliente grande con precio pactado, y si no mandara no serviría de
--     nada tenerlo.
--
--  3. Que el reparto guardado en Equipo mande sobre el de fábrica. Si la
--     función se quedara con el de fábrica, cambiarlo en pantalla no haría
--     nada y nadie se enteraría hasta ver una factura rara.
--
--  4. Que un tipo de cliente que nadie ha repartido caiga en particulares, y
--     no en cero euros.
--
--  5. Que el COSTE no cambie con el cliente. Al técnico se le paga lo mismo
--     vaya a un chalet o a una nave. Si el coste siguiera al precio, el
--     margen sería el mismo en todas partes, que es justo lo contrario de lo
--     que hay que ver.
--
--  6. Que la urgencia multiplique sobre el precio DEL CLIENTE, no sobre el de
--     referencia.
--
--  7. Y lo que más me importa: que una visita YA FACTURADA no se recalcule.
--     Mi primera versión le devolvía el precio de referencia, o sea, le
--     bajaba el importe a una factura emitida al primer «Volver a calcular».
--
-- Los números están calculados a mano y escritos aquí al lado.
--
-- 29-11-2026
-- ================================================================

-- ---- Siembra ------------------------------------------------------------
create temporary table if not exists _tc_antes as
  select precio_hora, precio_hora_particular, precio_hora_retail,
         precio_hora_industria, minimo_horas, coste_hora, ruta1_importe
    from public.tarifas where id = 1;

update public.tarifas
   set precio_hora = 45,            -- el de referencia, el de hasta hoy
       precio_hora_particular = 40,
       precio_hora_retail = 48,
       precio_hora_industria = 52,
       minimo_horas = 1,
       coste_hora = 25,
       ruta1_importe = 25
 where id = 1;

-- El reparto que la oficina ha cambiado en Equipo: una comunidad paga retail
insert into public.ajustes (clave, valor)
values ('tarifa_cliente', '{"Comunidad":"retail"}'::jsonb)
on conflict (clave) do update set valor = excluded.valor;

delete from public.valoraciones where aviso_id in
  ('cc000000-0000-0000-0000-0000000000e1','cc000000-0000-0000-0000-0000000000e2',
   'cc000000-0000-0000-0000-0000000000e3','cc000000-0000-0000-0000-0000000000e4',
   'cc000000-0000-0000-0000-0000000000e5','cc000000-0000-0000-0000-0000000000e6',
   'cc000000-0000-0000-0000-0000000000e7');
delete from public.avisos where id in
  ('cc000000-0000-0000-0000-0000000000e1','cc000000-0000-0000-0000-0000000000e2',
   'cc000000-0000-0000-0000-0000000000e3','cc000000-0000-0000-0000-0000000000e4',
   'cc000000-0000-0000-0000-0000000000e5','cc000000-0000-0000-0000-0000000000e6',
   'cc000000-0000-0000-0000-0000000000e7');
delete from public.clientes where id in
  ('cc000000-0000-0000-0000-0000000000c1','cc000000-0000-0000-0000-0000000000c2',
   'cc000000-0000-0000-0000-0000000000c3','cc000000-0000-0000-0000-0000000000c4',
   'cc000000-0000-0000-0000-0000000000c5');

insert into public.clientes (id, nombre, tipo, precio_hora) values
  ('cc000000-0000-0000-0000-0000000000c1', 'Nave del polígono',  'Industria',  null),
  ('cc000000-0000-0000-0000-0000000000c2', 'Chalet de la playa', 'Particular', null),
  ('cc000000-0000-0000-0000-0000000000c3', 'Cliente pactado',    'Industria',  60),
  ('cc000000-0000-0000-0000-0000000000c4', 'Tipo que nadie repartió', 'Bodega', null),
  ('cc000000-0000-0000-0000-0000000000c5', 'Comunidad del centro',    'Comunidad', null);

-- Una visita de 2 h por cliente, todas iguales salvo el cliente
insert into public.avisos (id, tipo, estado, cliente_id, horas, num_tecnicos, ruta, cerrado) values
  ('cc000000-0000-0000-0000-0000000000e1','averia','cerrado','cc000000-0000-0000-0000-0000000000c1',2,1,'ruta1', now()),
  ('cc000000-0000-0000-0000-0000000000e2','averia','cerrado','cc000000-0000-0000-0000-0000000000c2',2,1,'ruta1', now()),
  ('cc000000-0000-0000-0000-0000000000e3','averia','cerrado','cc000000-0000-0000-0000-0000000000c3',2,1,'ruta1', now()),
  ('cc000000-0000-0000-0000-0000000000e4','averia','cerrado','cc000000-0000-0000-0000-0000000000c4',2,1,'ruta1', now()),
  ('cc000000-0000-0000-0000-0000000000e5','averia','cerrado','cc000000-0000-0000-0000-0000000000c5',2,1,'ruta1', now()),
  -- la facturada, del mismo industrial
  ('cc000000-0000-0000-0000-0000000000e6','averia','cerrado','cc000000-0000-0000-0000-0000000000c1',2,1,'ruta1', now()),
  -- y una urgencia del industrial, con factor 2
  ('cc000000-0000-0000-0000-0000000000e7','urgencia','cerrado','cc000000-0000-0000-0000-0000000000c1',2,1,'ruta1', now());

update public.avisos set urgencia_factor = 2
 where id = 'cc000000-0000-0000-0000-0000000000e7';

-- ---- Lo que tiene que salir ---------------------------------------------
do $$
declare
  v public.valoraciones%rowtype;
  E1 uuid := 'cc000000-0000-0000-0000-0000000000e1';
  E2 uuid := 'cc000000-0000-0000-0000-0000000000e2';
  E3 uuid := 'cc000000-0000-0000-0000-0000000000e3';
  E4 uuid := 'cc000000-0000-0000-0000-0000000000e4';
  E5 uuid := 'cc000000-0000-0000-0000-0000000000e5';
  E6 uuid := 'cc000000-0000-0000-0000-0000000000e6';
  E7 uuid := 'cc000000-0000-0000-0000-0000000000e7';
begin
  perform public.valorar_aviso(E1);
  perform public.valorar_aviso(E2);
  perform public.valorar_aviso(E3);
  perform public.valorar_aviso(E4);
  perform public.valorar_aviso(E5);
  perform public.valorar_aviso(E7);

  -- 1. Industria: 2 h x 52 = 104
  select * into v from public.valoraciones where aviso_id = E1;
  if v.imp_mano_obra <> 104 then
    raise exception 'Una nave tendría que pagar 104,00 de mano de obra (2 h x 52) y paga %. '
      'Se está cobrando el precio de referencia en vez de la tarifa de su tipo', v.imp_mano_obra;
  end if;
  raise notice 'una nave paga la tarifa de industria: 2 h x 52 = 104,00';

  -- 2. Particular: 2 h x 40 = 80
  select * into v from public.valoraciones where aviso_id = E2;
  if v.imp_mano_obra <> 80 then
    raise exception 'Un chalet tendría que pagar 80,00 (2 h x 40) y paga %', v.imp_mano_obra;
  end if;
  raise notice 'y un chalet la de particulares: 2 h x 40 = 80,00';

  -- 3. El precio propio del cliente manda: 2 h x 60 = 120
  select * into v from public.valoraciones where aviso_id = E3;
  if v.imp_mano_obra <> 120 then
    raise exception 'El cliente con precio pactado tendría que pagar 120,00 (2 h x 60) y paga %. '
      'Su precio propio no está mandando sobre la tarifa de su tipo', v.imp_mano_obra;
  end if;
  raise notice 'el precio pactado con un cliente manda sobre la tarifa de su tipo: 2 h x 60 = 120,00';

  -- 4. Tipo sin repartir: cae en particulares
  select * into v from public.valoraciones where aviso_id = E4;
  if v.imp_mano_obra <> 80 then
    raise exception 'Un tipo de cliente sin repartir tendría que caer en particulares (80,00) y da %',
      v.imp_mano_obra;
  end if;
  raise notice 'un tipo de cliente que nadie ha repartido cae en particulares, no en cero';

  -- 5. El reparto guardado manda: Comunidad -> retail = 2 h x 48 = 96
  select * into v from public.valoraciones where aviso_id = E5;
  if v.imp_mano_obra <> 96 then
    raise exception 'Con el reparto de Equipo, una comunidad paga retail: 96,00 (2 h x 48). Da %. '
      'La función se está quedando con el reparto de fábrica', v.imp_mano_obra;
  end if;
  raise notice 'y el reparto que se cambia en Equipo manda sobre el de fábrica: comunidad a retail, 96,00';

  -- 6. El coste no cambia con el cliente
  select * into v from public.valoraciones where aviso_id = E1;
  /* Las dos horas de técnico, a 25, están dentro del coste; lo que haya de
     ruta se suma encima y no depende del cliente. */
  if v.coste_total < 50 then
    raise exception 'El coste tendría que llevar al menos las 2 h a 25 (50,00) y es %', v.coste_total;
  end if;
  if (select coste_total from public.valoraciones where aviso_id = E2) <> v.coste_total then
    raise exception 'El coste de una nave y el de un chalet tienen que ser el MISMO: al técnico se '
      'le paga igual. Nave % y chalet %', v.coste_total,
      (select coste_total from public.valoraciones where aviso_id = E2);
  end if;
  raise notice 'el coste es el mismo en los dos: al técnico se le paga igual vaya donde vaya';

  -- 7. La urgencia multiplica sobre el precio del cliente: 2 h x 52 x 2 = 208
  select * into v from public.valoraciones where aviso_id = E7;
  if v.imp_mano_obra <> 208 then
    raise exception 'La urgencia de la nave tendría que ser 208,00 (2 h x 52 x 2) y es %. '
      'El factor se está aplicando sobre el precio de referencia', v.imp_mano_obra;
  end if;
  raise notice 'y la urgencia multiplica sobre el precio del cliente: 2 h x 52 x 2 = 208,00';
end $$;

-- ---- Y lo ya facturado, que es lo que más importa -----------------------
do $$
declare
  v public.valoraciones%rowtype;
  E6 uuid := 'cc000000-0000-0000-0000-0000000000e6';
begin
  /* Se valora con la tarifa nueva, se factura, y se vuelve a calcular: el
     importe NO puede moverse. Mi primera versión le devolvía el precio de
     referencia y le bajaba 28 euros a una factura emitida. */
  perform public.valorar_aviso(E6);
  select * into v from public.valoraciones where aviso_id = E6;
  if v.imp_mano_obra <> 104 then
    raise exception 'Antes de facturar tendría que valer 104,00 y vale %', v.imp_mano_obra;
  end if;

  update public.valoraciones set facturado = true, factura_ref = 'F-PRUEBA'
   where aviso_id = E6;

  perform public.valorar_aviso(E6);
  select * into v from public.valoraciones where aviso_id = E6;
  if v.imp_mano_obra <> 104 then
    raise exception 'Una visita FACTURADA ha cambiado de importe al recalcular: era 104,00 y ahora '
      'es %. Eso le cambia el importe a una factura ya emitida', v.imp_mano_obra;
  end if;
  raise notice 'una visita ya facturada no se recalcula: su importe no se mueve';

  /* Y la prueba al revés: si se le quita la factura, vuelve a recalcularse */
  update public.valoraciones set facturado = false, factura_ref = null where aviso_id = E6;
  update public.tarifas set precio_hora_industria = 70 where id = 1;
  perform public.valorar_aviso(E6);
  select * into v from public.valoraciones where aviso_id = E6;
  if v.imp_mano_obra <> 140 then
    raise exception 'Sin factura sí tiene que recalcularse: 2 h x 70 = 140,00, y da %', v.imp_mano_obra;
  end if;
  raise notice 'y sin factura sí se recalcula, con la tarifa que haya en ese momento';
  update public.tarifas set precio_hora_industria = 52 where id = 1;
end $$;

-- ---- Se recoge ----------------------------------------------------------
update public.tarifas t
   set precio_hora = a.precio_hora,
       precio_hora_particular = a.precio_hora_particular,
       precio_hora_retail = a.precio_hora_retail,
       precio_hora_industria = a.precio_hora_industria,
       minimo_horas = a.minimo_horas,
       coste_hora = a.coste_hora,
       ruta1_importe = a.ruta1_importe
  from _tc_antes a where t.id = 1;

delete from public.ajustes where clave = 'tarifa_cliente';
delete from public.valoraciones where aviso_id in
  ('cc000000-0000-0000-0000-0000000000e1','cc000000-0000-0000-0000-0000000000e2',
   'cc000000-0000-0000-0000-0000000000e3','cc000000-0000-0000-0000-0000000000e4',
   'cc000000-0000-0000-0000-0000000000e5','cc000000-0000-0000-0000-0000000000e6',
   'cc000000-0000-0000-0000-0000000000e7');
delete from public.avisos where id in
  ('cc000000-0000-0000-0000-0000000000e1','cc000000-0000-0000-0000-0000000000e2',
   'cc000000-0000-0000-0000-0000000000e3','cc000000-0000-0000-0000-0000000000e4',
   'cc000000-0000-0000-0000-0000000000e5','cc000000-0000-0000-0000-0000000000e6',
   'cc000000-0000-0000-0000-0000000000e7');
delete from public.clientes where id in
  ('cc000000-0000-0000-0000-0000000000c1','cc000000-0000-0000-0000-0000000000c2',
   'cc000000-0000-0000-0000-0000000000c3','cc000000-0000-0000-0000-0000000000c4',
   'cc000000-0000-0000-0000-0000000000c5');
