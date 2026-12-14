-- ============================================================================
-- QUIÉN ES EL ADMINISTRADOR                     Safe2door · 13-12-2026
-- ============================================================================
-- Dos fallos que salieron juntos en el repaso del 13-12-2026, al mirar por qué
-- el correo de Ariza estaba escrito dentro del código.
--
-- EL PRIMERO: EL ADMINISTRADOR ERA UN CORREO ESCRITO A MANO
-- La aplicación decidía quién es administrador comparando el correo con uno
-- escrito en el propio código: el de Ariza. En otra empresa no coincide con
-- nadie, así que la primera persona que entrase sería técnico, no podría tocar
-- Equipo ni las tarifas, y no habría nadie que pudiera darle permisos. La
-- aplicación quedaba inservible desde el primer minuto.
--
-- EL SEGUNDO, Y ESTE ES SERIO: EL ROL LO ELEGÍA EL NAVEGADOR
-- El alta de la ficha la hace el propio navegador, y la política que la permite
-- comprueba una sola cosa: que la ficha sea la tuya (id = auth.uid()). El ROL no
-- lo comprueba nadie. O sea que quien supiera algo de esto podía darse de alta
-- con rol 'admin' y ver tarifas, costes y márgenes.
--
-- Para aprovecharlo hace falta tener ya una cuenta, y las cuentas las crea la
-- oficina, así que no es una puerta abierta a cualquiera de la calle: es una
-- puerta abierta a cualquiera de dentro.
--
-- QUÉ HACE ESTE FICHERO
-- Quita la decisión del navegador y la pone en la base de datos, que es el
-- único sitio donde no se puede discutir:
--
--   · El PRIMERO que entra en una instalación nueva es administrador. Es quien
--     ha montado la aplicación, y si no lo fuera no habría nadie que pudiera
--     hacer administrador a nadie.
--   · Del segundo en adelante, técnico, diga lo que diga la petición.
--   · Lo que llega del servidor interno (la función que usa la oficina para dar
--     de alta a un técnico) se respeta tal cual: ahí el rol lo pone quien tiene
--     permiso para ponerlo.
--
-- A Ariza no le cambia nada: su ficha de administrador ya existe. Esto solo
-- decide qué pasa en una instalación nueva y qué pasa si alguien intenta darse
-- un rol que no le toca.
--
-- Se puede ejecutar las veces que haga falta.
-- ============================================================================

create or replace function public.rol_del_alta()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  -- Lo que NO viene de una persona usando la aplicación se respeta tal cual:
  -- el servidor interno con el que la oficina da de alta a un técnico, un script
  -- de administración en el editor de Supabase, la siembra del banco de pruebas
  -- o una tarea programada. Ahí el rol lo pone quien tiene permiso para ponerlo.
  --
  -- Lo descubrió la siembra del banco el 13-12-2026: miraba solo service_role, y
  -- un script que crea una ficha de técnico se ejecuta como postgres, sin sesión
  -- de usuario, así que el trigger le cambiaba el rol a admin por ser la primera
  -- ficha. Una migración que reparte roles no puede verse pisada por esto.
  if auth.uid() is null or auth.role() = 'service_role' then
    return new;
  end if;

  -- Una ficha que se da de alta a sí misma: el rol no lo elige quien la pide.
  if not exists (select 1 from public.perfiles) then
    new.rol := 'admin';      -- el que monta la aplicación
  else
    new.rol := 'tecnico';    -- cualquier otro, y ya le cambiará el rol la oficina
  end if;
  return new;
end $function$;

drop trigger if exists tr_rol_del_alta on public.perfiles;
create trigger tr_rol_del_alta
  before insert on public.perfiles
  for each row execute function public.rol_del_alta();

comment on function public.rol_del_alta() is
  'Impone el rol al darse de alta una ficha de equipo: el primero de una '
  'instalación es admin y los demás técnicos, pase lo que pase en la petición. '
  'Antes el rol lo elegía el navegador y la política solo comprobaba la '
  'identidad, no el rol. 13-12-2026.';

-- Y el permiso, por lo mismo que el resto de funciones (ver servidor/permisos.sql):
-- una función se dispara con los permisos de su dueño, así que nadie necesita
-- poder llamarla a pelo.
revoke execute on function public.rol_del_alta() from public, anon;

select 'Listo: el administrador ya no es un correo escrito en el código.' as resultado;
