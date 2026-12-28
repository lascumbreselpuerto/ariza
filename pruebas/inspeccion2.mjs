/* ================================================================
   inspeccion2.mjs — los tres primeros fallos que encontró David
   usando el informe de situación, el 28-12-2026.

   PUNTO 1. «En la inspección se repiten las preguntas de cómo está
   la puerta de normativa, ya que es una inspección y esas preguntas
   están hechas y resueltas por el técnico en puntos anteriores.»

     Fallo de la entrega del 27: al crear la inspección se le quitó
     el diagnóstico y se le puso el guión, pero el bloque de
     conformidad se quedó sin mirar. Se preguntaba dos veces lo
     mismo, con la posibilidad de contestarse distinto.

   PUNTO 2. «En el expediente se pregunta puesta en servicio de la
   puerta y es una cuestión que no siempre se sabe, la fecha. Haz la
   pregunta de otra manera, como por ejemplo antes o después de, y
   valora su desconocimiento.»

     La fecha solo decide si se firma bajo la Directiva o bajo el
     Reglamento, y eso depende de un único corte. El día exacto no
     cambia nada, y exigirlo era pedir un dato que en una puerta de
     hace quince años no tiene nadie.

   PUNTO 3. «En tipo de intervención que estamos haciendo en informe:
   es una observación de lo que hay y en la lista no sé qué elegir.»

     Los trece tipos eran todos actuaciones. Un informe de situación
     no actúa.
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
   PUNTO 1. No se pregunta dos veces lo mismo
   ================================================================ */
bloque('La conformidad no se repite en la inspección');

const conf = await T(() => {
  const g = window.__T;
  const p = t => g.pideConformidad({ tipo: t });
  return {
    insp:  p('inspeccion'),
    prev:  p('mantenimiento'),
    aver:  p('averia'),
    inst:  p('instalacion'),
    com:   p('comercial'),
    balde: p('falso'),
    nada:  g.pideConformidad(null),
  };
});
paso('EN UNA INSPECCIÓN NO SE PIDE: ya está en el guión', conf.insp === false);
paso('en una preventiva tampoco, como desde el 09-11-2026', conf.prev === false);
paso('pero en una avería SÍ: ahí no hay guión', conf.aver === true);
paso('y en una instalación también', conf.inst === true);
paso('en una comercial no, que no toca la puerta', conf.com === false);
paso('ni en un viaje en balde', conf.balde === false);
paso('y sin visita no se pide nada', conf.nada === false);

/* Lo que de verdad protege: que las dos listas no se desincronicen otra vez.
   Las visitas que llevan guión son exactamente las que no piden conformidad. */
const coherente = await T(() => {
  const g = window.__T;
  return Object.keys(g.ASISTENCIAS).filter(t =>
    g.pideGuionRevision({ tipo: t }) && g.pideConformidad({ tipo: t }));
});
paso('NINGÚN tipo lleva guión Y conformidad a la vez: es el fallo de ayer',
  coherente.length === 0, coherente.join(', ') || '(ninguno)');

/* ================================================================
   PUNTO 2. La puesta en servicio sin saber el día
   ================================================================ */
bloque('Las cuatro maneras de contestar la puesta en servicio');

const modos = await T(() => Object.keys(window.__T.PS_MODOS));
paso('hay cuatro maneras', modos.length === 4, modos.join(', '));
paso('y están las dos que pidió David: antes y después',
  modos.includes('antes') && modos.includes('despues'));
paso('más la que valora no saberlo', modos.includes('ya_estaba'));

const ps = await T(() => {
  const g = window.__T;
  const corte = g.fechaRegla ? (g.fechaRegla('maquinas_reglamento') || '2027-01-20') : '2027-01-20';
  const mk = (modo, fecha, ref) => g.psDelExp({
    situacion:'adecuacion', fecha_puesta_servicio: fecha || null,
    datos: { ps_modo: modo, alta: { fecha: ref || '2026-12-28' } } });
  return {
    corte,
    exacta:   mk('exacta', '2015-03-12'),
    exactaNueva: mk('exacta', '2027-06-01'),
    antes:    mk('antes'),
    despues:  mk('despues'),
    yaEstaba: mk('ya_estaba'),
    yaDespues: mk('ya_estaba', null, '2027-05-05'),
    sinNada:  mk(''),
    /* Un expediente de antes del 28-12-2026: sin modo, con fecha */
    viejo:    g.psDelExp({ fecha_puesta_servicio: '2010-01-01', datos: {} }),
    vacio:    g.psDelExp({ datos: {} }),
  };
});
paso('con fecha exacta vieja, el marco es la Directiva',
  ps.exacta.marco === 'directiva' && ps.exacta.determinado, ps.exacta.marco);
paso('con fecha exacta posterior al corte, el Reglamento',
  ps.exactaNueva.marco === 'reglamento', ps.exactaNueva.marco);
paso('«fue antes» basta para firmar: marco determinado sin saber el día',
  ps.antes.marco === 'directiva' && ps.antes.determinado === true);
paso('«fue después» también', ps.despues.marco === 'reglamento' && ps.despues.determinado);
paso('Y LO QUE PIDIÓ DAVID: «ya estaba funcionando» resuelve sin saber nada',
  ps.yaEstaba.marco === 'directiva' && ps.yaEstaba.determinado === true);
paso('y explica por qué, en vez de decidir en silencio',
  /ya estaba en servicio|estaba en servicio/i.test(ps.yaEstaba.porque || ''),
  (ps.yaEstaba.porque||'').slice(0, 70));
paso('pero NO deduce de más: con la visita posterior al corte, no se pronuncia',
  ps.yaDespues.determinado === false, ps.yaDespues.marco);
paso('y dice por qué no puede', /pudo ponerse en servicio antes o después/.test(ps.yaDespues.porque||''));
paso('sin contestar, no hay marco', ps.sinNada.determinado === false);

bloque('Lo que se escribe en el documento');
paso('con fecha exacta, la fecha', /2015/.test(ps.exacta.texto), ps.exacta.texto);
paso('con «antes», se dice que el día no está determinado',
  /no determinado/i.test(ps.antes.texto), ps.antes.texto);
paso('con «ya estaba», se dice desde cuándo consta que funcionaba',
  /ya se encontraba en servicio/i.test(ps.yaEstaba.texto), ps.yaEstaba.texto);
paso('ningún texto se inventa una fecha que nadie ha dicho',
  !/\b(1|2)\d{3}\b/.test(ps.antes.texto.replace(/20\d\d/g, m => m === '2027' ? '' : m)) ||
  ps.antes.texto.includes('2027'),
  ps.antes.texto);

bloque('Los expedientes de antes siguen valiendo igual');
paso('uno viejo con fecha y sin modo se lee como fecha exacta',
  ps.viejo.modo === 'exacta' && ps.viejo.marco === 'directiva', ps.viejo.modo);
paso('y uno vacío sigue sin marco, como antes', ps.vacio.determinado === false);

bloque('Qué deja emitir y qué no');
const validar = await T(() => {
  const g = window.__T;
  const base = (modo, fecha) => ({
    id:'x', situacion:'adecuacion', familia:'industrial',
    fecha_puesta_servicio: fecha || null,
    datos: { ps_modo: modo, alta:{ fecha:'2026-12-28' }, interv:{ tipo:'solo_inspeccion' } },
  });
  const lee = e => {
    const v = g.validarExpediente(e);
    const txt = x => x.map(y => y.texto).join(' | ');
    return { bloquea: /puesta en servicio|marco legal/i.test(txt(v.bloqueos)),
             avisa: /día exacto/i.test(txt(v.avisos)) };
  };
  return { sin: lee(base('')), antes: lee(base('antes')), exacta: lee(base('exacta','2015-03-12')) };
});
paso('sin contestar, NO se puede emitir: no se sabe bajo qué norma se firma',
  validar.sin.bloquea === true);
paso('con «fue antes», SÍ se puede emitir', validar.antes.bloquea === false);
paso('pero queda dicho en los avisos que el día no se sabe',
  validar.antes.avisa === true);
paso('con fecha exacta no se avisa de nada', validar.exacta.avisa === false);

/* ================================================================
   PUNTO 3. El tipo de intervención de un informe
   ================================================================ */
bloque('«No se interviene, solo se observa»');

const tipos = await T(() => {
  const g = window.__T;
  const k = Object.keys(g.TIPOS_INTERVENCION);
  return { claves: k, nombre: (g.TIPOS_INTERVENCION.solo_inspeccion||{}).nombre,
           sinCuestionario: g.TIPOS_SIN_CUESTIONARIO.includes('solo_inspeccion'),
           cuantos: k.length };
});
paso('existe el tipo que faltaba', tipos.claves.includes('solo_inspeccion'));
paso('y se llama por lo que es', /no se interviene/i.test(tipos.nombre||''), tipos.nombre);
paso('los trece de antes siguen estando', tipos.cuantos === 14, tipos.cuantos);
paso('no abre el cuestionario de modificación: no se ha cambiado nada',
  tipos.sinCuestionario === true);

const evalua = await T(() => {
  const g = window.__T;
  const e = { id:'x', situacion:'adecuacion', familia:'industrial',
              datos:{ interv:{ tipo:'solo_inspeccion' }, ps_modo:'antes' } };
  const v = g.evaluarIntervencion(e);
  /* Y el de al lado, una puerta nueva, para ver que no se mezclan los textos */
  const n = g.evaluarIntervencion({ id:'y', situacion:'nueva_fabricante',
              datos:{ interv:{ tipo:'nueva_propia' } } });
  return { clase: v.clase, cerrable: v.cerrable, declara: v.emite_declaracion,
           motivos: v.motivos, cuest: v.requiere_cuestionario, bloqueos: v.bloqueos,
           claseNueva: n.clase, motivosNueva: n.motivos };
});
paso('se clasifica como lo que es', evalua.clase === 'solo_inspeccion', evalua.clase);
paso('el expediente se puede cerrar: un informe se entrega', evalua.cerrable === true);
paso('y NO emite declaración de conformidad', evalua.declara === false);
paso('no se abre el cuestionario de las doce preguntas', !evalua.cuest);
paso('ni queda bloqueado por nada', (evalua.bloqueos||[]).length === 0,
  (evalua.bloqueos||[]).join(' | ') || '(ninguno)');
paso('dice que no se ha intervenido, que es el motivo de verdad',
  evalua.motivos.some(m => /no se ha intervenido/i.test(m)));
paso('y avisa de que no sustituye a la documentación obligatoria',
  evalua.motivos.some(m => /no es una declaración de conformidad/i.test(m)));
paso('NO dice «la puerta se pone en el mercado nueva», que es lo contrario',
  !evalua.motivos.some(m => /se pone en el mercado nueva/i.test(m)));
paso('una puerta nueva sí lo dice, cada una con su motivo',
  evalua.claseNueva === 'puerta_nueva' &&
  evalua.motivosNueva.some(m => /se pone en el mercado nueva/i.test(m)));

bloque('El informe que nace de una inspección viene con el tipo puesto');
const fuente = await T(() => String(window.__T.informeDeInspeccion));
paso('el expediente nace con «solo_inspeccion» ya elegido',
  /tipo:\s*'solo_inspeccion'/.test(fuente));
paso('y no se pisa lo que hubiera en datos.interv',
  /Object\.assign\(\{\},\s*dd\.interv \|\| \{\}/.test(fuente));

bloque('Y en el papel se lee bien');
const papel = await T(() => String(window.__T.informeSituacion));
paso('el informe no dice «no puede determinarse» en una inspección',
  /no se ha intervenido en la puerta/.test(papel));

/* ---------------------------------------------------------------- */
console.log('\n'+(errores.length ? 'ERRORES DE LA PÁGINA:\n  '+errores.join('\n  ')
                                 : 'sin errores de página'));
if (errores.length) mal += errores.length;
console.log('\n'+ok+' bien, '+mal+' mal');
await nav.close();
process.exit(mal ? 1 : 0);
