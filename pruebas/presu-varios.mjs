/* ================================================================
   presu-varios.mjs — mandar la oferta a varios y saber quién la abre.

   POR QUÉ EXISTE ESTA SUITE.

   DAVID, 16-12-2026: «me gustaría también que me saliera en la vista
   previa o lista de presupuestos si se ha abierto, cuántas veces y
   quién si son varios los receptores, cosa que tampoco hace, el poder
   enviar a varios correos a la vez.»

   Cómo estaba: un presupuesto tenía UN enlace. Se podía mandar a
   varias personas, una detrás de otra, pero todas recibían el mismo,
   y las aperturas se apuntaban con la hora y nada más. Así que se
   sabía cuántas veces se había abierto, pero no cuál de los tres la
   abrió, que es lo que decide a quién llamar.

   Ahora cada envío lleva su propio enlace y cada apertura queda
   apuntada contra el enlace por el que se entró.

   LO QUE ESTO NO SABE, y la pantalla lo dice: se mide por qué enlace
   se entró, no quién estaba delante. Si el jefe de obra reenvía su
   correo al aparejador, esas aperturas se le apuntan al jefe de obra.
   No hay forma de distinguirlo sin pedirle al cliente que se
   identifique, y eso no se le pide para leer un presupuesto.

   Lo que fija:
     1. Que se pueden marcar varios destinatarios y se manda a todos.
     2. Que a nadie se le manda dos veces por estar en los dos sitios.
     3. Que cada envío tiene SU token, distinto del de los demás.
     4. Que el enlace de siempre sigue abriendo la oferta.
     5. Que el enlace de un destinatario también la abre.
     6. Que cada apertura se apunta contra su enlace.
     7. Que la lista dice si se ha abierto, cuántas veces y por quién.
     8. Que un mandado sin abrir se señala, que es cuando hay que llamar.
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
const T = (fn, arg) => pag.evaluate(fn, arg);

/* ================================================================
   La siembra: una obra con tres personas, que es el caso
   ================================================================ */
bloque('Una obra con tres personas');

const sembrado = await T(async () => {
  const g = window.__T, S = g.S;
  const cid = S.clientes[0].id;
  await g.sb.from('contactos').insert([
    { cliente_id:cid, nombre:'Eduardo Ruiz', cargo:'Jefe de obra',
      email:'jefeobra@ejemplo.es', telefono:'600111222', principal:true, activo:true },
    { cliente_id:cid, nombre:'Marta Gil', cargo:'Aparejadora',
      email:'aparejadora@ejemplo.es', principal:false, activo:true },
    { cliente_id:cid, nombre:'Paco Ríos', cargo:'Administración',
      email:'admin@ejemplo.es', principal:false, activo:true },
    /* Uno sin correo: a ese no se le puede mandar y la pantalla lo dice. */
    { cliente_id:cid, nombre:'Luis Mota', cargo:'Encargado',
      email:null, telefono:'600333444', principal:false, activo:true }]);
  await g.cargar();
  return g.contactosDe(cid).length;
});
paso('los cuatro contactos están', sembrado >= 4, sembrado + ' contactos');

const creado = await T(async () => {
  const g = window.__T, S = g.S;
  g.dlgPresupuesto(null, { cliente_id: S.clientes[0].id, titulo:'Dos puertas de la nave' });
  await new Promise(r => setTimeout(r, 250));
  S.presu.lineas.push({ tipo:'material', descripcion:'Corredera 4 m', nombre:'Corredera 4 m',
    cantidad:2, unidad:'ud', precio:1800, importe:3600, coste:2200, dto:0 });
  g.pintarPresupuesto();
  await new Promise(r => setTimeout(r, 150));
  await g.guardarPresupuesto(true);
  await new Promise(r => setTimeout(r, 800));
  const id = g.S.presu.id;
  g.cerrarDlg();
  return { id, token: (g.presuDe(id) || {}).token };
});
paso('el presupuesto se emite con su enlace', !!creado.id && !!creado.token,
  creado.token ? creado.token.slice(0, 8)+'…' : 'sin token');

/* ================================================================
   1. Marcar varios y mandarlo a todos
   ================================================================ */
bloque('Mandarlo a varios de una vez');

const dialogo = await T(async (id) => {
  const g = window.__T;
  g.dlgEnlacePresu(id);
  await new Promise(r => setTimeout(r, 400));
  const cas = [...document.querySelectorAll('.pe-dest')];
  return { cuantas: cas.length,
           nombres: cas.map(c => c.closest('label').innerText.trim()),
           marcadas: cas.filter(c => c.checked).length,
           texto: (document.getElementById('dlg') || document.body).innerText };
}, creado.id);
paso('SE PUEDEN MARCAR LOS TRES QUE TIENEN CORREO', dialogo.cuantas === 3,
  dialogo.cuantas + ': ' + dialogo.nombres.join(' / '));
paso('el principal sale ya marcado', dialogo.marcadas === 1);
paso('y dice que al sin correo no se le puede mandar',
  /sin correo en su ficha/.test(dialogo.texto));
paso('y explica que cada uno recibe su propio enlace',
  /su propio enlace/.test(dialogo.texto));

const mandado = await T(async (id) => {
  const g = window.__T;
  /* Se marcan los tres, y además se escribe uno a mano REPETIDO: el aparejador
     otra vez. No se le puede mandar dos veces. */
  document.querySelectorAll('.pe-dest').forEach(c => { c.checked = true; });
  const campo = document.getElementById('pe-a');
  campo.value = 'aparejadora@ejemplo.es, gerencia@ejemplo.es';
  const lista = g.destinatariosPresu();
  return { cuantos: lista.length, destinos: lista.map(d => d.destino) };
}, creado.id);
paso('LOS TRES MARCADOS MÁS UNO NUEVO SON CUATRO', mandado.cuantos === 4,
  mandado.destinos.join(', '));
paso('y al repetido no se le manda dos veces',
  mandado.destinos.filter(d => /aparejadora/.test(d)).length === 1);

const salida = await T(async (id) => {
  const g = window.__T;
  await g.enviarPresupuesto(id, null);
  await new Promise(r => setTimeout(r, 1500));
  const env = g.enviosDe(id);
  return { cuantos: env.length,
           destinos: env.map(e => e.destino).sort(),
           tokens: env.map(e => e.token).filter(Boolean),
           estado: (g.presuDe(id) || {}).estado };
}, creado.id);
paso('se apuntan los cuatro envíos', salida.cuantos === 4,
  salida.cuantos + ': ' + salida.destinos.join(', '));
paso('CADA UNO CON SU PROPIO ENLACE', salida.tokens.length === 4,
  salida.tokens.length + ' tokens');
paso('y los cuatro enlaces son distintos',
  new Set(salida.tokens).size === salida.tokens.length);
paso('y el presupuesto pasa a enviado', salida.estado === 'enviado', salida.estado);

/* ================================================================
   2. Los enlaces abren la oferta, el de siempre y el de cada uno
   ================================================================ */
bloque('Abrir la oferta por cada enlace');

const abierto = await T(async (d) => {
  const g = window.__T;
  const general = await g.sb.rpc('presupuesto_publico', { p_token: d.token }).then(r => r.data);
  const envios = g.enviosDe(d.id);
  const unoSuyo = envios.find(e => /jefeobra/.test(e.destino || ''));
  const propio = await g.sb.rpc('presupuesto_publico', { p_token: unoSuyo.token }).then(r => r.data);
  return { general: !!(general && general.ok), propio: !!(propio && propio.ok),
           mismaRef: general && propio && general.referencia === propio.referencia,
           tokenDevuelto: propio && propio.token === d.token };
}, creado);
paso('EL ENLACE DE SIEMPRE SIGUE ABRIENDO LA OFERTA', abierto.general);
paso('y el enlace propio del jefe de obra también', abierto.propio);
paso('y los dos enseñan el mismo presupuesto', abierto.mismaRef);
paso('el enlace propio devuelve el token del presupuesto, que es el que acepta',
  abierto.tokenDevuelto);

/* ================================================================
   3. Cada apertura, apuntada contra su enlace
   ================================================================ */
bloque('De quién es cada apertura');

const cuenta = await T(async (d) => {
  const g = window.__T;
  const envios = g.enviosDe(d.id);
  const jefe = envios.find(e => /jefeobra/.test(e.destino || ''));
  const apar = envios.find(e => /aparejadora/.test(e.destino || ''));
  /* El jefe de obra lo mira tres veces más (ya van cuatro, con la de la prueba
     anterior); la aparejadora, una sola; los otros dos, ninguna. Los números
     están contados a mano a propósito: si la prueba se limitara a comparar con
     lo que diga la aplicación, no estaría comprobando nada. */
  for (let i = 0; i < 3; i++)
    await g.sb.rpc('presupuesto_publico', { p_token: jefe.token });
  await g.sb.rpc('presupuesto_publico', { p_token: apar.token });
  await g.cargar();
  const ap = g.aperturasDe(d.id);
  return {
    total: ap.total,
    porNombre: ap.porEnvio.map(x => x.nombre+'='+x.veces),
    sueltas: ap.sueltas.length,
  };
}, creado);
paso('se cuentan todas las aperturas', cuenta.total >= 6, cuenta.total + ' en total');
paso('EL JEFE DE OBRA SALE CON SUS CUATRO',
  cuenta.porNombre.some(x => /Eduardo Ruiz=4|jefeobra@ejemplo.es=4/.test(x)),
  cuenta.porNombre.join(' · '));
paso('la aparejadora con la suya',
  cuenta.porNombre.some(x => /=1$/.test(x) && /Marta|aparejadora/.test(x)),
  cuenta.porNombre.join(' · '));
paso('y los que no la han abierto salen a cero',
  cuenta.porNombre.some(x => /=0$/.test(x)));
paso('la del enlace general queda sin destinatario, que es lo que se sabe de ella',
  cuenta.sueltas >= 1, cuenta.sueltas + ' sin destinatario');

/* ================================================================
   4. Y que se vea en la lista, sin entrar en cada uno
   ================================================================ */
bloque('La lista de presupuestos');

const enLista = await T(async (d) => {
  const g = window.__T;
  g.S.tab = 'presupuestos'; g.S.tabElegida = true;
  g.S.buscaPresu = 'Dos puertas de la nave';
  g.pintar();
  await new Promise(r => setTimeout(r, 600));
  const v = document.getElementById('vista');
  return { texto: v ? v.innerText : '', linea: g.aperturasEnLinea(g.presuDe(d.id)) };
}, creado);
paso('LA LISTA DICE QUE SE HA ABIERTO Y CUÁNTAS VECES',
  /Abierto \d+ veces/.test(enLista.texto),
  (enLista.texto.match(/Abierto[^\n]{0,80}/) || ['no lo dice'])[0]);
paso('y DE QUIÉN son las aperturas, al ser varios',
  /Eduardo Ruiz \(4\)|jefeobra[^\n]*\(4\)/.test(enLista.linea),
  enLista.linea.replace(/<[^>]+>/g, '').slice(0, 110));
paso('y dice quién no la ha abierto todavía',
  /sin abrir:/.test(enLista.linea));

/* Un presupuesto mandado y sin abrir: eso es lo que hay que llamar. */
const sinAbrir = await T(async () => {
  const g = window.__T, S = g.S;
  const hace5 = new Date(Date.now() - 5*86400000).toISOString();
  const p = { id:'pz-mudo', cliente_id: S.clientes[0].id, referencia:'PR-9500',
    titulo:'Oferta que nadie mira', estado:'enviado', fecha:'2026-12-11',
    enviado_el: hace5, base:1000, iva:210, total:1210, tipo_iva:21, descuento:0,
    coste:600, materiales:1000, mano_obra:0, desplazamiento:0,
    token:'MUDO12345678', validez_dias:30, creado:hace5 };
  await g.sb.from('presupuestos').insert(p);
  await g.sb.from('presupuesto_envios').insert({ presupuesto_id:'pz-mudo',
    destino:'nadie@ejemplo.es', nombre:'Quien no contesta', cuando: hace5 });
  await g.cargar();
  return g.aperturasEnLinea(g.presuDe('pz-mudo'));
});
paso('UN MANDADO Y SIN ABRIR SE SEÑALA', /Sin abrir/.test(sinAbrir),
  sinAbrir.replace(/<[^>]+>/g, '').slice(0, 90));
paso('con los días que lleva', /desde hace 5 días/.test(sinAbrir));
paso('y diciendo que conviene llamar', /conviene llamar/.test(sinAbrir));

/* Uno que ni se ha mandado no dice nada: no hay nada que decir todavía. */
const reciencreado = await T(async () => {
  const g = window.__T, S = g.S;
  await g.sb.from('presupuestos').insert({ id:'pz-nuevo', cliente_id:S.clientes[0].id,
    referencia:'PR-9600', titulo:'Recién emitido', estado:'emitido', fecha:'2026-12-16',
    base:100, iva:21, total:121, tipo_iva:21, descuento:0, coste:50,
    materiales:100, mano_obra:0, desplazamiento:0, token:'NUEVO1234567', validez_dias:30 });
  await g.cargar();
  return g.aperturasEnLinea(g.presuDe('pz-nuevo'));
});
paso('y uno que todavía no se ha mandado no dice nada', reciencreado === '',
  reciencreado || '(nada, bien)');

console.log('\n'+ok+' bien, '+mal+' mal.');
const graves = errores.filter(x => !/fonts\.googleapis|ERR_TUNNEL|ERR_NAME|net::ERR|provocado por la prueba/.test(x));
if (graves.length) console.log('Errores de JavaScript:\n'+graves.join('\n'));
else console.log('Sin errores de JavaScript.');
await nav.close();
process.exit(mal || graves.length ? 1 : 0);
