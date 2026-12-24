-- ============================================================================
-- Pruebas de los viajes en balde: lo que se cobra y lo que cuesta
--
-- POR QUÉ EXISTEN
-- Desde el 24-12-2026 un viaje en balde no cierra la asistencia: la deja
-- abierta y apunta el viaje en aviso_baldes. Eso mete dos cosas nuevas en el
-- dinero de la casa, y las dos se comprueban aquí con números hechos a mano:
--
--   · La VENTA suma un desplazamiento por cada viaje que la oficina haya
--     marcado «se cobra». Los que están sin decidir valen cero, porque el
--     silencio no factura.
--   · El COSTE suma TODOS los viajes, estén marcados como sea. El técnico fue,
--     y eso se pagó. De aquí sale la cuenta de lo que cuestan al año.
--
-- Y una tercera que no es dinero pero cuesta dinero: mientras la asistencia
-- sigue abierta NO puede haber mano de obra, porque el mínimo facturable de
-- Tarifas se la inventaría sobre un trabajo que nadie ha hecho todavía.
-- ============================================================================

-- ---- Los datos del caso -------------------------------------------------
update public.tarifas set precio_hora = 45, coste_hora = 22, minimo_horas = 1,
       recargo_urgencia = 50, desplazamiento_fijo = 30, precio_km = 0.45,
       coste_km = 0.2, recargo_material = 40, iva = 21,
       ruta2_importe = 45, ruta2_coste = 18
 where id = 1;

insert into public.clientes (id, nombre) values
  ('aaaa0000-0000-0000-0000-000000000001', 'Nave que no abre')
  on conflict (id) do nothing;

-- Una asistencia ABIERTA: el técnico ha ido tres veces y no ha podido trabajar
insert into public.avisos (id, tipo, estado, cliente_id, horas, num_tecnicos, ruta, espera_fecha)
  values ('aaaa0000-0000-0000-0000-00000000000b', 'averia', 'asignado',
          'aaaa0000-0000-0000-0000-000000000001', null, 1, 'ruta2', true)
  on conflict (id) do update set cerrado = null, horas = null, espera_fecha = true;

delete from public.aviso_baldes where aviso_id = 'aaaa0000-0000-0000-0000-00000000000b';

-- ---- 1. EL TÉCNICO NO SE COBRA A SÍ MISMO EL VIAJE ----------------------
-- Se intenta apuntar un viaje ya marcado como cobrable SIENDO TÉCNICO. El
-- disparador tiene que dejarlo SIN DECIDIR: la política dice quién puede
-- escribir, y el disparador dice qué puede escribir. Es el mismo agujero que
-- tenían las instrucciones del aviso el 17-12-2026.
do $$
declare
  v_tecnico uuid := 'cccc0000-0000-0000-0000-000000000001';
  v_jefe    uuid := 'cccc0000-0000-0000-0000-000000000002';
  c boolean;
begin
  insert into public.perfiles (id, nombre, rol) values (v_jefe, 'La oficina', 'oficina')
    on conflict (id) do update set rol = 'oficina';
  insert into public.perfiles (id, nombre, rol) values (v_tecnico, 'El técnico', 'tecnico')
    on conflict (id) do update set rol = 'tecnico';

  -- Que el disparador esté puesto: sin él, todo lo de abajo pasaría igual y la
  -- prueba diría que sí sin haber comprobado nada.
  if not exists (select 1 from pg_trigger
                  where tgrelid = 'public.aviso_baldes'::regclass
                    and tgname = 'balde_solo_gestion_decide' and not tgisinternal) then
    raise exception 'FALLA: no está el disparador balde_solo_gestion_decide';
  end if;

  -- Y que el banco sepa distinguir a un técnico de la oficina. Esto lo aprendió
  -- el 17-12-2026: una prueba de permisos sobre un banco que dice que sí a todo
  -- no comprueba nada, así que primero se comprueba el banco.
  perform set_config('request.jwt.claim.sub', v_tecnico::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  if public.es_gestion() then
    raise exception 'FALLA: en este banco es_gestion() le dice que sí a un técnico, '
      'así que no se puede comprobar quién decide el cobro.';
  end if;

  -- Ahora sí: el técnico apunta su viaje y lo marca como cobrable.
  insert into public.aviso_baldes
    (id, aviso_id, fecha, perfil_id, tecnico, motivo, ruta, horas, num_tecnicos, cobrar, decidido_por)
    values ('bbbb0000-0000-0000-0000-000000000001',
            'aaaa0000-0000-0000-0000-00000000000b', '2026-12-10', v_tecnico, 'Juan',
            'nave cerrada, nadie contesta', 'ruta2', 1, 1, true, 'Juan');

  select cobrar into c from public.aviso_baldes
   where id = 'bbbb0000-0000-0000-0000-000000000001';
  if c is not null then
    raise exception 'Un técnico ha podido marcar su propio viaje como cobrable (cobrar = %). El disparador no está haciendo su trabajo.', c;
  end if;
  if exists (select 1 from public.aviso_baldes
              where id = 'bbbb0000-0000-0000-0000-000000000001'
                and decidido_por is not null) then
    raise exception 'El técnico ha dejado escrito quién lo decidió, y eso es de oficina';
  end if;

  -- Y la oficina sí decide.
  perform set_config('request.jwt.claim.sub', v_jefe::text, true);
  update public.aviso_baldes set cobrar = true, decidido_por = 'La oficina', decidido_el = now()
   where id = 'bbbb0000-0000-0000-0000-000000000001';
  select cobrar into c from public.aviso_baldes
   where id = 'bbbb0000-0000-0000-0000-000000000001';
  if c is distinct from true then
    raise exception 'La oficina no ha podido marcar el viaje como cobrable (cobrar = %)', c;
  end if;

  -- Y un técnico no puede deshacer lo que la oficina decidió.
  perform set_config('request.jwt.claim.sub', v_tecnico::text, true);
  update public.aviso_baldes set cobrar = false
   where id = 'bbbb0000-0000-0000-0000-000000000001';
  select cobrar into c from public.aviso_baldes
   where id = 'bbbb0000-0000-0000-0000-000000000001';
  if c is distinct from true then
    raise exception 'Un técnico ha podido quitarle el cobro a un viaje que la oficina ya había decidido';
  end if;

  -- Se vuelve a dejar sin sesión para el resto del fichero.
  perform set_config('request.jwt.claim.sub', '', true);
end $$;

-- ---- Los tres viajes, ya con la decisión de la oficina ------------------
-- El disparador se quita un momento para poder dejar los tres casos (sí, no y
-- sin decidir) tal cual, que es lo que hay que valorar. Lo que el disparador
-- hace ya se ha comprobado arriba.
-- (el primero ya quedó marcado «se cobra» arriba, por la oficina)
alter table public.aviso_baldes disable trigger balde_solo_gestion_decide;

insert into public.aviso_baldes
  (id, aviso_id, fecha, tecnico, motivo, ruta, horas, num_tecnicos, cobrar)
  values
  -- el segundo: la oficina decide NO cobrarlo
  ('bbbb0000-0000-0000-0000-000000000002',
   'aaaa0000-0000-0000-0000-00000000000b', '2026-12-15', 'Pedro',
   'el cliente avisó tarde de que no estaba', 'ruta2', 1, 1, false),
  -- el tercero: todavía sin mirar
  ('bbbb0000-0000-0000-0000-000000000003',
   'aaaa0000-0000-0000-0000-00000000000b', '2026-12-20', 'Juan',
   'obra de la calle cortada', 'ruta2', 0.5, 1, null);

alter table public.aviso_baldes enable trigger balde_solo_gestion_decide;

select public.valorar_aviso('aaaa0000-0000-0000-0000-00000000000b');

-- ---- 2. LA ASISTENCIA ABIERTA: tres viajes y ningún trabajo -------------
do $$
declare v public.valoraciones%rowtype;
begin
  select * into v from public.valoraciones
   where aviso_id = 'aaaa0000-0000-0000-0000-00000000000b';

  -- VENTA: solo el viaje marcado «se cobra». Ruta 2 = 45,00.
  -- El que la oficina dijo que no y el que está sin mirar suman cero.
  if v.imp_total is distinct from 45.00 then
    raise exception 'Se tenían que cobrar 45,00 (un solo viaje de los tres) y salen %', v.imp_total;
  end if;
  if v.imp_desplazamiento is distinct from 45.00 then
    raise exception 'El desplazamiento tenía que ser 45,00 y es %', v.imp_desplazamiento;
  end if;

  -- MANO DE OBRA: cero. La asistencia sigue abierta, nadie ha trabajado.
  -- Sin la regla nueva, el mínimo facturable (1 hora a 45) habría metido aquí
  -- 45,00 de un trabajo que no se ha hecho.
  if v.imp_mano_obra is distinct from 0 then
    raise exception 'Una asistencia abierta no puede tener mano de obra, y tiene %', v.imp_mano_obra;
  end if;

  -- COSTE: los TRES viajes, se cobren o no.
  --   viaje 1: ruta 18,00 + 1 h x 22   = 40,00
  --   viaje 2: ruta 18,00 + 1 h x 22   = 40,00
  --   viaje 3: ruta 18,00 + 0,5 h x 22 = 29,00
  --   total                            = 109,00
  if v.coste_total is distinct from 109.00 then
    raise exception 'Los tres viajes tenían que costar 109,00 y cuestan %', v.coste_total;
  end if;

  -- MARGEN: 45,00 - 109,00 = -64,00. Negativo, que es la verdad: se ha ido
  -- tres veces y solo se cobra uno.
  if v.margen is distinct from -64.00 then
    raise exception 'El margen tenía que ser -64,00 y es %', v.margen;
  end if;
end $$;

-- ---- 3. Y CUANDO POR FIN SE TRABAJA ------------------------------------
-- El cuarto viaje sí entra: 2 horas, un técnico, la misma ruta. Ahora la
-- asistencia se cierra de verdad.
update public.avisos
   set horas = 2, cerrado = now(), espera_fecha = false
 where id = 'aaaa0000-0000-0000-0000-00000000000b';

select public.valorar_aviso('aaaa0000-0000-0000-0000-00000000000b');

do $$
declare v public.valoraciones%rowtype;
begin
  select * into v from public.valoraciones
   where aviso_id = 'aaaa0000-0000-0000-0000-00000000000b';

  -- MANO DE OBRA: 2 h x 1 técnico x 45 = 90,00
  if v.imp_mano_obra is distinct from 90.00 then
    raise exception 'La mano de obra tenía que ser 90,00 y es %', v.imp_mano_obra;
  end if;

  -- DESPLAZAMIENTO: el de la visita buena (45,00) MÁS el viaje en balde que se
  -- cobra (45,00) = 90,00. Los otros dos siguen sin cobrarse.
  if v.imp_desplazamiento is distinct from 90.00 then
    raise exception 'El desplazamiento tenía que ser 90,00 (la visita más un balde) y es %', v.imp_desplazamiento;
  end if;

  -- VENTA: 90,00 + 90,00 = 180,00
  if v.imp_total is distinct from 180.00 then
    raise exception 'La venta tenía que ser 180,00 y es %', v.imp_total;
  end if;

  -- COSTE: 2 h x 22 = 44,00 de la visita, + 18,00 de su ruta, + 109,00 de los
  -- tres viajes perdidos = 171,00
  if v.coste_total is distinct from 171.00 then
    raise exception 'El coste tenía que ser 171,00 y es %', v.coste_total;
  end if;

  -- MARGEN: 180,00 - 171,00 = 9,00. Nueve euros por un trabajo de dos horas:
  -- eso es lo que dejan tres viajes en balde, y es justo lo que hay que ver.
  if v.margen is distinct from 9.00 then
    raise exception 'El margen tenía que ser 9,00 y es %', v.margen;
  end if;
end $$;

-- ---- 4. Una asistencia SIN viajes en balde no cambia de importe ---------
-- Esto es lo que protege al histórico: las visitas de siempre no tienen filas
-- en aviso_baldes, así que el bucle suma cero y su importe es el de antes.
insert into public.avisos (id, tipo, estado, cliente_id, horas, num_tecnicos, ruta, cerrado)
  values ('aaaa0000-0000-0000-0000-00000000000c', 'averia', 'cerrado',
          'aaaa0000-0000-0000-0000-000000000001', 2, 1, 'ruta2', now())
  on conflict (id) do update set horas = 2, cerrado = now();

select public.valorar_aviso('aaaa0000-0000-0000-0000-00000000000c');

do $$
declare v public.valoraciones%rowtype;
begin
  select * into v from public.valoraciones
   where aviso_id = 'aaaa0000-0000-0000-0000-00000000000c';
  -- 2 h x 45 = 90,00 de mano de obra + 45,00 de ruta 2 = 135,00
  if v.imp_total is distinct from 135.00 then
    raise exception 'Una visita normal tenía que seguir valiendo 135,00 y vale %', v.imp_total;
  end if;
  -- coste: 2 h x 22 = 44,00 + 18,00 de la ruta = 62,00
  if v.coste_total is distinct from 62.00 then
    raise exception 'El coste de una visita normal tenía que seguir siendo 62,00 y es %', v.coste_total;
  end if;
end $$;

-- ---- 5. Borrar la asistencia se lleva sus viajes ------------------------
-- Si no, quedarían filas apuntando a una asistencia que ya no existe y el
-- panel de la oficina enseñaría «Asistencia borrada» para siempre.
do $$
declare n int;
begin
  delete from public.avisos where id = 'aaaa0000-0000-0000-0000-00000000000b';
  select count(*) into n from public.aviso_baldes
   where aviso_id = 'aaaa0000-0000-0000-0000-00000000000b';
  if n <> 0 then
    raise exception 'Al borrar la asistencia tenían que irse sus % viajes, y siguen ahí', n;
  end if;
end $$;

-- ---- Limpieza -----------------------------------------------------------
-- Los perfiles de la prueba se van también: si se quedaran, la siguiente
-- prueba de permisos se encontraría gente que ella no ha creado.
delete from public.avisos where id = 'aaaa0000-0000-0000-0000-00000000000c';
delete from public.clientes where id = 'aaaa0000-0000-0000-0000-000000000001';
delete from public.perfiles where id in ('cccc0000-0000-0000-0000-000000000001',
                                         'cccc0000-0000-0000-0000-000000000002');
