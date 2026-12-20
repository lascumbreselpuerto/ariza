-- ============================================================================
-- TIPOS DE ASISTENCIA PROPIOS                    Safe2door · 20-12-2026
-- ============================================================================
-- DAVID, 18-12-2026: «en tipos de asistencia valoro que se debería de poder
-- editar como tantos otros desplegables, ya que ayer echamos de menos una tipo
-- "entrega de mandos programados".»
--
-- POR QUÉ NO ES UNA LISTA COMO LAS DEMÁS
-- Las familias de material o los tipos de puerta son nombres y nada más: se
-- añade uno y no pasa nada. El tipo de asistencia NO es solo un nombre. De él
-- cuelga:
--   · si la visita se cobra o vale cero (comercial y garantía valen cero),
--   · si admite recargo de urgencia,
--   · si se puede cobrar en obra,
--   · si pide diagnóstico, si pide varias puertas, qué subtipos ofrece,
--   · y, lo más serio, CÓMO SE VALORA, que lo decide la función valorar_aviso
--     aquí en el servidor.
--
-- En la aplicación hay noventa sitios que deciden algo mirando el tipo. Un tipo
-- nuevo que el programa no conoce sería un agujero en los noventa, y en el peor
-- de ellos una visita valorada mal, que es dinero.
--
-- CÓMO SE RESUELVE, Y POR QUÉ ASÍ
-- El aviso sigue guardando en «tipo» uno de los de siempre, el que David elija
-- como modelo («que se facture como una correctiva»). Eso es lo que leen la
-- valoración y los noventa sitios, así que ninguno se entera y ninguno puede
-- equivocarse.
--
-- Y aparte se guarda «tipo_propio» con la clave del tipo que él ha creado. Eso
-- solo cambia CÓMO SE LLAMA en las pantallas, en las listas y en el histórico.
--
-- Dicho en corto: por dentro es una correctiva y se cobra como una correctiva;
-- por fuera se llama «Entrega de mandos programados» y se puede contar cuántas
-- se hacen al año, que es justo lo que no se podía hacer antes metiéndolas como
-- avería.
--
-- Los tipos en sí (nombre y de cuál copian) viven en los ajustes de la
-- aplicación, como las demás listas que la oficina edita. Aquí solo hace falta
-- el hueco en el aviso.
--
-- Se puede ejecutar las veces que haga falta.
-- ============================================================================

alter table public.avisos add column if not exists tipo_propio text;

comment on column public.avisos.tipo_propio is
  'Clave del tipo de asistencia propio, de los que la oficina crea en Equipo. '
  'Solo cambia el nombre que se enseña: lo que decide cómo se valora y qué se '
  'pide sigue siendo la columna «tipo», que guarda el tipo de fábrica del que '
  'copia. Vacío en las asistencias de un tipo de siempre. (20-12-2026)';

-- Un índice pequeño para poder contar cuántas visitas hay de cada tipo propio
-- sin recorrer la tabla entera: es la pregunta que se hace al querer quitar uno
-- de la lista («¿cuántas lo están usando?»).
create index if not exists avisos_tipo_propio_idx
  on public.avisos (tipo_propio) where tipo_propio is not null;

-- ---------------------------------------------------------------------------
-- Comprobación
-- ---------------------------------------------------------------------------
-- select column_name, data_type from information_schema.columns
--  where table_schema = 'public' and table_name = 'avisos'
--    and column_name in ('tipo','tipo_propio');
