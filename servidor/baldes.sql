-- ============================================================================
-- Safe2door · El viaje en balde ya no cierra la asistencia: la reabre
--
-- POR QUÉ
-- David, 24-12-2026, usando la aplicación en la empresa:
--
--   «En el cierre de SAT, en el punto de ¿Se ha podido trabajar? y marcamos la
--    casilla, la actuación de la aplicación creo que no es la correcta. Ahora
--    lo que sucede es que al marcar que no se ha podido trabajar y cerrar el
--    parte, este queda cerrado definitivamente teniendo que crear en oficina de
--    nuevo dicha asistencia. Lo correcto sería que, una vez se cierra la
--    asistencia marcando que no se ha podido trabajar, dicho parte vuelva a
--    abrirse igual de nuevo, y esta acción de cerrar el parte lo que haga sea
--    contar con el coste de desplazamiento en los números finales de cálculo de
--    rentabilidad, pero que la asistencia siga activa para próxima acción sobre
--    dicha asistencia.»
--
-- Lo que había (07-11-2026) resolvía la mitad del problema: el técnico podía
-- marcar el viaje en balde y cerrar sin que la aplicación le pidiera cosas
-- imposibles, y el cliente pagaba el desplazamiento. Pero dejaba la asistencia
-- CERRADA, y la oficina tenía que crear otra a mano desde el panel de Gestión.
--
-- Eso tiene tres costes que se ven al usarlo de verdad:
--
--   · Trabajo doble en la oficina por algo que no decidió nadie: el cliente no
--     abrió, y eso no es una asistencia nueva, es la misma sin hacer.
--   · El historial se rompe en trozos. Una avería con tres viajes en balde
--     queda como cuatro asistencias distintas, y al mirar la puerta no se ve
--     que costó cuatro viajes: se ven cuatro cosas sueltas.
--   · Y el cliente recibe partes de visitas distintas por el mismo problema.
--
-- QUÉ CAMBIA
-- El cierre en balde deja de ser un cierre. Pasa a ser un INTENTO: se guarda el
-- viaje (día, técnico, qué se encontró y la ruta que se hizo) y la asistencia
-- vuelve a quedar abierta, sin fecha, esperando que la oficina llame al cliente
-- y ponga una nueva. La asistencia es la misma de principio a fin.
--
-- QUÉ AÑADE
--   · tabla aviso_baldes   un viaje en balde por fila, con su ruta y su coste
--   · avisos.espera_fecha  la asistencia está viva y pendiente de fecha nueva
--
-- QUÉ CAMBIA EN EL DINERO
-- Decisión de David el 24-12-2026, preguntado expresamente: cada viaje queda
-- apuntado y es LA OFICINA quien marca cuáles se le cobran al cliente y cuáles
-- no, antes de facturar. No lo decide el ordenador. Un cliente que no abrió
-- tres veces y un cliente al que se le estropeó el acceso por algo ajeno no se
-- tratan igual, y eso es un criterio comercial, no una fórmula.
--
--   · VENTA: suma un desplazamiento por cada viaje marcado «se cobra». Los que
--     están sin decidir NO se cobran: el silencio no factura.
--   · COSTE: suman TODOS los viajes, estén marcados como sea. El técnico fue,
--     gastó sus horas y su gasolina, y eso se pagó. Esa es la cuenta que dice
--     lo que cuestan al año los viajes en balde.
--
-- Mientras la asistencia sigue abierta no hay mano de obra ni material: lo
-- único que ha pasado hasta ahora son viajes. Sin esta regla, el mínimo
-- facturable de Tarifas le pondría mano de obra a un trabajo que nadie ha
-- hecho todavía.
--
-- EL HISTÓRICO NO SE MUEVE
-- Lo cerrado en balde antes de hoy se queda como está, cerrado y con su
-- desplazamiento ya calculado: no tiene filas en aviso_baldes, así que la
-- función suma cero por ese lado y su importe no cambia. Es la misma regla de
-- siempre y aquí importa más que nunca, porque varias de esas visitas ya están
-- facturadas.
--
-- CÓMO SE EJECUTA
-- Entero, de una vez, en el editor SQL de Supabase.
-- ============================================================================


-- ============================================================================
-- 1. Un viaje en balde por fila
-- ============================================================================
create table if not exists public.aviso_baldes (
  id              uuid primary key default gen_random_uuid(),
  aviso_id        uuid not null references public.avisos(id) on delete cascade,
  fecha           date not null default current_date,
  perfil_id       uuid references public.perfiles(id) on delete set null,
  -- El nombre escrito además del identificador: un parte entregado al cliente
  -- no se reescribe si mañana se corrige el nombre en Equipo.
  tecnico         text,
  motivo          text,
  -- La ruta y los kilómetros de ESTE viaje. Se copian aquí a propósito en vez
  -- de mirar los del aviso: entre un viaje y otro el cliente puede cambiar de
  -- centro, y entonces el primer viaje se habría recalculado solo con una ruta
  -- que no se hizo.
  ruta            text,
  km              numeric,
  horas           numeric,
  num_tecnicos    int default 1,
  urgencia_factor numeric,
  -- null = la oficina todavía no lo ha mirado. El silencio no factura.
  cobrar          boolean,
  decidido_por    text,
  decidido_el     timestamptz,
  creado          timestamptz not null default now()
);

create index if not exists aviso_baldes_aviso on public.aviso_baldes(aviso_id);
-- Los que la oficina tiene pendientes de mirar, que es la lista que se consulta
-- todos los días antes de facturar.
create index if not exists aviso_baldes_sin_decidir on public.aviso_baldes(aviso_id)
  where cobrar is null;

comment on table public.aviso_baldes is
  'Un viaje en balde de una asistencia. La asistencia sigue viva: esto es un intento, no un cierre.';

-- La asistencia que está viva esperando fecha nueva
alter table public.avisos add column if not exists espera_fecha boolean not null default false;
comment on column public.avisos.espera_fecha is
  'Hubo un viaje en balde: la asistencia sigue abierta y hay que llamar al cliente para poner fecha.';


-- ============================================================================
-- 2. Quién puede ver y tocar qué
--
-- El técnico APUNTA su viaje (fue él quien lo hizo) pero no decide si se cobra:
-- eso es de oficina. Por eso el insert lo puede hacer el equipo y el update de
-- «cobrar» solo la gestión.
-- ============================================================================
alter table public.aviso_baldes enable row level security;

drop policy if exists aviso_baldes_ver on public.aviso_baldes;
create policy aviso_baldes_ver on public.aviso_baldes
  for select using (public.es_equipo());

drop policy if exists aviso_baldes_apuntar on public.aviso_baldes;
create policy aviso_baldes_apuntar on public.aviso_baldes
  for insert with check (public.es_equipo());

drop policy if exists aviso_baldes_decidir on public.aviso_baldes;
create policy aviso_baldes_decidir on public.aviso_baldes
  for update using (public.es_gestion()) with check (public.es_gestion());

drop policy if exists aviso_baldes_borrar on public.aviso_baldes;
create policy aviso_baldes_borrar on public.aviso_baldes
  for delete using (public.es_gestion());

grant select, insert on public.aviso_baldes to authenticated;
grant update, delete on public.aviso_baldes to authenticated;


-- ============================================================================
-- 3. Un técnico no se cobra a sí mismo el viaje
--
-- El insert lo hace el equipo, así que un técnico podría apuntar su viaje con
-- cobrar = true y meterle un desplazamiento a la factura del cliente sin que lo
-- mirara nadie. El disparador lo impide: quien no es gestión apunta el viaje
-- siempre sin decidir.
--
-- Es el mismo agujero que tenían las instrucciones del aviso (17-12-2026): la
-- política decía quién puede escribir, pero no QUÉ puede escribir.
-- ============================================================================
create or replace function public.balde_solo_gestion_decide()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'auth'
as $function$
begin
  if public.es_gestion() then return new; end if;
  if tg_op = 'INSERT' then
    new.cobrar       := null;
    new.decidido_por := null;
    new.decidido_el  := null;
    return new;
  end if;
  -- en un update, lo que decidió la oficina se queda como estaba
  new.cobrar       := old.cobrar;
  new.decidido_por := old.decidido_por;
  new.decidido_el  := old.decidido_el;
  return new;
end $function$;

drop trigger if exists balde_solo_gestion_decide on public.aviso_baldes;
create trigger balde_solo_gestion_decide
  before insert or update on public.aviso_baldes
  for each row execute function public.balde_solo_gestion_decide();


-- ============================================================================
-- 3 bis. Que la oficina se entere, que antes se enteraba
--
-- El aviso de Telegram de «parte cerrado» se dispara cuando se sella
-- avisos.cerrado (ver servidor/telegram.sql). Como un viaje en balde ya no
-- cierra nada, ese aviso DEJARÍA DE LLEGAR, y la oficina se enteraría del viaje
-- perdido cuando mirase la pantalla, que puede ser al día siguiente.
--
-- Eso sería perder algo que ya funcionaba, así que el viaje tiene su propio
-- aviso. Se manda al apuntarlo, que es el momento en que el técnico sale de
-- allí: es cuando hay que llamar al cliente, no mañana.
--
-- Igual que los demás avisos, si falla no rompe nada: el viaje se apunta
-- aunque el mensaje no salga. Un parte no se pierde porque Telegram esté caído.
-- ============================================================================
create or replace function public.avisar_balde()
returns trigger language plpgsql security definer
set search_path = public, extensions as $$
begin
  perform public.avisar_grupo(
    jsonb_build_object('tipo','balde','aviso_id', new.aviso_id,
                       'motivo', new.motivo, 'tecnico', new.tecnico));
  return new;
exception when others then
  return new;
end $$;

drop trigger if exists aviso_baldes_avisar on public.aviso_baldes;
create trigger aviso_baldes_avisar
  after insert on public.aviso_baldes
  for each row execute function public.avisar_balde();


-- ============================================================================
-- 4. La valoración cuenta los viajes
--
-- La función se copia TAL CUAL de servidor/tarifa-cliente.sql, que es la última
-- que la redefinió (29-11-2026), y se le añaden solo los tres bloques marcados
-- «24-12-2026». Copiarla entera y no parchear trozos es a propósito: una
-- función que vive en dos sitios acaba siendo dos funciones distintas.
-- ============================================================================
create or replace function public.valorar_aviso(p_aviso uuid)
returns void
language plpgsql
security definer
set search_path to 'public', 'auth'
as $function$
declare
  t  public.tarifas%rowtype;
  a  public.avisos%rowtype;
  k  public.contratos%rowtype;
  v_horas   numeric;
  v_precioh numeric;
  v_mano    numeric := 0;
  v_desp    numeric := 0;
  v_mat     numeric := 0;
  v_cmat    numeric := 0;
  v_cliente uuid;
  v_mo_inc  boolean := false;
  v_dp_inc  boolean := false;
  v_dto     numeric := 0;
  v_dto_mo  numeric := 0;
  -- Añadidas el 02-11-2026 para cobrar el desplazamiento por ruta
  v_ruta    text;
  v_cdesp   numeric := 0;
  v_fu      numeric := 1;   -- factor de urgencia sobre el precio
  v_costeh  numeric;        -- coste de la hora, con su factor si lo lleva
  -- Añadidas el 27-11-2026 para el importe puesto a mano por la oficina
  v_manual  numeric;        -- el importe que escribió la oficina, si lo hay
  v_calc    numeric;        -- lo que sale del cálculo de siempre
  v_coste   numeric;        -- el coste real, que no cambia nunca
  v_venta   numeric;        -- lo que se factura: el manual si lo hay, y si no el calculado
  -- Añadidas el 29-11-2026 para la tarifa del cliente
  v_facturada boolean := false; -- si ya tiene factura, su precio no se mueve
  v_cli     public.clientes%rowtype;
  v_tarifa  text;               -- 'particular' | 'retail' | 'industria'
  v_reparto jsonb;              -- qué tarifa le toca a cada tipo de cliente
  v_ph      numeric;            -- el precio de la hora que le toca a ESTE cliente
  -- Añadidas el 24-12-2026 para los viajes en balde
  b         record;             -- cada viaje en balde de esta asistencia
  v_bdesp   numeric := 0;       -- lo que se le cobra al cliente por esos viajes
  v_bcoste  numeric := 0;       -- lo que han costado todos ellos
  v_bd      numeric;            -- el desplazamiento de un viaje
  v_bc      numeric;            -- el coste de un viaje
  v_bruta   text;
  v_abierta boolean := false;   -- sigue viva esperando fecha nueva
begin
  if not public.es_equipo() then return; end if;
  select * into t from public.tarifas where id = 1;
  select * into a from public.avisos where id = p_aviso;
  if a.id is null or t.id is null then return; end if;
  /* ---- Una visita ya facturada NO se recalcula (29-11-2026) ---- */
  select coalesce(facturado, false) into v_facturada
    from public.valoraciones where aviso_id = p_aviso;
  if coalesce(v_facturada, false) then return; end if;

  /* ---- Quién es el cliente, SIEMPRE (29-11-2026) ---- */
  v_cliente := coalesce(a.cliente_id,
               (select pu.cliente_id from public.puertas pu where pu.id = a.puerta_id));
  if v_cliente is not null then
    select * into v_cli from public.clientes where id = v_cliente;
  end if;

  -- primero, el contrato que cubre esa puerta en concreto
  if a.puerta_id is not null then
    select k2.* into k from public.contrato_puertas cp
      join public.contratos k2 on k2.id = cp.contrato_id
     where cp.puerta_id = a.puerta_id and k2.estado = 'activo'
     order by k2.fecha_alta desc limit 1;
  end if;
  -- si no hay, el contrato del cliente
  if k.id is null then
    if v_cliente is not null then
      select * into k from public.contratos
       where cliente_id = v_cliente and estado = 'activo'
       order by fecha_alta desc limit 1;
    end if;
  end if;

  if k.id is not null then
    -- el contrato solo cubre las revisiones periódicas, no las averías
    if a.tipo = 'mantenimiento' then
      v_mo_inc := k.mano_obra_incluida;
      v_dp_inc := k.desplazamiento_incluido;
    end if;
    v_dto    := coalesce(k.descuento_material, 0);
    v_dto_mo := coalesce(k.descuento_mano_obra, 0);
  end if;

  -- (a) materiales escritos a mano que coinciden exactamente con un artículo:
  -- se enlazan solos. precio de venta = coste + recargo, menos el descuento.
  update public.materiales m
     set articulo_id = ar.id,
         coste  = coalesce(m.coste, ar.coste),
         precio = round(coalesce(m.coste, ar.coste)
                        * (1 + coalesce(ar.recargo, t.recargo_material) / 100)
                        * (1 - v_dto / 100), 2)
    from public.articulos ar
   where m.aviso_id = p_aviso
     and m.articulo_id is null
     and lower(btrim(m.descripcion)) = lower(btrim(ar.descripcion));

  -- (b) CORRECCIÓN DEL 02-11-2026
  update public.materiales m
     set coste  = ar.coste,
         precio = round(ar.coste
                        * (1 + coalesce(ar.recargo, t.recargo_material) / 100)
                        * (1 - v_dto / 100), 2)
    from public.articulos ar
   where m.aviso_id = p_aviso
     and m.articulo_id = ar.id
     and m.coste is null
     and ar.coste is not null;

  -- (c) líneas con coste y sin precio: el recargo general y el descuento
  update public.materiales m
     set precio = round(m.coste * (1 + t.recargo_material / 100) * (1 - v_dto / 100), 2)
   where m.aviso_id = p_aviso and m.coste is not null and m.precio is null;

  -- lo que no tiene precio suma cero, y eso es lo que Gestión lista aparte
  select coalesce(sum(precio * cantidad), 0), coalesce(sum(coste * cantidad), 0)
    into v_mat, v_cmat
    from public.materiales where aviso_id = p_aviso;

  -- mano de obra: el mínimo facturable manda sobre las horas reales
  v_horas := greatest(coalesce(a.horas, 0), t.minimo_horas);
  /* ---- El recargo de urgencia (04-11-2026) ---- */
  v_fu := case when a.tipo <> 'urgencia' then 1
               when coalesce(a.urgencia_factor, 0) > 0 then a.urgencia_factor
               else 1 + coalesce(t.recargo_urgencia, 0) / 100 end;
  /* ---- EL PRECIO DE LA HORA, SEGÚN EL CLIENTE (29-11-2026) ---- */
  v_ph := null;
  begin
    if coalesce(v_cli.precio_hora, 0) > 0 then
      v_ph := v_cli.precio_hora;
    elsif coalesce(v_cli.tipo, '') <> '' then
      select valor into v_reparto from public.ajustes where clave = 'tarifa_cliente';
      v_tarifa := coalesce(
        nullif(v_reparto ->> v_cli.tipo, ''),
        case v_cli.tipo
          when 'Particular'           then 'particular'
          when 'Comunidad'            then 'particular'
          when 'Empresa de servicios' then 'retail'
          when 'Industria'            then 'industria'
          when 'Administración'       then 'industria'
          else 'particular' end);
      v_ph := case v_tarifa
                when 'retail'    then t.precio_hora_retail
                when 'industria' then t.precio_hora_industria
                else t.precio_hora_particular end;
    end if;
  end;
  if coalesce(v_ph, 0) <= 0 then v_ph := t.precio_hora; end if;

  v_precioh := v_ph * v_fu;
  v_costeh := t.coste_hora * (case when a.tipo = 'urgencia'
                                    and coalesce(a.urgencia_factor, 0) > 0
                               then a.urgencia_factor else 1 end);
  if not v_mo_inc then
    v_mano := round(v_horas * coalesce(a.num_tecnicos, 1) * v_precioh * (1 - v_dto_mo / 100), 2);
  end if;
  -- ---- EL DESPLAZAMIENTO, POR RUTA (02-11-2026) --------------------------
  v_ruta := coalesce(nullif(btrim(coalesce(a.ruta, '')), ''), 'ruta1');
  if not v_dp_inc then
    if v_ruta = 'km' then
      v_desp  := round(t.desplazamiento_fijo + coalesce(a.desplazamiento, 0) * t.precio_km, 2);
      v_cdesp := round(coalesce(a.desplazamiento, 0) * t.coste_km, 2);
    else
      v_desp := round(coalesce(case v_ruta
          when 'ruta1' then coalesce(t.ruta1_importe, t.desplazamiento_fijo)
          when 'ruta2' then t.ruta2_importe
          when 'ruta3' then t.ruta3_importe
          when 'ruta4' then t.ruta4_importe
          when 'ruta5' then t.ruta5_importe end, 0), 2);
      v_cdesp := round(coalesce(case v_ruta
          when 'ruta1' then t.ruta1_coste
          when 'ruta2' then t.ruta2_coste
          when 'ruta3' then t.ruta3_coste
          when 'ruta4' then t.ruta4_coste
          when 'ruta5' then t.ruta5_coste end, 0), 2);
    end if;
  end if;
  if a.tipo = 'urgencia' and coalesce(a.urgencia_factor, 0) > 0 then
    v_desp  := round(v_desp  * a.urgencia_factor, 2);
    v_cdesp := round(v_cdesp * a.urgencia_factor, 2);
  end if;

  -- las visitas comerciales, las de garantía y los desplazamientos en falso no se cobran
  if a.tipo in ('comercial','garantia')
     or coalesce(a.subtipo, '') = 'garantia'
     or a.sin_cargo
     or (a.tipo = 'puesta_servicio'
         and coalesce(a.repercutible, false) = false
         and (a.cerrado is null or a.cerrado >= timestamptz '2026-11-05 00:00:00+01')) then
    v_mano := 0; v_desp := 0; v_mat := 0;
  end if;

  /* ---- El desplazamiento en falso: se cobra el viaje (07-11-2026) ---- */
  if (coalesce(a.falso, false) or a.tipo = 'falso')
     and (a.cerrado is null or a.cerrado >= timestamptz '2026-11-07 00:00:00+01') then
    v_mano := 0; v_mat := 0;
  end if;

  /* ---- LOS VIAJES EN BALDE DE ESTA ASISTENCIA (24-12-2026) --------------
     Cada fila de aviso_baldes es un viaje que se hizo y no se pudo trabajar.
     Se recorren uno a uno y cada uno se valora CON SU PROPIA RUTA, la que se
     hizo aquel día, no la que tenga hoy la asistencia.

     Venta: solo los marcados «se cobra» por la oficina. Los que están sin
     decidir suman cero. El silencio no factura: si nadie lo ha mirado, no
     aparece en la propuesta de factura, y así se ve que falta mirarlo.

     Coste: todos, sin excepción. El viaje se hizo, las horas se pagaron y la
     furgoneta gastó. Esta es la cuenta que contesta a «cuánto me cuestan al
     año los viajes en balde», y solo sale bien si están todos. */
  for b in select * from public.aviso_baldes where aviso_id = p_aviso loop
    v_bruta := coalesce(nullif(btrim(coalesce(b.ruta, '')), ''), 'ruta1');
    if v_bruta = 'km' then
      v_bd := round(t.desplazamiento_fijo + coalesce(b.km, 0) * t.precio_km, 2);
      v_bc := round(coalesce(b.km, 0) * t.coste_km, 2);
    else
      v_bd := round(coalesce(case v_bruta
          when 'ruta1' then coalesce(t.ruta1_importe, t.desplazamiento_fijo)
          when 'ruta2' then t.ruta2_importe
          when 'ruta3' then t.ruta3_importe
          when 'ruta4' then t.ruta4_importe
          when 'ruta5' then t.ruta5_importe end, 0), 2);
      v_bc := round(coalesce(case v_bruta
          when 'ruta1' then t.ruta1_coste
          when 'ruta2' then t.ruta2_coste
          when 'ruta3' then t.ruta3_coste
          when 'ruta4' then t.ruta4_coste
          when 'ruta5' then t.ruta5_coste end, 0), 2);
    end if;
    /* Si aquel viaje fue en urgencia, su desplazamiento llevaba el factor.
       Se guarda en la fila del viaje porque el factor de hoy puede ser otro. */
    if coalesce(b.urgencia_factor, 0) > 0 then
      v_bd := round(v_bd * b.urgencia_factor, 2);
      v_bc := round(v_bc * b.urgencia_factor, 2);
    end if;
    /* El contrato que incluye desplazamiento tampoco cubre esto: decisión de
       David el 07-11-2026, el contrato cubre las revisiones, no los viajes en
       balde porque no abrieron. Así que v_dp_inc no se mira aquí a propósito. */
    if coalesce(b.cobrar, false) then v_bdesp := v_bdesp + v_bd; end if;
    /* Las horas del técnico de aquel viaje, a coste. Con su factor si lo
       llevaba: salir de noche para encontrarse la nave cerrada se paga igual. */
    v_bcoste := v_bcoste + v_bc
                + round(coalesce(b.horas, 0) * coalesce(b.num_tecnicos, 1)
                        * t.coste_hora
                        * (case when coalesce(b.urgencia_factor, 0) > 0
                                then b.urgencia_factor else 1 end), 2);
  end loop;

  /* ---- MIENTRAS LA ASISTENCIA SIGUE VIVA (24-12-2026) -------------------
     Una asistencia reabierta por un viaje en balde no está cerrada: el trabajo
     no se ha hecho. Lo único que ha pasado son viajes.

     Sin esto, el mínimo facturable de Tarifas (v_horas de arriba) le pondría
     mano de obra a un trabajo que nadie ha hecho todavía, y esa cifra entraría
     en la rentabilidad del mes como si fuera ingreso. El coste de las horas
     tampoco se cuenta por el aviso: el de cada viaje ya viene de su fila.

     OJO CON EL CRITERIO, que la primera versión lo tenía mal y lo cazó la
     prueba de la valoración. Decía solo «a.cerrado is null», y hay visitas
     CERRADAS cuyo timestamp `cerrado` está vacío: el estado de texto dice
     cerrado y la marca de fecha no se escribió. A esas les ponía la venta a
     CERO, es decir, le borraba el importe a visitas ya hechas, y algunas
     facturadas. Un fallo de los que se ven en la cuenta del banco.

     Así que no basta con que no haya fecha de cierre: tiene que ser una de
     estas, que son las que esta función reabre, y ninguna existía antes de
     hoy. Si mañana la oficina le quita el «esperando fecha» pero la visita
     sigue abierta con viajes apuntados, se sigue tratando igual, que es lo
     correcto: el trabajo sigue sin hacerse. */
  v_abierta := a.cerrado is null
               and (coalesce(a.espera_fecha, false)
                    or exists (select 1 from public.aviso_baldes
                                where aviso_id = p_aviso));
  if v_abierta then
    v_mano := 0; v_mat := 0; v_desp := 0;
    v_cdesp := 0; v_cmat := 0;
    v_horas := 0;
  end if;

  /* ---- El importe puesto a mano (27-11-2026) ---- */
  select imp_manual into v_manual from public.valoraciones where aviso_id = p_aviso;
  v_calc  := round(v_mano + v_desp + v_bdesp + v_mat, 2);
  v_coste := round(v_horas * coalesce(a.num_tecnicos, 1) * v_costeh
                   + v_cdesp + v_bcoste + v_cmat, 2);
  v_venta := coalesce(v_manual, v_calc);

  insert into public.valoraciones as v
    (aviso_id, imp_mano_obra, imp_desplazamiento, imp_materiales, imp_total, coste_total, margen, calculado)
  values (p_aviso, v_mano, round(v_desp + v_bdesp, 2), v_mat,
          v_venta, v_coste, round(v_venta - v_coste, 2), now())
  on conflict (aviso_id) do update set
    imp_mano_obra = excluded.imp_mano_obra,
    imp_desplazamiento = excluded.imp_desplazamiento,
    imp_materiales = excluded.imp_materiales,
    imp_total = excluded.imp_total,
    coste_total = excluded.coste_total,
    margen = excluded.margen,
    calculado = now();
  /* imp_manual, manual_por, manual_en y manual_nota NO están en esa lista a
     propósito: son de la oficina, no del cálculo, y un recálculo no los toca. */
end $function$;


-- ============================================================================
-- 5. La copia de seguridad se lleva la tabla nueva
--
-- La inspección del 01-11-2026 encontró 16 tablas fuera de la copia. No se
-- repite: cada tabla nueva entra aquí el mismo día que nace.
-- ============================================================================
-- Hecho en la aplicación el mismo día (TABLAS_COPIA de index.html), junto con
-- otras seis que se habían quedado fuera desde noviembre: aviso_tecnicos,
-- medidas, articulo_kit, contrato_cuotas, peticiones_material y
-- presupuesto_cambios. config_interna NO entra a propósito: guarda el secreto
-- de la función de avisos y la copia se descarga al ordenador de la oficina.
