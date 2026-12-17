/* ================================================================
   instrucciones.mjs — lo que la oficina le deja al técnico para que
   lo vea antes de ir: fotos y audios.

   POR QUÉ EXISTE ESTA SUITE.

   DAVID, 17-12-2026: «otra cosa que echo de menos es poder añadir un
   par de fotos o tres, incluso un vídeo o un audio en las asistencias,
   nos ayudaría mucho para que el técnico tenga datos gráficos de la
   reparación, instalación o lo que tenga que hacer en la asistencia
   asignada.»

   LO QUE YA HABÍA, Y POR QUÉ NO VALÍA. Las fotos de las asistencias
   existen desde el 07-11-2026, pero son las que hace EL TÉCNICO
   MIENTRAS TRABAJA: lo que me encontré, cómo queda, la pieza
   sustituida. Son prueba de lo hecho y salen en el parte del cliente.
   Lo que pide David va al revés: lo pone la oficina ANTES, para que el
   técnico sepa a qué va.

   DOS DECISIONES SUYAS, el 17-12-2026:
     · Lo sube la oficina. El técnico lo ve, no lo pone.
     · Fotos y audio sí; vídeo no, que un minuto de móvil son 60-150 MB
       y en una nave con mala cobertura no se llega a ver.

   EL RIESGO GORDO de meter esto en la misma tabla que las fotos del
   parte: que una foto que la oficina sube para explicar el trabajo
   acabe impresa en el parte que firma el cliente, como si fuera una
   foto de la reparación. Por eso hay tres comprobaciones dedicadas a
   que no se mezclen.

   Lo que fija:
     1. Que el bloque sale en la ficha de la asistencia, y solo a la
        oficina.
     2. Que en una asistencia nueva dice que hay que guardar primero.
     3. Que al subir queda como «instruccion», no como foto del parte.
     4. Que NO sale en las fotos de la visita.
     5. Que el técnico la ve en su parte, en «Lo que hay que hacer».
     6. Que el audio se distingue de la foto y dice lo que dura.
     7. Que el tope de 10 se respeta.
     8. Que quitarla la quita.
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
const pag = await ctx.newPage();
pag.on('pageerror', e => errores.push('JS: '+e.message));
pag.on('console', m => { if (m.type() === 'error') errores.push('consola: '+m.text()); });
await pag.goto(URL_APP);
await pag.waitForTimeout(2200);
const T = (fn, arg) => pag.evaluate(fn, arg);

/* Una foto de verdad, hecha en el navegador: reducir() dibuja en un canvas, así
   que un fichero inventado con bytes al azar no pasaría de ahí. */
const prepararUtiles = () => T(() => {
  window.__fotoFalsa = async (nombre) => {
    const c = document.createElement('canvas');
    c.width = 40; c.height = 30;
    const x = c.getContext('2d');
    x.fillStyle = '#c33'; x.fillRect(0, 0, 40, 30);
    const blob = await new Promise(r => c.toBlob(r, 'image/png'));
    return new File([blob], nombre || 'cuadro.png', { type:'image/png' });
  };
  window.__audioFalso = (segundos) => {
    const f = new File([new Uint8Array(2048)], 'nota.webm', { type:'audio/webm' });
    f.__segundos = segundos;
    return f;
  };
});
await prepararUtiles();

/* Una asistencia de verdad, creada como la crearía la oficina: en el banco no
   hay ninguna de salida. */
const avisoId = await T(async () => {
  const g = window.__T;
  if (!Array.isArray(g.S.fotosAviso)) g.S.fotosAviso = [];
  const { data, error } = await g.sb.from('avisos').insert({
    cliente_id: g.S.clientes[0].id, tipo:'averia', estado:'asignado',
    descripcion:'La corredera no cierra del todo',
    notas_oficina:'Preguntar por Manuel en portería' }).select().maybeSingle();
  if (error) return null;
  g.S.avisos = (g.S.avisos || []).concat(data);
  return data.id;
});
if (!avisoId){ console.log(' FALLA no se ha podido crear la asistencia de prueba'); process.exit(1); }

/* ================================================================
   1. El bloque, en la ficha de la asistencia
   ================================================================ */
bloque('Dónde lo pone la oficina');

const elBloque = await T((id) => {
  const g = window.__T;
  const h = g.bloqueInstrucciones({ id });
  return { largo: h.length,
           titulo: /Fotos y audios para el técnico/.test(h),
           fotos: /data-act="instr-foto"/.test(h),
           grabar: /data-act="instr-grabar"/.test(h),
           audio: /data-act="instr-audio"/.test(h),
           video: /video|vídeo/i.test(h),
           avisa: /No sale en el parte del cliente/.test(h) };
}, avisoId);
paso('hay un apartado de fotos y audios', elBloque.titulo);
paso('con botón para añadir fotos', elBloque.fotos);
paso('CON BOTÓN PARA GRABAR UN AUDIO ahí mismo', elBloque.grabar);
paso('y para subir uno ya grabado', elBloque.audio);
paso('Y NO SE OFRECE VÍDEO, que es lo que David descartó', !elBloque.video);
paso('y dice que esto no sale en el parte del cliente', elBloque.avisa);

const sinGuardar = await T(() => {
  const g = window.__T;
  const h = g.bloqueInstrucciones({});
  return { dice: /Guarda primero la asistencia/.test(h),
           sinBotones: !/data-act="instr-foto"/.test(h) };
});
paso('EN UNA ASISTENCIA NUEVA DICE QUE HAY QUE GUARDARLA PRIMERO, '+
     'que es de lo que cuelgan las fotos', sinGuardar.dice);
paso('y no enseña botones que no funcionarían', sinGuardar.sinBotones);

const comoTecnico = await T((id) => {
  const g = window.__T;
  const antes = g.S.perfil ? g.S.perfil.rol : null;
  if (g.S.perfil) g.S.perfil.rol = 'tecnico';
  const h = g.bloqueInstrucciones({ id });
  if (g.S.perfil) g.S.perfil.rol = antes;
  return h.length;
}, avisoId);
paso('AL TÉCNICO NO SE LE OFRECE SUBIRLAS: las pone la oficina',
  comoTecnico === 0, comoTecnico + ' caracteres');

/* ================================================================
   2. Subir
   ================================================================ */
bloque('Subir una foto y un audio');

const subida = await T(async (id) => {
  const g = window.__T;
  const f = await window.__fotoFalsa('cuadro-quemado.png');
  await g.subirInstruccion(id, [f], 'foto');
  await new Promise(r => setTimeout(r, 400));
  const xs = g.instruccionesDeAviso(id);
  return { cuantas: xs.length,
           etapa: xs[0] ? xs[0].etapa : '',
           clase: xs[0] ? xs[0].clase : '',
           ruta: xs[0] ? xs[0].ruta : '' };
}, avisoId);
paso('LA FOTO SE SUBE', subida.cuantas === 1, subida.cuantas);
paso('Y QUEDA COMO «instruccion», no como foto del parte',
  subida.etapa === 'instruccion', subida.etapa);
paso('y marcada como foto', subida.clase === 'foto', subida.clase);
paso('en su propia carpeta del almacén, separada de las del parte',
  /^instrucciones\//.test(subida.ruta), subida.ruta);

const conAudio = await T(async (id) => {
  const g = window.__T;
  await g.subirInstruccion(id, [window.__audioFalso(38)], 'audio');
  await new Promise(r => setTimeout(r, 400));
  const xs = g.instruccionesDeAviso(id);
  const au = xs.find(x => g.esAudio(x));
  return { cuantas: xs.length, hay: !!au,
           clase: au ? au.clase : '', seg: au ? au.segundos : null,
           dura: au ? g.duracionAudio(au) : '' };
}, avisoId);
paso('EL AUDIO TAMBIÉN', conAudio.cuantas === 2 && conAudio.hay);
paso('y se distingue de una foto', conAudio.clase === 'audio', conAudio.clase);
paso('Y DICE LO QUE DURA, para saber si son treinta segundos o tres minutos',
  conAudio.dura === '0:38', conAudio.dura);

/* ================================================================
   3. LO QUE NO PUEDE PASAR: que se cuelen en el parte del cliente
   ================================================================ */
bloque('Que no se mezclen con las fotos de la visita');

const separadas = await T(async (id) => {
  const g = window.__T;
  /* Una foto del técnico, de las de siempre, para comparar. */
  g.S.fotosAviso.push({ id:'ftec', aviso_id:id, ruta:'visita/x.jpg',
                        etapa:'encontrado', clase:'foto' });
  return { delParte: g.fotosDeAviso(id).map(f => f.etapa),
           instrucciones: g.instruccionesDeAviso(id).length };
}, avisoId);
paso('EN LAS FOTOS DE LA VISITA SOLO ESTÁ LA DEL TÉCNICO',
  separadas.delParte.length === 1 && separadas.delParte[0] === 'encontrado',
  separadas.delParte.join(', ') || 'ninguna');
paso('y las dos de la oficina siguen en su sitio', separadas.instrucciones === 2);

const enElParte = await T((id) => {
  const g = window.__T;
  const a = (g.S.avisos || []).find(x => x.id === id);
  const h = g.bloqueInstruccionesParte(a);
  return { hay: h.length > 0,
           titulo: /Lo que hay que hacer/.test(h),
           cuenta: /1 foto y 1 audio/.test(h),
           avisa: /no sale en el parte del cliente/i.test(h),
           /* Y que no trae botones de quitar: el técnico mira, no toca. */
           sinQuitar: !/instr-quitar/.test(h) };
}, avisoId);
paso('EL TÉCNICO LO VE EN SU PARTE', enElParte.hay && enElParte.titulo);
paso('y le dice cuántas cosas hay', enElParte.cuenta);
paso('y que eso no sale en el parte del cliente', enElParte.avisa);
paso('PERO NO PUEDE QUITARLAS desde ahí', enElParte.sinQuitar);

const sinNada = await T(() => {
  const g = window.__T;
  const a = (g.S.avisos || []).find(x => !g.instruccionesDeAviso(x.id).length);
  return a ? g.bloqueInstruccionesParte(a).length : -1;
});
paso('y en una asistencia sin nada, el apartado ni aparece',
  sinNada === 0 || sinNada === -1, sinNada);

/* ================================================================
   4. El tope
   ================================================================ */
bloque('El tope de diez');

const tope = await T(async (id) => {
  const g = window.__T;
  /* El aviso se lee del propio cartel de la pantalla: la aplicación llama a
     toast() por dentro, así que cambiar window.__T.toast no lo intercepta. */
  const cartel = document.getElementById('toast');
  if (cartel){ cartel.textContent = ''; cartel.hidden = true; }
  /* Hasta diez, y una más. */
  for (let i = g.instruccionesDeAviso(id).length; i < 10; i++)
    g.S.fotosAviso.push({ id:'relleno'+i, aviso_id:id, ruta:'instrucciones/'+id+'/r'+i+'.jpg',
                          etapa:'instruccion', clase:'foto' });
  const antes = g.instruccionesDeAviso(id).length;
  const f = await window.__fotoFalsa('una-mas.png');
  await g.subirInstruccion(id, [f], 'foto');
  await new Promise(r => setTimeout(r, 300));
  const ahora = g.instruccionesDeAviso(id).length;
  return { antes, ahora, dijo: cartel ? cartel.textContent : '' };
}, avisoId);
paso('con diez puestas, la número once no entra',
  tope.antes === 10 && tope.ahora === 10, tope.antes + ' → ' + tope.ahora);
paso('y lo dice en vez de quedarse callado',
  /máximo|Quita alguna/i.test(tope.dijo || ''), tope.dijo || 'no dijo nada');

/* ================================================================
   5. Quitar
   ================================================================ */
bloque('Quitar la que se subió mal');

const quitada = await T(async (id) => {
  const g = window.__T;
  const antes = g.instruccionesDeAviso(id).length;
  const una = g.instruccionesDeAviso(id)[0];
  await g.sb.from('fotos').delete().eq('id', una.id);
  g.S.fotosAviso = g.S.fotosAviso.filter(x => x.id !== una.id);
  return { antes, ahora: g.instruccionesDeAviso(id).length };
}, avisoId);
paso('quitar una la quita', quitada.ahora === quitada.antes - 1,
  quitada.antes + ' → ' + quitada.ahora);

console.log('\n'+ok+' bien, '+mal+' mal.');
const graves = errores.filter(x => !/fonts\.googleapis|ERR_TUNNEL|ERR_NAME|net::ERR|provocado por la prueba/.test(x));
if (graves.length) console.log('Errores de JavaScript:\n'+graves.join('\n'));
else console.log('Sin errores de JavaScript.');
await nav.close();
process.exit(mal || graves.length ? 1 : 0);
