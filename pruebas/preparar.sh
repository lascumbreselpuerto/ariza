#!/bin/bash
# ================================================================
# Prepara el banco de pruebas de Safe2door.
#
# Lo que hace:
#   1. Consigue el index.html que se va a probar: el de la carpeta de
#      arriba si existe, y si no lo descarga de arizapa.es.
#   2. Hace una copia para pruebas con tres cambios, y SOLO en la copia:
#        · el Supabase de internet se cambia por el simulador local
#        · la librería de QR de internet se cambia por la local
#        · se añade al final una línea que deja las funciones internas
#          a la vista del banco de pruebas, en window.__T
#   3. Arranca el servidor local en el puerto 8899.
#
# El index.html de producción NO se toca nunca.
#
#   Uso:  ./preparar.sh            (usa ../index.html, o descarga)
#         ./preparar.sh --bajar    (fuerza la descarga de arizapa.es)
# ================================================================
set -e
AQUI="$(cd "$(dirname "$0")" && pwd)"
cd "$AQUI"

ORIGEN=""
if [ "$1" != "--bajar" ] && [ -f "../index.html" ]; then
  ORIGEN="../index.html"
  echo "Origen: ../index.html (copia de trabajo)"
else
  echo "Origen: https://arizapa.es/index.html (descargando)"
  if ! curl -fsS "https://arizapa.es/index.html?v=$(date +%s)" -o index-descargado.html; then
    echo
    echo "No se ha podido descargar el index.html publicado."
    echo "Suele ser que no hay internet, o que la red por la que sales lo bloquea."
    echo "Salidas:"
    echo "  · ./preparar.sh          usa ../index.html, la copia del repositorio"
    echo "  · o guarda a mano el fichero de https://arizapa.es/index.html"
    echo "    en esta carpeta como index-descargado.html y vuelve a lanzarlo"
    exit 1
  fi
  ORIGEN="index-descargado.html"
fi

cp "$ORIGEN" index.html

python3 - "$AQUI/index.html" <<'PY'
import sys, io

ruta = sys.argv[1]
s = io.open(ruta, encoding='utf-8').read()

cambios = [
  ('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm', './mock-supabase.js'),
  ('https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js', './qrcode-local.js'),
]
for viejo, nuevo in cambios:
    if viejo not in s:
        print('AVISO: no se ha encontrado para sustituir: ' + viejo)
    s = s.replace(viejo, nuevo)

# Las funciones internas viven dentro de un módulo ES y no se ven desde fuera.
# Esta línea las deja a la vista para poder comprobar la lógica directamente,
# sin tener que simular clics para todo. Va SOLO en la copia de pruebas.
# Qué se deja a la vista. Cada nombre va en su propio try, de modo que si alguno
# desaparece o se renombra en el futuro el gancho no se rompe: el banco avisa de
# cuál falta en window.__T_FALTAN y las demás comprobaciones siguen funcionando.
NOMBRES = """
horasFacturables datosHoja acredita esAbierto marcoDeFecha criterioModificacion
evaluarIntervencion deduccionesIntervencion evaluarPeatonal evaluarCortafuegos
conservacionExpediente periodicidadMantenimiento datosMantenimiento
estadoEntregas pendientesAlFirmar salidaDocumental validarExpediente
expPendientes regimenDe prioridadDe oHueco nombrePeriodo perfilFuerza
periodicidadSugerida destinoDe nombreDoc docsPorDestino peligrosDe entregasDe
estadoExp versionesDe datosEmpresa fechaCorta fechaHora hoy procede
expIncumple EXP_ES_FABRICANTE migrarNotasCumple fotosQueFaltan
RECOM_PERIODICIDAD DOCS_EXPEDIENTE DESTINO_DOC HUECO EXP_ESTADO
SALIDAS_DOCUMENTALES RESULTADOS_INTERVENCION PREGUNTAS_MODIFICACION
SECUNDARIAS_MODIF RESPUESTAS_EQUIV RESPUESTAS_MODIF PREGUNTAS_PEATONAL
CAMPOS_CORTAFUEGOS EXP_COMPROBACIONES EXP_PRESTACIONES LIM_FUERZA_FABRICA
PRIORIDAD_DEFICIENCIA PRIORIDAD_ANTIGUA TIPOS_INTERVENCION
CONSERVACION_EXPEDIENTE ENTORNO_PUERTA ORIGEN_CICLOS MATRIZ_NO_APLICA_A
EXP_FAMILIA APLICA_COMPROBACION RESULTADO_COMPROBACION EXP_COMPONENTES
MODOS_ACCIONAMIENTO TIPOS_USUARIO MATRIZ_PROTECCION_FABRICA EXP_PUNTOS_FUERZA
PERFILES_FUERZA MEDIOS_ENTREGA RELACION_RECEPTOR CLASE_PENDIENTE
TIPOS_SIN_CUESTIONARIO PREGUNTAS_CRITICAS PREGUNTA_DESTINO VISTAS_FOTO
FOTOS_RECOMENDADAS CRITERIOS_MODIFICACION EXP_MARCO
REGLAS_FECHA ESTADO_REGLA fechaRegla reglaCompleta diasHasta reglasProximas
CLASES_VIDA recogerVida EXP_SITUACION ASISTENCIAS tipoAsis nombreTec
SUBTIPOS ASIST_VIEJOS subtiposDe nombreSubtipo esGarantia pideTiposPuerta
AYUDA_TIPO AYUDA_SUBTIPO pintarSubtipo pintarTiposPuerta TIPOS_SIN_VALOR
festivos esFestivo festivosDe faltanFestivos URGENCIA_DEF urgenciaCfg factorUrgencia
panelFestivos
leerGuion guionesDelForm pintarPuertasAviso bloqueRevisionHTML soltarPuerta
MED_SIT MED_ELEC MED_SIT_TXT MED_ELEC_TXT mm bloqueMedidas leerMedida medidasDelForm SIN_COBRO
PS_CAUSAS PS_CAUSA_TXT PS_CAUSA_CLIENTE PS_CORTE esRemateSinCargo seValoraEnCero
pintarRemate pintarCausaRemate obrasDelCliente etiquetaObra obrasConRematePendiente rematePara
ALTA_NO_PIDE ALTA_ES_OBRA ALTA_ADMITE_SIN altaEsObra admiteSinPuerta visitaSinPuerta
obligaAltaObra minimoObra bloqueAltaObra fichasIncompletas
opcionesPuertaAviso pintarPuertasDelCliente leerFormAviso aplicarFormAviso pararRelojCierre
pideDiagnostico pideMateriales pideComoQueda pideSinCargo
MED_FIJOS MED_FIJOS_TXT tiposMarcados pintarCuentaTipos pintarCuentaPuertas huecosPrevistos
bloqueCritico colocarBloques repintarCuentas
dlgPuertaRapida anioPuerta instaladorPuerta centroElegido pistaCentro moldeDePuerta
URGENCIA_MODOS factorDeModo nombreUrgModo explicaUrgModo urgModoCfg URG_X_UNO URG_X_DOS
ASIST_NO_SE_CREAN esFalso falsoExplicado falsosPendientes
ETAPAS_FOTO MAX_FOTOS_AVISO nombreEtapa pideFotoVisita fotosDeAviso fotosDelCajon
puertaDelCajon pideTrabajoRemate
cargarFotosAviso pintarFotosAviso subirFotos contarFotos
SUBTIPOS_TRABAJO PERIFERICOS PERIF_TODOS nombrePeriferico esPerifericoValido
pidePerifericos pideDetalleSubtipo detallePerifericos detalleSubtipo
perifMarcados pintarPerifericos pintarCuentaPerifericos
bloquesMedidaEnForm renumerarMedidas anadirHueco rotuloMedida detalleMedida bloqueMedidasHTML
TABLAS_COPIA BUCKETS_COPIA crc32 crearZip sqlValor sqlInserts copiaUltima
copiaSeguridad listarBucket
normTxt buscarClientes lineaCliente elegirCliente estadoCliente pintarListaCliente
clienteDeLaPuertaDelAviso condicionesDelForm clausulasFabrica condicionCambiada
clausulasDelForm pintarClausulas
sumaMesesDia sumaMeses sumaDias opts dondeAsistencia periodicidadDe contratoVivo
iso deIso mesActual valoracionDe nombreCliente guardarCierre materialesDelForm
lineaValoracionAsis tarjetaAviso estadoCobro chipCobro totalACobrar cobradoDe
contactoAviso contactoDeAviso limpiaTel tarjetaTrabajo
dlgNoFacturar vistaRealizadas
subirFotos subirDocs cambiarVisibilidad pintarFotos pintarDocs
correoDelParte enviarParte accionesAsis
centroDe centrosDe centroDePuerta direccionCentro puertasDeCentro sitioPuerta
datosCentro bloqueSitio dlgCentro pintarCentros pistaCentro centroElegido
componentesDe componentesMinimos
pideVariasPuertas tituloPuertasAviso pistaPuertasAviso pintarPuertasAviso TIPO_AVISO
ALTA_NO_PIDE pideDiagnostico familiaDePuerta proteccionDePuerta
seguridadSegunComponentes catalogoComponentes nombreComponente
COMPONENTE_SEGURIDAD COMPONENTES_SIEMPRE COMPONENTES_POR_NIVEL COMPONENTES_POR_TIPO
dlgComponente anadirComponentesMinimos sincronizarSeguridad
expTraerComponentes expGuardarComponentes subirDeComponente
expDe limitesFuerza
INFORME_MINISTERIO citaInforme informeAplicaA
COMPROBACIONES_A_CONTRASTAR comprobacionSinContrastar
FORMAS_PUERTA formaDePuerta nombreForma correderaGuiada porQueSinPeligros
PELIGROS_POR_TIPO TIPOS COMPONENTES_POR_TIPO FAMILIA_POR_TIPO APLICA_COMPROBACION
guionDe claveGuion GUION_POR_FORMA GUION_PROPIO guionDeForma GUIONES_FABRICA
panelLista guardarLista lista
AYUDA_PUNTO ayudaDePunto lineasAyuda limiteDe limitesObra LIM_OBRA_CAMPOS
bloqueGuion panelGuiones vistaEquipo
LEMA_QR etiquetasLibres etiquetaDe dlgPuertaRapida dlgEtiquetaSinPuerta abrirPuertaEscaneada
tarjetaTrabajo etiquetaTermica hojaImprimible dlgGenerar enlaceQR codigoDeURL
SEIS_DE_CAMPO RESP_CONFORMIDAD puntosDeCampo pideConformidad conformidadDe
ultimaConformidad bloqueConformidad leerConformidad bloqueConformidadHTML
CONFORMIDAD_NO_PIDE
FUERZA_12453 FUERZA_MANUAL PUNTOS_12453 limiteDinamico textoLimiteDinamico
FUERZA_16005 tipo16005 textoLimite16005
HOMBRE_PRESENTE_12453 paradaHP textoParadaHP expSecFuerzasHP puHPUsuarios
exigenciaProteccion NIVELES_PROTECCION
textoFuerzaManual puntosFuerza puntosFuerzaDe perfilFuerza PERFILES_FUERZA
ARIZA_VERSION ARIZA_VERSION_RE versionPublicada comprobarVersion vigilarVersion
tarjetaTrabajo dlgCierre vistaMiTrabajo prepararCierre
MIN_FOTOS_OBRA obligaAltaObra matriculaTomada minimoObra
recomendadoObra contarFotos bloqueAltaObra pintarAltaObra
COMBO_DESDE activarCombos comboPintar comboTiene comboElegir comboTodas
dlgAviso dlgContrato dlgEstado abrirDlg
CLAVE_MOTOR CLAVE_CUADRO claveFicha fichaDeClave marcaModeloFicha
guardarCuadroMotor guardarFichaDesdeComponente anadirComponentesMinimos
abrirZip textoDelZip leerXlsx leerCsv colIndice fechaExcel plantillaXlsx
IMPORTA IMPORTE mapearCabeceras valorImporta analizarImportacion
ejecutarImportacion dlgImportar pintarPreviaImporta leerFicheroImporta
bajarFichero token crearZip esGestion
articuloDe ubicacionDe laNave furgonetaDe miFurgoneta asegurarFurgoneta
nombreUbicacion existenciasDe hayEn bajoMinimo familiasMaterial proveedoresMaterial
siguienteCodigoMaterial enlaceMaterial materialDeURL moverMaterial MOTIVO_MOV
vistaAlmacen dlgMaterial dlgMover dlgEscaneado dlgArticulo dlgQrMaterial
hojaEtiquetasMaterial previstosDe dlgPrevistos filaMaterial
descontarMaterialDelParte FAMILIAS_MATERIAL
ESTADOS_PRESU presuDe lineasDe presuCaducado estadoPresu articuloConCoste
precioVentaMaterial totalesPresu siguienteReferenciaPresu tokenPresu enlacePresu
presupuestoDeURL vistaPresupuestos dlgPresupuesto pintarEditorPresu leerEditorPresu
dlgLineaPresu guardarPresupuesto dlgEnlacePresu dlgAceptarAMano convertirPresupuesto
opcionesPuertaAviso dlgCierre dlgAceptarAMano val QUE_HACE_FALTA tiposPropios tipoPropioDe
cuotaMeses nombreCuota importeCuota masMeses periodosContrato cuotasPendientes todasLasCuotasPendientes
panelCuotasContrato dlgCuotaFacturar cuotasDe CUOTAS_CADA
baseDelValor propioDelValor valorDeTipo panelTiposPropios tipoAsis ASISTENCIAS guardarLista normTxt dlgAviso
aniosConVisitas cifrasDeVisitas compara panelCierreEjercicio vistaPortada portadaOficina
mesMenos portadaTecnico panelOfertas panelMirarHoy graficoMeses escalaBonita ejeNum GRAFICOS tipGrafico
pendientesDelEjercicio movimientoPorCliente totalConIva fechaFiscal UMBRAL_347
bajarCierrePendientes bajarCierre347
pareceRepetido guardarPresupuestoAhora dlgBorrarPresu
baldesDe ultimoBalde baldesSinDecidir falsosPendientes nombreRuta TABLAS_COPIA vistaGestion
filaAvisoPuerta puertasDeAviso pideComoQueda EST_FINAL
moldeDePuerta dlgPuerta etiquetasLibres QUE_HACE_FALTA MEDIDAS_PUERTA pideCampo
puertaConHistorial panelPapelera tituloBorrado NOMBRE_TABLA vistaPuertas vistaEquipo esAdmin esGestion dlgPuerta cerrarDlg
bloqueInstrucciones pintarInstrucciones subirInstruccion bloqueInstruccionesParte
pintarInstruccionesParte instruccionesDeAviso esInstruccion esAudio duracionAudio
MAX_INSTRUCCIONES arrancarGrabadora pararGrabadora
presupuestoDesdeAsistencia documentoPresupuesto vistaPresupuestoPublico vistaPublica vistaContratoPublico marcaPartida encajaAsis textoBuscableAsis pintarEditorPresu dlgPresupuesto refrescarImportesPresu dlgEnlacePresu destinatariosPresu enviarPresupuesto enviosDe aperturasDe aperturasEnLinea lineaPieEmpresa bloqueFabricante lineaFirmaEmpresa previaEmpresa datosEmpresa dlgArticulo anadirPiezaKit piezasDeKit existenciasDe articuloConCoste articuloDe filtrarPiezasKit dlgKitDesdeArticulo sumarKitNuevo cerrarDlg
presuSalido pintarPresupuesto pintarFichaPresu botonesTexto dlgPegarTexto
dlgGuardarTexto OPC_DOC_DEF FORMATOS_DOC opcionesDoc guardarOpcionesDoc
dlgDocumentoPresu leerOpcionesDoc marcarPresuEnviado dlgFirmarPresu dlgRechazoPresu
cambiosDePresu cargarCambiosPresu queCambiaEnPresu vistaFichaCliente
enviarPresupuesto PRESU_NO_SALE
lienzoFirma FIRMA
MAX_SELLOS marcaEmpresa hayLogo marcaImagen guardarMarca cabeceraDocumento
CSS_CABECERA panelMarca vistaPreviaCabecera
contactosDe contactoDe contactoPrincipal rotuloContacto enviosDe visitasDe
dlgContacto dlgDetalleLinea importeLinea
adjuntosDe enlaceAdjunto pesoCorto bloqueAdjuntos subirAdjuntos botonesLinea
sitioActual indiceEquipo
TARIFAS_MO TARIFA_POR_CLIENTE_DEF repartoTarifas tarifaMODe nombreTarifaMO
precioHoraDe RUTAS nombreRuta importeRuta costeRuta importePorKm costePorKm
dlgManoObra dlgDesplazamiento panelReparto dlgTarifas CLIENTES
fotoArticulo fichaArticulo proveedorDe proveedoresActivos conjuntoDe lineasConjunto
conjuntosActivos dlgProveedores dlgProveedor dlgConjuntos dlgConjunto pintarConjunto
leerConjunto dlgLineaConjunto guardarConjunto dlgMeterConjunto meterConjunto
subirFotoArticulo dlgArticulo
pideDintel pideMuelle aceptaFichero zonaDeSoltar
CAMPOS_FAMILIA MEDIDAS_PUERTA ELEMENTOS_PUERTA pideCampo seAplica esObligado hayCampo
campoMedida campoElemento bloqueElementos MEDIDA ELEMENTO
SEGURIDAD ELEMENTOS_RENOMBRADOS nombreElemento esDeFicha
componentesDeExpediente viasDeProteccion clavesDeNorma viaCumplida
CLAVE_VIEJA_A_NUEVA claveNueva expSecComponentes exigenciaProteccion
cargarFotosDeElementos marcaModeloFicha guardarCuadroMotor minimoObra
componentesDe componentesMinimos
seValoraEnCero TIPOS_SIN_VALOR dlgConvertirPresupuesto
recomendadoObra jornadasDe horasObra avisoProxima dlgJornada
dlgMaterialJornada GUION_ENTREGA_FABRICA guionEntrega CONFORMIDADES entregasObraDe
puertasDeAviso nPuertasDeAviso puertaPrincipal engancharPuerta soltarPuerta
entregasObraDePuerta puertaDelActa bloquePuertasObra bloqueAltaObra cuerpoAltaObra
fichasIncompletas partesFirmadosDe validarExpediente datosEmpresa TABLAS_COPIA expPon
presuDelAviso presuDeObra avisosDeObra pactadoDe precioHoraCliente deDondeSalePrecioHora matSinPrecioDe visitasConMatSinPrecio dlgMatSinPrecio
exactoEnCatalogo mismoNombreQueElServidor
PARADO esRojo quietoDesde diasQuieto sinFechasDeMovimiento avisoDelPresu
IMPAGO_ROJO impagados porCobrar plazoDe venceProponer dlgFacturar FORMAS_PAGO
GRUPOS grupoDeTab tabDisponible pintarBarras indiceSecciones
rutasValoradas rutaValorada visitasRutaSinValorar dlgTarifas dlgAviso
rutaHabitual deDondeLaRuta clientesSinRuta rutaDelAviso dlgCentro
documentoPropuestaFactura exportarFacturacion bajarFichero
loQueSeQuedoParado vistaGestion
dlgValoracion precioVentaMaterial convertirPresupuesto
dlgEngancharPuerta pideEntrega avisosDe minimoObra
dlgEntregaObra leerEntregaObra guardarEntregaObra documentoEntrega
panelGuionEntrega GRUPOS_ENTREGA tarjetaTrabajo resumenHorasObra guardarCierre esObraLarga dlgObraSinTerminar indiceManual panelIndiceManual
sumaDias iso deIso
vistaManual cargarManual mdAHtml MANUALES
FRASES_DIAG FRASES_TRAB frasesDe meterFrase hhmm
NO_SE_COPIA moldeDePuerta
LECTOR puedeLeerCamara pararLector articuloDeEtiqueta meterMaterialLeido
usarEtiqueta arrancarLector fotogramaEnGrises
soloCodigo codigoBarrasIgual articuloDeBarras usarCodigoBarras dlgPeticionMaterial
subirFotoPeticion peticionesPendientes panelPeticiones cerrarPeticion
resolverPeticionCreando arrancarLectorEan pararLectorEan dlgArticulo
copiarFotoDePeticion abrirLector pararLectorEn pararTodosLosLectores
QUE_HACE_FALTA faltaPorInstalar panelInstalacion vistaGestion
recogerMaterial irAProveedorNuevo dlgProveedor fotoEnEspera pintarFotoArticulo
subirFotoArticulo articuloDe
arrancarLectorAlmacen dlgQueHagoCon comprobarCajaMovimiento fotoArticulo
mandarPeticionMaterial cerrarPeticionCaja
MOTIVOS_BAJA esBaja TIPOS_ALMACEN almacenesOrdenados panelAlmacenes dlgAlmacen
panelBajas subirFotoBaja moverMaterial asegurarFurgoneta furgonetaDe laNave
existenciasDe hayEn dlgMover descontarMaterialDelParte dlgNombreEquipo vistaEquipo
guardarBorradorPuerta aplicarBorradorPuerta CAMPOS_PUERTA dlgPuerta dlgCliente
libroExpediente informeSituacion propuestaActuaciones actaEntrega vidaPuerta
hojaDeCampo libroMantenimiento etiquetaCE documentoDTE documentoCPF hojaParte
hojaContrato hojaImprimible etiquetaTermica expDe puertaDe clienteDe cargar
pintar peligrosDe cerrarDlg
puertaDeEtiqueta arrancarLectorPuerta cerrarLectorPuerta LECTORES
dlgConversacion dlgConversacionPuerta enviarMensaje fijarMensaje traerMensajes
contarMensajes botonConversacion hiloHTML ordenMensajes pintarFijadosFicha filaMensaje
AMBITO_12453 EXP_NORMAS EXP_SIT_AYUDA FUERZA_12453 MATRIZ_NO_APLICA_A libroMantenimiento
CTE_SUA textoFuerzaApertura formaExp NORMA_CTE_SUA
BASE_QR DOMINIO_APP DOMINIO_RESPALDO enlaceContrato
documentoOfertaCliente vistaPresupuestoPublico articuloConCoste precioVentaMaterial
telInternacional pareceMovil enlaceWhatsApp botonWhatsApp presuPorWhatsApp PREFIJO_PAIS
accionesAsis dlgDocumentoPresu vistaContratos dlgEnlacePresu
esKit piezasDeKit piezasDeKitCompletas ventaSumandoPiezas costeSumandoPiezas bloquePiezasKit
marcarArticuloKit anadirPiezaKit cambiarCantidadPieza quitarPiezaKit ponerPrecioKit
pintarKitEnLinea piezasElegidasDelKit textoPiezasKit costeDePiezasElegidas materialesEnPiezas
materialesHastaElFondo kitContiene piezasLibresDe opcionesPiezaKit pintarPiezasKit
descontarMaterialDelParte dlgLineaPresu dlgArticulo existenciasDe
situacionesPara puedeEmitirSalida revisionDe expEnRevision expsEnRevision altaDe
dlgBorrarDelEquipo
dlgPedirRevision dlgExpedienteNuevo dlgEmitirExpediente EXP_REGIMEN NOMBRE_ROL esAdmin
S sb
asignadosDe estaAsignado hayAsignado textoAsignados
cogerParte QUE_HACE_FALTA
cargar POSICIONES sitioActual
filaAvisoPuerta puertasDeAviso
informeDeInspeccion pideGuionRevision tituloPuertasAviso pistaPuertasAviso
pideDiagnostico ASISTENCIAS nPuertasDeAviso tarjetaAviso dlgTarifas esGestion
tiposDeFabricaQueFaltan avisoTiposQueFaltan panelTiposPropios lista
psDelExp marcoDelExp PS_MODOS fechaDeReferenciaPS pideConformidad
TIPOS_INTERVENCION TIPOS_SIN_CUESTIONARIO evaluarIntervencion expSecIntervencion
fechaRegla pideGuionRevision
DE_LA_FICHA loQueDaLaFicha faltaPorTraer meterLoDeLaFicha avisoTraerFicha
expSecObra expSecPuerta expTraerComponentes componentesDe TIPOS_USUARIO MODOS_ACCIONAMIENTO
""".split()

# ---- Agujero tapado el 05-11-2026 ----
# Esta lista es un texto que se parte por espacios, así que una línea que empiece
# por «#» NO es un comentario: cada palabra se convierte en un nombre a exponer.
# Pasó de verdad al retirar ALTA_OBRA_OBLIGA y dejar una nota explicándolo: se
# generó «window.__T.# = #;», el bloque entero dejó de ejecutarse, window.__T se
# quedó sin construir y __T_FALTAN sin existir. Lo peor no fue eso: las suites
# preguntan «window.__T_FALTAN || []», así que la comprobación de que no falta
# ninguna función salía EN VERDE mientras no había ninguna función. Un banco que
# da por bueno lo que no ha podido mirar es peor que no tener banco.
# Desde hoy se comprueba que cada nombre es un identificador de JavaScript, y si
# no lo es, preparar.sh se para y lo dice. Los comentarios van aquí fuera.
import re as _re
_malos = [x for x in NOMBRES if not _re.match(r'^[A-Za-z_$][A-Za-z0-9_$]*$', x)]
if _malos:
    print('ERROR: esto no son nombres de funciones ni de constantes: %s' % ' '.join(_malos))
    print('       Si querías dejar una nota, ponla fuera de la lista NOMBRES.')
    sys.exit(1)

lineas = ['\n/* ===== Inyectado por preparar.sh SOLO en la copia de pruebas ===== */',
          'window.__T = {}; window.__T_FALTAN = [];']
for nombre in NOMBRES:
    lineas.append('try { window.__T.%s = %s; } catch(e){ window.__T_FALTAN.push("%s"); }'
                  % (nombre, nombre, nombre))
GANCHO = '\n'.join(lineas) + '\n'
marca = '\narranque();\n</script>'
if marca not in s:
    print('ERROR: no se ha encontrado el final del módulo para inyectar el gancho.')
    sys.exit(1)
s = s.replace(marca, GANCHO + marca)

io.open(ruta, 'w', encoding='utf-8').write(s)
print('index.html de pruebas preparado: %d bytes' % len(s.encode('utf-8')))
PY

# Los manuales. La aplicación los lee con una ruta relativa a la página, así que
# en el banco tienen que estar al lado de la copia de pruebas del index.html. Se
# enlazan, no se copian: así lo que prueba el banco es el manual de verdad y no
# una copia que se quedaría vieja.
rm -rf "$AQUI/manuales"
if [ -d "../manuales" ]; then
  ln -s "$(cd .. && pwd)/manuales" "$AQUI/manuales"
  echo "manuales enlazados: $(ls ../manuales | tr '\n' ' ')"
else
  echo "AVISO: no hay carpeta ../manuales. La suite de manuales fallará."
fi

# Playwright. Las suites son módulos ES, y ahí no vale NODE_PATH: hace falta un
# node_modules en esta carpeta. Si está instalado globalmente, se enlaza.
tiene_pw() { node --input-type=module -e "await import('playwright')" 2>/dev/null; }
if ! tiene_pw; then
  for G in /opt/npm-tools/node_modules /opt/node22/lib/node_modules "$(npm root -g 2>/dev/null)"; do
    if [ -d "$G/playwright" ] && [ ! -e "$AQUI/node_modules" ]; then
      ln -s "$G" "$AQUI/node_modules"
      echo "node_modules enlazado a $G"
      break
    fi
  done
fi
if ! tiene_pw; then
  echo "AVISO: no se encuentra playwright. Instálalo aquí con:  npm i playwright"
fi

# El servidor que hubiera, fuera. Se mata CUALQUIER servidor del banco, no solo el
# de esta carpeta: si quedó uno de otra copia del banco se queda con el puerto 8899
# y las pruebas acabarían midiendo un index.html que no es el que acabas de preparar.
pkill -f "servidor.py" 2>/dev/null || true
sleep 1
setsid nohup python3 "$AQUI/servidor.py" > "$AQUI/servidor.log" 2>&1 &
sleep 2
if curl -fsS -o /dev/null "http://127.0.0.1:8899/index.html"; then
  # Y se comprueba que quien responde es ESTA copia, no otra que se quedara el puerto
  SERVIDO="$(curl -fsS "http://127.0.0.1:8899/index.html" | wc -c)"
  LOCAL="$(wc -c < "$AQUI/index.html")"
  if [ "$SERVIDO" != "$LOCAL" ]; then
    echo "ERROR: en el puerto 8899 responde otra copia del banco ($SERVIDO bytes"
    echo "       frente a los $LOCAL de esta carpeta). Cierra ese servidor y repite."
    exit 1
  fi
  echo "Servidor en marcha: http://127.0.0.1:8899/index.html"
  echo "Ahora:  ./todas.sh"
else
  echo "ERROR: el servidor no responde. Mira servidor.log"
  exit 1
fi
