/* ================================================================
   manuales.mjs — que los manuales no mientan.

   Por qué existe: un manual escrito a mano envejece sin avisar. El
   15-10-2026 se perdió un rato porque el orden de los paneles que yo
   di de memoria no era el real. Un manual hace eso mismo, pero
   durante meses y con varias personas leyéndolo.

   Aquí no se comprueba la redacción, que es cosa de quien lo escribe.
   Se comprueban los DATOS QUE CARGAN PESO: los nombres de las
   pestañas, los de los botones, los de los apartados del parte y la
   versión que el manual dice describir. Si alguno cambia en la
   aplicación y no se cambia en el manual, esto se pone en rojo y
   obliga a corregirlo en la misma entrega.
   ================================================================ */
import { chromium } from 'playwright';
import { readFileSync, existsSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
const AQUI = dirname(fileURLToPath(import.meta.url));
const URL_APP = process.env.ARIZA_URL || 'http://127.0.0.1:8899/index.html';
const RUTA = join(AQUI, '..', 'manuales', 'tecnico.md');
const RUTA_FORM = join(AQUI, '..', 'manuales', 'formacion.md');
const RUTA_OFI  = join(AQUI, '..', 'manuales', 'oficina.md');

const ajustes = JSON.parse(readFileSync(join(AQUI,'ajustes.json'),'utf8'));
const ENV = { ...process.env, LANG:'es_ES.UTF-8', LANGUAGE:'es_ES:es', LC_ALL:'es_ES.UTF-8' };
const nav = await chromium.launch({ env: ENV, args:['--lang=es-ES'] });
const errores = [];
const ctx = await nav.newContext({ viewport:{width:1320,height:1800}, locale:'es-ES', timezoneId:'Europe/Madrid' });
await ctx.addInitScript(a => { window.__AJUSTES = a; }, ajustes);
const pag = await ctx.newPage();
pag.on('pageerror', e => errores.push('JS: '+e.message));
await pag.goto(URL_APP);
await pag.waitForTimeout(1700);

let ok = 0, mal = 0;
const paso = (t, bien, extra='') => { bien ? ok++ : mal++;
  console.log((bien?'  OK  ':' FALLA ')+t+(extra!==''&&extra!==undefined?' → '+String(extra):'')); };
const bloque = t => console.log('\n· '+t);
const T = (f, arg) => arg === undefined ? pag.evaluate(f) : pag.evaluate(f, arg);

bloque('0. El manual existe');
paso('el manual del técnico está en el repositorio', existsSync(RUTA), RUTA.replace(/^.*ariza-sat/, 'ariza-sat'));
if (!existsSync(RUTA)){
  console.log('\n'+ok+' bien, '+(mal+1)+' mal.');
  await nav.close(); process.exit(1);
}
const M = readFileSync(RUTA, 'utf8');
paso('y tiene contenido de verdad, no un esqueleto', M.length > 2000, M.length + ' caracteres');

/* ================================================================
   1. La versión que dice describir
   ================================================================ */
bloque('1. La versión');

const v = await T(() => window.__T.ARIZA_VERSION);
const enManual = (M.match(/\d{4}\.\d{2}\.\d{2}-\d+/g) || []);
paso('el manual dice qué versión describe', enManual.length > 0, enManual.join(', '));
paso('Y ES LA VERSIÓN ACTUAL DE LA APLICACIÓN: si no, el manual describe otra cosa',
  enManual.every(x => x === v), 'manual: '+[...new Set(enManual)].join(',')+' · app: '+v);

/* ================================================================
   2. Las pestañas que nombra
   ================================================================ */
bloque('2. Las pestañas');

const pestanas = await T(() => Array.from(document.querySelectorAll('#tabs button'))
  .map(b => b.textContent.trim()));
const nombradas = ['Mi trabajo', 'Manual'];
nombradas.forEach(n => paso('el manual manda a «'+n+'», y esa pestaña existe',
  M.includes(n) && pestanas.includes(n), pestanas.join(' | ')));

/* ================================================================
   3. Los botones que nombra
   ================================================================ */
bloque('3. Los botones');

const botones = await T(() => {
  const g = window.__T, S = g.S;
  const p = S.puertas[0];
  const a = { id:'a1', tipo:'averia', estado:'asignado', puerta_id:p.id, cliente_id:p.cliente_id,
              tecnico_id:S.perfil.id, fecha_prevista:g.hoy(), creado:new Date().toISOString() };
  const d = document.createElement('div');
  d.innerHTML = g.tarjetaTrabajo(a);
  return Array.from(d.querySelectorAll('.trab-btns a, .trab-btns button')).map(x => x.textContent.trim());
});
['Cómo llegar', 'Ficha de la puerta', 'Detalles', 'Cerrar visita'].forEach(n =>
  paso('la tarjeta de trabajo tiene el botón «'+n+'» que dice el manual',
    botones.some(b => b.indexOf(n) >= 0) && M.includes(n), botones.join(' | ')));

/* ================================================================
   4. Los apartados del parte, y en el orden del manual
   ================================================================ */
bloque('4. Los apartados de «Cerrar visita»');

const apartados = await T(async () => {
  const g = window.__T, S = g.S;
  const p = S.puertas[0];
  await g.sb.from('avisos').insert({ id:'av-man', tipo:'averia', estado:'asignado',
    puerta_id:p.id, cliente_id:p.cliente_id, tecnico_id:S.perfil.id,
    creado:new Date().toISOString() });
  await g.cargar();
  g.dlgCierre('av-man');
  await new Promise(r => setTimeout(r, 900));
  const t = Array.from(document.querySelectorAll('#dlg-form .grupo > h3')).map(x => x.textContent.trim());
  const et = {};
  document.querySelectorAll('#dlg-form label[for^="z-"]').forEach(l => { et[l.getAttribute('for')] = l.textContent.trim(); });
  const txt = document.getElementById('dlg-form').innerText;
  g.cerrarDlg();
  return { titulos: t, etiquetas: et, texto: txt };
});
const esperados = ['Qué has encontrado y qué has hecho', 'Materiales',
  'Tiempo y desplazamiento', 'Cobro en obra', 'Cómo queda', 'Firma del cliente'];
esperados.forEach(n => paso('el apartado «'+n+'» existe y el manual lo nombra',
  apartados.titulos.some(t => t.indexOf(n) >= 0) && M.includes(n),
  apartados.titulos.join(' | ')));
/* El orden NO se escribe aquí a mano: se saca de la aplicación y se comprueba
   que el manual lo sigue. Escribirlo a mano fue el primer error de esta misma
   comprobación, que es exactamente el fallo que viene a cazar. */
paso('y el manual los pone en el MISMO ORDEN que la aplicación',
  (() => {
    const enApp = apartados.titulos.filter(t => M.indexOf(t) >= 0);
    const pos = enApp.map(t => M.indexOf(t));
    return pos.length >= 5 && pos.slice().sort((a,b)=>a-b).join(',') === pos.join(',');
  })(),
  apartados.titulos.filter(t => M.indexOf(t) >= 0).join(' → '));

/* ---- La toma de medidas (05-11-2026) ----
   Es un apartado que solo sale en las comerciales, así que no aparece en el
   parte de arriba, que es de una avería. Pero está en la aplicación y tiene que
   estar en el manual, con los datos que de verdad se piden: un manual que se
   queda corto manda al técnico a preguntar, que es lo que se vino a evitar. */
const medManual = ['Toma de medidas', 'Dintel libre', 'espacio lateral',
  'Acometida eléctrica', 'Auxiliares', 'No se ha podido medir', 'Añadir otro hueco'];
medManual.forEach(n => paso('el manual explica «'+n+'» de la visita comercial',
  M.toLowerCase().includes(n.toLowerCase())));

/* ---- El remate de una obra (05-11-2026) ----
   La puesta en servicio es la visita que decide quién paga un viaje, y el
   manual tiene que decirle al técnico las dos cosas que le afectan: que no se
   factura, y que aun así apunte las horas. */
const psManual = ['Remate de la obra', 'no se factura', 'apunta las horas',
  'dilo en la oficina', 'corriente definitiva'];
psManual.forEach(n => paso('el manual explica «'+n+'» de la puesta en servicio',
  M.toLowerCase().includes(n.toLowerCase())));

/* ---- Los fijos y los huecos de la comercial (06-11-2026) ---- */
['fijo practicable', 'lo paga la empresa', 'con su tipo ya puesto'].forEach(n =>
  paso('el manual explica «'+n+'» de la toma de medidas',
    M.replace(/\s+/g,' ').toLowerCase().includes(n.toLowerCase())));

/* ---- Qué apartados lleva cada parte (06-11-2026) ----
   La aplicación dejó de preguntar lo mismo en todos los tipos. Si el manual no
   lo dice, un técnico que no vea «qué has hecho» en una preventiva pensará que
   la aplicación está mal. */
['lo rellena la propia visita', 'el trabajo realizado lo escribe el guión',
 'solo si la oficina marca que se cobra'].forEach(n =>
  paso('el manual explica «'+n+'» de los apartados del parte',
    M.replace(/\s+/g,' ').toLowerCase().includes(n.toLowerCase())));

/* ---- La hora de salida (06-11-2026) ----
   Es dinero: el tiempo de rellenar el parte se factura. El técnico tiene que
   saber que la hora se pone sola y que si escribe la suya, manda la suya.

   Se busca sobre el manual con los espacios aplanados, y no sobre el texto tal
   cual: el markdown parte las frases en varias líneas, así que buscar una frase
   de más de cinco palabras fallaba por un salto de línea y no porque faltara.
   El primer intento de esta comprobación salió rojo justo por eso (06-11-2026). */
const Mllano = M.replace(/\s+/g, ' ').toLowerCase();
['hora a la que cierras el parte', 'manda la tuya',
 'ese tiempo es tuyo y se factura'].forEach(n =>
  paso('el manual explica «'+n+'» de la hora de salida', Mllano.includes(n)));

/* ---- El alta de puerta en todas las visitas (05-11-2026) ----
   Lo que el técnico tiene que entender es dónde está la raya: qué le impide
   cerrar, qué no, y qué hacer cuando la visita no es de ninguna puerta. Un
   manual que se queda corto aquí manda al técnico a llamar a la oficina en
   mitad de una avería. */
const altaManual = ['no he trabajado sobre ninguna puerta', 'Sin motivo no vale',
  'no existe para la empresa', 'contrato de mantenimiento', 'desplazamiento en falso'];
altaManual.forEach(n => paso('el manual explica «'+n+'» del alta de puerta',
  M.toLowerCase().includes(n.toLowerCase())));

/* ---- Los trabajos que no son una puerta entera (06-11-2026) ----
   Dos cosas tiene que llevarse el técnico de aquí, y las dos cuestan dinero si
   faltan: que lea en la tarjeta QUÉ periférico se monta antes de cargar la
   furgoneta, y que al cambiar una central hay que volver a medir las fuerzas,
   porque el cuadro nuevo viene con sus propios ajustes. */
['no son la misma pieza', 'dos viajes cobrados como uno',
 'volver a comprobar las fuerzas y la detección',
 'tiene que escribir'].forEach(n =>
  paso('el manual explica «'+n+'» de los trabajos nuevos', Mllano.includes(n.toLowerCase())));

/* ---- El guion plegado por bloques (07-11-2026) ----
   Lo que el técnico tiene que entender es dónde queda cada cosa: que lo
   completo se pliega y por qué el de seguridad no. Si el manual no lo dice, el
   primero que vea un bloque cerrado pensará que la aplicación le ha borrado
   puntos. */
['el primer bloque que tenga algo sin marcar', 'no se cierra solo',
 'no se pliega nunca', 'firmar el parte igual'].forEach(n =>
  paso('el manual explica «'+n+'» del guion plegado', Mllano.includes(n.toLowerCase())));

/* ---- La puerta creada por la oficina (07-11-2026) ----
   Lo que el técnico tiene que saber son dos cosas, y las dos cuestan dinero si
   no se saben: que esa ficha está a medias a propósito y la termina él, y que
   el tipo que puso la oficina lo puede cambiar, porque del tipo sale su guion
   de revisión entero. */
['el tipo lo puso la oficina', 'cámbialo en la ficha',
 'revisas la puerta con la lista de otra', 'el cliente ya viene puesto',
 'no se sabe', 'el centro manda sobre la dirección'].forEach(n =>
  paso('el manual explica «'+n+'» de la puerta creada por la oficina',
    Mllano.includes(n.toLowerCase())));

/* ---- El recargo lo pone la oficina (07-11-2026) ----
   Esto el manual lo tenía MAL desde hoy: decía que el recargo lo decidía la
   hora de «He llegado», y ya no es verdad. Un manual que miente sobre dinero es
   peor que uno que no lo cuenta, así que aquí se vigila que diga lo nuevo y que
   siga diciendo que «He llegado» hay que darlo igual. */
['la oficina al abrir la visita', 'a ti no se te pregunta nada de esto',
 'ya no decide el precio', 'urgencia / fuera de horario'].forEach(n =>
  paso('el manual explica «'+n+'» del recargo', Mllano.includes(n.toLowerCase())));
/* ---- El viaje en balde lo marca el técnico (07-11-2026) ----
   Esto el manual también lo tenía mal: decía que era un tipo de visita que
   elegía la oficina. Lo que el técnico tiene que saber es que ahora lo marca él,
   que no se le pedirá nada más, y que hay que escribirlo con detalle, porque de
   eso vive la llamada que hará la oficina para volver a quedar. */
['no, ha sido un desplazamiento en falso', 'no se te pide nada más',
 'hay que volver a quedar', 'nadie sabe que un viaje va a ser en balde'].forEach(n =>
  paso('el manual explica «'+n+'» del viaje en balde', Mllano.includes(n.toLowerCase())));

/* ---- Las fotos de la visita (07-11-2026) ----
   Lo que el técnico tiene que saber: que hace falta una para cerrar, que la del
   alta en obra cuenta, y que en un viaje en balde no se le pide. Y por qué, que
   es lo que hace que se hagan de verdad. */
['hace falta al menos una para cerrar', 'cuenta también como foto de la visita',
 'no se te pide ninguna', 'esto es lo único que lo cuenta'].forEach(n =>
  paso('el manual explica «'+n+'» de las fotos', Mllano.includes(n.toLowerCase())));
paso('y el manual dice el mismo tope que la aplicación',
  await T(() => window.__T.MAX_FOTOS_AVISO) === 10 && /hasta diez/i.test(Mllano));

paso('y el manual da los mismos multiplicadores que la aplicación',
  await T(() => {
    const g = window.__T;
    return g.factorDeModo('fuera') === 2 && g.factorDeModo('urgente') === 2 &&
           g.factorDeModo('ambas') === 3;
  }) && /\*\*×2\*\*/.test(M) && /\*\*×3\*\*/.test(M));

/* ================================================================
   5. Los campos que nombra, con su etiqueta exacta
   ================================================================ */
bloque('5. Los campos del parte');

/* CAMBIO DEL 02-11-2026: el desplazamiento ya no se pide en kilómetros.
   Donde ponía «Desplazamiento (km)» ahora hay dos campos: «Desplazamiento»,
   que es la ruta, y «Kilómetros», que solo sale fuera de ruta. Se comprueban
   los dos, porque los dos tienen que llamarse igual en la aplicación y en el
   manual: un manual que nombra un campo que no existe hace perder más tiempo
   que no tenerlo. */
const campos = [['z-diag','Diagnóstico'], ['z-trab','Trabajo realizado'],
  ['z-ini','Hora de entrada'], ['z-fin','Hora de salida'],
  ['z-horas','Horas a facturar'],
  ['z-ruta','Desplazamiento'], ['z-km','Kilómetros'],
  ['z-ntec','Técnicos'], ['z-estado','Estado de la puerta'],
  ['z-fnom','Nombre de quien firma']];
campos.forEach(([id, et]) => paso('«'+et+'» se llama así en la aplicación y en el manual',
  (apartados.etiquetas[id] || '').indexOf(et) >= 0 && M.includes(et),
  apartados.etiquetas[id] || '(no está)'));

['Queda algo pendiente', 'He cobrado en el momento', 'Esta visita no se cobra'].forEach(n =>
  paso('la casilla «'+n+'» existe y el manual la nombra',
    apartados.texto.indexOf(n) >= 0 && M.includes(n)));
paso('y el botón «Guardar sin cerrar», que es la salida de «me he quedado a medias»',
  /Guardar sin cerrar/.test(apartados.texto) && M.includes('Guardar sin cerrar'));

/* ================================================================
   6. Lo que el manual promete del guión
   ================================================================ */
bloque('6. Lo que promete del guión de revisión');

const guion = await T(() => {
  const g = window.__T;
  const p = g.S.puertas[0];
  p.tipo = 'Corredera autoportante';
  const d = document.createElement('div');
  d.innerHTML = g.bloqueGuion({ id:'a1' }, p);
  return { ayudas: d.querySelectorAll('details.g-ayuda').length,
           todoBien: /Todo bien en este bloque/.test(d.textContent),
           respuestas: Array.from(d.querySelectorAll('.g-resp button')).slice(0,3).map(x => x.textContent.trim()) };
});
paso('el manual promete «Cómo se comprueba» y ahí está',
  guion.ayudas > 0 && M.includes('Cómo se comprueba'), guion.ayudas + ' puntos');
paso('promete «Todo bien en este bloque» y ahí está',
  guion.todoBien && M.includes('Todo bien en este bloque'));
paso('y promete marcar Bien, Mal o N/A, que son las tres respuestas reales',
  guion.respuestas.join('/') === 'Bien/Mal/N/A' &&
  M.includes('**Bien**') && M.includes('**Mal**') && M.includes('**N/A**'),
  guion.respuestas.join('/'));

/* ================================================================
   7. Lo que el manual dice de los límites
   ================================================================ */
bloque('7. Lo que dice de los límites');

const lim = await T(() => {
  const g = window.__T;
  const L = Object.fromEntries(g.lineasAyuda({ t:'Fuerza dinámica máxima medida', m:'num' }, 'corredera'));
  const L2 = Object.fromEntries(g.lineasAyuda({ t:'Separación entre hoja y elementos fijos, o protección equivalente', m:'num' }, 'corredera'));
  return { corr: L['Límite'], secc: Object.fromEntries(
    g.lineasAyuda({ t:'Fuerza dinámica máxima medida', m:'num' }, 'seccional'))['Límite'],
    sinCargar: L2['Límite'] };
});
paso('el manual dice que el límite no es el mismo en corredera que en seccional, y es cierto',
  lim.corr !== lim.secc &&
  M.includes('no es el mismo en una corredera que en una seccional'),
  'corredera: '+lim.corr.slice(0,30));
paso('dice que un límite puede salir «no cargado», y la aplicación lo dice así',
  /no cargado/i.test(lim.sinCargar) && M.includes('no cargado'));
paso('y manda medir igual, que es lo que dice la aplicación',
  /mide y anota el valor igualmente/i.test(lim.sinCargar) &&
  /mide y anota igual/i.test(M));

/* ================================================================
   8. El manual, dentro de la aplicación.

   David, 15-10-2026: «¿dónde lo puede ver el técnico, en la misma
   aplicación o en un archivo aparte?». Dentro: el técnico lleva la
   aplicación en el bolsillo, se lee sin cobertura, y sobre todo el
   manual que ve es el de la versión que tiene instalada.

   Lo que más vigila este bloque: que NO haya dos copias del manual.
   La pantalla lee el mismo fichero del repositorio que comprueban los
   bloques de arriba. Si alguien copiara el texto dentro de la
   aplicación, las dos copias se separarían y una mentiría.
   ================================================================ */
bloque('8. El manual dentro de la aplicación');

const dentro = await T(async () => {
  const g = window.__T;
  g.S.tab = 'manual'; g.S.exp = null; g.S.ficha = null; g.S.fichaCliente = null;
  g.pintar();
  await new Promise(r => setTimeout(r, 1200));
  const v = document.getElementById('vista');
  return { texto: v.innerText, html: v.innerHTML,
           pestana: !!document.querySelector('#tabs button[data-tab="manual"]'),
           oculta: (document.querySelector('#tabs button[data-tab="manual"]')||{}).hidden,
           tablas: v.querySelectorAll('table').length,
           titulos: v.querySelectorAll('.manual h3').length,
           titulo: v.querySelectorAll('.manual h2').length };
});
paso('hay una pestaña «Manual»', dentro.pestana);
paso('Y LA VE EL TÉCNICO: no está escondida como Equipo o Gestión',
  dentro.oculta === false, 'oculta: '+dentro.oculta);
paso('el manual se abre dentro de la aplicación',
  /Manual del técnico/.test(dentro.texto));
paso('con su contenido, no un enlace a otro sitio',
  /Cerrar visita/.test(dentro.texto) && dentro.titulos >= 5,
  dentro.titulos + ' apartados y ' + dentro.titulo + ' título');
paso('las tablas del manual se ven como tablas', dentro.tablas >= 2, dentro.tablas);

/* Una sola copia: lo que se ve en pantalla sale del fichero del repositorio */
const frases = ['Llamar al sitio', 'Guardar sin cerrar', 'Cómo se comprueba'];
frases.forEach(f => paso('«'+f+'» está en el fichero y se ve en la pantalla: una sola copia',
  M.includes(f) && dentro.texto.indexOf(f) >= 0));
paso('y el texto del manual NO está copiado dentro del index.html',
  await T(() => !document.documentElement.innerHTML.includes('Lo que haces el 90')
                || document.getElementById('vista').innerHTML.includes('Lo que haces el 90')),
  'si estuviera copiado, habría dos manuales que se separarían');

/* La versión, arriba, que es lo que faltaba el día que se perdieron dos ratos */
const vApp = await T(() => window.__T.ARIZA_VERSION);
paso('la pantalla enseña la versión que tienes cargada',
  dentro.texto.indexOf(vApp) >= 0, vApp);
paso('y el manual describe ESA versión, sin avisos de descuadre',
  !/Este manual describe la versión/.test(dentro.texto),
  (dentro.texto.match(/Este manual describe[^.]*/)||[''])[0] || 'cuadran');

const descuadre = await T(async () => {
  const g = window.__T;
  const real = g.S.manuales.tecnico;
  g.S.manuales.tecnico = real.replace(/\d{4}\.\d{2}\.\d{2}-\d+/g, '2019.01.01-1');
  g.pintar();
  await new Promise(r => setTimeout(r, 500));
  const t = document.getElementById('vista').innerText;
  g.S.manuales.tecnico = real; g.pintar();
  return t;
});
paso('SI EL MANUAL DESCRIBE OTRA VERSIÓN, la pantalla lo dice en vez de callarlo',
  /Este manual describe la versión/.test(descuadre) && /2019\.01\.01-1/.test(descuadre));
paso('y dice qué hacer: avisar a la oficina', /Avisa a la oficina/.test(descuadre));

/* Sin cobertura y sin haberlo abierto nunca: se dice, no se queda en blanco */
const sinRed = await T(async () => {
  const g = window.__T;
  const guardado = g.S.manuales;
  g.S.manuales = {};
  const real = window.fetch;
  window.fetch = async (u, o) => {
    if (String(u).indexOf('manuales/') >= 0) throw new Error('sin red, provocado por la prueba');
    return real(u, o);
  };
  await g.cargarManual('tecnico');
  window.fetch = real;
  await new Promise(r => setTimeout(r, 400));
  const t = document.getElementById('vista').innerText;
  g.S.manuales = guardado; g.pintar();
  return t;
});
paso('sin cobertura y sin haberlo abierto nunca, lo dice',
  /No se ha podido abrir el manual/.test(sinRed));
paso('y explica que abriéndolo una vez con conexión se queda guardado',
  /se queda guardado/.test(sinRed));

/* El manual ya no manda a una pestaña que el técnico no tiene */
paso('EL MANUAL NO MANDA A «EQUIPO», que el técnico no ve',
  !/\bEquipo\b/.test(M), (M.match(/.{0,40}Equipo.{0,40}/)||[''])[0] || 'no lo nombra');

/* ================================================================
   9. El manual de formación.

   Es el hermano largo del del técnico: enseña el oficio, no solo la
   aplicación. Por eso lleva dentro NÚMEROS NORMATIVOS, y ahí está el
   peligro: un manual de formación con un límite equivocado enseña mal
   a quien todavía no sabe distinguirlo.

   Lo que más vigila este bloque: que los límites del manual sean
   EXACTAMENTE los que la aplicación tiene cargados de la norma. Si
   alguien cambia uno de los dos, esto se pone en rojo.
   ================================================================ */
bloque('9. El manual de formación');

paso('el manual de formación está en el repositorio', existsSync(RUTA_FORM));
const F = existsSync(RUTA_FORM) ? readFileSync(RUTA_FORM, 'utf8') : '';
/* El manual de oficina no se comprobaba hasta hoy. Se carga aquí porque desde
   el 25-11-2026 dice quién puede corregir un componente, y eso es un permiso:
   un manual que lo diga mal manda a un técnico a pelearse con un botón que no
   le sale. */
paso('el manual de oficina está en el repositorio', existsSync(RUTA_OFI));
const O = existsSync(RUTA_OFI) ? readFileSync(RUTA_OFI, 'utf8') : '';
paso('y tiene cuerpo de material formativo, no un resumen',
  F.length > 8000, F.length + ' caracteres');
paso('dice qué versión describe, y es la actual',
  (F.match(/\d{4}\.\d{2}\.\d{2}-\d+/g) || []).every(x => x === v) &&
  F.indexOf(v) >= 0, [...new Set(F.match(/\d{4}\.\d{2}\.\d{2}-\d+/g) || [])].join(','));

const norma = await T(() => {
  const g = window.__T, Fz = g.FUERZA_12453;
  return { td: Fz.td_s, trasTd: Fz.tras_td_n, residual: Fz.residual_n, tt: Fz.tt_s,
           sup: Fz.superficie.n,
           horizontal: Fz.dinamica.horizontal.map(x => x.n),
           vertical: Fz.dinamica.vertical.map(x => x.n),
           paralelo: Fz.dinamica.paralelo.map(x => x.n),
           manual: g.FUERZA_MANUAL.casos.map(c => [c.normal_n, c.emergencia_n]),
           puntos: g.PUNTOS_12453 };
});
/* Los límites, uno a uno, contra lo que tiene cargado la aplicación */
paso('Td del manual = Td de la aplicación',
  F.includes(String(norma.td).replace('.', ',') + ' s'), norma.td);
paso('la fuerza tras Td coincide', F.includes(norma.trasTd + ' N'), norma.trasTd);
paso('la fuerza residual coincide', F.includes(norma.residual + ' N'), norma.residual);
paso('el tiempo total Tt coincide', F.includes(norma.tt + ' s'), norma.tt);
paso('los 400 N y los 1.400 N son los de la aplicación',
  norma.horizontal.join(',') === '400,1400' &&
  F.includes('400 N') && F.includes('1.400 N'), norma.horizontal.join(','));
paso('Y EL MANUAL ENSEÑA QUE EN VERTICAL SON 400 N EN TODO EL RECORRIDO',
  norma.vertical.join(',') === '400' &&
  /\*\*Vertical[^|]*\*\*[^|]*\|[^|]*400 N[^|]*\|[^|]*400 N/.test(F),
  'aplicación: ' + norma.vertical.join(','));
paso('y lo marca como el error que hay que grabarse',
  /movimiento vertical lleva 400 N en todo el recorrido/.test(F));
/* Ojo: toLocaleString en Node no da el punto de los miles, así que se compara
   contra el número tal como se escribe en español, que es lo que lleva el manual. */
const conMiles = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
paso('la superficie plana grande, con su límite',
  F.includes('0,1 m²') && F.includes(conMiles(norma.sup) + ' N'),
  conMiles(norma.sup) + ' N');

/* Las fuerzas de maniobra manual */
norma.manual.forEach(([n, e]) => {
  paso('la maniobra manual de '+n+' N y '+e+' N está en el manual',
    F.includes(n + ' N') && F.includes(e + ' N'));
});

/* Los puntos de medida: lo que enseña tiene que ser lo que la aplicación aplica */
/* El manual los escribe en una tabla, más apretados («300 mm bajo el borde
   superior» en vez de «...de la hoja»). Lo que tiene que coincidir es la MEDIDA
   y la referencia, no la frase entera: se compara normalizando. */
const norm = x => x.toLowerCase().replace(/ de la hoja/g, '')
  .replace(/[^a-z0-9áéíóúñ ]/g, '').replace(/\s+/g, ' ').trim();
const Fn = norm(F);
const faltan = norma.puntos.corredera.puntos.filter(p => Fn.indexOf(norm(p)) < 0);
paso('los puntos de la corredera coinciden con los de la aplicación',
  faltan.length === 0, faltan.join(' | ') || 'los tres');
const faltanV = norma.puntos.vertical.puntos.filter(p => Fn.indexOf(norm(p)) < 0);
paso('y los de una puerta de movimiento vertical también',
  faltanV.length === 0, faltanV.join(' | ') || 'los tres');
paso('el caso de más de 2.800 mm está enseñado',
  F.includes('2.800 mm') && F.includes('2.500 mm sobre el suelo'));
paso('y las tres lecturas por punto',
  norma.puntos.corredera.lecturas === 3 && /tres lecturas por punto/i.test(F));

/* La parte honrada: lo que NO está cargado tiene que decirse también aquí */
const sinCargar = await T(() => window.__T.LIM_OBRA_CAMPOS.map(x => x[1]));
paso('el manual dedica un apartado a lo que todavía no está cargado',
  /no está cargado|no tiene cargados/i.test(F));
paso('nombrando los valores que faltan, no en abstracto',
  sinCargar.filter(n => F.indexOf(n.split(' (')[0].slice(0, 28)) >= 0).length >= 3,
  sinCargar.join(' | '));
paso('y diciendo que se mida igualmente',
  /[Mm]ide y anota igualmente/.test(F));
/* CAMBIADA EL 03-12-2026. Esta prueba exigía que el manual de formación
   siguiera diciendo que la matriz de protección estaba «sin contrastar con el
   texto de la norma». Era verdad y había que decirlo.

   Ese día David aportó su ejemplar de la UNE-EN 12453:2018+A1:2022 y la matriz
   se cotejó casilla por casilla con la tabla de su apartado 5.1.3: coincide.
   Así que el manual ya no puede decir que está sin contrastar, y lo que se
   vigila ahora es que cuente cuándo y contra qué se verificó, que es lo que
   hace falta el día que alguien discuta un informe. */
paso('el manual cuenta que la matriz quedó verificada, y contra qué',
  /qued(ó|aron) verificad/i.test(F) && /5\.1\.3/.test(F),
  (F.match(/[^.]*5\.1\.3[^.]*/) || [''])[0].slice(0, 90));
paso('y ya no la da por sin contrastar',
  !/sin contrastar con el texto de la norma/.test(F));

/* Que no enseñe la 12453 donde no toca */
paso('enseña que a las peatonales NO se les aplica la matriz de la 12453',
  /no se les aplica/.test(F) && /16005/.test(F));

/* Y que esté dentro de la aplicación, como el otro */
const dosManuales = await T(async () => {
  const g = window.__T;
  g.S.tab = 'manual'; g.S.manual = 'formacion'; g.pintar();
  await new Promise(r => setTimeout(r, 1400));
  const v2 = document.getElementById('vista');
  const r = { n: g.MANUALES.length, texto: v2.innerText,
              botones: Array.from(v2.querySelectorAll('[data-act="manual-ver"]')).map(x=>x.textContent.trim()) };
  g.S.manual = null; g.pintar();
  return r;
});
/* TRES desde el 14-11-2026: entró el manual de oficina. David: «necesito hacer
   el curso de oficina, para que el que gestione los partes, los presupuestos y
   la normativa sepa cómo hacerlo con el programa». Había manual del técnico y
   manual del oficio, y ninguno explicaba la mitad de la aplicación que usa la
   oficina. El número se escribe a mano a propósito, para que añadir o perder un
   manual sin querer salte en rojo. */
paso('hay tres manuales en la aplicación', dosManuales.n === 3, dosManuales.n);
paso('con botones para pasar de uno a otro',
  dosManuales.botones.length === 3, dosManuales.botones.join(' | '));
paso('y el de oficina está entre ellos',
  dosManuales.botones.some(b => /oficina/i.test(b)));
paso('y el de formación se abre y se lee',
  /Una puerta automática es una máquina/.test(dosManuales.texto));
paso('con sus tablas de límites dentro',
  /1\.400 N/.test(dosManuales.texto) && /Td/.test(dosManuales.texto));

/* ================================================================
   10. El alta en obra: los dos manuales contra la aplicación
   ================================================================ */
bloque('10. El alta obligatoria en obra, dicha igual en los dos sitios');

/* Cambiado el 05-11-2026: la lista de tipos que piden la ficha dejó de ser una
   constante de obligados y pasó a ser «todos menos dos». Los tipos se siguen
   sacando de la aplicación, que es lo que importa de esta comprobación: así un
   tipo renombrado pone el manual en rojo en vez de dejarlo diciendo otra cosa. */
const obra = await T(() => {
  const g = window.__T;
  const todos = Object.keys(g.ASISTENCIAS).filter(t => g.obligaAltaObra({ tipo:t }));
  return { tipos: g.ALTA_ES_OBRA.map(t => g.tipoAsis(t)), claves: g.ALTA_ES_OBRA,
           piden: todos, noPide: g.ALTA_NO_PIDE,
           fotos: g.MIN_FOTOS_OBRA,
           puntos: g.minimoObra({ id:'x' }, 0).puntos.map(x => x.clave) };
});
/* Los nombres NO se escriben aquí: se sacan de la aplicación. Si mañana se
   renombra un tipo de asistencia, esta comprobación se pone en rojo y el manual
   se corrige, en vez de quedarse diciendo otra cosa. */
obra.tipos.forEach(n => {
  const corto = n.replace(/\s*\(.*\)$/, '');      // «Preventiva (mantenimiento)» → «Preventiva»
  paso('el manual del técnico nombra el tipo «'+corto+'» como lo nombra la aplicación',
    M.includes(corto), corto);
});
paso('y dice que la visita no se cierra sin documentar la puerta',
  /no se cierra/.test(M) && /obligatorio/.test(M));
paso('siguen siendo cuatro los que avisan ya en la tarjeta', obra.claves.length === 4,
  obra.claves.join(','));
/* La comprobación nueva del 05-11-2026: el manual tiene que nombrar TODOS los
   tipos a los que se les pide la ficha, también los tres que entraron hoy, y
   decir cuáles son los dos que se quedan fuera. Un técnico que lea el manual y
   no vea su tipo en la lista dará por hecho que a él no le toca. */
/* La clave de la aplicación no es la palabra del manual: «mantenimiento» se
   llama «preventiva» para el técnico. La traducción va aquí, a la vista, y lo
   que se comprueba es que cada tipo al que se le pide la ficha esté nombrado. */
const COMO_SE_LLAMA = { mantenimiento:'preventiva', puesta_servicio:'puesta en servicio',
  averia:'avería', urgencia:'urgencia', garantia:'garantía',
  instalacion:'instalación', normativa:'normativa',
  /* 27-12-2026: la clave va sin tilde y el manual la escribe con ella */
  inspeccion:'inspección' };
obra.piden.forEach(k => {
  const palabra = COMO_SE_LLAMA[k] || k;
  paso('el manual nombra «'+palabra+'», que es un tipo al que se le pide la ficha',
    M.toLowerCase().includes(palabra.toLowerCase()), k);
});
paso('y dice cuáles son los dos a los que no se les pide',
  obra.noPide.length === 2 && /comercial/i.test(M) && /desplazamiento en falso/i.test(M),
  obra.noPide.join(','));
paso('el manual pide el mismo número de fotos que exige la aplicación',
  obra.fotos === 2 && /[Dd]os fotos/.test(M), obra.fotos);
[['etiqueta','Etiqueta con QR'], ['tipo','Tipo de puerta'],
 ['medidas','Ancho y alto'], ['matricula','Matrícula']].forEach(([clave, texto]) => {
  paso('el punto «'+clave+'» está en la aplicación y el manual lo nombra: '+texto,
    obra.puntos.includes(clave) && M.includes(texto), obra.puntos.join(','));
});
paso('el manual explica las tres maneras de tomar la matrícula',
  /Si no tiene placa/.test(M) && /número de serie del motor o del cuadro/.test(M));
/* Reescrita el 01-11-2026: el peso de la hoja ya no se exige ni se pide, así
   que lo que el manual tiene que explicar es otra cosa: qué se pide en su
   lugar y que lo ya anotado no se ha borrado. */
/* Los trozos que se buscan van cortos a propósito: el manual está con el texto
   partido en líneas de 80, así que una frase larga nunca casa aunque esté. */
paso('el manual explica que el peso de la hoja ya no se pide',
  /peso de la hoja ya no se pide/i.test(M) && /no hay báscula/.test(M));
/* ---- Cambiado el 26-12-2026 ----
   Lo que se pide en lugar del peso ya no es el arrastre en kg: es la POTENCIA
   del motor, en vatios o newton, que es lo que viene en su placa. El manual
   tiene que explicar eso y, sobre todo, que no hay que convertir nada. */
paso('y qué se pide en su lugar: la potencia del motor, con su unidad',
  /potencia del motor/i.test(M) && /vatios/i.test(M) && /newton/i.test(M));
paso('y que no hay que convertir de cabeza, que era el problema',
  /No conviertas nada/i.test(M));
paso('y que lo que ya estuviera anotado no se ha borrado',
  /no se ha borrado/.test(M));
paso('las vueltas de muelle se explican, con la precisión con la que se trabaja',
  /vueltas de los muelles/i.test(M) && /media vuelta/.test(M));
/* Añadidas el 24-11-2026, con la tabla por familia: el manual decía que las
   vueltas eran «solo de las seccionales», y David las pidió también en
   basculante, enrollable y guillotina. Un manual que nombra tres familias
   menos de las que la aplicación pregunta manda al técnico a buscar un campo
   que sí está. */
paso('y que no son solo de las seccionales: también basculante, enrollable y guillotina',
  /basculante/i.test(M) && /enrollable/i.test(M) && /guillotina/i.test(M));
paso('y el diámetro del muelle, que es lo que completa la referencia del repuesto',
  /di[áa]metro del/i.test(M) && /alambre/i.test(M));
paso('el manual explica que la ficha pregunta lo de cada familia de puerta',
  /pregunta lo de TU puerta|pregunta lo de cada familia/i.test(M) &&
  /aparecen y desaparecen/i.test(M));
paso('y que marcar una casilla no es haberlo comprobado',
  /no es haberlo comprobado/i.test(M));
paso('«Baliza» renombrada a «Luz de maniobra» está dicha',
  /Luz de maniobra/i.test(M) && /Baliza/.test(M));
paso('y que la foto del componente ya se puede hacer antes de guardar',
  /antes de guardar/i.test(M) && /no has perdido el viaje/i.test(M));

/* ---- Lo unificado y la norma aparte (25-11-2026) ----
   David: «siempre el técnico tiene la última palabra a la hora de decidir qué
   elementos de seguridad debe contener una puerta, pero siempre una vez
   cumplidos los mínimos exigidos por la normativa vigente».

   Lo que se vigila aquí es que el manual no se quede en «rellena los
   elementos». Lo delicado de la norma son las VÍAS: un nivel «C+D o E» NO pide
   tres elementos, pide una de dos vías. Un manual que no lo diga manda al
   técnico a vender material que la norma no exige, o a dar por incumplida una
   puerta que cumple por la otra vía. */
paso('el manual del técnico distingue la ficha del expediente',
  /La ficha no es el expediente/.test(M) &&
  /La ficha identifica/.test(M) && /El expediente documenta/.test(M));
paso('y dice que hay puertas que solo van a tener ficha',
  /solo van a tener ficha/.test(M));
paso('explica los tres grupos de elementos del expediente',
  /exige la norma para esa puerta/.test(M) &&
  /Lo propio de esa puerta/.test(M) && /lo decides tú/.test(M));
paso('y avisa de que con UNA vía de la norma basta',
  /Con una vía basta/.test(M) && /no hace falta poner las dos/i.test(M));
paso('y de que la marca no es obligatoria en ninguno',
  /marca no es obligatoria/.test(M) && /cerrajería/.test(M));

paso('el manual de formación separa el mínimo de la norma del criterio del instalador',
  /El suelo lo pone la norma/.test(F) && /Por encima del suelo manda el instalador/.test(F));
paso('y explica el error de leer «C+D o E» como tres elementos',
  /vías alternativas/.test(F) && /se da por incumplida una/.test(F));
paso('y que documentar no es obligatorio para todo',
  /hay que asistir igual/.test(F) && /Una ficha no acredita nada/.test(F));

/* ---- La foto por elemento y el espejo de componentes (25-11-2026) ----
   Lo que se vigila: que el manual no deje al técnico creyendo que las fotos de
   los elementos le van a impedir cerrar la visita (no), ni buscando el panel de
   componentes para apuntar un número de serie (ya está en la ficha). Las dos
   cosas son decisiones de David del 25-11-2026 y las dos cambian la rutina de
   campo, así que si el manual no las dice, se las encuentra el técnico solo. */
paso('el manual explica la cámara de cada elemento y que la foto queda atada a él',
  /Una foto de cada elemento/.test(M) && /atada a su elemento/.test(M));
paso('y que esas fotos NO impiden cerrar la visita',
  /no te impiden cerrar/i.test(M) || /NO te impiden cerrar/.test(M));
paso('y que en un alta la foto espera y sube al guardar',
  /Foto lista/.test(M) && /sube sola en cuanto guardas/.test(M));
paso('dice que Componentes es ahora un espejo y no un formulario',
  /es un espejo, no un formulario/.test(M) && /solo lectura/.test(M));
paso('y dónde se apunta ahora el nº de serie del motor',
  /Cuadro y motor/.test(M) && /n[úu]mero de serie/i.test(M));
paso('el manual de oficina dice que corregir un componente es de oficina, con rastro',
  /Corregir uno es vuestro/.test(O) && /qui[eé]n lo corrigi[óo]/.test(O));
paso('y distingue «no hay fotos» de «no lo he comprobado»',
  /no lo he comprobado/.test(O));

/* ---- Varias puertas desde el alta (26-11-2026) ----
   Lo que se vigila: que el manual diga DÓNDE se marcan. El apartado por puerta
   del parte existía desde el 24, pero en una avería no se podía llegar a él
   porque la lista del alta solo salía en preventivas. Un manual que explique el
   parte y no diga cómo meter la segunda puerta deja al técnico igual de
   atascado que estaba. */
paso('el manual del técnico dice dónde se marcan las puertas de la visita',
  /Qué puertas se tocan en esta visita/.test(M) &&
  /Añadir una puerta ya dada de alta/.test(M));
paso('y el de oficina avisa de que son tres puertas y UN desplazamiento',
  /un\s*\n?\s*desplazamiento, no tres/.test(O) || /un desplazamiento, no tres/.test(O));
paso('y explica por qué el texto cambia entre preventiva y avería',
  /se revisan/.test(O) && /se tocan/.test(O));

/* ---- Los dos arreglos del 26-11-2026 ----
   Los dos son cosas que el técnico y la oficina notan en la rutina, así que un
   manual que no las diga deja a alguien peleándose con algo que ya está
   arreglado. */
paso('el manual dice que la foto se puede coger del carrete, no solo de la cámara',
  /cogerla del carrete/.test(M) && /no solo en los de la comercial/.test(M));
paso('y el de oficina avisa de que un presupuesto aceptado tampoco se autoasigna',
  /presupuesto aceptado/.test(O) && /mismo fallo por otra puerta/.test(O));
paso('y el apartado libre, con el motivo de no desglosar herrajes',
  /[Mm]ás elementos a identificar/.test(M) && /un todo/.test(M));
paso('arrastrar y soltar está explicado, con lo que hace solo',
  /su[ée]ltalos encima/i.test(M) && /no se cuela/.test(M));
/* Reescrita el 01-11-2026. Antes el manual hablaba de «la única excepción»
   (quedarse sin etiquetas), porque todo lo demás bloqueaba el cierre. Ya no:
   ahora lo que bloquea son la ficha y una foto, y el resto se remata en
   oficina. Lo que se comprueba es que el manual diga exactamente eso, que es
   lo que el técnico necesita saber en la obra. */
paso('dice qué es lo único que impide cerrar: la ficha y una foto',
  /[Aa]l menos una foto/.test(M) && /no se puede conseguir desde la oficina|no está la puerta/.test(M));
paso('y que el resto se remata en oficina, señalado como ficha incompleta',
  /ficha incompleta/i.test(M) && /remat/i.test(M));
paso('sin dar a entender que entonces da igual no tomarlo',
  /viaje de vuelta/.test(M));
paso('y distingue el dato que se completa de la comprobación que no',
  /no se comprobó se queda como \*\*no comprobado\*\*|no comprobado/.test(M) &&
  /no es completarla: es inventarla|inventarla/.test(M));
paso('lo de quedarse sin etiquetas sigue dicho',
  /no quedan etiquetas/i.test(M) || /Si no quedan etiquetas/.test(M));
paso('y avisa de que subir fotos y cerrar necesitan cobertura',
  /necesitan cobertura/.test(M));

paso('el manual de formación explica POR QUÉ hay que hacerlo allí',
  /solo estando delante de ella/.test(F) && /no se documenta nunca/.test(F));
paso('y que un campo en blanco no distingue entre no mirarlo y no existir',
  /no distingue/.test(F));
paso('el de formación lo cuenta como parte del trabajo, no como papeleo',
  /es parte del trabajo/.test(F));

/* ================================================================
   11. Lo que se arregló probando el alta: buscador, cuadro y motor,
       y cómo se acciona la puerta
   ================================================================ */
bloque('11. El manual cuenta lo que cambió en la ficha');

const ficha = await T(() => {
  const g = window.__T;
  return { modos: Object.keys(g.MODOS_ACCIONAMIENTO).map(k => g.MODOS_ACCIONAMIENTO[k].nombre),
           desde: g.COMBO_DESDE };
});
paso('el manual explica que las listas largas tienen buscador',
  /buscador/i.test(M) && /se elige sola/.test(M));
/* ---- Reescritas el 25-11-2026 ----
   Decían que el cuadro y el motor «se escriben una vez» en la ficha y que el
   número de serie «queda en el componente». Ya no es verdad, y el cambio es a
   propósito: al sacar el panel de componentes de la ficha, una puerta sin
   documentar se quedaba sin sitio donde guardar el número de serie del motor, y
   es EL dato para pedir un repuesto. David decidió que ese campo se queda en la
   ficha. Lo que el manual tiene que decir ahora es eso. */
paso('y que el cuadro y el motor, con su nº de serie, se escriben en la ficha',
  /con su número de serie, en la ficha/.test(M) && /Cuadro y motor/.test(M));
paso('diciendo que ese dato se pide en toda puerta, documentada o no',
  /esté documentada o no/.test(M) && /pedir un repuesto/.test(M));
paso('y que dejarlo en blanco no borra lo que ya estuviera puesto',
  /no se borra/.test(M) && /lo que no se escribe, no se toca/i.test(M));
/* Los cuatro modos no se escriben aquí: se leen de la aplicación */
ficha.modos.forEach(n => paso('el manual nombra el modo «'+n+'» como lo nombra la aplicación',
  M.toLowerCase().includes(n.toLowerCase()), n));
paso('y dice que no hace falta esperar al expediente',
  /No hace falta esperar a ningún expediente/.test(M));
paso('el manual de formación dice quién manda si la ficha y el expediente no coinciden',
  /manda la ficha/.test(F) && /foto del día en que se emitió/.test(F));

/* ================================================================
   12. El almacén
   ================================================================ */
bloque('12. Lo que el manual dice del almacén');

const alm = await T(() => {
  const g = window.__T;
  g.S.tab = 'almacen';
  const html = g.vistaAlmacen();
  g.S.tab = 'puertas';
  return { pestana: Array.from(document.querySelectorAll('#tabs button')).map(b => b.textContent.trim()),
           motivos: Object.values(g.MOTIVO_MOV) };
});
paso('la pestaña se llama como la nombra el manual',
  alm.pestana.includes('Almacén') && M.includes('**Almacén**'), alm.pestana.join(' | '));
paso('el manual explica que lo que importa es dónde está el material',
  /en la nave, en tu furgoneta o en la de otro/.test(M));
paso('y los tres botones del QR, con las palabras de la aplicación',
  ['Ha llegado material','Lo he gastado','Me lo llevo'].every(x => M.includes(x)));
paso('dice que la furgoneta se crea sola', /se crea sola/.test(M));
paso('que el descuento es al cerrar y una sola vez',
  /al \*\*cerrar la visita\*\*/.test(M) && /una sola vez/.test(M));
paso('y que previsto no es lo mismo que gastado',
  /previsto, no lo gastado/.test(M));
paso('deja claro que dar de alta y poner precios es de oficina',
  /cosa de oficina/.test(M));

/* ================================================================
   13. El manual cuenta cómo se llena el almacén      02-11-2026

   La casilla de dar de alta el material desde el remate del parte
   cambia una rutina de oficina, así que tiene que estar contada
   donde se enseña esa rutina. Y con los dos matices, que son los que
   evitan un catálogo lleno de bridas y de nombres mal escritos.

   Los trozos de texto que se buscan son CORTOS a propósito: el
   manual está a 80 columnas, y una expresión que cruce un salto de
   línea daría un rojo que no es.
   ================================================================ */
bloque('13. El manual cuenta cómo se llena el almacén');

paso('el manual de formación dice que el material se puede dar de alta al remate',
  /de alta en el almacén/.test(F));
paso('y por qué vale la pena: lo que se gasta es pieza repetida',
  /pieza repetida/.test(F));
paso('dice que pregunta y que no lo hace solo',
  /pregunta, no lo hace solo/.test(F));
paso('avisa de lo que NO merece ficha de catálogo',
  /trozo de cable/.test(F) && /para lo que se repite/.test(F));
paso('y advierte de que los acentos cuentan para reconocer el nombre',
  /los acentos/.test(F) && /distintos para el servidor/.test(F));
paso('lo dice también en la lista de lo que hace la aplicación',
  /enlaza solo por el nombre/.test(F));

/* ================================================================
   14. El manual cuenta lo que se queda parado        02-11-2026

   El panel de lo parado solo sirve si alguien entiende POR QUÉ está
   ahí, porque no avisa de ningún error: avisa de trabajo que nadie
   está haciendo. Eso hay que explicarlo, no solo pintarlo.

   Trozos cortos a propósito: el manual va a 80 columnas.
   ================================================================ */
bloque('14. El manual cuenta lo que se queda parado');

paso('el manual dice que lo abierto no envejece a la vista',
  /no envejece a la vista/.test(F));
paso('y lo que eso cuesta: el presupuesto que se pierde callando',
  /pierde callando/.test(F));
paso('dice que el reloj cuenta desde la última señal de vida',
  /última señal de vida/.test(F));
paso('que por eso el parte diario de una obra larga no es papeleo',
  /no es papeleo/.test(F));
paso('y que esperando un repuesto se arregla llamando, no esperando',
  /llamando, no\s+esperando|llamando, no esperando/.test(F.replace(/\n/g, ' ')));
paso('lo dice también en la lista de lo que hace la aplicación',
  /lo que se ha quedado parado/i.test(F) && /los urgentes desde el primer día/.test(F));
paso('y que no hay nada que marcar ni que apagar',
  /nada que marcar/.test(F));

/* ================================================================
   15. El manual cuenta lo de la factura              02-11-2026

   Lo más delicado de esta parte no es técnico: es que la aplicación
   llega hasta el borde de la factura y se para, y eso hay que
   explicarlo con sus motivos, porque si no parece que falte algo.

   Trozos cortos: el manual va a 80 columnas.
   ================================================================ */
bloque('15. El manual cuenta lo de la factura');

paso('distingue las tres cosas: cobrar en obra, facturar y cobrar la factura',
  /Cobrar no es facturar/.test(F) && /facturar no es cobrar/.test(F));
paso('dice que hay que facturar aunque ya se haya cobrado',
  /aunque ya se haya cobrado/.test(F));
paso('que el plazo de pago lo pone el cliente',
  /lo pone el cliente/.test(F));
paso('que sin fecha de vencimiento no hay impagado',
  /no hay impagado/.test(F));
paso('y por qué: reclamar a quien no debe nada sale caro',
  /reclamarle a un cliente que no debe/.test(F));
paso('explica que la aplicación NO emite facturas ni las numera',
  /no emite facturas/.test(F));
paso('con el motivo y la fecha del reglamento',
  /1007\/2023/.test(F) && /1 de enero de 2027/.test(F));
paso('y lo que de verdad decide: que la declaración responsable la firma el fabricante',
  /declaraci[óo]n/.test(F) && /fabricante/.test(F));

/* ================================================================
   16. El manual cuenta cómo moverse                  02-11-2026

   Las pestañas pasaron de trece sueltas a seis grupos. Si el manual
   sigue nombrando «la pestaña Manual», el técnico la busca y no está:
   ahora es un grupo. Un manual que nombra botones que no existen hace
   más daño que no tener manual.
   ================================================================ */
bloque('16. El manual cuenta cómo moverse');

paso('el manual del técnico explica los seis grupos',
  /seis grupos/.test(M));
paso('y dice que se quedan fijos arriba',
  /se quedan fijos/.test(M));
paso('con la tabla de qué hay en cada uno',
  /Clientes y trabajos/.test(M) && /Mi trabajo/.test(M) && /Oficina/.test(M));
paso('dice que Oficina solo la ve quien tiene permiso',
  /permiso/.test(M));
paso('explica la segunda fila de pestañas',
  /segunda fila/.test(M));
paso('y el índice de las pantallas largas',
  /pantallas largas/.test(M) && /índice/.test(M));
paso('ya no manda al técnico a una «pestaña Manual» que no existe',
  !/pestaña \*\*Manual\*\*/.test(M), (M.match(/.{0,30}pestaña \*\*Manual\*\*/)||[''])[0]);

/* ================================================================
   17. Los manuales cuentan lo de las rutas           02-11-2026

   El técnico tiene que saber que ya no escribe kilómetros, y por qué
   una ruta puede no salirle en la lista. Y el de formación, por qué
   se cambió: no es un capricho de interfaz, es que ese dato nadie lo
   medía.
   ================================================================ */
bloque('17. Los manuales cuentan lo de las rutas');

paso('el manual del técnico dice que el desplazamiento es una ruta',
  /ya no son kilómetros/.test(M));
paso('que si la puso la oficina, no la cambia',
  /la ves pero no la cambias/.test(M));
paso('y cuándo se escriben kilómetros: fuera de ruta',
  /fuera\s*\n?\s*de ruta/.test(M) || /Fuera de ruta/.test(M));
paso('avisa de qué hacer si su ruta no sale en la lista',
  /no le ha puesto\s*\n?precio/.test(M.replace(/\n/g, ' ')) || /no le ha puesto/.test(M));
paso('el de formación explica por qué se cambió',
  /kilometraje que nadie mide/i.test(F));
paso('que el problema no es la fórmula, es el dato',
  /no es la fórmula/.test(F));
paso('y que una ruta sin importe no se puede elegir',
  /no se puede elegir/.test(F));
/* Lo del kilometraje doble: el manual lo cuenta con los dos números, porque es
   la clase de fallo que vuelve si nadie se acuerda de por qué se cambió. */
paso('el de formación cuenta que el presupuesto y el parte no cuadraban',
  /no era el mismo en el$|no era el mismo/.test(F.replace(/\n/g, ' ')) ||
  /mismo viaje medido dos veces/.test(F.replace(/\n/g, ' ')));
paso('con los dos importes del mismo viaje', /18 €/.test(F) && /39 €/.test(F));
paso('y dice la regla nueva: viaje completo más el fijo de salida',
  /viaje completo/.test(F));
paso('el del técnico se lo dice con un ejemplo',
  /pones 120/.test(M));
/* La propuesta de factura y el fichero: lo que la aplicación sí hace. */
paso('el de formación explica la propuesta de factura',
  /propuesta de factura/i.test(F));
paso('y que no lleva número ni serie, que es lo que la separa de una factura',
  /n[uú]mero ni serie/.test(F));
paso('cuenta también el fichero para el programa de facturación',
  /fila por línea/.test(F) && /CSV/.test(F));
paso('y que el material sin precio se queda fuera y se avisa',
  /se queda fuera de la cuenta/.test(F));

/* ---- El viaje de vuelta por la pieza que no se dijo (06-11-2026) ----
   La décima manera de perder dinero. Lo que el manual tiene que dejar claro es
   de quién es el dato y quién paga el error: el dato lo tiene quien coge el
   teléfono, y el coste lo paga quien va. */
const Fllano = F.replace(/\s+/g, ' ');
paso('el de formación cuenta la décima: el viaje por la pieza que no se dijo',
  /viaje de vuelta por la pieza/i.test(Fllano));
paso('y que son diez, no nueve', /Diez maneras de perder dinero/i.test(Fllano));
paso('dice quién paga el segundo viaje',
  /La segunda la paga la empresa/i.test(Fllano));
paso('y para qué sirve apuntar qué periférico se monta',
  /qu[ée] merece la pena tener en el almac[ée]n/i.test(Fllano));

/* ================================================================
   El índice del manual
   ================================================================
   El manual ha pasado de dos folios a ocho apartados largos. Buscar
   algo con el dedo en un móvil, en una obra, no es razonable. */
bloque('El índice del manual');

const indice = await T(async () => {
  const g = window.__T;
  g.S.tab = 'manual';
  g.S.buscaManual = '';
  g.pintar();
  await new Promise(r => setTimeout(r, 900));
  const nav = document.querySelector('.man-indice');
  const botones = nav ? [...nav.querySelectorAll('[data-act="man-ir"]')] : [];
  /* Cada entrada tiene que llevar a un encabezado que exista de verdad */
  const apuntanBien = botones.every(b => !!document.getElementById(b.dataset.ir));
  const anclas = document.querySelectorAll('.manual h2[id^="man-"], .manual h3[id^="man-"]').length;
  const textos = botones.map(b => b.textContent.trim());

  /* Saltar a uno */
  const destino = botones[2] || botones[0];
  const id = destino.dataset.ir;
  destino.click();
  await new Promise(r => setTimeout(r, 400));
  const destacado = document.getElementById(id).classList.contains('eq-destacado');

  /* Y buscar: «furgoneta» sale siete veces en el manual del técnico y en
     ningún título, así que prueba la búsqueda por contenido. */
  /* Hay que volver a pedir el campo cada vez: al repintar, el nodo anterior
     ya no está en la página y escribir en él no hace nada. */
  const escribir = async v => {
    const c = document.getElementById('busca-manual');
    c.value = v;
    c.dispatchEvent(new Event('input', { bubbles:true }));
    await new Promise(r => setTimeout(r, 600));
  };
  await escribir('furgoneta');
  const tras = [...document.querySelectorAll('.man-indice [data-act="man-ir"]')];
  const conPista = tras.filter(b => /furgoneta/i.test(b.textContent)).length;
  const txtBusca = document.querySelector('.man-indice') ? document.getElementById('busca-manual').parentElement.parentElement.innerText : '';

  /* Una palabra que no está en ninguna parte */
  await escribir('zzzqqq');
  const vacio = document.querySelector('#vista').innerText;
  /* Se deja limpio */
  await escribir('');
  const vuelve = document.querySelectorAll('.man-indice [data-act="man-ir"]').length;
  return { hay: !!nav, n: botones.length, apuntanBien, anclas, textos,
    destacado, nBusca: tras.length, conPista, txtBusca, vacio, vuelve };
});
paso('el manual tiene índice', indice.hay === true && indice.n > 3, indice.n+' entradas');
paso('con una entrada por cada apartado del manual',
  indice.anclas > 0 && indice.n >= indice.anclas - 1,
  indice.n+' entradas, '+indice.anclas+' encabezados');
paso('cada entrada lleva a un apartado que existe', indice.apuntanBien === true);
paso('al pulsar, salta a él y lo destaca', indice.destacado === true);
paso('el buscador encuentra apartados por una palabra del texto, no solo del título',
  indice.nBusca > 0 && indice.nBusca < indice.n,
  indice.nBusca+' de '+indice.n+' apartados hablan de la furgoneta');
paso('y enseña dónde aparece, para saber si sirve antes de abrirlo',
  indice.conPista > 0, indice.conPista+' con el trozo de texto');
paso('si no hay nada, lo dice en vez de dejar la lista vacía',
  /Nada con esa palabra/.test(indice.vacio));
paso('y al borrar la búsqueda vuelve el índice entero',
  indice.vuelve === indice.n, indice.vuelve);

/* ================================================================
   El manual de oficina                                14-11-2026

   No se comprueba que "exista un manual": se comprueba que diga las
   cosas que protegen a la empresa. Un manual de oficina que no
   explique cuándo hay que parar es peor que no tenerlo, porque da
   confianza para seguir.
   ================================================================ */
bloque('El manual de oficina');

const ofi = await T(async () => {
  const g = window.__T;
  g.S.tab = 'manual'; g.S.manual = 'oficina'; g.pintar();
  await new Promise(r => setTimeout(r, 1500));
  const t = document.getElementById('vista').innerText;
  g.S.manual = null; g.pintar();
  return t;
});

paso('el manual de oficina se abre y se lee', ofi.length > 6000, ofi.length+' caracteres');

/* La regla que gobierna el puesto */
paso('dice la regla de oro: la oficina prepara, David firma',
  /oficina prepara/i.test(ofi) && /firma/i.test(ofi));

/* El capítulo que de verdad protege */
paso('tiene un capítulo sobre cuándo parar y preguntar',
  /Cuándo parar y preguntar/i.test(ofi));
/* ---- Tres comprobaciones cambiadas el 16-11-2026 ----
   Estaban en rojo por un cambio deliberado, no por un fallo: David repasó los
   siete puntos del capítulo 7 uno por uno y lo reescribimos con seis.

     · «parar ante adecuación o modificación sustancial» → ahora el punto
       manda parar cuando EL CUESTIONARIO de la intervención da D o E. El
       cuestionario ya existía en la aplicación y el manual no lo contaba: no
       se pide a nadie que adivine lo que el programa ya calcula.

     · «ante una cortafuegos» → la frase «invalida el ensayo» sigue ahí, pero
       lo primero que dice el punto es que la aplicación ya no deja elegir la
       vía de fabricante en esa familia. Lo que queda por vigilar es lo físico:
       cambiar una pieza por otra «equivalente».

     · «si el cliente presiona» → ese punto SE FUE del capítulo 7, por decisión
       de David: «que la puerta cumpla o no cumpla normativa no es una decisión
       del cliente, sino una decisión técnica». Ya no es un caso en el que haya
       que preguntar nada. Vive en el capítulo 6, con apartado propio, y se
       comprueba ahí abajo.
   La suite revision.mjs vigila los seis puntos uno por uno. */
paso('manda parar cuando el cuestionario de la intervención da D o E',
  /cuestionario de la intervención dé D o E/i.test(ofi));
paso('y ante una cortafuegos',
  /cortafuegos/i.test(ofi) && /invalida el ensayo/i.test(ofi));
paso('explica que la conformidad no se negocia, y por qué',
  /La conformidad no se negocia/i.test(ofi) &&
  /no es una decisión/i.test(ofi));
paso('y que esa documentación la emite solo el administrador',
  /solo el administrador/i.test(ofi));

/* Lo que más se equivoca el sector */
paso('avisa de que las peatonales NO llevan declaración de prestaciones',
  /peatonal/i.test(ofi) && /no sale declaración de prestaciones/i.test(ofi));
paso('y de que con una cortafuegos no se puede autocertificar',
  /no se puede autocertificar/i.test(ofi));

/* La idea de fondo de la emisión */
paso('explica que nunca se fuerza una conformidad',
  /no se fuerza una conformidad/i.test(ofi));
paso('y las tres salidas documentales',
  /situación y deficiencias/i.test(ofi) && /pendiente de verificación/i.test(ofi) &&
  /Documentación de conformidad/i.test(ofi));
paso('y que «sin resultado» no es lo mismo que conforme',
  /no es lo mismo que conforme/i.test(ofi));

/* El dinero */
paso('avisa de que cobrar no es facturar', /Cobrar no es facturar/i.test(ofi));

/* ---- Dónde se valora (20-11-2026) ----
   El manual decía que se valoraba desde Realizadas, y no es así: se valora
   desde Gestión. Se encontró haciendo las capturas del manual en papel, porque
   la pantalla no tenía el botón que el manual decía. Un manual que manda a la
   pantalla equivocada hace perder más tiempo que no tener manual. */
paso('dice que se valora desde Gestión, no desde Realizadas',
     /valorar[\s\S]{0,400}Oficina → Gestión/i.test(ofi) &&
     !/Se hace desde \*\*Realizadas\*\*/.test(ofi));
paso('y del trabajo vendido que se valora en cero',
  /se valora en cero/i.test(ofi));
paso('y de que el coste y el margen no salen en ningún presupuesto',
  /coste y el margen/i.test(ofi) && /Nunca/.test(ofi));

/* Que no invente: las cuatro palabras de los huecos */
paso('explica las cuatro clases de hueco',
  /pendiente/i.test(ofi) && /no aportado/i.test(ofi) &&
  /no identificado/i.test(ofi) && /no verificado/i.test(ofi));

console.log('\n'+ok+' bien, '+mal+' mal.');
const graves = errores.filter(x => !/fonts\.googleapis|ERR_TUNNEL|ERR_NAME|net::ERR|provocado por la prueba/.test(x));
if (graves.length) console.log('Errores de JavaScript:\n'+graves.join('\n'));
else console.log('Sin errores de JavaScript.');
await nav.close();
process.exit(mal || graves.length ? 1 : 0);
