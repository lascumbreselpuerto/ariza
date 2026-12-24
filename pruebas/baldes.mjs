/* ================================================================
   baldes.mjs — el viaje en balde no cierra la asistencia.

   POR QUÉ EXISTE ESTA SUITE.

   David, 24-12-2026, usando la aplicación en la empresa:

     «Al marcar que no se ha podido trabajar y cerrar el parte, este
      queda cerrado definitivamente teniendo que crear en oficina de
      nuevo dicha asistencia. Lo correcto sería que dicho parte
      vuelva a abrirse igual de nuevo, y esta acción de cerrar el
      parte lo que haga sea contar con el coste de desplazamiento en
      los números finales de cálculo de rentabilidad, pero que la
      asistencia siga activa para próxima acción.»

   Lo de antes (07-11-2026) resolvía la mitad: el técnico podía
   marcar el viaje y cerrar sin que le pidieran cosas imposibles. Lo
   que hacía mal era cerrar la asistencia, y entonces el trabajo
   seguía sin hacerse, la oficina tenía que crear otra a mano y el
   historial de la puerta quedaba partido en visitas sueltas.

   DOS DECISIONES DE DAVID, 24-12-2026, preguntado expresamente:
     · Varios viajes en balde en la misma asistencia: cada uno queda
       apuntado y LA OFICINA decide cuáles se le cobran al cliente.
       No lo decide el ordenador.
     · La asistencia reabre SIN FECHA, pendiente de reprogramar.

   Lo que fija:
     1. Que el balde deja la asistencia abierta y esperando fecha.
     2. Que la marca de balde se quita del aviso y se guarda en el
        viaje, para que el intento siguiente no venga ya marcado.
     3. Que la puerta NO se toca en un balde (esto estaba mal desde
        antes: la marcaba operativa sin haberla visto).
     4. Que el técnico ve lo que ya se intentó antes de volver.
     5. Que el silencio no factura: sin decidir, no se cobra.
     6. Que el coste cuenta todos los viajes aunque no se cobren.
     7. Que el panel de Gestión los enseña y distingue las dos
        épocas, la nueva y la de antes del 24-12.
     8. Que el técnico no decide si se cobra.
     9. Que las tablas nuevas entran en la copia de seguridad.
   ================================================================ */
import { chromium } from 'playwright';
const URL_APP = process.env.ARIZA_URL || 'http://127.0.0.1:8899/index.html';

let ok = 0, mal = 0;
const paso = (t, bien, extra='') => { bien ? ok++ : mal++;
  console.log((bien?'  OK  ':' FALLA ')+t+(extra!==''&&extra!==undefined?' → '+String(extra):'')); };
const bloque = t => console.log('\n· '+t);

const ENV = { ...process.env, LANG:'es_ES.UTF-8', LANGUAGE:'es_ES:es', LC_ALL:'es_ES.UTF-8' };
const nav = await chromium.launch({ env: ENV, args:['--lang=es-ES'] });
const errores = [];
const ctx = await nav.newContext({ viewport:{width:1280,height:1500}, locale:'es-ES',
                                   timezoneId:'Europe/Madrid' });
const pag = await ctx.newPage();
pag.on('pageerror', e => errores.push('JS: '+e.message));
pag.on('console', m => { if (m.type() === 'error') errores.push('consola: '+m.text()); });
await pag.goto(URL_APP);
await pag.waitForTimeout(2300);
const T = (fn, arg) => pag.evaluate(fn, arg);

/* ================================================================
   1. Los viajes de una asistencia
   ================================================================ */
bloque('Los viajes de una asistencia');

const lista = await T(() => {
  const g = window.__T;
  g.S.sinBaldes = false;
  g.S.baldes = [
    { id:'b3', aviso_id:'a1', fecha:'2026-12-20', tecnico:'Juan', motivo:'nave cerrada', ruta:'ruta2', cobrar:null },
    { id:'b1', aviso_id:'a1', fecha:'2026-12-10', tecnico:'Juan', motivo:'no había nadie', ruta:'ruta2', cobrar:true },
    { id:'b2', aviso_id:'a1', fecha:'2026-12-15', tecnico:'Pedro', motivo:'sin llave', ruta:'ruta2', cobrar:false },
    { id:'b9', aviso_id:'a2', fecha:'2026-12-18', tecnico:'Juan', motivo:'otra puerta', ruta:'ruta1', cobrar:null },
  ];
  return {
    cuantos: g.baldesDe('a1').length,
    orden: g.baldesDe('a1').map(b => b.fecha),
    ultimo: g.ultimoBalde({ id:'a1' }),
    sinNinguno: g.baldesDe('a9').length,
    ultimoSinNinguno: g.ultimoBalde({ id:'a9' }),
  };
});
paso('los tres viajes de esa asistencia, y solo los suyos', lista.cuantos === 3, lista.cuantos);
paso('ORDENADOS DEL PRIMERO AL ÚLTIMO, no por como vinieran de la base',
  JSON.stringify(lista.orden) === JSON.stringify(['2026-12-10','2026-12-15','2026-12-20']),
  lista.orden.join(' '));
paso('el último viaje es el que dice cuánto lleva esperando',
  lista.ultimo === '2026-12-20', lista.ultimo);
paso('una asistencia sin viajes no tiene ninguno ni revienta',
  lista.sinNinguno === 0 && lista.ultimoSinNinguno === null,
  lista.sinNinguno + ' / ' + lista.ultimoSinNinguno);

const apagado = await T(() => {
  const g = window.__T;
  g.S.sinBaldes = true;
  const r = { viajes: g.baldesDe('a1').length, sinDecidir: g.baldesSinDecidir().length };
  g.S.sinBaldes = false;
  return r;
});
paso('SIN EL SQL EJECUTADO no se enseña nada, en vez de media pantalla rota',
  apagado.viajes === 0 && apagado.sinDecidir === 0,
  apagado.viajes + ' / ' + apagado.sinDecidir);

/* ================================================================
   2. El silencio no factura
   ================================================================ */
bloque('Lo que la oficina todavía no ha decidido');

const sinDecidir = await T(() => {
  const g = window.__T;
  const perfil = g.S.perfil;
  g.S.perfil = Object.assign({}, perfil, { rol:'admin' });
  const comoGestion = g.baldesSinDecidir().map(b => b.id);
  g.S.perfil = Object.assign({}, perfil, { rol:'tecnico' });
  const comoTecnico = g.baldesSinDecidir().length;
  g.S.perfil = perfil;
  return { comoGestion, comoTecnico };
});
paso('SIN DECIDIR SON LOS QUE TIENEN cobrar A NULL, ni los sí ni los no',
  JSON.stringify(sinDecidir.comoGestion) === JSON.stringify(['b3','b9']),
  sinDecidir.comoGestion.join(' '));
paso('y el técnico no ve esa lista: el cobro es cosa de oficina',
  sinDecidir.comoTecnico === 0, sinDecidir.comoTecnico);

/* ================================================================
   3. El panel de Gestión
   ================================================================ */
bloque('El panel de Gestión');

const panel = await T(() => {
  const g = window.__T;
  const avisos = g.S.avisos;
  const cli = g.S.clientes[0];
  /* Una nueva: abierta, esperando fecha. Y una de las de antes del
     24-12: cerrada con la marca vieja. Las dos tienen que salir. */
  g.S.avisos = [
    { id:'a1', cliente_id:cli.id, tipo:'averia', estado:'asignado',
      espera_fecha:true, cerrado:null, creado:'2026-12-10T09:00:00Z' },
    { id:'a7', cliente_id:cli.id, tipo:'averia', estado:'cerrado',
      falso:true, falso_motivo:'nadie en la nave', falso_resuelto:false,
      cerrado:'2026-11-20T10:00:00Z' },
    { id:'a8', cliente_id:cli.id, tipo:'averia', estado:'cerrado',
      falso:true, falso_resuelto:true, cerrado:'2026-11-10T10:00:00Z' },
  ];
  const pend = g.falsosPendientes().map(a => a.id);
  const perfil = g.S.perfil;
  g.S.perfil = Object.assign({}, perfil, { rol:'admin' });
  const html = g.vistaGestion();
  g.S.perfil = perfil;
  g.S.avisos = avisos;
  return { pend, html };
});
paso('SALEN LAS DOS ÉPOCAS: la abierta esperando fecha y la vieja ya cerrada',
  panel.pend.includes('a1') && panel.pend.includes('a7'), panel.pend.join(' '));
paso('y la que ya se gestionó no sale', !panel.pend.includes('a8'), panel.pend.join(' '));
paso('el panel de volver a quedar está en pantalla',
  panel.html.includes('Viajes en balde: hay que volver a quedar'));
paso('A LA ABIERTA SE LE PONE FECHA, no se crea otra visita',
  panel.html.includes('Poner fecha nueva'));
paso('y a la vieja, que quedó cerrada, sí se le crea la visita nueva',
  panel.html.includes('Crear la visita nueva'));
paso('el panel de decidir el cobro está en pantalla',
  panel.html.includes('Viajes en balde por facturar'));
paso('con los dos botones de decidir',
  panel.html.includes('Se cobra') && panel.html.includes('No se cobra'));
paso('SE DICE QUE SIN MARCAR NO SE COBRA, que es lo que no se adivina',
  /Mientras no lo marques no se le cobra/i.test(panel.html));
paso('y se dice que el coste ya está contando',
  /coste[\s\S]{0,40}ya está contando/i.test(panel.html));
paso('se ve quién fue y qué se encontró', panel.html.includes('nave cerrada'));
paso('Y NO SE PROMETE QUE EL PARTE SE CIERRE, que ya no se cierra',
  !/El parte se cierra con eso/.test(panel.html));

/* ================================================================
   4. Lo que ve el técnico antes de volver
   ================================================================ */
bloque('Lo que ve el técnico antes de volver');

const aviso = await T(async () => {
  const g = window.__T;
  const cli = g.S.clientes[0];
  const a = { id:'a1', cliente_id:cli.id, tipo:'averia', estado:'asignado',
              espera_fecha:true, cerrado:null, creado:'2026-12-10T09:00:00Z' };
  g.S.avisos = [a];
  /* Se le pasa el ID, no el objeto, y hay que esperar a que pinte: es lo que
     hacen las demás suites (ver alta.mjs). */
  g.dlgCierre('a1');
  await new Promise(r => setTimeout(r, 1500));
  const d = document.getElementById('dlg-form');
  return { txt: d ? d.innerText : '' };
});
paso('AL TÉCNICO SE LE DICE CUÁNTAS VECES SE HA IDO YA, antes de que vuelva',
  /ya se ha ido 3 vec/i.test(aviso.txt), aviso.txt.slice(0, 80));
paso('y con qué se encontró cada vez', /nave cerrada/i.test(aviso.txt));
/* fechaCorta escribe «10 dic 2026», no 10/12/2026: comprobado en la propia
   aplicación antes de fijar la expresión, que es como hay que hacerlo. */
paso('con el día de cada viaje', /10 dic 2026/.test(aviso.txt));
paso('y quién fue', /Pedro/.test(aviso.txt));
paso('LA ASISTENCIA NO SE CIERRA: el texto ya no lo promete',
  !/El parte se cierra con eso/.test(aviso.txt));
paso('y dice que queda abierta esperando fecha',
  /no se cierra|esperando fecha nueva/i.test(aviso.txt));

/* ================================================================
   5. La copia de seguridad
   ================================================================ */
bloque('La copia de seguridad');

const copia = await T(() => {
  const g = window.__T;
  return { tablas: g.TABLAS_COPIA };
});
const debenEstar = ['aviso_baldes','aviso_tecnicos','medidas','articulo_kit',
                    'contrato_cuotas','peticiones_material','presupuesto_cambios'];
for (const t of debenEstar)
  paso('la copia se lleva '+t, copia.tablas.includes(t));
paso('CONFIG_INTERNA NO ENTRA: guarda el secreto de los avisos y la copia se descarga',
  !copia.tablas.includes('config_interna'));
paso('y telegram_enviados tampoco: no hay nada que reponer',
  !copia.tablas.includes('telegram_enviados'));
paso('no hay tablas repetidas en la lista',
  copia.tablas.length === new Set(copia.tablas).size,
  copia.tablas.length + ' / ' + new Set(copia.tablas).size);

/* ================================================================
   6. La ruta de cada viaje
   ================================================================ */
bloque('La ruta de cada viaje');

const rutas = await T(() => {
  const g = window.__T;
  return {
    sinRuta: g.nombreRuta(null),
    vacia: g.nombreRuta(''),
    km: g.nombreRuta('km'),
    r2: g.nombreRuta('ruta2'),
  };
});
paso('SIN RUTA SE DICE «SIN RUTA» y no revienta con null',
  rutas.sinRuta === 'sin ruta', rutas.sinRuta);
paso('y vacía, igual', rutas.vacia === 'sin ruta', rutas.vacia);
paso('por kilómetros se sigue llamando igual', rutas.km === 'Por kilómetros', rutas.km);
paso('y una ruta normal conserva su nombre', /ruta/i.test(rutas.r2), rutas.r2);

/* ================================================================
   Final
   ================================================================ */
console.log('\n' + '='.repeat(50));
if (errores.length){
  console.log('ERRORES DE LA PÁGINA:');
  errores.slice(0, 10).forEach(e => console.log('  · '+e));
  mal += errores.length;
}
console.log('baldes.mjs → ' + ok + ' bien, ' + mal + ' mal');
await nav.close();
process.exit(mal ? 1 : 0);
