-- ============================================================================
-- Pruebas de la papelera y de quién puede borrar
--
-- POR QUÉ EXISTEN
-- El 24-12-2026 desapareció una oferta aceptada y no hubo forma de saber quién
-- la borró: un borrado no dejaba rastro en ninguna parte. Buscando por dónde se
-- pudo ir apareció algo peor: CUALQUIER TÉCNICO podía borrar una puerta, y
-- borrarla se lleva en cascada sus avisos, sus fotos, sus componentes, sus
-- documentos y su expediente. Una cascada no pregunta por las políticas de la
-- tabla de al lado, así que la protección de los avisos (solo el administrador
-- los borra) se saltaba entera por ese camino.
--
-- Esto es justo lo que no se puede comprobar «probándolo por encima»: hay que
-- ponerse en la piel de un técnico y de la oficina, y mirar qué deja hacer el
-- servidor a cada uno.
--
-- Lo que fija:
--   1. Que el banco distingue de verdad a un técnico de la oficina.
--   2. Que un técnico NO puede borrar una puerta y la oficina sí.
--   3. Que una puerta con historial no se borra, la borre quien la borre.
--   4. Que una puerta recién dada de alta y vacía sí se puede borrar.
--   5. Que lo borrado queda en la papelera con quién y cuándo.
--   6. Que al borrar una oferta, sus líneas también quedan guardadas.
--   7. Que reponer devuelve la fila tal cual estaba.
--   8. Que no se repone dos veces ni encima de algo que ya existe.
--   9. Que solo el administrador repone.
--  10. Que una puerta archivada deja de pedir revisiones.
-- ============================================================================

do $$
declare
  v_tec  uuid := 'dddd0000-0000-0000-0000-000000000001';
  v_ofi  uuid := 'dddd0000-0000-0000-0000-000000000002';
  v_cli  uuid := 'dddd0000-0000-0000-0000-000000000003';
  v_pu1  uuid := 'dddd0000-0000-0000-0000-000000000011';  -- con historial
  v_pu2  uuid := 'dddd0000-0000-0000-0000-000000000012';  -- recién dada de alta
  v_pu3  uuid := 'dddd0000-0000-0000-0000-000000000013';  -- para archivar
  v_pre  uuid := 'dddd0000-0000-0000-0000-000000000021';
  v_bien boolean;
  v_n    int;
  v_pap  uuid;
  v_res  jsonb;
  v_tot  numeric;
begin
  -- ---- Los datos del caso ------------------------------------------------
  insert into public.perfiles (id, nombre, rol) values (v_ofi, 'La oficina', 'oficina')
    on conflict (id) do update set rol = 'oficina';
  insert into public.perfiles (id, nombre, rol) values (v_tec, 'El técnico', 'tecnico')
    on conflict (id) do update set rol = 'tecnico';
  insert into public.clientes (id, nombre) values (v_cli, 'Cliente de la papelera')
    on conflict (id) do nothing;

  insert into public.puertas (id, codigo, cliente_id, tipo)
    values (v_pu1, 'AR-9001', v_cli, 'Corredera') on conflict (id) do nothing;
  insert into public.puertas (id, codigo, cliente_id, tipo)
    values (v_pu2, 'AR-9002', v_cli, 'Corredera') on conflict (id) do nothing;
  /* La tercera lleva fecha de revisión, que es lo que el generador de
     preventivas mira. Esa columna solo la monta el instalador, así que en el
     banco de los ficheros de servidor/ puede no estar: si falta, el bloque 10
     se salta en vez de reventar. */
  insert into public.puertas (id, codigo, cliente_id, tipo)
    values (v_pu3, 'AR-9003', v_cli, 'Corredera') on conflict (id) do nothing;
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'puertas'
                and column_name = 'proxima_revision') then
    execute 'update public.puertas set proxima_revision = current_date where id = $1'
      using v_pu3;
  end if;
  -- la primera tiene una asistencia: eso es historial
  insert into public.avisos (puerta_id, cliente_id, tipo, estado)
    values (v_pu1, v_cli, 'averia', 'recibido');

  -- ---- 1. El banco distingue a un técnico de la oficina ------------------
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', v_tec::text, true);
  if public.es_gestion() then
    raise exception 'FALLA: en este banco es_gestion() le dice que sí a un técnico, '
      'así que no se puede comprobar quién borra qué.';
  end if;
  perform set_config('request.jwt.claim.sub', v_ofi::text, true);
  if not public.es_gestion() then
    raise exception 'FALLA: el banco no reconoce a la oficina como gestión';
  end if;
  raise notice '  OK   el banco distingue a un técnico de la oficina';

  -- ---- 2. Las políticas de puertas ---------------------------------------
  -- Se comprueban las políticas en sí: el banco ejecuta como dueño de las
  -- tablas y la seguridad por filas no le aplica, así que probar el delete
  -- «a pelo» diría que sí siempre. Lo que se mira es que la política de
  -- borrado exista y sea la de gestión, y que la vieja «for ALL» ya no esté.
  if exists (select 1 from pg_policies
              where schemaname = 'public' and tablename = 'puertas' and cmd = 'ALL') then
    raise exception 'FALLA: puertas sigue teniendo una política «for ALL», y ALL incluye borrar';
  end if;
  if not exists (select 1 from pg_policies
                  where schemaname = 'public' and tablename = 'puertas'
                    and cmd = 'DELETE' and qual like '%es_gestion%') then
    raise exception 'FALLA: el borrado de puertas no está limitado a la gestión';
  end if;
  if not exists (select 1 from pg_policies
                  where schemaname = 'public' and tablename = 'puertas'
                    and cmd = 'INSERT' and with_check like '%es_equipo%') then
    raise exception 'FALLA: el alta de puertas tiene que seguir siendo de todo el equipo';
  end if;
  raise notice '  OK   la puerta la da de alta el equipo y solo la borra la gestión';

  -- ---- 3. Una puerta con historial no se borra ---------------------------
  v_bien := false;
  begin
    delete from public.puertas where id = v_pu1;
  exception when others then
    v_bien := true;
    if sqlerrm not like '%istorial%' then
      raise exception 'FALLA: el error no dice qué historial tiene → %', sqlerrm;
    end if;
    if sqlerrm not like '%asistencia%' then
      raise exception 'FALLA: el error no dice QUÉ historial tiene → %', sqlerrm;
    end if;
  end;
  if not v_bien then
    raise exception 'FALLA: se ha borrado una puerta con asistencias, y se ha llevado su historial';
  end if;
  if not exists (select 1 from public.puertas where id = v_pu1) then
    raise exception 'FALLA: la puerta con historial ya no está';
  end if;
  raise notice '  OK   UNA PUERTA CON HISTORIAL NO SE BORRA, y el error dice qué hacer';

  -- ---- 4. Una recién dada de alta y vacía, sí ----------------------------
  delete from public.puertas where id = v_pu2;
  if exists (select 1 from public.puertas where id = v_pu2) then
    raise exception 'FALLA: no se ha podido borrar un alta vacía, y eso hay que poder deshacerlo';
  end if;
  raise notice '  OK   y un alta recién hecha y vacía sí se borra';

  -- ---- 5. Lo borrado queda en la papelera --------------------------------
  select id into v_pap from public.papelera
   where tabla = 'puertas' and fila_id = v_pu2 order by borrado_el desc limit 1;
  if v_pap is null then
    raise exception 'FALLA: la puerta borrada no ha quedado en la papelera';
  end if;
  if (select datos ->> 'codigo' from public.papelera where id = v_pap) is distinct from 'AR-9002' then
    raise exception 'FALLA: la papelera no ha guardado la fila entera';
  end if;
  if (select quien from public.papelera where id = v_pap) is distinct from 'La oficina' then
    raise exception 'FALLA: la papelera no ha apuntado QUIÉN lo borró (dice %)',
      (select quien from public.papelera where id = v_pap);
  end if;
  raise notice '  OK   LO BORRADO QUEDA EN LA PAPELERA, con la fila entera y con quién fue';

  -- ---- 6. Una oferta se lleva sus líneas a la papelera -------------------
  insert into public.presupuestos (id, cliente_id, titulo, estado, total)
    values (v_pre, v_cli, 'Oferta que va a desaparecer', 'aceptado', 1234.50);
  insert into public.presupuesto_lineas (presupuesto_id, descripcion, cantidad, precio)
    values (v_pre, 'Motor corredera 800 kg', 1, 700),
           (v_pre, 'Cuadro de maniobra', 1, 534.50);
  delete from public.presupuestos where id = v_pre;

  select count(*) into v_n from public.papelera
   where tabla = 'presupuesto_lineas'
     and (datos ->> 'presupuesto_id')::uuid = v_pre;
  if v_n <> 2 then
    raise exception 'FALLA: las dos líneas de la oferta tenían que quedar en la papelera, y hay %', v_n;
  end if;
  raise notice '  OK   y una oferta se lleva sus líneas a la papelera, para poder reponerla entera';

  -- ---- 7, 8 y 9. Reponer --------------------------------------------------
  select id into v_pap from public.papelera
   where tabla = 'presupuestos' and fila_id = v_pre limit 1;

  -- un técnico no repone
  perform set_config('request.jwt.claim.sub', v_tec::text, true);
  v_res := public.reponer_de_papelera(v_pap);
  if coalesce((v_res ->> 'ok')::boolean, false) then
    raise exception 'FALLA: un técnico ha podido reponer de la papelera';
  end if;
  -- la oficina tampoco: reponer es del administrador
  perform set_config('request.jwt.claim.sub', v_ofi::text, true);
  v_res := public.reponer_de_papelera(v_pap);
  if coalesce((v_res ->> 'ok')::boolean, false) then
    raise exception 'FALLA: la oficina ha podido reponer, y eso es del administrador';
  end if;
  raise notice '  OK   ni el técnico ni la oficina reponen: eso es del administrador';

  -- el administrador sí
  update public.perfiles set rol = 'admin' where id = v_ofi;
  v_res := public.reponer_de_papelera(v_pap);
  if not coalesce((v_res ->> 'ok')::boolean, false) then
    raise exception 'FALLA: el administrador no ha podido reponer → %', v_res;
  end if;
  select total into v_tot from public.presupuestos where id = v_pre;
  if v_tot is distinct from 1234.50 then
    raise exception 'FALLA: la oferta repuesta no vale lo que valía (% en vez de 1234,50)', v_tot;
  end if;
  if (select titulo from public.presupuestos where id = v_pre)
       is distinct from 'Oferta que va a desaparecer' then
    raise exception 'FALLA: la oferta repuesta ha perdido el título';
  end if;
  raise notice '  OK   EL ADMINISTRADOR REPONE, y la fila vuelve tal cual estaba';

  -- y no dos veces
  v_res := public.reponer_de_papelera(v_pap);
  if coalesce((v_res ->> 'ok')::boolean, false) then
    raise exception 'FALLA: se ha repuesto dos veces la misma fila';
  end if;
  if (v_res ->> 'motivo') is distinct from 'ya_repuesto' then
    raise exception 'FALLA: al reponer dos veces el motivo tenía que ser ya_repuesto y es %',
      (v_res ->> 'motivo');
  end if;
  raise notice '  OK   y no se repone dos veces';

  -- ---- 10. Una puerta archivada no pide revisiones -----------------------
  -- Antes de archivar, a esa puerta le toca revisión hoy, así que el generador
  -- la cogería. Después de archivarla, no.
  update public.puertas set archivada = true, archivada_el = now(),
         archivada_por = 'La oficina', archivada_motivo = 'Se retiró'
   where id = v_pu3;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'puertas'
                    and column_name = 'proxima_revision') then
    raise notice '  --   (las revisiones programadas no se prueban aquí: esta base no tiene proxima_revision)';
  else
  delete from public.avisos where puerta_id = v_pu3;
  perform public.generar_preventivas(30);
  select count(*) into v_n from public.avisos
   where puerta_id = v_pu3 and tipo = 'mantenimiento';
  if v_n <> 0 then
    raise exception 'FALLA: una puerta archivada ha generado % revisión(es) programada(s)', v_n;
  end if;
  -- y si se desarchiva, vuelve a pedirla
  update public.puertas set archivada = false where id = v_pu3;
  perform public.generar_preventivas(30);
  select count(*) into v_n from public.avisos
   where puerta_id = v_pu3 and tipo = 'mantenimiento';
  if v_n = 0 then
    raise exception 'FALLA: al volver a ponerla en servicio tenía que pedir revisión otra vez';
  end if;
  raise notice '  OK   UNA PUERTA ARCHIVADA NO PIDE REVISIONES, y al volver sí';
  end if;

  -- ---- Limpieza -----------------------------------------------------------
  perform set_config('request.jwt.claim.sub', '', true);
  delete from public.avisos    where cliente_id = v_cli;
  delete from public.presupuestos where cliente_id = v_cli;
  delete from public.puertas   where cliente_id = v_cli;
  delete from public.clientes  where id = v_cli;
  delete from public.perfiles  where id in (v_tec, v_ofi);
  delete from public.papelera  where (datos ->> 'cliente_id')::text = v_cli::text;
  raise notice '  Todo correcto.';
end $$;
