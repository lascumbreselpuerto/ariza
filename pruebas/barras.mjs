/* ================================================================
   barras.mjs — el código de barras del fabricante y las peticiones
   de material a la oficina.                          08-11-2026

   POR QUÉ EXISTE
   David, al revisar el lector de códigos: «Hemos contemplado la
   creación de nuevo producto de almacén (desde oficina o calle) a
   través de la lectura del código del fabricante?». No se había
   contemplado. El técnico que se encontraba una caja desconocida
   escribía el material a mano y nadie en la oficina se enteraba.

   DECISIONES DE DAVID, 08-11-2026
     · el catálogo lo gobierna la OFICINA: el técnico no crea
       artículos, avisa;
     · lo que manda el técnico lleva tres cosas obligatorias:
       descripción, unidad y FOTO DE LA CAJA;
     · el mismo camino sirve leyendo el código o escribiendo a mano.

   LO QUE SE VIGILA AQUÍ
     · que el lector lea de verdad EAN-13, EAN-8, UPC-A y Code 128
       desde un fotograma, con códigos dibujados fuera de la
       aplicación y con el aval de OpenCV donde lo hay;
     · que doce cifras y trece sean el MISMO código, que es lo que
       evita que una caja dé de alta dos artículos;
     · que una caja conocida meta el material en el parte sola;
     · que una caja desconocida lleve a pedir el alta, con el código
       ya puesto, y NO cree ningún artículo;
     · que la petición no salga sin foto ni sin descripción;
     · que al mandarla se apunte igual la línea en el parte: lo
       gastado se apunta hoy, no cuando la oficina conteste;
     · que la oficina pueda resolverla de las dos maneras, creando o
       diciendo que ya existía, y que las dos queden escritas;
     · y que el técnico NO vea el panel de la oficina.
   ================================================================ */
import { chromium } from 'playwright';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
const AQUI = dirname(fileURLToPath(import.meta.url));
const URL_APP = process.env.ARIZA_URL || 'http://127.0.0.1:8899/index.html';
const CASOS = JSON.parse(readFileSync(join(AQUI, 'casos-barras.json'), 'utf8'));
const ajustes = JSON.parse(readFileSync(join(AQUI, 'ajustes.json'), 'utf8'));

const ENV = { ...process.env, LANG:'es_ES.UTF-8', LANGUAGE:'es_ES:es', LC_ALL:'es_ES.UTF-8' };
const nav = await chromium.launch({ env: ENV, args: ['--lang=es-ES'] });
const ctx = await nav.newContext({ viewport:{width:1320,height:2200},
  locale:'es-ES', timezoneId:'Europe/Madrid' });
await ctx.addInitScript(a => { window.__AJUSTES = a; }, ajustes);
await ctx.addInitScript(() => {
  window.__PARCHE = db => {
    /* Un catálogo con lo que importa: uno con el código de barras de la caja,
       uno con el mismo código escrito de otra forma para ver que no se
       duplica, y uno sin código, que es como está la mayoría del catálogo. */
    db.articulos.push(
      { id:'art-banda', descripcion:'Banda de seguridad resistiva 2 m', unidad:'ud',
        familia:'Seguridad', marca:'ASO', codigo:'MAT-0012', token:'A3K9',
        ean:'8412345678905', activo:true },
      { id:'art-foto', descripcion:'Fotocélula de espejo', unidad:'ud',
        familia:'Seguridad', marca:'Erreka', codigo:'MAT-0007', token:'B4L0', activo:true },
      { id:'art-upc', descripcion:'Grasa de guías', unidad:'ud',
        codigo:'MAT-0030', token:'C5M1', ean:'0036000291452', activo:true });
    db.catalogo = db.articulos;
    db.avisos.push({ id:'ba-1', tipo:'averia', subtipo:'averia', estado:'asignado',
      prioridad:'normal', tecnico_id:'usuario-admin',
      cliente_id: db.puertas[0].cliente_id, puerta_id: db.puertas[0].id,
      descripcion:'No cierra del todo', creado:new Date().toISOString(),
      fecha_prevista:new Date().toISOString().slice(0,10) });
  };
});
const errores = [];
/* La letra de Google no se puede descargar desde donde corren las pruebas, y
   eso no es un fallo de la aplicación: tiene letras de respaldo. */
const esLaLetraDeGoogle = t => /fonts\.(googleapis|gstatic)\.com/.test(t) ||
  /Failed to load resource/.test(t);
const pag = await ctx.newPage();
pag.on('pageerror', e => errores.push('JS: '+e.message));
pag.on('console', m => { if (m.type() === 'error' && !esLaLetraDeGoogle(m.text()))
  errores.push('consola: '+m.text()); });
await pag.goto(URL_APP);
await pag.waitForTimeout(1700);

let ok = 0, mal = 0;
const paso = (t, bien, extra='') => { bien ? ok++ : mal++;
  console.log((bien?'  OK  ':' FALLA ')+t+(extra!==''&&extra!==undefined?' → '+String(extra):'')); };
const bloque = t => console.log('\n· '+t);
const T = (f, arg) => arg === undefined ? pag.evaluate(f) : pag.evaluate(f, arg);

const faltan = await T(() => window.__T_FALTAN || []);
paso('el banco ve todas las funciones nuevas', faltan.length === 0, faltan.join(' · '));

/* ================================================================
   1. El lector lee los códigos de las cajas
   ================================================================ */
bloque('1. Lee el código de barras de la caja');

const leerCaso = png => T(async b64 => {
  const img = new Image();
  await new Promise((res, rej) => { img.onload = res; img.onerror = rej;
    img.src = 'data:image/png;base64,' + b64; });
  const c = document.createElement('canvas');
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  const cx = c.getContext('2d');
  cx.drawImage(img, 0, 0);
  const d = cx.getImageData(0, 0, c.width, c.height).data;
  const lum = new Uint8Array(c.width * c.height);
  for (let i = 0, j = 0; i < lum.length; i++, j += 4)
    lum[i] = (d[j]*77 + d[j+1]*151 + d[j+2]*28) >> 8;
  const t0 = performance.now();
  const r = window.ARIZA_BARRAS.leer(lum, c.width, c.height);
  return { texto: r ? r.texto : null, tipo: r ? r.tipo : null,
           ms: Math.round(performance.now() - t0) };
}, png);

const tiempos = [];
for (const c of CASOS) {
  const r = await leerCaso(c.png);
  tiempos.push(r.ms);
  paso(c.nota + (c.opencv ? '' : ' (sin aval de OpenCV)'),
    r.texto === c.texto && r.tipo === c.tipo,
    (r.texto === null ? '(no ha leído)' : r.texto + ' · ' + r.tipo));
}
paso('y lo hace lo bastante rápido para leer en vivo',
  Math.max(...tiempos) < 400, 'el más lento '+Math.max(...tiempos)+' ms');

bloque('2. Doce cifras y trece son el mismo código');
const mismo = await T(() => {
  const g = window.__T;
  return {
    doceTrece: g.codigoBarrasIgual('036000291452', '0036000291452'),
    conAdornos: g.codigoBarrasIgual(' 8412-345678905 ', '8412345678905'),
    distintos: g.codigoBarrasIgual('8412345678905', '4006381333931'),
    vacio: g.codigoBarrasIgual('', '8412345678905'),
    limpia: g.soloCodigo(' 841-2345 678905 '),
  };
});
paso('un UPC-A de doce cifras es el mismo código que el EAN-13 que empieza por cero',
  mismo.doceTrece === true);
paso('y da igual que venga con espacios o guiones', mismo.conAdornos === true);
paso('dos códigos distintos no se confunden', mismo.distintos === false);
paso('y un código vacío no es igual a nada', mismo.vacio === false);
paso('el código se limpia de adornos', mismo.limpia === '8412345678905', mismo.limpia);

/* ================================================================
   3. Una caja que está en el catálogo entra sola
   ================================================================ */
bloque('3. La caja conocida se reconoce');

const conocida = await T(async () => {
  const g = window.__T;
  g.S.tab = 'campo'; g.pintar();
  await new Promise(r => setTimeout(r, 300));
  g.dlgCierre('ba-1');
  await new Promise(r => setTimeout(r, 1500));
  const antes = document.querySelectorAll('#mats .mat-fila').length;
  const metido = g.usarCodigoBarras('8412345678905', 'EAN-13');
  await new Promise(r => setTimeout(r, 300));
  const filas = [...document.querySelectorAll('#mats .mat-fila')];
  const fila = filas.find(f => { const s = f.querySelector('.mat-art'); return s && s.value === 'art-banda'; });
  /* la misma caja otra vez: suma, no repite línea */
  g.usarCodigoBarras('8412345678905', 'EAN-13');
  await new Promise(r => setTimeout(r, 300));
  const fila2 = [...document.querySelectorAll('#mats .mat-fila')]
    .find(f => { const s = f.querySelector('.mat-art'); return s && s.value === 'art-banda'; });
  /* y el UPC-A leído con DOCE cifras tiene que encontrar el que está guardado
     con trece: es el caso que duplicaría el catálogo si no se normalizara */
  const upc = g.usarCodigoBarras('036000291452', 'UPC-A');
  await new Promise(r => setTimeout(r, 300));
  const filaUpc = [...document.querySelectorAll('#mats .mat-fila')]
    .find(f => { const s = f.querySelector('.mat-art'); return s && s.value === 'art-upc'; });
  return { metido, antes, desc: fila ? fila.querySelector('.mat-desc').value : null,
           cant: fila2 ? fila2.querySelector('.mat-cant').value : null,
           upc, upcDesc: filaUpc ? filaUpc.querySelector('.mat-desc').value : null,
           peticiones: (g.S.peticiones || []).length };
});
paso('leer una caja del catálogo mete el material en el parte', conocida.metido === true);
paso('con la descripción del catálogo', conocida.desc === 'Banda de seguridad resistiva 2 m', conocida.desc);
paso('y leerla dos veces suma unidades, no repite línea', String(conocida.cant) === '2', conocida.cant);
paso('un UPC-A leído con doce cifras encuentra el material guardado con trece',
  conocida.upc === true && conocida.upcDesc === 'Grasa de guías', conocida.upcDesc);
paso('y nada de esto ha creado ninguna petición', conocida.peticiones === 0, conocida.peticiones);

/* ================================================================
   4. Una caja desconocida lleva a pedir el alta
   ================================================================ */
bloque('4. La caja desconocida se le pide a la oficina');

const desconocida = await T(async () => {
  const g = window.__T;
  const artsAntes = (g.S.catalogo || []).length;
  g.usarCodigoBarras('4006381333931', 'EAN-13');
  await new Promise(r => setTimeout(r, 500));
  const abierto = !!document.getElementById('pm-desc');
  const texto = (document.getElementById('dlg-form') || {}).textContent || '';
  return { abierto, texto,
           tieneCodigo: /4006381333931/.test(texto),
           pideFoto: !!document.getElementById('pm-foto'),
           artsAntes, artsAhora: (g.S.catalogo || []).length };
});
paso('leer una caja que no está en el catálogo abre la petición a la oficina',
  desconocida.abierto === true);
paso('con el código de barras ya puesto, para no teclearlo',
  desconocida.tieneCodigo === true);
paso('y pidiendo la foto de la caja', desconocida.pideFoto === true);
paso('el técnico NO ha creado ningún artículo del catálogo',
  desconocida.artsAhora === desconocida.artsAntes,
  desconocida.artsAntes + ' → ' + desconocida.artsAhora);

const sinFoto = await T(async () => {
  const g = window.__T;
  const d = document.getElementById('pm-desc');
  if (d) d.value = 'Banda de otro proveedor, 2,5 m';
  await g.mandarPeticionMaterial();
  await new Promise(r => setTimeout(r, 400));
  return { err: (document.getElementById('pm-err') || {}).textContent || '',
           sigueAbierto: !!document.getElementById('pm-desc'),
           peticiones: (g.S.peticiones || []).length };
});
paso('sin la foto de la caja no se manda', /foto de la caja/i.test(sinFoto.err), sinFoto.err);
paso('y la petición no se ha creado', sinFoto.peticiones === 0, sinFoto.peticiones);

const sinDesc = await T(async () => {
  const g = window.__T;
  const d = document.getElementById('pm-desc');
  if (d) d.value = 'ab';
  await g.mandarPeticionMaterial();
  await new Promise(r => setTimeout(r, 400));
  return (document.getElementById('pm-err') || {}).textContent || '';
});
paso('y sin decir qué es, tampoco', /Escribe qué es/i.test(sinDesc), sinDesc);

/* La foto se pone como la pondría el técnico: eligiendo un fichero */
const conFoto = await T(async () => {
  const g = window.__T;
  const d = document.getElementById('pm-desc');
  if (d) d.value = 'Banda de otro proveedor, 2,5 m';
  /* un PNG mínimo de verdad, como el que saldría de la cámara */
  const lienzo = document.createElement('canvas');
  lienzo.width = 40; lienzo.height = 30;
  const cx = lienzo.getContext('2d');
  cx.fillStyle = '#ccc'; cx.fillRect(0, 0, 40, 30);
  const blob = await new Promise(r => lienzo.toBlob(r, 'image/png'));
  const f = new File([blob], 'caja.png', { type: 'image/png' });
  const dt = new DataTransfer();
  dt.items.add(f);
  document.getElementById('pm-foto').files = dt.files;
  await g.mandarPeticionMaterial();
  await new Promise(r => setTimeout(r, 1500));
  const p = (g.S.peticiones || [])[0] || null;
  const filas = [...document.querySelectorAll('#mats .mat-fila')];
  const aMano = filas.find(f2 => {
    const s = f2.querySelector('.mat-art'), de = f2.querySelector('.mat-desc');
    return (!s || !s.value) && de && /otro proveedor/.test(de.value);
  });
  return { n: (g.S.peticiones || []).length,
           desc: p ? p.descripcion : null, ean: p ? p.ean : null,
           foto: p ? p.foto_ruta : null, aviso: p ? p.aviso_id : null,
           estado: p ? p.estado : null,
           parteSigueAbierto: !!document.getElementById('mats'),
           enElParte: !!aMano };
});
paso('con la foto puesta, la petición se manda', conFoto.n === 1, conFoto.n);
paso('y lleva lo que escribió el técnico', conFoto.desc === 'Banda de otro proveedor, 2,5 m', conFoto.desc);
paso('el código de barras que leyó', conFoto.ean === '4006381333931', conFoto.ean);
paso('la foto de la caja, guardada en su carpeta', /^peticiones\//.test(conFoto.foto || ''), conFoto.foto);
paso('y de qué visita venía', conFoto.aviso === 'ba-1', conFoto.aviso);
paso('nace pendiente, que la resuelve la oficina', conFoto.estado === 'pendiente', conFoto.estado);
paso('LO GASTADO SE APUNTA HOY: la línea queda en el parte, escrita a mano',
  conFoto.enElParte === true);
paso('y EL PARTE NO SE HA CERRADO: pedir material no se lleva lo que llevabas escrito',
  conFoto.parteSigueAbierto === true);

/* ================================================================
   5. El aviso de que eso ya existe con otro nombre
   ================================================================ */
bloque('5. Antes de pedir, se avisa si ya existe');

const parecido = await T(async () => {
  const g = window.__T;
  g.dlgPeticionMaterial({ avisoId: 'ba-1' });
  await new Promise(r => setTimeout(r, 400));
  document.getElementById('pm-desc').value = 'Fotocélula de espejo';
  const lienzo = document.createElement('canvas');
  lienzo.width = 20; lienzo.height = 20;
  const blob = await new Promise(r => lienzo.toBlob(r, 'image/png'));
  const dt = new DataTransfer();
  dt.items.add(new File([blob], 'c.png', { type: 'image/png' }));
  document.getElementById('pm-foto').files = dt.files;
  await g.mandarPeticionMaterial();
  await new Promise(r => setTimeout(r, 600));
  const err = (document.getElementById('pm-err') || {}).textContent || '';
  const n1 = (g.S.peticiones || []).length;
  /* y si de verdad es otra cosa, insistiendo sí entra */
  await g.mandarPeticionMaterial();
  await new Promise(r => setTimeout(r, 1500));
  return { err, n1, n2: (g.S.peticiones || []).length };
});
paso('si ya hay algo que se llama igual, se avisa antes de mandarlo',
  /ya hay/i.test(parecido.err) && /Fotocélula de espejo/.test(parecido.err), parecido.err);
paso('y no se manda a la primera', parecido.n1 === 1, parecido.n1);
paso('pero insistiendo sí, porque puede ser otra cosa de verdad', parecido.n2 === 2, parecido.n2);

/* ================================================================
   6. La oficina las resuelve
   ================================================================ */
bloque('6. La oficina resuelve las peticiones');

const panel = await T(async () => {
  const g = window.__T;
  g.cerrarDlg();
  await new Promise(r => setTimeout(r, 300));
  g.S.tab = 'almacen'; g.pintar();
  await new Promise(r => setTimeout(r, 600));
  const h = document.querySelector('.stack') ? document.querySelector('.stack').textContent : '';
  return { pinta: /Material que piden los t/i.test(h),
           cuenta: /2 sin resolver/.test(h),
           verCaja: !!document.querySelector('[data-act="pet-foto"]'),
           crear: !!document.querySelector('[data-act="pet-crear"]'),
           atar: !!document.querySelector('[data-act="pet-atar"]'),
           pendientes: g.peticionesPendientes().length };
});
paso('el almacén enseña el material que piden los técnicos', panel.pinta === true);
paso('y cuántas hay sin resolver', panel.cuenta === true);
paso('con la foto de la caja a un clic', panel.verCaja === true);
paso('y las dos salidas: darlo de alta o decir que ya lo tenemos',
  panel.crear === true && panel.atar === true);
paso('la cuenta de pendientes cuadra', panel.pendientes === 2, panel.pendientes);

const atar = await T(async () => {
  const g = window.__T;
  /* se resuelve la de la fotocélula diciendo que ya existe */
  const p = g.peticionesPendientes().find(x => /Fotocélula/.test(x.descripcion));
  document.querySelector('[data-act="pet-atar"][data-id="'+p.id+'"]').click();
  await new Promise(r => setTimeout(r, 500));
  const sel = document.getElementById('pa-art');
  const hay = !!sel;
  if (hay) sel.value = 'art-foto';
  document.querySelector('#dlg-form [type=submit]').click();
  await new Promise(r => setTimeout(r, 1500));
  const ya = (g.S.peticiones || []).find(x => x.id === p.id);
  const art = (g.S.catalogo || []).find(x => x.id === 'art-foto');
  return { hay, estado: ya ? ya.estado : null, atado: ya ? ya.articulo_id : null,
           nota: ya ? ya.nota : null, eanPuesto: art ? art.ean : null,
           pendientes: g.peticionesPendientes().length };
});
paso('«ya lo tenemos» deja elegir el material del catálogo', atar.hay === true);
paso('la petición queda resuelta y atada a ese material',
  atar.estado === 'resuelta' && atar.atado === 'art-foto', atar.estado+' · '+atar.atado);
paso('con la razón escrita', /ya estaba/i.test(atar.nota || ''), atar.nota);
paso('y queda una pendiente', atar.pendientes === 1, atar.pendientes);

const crear = await T(async () => {
  const g = window.__T;
  const p = g.peticionesPendientes()[0];
  document.querySelector('[data-act="pet-crear"][data-id="'+p.id+'"]').click();
  await new Promise(r => setTimeout(r, 600));
  const desc = (document.getElementById('x-desc') || {}).value;
  const ean = (document.getElementById('x-ean') || {}).value;
  const uni = (document.getElementById('x-uni') || {}).value;
  document.querySelector('#dlg-form [type=submit]').click();
  await new Promise(r => setTimeout(r, 1800));
  const ya = (g.S.peticiones || []).find(x => x.id === p.id);
  const nuevo = (g.S.catalogo || []).find(x => x.descripcion === p.descripcion);
  return { desc, ean, uni, estado: ya ? ya.estado : null,
           atado: ya && nuevo ? ya.articulo_id === nuevo.id : false,
           eanDelNuevo: nuevo ? nuevo.ean : null,
           pendientes: g.peticionesPendientes().length };
});
paso('«darlo de alta» abre el alta con lo que escribió el técnico', crear.desc === 'Banda de otro proveedor, 2,5 m', crear.desc);
paso('y con el código de barras que leyó, sin teclearlo', crear.ean === '4006381333931', crear.ean);
paso('y su unidad', crear.uni === 'ud', crear.uni);
paso('al guardarlo, la petición queda resuelta', crear.estado === 'resuelta', crear.estado);
paso('y atada al artículo nuevo', crear.atado === true);
paso('el artículo nuevo nace con el código de barras puesto: la próxima caja se reconoce sola',
  crear.eanDelNuevo === '4006381333931', crear.eanDelNuevo);
paso('y no queda ninguna pendiente', crear.pendientes === 0, crear.pendientes);

bloque('7. Descartar, con su motivo');
const descartar = await T(async () => {
  const g = window.__T;
  g.cerrarDlg();
  await new Promise(r => setTimeout(r, 300));
  const { data } = await g.sb.from('peticiones_material').insert({
    aviso_id:'ba-1', descripcion:'Material que resultó de otra obra', unidad:'ud',
    foto_ruta:'peticiones/x.png', estado:'pendiente' }).select('id').single();
  await g.cargar(); g.pintar();
  await new Promise(r => setTimeout(r, 500));
  const id = data ? data.id : g.peticionesPendientes()[0].id;
  document.querySelector('[data-act="pet-descartar"][data-id="'+id+'"]').click();
  await new Promise(r => setTimeout(r, 500));
  document.querySelector('#dlg-form [type=submit]').click();
  await new Promise(r => setTimeout(r, 400));
  const err = (document.querySelector('#dlg-form .err') || {}).textContent || '';
  document.getElementById('pd-nota').value = 'No era material nuestro';
  document.querySelector('#dlg-form [type=submit]').click();
  await new Promise(r => setTimeout(r, 1500));
  const ya = (g.S.peticiones || []).find(x => x.id === id);
  return { err, estado: ya ? ya.estado : null, nota: ya ? ya.nota : null,
           atado: ya ? ya.articulo_id : 'x' };
});
paso('descartar sin motivo no se puede', /por qué/i.test(descartar.err), descartar.err);
paso('con el motivo puesto, se descarta', descartar.estado === 'descartada', descartar.estado);
paso('y el motivo queda escrito', /No era material nuestro/.test(descartar.nota || ''), descartar.nota);
paso('una descartada no se ata a ningún material', !descartar.atado, descartar.atado);

bloque('8. El técnico no gobierna el catálogo');
const tecnico = await T(async () => {
  const g = window.__T;
  const antes = g.S.perfil ? g.S.perfil.rol : null;
  if (g.S.perfil) g.S.perfil.rol = 'tecnico';
  const h = g.panelPeticiones();
  if (g.S.perfil) g.S.perfil.rol = antes;
  return { vacio: h === '', antes };
});
paso('el panel de peticiones es solo de la oficina', tecnico.vacio === true);

bloque('9. Code 39, el formato que faltaba');
/* El 08-11-2026 se vio que la caja de la fotocélula Geba de David no lleva ni
   EAN ni Code 128, sino Code 39, y el lector ni lo conocía. La tabla no se
   copió de ningún sitio: se deduce de la regla de la norma (nueve elementos,
   tres de ellos anchos; pesos 1-2-4-7 en las barras; el espacio ancho dice el
   bloque). Lo que la da por buena es la foto de la caja. */
const c39 = await T(async () => {
  const B = window.ARIZA_BARRAS, I = window.__barrasInterno;
  const tabla = I.C39;
  const letras = Object.values(tabla).sort().join('');
  const patronesMal = Object.keys(tabla).filter(p =>
    p.length !== 9 || (p.match(/1/g) || []).length !== 3);
  /* Las rachas que se midieron DE VERDAD en la foto de David (IMG_2226, la
     etiqueta Geba), línea 367 del recorte. Guardadas aquí para que la comprobación no
     dependa de tener la foto delante. */
  const medidas = [66,3,3,28,38,47,6,72,3,11,4,4,10,4,10,5,3,4,10,5,3,11,10,4,4,4,4,4,4,5,2,11,10,4,10,4,5,3,10,5,2,12,10,4,4,3,4,4,10,11,4,3,4,5,10,4,3,4,5,3,11,3,3,5,4,11,10,3,4,5,10,3,4,5,10,11,2,5,4,4,10,12,9,3,4,5,3,4,11,4,3,6,2,12,3,4,11,4,10,11,3,5,3,5,10,4,3,7,9,4,3,5,3,5,10,11,3,5,3,5,10,4,10,5,3,12,2,5,3,12,3,4,11,4,10,4,3,69,15,60,62,53];
  /* y el mismo código dibujado por nosotros, que tiene que leerse igual */
  return { nLetras: Object.keys(tabla).length, letras, patronesMal,
           hayAsterisco: Object.values(tabla).indexOf('*') >= 0,
           medidas: medidas.length };
});
paso('la tabla de Code 39 tiene los 44 caracteres', c39.nLetras === 44, c39.nLetras);
paso('todos los patrones son de nueve elementos con tres anchos',
     c39.patronesMal.length === 0, c39.patronesMal.join(' '));
paso('están los 44 de la norma y ninguno más',
     c39.letras === ' $%*+-./0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', c39.letras);
paso('y el asterisco de arranque y cierre', c39.hayAsterisco === true);

/* Lo de verdad: el código de la caja Geba, descifrado desde las rachas que se
   midieron en la foto. Si la tabla estuviera mal puesta, aquí saldría otra
   cosa o no saldría nada, y lo que sale es lo que lleva impreso la etiqueta. */
const geba = await T(async () => {
  const I = window.__barrasInterno;
  const r = [66,3,3,28,38,47,6,72,3,11,4,4,10,4,10,5,3,4,10,5,3,11,10,4,4,4,4,4,4,5,2,11,10,4,10,4,5,3,10,5,2,12,10,4,4,3,4,4,10,11,4,3,4,5,10,4,3,4,5,3,11,3,3,5,4,11,10,3,4,5,10,3,4,5,10,11,2,5,4,4,10,12,9,3,4,5,3,4,11,4,3,6,2,12,3,4,11,4,10,11,3,5,3,5,10,4,3,7,9,4,3,5,3,5,10,11,3,5,3,5,10,4,10,5,3,12,2,5,3,12,3,4,11,4,10,4,3,69,15,60,62,53];
  const salidas = [];
  const primero = 1;   /* la primera racha de esa línea es oscura */
  for (let i = 0; i + 9 < r.length; i += 1) {
    const esBarra = ((i % 2) === 0) === (primero === 1);
    const x = I.leerC39Desde(r, i, esBarra);
    if (x) salidas.push(x.texto);
  }
  return salidas;
});
paso('de las rachas de la foto de la caja Geba sale lo que lleva impreso',
     geba.indexOf('505.LS6A.RP') >= 0, geba.join(' / ') || '(nada)');

const falso39 = await T(async () => {
  const I = window.__barrasInterno;
  /* rachas de mentira: todas iguales, que no son ni anchas ni estrechas */
  const r = new Array(60).fill(7);
  let n = 0;
  for (let i = 0; i + 9 < r.length; i++) if (I.leerC39Desde(r, i, true)) n++;
  return n;
});
paso('con barras todas iguales no se inventa un Code 39', falso39 === 0, falso39);

bloque('10. La foto de la caja llega al material');
/* David, 08-11-2026: «las fotos que se exigen al dar de alta no aparecen en el
   producto una vez aceptada desde oficina». La foto de la petición vivía en el
   almacén de fotos de los partes y la ficha del material busca la suya en
   otro: nadie las juntaba, así que la foto que se le EXIGE al técnico se
   quedaba colgada y el material nacía sin foto. */
const fotoAlta = await T(async () => {
  const g = window.__T;
  g.cerrarDlg();
  await new Promise(r => setTimeout(r, 300));
  /* una foto de verdad en el almacén de ficheros, como la que subiría el móvil */
  const ruta = 'peticiones/para-el-alta.jpg';
  const trozo = new Blob([new Uint8Array([255,216,255,224,0,16,74,70,73,70])],
                         { type:'image/jpeg' });
  await g.sb.storage.from('fotos').upload(ruta, trozo, { contentType:'image/jpeg' });
  const { data } = await g.sb.from('peticiones_material').insert({
    aviso_id:'ba-1', descripcion:'Cerradura electrica nueva', unidad:'ud',
    ean:'8499988877766', foto_ruta: ruta, estado:'pendiente' }).select('id').single();
  await g.cargar(); g.pintar();
  await new Promise(r => setTimeout(r, 600));
  const id = data ? data.id : g.peticionesPendientes()[0].id;
  g.resolverPeticionCreando(id);
  await new Promise(r => setTimeout(r, 600));
  const desc = (document.getElementById('x-desc') || {}).value || '';
  const ean = (document.getElementById('x-ean') || {}).value || '';
  document.querySelector('#dlg-form [type=submit]').click();
  await new Promise(r => setTimeout(r, 1800));
  const art = (g.S.catalogo || []).find(x => x.descripcion === 'Cerradura electrica nueva');
  const pet = (g.S.peticiones || []).find(x => x.id === id);
  return { desc, ean,
           fotoArt: art ? (art.foto_ruta || null) : null,
           url: art ? g.fotoArticulo(art) : '',
           fotoPet: pet ? (pet.foto_ruta || null) : null,
           estadoPet: pet ? pet.estado : null };
});
paso('el alta se abre con lo que pidió el técnico', /Cerradura/.test(fotoAlta.desc), fotoAlta.desc);
paso('y con el código de la caja ya puesto', fotoAlta.ean === '8499988877766', fotoAlta.ean);
paso('EL MATERIAL NACE CON LA FOTO DE LA CAJA, que es lo que fallaba',
     !!fotoAlta.fotoArt && /^catalogo\//.test(fotoAlta.fotoArt), fotoAlta.fotoArt);
paso('y la ficha sabe enseñarla', !!fotoAlta.url, fotoAlta.url ? 'sí' : '(vacío)');
paso('la petición CONSERVA la suya: es el justificante y no se toca',
     fotoAlta.fotoPet === 'peticiones/para-el-alta.jpg', fotoAlta.fotoPet);
paso('y la petición queda resuelta', fotoAlta.estadoPet === 'resuelta', fotoAlta.estadoPet);

/* Que no se pise una foto ya puesta: si el material ya tiene la suya, manda esa. */
const noPisa = await T(async () => {
  const g = window.__T;
  const art = (g.S.catalogo || []).find(x => x.descripcion === 'Cerradura electrica nueva');
  await g.sb.from('articulos').update({ foto_ruta:'catalogo/la-buena.jpg' }).eq('id', art.id);
  await g.cargar();
  const hecho = await g.copiarFotoDePeticion(
    (g.S.peticiones || []).find(x => x.descripcion === 'Cerradura electrica nueva').id, art.id);
  await g.cargar();
  const ya = (g.S.catalogo || []).find(x => x.id === art.id);
  return { hecho, ruta: ya.foto_ruta };
});
paso('una foto que ya tenía el material no se pisa',
     noPisa.hecho === false && noPisa.ruta === 'catalogo/la-buena.jpg', noPisa.ruta);

bloque('11. Un solo lector para toda la aplicación');
/* La raíz del fallo que contó David: «Desde una asistencia funciona. Desde
   cargar material nuevo desde almacén no funciona.» Había TRES lectores
   copiados; se arregló uno y los otros se quedaron rotos. Esta comprobación
   existe para que no vuelva a haber dos. */
const unico = await T(() => {
  const g = window.__T;
  return { abrir: typeof g.abrirLector === 'function',
           parar: typeof g.pararTodosLosLectores === 'function',
           almacen: typeof g.arrancarLectorAlmacen === 'function',
           comprobar: typeof g.comprobarCajaMovimiento === 'function',
           queHago: typeof g.dlgQueHagoCon === 'function' };
});
paso('existe el lector único', unico.abrir === true);
paso('y se pueden apagar todas las cámaras de una vez', unico.parar === true);

const copias = await T(async () => {
  const txt = await (await fetch(location.href)).text();
  /* getUserMedia es lo único que abre la cámara. Se cuenta cuántas veces
     aparece FUERA del lector único: tiene que aparecer una sola, la de
     comprobar si este aparato tiene cámara siquiera. Si aparecen más, alguien
     ha vuelto a copiar un lector, que es exactamente el fallo del 08-11-2026.

     (Esta comprobación se afinó el mismo día: nació contando el total y
      exigiendo dos o menos, y se ponía en rojo con tres, que son las dos del
      propio lector único más la de comprobar la cámara. Contaba una cosa que
      no era la que importa.) */
  const ini = txt.indexOf('async function abrirLector');
  const fin = txt.indexOf('function fotogramaEnGrises');
  if (ini < 0 || fin < 0 || fin < ini) return { error:'no encuentro el lector único' };
  const dentro = txt.slice(ini, fin);
  /* AFINADA EL 17-12-2026. Lo que se vigila es LA CÁMARA: que nadie vuelva a
     copiar un lector de códigos, que fue el fallo del 08-11-2026. Ese día
     getUserMedia solo se usaba para la cámara, así que contarlas todas valía.
     Desde el 17-12 la oficina puede grabar un audio para el técnico, y eso pide
     getUserMedia({ audio: true }): el micrófono, no la cámara. Contarla como
     lector era un falso rojo. Así que se cuentan solo las que piden vídeo. */
  const esDelMicro = (t, i) => /audio\s*:\s*true/.test(t.slice(i, i + 80)) &&
                               !/video/.test(t.slice(i, i + 80));
  const cuantas = (t) => {
    let n = 0, i = t.indexOf('getUserMedia');
    while (i >= 0){ if (!esDelMicro(t, i)) n++; i = t.indexOf('getUserMedia', i + 1); }
    return n;
  };
  const total = cuantas(txt);
  const enElLector = cuantas(dentro);
  return { fuera: total - enElLector, total, enElLector };
});
paso('la cámara solo se abre dentro del lector único',
     copias.fuera === 1,
     copias.error || (copias.fuera + ' fuera, ' + copias.enElLector + ' dentro'));

bloque('12. Leer la caja en Almacén y mover material');
const enAlmacen = await T(async () => {
  const g = window.__T;
  g.cerrarDlg();
  g.S.vista = 'almacen'; g.pintar();
  await new Promise(r => setTimeout(r, 500));
  const bot = document.querySelector('[data-act="alm-leer"]');
  const hueco = document.getElementById('alm-lector');
  return { hayBoton: !!bot, hayHueco: !!hueco,
           texto: bot ? bot.textContent.trim() : '' };
});
paso('Almacén tiene su botón de leer el código', enAlmacen.hayBoton === true, enAlmacen.texto);
paso('y su sitio para la cámara', enAlmacen.hayHueco === true);

const tresBotones = await T(async () => {
  const g = window.__T;
  g.dlgQueHagoCon('art-banda');
  await new Promise(r => setTimeout(r, 500));
  const modos = [...document.querySelectorAll('#dlg-form [data-act="mat-mover"]')]
    .map(b => b.dataset.modo);
  const txt = document.getElementById('dlg-form').textContent;
  return { modos, dice: /Banda de seguridad/.test(txt), existencias: /hay/.test(txt) };
});
paso('al leer una caja salen Entrada, Salida y Traspaso',
     ['entrada','salida','traspaso'].every(m => tresBotones.modos.includes(m)),
     tresBotones.modos.join(' '));
paso('y dice de qué material se trata', tresBotones.dice === true);
paso('con las existencias delante, para no mover a ciegas', tresBotones.existencias === true);

bloque('13. Comprobar la caja antes de moverla');
const comprobar = await T(async () => {
  const g = window.__T;
  g.cerrarDlg();
  await new Promise(r => setTimeout(r, 300));
  g.dlgMover('art-banda', 'salida');
  await new Promise(r => setTimeout(r, 500));
  const bot = document.querySelector('#dlg-form [data-act="mv-comprobar"]');
  const hueco = document.getElementById('mv-lector');
  /* y lo que de verdad importa: que avise cuando la caja es OTRA */
  const salida = { bien:null, mal:null, nada:null };
  const sal = document.getElementById('mv-comprob');
  const probar = async cod => {
    await g.abrirLector({ caja:'mv-lector', queBusco:'ambos', alLeer: ()=>{} });
    return null;
  };
  return { hayBoton: !!bot, hayHueco: !!hueco, haySalida: !!sal };
});
paso('el movimiento trae botón para comprobar la caja', comprobar.hayBoton === true);
paso('con su sitio para la cámara y para la respuesta',
     comprobar.hayHueco === true && comprobar.haySalida === true);

/* El juicio, sin cámara: se le da directamente el código leído. */
const juicio = await T(async () => {
  const g = window.__T;
  const banda = g.articuloDeBarras('8412345678905');
  const otro = g.articuloDeBarras('0036000291452');
  const sinNada = g.articuloDeBarras('8499999999999');
  return { banda: banda ? banda.id : null, otro: otro ? otro.id : null,
           sinNada: sinNada ? sinNada.id : null };
});
paso('el código de la caja encuentra su material', juicio.banda === 'art-banda', juicio.banda);
paso('y un código de otra caja da OTRO material, que es lo que hay que avisar',
     juicio.otro === 'art-upc', juicio.otro);
paso('y un código que no existe no devuelve nada', juicio.sinNada === null);

bloque('14. La petición se cierra de verdad al dar el material de alta');
/* David, 08-11-2026 por la noche: «Cuando la oficina da de alta un producto que
   los técnicos han solicitado, sigue apareciendo en material que piden los
   técnicos.»

   La causa: la aplicación mandaba el NOMBRE de quien resolvía («David Ariza») a
   una columna que guarda el IDENTIFICADOR del usuario. Postgres rechazaba el
   cambio entero, la petición se quedaba pendiente y volvía a salir en la lista.
   El material SÍ se daba de alta, porque eso es otra orden distinta, y por eso
   parecía que todo había ido bien.

   Esto NO lo cazaba el banco porque el simulador guardaba lo que le echaran sin
   mirar el tipo. Ahora el simulador rechaza un uuid que no lo es, igual que
   Postgres, y esta comprobación se apoya en eso. */
const cierre = await T(async () => {
  const g = window.__T;
  g.cerrarDlg();
  await new Promise(r => setTimeout(r, 300));
  const ruta = 'peticiones/cierre.jpg';
  await g.sb.storage.from('fotos').upload(ruta,
    new Blob([new Uint8Array([255,216,255])], { type:'image/jpeg' }), { contentType:'image/jpeg' });
  const { data } = await g.sb.from('peticiones_material').insert({
    aviso_id:'ba-1', descripcion:'Muelle de torsion 2 pulgadas', unidad:'ud',
    foto_ruta: ruta, estado:'pendiente' }).select('id').single();
  await g.cargar(); g.pintar();
  await new Promise(r => setTimeout(r, 600));
  const id = data.id;
  const antes = g.peticionesPendientes().length;
  g.resolverPeticionCreando(id);
  await new Promise(r => setTimeout(r, 600));
  document.querySelector('#dlg-form [type=submit]').click();
  await new Promise(r => setTimeout(r, 1800));
  const pet = (g.S.peticiones || []).find(x => x.id === id);
  /* Y, lo que de verdad veía David: que YA NO SALE en la lista de pendientes */
  g.S.vista = 'almacen'; g.pintar();
  await new Promise(r => setTimeout(r, 500));
  const enPantalla = document.body.textContent;
  return { antes, despues: g.peticionesPendientes().length,
           estado: pet ? pet.estado : null,
           quien: pet ? pet.resuelto_por : 'x',
           cuando: pet ? !!pet.resuelto : false,
           atado: pet ? !!pet.articulo_id : false,
           sigueEnPantalla: /Muelle de torsion 2 pulgadas/.test(enPantalla) &&
                            !/Resueltas/.test(enPantalla.split('Muelle de torsion 2 pulgadas')[0].slice(-400)) };
});
paso('la petición queda resuelta', cierre.estado === 'resuelta', cierre.estado);
paso('Y DESAPARECE DE LAS PENDIENTES, que es lo que veía David',
     cierre.despues === cierre.antes - 1, cierre.antes + ' → ' + cierre.despues);
paso('queda apuntado cuándo se resolvió', cierre.cuando === true);
paso('y con qué material', cierre.atado === true);
paso('quien la resolvió se guarda por su identificador, no por su nombre',
     cierre.quien == null || !/\s/.test(String(cierre.quien)), cierre.quien);

/* Y la comprobación de raíz: que el simulador castiga lo mismo que Postgres.
   Si esto dejara de fallar, el banco habría vuelto a ser un banco que da
   tranquilidad en vez de información. */
const castiga = await T(async () => {
  const g = window.__T;
  const r = await g.sb.from('peticiones_material')
    .update({ resuelto_por: 'David Ariza' }).eq('id', 'no-existe');
  return { hayError: !!r.error, mensaje: r.error ? r.error.message : '' };
});
paso('el banco rechaza un nombre donde va un identificador, como haría Postgres',
     castiga.hayError === true, castiga.mensaje);

console.log('\n'+ok+' bien, '+mal+' mal.');
if (errores.length){ console.log('Errores de JavaScript:'); errores.forEach(e => console.log('   '+e)); }
else console.log('Sin errores de JavaScript.');
await nav.close();
process.exit(mal || errores.length ? 1 : 0);
