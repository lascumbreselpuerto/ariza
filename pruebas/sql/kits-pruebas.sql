-- ============================================================================
-- Prueba de servidor/kits.sql · Productos en kit
--
-- Lo que se vigila, por orden de lo que más duele si falla:
--
--   1. QUE UN KIT-RECETA NO TENGA EXISTENCIAS. Si se pudiera comprar o gastar
--      un kit que se monta en casa, el almacén diría que hay 3 kits y 0
--      motores, que es imposible, y nadie volvería a fiarse de él.
--   2. Que el coste del kit sea la suma de sus piezas y se mantenga solo,
--      también cuando sube el precio de una pieza. De ese coste cuelga el
--      margen de cada presupuesto.
--   3. Que un coste al que le falta un sumando salga como «no se sabe» y no
--      como un número más bajo: un coste incompleto no es un coste.
--   4. Que no se pueda meter un kit dentro de otro, ni por un lado ni por el
--      otro.
-- ============================================================================

do $$
declare
  v_motor  uuid;
  v_cuadro uuid;
  v_crem   uuid;
  v_kit    uuid;
  v_kit2   uuid;
  v_nave   uuid;
  v_coste  numeric;
  n        integer;
  v_msg    text;
begin
  -- ---- Las piezas ----
  insert into public.articulos (descripcion, unidad, precio_compra, logistica, activo)
    values ('Motor de corredera 800 kg', 'ud', 300, 20, true) returning id into v_motor;
  insert into public.articulos (descripcion, unidad, precio_compra, logistica, activo)
    values ('Cuadro de maniobra', 'ud', 120, 0, true) returning id into v_cuadro;
  insert into public.articulos (descripcion, unidad, precio_compra, logistica, activo)
    values ('Cremallera de nailon', 'm', 9, 1, true) returning id into v_crem;
  -- El disparador de coste-producto.sql pone coste = compra + logística:
  -- 320, 120 y 10.

  -- ---- El kit ----
  insert into public.articulos (descripcion, unidad, activo, es_kit)
    values ('Kit automatismo corredera 800 kg', 'ud', true, true) returning id into v_kit;

  if (select coalesce(kit_descuenta,'') from public.articulos where id = v_kit) <> 'piezas' then
    raise exception 'un kit nace sin decir cómo se descuenta';
  end if;
  raise notice 'un kit nace como receta: al gastarlo se descuentan sus piezas';

  -- ---- Lo que lleva ----
  insert into public.articulo_kit (kit_id, articulo_id, cantidad, orden) values
    (v_kit, v_motor, 1, 1), (v_kit, v_cuadro, 1, 2), (v_kit, v_crem, 4, 3);

  select count(*) into n from public.piezas_del_kit(v_kit);
  if n <> 3 then raise exception 'el kit tiene % piezas y deberían ser 3', n; end if;
  raise notice 'el kit lleva sus tres piezas, en el orden en que se pusieron';

  -- ---- El coste, que es la suma ----
  -- 320 + 120 + 4 × 10 = 480
  v_coste := public.coste_del_kit(v_kit);
  if v_coste <> 480 then
    raise exception 'el coste del kit es % y debería ser 480', v_coste;
  end if;
  raise notice 'el coste del kit es la suma de sus piezas por su cantidad: 480,00';

  -- Y está escrito en el artículo, que es de donde lo lee todo lo demás.
  if (select coste from public.articulos where id = v_kit) <> 480 then
    raise exception 'el coste no se ha guardado en el artículo: %',
      (select coste from public.articulos where id = v_kit);
  end if;
  raise notice 'y queda guardado en el artículo, que es de donde sale el margen';

  -- ---- Sube el motor, sube el kit ----
  -- El motor pasa a 350 de compra + 20 de logística = 370 de coste. El kit:
  -- 370 + 120 + 4 × 10 = 530. La logística cuenta, que es justo lo que se añadió
  -- el 09-12-2026 para que el margen no fuera mentira.
  update public.articulos set precio_compra = 350 where id = v_motor;
  if (select coste from public.articulos where id = v_kit) <> 530 then
    raise exception 'al subir el motor el kit no se ha actualizado: %',
      (select coste from public.articulos where id = v_kit);
  end if;
  raise notice 'al subir el precio del motor, el kit sube solo: 530,00';

  -- ---- Quitar una pieza baja el coste ----
  delete from public.articulo_kit where kit_id = v_kit and articulo_id = v_crem;
  if (select coste from public.articulos where id = v_kit) <> 490 then
    raise exception 'al quitar la cremallera el coste no ha bajado: %',
      (select coste from public.articulos where id = v_kit);
  end if;
  raise notice 'al quitar una pieza, el coste baja solo';
  insert into public.articulo_kit (kit_id, articulo_id, cantidad, orden)
    values (v_kit, v_crem, 4, 3);

  -- ---- Una pieza sin coste deja el kit SIN coste, no con uno más bajo ----
  update public.articulos set precio_compra = null, logistica = null, coste = null
    where id = v_crem;
  if public.coste_del_kit(v_kit) is not null then
    raise exception 'el kit da un coste aunque una pieza no lo tenga: %',
      public.coste_del_kit(v_kit);
  end if;
  raise notice 'UNA PIEZA SIN COSTE deja el kit sin coste, no con uno más bajo';
  update public.articulos set precio_compra = 9, logistica = 1 where id = v_crem;
  if (select coste from public.articulos where id = v_kit) <> 530 then
    raise exception 'al volver a poner el coste de la pieza, el kit no se recupera: %',
      (select coste from public.articulos where id = v_kit);
  end if;
  raise notice 'y al ponerle coste a la pieza, el kit lo recupera';

  -- ---- UN KIT-RECETA NO TIENE EXISTENCIAS ----
  select id into v_nave from public.ubicaciones where tipo = 'nave' limit 1;
  if v_nave is null then
    insert into public.ubicaciones (nombre, tipo) values ('Nave', 'nave') returning id into v_nave;
  end if;

  begin
    insert into public.movimientos_material (articulo_id, cantidad, hasta, motivo)
      values (v_kit, 3, v_nave, 'compra');
    raise exception 'SE HA PODIDO COMPRAR UN KIT-RECETA: el almacén puede mentir';
  exception when others then
    v_msg := sqlerrm;
    if v_msg like '%SE HA PODIDO%' then raise; end if;
    if v_msg not like '%no tiene existencias propias%' then
      raise exception 'el movimiento se ha rechazado por otro motivo: %', v_msg;
    end if;
  end;
  raise notice 'NO se puede comprar un kit que se monta en casa, y se dice por qué';

  begin
    insert into public.movimientos_material (articulo_id, cantidad, desde, motivo)
      values (v_kit, 1, v_nave, 'obra');
    raise exception 'SE HA PODIDO GASTAR UN KIT-RECETA';
  exception when others then
    v_msg := sqlerrm;
    if v_msg like '%SE HA PODIDO%' then raise; end if;
  end;
  raise notice 'ni gastarlo en una obra: se gastan sus piezas';

  -- Pero el ajuste SÍ se permite, y es la salida que hace falta: un artículo
  -- que tenía existencias y se convierte en kit tiene que poder regularizarse.
  insert into public.movimientos_material (articulo_id, cantidad, desde, motivo, nota)
    values (v_kit, 0.01, v_nave, 'ajuste', 'regularizar lo que tenía apuntado');
  raise notice 'pero un AJUSTE sí: lo que tenía apuntado se puede regularizar a cero';

  -- Las piezas, en cambio, se mueven con normalidad.
  insert into public.movimientos_material (articulo_id, cantidad, hasta, motivo)
    values (v_motor, 5, v_nave, 'compra');
  raise notice 'y las piezas se compran y se mueven como siempre';

  -- ---- Un kit dentro de otro kit: AHORA SÍ (17-12-2026) ----
  -- Esto antes estaba prohibido, y esta misma prueba exigía que lo estuviera.
  -- DAVID, 17-12-2026: «una puerta corredera se puede ofertar tal cual como
  -- puerta manual o le podemos incorporar el automatismo, y ese automatismo lo
  -- debemos de poder incorporar como kit de automatismos; de tal manera
  -- tendríamos un kit dentro de un kit.»
  -- El motivo que se había escrito para prohibirlo describía una dificultad de
  -- programación, no el oficio. Se levanta la prohibición y lo que se vigila
  -- ahora son los BUCLES, que es lo que de verdad no existe.
  insert into public.articulos (descripcion, unidad, activo, es_kit)
    values ('Kit completo de instalación', 'ud', true, true) returning id into v_kit2;
  insert into public.articulo_kit (kit_id, articulo_id, cantidad)
    values (v_kit2, v_kit, 1);
  raise notice 'un kit SÍ puede llevar otro kit dentro: la puerta con su automatismo';

  -- Pero cada uno dentro del otro, no: eso no se monta en ningún taller y aquí
  -- haría que el cálculo del coste no terminara nunca.
  begin
    insert into public.articulo_kit (kit_id, articulo_id, cantidad)
      values (v_kit, v_kit2, 1);
    raise exception 'SE HA FORMADO UN BUCLE ENTRE DOS KITS';
  exception when others then
    v_msg := sqlerrm;
    if v_msg like '%SE HA FORMADO%' then raise; end if;
    if v_msg not like '%dentro del otro%' then
      raise exception 'se ha rechazado por otro motivo: %', v_msg;
    end if;
  end;
  raise notice 'y NO se puede dejar cada uno dentro del otro, que sería un bucle';

  -- Ni un kit dentro de sí mismo.
  begin
    insert into public.articulo_kit (kit_id, articulo_id, cantidad)
      values (v_kit, v_kit, 1);
    raise exception 'UN KIT SE HA METIDO DENTRO DE SÍ MISMO';
  exception when others then
    v_msg := sqlerrm;
    if v_msg like '%DENTRO DE SÍ MISMO%' then raise; end if;
    if v_msg not like '%a sí mismo%' then
      raise exception 'se ha rechazado por otro motivo: %', v_msg;
    end if;
  end;
  raise notice 'ni un kit dentro de sí mismo';

  -- Y una pieza que ya está en un kit SÍ puede convertirse en kit: es
  -- exactamente el caso del automatismo, que es pieza de la puerta y a la vez
  -- lleva sus propias piezas dentro.
  update public.articulos set es_kit = true where id = v_motor;
  if not (select es_kit from public.articulos where id = v_motor) then
    raise exception 'una pieza de un kit no ha podido convertirse en kit';
  end if;
  update public.articulos set es_kit = false where id = v_motor;
  raise notice 'y una pieza de un kit SÍ puede ser kit a su vez: ese es el caso de David';

  -- ---- Un kit con piezas no deja de ser kit a la ligera ----
  begin
    update public.articulos set es_kit = false where id = v_kit;
    raise exception 'UN KIT CON PIEZAS HA DEJADO DE SER KIT';
  exception when others then
    v_msg := sqlerrm;
    if v_msg like '%HA DEJADO DE SER%' then raise; end if;
    if v_msg not like '%todavía lleva%' then
      raise exception 'se ha rechazado por otro motivo: %', v_msg;
    end if;
  end;
  raise notice 'un kit con piezas dentro no deja de ser kit sin quitarlas antes';

  -- ---- Lo que no se puede repetir ni apuntar al vacío ----
  begin
    insert into public.articulo_kit (kit_id, articulo_id, cantidad)
      values (v_kit, v_motor, 1);
    raise exception 'LA MISMA PIEZA DOS VECES EN EL MISMO KIT';
  exception when others then
    v_msg := sqlerrm;
    if v_msg like '%DOS VECES%' then raise; end if;
  end;
  raise notice 'la misma pieza no entra dos veces en el mismo kit: se cambia su cantidad';

  begin
    insert into public.articulo_kit (kit_id, articulo_id, cantidad)
      values (v_kit, v_cuadro, 0);
    raise exception 'UNA PIEZA CON CANTIDAD CERO';
  exception when others then
    v_msg := sqlerrm;
    if v_msg like '%CANTIDAD CERO%' then raise; end if;
  end;
  raise notice 'y una pieza con cantidad cero tampoco: o lleva algo o no está';

  -- ---- Un artículo que no es kit no puede llevar piezas ----
  begin
    insert into public.articulo_kit (kit_id, articulo_id, cantidad)
      values (v_cuadro, v_crem, 1);
    raise exception 'UN ARTÍCULO NORMAL HA LLEVADO PIEZAS';
  exception when others then
    v_msg := sqlerrm;
    if v_msg like '%HA LLEVADO PIEZAS%' then raise; end if;
    if v_msg not like '%no está marcado como kit%' then
      raise exception 'se ha rechazado por otro motivo: %', v_msg;
    end if;
  end;
  raise notice 'un artículo que no es kit no puede llevar piezas dentro';

  -- ---- Una pieza que está en un kit no se puede borrar sin más ----
  begin
    delete from public.articulos where id = v_motor;
    raise exception 'SE HA BORRADO UNA PIEZA QUE ESTÁ EN UN KIT';
  exception when others then
    v_msg := sqlerrm;
    if v_msg like '%SE HA BORRADO%' then raise; end if;
  end;
  raise notice 'y una pieza que está dentro de un kit no se borra: dejaría el kit roto';

  -- ---- Borrar el kit se lleva su lista, no sus piezas ----
  delete from public.articulos where id = v_kit2;
  delete from public.articulo_kit where kit_id = v_kit;
  delete from public.articulos where id = v_kit;
  select count(*) into n from public.articulos where id in (v_motor, v_cuadro, v_crem);
  if n <> 3 then raise exception 'al borrar el kit se han ido sus piezas'; end if;
  raise notice 'al borrar un kit, sus piezas siguen en el almacén: solo se va la lista';

  raise notice 'se puede relanzar: columnas y tabla con «if not exists», disparadores con su drop';
end $$;
