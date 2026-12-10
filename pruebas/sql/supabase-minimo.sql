-- ============================================================================
-- supabase-minimo.sql  ·  Una base de Supabase recién creada, y nada más
--                                                             10-12-2026
--
-- QUÉ ES ESTO Y POR QUÉ HACÍA FALTA
--
-- La prueba del instalador la escribí el 17-11-2026, después de que el
-- instalador del 14-11 se diera por bueno estando incompleto: le faltaban 18
-- tablas y 15 funciones. Pasó porque se probó CONTRA EL ANDAMIO, y el andamio
-- (sql/andamio.sql) crea a mano tablas de la aplicación —public.perfiles,
-- public.clientes y unas cuantas más— que son justo las que al instalador le
-- faltaban. Con esas tablas ya puestas, un instalador al que le falten no se
-- nota.
--
-- La prueba pedía este fichero. Y ESTE FICHERO NO EXISTÍA: se quedó sin
-- escribir y no se subió nunca. Lo encontró David el 10-12-2026 preguntando por
-- qué la suite decía « FALLA el mínimo de Supabase:» y debajo nada. Así que
-- durante tres semanas la prueba que vigila que el instalador esté completo no
-- se ejecutó NI UNA VEZ, y el instalador siguió comprobado solo contra lo que
-- tapaba el problema.
--
-- LA REGLA DE ESTE FICHERO, Y ES LA ÚNICA QUE IMPORTA
--
--   AQUÍ NO SE CREA NADA DEL ESQUEMA public. NUNCA.
--
-- Todo lo de public lo tiene que crear el instalador. Si alguna vez alguien
-- añade aquí una tabla de la aplicación «para que el instalador pase», habrá
-- vuelto a desactivar esta prueba y volveremos a 14 de noviembre. Lo que falte,
-- se arregla en el instalador.
--
-- QUÉ SÍ VA AQUÍ: lo que pone Supabase en cualquier proyecto nuevo, antes de
-- que nadie ejecute nada. Y solo lo que el instalador usa de ello, que se
-- comprobó leyéndolo:
--
--   · los tres roles: anon (128 permisos), authenticated (211), service_role (124)
--   · auth.uid(), en 19 políticas
--   · auth.users, en una función y en tres claves ajenas
--   · storage.buckets, donde inserta los siete almacenes de ficheros
--   · storage.objects, sobre la que crea 24 políticas
--   · net.http_post, que usan ocho funciones para avisar por correo y Telegram
--   · pgcrypto, por gen_random_uuid(), que sale 37 veces
--
-- Las extensiones pg_cron, pg_stat_statements, supabase_vault y uuid-ossp las
-- lista el instalador como comentario y no las usa en ninguna orden, así que
-- aquí tampoco están.
--
-- QUÉ NO ES ESTE FICHERO: no es una copia de Supabase ni pretende parecerse a
-- él por dentro. Las columnas de auth.users y de storage.objects son las que la
-- aplicación mira, no las que tiene Supabase de verdad, que son muchas más. Lo
-- que se prueba con esto es si al instalador le falta algo, no si Supabase
-- funciona.
-- ============================================================================

-- ---- Lo que hace falta para gen_random_uuid() ----
create extension if not exists pgcrypto;

-- ---- Los tres roles de Supabase ----
-- Sin ellos, los 463 «grant ... to» del instalador fallan en el primero.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin noinherit bypassrls;
  end if;
end $$;

-- ============================================================================
-- auth
-- ============================================================================
create schema if not exists auth;

-- auth.users. De ella cuelgan public.perfiles y dos columnas de
-- public.peticiones_material, y una función lee su email para saber si quien
-- entra es el administrador. Aquí van esas dos columnas y nada más.
create table if not exists auth.users (
  id    uuid primary key default gen_random_uuid(),
  email text
);

-- auth.uid(): quién está pidiendo las cosas. Es la pieza sobre la que se
-- sostienen las políticas de seguridad de la aplicación. En Supabase lo saca
-- del token; aquí, del ajuste que la prueba deja puesto.
create or replace function auth.uid() returns uuid
  language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;

create or replace function auth.role() returns text
  language sql stable as $$
    select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), 'anon')
  $$;

-- ============================================================================
-- storage
-- ============================================================================
create schema if not exists storage;

create table if not exists storage.buckets (
  id         text primary key,
  name       text not null,
  public     boolean not null default false,
  created_at timestamptz not null default now()
);

-- Las 24 políticas del instalador miran bucket_id, y alguna el dueño.
create table if not exists storage.objects (
  id         uuid primary key default gen_random_uuid(),
  bucket_id  text references storage.buckets(id),
  name       text,
  owner      uuid,
  created_at timestamptz not null default now()
);
alter table storage.objects enable row level security;

-- ============================================================================
-- net  ·  la extensión pg_net
-- ============================================================================
-- Ocho funciones del instalador llaman a net.http_post para avisar por correo
-- y por Telegram. Postgres no comprueba el cuerpo de una función plpgsql al
-- crearla, así que el instalador entra igual sin esto; pero en cuanto una
-- prueba ejecute una de esas ocho, falla.
--
-- Aquí NO se llama a internet: devuelve un número y se queda tan ancha. Una
-- base de pruebas que manda correos de verdad es una base de pruebas que un día
-- escribe a un cliente.
create schema if not exists net;
create or replace function net.http_post(
  url     text,
  body    jsonb   default '{}'::jsonb,
  params  jsonb   default '{}'::jsonb,
  headers jsonb   default '{}'::jsonb,
  timeout_milliseconds integer default 5000
) returns bigint
  language sql volatile as $$ select 0::bigint $$;

-- ============================================================================
-- Y la comprobación de que este fichero sigue siendo lo que dice ser
-- ============================================================================
-- Si alguien añade aquí una tabla del esquema public, esto para la ejecución
-- en el sitio en vez de dejar pasar un instalador incompleto. Es la guardia de
-- la regla de arriba, escrita en el propio fichero para que no haya que
-- acordarse de ella.
do $$
declare n integer;
begin
  select count(*) into n
    from pg_class c join pg_namespace s on s.oid = c.relnamespace
   where s.nspname = 'public' and c.relkind in ('r', 'v', 'm', 'p');
  if n > 0 then
    raise exception
      'supabase-minimo.sql ha creado % objeto(s) en el esquema public. '
      'Este fichero NO puede crear nada de la aplicación: para eso está el '
      'instalador, y crearlo aquí es desactivar la prueba que comprueba que el '
      'instalador está completo. Lo que falte, se arregla en el instalador.', n;
  end if;
end $$;
