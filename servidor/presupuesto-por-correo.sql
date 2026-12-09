-- ============================================================================
-- ARIZA SAT · Mandar el presupuesto al cliente de verdad
--                                                                09-12-2026
--
-- DE DÓNDE SALE
-- David, 09-12-2026:
--   «a la hora de enviar, no envía el correo, no envía el presupuesto, no
--    envía el documento. Me dice enviar, se le da enviar, se marca como
--    enviado, pero no abre ninguna aplicación de correo ni envía nada.»
--
-- No era un fallo: estaba sin hacer. El botón se llamaba «Ya se lo he mandado»
-- y lo único que hacía era dejar escrito a quién y cuándo, para cuando el
-- cliente dijera que no le había llegado. Mandarlo había que hacerlo a mano
-- por fuera.
--
-- El parte y el contrato sí salen solos desde hace tiempo, por la función de
-- correo del servidor. Esto le añade la pieza que faltaba al presupuesto, con
-- el mismo patrón: la aplicación no conoce el secreto de la función de correo,
-- se lo pide a la base de datos.
--
-- QUÉ AÑADE
--   1. enviar_presupuesto(presupuesto, destino, contacto), que pide el envío.
--   2. correo_del_presupuesto(presupuesto), para que la pantalla enseñe el
--      correo exacto al que va a salir en vez de adivinarlo.
--
-- Lo que NO se toca: anotar un envío a mano sigue existiendo, porque un
-- presupuesto también se manda por WhatsApp o se entrega en mano, y eso hay
-- que poder apuntarlo igual.
--
-- Se puede ejecutar varias veces sin romper nada.
--
-- DESPUÉS DE ESTO hay que subir la versión nueva de la función de correo
-- (avisar.ts): sin ella, enviar_presupuesto pide un envío que la función
-- todavía no sabe atender, y el presupuesto no saldría.
-- ============================================================================

-- ---- 1. A qué correo iría este presupuesto ----
-- El orden es el mismo que propone la pantalla: lo que se escriba a mano manda;
-- si no, el contacto elegido; si no, el contacto principal del cliente; y si no,
-- el correo de la ficha del cliente, que es lo que había antes de que
-- existieran los contactos.
create or replace function public.correo_del_presupuesto(
  p_presupuesto uuid, p_destino text default null, p_contacto uuid default null)
returns text language sql stable security definer
set search_path = public as $$
  select coalesce(
           -- a mano, solo si de verdad parece un correo: en ese campo también
           -- se escriben teléfonos y «entregado en mano»
           (select nullif(btrim(p_destino), '')
              where btrim(coalesce(p_destino,'')) like '%@%.%'),
           (select nullif(btrim(co.email), '') from public.contactos co
             where co.id = p_contacto),
           (select nullif(btrim(co.email), '') from public.contactos co
             where co.cliente_id = pz.cliente_id and co.principal
             order by co.creado limit 1),
           (select nullif(btrim(c.email), '') from public.clientes c
             where c.id = pz.cliente_id)
         )
    from public.presupuestos pz
   where pz.id = p_presupuesto;
$$;

grant execute on function public.correo_del_presupuesto(uuid, text, uuid) to authenticated;

-- ---- 2. Mandarlo ----
-- Devuelve un objeto con ok y, cuando no se puede, el motivo. Se eligió jsonb y
-- no un booleano porque aquí hay cuatro motivos distintos por los que un envío
-- no sale, y «false» a secas obliga a la pantalla a adivinar cuál es.
--
--   ok           se ha pedido el envío, y el correo al que va
--   no_gestion   quien lo pide no es oficina ni administrador
--   no_existe    ese presupuesto no está
--   borrador     un borrador no se manda: primero se emite
--   sin_enlace   no tiene token, así que no hay nada que el cliente pueda abrir
--   sin_correo   no hay ninguna dirección a la que mandarlo
--   sin_config   falta la dirección o el secreto de la función de correo
create or replace function public.enviar_presupuesto(
  p_presupuesto uuid, p_destino text default null, p_contacto uuid default null)
returns jsonb language plpgsql security definer
set search_path = public, extensions as $$
declare
  pz     public.presupuestos;
  v_sec  text;
  v_url  text;
  v_mail text;
begin
  if not public.es_gestion() then
    return jsonb_build_object('ok', false, 'motivo', 'no_gestion');
  end if;

  select * into pz from public.presupuestos where id = p_presupuesto;
  if not found then
    return jsonb_build_object('ok', false, 'motivo', 'no_existe');
  end if;

  /* Un borrador no se manda. No es una restricción caprichosa: los importes se
     congelan al emitir, y un borrador puede cambiar después de que el cliente
     lo haya visto. */
  if coalesce(pz.estado, 'borrador') = 'borrador' then
    return jsonb_build_object('ok', false, 'motivo', 'borrador');
  end if;

  /* Sin token no hay enlace, y el correo del presupuesto es precisamente el
     enlace por el que el cliente lo ve y lo acepta. */
  if nullif(btrim(coalesce(pz.token, '')), '') is null then
    return jsonb_build_object('ok', false, 'motivo', 'sin_enlace');
  end if;

  v_mail := public.correo_del_presupuesto(p_presupuesto, p_destino, p_contacto);
  if v_mail is null then
    return jsonb_build_object('ok', false, 'motivo', 'sin_correo');
  end if;

  select valor into v_url from public.config_interna where clave = 'avisos_url';
  select valor into v_sec from public.config_interna where clave = 'avisos_secreto';
  if v_url is null or v_sec is null then
    return jsonb_build_object('ok', false, 'motivo', 'sin_config');
  end if;

  /* El destino se manda resuelto, para que la función de correo no tenga que
     repetir la misma decisión y las dos puedan discrepar. El contacto va
     aparte porque es lo que se apunta en el historial de envíos. */
  perform net.http_post(
    url     := v_url,
    headers := jsonb_build_object('Content-Type','application/json','x-ariza-secreto', v_sec),
    body    := jsonb_build_object(
                 'tipo','presupuesto',
                 'presupuesto_id', p_presupuesto,
                 'destino', v_mail,
                 'contacto_id', p_contacto,
                 'por', coalesce(nullif(btrim(current_setting('request.jwt.claim.email', true)), ''), ''))
  );
  return jsonb_build_object('ok', true, 'correo', v_mail);
end $$;

grant execute on function public.enviar_presupuesto(uuid, text, uuid) to authenticated;

comment on function public.enviar_presupuesto(uuid, text, uuid) is
  'Pide a la función de correo que mande el presupuesto al cliente, con su '
  'enlace para verlo y aceptarlo. La hora de envío la escribe la función de '
  'correo cuando el envío se acepta de verdad, no cuando se pide.';

select 'Listo: enviar_presupuesto() y correo_del_presupuesto(). '
    || 'Ahora sube la versión nueva de la función de correo (avisar.ts): sin '
    || 'ella el presupuesto no sale.' as resultado;
