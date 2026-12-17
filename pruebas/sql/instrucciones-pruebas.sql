-- ============================================================================
-- LO QUE HAY QUE HACER: quién lo pone y quién lo ve   Safe2door · 17-12-2026
-- ============================================================================
-- DAVID, 17-12-2026, al elegir cómo se monta: «la oficina, al crear o asignar».
-- O sea: el técnico LO VE pero no lo pone. Y ese reparto no se puede dejar a la
-- pantalla, porque la pantalla se la salta cualquiera que sepa pulsar F12: lo
-- tiene que sostener la base.
--
-- También se comprueba lo que NO debe pasar: que una instrucción de la oficina
-- acabe saliendo en el parte que firma el cliente. Las fotos del parte son las
-- del técnico (encontrado, hecho, sustituido); las instrucciones son otra cosa
-- y se distinguen por la etapa.
-- ============================================================================
\set ON_ERROR_STOP on

do $$
declare
  v_jefe    uuid := gen_random_uuid();
  v_tecnico uuid := gen_random_uuid();
  v_aviso   uuid;
  v_cli     uuid;
  v_foto    uuid;
  v_n       int;
  v_texto   text;
  v_bien    boolean;
begin
  raise notice '';
  raise notice '── Lo que hay que hacer: fotos y audios de la oficina ──';

  -- Un cliente, una asistencia y dos personas: quien manda y quien va.
  insert into public.clientes (nombre) values ('Cliente de la prueba')
    returning id into v_cli;
  insert into public.avisos (cliente_id, tipo, estado, descripcion)
    values (v_cli, 'averia', 'abierto', 'La corredera no cierra')
    returning id into v_aviso;
  insert into public.perfiles (id, nombre, rol) values (v_jefe, 'La oficina', 'oficina');
  insert into public.perfiles (id, nombre, rol) values (v_tecnico, 'El técnico', 'tecnico');

  -- ---------------------------------------------------------------------
  -- 1. Las columnas están
  -- ---------------------------------------------------------------------
  select count(*) into v_n from information_schema.columns
   where table_schema = 'public' and table_name = 'fotos'
     and column_name in ('clase','segundos');
  if v_n <> 2 then
    raise exception 'FALLA: faltan las columnas clase y segundos (hay %)', v_n;
  end if;
  raise notice '  OK   la tabla guarda la clase y la duración';

  -- La etapa nueva se admite, y una inventada no.
  begin
    insert into public.fotos (aviso_id, ruta, etapa, clase)
      values (v_aviso, 'x/1.jpg', 'instruccion', 'foto') returning id into v_foto;
    raise notice '  OK   se admite la etapa «instruccion»';
  exception when others then
    raise exception 'FALLA: no se admite la etapa instruccion → %', sqlerrm;
  end;

  v_bien := false;
  begin
    insert into public.fotos (aviso_id, ruta, etapa) values (v_aviso, 'x/2.jpg', 'inventada');
  exception when check_violation then v_bien := true;
  end;
  if not v_bien then
    raise exception 'FALLA: se cuela una etapa que no existe';
  end if;
  raise notice '  OK   y una etapa inventada se rechaza';

  v_bien := false;
  begin
    insert into public.fotos (aviso_id, ruta, etapa, clase)
      values (v_aviso, 'x/3.mp4', 'instruccion', 'video');
  exception when check_violation then v_bien := true;
  end;
  if not v_bien then
    raise exception 'FALLA: se admite clase «video», y David dijo que vídeo no';
  end if;
  raise notice '  OK   «video» no es una clase válida: fotos y audio, nada más';

  -- ---------------------------------------------------------------------
  -- 2. Las fotos de antes no se quedan sin clase
  -- ---------------------------------------------------------------------
  select count(*) into v_n from public.fotos where clase is null;
  if v_n <> 0 then
    raise exception 'FALLA: % fotos sin clase tras la migración', v_n;
  end if;
  raise notice '  OK   las fotos que ya había quedan como clase «foto»';

  -- ---------------------------------------------------------------------
  -- 3. LO QUE IMPORTA: quién puede poner una instrucción
  -- ---------------------------------------------------------------------
  -- Antes que nada, que el disparador esté puesto: sin él todo lo de abajo
  -- pasaría igual y la prueba diría que sí sin comprobar nada.
  if not exists (select 1 from pg_trigger
                  where tgrelid = 'public.fotos'::regclass
                    and tgname = 'tr_instruccion_solo_gestion' and not tgisinternal) then
    raise exception 'FALLA: no está el disparador tr_instruccion_solo_gestion';
  end if;
  raise notice '  OK   el disparador está puesto';

  -- Y que el banco sepa distinguir a un técnico de la oficina. Esto no es un
  -- detalle: el 17-12-2026 esta prueba dijo que el técnico podía poner
  -- instrucciones, y no era el disparador, era que es_gestion() en el banco
  -- devolvía «true» a cualquiera. Una prueba de permisos sobre un banco que
  -- dice que sí a todo no comprueba nada, así que se comprueba el banco.
  perform set_config('request.jwt.claim.sub', v_tecnico::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  if public.es_gestion() then
    raise exception 'FALLA: en este banco es_gestion() le dice que sí a un técnico. '
      'Alguna prueba anterior la ha dejado devolviendo «true»: así no se puede '
      'comprobar quién puede hacer qué.';
  end if;
  raise notice '  OK   y el banco distingue a un técnico de la oficina';

  -- La oficina, sí.
  perform set_config('request.jwt.claim.sub', v_jefe::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  begin
    insert into public.fotos (aviso_id, ruta, etapa, clase, segundos)
      values (v_aviso, 'instrucciones/'||v_aviso||'/audio.webm', 'instruccion', 'audio', 38);
    raise notice '  OK   LA OFICINA PUEDE DEJAR UN AUDIO';
  exception when others then
    raise exception 'FALLA: la oficina no puede poner una instrucción → %', sqlerrm;
  end;

  -- El técnico, no.
  perform set_config('request.jwt.claim.sub', v_tecnico::text, true);
  v_bien := false;
  begin
    insert into public.fotos (aviso_id, ruta, etapa, clase)
      values (v_aviso, 'instrucciones/'||v_aviso||'/colada.jpg', 'instruccion', 'foto');
  exception when others then
    v_bien := true; v_texto := sqlerrm;
  end;
  if not v_bien then
    raise exception 'FALLA: EL TÉCNICO PUEDE PONER INSTRUCCIONES, y David dijo que las pone la oficina';
  end if;
  raise notice '  OK   EL TÉCNICO NO PUEDE PONERLAS';
  if v_texto not like '%la oficina%' then
    raise exception 'FALLA: el aviso no explica de quién es esto → %', v_texto;
  end if;
  raise notice '  OK   y el aviso le dice dónde van las suyas';

  -- Pero sus propias fotos de la visita sí, que son las de siempre.
  begin
    insert into public.fotos (aviso_id, ruta, etapa, clase)
      values (v_aviso, 'visita/'||v_aviso||'/encontrado.jpg', 'encontrado', 'foto');
    raise notice '  OK   PERO SUS FOTOS DE LA VISITA SIGUE PONIÉNDOLAS ÉL';
  exception when others then
    raise exception 'FALLA: el técnico ya no puede hacer fotos del parte → %', sqlerrm;
  end;

  -- Y tampoco puede borrar una instrucción de la oficina.
  v_bien := false;
  begin
    delete from public.fotos where id = v_foto;
  exception when others then v_bien := true;
  end;
  if not v_bien then
    raise exception 'FALLA: el técnico borra las instrucciones de la oficina';
  end if;
  raise notice '  OK   ni borrarlas';

  -- Ni cambiarlas de sitio poniéndoles otra etapa.
  v_bien := false;
  begin
    update public.fotos set etapa = 'otra' where id = v_foto;
  exception when others then v_bien := true;
  end;
  if not v_bien then
    raise exception 'FALLA: el técnico cambia la etapa de una instrucción';
  end if;
  raise notice '  OK   ni cambiarles la etapa para sacarlas de ahí';

  -- La oficina sí las borra: es la que se equivoca al subirlas.
  perform set_config('request.jwt.claim.sub', v_jefe::text, true);
  begin
    delete from public.fotos where id = v_foto;
    raise notice '  OK   la oficina sí puede quitar la que subió mal';
  exception when others then
    raise exception 'FALLA: la oficina no puede borrar su propia instrucción → %', sqlerrm;
  end;

  -- ---------------------------------------------------------------------
  -- 4. Que no se cuelen en el parte del cliente
  -- ---------------------------------------------------------------------
  select count(*) into v_n from public.fotos
   where aviso_id = v_aviso and etapa in ('encontrado','hecho','sustituido','otra');
  if v_n <> 1 then
    raise exception 'FALLA: en el parte hay % fotos y debería haber 1 (la del técnico)', v_n;
  end if;
  raise notice '  OK   EN EL PARTE DEL CLIENTE SOLO ESTÁ LA FOTO DEL TÉCNICO';

  select count(*) into v_n from public.fotos
   where aviso_id = v_aviso and etapa = 'instruccion';
  if v_n <> 1 then
    raise exception 'FALLA: quedan % instrucciones y debería quedar 1 (el audio)', v_n;
  end if;
  raise notice '  OK   y el audio de la oficina queda aparte, en su etapa';

  -- Un script de administración, sin sesión de usuario, tiene que poder.
  perform set_config('request.jwt.claim.sub', '', true);
  begin
    insert into public.fotos (aviso_id, ruta, etapa, clase)
      values (v_aviso, 'instrucciones/'||v_aviso||'/siembra.jpg', 'instruccion', 'foto');
    raise notice '  OK   un script de administración puede sembrarlas';
  exception when others then
    raise exception 'FALLA: la siembra del banco no puede crear instrucciones → %', sqlerrm;
  end;

  raise notice '  Todo correcto.';
end $$;
