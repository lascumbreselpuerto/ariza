/* ================================================================
   ficha-al-expediente.mjs — lo que ya está en la ficha no se
   vuelve a preguntar. Punto 4 de David, 28-12-2026.

     «¿Dónde y para quién? Se debería de coger de la ficha de la
      puerta toda esta información y de la del cliente, si dispone
      de los datos solicitados, aunque con la opción de poderlas
      cambiar a mano. Esto mismo sucede en todos los puntos
      siguientes: en la puerta, elementos de interacción,
      cumplimiento de normativa, etc. La aplicación vuelve a pedir
      toda esa información que ya inicialmente debe estar
      recopilada al realizar la inspección o la carga de datos a la
      propia puerta.»

   Lo que fija, que son las tres reglas que no se pueden saltar:

     1. Lo escrito a mano NO se pisa nunca.
     2. Un desplegable solo recibe un valor que pueda ofrecer.
     3. El expediente no se mueve solo después: coge los datos al
        abrirse y se queda con ellos, porque es la foto del día.
        (Decisión de David, preguntado expresamente el 28-12-2026.)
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

/* Una puerta con la ficha bien rellena y su cliente, que es el caso que
   David tiene: la ficha está hecha y el expediente la ignoraba. */
await T(() => {
  const g = window.__T;
  g.S.clientes.push({ id:'cli-f', nombre:'Naves del Sur S.L.', nif:'B11223344',
                      direccion:'Pol. Las Salinas, nave 12', poblacion:'El Puerto de Santa María',
                      telefono:'956 000 111', tipo:'Industria' });
  g.S.puertas.push({ id:'pu-f', codigo:'AR-9900', cliente_id:'cli-f',
                     cliente:'Naves del Sur S.L.', direccion:'Pol. Las Salinas, nave 12',
                     ubicacion:'Muelle de carga 3', tipo:'Seccional', uso:'Industrial',
                     marca:'Hörmann', modelo:'SPU F42', num_serie:'SR-77-2014',
                     denominacion:'Seccional del muelle 3',
                     ancho_mm:4000, alto_mm:4500, dintel_mm:600, peso_kg:320, n_hojas:1,
                     modo:'hombre_presente', usuarios:'informados_privado', estado:'operativa' });
});

/* ================================================================
   1. Qué da la ficha
   ================================================================ */
bloque('Lo que la ficha puede dar');

const da = await T(() => {
  const g = window.__T;
  const e = { id:'e1', puerta_id:'pu-f', cliente_id:'cli-f',
              situacion:'adecuacion', familia:'industrial', datos:{} };
  const l = g.loQueDaLaFicha(e);
  return { n: l.length, rutas: l.map(x => x.ruta),
           mapa: Object.fromEntries(l.map(x => [x.ruta, x.valor])) };
});
paso('la ficha da datos para el expediente', da.n >= 15, da.n + ' campos');
paso('el emplazamiento sale de la dirección y la población',
  /Las Salinas/.test(da.mapa['obra.emplazamiento']||'') &&
  /Puerto/.test(da.mapa['obra.emplazamiento']||''), da.mapa['obra.emplazamiento']);
paso('el titular y su NIF, del cliente',
  da.mapa['obra.titular'] === 'Naves del Sur S.L.' && da.mapa['obra.nif_titular'] === 'B11223344');
paso('la situación dentro del edificio, de la puerta',
  da.mapa['obra.ubicacion'] === 'Muelle de carga 3');
paso('marca, modelo y número de serie',
  da.mapa['puerta.marca'] === 'Hörmann' && da.mapa['puerta.modelo'] === 'SPU F42' &&
  da.mapa['puerta.serie'] === 'SR-77-2014');
paso('las medidas, que son las que alguien midió una vez',
  da.mapa['puerta.ancho'] === 4000 && da.mapa['puerta.alto'] === 4500 &&
  da.mapa['puerta.dintel'] === 600 && da.mapa['puerta.peso'] === 320);
paso('y en una puerta que ya existía, la fabricación original',
  da.mapa['orig.fabricante'] === 'Hörmann' && da.mapa['orig.serie'] === 'SR-77-2014');

bloque('Los desplegables solo reciben lo que pueden ofrecer');
paso('el tipo de puerta pasa: las dos listas son la misma',
  da.mapa['puerta.tipo'] === 'Seccional', da.mapa['puerta.tipo']);
paso('cómo se da la orden, también', da.mapa['puerta.modo'] === 'hombre_presente');
paso('quién la usa, también', da.mapa['puerta.usuarios'] === 'informados_privado',
  da.mapa['puerta.usuarios']);
paso('«Industrial» pasa, que está en las dos listas',
  da.mapa['puerta.uso_puerta'] === 'Industrial', da.mapa['puerta.uso_puerta']);

const retail = await T(() => {
  const g = window.__T;
  const p = g.S.puertas.find(x => x.id === 'pu-f');
  const antes = p.uso; p.uso = 'Retail';
  const r = g.loQueDaLaFicha({ id:'e1', puerta_id:'pu-f', cliente_id:'cli-f',
            situacion:'adecuacion', familia:'industrial', datos:{} })
    .find(x => x.ruta === 'puerta.uso_puerta');
  const inventado = p.tipo; p.tipo = 'Puerta voladora';
  const t = g.loQueDaLaFicha({ id:'e1', puerta_id:'pu-f', cliente_id:'cli-f',
            situacion:'adecuacion', familia:'industrial', datos:{} })
    .find(x => x.ruta === 'puerta.tipo');
  p.uso = antes; p.tipo = inventado;
  return { retail: !!r, tipoRaro: !!t };
});
paso('«Retail» NO se cuela como destino: el expediente no lo ofrece',
  retail.retail === false);
paso('ni un tipo de puerta que no esté en la lista', retail.tipoRaro === false);

/* ================================================================
   2. Lo escrito a mano no se pisa
   ================================================================ */
bloque('Lo que ya está escrito manda');

const pisa = await T(() => {
  const g = window.__T;
  const e = { id:'e2', puerta_id:'pu-f', cliente_id:'cli-f',
              situacion:'adecuacion', familia:'industrial',
              datos:{ puerta:{ marca:'Lo que puso el técnico', ancho:3800 },
                      obra:{ titular:'Otro titular distinto' } } };
  const l = g.loQueDaLaFicha(e);
  const falta = g.faltaPorTraer(e).map(x => x.ruta);
  return {
    marcaVacia:  (l.find(x => x.ruta === 'puerta.marca')||{}).vacio,
    anchoVacio:  (l.find(x => x.ruta === 'puerta.ancho')||{}).vacio,
    titularVacio:(l.find(x => x.ruta === 'obra.titular')||{}).vacio,
    modeloVacio: (l.find(x => x.ruta === 'puerta.modelo')||{}).vacio,
    falta,
  };
});
paso('una marca escrita a mano NO cuenta como vacía', pisa.marcaVacia === false);
paso('ni una medida corregida en obra', pisa.anchoVacio === false);
paso('ni un titular distinto del de la ficha', pisa.titularVacio === false);
paso('lo que sí está vacío se puede traer', pisa.modeloVacio === true);
paso('y los tres escritos quedan fuera de lo que se va a traer',
  !pisa.falta.includes('puerta.marca') && !pisa.falta.includes('puerta.ancho') &&
  !pisa.falta.includes('obra.titular'),
  pisa.falta.length + ' por traer');

const mete = await T(() => {
  const g = window.__T;
  const e = { id:'e3', puerta_id:'pu-f', cliente_id:'cli-f',
              situacion:'adecuacion', familia:'industrial' };
  const dd = { puerta:{ marca:'Lo que puso el técnico' } };
  const n = g.meterLoDeLaFicha(e, dd);
  return { n, marca: dd.puerta.marca, modelo: dd.puerta.modelo,
           titular: (dd.obra||{}).titular, deFicha: Object.keys(dd.de_ficha||{}),
           marcaEnOrigen: !!(dd.de_ficha||{})['puerta.marca'] };
});
paso('al rellenar de golpe, lo escrito sigue intacto',
  mete.marca === 'Lo que puso el técnico');
paso('y lo vacío se rellena', mete.modelo === 'SPU F42' && !!mete.titular);
paso('queda anotado qué vino de la ficha', mete.deFicha.length === mete.n, mete.n);
paso('y lo escrito a mano NO figura como traído', mete.marcaEnOrigen === false);

/* ================================================================
   3. El expediente no se mueve después
   ================================================================ */
bloque('La foto del día no cambia sola');

const foto = await T(() => {
  const g = window.__T;
  const e = { id:'e4', puerta_id:'pu-f', cliente_id:'cli-f',
              situacion:'adecuacion', familia:'industrial' };
  const dd = {};
  g.meterLoDeLaFicha(e, dd);
  const antes = dd.puerta.modelo;
  /* Alguien cambia la ficha después: el expediente no se entera, y es lo
     que David pidió. Para traerlo hay que pulsar. */
  const p = g.S.puertas.find(x => x.id === 'pu-f');
  const orig = p.modelo; p.modelo = 'SPU 40 (cambiado después)';
  const despues = dd.puerta.modelo;
  const falta = g.faltaPorTraer(Object.assign({}, e, { datos: dd })).length;
  p.modelo = orig;
  return { antes, despues, falta };
});
paso('el dato del expediente no cambia al cambiar la ficha',
  foto.antes === foto.despues && foto.despues === 'SPU F42', foto.despues);
paso('y tampoco se ofrece traerlo otra vez: el hueco ya está lleno',
  foto.falta === 0, foto.falta);

/* ================================================================
   4. Lo que se ve en pantalla
   ================================================================ */
bloque('El aviso y el botón');

const pantalla = await T(() => {
  const g = window.__T;
  const vacio = { id:'e5', puerta_id:'pu-f', cliente_id:'cli-f',
                  situacion:'adecuacion', familia:'industrial', datos:{} };
  const obra = g.avisoTraerFicha(vacio, 'obra.');
  const puerta = g.avisoTraerFicha(vacio, 'puerta.');
  const dd = {}; g.meterLoDeLaFicha(vacio, dd);
  const lleno = Object.assign({}, vacio, { datos: dd });
  const yaEsta = g.avisoTraerFicha(lleno, 'obra.');
  const sinPuerta = g.avisoTraerFicha({ id:'e6', datos:{} }, 'obra.');
  return { obra, puerta, yaEsta, sinPuerta };
});
paso('en «Dónde y para quién» sale el aviso con el código de la puerta',
  /AR-9900/.test(pantalla.obra));
paso('y dice cuáles son, no solo cuántos', /Titular|Emplazamiento/.test(pantalla.obra));
paso('con su botón', /data-act="exp-traer-ficha"/.test(pantalla.obra));
paso('acotado a ese apartado', /data-pre="obra\."/.test(pantalla.obra));
paso('promete lo que cumple: solo rellena lo vacío',
  /Solo rellena lo que esté vacío/.test(pantalla.obra));
paso('en «La puerta» sale el suyo, con lo de la puerta',
  /Marca|Modelo/.test(pantalla.puerta) && /data-pre="puerta\."/.test(pantalla.puerta));
paso('el de obra NO habla de la marca de la puerta', !/Marca/.test(pantalla.obra));
paso('cuando ya está todo traído, se dice de dónde salió',
  /vinieron de la ficha/.test(pantalla.yaEsta), pantalla.yaEsta.slice(0, 80));
paso('y se avisa de que la ficha puede haber cambiado desde entonces',
  /si la ficha ha cambiado después, esto no se ha movido/.test(pantalla.yaEsta));
paso('sin puerta no hay nada que traer ni nada que decir', pantalla.sinPuerta === '');

/* ================================================================
   5. Al abrir el expediente ya viene relleno
   ================================================================ */
bloque('El camino de verdad: abrir un informe desde una inspección');

const fuente = await T(() => String(window.__T.informeDeInspeccion));
paso('el informe nace con lo de la ficha dentro',
  /meterLoDeLaFicha\(/.test(fuente));
paso('y con el inventario de componentes de la puerta',
  /expTraerComponentes\(/.test(fuente));
const traerComp = await T(() => String(window.__T.expTraerComponentes));
paso('el inventario no pisa lo contestado en obra',
  /no se pisa/.test(traerComp) || /if \(!d\.estado\)/.test(traerComp));

bloque('La tabla de correspondencias se puede leer');
const tabla = await T(() => window.__T.DE_LA_FICHA.map(x => x[0]));
paso('cada campo del expediente dice de dónde sale, uno por uno',
  tabla.length >= 18, tabla.length + ' correspondencias');
paso('no hay ninguna repetida', new Set(tabla).size === tabla.length);
paso('y todas apuntan a un apartado conocido',
  tabla.every(r => /^(obra|puerta|orig)\./.test(r)),
  tabla.filter(r => !/^(obra|puerta|orig)\./.test(r)).join(', ') || 'todas');

/* ---------------------------------------------------------------- */
console.log('\n'+(errores.length ? 'ERRORES DE LA PÁGINA:\n  '+errores.join('\n  ')
                                 : 'sin errores de página'));
if (errores.length) mal += errores.length;
console.log('\n'+ok+' bien, '+mal+' mal');
await nav.close();
process.exit(mal ? 1 : 0);
