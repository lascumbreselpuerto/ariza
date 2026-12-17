/* ================================================================
   presu-duplicado.mjs — que una oferta no se cree dos veces.

   POR QUÉ EXISTE ESTA SUITE.

   DAVID, 17-12-2026: «aún no se pueden borrar las ofertas, además no
   sé por qué pero me parece que al pulsar ver oferta se ha duplicado
   y ahora tengo dos iguales, una como borrador y otra ya enviada. Y
   es un problema de duplicidad y de lío a la hora de trabajar.»

   REPRODUCIDO, y no era cosa de su imaginación. Guardar decide entre
   crear y actualizar mirando si el presupuesto ya tiene id, y ese id
   no se escribía hasta el final de todo, después de tres o cuatro
   viajes al servidor (la fila, las líneas, recargar). Cualquier
   segundo guardado que entrara en ese hueco veía el id vacío y
   CREABA OTRO.

   Y guardar se dispara desde varios sitios: «Ver» guarda antes de
   enseñar el documento, «Enviar» guarda antes de emitir, «Guardar y
   cerrar» guarda. Dos botones seguidos, o el mismo pulsado dos veces
   porque no parecía responder, y salían dos ofertas iguales: una
   borrador y otra emitida. Literalmente lo que le pasó.

   Medido en el banco antes del arreglo:
     dos guardados a la vez        → 2 presupuestos
     guardar y enviar seguidos     → 2 presupuestos (borrador + emitido)

   Lo que fija:
     1. Dos guardados a la vez crean UNO.
     2. Guardar y emitir seguidos dejan UNO, y emitido.
     3. Tres seguidos, también uno.
     4. Que el id se escribe en cuanto vuelve del servidor.
     5. Que el botón de borrar está A LA VISTA, no dentro del
        desplegable: el 16-12 se puso escondido y el 17 David seguía
        diciendo que no se podía borrar.
     6. Que borra de verdad, en cualquier estado.
     7. Que los repetidos que ya están se marcan en la lista.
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
const ctx = await nav.newContext({ viewport:{width:1320,height:1400}, locale:'es-ES',
                                   timezoneId:'Europe/Madrid' });
const pag = await ctx.newPage();
pag.on('pageerror', e => errores.push('JS: '+e.message));
pag.on('console', m => { if (m.type() === 'error') errores.push('consola: '+m.text()); });
await pag.goto(URL_APP);
await pag.waitForTimeout(2200);
const T = (fn, arg) => pag.evaluate(fn, arg);

/* Un presupuesto nuevo sin guardar, con una línea, que es el caso real. */
const nuevo = (titulo) => T(async (t) => {
  const g = window.__T;
  g.cerrarDlg();
  if (g.dlgPresupuestoNuevo) g.dlgPresupuestoNuevo();
  g.S.presu = { id:null, cliente_id: g.S.clientes[0].id, puerta_id:null, aviso_id:null,
    titulo:t, descripcion:'', condiciones:'', notas_internas:'', validez_dias:30,
    descuento:0, tipo_iva:21, estado:'borrador', ver:false,
    lineas:[{ tipo:'material', descripcion:'Motor corredera', nombre:'Motor corredera',
              cantidad:1, precio:500, dto:0, unidad:'ud', importe:500, coste:300 }] };
  g.pintarEditorPresu();
  await new Promise(r => setTimeout(r, 500));
}, titulo);

const cuantos = (t) => T((tt) => (window.__T.S.presupuestos || [])
  .filter(p => p.titulo === tt).length, t);
const estados = (t) => T((tt) => (window.__T.S.presupuestos || [])
  .filter(p => p.titulo === tt).map(p => p.estado).sort().join('+'), t);

/* ================================================================
   1. Dos guardados a la vez
   ================================================================ */
bloque('Pulsar dos veces, o dos botones seguidos');

await nuevo('A dos guardados a la vez');
await T(async () => {
  const g = window.__T;
  await Promise.all([ g.guardarPresupuesto(false), g.guardarPresupuesto(false) ]);
  await new Promise(r => setTimeout(r, 700));
});
const a = await cuantos('A dos guardados a la vez');
paso('DOS GUARDADOS A LA VEZ CREAN UNO, no dos', a === 1, a + ' presupuesto(s)');

await nuevo('B guardar y enviar seguidos');
await T(async () => {
  const g = window.__T;
  /* Lo que hizo David: pulsar «Ver» (que guarda) y a continuación «Enviar»
     (que guarda y emite) sin esperar a que el primero terminase. */
  await Promise.all([ g.guardarPresupuesto(false), g.guardarPresupuesto(true) ]);
  await new Promise(r => setTimeout(r, 700));
});
const b = await cuantos('B guardar y enviar seguidos');
const be = await estados('B guardar y enviar seguidos');
paso('GUARDAR Y ENVIAR SEGUIDOS DEJAN UNO, no un borrador y una enviada',
  b === 1, b + ' presupuesto(s): ' + be);
paso('y el que queda está emitido, que es lo que se pidió', be === 'emitido', be);

await nuevo('C tres seguidos');
await T(async () => {
  const g = window.__T;
  await Promise.all([ g.guardarPresupuesto(false), g.guardarPresupuesto(false),
                      g.guardarPresupuesto(false) ]);
  await new Promise(r => setTimeout(r, 900));
});
const c = await cuantos('C tres seguidos');
paso('y tres seguidos, también uno', c === 1, c + ' presupuesto(s)');

const idPronto = await T(async () => {
  const g = window.__T;
  g.cerrarDlg();
  if (g.dlgPresupuestoNuevo) g.dlgPresupuestoNuevo();
  g.S.presu = { id:null, cliente_id: g.S.clientes[0].id, puerta_id:null, aviso_id:null,
    titulo:'D el id llega pronto', descripcion:'', condiciones:'', notas_internas:'',
    validez_dias:30, descuento:0, tipo_iva:21, estado:'borrador', ver:false,
    lineas:[{ tipo:'material', descripcion:'Cuadro', nombre:'Cuadro', cantidad:1,
              precio:200, dto:0, unidad:'ud', importe:200, coste:120 }] };
  g.pintarEditorPresu();
  await new Promise(r => setTimeout(r, 400));
  const d = g.S.presu;
  await g.guardarPresupuesto(false);
  return !!d.id;
});
paso('EL NÚMERO SE ESCRIBE EN EL PRESUPUESTO QUE SE ESTABA EDITANDO', idPronto);

/* ================================================================
   2. El botón de borrar, a la vista
   ================================================================ */
bloque('Borrar una oferta equivocada');

const laFicha = await T(async () => {
  const g = window.__T;
  g.cerrarDlg();
  await new Promise(r => setTimeout(r, 300));
  const p = (g.S.presupuestos || []).find(x => x.titulo === 'B guardar y enviar seguidos');
  g.S.presu = null;
  g.dlgPresupuesto(p.id);
  await new Promise(r => setTimeout(r, 800));
  const f = document.getElementById('dlg-form') || document;
  const b = f.querySelector('[data-act="pz-borrar"]');
  /* A la vista significa: fuera del desplegable «Más cosas que hacer». */
  const dentroDelDesplegable = !!(b && b.closest('details'));
  return { hay: !!b, id: p.id, dentroDelDesplegable,
           texto: b ? b.textContent : '' };
});
paso('HAY BOTÓN DE BORRAR en la ficha de la oferta', laFicha.hay);
paso('Y ESTÁ A LA VISTA, no escondido en «Más cosas que hacer»',
  !laFicha.dentroDelDesplegable,
  laFicha.dentroDelDesplegable ? 'sigue dentro del desplegable' : 'fuera');
paso('y dice «Borrar»', /Borrar/.test(laFicha.texto), laFicha.texto);

const avisa = await T(async () => {
  const g = window.__T;
  g.dlgBorrarPresu(g.S.presupuestos.find(x => x.titulo === 'B guardar y enviar seguidos').id);
  await new Promise(r => setTimeout(r, 600));
  const f = document.getElementById('dlg-form') || document;
  return { texto: f.innerText || '',
           boton: !!f.querySelector('[data-act="pz-borrar-ya"]') };
});
paso('antes de borrar se dice lo que se pierde',
  /no se puede deshacer|no tiene vuelta|se pierde/i.test(avisa.texto));
paso('y hay que confirmarlo', avisa.boton);

const borrado = await T(async () => {
  const g = window.__T;
  const antes = (g.S.presupuestos || []).length;
  const b = document.querySelector('[data-act="pz-borrar-ya"]');
  b.click(); await new Promise(r => setTimeout(r, 400));
  b.click(); /* el segundo clic: «armar» pide confirmar dos veces */
  await new Promise(r => setTimeout(r, 1500));
  return { antes, ahora: (g.S.presupuestos || []).length,
           queda: (g.S.presupuestos || []).some(x => x.titulo === 'B guardar y enviar seguidos') };
});
paso('BORRA DE VERDAD, y era una emitida',
  borrado.ahora === borrado.antes - 1 && !borrado.queda,
  borrado.antes + ' → ' + borrado.ahora);

/* ================================================================
   3. Los repetidos que ya están
   ================================================================ */
bloque('Encontrar los repetidos que ya hay');

const marcas = await T(async () => {
  const g = window.__T;
  g.cerrarDlg();
  const cli = g.S.clientes[0].id, otro = (g.S.clientes[1] || g.S.clientes[0]).id;
  g.S.presupuestos = [
    { id:'r1', cliente_id:cli, titulo:'Puerta nave 3', estado:'enviado', total:1000 },
    { id:'r2', cliente_id:cli, titulo:'Puerta nave 3', estado:'borrador', total:1000 },
    { id:'r3', cliente_id:cli, titulo:'Puerta nave 3 (copia)', estado:'borrador', total:1000 },
    { id:'r4', cliente_id:otro, titulo:'Puerta nave 3', estado:'borrador', total:1000 },
    { id:'r5', cliente_id:cli, titulo:'Barrera aparcamiento', estado:'borrador', total:500 },
    { id:'r6', cliente_id:cli, titulo:'Seccional taller', estado:'rechazado', total:800 },
    { id:'r7', cliente_id:cli, titulo:'Seccional taller', estado:'borrador', total:900 },
  ];
  const r = {};
  g.S.presupuestos.forEach(p => { r[p.id] = g.pareceRepetido(p); });
  return r;
});
paso('EL BORRADOR REPETIDO SE MARCA', marcas.r2 === true);
paso('y el que ya salió a cliente NO se marca: ese es el bueno', marcas.r1 === false);
paso('la copia con «(copia)» detrás también se caza', marcas.r3 === true);
paso('pero no uno del mismo título de OTRO cliente', marcas.r4 === false);
paso('ni uno que no se repite', marcas.r5 === false);
paso('Y UN RECHAZADO NO HACE REPETIDO A SU SUSTITUTO: eso es a propósito',
  marcas.r7 === false, 'r7='+marcas.r7);

const enLaLista = await T(async () => {
  const g = window.__T;
  g.S.tab = 'presupuestos'; g.S.tabElegida = true; g.S.presuFiltro = '';
  g.pintar();
  await new Promise(r => setTimeout(r, 600));
  const v = document.getElementById('vista');
  return { marcas: (v ? v.innerHTML : '').split('¿repetido?').length - 1,
           texto: v ? v.innerText : '' };
});
paso('y sale en la lista, que es donde se mira', enLaLista.marcas === 2,
  enLaLista.marcas + ' marcados');

console.log('\n'+ok+' bien, '+mal+' mal.');
const graves = errores.filter(x => !/fonts\.googleapis|ERR_TUNNEL|ERR_NAME|net::ERR|provocado por la prueba/.test(x));
if (graves.length) console.log('Errores de JavaScript:\n'+graves.join('\n'));
else console.log('Sin errores de JavaScript.');
await nav.close();
process.exit(mal || graves.length ? 1 : 0);
