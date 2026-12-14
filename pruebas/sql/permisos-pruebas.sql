-- ============================================================================
-- QUIÉN LLEGA A QUÉ                               Safe2door · 13-12-2026
-- ============================================================================
-- Esta prueba existe porque el agujero que tapó servidor/permisos.sql estuvo
-- meses ahí sin que nada lo dijera: 24 vistas y 60 funciones abiertas al
-- visitante sin identificar. No lo vio nadie porque ninguna prueba miraba los
-- permisos, y por la pantalla no se nota.
--
-- Lo que se comprueba aquí no es que el código esté escrito de cierta manera,
-- sino que la base de datos CONTESTA que no. Y se comprueba además que la
-- aplicación sigue pudiendo con lo suyo: una prueba que solo cierre puertas
-- acabaría cerrando la de casa.
-- ============================================================================

do $$
declare
  v_mal      text[] := '{}';
  v_n        int;
  v_lista    text;
  publicas   text[] := array['ficha_publica', 'aviso_publico', 'presupuesto_publico',
                             'contrato_publico', 'responder_presupuesto'];
begin

  -- ---- 1. Ninguna vista abierta al visitante sin identificar ----
  -- Una vista se salta la seguridad por filas de las tablas que lee, así que
  -- una vista abierta a anon es una ventana a datos tapados. Este es el fallo
  -- concreto que se encontró: impagados enseñaba cliente, factura, importe y
  -- días de retraso a cualquiera con la clave de la página.
  -- Se pregunta al catálogo por el identificador interno de cada vista y no
  -- por su nombre compuesto a mano: Postgres no garantiza el orden en que
  -- comprueba las condiciones, así que con information_schema.views y un
  -- 'public.'||nombre llegaba a preguntar por «public.pg_shadow», que es una
  -- vista del propio Postgres y no está en public. Reventaba la prueba sin que
  -- hubiera nada mal en los permisos. (13-12-2026)
  select count(*), string_agg(c.relname, ', ' order by c.relname)
    into v_n, v_lista
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('v', 'm')
     and has_table_privilege('anon', c.oid, 'select');
  if v_n > 0 then
    raise exception 'Hay % vista(s) que puede leer cualquiera sin identificarse: %', v_n, v_lista;
  end if;
  raise notice 'ninguna vista se deja leer sin identificarse';

  -- Y tampoco escribir: a una vista no se le escribe nunca, y Supabase reparte
  -- permisos de INSERT, UPDATE, DELETE y TRUNCATE sobre ellas al crearlas.
  select count(*), string_agg(c.relname, ', ' order by c.relname)
    into v_n, v_lista
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('v', 'm')
     and (has_table_privilege('anon', c.oid, 'insert')
       or has_table_privilege('anon', c.oid, 'update')
       or has_table_privilege('anon', c.oid, 'delete'));
  if v_n > 0 then
    raise exception 'Hay % vista(s) que puede escribir cualquiera sin identificarse: %', v_n, v_lista;
  end if;
  raise notice 'ni escribir en ninguna';

  -- ---- 2. Solo las cinco funciones públicas, y son las de siempre ----
  -- Las cinco piden el token que va en el QR de la puerta o en el enlace del
  -- correo. Si mañana aparece una sexta, esta prueba lo dice, y entonces o se
  -- quita el permiso o se añade aquí a conciencia y con su motivo escrito.
  select count(*), string_agg(p.proname, ', ' order by p.proname)
    into v_n, v_lista
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.prokind = 'f'
     and has_function_privilege('anon', p.oid, 'execute')
     and not (p.proname = any (publicas))
     -- Las de pgcrypto y demás extensiones no son nuestras: se reconocen por
     -- su dependencia, no por el nombre. (13-12-2026)
     and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e');
  if v_n > 0 then
    raise exception 'Hay % función(es) que puede llamar cualquiera sin identificarse: %', v_n, v_lista;
  end if;
  raise notice 'solo las cinco funciones públicas se dejan llamar sin identificarse';

  -- Y que las cinco sigan abiertas: si se cierran, el cliente deja de poder
  -- escanear la etiqueta de su puerta y de abrir su presupuesto. Cerrar de más
  -- rompe el negocio tan rápido como abrir de más.
  -- Solo se juzgan las que EXISTEN en esta base. Esta prueba se ejecuta sobre
  -- la base montada con los ficheros sueltos de servidor/, y ahí no están
  -- ficha_publica, aviso_publico ni contrato_publico: no las crea ningún
  -- fichero, solo viven dentro del instalador (encontrado el 13-12-2026, el
  -- mismo caso que valorar_aviso el 01-11-2026). Confundir «no está aquí» con
  -- «la han cerrado» haría saltar la prueba por algo que no es.
  select count(*), string_agg(x, ', ' order by x)
    into v_n, v_lista
    from unnest(publicas) as x
   where exists (
     select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = x)
     and not exists (
     select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = x
        and has_function_privilege('anon', p.oid, 'execute'));
  if v_n > 0 then
    raise exception 'Estas funciones públicas se han quedado cerradas y el cliente '
      'ya no puede usar su QR ni su enlace: %', v_lista;
  end if;

  -- Y se dice cuáles no están, que no es un fallo de permisos pero conviene
  -- tenerlo a la vista: una función que solo existe dentro del instalador no se
  -- puede corregir tocando ningún fichero.
  select count(*), string_agg(x, ', ' order by x)
    into v_n, v_lista
    from unnest(publicas) as x
   where not exists (
     select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = x);
  if v_n > 0 then
    raise notice 'las públicas que SÍ están siguen abiertas (no las monta ningún fichero suelto: %)', v_lista;
  else
    raise notice 'y las cinco siguen abiertas, que el cliente las necesita';
  end if;

  -- ---- 3. La aplicación sigue pudiendo con lo suyo ----
  -- El técnico y la oficina entran identificados: son el rol authenticated.
  -- El catálogo de material lo lee el técnico desde una vista, porque la tabla
  -- de artículos lleva los precios y a esa no llega.
  foreach v_lista in array array['catalogo', 'existencias_material', 'bajas_material']
  loop
    if not exists (
      select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relname = v_lista
         and has_table_privilege('authenticated', c.oid, 'select'))
    then
      v_mal := v_mal || ('la aplicación ya no puede leer '||v_lista);
    end if;
  end loop;
  if array_length(v_mal, 1) > 0 then
    raise exception 'Se ha cerrado de más: %', array_to_string(v_mal, '; ');
  end if;
  raise notice 'la aplicación sigue leyendo el catálogo, las existencias y las bajas';

  -- Y las funciones las sigue llamando quien está dentro. avisar_grupo es la
  -- excepción a propósito: se dispara sola al guardar, con los permisos de su
  -- dueño, y nadie la llama a pelo.
  foreach v_lista in array array['valorar_aviso', 'resumen_gestion', 'crear_expediente',
                                 'enviar_presupuesto', 'borrar_cliente']
  loop
    -- Igual que arriba: solo se juzga lo que existe en esta base. Varias de
    -- estas funciones solo viven dentro del instalador.
    if exists (
      select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname = v_lista)
       and not exists (
      select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname = v_lista
         and has_function_privilege('authenticated', p.oid, 'execute'))
    then
      raise exception 'Se ha cerrado de más: la aplicación ya no puede llamar a %', v_lista;
    end if;
  end loop;
  raise notice 'y las funciones las sigue llamando quien ha entrado con su clave';

  -- ---- 4. El guardia de las vistas nuevas está puesto ----
  -- Sin esto, la vista número 28 vuelve a nacer abierta: el permiso lo da
  -- Supabase solo, no lo escribe nadie.
  if not exists (select 1 from pg_event_trigger where evtname = 'tr_vista_sin_anonimo') then
    raise exception 'Falta el disparador que cierra las vistas nuevas: la siguiente '
      'vista que se cree volverá a quedar abierta a cualquiera';
  end if;
  raise notice 'y el guardia de las vistas nuevas está puesto';

end $$;

-- ---- 5. Que el guardia funcione de verdad, no que exista ----
-- Se crea una vista a propósito y se mira si nace cerrada. Es la diferencia
-- entre comprobar que el extintor está colgado y comprobar que sale agua.
create view public.prueba_del_guardia as select 1 as uno;
do $$
begin
  if has_table_privilege('anon', 'public.prueba_del_guardia'::regclass, 'select') then
    raise exception 'El disparador está puesto pero no hace su trabajo: una vista '
      'recién creada sigue abierta a cualquiera sin identificarse';
  end if;
  raise notice 'una vista recién creada nace cerrada: el guardia funciona';
end $$;
drop view public.prueba_del_guardia;

-- ---- 6. Quién sale administrador al darse de alta ----
-- Antes esto lo decidía el navegador comparando el correo con el de Ariza, y la
-- política de alta solo comprobaba la identidad, no el rol: quien supiera algo
-- de esto podía pedirse 'admin'. Ahora lo impone la base.
do $$
declare
  v_uno uuid := '11111111-1111-1111-1111-111111111111';
  v_dos uuid := '22222222-2222-2222-2222-222222222222';
  v_rol text;
  v_habia int;
begin
  if not exists (select 1 from pg_trigger where tgname = 'tr_rol_del_alta') then
    raise exception 'falta el disparador que decide el rol al darse de alta';
  end if;

  select count(*) into v_habia from public.perfiles;

  -- Como una persona usando la aplicación: hay sesión.
  perform set_config('request.jwt.claim.sub', v_uno::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  -- Pide 'admin' descaradamente. Si ya hay fichas, no cuela.
  insert into public.perfiles (id, nombre, rol) values (v_uno, 'Quien lo intenta', 'admin');
  select rol into v_rol from public.perfiles where id = v_uno;

  if v_habia = 0 then
    if v_rol <> 'admin' then
      raise exception 'el primero de una instalación tiene que salir admin, y ha salido %', v_rol;
    end if;
    raise notice 'el primero que entra en una instalación sale administrador';
  else
    if v_rol <> 'tecnico' then
      raise exception 'alguien se ha podido dar de alta como % habiendo ya fichas', v_rol;
    end if;
    raise notice 'nadie se da de alta con el rol que le apetece: sale técnico';
  end if;

  -- El siguiente, con fichas ya puestas, sale técnico pida lo que pida.
  perform set_config('request.jwt.claim.sub', v_dos::text, true);
  insert into public.perfiles (id, nombre, rol) values (v_dos, 'El siguiente', 'admin');
  select rol into v_rol from public.perfiles where id = v_dos;
  if v_rol <> 'tecnico' then
    raise exception 'el segundo se ha dado de alta como % pidiéndolo', v_rol;
  end if;
  raise notice 'y el siguiente sale técnico aunque pida ser administrador';

  -- Un script de administración (sin sesión) sí reparte roles: una migración no
  -- puede verse pisada por esto.
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claim.role', '', true);
  update public.perfiles set rol = 'oficina' where id = v_dos;
  delete from public.perfiles where id = v_dos;
  insert into public.perfiles (id, nombre, rol) values (v_dos, 'Puesto a mano', 'oficina');
  select rol into v_rol from public.perfiles where id = v_dos;
  if v_rol <> 'oficina' then
    raise exception 'un script de administración no ha podido poner el rol: salió %', v_rol;
  end if;
  raise notice 'y un script de administración sí reparte los roles que quiera';

  delete from public.perfiles where id in (v_uno, v_dos);
end $$;

select 'Los permisos están como tienen que estar.' as resultado;
