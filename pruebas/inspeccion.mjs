/* ================================================================
   inspeccion.mjs — el informe de situación como producto que se vende.

   DAVID, 26-12-2026, punto 2 de su lista:

     «"El informe de situación" es un producto que debemos y podemos
      vender y ahora sale a través de la creación de documentación
      cuando es un producto diferente al de documentación completa
      para el cumplimiento de la normativa. Necesito un crear o
      realizar "informe de situación", con el cual vendemos una
      inspección de la o las puertas que el cliente solicite. Se
      pueden vender por separado o no cobrar al estar dentro de un
      servicio gratuito, pero es un tema que debe de comenzar siendo
      independiente y debe de poderse utilizar para futuras
      documentaciones de esa misma puerta.»

   El documento ya existía y estaba bien hecho. Lo que no existía era
   la manera de venderlo: vivía dentro de un expediente de
   documentación, no se agendaba, no contaba horas y no se cobraba.

   Lo que fija:
     1. Que la inspección es un tipo de visita más.
     2. Que lleva el guion de revisión, como la preventiva.
     3. Que NO pide diagnóstico aparte: el guion ya lo lleva.
     4. Que admite varias puertas y lo dice en sus propias palabras,
        avisando de que se cobra por puerta.
     5. Que NO reprograma el mantenimiento de nadie: una inspección
        vendida no es la revisión del contrato.
     6. Que del parte cerrado sale el informe, uno por puerta.
     7. Que el informe nace con lo que escribió el técnico y con las
        comprobaciones SIN marcar, que es lo honesto.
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

/* ================================================================
   1. Es un tipo de visita
   ================================================================ */
bloque('La inspección existe como tipo de visita');

const tipos = await T(() => Object.keys(window.__T.ASISTENCIAS));
paso('«inspeccion» está en la lista de tipos', tipos.includes('inspeccion'));

const nombre = await T(() => window.__T.ASISTENCIAS.inspeccion);
paso('y se llama por su nombre comercial, el del producto',
  /informe de situaci/i.test(nombre || ''), nombre);

paso('los tipos de antes siguen todos ahí',
  ['averia','mantenimiento','comercial','instalacion','puesta_servicio',
   'normativa','garantia','falso','urgencia'].every(t => tipos.includes(t)),
  tipos.length + ' tipos');

/* ================================================================
   2. Lleva el guion, como la preventiva
   ================================================================ */
bloque('El guion de revisión');

const guion = await T(() => {
  const g = window.__T;
  return {
    insp:  g.pideGuionRevision({ tipo:'inspeccion' }),
    prev:  g.pideGuionRevision({ tipo:'mantenimiento' }),
    aver:  g.pideGuionRevision({ tipo:'averia' }),
    com:   g.pideGuionRevision({ tipo:'comercial' }),
    nada:  g.pideGuionRevision(null),
  };
});
paso('la inspección lleva guion', guion.insp === true);
paso('la preventiva lo sigue llevando', guion.prev === true);
paso('una avería NO lo lleva', guion.aver === false);
paso('una comercial tampoco', guion.com === false);
paso('y sin visita no hay guion que pintar', guion.nada === false);

/* ================================================================
   3. No se pregunta dos veces lo mismo
   ================================================================ */
bloque('El diagnóstico no se pide aparte');

const diag = await T(() => {
  const g = window.__T;
  return {
    insp: g.pideDiagnostico({ tipo:'inspeccion' }),
    prev: g.pideDiagnostico({ tipo:'mantenimiento' }),
    aver: g.pideDiagnostico({ tipo:'averia' }),
  };
});
paso('en una inspección no se pide: el guion ya lo lleva por puerta',
  diag.insp === false);
paso('en una preventiva tampoco, como desde el 06-11-2026', diag.prev === false);
paso('pero en una avería se sigue pidiendo', diag.aver === true);

/* ================================================================
   4. Varias puertas, y se dice lo que se cobra
   ================================================================ */
bloque('Varias puertas en la misma inspección');

const varias = await T(() => {
  const g = window.__T;
  return {
    admite: g.pideVariasPuertas('inspeccion'),
    titulo: g.tituloPuertasAviso('inspeccion'),
    pista:  g.pistaPuertasAviso('inspeccion'),
    tituloPrev: g.tituloPuertasAviso('mantenimiento'),
    pistaPrev:  g.pistaPuertasAviso('mantenimiento'),
  };
});
paso('se pueden marcar varias puertas', varias.admite === true);
paso('el título habla de inspeccionar, no de revisar ni de tocar',
  /inspeccionan/i.test(varias.titulo), varias.titulo);
paso('LA PISTA AVISA DE QUE SE COBRA POR PUERTA: esa lista es la factura',
  /cobra por puerta/i.test(varias.pista));
paso('y dice qué sale de cada una', /informe de situaci/i.test(varias.pista));
paso('la preventiva conserva sus propios textos',
  /se revisan/i.test(varias.tituloPrev) && /revisi/i.test(varias.pistaPrev),
  varias.tituloPrev);

/* ================================================================
   5. No toca el calendario de mantenimiento
   ================================================================
   Esto es lo que separa una inspección vendida de una preventiva: la
   preventiva es del contrato y deja apuntada la siguiente revisión;
   la inspección se vende suelta y no puede mover la fecha de nadie,
   porque entonces un cliente que paga una inspección se encontraría
   con que su mantenimiento ha saltado un trimestre.

   Quien reprograma es el servidor, en tras_cerrar_preventiva, y ahí
   se comprueba de verdad: en sql/inspeccion-pruebas.sql. Aquí solo
   se fija que la pantalla no haga su propia reprogramación por su
   cuenta, que es por donde se colaría. */
bloque('Una inspección NO reprograma el mantenimiento');

const calendario = await T(() => {
  const g = window.__T;
  const src = String(g.guardarCierre);
  /* La pantalla escribe las fechas además del servidor, a propósito y desde
     antes de esto. Lo que importa es DE QUÉ depende: del tipo, no del guion. */
  const i = src.search(/ultima_revision\s*=/);
  const antes = i < 0 ? '' : src.slice(Math.max(0, i - 260), i);
  return {
    escribe: i >= 0,
    porTipo: /tipo === 'mantenimiento'/.test(antes),
    porGuion: /pideGuionRevision/.test(src),
  };
});
paso('la pantalla sigue apuntando la revisión al cerrar, como antes',
  calendario.escribe === true);
paso('PERO solo cuando la visita es «mantenimiento», no cuando lleva guion',
  calendario.porTipo === true);
paso('y en todo el cierre no se decide nada por «lleva guion»',
  calendario.porGuion === false);

/* ================================================================
   6. Del parte cerrado sale el informe
   ================================================================ */
bloque('El botón que lleva al informe');

const botones = await T(() => {
  const g = window.__T;
  const cli = g.S.clientes[0];
  const p1 = g.S.puertas.find(x => x.codigo) || g.S.puertas[0];
  const p2 = g.S.puertas.filter(x => x !== p1)[0];
  if (!cli || !p1) return { sin:'faltan datos de siembra' };
  /* Una inspección de dos puertas, cerrada */
  const a = { id:'insp-1', tipo:'inspeccion', cliente_id:cli.id, puerta_id:p1.id,
              cerrado:new Date().toISOString(), horas:2, num_tecnicos:1 };
  g.S.avisos.push(a);
  g.S.avisoPuertas = g.S.avisoPuertas || [];
  if (p2) g.S.avisoPuertas.push({ aviso_id:'insp-1', puerta_id:p2.id, orden:2 });
  const n = g.nPuertasDeAviso('insp-1');
  /* Y una avería igual de cerrada, para ver que el botón no sale ahí */
  const b = { id:'aver-1', tipo:'averia', cliente_id:cli.id, puerta_id:p1.id,
              cerrado:new Date().toISOString() };
  g.S.avisos.push(b);
  /* Y una inspección todavía abierta */
  const c = { id:'insp-2', tipo:'inspeccion', cliente_id:cli.id, puerta_id:p1.id };
  g.S.avisos.push(c);
  return { n, hayFuncion: typeof g.informeDeInspeccion === 'function',
           p1: p1.id, p2: p2 ? p2.id : null, cod1: p1.codigo };
});
paso('la inspección de prueba tiene dos puertas', botones.n === 2, botones.n);
paso('la función que crea el informe existe', botones.hayFuncion === true);

/* Se mira la tarjeta de la asistencia, que es donde lo ve David. Se pide la
   tarjeta directamente en vez de pasar por el filtro de la lista: lo que se
   prueba es el botón, no qué asistencias enseña la pantalla hoy. */
const enPantalla = await T(() => {
  const g = window.__T;
  const leer = id => {
    const a = g.S.avisos.find(x => x.id === id);
    const h = g.tarjetaAviso(a);
    const caja = document.createElement('div');
    caja.innerHTML = h;
    return [...caja.querySelectorAll('[data-act="insp-informe"]')]
      .map(b => ({ ref: b.dataset.id + '/' + b.dataset.p, txt: b.textContent.trim() }));
  };
  return { insp: leer('insp-1'), aver: leer('aver-1'), abierta: leer('insp-2') };
});
paso('salen DOS botones en la inspección cerrada: uno por puerta',
  enPantalla.insp.length === 2,
  enPantalla.insp.length + ' → ' + enPantalla.insp.map(x => x.txt).join(' | '));
paso('los dos apuntan a esa inspección y cada uno a su puerta',
  enPantalla.insp.length === 2 &&
  enPantalla.insp.every(x => x.ref.startsWith('insp-1/')) &&
  new Set(enPantalla.insp.map(x => x.ref)).size === 2,
  enPantalla.insp.map(x => x.ref).join(' , '));
paso('con varias puertas, cada botón dice de cuál es',
  enPantalla.insp.every(x => /:/.test(x.txt)),
  enPantalla.insp.map(x => x.txt).join(' | '));
paso('NO sale en una avería cerrada: el informe es de la inspección',
  enPantalla.aver.length === 0, enPantalla.aver.length);
paso('NI en una inspección todavía abierta: primero se termina de mirar',
  enPantalla.abierta.length === 0, enPantalla.abierta.length);

/* ================================================================
   7. Un técnico no emite informes
   ================================================================ */
bloque('Quién ve ese botón');

const porRol = await T(() => {
  const g = window.__T;
  const antes = g.S.perfil ? g.S.perfil.rol : null;
  if (g.S.perfil) g.S.perfil.rol = 'tecnico';
  const a = g.S.avisos.find(x => x.id === 'insp-1');
  const caja = document.createElement('div');
  caja.innerHTML = g.tarjetaAviso(a);
  const n = caja.querySelectorAll('[data-act="insp-informe"]').length;
  const gest = g.esGestion();
  if (g.S.perfil) g.S.perfil.rol = antes;
  return { n, gest, antes };
});
paso('con rol de técnico, esGestion() dice que no', porRol.gest === false);
paso('y el botón de emitir el informe no sale', porRol.n === 0, porRol.n);

/* ================================================================
   8. El expediente nace con lo del técnico y sin marcar lo que no vio
   ================================================================
   Las dos listas (el guion del parte y las comprobaciones del
   expediente) son distintas y no se emparejan: traducirlas sería
   inventar correspondencias y el informe acabaría afirmando algo que
   en realidad se dedujo. Lo que se vuelca es lo que el técnico
   ESCRIBIÓ, y las comprobaciones se quedan sin marcar, que es lo que
   son. Esta prueba fija justo eso, porque es tentador «rellenarlas». */
bloque('Qué se vuelca y qué se queda sin marcar');

const fuente = await T(() => String(window.__T.informeDeInspeccion));
paso('el informe nace enlazado a la visita: p_aviso va puesto',
  /p_aviso\s*:\s*avisoId/.test(fuente));
paso('se abre siempre como ADECUACIÓN: la puerta ya está puesta',
  /p_situacion\s*:\s*'adecuacion'/.test(fuente));
paso('las anotaciones se leen del SERVIDOR, no de la pantalla',
  /from\('revisiones'\)/.test(fuente));
paso('se vuelcan las deficiencias y las recomendaciones del técnico',
  /deficiencias\s*:/.test(fuente) && /recomendaciones\s*:/.test(fuente));
paso('y los puntos medidos, con su valor, su unidad y su referencia',
  /u\s*:\s*x\.u/.test(fuente) && /n\s*:\s*x\.n/.test(fuente));
paso('NO se tocan las comprobaciones del expediente: nada escribe en «cumple»',
  !/\.cumple\s*=/.test(fuente) && !/cumple\[/.test(fuente));
paso('y se avisa en pantalla de que están sin marcar',
  /sin marcar/i.test(fuente));
paso('no se abren dos informes de la misma inspección',
  /situacion === 'adecuacion'/.test(fuente) && /Ya había un informe/.test(fuente));

/* ================================================================
   9. El informe pinta lo del técnico aparte
   ================================================================ */
bloque('Cómo sale en el papel');

const papel = await T(() => String(window.__T.informeSituacion));
paso('el informe tiene su propio apartado para lo del técnico',
  /Observaciones del técnico en la inspección/.test(papel));
paso('solo sale si el expediente vino de una inspección',
  /if \(d\.inspeccion\)/.test(papel));
paso('dice que se reproduce sin interpretar',
  /sin interpretar/.test(papel));
paso('y deja claro de quién son las deficiencias de más abajo',
  /asume el firmante/.test(papel));
paso('los valores medidos salen con su unidad',
  /x\.u \? ' ' \+ x\.u/.test(papel));
paso('y el apartado de «Deficiencias detectadas» sigue existiendo aparte',
  /sec\('Deficiencias detectadas'\)/.test(papel));

/* ================================================================
   10. El precio por puerta en Tarifas
   ================================================================ */
bloque('La tarifa');

await T(() => window.__T.dlgTarifas());
await pag.waitForTimeout(600);
const tarifa = await T(() => {
  const i = document.getElementById('t-insp');
  if (!i) return { sin:true };
  const campo = i.closest('.campo');
  const eti = campo ? campo.querySelector('label') : null;
  const pista = campo ? campo.querySelector('.pista') : null;
  return { eti: eti ? eti.textContent.trim() : '',
           pista: pista ? pista.textContent.trim() : '' };
});
paso('hay un campo para el precio por puerta inspeccionada', !tarifa.sin,
  tarifa.sin ? '(no está)' : tarifa.eti);
if (!tarifa.sin){
  paso('dice que es por puerta', /por puerta/i.test(tarifa.eti), tarifa.eti);
  paso('y avisa de que ya incluye la mano de obra',
    /incluye la mano de obra/i.test(tarifa.pista));
  paso('y de que sin precio la inspección sale a cero',
    /cero|0/i.test(tarifa.pista));
}

/* ================================================================
   11. El tipo nuevo tiene que LLEGAR al desplegable
   ================================================================
   La lección cara del 27-12-2026. Se añadió el tipo, se publicó la
   aplicación, se ejecutó el SQL, se comprobó que la base lo admitía,
   y en el desplegable seguían saliendo los seis de siempre: una
   lista guardada en ajustes tapaba la de fábrica entera y el tipo
   nuevo no aparecía por ningún lado. Todo en verde y el producto sin
   poder venderse.

   Esto es lo que lo habría cazado. */
bloque('Que el tipo llegue de verdad al desplegable');

const tapado = await T(() => {
  const g = window.__T;
  const antes = g.S.ajustes.tipos_asistencia;
  /* La situación real de Ariza: una lista guardada de antes del tipo nuevo */
  g.S.ajustes.tipos_asistencia = ['averia','mantenimiento','comercial','instalacion',
                                  'puesta_servicio','normativa','garantia','falso','urgencia'];
  const faltan = g.tiposDeFabricaQueFaltan();
  const aviso  = g.avisoTiposQueFaltan();
  const panel  = g.panelTiposPropios();
  /* Y sin lista guardada no hay nada que avisar */
  g.S.ajustes.tipos_asistencia = undefined;
  const sinLista = g.tiposDeFabricaQueFaltan().length;
  const avisoSin = g.avisoTiposQueFaltan();
  /* Ni cuando la lista ya está completa */
  g.S.ajustes.tipos_asistencia = Object.keys(g.ASISTENCIAS);
  const completa = g.tiposDeFabricaQueFaltan().length;
  g.S.ajustes.tipos_asistencia = antes;
  return { faltan, aviso, panel, sinLista, avisoSin, completa };
});
paso('con una lista guardada vieja, se detecta que falta «inspeccion»',
  tapado.faltan.includes('inspeccion'), tapado.faltan.join(', ') || '(ninguno)');
paso('y se avisa con su nombre de verdad, no con la clave',
  /Inspección \(informe de situación\)/.test(tapado.aviso));
paso('diciendo lo que importa: que no sale en el desplegable aunque exista',
  /no salen en el desplegable/.test(tapado.aviso));
paso('con un botón para añadirlos', /data-act="tipos-fabrica-faltan"/.test(tapado.aviso));
paso('que avisa de que no toca el orden ni los nombres de casa',
  /No se toca el orden/.test(tapado.aviso));
paso('el aviso sale en la pantalla de los tipos, que es donde se mira',
  /data-act="tipos-fabrica-faltan"/.test(tapado.panel));
paso('SIN lista guardada no se avisa de nada: manda la de fábrica',
  tapado.sinLista === 0 && tapado.avisoSin === '');
paso('y con la lista completa tampoco', tapado.completa === 0);

/* ---------------------------------------------------------------- */
console.log('\n'+(errores.length ? 'ERRORES DE LA PÁGINA:\n  '+errores.join('\n  ')
                                 : 'sin errores de página'));
if (errores.length) mal += errores.length;
console.log('\n'+ok+' bien, '+mal+' mal');
await nav.close();
process.exit(mal ? 1 : 0);
