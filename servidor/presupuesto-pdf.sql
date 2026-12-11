-- ============================================================================
-- ARIZA SAT · Los datos de la empresa en el presupuesto que ve el cliente
--                                                                10-12-2026
--
-- DE DÓNDE SALE
-- David, 10-12-2026, sobre el correo del presupuesto:
--   «En vez de ese botón debería de aparecer otro que descargue en pdf el
--    documento que se envía.»
--
-- EL PROBLEMA QUE HAY DETRÁS
-- La página que ve el cliente se puede imprimir, pero un presupuesto sin los
-- datos de quien lo emite no es un presupuesto: es un papel con precios. Hacen
-- falta la razón social, el NIF y el domicilio, que es lo que convierte la
-- oferta en un documento que el cliente puede archivar, enseñar a un tercero o
-- adjuntar a una reclamación.
--
-- Esos datos viven en public.ajustes, en la clave «empresa», y de ahí los lee
-- la aplicación de dentro. Pero el cliente NO tiene sesión: no puede leer
-- ajustes, y no debe poder, porque ahí hay también los límites de fuerza, las
-- tarifas y los recargos.
--
-- POR QUÉ NO SE ESCRIBEN A MANO EN LA APLICACIÓN
-- Porque ya hay dos datos escritos a mano en esa pantalla (el nombre comercial
-- y el teléfono) y es exactamente el error que nos costó cuatro semanas con el
-- dominio: un dato escrito en dos sitios se queda viejo en uno de los dos. El
-- día que la empresa cambie de domicilio o de teléfono, se cambia en Equipo y
-- el presupuesto del cliente tiene que cambiar solo.
--
-- QUÉ HACE ESTE FICHERO
-- Amplía presupuesto_publico para que devuelva, además de lo de siempre, un
-- bloque «empresa» con SOLO los datos que ya van impresos en cualquier
-- documento que sale de la casa. La función es security definer, así que lee
-- ajustes por su cuenta sin darle al cliente acceso a la tabla.
--
-- LO QUE NO DEVUELVE, Y ES A PROPÓSITO
-- De la clave «empresa» se cogen nueve campos uno por uno, nombrados. No se
-- devuelve el objeto entero: si algún día alguien guarda ahí algo interno, no
-- se publica solo. Y del resto de ajustes, nada.
--
-- SE PUEDE RELANZAR: es un create or replace de una función que ya existe, sin
-- tocar ninguna tabla ni ningún dato.
-- ============================================================================

create or replace function public.presupuesto_publico(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.presupuestos%rowtype;
  v_lineas jsonb;
  v_adj    jsonb;
  v_cliente text;
  v_puerta  text;
  v_em     jsonb;
  v_empresa jsonb;
begin
  if p_token is null or length(p_token) < 8 then
    return jsonb_build_object('ok', false, 'motivo', 'sin_token');
  end if;
  select * into p from public.presupuestos where token = p_token;
  if not found then
    return jsonb_build_object('ok', false, 'motivo', 'no_existe');
  end if;
  if p.estado = 'borrador' then
    return jsonb_build_object('ok', false, 'motivo', 'no_enviado');
  end if;

  begin
    insert into public.presupuesto_visitas (presupuesto_id) values (p.id);
  exception when others then
    null;  -- que no se pueda apuntar la visita no impide ver la oferta
  end;

  select coalesce(nombre, '') into v_cliente from public.clientes where id = p.cliente_id;
  select coalesce(codigo, '') into v_puerta  from public.puertas  where id = p.puerta_id;

  select coalesce(jsonb_agg(jsonb_build_object(
           'descripcion', l.descripcion, 'cantidad', l.cantidad,
           'unidad', l.unidad, 'precio', l.precio, 'importe', l.importe,
           'tipo', l.tipo, 'nombre', l.nombre, 'referencia', l.referencia,
           'detalle', l.detalle, 'dto', l.dto) order by l.orden), '[]'::jsonb)
    into v_lineas
    from public.presupuesto_lineas l
   where l.presupuesto_id = p.id;

  -- Solo los marcados como públicos: lo de la oficina se queda en la oficina
  select coalesce(jsonb_agg(jsonb_build_object(
           'nombre', a.nombre, 'descripcion', a.descripcion,
           'ruta', a.ruta, 'tipo', a.tipo, 'bytes', a.bytes) order by a.orden), '[]'::jsonb)
    into v_adj
    from public.presupuesto_adjuntos a
   where a.presupuesto_id = p.id and a.publico;

  -- ---- Quién emite la oferta (10-12-2026) ----
  -- Nueve campos nombrados, no el objeto entero. Si la clave no está o le
  -- falta algo, cada campo sale vacío y la aplicación decide qué hacer: no se
  -- inventa aquí ningún dato de la empresa.
  select valor into v_em from public.ajustes where clave = 'empresa';
  v_empresa := jsonb_build_object(
    'razon_social', coalesce(v_em->>'razon_social', ''),
    'nif',          coalesce(v_em->>'nif', ''),
    'domicilio',    coalesce(v_em->>'domicilio', ''),
    'cp',           coalesce(v_em->>'cp', ''),
    'poblacion',    coalesce(v_em->>'poblacion', ''),
    'provincia',    coalesce(v_em->>'provincia', ''),
    'telefono',     coalesce(v_em->>'telefono', ''),
    'email',        coalesce(v_em->>'email', ''),
    'web',          coalesce(v_em->>'web', ''));

  return jsonb_build_object(
    'ok', true,
    'referencia', p.referencia, 'titulo', p.titulo, 'descripcion', p.descripcion,
    'estado', p.estado, 'fecha', p.fecha, 'valido_hasta', p.valido_hasta,
    'caducado', (p.valido_hasta is not null and p.valido_hasta < current_date
                 and p.estado not in ('aceptado','convertido')),
    'cliente', v_cliente, 'puerta', v_puerta,
    'materiales', p.materiales, 'mano_obra', p.mano_obra,
    'desplazamiento', p.desplazamiento, 'descuento', p.descuento,
    'base', p.base, 'tipo_iva', p.tipo_iva, 'iva', p.iva, 'total', p.total,
    'condiciones', p.condiciones,
    'aceptado_el', p.aceptado_el, 'aceptado_por', p.aceptado_por,
    'rechazado_el', p.rechazado_el,
    'empresa', v_empresa,
    'adjuntos', v_adj,
    'lineas', v_lineas);
end;
$$;

grant execute on function public.presupuesto_publico(text) to anon, authenticated;

comment on function public.presupuesto_publico(text) is
  'La oferta como la ve el cliente por su enlace, con los datos de quien la emite '
  'para que se pueda descargar como documento. Nunca devuelve coste ni margen.';
