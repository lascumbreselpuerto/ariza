-- ============================================================================
-- Pruebas del cobro de la inspección
--
-- POR QUÉ EXISTEN
-- Una inspección no se cobra como las demás visitas: se cobra POR PUERTA
-- INSPECCIONADA y la mano de obra se sustituye por ese precio, no se suma. Eso
-- es un camino nuevo dentro de valorar_aviso, y valorar_aviso es la función que
-- decide lo que se le factura a un cliente.
--
-- Hay además un punto fácil de romper: cuántas puertas se cuentan. La puerta
-- principal vive en avisos.puerta_id y puede estar TAMBIÉN en aviso_puertas. Si
-- se cuenta solo la lista, una inspección de una puerta sola sale a cero; si se
-- suman las dos por separado, esa puerta se cobra dos veces. Por eso los dos
-- primeros bloques prueban exactamente eso.
-- ============================================================================

-- ---- 0. El tipo entra en la tabla ---------------------------------------
-- Donde avisos.tipo tiene lista cerrada de valores (la instalación de Ariza la
-- tiene; esta base de pruebas no siempre), inspeccion.sql la amplía. Aquí se
-- comprueba el resultado, que es lo que importa: si el tipo no entrara, la
-- oficina no podría crear ni una sola inspección y todo lo demás daría igual.
--
-- La fila de prueba se deshace con una excepción provocada, así que no queda
-- rastro ni en la tabla ni en la papelera.
do $$
begin
  begin
    insert into public.avisos (tipo) values ('inspeccion');
    raise exception 'entra_ok';
  exception
    when check_violation then
      raise exception 'avisos.tipo no admite «inspeccion»: la oficina no podría '
        'crear ninguna inspección.';
    when others then
      if sqlerrm <> 'entra_ok' then raise; end if;
  end;
end $$;


-- ---- Los datos del caso -------------------------------------------------
update public.tarifas
   set precio_hora = 45, coste_hora = 22, minimo_horas = 1,
       recargo_urgencia = 50, desplazamiento_fijo = 30, precio_km = 0.45,
       coste_km = 0.2, recargo_material = 40, iva = 21,
       ruta1_importe = 30, ruta1_coste = 12,
       precio_inspeccion_puerta = 60,
       precio_hora_particular = null, precio_hora_retail = null,
       precio_hora_industria = null
 where id = 1;

insert into public.clientes (id, nombre) values
  ('dddd0000-0000-0000-0000-000000000001', 'Cliente de la inspección')
  on conflict (id) do nothing;

insert into public.puertas (id, codigo, cliente_id, tipo) values
  ('dddd0000-0000-0000-0000-000000000f01', 'AR-9801',
   'dddd0000-0000-0000-0000-000000000001', 'Corredera')
  on conflict (id) do nothing;
insert into public.puertas (id, codigo, cliente_id, tipo) values
  ('dddd0000-0000-0000-0000-000000000f02', 'AR-9802',
   'dddd0000-0000-0000-0000-000000000001', 'Seccional')
  on conflict (id) do nothing;
insert into public.puertas (id, codigo, cliente_id, tipo) values
  ('dddd0000-0000-0000-0000-000000000f03', 'AR-9803',
   'dddd0000-0000-0000-0000-000000000001', 'Batiente')
  on conflict (id) do nothing;


-- ---- 1. Una puerta sola, y solo en avisos.puerta_id ---------------------
-- El caso del técnico que crea la inspección de una puerta y no toca la lista.
-- Si se contara solo aviso_puertas, esto saldría a cero.
insert into public.avisos (id, tipo, cliente_id, puerta_id, ruta, horas, num_tecnicos, cerrado)
values ('dddd0000-0000-0000-0000-00000000000a', 'inspeccion',
        'dddd0000-0000-0000-0000-000000000001',
        'dddd0000-0000-0000-0000-000000000f01', 'ruta1', 2, 1, now())
  on conflict (id) do update set horas = 2, cerrado = now();

select public.valorar_aviso('dddd0000-0000-0000-0000-00000000000a');

do $$
declare v public.valoraciones%rowtype;
begin
  select * into v from public.valoraciones
   where aviso_id = 'dddd0000-0000-0000-0000-00000000000a';
  -- 1 puerta x 60 = 60,00, y NO las 2 h x 45 = 90,00 que cobraría una visita normal
  if v.imp_mano_obra is distinct from 60.00 then
    raise exception 'Una inspección de una puerta tenía que valer 60,00 de mano de obra y vale %',
      v.imp_mano_obra;
  end if;
  -- 60,00 + 30,00 de la ruta 1 = 90,00
  if v.imp_total is distinct from 90.00 then
    raise exception 'El total tenía que ser 90,00 y es %', v.imp_total;
  end if;
  -- El COSTE sigue contando las horas de verdad: 2 h x 22 = 44,00 + 12,00 de ruta
  if v.coste_total is distinct from 56.00 then
    raise exception 'El coste tenía que seguir siendo 56,00 (las horas se cuentan igual) y es %',
      v.coste_total;
  end if;
end $$;


-- ---- 2. La misma puerta, además, en la lista ----------------------------
-- La aplicación mete la principal en aviso_puertas cuando se pasa por «poner
-- puerta». No puede cobrarse dos veces por eso.
insert into public.aviso_puertas (aviso_id, puerta_id, orden)
values ('dddd0000-0000-0000-0000-00000000000a',
        'dddd0000-0000-0000-0000-000000000f01', 1)
  on conflict do nothing;

select public.valorar_aviso('dddd0000-0000-0000-0000-00000000000a');

do $$
declare v public.valoraciones%rowtype;
begin
  select * into v from public.valoraciones
   where aviso_id = 'dddd0000-0000-0000-0000-00000000000a';
  if v.imp_mano_obra is distinct from 60.00 then
    raise exception 'La misma puerta en los dos sitios se ha cobrado % en vez de 60,00: '
      'se está contando dos veces', v.imp_mano_obra;
  end if;
end $$;


-- ---- 3. Tres puertas, tres veces el precio ------------------------------
insert into public.aviso_puertas (aviso_id, puerta_id, orden)
values ('dddd0000-0000-0000-0000-00000000000a',
        'dddd0000-0000-0000-0000-000000000f02', 2)
  on conflict do nothing;
insert into public.aviso_puertas (aviso_id, puerta_id, orden)
values ('dddd0000-0000-0000-0000-00000000000a',
        'dddd0000-0000-0000-0000-000000000f03', 3)
  on conflict do nothing;

select public.valorar_aviso('dddd0000-0000-0000-0000-00000000000a');

do $$
declare v public.valoraciones%rowtype;
begin
  select * into v from public.valoraciones
   where aviso_id = 'dddd0000-0000-0000-0000-00000000000a';
  -- 3 x 60 = 180,00
  if v.imp_mano_obra is distinct from 180.00 then
    raise exception 'Tres puertas tenían que valer 180,00 y valen %', v.imp_mano_obra;
  end if;
  -- 180,00 + 30,00 de la ruta: el desplazamiento se cobra UNA vez, no tres
  if v.imp_total is distinct from 210.00 then
    raise exception 'El total de tres puertas tenía que ser 210,00 (un solo desplazamiento) y es %',
      v.imp_total;
  end if;
end $$;


-- ---- 4. Sin precio en Tarifas, la inspección vale cero ------------------
-- A propósito: más vale que cante en la lista de lo que falta por valorar que
-- inventarse un importe.
update public.tarifas set precio_inspeccion_puerta = null where id = 1;
select public.valorar_aviso('dddd0000-0000-0000-0000-00000000000a');

do $$
declare v public.valoraciones%rowtype;
begin
  select * into v from public.valoraciones
   where aviso_id = 'dddd0000-0000-0000-0000-00000000000a';
  if v.imp_mano_obra is distinct from 0.00 then
    raise exception 'Sin precio puesto, la mano de obra tenía que ser 0,00 y es %', v.imp_mano_obra;
  end if;
  -- Y lo que se cobra es solo el desplazamiento
  if v.imp_total is distinct from 30.00 then
    raise exception 'Sin precio puesto, el total tenía que ser 30,00 y es %', v.imp_total;
  end if;
end $$;
update public.tarifas set precio_inspeccion_puerta = 60 where id = 1;


-- ---- 5. «Esta visita no se cobra» también vale en una inspección --------
-- David lo pidió expresamente: a veces la inspección es el gancho comercial.
update public.avisos set sin_cargo = true
 where id = 'dddd0000-0000-0000-0000-00000000000a';
select public.valorar_aviso('dddd0000-0000-0000-0000-00000000000a');

do $$
declare v public.valoraciones%rowtype;
begin
  select * into v from public.valoraciones
   where aviso_id = 'dddd0000-0000-0000-0000-00000000000a';
  if v.imp_total is distinct from 0.00 then
    raise exception 'Una inspección marcada como no cobrable tenía que valer 0,00 y vale %',
      v.imp_total;
  end if;
  -- Pero el coste se sigue apuntando: regalarla cuesta dinero y tiene que verse
  if coalesce(v.coste_total, 0) <= 0 then
    raise exception 'Regalar la inspección sigue costando: el coste no puede ser %', v.coste_total;
  end if;
end $$;
update public.avisos set sin_cargo = false
 where id = 'dddd0000-0000-0000-0000-00000000000a';


-- ---- 6. Una visita que NO es inspección no cambia -----------------------
-- La red de seguridad: el camino nuevo no se puede haber colado en los demás.
insert into public.avisos (id, tipo, cliente_id, puerta_id, ruta, horas, num_tecnicos, cerrado)
values ('dddd0000-0000-0000-0000-00000000000b', 'averia',
        'dddd0000-0000-0000-0000-000000000001',
        'dddd0000-0000-0000-0000-000000000f01', 'ruta1', 2, 1, now())
  on conflict (id) do update set horas = 2, cerrado = now();
insert into public.aviso_puertas (aviso_id, puerta_id, orden)
values ('dddd0000-0000-0000-0000-00000000000b',
        'dddd0000-0000-0000-0000-000000000f02', 2)
  on conflict do nothing;

select public.valorar_aviso('dddd0000-0000-0000-0000-00000000000b');

do $$
declare v public.valoraciones%rowtype;
begin
  select * into v from public.valoraciones
   where aviso_id = 'dddd0000-0000-0000-0000-00000000000b';
  -- 2 h x 45 = 90,00 + 30,00 de ruta = 120,00, con dos puertas y todo
  if v.imp_total is distinct from 120.00 then
    raise exception 'Una avería de dos puertas tenía que seguir valiendo 120,00 y vale %',
      v.imp_total;
  end if;
end $$;


-- ---- 7. Cerrar una inspección NO mueve la próxima revisión --------------
-- Lo que separa una inspección vendida de una preventiva. Si esto se rompiera,
-- un cliente que paga una inspección se encontraría con que su mantenimiento ha
-- saltado un trimestre, y nadie lo vería hasta que la puerta se quedara sin
-- revisar. Quien reprograma es tras_cerrar_preventiva, y mira el TIPO.
--
-- Va dentro de un «si existe la columna» porque puertas.ultima_revision la
-- añade un fichero de servidor/ que esta base de pruebas no siempre monta, y un
-- banco que no puede ejecutarse no protege nada. Si no están las columnas, el
-- bloque se salta y lo dice, en vez de romper la tanda entera.
do $$
declare
  p public.puertas%rowtype;
  v_hay boolean;
begin
  select count(*) = 2 into v_hay from information_schema.columns
   where table_schema = 'public' and table_name = 'puertas'
     and column_name in ('ultima_revision', 'proxima_revision');
  if not v_hay then
    raise notice 'Sin las columnas de revisión en esta base: el bloque 7 se salta.';
    return;
  end if;

  update public.puertas
     set ultima_revision = date '2026-06-01', proxima_revision = date '2026-12-01'
   where id = 'dddd0000-0000-0000-0000-000000000f01';

  insert into public.avisos (id, tipo, cliente_id, puerta_id, ruta, horas, num_tecnicos)
  values ('dddd0000-0000-0000-0000-00000000000c', 'inspeccion',
          'dddd0000-0000-0000-0000-000000000001',
          'dddd0000-0000-0000-0000-000000000f01', 'ruta1', 2, 1)
    on conflict (id) do update set cerrado = null;
  -- El cierre de verdad: de cerrado null a cerrado con fecha, que es lo que
  -- dispara el trigger.
  update public.avisos set cerrado = now()
   where id = 'dddd0000-0000-0000-0000-00000000000c';

  select * into p from public.puertas where id = 'dddd0000-0000-0000-0000-000000000f01';
  if p.proxima_revision::date is distinct from date '2026-12-01' then
    raise exception 'Cerrar una inspección ha movido la próxima revisión al %: '
      'una inspección vendida no es el mantenimiento de nadie', p.proxima_revision;
  end if;
  if p.ultima_revision::date is distinct from date '2026-06-01' then
    raise exception 'Cerrar una inspección ha cambiado la última revisión a %', p.ultima_revision;
  end if;

  -- Y la preventiva SÍ la mueve, que es la otra mitad de la prueba: si el
  -- trigger se rompiera del todo, lo de arriba pasaría igual y no diría nada.
  insert into public.avisos (id, tipo, cliente_id, puerta_id, ruta, horas, num_tecnicos)
  values ('dddd0000-0000-0000-0000-00000000000d', 'mantenimiento',
          'dddd0000-0000-0000-0000-000000000001',
          'dddd0000-0000-0000-0000-000000000f01', 'ruta1', 2, 1)
    on conflict (id) do update set cerrado = null;
  update public.avisos set cerrado = now()
   where id = 'dddd0000-0000-0000-0000-00000000000d';

  select * into p from public.puertas where id = 'dddd0000-0000-0000-0000-000000000f01';
  if p.ultima_revision::date is distinct from (now() at time zone 'Europe/Madrid')::date then
    raise exception 'Una preventiva SÍ tenía que apuntar la revisión de hoy, y la última es %',
      p.ultima_revision;
  end if;
end $$;


-- ---- Limpieza -----------------------------------------------------------
-- El trigger que impide borrar una puerta con historial se desactiva aquí: las
-- puertas de esta prueba tienen asistencias a propósito, y lo que se prueba es
-- el cobro, no el blindaje de borrados (eso es papelera-pruebas.sql).
alter table public.puertas disable trigger tr_puerta_con_historial;
delete from public.avisos where id in ('dddd0000-0000-0000-0000-00000000000a',
                                       'dddd0000-0000-0000-0000-00000000000b',
                                       'dddd0000-0000-0000-0000-00000000000c',
                                       'dddd0000-0000-0000-0000-00000000000d');
delete from public.puertas where id in ('dddd0000-0000-0000-0000-000000000f01',
                                        'dddd0000-0000-0000-0000-000000000f02',
                                        'dddd0000-0000-0000-0000-000000000f03');
alter table public.puertas enable trigger tr_puerta_con_historial;
delete from public.clientes where id = 'dddd0000-0000-0000-0000-000000000001';
update public.tarifas set precio_inspeccion_puerta = null where id = 1;
