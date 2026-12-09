-- ================================================================
-- Pruebas de servidor/presupuesto-por-correo.sql, contra Postgres de verdad.
--
-- QUÉ SE VIGILA, Y POR QUÉ CADA COSA
--
--  1. Que el correo al que va se elija en el ORDEN que dice la pantalla: lo
--     escrito a mano, el contacto elegido, el principal del cliente y, por
--     último, el de la ficha. Si la base y la pantalla no coincidieran, la
--     oficina vería un correo y el presupuesto saldría a otro.
--
--  2. Que lo escrito a mano SOLO mande si parece un correo. En ese campo
--     también se escriben teléfonos y «entregado en mano»: si eso se tomara
--     como destino, el envío se perdería sin que nadie se entere.
--
--  3. Que un BORRADOR no se mande. Los importes se congelan al emitir, y un
--     borrador puede cambiar después de que el cliente lo haya visto.
--
--  4. Que sin token no se mande: el enlace es justo lo que se manda, y un
--     correo sin enlace no sirve para nada.
--
--  5. Que sin correo no se mande, y que lo diga.
--
--  6. Que sin la configuración del servidor de correo no se mande, y que lo
--     diga en vez de callarse: es lo que diferencia «no salió» de «salió y no
--     llegó».
--
--  7. Y el camino bueno: que lo que se le pide a la función de correo lleve el
--     tipo, el presupuesto y el destino YA RESUELTO. Se manda resuelto a
--     propósito, para que la base y la función de correo no puedan discrepar.
--
-- Aquí no hay pg_net, así que se monta un net.http_post de mentira que apunta
-- lo que le llega. Lo que se comprueba es QUÉ se le pide al servidor, no que el
-- correo salga: eso es cosa de Resend.
--
-- 09-12-2026
-- ================================================================

-- ---- Un net.http_post de mentira, que apunta en vez de llamar ----
create schema if not exists net;
create table if not exists net._llamadas (
  id serial primary key, url text, headers jsonb, body jsonb, cuando timestamptz default now());
create or replace function net.http_post(url text, body jsonb default '{}'::jsonb,
  params jsonb default '{}'::jsonb, headers jsonb default '{}'::jsonb, timeout_milliseconds int default 5000)
returns bigint language plpgsql as $$
begin
  insert into net._llamadas(url, headers, body) values (url, headers, body);
  return 1;
end $$;

-- ---- Siembra ------------------------------------------------------------
delete from net._llamadas;

insert into public.clientes (id, nombre, email) values
  ('dd000000-0000-0000-0000-0000000000c1','Mayorista de Frutas S.L.','ficha@mayorista.test'),
  ('dd000000-0000-0000-0000-0000000000c2','Cliente sin correo', null)
on conflict (id) do update set email = excluded.email;

insert into public.contactos (id, cliente_id, nombre, email, principal) values
  ('dd000000-0000-0000-0000-0000000000a1','dd000000-0000-0000-0000-0000000000c1',
   'Ana, compras','ana@mayorista.test', true),
  ('dd000000-0000-0000-0000-0000000000a2','dd000000-0000-0000-0000-0000000000c1',
   'Luis, mantenimiento','luis@mayorista.test', false)
on conflict (id) do update set email = excluded.email, principal = excluded.principal;

insert into public.presupuestos (id, referencia, cliente_id, titulo, estado, token, total, valido_hasta)
values
  ('dd000000-0000-0000-0000-0000000000f1','PR-2026-0001','dd000000-0000-0000-0000-0000000000c1',
   'Adecuación de la corredera','emitido','tok-0001-abcdefgh', 6074.20, current_date + 30),
  ('dd000000-0000-0000-0000-0000000000f2','PR-2026-0002','dd000000-0000-0000-0000-0000000000c1',
   'Borrador que no debe salir','borrador','tok-0002-abcdefgh', 100, current_date + 30),
  ('dd000000-0000-0000-0000-0000000000f3','PR-2026-0003','dd000000-0000-0000-0000-0000000000c1',
   'Emitido pero sin enlace','emitido', null, 100, current_date + 30),
  ('dd000000-0000-0000-0000-0000000000f4','PR-2026-0004','dd000000-0000-0000-0000-0000000000c2',
   'Cliente sin ningún correo','emitido','tok-0004-abcdefgh', 100, current_date + 30)
on conflict (id) do update set estado = excluded.estado, token = excluded.token;

-- ---- Las comprobaciones -------------------------------------------------
do $$
declare
  P1 constant uuid := 'dd000000-0000-0000-0000-0000000000f1';
  P2 constant uuid := 'dd000000-0000-0000-0000-0000000000f2';
  P3 constant uuid := 'dd000000-0000-0000-0000-0000000000f3';
  P4 constant uuid := 'dd000000-0000-0000-0000-0000000000f4';
  A2 constant uuid := 'dd000000-0000-0000-0000-0000000000a2';
  v_mail text;
  v_res  jsonb;
  v_body jsonb;
  v_n    int;
begin
  -- 1. El orden de elección del correo
  v_mail := public.correo_del_presupuesto(P1, null::text, null::uuid);
  if v_mail is distinct from 'ana@mayorista.test' then
    raise exception 'Sin decir nada tiene que ir al contacto principal, y va a %', coalesce(v_mail,'nada');
  end if;
  raise notice 'sin decir nada, va al contacto principal del cliente';

  v_mail := public.correo_del_presupuesto(P1, null::text, A2);
  if v_mail is distinct from 'luis@mayorista.test' then
    raise exception 'El contacto elegido tiene que mandar sobre el principal, y da %', coalesce(v_mail,'nada');
  end if;
  raise notice 'el contacto que elige la oficina manda sobre el principal';

  v_mail := public.correo_del_presupuesto(P1, 'otro@sitio.test'::text, A2);
  if v_mail is distinct from 'otro@sitio.test' then
    raise exception 'Lo escrito a mano tiene que mandar sobre todo, y da %', coalesce(v_mail,'nada');
  end if;
  raise notice 'y lo escrito a mano manda sobre los dos';

  -- 2. Lo escrito a mano que NO es un correo no se toma como destino
  v_mail := public.correo_del_presupuesto(P1, '661352795'::text, null::uuid);
  if v_mail is distinct from 'ana@mayorista.test' then
    raise exception 'Un teléfono escrito en ese campo no es un correo: no puede ser el destino. Da %',
      coalesce(v_mail,'nada');
  end if;
  raise notice 'un teléfono escrito ahí no se toma como correo: se cae al contacto';

  v_mail := public.correo_del_presupuesto(P1, 'entregado en mano'::text, null::uuid);
  if v_mail is distinct from 'ana@mayorista.test' then
    raise exception '«entregado en mano» no es un correo y se ha tomado como destino: %', coalesce(v_mail,'nada');
  end if;
  raise notice 'y «entregado en mano» tampoco';

  -- 3, 4, 5. Lo que no se manda, con su motivo
  delete from public.config_interna where clave in ('avisos_url','avisos_secreto');

  v_res := public.enviar_presupuesto(P2);
  if (v_res->>'motivo') is distinct from 'borrador' then
    raise exception 'Un borrador no se manda, y el motivo tiene que decirlo. Da %', v_res::text;
  end if;
  raise notice 'un borrador no se manda, y dice que es un borrador';

  v_res := public.enviar_presupuesto(P3);
  if (v_res->>'motivo') is distinct from 'sin_enlace' then
    raise exception 'Sin token no hay enlace que mandar. Da %', v_res::text;
  end if;
  raise notice 'sin enlace no se manda, y dice que falta el enlace';

  v_res := public.enviar_presupuesto(P4);
  if (v_res->>'motivo') is distinct from 'sin_correo' then
    raise exception 'Sin ningún correo no se manda. Da %', v_res::text;
  end if;
  raise notice 'sin correo no se manda, y dice que no hay correo';

  -- 6. Sin configuración del servidor de correo
  v_res := public.enviar_presupuesto(P1);
  if (v_res->>'motivo') is distinct from 'sin_config' then
    raise exception 'Sin la configuración del correo no puede decir que lo mandó. Da %', v_res::text;
  end if;
  raise notice 'sin la configuración del servidor lo dice, en vez de callarse';

  select count(*) into v_n from net._llamadas;
  if v_n <> 0 then
    raise exception 'No se ha mandado nada y sin embargo se ha llamado % veces al servidor', v_n;
  end if;
  raise notice 'y en ninguno de esos casos se ha llamado al servidor';

  -- 7. El camino bueno
  insert into public.config_interna (clave, valor) values
    ('avisos_url','https://ejemplo.test/avisar'), ('avisos_secreto','secreto-de-prueba')
  on conflict (clave) do update set valor = excluded.valor;

  v_res := public.enviar_presupuesto(P1, null::text, A2);
  if (v_res->>'ok') is distinct from 'true' then
    raise exception 'Con todo en su sitio tiene que mandarse, y da %', v_res::text;
  end if;
  if (v_res->>'correo') is distinct from 'luis@mayorista.test' then
    raise exception 'Tiene que devolver a qué correo va, para que la pantalla lo diga. Da %', v_res::text;
  end if;
  raise notice 'con todo en su sitio se pide el envío, y dice a qué correo va';

  select count(*) into v_n from net._llamadas;
  if v_n <> 1 then
    raise exception 'Tenía que haberse llamado una vez al servidor, y van %', v_n;
  end if;
  select body into v_body from net._llamadas order by id desc limit 1;
  if (v_body->>'tipo') is distinct from 'presupuesto' then
    raise exception 'La llamada tiene que decir que es un presupuesto. Dice %', v_body::text;
  end if;
  if (v_body->>'presupuesto_id') is distinct from P1::text then
    raise exception 'La llamada tiene que llevar el presupuesto. Lleva %', v_body::text;
  end if;
  if (v_body->>'destino') is distinct from 'luis@mayorista.test' then
    raise exception 'El destino va resuelto para que base y servidor no discrepen. Va %', v_body::text;
  end if;
  if (v_body->>'contacto_id') is distinct from A2::text then
    raise exception 'El contacto va aparte, que es lo que se apunta en el historial. Va %', v_body::text;
  end if;
  raise notice 'y lo que se le pide lleva el tipo, el presupuesto, el destino resuelto y el contacto';

  -- El secreto viaja en la cabecera, no en el cuerpo
  if not exists (select 1 from net._llamadas
                  where headers->>'x-ariza-secreto' = 'secreto-de-prueba') then
    raise exception 'El secreto tiene que ir en la cabecera x-ariza-secreto';
  end if;
  if (v_body::text) like '%secreto-de-prueba%' then
    raise exception 'El secreto no puede ir en el cuerpo del mensaje';
  end if;
  raise notice 'el secreto va en la cabecera y no en el cuerpo';
end $$;

-- ---- Se recoge ----------------------------------------------------------
delete from public.config_interna where clave in ('avisos_url','avisos_secreto');
delete from public.presupuestos where id in (
  'dd000000-0000-0000-0000-0000000000f1','dd000000-0000-0000-0000-0000000000f2',
  'dd000000-0000-0000-0000-0000000000f3','dd000000-0000-0000-0000-0000000000f4');
delete from public.contactos where id in (
  'dd000000-0000-0000-0000-0000000000a1','dd000000-0000-0000-0000-0000000000a2');
delete from public.clientes where id in (
  'dd000000-0000-0000-0000-0000000000c1','dd000000-0000-0000-0000-0000000000c2');
drop function if exists net.http_post(text, jsonb, jsonb, jsonb, int);
drop table if exists net._llamadas;
