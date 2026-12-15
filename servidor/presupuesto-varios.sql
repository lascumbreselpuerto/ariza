-- ============================================================================
-- MANDAR LA OFERTA A VARIOS Y SABER QUIÉN LA ABRE    Safe2door · 16-12-2026
-- ============================================================================
-- DAVID, 16-12-2026: «me gustaría también que me saliera en la vista previa o
-- lista de presupuestos si se ha abierto, cuántas veces y quién si son varios
-- los receptores, cosa que tampoco hace, el poder enviar a varios correos a la
-- vez.»
--
-- CÓMO ESTABA
-- Un presupuesto tiene UN token y, por tanto, UN enlace. Se puede mandar a
-- varias personas una detrás de otra (cada salida queda apuntada en
-- presupuesto_envios), pero todas reciben el mismo enlace. Y las aperturas se
-- apuntan en presupuesto_visitas con la hora y nada más. Así que se sabe
-- cuántas veces se ha abierto la oferta, pero no quién de los tres la abrió.
--
-- QUÉ HACE ESTE FICHERO
-- Le da a cada envío SU PROPIO enlace y apunta cada apertura contra el enlace
-- por el que se entró. Con eso, la lista puede decir «el jefe de obra lo ha
-- abierto 4 veces y el aparejador ninguna», que es lo que se quiere saber antes
-- de llamar a uno o a otro.
--
-- LO QUE ESTO NO PUEDE SABER, Y CONVIENE TENERLO CLARO
-- Lo que se mide es por QUÉ ENLACE se ha entrado, no quién estaba delante de la
-- pantalla. Si el jefe de obra reenvía su correo al aparejador, las aperturas
-- del aparejador se le apuntan al jefe de obra. No hay forma de distinguirlo sin
-- pedirle al cliente que se identifique, y a un cliente no se le pide eso para
-- leer un presupuesto. Así que la pantalla dirá «abierto desde el enlace de X»,
-- no «lo abrió X».
--
-- El enlace de siempre, el del presupuesto, SIGUE FUNCIONANDO: es el del QR, el
-- de WhatsApp y el de todos los correos ya mandados. Las aperturas por ahí
-- quedan sin destinatario, que es exactamente lo que son.
--
-- Se puede ejecutar las veces que haga falta.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Un enlace por envío
-- ---------------------------------------------------------------------------
alter table if exists public.presupuesto_envios
  add column if not exists token text;

-- Único, para que un enlace no pueda llevar a dos sitios. Parcial, porque los
-- envíos de antes de hoy no tienen token y nulo no choca con nulo de todas
-- formas: el índice parcial lo deja dicho y además no ocupa por ellos.
create unique index if not exists presupuesto_envios_token_idx
  on public.presupuesto_envios (token) where token is not null;

comment on column public.presupuesto_envios.token is
  'El enlace propio de este destinatario. Las aperturas por él se le apuntan a '
  'él. Los envíos anteriores al 16-12-2026 no tienen: sus aperturas van sin '
  'destinatario, que es lo que de verdad se sabe de ellas.';

-- ---------------------------------------------------------------------------
-- 2. Por qué enlace se entró
-- ---------------------------------------------------------------------------
alter table if exists public.presupuesto_visitas
  add column if not exists envio_id uuid;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'presupuesto_visitas_envio_fk') then
    alter table public.presupuesto_visitas
      add constraint presupuesto_visitas_envio_fk
      foreign key (envio_id) references public.presupuesto_envios(id) on delete set null;
  end if;
exception when others then
  raise notice 'no se ha podido enlazar la visita con el envío: %', sqlerrm;
end $$;

create index if not exists presupuesto_visitas_envio_idx
  on public.presupuesto_visitas (envio_id) where envio_id is not null;

comment on column public.presupuesto_visitas.envio_id is
  'El envío por cuyo enlace se entró, cuando se sabe. Vacío si se entró por el '
  'enlace general (el del QR, el de WhatsApp o un correo de antes del '
  '16-12-2026). OJO: dice por qué enlace se entró, no quién miraba la pantalla: '
  'un correo reenviado apunta las aperturas a quien lo recibió primero.';

-- ---------------------------------------------------------------------------
-- 3. El token de un envío nuevo, puesto por la base
-- ---------------------------------------------------------------------------
-- Lo pone la base y no el navegador por lo mismo que el rol del alta: un token
-- es una llave, y las llaves no las reparte quien las pide. Doce caracteres del
-- mismo alfabeto que el resto de la aplicación.
create or replace function public.token_envio()
returns text
language sql
volatile
as $$
  select upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
$$;

create or replace function public.envio_pone_token()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if new.token is null or btrim(new.token) = '' then
    new.token := public.token_envio();
  end if;
  return new;
end $function$;

drop trigger if exists tr_envio_pone_token on public.presupuesto_envios;
create trigger tr_envio_pone_token
  before insert on public.presupuesto_envios
  for each row execute function public.envio_pone_token();

revoke execute on function public.token_envio() from public, anon;
revoke execute on function public.envio_pone_token() from public, anon;

-- ---------------------------------------------------------------------------
-- 4. La oferta, abierta por el enlace del destinatario
-- ---------------------------------------------------------------------------
-- presupuesto_publico admite ahora las dos llaves: la del presupuesto (el QR, el
-- WhatsApp, los correos de antes) y la de cada envío. Y apunta la apertura
-- contra el envío cuando se entró por el suyo.
--
-- El cuerpo es el del fichero presupuesto-pdf.sql con dos cambios: cómo
-- encuentra el presupuesto y qué apunta al verlo. Lo demás no se toca.
do $bloque$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema='public' and table_name='presupuesto_envios'
                    and column_name='token') then
    raise notice 'falta la columna token: no se amplia presupuesto_publico';
    return;
  end if;

  execute $texto$
    create or replace function public.presupuesto_publico(p_token text)
    returns jsonb
    language plpgsql
    security definer
    set search_path = public
    as $cuerpo$
declare
  p public.presupuestos%rowtype;
  /* El envío por cuyo enlace se ha entrado, si se ha entrado por uno. (16-12-2026) */
  v_envio public.presupuesto_envios%rowtype;
  v_lineas jsonb;
  v_adj    jsonb;
  v_cliente text;
  v_puerta  text;
  v_em     jsonb;
  v_empresa jsonb;
  v_mk      jsonb;
  v_marca   jsonb;
  /* Ojo al nombre: v_cliente ya existía desde antes y lleva SOLO el nombre, que
     es lo que la pantalla pública imprime en la cabecera. Esta es la ficha
     entera, y se llama distinto. Llamarla igual dejó el fichero sin poder
     ejecutarse («duplicate declaration»), y eso no lo vio nadie hasta correr
     las pruebas de SQL. (13-12-2026) */
  v_cli_datos jsonb;
  v_contacto jsonb;
  v_puerta_d jsonb;
begin
  if p_token is null or length(p_token) < 8 then
    return jsonb_build_object('ok', false, 'motivo', 'sin_token');
  end if;
  -- El enlace de siempre, el del presupuesto: el del QR, el de WhatsApp y el de
  -- todos los correos mandados antes del 16-12-2026.
  select * into p from public.presupuestos where token = p_token;
  if not found then
    -- Y si no es ese, el enlace propio de un destinatario. (16-12-2026)
    select * into v_envio from public.presupuesto_envios where token = p_token;
    if found then
      select * into p from public.presupuestos where id = v_envio.presupuesto_id;
    end if;
  end if;
  if p.id is null then
    -- Con el teléfono de la empresa aunque el enlace no valga: es justo cuando
    -- el cliente necesita llamar. Antes la pantalla lo llevaba escrito a mano y
    -- en otra empresa habría dado el número de Ariza. (13-12-2026)
    return jsonb_build_object('ok', false, 'motivo', 'no_existe',
      'empresa', (select jsonb_build_object(
                    'razon_social', coalesce(aj.valor->>'razon_social', ''),
                    'telefono',     coalesce(aj.valor->>'telefono', ''))
                  from public.ajustes aj where aj.clave = 'empresa'));
  end if;
  if p.estado = 'borrador' then
    return jsonb_build_object('ok', false, 'motivo', 'no_enviado',
      'empresa', (select jsonb_build_object(
                    'razon_social', coalesce(aj.valor->>'razon_social', ''),
                    'telefono',     coalesce(aj.valor->>'telefono', ''))
                  from public.ajustes aj where aj.clave = 'empresa'));
  end if;

  begin
    /* Con el envío por el que se entró, para saber de quién es la apertura.
       Vacío si se entró por el enlace general. (16-12-2026) */
    insert into public.presupuesto_visitas (presupuesto_id, envio_id)
      values (p.id, v_envio.id);
  exception when others then
    null;  -- que no se pueda apuntar la visita no impide ver la oferta
  end;

  select coalesce(nombre, '') into v_cliente from public.clientes where id = p.cliente_id;
  select coalesce(codigo, '') into v_puerta  from public.puertas  where id = p.puerta_id;

  -- La FOTO de cada línea va desde el 13-12-2026: el documento la pinta al lado
  -- del concepto, y sin ella el del cliente salía sin fotos de producto. La ruta
  -- apunta al almacén «ofertas», que es de lectura abierta a propósito, porque
  -- el cliente tiene que poder ver esas imágenes sin entrar en la aplicación.
  --
  -- El COSTE de la línea NO se devuelve, igual que antes. Es lo único que de
  -- verdad no puede salir de aquí.
  select coalesce(jsonb_agg(jsonb_build_object(
           'descripcion', l.descripcion, 'cantidad', l.cantidad,
           'unidad', l.unidad, 'precio', l.precio, 'importe', l.importe,
           'tipo', l.tipo, 'nombre', l.nombre, 'referencia', l.referencia,
           'detalle', l.detalle, 'dto', l.dto,
           'foto_ruta', l.foto_ruta, 'kit_piezas', l.kit_piezas) order by l.orden), '[]'::jsonb)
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

  -- ---- Quién emite la oferta (10-12-2026, ampliado el 13-12-2026) ----
  -- Campos nombrados, no el objeto entero. Si la clave no está o le falta algo,
  -- cada campo sale vacío y la aplicación decide qué hacer: no se inventa aquí
  -- ningún dato de la empresa.
  --
  -- El 13-12-2026 se añaden el nombre comercial y el representante: el
  -- documento que descarga el cliente es EL MISMO que imprime la oficina, y ese
  -- documento los lleva en la cabecera y en el pie de firma.
  select valor into v_em from public.ajustes where clave = 'empresa';
  v_empresa := jsonb_build_object(
    'razon_social', coalesce(v_em->>'razon_social', ''),
    'nombre_comercial', coalesce(v_em->>'nombre_comercial', ''),
    'nif',          coalesce(v_em->>'nif', ''),
    'domicilio',    coalesce(v_em->>'domicilio', ''),
    'cp',           coalesce(v_em->>'cp', ''),
    'poblacion',    coalesce(v_em->>'poblacion', ''),
    'provincia',    coalesce(v_em->>'provincia', ''),
    'telefono',     coalesce(v_em->>'telefono', ''),
    'email',        coalesce(v_em->>'email', ''),
    'web',          coalesce(v_em->>'web', ''),
    'representante', coalesce(v_em->>'representante', ''));

  -- ---- El logo y los sellos (13-12-2026) ----
  -- DAVID: «el pdf que se descarga no lleva logos, ni fotos de productos ni el
  -- encuadre del documento. Quiero que sea igual cuando lo descarga un cliente
  -- a cuando lo descargo yo.»
  --
  -- El logo y los sellos viven en la clave «marca» de ajustes, como imágenes
  -- embebidas. Sin ellos la cabecera del documento sale con el nombre en texto
  -- en vez de con el logo, que es lo que vio David.
  --
  -- Se devuelven SOLO estos dos campos de esa clave, igual que arriba: lo que
  -- haya además en «marca» no se publica.
  select valor into v_mk from public.ajustes where clave = 'marca';
  v_marca := jsonb_build_object(
    'logo',   coalesce(v_mk->>'logo', ''),
    'sellos', coalesce(v_mk->'sellos', '[]'::jsonb));

  -- ---- A quién va dirigida (13-12-2026) ----
  -- Son los datos DEL PROPIO CLIENTE en su propio presupuesto, los mismos que
  -- salen impresos en el papel que se le manda por correo. Antes solo se
  -- mandaba el nombre y por eso el documento del cliente salía sin el bloque
  -- de «a quién va».
  select jsonb_build_object(
           'id', c.id, 'nombre', coalesce(c.nombre, ''), 'nif', coalesce(c.nif, ''),
           'direccion', coalesce(c.direccion, ''), 'poblacion', coalesce(c.poblacion, ''),
           'telefono', coalesce(c.telefono, ''), 'email', coalesce(c.email, ''))
    into v_cli_datos
    from public.clientes c where c.id = p.cliente_id;

  -- La persona de contacto que figura en la oferta: la que se eligió al
  -- mandarla y, si no se eligió ninguna, la principal de la ficha.
  select jsonb_build_object('nombre', coalesce(ct.nombre, ''),
                            'cargo', coalesce(ct.cargo, ''))
    into v_contacto
    from public.contactos ct
   where (p.contacto_id is not null and ct.id = p.contacto_id)
      or (p.contacto_id is null and ct.cliente_id = p.cliente_id and ct.principal)
   limit 1;

  -- La puerta sobre la que va la oferta, con lo que el documento imprime.
  select jsonb_build_object('codigo', coalesce(pt.codigo, ''), 'tipo', coalesce(pt.tipo, ''),
                            'ubicacion', coalesce(pt.ubicacion, ''),
                            'direccion', coalesce(pt.direccion, ''))
    into v_puerta_d
    from public.puertas pt where pt.id = p.puerta_id;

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
    -- Lo que hace falta para que el documento del cliente sea EL MISMO que el de
    -- la oficina, y no una imitación más pobre. (13-12-2026)
    'marca', v_marca,
    'cliente_datos', coalesce(v_cli_datos, '{}'::jsonb),
    'contacto', coalesce(v_contacto, '{}'::jsonb),
    'puerta_datos', coalesce(v_puerta_d, '{}'::jsonb),
    'token', p.token,
    'subtitulo', p.subtitulo,
    'firma_nombre', p.firma_nombre, 'firma_nif', p.firma_nif,
    'firma_el', p.firma_el, 'firma_info', p.firma_info,
    'adjuntos', v_adj,
    'lineas', v_lineas);
end;
$cuerpo$;
  $texto$;

  execute 'revoke execute on function public.presupuesto_publico(text) from public';
  execute 'grant execute on function public.presupuesto_publico(text) to anon, authenticated, service_role';
  raise notice 'presupuesto_publico admite ya el enlace propio de cada destinatario';
end $bloque$;

-- ---------------------------------------------------------------------------
-- 5. Las aperturas de cada destinatario, de un vistazo
-- ---------------------------------------------------------------------------
-- La aplicación carga las dos tablas enteras y las cruza, así que esta vista es
-- para mirar desde el editor de Supabase cuando haga falta. Cerrada al visitante
-- sin identificar, como todas: lo hace servidor/permisos.sql.
create or replace view public.presupuesto_aperturas as
  select e.presupuesto_id,
         e.id            as envio_id,
         e.nombre        as destinatario,
         e.destino       as correo,
         e.cuando        as mandado_el,
         count(v.id)     as veces,
         max(v.cuando)   as ultima
    from public.presupuesto_envios e
    left join public.presupuesto_visitas v on v.envio_id = e.id
   group by e.presupuesto_id, e.id, e.nombre, e.destino, e.cuando;

comment on view public.presupuesto_aperturas is
  'Cuántas veces se ha abierto la oferta desde el enlace de cada destinatario. '
  'No dice quién miraba la pantalla: un correo reenviado apunta las aperturas a '
  'quien lo recibió primero. 16-12-2026.';

select 'Listo: cada destinatario tiene su enlace y sus aperturas quedan apuntadas.' as resultado;
