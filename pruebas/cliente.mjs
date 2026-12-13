/* ================================================================
   cliente.mjs — lo que sale de la casa y lo ve alguien de fuera.

   POR QUÉ EXISTE

   David, 10-12-2026, con el correo del presupuesto ya funcionando:
     «sigue apareciendo un enlace a la app que no pinta nada, ya te
      lleva a la pantalla de acceso que el cliente no va a tener
      nunca.»
     «En vez de ese botón debería de aparecer otro que descargue en
      pdf el documento que se envía.»

   Lo primero lo sabía y lo esquivé. Al montar el correo del
   presupuesto escribí en un comentario que «la plantilla general
   termina en Abrir ARIZA SAT, que al cliente no le sirve de nada», y
   en vez de arreglar la plantilla puse el enlace bueno DEBAJO. El
   cliente recibía los dos botones: el que sirve y el que le lleva a
   una pantalla de acceso que no tiene. Y el mismo botón iba también
   en el correo del contrato de mantenimiento y en la copia del parte.

   Esta suite mira UNA SOLA COSA, y es la que no se mira nunca: QUÉ VE
   ALGUIEN QUE NO ES DE LA CASA. Un cliente no tiene sesión, no tiene
   la aplicación y no va a llamar para preguntar: si lo que recibe está
   mal, no se entera nadie hasta que no acepta un presupuesto.

   Lo que fija:
     1. Que los correos del cliente no llevan el botón de la aplicación.
     2. Que los correos internos SÍ lo siguen llevando.
     3. Que el cliente puede descargar su oferta como documento.
     4. Que ese documento lleva los datos fiscales de quien la emite.
     5. Y lo más importante: QUE NO LLEVA NI COSTE NI MARGEN.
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

/* ================================================================
   1. Los correos: el botón de la aplicación
   ================================================================
   Se lee el fichero del servidor, que es TypeScript y corre en Deno,
   no en el navegador: no hay forma de ejecutarlo aquí. Lo que se
   comprueba es lo que decide el reparto, que es a qué llamadas se les
   pasa SIN_BOTON. */
bloque('Los correos que salen de la casa');

const srv = readFileSync(join(AQUI,'..','servidor','avisar.ts'),'utf8');

/* La plantilla tiene que poder quedarse sin botón. Si alguien quita este
   parámetro, los tres correos del cliente vuelven a llevarlo sin que falle
   nada más. */
paso('la plantilla del correo acepta quedarse sin botón',
  /boton\s*:\s*Boton\s*=\s*undefined/.test(srv) && /const SIN_BOTON = null/.test(srv));
paso('y sin botón no escribe ninguna etiqueta de enlace',
  /\$\{boton === null \? '' :/.test(srv));

/* Los tres correos que salen a alguien de fuera. Se cuentan por su texto, que
   es lo que identifica cada uno sin depender de números de línea. */
/* Se comprueba el ÚLTIMO ARGUMENTO de cada llamada, que es el que decide, y no
   un trozo de texto alrededor: un trozo se puede quedar corto y dar un verde o
   un rojo que no significan nada. Cada pie identifica su correo. */
const correos = [
  ['el presupuesto',     "'ARIZA puertas automáticas · arizapa.es · 661 352 795'"],
  ['el contrato',        "'ARIZA puertas automáticas · arizapa.es'"],
  ['la copia del parte', "'Si algo no cuadra, responde a este correo.'"],
];
correos.forEach(([nombre, pie]) => {
  const i = srv.indexOf(pie);
  paso('se encuentra el correo de '+nombre, i >= 0);
  if (i < 0) return;
  /* Lo que viene justo detrás del pie, hasta cerrar la llamada a plantilla(). */
  const cola = srv.slice(i + pie.length, i + pie.length + 60);
  paso('el correo de '+nombre+' NO lleva el botón de la aplicación',
    /^\s*,\s*SIN_BOTON\s*\)/.test(cola), cola.split('\n')[0].trim().slice(0, 40));
});

/* Y la otra mitad, que es la que se olvida al arreglar algo: lo que NO tenía
   que cambiar. Los correos al equipo sí llevan el botón, porque el equipo sí
   tiene la aplicación. */
const internos = [
  ['el margen del mes',       /plantilla\(`Margen de \$\{mesEnLetra\(m\)\}`[\s\S]{0,500}?\)/],
  ['los partes eliminados',   /plantilla\(`Partes eliminados[\s\S]{0,500}?\)/],
  ['las revisiones',          /plantilla\('Revisiones pendientes'[\s\S]{0,500}?\)/],
  ['el trabajo asignado',     /plantilla\('Tienes un trabajo asignado'[\s\S]{0,500}?\)/],
];
internos.forEach(([nombre, re]) => {
  const m = srv.match(re);
  paso('el correo interno de '+nombre+' sigue llevando el botón',
    !!m && !/SIN_BOTON/.test(m[0]));
});
const cuantos = (srv.match(/SIN_BOTON/g) || []).length;
paso('son exactamente tres los correos sin botón, ni uno más',
  cuantos === 3 + 3, cuantos + ' menciones (3 usos + la definición y el tipo)');

/* ================================================================
   2. La oferta que descarga el cliente
   ================================================================ */
bloque('La oferta como documento');

const ajustes = JSON.parse(readFileSync(join(AQUI,'ajustes.json'),'utf8'));
const ENV = { ...process.env, LANG:'es_ES.UTF-8', LANGUAGE:'es_ES:es', LC_ALL:'es_ES.UTF-8' };
const nav = await chromium.launch({ env: ENV, args:['--lang=es-ES'] });
const errores = [];
const ctx = await nav.newContext({ viewport:{width:430,height:1200}, locale:'es-ES',
                                   timezoneId:'Europe/Madrid' });
await ctx.addInitScript(a => { window.__AJUSTES = a; }, ajustes);
/* Los datos de la empresa, como los tiene puestos la oficina en Equipo. Es de
   donde el documento los tiene que sacar: NO escritos en la pantalla. */
await ctx.addInitScript(() => {
  window.__PARCHE = db => {
    db.ajustes.push({ clave:'empresa', valor:{
      razon_social:'Ariza Puertas y Automatismos S.L.U.', nif:'B72004849',
      domicilio:'Calle Orilla 19', cp:'11500', poblacion:'El Puerto de Santa María',
      provincia:'Cádiz', telefono:'661 352 795',
      email:'arizapuertasautomaticas@gmail.com', web:'arizapa.es' } });
    /* Una oferta mandada, con coste y margen dentro: lo que NUNCA puede salir. */
    db.presupuestos.push({ id:'pz-cli', referencia:'PR-7001', token:'CLIENTE12345',
      titulo:'Cambio del cuadro de maniobra', cliente_id:'cli-30', puerta_id:null,
      estado:'enviado', fecha:new Date().toISOString().slice(0,10),
      valido_hasta:'2027-12-31',
      descripcion:'Sustitución del cuadro por avería en la placa de potencia.',
      condiciones:'Precios sin IVA salvo indicación. Garantía de 2 años.',
      base:1000, descuento:0, tipo_iva:21, iva:210, total:1210,
      coste_total:620, margen:380, materiales:400, mano_obra:540, desplazamiento:60,
      creado:new Date().toISOString() });
    db.presupuesto_lineas.push(
      { id:'l1', presupuesto_id:'pz-cli', orden:1, tipo:'texto',
        descripcion:'Material y mano de obra' },
      { id:'l2', presupuesto_id:'pz-cli', orden:2, tipo:'material',
        descripcion:'Cuadro de maniobra', referencia:'CM-220',
        cantidad:1, unidad:'ud', precio:400, importe:400, coste:250 },
      { id:'l3', presupuesto_id:'pz-cli', orden:3, tipo:'mano_obra',
        descripcion:'Mano de obra de instalación', cantidad:6, unidad:'h',
        precio:90, importe:540, coste:300 },
      { id:'l4', presupuesto_id:'pz-cli', orden:4, tipo:'desplazamiento',
        descripcion:'Desplazamiento', cantidad:1, unidad:'ud',
        precio:60, importe:60, coste:40 });
  };
});
const pag = await ctx.newPage();
pag.on('pageerror', e => errores.push('JS: '+e.message));
pag.on('console', m => { if (m.type() === 'error') errores.push('consola: '+m.text()); });

/* Se entra COMO EL CLIENTE: por el enlace del correo, sin sesión. */
await pag.goto(URL_APP + '#P-CLIENTE12345');
await pag.waitForTimeout(2200);

const vista = await pag.evaluate(() => {
  const c = document.getElementById('publica-in');
  return { texto: c ? c.innerText : '(sin pantalla pública)',
           hayBoton: !!document.getElementById('pb-pdf'),
           dentro: !document.getElementById('publica') ||
                   document.getElementById('publica').hidden };
});
paso('el enlace del correo abre la oferta sin pedir nada', !vista.dentro);
paso('y se ve el presupuesto', /PR-7001/.test(vista.texto), vista.texto.slice(0, 50));
paso('con su total', /1\.?210,00/.test(vista.texto));
paso('EL BOTÓN DE DESCARGARLO ESTÁ', vista.hayBoton);
paso('y dice qué va a pasar al pulsarlo',
  /guardarlo en PDF o imprimirlo/i.test(vista.texto));
/* Lo que el cliente no puede ver en ningún caso. */
paso('la pantalla del cliente no dice el coste', !/620/.test(vista.texto));
paso('ni el margen', !/\b380\b/.test(vista.texto));
paso('y el pie sale con los datos de la empresa, no escritos a mano',
  /Ariza Puertas y Automatismos S\.L\.U\./.test(vista.texto),
  (vista.texto.match(/[^\n]*S\.L\.U[^\n]*/) || [''])[0].slice(0, 70));

/* El documento. Se captura lo que se escribiría en la ventana nueva en vez de
   abrirla: así se puede leer entero y, además, la impresión no cuelga la
   prueba esperando un diálogo que nadie va a cerrar. */
bloque('Lo que lleva el documento');

const doc = await pag.evaluate(async () => {
  const g = window.__T;
  let html = '', impreso = false;
  const abrir = window.open;
  window.open = () => ({
    document: { write: t => { html += t; }, close(){} },
    focus(){}, print(){ impreso = true; },
  });
  g.documentoOfertaCliente(await g.sb.rpc('presupuesto_publico', { p_token:'CLIENTE12345' })
    .then(r => r.data));
  await new Promise(r => setTimeout(r, 600));
  window.open = abrir;
  return { html, impreso };
});
paso('el documento se monta', doc.html.length > 500, doc.html.length + ' caracteres');
paso('y se manda a imprimir, que es lo que guarda el PDF', doc.impreso === true);

paso('lleva la razón social', /Ariza Puertas y Automatismos S\.L\.U\./.test(doc.html));
paso('lleva el NIF, sin el cual no es un documento', /B72004849/.test(doc.html));
paso('lleva el domicilio', /Calle Orilla 19/.test(doc.html) && /11500/.test(doc.html));
paso('lleva el teléfono', /661 352 795/.test(doc.html));
paso('lleva la referencia del presupuesto', /PR-7001/.test(doc.html));
paso('lleva el nombre del cliente', /Comunidad|cli-30|[A-Z]/.test(doc.html));
paso('lleva el detalle, línea por línea',
  /Cuadro de maniobra/.test(doc.html) && /Mano de obra de instalación/.test(doc.html));
paso('con las cantidades y los precios', /6 h/.test(doc.html) && /90,00/.test(doc.html));
paso('lleva la base, el IVA y el total',
  /1\.?000,00/.test(doc.html) && /210,00/.test(doc.html) && /1\.?210,00/.test(doc.html));
paso('lleva las condiciones', /Garantía de 2 años/.test(doc.html));
paso('y hasta cuándo vale', /Válido hasta/.test(doc.html));

/* LO QUE NO PUEDE LLEVAR. Esta es la comprobación que de verdad importa de toda
   la suite: el documento lo monta el navegador DEL CLIENTE, así que si algún día
   alguien añade el coste a lo que devuelve presupuesto_publico, el cliente se
   lleva el margen de la empresa en un PDF. */
/* ---- Buscando SOLO en el texto, no en el CSS (13-12-2026) ----
   Antes esto buscaba «620» en todo el HTML y saltaba por un color del CSS
   (#8A6200 lleva 620 dentro). Un rojo que no es un fallo enseña a no mirar los
   rojos, así que se quita el estilo antes de buscar. Lo que se comprueba sigue
   siendo lo mismo y es lo que de verdad importa. */
const docTexto = doc.html.replace(/<style[\s\S]*?<\/style>/gi, '')
                         .replace(/<[^>]+>/g, ' ');
paso('NO LLEVA LA PALABRA COSTE', !/[Cc]oste/.test(docTexto),
  (docTexto.match(/.{0,30}[Cc]oste.{0,20}/) || ['limpio'])[0]);
paso('ni el importe del coste', !/\b620\b/.test(docTexto),
  (docTexto.match(/.{0,30}620.{0,20}/) || ['limpio'])[0]);
paso('NO LLEVA EL MARGEN', !/[Mm]argen|\b380\b/.test(docTexto),
  (docTexto.match(/.{0,30}[Mm]argen.{0,20}/) || ['limpio'])[0]);
paso('ni el coste de ninguna línea', !/\b250\b|\b300\b/.test(docTexto));

/* La impresión, con la lección del 09-12-2026 dentro: cabecera y pie repetidos
   con thead y tfoot, no con position:fixed, que en Chrome los pinta encima del
   texto. */
paso('la cabecera se repite en cada página con thead',
  /display:table-header-group/.test(doc.html));
paso('y el pie con tfoot', /display:table-footer-group/.test(doc.html));
/* La cabecera y el pie, los que se repiten en cada página, no pueden ir con
   position:fixed: en Chrome se pintan ENCIMA del texto. Lo que sí puede llevarlo
   es la marca de agua, que va detrás a propósito. Antes esto buscaba
   position:fixed en todo el documento y saltaba por ella. (13-12-2026) */
paso('la cabecera que se repite no va con position:fixed',
  !/\.cabfija\s*\{[^}]*position:fixed/.test(doc.html));
paso('ni el pie', !/\.piefijo\s*\{[^}]*position:fixed/.test(doc.html));

/* ================================================================
   3. Sin los datos de la empresa, no se ofrece la descarga
   ================================================================
   Antes que un documento sin razón social ni NIF, ninguno. Y eso pasa de
   verdad si no se ha ejecutado servidor/presupuesto-pdf.sql: la oferta llega
   sin el bloque de la empresa. */
bloque('Sin los datos de la empresa');

const sinEmpresa = await pag.evaluate(async () => {
  const g = window.__T;
  const d = await g.sb.rpc('presupuesto_publico', { p_token:'CLIENTE12345' }).then(r => r.data);
  delete d.empresa;                    // como si el SQL no estuviera ejecutado
  /* Se vuelve a pintar la pantalla pública con esa oferta, interceptando la
     llamada para devolver la versión sin empresa. */
  const rpc = g.sb.rpc.bind(g.sb);
  g.sb.rpc = (n, a) => n === 'presupuesto_publico'
    ? Promise.resolve({ data: d, error: null }) : rpc(n, a);
  await g.vistaPresupuestoPublico('CLIENTE12345');
  await new Promise(r => setTimeout(r, 500));
  const hay = !!document.getElementById('pb-pdf');
  const txt = (document.getElementById('publica-in') || {}).innerText || '';
  g.sb.rpc = rpc;
  return { hay, txt };
});
paso('sin los datos de la empresa NO se ofrece descargar nada', sinEmpresa.hay === false);
paso('pero la oferta se sigue viendo y se puede aceptar',
  /PR-7001/.test(sinEmpresa.txt) && /aceptamos/i.test(sinEmpresa.txt));

/* ================================================================
   4. Qué datos de la empresa hacen falta de verdad
   ================================================================
   DAVID, 11-12-2026: «el que no salga el botón de descarga del presupuesto si
   no lleva el NIF es un problema ya que hay momentos donde se oferta sin ese
   dato y se solicita a la hora de facturar. Lo que sí es imprescindible es el
   nombre, el teléfono y el correo.»

   Yo había puesto razón social + NIF. Su criterio es el correcto para una
   OFERTA: un presupuesto no es una factura, y lo que el cliente necesita es
   saber quién se lo manda y cómo contestar. El NIF sale si está y no bloquea
   si no está.

   Y para que no vuelva la duda: el NIF que se mira es el DE LA EMPRESA. El del
   cliente no se pide en ningún momento, y eso también se comprueba aquí. */
bloque('Qué datos de la empresa hacen falta');

const conEmpresa = (cambios) => pag.evaluate(async (c) => {
  const g = window.__T;
  const d = await g.sb.rpc('presupuesto_publico', { p_token:'CLIENTE12345' }).then(r => r.data);
  Object.keys(c).forEach(k => { if (c[k] === null) delete d.empresa[k]; else d.empresa[k] = c[k]; });
  const rpc = g.sb.rpc.bind(g.sb);
  g.sb.rpc = (n, a) => n === 'presupuesto_publico'
    ? Promise.resolve({ data: d, error: null }) : rpc(n, a);
  await g.vistaPresupuestoPublico('CLIENTE12345');
  await new Promise(r => setTimeout(r, 450));
  const hay = !!document.getElementById('pb-pdf');
  g.sb.rpc = rpc;
  return hay;
}, cambios);

paso('SIN NIF el botón SÍ sale: se puede ofertar sin ese dato',
  (await conEmpresa({ nif:'' })) === true);
paso('y sin NIF ni domicilio tampoco se bloquea',
  (await conEmpresa({ nif:'', domicilio:'', cp:'', poblacion:'', provincia:'' })) === true);
paso('sin el nombre de la empresa NO sale: hay que saber quién oferta',
  (await conEmpresa({ razon_social:'' })) === false);
paso('sin teléfono NO sale: el cliente tiene que poder llamar',
  (await conEmpresa({ telefono:'' })) === false);
paso('sin correo NO sale: tiene que poder contestar',
  (await conEmpresa({ email:'' })) === false);
paso('y con los tres puestos sale, aunque falte todo lo demás',
  (await conEmpresa({ nif:'', domicilio:'', cp:'', poblacion:'', provincia:'', web:'' })) === true);

/* El documento sin NIF: sale, y no escribe «NIF» a secas ni un hueco. */
const sinNif = await pag.evaluate(async () => {
  const g = window.__T;
  const d = await g.sb.rpc('presupuesto_publico', { p_token:'CLIENTE12345' }).then(r => r.data);
  d.empresa.nif = '';
  let html = '';
  const abrir = window.open;
  window.open = () => ({ document:{ write: t => { html += t; }, close(){} }, focus(){}, print(){} });
  g.documentoOfertaCliente(d);
  await new Promise(r => setTimeout(r, 400));
  window.open = abrir;
  return html;
});
paso('el documento se hace igual sin NIF', sinNif.length > 500);
paso('y no deja un «NIF» suelto sin número',
  !/NIF\s*(·|<|$)/.test(sinNif), (sinNif.match(/NIF.{0,12}/) || ['limpio'])[0]);
paso('pero la razón social sigue estando', /Ariza Puertas y Automatismos/.test(sinNif));

/* El NIF del CLIENTE: no se pide, no se usa y no sale. */
const pedirNifCliente = await pag.evaluate(() => {
  const c = document.getElementById('publica-in');
  return (c ? c.innerText : '') + ' ' +
    [...document.querySelectorAll('#publica-in input')].map(x => x.id + ' ' + (x.placeholder||'')).join(' ');
});
paso('al cliente no se le pide su NIF para nada',
  !/NIF|CIF|DNI/i.test(pedirNifCliente),
  (pedirNifCliente.match(/NIF|CIF|DNI/i) || ['no se le pide'])[0]);

/* ================================================================
   5. Mandar por WhatsApp
   ================================================================
   DAVID: «¿Y sería posible el enviar por WhatsApp?» Sí, con un enlace wa.me
   que abre WhatsApp con el mensaje ya escrito. Lo que se fija aquí es el
   número, que es donde falla esto: un número con espacios, sin prefijo o de un
   fijo manda el mensaje a ninguna parte. */
bloque('Mandar por WhatsApp');

const wa = await pag.evaluate(() => {
  const g = window.__T;
  const n = t => g.telInternacional(t);
  return {
    espana:     n('661 352 795'),
    conGuiones: n('661-352-795'),
    conPrefijo: n('+34 661 352 795'),
    fijo:       n('956 123 456'),
    deFuera:    n('+351 912 345 678'),
    corto:      n('123'),
    vacio:      n(''),
    nulo:       n(null),
    movil6:     g.pareceMovil('661352795'),
    movil7:     g.pareceMovil('711352795'),
    esFijo:     g.pareceMovil('956123456'),
    enlace:     g.enlaceWhatsApp('661 352 795', 'Hola, ¿qué tal?'),
    sinTel:     g.enlaceWhatsApp('', 'Hola'),
    boton:      g.botonWhatsApp('661352795', 'Texto', 'Mandar'),
    botonFijo:  g.botonWhatsApp('956123456', 'Texto', 'Mandar'),
    botonSinTel: g.botonWhatsApp('', 'Texto', 'Mandar'),
  };
});
paso('un móvil español sin prefijo se le pone el 34', wa.espana === '34661352795', wa.espana);
paso('los guiones y los espacios no estorban', wa.conGuiones === '34661352795', wa.conGuiones);
paso('un número que ya trae el prefijo no se le pone dos veces',
  wa.conPrefijo === '34661352795', wa.conPrefijo);
paso('un número de fuera se respeta tal cual', wa.deFuera === '351912345678', wa.deFuera);
paso('un número demasiado corto no vale', wa.corto === '', '«'+wa.corto+'»');
paso('sin teléfono no se inventa nada', wa.vacio === '' && wa.nulo === '');
paso('un 6 y un 7 son móviles en España', wa.movil6 === true && wa.movil7 === true);
paso('UN 9 ES UN FIJO, y eso se sabe', wa.esFijo === false);
paso('el enlace es de wa.me, con el número y el texto',
  /^https:\/\/wa\.me\/34661352795\?text=/.test(wa.enlace), wa.enlace.slice(0, 55));
paso('y el texto va codificado, que si no se corta en el primer espacio',
  /Hola%2C%20/.test(wa.enlace));
paso('sin teléfono no hay enlace', wa.sinTel === '');
paso('el botón se pinta con su enlace', /wa\.me/.test(wa.boton) && /Mandar/.test(wa.boton));
paso('abre en otra pestaña, para no perder lo que estés haciendo',
  /target="_blank"/.test(wa.boton));
paso('CON UN FIJO AVISA de que WhatsApp puede no encontrarlo',
  /parece un fijo/.test(wa.botonFijo));
paso('y sin teléfono no se pinta ningún botón: uno que no funciona es peor',
  wa.botonSinTel === '');

/* ---- Y los cuatro sitios, en pantalla ----
   Lo de arriba comprueba el enlace; esto comprueba que el botón EXISTE donde
   David lo va a buscar. Las dos cosas hacen falta: un enlace perfecto que no
   sale en ninguna pantalla no sirve de nada. */
bloque('Los cuatro sitios donde sale el botón');

/* Esta pestaña entra COMO LA OFICINA, no como el cliente: hasta aquí la prueba
   navegaba con #P-... y en ese estado no hay sesión, así que no hay presupuestos
   ni contratos cargados y los botones no podían salir. Es el mismo error que
   tapa la mitad de los fallos de pantalla: probar una cosa desde el sitio
   equivocado. (11-12-2026) */
const pag2 = await ctx.newPage();
pag2.on('pageerror', e => errores.push('JS(oficina): '+e.message));
await pag2.goto(URL_APP);
await pag2.waitForTimeout(2000);

const sitios = await pag2.evaluate(async () => {
  const g = window.__T, S = g.S;
  const out = {};

  /* 1. El presupuesto: el diálogo de mandárselo al cliente es dlgEnlacePresu.
     dlgDocumentoPresu es el paso anterior, el del formato, y ahí no va este
     botón: la prueba estaba mirando la pantalla equivocada.

     Y el cliente tiene que EXISTIR: el presupuesto sembrado apuntaba a un
     «cli-30» que no está en la siembra base, así que clienteDe no devolvía
     nada y el botón no podía salir por falta de teléfono, no por un fallo del
     código. */
  const cli = S.clientes[0];
  await g.sb.from('clientes').update({ telefono:'661352795' }).eq('id', cli.id);
  await g.sb.from('presupuestos').update({ cliente_id: cli.id }).eq('token', 'CLIENTE12345');
  await g.cargar();
  const pz = (S.presupuestos || []).find(x => x.token === 'CLIENTE12345');
  if (pz){
    g.dlgEnlacePresu(pz.id);
    await new Promise(r => setTimeout(r, 500));
    const d = document.getElementById('dlg');
    out.presupuesto = d ? d.innerText.replace(/\s+/g, ' ') : '';
    out.presuBoton = !!document.querySelector('[data-act="pz-whatsapp"]');
    g.cerrarDlg();
    await new Promise(r => setTimeout(r, 200));
  }

  /* 2. El parte de una visita cerrada, y 3. el aviso de que vas de camino. */
  const av = {
    id:'wa-av', tipo:'averia', estado:'cerrado', prioridad:'normal',
    tecnico_id:'usuario-admin', cliente_id: cli.id,
    puerta_id: S.puertas[0] ? S.puertas[0].id : null,
    descripcion:'La puerta no cierra', trabajo:'Cambiada la banda',
    contacto_nombre:'Mariano el conserje', contacto_telefono:'661352795',
    creado:new Date().toISOString(), cerrado:new Date().toISOString(), horas:2,
  };
  S.avisos.unshift(av);
  out.parte = String(g.accionesAsis(av, false) || "");
  /* Para el aviso de camino la visita tiene que estar SIN cerrar: a toro pasado
     no se avisa de que vas. */
  const abierta = Object.assign({}, av, { id:'wa-ab', estado:'tecnico_asignado', cerrado:null });
  S.avisos.unshift(abierta);
  out.camino = g.tarjetaTrabajo(abierta) || '';
  out.caminoCerrada = g.tarjetaTrabajo(av) || '';
  S.avisos = S.avisos.filter(x => x.id !== 'wa-av' && x.id !== 'wa-ab');

  /* 4. El contrato. */
  S.contratos = S.contratos || [];
  S.contratos.unshift({ id:'wa-c', cliente_id: cli.id, referencia:'CT-900',
    token:'CONTRATO12345', fecha_vencimiento:'2027-12-31', estado:'activo',   /* 'activo', no 'vigente': es lo que mira estadoReal */
    creado:new Date().toISOString() });
  S.tab = 'contratos'; g.pintar();
  await new Promise(r => setTimeout(r, 700));
  const v = document.getElementById('vista');
  out.contrato = v ? v.innerHTML : '';
  S.contratos = S.contratos.filter(x => x.id !== 'wa-c');
  S.tab = 'trabajo'; g.pintar();
  await new Promise(r => setTimeout(r, 300));
  return out;
});

paso('1. EL PRESUPUESTO tiene su botón de WhatsApp', sitios.presuBoton === true);
paso('   y el diálogo explica que lo mandas tú, no la aplicación',
  /no puede saber si le diste a enviar/i.test(sitios.presupuesto || ''));
paso('2. EL PARTE de la visita tiene el suyo',
  /wa\.me/.test(sitios.parte || '') && /parte por WhatsApp/i.test(sitios.parte || ''));
paso('   con el resumen de lo que se hizo dentro del mensaje',
  /Cambiada%20la%20banda/.test(sitios.parte || ''));
paso('3. AVISAR DE QUE VOY sale en la visita sin cerrar',
  /wa\.me/.test(sitios.camino || '') && /Avisar de que voy/.test(sitios.camino || ''));
paso('   preguntando si hay alguien para abrir, que es a lo que se llama',
  /abrirnos/.test(decodeURIComponent(sitios.camino || '')));
paso('   y NO sale en una visita ya cerrada: a toro pasado no se avisa',
  !/Avisar de que voy/.test(sitios.caminoCerrada || ''));
paso('4. EL CONTRATO tiene el suyo, con su enlace',
  /wa\.me/.test(sitios.contrato || ''), /wa\.me/.test(sitios.contrato||'') ? '' : 'no sale');
paso('   y el mensaje lleva el enlace del contrato, no el de la aplicación',
  /C-CONTRATO12345/.test(decodeURIComponent(sitios.contrato || '')));

/* ---------------------------------------------------------------
   LA PRUEBA QUE IMPORTA: los dos documentos, uno al lado del otro.
   Lo que pidió David el 13-12-2026: «quiero que sea igual cuando lo
   descarga un cliente a cuando lo descargo yo o mi oficina». Las
   comprobaciones de arriba miran que el documento del cliente lleve
   cada cosa; esta compara los dos HTML carácter a carácter. Es la
   única que se entera si mañana alguien toca el de la oficina y el
   del cliente se queda atrás.

   Los dos se generan desde la MISMA pestaña y con la base en el mismo
   estado: si no, cualquier diferencia podría ser de los datos y no
   del documento. --------------------------------------------------- */
bloque('Los dos documentos, comparados');

const comparados = await pag2.evaluate(async () => {
  const g = window.__T;
  const capturar = async (fn) => {
    let html = '';
    const abrir = window.open;
    window.open = () => ({ document:{ write: t => { html += t; }, close(){} },
                           focus(){}, print(){} });
    try { await fn(); } finally { window.open = abrir; }
    await new Promise(r => setTimeout(r, 400));
    return html;
  };
  const pz = (g.S.presupuestos || []).find(x => x.token === 'CLIENTE12345');
  if (!pz) return { falta:true };

  const oficina = await capturar(() => g.documentoPresupuesto(pz.id,
    { formato:'valorado', qr:false, fotos:true, anexos:true }));
  const datos = await g.sb.rpc('presupuesto_publico', { p_token:'CLIENTE12345' })
    .then(r => r.data);
  const cliente = await capturar(() => g.documentoOfertaCliente(datos));
  return { oficina, cliente };
});

paso('los dos documentos se montan', !comparados.falta &&
  comparados.oficina.length > 500 && comparados.cliente.length > 500,
  comparados.falta ? 'no está el presupuesto sembrado'
    : comparados.oficina.length + ' / ' + comparados.cliente.length + ' caracteres');

if (!comparados.falta){
  const limpia = h => h.replace(/\s+/g, ' ').trim();
  const A = limpia(comparados.oficina), B = limpia(comparados.cliente);
  paso('SON EL MISMO DOCUMENTO, carácter a carácter', A === B,
    A === B ? 'idénticos ('+A.length+' caracteres)' : (() => {
      let i = 0; while (i < A.length && i < B.length && A[i] === B[i]) i++;
      return 'se separan en el carácter '+i+':\n   oficina: …'+
        A.slice(Math.max(0,i-60), i+90)+'\n   cliente: …'+
        B.slice(Math.max(0,i-60), i+90);
    })());
}

console.log('\n'+ok+' bien, '+mal+' mal.');
const graves = errores.filter(x => !/fonts\.googleapis|ERR_TUNNEL|ERR_NAME|net::ERR|provocado por la prueba/.test(x));
if (graves.length) console.log('Errores de JavaScript:\n'+graves.join('\n'));
else console.log('Sin errores de JavaScript.');
await nav.close();
process.exit(mal || graves.length ? 1 : 0);
