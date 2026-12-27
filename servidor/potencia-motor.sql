-- ============================================================================
-- Safe2door · La potencia del motor, como la dan los fabricantes
--
-- POR QUÉ
-- David, 26-12-2026, rellenando fichas:
--
--   «Un detalle en la carga de datos de puertas es en la parte del motor:
--    normalmente el valor de potencia los fabricantes dan ese valor en Newton o
--    en Vatios. Y ahora lo pide en kg.»
--
-- Lo que había era el ARRASTRE MÁXIMO en kg, y tiene su historia: el 01-11-2026
-- se quitó el peso de la hoja (en obra no hay báscula) y se puso el arrastre en
-- su lugar, porque viene en la placa. La idea era buena y el dato era el
-- equivocado: en la placa de un motor no suele venir el arrastre en kilos, viene
-- la POTENCIA en vatios o la FUERZA en newton, según el fabricante y el tipo de
-- operador. Pedir kilos obliga al técnico a convertir de cabeza o a dejarlo en
-- blanco, y lo que se deja en blanco no se rellena nunca.
--
-- QUÉ CAMBIA
-- Se pide la potencia con su unidad, la que ponga la placa. Decisión de David
-- el 26-12-2026, preguntado expresamente: el arrastre en kg deja de pedirse.
--
-- LO ANOTADO NO SE BORRA, igual que se hizo con el peso de la hoja: las puertas
-- que ya tengan el arrastre apuntado lo siguen enseñando en su ficha, en gris y
-- sin poder tocarlo. Borrar un dato que alguien tomó en obra porque hoy
-- preguntamos otra cosa sería tirar trabajo hecho.
--
-- POR QUÉ NÚMERO Y UNIDAD APARTE, Y NO UN TEXTO «650 W»
-- Porque un texto no se compara ni se suma. Con el número en su columna y la
-- unidad al lado se puede buscar «motores de más de 500 W», y sobre todo no se
-- confunden 800 N con 800 W, que son cosas distintas y se parecen escritas.
--
-- CÓMO SE EJECUTA
-- Entero, de una vez, en el editor SQL de Supabase. Se puede repetir.
-- ============================================================================

alter table public.puertas add column if not exists potencia numeric;
alter table public.puertas add column if not exists potencia_unidad text;

comment on column public.puertas.potencia is
  'Potencia o fuerza del motor, tal como viene en su placa. La unidad va en potencia_unidad.';
comment on column public.puertas.potencia_unidad is
  'W (vatios) o N (newton). Lo que ponga la placa, sin convertir.';

-- Que no se cuele una unidad inventada: si mañana alguien mete «kg» aquí,
-- volveríamos al problema de hoy con otro nombre.
do $$ begin
  if not exists (select 1 from pg_constraint
                  where conname = 'puertas_potencia_unidad_valida'
                    and conrelid = 'public.puertas'::regclass) then
    alter table public.puertas add constraint puertas_potencia_unidad_valida
      check (potencia_unidad is null or potencia_unidad in ('W','N'));
  end if;
end $$;

-- El arrastre en kg NO se borra ni se convierte. No se puede convertir: pasar
-- de kilos a newton o a vatios necesita datos que no tenemos (la pendiente, el
-- rozamiento, la velocidad), y hacer la cuenta a ojo sería inventarse la placa
-- de un motor. Lo apuntado se queda como está y se enseña sin poder tocarlo.
