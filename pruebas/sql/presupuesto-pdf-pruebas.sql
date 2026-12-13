-- ============================================================================
-- Prueba de servidor/presupuesto-pdf.sql
--
-- Lo que se vigila: que la oferta que ve el cliente lleve los datos de quien la
-- emite, para que pueda descargarla como documento, Y QUE NO LLEVE EL COSTE NI
-- EL MARGEN, que es lo único que de verdad no puede escaparse por aquí.
--
-- Esta función es security definer: se ejecuta con los permisos de quien la
-- creó, no con los de quien la llama. Es la única forma de que un cliente sin
-- sesión lea los datos de la empresa sin darle acceso a public.ajustes, donde
-- están también las tarifas y los límites de fuerza. Y es justo por eso por lo
-- que hay que comprobar campo por campo lo que devuelve: un descuido aquí
-- publica cosas de dentro.
-- ============================================================================

do $$
declare
  v_cli uuid;
  v_pz  uuid;
  r     jsonb;
  em    jsonb;
begin
  -- ---- Los datos de la empresa, como los tiene la oficina ----
  insert into public.ajustes (clave, valor) values ('empresa', jsonb_build_object(
    'razon_social', 'Ariza Puertas y Automatismos S.L.U.',
    'nif',          'B72004849',
    'domicilio',    'Calle Orilla 19',
    'cp',           '11500',
    'poblacion',    'El Puerto de Santa María',
    'provincia',    'Cádiz',
    'telefono',     '661 352 795',
    'email',        'arizapuertasautomaticas@gmail.com',
    'web',          'arizapa.es',
    -- Y algo que NO es del cliente, a propósito: tiene que quedarse dentro.
    'responsable_tecnico', 'David Ariza Arana'))
  on conflict (clave) do update set valor = excluded.valor;

  insert into public.clientes (nombre, email)
    values ('Comunidad del PDF', 'pdf@ejemplo.es')
    returning id into v_cli;

  insert into public.presupuestos
    (cliente_id, referencia, titulo, descripcion, condiciones, estado, token,
     fecha, valido_hasta, base, descuento, tipo_iva, iva, total,
     materiales, mano_obra, desplazamiento)
  values
    (v_cli, 'PR-8001', 'Cambio del cuadro', 'Sustitución por avería.',
     'Garantía de 2 años.', 'enviado', 'PDFTOKEN12345',
     current_date, current_date + 30, 1000, 0, 21, 210, 1210, 400, 540, 60)
    returning id into v_pz;

  insert into public.presupuesto_lineas
    (presupuesto_id, orden, tipo, descripcion, cantidad, unidad, precio, importe)
  values
    (v_pz, 1, 'material', 'Cuadro de maniobra', 1, 'ud', 400, 400),
    (v_pz, 2, 'mano_obra', 'Mano de obra', 6, 'h', 90, 540);

  r := public.presupuesto_publico('PDFTOKEN12345');

  if not (r->>'ok')::boolean then
    raise exception 'la oferta no se puede ver: %', r->>'motivo';
  end if;
  raise notice 'la oferta se ve por su enlace, sin sesión';

  -- ---- Los datos de quien la emite ----
  em := r->'empresa';
  if em is null or em = 'null'::jsonb then
    raise exception 'la oferta no trae los datos de la empresa: sin ellos no es un documento';
  end if;
  raise notice 'trae el bloque de la empresa';

  if em->>'razon_social' <> 'Ariza Puertas y Automatismos S.L.U.' then
    raise exception 'razón social mal: %', em->>'razon_social';
  end if;
  if em->>'nif' <> 'B72004849' then
    raise exception 'NIF mal: %', em->>'nif';
  end if;
  raise notice 'con la razón social y el NIF, que es lo que lo hace documento';

  if em->>'domicilio' <> 'Calle Orilla 19' or em->>'cp' <> '11500'
     or em->>'poblacion' <> 'El Puerto de Santa María' or em->>'provincia' <> 'Cádiz' then
    raise exception 'el domicilio no sale entero: %', em;
  end if;
  raise notice 'y con el domicilio completo';

  if em->>'telefono' <> '661 352 795' or em->>'email' is null or em->>'web' <> 'arizapa.es' then
    raise exception 'los datos de contacto no salen: %', em;
  end if;
  raise notice 'y el teléfono, el correo y la web';

  -- ---- Lo que NO se publica ----
  -- Se devuelven once campos nombrados, no el objeto de ajustes entero. Si
  -- algún día alguien mete algo interno en esa clave, no se publica solo.
  -- Eran nueve hasta el 13-12-2026: ese día se añadieron nombre_comercial y
  -- representante porque el documento del cliente tiene que ser el mismo que
  -- el de la oficina, y la oficina imprime el nombre comercial en la cabecera
  -- y el del representante bajo la firma. Los dos salen ya en el papel que el
  -- cliente recibe por correo, así que publicarlos no enseña nada nuevo.
  if em ? 'responsable_tecnico' then
    raise exception 'se está publicando el objeto entero de ajustes: salió responsable_tecnico';
  end if;
  if (select count(*) from jsonb_object_keys(em)) <> 11 then
    raise exception 'el bloque de empresa tiene % campos y deberían ser 11: %',
      (select count(*) from jsonb_object_keys(em)), em;
  end if;
  raise notice 'y NADA más de los ajustes: once campos nombrados y punto';

  -- ---- Lo de siempre, que no se puede haber roto ----
  if r->>'referencia' <> 'PR-8001' or r->>'titulo' <> 'Cambio del cuadro' then
    raise exception 'la oferta ha perdido sus datos: %', r;
  end if;
  if (r->>'total')::numeric <> 1210 or (r->>'iva')::numeric <> 210 then
    raise exception 'los importes no cuadran: %', r;
  end if;
  if jsonb_array_length(r->'lineas') <> 2 then
    raise exception 'las líneas no salen: %', r->'lineas';
  end if;
  raise notice 'la oferta sigue trayendo su referencia, sus importes y sus líneas';

  -- ---- Y lo que no puede salir NUNCA ----
  if r::text ~* '"coste' or r::text ~* '"margen' then
    raise exception 'LA OFERTA DEL CLIENTE LLEVA COSTE O MARGEN: %', r;
  end if;
  raise notice 'y NO lleva coste ni margen, que es lo que importa de verdad';

  -- ---- Un borrador no se ve, aunque tenga token ----
  update public.presupuestos set estado = 'borrador' where id = v_pz;
  r := public.presupuesto_publico('PDFTOKEN12345');
  if (r->>'ok')::boolean or r->>'motivo' <> 'no_enviado' then
    raise exception 'un borrador se está viendo: %', r;
  end if;
  raise notice 'un borrador sigue sin verse, aunque alguien tenga el enlace';

  -- ---- Sin la clave «empresa» no se cae: devuelve los campos vacíos ----
  -- Es lo que pasa en una base recién instalada, antes de que la oficina meta
  -- sus datos en Equipo. La aplicación entonces no ofrece la descarga, pero la
  -- oferta se tiene que seguir viendo y pudiendo aceptar.
  update public.presupuestos set estado = 'enviado' where id = v_pz;
  delete from public.ajustes where clave = 'empresa';
  r := public.presupuesto_publico('PDFTOKEN12345');
  if not (r->>'ok')::boolean then
    raise exception 'sin los datos de la empresa la oferta ha dejado de verse: %', r;
  end if;
  if r->'empresa'->>'razon_social' <> '' then
    raise exception 'se está inventando una razón social: %', r->'empresa';
  end if;
  raise notice 'sin los datos de la empresa la oferta se sigue viendo, con los campos vacíos';

  raise notice 'se puede relanzar: es un create or replace y no toca ninguna tabla';
end $$;
