/* ================================================================
   dominio.mjs — el dominio de los enlaces.

   POR QUÉ EXISTE ESTA SUITE, que es lo importante de ella.

   El 22-11-2026 cambié el dominio de la aplicación de arizapa.es a
   safe2door.es. Cinco suites llevaban el dominio viejo escrito a mano
   y se pusieron rojas, que es exactamente lo que tenían que hacer.
   Las cambié a mano, dejé escrito por qué, y me quedé tranquilo.

   El cambio estaba a medias: el CNAME del repositorio seguía diciendo
   arizapa.es, así que GitHub Pages servía la aplicación desde ahí
   mientras la aplicación imprimía en las etiquetas y mandaba por
   correo enlaces a safe2door.es, que es una página de aparcamiento de
   DonDominio. Enlaces del presupuesto, del contrato, del material y el
   QR de las pegatinas de las puertas: todos a una página que no abre
   nada.

   Lo encontró David el 09-12-2026, cuatro semanas después, porque un
   cliente no podía abrir su presupuesto. Y lo que lo tapó durante esas
   cuatro semanas fueron mis propias pruebas: una prueba que escribe el
   dominio a mano no comprueba el dominio, lo copia. Mientras el código
   y la prueba dijeran lo mismo, daba igual que los dos estuvieran mal.

   ASÍ QUE AQUÍ NO SE COMPRUEBA QUÉ DOMINIO SALE. Se comprueba que el
   dominio de los enlaces es el MISMO desde el que se está sirviendo la
   aplicación, y para eso se carga la aplicación desde un dominio
   inventado y se mira qué enlaces genera. Si algún día se cambia el
   dominio, esta suite sigue en verde sin tocarla, porque lo que fija no
   es el nombre: es que el enlace lleve a donde está la aplicación.

   Lo que fija:
     1. Que el enlace sale del origen desde el que se sirve la app.
     2. Que los cuatro enlaces (QR, presupuesto, contrato, material)
        salen del mismo sitio, sin excepciones.
     3. Que en local cae a un respaldo, y que el respaldo es el del CNAME.
     4. Que no queda ningún dominio escrito a mano en el código.
     5. Que el correo del servidor no compone su enlace aparte.
   ================================================================ */
import { chromium } from 'playwright';
import { readFileSync, existsSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
const AQUI = dirname(fileURLToPath(import.meta.url));
const URL_APP = process.env.ARIZA_URL || 'http://127.0.0.1:8899/index.html';

let ok = 0, mal = 0;
const paso = (t, bien, extra='') => { bien ? ok++ : mal++;
  console.log((bien?'  OK  ':' FALLA ')+t+(extra!==''&&extra!==undefined?' → '+String(extra):'')); };
const bloque = t => console.log('\n· '+t);

const ENV = { ...process.env, LANG:'es_ES.UTF-8', LANGUAGE:'es_ES:es', LC_ALL:'es_ES.UTF-8' };
const nav = await chromium.launch({ env: ENV, args:['--lang=es-ES'] });
const errores = [];

/* ================================================================
   1. Servida desde un dominio inventado
   ================================================================
   El truco: se interceptan todas las peticiones a un dominio que no
   existe y se responden con los ficheros de la copia de pruebas. Para
   el navegador, la aplicación se está sirviendo desde ahí, con ese
   origin, exactamente como si fuera un dominio de verdad. */
const INVENTADO = 'https://pruebas-de-ariza.invalido';
const TIPOS = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8',
                '.json':'application/json; charset=utf-8', '.md':'text/markdown; charset=utf-8',
                '.webmanifest':'application/manifest+json', '.png':'image/png' };

const ctx = await nav.newContext({ viewport:{width:1320,height:1400}, locale:'es-ES',
                                   timezoneId:'Europe/Madrid' });
await ctx.addInitScript(a => { window.__AJUSTES = a; },
  JSON.parse(readFileSync(join(AQUI,'ajustes.json'),'utf8')));
await ctx.route(INVENTADO + '/**', ruta => {
  const u = new URL(ruta.request().url());
  const rel = decodeURIComponent(u.pathname.replace(/^\/+/, '')) || 'index.html';
  const f = join(AQUI, rel);
  if (!existsSync(f) || rel.indexOf('..') >= 0) { ruta.fulfill({ status:404, body:'no' }); return; }
  const ext = (rel.match(/\.[a-z]+$/i) || [''])[0].toLowerCase();
  ruta.fulfill({ status:200, contentType: TIPOS[ext] || 'application/octet-stream',
                 body: readFileSync(f) });
});
const pag = await ctx.newPage();
pag.on('pageerror', e => errores.push('JS: '+e.message));
pag.on('console', m => { if (m.type() === 'error') errores.push('consola: '+m.text()); });
await pag.goto(INVENTADO + '/index.html');
await pag.waitForTimeout(1800);

bloque('Servida desde '+INVENTADO);

const desdeInventado = await pag.evaluate(() => {
  const g = window.__T;
  if (!g) return { sinGancho:true };
  return { origin: location.origin, base: g.BASE_QR, dominio: g.DOMINIO_APP,
           respaldo: g.DOMINIO_RESPALDO };
});
paso('la aplicación arranca desde ese dominio', !desdeInventado.sinGancho);
paso('y el navegador la ve servida desde ahí', desdeInventado.origin === INVENTADO,
  desdeInventado.origin);
paso('EL ENLACE SALE DE AHÍ, no de un dominio escrito a mano',
  desdeInventado.base === INVENTADO + '/#', desdeInventado.base);
paso('y el dominio sin protocolo, para los pies y las etiquetas, también',
  desdeInventado.dominio === 'pruebas-de-ariza.invalido', desdeInventado.dominio);

/* Los cuatro enlaces. El del QR es el que más duele equivocar: va impreso
   en una pegatina que alguien pega en una puerta, y una pegatina mal no se
   arregla publicando una versión nueva. */
bloque('Los cuatro enlaces');

const enlaces = await pag.evaluate(() => {
  const g = window.__T;
  return {
    qr:        typeof g.enlaceQR === 'function' ? g.enlaceQR('AR-0001') : null,
    presu:     g.enlacePresu({ token:'TOKENPRESU' }),
    contrato:  g.enlaceContrato('TOKENCONTRATO'),
    material:  g.enlaceMaterial({ codigo:'MAT-0001', token:'A3K9' }),
  };
});
Object.entries(enlaces).forEach(([k, v]) => {
  paso('el enlace del '+k+' sale del dominio de la aplicación',
    v != null && String(v).indexOf(INVENTADO + '/#') === 0, v);
});
await ctx.close();

/* ================================================================
   2. En local, el respaldo
   ================================================================
   Abierta desde un fichero o desde localhost no hay un dominio público
   del que sacar el enlace, así que hace falta un respaldo. Y el
   respaldo tiene que ser el del CNAME: si no, volvemos al mismo error
   por otro camino. */
bloque('En local, el respaldo');

const ctx2 = await nav.newContext({ viewport:{width:1320,height:1400}, locale:'es-ES',
                                    timezoneId:'Europe/Madrid' });
await ctx2.addInitScript(a => { window.__AJUSTES = a; },
  JSON.parse(readFileSync(join(AQUI,'ajustes.json'),'utf8')));
const pag2 = await ctx2.newPage();
pag2.on('pageerror', e => errores.push('JS(local): '+e.message));
await pag2.goto(URL_APP);
await pag2.waitForTimeout(1500);

const local = await pag2.evaluate(() => {
  const g = window.__T;
  return { origin: location.origin, base: g.BASE_QR, respaldo: g.DOMINIO_RESPALDO };
});
paso('en local no se usa el origen local para los enlaces',
  local.base.indexOf('127.0.0.1') < 0 && local.base.indexOf('localhost') < 0, local.base);
paso('se cae al respaldo', local.base === local.respaldo + '/#', local.base);

const cname = existsSync(join(AQUI,'..','CNAME'))
  ? readFileSync(join(AQUI,'..','CNAME'),'utf8').trim() : null;
paso('el repositorio tiene su CNAME', !!cname, cname);
paso('Y EL RESPALDO ES EL DEL CNAME, que es desde donde se sirve de verdad',
  cname && local.respaldo === 'https://' + cname, local.respaldo + ' vs ' + cname);
await ctx2.close();

/* ================================================================
   3. Nada escrito a mano
   ================================================================
   La comprobación que habría cazado el error del 22-11: que el dominio
   no esté escrito a mano en ningún sitio donde se construya un enlace
   ni en ningún pie de documento. Se lee el fichero de verdad, no la
   copia de pruebas. */
bloque('Nada escrito a mano en el código');

const fuente = readFileSync(join(AQUI,'..','index.html'),'utf8');
/* Fuera los comentarios: ahí el dominio se nombra a propósito, para contar
   lo que pasó, y eso tiene que poder escribirse. */
const sinComentarios = fuente.replace(/\/\*[\s\S]*?\*\//g, '');
/* Se busca el DOMINIO (safe2door.es o safe2door/), no la palabra: «safe2door»
   es el nombre de la herramienta y sale con todo derecho en los nombres de los
   ficheros que descarga el usuario (safe2door-copia-2026-12-13.json,
   plantilla-puertas-safe2door.xlsx). Antes esto los cazaba y la suite salía
   roja por un nombre de fichero, que no es un enlace a ningún sitio.
   (13-12-2026) */
const EXT_FICHERO = 'xlsx|xls|csv|json|pdf|png|jpe?g|svg|html?|md|zip|txt|webmanifest|js|css';
const sueltos = (sinComentarios.match(
  new RegExp("['\"`][^'\"`\\n]*safe2door\\s*(\\.(?!(" + EXT_FICHERO + ")\\b)[a-z]{2,}|\\/)[^'\"`\\n]*['\"`]", 'gi')) || []);
paso('no queda ni un safe2door.es en el código (los comentarios aparte)',
  sueltos.length === 0, sueltos.join(' | ') || 'ninguno');

const otros = (sinComentarios.match(/['"`]https?:\/\/(arizapa|safe2door)[^'"`\n]*['"`]/g) || []);
paso('el único dominio propio escrito es el del respaldo, y una sola vez',
  otros.length === 1, otros.join(' | '));

/* Los pies de documento y las etiquetas: ninguno con el dominio a mano. */
const pies = (sinComentarios.match(/class="(web|url)"[^]]{0,40}>[^<]*\.es/g) || []);
paso('ningún pie de etiqueta lleva el dominio escrito', pies.length === 0,
  pies.join(' | ') || 'ninguno');

/* ================================================================
   4. El correo del servidor
   ================================================================
   El correo del presupuesto lo compone la función del servidor, que es
   otro fichero y se despliega aparte. Ahí estaba el dominio viejo
   escrito a mano, y era la causa de lo que vio David: el correo salía,
   pero el enlace llevaba a la página de aparcamiento. */
bloque('El correo del servidor');

const srv = readFileSync(join(AQUI,'..','servidor','avisar.ts'),'utf8');
const srvSinCom = srv.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
paso('el servidor dice una sola vez cuál es el dominio de la aplicación',
  (srvSinCom.match(/const APP\s*=/g) || []).length === 1);
paso('y ese dominio es el del CNAME',
  new RegExp("const APP\\s*=\\s*'https://" + String(cname).replace('.','\\.')).test(srvSinCom),
  (srvSinCom.match(/const APP\s*=\s*'[^']*'/) || [''])[0]);
paso('no compone ningún enlace con un dominio escuchado aparte',
  !/safe2door\s*(\.[a-z]{2,}|\/)/i.test(srvSinCom),
  (srvSinCom.match(/.{0,30}safe2door\s*(\.[a-z]{2,}|\/).{0,20}/i) || ['limpio'])[0]);
paso('el enlace del presupuesto se construye desde APP',
  /APP\.replace\([^)]*\)\s*\+\s*'\/#P-'/.test(srvSinCom),
  (srvSinCom.match(/const url =.*/) || [''])[0].trim());

console.log('\n'+ok+' bien, '+mal+' mal.');
/* El 404 del script es el service worker: la copia de pruebas no lleva sw.js, y
   al servir la aplicación desde el dominio inventado el navegador lo pide y no lo
   encuentra. Lo provoca este montaje, no la aplicación. */
const graves = errores.filter(x =>
  !/fonts\.googleapis|ERR_TUNNEL|ERR_NAME|net::ERR|provocado por la prueba/.test(x) &&
  !/bad HTTP response code \(404\) was received when fetching the script/.test(x));
if (graves.length) console.log('Errores de JavaScript:\n'+graves.join('\n'));
else console.log('Sin errores de JavaScript.');
await nav.close();
process.exit(mal || graves.length ? 1 : 0);
