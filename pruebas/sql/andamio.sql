-- ============================================================================
-- Andamio para probar los SQL fuera de Supabase
--
-- POR QUÉ
-- Los ficheros de servidor/ dan por hechas cosas que pone Supabase: los roles
-- anon y authenticated, el esquema auth con auth.uid(), el de storage con sus
-- buckets, y las tablas base de la aplicación, que se crearon hace tiempo.
--
-- Esto monta lo mínimo para que esos ficheros se puedan ejecutar contra un
-- Postgres vacío. NO pretende ser una copia de la base de producción: solo lo
-- justo para que un SQL roto se note aquí y no en la base de David.
-- ============================================================================

create extension if not exists pgcrypto;

-- ---- Roles que Supabase trae de serie ----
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

-- ---- Esquema auth ----
create schema if not exists auth;
create table if not exists auth.users (
  id    uuid primary key default gen_random_uuid(),
  email text
);
create or replace function auth.uid() returns uuid
  language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create or replace function auth.role() returns text
  language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), 'anon') $$;

-- ---- Esquema storage ----
create schema if not exists storage;
create table if not exists storage.buckets (
  id         text primary key,
  name       text not null,
  public     boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists storage.objects (
  id         uuid primary key default gen_random_uuid(),
  bucket_id  text references storage.buckets(id),
  name       text,
  owner      uuid,
  created_at timestamptz not null default now()
);
alter table storage.objects enable row level security;

-- ---- Tablas base de la aplicación ----
-- Solo con lo que los ficheros de servidor/ necesitan ver.
create table if not exists public.perfiles (
  id      uuid primary key default gen_random_uuid(),
  nombre  text,
  rol     text not null default 'tecnico',
  activo  boolean not null default true
);

create table if not exists public.clientes (
  id        uuid primary key default gen_random_uuid(),
  nombre    text not null default '',
  nif       text,
  email     text,
  telefono  text,
  direccion text,
  poblacion text,
  tipo      text,
  notas     text,
  contrato  boolean not null default false,
  archivado boolean not null default false,
  creado    timestamptz not null default now(),
  creado_por text default ''
);

create table if not exists public.puertas (
  id         uuid primary key default gen_random_uuid(),
  codigo     text,
  token      text,
  cliente_id uuid references public.clientes(id) on delete set null,
  tipo       text,
  uso        text,
  marca      text,
  modelo     text,
  ancho_mm   numeric,
  alto_mm    numeric,
  peso_kg    numeric,
  direccion  text,
  ubicacion  text,
  seguridad  text[],
  /* El año y quién la instaló existen en producción desde el principio y
     faltaban aquí: el SQL del «no se sabe» añade un check sobre ellos y no
     podía ejecutarse contra el andamio. (07-11-2026) */
  anio       integer,
  instalador text,
  creado     timestamptz not null default now(),
  creado_por text default ''
);

create table if not exists public.avisos (
  id           uuid primary key default gen_random_uuid(),
  tipo         text not null default 'averia',
  estado       text not null default 'recibido',
  prioridad    text not null default 'normal',
  origen       text,
  cliente_id   uuid references public.clientes(id) on delete set null,
  puerta_id    uuid references public.puertas(id) on delete set null,
  tecnico_id   uuid,
  /* El nombre del técnico, escrito en la propia visita. La aplicación lo guarda
     desde hace tiempo y el andamio no lo tenía: salió a la luz el 05-11-2026, al
     escribir una vista que lo leía. El andamio tiene que parecerse a la base de
     verdad, o las pruebas dan por bueno un SQL que en producción falla. */
  tecnico      text,
  descripcion  text,
  notas_oficina text,
  diagnostico  text,
  trabajo      text,
  hora_inicio  timestamptz,
  hora_fin     timestamptz,
  horas        numeric,
  num_tecnicos integer not null default 1,
  desplazamiento numeric,
  estado_final text,
  pendiente    boolean not null default false,
  pendiente_texto text,
  sin_cargo    boolean not null default false,
  sin_cargo_motivo text,
  cerrado      timestamptz,
  -- Está en producción desde el principio y aquí faltaba: lo descubrió la
  -- prueba de corregir un parte, que necesita saber quién lo cerró. (27-11-2026)
  cerrado_por  text,
  anulada      boolean not null default false,
  /* El motivo de la anulación existe en producción desde que se puede anular
     una visita sin parte, y faltaba aquí: una prueba que anulaba una visita
     fallaba por el andamio, no por lo que estaba probando. (06-11-2026) */
  anulada_motivo text,
  anulada_en   timestamptz,
  anulada_por  text,
  contacto_nombre   text,
  contacto_telefono text,
  contacto_email    text,
  creado       timestamptz not null default now(),
  creado_por   text default ''
);

create table if not exists public.articulos (
  id          uuid primary key default gen_random_uuid(),
  descripcion text not null default '',
  referencia  text,
  unidad      text not null default 'ud',
  proveedor   text,
  coste       numeric,
  recargo     numeric,
  creado      timestamptz not null default now()
);

create table if not exists public.materiales (
  id          uuid primary key default gen_random_uuid(),
  aviso_id    uuid references public.avisos(id) on delete cascade,
  descripcion text not null default '',
  cantidad    numeric not null default 1,
  unidad      text not null default 'ud',
  /* El coste y el precio de la línea existen desde la primera migración, y la
     función de valoración los usa. No estaban en el andamio porque esa
     migración nunca se guardó en servidor/. */
  coste       numeric,
  precio      numeric,
  creado      timestamptz not null default now()
);

/* La valoración de una visita. Añadida al andamio el 01-11-2026: la tabla y la
   función valorar_aviso son de una migración anterior que nunca se guardó en
   servidor/, así que el andamio no las tenía y cualquier fichero que las
   nombrara no se podía probar. Aquí van solo las columnas que la aplicación
   lee, que es lo que el andamio necesita: esto no pretende ser la tabla de
   producción, pretende que los ficheros de servidor/ se puedan ejecutar. */
create table if not exists public.valoraciones (
  aviso_id           uuid primary key references public.avisos(id) on delete cascade,
  imp_mano_obra      numeric not null default 0,
  imp_desplazamiento numeric not null default 0,
  imp_materiales     numeric not null default 0,
  imp_total          numeric not null default 0,
  coste_total        numeric not null default 0,
  margen             numeric not null default 0,
  facturado          boolean not null default false,
  factura_ref        text,
  facturado_el       date,
  calculado          timestamptz,
  creado             timestamptz not null default now()
);

create table if not exists public.componentes (
  id         uuid primary key default gen_random_uuid(),
  puerta_id  uuid references public.puertas(id) on delete cascade,
  clave      text,
  nombre     text,
  marca      text,
  modelo     text,
  num_serie  text,
  activo     boolean not null default true,
  creado     timestamptz not null default now(),
  actualizado timestamptz
);

/* ---- Los expedientes, con las columnas de verdad (25-11-2026) ----
   Esta tabla estaba aquí a medias: solo puerta, cliente, familia y datos.
   Valía mientras ningún SQL de servidor/ la tocara, igual que pasaba con las
   fotos hasta el 07-11-2026. Desde elementos-unificados.sql sí se toca: añade
   la columna «catalogo» y reescribe crear_expediente, que inserta la
   referencia, el número correlativo del año, la situación y el autor.
   Son las mismas columnas y la misma restricción de unicidad que en
   producción, para que lo que se prueba aquí valga allí. */
create table if not exists public.expedientes (
  id         uuid primary key default gen_random_uuid(),
  referencia text unique,
  numero     integer,
  puerta_id  uuid references public.puertas(id) on delete set null,
  cliente_id uuid references public.clientes(id) on delete set null,
  aviso_id   uuid,
  situacion  text not null default 'nueva_fabricante',
  familia    text,
  fecha_apertura date not null default ((now() at time zone 'Europe/Madrid'))::date,
  fecha_puesta_servicio date,
  estado     text not null default 'borrador',
  datos      jsonb not null default '{}'::jsonb,
  notas      text,
  emitido_el timestamptz,
  emitido_por text,
  firmante   text,
  firmante_cargo text,
  archivado  boolean not null default false,
  creado     timestamptz not null default now(),
  actualizado timestamptz not null default now(),
  autor      text
);

/* Las fotos. Existen en producción desde el principio, con la puerta como
   dueña; faltaban aquí porque hasta el 07-11-2026 ningún SQL las tocaba. Las
   columnas son las que usa la aplicación. */
create table if not exists public.fotos (
  id         uuid primary key default gen_random_uuid(),
  puerta_id  uuid not null references public.puertas(id) on delete cascade,
  ruta       text not null,
  autor      text default '',
  creado     timestamptz not null default now()
);

create table if not exists public.revisiones (
  id         uuid primary key default gen_random_uuid(),
  aviso_id   uuid references public.avisos(id) on delete cascade,
  puerta_id  uuid references public.puertas(id) on delete set null,
  tipo_puerta text,
  fecha      date,
  resultado  text,
  deficiencias text,
  recomendaciones text
);

create table if not exists public.contratos (
  id         uuid primary key default gen_random_uuid(),
  cliente_id uuid references public.clientes(id) on delete set null,
  referencia text,
  /* Lo que la valoración necesita saber de un contrato: qué cubre y qué
     descuenta. Un contrato cubre las revisiones periódicas, no las averías. */
  estado     text not null default 'activo',
  fecha_alta date not null default current_date,
  mano_obra_incluida      boolean not null default false,
  desplazamiento_incluido boolean not null default false,
  descuento_material      numeric not null default 0,
  descuento_mano_obra     numeric not null default 0,
  creado     timestamptz not null default now()
);

create table if not exists public.contrato_puertas (
  id          uuid primary key default gen_random_uuid(),
  contrato_id uuid references public.contratos(id) on delete cascade,
  puerta_id   uuid references public.puertas(id) on delete cascade,
  creado      timestamptz not null default now()
);

create table if not exists public.tarifas (
  id                 integer primary key,
  precio_hora        numeric,
  coste_hora         numeric,
  minimo_horas       numeric,
  recargo_urgencia   numeric,
  desplazamiento_fijo numeric,
  precio_km          numeric,
  coste_km           numeric,
  recargo_material   numeric,
  iva                numeric,
  actualizado        timestamptz,
  actualizado_por    text
);
insert into public.tarifas (id) values (1) on conflict (id) do nothing;

create table if not exists public.ajustes (
  clave text primary key,
  valor jsonb not null default '{}'::jsonb
);

-- ---- La configuración interna ----
-- La URL y el secreto de la función de correo. Está en producción desde el
-- principio y aquí faltaba: lo descubrió la prueba de los informes mensuales,
-- que comprueba que sin configuración no se manda nada. (27-11-2026)
create table if not exists public.config_interna (
  clave text primary key,
  valor text not null
);

-- ---- Los dos ayudantes de permisos ----
-- En producción miran el perfil de quien ha entrado.
--
-- CAMBIADO EL 17-12-2026. Antes devolvían «true» a secas, con esta excusa
-- escrita aquí: «aquí basta con que existan y devuelvan algo: lo que se prueba
-- es que los ficheros se ejecuten, no quién puede ver qué».
--
-- Y eso dejó pasar un fallo de verdad. El 17-12 se escribió un disparador para
-- que las instrucciones de una asistencia las pusiera solo la oficina, y la
-- prueba decía que el técnico podía ponerlas. No era el disparador: era que
-- aquí es_gestion() decía que sí a cualquiera, hasta a un técnico. Un banco que
-- contesta siempre que sí no puede comprobar nada de permisos.
--
-- Ahora miran el perfil DE VERDAD cuando hay una sesión simulada (las pruebas
-- la ponen con set_config('request.jwt.claim.sub', ...)), y siguen diciendo que
-- sí cuando no la hay: sin sesión es un script de administración o una prueba
-- que no va de permisos, y esas no tienen por qué montar perfiles para que un
-- insert les pase.
--
-- En plpgsql y no en sql a propósito: una función sql se valida al crearla y
-- aquí se nombra public.perfiles, que en este mismo fichero se crea unas líneas
-- más arriba; en plpgsql el cuerpo no se mira hasta que se llama, así que el
-- orden dentro del andamio deja de importar.
create or replace function public.es_equipo() returns boolean
  language plpgsql stable as $$
  begin
    if auth.uid() is null then return true; end if;
    return exists (select 1 from public.perfiles p
                    where p.id = auth.uid() and coalesce(p.activo, true));
  end $$;
create or replace function public.es_gestion() returns boolean
  language plpgsql stable as $$
  begin
    if auth.uid() is null then return true; end if;
    return exists (select 1 from public.perfiles p
                    where p.id = auth.uid() and p.rol in ('admin','oficina')
                      and coalesce(p.activo, true));
  end $$;
/* Añadida el 24-12-2026, con la papelera: reponer una fila borrada es cosa del
   administrador, y sin esta función el banco no podía comprobarlo. Igual que
   las dos de arriba: sin sesión simulada dice que sí, porque un script de
   administración entra sin sesión. */
create or replace function public.es_admin() returns boolean
  language plpgsql stable as $$
  begin
    if auth.uid() is null then return true; end if;
    return exists (select 1 from public.perfiles p
                    where p.id = auth.uid() and p.rol = 'admin'
                      and coalesce(p.activo, true));
  end $$;
