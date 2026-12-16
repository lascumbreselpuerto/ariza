/* ================================================================
   almacen-duplicar.mjs — duplicar productos y buscar piezas de kit.

   POR QUÉ EXISTE ESTA SUITE.

   DAVID, 17-12-2026, dos cosas del almacén:

     «En almacén necesito poder duplicar productos, que son muy
      similares, ya que me ahorraría tiempo en darles de alta.
      Necesito que se puedan duplicar y luego modificar todos sus
      valores, características, foto, precio etc.»

     «Al crear los kits la línea de búsqueda de productos sale solo en
      el primer producto que cargue, luego no sale dicha línea y
      cuanto más productos tenga más difícil se me hace buscarlos.»

   De lo segundo: se comprobó primero en el banco si el desplegable
   desaparecía, y NO desaparecía. Lo que pasaba es que nunca hubo
   buscador: era un desplegable con el catálogo entero, y con
   trescientos artículos eso no se puede usar. Ahora hay un campo para
   escribir y el desplegable enseña lo que encaje.

   Lo que fija:
     1. Que un artículo se puede duplicar.
     2. Que la copia trae lo que describe el producto, foto incluida.
     3. Que NO trae lo que es único: código, etiqueta QR y EAN.
     4. Que el duplicado nace sin existencias.
     5. Que duplicar un kit se lleva también sus piezas.
     6. Que la copia no se guarda sola: se abre para cambiarla.
     7. Que las piezas de un kit se buscan escribiendo.
     8. Que lo escrito se conserva al añadir una pieza.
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
/* Un catálogo con varias marcas: es lo que hace falta para probar que el
   buscador sirve de algo. */
await ctx.addInitScript(() => {
  window.__PARCHE = db => {
    const art = (id, desc, marca, compra, extra) => Object.assign({
      id, descripcion:desc, unidad:'ud', marca, familia:'Automatismos',
      precio_compra:compra, logistica:0, coste:compra, recargo:40,
      activo:true, referencia:'REF-'+id.toUpperCase(),
      codigo:'MAT'+id.replace(/\D/g,'').padStart(4,'0'), token:'TK'+id.toUpperCase(),
    }, extra || {});
    db.articulos.push(
      art('d1','Motor corredera 800 kg','Erreka', 300,
        { foto_ruta:'catalogo/motor.jpg', detalle:'Para hojas de hasta 800 kg',
          precio_venta:460, minimo:2, ubicacion:'Estantería A', ean:'8412345000019',
          notas:'El de siempre' }),
      art('d2','Motor corredera 1200 kg','Erreka', 420),
      art('d3','Cuadro de maniobra','Erreka', 120),
      art('d4','Par de fotocélulas','BFT', 40),
      art('d5','Cremallera de nailon','Nice', 9),
      art('d6','Mando bicanal','Nice', 11),
      art('d7','Banda de seguridad','BFT', 55),
      /* Un kit con tres piezas, para duplicarlo entero. */
      art('dk','Kit corredera Erreka 800','Erreka', null,
        { es_kit:true, kit_descuenta:'piezas', precio_venta:900, coste:null }));
    db.catalogo = db.articulos;
    db.articulo_kit = [
      { id:'dk1', kit_id:'dk', articulo_id:'d1', cantidad:1, orden:1 },
      { id:'dk2', kit_id:'dk', articulo_id:'d3', cantidad:1, orden:2 },
      { id:'dk3', kit_id:'dk', articulo_id:'d5', cantidad:4, orden:3 },
    ];
  };
});
const pag = await ctx.newPage();
pag.on('pageerror', e => errores.push('JS: '+e.message));
pag.on('console', m => { if (m.type() === 'error') errores.push('consola: '+m.text()); });
await pag.goto(URL_APP);
await pag.waitForTimeout(2200);
const T = (fn, arg) => pag.evaluate(fn, arg);

/* ================================================================
   1. Duplicar un producto corriente
   ================================================================ */
bloque('Duplicar un producto');

const hayBoton = await T(async () => {
  const g = window.__T;
  g.dlgArticulo('d1');
  await new Promise(r => setTimeout(r, 600));
  return { duplicar: !!document.querySelector('[data-act="x-duplicar"]'),
           nombre: (document.getElementById('x-desc') || {}).value };
});
paso('la ficha del artículo se abre', hayBoton.nombre === 'Motor corredera 800 kg',
  hayBoton.nombre);
paso('Y TIENE BOTÓN DE DUPLICAR', hayBoton.duplicar);

const copia = await T(async () => {
  document.querySelector('[data-act="x-duplicar"]').click();
  await new Promise(r => setTimeout(r, 700));
  const v = (id) => (document.getElementById(id) || {}).value;
  return {
    desc: v('x-desc'), marca: v('x-marca'), ref: v('x-ref'),
    detalle: v('x-det'), pv: v('x-pv'), coste: v('x-coste'),
    rec: v('x-rec'), min: v('x-min'), sitio: v('x-sitio'), notas: v('x-notas'),
    ean: v('x-ean'),
    /* En un alta no hay código todavía: se pone al guardar. */
    dicequeCodigo: (document.getElementById('dlg') || document.body).innerText,
    seleccionado: (() => { const c = document.getElementById('x-desc');
      return c ? c.value.slice(c.selectionStart, c.selectionEnd) : ''; })(),
  };
});
paso('SE ABRE UNA FICHA NUEVA CON EL NOMBRE MARCADO COMO COPIA',
  copia.desc === 'Motor corredera 800 kg (copia)', copia.desc);
paso('y «(copia)» sale seleccionado, para cambiarlo de un tecleo',
  copia.seleccionado === ' (copia)', JSON.stringify(copia.seleccionado));
paso('se copia la marca', copia.marca === 'Erreka', copia.marca);
paso('y la referencia del fabricante', copia.ref === 'REF-D1', copia.ref);
paso('y el detalle que sale en la oferta', /800 kg/.test(copia.detalle), copia.detalle);
paso('y el precio de venta', copia.pv === '460', copia.pv);
paso('y el coste', copia.coste === '300', copia.coste);
paso('y el recargo', copia.rec === '40', copia.rec);
paso('y el mínimo de almacén', copia.min === '2', copia.min);
paso('y dónde se guarda', copia.sitio === 'Estantería A', copia.sitio);
paso('y las notas', copia.notas === 'El de siempre', copia.notas);

/* Lo que NO se copia, que es tan importante como lo que sí. */
bloque('Lo que no se copia, y por qué');
paso('EL CÓDIGO DE BARRAS DEL FABRICANTE NO SE COPIA', !copia.ean,
  copia.ean || '(vacío, bien)');
paso('y dice que al guardar se le pondrá un código nuevo y su etiqueta QR',
  /se le asigna el código/.test(copia.dicequeCodigo));

const guardada = await T(async () => {
  const g = window.__T;
  const campo = document.getElementById('x-desc');
  campo.value = 'Motor corredera 1000 kg';
  const cuantosAntes = (g.S.articulos || []).length;
  document.querySelector('#dlg-form [type="submit"]').click();
  await new Promise(r => setTimeout(r, 1400));
  const nuevos = (g.S.articulos || []).filter(x => x.descripcion === 'Motor corredera 1000 kg');
  const n = nuevos[0];
  const viejo = g.articuloConCoste('d1') || g.articuloDe('d1');
  return {
    creado: !!n, cuantosAntes, cuantosDespues: (g.S.articulos || []).length,
    codigo: n ? n.codigo : '', codigoViejo: viejo.codigo,
    token: n ? n.token : '', tokenViejo: viejo.token,
    foto: n ? n.foto_ruta : '', fotoVieja: viejo.foto_ruta,
    ean: n ? n.ean : null,
    existencias: n ? (g.existenciasDe(n.id) || {}).total : null,
  };
});
paso('al guardar, el duplicado se crea', guardada.creado,
  guardada.cuantosAntes + ' → ' + guardada.cuantosDespues + ' artículos');
paso('CON SU PROPIO CÓDIGO, no el del original',
  !!guardada.codigo && guardada.codigo !== guardada.codigoViejo,
  guardada.codigo + ' (el original: ' + guardada.codigoViejo + ')');
paso('y su propia etiqueta QR', !!guardada.token && guardada.token !== guardada.tokenViejo);
paso('LA FOTO SÍ SE COPIA, que es de lo que más trabajo ahorra',
  guardada.foto === guardada.fotoVieja && !!guardada.foto, guardada.foto);
paso('sin el código de barras del original', !guardada.ean, guardada.ean || '(vacío, bien)');
paso('Y SIN EXISTENCIAS: lo que hay en la estantería es otra cosa',
  !guardada.existencias, String(guardada.existencias));

/* ================================================================
   2. Duplicar un kit se lleva sus piezas
   ================================================================ */
bloque('Duplicar un kit');

const kitCopiado = await T(async () => {
  const g = window.__T;
  g.dlgArticulo('dk');
  await new Promise(r => setTimeout(r, 600));
  document.querySelector('[data-act="x-duplicar"]').click();
  await new Promise(r => setTimeout(r, 700));
  document.getElementById('x-desc').value = 'Kit corredera Erreka 1200';
  document.querySelector('#dlg-form [type="submit"]').click();
  await new Promise(r => setTimeout(r, 1600));
  const n = (g.S.articulos || []).find(x => x.descripcion === 'Kit corredera Erreka 1200');
  return { creado: !!n, esKit: n ? !!n.es_kit : false,
           piezas: n ? g.piezasDeKit(n.id).length : 0,
           piezasOriginal: g.piezasDeKit('dk').length,
           cantidades: n ? g.piezasDeKit(n.id).map(x => x.cantidad).sort() : [] };
});
paso('el kit duplicado se crea', kitCopiado.creado);
paso('y sigue siendo un kit', kitCopiado.esKit);
paso('Y SE LLEVA SUS TRES PIEZAS, que es el trabajo de verdad',
  kitCopiado.piezas === kitCopiado.piezasOriginal && kitCopiado.piezas === 3,
  kitCopiado.piezas + ' de ' + kitCopiado.piezasOriginal);
paso('con las mismas cantidades', JSON.stringify(kitCopiado.cantidades) === '[1,1,4]',
  JSON.stringify(kitCopiado.cantidades));

/* ================================================================
   3. Buscar las piezas escribiendo
   ================================================================ */
bloque('Buscar la pieza de un kit');

const buscador = await T(async () => {
  const g = window.__T;
  g.dlgArticulo('dk');
  await new Promise(r => setTimeout(r, 700));
  const campo = document.getElementById('x-pieza-busca');
  const sel = document.getElementById('x-pieza-nueva');
  return { hayCampo: !!campo, hayLista: !!sel,
           deSalida: sel ? sel.options.length : 0,
           cuenta: (document.getElementById('x-pieza-cuenta') || {}).textContent || '' };
});
paso('HAY UN CAMPO PARA BUSCAR LA PIEZA', buscador.hayCampo);
paso('y el desplegable de siempre sigue estando', buscador.hayLista);
paso('y dice cuántos artículos hay para elegir',
  /\d+ artículos para elegir/.test(buscador.cuenta), buscador.cuenta);

const filtrado = await T(async () => {
  const campo = document.getElementById('x-pieza-busca');
  campo.value = 'nice';
  campo.dispatchEvent(new Event('input', { bubbles:true }));
  await new Promise(r => setTimeout(r, 250));
  const sel = document.getElementById('x-pieza-nueva');
  return { textos: [...sel.options].map(o => o.text),
           cuenta: (document.getElementById('x-pieza-cuenta') || {}).textContent || '' };
});
paso('ESCRIBIENDO «nice» SOLO QUEDAN LOS DE ESA MARCA',
  filtrado.textos.filter(t => t && !/Elige/.test(t)).every(t => /Nice/.test(t)) &&
  filtrado.textos.some(t => /Mando bicanal/.test(t)),
  filtrado.textos.filter(t => !/Elige/.test(t)).join(' | '));
paso('y dice cuántos encajan', /encajan con «nice»/.test(filtrado.cuenta), filtrado.cuenta);

/* Por el código de la etiqueta, que es lo que se tiene delante. */
const porCodigo = await T(async () => {
  const campo = document.getElementById('x-pieza-busca');
  campo.value = 'MAT0004';
  campo.dispatchEvent(new Event('input', { bubbles:true }));
  await new Promise(r => setTimeout(r, 250));
  const sel = document.getElementById('x-pieza-nueva');
  return { elegido: sel.value, textos: [...sel.options].map(o => o.text) };
});
paso('y también se busca por el código de la etiqueta',
  porCodigo.textos.some(t => /fotocélulas/i.test(t)), porCodigo.textos.join(' | '));
paso('y si solo queda uno, se elige solo', !!porCodigo.elegido);

const sinNada = await T(async () => {
  const campo = document.getElementById('x-pieza-busca');
  campo.value = 'zzzqqq';
  campo.dispatchEvent(new Event('input', { bubbles:true }));
  await new Promise(r => setTimeout(r, 250));
  return { textos: [...document.getElementById('x-pieza-nueva').options].map(o => o.text),
           cuenta: (document.getElementById('x-pieza-cuenta') || {}).textContent || '' };
});
paso('y si no encaja nada, lo dice en vez de dejar la lista muda',
  /Nada encaja/.test(sinNada.textos.join(' ')) || /Ninguno/.test(sinNada.cuenta),
  sinNada.cuenta);

/* ================================================================
   4. Lo escrito se conserva al añadir
   ================================================================
   Montando un kit se añaden cinco o seis piezas seguidas, casi siempre
   de la misma marca. Volver a teclearla cada vez es justo lo que
   David decía que se le hacía difícil. */
bloque('Añadir varias sin volver a teclear');

const traAnadir = await T(async () => {
  const g = window.__T;
  const campo = document.getElementById('x-pieza-busca');
  campo.value = 'erreka';
  campo.dispatchEvent(new Event('input', { bubbles:true }));
  await new Promise(r => setTimeout(r, 250));
  const sel = document.getElementById('x-pieza-nueva');
  const elegido = [...sel.options].find(o => /1200 kg/.test(o.text));
  sel.value = elegido.value;
  document.getElementById('x-pieza-uds').value = '1';
  await g.anadirPiezaKit('dk');
  await new Promise(r => setTimeout(r, 1000));
  const campo2 = document.getElementById('x-pieza-busca');
  return { sigueElCampo: !!campo2, texto: campo2 ? campo2.value : '',
           enfocado: document.activeElement === campo2,
           opciones: [...document.getElementById('x-pieza-nueva').options].map(o => o.text),
           piezas: g.piezasDeKit('dk').length };
});
paso('la pieza se añade', traAnadir.piezas === 4, traAnadir.piezas + ' piezas');
paso('EL CAMPO DE BUSCAR SIGUE AHÍ después de añadir', traAnadir.sigueElCampo);
paso('Y CONSERVA LO ESCRITO, sin volver a teclear la marca',
  traAnadir.texto === 'erreka', traAnadir.texto);
paso('con el filtro puesto todavía',
  traAnadir.opciones.filter(t => t && !/Elige|Nada/.test(t)).every(t => /Erreka/.test(t)),
  traAnadir.opciones.filter(t => !/Elige/.test(t)).join(' | '));
paso('y la que acaba de añadirse ya no sale para elegir otra vez',
  !traAnadir.opciones.some(t => /1200 kg/.test(t)));
paso('y el cursor vuelve al buscador, listo para la siguiente', traAnadir.enfocado);

console.log('\n'+ok+' bien, '+mal+' mal.');
const graves = errores.filter(x => !/fonts\.googleapis|ERR_TUNNEL|ERR_NAME|net::ERR|provocado por la prueba/.test(x));
if (graves.length) console.log('Errores de JavaScript:\n'+graves.join('\n'));
else console.log('Sin errores de JavaScript.');
await nav.close();
process.exit(mal || graves.length ? 1 : 0);
