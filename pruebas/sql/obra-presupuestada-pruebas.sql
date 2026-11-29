-- ================================================================
-- Pruebas de servidor/obra-presupuestada.sql, contra Postgres de verdad.
--
-- QUÉ SE VIGILA, Y POR QUÉ CADA COSA
--
--  1. Que la obra sea la obra entera: la visita que nació del presupuesto y
--     el remate que cuelga de ella. Si obra_avisos se dejara el remate fuera,
--     el material puesto en el remate no se cobraría nunca.
--
--  2. Que las demasías se sumen bien: el material que NO venía en la oferta a
--     su precio, más las horas de más por el precio de la hora. Y que el
--     material que SÍ venía en la oferta no sume, que es justo lo que se
--     estaría cobrando dos veces.
--
--  3. Que con una visita abierta NO se vuelque nada. Volcar una obra a medias
--     deja una factura propuesta a la que le falta trabajo por delante.
--
--  4. Que al cerrar la última se vuelque: lo pactado más las demasías en esa
--     visita, cero en las anteriores, y las dos marcadas con su obra.
--
--  5. Que el COSTE de las visitas que van a cero siga contando. Es lo que
--     hace que el margen de la obra sea verdad: si el coste se fuera con el
--     importe, una obra ruinosa parecería redonda.
--
--  6. Que el disparador haga todo eso solo al cerrar el parte, sin que nadie
--     llame a nada.
--
--  7. Que un importe puesto a mano por la OFICINA no se pise. La oficina
--     decide por encima del automatismo, siempre.
--
--  8. Y que lo ya facturado no se toque.
--
-- 28-11-2026
-- ================================================================

-- ---- Siembra ------------------------------------------------------------
-- Tarifas con números redondos para poder calcular a mano. Se guardan las de
-- antes y se devuelven al final: estas pruebas no pueden cambiarle los
-- números a las que vengan detrás.
create temporary table if not exists _t_antes as
  select precio_hora, minimo_horas from public.tarifas where id = 1;

update public.tarifas set precio_hora = 40, minimo_horas = 1 where id = 1;

insert into public.clientes (id, nombre) values
  ('aa000000-0000-0000-0000-00000000cc01', 'Comunidad de la obra')
  on conflict (id) do nothing;

delete from public.valoraciones where aviso_id in (
  'aa000000-0000-0000-0000-00000000aa01',
  'aa000000-0000-0000-0000-00000000aa02');
delete from public.materiales where aviso_id in (
  'aa000000-0000-0000-0000-00000000aa01',
  'aa000000-0000-0000-0000-00000000aa02');
delete from public.avisos where id in (
  'aa000000-0000-0000-0000-00000000aa01',
  'aa000000-0000-0000-0000-00000000aa02');
delete from public.presupuestos where id = 'aa000000-0000-0000-0000-00000000bb01';

-- El presupuesto vendido: 1.000 € sin IVA
insert into public.presupuestos (id, referencia, cliente_id, titulo, estado, base)
values ('aa000000-0000-0000-0000-00000000bb01', 'PR-9001',
        'aa000000-0000-0000-0000-00000000cc01', 'Puerta seccional del garaje',
        'convertido', 1000);

-- La visita que nació al aceptarlo, ya cerrada
insert into public.avisos (id, tipo, estado, cliente_id, horas, num_tecnicos,
                           presupuesto_id, cerrado)
values ('aa000000-0000-0000-0000-00000000aa01', 'instalacion', 'cerrado',
        'aa000000-0000-0000-0000-00000000cc01', 6, 1,
        'aa000000-0000-0000-0000-00000000bb01', now() - interval '2 days');

-- Y el remate, todavía ABIERTO
insert into public.avisos (id, tipo, estado, cliente_id, horas, num_tecnicos,
                           instalacion_id, repercutible, horas_demasia)
values ('aa000000-0000-0000-0000-00000000aa02', 'puesta_servicio', 'asignado',
        'aa000000-0000-0000-0000-00000000cc01', 3, 1,
        'aa000000-0000-0000-0000-00000000aa01', true, 1);

-- Material: uno de la oferta (no se vuelve a cobrar) y uno de más
insert into public.materiales (aviso_id, descripcion, cantidad, unidad, precio, de_oferta)
values ('aa000000-0000-0000-0000-00000000aa02', 'Cuadro de maniobra ofertado', 1, 'ud', 100, true),
       ('aa000000-0000-0000-0000-00000000aa02', 'Banda de seguridad de más',   1, 'ud',  50, false);

-- ---- Lo que tiene que pasar ---------------------------------------------
do $$
declare
  n       int;
  v_dem   numeric;
  v1      public.valoraciones%rowtype;
  v2      public.valoraciones%rowtype;
  v_ok    boolean;
  P uuid := 'aa000000-0000-0000-0000-00000000bb01';
  A1 uuid := 'aa000000-0000-0000-0000-00000000aa01';
  A2 uuid := 'aa000000-0000-0000-0000-00000000aa02';
begin
  -- 1. La obra entera
  select count(*) into n from public.obra_avisos(P);
  if n <> 2 then
    raise exception 'La obra tendría que tener 2 visitas y tiene %: el remate se queda fuera', n;
  end if;
  raise notice 'la obra son sus dos visitas: la vendida y el remate que cuelga de ella';

  -- 2. Las demasías: 50 de material de más + 1 h x 40 = 90. El material de la
  --    oferta NO suma.
  v_dem := public.obra_demasias(P);
  if v_dem <> 90 then
    raise exception 'Las demasías tendrían que ser 90,00 y son %: o suma el material de la '
      'oferta, que se estaría cobrando dos veces, o no cuenta las horas de más', v_dem;
  end if;
  raise notice 'las demasías suman 90,00: el material de más y la hora de más, y el de la oferta no';

  -- 3. Con el remate abierto no se vuelca nada
  v_ok := public.valorar_obra(P);
  if v_ok then
    raise exception 'Con una visita abierta, valorar_obra NO puede volcar';
  end if;
  select * into v1 from public.valoraciones where aviso_id = A1;
  if v1.obra_presupuesto is not null then
    raise exception 'Con la obra sin terminar, la visita ya está marcada: se ha volcado antes de tiempo';
  end if;
  raise notice 'con una visita abierta no se vuelca nada, y se dice';

  -- 4, 5 y 6. Se cierra el remate: el disparador tiene que hacerlo todo solo
  update public.avisos set cerrado = now() where id = A2;

  select * into v1 from public.valoraciones where aviso_id = A1;
  select * into v2 from public.valoraciones where aviso_id = A2;

  if v2.imp_manual is distinct from 1090 then
    raise exception 'La última visita tendría que llevar 1.090,00 (1.000 pactados + 90 de más) y lleva %',
      coalesce(v2.imp_manual::text, 'nada');
  end if;
  if not v2.obra_factura then
    raise exception 'La última visita tendría que estar marcada como la que lleva la factura de la obra';
  end if;
  if v1.imp_manual is distinct from 0 then
    raise exception 'La primera visita tendría que ir a cero, y va a %',
      coalesce(v1.imp_manual::text, 'nada');
  end if;
  if v1.obra_factura then
    raise exception 'Solo la última puede llevar la factura de la obra';
  end if;
  if v1.obra_presupuesto <> P or v2.obra_presupuesto <> P then
    raise exception 'Las dos visitas tendrían que estar marcadas con su obra';
  end if;
  raise notice 'al cerrar la última, la obra se vuelca sola: 1.090,00 en ella y cero en la anterior';

  if v1.imp_total <> 0 then
    raise exception 'La visita que va a cero tendría que facturar 0 y factura %', v1.imp_total;
  end if;
  if coalesce(v1.coste_total, 0) <= 0 then
    raise exception 'El coste de la visita que va a cero tiene que seguir contando, y es %',
      coalesce(v1.coste_total, 0);
  end if;
  raise notice 'y su coste sigue contando entero: el margen de la obra es verdad';

  -- 7. Un importe puesto por la oficina no se pisa
  update public.valoraciones
     set imp_manual = 777, manual_por = 'oficina@ariza', manual_nota = 'Acordado con el presidente'
   where aviso_id = A1;
  perform public.valorar_obra(P);
  select * into v1 from public.valoraciones where aviso_id = A1;
  if v1.imp_manual <> 777 then
    raise exception 'El importe que puso la oficina se ha pisado: ahora vale %', v1.imp_manual;
  end if;
  raise notice 'y un importe puesto a mano por la oficina no se pisa';

  -- 8. Lo ya facturado tampoco se toca
  update public.valoraciones
     set imp_manual = 123, manual_por = 'obra', facturado = true
   where aviso_id = A2;
  perform public.valorar_obra(P);
  select * into v2 from public.valoraciones where aviso_id = A2;
  if v2.imp_manual <> 123 then
    raise exception 'Una valoración ya facturada no se puede tocar, y ha pasado a %', v2.imp_manual;
  end if;
  raise notice 'y lo ya facturado no se toca';
end $$;

-- ---- Y la lista de obras ------------------------------------------------
do $$
declare
  o record;
begin
  select * into o from public.obras_a_facturar
   where presupuesto_id = 'aa000000-0000-0000-0000-00000000bb01';
  if o.presupuesto_id is null then
    raise exception 'La obra no sale en obras_a_facturar';
  end if;
  if o.abiertas <> 0 then
    raise exception 'La obra está terminada y la lista dice que le quedan % visitas abiertas', o.abiertas;
  end if;
  if o.pactado <> 1000 or o.demasias <> 90 or o.total <> 1090 then
    raise exception 'La lista dice pactado %, de más % y total %: tendría que decir 1000, 90 y 1090',
      o.pactado, o.demasias, o.total;
  end if;
  raise notice 'la lista de obras dice lo pactado, lo de más y el total, y que ya está terminada';
end $$;

-- ---- Se recoge ----------------------------------------------------------
update public.tarifas t
   set precio_hora = a.precio_hora, minimo_horas = a.minimo_horas
  from _t_antes a where t.id = 1;

delete from public.valoraciones where aviso_id in (
  'aa000000-0000-0000-0000-00000000aa01',
  'aa000000-0000-0000-0000-00000000aa02');
delete from public.materiales where aviso_id in (
  'aa000000-0000-0000-0000-00000000aa01',
  'aa000000-0000-0000-0000-00000000aa02');
delete from public.avisos where id in (
  'aa000000-0000-0000-0000-00000000aa01',
  'aa000000-0000-0000-0000-00000000aa02');
delete from public.presupuestos where id = 'aa000000-0000-0000-0000-00000000bb01';
