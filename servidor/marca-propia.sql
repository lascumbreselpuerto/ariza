-- ============================================================================
-- QUE CADA EMPRESA SALGA CON SU NOMBRE          Safe2door · 13-12-2026
-- ============================================================================
-- Encontrado en el repaso del 13-12-2026.
--
-- QUÉ PASABA, EN CLARO
-- Las pantallas que ve un cliente sin identificarse (la ficha de su puerta al
-- escanear el QR y su contrato de mantenimiento) llevaban el pie escrito a
-- mano: «Ariza Puertas y Automatismos». No era descuido de quien lo escribió:
-- es que esas dos funciones NO DEVOLVÍAN los datos de la empresa, así que la
-- aplicación no tenía de dónde sacarlos y no quedaba otra que teclearlos.
--
-- Mientras siga así, Safe2door no se puede instalar en otra empresa: el cliente
-- de esa empresa escanearía la puerta y leería el nombre de Ariza.
--
-- QUÉ HACE ESTE FICHERO
-- Añade a ficha_publica y a contrato_publico la misma clave «empresa» que ya
-- devuelve presupuesto_publico desde el 10-12-2026, con los mismos campos
-- nombrados y la misma regla: campos uno a uno, nunca el objeto entero de
-- ajustes, para que nada interno salga solo el día que se guarde algo nuevo ahí.
--
-- QUÉ SALE Y QUÉ NO
-- Salen la razón social, el nombre comercial y el teléfono: los tres van ya
-- impresos en la etiqueta QR que lleva pegada la puerta, así que no se publica
-- nada que el cliente no tenga delante. NO sale el NIF, ni el domicilio, ni el
-- correo: en la ficha de una puerta no pintan nada. El presupuesto y el
-- contrato sí los llevan, porque son documentos, y los piden por su propia vía.
--
-- Se puede ejecutar las veces que haga falta.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Las dos funciones
-- ---------------------------------------------------------------------------
-- Van dentro de una comprobación porque las tablas que necesitan («etiquetas»,
-- «contratos») no están en una base montada solo con los ficheros sueltos de
-- servidor/: esas tablas, y estas dos funciones, son de las que únicamente crea
-- el instalador. Sin la comprobación, este fichero reventaba al ejecutarlo
-- sobre una base así, que es justo lo que hace el banco de pruebas. (13-12-2026)

do $bloque$
begin
  if not exists (select 1 from information_schema.tables
                  where table_schema = 'public' and table_name = 'etiquetas') then
    raise notice 'no esta la tabla etiquetas: ficha_publica se queda como este';
  else
    execute $texto$
create or replace function public.ficha_publica(p_codigo text, p_token text)
returns json
language sql
security definer
set search_path = public
as $cuerpo$
  select json_build_object(
    'codigo', p.codigo, 'tipo', p.tipo, 'uso', p.uso,
    'marca', p.marca, 'modelo', p.modelo, 'ubicacion', p.ubicacion,
    'estado', p.estado, 'estado_desde', p.estado_desde,
    'ultima_revision', p.ultima_revision, 'proxima_revision', p.proxima_revision,
    'aviso', (select json_build_object('tipo', a.tipo, 'estado', a.estado,
                'creado', a.creado, 'fecha_prevista', a.fecha_prevista)
              from avisos a
              where a.puerta_id = p.id and a.cerrado is null and a.tipo <> 'comercial'
              order by a.creado desc limit 1),
    'documentos', (select coalesce(json_agg(json_build_object('nombre', d.nombre, 'tipo', d.tipo, 'ruta', d.ruta)
                     order by d.creado), '[]'::json)
                   from documentos d where d.puerta_id = p.id and d.publico),
    -- Quién mantiene esta puerta (13-12-2026). Tres campos y no más: los que
    -- van impresos en la propia etiqueta que el cliente acaba de escanear.
    'empresa', (select json_build_object(
                  'razon_social',     coalesce(aj.valor->>'razon_social', ''),
                  'nombre_comercial', coalesce(aj.valor->>'nombre_comercial', ''),
                  'telefono',         coalesce(aj.valor->>'telefono', ''))
                from ajustes aj where aj.clave = 'empresa'))
  from puertas p join etiquetas e on e.codigo = p.codigo
  where p.codigo = p_codigo and e.token = p_token;
$cuerpo$;
    $texto$;
    execute 'revoke execute on function public.ficha_publica(text, text) from public';
    execute 'grant execute on function public.ficha_publica(text, text) to anon, authenticated, service_role';
    execute $texto$
      comment on function public.ficha_publica(text, text) is
        'La ficha que ve quien escanea el QR de una puerta. Desde el 13-12-2026 '
        'devuelve tambien quien la mantiene, para que el pie no lleve ninguna '
        'empresa escrita a mano y Safe2door sirva a cualquier instalador.';
    $texto$;
    raise notice 'ficha_publica: ya manda quien mantiene la puerta';
  end if;

  /* Aquí no basta con mirar si está la tabla: en una base montada solo con los
     ficheros sueltos, «contratos» existe pero sin fecha_vencimiento, porque la
     tabla completa es de las que trae el instalador. Así que se intenta y, si
     la base no da para tanto, se dice y se sigue: lo que no puede es parar el
     resto de la instalación. (13-12-2026) */
  begin
    execute $texto$
create or replace function public.contrato_publico(p_token text)
returns jsonb
language sql
stable security definer
set search_path to 'public'
as $cuerpo$
  select jsonb_build_object(
    'referencia', k.referencia,
    'estado', k.estado,
    'cliente', c.nombre,
    'alta', k.fecha_alta,
    'vence', k.fecha_vencimiento,
    'a_peticion', k.a_peticion,
    'periodicidad_meses', k.periodicidad_meses,
    'incluye', k.incluye,
    'excluye', k.excluye,
    'clausulas', k.clausulas,
    'prioridad_horas', k.prioridad_horas,
    'firmado_el', k.firmado_el,
    'puertas', coalesce((
      select jsonb_agg(jsonb_build_object(
               'codigo', p.codigo, 'tipo', p.tipo, 'direccion', p.direccion,
               'ubicacion', p.ubicacion, 'marca', p.marca, 'modelo', p.modelo,
               'ultima_revision', p.ultima_revision, 'proxima_revision', p.proxima_revision)
             order by p.codigo)
        from public.contrato_puertas cp
        join public.puertas p on p.id = cp.puerta_id
       where cp.contrato_id = k.id), '[]'::jsonb),
    -- Quién presta el servicio (13-12-2026), por el mismo motivo que arriba.
    'empresa', (select jsonb_build_object(
                  'razon_social',     coalesce(aj.valor->>'razon_social', ''),
                  'nombre_comercial', coalesce(aj.valor->>'nombre_comercial', ''),
                  'telefono',         coalesce(aj.valor->>'telefono', ''))
                from public.ajustes aj where aj.clave = 'empresa'))
    from public.contratos k
    join public.clientes c on c.id = k.cliente_id
   where k.token = p_token and k.estado <> 'baja';
$cuerpo$;
    $texto$;
    execute 'revoke execute on function public.contrato_publico(text) from public';
    execute 'grant execute on function public.contrato_publico(text) to anon, authenticated, service_role';
    execute $texto$
      comment on function public.contrato_publico(text) is
        'El contrato que ve el cliente por su enlace. Desde el 13-12-2026 devuelve '
        'tambien quien presta el servicio, por el mismo motivo que ficha_publica.';
    $texto$;
    raise notice 'contrato_publico: ya manda quien presta el servicio';
  exception when undefined_table or undefined_column then
    raise notice 'esta base no tiene el contrato completo: contrato_publico se queda como este';
  end;
end $bloque$;

select 'Listo: la ficha de la puerta y el contrato ya dicen de que empresa son.' as resultado;
