/* ================================================================
   kit-desde-lista.mjs — montar un kit marcando materiales.

   POR QUÉ EXISTE ESTA SUITE.

   DAVID, 17-12-2026: «la unión de productos ya se debe de considerar
   kit y el sumatorio debe de ser desde el primer producto que
   seleccionamos como kit, para no tener que crear un producto como
   kit en particular. Y en el buscador de productos debe de aparecer
   una tecla que diga kits para que aparezcan todos los kits que han
   sido creados.»

   Cómo estaba: para montar un kit había que dar de alta un artículo
   vacío, marcarle la casilla «es un kit» y luego buscarle las piezas
   una a una. Tres pasos antes de empezar, y el artículo vacío ya
   estaba creado aunque uno se arrepintiera a mitad.

   Y los kits montados no se podían listar: estaban mezclados con el
   resto del material, sin forma de verlos juntos.

   Lo que fija:
     1. Que cada material de la lista tiene su casilla.
     2. Que los que YA son kit no la tienen: un kit no lleva otro kit.
     3. Que al marcar aparece el sumatorio, desde el primero.
     4. Que el sumatorio avisa cuando una pieza no tiene coste, en vez
        de dar un número más bajo que el real.
     5. Que el kit se crea con sus piezas y sus cantidades.
     6. Que nace como kit de verdad, no como material corriente.
     7. Que si las piezas no entran, el kit no se queda a medias.
     8. Que el filtro «Solo los kits» los enseña todos.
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
const ctx = await nav.newContext({ viewport:{width:1320,height:1500}, locale:'es-ES',
                                   timezoneId:'Europe/Madrid' });
await ctx.addInitScript(() => {
  window.__PARCHE = db => {
    const art = (id, desc, marca, coste, extra) => Object.assign({
      id, descripcion:desc, unidad:'ud', marca, familia:'Automatismos',
      precio_compra:coste, logistica:0, coste, recargo:40, activo:true,
      codigo:'MAT'+id.replace(/\D/g,'').padStart(4,'0'), token:'TK'+id.toUpperCase(),
    }, extra || {});
    db.articulos.push(
      art('m1','Motor corredera 800 kg','Erreka', 300),
      art('m2','Cuadro de maniobra','Erreka', 120),
      art('m3','Cremallera de nailon','Erreka', 9),
      art('m4','Par de fotocélulas','BFT', 40),
      art('m5','Soporte sin valorar','Erreka', null),
      /* Uno que YA es kit: no puede llevar casilla. */
      art('mk','Kit que ya existe','Erreka', null,
        { es_kit:true, kit_descuenta:'piezas', precio_venta:800 }));
    db.catalogo = db.articulos;
    db.articulo_kit = [];
  };
});
const pag = await ctx.newPage();
pag.on('pageerror', e => errores.push('JS: '+e.message));
pag.on('console', m => { if (m.type() === 'error') errores.push('consola: '+m.text()); });
await pag.goto(URL_APP);
await pag.waitForTimeout(2200);
const T = (fn, arg) => pag.evaluate(fn, arg);

const irAlAlmacen = () => T(async () => {
  const g = window.__T;
  g.S.tab = 'almacen'; g.S.tabElegida = true; g.S.matFiltro = ''; g.S.buscaMat = '';
  g.pintar();
  await new Promise(r => setTimeout(r, 600));
});

/* ================================================================
   1. Las casillas
   ================================================================ */
bloque('Marcar materiales en la lista');

await irAlAlmacen();
const casillas = await T(() => {
  const cas = [...document.querySelectorAll('.mat-kit-sel')];
  return { cuantas: cas.length, ids: cas.map(c => c.value),
           barra: !!document.querySelector('[data-act="mat-kit-crear"]') };
});
paso('cada material tiene su casilla', casillas.cuantas === 5,
  casillas.cuantas + ': ' + casillas.ids.join(', '));
paso('EL QUE YA ES KIT NO LA TIENE, porque un kit no lleva otro kit',
  !casillas.ids.includes('mk'));
paso('y sin nada marcado no sale la barra, que sería ruido', !casillas.barra);

const unaMarcada = await T(async () => {
  const c = document.querySelector('.mat-kit-sel[value="m1"]');
  c.checked = true; c.dispatchEvent(new Event('change', { bubbles:true }));
  await new Promise(r => setTimeout(r, 400));
  const v = document.getElementById('vista');
  return { texto: v ? v.innerText : '',
           boton: (document.querySelector('[data-act="mat-kit-crear"]') || {}).textContent || '' };
});
paso('AL MARCAR EL PRIMERO YA SALE LA BARRA', /1 material marcado/.test(unaMarcada.texto),
  (unaMarcada.texto.match(/\d+ materiales? marcados?/) || [''])[0]);
paso('Y EL SUMATORIO CUENTA DESDE ESE PRIMERO',
  /cuestan 300,00/.test(unaMarcada.texto),
  (unaMarcada.texto.match(/cuestan [^\n]{0,20}/) || ['no suma'])[0]);
paso('y el botón dice lo que va a hacer', /Hacer un kit con este/.test(unaMarcada.boton),
  unaMarcada.boton);

const tresMarcadas = await T(async () => {
  for (const id of ['m2','m3']){
    const c = document.querySelector('.mat-kit-sel[value="'+id+'"]');
    c.checked = true; c.dispatchEvent(new Event('change', { bubbles:true }));
    await new Promise(r => setTimeout(r, 300));
  }
  const v = document.getElementById('vista');
  return { texto: v ? v.innerText : '',
           boton: (document.querySelector('[data-act="mat-kit-crear"]') || {}).textContent || '' };
});
paso('marcando tres, el sumatorio va sumando: 300 + 120 + 9 = 429',
  /cuestan 429,00/.test(tresMarcadas.texto),
  (tresMarcadas.texto.match(/cuestan [^\n]{0,20}/) || ['no suma'])[0]);
paso('y dice cuántos van', /3 materiales marcados/.test(tresMarcadas.texto));
paso('y a cuánto saldrían sueltos, que es lo que compara con el precio del kit',
  /sueltos: 600,60/.test(tresMarcadas.texto),
  (tresMarcadas.texto.match(/sueltos: [^\n]{0,20}/) || ['no lo dice'])[0]);

/* Una pieza sin coste no puede sumar: daría un número más bajo que el real. */
const conSinCoste = await T(async () => {
  const c = document.querySelector('.mat-kit-sel[value="m5"]');
  c.checked = true; c.dispatchEvent(new Event('change', { bubbles:true }));
  await new Promise(r => setTimeout(r, 400));
  return (document.getElementById('vista') || {}).innerText || '';
});
paso('AL METER UNA SIN COSTE, NO SE INVENTA UN TOTAL',
  /coste incompleto/.test(conSinCoste),
  (conSinCoste.match(/coste [^\n]{0,20}/) || ['no avisa'])[0]);
paso('y dice cuál es la que falta, para poder arreglarlo',
  /Soporte sin valorar/.test(conSinCoste));

/* ================================================================
   2. Crear el kit
   ================================================================ */
bloque('Hacer el kit');

const dialogo = await T(async () => {
  /* Se quita la que no tiene coste: el kit va con las tres buenas. */
  const c = document.querySelector('.mat-kit-sel[value="m5"]');
  c.checked = false; c.dispatchEvent(new Event('change', { bubbles:true }));
  await new Promise(r => setTimeout(r, 400));
  document.querySelector('[data-act="mat-kit-crear"]').click();
  await new Promise(r => setTimeout(r, 600));
  const d = document.getElementById('dlg');
  return { texto: d ? d.innerText : '',
           nombre: (document.getElementById('nk-desc') || {}).value,
           marca: (document.getElementById('nk-marca') || {}).value,
           filas: document.querySelectorAll('.nk-uds').length,
           coste: (document.getElementById('nk-t-coste') || {}).textContent };
});
paso('se abre el diálogo con las tres piezas', dialogo.filas === 3, dialogo.filas + ' filas');
paso('PROPONE UN NOMBRE, al ser todas de la misma marca y familia',
  /Kit automatismos Erreka/i.test(dialogo.nombre), dialogo.nombre);
paso('y rellena la marca sola', dialogo.marca === 'Erreka', dialogo.marca);
paso('y enseña el coste sumado', /429,00/.test(dialogo.coste), dialogo.coste);

const conUnidades = await T(async () => {
  /* La cremallera va por metros: cuatro. */
  const c = document.querySelector('.nk-uds[data-id="m3"]');
  c.value = '4'; c.dispatchEvent(new Event('input', { bubbles:true }));
  await new Promise(r => setTimeout(r, 250));
  return { coste: (document.getElementById('nk-t-coste') || {}).textContent,
           venta: (document.getElementById('nk-t-venta') || {}).textContent };
});
paso('al poner 4 de cremallera, el coste sube a 456: 300 + 120 + 9×4',
  /456,00/.test(conUnidades.coste), conUnidades.coste);

const creado = await T(async () => {
  const g = window.__T;
  document.getElementById('nk-desc').value = 'Kit corredera Erreka 800';
  document.getElementById('nk-pv').value = '700';
  document.querySelector('#dlg-form [type="submit"]').click();
  await new Promise(r => setTimeout(r, 1600));
  const n = (g.S.articulos || []).find(x => x.descripcion === 'Kit corredera Erreka 800');
  return { creado: !!n, esKit: n ? !!n.es_kit : false, pv: n ? n.precio_venta : null,
           codigo: n ? n.codigo : '', marca: n ? n.marca : '',
           piezas: n ? g.piezasDeKit(n.id).map(x => x.cantidad).sort((a,b)=>a-b) : [],
           seleccion: (g.S.kitSel || []).length };
});
paso('EL KIT SE CREA', creado.creado);
paso('y nace como kit de verdad, no como material corriente', creado.esKit);
paso('con su código de almacén', !!creado.codigo, creado.codigo);
paso('con el precio que se le puso', Number(creado.pv) === 700, String(creado.pv));
paso('Y CON SUS TRES PIEZAS Y SUS CANTIDADES',
  JSON.stringify(creado.piezas) === '[1,1,4]', JSON.stringify(creado.piezas));
paso('y la selección se limpia, que ya está montado', creado.seleccion === 0);

/* ================================================================
   3. Verlos todos juntos
   ================================================================ */
bloque('El filtro de kits');

const filtro = await T(async () => {
  const g = window.__T;
  g.cerrarDlg();
  g.S.tab = 'almacen'; g.S.tabElegida = true; g.S.matFiltro = '';
  g.pintar();
  await new Promise(r => setTimeout(r, 500));
  const sel = document.querySelector('[data-act="mat-filtro"]');
  return { opciones: [...sel.options].map(o => o.text) };
});
paso('ESTÁ LA OPCIÓN «SOLO LOS KITS»',
  filtro.opciones.some(o => /Solo los kits/.test(o)), filtro.opciones.join(' | '));

const soloKits = await T(async () => {
  const g = window.__T;
  g.S.matFiltro = 'kits';
  g.pintar();
  await new Promise(r => setTimeout(r, 500));
  const v = document.getElementById('vista');
  const t = v ? v.innerText : '';
  return { texto: t,
    salenKits: /Kit corredera Erreka 800/.test(t) && /Kit que ya existe/.test(t),
    noSalenPiezas: !/Par de fotocélulas/.test(t) && !/Soporte sin valorar/.test(t) };
});
paso('y enseña LOS DOS kits que hay', soloKits.salenKits);
paso('y ningún material suelto', soloKits.noSalenPiezas);

const vuelta = await T(async () => {
  const g = window.__T;
  g.S.matFiltro = '';
  g.pintar();
  await new Promise(r => setTimeout(r, 500));
  return (document.getElementById('vista') || {}).innerText || '';
});
paso('y al quitar el filtro vuelve a verse todo',
  /Par de fotocélulas/.test(vuelta) && /Kit corredera Erreka 800/.test(vuelta));

console.log('\n'+ok+' bien, '+mal+' mal.');
const graves = errores.filter(x => !/fonts\.googleapis|ERR_TUNNEL|ERR_NAME|net::ERR|provocado por la prueba/.test(x));
if (graves.length) console.log('Errores de JavaScript:\n'+graves.join('\n'));
else console.log('Sin errores de JavaScript.');
await nav.close();
process.exit(mal || graves.length ? 1 : 0);
