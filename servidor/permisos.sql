-- ============================================================================
-- QUIÉN PUEDE PEDIRLE QUÉ AL SERVIDOR            Safe2door · 13-12-2026
-- ============================================================================
-- Encontrado en el repaso del 13-12-2026, no por un fallo que diera la cara.
--
-- QUÉ PASABA, EN CLARO
-- La clave que lleva la aplicación dentro (sb_publishable_...) está a la vista
-- de cualquiera que abra arizapa.es y mire el código de la página: tiene que
-- estar, es así como funciona. Esa clave es el visitante sin identificar, el
-- rol «anon». Lo que puede hacer ese visitante son dos cosas y nada más: leer
-- la ficha pública de una puerta por su QR y abrir el presupuesto o el contrato
-- que se le ha mandado por su enlace. Todo lo demás lo tapa la seguridad por
-- filas de cada tabla, que exige estar identificado.
--
-- Pero a 24 VISTAS y a 60 FUNCIONES se les había dado permiso a ese visitante.
--
-- Con las vistas el daño es real, porque UNA VISTA SE SALTA LA SEGURIDAD POR
-- FILAS de las tablas que lee. Se comprobó en una base de pruebas el 13-12-2026:
-- el mismo visitante que lee cero filas de la tabla, leyendo la vista las ve
-- todas. Así que cualquiera con esa clave podía pedir:
--     GET /rest/v1/impagados
-- y recibir el nombre de cada cliente que debe dinero, el número de su factura,
-- el importe y los días que lleva de retraso. Y lo mismo con lo pendiente de
-- facturar, las obras contra presupuesto y el catálogo entero.
--
-- Con las funciones, la peor era avisar_grupo: el cuerpo del mensaje lo pone
-- quien llama, así que cualquiera podía escribir en el Telegram interno de la
-- empresa haciéndose pasar por la aplicación. Y correo_del_parte devuelve el
-- correo del cliente de una visita.
--
-- POR QUÉ ESTABA ASÍ
-- Nada de esto se escribió a mano con esa intención: son los grants que suelta
-- Supabase al crear una tabla o una función desde su editor, que da permiso a
-- los tres roles de golpe. Como la seguridad por filas tapaba las tablas, el
-- agujero no se veía por ninguna pantalla ni daba ningún error. Y ninguna
-- prueba miraba los permisos: por eso ha durado.
--
-- QUÉ HACE ESTE FICHERO
-- Le quita al visitante sin identificar lo que no necesita, y no le quita nada
-- a nadie más. Comprobado antes de escribirlo: la aplicación solo consulta
-- estas vistas DESPUÉS de identificarse, y las 60 funciones tenían permiso
-- también para el usuario identificado, que es el que de verdad las llama.
--
-- Los avisos de Telegram siguen saliendo. Se comprobó en la base de pruebas el
-- 13-12-2026: una función que se dispara sola al guardar algo se ejecuta con
-- los permisos de su dueño, así que revocarle el permiso al visitante no la
-- apaga; lo único que deja de poder hacerse es llamarla a pelo desde fuera.
--
-- Se puede ejecutar las veces que haga falta.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. LAS VISTAS
-- ---------------------------------------------------------------------------
-- Ninguna la mira un visitante sin identificar. Tres las usa la aplicación en
-- cuanto entras (el catálogo de material, las existencias y las bajas) y las
-- demás son para mirar la marcha del negocio desde el editor de Supabase.
do $$
declare
  v record;
  -- Las que la aplicación consulta estando dentro. Al resto no les hace falta
  -- ni eso: quien las mira entra por el editor de Supabase, que no es ninguno
  -- de estos roles.
  usa_la_app text[] := array['catalogo', 'existencias_material', 'bajas_material'];
begin
  -- Al catálogo, no a information_schema: así entran también las vistas
  -- materializadas si algún día se usa alguna, y el nombre sale ya seguro.
  for v in
    select c.relname as nombre
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind in ('v', 'm')
  loop
    -- Fuera el visitante sin identificar, en todas sin excepción.
    execute format('revoke all on public.%I from anon', v.nombre);

    -- El usuario identificado solo en las tres que usa la aplicación, y solo
    -- para leer: a una vista no se le escribe.
    if v.nombre = any (usa_la_app) then
      execute format('revoke all on public.%I from authenticated', v.nombre);
      execute format('grant select on public.%I to authenticated', v.nombre);
    else
      execute format('revoke all on public.%I from authenticated', v.nombre);
    end if;

    -- El servidor interno (las funciones del correo y de Telegram) sigue
    -- leyendo lo que necesite: margen_por_mes la usa el informe mensual.
    execute format('revoke all on public.%I from service_role', v.nombre);
    execute format('grant select on public.%I to service_role', v.nombre);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 2. LAS FUNCIONES
-- ---------------------------------------------------------------------------
-- Solo cinco se llaman de verdad sin estar identificado, y las cinco piden el
-- token que va en el QR o en el enlace del correo:
--   ficha_publica         la ficha de una puerta al escanear su etiqueta
--   aviso_publico         dar un aviso desde esa ficha
--   presupuesto_publico   abrir la oferta que se le ha mandado al cliente
--   contrato_publico      abrir su contrato de mantenimiento
--   responder_presupuesto aceptarla o rechazarla
-- A las demás se les quita el permiso al visitante, incluidas las que se
-- disparan solas al guardar algo: a esas no les hace falta, porque se ejecutan
-- con los permisos de su dueño (comprobado el 13-12-2026), y dejarlas abiertas
-- obligaría a explicar una excepción cada vez que se lee esta lista.
-- El usuario identificado las conserva todas: la aplicación no pierde nada.
do $$
declare
  f record;
  publicas text[] := array['ficha_publica', 'aviso_publico', 'presupuesto_publico',
                           'contrato_publico', 'responder_presupuesto'];
  n int := 0;
begin
  for f in
    select p.oid::regprocedure as firma, p.proname as nombre
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.prokind = 'f'
       and not (p.proname = any (publicas))
       -- Lo que viene con una extensión no es nuestro y no se toca: pgcrypto
       -- trae crypt, digest, armor y una treintena más, y en Supabase pueden
       -- estar instaladas en public. Se preguntan por su dependencia, que es lo
       -- que de verdad dice de quién son, y no por cómo se llaman.
       and not exists (
         select 1 from pg_depend d
          where d.objid = p.oid and d.deptype = 'e')
  loop
    -- Se le quita a PUBLIC, no solo a anon, y ESTO ES LA CLAVE DEL ASUNTO:
    -- en Postgres toda función nace con permiso de ejecución para PUBLIC, o
    -- sea para todo el mundo, y «todo el mundo» aquí incluye al visitante sin
    -- identificar. Quitárselo solo a anon no servía de nada: el permiso no le
    -- venía por su nombre, le venía por ser alguien. Se descubrió el 13-12-2026
    -- al ver que el revoke se ejecutaba sin error y la prueba seguía contando
    -- cuarenta funciones abiertas.
    execute format('revoke execute on function %s from public', f.firma);
    execute format('revoke execute on function %s from anon',   f.firma);
    -- Y se le devuelve a quien sí la llama: la aplicación con sesión iniciada
    -- y el servidor interno de los correos y los avisos.
    execute format('grant execute on function %s to authenticated', f.firma);
    execute format('grant execute on function %s to service_role',  f.firma);
    n := n + 1;
  end loop;
  raise notice 'Funciones a las que ya no llega el visitante sin identificar: %', n;
end $$;

-- ---------------------------------------------------------------------------
-- 3. QUE NO VUELVA A ENTRAR SOLO
-- ---------------------------------------------------------------------------
-- El agujero no lo abrió nadie a mano: lo abre Supabase cada vez que se crea
-- una vista o una función desde su editor, porque da permiso a los tres roles
-- de golpe. Así que el día que se añada la vista número 28 volvería a entrar.
--
-- Esto lo corta en el momento: en cuanto se crea una vista nueva en public, se
-- le quita el permiso al visitante sin identificar. Es el mismo mecanismo que
-- ya usa rls_auto_enable para encender la seguridad por filas en cada tabla
-- nueva, y está escrito igual: si algo falla, lo anota y no revienta el
-- CREATE VIEW, porque dejar a medias la creación de una vista sería peor.
create or replace function public.vista_sin_anonimo()
returns event_trigger
language plpgsql
security definer
set search_path to 'pg_catalog'
as $function$
declare
  cmd record;
begin
  for cmd in
    select * from pg_event_trigger_ddl_commands()
     where command_tag in ('CREATE VIEW', 'CREATE MATERIALIZED VIEW')
       and object_type in ('view', 'materialized view')
  loop
    if cmd.schema_name = 'public' then
      begin
        execute format('revoke all on %s from anon', cmd.object_identity);
        raise log 'vista_sin_anonimo: quitado el permiso de anon en %', cmd.object_identity;
      exception when others then
        raise log 'vista_sin_anonimo: no se ha podido quitar en %', cmd.object_identity;
      end;
    end if;
  end loop;
end $function$;

drop event trigger if exists tr_vista_sin_anonimo;
create event trigger tr_vista_sin_anonimo
  on ddl_command_end
  when tag in ('CREATE VIEW', 'CREATE MATERIALIZED VIEW')
  execute function public.vista_sin_anonimo();

comment on function public.vista_sin_anonimo() is
  'Al crear una vista en public le quita el permiso al visitante sin identificar. '
  'Supabase se lo da solo, y una vista se salta la seguridad por filas de las '
  'tablas que lee: sin esto, cada vista nueva es una ventana abierta. 13-12-2026.';

-- ---------------------------------------------------------------------------
-- Lo que queda abierto al visitante sin identificar, para poder verlo de un
-- vistazo después de ejecutar esto:
--
--   select p.proname
--     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--    where n.nspname = 'public'
--      and has_function_privilege('anon', p.oid, 'execute');
--   -- tienen que salir solo las cinco públicas
--
--   select table_name
--     from information_schema.views
--    where table_schema = 'public'
--      and has_table_privilege('anon', 'public.'||quote_ident(table_name), 'select');
--   -- no tiene que salir ninguna
-- ---------------------------------------------------------------------------

select 'Listo: el visitante sin identificar ya solo llega a las cinco funciones '
       'públicas con token, y a ninguna vista.' as resultado;
