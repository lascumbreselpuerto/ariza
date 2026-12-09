-- ============================================================================
-- ARIZA SAT · Cambiar un presupuesto después de mandarlo, con su rastro
--                                                                09-12-2026
--
-- DE DÓNDE SALE
-- David, 09-12-2026:
--   «También me gustaría poder modificar los presupuestos incluso cuando se ha
--    dado a enviar o cerrar. Deberíamos de poder modificar cualquier punto de
--    los presupuestos siempre, incluso aunque lo haya abierto el cliente.»
--
-- QUÉ HABÍA
-- En cuanto un presupuesto dejaba de ser borrador, el editor se quedaba en solo
-- lectura con un cartel que decía que ya había salido de la casa y que si había
-- que cambiar algo se duplicara. La intención era buena: que la oferta que
-- recibió el cliente siguiera diciendo lo que decía. Pero en el día a día eso
-- significa que una errata en el título, un teléfono mal puesto o una línea que
-- sobra obligan a hacer un presupuesto nuevo, con otra referencia, y a explicarle
-- al cliente por qué le llegan dos.
--
-- QUÉ SE HACE, Y POR QUÉ ASÍ
-- Se puede cambiar todo, en cualquier estado. Lo que NO se pierde es la
-- historia: cada vez que se guarda un presupuesto que ya había salido, queda
-- apuntado quién lo cambió, cuándo, en qué estado estaba y qué importe tenía
-- antes. Eso es lo que separa «corregir una errata» de «cambiar el precio por
-- detrás», y es lo que te respalda el día que alguien lo discuta.
--
-- Esa es la decisión de David, 09-12-2026, preguntado expresamente: se modifica
-- y queda el rastro, en lugar de modificar sin más o de prohibirlo sobre lo
-- firmado.
--
-- QUÉ AÑADE
--   1. La tabla presupuesto_cambios.
--   2. apuntar_cambio_presupuesto(), que la rellena.
--   3. cambios_del_presupuesto(), para pintarlos en la ficha y en el libro.
--
-- POR QUÉ NO ES UN DISPARADOR
-- Porque un disparador no sabe QUIÉN lo hizo desde la aplicación ni por qué, y
-- se dispararía también con los cambios de estado que hace la propia aplicación
-- (marcar enviado, apuntar que lo abrió el cliente), llenando el historial de
-- ruido que no es un cambio de la oferta. Lo llama la aplicación cuando de
-- verdad se ha editado.
--
-- Se puede ejecutar varias veces sin romper nada.
-- ============================================================================

-- ---- 1. La tabla ----
create table if not exists public.presupuesto_cambios (
  id             uuid primary key default gen_random_uuid(),
  presupuesto_id uuid not null references public.presupuestos(id) on delete cascade,
  -- en qué estado estaba cuando se tocó: no es lo mismo corregir uno enviado
  -- que uno que el cliente ya había aceptado
  estado_antes   text,
  -- los importes de antes, para poder decir «era 6.000 y pasó a 6.500»
  total_antes    numeric,
  base_antes     numeric,
  total_despues  numeric,
  base_despues   numeric,
  -- qué se tocó, en palabras: lo escribe la aplicación comparando
  que_cambio     text,
  -- si el cliente ya lo había visto o aceptado cuando se cambió
  visto_cliente  boolean not null default false,
  aceptado_antes boolean not null default false,
  /* clock_timestamp() y no now(): now() devuelve el inicio de la transacción,
     así que dos apuntes hechos en la misma transacción quedarían con la misma
     hora y no habría forma de saber cuál fue antes. En un historial que existe
     para ordenar quién hizo qué y cuándo, eso no vale. */
  cuando         timestamptz not null default clock_timestamp(),
  por            text default ''
);
-- Por si la tabla ya existía con el default de antes
alter table public.presupuesto_cambios
  alter column cuando set default clock_timestamp();

comment on table public.presupuesto_cambios is
  'Cada vez que se cambia un presupuesto que ya había salido de la casa. No es '
  'un registro técnico: es lo que te respalda el día que un cliente diga que la '
  'oferta decía otra cosa.';

create index if not exists presupuesto_cambios_idx
  on public.presupuesto_cambios (presupuesto_id, cuando desc);

alter table public.presupuesto_cambios enable row level security;
drop policy if exists "gestion presupuesto cambios" on public.presupuesto_cambios;
create policy "gestion presupuesto cambios" on public.presupuesto_cambios for all to authenticated
  using (public.es_gestion()) with check (public.es_gestion());

-- ---- 2. Apuntar un cambio ----
-- Devuelve true si lo ha apuntado. Un borrador no deja rastro: mientras es
-- borrador, cambiarlo es escribirlo, no cambiarlo.
create or replace function public.apuntar_cambio_presupuesto(
  p_presupuesto uuid, p_que text,
  p_total_antes numeric default null, p_base_antes numeric default null)
returns boolean language plpgsql security definer
set search_path = public as $$
declare pz public.presupuestos;
begin
  if not public.es_gestion() then return false; end if;

  select * into pz from public.presupuestos where id = p_presupuesto;
  if not found then return false; end if;
  if coalesce(pz.estado, 'borrador') = 'borrador' then return false; end if;

  insert into public.presupuesto_cambios (
    presupuesto_id, estado_antes, total_antes, base_antes,
    total_despues, base_despues, que_cambio, visto_cliente, aceptado_antes, por)
  values (
    p_presupuesto, pz.estado, p_total_antes, p_base_antes,
    pz.total, pz.base, nullif(btrim(coalesce(p_que, '')), ''),
    /* Lo abrió el cliente si hay alguna apertura registrada o si consta
       enviado: en los dos casos la oferta estuvo en su mano. */
    (pz.enviado_el is not null),
    (pz.aceptado_el is not null),
    coalesce(nullif(btrim(current_setting('request.jwt.claim.email', true)), ''), ''));
  return true;
end $$;

grant execute on function public.apuntar_cambio_presupuesto(uuid, text, numeric, numeric)
  to authenticated;

-- ---- 3. Los cambios de un presupuesto ----
-- Las columnas se enumeran en vez de devolver «setof presupuesto_cambios»: el
-- instalador declara todas las funciones ANTES de crear las tablas, y un tipo
-- de retorno que nombra una tabla que todavía no existe no se puede declarar.
-- El cuerpo sí puede nombrarla, porque el instalador no valida los cuerpos.
create or replace function public.cambios_del_presupuesto(p_presupuesto uuid)
returns table (
  id uuid, presupuesto_id uuid, estado_antes text,
  total_antes numeric, base_antes numeric,
  total_despues numeric, base_despues numeric,
  que_cambio text, visto_cliente boolean, aceptado_antes boolean,
  cuando timestamptz, por text)
language sql stable security definer
set search_path = public as $$
  select c.id, c.presupuesto_id, c.estado_antes,
         c.total_antes, c.base_antes, c.total_despues, c.base_despues,
         c.que_cambio, c.visto_cliente, c.aceptado_antes, c.cuando, c.por
    from public.presupuesto_cambios c
   where c.presupuesto_id = p_presupuesto and public.es_gestion()
   order by c.cuando desc;
$$;

grant execute on function public.cambios_del_presupuesto(uuid) to authenticated;

select 'Listo: presupuesto_cambios, apuntar_cambio_presupuesto() y '
    || 'cambios_del_presupuesto(). Ya se puede modificar un presupuesto '
    || 'mandado sin perder lo que decía antes.' as resultado;
