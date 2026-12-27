-- ============================================================================
-- Safe2door · La inspección: vender el informe de situación
--
-- POR QUÉ
-- David, 26-12-2026, usando la aplicación:
--
--   «"El informe de situación" es un producto que debemos y podemos vender y
--    ahora sale a través de la creación de documentación cuando es un producto
--    diferente al de documentación completa para el cumplimiento de la
--    normativa. Necesito un crear o realizar "informe de situación", con el
--    cual vendemos una inspección de la o las puertas que el cliente solicite.
--    Se pueden vender por separado o no cobrar al estar dentro de un servicio
--    gratuito, pero es un tema que debe de comenzar siendo independiente y
--    debe de poderse utilizar para futuras documentaciones de esa misma
--    puerta: se realiza informe de situación, de ese informe sale una oferta de
--    adecuación para cumplimiento de normativa, y una vez que eso se cumpla,
--    poder hacer la documentación obligatoria.»
--
-- QUÉ HABÍA
-- El documento existía y está bien hecho: informe técnico de situación y
-- deficiencias, con sus comprobaciones por familia, sus fotos numeradas y su
-- marca de agua de «no es una declaración de conformidad». Y de él ya salía la
-- propuesta de actuaciones de adecuación.
--
-- Lo que no existía era la forma de VENDERLO. El informe vivía dentro de un
-- expediente de documentación, y para hacer uno había que entrar por el camino
-- de «vamos a documentar esta puerta para que cumpla». Una inspección no es
-- eso: el cliente llama, se va, se miran sus puertas y se le entrega un informe
-- diciendo cómo están. Después comprará la adecuación o no.
--
-- Y al no ser una visita, no se agendaba, no se asignaba a nadie, no contaba
-- horas ni desplazamiento y no entraba en pendiente de facturar. Un producto
-- que no pasa por donde pasa lo que se vende, no se cobra.
--
-- QUÉ SE HACE
-- La inspección pasa a ser un TIPO DE VISITA, como una avería o una preventiva,
-- y hereda todo eso sin inventar nada. Lleva el guion de revisión de cada
-- puerta, igual que la preventiva, y se diferencia en lo que ocurre después:
-- una preventiva es del contrato y reprograma la siguiente revisión; una
-- inspección se vende suelta y NO toca el calendario de mantenimiento de nadie.
--
-- CÓMO SE COBRA
-- Decisión de David, 27-12-2026, preguntado expresamente: por PUERTA
-- INSPECCIONADA. Cuatro puertas, cuatro veces el precio. Es lo que se puede
-- decir por teléfono sin hacer cuentas, y es lo que el cliente entiende.
--
--   · El precio por puerta lo pone administración en Equipo → Tarifas.
--   · El desplazamiento se cobra como en cualquier visita, una vez.
--   · La mano de obra NO se cobra aparte: el precio por puerta ya la incluye.
--     Si no, se estaría cobrando dos veces lo mismo.
--   · El COSTE sí cuenta las horas de verdad, como siempre, para que el margen
--     diga la verdad: si inspeccionar cuatro puertas lleva toda la mañana y el
--     precio por puerta es bajo, eso tiene que verse.
--   · Y se puede no cobrar, con la casilla de siempre: David lo pidió así
--     porque a veces la inspección es el gancho comercial.
--
-- CÓMO SE EJECUTA
-- Entero, de una vez, en el editor SQL de Supabase. Se puede repetir.
-- ============================================================================


-- ============================================================================
-- 1. El precio por puerta inspeccionada
-- ============================================================================
alter table public.tarifas add column if not exists precio_inspeccion_puerta numeric;

comment on column public.tarifas.precio_inspeccion_puerta is
  'Lo que se cobra por cada puerta de una inspección vendida. Incluye la mano de obra de mirarla.';


-- ============================================================================
-- 2. El tipo de visita
--
-- La columna avisos.tipo tiene una lista cerrada de valores en unas
-- instalaciones y no la tiene en otras, según de qué fecha venga la base. Donde
-- la hay, hay que dejar entrar el tipo nuevo o la aplicación no podrá crear ni
-- una sola inspección.
--
-- 27-12-2026: la primera versión de este bloque se limitaba a AVISAR y abortar
-- si la lista no admitía «inspeccion». Eso está mal: la instalación de Ariza SÍ
-- tiene la lista, así que el script se paraba y dejaba el trabajo a medias sin
-- que hubiera nada que decidir. Ahora la amplía él, que es lo que hay que hacer.
--
-- Se amplía la lista que haya, sin reescribirla: si alguien añadió un tipo suyo
-- en producción, ese tipo se conserva. Solo se mete un valor más.
--
-- Probado a mano el 27-12-2026 sobre un Postgres con la misma restricción que
-- tiene Ariza, porque el banco de pruebas no la monta y este camino no se
-- recorría nunca: amplía bien, no deja rastro, se puede repetir, los tipos de
-- siempre siguen entrando y uno inventado sigue sin entrar.
-- ============================================================================
do $$
declare
  v_nombre text;
  v_def    text;
  v_nueva  text;
begin
  select conname, pg_get_constraintdef(oid) into v_nombre, v_def
    from pg_constraint
   where conrelid = 'public.avisos'::regclass
     and contype = 'c'
     and pg_get_constraintdef(oid) ilike '%tipo%'
     and pg_get_constraintdef(oid) ilike '%mantenimiento%'
   limit 1;

  if v_nombre is null then
    raise notice 'avisos.tipo no tiene lista cerrada de valores: no hay nada que ampliar.';
    return;
  end if;

  if v_def ilike '%inspeccion%' then
    raise notice 'El tipo «inspeccion» ya estaba admitido en %.', v_nombre;
    return;
  end if;

  -- La forma que tiene siempre: CHECK ((tipo = ANY (ARRAY['averia'::text, ...])))
  -- Se mete el valor nuevo justo antes del primer corchete de cierre, que es el
  -- del ARRAY. Si la restricción estuviera escrita de otra manera, no se toca
  -- nada y se dice: antes quedarse corto que romper la tabla de avisos.
  if position('ARRAY[' in v_def) = 0 or position(']' in v_def) = 0 then
    raise exception 'La restricción % no tiene la forma esperada y no se amplía sola: %',
      v_nombre, v_def;
  end if;

  v_nueva := regexp_replace(v_def, '\]', ', ''inspeccion''::text]');

  execute format('alter table public.avisos drop constraint %I', v_nombre);
  execute format('alter table public.avisos add constraint %I %s', v_nombre, v_nueva);
  raise notice 'Ampliada % para que admita «inspeccion».', v_nombre;
end $$;

-- Y se comprueba que de verdad entra: se mete una fila de mentira y se deshace
-- enseguida con una excepción provocada, que tira atrás todo el subbloque. Así
-- NO queda rastro: ni la fila, ni un borrado en la papelera, ni un hueco en la
-- numeración. Si la restricción hubiera quedado mal, canta aquí y no el día que
-- la oficina venda la primera inspección.
do $$
begin
  begin
    insert into public.avisos (tipo) values ('inspeccion');
    raise exception 'inspeccion_ok';   -- provocada: deshace el insert de arriba
  exception
    when check_violation then
      raise exception 'El tipo «inspeccion» sigue sin entrar en avisos.tipo.';
    when others then
      if sqlerrm = 'inspeccion_ok' then
        raise notice 'Comprobado: ya se pueden crear inspecciones, y no ha quedado rastro.';
      else
        raise;
      end if;
  end;
end $$;


-- ============================================================================
-- 2 bis. La lista de tipos que tiene guardada la empresa
--
-- 27-12-2026, descubierto al probarlo en producción: la aplicación NO ofrece
-- siempre los tipos de fábrica. Si en ajustes hay una clave «tipos_asistencia»
-- con una lista propia, esa manda y la de fábrica se ignora entera
-- (lista('tipos_asistencia', ...) en index.html). O sea que un tipo nuevo puede
-- existir en el código, estar admitido en la tabla y aun así NO aparecer nunca
-- en el desplegable, sin que nada avise.
--
-- Es exactamente lo que pasó: el SQL se ejecutó bien, la aplicación se publicó
-- bien, y en el desplegable seguían saliendo los seis de siempre.
--
-- Esto lo añade al final de la lista guardada, sin tocar el orden de lo que ya
-- había y sin reescribirla: si alguien quitó un tipo a propósito, sigue quitado.
-- ============================================================================
do $$
declare
  v_lista jsonb;
begin
  select valor into v_lista from public.ajustes where clave = 'tipos_asistencia';

  if v_lista is null then
    raise notice 'No hay lista propia de tipos guardada: la aplicación usa la de fábrica, '
                 'y ahí el tipo nuevo ya está. Nada que hacer aquí.';
    return;
  end if;

  if jsonb_typeof(v_lista) <> 'array' then
    raise exception 'ajustes.tipos_asistencia no es una lista: %. No se toca.', v_lista;
  end if;

  raise notice 'Lista guardada antes: %', v_lista;

  if v_lista ? 'inspeccion' then
    raise notice 'Ya contenía «inspeccion»: no se cambia nada.';
    return;
  end if;

  update public.ajustes
     set valor = v_lista || '["inspeccion"]'::jsonb,
         actualizado = now()
   where clave = 'tipos_asistencia';

  raise notice 'Lista guardada ahora: %', (select valor from public.ajustes
                                            where clave = 'tipos_asistencia');
  raise notice 'Recarga la aplicación y el tipo saldrá el último del desplegable.';
end $$;


-- ============================================================================
-- 3. Lo que se cobra por una inspección
--
-- La función se copia TAL CUAL de servidor/baldes.sql, que es la última que la
-- redefinió (24-12-2026), y se le añade solo el bloque marcado «27-12-2026».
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
  -- Añadidas el 27-12-2026 para la inspección vendida
  v_puertas int := 0;           -- cuántas puertas se han inspeccionado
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

  /* ---- LA INSPECCIÓN SE COBRA POR PUERTA (27-12-2026) -------------------
     David, preguntado expresamente: «precio por puerta inspeccionada».

     Se cuentan las puertas del parte (aviso_puertas) y, si no hay ninguna
     marcada, la puerta principal de la visita: inspeccionar una puerta es
     inspeccionar una puerta, aunque nadie haya tocado la lista.

     La MANO DE OBRA pasa a cero y la sustituye el precio por puerta. No se
     suman las dos: el precio por puerta ya paga el rato de mirarla, y cobrar
     además las horas sería cobrar dos veces lo mismo. El COSTE no se toca y
     sigue contando las horas de verdad, que es lo que hace que el margen diga
     la verdad el día que cuatro puertas se lleven toda la mañana.

     Sin precio puesto en Tarifas, la inspección vale CERO y se queda en la
     lista de lo que está sin valorar. Es a propósito: más vale que cante que
     inventarse un importe. */
  if a.tipo = 'inspeccion' then
    /* Se cuenta la UNIÓN de las dos, igual que hace la pantalla: la puerta
       principal vive en avisos.puerta_id y puede estar también en la lista. Si
       se contara solo la lista, una inspección de una puerta sola valdría cero,
       y si se sumaran las dos por separado, esa puerta se cobraría dos veces. */
    select count(*) into v_puertas from (
      select a.puerta_id as pid where a.puerta_id is not null
      union
      select ap.puerta_id from public.aviso_puertas ap where ap.aviso_id = p_aviso
    ) u;
    v_mano := round(coalesce(t.precio_inspeccion_puerta, 0) * v_puertas
                    * (1 - v_dto_mo / 100), 2);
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

  /* ---- LOS VIAJES EN BALDE DE ESTA ASISTENCIA (24-12-2026) ---- */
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
    if coalesce(b.urgencia_factor, 0) > 0 then
      v_bd := round(v_bd * b.urgencia_factor, 2);
      v_bc := round(v_bc * b.urgencia_factor, 2);
    end if;
    if coalesce(b.cobrar, false) then v_bdesp := v_bdesp + v_bd; end if;
    v_bcoste := v_bcoste + v_bc
                + round(coalesce(b.horas, 0) * coalesce(b.num_tecnicos, 1)
                        * t.coste_hora
                        * (case when coalesce(b.urgencia_factor, 0) > 0
                                then b.urgencia_factor else 1 end), 2);
  end loop;

  /* ---- MIENTRAS LA ASISTENCIA SIGUE VIVA (24-12-2026) ---- */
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
