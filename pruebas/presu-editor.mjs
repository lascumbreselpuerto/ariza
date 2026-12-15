/* ================================================================
   presu-editor.mjs — trabajar en un presupuesto sin pelearse con él.

   POR QUÉ EXISTE ESTA SUITE.

   DAVID, 16-12-2026, tres cosas de golpe:

     «Si estoy haciendo un presupuesto, no puedo salir simplemente de
      él para seguir luego, le doy a guardar, se guarda para seguir
      luego pero no sale de la pantalla, tengo que ver documento para
      poder salir y es un engorro.»

     «Si modifico una cantidad en unidades, precio o descuento, hasta
      que no se actualiza la pantalla no me cambia los importes.»

     «Si hago un presupuesto y me he equivocado o lo he duplicado sin
      querer, este no lo puedo eliminar completamente.»

   Las tres eran ciertas y las tres son de uso diario, que es lo que
   más cansa: no rompen nada, pero estorban cada vez.

   Lo de los importes es el que más podía morder: la oferta se monta
   delante del cliente mirando el total, y un total que no se ha
   enterado del cambio no es un número que falta, es un número que
   parece bueno.

   Lo que fija:
     1. Que «Guardar y cerrar» guarda Y cierra.
     2. Que si el guardado falla, NO se cierra: cerrar sin guardar es
        perder el trabajo sin avisar.
     3. Que «Guardar» a secas sigue dejando dentro, escribiendo.
     4. Que al teclear cantidad, precio o descuento cambian el importe
        de la línea y todos los totales.
     5. Que al hacerlo NO se pierde el cursor: ese fue el motivo de que
        no se recalculara en vivo desde el principio.
     6. Que un presupuesto se puede borrar en cualquier estado.
     7. Que antes de borrarlo se dice lo que se pierde.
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
const esperar = (ms) => pag.waitForTimeout(ms);
const T = (fn, arg) => pag.evaluate(fn, arg);

/* Abre un presupuesto nuevo con una línea de material, que es el caso de uso. */
const abrirEditorConLinea = () => T(async () => {
  const g = window.__T, S = g.S;
  g.dlgPresupuestoNuevo ? g.dlgPresupuestoNuevo() : null;
  S.presu = { id:null, cliente_id: S.clientes[0].id, puerta_id:null, aviso_id:null,
    titulo:'Cambio de banda y revisión', descripcion:'', condiciones:'',
    notas_internas:'', validez_dias:30, descuento:0, tipo_iva:21,
    estado:'borrador', ver:false,
    lineas:[ { tipo:'material', descripcion:'Banda de seguridad', nombre:'Banda de seguridad',
               cantidad:2, unidad:'ud', precio:60, importe:120, coste:40, dto:0 } ] };
  g.pintarEditorPresu();
  await new Promise(r => setTimeout(r, 400));
  return !!document.querySelector('.pz-l-cant');
});

/* ================================================================
   1. Guardar y cerrar
   ================================================================ */
bloque('Guardar y cerrar');

paso('el editor se abre con su línea', await abrirEditorConLinea());

const botones = await T(() => ({
  guardar: !!document.querySelector('[data-act="pz-guardar"]'),
  guardarCerrar: !!document.querySelector('[data-act="pz-guardar-cerrar"]'),
  enviar: !!document.querySelector('[data-act="pz-enviar-ya"]'),
}));
paso('ESTÁ EL BOTÓN DE GUARDAR Y CERRAR', botones.guardarCerrar);
paso('y sigue estando el de guardar a secas', botones.guardar);
paso('y el de enviar', botones.enviar);

/* Guardar a secas: tiene que DEJARTE DENTRO, que es para lo que está. */
await pag.click('[data-act="pz-guardar"]');
await esperar(900);
const trasGuardar = await T(() => ({
  sigueAbierto: !!document.querySelector('.pz-l-cant'),
  tieneId: !!(window.__T.S.presu && window.__T.S.presu.id),
}));
paso('«Guardar» guarda de verdad', trasGuardar.tieneId);
paso('y TE DEJA DENTRO, escribiendo', trasGuardar.sigueAbierto);

/* Guardar y cerrar: guarda y sale. */
await pag.click('[data-act="pz-guardar-cerrar"]');
await esperar(1200);
/* Se mira si el DIÁLOGO está abierto, no si su HTML existe: al cerrar un
   <dialog> el contenido sigue en la página, solo que oculto. La primera versión
   de esta prueba miraba el HTML y daba por fallo un acierto. (16-12-2026) */
const trasCerrar = await T(() => ({
  editorFuera: !(document.getElementById('dlg') || {}).open,
  presuSoltado: window.__T.S.presu === null,
  enLaLista: (window.__T.S.presupuestos || []).some(p => p.titulo === 'Cambio de banda y revisión'),
}));
paso('«Guardar y cerrar» CIERRA LA PANTALLA', trasCerrar.editorFuera);
paso('y lo deja guardado en la lista', trasCerrar.enLaLista);
paso('y suelta el presupuesto que tenía a medias', trasCerrar.presuSoltado);

/* Y si el guardado NO puede hacerse, no se cierra: sin cliente no se guarda. */
bloque('Si no se puede guardar, no se cierra');
await T(async () => {
  const g = window.__T, S = g.S;
  S.presu = { id:null, cliente_id:null, puerta_id:null, aviso_id:null,
    titulo:'Sin cliente', descripcion:'', condiciones:'', notas_internas:'',
    validez_dias:30, descuento:0, tipo_iva:21, estado:'borrador', ver:false, lineas:[] };
  g.pintarEditorPresu();
  await new Promise(r => setTimeout(r, 400));
});
await pag.click('[data-act="pz-guardar-cerrar"]');
await esperar(900);
const falloGuardado = await T(() => ({
  sigueAbierto: !!(document.getElementById('dlg') || {}).open
                && !!document.querySelector('[data-act="pz-guardar-cerrar"]'),
  /* El aviso lo escribe setErr() en el .err del formulario del diálogo, que no
     es el único .err de la página. */
  error: (document.querySelector('#dlg .err') || document.querySelector('.err') || {}).textContent || '',
}));
paso('SIN CLIENTE NO SE CIERRA, que sería perder lo escrito',
  falloGuardado.sigueAbierto);
paso('y dice por qué', /cliente/i.test(falloGuardado.error),
  falloGuardado.error.slice(0, 60));

/* ================================================================
   2. Los importes, al teclear
   ================================================================ */
bloque('Los importes mientras se escribe');

await abrirEditorConLinea();
const antes = await T(() => ({
  linea: (document.querySelector('.pz-l-imp') || {}).textContent || '',
  total: (document.getElementById('pz-t-total') || {}).textContent || '',
  base: (document.getElementById('pz-t-base') || {}).textContent || '',
}));
paso('de salida, 2 x 60 = 120', /120/.test(antes.linea), antes.linea);
paso('y el total con IVA, 145,20', /145,20/.test(antes.total), antes.total);

/* Se cambia la CANTIDAD y se mira el importe SIN tocar nada más. */
await pag.fill('.pz-l-cant', '6');
await esperar(350);
const traCant = await T(() => ({
  linea: (document.querySelector('.pz-l-imp') || {}).textContent || '',
  base: (document.getElementById('pz-t-base') || {}).textContent || '',
  total: (document.getElementById('pz-t-total') || {}).textContent || '',
}));
paso('AL PONER 6 UNIDADES, LA LÍNEA PASA A 360 SOLA', /360/.test(traCant.linea), traCant.linea);
paso('y la base también', /360/.test(traCant.base), traCant.base);
paso('y el total con su IVA, 435,60', /435,60/.test(traCant.total), traCant.total);

/* El PRECIO. */
await pag.fill('.pz-l-prec', '100');
await esperar(350);
const traPrec = await T(() => (document.querySelector('.pz-l-imp') || {}).textContent || '');
paso('al cambiar el precio a 100, la línea pasa a 600', /600/.test(traPrec), traPrec);

/* El DESCUENTO de la línea. */
await pag.fill('.pz-l-dto', '10');
await esperar(350);
const traDto = await T(() => (document.querySelector('.pz-l-imp') || {}).textContent || '');
paso('y con un 10 % de descuento, 540', /540/.test(traDto), traDto);

/* El descuento del total y el IVA. */
await pag.fill('#pz-descuento', '40');
await esperar(350);
const traDtoTotal = await T(() => ({
  dto: (document.getElementById('pz-t-dto') || {}).textContent || '',
  base: (document.getElementById('pz-t-base') || {}).textContent || '',
  filaVisible: !(document.getElementById('pz-t-dto-fila') || {}).hidden,
}));
paso('el descuento del total se descuenta: 540 - 40 = 500',
  /500/.test(traDtoTotal.base), traDtoTotal.base);
paso('y su fila aparece', traDtoTotal.filaVisible, traDtoTotal.dto);

await pag.fill('#pz-iva', '10');
await esperar(350);
const traIva = await T(() => ({
  pct: (document.getElementById('pz-t-ivapct') || {}).textContent || '',
  total: (document.getElementById('pz-t-total') || {}).textContent || '',
}));
paso('y al bajar el IVA al 10 %, el total es 550',
  /550/.test(traIva.total), traIva.total);
paso('y el rótulo dice 10 %', traIva.pct === '10', traIva.pct);

/* LO MÁS IMPORTANTE: que no se pierda el cursor. Esto es lo que impedía
   recalcular en vivo, y si se rompe, escribir «125» acaba en «521». */
bloque('Escribir sin pelearse con el cursor');

const tecleado = await T(async () => {
  const campo = document.querySelector('.pz-l-cant');
  campo.focus(); campo.value = '';
  /* Se teclea cifra a cifra, como una persona, disparando el mismo evento que
     dispara el navegador. */
  for (const c of '125'){
    campo.value += c;
    campo.dispatchEvent(new Event('input', { bubbles:true }));
    await new Promise(r => setTimeout(r, 60));
  }
  const vivo = document.activeElement;
  return { valor: campo.value,
           sigueEnfocado: vivo === campo || (vivo && vivo.classList.contains('pz-l-cant')),
           importe: (document.querySelector('.pz-l-imp') || {}).textContent || '' };
});
paso('TECLEANDO «125» QUEDA «125», sin cifras bailadas',
  tecleado.valor === '125', tecleado.valor);
paso('y el campo no pierde el foco a media cifra', tecleado.sigueEnfocado);
paso('y el importe se ha ido actualizando', /11\.250|11250/.test(tecleado.importe),
  tecleado.importe);

/* ================================================================
   3. Borrar uno equivocado
   ================================================================ */
bloque('Borrar un presupuesto equivocado');

const puesto = await T(async () => {
  const g = window.__T, S = g.S;
  /* Uno EMITIDO, con número y token: el caso que antes no se podía borrar. */
  const p = { id:'pz-borrame', cliente_id: S.clientes[0].id, referencia:'PR-9001',
    titulo:'Duplicado sin querer', estado:'emitido', fecha:'2026-12-16',
    base:500, iva:105, total:605, tipo_iva:21, descuento:0, coste:300,
    materiales:500, mano_obra:0, desplazamiento:0, token:'BORRAME1', validez_dias:30,
    creado:new Date().toISOString() };
  await g.sb.from('presupuestos').insert(p);
  await g.cargar();
  return (S.presupuestos || []).some(x => x.id === 'pz-borrame');
});
paso('hay un presupuesto emitido con el que probar', puesto);

const fichaBorrar = await T(async () => {
  const g = window.__T;
  g.dlgPresupuesto('pz-borrame');
  await new Promise(r => setTimeout(r, 600));
  return { hayBoton: !!document.querySelector('[data-act="pz-borrar"]'),
           texto: (document.getElementById('dlg') || document.body).innerText };
});
paso('EL BOTÓN DE BORRAR SALE AUNQUE ESTÉ EMITIDO', fichaBorrar.hayBoton);

const avisoBorrar = await T(async () => {
  const b = document.querySelector('[data-act="pz-borrar"]');
  if (b) b.click();
  await new Promise(r => setTimeout(r, 600));
  const d = document.getElementById('dlg') || document.body;
  return { texto: d.innerText, hayConfirmar: !!document.querySelector('[data-act="pz-borrar-ya"]') };
});
paso('y antes de borrar sale un aviso de lo que se pierde',
  /Borrar el presupuesto PR-9001/.test(avisoBorrar.texto),
  avisoBorrar.texto.slice(0, 60).replace(/\n/g, ' '));
paso('que avisa de que el número deja un hueco en la serie',
  /PR-9001<\/b>|no se reutiliza/.test(avisoBorrar.texto) || /hueco en la/.test(avisoBorrar.texto));
paso('y dice que no se puede deshacer', /no se puede deshacer/.test(avisoBorrar.texto));
paso('con su botón de confirmar', avisoBorrar.hayConfirmar);

/* Dos pulsaciones: la primera arma el botón, la segunda borra. */
const borrado = await T(async () => {
  const b = document.querySelector('[data-act="pz-borrar-ya"]');
  b.click();
  await new Promise(r => setTimeout(r, 300));
  const armado = b.textContent;
  b.click();
  await new Promise(r => setTimeout(r, 1200));
  return { armado, queda: (window.__T.S.presupuestos || []).some(x => x.id === 'pz-borrame') };
});
paso('la primera pulsación pide confirmación, no borra',
  /Sí, borrarlo/.test(borrado.armado), borrado.armado);
paso('Y LA SEGUNDA LO BORRA DE VERDAD', !borrado.queda);

console.log('\n'+ok+' bien, '+mal+' mal.');
const graves = errores.filter(x => !/fonts\.googleapis|ERR_TUNNEL|ERR_NAME|net::ERR|provocado por la prueba/.test(x));
if (graves.length) console.log('Errores de JavaScript:\n'+graves.join('\n'));
else console.log('Sin errores de JavaScript.');
await nav.close();
process.exit(mal || graves.length ? 1 : 0);
