-- ================================================================
-- Pruebas de servidor/presupuesto-cambios.sql, contra Postgres de verdad.
--
-- QUÉ SE VIGILA, Y POR QUÉ CADA COSA
--
--  1. Que un BORRADOR no deje rastro. Mientras es borrador, cambiarlo es
--     escribirlo, no cambiarlo. Si se apuntara, el historial se llenaría de
--     líneas de cuando se estaba montando la oferta y nadie lo miraría.
--
--  2. Que uno ya emitido SÍ lo deje, con el importe que tenía antes. Es lo
--     único que separa «corregir una errata» de «cambiar el precio por
--     detrás», y es lo que respalda a quien lo hizo.
--
--  3. Que quede marcado si el cliente YA LO TENÍA o YA LO HABÍA ACEPTADO
--     cuando se cambió. No es lo mismo tocar uno que todavía no ha salido que
--     uno que el cliente firmó.
--
--  4. Que los cambios se devuelvan del más nuevo al más viejo: lo que se mira
--     es lo último que pasó.
--
--  5. Y que no se pierdan al borrar nada que no sea el propio presupuesto.
--
-- 09-12-2026
-- ================================================================

-- ---- Siembra ------------------------------------------------------------
insert into public.clientes (id, nombre) values
  ('ff000000-0000-0000-0000-0000000000c1','Cliente de los cambios')
on conflict (id) do nothing;

insert into public.presupuestos (id, referencia, cliente_id, titulo, estado, total, base)
values
  ('ff000000-0000-0000-0000-0000000000b1','', 'ff000000-0000-0000-0000-0000000000c1',
   'Todavia un borrador','borrador', 1000, 826.45),
  ('ff000000-0000-0000-0000-0000000000e1','PR-2026-0101','ff000000-0000-0000-0000-0000000000c1',
   'Emitido y sin mandar','emitido', 6000, 4958.68),
  ('ff000000-0000-0000-0000-0000000000e2','PR-2026-0102','ff000000-0000-0000-0000-0000000000c1',
   'Mandado y aceptado','aceptado', 3000, 2479.34)
on conflict (id) do update set estado = excluded.estado, total = excluded.total, base = excluded.base;

update public.presupuestos
   set enviado_el = now() - interval '3 days', aceptado_el = now() - interval '1 day',
       aceptado_por = 'Juan Pérez'
 where id = 'ff000000-0000-0000-0000-0000000000e2';

delete from public.presupuesto_cambios where presupuesto_id in (
  'ff000000-0000-0000-0000-0000000000b1','ff000000-0000-0000-0000-0000000000e1',
  'ff000000-0000-0000-0000-0000000000e2');

-- ---- Las comprobaciones -------------------------------------------------
do $$
declare
  B1 constant uuid := 'ff000000-0000-0000-0000-0000000000b1';
  E1 constant uuid := 'ff000000-0000-0000-0000-0000000000e1';
  E2 constant uuid := 'ff000000-0000-0000-0000-0000000000e2';
  v_ok  boolean;
  v     public.presupuesto_cambios;
  v_n   int;
begin
  -- 1. El borrador no deja rastro
  v_ok := public.apuntar_cambio_presupuesto(B1, 'Se cambió el título.', 1000, 826.45);
  if v_ok then
    raise exception 'Un borrador no tiene que dejar rastro: todavía se está escribiendo';
  end if;
  select count(*) into v_n from public.presupuesto_cambios where presupuesto_id = B1;
  if v_n <> 0 then
    raise exception 'Y no puede haber apuntado nada, y hay % lineas', v_n;
  end if;
  raise notice 'un borrador no deja rastro: mientras se escribe, cambiarlo no es cambiarlo';

  -- 2. El emitido sí, con el importe de antes
  update public.presupuestos set total = 6500, base = 5371.90 where id = E1;
  v_ok := public.apuntar_cambio_presupuesto(E1,
            'Se cambió el importe, de 6.000,00 € a 6.500,00 €.', 6000, 4958.68);
  if not v_ok then
    raise exception 'Un presupuesto emitido TIENE que dejar rastro al cambiarlo';
  end if;
  select * into v from public.presupuesto_cambios where presupuesto_id = E1;
  if v.total_antes <> 6000 then
    raise exception 'Tiene que guardar el importe que tenía antes (6.000), y guarda %', v.total_antes;
  end if;
  if v.total_despues <> 6500 then
    raise exception 'Y el que tiene ahora (6.500), y guarda %', v.total_despues;
  end if;
  if v.estado_antes <> 'emitido' then
    raise exception 'Y en qué estado estaba, que era emitido, y dice %', v.estado_antes;
  end if;
  if v.que_cambio not like '%6.500%' then
    raise exception 'Y qué se cambió, en palabras. Dice: %', coalesce(v.que_cambio,'nada');
  end if;
  raise notice 'uno emitido deja rastro con el importe de antes, el de ahora y qué se cambió';

  if v.visto_cliente then
    raise exception 'Este no había salido todavía: no puede constar que el cliente lo tuviera';
  end if;
  if v.aceptado_antes then
    raise exception 'Ni que estuviera aceptado';
  end if;
  raise notice 'y consta que ese todavía no estaba en manos del cliente';

  -- 3. El que el cliente ya tenía y había aceptado
  v_ok := public.apuntar_cambio_presupuesto(E2, 'Se cambió el título.', 3000, 2479.34);
  select * into v from public.presupuesto_cambios where presupuesto_id = E2;
  if not v.visto_cliente then
    raise exception 'Este se mandó hace tres días: tiene que constar que el cliente lo tenía';
  end if;
  if not v.aceptado_antes then
    raise exception 'Y que ya lo había aceptado cuando se tocó';
  end if;
  if v.estado_antes <> 'aceptado' then
    raise exception 'Y que estaba aceptado, no %', v.estado_antes;
  end if;
  raise notice 'y en uno aceptado consta que el cliente lo tenía y que ya lo había aceptado';

  -- 4. Del más nuevo al más viejo
  perform pg_sleep(0.05);
  perform public.apuntar_cambio_presupuesto(E2, 'Se cambió el descuento.', 3000, 2479.34);
  select * into v from public.cambios_del_presupuesto(E2) limit 1;
  if v.que_cambio not like '%descuento%' then
    raise exception 'El primero que sale tiene que ser el último que pasó, y sale: %',
      coalesce(v.que_cambio,'nada');
  end if;
  select count(*) into v_n from public.cambios_del_presupuesto(E2);
  if v_n <> 2 then
    raise exception 'Tienen que salir los dos cambios de ese presupuesto, y salen %', v_n;
  end if;
  raise notice 'los cambios salen del más nuevo al más viejo, y salen todos';

  -- 5. Un presupuesto de otro no se mezcla
  select count(*) into v_n from public.cambios_del_presupuesto(E1);
  if v_n <> 1 then
    raise exception 'Cada presupuesto tiene los suyos: E1 tenía 1 y salen %', v_n;
  end if;
  raise notice 'y cada presupuesto tiene los suyos, sin mezclarse';
end $$;

-- Al borrar el presupuesto se van sus cambios, que es lo suyo: no tiene
-- sentido guardar el historial de algo que ya no existe.
do $$
declare v_n int;
begin
  delete from public.presupuestos where id = 'ff000000-0000-0000-0000-0000000000e1';
  select count(*) into v_n from public.presupuesto_cambios
   where presupuesto_id = 'ff000000-0000-0000-0000-0000000000e1';
  if v_n <> 0 then
    raise exception 'Al borrar el presupuesto se van sus cambios, y quedan %', v_n;
  end if;
  raise notice 'y al borrar un presupuesto se van sus cambios con él';
end $$;

-- ---- Se recoge ----------------------------------------------------------
delete from public.presupuestos where id in (
  'ff000000-0000-0000-0000-0000000000b1','ff000000-0000-0000-0000-0000000000e2');
delete from public.clientes where id = 'ff000000-0000-0000-0000-0000000000c1';
