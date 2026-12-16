/* ================================================================
   kits.mjs — productos en kit.

   DE DÓNDE SALE
   David, 09-12-2026, el último punto de su lista de aquel día:
     «En almacén tengo unos productos que son en kit y quiero poder
      crear productos en kit, los cuales estarán compuestos de varios
      productos, y a la hora de seleccionarlos tanto para presupuestos
      como para facturas, incluir o no incluir estos productos, incluso
      aumentar su cantidad.»

   Y el 11-12-2026, al preguntarle cómo los tiene de verdad:
     · «Tengo las piezas y monto el kit yo», así que un kit es UNA
       RECETA y no una caja: no tiene existencias propias.
     · El precio es propio y se puede recalcular, pero lo aplica él.
     · En la oferta: una línea con el kit y debajo lo que lleva, sin
       precio por pieza.
     · Al cerrar la visita: lo que diga cada kit.

   LO QUE MÁS SE VIGILA AQUÍ, y es lo que decide si esto sirve o no:
   que un kit en un presupuesto se lleve LAS PIEZAS QUE DE VERDAD VAN
   y no la receta. Si una oferta va sin fotocélulas y al cerrar la
   visita se descuentan fotocélulas, el almacén empieza a mentir y el
   margen de esa visita también. Lo de la base lo fija
   sql/kits-pruebas.sql; esto fija lo que pasa en la pantalla.
   ================================================================ */
import { chromium } from 'playwright';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
const AQUI = dirname(fileURLToPath(import.meta.url));
const URL_APP = process.env.ARIZA_URL || 'http://127.0.0.1:8899/index.html';

const ajustes = JSON.parse(readFileSync(join(AQUI,'ajustes.json'),'utf8'));
const ENV = { ...process.env, LANG:'es_ES.UTF-8', LANGUAGE:'es_ES:es', LC_ALL:'es_ES.UTF-8' };
const nav = await chromium.launch({ env: ENV, args:['--lang=es-ES'] });
const errores = [];
const ctx = await nav.newContext({ viewport:{width:1320,height:1800}, locale:'es-ES', timezoneId:'Europe/Madrid' });
await ctx.addInitScript(a => { window.__AJUSTES = a; }, ajustes);
/* El almacén de un automatismo de corredera, con sus precios de verdad puestos
   a mano para que las cuentas se puedan comprobar leyéndolas:
     motor      300 + 20 de logística = 320 de coste, recargo 40 % → venta 448
     cuadro     120 + 0               = 120            40 % →       168
     cremallera   9 + 1               =  10            40 % →        14
     fotocélula  40 + 0               =  40            40 % →        56
   El kit lleva 1 motor, 1 cuadro, 4 m de cremallera y 1 par de fotocélulas:
     coste  320 + 120 + 40 + 40 = 520
     venta sumando piezas  448 + 168 + 56 + 56 = 728
   y se vende a 650, que es menos que la suma: el descuento del conjunto. */
await ctx.addInitScript(() => {
  window.__PARCHE = db => {
    const art = (id, desc, compra, log, uni, extra) => Object.assign({
      id, descripcion:desc, unidad:uni || 'ud', precio_compra:compra, logistica:log,
      coste: compra == null ? null : compra + (log || 0), recargo:40, activo:true,
      familia:'Automatismos' }, extra || {});
    db.articulos.push(
      art('k-motor',  'Motor de corredera 800 kg', 300, 20),
      art('k-cuadro', 'Cuadro de maniobra',        120, 0),
      art('k-crem',   'Cremallera de nailon',        9, 1, 'm'),
      art('k-foto',   'Par de fotocélulas',         40, 0),
      art('k-sincoste','Soporte sin valorar',     null, null),
      art('k-kit',    'Kit automatismo corredera', null, null, 'ud',
          { es_kit:true, kit_descuenta:'piezas', precio_venta:650, coste:520 }),
      art('k-vacio',  'Kit sin piezas todavía',   null, null, 'ud',
          { es_kit:true, kit_descuenta:'piezas' }));
    db.catalogo = db.articulos;
    db.articulo_kit = [
      { id:'ak1', kit_id:'k-kit', articulo_id:'k-motor',  cantidad:1, orden:1 },
      { id:'ak2', kit_id:'k-kit', articulo_id:'k-cuadro', cantidad:1, orden:2 },
      { id:'ak3', kit_id:'k-kit', articulo_id:'k-crem',   cantidad:4, orden:3 },
      { id:'ak4', kit_id:'k-kit', articulo_id:'k-foto',   cantidad:1, orden:4 },
    ];
  };
});
const pag = await ctx.newPage();
pag.on('pageerror', e => errores.push('JS: '+e.message));
pag.on('console', m => { if (m.type() === 'error') errores.push('consola: '+m.text()); });
await pag.goto(URL_APP);
await pag.waitForTimeout(2000);

let ok = 0, mal = 0;
const paso = (t, bien, extra='') => { bien ? ok++ : mal++;
  console.log((bien?'  OK  ':' FALLA ')+t+(extra!==''&&extra!==undefined?' → '+String(extra):'')); };
const bloque = t => console.log('\n· '+t);
const T = (f, arg) => arg === undefined ? pag.evaluate(f) : pag.evaluate(f, arg);

/* ================================================================
   1. Las cuentas de un kit
   ================================================================ */
bloque('1. Lo que lleva un kit y lo que suma');

const cuentas = await T(() => {
  const g = window.__T;
  return {
    esKit:    g.esKit(g.articuloDe('k-kit')),
    noEsKit:  g.esKit(g.articuloDe('k-motor')),
    piezas:   g.piezasDeKit('k-kit').length,
    completas: g.piezasDeKitCompletas('k-kit').map(x =>
      (x.art ? x.art.descripcion : '?')+' ×'+x.cantidad+' = '+x.costeLinea),
    coste:    g.costeSumandoPiezas('k-kit'),
    venta:    g.ventaSumandoPiezas('k-kit'),
    /* De la TABLA, no de la vista: el precio de venta no está en «catalogo». Lo
       aprendí el 11-12-2026 con este mismo fallo. */
    precioKit: g.articuloConCoste('k-kit').precio_venta,
    /* Y lo que se fija para que no vuelva: la vista NO lleva precios, y el
       catálogo SÍ lleva la marca de kit, que es lo que el técnico necesita al
       cerrar la visita. */
    vistaSinPrecio: g.articuloDe('k-kit').precio_venta === undefined,
    vistaSinCoste:  g.articuloDe('k-kit').coste === undefined,
    vistaConKit:    g.articuloDe('k-kit').es_kit === true,
    vacio:    g.piezasDeKit('k-vacio').length,
    costeVacio: g.costeSumandoPiezas('k-vacio'),
  };
});
paso('un kit se reconoce como kit, y un material normal no',
  cuentas.esKit === true && cuentas.noEsKit === false);
paso('el kit lleva sus cuatro piezas', cuentas.piezas === 4, cuentas.piezas);
paso('cada pieza trae su cantidad y lo que cuesta esa cantidad',
  cuentas.completas.join(' | ').indexOf('Cremallera de nailon ×4 = 40') >= 0,
  cuentas.completas.join(' | '));
paso('EL COSTE DEL KIT es la suma de sus piezas: 520', cuentas.coste === 520, cuentas.coste);
paso('y se dice a cuánto saldrían las piezas sueltas: 728', cuentas.venta === 728, cuentas.venta);
paso('el precio del kit es propio y más bajo que la suma: 650',
  Number(cuentas.precioKit) === 650 && Number(cuentas.precioKit) < cuentas.venta);
paso('un kit sin piezas no suma nada, y lo dice en vez de dar cero',
  cuentas.vacio === 0 && cuentas.costeVacio === null, String(cuentas.costeVacio));

/* ---- La vista «catalogo» y la tabla «articulos» no son lo mismo ----
   DAVID, 11-12-2026: «le he marcado kit y no hace nada diferente, e incluso si
   vuelves a entrar esa marca de kit sale desmarcado.» La causa: la marca se
   guardaba en la tabla y se leía de la VISTA, que no tenía esa columna. Y el
   descuento al cerrar la visita, que lo hace un técnico y solo lee el catálogo,
   tampoco reconocía el kit.

   Esto fija las dos mitades de la lección: la vista lleva la marca de kit,
   porque el técnico la necesita, y NO lleva precios, porque esos son de
   gestión y se leen de la tabla. */
paso('EL CATÁLOGO SABE QUÉ ES UN KIT: lo necesita el técnico al cerrar',
  cuentas.vistaConKit === true);
paso('y NO lleva el precio de venta: eso se lee de la tabla, no de la vista',
  cuentas.vistaSinPrecio === true);
paso('ni el coste', cuentas.vistaSinCoste === true);

/* Una pieza sin coste deja el kit sin coste. Es la misma regla que en la base y
   hace falta repetirla aquí: la pantalla calcula su propio total para poder
   enseñarlo antes de que la base lo guarde. */
const sinCoste = await T(async () => {
  const g = window.__T;
  g.S.articulo_kit = g.S.articulo_kit || [];
  (g.S.piezasKit['k-kit']).push({ id:'ak9', kit_id:'k-kit', articulo_id:'k-sincoste', cantidad:1, orden:5 });
  const r = { coste: g.costeSumandoPiezas('k-kit'), venta: g.ventaSumandoPiezas('k-kit') };
  g.S.piezasKit['k-kit'] = g.S.piezasKit['k-kit'].filter(x => x.id !== 'ak9');
  return r;
});
paso('UNA PIEZA SIN COSTE deja el kit sin coste, no con uno más bajo',
  sinCoste.coste === null, String(sinCoste.coste));
paso('y sin precio tampoco se inventa un total', sinCoste.venta === null);

/* ================================================================
   2. La ficha del artículo: montar el kit
   ================================================================ */
bloque('2. Montar el kit en el almacén');

const ficha = await T(async () => {
  const g = window.__T;
  g.dlgArticulo('k-kit');
  await new Promise(r => setTimeout(r, 500));
  const d = document.getElementById('dlg');
  const txt = d ? d.innerText.replace(/\s+/g, ' ') : '';
  return { txt,
    casilla: !!document.getElementById('x-kit'),
    marcada: !!(document.getElementById('x-kit')||{}).checked,
    lista: !!document.getElementById('x-piezas'),
    nPiezas: document.querySelectorAll('[data-act="x-pieza-quitar"]').length,
    puedeAnadir: !!document.getElementById('x-pieza-nueva'),
    /* En el desplegable de añadir puede salir otro kit (desde el 17-12-2026),
       pero nunca él mismo ni uno que ya lo lleve dentro. */
    opciones: [...document.querySelectorAll('#x-pieza-nueva option')].map(o => o.value),
    botonPrecio: !!document.querySelector('[data-act="x-kit-precio"]'),
  };
});
paso('la ficha del kit tiene su casilla y está marcada',
  ficha.casilla && ficha.marcada);
paso('y la lista de lo que lleva', ficha.lista && ficha.nPiezas === 4, ficha.nPiezas+' piezas');
paso('enseña el coste sumando piezas y lo que saldrían sueltas',
  /520,00/.test(ficha.txt) && /728,00/.test(ficha.txt));
paso('y el precio del kit, para poder comparar', /650,00/.test(ficha.txt));
paso('se puede añadir otra pieza', ficha.puedeAnadir);
/* ---- Cambio deliberado del 17-12-2026 ----
   Esta comprobación decía lo contrario: que en el desplegable NO podía salir
   otro kit. DAVID, 17-12-2026: «una puerta corredera se puede ofertar tal cual
   como puerta manual o le podemos incorporar el automatismo, y ese automatismo
   lo debemos de poder incorporar como kit de automatismos; de tal manera
   tendríamos un kit dentro de un kit.» La prohibición se había puesto por
   comodidad de programación, no por el oficio, así que se levanta. Lo que
   sigue prohibido, y se comprueba abajo, son los bucles. */
paso('EN EL DESPLEGABLE SÍ SALE OTRO KIT: una puerta lleva su automatismo dentro',
  ficha.opciones.indexOf('k-vacio') >= 0, ficha.opciones.join(','));
paso('ni él mismo', ficha.opciones.indexOf('k-kit') < 0);
paso('ni las piezas que ya lleva', ficha.opciones.indexOf('k-motor') < 0);
paso('sí sale lo que no lleva todavía', ficha.opciones.indexOf('k-sincoste') >= 0);
paso('hay un botón para poner la suma como precio, pero no se pone solo',
  ficha.botonPrecio && /No se pone solo/.test(ficha.txt));
paso('y se explica por qué: el kit suele venderse por menos que sus piezas',
  /suele venderse por menos/.test(ficha.txt));

/* Un kit vacío lo dice, en vez de enseñar una lista en blanco. */
const vacio = await T(async () => {
  const g = window.__T;
  g.cerrarDlg(); await new Promise(r => setTimeout(r, 200));
  g.dlgArticulo('k-vacio');
  await new Promise(r => setTimeout(r, 450));
  const d = document.getElementById('dlg');
  return d ? d.innerText.replace(/\s+/g,' ') : '';
});
paso('un kit vacío lo dice y avisa de cómo sale mientras lo esté',
  /todavía no lleva nada/i.test(vacio) && /material cualquiera/i.test(vacio));

/* Un material que no es kit no enseña nada de esto. */
const normal = await T(async () => {
  const g = window.__T;
  g.cerrarDlg(); await new Promise(r => setTimeout(r, 200));
  g.dlgArticulo('k-motor');
  await new Promise(r => setTimeout(r, 450));
  const d = document.getElementById('dlg');
  const r = { txt: d ? d.innerText.replace(/\s+/g,' ') : '',
              lista: !!document.getElementById('x-piezas'),
              casilla: !!document.getElementById('x-kit') };
  g.cerrarDlg();
  return r;
});
paso('un material normal tiene la casilla pero no la lista',
  normal.casilla === true && normal.lista === false);

/* ================================================================
   3. El kit en el presupuesto
   ================================================================ */
bloque('3. El kit dentro de un presupuesto');

const enPresu = await T(async () => {
  const g = window.__T, S = g.S;
  S.presu = { id:null, lineas:[], cliente_id:null, tipo_iva:21, descuento:0 };
  g.dlgLineaPresu('material');
  await new Promise(r => setTimeout(r, 400));
  const sel = document.getElementById('pl-art');
  const antes = (document.getElementById('pl-kit') || {}).hidden;
  /* Se elige el kit, como lo haría una persona */
  sel.value = 'k-kit';
  sel.dispatchEvent(new Event('change', { bubbles:true }));
  await new Promise(r => setTimeout(r, 350));
  const caja = document.getElementById('pl-kit');
  const r = {
    ocultoAlPrincipio: antes === true,
    seAbre: caja && caja.hidden === false,
    txt: caja ? caja.innerText.replace(/\s+/g,' ') : '',
    casillas: document.querySelectorAll('.pl-kit-va').length,
    marcadasTodas: [...document.querySelectorAll('.pl-kit-va')].every(c => c.checked),
  };
  /* Se desmarcan las fotocélulas y se suben las unidades de cremallera a 6 */
  const cFoto = document.querySelector('.pl-kit-va[data-art="k-foto"]');
  if (cFoto) cFoto.checked = false;
  const uCrem = document.querySelector('.pl-kit-uds[data-art="k-crem"]');
  if (uCrem) uCrem.value = '6';
  r.elegidas = g.piezasElegidasDelKit('k-kit');
  r.texto = g.textoPiezasKit(r.elegidas);
  r.coste = g.costeDePiezasElegidas(r.elegidas);
  return r;
});
paso('el recuadro del kit no sale hasta elegir un kit', enPresu.ocultoAlPrincipio);
paso('al elegir el kit, se despliega lo que lleva', enPresu.seAbre === true);
paso('con una casilla por pieza, todas marcadas de entrada',
  enPresu.casillas === 4 && enPresu.marcadasTodas === true, enPresu.casillas);
paso('y explica que en el presupuesto sale UNA línea con la lista debajo',
  /una sola línea/i.test(enPresu.txt) && /sin precio por pieza/i.test(enPresu.txt));
paso('al desmarcar las fotocélulas, ya no están en lo que va',
  !enPresu.elegidas.some(p => p.articulo_id === 'k-foto'),
  enPresu.elegidas.map(p => p.articulo_id).join(','));
paso('y la cremallera va con las 6 unidades que se han puesto, no con 4',
  (enPresu.elegidas.find(p => p.articulo_id === 'k-crem') || {}).cantidad === 6);
paso('EL COSTE ES EL DE LO QUE VA: 320 + 120 + 6×10 = 500',
  enPresu.coste === 500, enPresu.coste);
paso('el texto para el cliente dice lo que incluye',
  /^Incluye: /.test(enPresu.texto) && /Motor de corredera/.test(enPresu.texto),
  enPresu.texto);
paso('con la cantidad cuando no es una sola unidad',
  /6 m de Cremallera/.test(enPresu.texto));
paso('y SIN PRECIOS: eso es lo que pidió David',
  !/€|\d+,\d\d/.test(enPresu.texto), enPresu.texto);
paso('lo desmarcado no aparece en ese texto', !/fotocélula/i.test(enPresu.texto));

/* Y la línea que acaba en el presupuesto */
const linea = await T(async () => {
  const g = window.__T;
  /* Se rellena el resto del diálogo y se añade, como una persona */
  const d = document.getElementById('pl-desc');
  if (d && !d.value) d.value = 'Kit automatismo corredera';
  document.getElementById('pl-cant').value = '1';
  document.getElementById('pl-prec').value = '650';
  const f = document.getElementById('dlg-form');
  f.dispatchEvent(new Event('submit', { cancelable:true, bubbles:true }));
  await new Promise(r => setTimeout(r, 450));
  const l = (g.S.presu.lineas || [])[0] || null;
  return l ? { art:l.articulo_id, desc:l.descripcion, precio:l.precio, coste:l.coste,
               detalle:l.detalle, piezas:(l.kit_piezas||[]).length,
               nLineas:g.S.presu.lineas.length } : null;
});
paso('se añade UNA sola línea, no una por pieza', linea && linea.nLineas === 1,
  linea ? linea.nLineas : 'sin línea');
paso('la línea es el kit', linea && linea.art === 'k-kit');
paso('con el precio del kit, no la suma de las piezas', linea && Number(linea.precio) === 650);
paso('su coste es el de las piezas que van', linea && Number(linea.coste) === 500, linea && linea.coste);
paso('se lleva la lista de piezas apuntada, para el almacén',
  linea && linea.piezas === 3, linea && linea.piezas);
paso('y el detalle que lee el cliente, con lo que incluye',
  linea && /Incluye:/.test(linea.detalle || ''), linea && (linea.detalle||'').slice(0, 60));

/* ================================================================
   4. Al cerrar la visita se descuentan las piezas
   ================================================================
   Esta es la comprobación que decide si todo lo anterior sirve: si al cerrar se
   descontara el kit, el almacén diría que hay menos kits (que no existen) y
   seguiría teniendo los motores que se han puesto. */
bloque('4. Lo que se descuenta del almacén');

const desc = await T(() => {
  const g = window.__T;
  const comoSale = ms => g.materialesEnPiezas(ms).map(m =>
    (m.kitVacio ? 'VACÍO:' : '')+m.articulo_id+'×'+m.cantidad);
  return {
    /* Un kit con sus piezas apuntadas: van esas */
    elegidas: comoSale([{ articulo_id:'k-kit', cantidad:1, kit_piezas:[
      { articulo_id:'k-motor', cantidad:1 }, { articulo_id:'k-crem', cantidad:6 }] }]),
    /* Un kit sin lista apuntada: se usa la receta */
    receta: comoSale([{ articulo_id:'k-kit', cantidad:1 }]),
    /* Dos kits: el doble de cada pieza */
    dos: comoSale([{ articulo_id:'k-kit', cantidad:2 }]),
    /* Un material normal no se toca */
    normal: comoSale([{ articulo_id:'k-motor', cantidad:3 }]),
    /* Un kit vacío se marca para poder avisar */
    vacio: comoSale([{ articulo_id:'k-vacio', cantidad:1 }]),
    /* Y una lista mezclada se resuelve entera */
    mezcla: comoSale([{ articulo_id:'k-motor', cantidad:1 },
                      { articulo_id:'k-kit', cantidad:1 }]),
  };
});
paso('NO SE DESCUENTA EL KIT: se descuentan sus piezas',
  desc.receta.indexOf('k-kit×1') < 0, desc.receta.join(' '));
paso('y son las cuatro de la receta cuando no se apuntó otra cosa',
  desc.receta.length === 4 && desc.receta.indexOf('k-crem×4') >= 0, desc.receta.join(' '));
paso('SI SE APUNTÓ QUÉ PIEZAS IBAN, se descuentan esas y no la receta',
  desc.elegidas.join(' ') === 'k-motor×1 k-crem×6', desc.elegidas.join(' '));
paso('dos kits descuentan el doble de cada pieza',
  desc.dos.indexOf('k-motor×2') >= 0 && desc.dos.indexOf('k-crem×8') >= 0, desc.dos.join(' '));
paso('un material que no es kit se descuenta tal cual',
  desc.normal.join(' ') === 'k-motor×3', desc.normal.join(' '));
paso('un kit sin piezas se marca, para poder decirlo al cerrar',
  /VACÍO/.test(desc.vacio.join(' ')), desc.vacio.join(' '));
paso('y una lista con material suelto y kits se resuelve entera',
  desc.mezcla.length === 5 && desc.mezcla[0] === 'k-motor×1', desc.mezcla.join(' '));

/* Un kit comprado montado, que hoy no hay ninguno pero el día que lo haya tiene
   que funcionar sin tocar nada: ese sí se descuenta él mismo. */
const enCaja = await T(async () => {
  const g = window.__T;
  const a = g.articuloDe('k-kit');
  const antes = a.kit_descuenta;
  a.kit_descuenta = 'kit';
  const r = g.materialesEnPiezas([{ articulo_id:'k-kit', cantidad:2 }])
    .map(m => m.articulo_id+'×'+m.cantidad);
  a.kit_descuenta = antes;
  return r;
});
paso('UN KIT COMPRADO MONTADO se descuenta él mismo, no sus piezas',
  enCaja.join(' ') === 'k-kit×2', enCaja.join(' '));

/* ================================================================
   5. Sin el SQL ejecutado, nada de esto estorba
   ================================================================ */
bloque('5. Sin el SQL ejecutado');

const sinSql = await T(async () => {
  const g = window.__T;
  const antes = g.S.sinKits;
  g.S.sinKits = true;
  g.dlgArticulo('k-motor');
  await new Promise(r => setTimeout(r, 400));
  const hay = !!document.getElementById('x-kit');
  g.cerrarDlg();
  const falta = g.QUE_HACE_FALTA.find(c => c.marca === 'sinKits');
  g.S.sinKits = antes;
  return { hay, falta: falta ? falta.fichero+' · '+falta.que : null,
           pierdes: falta ? falta.pierdes : '' };
});
paso('sin el SQL, la ficha no enseña nada de kits', sinSql.hay === false);
paso('y la aplicación dice qué fichero falta', sinSql.falta === 'kits.sql · Productos en kit',
  sinSql.falta);
paso('diciendo qué se pierde mientras no esté',
  /pieza a pieza/.test(sinSql.pierdes));

console.log('\n'+ok+' bien, '+mal+' mal.');
const graves = errores.filter(x => !/fonts\.googleapis|ERR_TUNNEL|ERR_NAME|net::ERR|provocado por la prueba/.test(x));
if (graves.length) console.log('Errores de JavaScript:\n'+graves.join('\n'));
else console.log('Sin errores de JavaScript.');
await nav.close();
process.exit(mal || graves.length ? 1 : 0);
