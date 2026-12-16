/* ================================================================
   almacen.mjs — el almacén de materiales.

   Tres ideas que esta suite vigila, porque si se rompe una el
   almacén empieza a mentir y ya no se vuelve a fiar nadie:

     1. Una existencia es una cantidad EN un sitio. La nave y la
        furgoneta de cada técnico son sitios distintos.
     2. Las existencias no se guardan: se suman de los movimientos.
        Lo que hay y por qué hay eso no se pueden separar.
     3. El QR es de un producto, no de una unidad: se escanea, se
        dice si entra o sale, y cuánto.

   Y lo que más importa del enganche con el parte: lo gastado se
   descuenta AL CERRAR la visita, una sola vez, aunque se guarde el
   avance diez veces o se reabra y se vuelva a cerrar.
   ================================================================ */

/* ---- El dominio de los enlaces (10-12-2026) ----
   Esto decía antes que el dominio había cambiado el 22-11-2026 de arizapa.es a
   safe2door.es y que estas comprobaciones se cambiaron a mano porque el cambio
   era a propósito. El razonamiento estaba bien salvo en una cosa: el cambio
   nunca se completó fuera de la aplicación. El CNAME del repositorio seguía
   diciendo arizapa.es, así que la aplicación se servía desde ahí mientras
   imprimía en las etiquetas y mandaba por correo enlaces a safe2door.es, que es
   una página de aparcamiento. Lo encontró David el 09-12-2026, cuatro semanas
   después, porque un cliente no podía abrir su presupuesto. Y lo tapó que estas
   pruebas pasaran: una prueba que escribe el dominio a mano no comprueba el
   dominio, lo copia.

   Por eso aquí ya no se escribe ningún dominio. Se lee de BASE_QR, que es de
   donde lo saca la aplicación, y quien comprueba que BASE_QR es el dominio
   correcto es dominio.mjs, cargando la aplicación desde un dominio inventado. */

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
await ctx.addInitScript(() => {
  window.__PARCHE = db => {
    /* Un almacén pequeño pero con los casos que importan: uno con mínimo y
       referencia, otro sin existencias, y uno de antes del almacén, sin
       código ni QR, que es lo que habrá de verdad en el catálogo viejo. */
    const arts = [
      /* Los tres casos del coste, que es lo que se mira en la lista desde el
         10-12-2026: uno con desglose (compra + logística), uno SIN coste
         puesto, y uno con coste de antes y sin desglose. */
      { id:'art-banda', descripcion:'Banda de seguridad resistiva 2 m', unidad:'ud',
        familia:'Seguridad', marca:'ASO', referencia:'Sentir 45.25', proveedor:'Suministros Gaditanos',
        minimo:2, codigo:'MAT-0001', token:'A3K9', activo:true,
        precio_compra:42.50, logistica:3.50, coste:46, recargo:40 },
      { id:'art-foto', descripcion:'Fotocélula de espejo', unidad:'ud', familia:'Seguridad',
        marca:'Erreka', referencia:'FT-20', proveedor:'Erreka', minimo:1,
        codigo:'MAT-0002', token:'B4L0', activo:true },
      { id:'art-viejo', descripcion:'Tornillería variada', unidad:'kg', activo:true,
        coste:12, recargo:30 },
      /* Este NO lo toca nadie en toda la suite: es el caso del material sin
         valorar. art-foto no sirve para eso porque un bloque anterior le pone
         precio, y la prueba daba un rojo que no era del código. */
      { id:'art-sincoste', descripcion:'Pletina sin valorar', unidad:'ud',
        familia:'Seguridad', activo:true },
    ];
    db.articulos.push(...arts);
    db.catalogo = db.articulos;
    db.avisos.push({ id:'av-alm', tipo:'averia', estado:'asignado', prioridad:'normal',
      tecnico_id:'usuario-admin', puerta_id: db.puertas[0].id, cliente_id: db.puertas[0].cliente_id,
      descripcion:'No cierra del todo', creado:new Date().toISOString(),
      fecha_prevista:new Date().toISOString().slice(0,10) });
  };
});
const pag = await ctx.newPage();
pag.on('pageerror', e => errores.push('JS: '+e.message));
pag.on('console', m => { if (m.type() === 'error') errores.push('consola: '+m.text()); });
await pag.goto(URL_APP);
await pag.waitForTimeout(1700);

let ok = 0, mal = 0;
const paso = (t, bien, extra='') => { bien ? ok++ : mal++;
  console.log((bien?'  OK  ':' FALLA ')+t+(extra!==''&&extra!==undefined?' → '+String(extra):'')); };
const bloque = t => console.log('\n· '+t);
const T = (f, arg) => arg === undefined ? pag.evaluate(f) : pag.evaluate(f, arg);

/* ================================================================
   1. Entradas, salidas y traspasos
   ================================================================ */
bloque('1. Lo que hay es la suma de lo que ha pasado');

const base = await T(async () => {
  const g = window.__T;
  const nave = g.laNave();
  await g.moverMaterial({ articulo_id:'art-banda', cantidad:10, hasta:nave.id, motivo:'compra' });
  await g.cargar();
  const tras10 = g.existenciasDe('art-banda');
  const fur = await g.asegurarFurgoneta(g.S.perfil.id);
  await g.moverMaterial({ articulo_id:'art-banda', cantidad:3, desde:nave.id, hasta:fur.id, motivo:'traspaso' });
  await g.cargar();
  const trasTraspaso = g.existenciasDe('art-banda');
  await g.moverMaterial({ articulo_id:'art-banda', cantidad:1, desde:fur.id, motivo:'obra' });
  await g.cargar();
  return { nave:nave.nombre, fur:fur.nombre, tras10, trasTraspaso,
           trasGasto: g.existenciasDe('art-banda'),
           enNave: g.hayEn('art-banda', nave.id), enFur: g.hayEn('art-banda', fur.id),
           nMov: g.S.movimientos.filter(m => m.articulo_id === 'art-banda').length };
});
paso('una entrada deja el material en la nave',
  base.tras10.total === 10 && base.tras10.enNave === 10, JSON.stringify(base.tras10.porSitio));
paso('la furgoneta del técnico se crea sola la primera vez',
  /Furgoneta/.test(base.fur), base.fur);
paso('un traspaso no cambia el total, solo el sitio',
  base.trasTraspaso.total === 10 && base.trasTraspaso.enNave === 7 && base.trasTraspaso.enMiFurgoneta === 3,
  JSON.stringify(base.trasTraspaso.porSitio));
paso('gastar en obra sí baja el total',
  base.trasGasto.total === 9 && base.trasGasto.enMiFurgoneta === 2, base.trasGasto.total);
paso('y queda el rastro de los tres movimientos', base.nMov === 3, base.nMov);

const ajuste = await T(async () => {
  const g = window.__T;
  const nave = g.laNave();
  await g.moverMaterial({ articulo_id:'art-banda', cantidad:2, desde:nave.id, motivo:'ajuste',
    nota:'Recuento: faltaban dos' });
  await g.cargar();
  return g.existenciasDe('art-banda');
});
paso('un ajuste de inventario a la baja descuenta', ajuste.enNave === 5, ajuste.enNave);

const malos = await T(async () => {
  const g = window.__T;
  const out = {};
  const prueba = async (o, clave) => { try { await g.moverMaterial(o); out[clave] = 'pasó'; }
                                       catch(e){ out[clave] = e.message; } };
  await prueba({ articulo_id:'art-banda', cantidad:0, hasta:g.laNave().id }, 'cero');
  await prueba({ articulo_id:'art-banda', cantidad:5 }, 'sinSitio');
  await prueba({ cantidad:5, hasta:g.laNave().id }, 'sinMaterial');
  return out;
});
paso('no se puede mover cantidad cero', /mayor que cero/.test(malos.cero), malos.cero);
paso('ni mover algo que no viene ni va a ningún sitio',
  /algún sitio/.test(malos.sinSitio), malos.sinSitio);
paso('ni mover un material que no es ninguno',
  /Falta el material/.test(malos.sinMaterial), malos.sinMaterial);

/* ================================================================
   2. Lo que falta
   ================================================================ */
bloque('2. Lo que hay que comprar');

const minimos = await T(() => {
  const g = window.__T;
  return { banda: g.bajoMinimo(g.articuloDe('art-banda')),
           foto:  g.bajoMinimo(g.articuloDe('art-foto')),
           viejo: g.bajoMinimo(g.articuloDe('art-viejo')),
           texto: (() => { g.S.tab='almacen'; return g.vistaAlmacen(); })() };
});
paso('con existencias por encima del mínimo, no falta', minimos.banda === false);
paso('a cero y con mínimo puesto, falta', minimos.foto === true);
paso('sin mínimo puesto no se inventa ninguno', minimos.viejo === false);
paso('la pantalla lo dice arriba, sin tener que buscarlo',
  /por debajo del mínimo/.test(minimos.texto));

/* ================================================================
   3. El QR
   ================================================================ */
bloque('3. La etiqueta QR del material');

const qr = await T(() => {
  const g = window.__T;
  const a = g.articuloDe('art-banda');
  return { enlace: g.enlaceMaterial(a),
           base: g.BASE_QR,
           viejo: g.enlaceMaterial(g.articuloDe('art-viejo')),
           hoja: typeof g.hojaEtiquetasMaterial === 'function' };
});
paso('el enlace lleva el código y el código de seguridad',
  qr.enlace === qr.base + 'M-MAT0001-A3K9', qr.enlace);
paso('y sale del dominio desde el que se sirve la aplicación, no de uno escrito a mano',
  qr.enlace.indexOf(qr.base) === 0, qr.base);
paso('un material viejo sin etiqueta no finge tenerla',
  /#M--$/.test(qr.viejo) || !/A3K9/.test(qr.viejo), qr.viejo);

const leerQr = await T(url => {
  const g = window.__T;
  const antes = location.hash;
  location.hash = url.replace(/^https?:\/\/[^/]+\//, '');
  const r = g.materialDeURL();
  const falso1 = (() => { location.hash = '#M-MAT0001'; return g.materialDeURL(); })();
  const falso2 = (() => { location.hash = '#AR0001ABCD'; return g.materialDeURL(); })();
  location.hash = antes;
  return { r, falso1, falso2 };
}, qr.enlace);
paso('al escanear, la aplicación saca el código y el token',
  leerQr.r && leerQr.r.codigo === 'MAT-0001' && leerQr.r.token === 'A3K9', JSON.stringify(leerQr.r));
paso('una etiqueta a medias no vale', leerQr.falso1 === null);
paso('y la etiqueta de una PUERTA no se confunde con la de un material',
  leerQr.falso2 === null);

const escaneo = await T(async () => {
  const g = window.__T;
  g.dlgEscaneado('art-banda');
  await new Promise(r => setTimeout(r, 200));
  const txt = document.getElementById('dlg-form').innerText;
  const botones = Array.from(document.querySelectorAll('#dlg-form [data-act="mat-mover"]'))
    .map(b => b.dataset.modo);
  g.cerrarDlg();
  return { txt, botones };
});
/* innerText respeta el text-transform del CSS, y los títulos de las existencias
   se pintan en mayúsculas: por eso la comparación va sin distinguirlas. */
paso('al escanear sale qué hay y dónde',
  /nave/i.test(escaneo.txt) && /furgoneta/i.test(escaneo.txt),
  escaneo.txt.split('\n').filter(Boolean).slice(0,6).join(' / '));
paso('y tres botones grandes: llega, se gasta, me lo llevo',
  escaneo.botones.join(',') === 'entrada,salida,traspaso', escaneo.botones.join(','));

/* ================================================================
   4. Alta de material
   ================================================================ */
bloque('4. Dar de alta un material');

const alta = await T(async () => {
  const g = window.__T;
  const siguiente = g.siguienteCodigoMaterial();
  g.dlgArticulo(null);
  await new Promise(r => setTimeout(r, 250));
  document.getElementById('x-desc').value = 'Muelle de torsión 2,5 m';
  document.getElementById('x-fam').value = 'Muelles y cables';
  document.getElementById('x-min').value = '4';
  document.querySelector('#dlg button[type="submit"]').click();
  await new Promise(r => setTimeout(r, 1200));
  const nuevo = g.S.catalogo.find(x => /Muelle de torsión/.test(x.descripcion));
  return { siguiente, nuevo: nuevo && { cod:nuevo.codigo, tok:(nuevo.token||'').length,
           fam:nuevo.familia, min:nuevo.minimo },
           otro: g.siguienteCodigoMaterial() };
});
paso('el código se asigna solo y correlativo',
  alta.nuevo.cod === alta.siguiente && alta.nuevo.cod === 'MAT-0003',
  alta.nuevo.cod+' (esperado '+alta.siguiente+')');
paso('con su código de seguridad de cuatro caracteres', alta.nuevo.tok === 4);
paso('y el siguiente ya no repite ese número', alta.otro === 'MAT-0004', alta.otro);
paso('guarda familia y mínimo', alta.nuevo.fam === 'Muelles y cables' && alta.nuevo.min === 4,
  JSON.stringify(alta.nuevo));

/* ================================================================
   5. Cargar el almacén desde un Excel
   ================================================================ */
bloque('5. El almacén entero desde un Excel');

const plantilla = await T(async () => {
  const g = window.__T;
  const filas = await g.leerXlsx(await g.plantillaXlsx('materiales').arrayBuffer());
  return { cab: filas[0], ej: filas[1] };
});
paso('la plantilla de materiales pide lo que hace falta',
  ['Descripción','Familia','Proveedor','Existencias de partida'].every(x => plantilla.cab.includes(x)),
  plantilla.cab.join(' | '));

const impo = await T(() => {
  const g = window.__T;
  const a = g.analizarImportacion('materiales', [
    ['Material','Familia','Marca','Ref','Proveedor','Stock','Minimo'],
    ['Banda de seguridad resistiva 2 m','Seguridad','ASO','Sentir 45.25','Otro proveedor','4','2'],
    ['Cable de acero 4 mm','Muelles y cables','Generico','CA-4','Gaditanos','50','10'],
    ['Cable de acero 4 mm','Muelles y cables','Generico','CA-4','Gaditanos','50','10'],
    ['','','','','','',''],
  ], {});
  return { resumen: a.resumen,
           filas: a.filas.map(f => ({ n:f.n, e:f.estado, m:f.motivo, av:f.aviso,
                                      cam:f.cambios.map(c => c[0]) })) };
});
paso('reconoce por referencia y marca el que ya existe',
  impo.filas[0].e === 'actualiza' && impo.filas[0].cam.includes('proveedor'),
  impo.filas[0].cam.join(','));
paso('y no le toca las existencias: para eso está el ajuste de inventario',
  /no se tocan/.test(impo.filas[0].av || ''), impo.filas[0].av);
paso('el que no existe entra con sus existencias de partida',
  impo.filas[1].e === 'nueva' && /Entrarán 50/.test(impo.filas[1].av), impo.filas[1].av);
paso('el repetido dentro del fichero no entra dos veces',
  impo.filas[2].e === 'error', impo.filas[2].m);
paso('y una fila sin descripción no es un material',
  impo.filas[3].e === 'error' && /Sin descripción/.test(impo.filas[3].m), impo.filas[3].m);

const cargaMat = await T(async () => {
  const g = window.__T;
  const a = g.analizarImportacion('materiales', [
    ['Material','Familia','Ref','Marca','Stock','Unidad'],
    ['Cable de acero 4 mm','Muelles y cables','CA-4','Generico','50','m'],
  ], {});
  g.IMPORTE.nombre = 'almacen.xlsx';
  const r = await g.ejecutarImportacion('materiales', a, { actualizar:true });
  await g.cargar();
  const nuevo = g.S.catalogo.find(x => /Cable de acero/.test(x.descripcion));
  return { r, nuevo: nuevo && { cod:nuevo.codigo, tok:(nuevo.token||'').length, uni:nuevo.unidad },
           ex: nuevo ? g.existenciasDe(nuevo.id) : null,
           mov: nuevo ? g.S.movimientos.filter(m => m.articulo_id === nuevo.id) : [] };
});
paso('al cargar, el material nace con su código y su QR',
  cargaMat.nuevo.cod === 'MAT-0004' && cargaMat.nuevo.tok === 4, JSON.stringify(cargaMat.nuevo));
paso('las existencias de partida quedan en la nave',
  cargaMat.ex.total === 50 && cargaMat.ex.enNave === 50, JSON.stringify(cargaMat.ex.porSitio));
paso('y NO aparecen de la nada: entran como un movimiento con su explicación',
  cargaMat.mov.length === 1 && /partida/.test(cargaMat.mov[0].nota || ''),
  (cargaMat.mov[0]||{}).nota);
paso('el resumen cuenta esa entrada', cargaMat.r.movimientos === 1, JSON.stringify(cargaMat.r));

/* ================================================================
   6. El parte descuenta del almacén
   ================================================================ */
bloque('6. Lo gastado en la visita sale del almacén');

const parte = await T(async () => {
  const g = window.__T;
  const av = g.S.avisos.find(x => x.id === 'av-alm');
  const fur = g.miFurgoneta();
  const antes = g.hayEn('art-banda', fur.id);
  const mats = [{ descripcion:'Banda de seguridad resistiva 2 m', cantidad:1, unidad:'ud', articulo_id:'art-banda' },
                { descripcion:'Brida de nailon', cantidad:4, unidad:'ud', articulo_id:null }];
  const r1 = await g.descontarMaterialDelParte(av, mats);
  await g.cargar();
  const despues = g.hayEn('art-banda', fur.id);
  /* Y otra vez, como si se reabriera y se volviera a cerrar: no puede descontar
     dos veces lo mismo. */
  const r2 = await g.descontarMaterialDelParte(av, mats);
  await g.cargar();
  return { antes, despues, r1, r2, trasSegundoCierre: g.hayEn('art-banda', fur.id),
           movs: g.S.movimientos.filter(m => m.aviso_id === 'av-alm').length };
});
paso('lo que lleva el técnico baja en su furgoneta',
  parte.despues === parte.antes - 1, parte.antes+' → '+parte.despues);
paso('lo escrito a mano no descuenta nada: no está en el almacén',
  parte.r1.bajas === 1, JSON.stringify(parte.r1));
paso('cerrar dos veces NO descuenta dos veces',
  parte.trasSegundoCierre === parte.despues, parte.despues+' → '+parte.trasSegundoCierre);
paso('y queda un solo movimiento para esa visita', parte.movs === 1, parte.movs);

const avisoNegativo = await T(async () => {
  const g = window.__T;
  const av = g.S.avisos.find(x => x.id === 'av-alm');
  const r = await g.descontarMaterialDelParte(av,
    [{ descripcion:'Fotocélula de espejo', cantidad:3, unidad:'ud', articulo_id:'art-foto' }]);
  await g.cargar();
  return { r, queda: g.hayEn('art-foto', g.miFurgoneta().id) };
});
paso('gastar más de lo que constaba se anota igual: manda la furgoneta de verdad',
  avisoNegativo.queda === -3, avisoNegativo.queda);
paso('pero se avisa para que se revise el inventario',
  /Revisa el inventario/.test(avisoNegativo.r.aviso), avisoNegativo.r.aviso);

/* ================================================================
   7. Lo que la oficina manda llevar
   ================================================================ */
bloque('7. Material previsto por la oficina');

const prev = await T(async () => {
  const g = window.__T;
  await g.sb.from('materiales_previstos').insert({ aviso_id:'av-alm', articulo_id:'art-banda',
    descripcion:'Banda de seguridad resistiva 2 m', cantidad:2, nota:'La de 2 m, no la de 1,5' });
  await g.cargar();
  const lista = g.previstosDe('av-alm');
  g.dlgCierre('av-alm');
  await new Promise(r => setTimeout(r, 900));
  const txt = document.getElementById('dlg-form').innerText;
  const boton = !!document.querySelector('[data-act="prev-usar"]');
  // pasarlo a material usado
  document.querySelector('[data-act="prev-usar"]').click();
  await new Promise(r => setTimeout(r, 300));
  const filas1 = document.querySelectorAll('#mats .mat-fila').length;
  /* El parte nace con una línea vacía, así que la que se acaba de añadir es la
     última, no la primera. */
  const arts = Array.from(document.querySelectorAll('#mats .mat-fila .mat-art'));
  const elegido = (arts[arts.length-1]||{}).value;
  // y otra vez: no debe duplicar
  document.querySelector('[data-act="prev-usar"]').click();
  await new Promise(r => setTimeout(r, 300));
  const filas2 = document.querySelectorAll('#mats .mat-fila').length;
  const leidas = g.materialesDelForm();
  g.cerrarDlg();
  return { n: lista.length, txt, boton, filas1, filas2, elegido, leidas };
});
paso('el parte enseña lo que la oficina manda llevar',
  /manda llevar/.test(prev.txt) && /no la de 1,5/.test(prev.txt));
paso('y deja pasarlo a material usado de un toque', prev.boton === true);
paso('al pasarlo, la línea queda enlazada con el material del almacén',
  prev.elegido === 'art-banda', prev.elegido);
paso('darle dos veces no duplica la línea',
  prev.filas2 === prev.filas1, prev.filas1+' → '+prev.filas2);
paso('y la línea se lee con su artículo y su cantidad',
  prev.leidas.some(m => m.articulo_id === 'art-banda' && m.cantidad === 2),
  JSON.stringify(prev.leidas));
/* Apuntar material previsto no mueve nada: los movimientos de esta visita
   siguen siendo los que dejó el último cierre, ni uno más. */
const movsTrasPrever = await T(() =>
  window.__T.S.movimientos.filter(m => m.aviso_id === 'av-alm').length);
paso('previsto NO es gastado: por sí solo no mueve el almacén',
  movsTrasPrever === 1, movsTrasPrever);

/* ================================================================
   8. Quién puede qué
   ================================================================ */
bloque('8. El técnico mueve, la oficina da de alta');

const permisos = await T(async () => {
  const g = window.__T;
  const rol = g.S.perfil.rol;
  const mira = () => new Promise(r => {
    g.S.tab = 'almacen'; g.pintar();
    setTimeout(() => r({
      alta: !!document.querySelector('#vista [data-act="mat-nuevo"]'),
      excel: !!document.querySelector('#vista [data-act="importar"][data-tipo="materiales"]'),
      etiquetas: !!document.querySelector('#vista [data-act="mat-etiquetas"]'),
      mover: !!document.querySelector('#vista [data-act="mat-mover"]'),
      ficha: !!document.querySelector('#vista [data-act="mat-ficha"]'),
    }), 250);
  });
  const admin = await mira();
  g.S.perfil.rol = 'tecnico';
  const tecnico = await mira();
  g.S.perfil.rol = rol; g.pintar();
  return { admin, tecnico };
});
paso('el administrador da de alta, carga Excel e imprime etiquetas',
  permisos.admin.alta && permisos.admin.excel && permisos.admin.etiquetas);
paso('el técnico NO da de alta materiales ni carga ficheros',
  !permisos.tecnico.alta && !permisos.tecnico.excel && !permisos.tecnico.etiquetas,
  JSON.stringify(permisos.tecnico));
paso('pero sí mueve material y abre la ficha: es lo suyo',
  permisos.tecnico.mover && permisos.tecnico.ficha);

/* ================================================================
   9. Sin el SQL del almacén
   ================================================================ */
bloque('9. Si no se ha ejecutado servidor/almacen.sql');

const sinSql = await T(async () => {
  const g = window.__T;
  g.S.sinAlmacen = true;
  g.S.tab = 'almacen'; g.pintar();
  await new Promise(r => setTimeout(r, 250));
  const texto = document.getElementById('vista').innerText;
  const fila = g.filaMaterial({ descripcion:'x', cantidad:1, unidad:'ud' });
  const desc = await g.descontarMaterialDelParte({ id:'av-alm', tipo:'averia' },
    [{ articulo_id:'art-banda', cantidad:1 }]);
  g.S.sinAlmacen = false; g.pintar();
  return { texto, fila, desc };
});
paso('la pestaña lo dice y manda ejecutar el SQL',
  /almacen\.sql/.test(sinSql.texto), sinSql.texto.split('\n').slice(0,3).join(' / '));
paso('el parte sigue admitiendo material escrito a mano',
  !/mat-art/.test(sinSql.fila) && /mat-desc/.test(sinSql.fila));
paso('y no intenta descontar de un almacén que no existe',
  sinSql.desc.bajas === 0, JSON.stringify(sinSql.desc));

/* ================================================================
   El almacén como catálogo de ventas
   ================================================================
   El almacén sabe lo que hay, lo que cuesta y dónde está. Lo que no
   sabía era CÓMO SE VENDE, y por eso el presupuesto salía pobre. */
bloque('El almacén como catálogo de ventas');

const venta = await T(async () => {
  const g = window.__T;
  /* Un artículo con foto, explicación y precio de venta fijo. Se escribe en la
     base, no en memoria: luego se recarga y lo de memoria se perdería. */
  await g.sb.from('articulos').update({
    detalle: 'Fotocélula de espejo con alcance de 8 m. Conforme a UNE-EN 12978.',
    foto_ruta: 'catalogo/art-foto-1.jpg', coste: 50, recargo: 40, precio_venta: 72
  }).eq('id', 'art-foto');
  await g.cargar();
  const precioFijo = g.precioVentaMaterial('art-foto');
  /* Sin precio fijo, vuelve a salir del coste más el recargo: 50 + 40% = 70 */
  await g.sb.from('articulos').update({ precio_venta: null }).eq('id', 'art-foto');
  await g.cargar();
  const precioCalculado = g.precioVentaMaterial('art-foto');
  await g.sb.from('articulos').update({ precio_venta: 72 }).eq('id', 'art-foto');
  await g.cargar();
  const url = g.fotoArticulo(g.articuloDe('art-foto'));

  /* Al meterlo en un presupuesto, se trae todo solo */
  g.dlgPresupuesto(null, { cliente_id: g.S.clientes[0].id, titulo:'Catálogo de ventas' });
  await new Promise(r => setTimeout(r, 250));
  document.querySelector('[data-act="pz-add"][data-tipo="material"]').click();
  await new Promise(r => setTimeout(r, 300));
  const sel = document.getElementById('pl-art');
  sel.value = 'art-foto'; sel.dispatchEvent(new Event('change', { bubbles:true }));
  await new Promise(r => setTimeout(r, 200));
  const descAuto = document.getElementById('pl-desc').value;
  const precioAuto = document.getElementById('pl-prec').value;
  document.querySelector('#dlg-form [type="submit"]').click();
  await new Promise(r => setTimeout(r, 350));
  const l = g.S.presu.lineas[g.S.presu.lineas.length - 1];
  g.cerrarDlg();
  return { precioFijo, precioCalculado, url, descAuto, precioAuto,
    linea: { det:l.detalle, foto:l.foto_ruta, ref:l.referencia, p:l.precio },
    publicas: window.__DB.__publicas || [] };
});
paso('un precio de venta fijo manda sobre el coste más el recargo',
  venta.precioFijo === 72, venta.precioFijo);
paso('y si no lo hay, se sigue calculando como siempre: 50 más el 40% son 70',
  venta.precioCalculado === 70, venta.precioCalculado);
/* Reescrita el 02-11-2026. Antes comprobaba que la dirección de la foto
   CONTUVIERA «ofertas/catalogo/», pero eso solo era verdad porque el simulador
   devolvía una cadena inventada que el navegador no sabía cargar y que dejaba
   un error de consola en cada prueba. Ahora el simulador devuelve una dirección
   que carga, como la de verdad, y lo que se comprueba es lo que de verdad
   importa: que la aplicación pide la foto del cubo PÚBLICO «ofertas», con la
   ruta de ese artículo, y sin firmarla. Si hiciera falta firma, el cliente no
   vería la foto en la oferta que se le manda. */
paso('la foto se pide al cubo público «ofertas», con la ruta de ese artículo',
  (venta.publicas || []).some(x => x === 'ofertas/catalogo/art-foto-1.jpg'),
  (venta.publicas || []).join(' · ') || 'no ha pedido ninguna');
paso('y la dirección que sale carga, no es un apaño del banco',
  /^(data:|blob:http|https?:)/.test(venta.url), venta.url.slice(0, 40));
paso('al elegir el material en el presupuesto se rellena solo el concepto',
  /Fotocélula/.test(venta.descAuto), venta.descAuto);
paso('y el precio', venta.precioAuto === '72', venta.precioAuto);
paso('la línea se lleva la explicación comercial escrita en el almacén',
  /UNE-EN 12978/.test(venta.linea.det || ''), venta.linea.det);
paso('y la foto, copiada a la línea para que el presupuesto mandado no cambie',
  venta.linea.foto === 'catalogo/art-foto-1.jpg', venta.linea.foto);
paso('con la referencia del catálogo', !!venta.linea.ref, venta.linea.ref);

/* ================================================================
   La foto del material                               02-11-2026

   «Al arrastrar una foto no se adjunta al producto, al menos en el
   almacén, que es donde he probado.» Lo contó David. Y no fallaba
   solo al arrastrar: no funcionaba tampoco con el botón, y nunca
   había funcionado.

   La causa es la misma de otras veces: el campo de fichero vive
   dentro del diálogo del artículo, y quien escuchaba estaba colgado
   de la vista principal. Un <dialog> no está dentro de la vista, así
   que el aviso de «hay un fichero elegido» no llegaba a nadie.

   Lo que se prueba aquí es el oyente, que es lo que estaba roto:
   soltar una foto y elegirla con el botón acaban los dos poniendo el
   fichero en ese mismo campo y avisando igual.
   ================================================================ */
bloque('La foto del material');

const artFoto = await T(() => {
  const g = window.__T;
  const a = g.S.catalogo.find(x => x.id === 'art-foto') || g.S.catalogo[0];
  g.dlgArticulo(a.id);
  const inp = document.querySelector('#dlg-form [data-act="subir-foto-art"]');
  return { id: a.id, hay: !!inp, antes: a.foto_ruta || null,
    acepta: inp ? inp.getAttribute('accept') : '' };
});
paso('la ficha del material ofrece subirle una foto', artFoto.hay === true);
paso('y solo acepta fotos, para que no se cuele un PDF',
  /image/.test(artFoto.acepta), artFoto.acepta);

await pag.setInputFiles('#dlg-form [data-act="subir-foto-art"]', [{
  name:'fotocelula.png', mimeType:'image/png',
  buffer: Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6300010000050001' +
                      '0d0a2db40000000049454e44ae426082', 'hex') }]);
await pag.waitForTimeout(2500);
const trasFoto = await T(id => {
  const g = window.__T;
  const a = g.S.catalogo.find(x => x.id === id) || {};
  const abierto = document.getElementById('dlg').open === true;
  return { ruta: a.foto_ruta || null, abierto,
    enPantalla: !!document.querySelector('#dlg-form img') };
}, artFoto.id);
paso('al elegir la foto, se sube y queda guardada en la ficha',
  !!trasFoto.ruta && trasFoto.ruta !== artFoto.antes, trasFoto.ruta);
paso('va al cubo de las ofertas, que es el que ve el cliente',
  /^catalogo\//.test(trasFoto.ruta || ''), trasFoto.ruta);
paso('y la ficha se vuelve a abrir con la foto puesta',
  trasFoto.abierto === true && trasFoto.enPantalla === true);

/* Y el recuadro de la ficha es zona de soltar: es lo que David probó */
const zona = await T(() => {
  const g = window.__T;
  const inp = document.querySelector('#dlg-form [data-act="subir-foto-art"]');
  const z = g.zonaDeSoltar(inp.closest('label') || inp, [{ type:'image/png', name:'x.png' }]);
  const zPdf = g.zonaDeSoltar(inp.closest('label') || inp, [{ type:'application/pdf', name:'x.pdf' }]);
  g.cerrarDlg();
  return { acierta: !!(z && z.input && z.input.dataset.act === 'subir-foto-art'),
           rechazaPdf: !!(zPdf && !zPdf.input) };
});
paso('soltar una foto encima de ese recuadro apunta a ese campo',
  zona.acierta === true);
paso('y soltar un PDF ahí no se cuela', zona.rechazaPdf === true);

/* ================================================================
   Conjuntos: la receta de venta
   ================================================================ */
bloque('Conjuntos');

const conjunto = await T(async () => {
  const g = window.__T;
  /* Se monta un conjunto desde su pantalla */
  g.dlgConjunto(null);
  await new Promise(r => setTimeout(r, 250));
  document.getElementById('cj-nom').value = 'Seccional 3x3 motorizada';
  document.getElementById('cj-det').value = 'Incluye puerta, automatismo y puesta en marcha.';
  /* Un material del catálogo */
  document.querySelector('[data-act="cj-add"][data-tipo="material"]').click();
  await new Promise(r => setTimeout(r, 300));
  const s1 = document.getElementById('cl-art');
  s1.value = 'art-foto'; s1.dispatchEvent(new Event('change'));
  await new Promise(r => setTimeout(r, 150));
  const nombreAuto = document.getElementById('cl-nom').value;
  document.getElementById('cl-cant').value = '2';
  document.querySelector('#dlg-form [type="submit"]').click();
  await new Promise(r => setTimeout(r, 350));
  /* Y unas horas */
  document.querySelector('[data-act="cj-add"][data-tipo="mano_obra"]').click();
  await new Promise(r => setTimeout(r, 300));
  const cant = document.querySelectorAll('.cj-cant');
  cant[cant.length - 1].value = '6';
  document.querySelector('[data-act="cj-guardar"]').click();
  await new Promise(r => setTimeout(r, 900));
  const c = g.S.conjuntos[0];
  const ls = c ? g.lineasConjunto(c.id) : [];
  const sinPrecio = ls.every(l => !('precio' in l) || l.precio == null);

  /* Y ahora se mete en un presupuesto de un cliente de industria */
  const cli = g.S.clientes[0];
  cli.tipo = 'Industria';
  Object.assign(g.S.tarifas, { precio_hora_industria: 62, coste_hora: 22 });
  g.dlgPresupuesto(null, { cliente_id: cli.id, titulo:'Con conjunto' });
  await new Promise(r => setTimeout(r, 250));
  const hayBoton = !!document.querySelector('[data-act="pz-conjunto"]');
  document.querySelector('[data-act="pz-conjunto"]').click();
  await new Promise(r => setTimeout(r, 300));
  const enLista = document.getElementById('dlg-form').innerText;
  document.querySelector('[data-act="pz-conjunto-usar"]').click();
  await new Promise(r => setTimeout(r, 400));
  const L = g.S.presu.lineas;
  const tot = g.totalesPresu(L, 0, 21);
  g.cerrarDlg();
  return { nombreAuto, nLineas: ls.length, sinPrecio, hayBoton, enLista,
    tipos: L.map(x => x.tipo),
    capitulo: L[0] && { n:L[0].nombre, d:L[0].detalle },
    material: L[1] && { n:L[1].nombre, c:L[1].cantidad, p:L[1].precio, det:L[1].detalle, f:L[1].foto_ruta },
    horas: L[2] && { c:L[2].cantidad, p:L[2].precio, v:L[2].variante, co:L[2].coste },
    mano_obra: tot.mano_obra, materiales: tot.materiales };
});
paso('al elegir un material del catálogo, el conjunto coge su nombre',
  /Fotocélula/.test(conjunto.nombreAuto), conjunto.nombreAuto);
paso('el conjunto se guarda con sus dos líneas', conjunto.nLineas === 2, conjunto.nLineas);
paso('y NO guarda precios: envejecerían a escondidas', conjunto.sinPrecio === true);
paso('en el presupuesto aparece el botón de añadir conjunto', conjunto.hayBoton === true);
paso('la lista avisa de a qué tarifa se van a valorar las horas',
  /Industria/.test(conjunto.enLista));
paso('al usarlo entran el capítulo y sus líneas',
  conjunto.tipos.join(',') === 'capitulo,material,mano_obra', conjunto.tipos.join(','));
paso('el capítulo lleva el nombre y el texto del conjunto',
  /Seccional 3x3/.test(conjunto.capitulo.n) && /puesta en marcha/.test(conjunto.capitulo.d || ''));
paso('el material entra con su cantidad y su precio de hoy',
  conjunto.material.c === 2 && conjunto.material.p === 72,
  conjunto.material.c+' × '+conjunto.material.p);
paso('con su explicación y su foto', /UNE-EN 12978/.test(conjunto.material.det || '') &&
  !!conjunto.material.f);
paso('y las horas se valoran a la tarifa del cliente, no a una copiada',
  conjunto.horas.v === 'industria' && conjunto.horas.p === 62 && conjunto.horas.c === 6,
  conjunto.horas.c+' h a '+conjunto.horas.p+' ('+conjunto.horas.v+')');
paso('con su coste, para que el margen sea real', conjunto.horas.co === 22);
paso('y todo suma donde le toca',
  conjunto.materiales === 144 && conjunto.mano_obra === 372,
  'materiales '+conjunto.materiales+', mano de obra '+conjunto.mano_obra);

/* ================================================================
   Proveedores
   ================================================================ */
bloque('Proveedores');

const prov = await T(async () => {
  const g = window.__T;
  g.dlgProveedor(null);
  await new Promise(r => setTimeout(r, 250));
  document.getElementById('pv-nom').value = 'Collbaix';
  document.getElementById('pv-tel').value = '938 000 000';
  document.getElementById('pv-plazo').value = '15';
  document.querySelector('#dlg-form [type="submit"]').click();
  await new Promise(r => setTimeout(r, 800));
  const p = g.S.proveedores[0];
  const enLista = document.getElementById('dlg-form').innerText;
  /* Y se le asigna a un material */
  g.cerrarDlg();
  g.dlgArticulo('art-foto');
  await new Promise(r => setTimeout(r, 300));
  const sel = document.getElementById('x-prov');
  const esDesplegable = sel && sel.tagName === 'SELECT';
  const opciones = esDesplegable ? [...sel.options].map(o => o.text) : [];
  g.cerrarDlg();
  return { nombre: p && p.nombre, plazo: p && p.plazo_dias, enLista, esDesplegable, opciones };
});
paso('se crea un proveedor con su plazo de entrega',
  prov.nombre === 'Collbaix' && prov.plazo === 15, prov.nombre+', '+prov.plazo+' días');
paso('y la lista lo enseña con sus datos y cuántos materiales tiene',
  /Collbaix/.test(prov.enLista) && /15 días/.test(prov.enLista));
paso('en la ficha del material el proveedor pasa a ser un desplegable',
  prov.esDesplegable === true);
paso('con los proveedores dados de alta',
  prov.opciones.some(o => /Collbaix/.test(o)), prov.opciones.join(' | '));

/* ================================================================
   La foto del material en la lista
   --------------------------------
   David, 08-11-2026: «Se ve la foto cuando se da a editar el
   material, pero no se ve en la lista de almacén. ¿Es así como se ha
   planteado?». No lo era: la lista se escribió antes de que el
   material tuviera foto y nadie volvió a tocarla.

   Lo que se vigila aquí es que la miniatura esté, que el material sin
   foto deje su hueco gris (para ver de un golpe lo que falta por
   fotografiar), que el móvil no se baje las 300 fotos de golpe, y que
   la foto no se haya llevado por delante lo que ya funcionaba: el
   clic en la fila y los tres botones de movimiento.
   ================================================================ */
bloque('La foto del material en la lista del almacén');

const minis = await T(() => {
  const g = window.__T;
  /* A uno se le pone foto y al otro no, que es como está el catálogo de
     verdad mientras se va fotografiando el almacén. */
  g.articuloDe('art-foto').foto_ruta = 'catalogo/art-foto-1.jpg';
  delete g.articuloDe('art-banda').foto_ruta;
  g.S.buscaMat = ''; g.S.matFamilia = ''; g.S.matProveedor = ''; g.S.matFiltro = '';
  /* A cero el cuaderno de direcciones pedidas ANTES de pintar la lista: si no,
     la prueba del cubo se pondría verde con lo que pidió la ficha hace diez
     comprobaciones y no estaría midiendo nada. Cazado el 08-11-2026 quitando
     la miniatura a propósito: esa comprobación seguía en verde sin ella. */
  window.__DB.__publicas = [];
  const caja = document.createElement('div');
  caja.innerHTML = (() => { g.S.tab = 'almacen'; return g.vistaAlmacen(); })();
  /* Solo las filas de material: los paneles de arriba (peticiones, bajas,
     almacenes) también usan «item», y no son materiales. */
  const filas = [...caja.querySelectorAll('.item[data-act="mat-ficha"]')];
  /* La miniatura va delante de los datos, pero desde el 17-12-2026 puede llevar
     por delante la casilla de elegir material para montar un kit. Así que se
     busca la foto, no se da por hecho que es el primer elemento de la fila: una
     prueba que mira una posición fija se rompe con cualquier añadido y no por
     eso está mal la pantalla. */
  const dela = f => f.querySelector('.foto-mat');
  const fotoDe = id => filas.find(f => f.dataset.id === id);
  const conFoto = fotoDe('art-foto'), sinFoto = fotoDe('art-banda');
  const img = conFoto && dela(conFoto);
  const hueco = sinFoto && dela(sinFoto);
  return {
    nFilas: filas.length,
    /* Todas las filas llevan su miniatura: ninguna se descuadra. Y va antes que
       los datos del material, que es lo que hace que la lista se lea. */
    todasEmpiezanPorFoto: filas.every(f => {
      const foto = dela(f);
      const datos = f.querySelector('.item-in');
      if (!foto || !datos) return false;
      /* compareDocumentPosition: 4 = la foto va antes que los datos */
      return !!(foto.compareDocumentPosition(datos) & Node.DOCUMENT_POSITION_FOLLOWING);
    }),
    esImagen: img ? img.tagName : null,
    claseImg: img ? img.className : null,
    lazy: img ? img.getAttribute('loading') : null,
    tieneSrc: !!(img && img.getAttribute('src')),
    seRompeBien: img ? /foto-mat sin/.test(img.getAttribute('onerror') || '') : false,
    claseHueco: hueco ? hueco.className : null,
    textoHueco: hueco ? hueco.textContent.replace(/\s+/g, ' ').trim() : null,
    /* Y lo de siempre sigue en su sitio */
    abreLaFicha: !!(conFoto && conFoto.dataset.act === 'mat-ficha' && conFoto.dataset.id === 'art-foto'),
    nombreVisible: /Fotocélula de espejo/.test(conFoto ? conFoto.textContent : ''),
    botones: conFoto
      ? [...conFoto.querySelectorAll('[data-act="mat-mover"]')].map(b => b.dataset.modo)
      : [],
    /* Del cubo «ofertas», que es el público: si se pidiera firmada serían
       300 peticiones al servidor para pintar una lista. */
    pidioOfertas: (window.__DB.__publicas || []).some(x => x === 'ofertas/catalogo/art-foto-1.jpg'),
  };
});
paso('cada material de la lista lleva su hueco de foto delante',
  minis.nFilas >= 3 && minis.todasEmpiezanPorFoto === true, minis.nFilas+' filas');
paso('el que tiene foto la enseña',
  minis.esImagen === 'IMG' && minis.claseImg === 'foto-mat' && minis.tieneSrc === true,
  minis.esImagen+' · '+minis.claseImg);
paso('con carga perezosa, para no bajar 300 fotos de golpe en el móvil',
  minis.lazy === 'lazy', minis.lazy);
paso('y la saca del cubo público, sin pedir permiso foto por foto',
  minis.pidioOfertas === true);
paso('si la foto se quedó sin fichero, cuadrado gris y no imagen partida',
  minis.seRompeBien === true);
paso('el que no tiene foto deja su hueco, que es como se ve lo que falta',
  minis.claseHueco === 'foto-mat sin' && /Sin ?foto/.test(minis.textoHueco || ''),
  minis.claseHueco+' · '+minis.textoHueco);
paso('la foto no tapa el nombre del material', minis.nombreVisible === true);
paso('y el clic en la fila sigue abriendo la ficha', minis.abreLaFicha === true);
paso('y los tres botones de movimiento siguen donde estaban',
  minis.botones.join(',') === 'entrada,salida,traspaso', minis.botones.join(','));

/* ================================================================
   Los importes en la lista                             10-12-2026
   ================================================================
   DAVID: «una vez revisado almacén, sigue sin salir los números en la
   casilla de vista previa de cada producto.»

   Y era verdad. El 09-12 pidió «que salga el precio de compra y coste en cada
   producto» y lo puse en la ficha de dentro, que hay que abrir material por
   material. La lista, que es donde se mira de un vistazo y donde se ve de
   verdad si el almacén está valorado, no llevaba ni un importe.

   Lo que se fija aquí es eso y, con el mismo cuidado, lo contrario: que un
   TÉCNICO no los vea. Él entra a esta misma pantalla a mover material. */
bloque('Los importes de cada material, en la lista');

const importes = await T(async () => {
  const g = window.__T;
  const leer = () => {
    const filas = [...document.querySelectorAll('#vista [data-act="mat-ficha"]')];
    const de = id => {
      const f = filas.find(x => x.getAttribute('data-id') === id);
      return f ? f.innerText.replace(/\s+/g, ' ') : null;
    };
    return { banda: de('art-banda'), foto: de('art-foto'), viejo: de('art-viejo'),
             sinc: de('art-sincoste') };
  };
  const rolAntes = g.S.perfil.rol;
  g.S.tab = 'almacen'; g.S.matFiltro = ''; g.S.matFamilia = ''; g.pintar();
  await new Promise(r => setTimeout(r, 800));
  const gestion = leer();
  g.S.perfil.rol = 'tecnico'; g.pintar();
  await new Promise(r => setTimeout(r, 800));
  const tecnico = leer();
  g.S.perfil.rol = rolAntes; g.pintar();
  await new Promise(r => setTimeout(r, 400));
  return { gestion, tecnico };
});

const G = importes.gestion, Tc = importes.tecnico;
paso('la lista enseña los tres materiales', !!(G.banda && G.foto && G.viejo));
paso('EL COSTE SALE EN LA LISTA, sin abrir nada',
  /Coste 46,00/.test(G.banda || ''), (G.banda||'').match(/Coste[^·]*/) || '');
paso('y el desglose de compra y logística, que es lo que no se podía ver',
  /compra 42,50/.test(G.banda || '') && /logística 3,50/.test(G.banda || ''));
paso('sale el precio de venta, con el recargo de ese material aplicado',
  /venta 64,40/.test(G.banda || ''), (G.banda||'').match(/venta[^·]*/) || '');
paso('y el margen en euros y en porcentaje de la venta',
  /margen 18,40/.test(G.banda || '') && /28,6 %/.test(G.banda || ''),
  (G.banda||'').match(/margen[^)]*\)/) || '');
/* El margen es sobre la VENTA, no un recargo sobre el coste: 18,40 de 64,40 es
   el 28,6 %, no el 40 %. Confundir los dos es lo que hace creer que se gana
   más de lo que se gana. */
paso('el margen NO es el recargo: 40 % de recargo es 28,6 % de margen',
  !/40 %/.test(G.banda || ''));

paso('un material SIN coste puesto lo dice, en vez de salir un cero',
  /Sin coste puesto/.test(G.sinc || ''),
  ((G.sinc||'').match(/Sin coste[^·]*/) || ['no lo dice'])[0]);
paso('y no se inventa un precio de venta para él',
  !/venta/.test(G.sinc || ''));
paso('uno con coste de antes y sin desglose enseña su coste',
  /Coste 12,00/.test(G.viejo || ''));
paso('y no enseña un desglose que no existe', !/compra/.test(G.viejo || ''));

paso('UN TÉCNICO NO VE NINGÚN IMPORTE en la lista',
  !/Coste|venta|margen|compra/.test([Tc.banda, Tc.foto, Tc.viejo, Tc.sinc].join(' ')),
  ([Tc.banda, Tc.foto, Tc.viejo, Tc.sinc].join(' ').match(/Coste|venta|margen|compra/) || ['limpio'])[0]);
paso('ni el aviso de que falta por valorar, que es cosa de la oficina',
  !/Sin coste puesto/.test(Tc.sinc || ''));
paso('pero sigue viendo lo que necesita: el material y lo que hay',
  /Banda de seguridad/.test(Tc.banda || '') && /ud|sin existencias/.test(Tc.banda || ''));

/* ================================================================
   Final
   ================================================================ */
console.log('\n'+ok+' bien, '+mal+' mal.');
const graves = errores.filter(x => !/fonts\.googleapis|ERR_TUNNEL|ERR_NAME|net::ERR|provocado por la prueba/.test(x));
if (graves.length) console.log('Errores de JavaScript:\n'+graves.join('\n'));
else console.log('Sin errores de JavaScript.');
await nav.close();
process.exit(mal || graves.length ? 1 : 0);
