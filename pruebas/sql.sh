#!/bin/bash
# ================================================================
# Prueba los ficheros SQL de servidor/ contra un Postgres de verdad.
#
# POR QUÉ EXISTE
# El 27-10-2026 un SQL llegó a la base de David con el ALTER que añade
# una columna puesto DESPUÉS del comentario que la describe. Postgres
# ejecuta de arriba abajo: el comentario no encontraba la columna y
# abortaba el fichero entero. Fue la segunda vez que pasaba algo así.
#
# El banco probaba la aplicación con más de mil comprobaciones, pero
# los SQL no los probaba nadie hasta que se pegaban en producción.
#
# QUÉ HACE
#   1. Levanta un Postgres vacío.
#   2. Monta el andamio: lo que Supabase da por hecho (roles, auth,
#      storage y las tablas base de la aplicación).
#   3. Ejecuta todos los ficheros en orden, PARANDO al primer error.
#   4. Los vuelve a ejecutar TODOS otra vez, sobre la base que ya los
#      tiene, que es el caso de siempre.
#   5. Y una tercera vuelta, que es la que de verdad pilla el fallo de
#      arriba: quita de la base todas las columnas que los ficheros
#      añaden con «alter table ... add column if not exists» y los
#      vuelve a ejecutar.
#
#      Esa vuelta reproduce el caso real: una tabla creada por la
#      VERSIÓN ANTERIOR del fichero, a la que luego se le añade una
#      columna. En una base vacía no se nota, porque el «create table»
#      ya la crea; en la de producción sí, porque la tabla existe desde
#      antes. Si el fichero nombra esa columna (un comentario, un
#      índice, un update) antes de añadirla, aquí revienta.
#
#   Uso:  ./sql.sh
# ================================================================
set -u
AQUI="$(cd "$(dirname "$0")" && pwd)"
SRV="$AQUI/../servidor"
PGBIN=/usr/lib/postgresql/16/bin
PGD=/var/lib/postgresql/ariza-pruebas
PUERTO=5433
SOCK=/tmp
export PATH="$PGBIN:$PATH"

# El orden importa: un fichero que amplía una tabla tiene que ir después
# del que la crea. Es el mismo orden en que se fueron entregando.
ORDEN="componentes.sql centros.sql parte-por-correo.sql obra.sql ficha.sql \
almacen.sql presupuestos.sql presupuestos2.sql comercial.sql anexos.sql \
tarifas2.sql catalogo.sql obra2.sql obra3.sql ficha2.sql ficha3.sql presupuestos3.sql valoracion.sql \
parado.sql factura.sql rutas.sql ruta-cliente.sql telegram.sql subtipo.sql urgencia.sql \
medidas.sql puesta-servicio.sql alta-puerta.sql comercial2.sql perifericos.sql ficha4.sql urgencia2.sql falso.sql fotos-aviso.sql barras.sql almacenes.sql nombre-equipo.sql sitio-material.sql conformidad-visita.sql mensajes.sql tecnicos.sql multipuerta.sql \
alta-por-bloques.sql elementos-unificados.sql fotos-elemento.sql fotos-hueco.sql \
cobro-en-obra.sql corregir-parte.sql precio-a-mano.sql revisar-y-cobrar.sql informes-mensuales.sql obra-presupuestada.sql tarifa-cliente.sql \
presupuesto-por-correo.sql coste-producto.sql sin-dueno-automatico.sql \
presupuesto-cambios.sql presupuesto-pdf.sql kits.sql marca-propia.sql primer-usuario.sql presupuesto-varios.sql kits-anidados.sql instrucciones-aviso.sql firma-dni.sql tipos-propios.sql cuota-contrato.sql baldes.sql papelera.sql estado-por-puerta.sql potencia-motor.sql inspeccion.sql permisos.sql"

echo "── Levantando Postgres ─────────────────────────"
su postgres -s /bin/bash -c "$PGBIN/pg_ctl -D $PGD stop -m immediate" >/dev/null 2>&1
rm -rf "$PGD"; mkdir -p "$PGD"
chown -R postgres:postgres /var/lib/postgresql; chmod 700 "$PGD"
su postgres -s /bin/bash -c "PATH=$PGBIN:\$PATH initdb -D $PGD -U ariza --auth=trust -E UTF8 --locale=C" >/dev/null 2>&1 \
  || { echo "No se ha podido crear la base de pruebas."; exit 1; }
su postgres -s /bin/bash -c "PATH=$PGBIN:\$PATH pg_ctl -D $PGD -o '-p $PUERTO -k $SOCK' -l /var/lib/postgresql/pg.log start" >/dev/null 2>&1
sleep 3
psql -h $SOCK -p $PUERTO -U ariza -d postgres -c "select 1" >/dev/null 2>&1 \
  || { echo "Postgres no ha arrancado. Mira /var/lib/postgresql/pg.log"; exit 1; }

psql -h $SOCK -p $PUERTO -U ariza -d postgres -c "drop database if exists ariza" >/dev/null 2>&1
psql -h $SOCK -p $PUERTO -U ariza -d postgres -c "create database ariza" >/dev/null 2>&1
PSQL="psql -h $SOCK -p $PUERTO -U ariza -d ariza -v ON_ERROR_STOP=1 --quiet"

echo "── Andamio ─────────────────────────────────────"
if ! $PSQL -f "$AQUI/sql/andamio.sql" > /tmp/andamio.log 2>&1; then
  echo " FALLA el andamio:"; sed -n '1,20p' /tmp/andamio.log; exit 1
fi
echo "  OK   lo que Supabase da por hecho"

# Una base con SOLO el andamio, para poder separar después lo que añaden los
# ficheros de servidor/ de lo que el andamio monta por su cuenta. Sin esto, la
# comparación del final acusaba al instalador de columnas que no son suyas
# (contrato_puertas.id, valoraciones.creado): las monta el andamio a su manera.
psql -h $SOCK -p $PUERTO -U ariza -d postgres -c "drop database if exists ariza_andamio" >/dev/null 2>&1
psql -h $SOCK -p $PUERTO -U ariza -d postgres -c "create database ariza_andamio" >/dev/null 2>&1
psql -h $SOCK -p $PUERTO -U ariza -d ariza_andamio -v ON_ERROR_STOP=1 --quiet \
  -f "$AQUI/sql/andamio.sql" >/tmp/andamio-solo.log 2>&1

fallos=0
vuelta () {
  local n="$1" etiqueta="$2"
  echo ""
  echo "── Vuelta $n: $etiqueta ─────────────────"
  for f in $ORDEN; do
    if [ ! -f "$SRV/$f" ]; then
      echo " FALLA $f → no existe en servidor/"; fallos=$((fallos+1)); continue
    fi
    if $PSQL -f "$SRV/$f" > "/tmp/sql-$f.log" 2>&1; then
      printf "  OK   %s\n" "$f"
    else
      fallos=$((fallos+1))
      printf " FALLA %s\n" "$f"
      grep -m3 -E "^psql:|ERROR" "/tmp/sql-$f.log" | sed 's/^/         /'
    fi
  done
}

# Primera vuelta: base limpia, como el día que se escribió el fichero.
vuelta 1 "sobre una base vacía"
# Segunda: sobre la base que YA los tiene.
vuelta 2 "otra vez, sobre la base que ya los tiene"

# Tercera: se le quitan a la base las columnas que los ficheros añaden
# con un alter, dejándola como una base creada por la versión anterior.
# Es el caso que ha fallado dos veces en producción.
echo ""
echo "── Quitando las columnas que añaden los alter ───"
QUITAR=$(grep -ohiP "alter table\s+(public\.)?\K\w+\s+add column if not exists\s+\w+" $SRV/*.sql \
  | awk '{print "alter table public." $1 " drop column if exists " $7 " cascade;"}' | sort -u)
N=$(echo "$QUITAR" | grep -c "drop column")
echo "$QUITAR" > /tmp/quitar.sql
if $PSQL -f /tmp/quitar.sql > /tmp/quitar.log 2>&1; then
  echo "  OK   $N columnas quitadas: la base queda como la de antes"
else
  echo " FALLA al quitar columnas:"; sed -n '1,8p' /tmp/quitar.log; fallos=$((fallos+1))
fi
vuelta 3 "sobre una base creada por la versión anterior"

# Y las pruebas de la fórmula que valora una visita. Los ficheros de arriba
# solo comprueban que se puedan EJECUTAR; esto comprueba que la función
# CALCULE bien, con datos de verdad y números esperados uno a uno.
if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/valoracion-pruebas.sql" ]; then
  echo ""
  echo "── Lo que calcula la valoración ────────────────"
  if $PSQL -f "$AQUI/sql/valoracion-pruebas.sql" > /tmp/val-pruebas.log 2>&1; then
    grep -a "NOTICE" /tmp/val-pruebas.log | sed 's/^psql:[^ ]* //; s/^NOTICE:  /  OK   /'
  else
    fallos=$((fallos+1))
    echo " FALLA la valoración:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/val-pruebas.log | sed 's/^/         /'
  fi
fi

# Y las dos fechas que dicen desde cuándo algo está quieto: las sella un
# disparador, así que hay que comprobar que las sella cuando toca y, sobre todo,
# que NO las sella cuando no toca.
if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/parado-pruebas.sql" ]; then
  echo ""
  echo "── Desde cuándo está quieto ────────────────────"
  if $PSQL -f "$AQUI/sql/parado-pruebas.sql" > /tmp/parado-pruebas.log 2>&1; then
    grep -a "NOTICE" /tmp/parado-pruebas.log | sed 's/^psql:[^ ]* //; s/^NOTICE:  /  OK   /'
  else
    fallos=$((fallos+1))
    echo " FALLA lo parado:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/parado-pruebas.log | sed 's/^/         /'
  fi
fi

# Y lo que entra y no entra en pendiente de facturar y en impagados. Cobrar no
# es facturar, y confundirlo dejaba visitas cobradas que no facturaba nadie.
if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/factura-pruebas.sql" ]; then
  echo ""
  echo "── Cobrar no es facturar ───────────────────────"
  if $PSQL -f "$AQUI/sql/factura-pruebas.sql" > /tmp/factura-pruebas.log 2>&1; then
    grep -a "NOTICE" /tmp/factura-pruebas.log | sed 's/^psql:[^ ]* //; s/^NOTICE:  /  OK   /'
  else
    fallos=$((fallos+1))
    echo " FALLA la factura:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/factura-pruebas.log | sed 's/^/         /'
  fi
fi

# El desplazamiento por ruta: cambia lo que se cobra en TODAS las visitas, así
# que los números se comprueban uno a uno y calculados a mano.
if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/rutas-pruebas.sql" ]; then
  echo ""
  echo "── El desplazamiento por ruta ──────────────────"
  if $PSQL -f "$AQUI/sql/rutas-pruebas.sql" > /tmp/rutas-pruebas.log 2>&1; then
    grep -a "NOTICE" /tmp/rutas-pruebas.log | sed 's/^psql:[^ ]* //; s/^NOTICE:  /  OK   /'
  else
    fallos=$((fallos+1))
    echo " FALLA el desplazamiento por ruta:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/rutas-pruebas.log | sed 's/^/         /'
  fi
fi

# La ruta habitual del cliente. Lo que se vigila aquí no es que se proponga bien,
# que eso es pantalla, sino que NO decida lo que se cobra: una ruta que nadie ha
# elegido en esa visita no puede acabar en la factura.
if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/ruta-cliente-pruebas.sql" ]; then
  echo ""
  echo "── La ruta habitual del cliente ────────────────"
  if $PSQL -f "$AQUI/sql/ruta-cliente-pruebas.sql" > /tmp/ruta-cliente-pruebas.log 2>&1; then
    grep -a "NOTICE" /tmp/ruta-cliente-pruebas.log | sed 's/^psql:[^ ]* //; s/^NOTICE:  /  OK   /'
  else
    fallos=$((fallos+1))
    echo " FALLA la ruta habitual del cliente:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/ruta-cliente-pruebas.log | sed 's/^/         /'
  fi
fi

# El alta por bloques. Lo que se vigila: que «Baliza» pase a llamarse «Luz de
# maniobra» sin perder el resto de la lista ni su orden, que «elementos» arranque
# con lo que la puerta ya tenía marcado, y sobre todo que NO pise una puerta ya
# repasada con la pantalla nueva.
if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/alta-por-bloques-pruebas.sql" ]; then
  echo ""
  echo "── El alta por bloques ─────────────────────────"
  if $PSQL -f "$AQUI/sql/alta-por-bloques-pruebas.sql" > /tmp/bloques-pruebas.log 2>&1; then
    grep -a "NOTICE" /tmp/bloques-pruebas.log | sed 's/^psql:[^ ]* //; s/^NOTICE:  /  OK   /'
  else
    fallos=$((fallos+1))
    echo " FALLA el alta por bloques:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/bloques-pruebas.log | sed 's/^/         /'
  fi
fi

# La foto por elemento y la firma de quien corrige un componente. Lo que se
# vigila: que las columnas acepten lo suyo, que el índice esté (sin él, saber qué
# elementos tienen foto es un recorrido de la tabla entera por cada ficha), y que
# las fotos de antes se queden SIN elemento, que es la verdad.
if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/fotos-elemento-pruebas.sql" ]; then
  echo ""
  echo "── La foto de cada elemento ────────────────────"
  if $PSQL -f "$AQUI/sql/fotos-elemento-pruebas.sql" > /tmp/fe-pruebas.log 2>&1; then
    grep -a "NOTICE" /tmp/fe-pruebas.log | sed 's/^psql:[^ ]* //; s/^NOTICE:  /  OK   /'
  else
    fallos=$((fallos+1))
    echo " FALLA la foto de cada elemento:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/fe-pruebas.log | sed 's/^/         /'
  fi
fi

# Las fotos de cada hueco medido. Lo que se vigila: que la columna acepte el id
# del hueco, que el índice esté, que las fotos de antes se queden sin hueco, que
# NO haya clave ajena a medidas (los huecos se rehacen en cada guardado y una
# cascada se llevaría las fotos), y que al quitar un hueco sus fotos puedan
# pasar a las generales en vez de quedarse invisibles.
if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/fotos-hueco-pruebas.sql" ]; then
  echo ""
  echo "── La foto de cada hueco ───────────────────────"
  if $PSQL -f "$AQUI/sql/fotos-hueco-pruebas.sql" > /tmp/fh-pruebas.log 2>&1; then
    grep -a "NOTICE" /tmp/fh-pruebas.log | sed 's/^psql:[^ ]* //; s/^NOTICE:  /  OK   /'
  else
    fallos=$((fallos+1))
    echo " FALLA la foto de cada hueco:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/fh-pruebas.log | sed 's/^/         /'
  fi
fi

# Lo que el técnico tiene que cobrar en obra. Lo que se vigila: que el total sea
# la base mas su IVA y que la base sea la de la valoración (si se separan, se
# cobra una cosa y se factura otra), que NO salga el coste ni el margen, y que un
# técnico no pueda ver el importe de una visita que no es suya.
if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/cobro-en-obra-pruebas.sql" ]; then
  echo ""
  echo "── Lo que hay que cobrar en obra ───────────────"
  if $PSQL -f "$AQUI/sql/cobro-en-obra-pruebas.sql" > /tmp/co-pruebas.log 2>&1; then
    grep -a "NOTICE" /tmp/co-pruebas.log | sed 's/^psql:[^ ]* //; s/^NOTICE:  /  OK   /'
  else
    fallos=$((fallos+1))
    echo " FALLA lo que hay que cobrar en obra:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/co-pruebas.log | sed 's/^/         /'
  fi
fi

# Corregir un parte ya cerrado. Lo que se vigila: que el contador nazca en cero
# y no en nulo, que el índice de los corregidos sea parcial, y sobre todo que
# corregir NO toque la fecha de cierre ni quién cerró: si las tocara, un parte
# corregido hoy parecería una visita de hoy.
if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/corregir-parte-pruebas.sql" ]; then
  echo ""
  echo "── Corregir un parte cerrado ───────────────────"
  if $PSQL -f "$AQUI/sql/corregir-parte-pruebas.sql" > /tmp/cpa-pruebas.log 2>&1; then
    grep -a "NOTICE" /tmp/cpa-pruebas.log | sed 's/^psql:[^ ]* //; s/^NOTICE:  /  OK   /'
  else
    fallos=$((fallos+1))
    echo " FALLA corregir un parte cerrado:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/cpa-pruebas.log | sed 's/^/         /'
  fi
fi

# El precio puesto a mano por la oficina. Lo que se vigila: que se facture ese
# importe, que el margen se calcule contra el COSTE real y no contra lo escrito,
# y sobre todo que recalcular NO borre el importe a mano: hay recálculos
# automáticos y uno de ellos desharía la decisión de la oficina sin avisar.
if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/precio-a-mano-pruebas.sql" ]; then
  echo ""
  echo "── El precio puesto a mano ─────────────────────"
  if $PSQL -f "$AQUI/sql/precio-a-mano-pruebas.sql" > /tmp/pm-pruebas.log 2>&1; then
    grep -a "NOTICE" /tmp/pm-pruebas.log | sed 's/^psql:[^ ]* //; s/^NOTICE:  /  OK   /'
  else
    fallos=$((fallos+1))
    echo " FALLA el precio puesto a mano:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/pm-pruebas.log | sed 's/^/         /'
  fi
fi

# Revisar, no facturar y cobrar a medias. Lo que se vigila: que no_facturar
# nazca en false, que la vista del material perdido saque lo suyo y SOLO lo
# suyo, que decidir no facturar NO mueva el almacén (el material ya salió al
# cerrar el parte), y que el resumen del mes separe lo facturable del coste
# perdido en vez de mezclarlos.
if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/revisar-y-cobrar-pruebas.sql" ]; then
  echo ""
  echo "── Revisar, no facturar y cobrar ───────────────"
  if $PSQL -f "$AQUI/sql/revisar-y-cobrar-pruebas.sql" > /tmp/rc-pruebas.log 2>&1; then
    grep -a "NOTICE" /tmp/rc-pruebas.log | sed 's/^psql:[^ ]* //; s/^NOTICE:  /  OK   /'
  else
    fallos=$((fallos+1))
    echo " FALLA revisar, no facturar y cobrar:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/rc-pruebas.log | sed 's/^/         /'
  fi
fi

# Los dos informes mensuales. Lo que más se vigila: que la función que la
# aplicación llama para saber si esto está instalado NO tenga efectos. La
# primera versión preguntaba llamando a la que manda el correo, y eso habría
# mandado un correo al administrador en cada carga de la aplicación.
if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/informes-mensuales-pruebas.sql" ]; then
  echo ""
  echo "── Los informes mensuales ──────────────────────"
  if $PSQL -f "$AQUI/sql/informes-mensuales-pruebas.sql" > /tmp/im-pruebas.log 2>&1; then
    grep -a "NOTICE" /tmp/im-pruebas.log | sed 's/^psql:[^ ]* //; s/^NOTICE:  /  OK   /'
  else
    fallos=$((fallos+1))
    echo " FALLA los informes mensuales:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/im-pruebas.log | sed 's/^/         /'
  fi
fi

# La obra presupuestada, que se factura una vez y no por visita. Lo que se
# vigila: que la obra sea la obra entera (la visita vendida y sus remates), que
# el material de la oferta no se cobre dos veces, que no se vuelque con una
# visita todavia abierta, que al cerrar la ultima se vuelque sola, que el coste
# de las que van a cero siga contando, y que ni lo puesto a mano por la oficina
# ni lo ya facturado se pisen.
if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/obra-presupuestada-pruebas.sql" ]; then
  echo ""
  echo "-- La obra presupuestada -----------------------"
  if $PSQL -f "$AQUI/sql/obra-presupuestada-pruebas.sql" > /tmp/obra-pruebas.log 2>&1; then
    grep -a "NOTICE" /tmp/obra-pruebas.log | sed 's/^psql:[^ ]* //; s/^NOTICE:  /  OK   /'
  else
    fallos=$((fallos+1))
    echo " FALLA la obra presupuestada:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/obra-pruebas.log | sed 's/^/         /'
  fi
fi

# La hora segun el cliente. Lo que se vigila: que la tarifa del tipo de cliente
# llegue al parte y no solo al presupuesto, que el precio pactado con un cliente
# mande sobre la de su tipo, que el reparto de Equipo mande sobre el de fabrica,
# que el COSTE no siga al cliente, y sobre todo que una visita ya facturada no
# se recalcule: eso le cambiaria el importe a una factura emitida.
# Cambiar un presupuesto despues de mandarlo. Lo que se vigila: que un borrador
# no deje rastro, que uno mandado si lo deje con el importe de antes, y que
# conste si el cliente ya lo tenia o ya lo habia aceptado. (09-12-2026)
if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/presupuesto-cambios-pruebas.sql" ]; then
  echo ""
  echo "-- Cambiar un presupuesto mandado --------------"
  if $PSQL -f "$AQUI/sql/presupuesto-cambios-pruebas.sql" > /tmp/pzcb-pruebas.log 2>&1; then
    grep -a "NOTICE" /tmp/pzcb-pruebas.log | sed 's/^psql:[^ ]* //; s/^NOTICE:  /  OK   /'
  else
    fallos=$((fallos+1))
    echo " FALLA cambiar un presupuesto mandado:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/pzcb-pruebas.log | sed 's/^/         /'
  fi
fi

# La oferta que descarga el cliente. Lo que se vigila: que lleve los datos de
# quien la emite (razon social, NIF y domicilio), que de los ajustes salgan SOLO
# nueve campos nombrados y nada mas, y que no se escape ni el coste ni el margen.
# (10-12-2026)
if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/presupuesto-pdf-pruebas.sql" ]; then
  echo ""
  echo "-- La oferta que descarga el cliente -----------"
  if $PSQL -f "$AQUI/sql/presupuesto-pdf-pruebas.sql" > /tmp/pzpdf-pruebas.log 2>&1; then
    grep -a "NOTICE" /tmp/pzpdf-pruebas.log | sed 's/^psql:[^ ]* //; s/^NOTICE:  /  OK   /'
  else
    fallos=$((fallos+1))
    echo " FALLA la oferta que descarga el cliente:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/pzpdf-pruebas.log | sed 's/^/         /'
  fi
fi

# Los productos en kit. Lo que se vigila, por orden de lo que mas duele: que un
# kit-receta NO tenga existencias (si no, el almacen dice que hay 3 kits y 0
# motores), que su coste sea la suma de sus piezas y se mantenga solo, que una
# pieza sin coste deje el kit sin coste en vez de con uno mas bajo, y que no se
# pueda meter un kit dentro de otro ni por un lado ni por el otro. (11-12-2026)
if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/kits-pruebas.sql" ]; then
  echo ""
  echo "-- Los productos en kit -----------------------"
  if $PSQL -f "$AQUI/sql/kits-pruebas.sql" > /tmp/kits-pruebas.log 2>&1; then
    grep -a "NOTICE" /tmp/kits-pruebas.log | sed 's/^psql:[^ ]* //; s/^NOTICE:  /  OK   /'
  else
    fallos=$((fallos+1))
    echo " FALLA los productos en kit:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/kits-pruebas.log | sed 's/^/         /'
  fi
fi

# Un kit dentro de otro. Lo que se vigila: que la puerta corredera con su
# automatismo dentro calcule el coste sumando los dos niveles, que al subir el
# precio del motor suba tambien el kit de dos niveles arriba, que del almacen
# salgan las piezas de verdad y no los kits intermedios, y que los bucles sigan
# prohibidos. Se anade el 18-12-2026, el dia que se levanto la prohibicion de
# anidar que se habia puesto el 11-12 por comodidad de programacion.
if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/kits-anidados-pruebas.sql" ]; then
  echo ""
  echo "-- Un kit dentro de otro ----------------------"
  if $PSQL -f "$AQUI/sql/kits-anidados-pruebas.sql" > /tmp/kits-anidados.log 2>&1; then
    grep -a "NOTICE" /tmp/kits-anidados.log | sed 's/^psql:[^ ]* //; s/^NOTICE:  /  OK   /'
  else
    fallos=$((fallos+1))
    echo " FALLA un kit dentro de otro:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/kits-anidados.log | sed 's/^/         /'
  fi
fi

# Lo que hay que hacer: las fotos y audios que la oficina le deja al tecnico
# antes de ir. Lo que se vigila: que la etapa nueva se admita y una inventada
# no, que vídeo no sea una clase válida (David: fotos y audio, nada de vídeo),
# que las instrucciones las ponga y las quite SOLO la oficina, que el tecnico
# siga pudiendo hacer sus fotos del parte, y que una instruccion no acabe
# saliendo en el parte que firma el cliente. Se anade el 17-12-2026.
if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/instrucciones-pruebas.sql" ]; then
  echo ""
  echo "-- Lo que hay que hacer: fotos y audios -------"
  if $PSQL -f "$AQUI/sql/instrucciones-pruebas.sql" > /tmp/instrucciones.log 2>&1; then
    grep -a "NOTICE" /tmp/instrucciones.log | sed 's/^psql:[^ ]* //; s/^NOTICE:  /  OK   /'
  else
    fallos=$((fallos+1))
    echo " FALLA lo que hay que hacer:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/instrucciones.log | sed 's/^/         /'
  fi
fi

# Los viajes en balde. Lo que se vigila: que un tecnico no pueda marcar su
# propio viaje como cobrable, que la venta sume SOLO los viajes que la oficina
# ha marcado (sin decidir no se cobra), que el coste sume todos, que una
# asistencia abierta no tenga mano de obra inventada por el minimo facturable,
# que al cerrarse de verdad se sumen los dos desplazamientos, que una visita
# sin viajes valga lo mismo que siempre (eso protege al historico) y que borrar
# la asistencia se lleve sus viajes. Se anade el 24-12-2026.
if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/baldes-pruebas.sql" ]; then
  echo ""
  echo "-- Los viajes en balde ------------------------"
  if $PSQL -f "$AQUI/sql/baldes-pruebas.sql" > /tmp/baldes.log 2>&1; then
    echo "  OK   lo que se cobra y lo que cuesta, con los numeros a mano"
  else
    fallos=$((fallos+1))
    echo " FALLA los viajes en balde:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/baldes.log | sed 's/^/         /'
  fi
fi

# Lo que se cobra por una inspeccion. Lo que se vigila: que se cobre por puerta
# y no por horas, que la puerta principal no se cuente dos veces por estar
# tambien en la lista (ahi se iba el doble de dinero), que tres puertas sean tres
# veces el precio con UN solo desplazamiento, que sin precio puesto valga cero en
# vez de inventarse un importe, que la casilla de no cobrar siga valiendo, y que
# una averia de dos puertas siga valiendo lo mismo de siempre. Se anade el
# 27-12-2026.
if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/inspeccion-pruebas.sql" ]; then
  echo ""
  echo "-- El cobro de la inspeccion ------------------"
  if $PSQL -f "$AQUI/sql/inspeccion-pruebas.sql" > /tmp/inspeccion.log 2>&1; then
    echo "  OK   por puerta inspeccionada, con los numeros a mano"
    grep -a "NOTICE" /tmp/inspeccion.log | sed 's/^psql:[^ ]* //; s/^NOTICE:  /       /'
  else
    fallos=$((fallos+1))
    echo " FALLA el cobro de la inspeccion:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/inspeccion.log | sed 's/^/         /'
  fi
fi

# La papelera y quien puede borrar. Lo que se vigila: que un tecnico no pueda
# borrar una puerta, que una puerta con historial no se borre (la cascada se
# llevaria sus avisos, fotos y expediente saltandose la proteccion de esas
# tablas), que un alta vacia si se borre, que lo borrado quede guardado con
# quien y cuando, que una oferta se lleve sus lineas, que solo el administrador
# reponga y no dos veces, y que una puerta archivada deje de pedir revisiones.
# Se anade el 24-12-2026, el dia que desaparecio una oferta y no habia rastro.
if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/papelera-pruebas.sql" ]; then
  echo ""
  echo "-- La papelera y quien borra -----------------"
  if $PSQL -f "$AQUI/sql/papelera-pruebas.sql" > /tmp/papelera.log 2>&1; then
    grep -a "NOTICE" /tmp/papelera.log | sed 's/^psql:[^ ]* //; s/^NOTICE:  /  /'
  else
    fallos=$((fallos+1))
    echo " FALLA la papelera:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/papelera.log | sed 's/^/         /'
  fi
fi

# Quien llega a que. Lo que se vigila: que ninguna vista se deje leer sin
# identificarse (una vista se salta la seguridad por filas, asi que una abierta
# es una ventana a datos tapados), que solo las cinco funciones publicas con
# token se dejen llamar, que las cinco SIGAN abiertas, que la aplicacion no se
# haya quedado fuera de lo suyo, y que el disparador que cierra las vistas
# nuevas no solo exista sino que funcione. Se anade el 13-12-2026, el dia que el
# repaso encontro 24 vistas y 60 funciones abiertas a cualquiera: no lo vio
# nadie durante meses porque ninguna prueba miraba los permisos.
if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/permisos-pruebas.sql" ]; then
  echo ""
  echo "-- Quien llega a que --------------------------"
  if $PSQL -f "$AQUI/sql/permisos-pruebas.sql" > /tmp/permisos-pruebas.log 2>&1; then
    grep -a "NOTICE" /tmp/permisos-pruebas.log | sed 's/^psql:[^ ]* //; s/^NOTICE:  /  OK   /'
  else
    fallos=$((fallos+1))
    echo " FALLA quien llega a que:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/permisos-pruebas.log | sed 's/^/         /'
  fi
fi

# El coste de un producto y el dueno de una asistencia. Lo que se vigila: que la
# migracion no mueva ningun importe, que el coste sea la suma venga de donde
# venga, y que una averia nueva ya no se asigne sola al administrador.
# (09-12-2026)
if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/coste-producto-pruebas.sql" ]; then
  echo ""
  echo "-- El coste del producto y el dueno ------------"
  if $PSQL -f "$AQUI/sql/coste-producto-pruebas.sql" > /tmp/cpr-pruebas.log 2>&1; then
    grep -a "NOTICE" /tmp/cpr-pruebas.log | sed 's/^psql:[^ ]* //; s/^NOTICE:  /  OK   /'
  else
    fallos=$((fallos+1))
    echo " FALLA el coste del producto:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/cpr-pruebas.log | sed 's/^/         /'
  fi
fi

# Mandar el presupuesto al cliente. Lo que se vigila: a qué correo va y por qué,
# los cuatro motivos por los que NO sale, y que lo que se le pide al servidor
# lleve el destino ya resuelto. (09-12-2026)
if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/presupuesto-por-correo-pruebas.sql" ]; then
  echo ""
  echo "-- El presupuesto al cliente -------------------"
  if $PSQL -f "$AQUI/sql/presupuesto-por-correo-pruebas.sql" > /tmp/pzc-pruebas.log 2>&1; then
    grep -a "NOTICE" /tmp/pzc-pruebas.log | sed 's/^psql:[^ ]* //; s/^NOTICE:  /  OK   /'
  else
    fallos=$((fallos+1))
    echo " FALLA mandar el presupuesto:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/pzc-pruebas.log | sed 's/^/         /'
  fi
fi

if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/tarifa-cliente-pruebas.sql" ]; then
  echo ""
  echo "-- La hora segun el cliente --------------------"
  if $PSQL -f "$AQUI/sql/tarifa-cliente-pruebas.sql" > /tmp/tc-pruebas.log 2>&1; then
    grep -a "NOTICE" /tmp/tc-pruebas.log | sed 's/^psql:[^ ]* //; s/^NOTICE:  /  OK   /'
  else
    fallos=$((fallos+1))
    echo " FALLA la hora segun el cliente:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/tc-pruebas.log | sed 's/^/         /'
  fi
fi

# El catálogo de elementos del expediente. Lo que se vigila: que un expediente
# nuevo nazca con el catálogo de las once familias, que uno de antes NO cambie, y
# que el número correlativo por año siga intacto después de reescribir la función.
if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/elementos-unificados-pruebas.sql" ]; then
  echo ""
  echo "── El catálogo del expediente ──────────────────"
  if $PSQL -f "$AQUI/sql/elementos-unificados-pruebas.sql" > /tmp/eu-pruebas.log 2>&1; then
    grep -a "NOTICE" /tmp/eu-pruebas.log | sed 's/^psql:[^ ]* //; s/^NOTICE:  /  OK   /'
  else
    fallos=$((fallos+1))
    echo " FALLA el catálogo del expediente:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/eu-pruebas.log | sed 's/^/         /'
  fi
fi

# Los avisos al grupo de la oficina. Lo que se vigila es lo contrario de lo que
# parece: que un aviso que falla NO pueda impedir que el técnico guarde. Aquí no
# hay pg_net ni config_interna, o sea el peor caso, y aun así tiene que guardar.
if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/telegram-pruebas.sql" ]; then
  echo ""
  echo "── Los avisos al grupo ─────────────────────────"
  if $PSQL -f "$AQUI/sql/telegram-pruebas.sql" > /tmp/telegram-pruebas.log 2>&1; then
    grep -a "NOTICE" /tmp/telegram-pruebas.log | sed 's/^psql:[^ ]* //; s/^NOTICE:  /  OK   /'
  else
    fallos=$((fallos+1))
    echo " FALLA el aviso al grupo:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/telegram-pruebas.log | sed 's/^/         /'
  fi
fi

# El subtipo de las asistencias. Lo que se vigila es la regla de la garantía, en
# las dos direcciones: que la nueva no se facture y que la vieja tampoco.
if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/subtipo-pruebas.sql" ]; then
  echo ""
  echo "── El subtipo de las asistencias ───────────────"
  if $PSQL -f "$AQUI/sql/subtipo-pruebas.sql" > /tmp/subtipo-pruebas.log 2>&1; then
    grep -a "NOTICE" /tmp/subtipo-pruebas.log | sed 's/^psql:[^ ]* //; s/^NOTICE:  /  OK   /'
  else
    fallos=$((fallos+1))
    echo " FALLA el subtipo:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/subtipo-pruebas.log | sed 's/^/         /'
  fi
fi

# El recargo de urgencia. Multiplica por dos o por tres lo que se cobra, así que
# los números van calculados a mano. Y hay una prueba que vale por todas: que una
# urgencia anterior al 04-11-2026 siga valiendo exactamente lo que valía.
if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/urgencia-pruebas.sql" ]; then
  echo ""
  echo "── El recargo de urgencia ──────────────────────"
  if $PSQL -f "$AQUI/sql/urgencia-pruebas.sql" > /tmp/urgencia-pruebas.log 2>&1; then
    grep -a "NOTICE" /tmp/urgencia-pruebas.log | sed 's/^psql:[^ ]* //; s/^NOTICE:  /  OK   /'
  else
    fallos=$((fallos+1))
    echo " FALLA el recargo de urgencia:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/urgencia-pruebas.log | sed 's/^/         /'
  fi
fi

# La toma de medidas de la comercial. Lo que se comprueba aquí es que los
# límites paran el error de dedo (40 mm en vez de 4000) y que una comercial
# cerrada sin medidas aparece en la lista de la oficina.
if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/medidas-pruebas.sql" ]; then
  echo ""
  echo "── La toma de medidas ──────────────────────────"
  if $PSQL -f "$AQUI/sql/medidas-pruebas.sql" > /tmp/medidas-pruebas.log 2>&1; then
    grep -a "NOTICE" /tmp/medidas-pruebas.log | sed 's/^psql:[^ ]* //; s/^NOTICE:  /  OK   /'
  else
    fallos=$((fallos+1))
    echo " FALLA la toma de medidas:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/medidas-pruebas.log | sed 's/^/         /'
  fi
fi

# La puesta en servicio. Toca la regla que decide si una visita se cobra, así que
# los importes van calculados a mano, y hay una prueba que vale por todas: que una
# puesta en servicio anterior al 05-11-2026 siga valiendo lo que valía, porque ya
# está facturada.
if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/puesta-servicio-pruebas.sql" ]; then
  echo ""
  echo "── La puesta en servicio ───────────────────────"
  if $PSQL -f "$AQUI/sql/puesta-servicio-pruebas.sql" > /tmp/ps-pruebas.log 2>&1; then
    grep -a "NOTICE" /tmp/ps-pruebas.log | sed 's/^psql:[^ ]* //; s/^NOTICE:  /  OK   /'
  else
    fallos=$((fallos+1))
    echo " FALLA la puesta en servicio:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/ps-pruebas.log | sed 's/^/         /'
  fi
fi

# El alta de puerta en todas las visitas. No cambia ningún importe, así que lo
# que se vigila es que las dos listas de la oficina digan la verdad: la de quien
# usa la válvula y la de las puertas que nunca se documentaron.
if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/alta-puerta-pruebas.sql" ]; then
  echo ""
  echo "── El alta de puerta ───────────────────────────"
  if $PSQL -f "$AQUI/sql/alta-puerta-pruebas.sql" > /tmp/alta-pruebas.log 2>&1; then
    grep -a "NOTICE" /tmp/alta-pruebas.log | sed 's/^psql:[^ ]* //; s/^NOTICE:  /  OK   /'
  else
    fallos=$((fallos+1))
    echo " FALLA el alta de puerta:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/alta-pruebas.log | sed 's/^/         /'
  fi
fi

# Las unidades por tipo y los fijos de la comercial. Lo que se vigila: que una
# oferta antigua sin unidades siga significando una de cada tipo, y que un error
# de dedo en las cantidades no entre.
if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/comercial2-pruebas.sql" ]; then
  echo ""
  echo "── Unidades y fijos de la comercial ────────────"
  if $PSQL -f "$AQUI/sql/comercial2-pruebas.sql" > /tmp/com2-pruebas.log 2>&1; then
    grep -a "NOTICE" /tmp/com2-pruebas.log | sed 's/^psql:[^ ]* //; s/^NOTICE:  /  OK   /'
  else
    fallos=$((fallos+1))
    echo " FALLA las unidades y los fijos:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/com2-pruebas.log | sed 's/^/         /'
  fi
fi

# Los periféricos y «otros trabajos». Lo que se vigila: que quepan varios en la
# misma visita, que una clave inventada no entre, que «otro» y «otros trabajos»
# sin explicar no pasen por ninguna puerta, y que las asistencias de antes del
# 06-11-2026 se sigan pudiendo guardar con las columnas nuevas vacías.
if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/perifericos-pruebas.sql" ]; then
  echo ""
  echo "── Periféricos y otros trabajos ────────────────"
  if $PSQL -f "$AQUI/sql/perifericos-pruebas.sql" > /tmp/perif-pruebas.log 2>&1; then
    grep -a "NOTICE" /tmp/perif-pruebas.log | sed 's/^psql:[^ ]* //; s/^NOTICE:  /  OK   /'
  else
    fallos=$((fallos+1))
    echo " FALLA los periféricos:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/perif-pruebas.log | sed 's/^/         /'
  fi
fi

# El «no se sabe» del año y del instalador. Lo que se vigila: que no se puedan
# decir las dos cosas a la vez, en ningún orden, y que se pueda volver atrás el
# día que aparezca el dato.
if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/ficha4-pruebas.sql" ]; then
  echo ""
  echo "── El «no se sabe» de la ficha ─────────────────"
  if $PSQL -f "$AQUI/sql/ficha4-pruebas.sql" > /tmp/ficha4-pruebas.log 2>&1; then
    grep -a "NOTICE" /tmp/ficha4-pruebas.log | sed 's/^psql:[^ ]* //; s/^NOTICE:  /  OK   /'
  else
    fallos=$((fallos+1))
    echo " FALLA el «no se sabe»:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/ficha4-pruebas.log | sed 's/^/         /'
  fi
fi

# El recargo que elige la oficina. Lo que se vigila: que el factor multiplique
# la mano de obra y el desplazamiento (precio y coste), que el material no lleve
# recargo, y que una urgencia cerrada antes del 07-11-2026 valga exactamente lo
# mismo al recalcularla.
if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/urgencia2-pruebas.sql" ]; then
  echo ""
  echo "── El recargo de la oficina ────────────────────"
  if $PSQL -f "$AQUI/sql/urgencia2-pruebas.sql" > /tmp/urg2-pruebas.log 2>&1; then
    grep -a "NOTICE" /tmp/urg2-pruebas.log | sed 's/^psql:[^ ]* //; s/^NOTICE:  /  OK   /'
  else
    fallos=$((fallos+1))
    echo " FALLA el recargo de la oficina:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/urg2-pruebas.log | sed 's/^/         /'
  fi
fi

# El desplazamiento en falso. Lo que se vigila: que cobre el viaje y nada más,
# que su coste siga contando entero (si no, un viaje en balde parecería gratis),
# y que un falso cerrado antes del 07-11-2026 valga exactamente lo que valía.
if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/falso-pruebas.sql" ]; then
  echo ""
  echo "── El desplazamiento en falso ──────────────────"
  if $PSQL -f "$AQUI/sql/falso-pruebas.sql" > /tmp/falso-pruebas.log 2>&1; then
    grep -a "NOTICE" /tmp/falso-pruebas.log | sed 's/^psql:[^ ]* //; s/^NOTICE:  /  OK   /'
  else
    fallos=$((fallos+1))
    echo " FALLA el desplazamiento en falso:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/falso-pruebas.log | sed 's/^/         /'
  fi
fi

# El código de barras del fabricante y las peticiones de material: que doce y
# trece cifras sean el mismo código, que no quepan dos artículos con el mismo
# código, y que una petición no exista sin foto ni se resuelva en el aire.
if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/barras-pruebas.sql" ]; then
  echo ""
  echo "── El código de barras del fabricante ──────────"
  if $PSQL -f "$AQUI/sql/barras-pruebas.sql" > /tmp/barras-pruebas.log 2>&1; then
    grep -a "NOTICE" /tmp/barras-pruebas.log | sed 's/^psql:[^ ]* //; s/^NOTICE:  /  OK   /'
  else
    fallos=$((fallos+1))
    echo " FALLA el código de barras del fabricante:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/barras-pruebas.log | sed 's/^/         /'
  fi
fi

# Los almacenes de la oficina y el rastro de las bajas: que una baja no exista
# sin motivo escrito ni sin almacén, que roto y perdido sean cosas distintas, y
# que el coste salga calculado, que es la cifra que hoy no se ve.
if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/almacenes-pruebas.sql" ]; then
  echo ""
  echo "── Los almacenes y las bajas ───────────────────"
  if $PSQL -f "$AQUI/sql/almacenes-pruebas.sql" > /tmp/almacenes-pruebas.log 2>&1; then
    grep -a "NOTICE" /tmp/almacenes-pruebas.log | sed 's/^psql:[^ ]* //; s/^NOTICE:  /  OK   /'
  else
    fallos=$((fallos+1))
    echo " FALLA los almacenes y las bajas:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/almacenes-pruebas.log | sed 's/^/         /'
  fi
fi

# En qué almacén se guarda cada material y en qué parte: que las dos cosas se
# guarden por separado, que borrar un almacén no se lleve el material por
# delante, y que dónde se GUARDA no se confunda con dónde ESTÁ.
if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/sitio-material-pruebas.sql" ]; then
  echo ""
  echo "── Dónde se guarda cada material ───────────────"
  if $PSQL -f "$AQUI/sql/sitio-material-pruebas.sql" > /tmp/sitio-material-pruebas.log 2>&1; then
    grep -a "NOTICE" /tmp/sitio-material-pruebas.log | sed 's/^psql:[^ ]* //; s/^NOTICE:  /  OK   /'
  else
    fallos=$((fallos+1))
    echo " FALLA dónde se guarda cada material:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/sitio-material-pruebas.log | sed 's/^/         /'
  fi
fi

if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/conformidad-visita-pruebas.sql" ]; then
  echo ""
  echo "── Normativa en cada visita ────────────────────"
  if $PSQL -f "$AQUI/sql/conformidad-visita-pruebas.sql" > /tmp/conformidad-pruebas.log 2>&1; then
    grep -a "NOTICE" /tmp/conformidad-pruebas.log | sed 's/^psql:[^ ]* //; s/^NOTICE:  /  OK   /'
  else
    fallos=$((fallos+1))
    echo " FALLA normativa en cada visita:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/conformidad-pruebas.log | sed 's/^/         /'
  fi
fi

if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/tecnicos-pruebas.sql" ]; then
  echo ""
  echo "── Varios tecnicos en una asistencia ───────────"
  if $PSQL -f "$AQUI/sql/tecnicos-pruebas.sql" > /tmp/tecnicos-pruebas.log 2>&1; then
    grep -a "NOTICE" /tmp/tecnicos-pruebas.log | sed 's/^psql:[^ ]* //; s/^NOTICE:  /  OK   /'
  else
    fallos=$((fallos+1))
    echo " FALLA los varios tecnicos:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/tecnicos-pruebas.log | sed 's/^/         /'
  fi
fi

if [ "$fallos" -eq 0 ] && [ -f "$AQUI/sql/mensajes-pruebas.sql" ]; then
  echo ""
  echo "── El hilo de conversación ─────────────────────"
  if $PSQL -f "$AQUI/sql/mensajes-pruebas.sql" > /tmp/mensajes-pruebas.log 2>&1; then
    grep -a "NOTICE" /tmp/mensajes-pruebas.log | sed 's/^psql:[^ ]* //; s/^NOTICE:  /  OK   /'
  else
    fallos=$((fallos+1))
    echo " FALLA el hilo de conversación:"
    grep -a -m3 -E "ERROR|EXCEPTION" /tmp/mensajes-pruebas.log | sed 's/^/         /'
  fi
fi

# ---- Que no se quede ninguna prueba sin lanzar (09-11-2026) ----
# Cada prueba de SQL hay que añadirla a mano aquí arriba, y el 08-11-2026 ya
# pasó con la lista de ficheros: había 38 en la carpeta y 37 en la lista, así
# que el SQL de aquella entrega NO SE ESTABA PROBANDO y el banco decía que todo
# iba bien. Esto compara la carpeta con lo que este guion ejecuta de verdad y
# ---- La vista del catalogo y el simulador, la misma lista (11-12-2026) ----
# POR QUE ESTA ESTO AQUI
# David, probando los kits: «le he marcado kit y no hace nada diferente, e
# incluso si vuelves a entrar esa marca de kit sale desmarcado.»
#
# La causa: «catalogo» es una VISTA que enumera sus columnas A MANO, la marca de
# kit se guardaba en la tabla «articulos» y se leia de la vista, donde no
# existia. Y las 50 pruebas de los kits no lo cazaron porque en el simulador el
# catalogo era la MISMA LISTA que los articulos.
#
# Arreglado el simulador, queda el riesgo de que las dos listas se separen: que
# alguien anada una columna a la vista en servidor/ y no al simulador, y
# volvamos a probar algo que no se parece a la base de David. Esto las compara.
echo ""
echo "── La vista del catalogo, igual aqui y en el simulador ──"
VISTA=$(psql -h $SOCK -p $PUERTO -U ariza -d ariza -t -A -c \
  "select string_agg(column_name, ' ' order by column_name)
     from information_schema.columns
    where table_schema = 'public' and table_name = 'catalogo'" 2>/dev/null)
MOCK=$(sed -n '/^const COLUMNAS_CATALOGO = \[/,/^\];/p' "$AQUI/mock-supabase.js" \
       | grep -oE "'[a-z_]+'" | tr -d "'" | sort | tr '\n' ' ' | sed 's/ $//')
VISTA_ORD=$(echo "$VISTA" | tr ' ' '\n' | sort | tr '\n' ' ' | sed 's/ $//')
if [ -z "$VISTA" ]; then
  echo " FALLA no se ha podido leer la vista «catalogo» de la base de los ficheros"
  fallos=$((fallos+1))
elif [ "$VISTA_ORD" = "$MOCK" ]; then
  echo "  OK   las dos listas tienen las mismas $(echo $VISTA | wc -w) columnas"
else
  echo " FALLA la vista «catalogo» y COLUMNAS_CATALOGO del simulador no coinciden:"
  echo "         en la vista y no en el simulador: $(comm -23 <(echo "$VISTA_ORD" | tr ' ' '\n') <(echo "$MOCK" | tr ' ' '\n') | tr '\n' ' ')"
  echo "         en el simulador y no en la vista: $(comm -13 <(echo "$VISTA_ORD" | tr ' ' '\n') <(echo "$MOCK" | tr ' ' '\n') | tr '\n' ' ')"
  echo "         Si se separan, el banco prueba algo que no se parece a la base."
  fallos=$((fallos+1))
fi

# se pone en rojo si alguien añade una prueba y se olvida de llamarla.
echo ""
echo "── Que no falte ninguna prueba por lanzar ──────"
sin_lanzar=""
for f in "$AQUI"/sql/*-pruebas.sql; do
  [ -e "$f" ] || continue
  n="$(basename "$f")"
  grep -q "$n" "$0" || sin_lanzar="$sin_lanzar $n"
done
if [ -n "$sin_lanzar" ]; then
  fallos=$((fallos+1))
  echo " FALLA hay pruebas en la carpeta que este guion no lanza:$sin_lanzar"
  echo "        Añádelas arriba, como las demás, o no se prueban y nadie se entera."
else
  echo "  OK   todas las pruebas de la carpeta se lanzan"
fi

# ---- El instalador, contra una base de verdad vacía (17-11-2026) ----
# POR QUÉ ESTÁ ESTO AQUÍ
# El instalador del 14-11-2026 se dio por probado y estaba incompleto: le
# faltaban 18 tablas y 15 funciones. Pasó porque se probó CONTRA EL ANDAMIO, y
# el andamio crea a mano justo las tablas que al instalador le faltaban.
#
# Así que esta prueba no usa el andamio. Usa supabase-minimo.sql, que monta
# SOLO lo que pone Supabase: los roles, auth y storage. Si al instalador le
# falta algo, aquí se cae.
#
# Y lo ejecuta DOS VECES, porque un instalador que no se puede relanzar deja la
# base en un sitio del que no se sale cuando falla a mitad.
INST="$SRV/instalar-ariza-sat.sql"
if [ -f "$INST" ]; then
  echo ""
  echo "── El instalador, sobre una base de verdad vacía ──"
  psql -h $SOCK -p $PUERTO -U ariza -d postgres -c "drop database if exists ariza_nueva" >/dev/null 2>&1
  psql -h $SOCK -p $PUERTO -U ariza -d postgres -c "create database ariza_nueva" >/dev/null 2>&1
  PSQLN="psql -h $SOCK -p $PUERTO -U ariza -d ariza_nueva -v ON_ERROR_STOP=1 --quiet"
  # ---- El fichero que falta (10-12-2026) ----
  # Hasta hoy, si sql/supabase-minimo.sql no estaba, esto decía « FALLA el mínimo
  # de Supabase:» y debajo nada, porque el grep de ERROR no encuentra nada en el
  # «No such file or directory» de psql. Un fallo sin motivo escrito es un fallo
  # que nadie arregla: lleva ahí desde que se escribió esta prueba el 17-11-2026,
  # y encontrarlo costó abrir el log a mano.
  #
  # Y lo que no se ha ejecutado NI UNA VEZ es justo la prueba que nació de que el
  # instalador se diera por bueno sin estar completo. Mientras falte este fichero,
  # el instalador NO está comprobado contra una base vacía de verdad: solo contra
  # el andamio, que crea a mano parte de lo que al instalador podría faltarle.
  if [ ! -f "$AQUI/sql/supabase-minimo.sql" ]; then
    echo " FALLA falta el fichero sql/supabase-minimo.sql, que esta prueba necesita."
    echo "         Sin él, el instalador NO se comprueba contra una base vacía de"
    echo "         verdad: solo contra el andamio, que es lo que tapó el fallo del"
    echo "         14-11-2026 (18 tablas y 15 funciones que faltaban). Hay que"
    echo "         escribirlo: debe montar solo lo que pone Supabase, es decir los"
    echo "         roles anon, authenticated y service_role, los esquemas auth y"
    echo "         storage con lo que el instalador use de ellos, y nada más."
    fallos=$((fallos+1))
  elif ! $PSQLN -f "$AQUI/sql/supabase-minimo.sql" > /tmp/supa-min.log 2>&1; then
    echo " FALLA el mínimo de Supabase:"
    grep -m3 -E "ERROR|No such file" /tmp/supa-min.log | sed 's/^/         /'
    fallos=$((fallos+1))
  else
    echo "  OK   lo que pone Supabase, y nada más"
    for v in 1 2; do
      if $PSQLN -f "$INST" > "/tmp/instalador-$v.log" 2>&1; then
        echo "  OK   el instalador, vuelta $v"
      else
        echo " FALLA el instalador, vuelta $v"
        grep -m3 -E "^psql:|ERROR" "/tmp/instalador-$v.log" | sed 's/^/         /'
        fallos=$((fallos+1))
      fi
    done
    # Y lo que de verdad importa: que no falte nada de lo que la aplicación usa.
    FALTA=$(psql -h $SOCK -p $PUERTO -U ariza -d ariza_nueva -t -A -c "
      select string_agg(x, ', ') from (
        select unnest(array['clientes','puertas','avisos','perfiles','expedientes',
                            'tarifas','valoraciones','materiales','ajustes','etiquetas','aviso_tecnicos']) as x
      ) t where not exists (
        select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
         where n.nspname = 'public' and c.relname = t.x)" 2>/dev/null)
    if [ -z "$FALTA" ]; then
      echo "  OK   las tablas troncales están todas"
    else
      echo " FALLA faltan tablas troncales: $FALTA"; fallos=$((fallos+1))
    fi
    FALTAF=$(psql -h $SOCK -p $PUERTO -U ariza -d ariza_nueva -t -A -c "
      select string_agg(x, ', ') from (
        select unnest(array['crear_expediente','emitir_expediente','valorar_aviso',
                            'ficha_publica','es_equipo','es_gestion','tecnicos_de_aviso']) as x
      ) t where not exists (
        select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public' and p.proname = t.x)" 2>/dev/null)
    if [ -z "$FALTAF" ]; then
      echo "  OK   las funciones que la aplicación llama están todas"
    else
      echo " FALLA faltan funciones: $FALTAF"; fallos=$((fallos+1))
    fi

    # ---- El instalador contra los ficheros, columna por columna (27-11-2026)
    # Las dos comprobaciones de arriba miran una LISTA ESCRITA A MANO de tablas
    # y de funciones. Eso dejaba fuera lo que más se escapa: una columna nueva.
    # Y pasó de verdad: fotos.elemento (25-11) y fotos.medida_id (26-11) se
    # añadieron en su fichero de servidor/ y nadie las puso en el instalador,
    # así que una base nueva nacía sin ellas y la aplicación las daba por no
    # instaladas. Nadie lo habría visto hasta tener que montar la base otra vez,
    # que es justo el día en que no se puede estar depurando el instalador.
    #
    # Esto no es una lista: saca las columnas de la base que montan los
    # ficheros, las de la base que monta el instalador, y dice la diferencia.
    COLS="select table_name || '.' || column_name from information_schema.columns
           where table_schema = 'public'"
    for b in ariza ariza_andamio ariza_nueva; do
      psql -h $SOCK -p $PUERTO -U ariza -d $b -t -A -c "$COLS" 2>/dev/null | sort -u > /tmp/cols-$b.txt
    done
    # Lo que añaden los ficheros de servidor/ = (andamio + ficheros) - andamio.
    # Y de eso, lo que el instalador no monta es lo que falta de verdad.
    comm -23 /tmp/cols-ariza.txt /tmp/cols-ariza_andamio.txt > /tmp/cols-ficheros.txt
    FALTAN=$(comm -23 /tmp/cols-ficheros.txt /tmp/cols-ariza_nueva.txt | tr '\n' ' ')
    if [ -z "$FALTAN" ]; then
      echo "  OK   y no le falta ninguna columna de las que añaden los ficheros"
    else
      echo " FALLA al instalador le faltan columnas que sí añaden los ficheros de servidor/:"
      echo "         $FALTAN"
      fallos=$((fallos+1))
    fi

    # ---- Y lo mismo con las funciones reescritas (27-11-2026)
    # Una función que un fichero de servidor/ reescribe (crear_expediente lo
    # hizo el 25-11 para nacer con el catálogo de las once familias) se queda
    # con la versión VIEJA en el instalador, y una base nueva haría expedientes
    # del año pasado sin que nada avisara. Se compara el cuerpo, no el nombre.
    # Los dos ayudantes de permisos se dejan fuera: en el andamio son muñones a
    # propósito, así que siempre van a ser distintos y no dicen nada.
    FND="select p.proname || '|' || md5(pg_get_functiondef(p.oid))
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public' and p.prokind = 'f'
            and p.proname not in ('es_equipo','es_gestion','es_admin')"
    for b in ariza ariza_andamio ariza_nueva; do
      psql -h $SOCK -p $PUERTO -U ariza -d $b -t -A -c "$FND" 2>/dev/null | sort -u > /tmp/fn-$b.txt
    done
    # Las que definen los ficheros de servidor/, no el andamio
    comm -23 <(cut -d'|' -f1 /tmp/fn-ariza.txt | sort -u) \
             <(cut -d'|' -f1 /tmp/fn-ariza_andamio.txt | sort -u) > /tmp/fn-ficheros.txt
    DISTINTAS=$(join -t'|' -j1 <(sort -t'|' -k1,1 /tmp/fn-ariza.txt) \
                               <(sort -t'|' -k1,1 /tmp/fn-ariza_nueva.txt) \
                | awk -F'|' '$2 != $3 { print $1 }' | sort -u \
                | grep -x -f /tmp/fn-ficheros.txt | tr '\n' ' ')
    if [ -z "$DISTINTAS" ]; then
      echo "  OK   y las funciones de los ficheros son las mismas que monta el instalador"
    else
      # ---- Y EN QUE difieren (11-12-2026) ----
      # Hasta hoy esto decia los nombres y nada mas. Un fallo que dice «son
      # distintas» sin decir en que es un fallo que nadie arregla: hay que
      # levantar el Postgres a mano para verlo, y el Postgres se apaga al acabar
      # esta prueba. Ahora deja el diff de la primera en /tmp, que es por donde
      # se empieza a mirar.
      for f in $DISTINTAS; do
        psql -h $SOCK -p $PUERTO -U ariza -d ariza -t -A -c \
          "select pg_get_functiondef(p.oid) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='$f'" \
          > "/tmp/fn-$f-ficheros.sql" 2>/dev/null
        psql -h $SOCK -p $PUERTO -U ariza -d ariza_nueva -t -A -c \
          "select pg_get_functiondef(p.oid) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='$f'" \
          > "/tmp/fn-$f-instalador.sql" 2>/dev/null
        diff "/tmp/fn-$f-ficheros.sql" "/tmp/fn-$f-instalador.sql" > "/tmp/fn-$f.diff" 2>&1
      done
      echo " FALLA el instalador monta una versión distinta de estas funciones:"
      echo "         $DISTINTAS"
      for f in $DISTINTAS; do
        if [ -s "/tmp/fn-$f.diff" ]; then
          echo "         --- en qué difiere $f (ficheros < > instalador) ---"
          head -8 "/tmp/fn-$f.diff" | sed 's/^/         /'
          break
        fi
      done
      fallos=$((fallos+1))
    fi

    # ---- Y las que FALTAN del todo (27-11-2026)
    # La comparación de arriba solo mira las funciones que están en las dos
    # bases y tienen el cuerpo distinto. Una función nueva que no se añadiera al
    # instalador no salía por ahí, y por el otro lado la suite del instalador
    # solo ve las llamadas escritas literalmente: una llamada por variable
    # (sb.rpc(cual)) se le escapa. Pasó con informe_margen e informe_eliminados.
    FALTANF=$(comm -23 <(sort -u /tmp/fn-ficheros.txt) \
                       <(cut -d'|' -f1 /tmp/fn-ariza_nueva.txt | sort -u) | tr '\n' ' ')
    if [ -z "$FALTANF" ]; then
      echo "  OK   y no le falta ninguna función de las que añaden los ficheros"
    else
      echo " FALLA al instalador le faltan funciones que sí añaden los ficheros de servidor/:"
      echo "         $FALTANF"
      fallos=$((fallos+1))
    fi
  fi
else
  echo ""
  echo " FALLA no existe $INST"; fallos=$((fallos+1))
fi

echo ""
echo "═══════════════════════════════════════"
if [ "$fallos" -eq 0 ]; then
  echo "Los $(echo $ORDEN | wc -w) ficheros pasan las tres vueltas. Todo en verde."
else
  echo "$fallos fallos. NO se entrega así."
fi
su postgres -s /bin/bash -c "$PGBIN/pg_ctl -D $PGD stop -m fast" >/dev/null 2>&1
exit $([ "$fallos" -eq 0 ] && echo 0 || echo 1)
