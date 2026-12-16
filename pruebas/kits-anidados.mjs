/* ================================================================
   kits-anidados.mjs — un kit dentro de otro kit, y las familias
   de material editables.

   POR QUÉ EXISTE ESTA SUITE.

   DAVID, 17-12-2026: «un kit sí puede llevar dentro otro kit. Por
   ejemplo, una puerta corredera se puede ofertar tal cual como puerta
   manual o le podemos incorporar el automatismo, y ese automatismo lo
   debemos de poder incorporar como kit de automatismos; de tal manera
   tendríamos un kit dentro de un kit. Otra cosa que he echado en falta
   es dentro de familia una familia como puerta, otra como servicio.»

   Cómo estaba: la aplicación y la base lo prohibían a propósito. Al
   buscar piezas para un kit, los kits no aparecían en el desplegable,
   y si se colaba uno la base lo rechazaba. La razón era evitar que un
   kit acabara metido dentro de sí mismo.

   Lo que se hizo: permitirlo, y cambiar la defensa. Ya no se esconden
   los kits, lo que se impide es el bucle: un kit no puede contenerse
   a sí mismo, ni por el camino largo (A lleva B, B lleva C, C lleva A).

   El caso real de David, que es el que se monta aquí:
     Kit puerta corredera manual  = chapa + guía + rodamientos
     Kit automatismo              = motor + cuadro + cremallera + fotos
     Kit puerta AUTOMÁTICA        = kit manual + kit automatismo
   Y al cerrar un parte con la puerta automática, del almacén tienen
   que salir los SIETE materiales de abajo, no dos kits: en la
   estantería no hay kits, hay motores y metros de cremallera.

   Lo que fija:
     1. Que el desplegable de piezas ofrece también los kits, marcados.
     2. Que un kit no se ofrece a sí mismo.
     3. Que no se ofrece el que ya lo lleva dentro: eso sería el bucle.
     4. Que el coste sube por los dos niveles.
     5. Que al descontar del parte se baja hasta las piezas de verdad.
     6. Que las cantidades se multiplican nivel a nivel.
     7. Que un bucle guardado de antes no cuelga la pantalla.
     8. Que las familias de material se editan desde Equipo.
     9. Que de salida están «Puertas» y «Servicios».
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
    const art = (id, desc, coste, extra) => Object.assign({
      id, descripcion:desc, unidad:'ud', marca:'Erreka', familia:'Automatismos',
      precio_compra:coste, logistica:0, coste, recargo:40, activo:true,
      codigo:'MAT'+id.replace(/\D/g,'').padStart(4,'0'), token:'TK'+id.toUpperCase(),
    }, extra || {});
    const kit = (id, desc, coste) => art(id, desc, coste,
      { es_kit:true, kit_descuenta:'piezas', familia:'Puertas' });

    db.articulos.push(
      /* Las piezas de la puerta manual */
      art('p1','Chapa lisa galvanizada 2 m', 180),
      art('p2','Guía inferior corredera', 95),
      art('p3','Juego de rodamientos', 60),
      /* Las del automatismo */
      art('a1','Motor corredera 800 kg', 300),
      art('a2','Cuadro de maniobra', 120),
      art('a3','Cremallera de nailon 1 m', 9),
      art('a4','Par de fotocélulas', 40),
      /* Los tres kits. El coste es el que habría guardado la base. */
      kit('km','Kit puerta corredera manual', 335),
      kit('ka','Kit automatismo corredera', 496),
      kit('kA','Kit puerta corredera AUTOMÁTICA', 831),
      /* Y uno suelto para los bucles */
      kit('kz','Kit de prueba de bucles', null));

    db.catalogo = db.articulos;
    db.articulo_kit = [
      { id:'k1', kit_id:'km', articulo_id:'p1', cantidad:1 },
      { id:'k2', kit_id:'km', articulo_id:'p2', cantidad:1 },
      { id:'k3', kit_id:'km', articulo_id:'p3', cantidad:1 },
      { id:'k4', kit_id:'ka', articulo_id:'a1', cantidad:1 },
      { id:'k5', kit_id:'ka', articulo_id:'a2', cantidad:1 },
      { id:'k6', kit_id:'ka', articulo_id:'a3', cantidad:4 },
      { id:'k7', kit_id:'ka', articulo_id:'a4', cantidad:1 },
      /* EL KIT DENTRO DEL KIT */
      { id:'k8', kit_id:'kA', articulo_id:'km', cantidad:1 },
      { id:'k9', kit_id:'kA', articulo_id:'ka', cantidad:1 },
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
   1. El desplegable de piezas
   ================================================================ */
bloque('Buscar piezas para un kit: ahora salen también los kits');

const libres = await T(() => {
  const g = window.__T;
  const l = g.piezasLibresDe('kz');
  return { ids: l.map(x => x.id),
           opciones: g.opcionesPiezaKit(l, '') };
});
paso('EL DESPLEGABLE OFRECE LOS OTROS KITS, que antes escondía',
  ['km','ka','kA'].every(x => libres.ids.includes(x)),
  libres.ids.join(', '));
paso('y van marcados «KIT ·», que meter un kit no es meter un tornillo',
  (libres.opciones.match(/KIT · /g) || []).length === 3,
  (libres.opciones.match(/KIT · /g) || []).length + ' marcados');
paso('UN KIT NO SE OFRECE A SÍ MISMO', !libres.ids.includes('kz'));

const libresDelDeDentro = await T(() => {
  const g = window.__T;
  return g.piezasLibresDe('ka').map(x => x.id);
});
paso('AL KIT DE AUTOMATISMO NO SE LE OFRECE EL QUE YA LO LLEVA DENTRO',
  !libresDelDeDentro.includes('kA'), 'ofrecidos: '+libresDelDeDentro.join(', '));
paso('pero sí el otro kit del mismo nivel, que no haría bucle',
  libresDelDeDentro.includes('km'));
paso('y tampoco sus propias piezas, que ya están puestas',
  !libresDelDeDentro.includes('a1') && !libresDelDeDentro.includes('a3'));

const salto3 = await T(() => {
  const g = window.__T;
  /* kz dentro de km: ahora km → kz, y kA → km, así que kz NO puede
     llevar kA (sería kA → km → kz → kA, tres saltos). */
  g.S.piezasKit.km.push({ id:'k10', kit_id:'km', articulo_id:'kz', cantidad:1 });
  const l = g.piezasLibresDe('kz').map(x => x.id);
  g.S.piezasKit.km = g.S.piezasKit.km.filter(x => x.id !== 'k10');
  return l;
});
paso('Y EL BUCLE LARGO TAMBIÉN SE CORTA: tres saltos y vuelta al principio',
  !salto3.includes('kA') && !salto3.includes('km'),
  'ofrecidos: '+salto3.join(', '));

const buscando = await T(() => {
  const g = window.__T;
  /* «automatismo» a secas encontraría también las piezas, porque el buscador
     mira la familia y casi todas son de la familia «Automatismos»: eso es lo
     que se pidió el 17-12-2026. Se busca por el nombre del kit. */
  return g.opcionesPiezaKit(g.piezasLibresDe('kz'), 'kit automatismo');
});
paso('y el buscador encuentra un kit escribiendo su nombre',
  /Kit automatismo corredera/.test(buscando) && !/Chapa lisa/.test(buscando));

/* ================================================================
   2. El coste por los dos niveles
   ================================================================ */
bloque('El coste sube por los dos niveles');

const costes = await T(() => {
  const g = window.__T;
  return { manual: g.costeSumandoPiezas('km'),
           auto:   g.costeSumandoPiezas('ka'),
           entera: g.costeSumandoPiezas('kA') };
});
paso('la puerta manual cuesta 180 + 95 + 60 = 335', costes.manual === 335, costes.manual);
paso('el automatismo 300 + 120 + 9×4 + 40 = 496', costes.auto === 496, costes.auto);
paso('Y LA PUERTA AUTOMÁTICA LOS DOS JUNTOS: 335 + 496 = 831',
  costes.entera === 831, costes.entera);

const sinGuardar = await T(() => {
  const g = window.__T;
  /* Como si la base todavía no hubiera devuelto el coste del kit de dentro:
     el de fuera NO puede quedarse sin valorar por eso. */
  const ka = g.S.articulos.find(x => x.id === 'ka');
  const antes = ka.coste; ka.coste = null;
  const r = g.costeSumandoPiezas('kA');
  ka.coste = antes;
  return r;
});
paso('y si a la base aún no le ha dado tiempo de guardar el del kit de dentro, '+
     'se suman sus piezas en vez de dejarlo sin valorar', sinGuardar === 831, sinGuardar);

/* ================================================================
   3. Lo que sale del almacén
   ================================================================ */
bloque('Al cerrar el parte, del almacén salen materiales, no kits');

const fondo = await T(() => {
  const g = window.__T;
  const salida = g.materialesHastaElFondo([{ articulo_id:'kA', cantidad:1 }]);
  return { cuantos: salida.length,
           ids: salida.map(m => m.articulo_id),
           cants: salida.map(m => m.cantidad),
           hayKits: salida.some(m => {
             const a = g.articuloDe(m.articulo_id);
             return a && g.esKit(a); }),
           deKit: salida.map(m => m.deKit || '') };
});
paso('SALEN LOS SIETE MATERIALES DE ABAJO, no los dos kits',
  fondo.cuantos === 7, fondo.cuantos + ': ' + fondo.ids.join(', '));
paso('Y NINGUNO ES UN KIT: en la estantería no hay kits', !fondo.hayKits);
paso('con sus cantidades, 4 m de cremallera incluidos',
  fondo.cants.join(',') === '1,1,1,1,1,4,1', fondo.cants.join(','));
paso('y cada uno dice de qué kit venía, para enseñarlo al cerrar',
  fondo.deKit.every(Boolean), fondo.deKit.filter(Boolean).length + ' de 7');

const dosPuertas = await T(() => {
  const g = window.__T;
  const s = g.materialesHastaElFondo([{ articulo_id:'kA', cantidad:2 }]);
  const crem = s.find(m => m.articulo_id === 'a3');
  const motor = s.find(m => m.articulo_id === 'a1');
  return { crem: crem ? crem.cantidad : null, motor: motor ? motor.cantidad : null };
});
paso('CON DOS PUERTAS, LAS CANTIDADES SE MULTIPLICAN NIVEL A NIVEL: '+
     '2 puertas × 1 automatismo × 4 m = 8 m de cremallera',
  dosPuertas.crem === 8, dosPuertas.crem + ' m');
paso('y 2 motores', dosPuertas.motor === 2, dosPuertas.motor);

const tresNiveles = await T(() => {
  const g = window.__T;
  /* Tres niveles: un kit de obra que lleva la puerta automática entera. */
  const ko = { id:'ko', descripcion:'Kit obra completa', es_kit:true,
    kit_descuenta:'piezas', activo:true, coste:null, familia:'Puertas', unidad:'ud' };
  g.S.articulos.push(ko);
  if (g.S.catalogo !== g.S.articulos) g.S.catalogo.push(ko);
  g.S.piezasKit.ko = [{ id:'k20', kit_id:'ko', articulo_id:'kA', cantidad:2 }];
  const s = g.materialesHastaElFondo([{ articulo_id:'ko', cantidad:1 }]);
  g.S.articulos = g.S.articulos.filter(x => x.id !== 'ko');
  g.S.catalogo = g.S.catalogo.filter(x => x.id !== 'ko');
  delete g.S.piezasKit.ko;
  const crem = s.find(m => m.articulo_id === 'a3');
  return { cuantos: s.length, crem: crem ? crem.cantidad : null,
           hayKits: s.some(m => { const a = g.articuloDe(m.articulo_id);
                                  return a && g.esKit(a); }) };
});
paso('CON TRES NIVELES TAMBIÉN BAJA HASTA EL FONDO',
  tresNiveles.cuantos === 7 && !tresNiveles.hayKits, tresNiveles.cuantos+' materiales');
paso('y multiplica los tres: 1 × 2 puertas × 4 m = 8 m',
  tresNiveles.crem === 8, tresNiveles.crem + ' m');

const bucleGuardado = await T(() => {
  const g = window.__T;
  /* Un bucle no debería poder guardarse (la base lo impide), pero si alguna vez
     quedara uno de antes, la pantalla no puede colgarse al cerrar un parte. */
  g.S.piezasKit.ka.push({ id:'k30', kit_id:'ka', articulo_id:'kA', cantidad:1 });
  const t0 = Date.now();
  let salida = null, reventó = '';
  try { salida = g.materialesHastaElFondo([{ articulo_id:'kA', cantidad:1 }]); }
  catch(e){ reventó = e.message; }
  const ms = Date.now() - t0;
  g.S.piezasKit.ka = g.S.piezasKit.ka.filter(x => x.id !== 'k30');
  return { ms, reventó, filas: salida ? salida.length : -1 };
});
paso('UN BUCLE GUARDADO DE ANTES NO CUELGA LA PANTALLA: corta y sigue',
  bucleGuardado.reventó === '' && bucleGuardado.ms < 3000,
  bucleGuardado.ms + ' ms' + (bucleGuardado.reventó ? ', reventó: '+bucleGuardado.reventó : ''));

/* ================================================================
   4. Las familias de material
   ================================================================ */
bloque('Las familias de material, editables desde Equipo');

const fam = await T(() => {
  const g = window.__T;
  return { deSerie: g.FAMILIAS_MATERIAL.slice(),
           usadas: g.familiasMaterial() };
});
paso('DE SALIDA ESTÁ «PUERTAS», para ofertar la puerta entera',
  fam.deSerie.includes('Puertas'));
paso('Y «SERVICIOS», para lo que no es material: puesta en marcha, portes',
  fam.deSerie.includes('Servicios'));
paso('y siguen estando las de antes, que no se ha perdido ninguna',
  ['Seguridad','Automatismos','Motores','Tornillería','Otros']
    .every(x => fam.deSerie.includes(x)),
  fam.deSerie.length + ' familias');

const panel = await T(async () => {
  const g = window.__T;
  g.S.tab = 'equipo'; g.S.tabElegida = true;
  g.pintar();
  await new Promise(r => setTimeout(r, 700));
  const v = document.getElementById('vista');
  const t = v ? v.innerText : '';
  return { titulo: /Familias de material/.test(t),
           caja: !!document.querySelector('[data-lista="familias_material"], '+
                                          '[data-act="lista-add"][data-clave="familias_material"]'),
           html: (v ? v.innerHTML : '').includes('familias_material') };
});
paso('HAY PANEL PARA EDITARLAS EN EQUIPO, como los tipos de puerta',
  panel.titulo, panel.titulo ? '' : 'no sale el título');
paso('y es editable de verdad, no un rótulo', panel.caja || panel.html);

const guardada = await T(() => {
  const g = window.__T;
  /* Si hay una lista guardada en ajustes, manda esa. */
  const antes = g.S.ajustes ? g.S.ajustes.familias_material : undefined;
  if (g.S.ajustes) g.S.ajustes.familias_material = ['Puertas','Servicios','Mis cosas'];
  const r = g.familiasMaterial();
  if (g.S.ajustes){
    if (antes === undefined) delete g.S.ajustes.familias_material;
    else g.S.ajustes.familias_material = antes;
  }
  return r;
});
paso('LA LISTA GUARDADA MANDA SOBRE LA DE SERIE',
  guardada.includes('Mis cosas'), guardada.join(' | '));
paso('pero las familias YA USADAS siguen saliendo aunque se quiten de la lista, '+
     'para que quitar una no deje material sin clasificar',
  guardada.includes('Automatismos'), guardada.join(' | '));

console.log('\n'+ok+' bien, '+mal+' mal.');
const graves = errores.filter(x => !/fonts\.googleapis|ERR_TUNNEL|ERR_NAME|net::ERR|provocado por la prueba/.test(x));
if (graves.length) console.log('Errores de JavaScript:\n'+graves.join('\n'));
else console.log('Sin errores de JavaScript.');
await nav.close();
process.exit(mal || graves.length ? 1 : 0);
