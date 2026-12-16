/* ================================================================
   kit-desde-ficha.mjs — hacer un kit a partir de un material.

   POR QUÉ EXISTE ESTA SUITE, Y POR QUÉ SUSTITUYE A kit-desde-lista.

   DAVID, 17-12-2026, primera vez: «la unión de productos ya se debe
   de considerar kit y el sumatorio debe de ser desde el primer
   producto que seleccionamos como kit, para no tener que crear un
   producto como kit en particular.»

   Lo monté con casillas en la lista del almacén: marcabas varios
   materiales y de ahí salía el kit. Y era que no.

   DAVID, el mismo día, al verlo: «no me gusta nada la nueva manera de
   crear kits, además el poner la casilla ha movido todos los textos
   de los productos y es súper incómodo de trabajar. La manera que me
   gustaba mucho era la anterior. Simplemente lo que yo quería es que
   desde el mismo producto en el que se comienza a crear el kit sea
   también valorado y gestionado dentro del kit.»

   Dos fallos míos, los dos de bulto:
     · La casilla metía 22 px delante de la foto en las 300 filas de la
       lista, así que desplazaba el nombre, el código y la familia de
       TODOS los materiales para una cosa que se usa de higos a brevas.
     · Y la forma de empezar no era la suya: él arranca desde la ficha
       del material que tiene delante, no saliendo a la lista a marcar.

   Cómo queda, y es lo que fija esta suite:
     1. La lista del almacén, sin casillas, como estaba.
     2. En la ficha de cualquier material, un botón «Hacer un kit a
        partir de este».
     3. El botón no sale si el material YA es un kit.
     4. El kit nace con ese material dentro, con su coste contado.
     5. Y propone nombre con el del material, no con la familia.
     6. El material sigue existiendo suelto, con su código: eso es lo
        que David eligió el 17-12 frente a convertirlo en el kit.
     7. El filtro «Solo los kits» sigue estando: eso sí lo pidió él.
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
   1. La lista, como estaba
   ================================================================ */
bloque('La lista del almacén vuelve a estar como antes');

await irAlAlmacen();
const lista = await T(() => {
  const filas = [...document.querySelectorAll('.item[data-act="mat-ficha"]')];
  const prim = filas[0];
  return { filas: filas.length,
           casillas: document.querySelectorAll('.mat-kit-sel').length,
           barra: !!document.querySelector('[data-act="mat-kit-crear"]'),
           /* Lo que importa de verdad: que lo primero de cada fila vuelve a ser
              la foto, no una casilla que empuja el nombre. */
           primero: prim ? (prim.firstElementChild || {}).className || '' : 'sin filas' };
});
paso('salen los seis materiales', lista.filas === 6, lista.filas);
paso('Y NINGUNO LLEVA CASILLA, que era lo que desplazaba los textos',
  lista.casillas === 0, lista.casillas + ' casillas');
paso('ni hay barra de selección arriba', !lista.barra);
paso('LO PRIMERO DE CADA FILA VUELVE A SER LA FOTO',
  /foto-mat/.test(lista.primero), lista.primero);

/* ================================================================
   2. El botón, en la ficha
   ================================================================ */
bloque('El botón está donde David empieza: en la ficha del material');

const enFicha = await T(async () => {
  const g = window.__T;
  g.dlgArticulo('m1');
  await new Promise(r => setTimeout(r, 600));
  const b = document.querySelector('[data-act="x-kit-desde"]');
  const f = document.getElementById('dlg-form') || document;
  return { hay: !!b, texto: b ? b.textContent : '',
           id: b ? b.dataset.id : '',
           casilla: !!document.getElementById('x-kit'),
           explica: /primera pieza de un kit nuevo/.test(f.innerText || '') };
});
paso('EN LA FICHA DEL MOTOR HAY BOTÓN PARA HACER UN KIT CON ÉL', enFicha.hay);
paso('y dice lo que hace', /Hacer un kit a partir de este/.test(enFicha.texto), enFicha.texto);
paso('sobre ese material, no sobre otro', enFicha.id === 'm1', enFicha.id);
paso('y la casilla «este material es un kit» sigue estando, que es la otra forma',
  enFicha.casilla);
paso('explica la diferencia entre las dos, para no elegir a ciegas', enFicha.explica);

const enKit = await T(async () => {
  const g = window.__T;
  g.cerrarDlg();
  await new Promise(r => setTimeout(r, 300));
  g.dlgArticulo('mk');
  await new Promise(r => setTimeout(r, 600));
  return { boton: !!document.querySelector('[data-act="x-kit-desde"]'),
           piezas: !!document.getElementById('x-piezas') };
});
paso('EN LA FICHA DE UN KIT NO SALE EL BOTÓN: ya es un kit', !enKit.boton);
paso('sale su lista de piezas, que es lo que toca ahí', enKit.piezas);

/* ================================================================
   3. El diálogo
   ================================================================ */
bloque('El kit nace con el material dentro y valorado');

const dlg = await T(async () => {
  const g = window.__T;
  g.cerrarDlg();
  await new Promise(r => setTimeout(r, 300));
  g.dlgKitDesdeArticulo('m1');
  await new Promise(r => setTimeout(r, 600));
  const f = document.getElementById('dlg-form') || document;
  return { titulo: (f.querySelector('h3') || {}).textContent || '',
           nombre: (document.getElementById('nk-desc') || {}).value || '',
           marca: (document.getElementById('nk-marca') || {}).value || '',
           filas: f.querySelectorAll('.nk-uds').length,
           deQuien: [...f.querySelectorAll('.nk-uds')].map(x => x.dataset.id),
           uds: [...f.querySelectorAll('.nk-uds')].map(x => x.value),
           coste: (document.getElementById('nk-t-coste') || {}).textContent || '',
           texto: f.innerText || '' };
});
paso('el título nombra el material del que se parte',
  /Motor corredera 800 kg/.test(dlg.titulo), dlg.titulo);
paso('EL MATERIAL YA ESTÁ DENTRO, sin tener que buscarlo',
  dlg.filas === 1 && dlg.deQuien[0] === 'm1', dlg.filas + ' pieza(s): ' + dlg.deQuien.join(', '));
paso('con una unidad de salida', dlg.uds.join(',') === '1', dlg.uds.join(','));
paso('Y VALORADO: EL COSTE ARRANCA EN LOS 300 € DEL MOTOR',
  /300,00/.test(dlg.coste), dlg.coste);
paso('PROPONE NOMBRE CON EL DEL MATERIAL, no con la familia',
  dlg.nombre === 'Kit Motor corredera 800 kg', dlg.nombre);
paso('y le pone la marca sola', dlg.marca === 'Erreka', dlg.marca);
paso('y avisa de que el material sigue suelto en el almacén',
  /sigue estando suelto en el almacén/.test(dlg.texto));

const subiendo = await T(async () => {
  const x = document.querySelector('.nk-uds[data-id="m1"]');
  x.value = '2'; x.dispatchEvent(new Event('input', { bubbles:true }));
  await new Promise(r => setTimeout(r, 300));
  return (document.getElementById('nk-t-coste') || {}).textContent || '';
});
paso('y si pones 2 motores, el coste va a 600', /600,00/.test(subiendo), subiendo);

/* ================================================================
   4. Se crea
   ================================================================ */
bloque('Al crearlo');

const creado = await T(async () => {
  const g = window.__T;
  const x = document.querySelector('.nk-uds[data-id="m1"]');
  x.value = '1'; x.dispatchEvent(new Event('input', { bubbles:true }));
  document.getElementById('nk-desc').value = 'Kit corredera Erreka 800';
  document.getElementById('nk-pv').value = '700';
  const f = document.getElementById('dlg-form');
  f.dispatchEvent(new Event('submit', { bubbles:true, cancelable:true }));
  await new Promise(r => setTimeout(r, 1200));
  const kit = (g.S.articulos || []).find(a => a.descripcion === 'Kit corredera Erreka 800');
  const motor = (g.S.articulos || []).find(a => a.id === 'm1');
  return { hay: !!kit,
           esKit: kit ? !!kit.es_kit : false,
           descuenta: kit ? kit.kit_descuenta : '',
           pv: kit ? kit.precio_venta : null,
           codigo: kit ? kit.codigo : '',
           piezas: kit ? g.piezasDeKit(kit.id).map(k => k.articulo_id) : [],
           cant: kit ? g.piezasDeKit(kit.id).map(k => k.cantidad) : [],
           /* Y lo que David eligió: el motor NO desaparece ni se convierte. */
           motorSigue: !!motor,
           motorNoEsKit: motor ? !motor.es_kit : false,
           motorMismoCodigo: motor ? motor.codigo === 'MAT0001' : false };
});
paso('EL KIT SE CREA', creado.hay);
paso('como kit de verdad, y descontando piezas',
  creado.esKit && creado.descuenta === 'piezas', creado.descuenta);
paso('con su código de almacén', /^MAT/.test(creado.codigo), creado.codigo);
paso('con el precio que se le puso', Number(creado.pv) === 700, creado.pv);
paso('Y CON EL MOTOR DENTRO',
  creado.piezas.join(',') === 'm1' && Number(creado.cant[0]) === 1,
  creado.piezas.join(',') + ' × ' + creado.cant.join(','));
paso('EL MOTOR SIGUE EXISTIENDO SUELTO, que es lo que se eligió el 17-12',
  creado.motorSigue && creado.motorNoEsKit, creado.motorSigue ? 'sigue' : 'ha desaparecido');
paso('y con su mismo código, para no romper lo presupuestado antes',
  creado.motorMismoCodigo);

/* ================================================================
   5. El filtro, que ese sí lo pidió él
   ================================================================ */
bloque('El filtro «Solo los kits» sigue estando');

const soloKits = await T(async () => {
  const g = window.__T;
  g.cerrarDlg();
  g.S.tab = 'almacen'; g.S.tabElegida = true; g.S.matFiltro = 'kits'; g.S.buscaMat = '';
  g.pintar();
  await new Promise(r => setTimeout(r, 600));
  const v = document.getElementById('vista');
  const t = v ? v.innerText : '';
  const sel = [...document.querySelectorAll('select')]
    .find(s => /Solo los kits/.test(s.innerText || ''));
  return { opcion: !!sel,
           salenKits: /Kit corredera Erreka 800/.test(t) && /Kit que ya existe/.test(t),
           noSalenPiezas: !/Par de fotocélulas/.test(t) && !/Soporte sin valorar/.test(t) };
});
paso('está la opción en el desplegable', soloKits.opcion);
paso('y enseña los dos kits que hay', soloKits.salenKits);
paso('y ningún material suelto', soloKits.noSalenPiezas);

const vuelta = await T(async () => {
  const g = window.__T;
  g.S.matFiltro = '';
  g.pintar();
  await new Promise(r => setTimeout(r, 500));
  return (document.getElementById('vista') || {}).innerText || '';
});
paso('y al quitar el filtro vuelve a verse todo, el motor incluido',
  /Par de fotocélulas/.test(vuelta) && /Motor corredera 800 kg/.test(vuelta));

console.log('\n'+ok+' bien, '+mal+' mal.');
const graves = errores.filter(x => !/fonts\.googleapis|ERR_TUNNEL|ERR_NAME|net::ERR|provocado por la prueba/.test(x));
if (graves.length) console.log('Errores de JavaScript:\n'+graves.join('\n'));
else console.log('Sin errores de JavaScript.');
await nav.close();
process.exit(mal || graves.length ? 1 : 0);
