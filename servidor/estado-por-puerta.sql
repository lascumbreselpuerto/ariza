-- ============================================================================
-- Safe2door · Cada puerta del parte queda como queda ella
--
-- POR QUÉ
-- David, 26-12-2026, usando la aplicación:
--
--   «Cuando se crea una asistencia a un cliente y este cliente tiene varias
--    puertas y la asistencia es sobre varias de esas puertas, como por ejemplo
--    reparaciones diferentes para cada puerta, ahora solo se asigna una puerta
--    al SAT y el estado de esa primera puerta es la única que cambia su estado,
--    mientras que las demás que elegimos sí están en el parte pero sin
--    modificar su estado.»
--
-- Tiene razón y esto no es una mejora: es un fallo, y de los que ensucian el
-- histórico sin que nadie se entere.
--
-- Desde el 24-11-2026 un parte puede llevar varias puertas, y cada una tiene su
-- diagnóstico y su trabajo realizado. Lo que se quedó a medias fue el estado:
-- «Cómo queda» era UN SOLO campo para toda la visita y solo se aplicaba a
-- avisos.puerta_id, la principal. Resultado, con tres puertas en un parte:
--
--   · La primera se queda con el estado que elija el técnico.
--   · Las otras dos conservan el que tuvieran de antes, aunque se hayan
--     arreglado o aunque hayan quedado fuera de servicio.
--
-- Y hay dos consecuencias peores que la de la lista desactualizada:
--
--   · EL RIESGO. Si en una revisión se marca riesgo para las personas, el parte
--     obliga a poner «Fuera de servicio». Con un solo campo, eso marcaba fuera
--     de servicio las TRES, incluidas dos que estaban bien.
--   · LA PREVENTIVA. Al cerrar una revisión periódica se anota la fecha de
--     revisión y se programa la siguiente. Eso solo le pasaba a la principal,
--     así que las otras dos seguían pidiendo una revisión que ya se les hizo.
--
-- QUÉ AÑADE
--   · aviso_puertas.estado_final   cómo queda ESA puerta
--   · aviso_puertas.pendiente      si en ESA puerta quedó algo a medias
--   · aviso_puertas.pendiente_texto
--
-- LO YA CERRADO NO SE TOCA. Los partes de antes de hoy no tienen estos campos
-- rellenos y se quedan como están: su estado global siguió aplicándose a la
-- puerta principal, que es lo que se hizo entonces. Reescribir el histórico con
-- una regla nueva sería inventarse lo que pasó aquel día.
--
-- CÓMO SE EJECUTA
-- Entero, de una vez, en el editor SQL de Supabase. Se puede repetir.
-- ============================================================================

alter table public.aviso_puertas add column if not exists estado_final text;
alter table public.aviso_puertas add column if not exists pendiente boolean not null default false;
alter table public.aviso_puertas add column if not exists pendiente_texto text;

comment on column public.aviso_puertas.estado_final is
  'Cómo queda ESTA puerta al cerrar el parte. Vacío = no se dijo, y entonces su estado no se toca.';

-- Las que están a medias, que es lo que la oficina tiene que mirar antes de
-- dar la visita por terminada.
create index if not exists aviso_puertas_pendiente on public.aviso_puertas(aviso_id)
  where pendiente;
