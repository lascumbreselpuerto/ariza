-- ============================================================================
-- EL DNI DE QUIEN FIRMA EL PARTE                 Safe2door · 18-12-2026
-- ============================================================================
-- DAVID, 18-12-2026: «junto al nombre y la firma hace falta un hueco donde se
-- ponga el dni de quien firma y que ese dato se pase al parte y a donde
-- corresponda.»
--
-- QUÉ FALTABA, Y DÓNDE NO FALTABA
-- El dato ya se pedía en dos de los tres papeles que firma un cliente:
--   · presupuestos.firma_nif   → la oferta que acepta y firma el cliente
--   · entregas_obra.firma_nif  → el acta de entrega de una instalación
-- Y no se pedía justo en el que más se firma de los tres: el parte de cada
-- visita. Un parte firmado con un nombre a mano y sin documento identifica
-- bastante peor que los otros dos, y es el que se enseña cuando alguien discute
-- meses después quién dio el visto bueno al trabajo.
--
-- POR QUÉ IMPORTA
-- La firma del cliente es la prueba de que el trabajo se hizo y de que lo
-- aceptó. «Firmado por Manuel» no dice quién es Manuel. Con el documento al
-- lado, el parte vale lo mismo que el acta de entrega.
--
-- NO ES OBLIGATORIO. Quien firma puede no querer dar el documento, y entonces
-- el parte se firma igual con el nombre: un hueco obligatorio que no se puede
-- rellenar acaba con un «00000000X» escrito para poder seguir, que es peor que
-- dejarlo en blanco.
--
-- Se puede ejecutar las veces que haga falta.
-- ============================================================================

alter table public.avisos add column if not exists firma_nif text;

comment on column public.avisos.firma_nif is
  'DNI o NIF de quien firma el parte, tal como lo da. Opcional: si no lo da, el '
  'parte se firma igual con el nombre. Va al lado del nombre en el parte y en el '
  'correo que se le manda al cliente. (18-12-2026)';

-- ---------------------------------------------------------------------------
-- Comprobación
-- ---------------------------------------------------------------------------
-- select column_name, data_type from information_schema.columns
--  where table_schema = 'public' and table_name = 'avisos'
--    and column_name in ('firma_nombre','firma_nif','firma_sin');
