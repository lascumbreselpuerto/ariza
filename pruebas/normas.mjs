/* ================================================================
   normas.mjs — Lo que la aplicación afirma sobre las normas
                                                     13-11-2026

   DE DÓNDE SALE
   David compró el extracto oficial de la UNE-EN 12453:2018+A1 y me
   lo pasó. Al contrastarlo apareció esto: el libro de mantenimiento
   que recibe el cliente afirmaba que la 12453 «recoge lo que antes
   estaba en la UNE-EN 12635, hoy anulada». El extracto oficial dice
   solo que «anula y sustituye a la Norma UNE-EN 12453:2018». De la
   12635 no dice nada. Venía de una ficha de catálogo, no de la norma.

   POR QUÉ ESTA SUITE EXISTE
   Porque ese fallo no lo caza ningún banco de pruebas que mire si la
   aplicación funciona: funcionaba perfectamente, imprimiendo una
   afirmación que nadie había verificado. Y va en un papel que se
   queda el cliente.

   Así que aquí se vigila otra cosa: QUÉ AFIRMA LA APLICACIÓN SOBRE
   LAS NORMAS, y si cada afirmación tiene detrás algo comprobado.

   LA REGLA DE FONDO
   De una norma que no se tiene se puede decir su título, su fecha y
   su estado, porque eso está en el catálogo público. Lo que NO se
   puede es afirmar su CONTENIDO. Y lo que se interpreta se dice que
   se interpreta.
   ================================================================ */
import { chromium } from 'playwright';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
const AQUI = dirname(fileURLToPath(import.meta.url));
const URL_APP = process.env.ARIZA_URL || 'http://127.0.0.1:8899/index.html';
let ajustes = {};
try { ajustes = JSON.parse(readFileSync(join(AQUI, 'ajustes.json'), 'utf8')); } catch(_){}

const nav = await chromium.launch({ args: ['--lang=es-ES'] });
const ctx = await nav.newContext({ viewport:{width:1320,height:2200},
  locale:'es-ES', timezoneId:'Europe/Madrid' });
await ctx.addInitScript(a => { window.__AJUSTES = a; }, ajustes);
await ctx.addInitScript(() => {
  window.__PARCHE = db => {
    /* Un expediente, para poder mirar el libro de mantenimiento DE VERDAD y no
       solo el código que lo escribe. Es la diferencia entre comprobar lo que
       se imprime y comprobar lo que uno cree que se imprime. */
    const pu = db.puertas[0];
    db.expedientes.push({
      id:'exp-n1', puerta_id: pu.id, cliente_id: pu.cliente_id,
      familia:'industrial', situacion:'adecuacion', estado:'situacion',
      datos:{ puerta:{ tipo:'Corredera autoportante' } },
      creado:new Date().toISOString(),
    });
  };
});
const errores = [];
const esLaLetraDeGoogle = t => /fonts\.(googleapis|gstatic)\.com/.test(t) ||
  /Failed to load resource/.test(t);
const pag = await ctx.newPage();
pag.on('console', m => { if (m.type() === 'error' && !esLaLetraDeGoogle(m.text())) errores.push(m.text()); });
pag.on('pageerror', e => errores.push(String(e)));
await pag.goto(URL_APP);
await pag.waitForFunction(() => window.__T && window.__T.S && window.__T.S.perfil, null, { timeout: 30000 });
const T = (f, arg) => arg === undefined ? pag.evaluate(f) : pag.evaluate(f, arg);

let ok = 0, mal = 0;
const paso = (t, bien, detalle) => {
  if (bien){ ok++; console.log('  OK  '+t+(detalle!==undefined?' → '+detalle:'')); }
  else { mal++; console.log(' FALLA '+t+(detalle!==undefined?' → '+detalle:'')); }
};
const bloque = t => console.log('\n· '+t);

/* El texto del programa SIN los comentarios. Hace falta quitarlos: esta misma
   entrega dejó escrito en un comentario POR QUÉ se retiró la frase de la 12635,
   y ese comentario hacía saltar la prueba. Un comentario que explica un error
   corregido no es el error. (13-11-2026) */
const FUENTE = (await T(() => document.documentElement.outerHTML))
  .replace(/\/\*[\s\S]*?\*\//g, ' ');

/* ================================================================
   1. Lo de la 12635, que es de donde salió todo
   ================================================================ */
bloque('1. No se afirma lo que la norma no dice');

paso('no se afirma que la 12453 recogiera lo de la UNE-EN 12635',
  !/12453[^<]{0,160}12635|12635[^<]{0,80}anulada/i.test(FUENTE));

/* Y el libro de mantenimiento sigue diciendo con qué norma se hizo */
const libro = await T(async () => {
  const g = window.__T;
  const e = (g.S.expedientes || [])[0];
  if (!e) return { sinExpediente:true };
  let h = '';
  const abrir = window.open;
  window.open = () => ({ document:{ write: t => { h += t; }, close(){} } });
  try { g.libroMantenimiento(e.id, true); } catch(err){ h += ' ERROR:'+err.message; }
  window.open = abrir;
  return { h, cita: /UNE-EN 12453:2018\+A1:2022/.test(h), de12635: /12635/.test(h) };
});
if (libro.sinExpediente) paso('el simulador no trae expediente: no se mira el libro', true, 'saltado');
else {
  paso('el libro de mantenimiento sigue citando la norma que aplica', libro.cita === true);
  paso('y ya no nombra la 12635',                                    libro.de12635 === false);
}

/* ================================================================
   2. La matriz sigue diciendo lo que es
   ================================================================ */
bloque('2. La matriz no se vende como norma');

const matriz = await T(() => {
  const g = window.__T;
  return {
    /* El origen tiene que seguir constando. Si alguien lo quita, esto salta. */
    diceQueEsInterpretacion: /interpretación/i.test(document.documentElement.outerHTML),
    validada: !!(g.FUERZA_12453 && g.FUERZA_12453.validado),
    fuenteFuerzas: g.FUERZA_12453 ? g.FUERZA_12453.fuente : '',
    apartados: g.FUERZA_12453 ? g.FUERZA_12453.apartados : '',
    noAplicaA: (g.MATRIZ_NO_APLICA_A || []).slice(),
  };
});
paso('la matriz sigue diciendo que es una interpretación', matriz.diceQueEsInterpretacion === true);
paso('las fuerzas, en cambio, constan como validadas', matriz.validada === true);
paso('y con el apartado del que salen', /anexo A\.2/.test(matriz.apartados), matriz.apartados.slice(0,46)+'…');
paso('y con quién las leyó', /ejemplar de la norma/.test(matriz.fuenteFuerzas));
paso('las peatonales siguen fuera de esta matriz',
  matriz.noAplicaA.indexOf('peatonal') >= 0);

/* ================================================================
   3. El campo de aplicación, en palabras de la norma
   ================================================================ */
bloque('3. El campo de aplicación está escrito como lo escribe la norma');

const ambito = await T(() => {
  const a = window.__T.AMBITO_12453 || {};
  return {
    hay: !!a.cubre,
    peatonales: (a.excluye||[]).some(x => /peatones/i.test(x)),
    barrerasVias: (a.excluye||[]).some(x => /vías de automoción/i.test(x)),
    zonasAccesibles: /zonas accesibles para las personas/i.test(a.cubre || ''),
    anteriores: /no es aplicable a la maquinaria fabricada antes/i.test(a.anteriores || ''),
    fuente: a.fuente || '',
  };
});
paso('está recogido el campo de aplicación',            ambito.hay === true);
paso('con la exclusión de las peatonales',              ambito.peatonales === true);
paso('y la de las barreras de vías de automoción',      ambito.barrerasVias === true);
paso('y lo de las zonas accesibles a personas',         ambito.zonasAccesibles === true);
paso('y la maquinaria anterior a la publicación',       ambito.anteriores === true);
paso('diciendo de dónde sale',                          /extracto oficial/i.test(ambito.fuente));

/* Y donde más falta hace: al adecuar una puerta vieja */
const adec = await T(() => window.__T.EXP_SIT_AYUDA.adecuacion || '');
paso('el aviso de la maquinaria anterior sale en la adecuación',
  /fabricada antes de su fecha de publicación/i.test(adec));

/* ================================================================
   4. Las citas, con su apartado
   ================================================================ */
bloque('4. Se cita el apartado, no la norma a secas');

const citas = await T(() => {
  const g = window.__T;
  const r = {};
  ['industrial','barrera','cortafuegos'].forEach(f => {
    const fila = (g.EXP_NORMAS[f]||[]).find(x => /12453/.test(x[0]));
    r[f] = fila ? /5\.1\.3/.test(fila[1]) : null;
  });
  /* La 12978: hay que avisar de que la 12453 remite a otra edición */
  const n78 = (g.EXP_NORMAS.industrial||[]).find(x => /12978/.test(x[0]));
  r.avisa12978 = n78 ? /edición citada/i.test(n78[1]) : false;
  /* Y las peatonales NO deben citar la 12453: están fuera de su ámbito */
  r.peatonalSin12453 = !(g.EXP_NORMAS.peatonal||[]).some(x => /12453/.test(x[0]));
  return r;
});
paso('en industrial se cita el apartado 5.1.3',   citas.industrial === true);
paso('en barrera también',                        citas.barrera === true);
paso('en cortafuegos también',                    citas.cortafuegos === true);
paso('se avisa de la edición que exige la 12978', citas.avisa12978 === true);
paso('LAS PEATONALES NO CITAN LA 12453, que las excluye', citas.peatonalSin12453 === true);

/* ================================================================
   5. Lo que NO se ha verificado no se afirma
   ================================================================
   Dos datos venían de una síntesis de terceros y se quedaron fuera a
   propósito: el nivel de prestaciones del sistema de mando (PL c y
   categoría 2) y los 2,5 m de altura de los puntos peligrosos. Si
   algún día alguien los mete sin tener la norma delante, esto salta.
   ================================================================ */
bloque('5. Lo no verificado sigue fuera');

paso('no se afirma un nivel PL concreto',
  !/\bPL ?c\b|nivel de prestaciones [a-e]\b/i.test(FUENTE));
paso('no se afirma la altura de 2,5 m como criterio de la 12453',
  !/2,5 ?m[^<]{0,80}(12453|puntos peligrosos)/i.test(FUENTE));

/* ================================================================
   Las peatonales se miden con la 16005, no con la 12453
   ================================================================ */
/* David trajo sus ejemplares de las dos normas el 03-12-2026 y al cotejarlos
   salió esto: el guión de «Peatonal automática» pedía la fuerza dinámica, su
   duración y la residual citando la UNE-EN 12453. Y la 12453 dice en su propio
   campo de aplicación que no cubre las puertas de movimiento horizontal
   previstas principalmente para peatones.

   No es un cambio de etiqueta: los números no coinciden.

     · la 12453 parte la holgura en dos tramos y la 16005 en tres;
     · la 16005 tiene un valor intermedio de 700 N que la 12453 no tiene;
     · y la residual a la que hay que bajar es de 25 N en la 12453 y de 80 N en
       la 16005.

   Con la tabla cambiada, una puerta conforme puede salir «no apta» y una que no
   lo es puede salir «apta». Por eso esto se vigila aquí. */
bloque('Las peatonales van por la UNE-EN 16005');

const peat = await T(() => {
  const g = window.__T;
  const F = g.FUERZA_16005 || {};
  const guion = (g.GUIONES_FABRICA || {})['Peatonal automática'] || [];
  const norma = t => (guion.find(x => x.t === t) || {}).n || '';
  const conNorma = n => guion.filter(x => (x.n || '').indexOf(n) >= 0).map(x => x.t);
  return {
    hayTabla: !!F.dinamica,
    tramos: (F.dinamica && F.dinamica.corredera) || [],
    residual: F.residual_n, trasTd: F.tras_td_n, td: F.td_s, tt: F.tt_s,
    texto: g.textoLimite16005 ? g.textoLimite16005('corredera') : '',
    tipoCorredera: g.tipo16005 ? g.tipo16005('peatonal') : null,
    normaFuerza: norma('Fuerza dinámica máxima medida'),
    normaDuracion: norma('Duración de la fuerza dinámica'),
    con12453: conNorma('12453'),
  };
});
paso('la aplicación tiene la tabla de fuerzas de la 16005', peat.hayTabla);
paso('con sus TRES tramos de holgura, no dos', peat.tramos.length === 3, peat.tramos.length);
paso('y con el valor intermedio de 700 N, que la 12453 no tiene',
  peat.tramos.some(x => x.n === 700), JSON.stringify(peat.tramos));
paso('la residual de peatonal son 80 N, no los 25 N de la 12453',
  peat.residual === 80, peat.residual);
paso('y lo demás coincide: 150 N tras la fase dinámica, 0,75 s y 5 s',
  peat.trasTd === 150 && peat.td === 0.75 && peat.tt === 5);
paso('una peatonal sin más datos se trata como corredera, que es lo común',
  peat.tipoCorredera === 'corredera', peat.tipoCorredera);
paso('el límite se lee con sus tres tramos',
  /400/.test(peat.texto) && /700/.test(peat.texto) && /1400|1\.400/.test(peat.texto),
  peat.texto);

/* Y el guión de peatonal, que es lo que lleva el técnico a la obra */
paso('el guión de peatonal mide la fuerza citando la 16005',
  /16005/.test(peat.normaFuerza), peat.normaFuerza);
paso('y su duración también', /16005/.test(peat.normaDuracion), peat.normaDuracion);
paso('en el guión de peatonal ya no queda ninguna comprobación colgada de la 12453',
  peat.con12453.length === 0, peat.con12453.join(' · '));

/* Lo que la norma NO dice. Se lo atribuíamos y no está: lo busqué en el
   ejemplar y la 16005 no fija ningún tiempo de mantenimiento en abierto. */
const sinNorma = await T(() => {
  const g = window.__T;
  const campos = (g.LIM_OBRA_CAMPOS || []).map(x => x[0]);
  const ayuda = g.ayudaDePunto
    ? g.ayudaDePunto({ t:'Tiempo de mantenimiento en abierto' }, 'peatonal') : null;
  return { campos, pideLimite: !!(ayuda && ayuda.pideLimite),
           como: (ayuda && ayuda.como) || '' };
});
paso('ya no hay campo de tiempo de mantenimiento en abierto',
  sinNorma.campos.indexOf('abierto_peatonal_s') < 0, sinNorma.campos.join(','));
paso('y donde se mide se dice que la norma no lo exige',
  /no fija ning[úu]n tiempo/i.test(sinNorma.como), sinNorma.como.slice(-60));
paso('tampoco queda el campo de fuerza peatonal a mano: sale de la tabla',
  sinNorma.campos.indexOf('fuerza_peatonal_n') < 0);

/* Y lo que de verdad lee el técnico en la obra: el límite que le sale al lado
   de la comprobación de la fuerza. Es el sitio donde el número equivocado
   habría hecho daño. */
const enObra = await T(() => {
  const g = window.__T;
  const a = g.ayudaDePunto ? g.ayudaDePunto({ t:'Fuerza dinámica en la hoja' }, 'peatonal') : null;
  return { valor: (a && a.limite && a.limite.valor) || '',
           fuente: (a && a.limite && a.limite.fuente) || '',
           validado: !!(a && a.limite && a.limite.validado) };
});
paso('al medir la fuerza de una peatonal, el límite que sale es el de la 16005',
  /700/.test(enObra.valor), enObra.valor.slice(0, 70));
paso('y dice de qué norma y de qué apartado sale',
  /16005/.test(enObra.fuente) && /5\.8\.10/.test(enObra.fuente), enObra.fuente);
paso('y va marcado como verificado contra el ejemplar', enObra.validado);

/* ================================================================
   Evacuación y baja energía, de la UNE-EN 16005
   ================================================================ */
/* Segunda tanda del 03-12-2026, con el ejemplar delante. Lo que se vigila no es
   que los números estén escritos, sino que lleguen al sitio donde el técnico
   los necesita: al lado de la comprobación, con su método y con el apartado.

   Lo de evacuación no es una comprobación más: si una puerta de un recorrido de
   evacuación no abre, lo que está en juego no es una lesión. */
bloque('Evacuación y baja energía');

const evac = await T(() => {
  const g = window.__T;
  const lim = t => {
    const a = g.ayudaDePunto ? g.ayudaDePunto({ t }, 'peatonal') : null;
    return { valor: (a && a.limite && a.limite.valor) || '',
             fuente: (a && a.limite && a.limite.fuente) || '',
             como: (a && a.como) || '' };
  };
  const guion = (g.GUIONES_FABRICA || {})['Peatonal automática'] || [];
  return {
    antipanico: lim('Fuerza para activar el antipánico'),
    abre: lim('Tiempo de apertura en sentido de evacuación'),
    corte: lim('Tiempo de apertura con la corriente cortada'),
    suelo: lim('Ranuras de guía en el suelo y altura del umbral'),
    reposo: lim('Baja energía: fuerza con la puerta en reposo'),
    manualBe: lim('Baja energía: fuerza de apertura manual con el motor parado'),
    manual: lim('Fuerza de accionamiento manual de la hoja'),
    enGuion: ['Fuerza para activar el antipánico',
              'Tiempo de apertura en sentido de evacuación',
              'Tiempo de apertura con la corriente cortada',
              'Pictograma antipánico colocado y visible',
              'Baja energía: fuerza con la puerta en reposo']
             .filter(t => guion.some(x => x.t === t)),
  };
});
paso('las comprobaciones de evacuación y baja energía están en el guión',
  evac.enGuion.length === 5, evac.enGuion.length + ' de 5');
paso('el antipánico tiene su límite y su forma de medirlo',
  /220/.test(evac.antipanico.valor) && /1\.000 mm/.test(evac.antipanico.valor),
  evac.antipanico.valor.slice(0, 70));
paso('y también el caso de la hoja con cierrapuertas',
  /150/.test(evac.antipanico.valor));
paso('el tiempo de apertura dice el porcentaje, el tiempo y la excepción telescópica',
  /80 %/.test(evac.abre.valor) && /3 s/.test(evac.abre.valor) && /telesc/i.test(evac.abre.valor),
  evac.abre.valor.slice(0, 80));
paso('y avisa de que por encima de 2 metros se calcula en proporción',
  /proporci/i.test(evac.abre.valor));
paso('con la corriente cortada el límite es otro, y lo dice',
  /8 s/.test(evac.corte.valor), evac.corte.valor.slice(0, 60));
paso('el método de esa prueba avisa de que deja la puerta abierta',
  /avisa|avise/i.test(evac.corte.como), evac.corte.como.slice(-60));
paso('la ranura del suelo y el umbral llevan sus dos medidas',
  /20 mm/.test(evac.suelo.valor) && /12 mm/.test(evac.suelo.valor), evac.suelo.valor.slice(0, 70));
paso('la baja energía lleva la fuerza en reposo Y la energía cinética',
  /67 N/.test(evac.reposo.valor) && /1,69 J/.test(evac.reposo.valor), evac.reposo.valor.slice(0, 70));
paso('y la apertura con el motor parado, la suya',
  /90 N/.test(evac.manualBe.valor), evac.manualBe.valor.slice(0, 50));
paso('el accionamiento manual tiene su límite y dice que el viento no cuenta',
  /220 N/.test(evac.manual.valor) && /viento/i.test(evac.manual.valor),
  evac.manual.valor.slice(0, 60));
/* Y lo que hace defendible un informe: de qué apartado sale cada número */
/* Las distancias de seguridad de una peatonal tampoco son las de la 12604:
   la 16005 las da por partes del cuerpo. */
const dist = await T(() => {
  const g = window.__T;
  const a = g.ayudaDePunto
    ? g.ayudaDePunto({ t:'Zonas de atrapamiento entre hoja y jamba protegidas' }, 'peatonal') : null;
  const b = g.ayudaDePunto
    ? g.ayudaDePunto({ t:'Zonas de atrapamiento entre hoja y jamba protegidas' }, 'corredera') : null;
  return { peat: (a && a.limite && a.limite.valor) || '',
           fuente: (a && a.limite && a.limite.fuente) || '',
           gar: (b && b.limite && b.limite.valor) || '' };
});
paso('en peatonal, la separación segura la da la 16005 por partes del cuerpo',
  /dedos/i.test(dist.peat) && /cabeza/i.test(dist.peat) && /cuerpo/i.test(dist.peat),
  dist.peat.slice(0, 70));
paso('y dice su apartado', /5\.8\.12/.test(dist.fuente), dist.fuente);
paso('en una de garaje ese límite sigue sin cargarse: su norma es otra y no la tenemos',
  !dist.gar, dist.gar || 'sin límite, como debe ser');

paso('cada límite dice su apartado de la norma',
  /5\.9/.test(evac.antipanico.fuente) && /5\.8\.9/.test(evac.reposo.fuente) &&
  /5\.6/.test(evac.manual.fuente),
  evac.antipanico.fuente + ' | ' + evac.reposo.fuente);

/* ================================================================
   Final
   ================================================================ */
console.log('\n'+ok+' bien, '+mal+' mal.');
if (errores.length) console.log('Errores de JavaScript:\n'+errores.join('\n'));
else console.log('Sin errores de JavaScript.');
await nav.close();
process.exit(mal || errores.length ? 1 : 0);
