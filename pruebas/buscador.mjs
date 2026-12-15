/* ================================================================
   buscador.mjs — buscar una asistencia por lo que uno recuerda.

   POR QUÉ EXISTE ESTA SUITE.

   DAVID, 15-12-2026: «en el buscador de asistencias busco una
   asistencia por la dirección del cliente, por el nombre y por el
   teléfono y no me sale nada. Sin embargo busco el cliente con el
   buscador y sí me sale.»

   Tenía razón, y eran dos fallos a la vez:

   1. Los dos buscadores (Avisos y Realizadas) miraban el contacto
      escrito EN EL AVISO y la dirección de la PUERTA, pero no la
      ficha del cliente. El teléfono que la oficina tiene guardado
      del cliente no servía para encontrar sus asistencias: solo
      servía si alguien lo había vuelto a escribir en el aviso.

   2. Con la dirección era más fino: el de Realizadas buscaba en
      dondeAsistencia(), que devuelve UNA dirección en cascada (la de
      la puerta; si no, la del centro; si no, la del cliente). Para
      enseñar está bien, porque solo cabe una. Para buscar no: si la
      puerta tenía su dirección, la del cliente no se miraba nunca, y
      es la que uno recuerda cuando llama alguien.

   Y había un tercer motivo para no encontrar nada que no era un
   fallo: el buscador de Avisos solo mira las ABIERTAS. Si la visita
   ya está cerrada no sale, y el mensaje decía «búscala en
   Realizadas» sin decir si había algo que buscar.

   Lo que fija:
     1. Que se encuentra por el teléfono de la FICHA del cliente.
     2. Que se encuentra por su dirección aunque la puerta tenga otra.
     3. Que se encuentra por el nombre, el NIF, el correo y el centro.
     4. Que el teléfono se encuentra se teclee con espacios o sin ellos.
     5. Que lo que se encuentra abierto se encuentra también cerrado.
     6. Que cuando no hay nada abierto, dice cuántas cerradas encajan.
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

/* ================================================================
   La siembra: el caso de David, montado a propósito
   ================================================================
   Un cliente con su dirección y su teléfono en la ficha, y una puerta
   que tiene SU PROPIA dirección, distinta. Es el caso que falla: la
   dirección de la puerta tapaba la del cliente. */
bloque('El caso: cliente con ficha y puerta con otra dirección');

const sembrado = await pag.evaluate(async () => {
  const g = window.__T, S = g.S;
  const cli = { id:'cli-busca', nombre:'Mayorista de Frutas del Sur S.L.',
                direccion:'Polígono El Palmar, nave 14', poblacion:'Jerez de la Frontera',
                provincia:'Cádiz', telefono:'956 330 441', email:'compras@frutasdelsur.example',
                nif:'B11223344', activo:true };
  await g.sb.from('clientes').insert(cli);
  /* La puerta está en otro sitio: el muelle de carga, con su dirección. */
  const pu = { id:'pu-busca', codigo:'AR-0912', cliente_id:'cli-busca',
               tipo:'Corredera', marca:'Erreka', modelo:'Rino 4',
               direccion:'Carretera de Trebujena km 3', ubicacion:'Muelle de carga',
               estado:'operativa' };
  await g.sb.from('puertas').insert(pu);
  /* Una abierta y otra ya cerrada, para probar las dos pantallas. */
  const abierta = { id:'av-busca-ab', tipo:'averia', estado:'tecnico_asignado',
    prioridad:'normal', cliente_id:'cli-busca', puerta_id:'pu-busca',
    descripcion:'La hoja se sale de la guía', creado:new Date().toISOString() };
  const cerrada = { id:'av-busca-ce', tipo:'averia', estado:'cerrado',
    prioridad:'normal', cliente_id:'cli-busca', puerta_id:'pu-busca',
    descripcion:'Cambiada la banda de seguridad', trabajo:'Banda nueva puesta',
    creado:new Date().toISOString(), cerrado:new Date().toISOString(), horas:2 };
  await g.sb.from('avisos').insert(abierta);
  await g.sb.from('avisos').insert(cerrada);
  await g.cargar();
  return { clientes: (S.clientes||[]).length, avisos: (S.avisos||[]).length };
});
paso('la siembra entra', sembrado.clientes > 0 && sembrado.avisos > 0,
  sembrado.clientes + ' clientes, ' + sembrado.avisos + ' asistencias');

/* El ayudante: busca con el texto y devuelve qué asistencias encajan. */
const buscar = (q) => pag.evaluate(async (texto) => {
  const g = window.__T;
  const abiertas = (g.S.avisos || []).filter(a => !a.cerrado && !a.archivado);
  const cerradas = (g.S.avisos || []).filter(a => a.cerrado);
  const q = texto.trim().toLowerCase();
  return {
    abiertas: abiertas.filter(a => g.encajaAsis(a, q)).map(a => a.id),
    cerradas: cerradas.filter(a => g.encajaAsis(a, q)).map(a => a.id),
  };
}, q);

/* ================================================================
   1. Lo que David buscó
   ================================================================ */
bloque('Buscar por lo que recuerda la oficina');

const porTelefono = await buscar('956 330 441');
paso('POR EL TELÉFONO DE LA FICHA DEL CLIENTE',
  porTelefono.abiertas.includes('av-busca-ab'),
  porTelefono.abiertas.join(', ') || 'no sale ninguna');

const porDireccion = await buscar('Polígono El Palmar');
paso('POR LA DIRECCIÓN DEL CLIENTE, aunque la puerta tenga otra',
  porDireccion.abiertas.includes('av-busca-ab'),
  porDireccion.abiertas.join(', ') || 'no sale ninguna');

const porNombre = await buscar('Mayorista de Frutas');
paso('POR EL NOMBRE DEL CLIENTE', porNombre.abiertas.includes('av-busca-ab'),
  porNombre.abiertas.join(', ') || 'no sale ninguna');

const porPoblacion = await buscar('Jerez');
paso('y por su población', porPoblacion.abiertas.includes('av-busca-ab'));

const porNif = await buscar('B11223344');
paso('y por su NIF, que es como lo busca quien factura',
  porNif.abiertas.includes('av-busca-ab'));

const porCorreo = await buscar('compras@frutasdelsur');
paso('y por su correo', porCorreo.abiertas.includes('av-busca-ab'));

/* Lo que ya funcionaba, que tiene que seguir funcionando. */
const porPuerta = await buscar('AR-0912');
paso('la puerta por su código sigue encontrándose',
  porPuerta.abiertas.includes('av-busca-ab'));
const porDirPuerta = await buscar('Trebujena');
paso('y la dirección de la puerta también',
  porDirPuerta.abiertas.includes('av-busca-ab'));
const porTexto = await buscar('se sale de la guía');
paso('y lo que dice el aviso', porTexto.abiertas.includes('av-busca-ab'));

/* ================================================================
   2. El teléfono, se teclee como se teclee
   ================================================================
   En la ficha está «956 330 441» y uno teclea el número seguido, o al
   revés: en la ficha seguido y uno con espacios. Las dos tienen que
   valer, porque nadie recuerda cómo lo escribió. */
bloque('El teléfono, con espacios o sin ellos');

const seguido = await buscar('956330441');
paso('tecleado seguido encuentra el que está con espacios',
  seguido.abiertas.includes('av-busca-ab'), seguido.abiertas.join(', ') || 'no sale');

const trozo = await buscar('330441');
paso('y un trozo del número también', trozo.abiertas.includes('av-busca-ab'));

/* El atajo de comparar sin espacios solo entra a partir de seis cifras: con
   menos, un número suelto arrastraría media lista. Se comprueba con cinco
   cifras que NO están escritas seguidas en ningún sitio («95633» no aparece
   en «956 330 441»), porque un número corto como «33» sí sale de verdad dentro
   del NIF B11223344 y encontrarlo ahí es lo correcto: eso es búsqueda de texto,
   no el atajo. La primera versión de esta prueba buscaba «33» y daba por fallo
   un acierto. (15-12-2026) */
const cinco = await buscar('95633');
paso('con cinco cifras no entra el atajo del teléfono',
  !cinco.abiertas.includes('av-busca-ab'), cinco.abiertas.length + ' abiertas');
const seis = await buscar('956330');
paso('y con seis sí', seis.abiertas.includes('av-busca-ab'));

/* ================================================================
   3. Lo mismo en Realizadas
   ================================================================
   Lo que se encuentra abierto tiene que encontrarse cerrado: si no,
   la asistencia desaparece el día que se cierra. */
bloque('Las ya cerradas, en Realizadas');

paso('la cerrada sale POR EL TELÉFONO del cliente',
  porTelefono.cerradas.includes('av-busca-ce'), porTelefono.cerradas.join(', ') || 'no sale');
paso('y por la dirección del cliente',
  porDireccion.cerradas.includes('av-busca-ce'));
paso('y por su nombre', porNombre.cerradas.includes('av-busca-ce'));
const porTrabajo = await buscar('banda de seguridad');
paso('y por lo que se hizo en ella', porTrabajo.cerradas.includes('av-busca-ce'));

/* ================================================================
   4. Cuando no hay nada abierto, que lo diga
   ================================================================ */
bloque('Buscar algo que ya está cerrado');

const pantalla = await pag.evaluate(async () => {
  const g = window.__T;
  /* Algo que SOLO está en la cerrada: así la pantalla de Avisos no
     encuentra nada abierto y tiene que avisar de la cerrada. */
  g.S.buscaAsis = 'banda de seguridad';
  g.S.tab = 'avisos'; g.S.tabElegida = true;
  g.pintar();
  await new Promise(r => setTimeout(r, 500));
  const c = document.getElementById('vista') || document.body;
  return { texto: c.innerText.slice(0, 900),
           hayBoton: !!document.querySelector('[data-act="busca-asis-cerradas"]') };
});
paso('dice que no hay ninguna ABIERTA que lo diga',
  /Ninguna asistencia ABIERTA/.test(pantalla.texto),
  (pantalla.texto.match(/Ninguna[^\n]{0,80}/) || [''])[0]);
paso('Y DICE CUÁNTAS CERRADAS SÍ ENCAJAN, en vez de dejarte a ciegas',
  /hay 1 ya cerrada que sí/.test(pantalla.texto),
  (pantalla.texto.match(/hay \d+ ya cerrada[^\n]{0,40}/) || ['no lo dice'])[0]);
paso('con un botón para verlas', pantalla.hayBoton);

const salto = await pag.evaluate(async () => {
  const g = window.__T;
  const b = document.querySelector('[data-act="busca-asis-cerradas"]');
  if (b) b.click();
  await new Promise(r => setTimeout(r, 600));
  return { tab: g.S.tab, histBusca: g.S.histBusca, buscaAsis: g.S.buscaAsis,
           texto: (document.getElementById('vista') || document.body).innerText };
});
paso('el botón lleva a Realizadas', salto.tab === 'realizadas', salto.tab);
paso('y SE LLEVA LA BÚSQUEDA, sin tener que teclearla otra vez',
  salto.histBusca === 'banda de seguridad', salto.histBusca || '(vacía)');
paso('y allí sí aparece la asistencia', /AR-0912|Mayorista/.test(salto.texto),
  salto.texto.slice(0, 60).replace(/\n/g, ' '));

console.log('\n'+ok+' bien, '+mal+' mal.');
const graves = errores.filter(x => !/fonts\.googleapis|ERR_TUNNEL|ERR_NAME|net::ERR|provocado por la prueba/.test(x));
if (graves.length) console.log('Errores de JavaScript:\n'+graves.join('\n'));
else console.log('Sin errores de JavaScript.');
await nav.close();
process.exit(mal || graves.length ? 1 : 0);
