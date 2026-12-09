-- ============================================================================
-- ARIZA SAT · Una asistencia nueva no se asigna sola a nadie
--                                                                09-12-2026
--
-- DE DÓNDE SALE
-- David, 09-12-2026:
--   «Al crear asistencia, que tengamos obligatoriamente que asignar a un
--    técnico, y debemos de incluir como posibilidad el no asignado, ya que
--    pedí que siempre se pusiera en automático en no asignado, y hay momentos
--    donde solo se me asigna directamente a mí.»
--
-- «Hay momentos» eran los de tipo AVERÍA, y el motivo estaba donde no se había
-- mirado: en la base de datos.
--
-- LA HISTORIA, PORQUE IMPORTA
-- El disparador avisos_dueno existe desde el principio con una idea razonable:
-- que un trabajo no se quede sin dueño. Si una asistencia de tipo avería nacía
-- sin técnico, se la asignaba al administrador y la pasaba a «asignado».
--
-- El 24-11-2026 David pidió que las asistencias nacieran sin asignar, porque
-- «Mi trabajo» se le llenaba de avisos que no iba a hacer él y esa pantalla
-- dejaba de significar «lo que tengo que hacer hoy». Se quitó de la pantalla de
-- crear.
--
-- El 26-11-2026 lo volvió a ver: aceptar un presupuesto también creaba una
-- asistencia y por ahí seguía asignándose. Se arregló también.
--
-- Y hoy, 09-12-2026, lo ve por TERCERA vez. Porque las dos veces se arregló en
-- la aplicación, y esto no está en la aplicación: está en la base. Da igual por
-- qué puerta entre la asistencia (la pantalla, un presupuesto aceptado, una
-- revisión programada, el formulario público de la web, un SQL a mano): si es
-- una avería y viene sin técnico, la base se la ponía a David.
--
-- La lección, apuntada: cuando algo reaparece después de arreglarlo dos veces,
-- no está en el sitio donde se buscó.
--
-- QUÉ HACE ESTE FICHERO
-- Quita el disparador. La función se deja definida y con un comentario que
-- explica por qué no se usa, para que nadie la vuelva a enganchar sin leer esto.
--
-- EL MIEDO ORIGINAL SIGUE CUBIERTO, y mejor que antes: un trabajo sin dueño
-- ahora SE VE, en la pastilla de «Sin asignar» con su cuenta, y la pantalla de
-- crear obliga a decidir quién va o a decir expresamente que todavía no se
-- sabe. Metido en la lista de alguien que no va a ir, no se veía.
--
-- LO QUE NO SE TOCA: las asistencias que ya están creadas. Si alguna te quedó
-- asignada por esto, se reasigna desde la pantalla como siempre. Reasignarlas
-- en bloque desde aquí sería mover trabajo de la gente sin que nadie lo vea.
--
-- Se puede ejecutar varias veces sin romper nada.
-- ============================================================================

drop trigger if exists avisos_dueno on public.avisos;

/* El comentario solo si la función está. En una base montada desde cero por el
   instalador sí está; en una base de pruebas montada a trozos puede no estar, y
   un comentario sobre algo que no existe aborta el fichero entero. */
do $$
begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'public' and p.proname = 'aviso_dueno') then
    execute $c$comment on function public.aviso_dueno() is
      'NO SE USA desde el 09-12-2026. Asignaba al administrador toda asistencia de '
      'tipo avería que naciera sin técnico, y por eso a David se le seguían '
      'asignando solas después de quitarlo dos veces en la aplicación: estaba aquí. '
      'Las asistencias nacen sin asignar y se ven en «Sin asignar». No volver a '
      'engancharla sin leer servidor/sin-dueno-automatico.sql.'$c$;
  end if;
end $$;

-- ---- Comprobación, para que el resultado diga la verdad ----
do $$
declare v_n int;
begin
  select count(*) into v_n from pg_trigger
   where tgrelid = 'public.avisos'::regclass and tgname = 'avisos_dueno' and not tgisinternal;
  if v_n > 0 then
    raise exception 'El disparador avisos_dueno sigue puesto: las asistencias se seguirán asignando solas';
  end if;
end $$;

select 'Listo: las asistencias nuevas ya no se asignan solas a nadie. '
    || 'Las que ya estén asignadas se quedan como están: se reasignan desde la '
    || 'pantalla, para que se vea.' as resultado;
