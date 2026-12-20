-- ============================================================================
-- LA CUOTA DE LOS CONTRATOS                      Safe2door · 20-12-2026
-- ============================================================================
-- Pendiente desde la inspección del 01-11-2026, donde quedó escrito así: «la
-- cuota de los contratos no se factura ni se vigila». Es la única parte del
-- dinero de la casa que no pasaba por ningún sitio.
--
-- QUÉ FALTABA
-- El contrato guarda su precio anual desde que se hizo, pero nada decía:
--   · cada cuánto se cobra ese precio (hay contratos de cuota anual y otros
--     que se pasan por trimestres),
--   · qué cuotas se han facturado ya y cuáles no.
-- Así que el precio estaba escrito y nadie lo cobraba, o se cobraba de memoria.
--
-- DOS DECISIONES DE DAVID, 20-12-2026
--   · Cada contrato elige cada cuánto se cobra: anual, semestral, trimestral o
--     mensual. Una comunidad y una nave industrial no pagan igual.
--   · Se cobra POR ADELANTADO: la cuota del trimestre se factura al empezar el
--     trimestre. En mantenimiento el cliente paga por tener el servicio
--     disponible, no por haberlo consumido.
--
-- CÓMO FUNCIONA, Y POR QUÉ ASÍ
-- Aquí NO se guardan las cuotas que faltan por facturar. Las calcula la
-- aplicación al vuelo con la fecha de alta, la frecuencia y el precio, y las
-- enseña en «pendiente de facturar» junto a las visitas.
--
-- Lo que se guarda en esta tabla es solo lo que YA SE FACTURÓ, con su número de
-- factura, su vencimiento y su cobro. Dos motivos:
--   · Una tabla que se rellena sola con cuotas futuras es una tabla que hay que
--     limpiar cuando un contrato se da de baja, cambia de precio o se renueva
--     con otras condiciones. Calculándolas, un cambio de precio se refleja solo
--     en lo que todavía no se ha facturado, que es lo correcto.
--   · Y lo que importa de verdad es que no se escape ninguna, no tenerlas
--     apuntadas antes de tiempo.
--
-- Igual que con las visitas: Safe2door dice lo que hay que facturar y apunta el
-- número de la factura que se emite fuera. No emite facturas.
--
-- Se puede ejecutar las veces que haga falta.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Cada cuánto se cobra este contrato
-- ---------------------------------------------------------------------------
alter table public.contratos add column if not exists cuota_meses integer;

comment on column public.contratos.cuota_meses is
  'Cada cuántos meses se factura la cuota: 12 anual, 6 semestral, 3 trimestral, '
  '1 mensual. Vacío se entiende como anual. OJO: no confundir con '
  'periodicidad_meses, que es cada cuánto toca REVISIÓN. Un contrato puede '
  'tener dos revisiones al año y pagarse por trimestres. (20-12-2026)';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'contratos_cuota_meses_valida') then
    alter table public.contratos
      add constraint contratos_cuota_meses_valida
      check (cuota_meses is null or cuota_meses in (1, 3, 6, 12));
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Las cuotas facturadas
-- ---------------------------------------------------------------------------
create table if not exists public.contrato_cuotas (
  id uuid not null default gen_random_uuid(),
  contrato_id uuid not null,
  -- El periodo que cubre esta cuota. El «desde» es lo que la identifica: de un
  -- contrato no puede haber dos cuotas que empiecen el mismo día.
  periodo_desde date not null,
  periodo_hasta date not null,
  importe numeric(10,2) not null default 0,
  -- Lo mismo que se guarda de una visita facturada, y por el mismo motivo: la
  -- factura se emite fuera y aquí se apunta cuál es.
  factura_ref text,
  facturado_el date,
  vence_el date,
  cobrado_el date,
  cobro_forma text,
  nota text,
  creado timestamptz not null default now(),
  creado_por text default ''
);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'contrato_cuotas_pkey') then
    alter table public.contrato_cuotas add constraint contrato_cuotas_pkey primary key (id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'contrato_cuotas_contrato_fkey') then
    alter table public.contrato_cuotas
      add constraint contrato_cuotas_contrato_fkey
      foreign key (contrato_id) references public.contratos(id) on delete cascade;
  end if;
  -- Una cuota por periodo y contrato: sin esto, dos personas facturando a la
  -- vez el mismo trimestre lo apuntarían dos veces y el cliente recibiría dos
  -- facturas de lo mismo.
  if not exists (select 1 from pg_constraint where conname = 'contrato_cuotas_periodo_unico') then
    alter table public.contrato_cuotas
      add constraint contrato_cuotas_periodo_unico unique (contrato_id, periodo_desde);
  end if;
end $$;

create index if not exists contrato_cuotas_contrato_idx
  on public.contrato_cuotas (contrato_id, periodo_desde desc);
-- Las que están facturadas y no cobradas: es la pregunta de los impagados.
create index if not exists contrato_cuotas_sin_cobrar_idx
  on public.contrato_cuotas (vence_el) where cobrado_el is null;

comment on table public.contrato_cuotas is
  'Las cuotas de contrato YA FACTURADAS, con su número de factura y su cobro. '
  'Las que faltan por facturar no están aquí: las calcula la aplicación con la '
  'fecha de alta del contrato, su frecuencia y su precio, y las enseña en '
  'pendiente de facturar. (20-12-2026)';

-- ---------------------------------------------------------------------------
-- 3. Quién puede verlas y tocarlas
-- ---------------------------------------------------------------------------
-- Son dinero: administrador y oficina. El técnico no las ve, igual que no ve
-- los importes de una visita.
alter table public.contrato_cuotas enable row level security;

drop policy if exists "gestion cuotas contrato" on public.contrato_cuotas;
create policy "gestion cuotas contrato" on public.contrato_cuotas
  as permissive for all to authenticated
  using (es_gestion()) with check (es_gestion());

grant select, insert, update, delete on public.contrato_cuotas to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Comprobación
-- ---------------------------------------------------------------------------
-- select column_name, data_type from information_schema.columns
--  where table_schema = 'public' and table_name = 'contrato_cuotas' order by ordinal_position;
-- select conname, pg_get_constraintdef(oid) from pg_constraint
--  where conrelid = 'public.contrato_cuotas'::regclass;
