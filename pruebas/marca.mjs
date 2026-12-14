/* ================================================================
   marca.mjs — que cada empresa salga con su nombre.

   POR QUÉ EXISTE ESTA SUITE.

   David decidió el 22-11-2026 que «Safe2door» es la herramienta y
   «Ariza Puertas y Automatismos S.L.U.» una de las empresas que la
   usa, y que cada empresa cliente usaría sus propios datos, nombre y
   logo en sus documentos.

   El repaso del 13-12-2026 encontró el nombre y el teléfono de Ariza
   escritos a mano en ocho sitios del código, entre ellos la cláusula
   OBJETO de los contratos de mantenimiento y el pie de la ficha que ve
   quien escanea el QR de una puerta. Instalada en otra empresa, su
   cliente escaneaba la puerta y leía el nombre de Ariza, y su contrato
   decía que el servicio lo presta Ariza.

   Dos de esos ocho no eran descuido: la ficha de la puerta y el
   contrato se abren SIN sesión, y sus procedimientos del servidor no
   devolvían los datos de la empresa. No había de dónde sacarlos.

   ASÍ QUE AQUÍ NO SE COMPRUEBA QUE SALGA «ARIZA», que es justo el
   error que tapó el fallo del dominio cuatro semanas: una prueba que
   escribe el dato a mano no lo comprueba, lo copia. La aplicación se
   carga con OTRA empresa en los ajustes y se mira si Ariza se cuela
   por algún lado. El día que Safe2door se instale en una empresa de
   verdad, esta suite ya lo ha ensayado.

   Lo que fija:
     1. Que los documentos de la oficina llevan la empresa de Equipo.
     2. Que las cláusulas de fábrica del contrato también.
     3. Que las pantallas que ve el cliente, sin sesión, también.
     4. Que sin datos de empresa no se inventa ningún nombre.
     5. Que no queda ningún nombre ni teléfono escrito en el código.
     6. Que el administrador no es un correo escrito a mano.
   ================================================================ */
import { chromium } from 'playwright';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
const AQUI = dirname(fileURLToPath(import.meta.url));
const URL_APP = process.env.ARIZA_URL || 'http://127.0.0.1:8899/index.html';

let ok = 0, mal = 0;
const paso = (t, bien, extra='') => { bien ? ok++ : mal++;
  console.log((bien?'  OK  ':' FALLA ')+t+(extra!==''&&extra!==undefined?' → '+String(extra):'')); };
const bloque = t => console.log('\n· '+t);

/* La empresa inventada con la que se carga todo. Ni una letra de Ariza. */
const OTRA = {
  razon_social: 'Puertas Levante S.L.U.',
  nombre_comercial: 'LEVANTE Automatismos',
  nif: 'B99887766',
  domicilio: 'Carrer del Mar 8',
  poblacion: 'Gandía', provincia: 'Valencia', cp: '46700',
  telefono: '962 111 222',
  email: 'taller@puertaslevante.example',
  representante: 'Vicent Soler Ibáñez',
  cargo_firmante: 'Administrador',
};
/* Lo que NO puede aparecer en ningún sitio con esos ajustes puestos.
   El dominio (arizapa.es) queda FUERA a propósito: de ese se ocupa dominio.mjs,
   y ahí sale bien porque es el sitio desde el que se sirve la aplicación. Si se
   metiera aquí, esta suite se pondría roja por algo que está bien, y un rojo
   que no es un fallo enseña a no mirar los rojos. */
/* Con límite de palabra: sin él, «binarizar» y «regularizarlas» llevaban
   «ariza» dentro y la prueba salía roja por palabras españolas corrientes. */
const DE_ARIZA = /\bAriza\b(?!pa)|661 ?352 ?795|610 ?411 ?032|arizapuertasautomaticas/i;
/* «David Ariza Arana» es el nombre de una PERSONA, no de la empresa: sale como
   técnico que firma un parte y como quien aportó el ejemplar de una norma, y
   los dos son hechos que tienen que seguir ahí. Lo que se persigue aquí es la
   empresa escrita a mano, así que el nombre propio se quita antes de buscar. */
const sinNombrePropio = (t) => String(t).replace(/David\s+Ariza(\s+Arana)?/gi, '(persona)');

const ENV = { ...process.env, LANG:'es_ES.UTF-8', LANGUAGE:'es_ES:es', LC_ALL:'es_ES.UTF-8' };
const nav = await chromium.launch({ env: ENV, args:['--lang=es-ES'] });
const errores = [];
const ctx = await nav.newContext({ viewport:{width:1320,height:1400}, locale:'es-ES',
                                   timezoneId:'Europe/Madrid' });
await ctx.addInitScript(a => { window.__AJUSTES = a; }, { empresa: OTRA });

const pag = await ctx.newPage();
pag.on('pageerror', e => errores.push('JS: '+e.message));
pag.on('console', m => { if (m.type() === 'error') errores.push('consola: '+m.text()); });
await pag.goto(URL_APP);
await pag.waitForTimeout(2200);

/* ================================================================
   1. Los documentos que imprime la oficina
   ================================================================ */
bloque('Los documentos de la oficina');

const capturar = (fn, args) => pag.evaluate(async ([f, a]) => {
  const g = window.__T;
  let html = '';
  const abrir = window.open;
  window.open = () => ({ document:{ write: t => { html += t; }, close(){} },
                         focus(){}, print(){} });
  try { await g[f].apply(null, a); } catch(err){ html = 'ERROR: '+err.message; }
  finally { window.open = abrir; }
  await new Promise(r => setTimeout(r, 500));
  return html;
}, [fn, args]);

/* El parte de trabajo: el papel que firma el cliente en la obra. */
const parte = await pag.evaluate(async () => {
  const g = window.__T, S = g.S;
  let a = (S.avisos || []).find(x => x.cerrado);
  if (!a){
    /* La siembra base no trae ninguna visita cerrada, así que se pone una: el
       parte es el papel que firma el cliente y tiene que probarse. */
    a = { id:'av-marca', tipo:'averia', estado:'cerrado', prioridad:'normal',
          tecnico_id:'usuario-admin', cliente_id: S.clientes[0].id,
          puerta_id: (S.puertas[0] || {}).id || null,
          descripcion:'La puerta no cierra', trabajo:'Cambiada la banda',
          creado:new Date().toISOString(), cerrado:new Date().toISOString(), horas:2 };
    await g.sb.from('avisos').insert(a);
    S.avisos = S.avisos || []; S.avisos.unshift(a);
  }
  return a.id;
});
if (parte){
  const h = await capturar('hojaParte', [parte]);
  paso('el parte de trabajo se monta', h.length > 300, h.slice(0, 60));
  paso('EL PARTE LLEVA LA EMPRESA DE EQUIPO', /Puertas Levante/.test(h));
  paso('y no se cuela Ariza por ningún lado', !DE_ARIZA.test(sinNombrePropio(h)),
    (h.match(/.{0,40}(Ariza|661 ?352).{0,30}/) || ['limpio'])[0]);
} else {
  paso('hay una visita en la siembra con la que probar el parte', false);
}

/* El contrato de mantenimiento: el que firma el cliente. */
const contrato = await pag.evaluate(async () => {
  const g = window.__T, S = g.S;
  const cli = S.clientes[0];
  /* A la base, no solo a S: la pantalla del cliente lo pide por RPC igual que
     en el servidor, así que sembrarlo en memoria no bastaba. */
  const k = { id:'k-marca', cliente_id: cli.id, referencia:'MAN-0001',
    estado:'activo', fecha_alta:'2026-01-01', fecha_vencimiento:'2027-01-01',
    periodicidad_meses:12, precio_anual:480, a_peticion:false,
    mano_obra_incluida:true, desplazamiento_incluido:true,
    descuento_material:10, descuento_mano_obra:5, prioridad_horas:24,
    clausulas:[], token:'MARCA123', renovacion_auto:true };
  await g.sb.from('contratos').insert(k);
  S.contratos = S.contratos || []; S.contratos.unshift(k);
  return 'k-marca';
});
const hk = await capturar('hojaContrato', [contrato]);
paso('el contrato se monta', hk.length > 300, hk.slice(0, 60));
paso('EL CONTRATO DICE QUIÉN PRESTA EL SERVICIO, de Equipo',
  /Puertas Levante/.test(hk));
paso('y no se cuela Ariza', !DE_ARIZA.test(hk),
  (hk.match(/.{0,40}(Ariza|661 ?352|arizapuertas).{0,30}/i) || ['limpio'])[0]);

/* ================================================================
   2. Las cláusulas de fábrica del contrato
   ================================================================
   La cláusula OBJETO decía «Ariza Puertas y Automatismos S.L.U. se
   encarga del mantenimiento…». Es el texto que firma el cliente. */
bloque('Las cláusulas del contrato');

const cl = await pag.evaluate(() => {
  const g = window.__T;
  return (g.clausulasFabrica({ periodicidad_meses:12, mano_obra_incluida:true,
    desplazamiento_incluido:true, descuento_material:10, descuento_mano_obra:5,
    prioridad_horas:24, renovacion_auto:true }) || []).join('\n');
});
paso('las cláusulas se generan', cl.length > 200, cl.length + ' caracteres');
paso('LA CLÁUSULA DE OBJETO NOMBRA A LA EMPRESA DE EQUIPO',
  /OBJETO\. Puertas Levante S\.L\.U\. se encarga/.test(cl),
  (cl.match(/OBJETO\.[^.]{0,60}/) || [''])[0]);
paso('y ninguna cláusula nombra a Ariza', !DE_ARIZA.test(cl),
  (cl.match(/.{0,40}Ariza.{0,30}/) || ['limpio'])[0]);

/* ================================================================
   3. Lo que ve el cliente sin identificarse
   ================================================================ */
bloque('Las pantallas del cliente');

/* La ficha de la puerta, por su QR. Esta pantalla no tenía NINGUNA
   prueba hasta hoy, y el simulador de su procedimiento ni siquiera
   devolvía lo que devuelve el servidor. */
const ficha = await pag.evaluate(async () => {
  const g = window.__T;
  const pu = (g.S.puertas || [])[0];
  const et = (g.S.etiquetas || []).find(x => x.codigo === pu.codigo);
  await g.vistaPublica({ codigo: pu.codigo, token: et ? et.token : 'ZZZZ' });
  await new Promise(r => setTimeout(r, 600));
  const c = document.getElementById('publica-in');
  return { texto: c ? c.innerText : '', html: c ? c.innerHTML : '' };
});
paso('la ficha de la puerta se abre con su QR', /Puerta/.test(ficha.texto),
  ficha.texto.slice(0, 50).replace(/\n/g, ' '));
paso('EL PIE LLEVA LA EMPRESA DE EQUIPO', /LEVANTE Automatismos|Puertas Levante/.test(ficha.texto),
  (ficha.texto.match(/[^\n]*Instalación, mantenimiento[^\n]*/) || ['(sin pie)'])[0].slice(0, 60));
paso('y el cliente NO lee el nombre de Ariza', !DE_ARIZA.test(ficha.html),
  (ficha.html.match(/.{0,40}(Ariza|661 ?352).{0,30}/) || ['limpio'])[0]);

/* El contrato visto por el cliente. */
const kpub = await pag.evaluate(async () => {
  const g = window.__T;
  await g.vistaContratoPublico('MARCA123');
  await new Promise(r => setTimeout(r, 600));
  const c = document.getElementById('publica-in');
  return { texto: c ? c.innerText : '', html: c ? c.innerHTML : '' };
});
paso('el contrato del cliente se abre por su enlace',
  /Contrato de mantenimiento/.test(kpub.texto), kpub.texto.slice(0, 45).replace(/\n/g, ' '));
paso('y tampoco se cuela Ariza ahí', !DE_ARIZA.test(kpub.html),
  (kpub.html.match(/.{0,40}(Ariza|661 ?352).{0,30}/) || ['limpio'])[0]);

/* El presupuesto que no se encuentra: la pantalla daba el teléfono de
   Ariza escrito a mano, justo cuando el cliente va a llamar. */
const perdido = await pag.evaluate(async () => {
  const g = window.__T;
  await g.vistaPresupuestoPublico('NOEXISTE1234');
  await new Promise(r => setTimeout(r, 600));
  const c = document.getElementById('publica-in');
  return c ? c.innerText : '';
});
paso('el enlace que no vale dice que no se ha encontrado',
  /No encontrado/.test(perdido));
paso('Y DA EL TELÉFONO DE LA EMPRESA DE EQUIPO, que es cuando se llama',
  /962 111 222/.test(perdido),
  (perdido.match(/[^\n]*contacto[^\n]*/) || ['(sin teléfono)'])[0].slice(0, 70));
paso('no el de Ariza', !DE_ARIZA.test(perdido));

/* ================================================================
   4. Sin datos de empresa no se inventa ningún nombre
   ================================================================ */
bloque('Sin datos de empresa puestos');

const ctx2 = await nav.newContext({ viewport:{width:1320,height:1400}, locale:'es-ES',
                                    timezoneId:'Europe/Madrid' });
await ctx2.addInitScript(() => { window.__AJUSTES = {}; });
const pag2 = await ctx2.newPage();
pag2.on('pageerror', e => errores.push('JS(vacío): '+e.message));
await pag2.goto(URL_APP);
await pag2.waitForTimeout(2000);

const vacia = await pag2.evaluate(async () => {
  const g = window.__T;
  const pu = (g.S.puertas || [])[0];
  const et = (g.S.etiquetas || []).find(x => x.codigo === pu.codigo);
  await g.vistaPublica({ codigo: pu.codigo, token: et ? et.token : 'ZZZZ' });
  await new Promise(r => setTimeout(r, 600));
  const c = document.getElementById('publica-in');
  return c ? c.innerHTML : '';
});
/* Sin ajustes de empresa, la aplicación cae a los valores de serie, que son
   los de Ariza y están ahí a conciencia. Lo que NO puede pasar es que la
   pantalla del cliente invente un nombre que nadie ha puesto: o sale el de
   serie, o no sale pie. Las dos cosas valen; lo que no vale es un tercer
   nombre salido de la nada. */
paso('la ficha se abre igual sin ajustes de empresa', vacia.length > 100);
paso('y el pie o sale de los valores de serie o no sale, pero no se inventa',
  !/Puertas Levante|LEVANTE/.test(vacia));

/* ================================================================
   5. Que no quede nada escrito a mano en el código
   ================================================================ */
bloque('El código, por dentro');

const fuente = readFileSync(join(AQUI, 'index.html'), 'utf8');
const lineas = fuente.split('\n');
/* Se buscan los datos de Ariza fuera de los dos sitios donde valen: el bloque
   de valores de serie (EMPRESA_DE_SERIE) y los respaldos del tipo
   (em.razon_social || 'Ariza…'), que solo se usan si Equipo está vacío. */
/* Los comentarios se quitan DE VERDAD, siguiendo la apertura y el cierre de
   cada bloque. Mirando solo si la línea empieza por asterisco, las líneas de en
   medio de un comentario largo contaban como código y la prueba salía roja por
   explicaciones escritas a propósito. (13-12-2026) */
const soloCodigo = [];
let dentro = false;
lineas.forEach((l) => {
  let fuera = '', i = 0;
  while (i < l.length){
    if (!dentro && l[i] === '/' && l[i+1] === '*'){ dentro = true; i += 2; continue; }
    if (dentro && l[i] === '*' && l[i+1] === '/'){ dentro = false; i += 2; continue; }
    if (!dentro && l[i] === '/' && l[i+1] === '/'){ break; }
    if (!dentro) fuera += l[i];
    i++;
  }
  soloCodigo.push(fuera);
});
const aMano = [];
soloCodigo.forEach((l, i) => {
  if (!DE_ARIZA.test(sinNombrePropio(l))) return;
  /* Los respaldos del tipo (em.razon_social || 'Ariza…') valen: solo salen si
     Equipo está vacío, y entonces es el nombre de serie, no uno escrito aquí. */
  if (/razon_social\s*\|\|/.test(l)) return;
  /* Nombres internos del propio programa, que no los lee nadie de fuera. */
  if (/ARIZA_(VERSION|QR|BARRAS)/.test(l)) return;
  /* Las claves con las que el navegador guarda las preferencias de cada
     persona. No las lee nadie de fuera y cambiarlas borraría lo que cada uno
     tenga guardado, así que se quedan como están, a conciencia. */
  if (/localStorage|sessionStorage/.test(l)) return;
  const antes = lineas.slice(Math.max(0, i - 14), i).join('\n');
  if (/EMPRESA_DE_SERIE\s*=/.test(antes)) return;
  aMano.push((i + 1) + ': ' + l.trim().slice(0, 70));
});
paso('NO QUEDA NINGÚN DATO DE ARIZA ESCRITO EN EL CÓDIGO', aMano.length === 0,
  aMano.length ? '\n   ' + aMano.join('\n   ') : 'limpio');

/* El administrador no puede ser un correo escrito a mano: en otra empresa no
   coincide con nadie y nadie podría dar permisos a nadie. Lo decide la base de
   datos (servidor/primer-usuario.sql). */
paso('el administrador no se decide por un correo escrito en el código',
  !/const ADMIN\s*=/.test(fuente) && !/email\s*===\s*ADMIN/.test(fuente));
paso('y la pantalla ya no manda el rol que le parece',
  !/rol:\s*\(S\.user\.email/.test(fuente));

/* El servidor: las dos funciones públicas tienen que mandar la empresa, que es
   de donde sale el pie de esas pantallas. */
const srv = (f) => { try { return readFileSync(join(AQUI, '..', 'servidor', f), 'utf8'); }
                     catch(_){ return ''; } };
const marca = srv('marca-propia.sql');
paso('el servidor manda la empresa en la ficha de la puerta',
  /ficha_publica/.test(marca) && /'empresa'/.test(marca));
paso('y en el contrato del cliente',
  /contrato_publico/.test(marca) && marca.split('contrato_publico')[1].includes("'empresa'"));
paso('y el contrato de baja sigue sin verse',
  /estado <> 'baja'/.test(marca));

console.log('\n'+ok+' bien, '+mal+' mal.');
const graves = errores.filter(x => !/fonts\.googleapis|ERR_TUNNEL|ERR_NAME|net::ERR|provocado por la prueba/.test(x));
if (graves.length) console.log('Errores de JavaScript:\n'+graves.join('\n'));
else console.log('Sin errores de JavaScript.');
await nav.close();
process.exit(mal || graves.length ? 1 : 0);
