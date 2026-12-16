-- ============================================================================
-- UN KIT DENTRO DE OTRO                          Safe2door · 17-12-2026
-- ============================================================================
-- El caso que lo motivó, tal como lo contó David el 17-12-2026: «una puerta
-- corredera se puede ofertar tal cual como puerta manual o le podemos
-- incorporar el automatismo, y ese automatismo lo debemos de poder incorporar
-- como kit de automatismos; de tal manera tendríamos un kit dentro de un kit».
--
-- Se monta aquí entero y con números contados a mano, porque lo que hay que
-- comprobar no es que la función devuelva algo, sino que devuelve lo que sale
-- en la libreta:
--
--   KIT PUERTA CORREDERA MANUAL
--     · hoja 4 m ............ 1 x 520 = 520
--     · juego de herrajes ... 1 x  85 =  85
--     · guía inferior 4 m ... 4 x  12 =  48
--                                      ----
--                                       653
--
--   KIT AUTOMATISMO
--     · motor ............... 1 x 300 = 300
--     · cuadro .............. 1 x 120 = 120
--     · cremallera .......... 4 x   9 =  36
--     · par de fotocélulas .. 1 x  40 =  40
--                                      ----
--                                       496
--
--   KIT PUERTA AUTOMÁTICA = puerta manual + automatismo = 653 + 496 = 1.149
--
-- Y del almacén, al montar la puerta automática, salen SIETE materiales, no
-- dos kits: la hoja, los herrajes, 4 de guía, el motor, el cuadro, 4 de
-- cremallera y las fotocélulas.
-- ============================================================================

do $$
declare
  v_hoja uuid; v_herr uuid; v_guia uuid;
  v_motor uuid; v_cuadro uuid; v_crem uuid; v_foto uuid;
  v_manual uuid; v_auto uuid; v_completa uuid;
  v_coste numeric; n integer; v_msg text; v_cant numeric;
begin
  -- ---- Las piezas sueltas ----
  insert into public.articulos (descripcion, unidad, coste, activo) values
    ('Hoja corredera 4 m', 'ud', 520, true) returning id into v_hoja;
  insert into public.articulos (descripcion, unidad, coste, activo) values
    ('Juego de herrajes', 'ud', 85, true) returning id into v_herr;
  insert into public.articulos (descripcion, unidad, coste, activo) values
    ('Guía inferior', 'm', 12, true) returning id into v_guia;
  insert into public.articulos (descripcion, unidad, coste, activo) values
    ('Motor corredera 800', 'ud', 300, true) returning id into v_motor;
  insert into public.articulos (descripcion, unidad, coste, activo) values
    ('Cuadro de maniobra', 'ud', 120, true) returning id into v_cuadro;
  insert into public.articulos (descripcion, unidad, coste, activo) values
    ('Cremallera de nailon', 'm', 9, true) returning id into v_crem;
  insert into public.articulos (descripcion, unidad, coste, activo) values
    ('Par de fotocélulas', 'ud', 40, true) returning id into v_foto;

  -- ---- El kit de la puerta manual ----
  insert into public.articulos (descripcion, unidad, activo, es_kit) values
    ('Kit puerta corredera manual 4 m', 'ud', true, true) returning id into v_manual;
  insert into public.articulo_kit (kit_id, articulo_id, cantidad, orden) values
    (v_manual, v_hoja, 1, 1), (v_manual, v_herr, 1, 2), (v_manual, v_guia, 4, 3);

  select coste into v_coste from public.articulos where id = v_manual;
  if v_coste is distinct from 653 then
    raise exception 'la puerta manual tenía que costar 653 y cuesta %', v_coste;
  end if;
  raise notice 'el kit de puerta manual cuesta 653,00: 520 + 85 + 4 x 12';

  -- ---- El kit del automatismo ----
  insert into public.articulos (descripcion, unidad, activo, es_kit) values
    ('Kit automatismo corredera', 'ud', true, true) returning id into v_auto;
  insert into public.articulo_kit (kit_id, articulo_id, cantidad, orden) values
    (v_auto, v_motor, 1, 1), (v_auto, v_cuadro, 1, 2),
    (v_auto, v_crem, 4, 3), (v_auto, v_foto, 1, 4);

  select coste into v_coste from public.articulos where id = v_auto;
  if v_coste is distinct from 496 then
    raise exception 'el automatismo tenía que costar 496 y cuesta %', v_coste;
  end if;
  raise notice 'el kit de automatismo cuesta 496,00: 300 + 120 + 4 x 9 + 40';

  -- ---- LO QUE PEDÍA DAVID: la puerta automática es la manual con el automatismo ----
  insert into public.articulos (descripcion, unidad, activo, es_kit) values
    ('Kit puerta corredera automática 4 m', 'ud', true, true) returning id into v_completa;
  insert into public.articulo_kit (kit_id, articulo_id, cantidad, orden) values
    (v_completa, v_manual, 1, 1), (v_completa, v_auto, 1, 2);
  raise notice 'UN KIT DENTRO DE OTRO: la puerta automática lleva la manual y el automatismo';

  select coste into v_coste from public.articulos where id = v_completa;
  if v_coste is distinct from 1149 then
    raise exception 'la puerta automática tenía que costar 1149 y cuesta %', v_coste;
  end if;
  raise notice 'y cuesta 1.149,00: los dos kits sumados';

  -- ---- El coste sube por TODOS los niveles ----
  -- Sube el motor 50 €. Tiene que subir el automatismo (+50) y la puerta
  -- automática (+50), que está dos niveles por encima del motor.
  update public.articulos set coste = 350 where id = v_motor;
  select coste into v_coste from public.articulos where id = v_auto;
  if v_coste is distinct from 546 then
    raise exception 'al subir el motor, el automatismo tenía que costar 546 y cuesta %', v_coste;
  end if;
  select coste into v_coste from public.articulos where id = v_completa;
  if v_coste is distinct from 1199 then
    raise exception 'al subir el motor, la puerta automática tenía que costar 1199 y cuesta %', v_coste;
  end if;
  raise notice 'AL SUBIR EL MOTOR 50 €, sube el automatismo Y la puerta automática, dos niveles arriba';
  update public.articulos set coste = 300 where id = v_motor;

  -- ---- Una pieza sin coste deja sin coste a todos los de arriba ----
  update public.articulos set coste = null where id = v_crem;
  select coste into v_coste from public.articulos where id = v_auto;
  if v_coste is not null then
    raise exception 'el automatismo tiene coste % con una pieza sin coste', v_coste;
  end if;
  select coste into v_coste from public.articulos where id = v_completa;
  if v_coste is not null then
    raise exception 'la puerta automática tiene coste % con una pieza sin coste abajo', v_coste;
  end if;
  raise notice 'y una pieza sin coste deja sin coste a los dos kits de arriba, no un número a medias';
  update public.articulos set coste = 9 where id = v_crem;

  -- ---- Lo que sale del almacén: las piezas de verdad, no los kits ----
  select count(*) into n from public.piezas_finales_del_kit(v_completa);
  if n <> 7 then
    raise exception 'del almacén tenían que salir 7 materiales y salen %', n;
  end if;
  raise notice 'DEL ALMACÉN SALEN LOS 7 MATERIALES, no los dos kits intermedios';

  select cantidad into v_cant from public.piezas_finales_del_kit(v_completa)
   where articulo_id = v_crem;
  if v_cant is distinct from 4 then
    raise exception 'tenían que salir 4 m de cremallera y salen %', v_cant;
  end if;
  select cantidad into v_cant from public.piezas_finales_del_kit(v_completa)
   where articulo_id = v_guia;
  if v_cant is distinct from 4 then
    raise exception 'tenían que salir 4 m de guía y salen %', v_cant;
  end if;
  raise notice 'con sus cantidades: 4 m de cremallera y 4 m de guía';

  -- Y ningún kit entre lo que sale: los kits no tienen existencias.
  select count(*) into n from public.piezas_finales_del_kit(v_completa) f
    join public.articulos a on a.id = f.articulo_id where coalesce(a.es_kit, false);
  if n > 0 then
    raise exception 'del almacén está saliendo % kit(s), y los kits no tienen existencias', n;
  end if;
  raise notice 'y ninguno de ellos es un kit, que no tienen existencias propias';

  -- Las cantidades se multiplican por el camino: dos puertas automáticas
  -- llevan ocho metros de cremallera, no cuatro.
  update public.articulo_kit set cantidad = 2 where kit_id = v_completa and articulo_id = v_auto;
  select cantidad into v_cant from public.piezas_finales_del_kit(v_completa)
   where articulo_id = v_crem;
  if v_cant is distinct from 8 then
    raise exception 'con 2 automatismos tenían que salir 8 m de cremallera y salen %', v_cant;
  end if;
  raise notice 'y con dos automatismos salen 8 m de cremallera: la cantidad se multiplica por el camino';
  update public.articulo_kit set cantidad = 1 where kit_id = v_completa and articulo_id = v_auto;

  -- ---- Los bucles siguen prohibidos ----
  begin
    insert into public.articulo_kit (kit_id, articulo_id, cantidad)
      values (v_auto, v_completa, 1);
    raise exception 'SE HA FORMADO UN BUCLE';
  exception when others then
    v_msg := sqlerrm;
    if v_msg like '%SE HA FORMADO%' then raise; end if;
    if v_msg not like '%dentro del otro%' then
      raise exception 'se ha rechazado por otro motivo: %', v_msg;
    end if;
  end;
  raise notice 'meter la puerta automática dentro de su propio automatismo: rechazado';

  -- Y un bucle de tres saltos tampoco: completa → manual, y manual → completa.
  begin
    insert into public.articulo_kit (kit_id, articulo_id, cantidad)
      values (v_manual, v_completa, 1);
    raise exception 'SE HA FORMADO UN BUCLE DE TRES';
  exception when others then
    v_msg := sqlerrm;
    if v_msg like '%SE HA FORMADO%' then raise; end if;
    if v_msg not like '%dentro del otro%' then
      raise exception 'se ha rechazado por otro motivo: %', v_msg;
    end if;
  end;
  raise notice 'y un bucle dando más vueltas, tampoco: se mira por todos los niveles';

  -- ---- Limpieza ----
  delete from public.articulo_kit where kit_id in (v_manual, v_auto, v_completa);
  delete from public.articulos where id in (v_manual, v_auto, v_completa,
    v_hoja, v_herr, v_guia, v_motor, v_cuadro, v_crem, v_foto);
end $$;

select 'Los kits anidados calculan y descuentan lo que tienen que calcular y descontar.' as resultado;
