/* ================================================================
   cte.mjs — el Código Técnico de la Edificación, DB-SUA.

   Por qué existe: el 09-12-2026 un compañero de gremio le pasó a
   David una foto diciendo que la UNE-EN 12635 estaba derogada, y al
   comprobarlo (lo está: anulada el 20-10-2022, la sustituyen la
   12453 y la 12604, y la aplicación nunca la citó) salió otra cosa
   al tirar del hilo: el DB-SUA aparecía en la aplicación en UNA sola
   línea, en cortafuegos, y había un número suyo que no estaba en
   ninguna parte.

   Lo que se encontró, leyendo el documento:

     · Lo que NO faltaba. El DB-SUA, sección SUA 2, apartado 1.2,
       puntos 3 y 4, remite las puertas industriales, comerciales, de
       garaje, los portones y las peatonales automáticas a su
       reglamentación específica y al marcado CE. Para las puertas de
       esta empresa el CTE no pone números propios: manda a la 12453 y
       a la 16005. Eso ya lo hacía la aplicación.

     · Lo que SÍ faltaba: la fuerza de apertura de una puerta de
       salida, 140 N, del apartado 1.3 de la sección SUA 3. Y los
       25 N y 65 N del itinerario accesible. No estaba en ningún sitio.

     · Un número que parece encajar y no encaja: los 20 cm de holgura
       del apartado 2.1 de la SUA 2 son SOLO para correderas de
       accionamiento MANUAL. El campo de separación de la aplicación se
       usa en automáticas. Esta suite vigila que ese campo siga vacío,
       porque rellenarlo con los 20 cm sería poner un milímetro donde
       no toca, que es justo lo que LIM_OBRA_CAMPOS avisa de no hacer.

   Y vigila el ámbito, que es lo que hace que esto no se convierta en
   exigir de más: el Código Técnico se aplica a obras de edificación,
   no a toda puerta que exista. Cambiar una puerta en un edificio
   terminado no mete la puerta en su ámbito. Por eso el punto no sale
   solo: hace falta que una persona lo diga en el expediente.

   Lo que fija:
     1. Los valores y los apartados, tal como se verificaron.
     2. Que el límite se escribe entero, con sus tres casos.
     3. Que el punto no se exige sin que alguien diga que hay obra.
     4. Que cuando no procede se dice POR QUÉ, y no desaparece.
     5. Que está en las cuatro familias con el mismo enunciado.
     6. Que la guía cita el método Y sus exclusiones.
     7. Que los 20 cm no se han colado en el límite de separación.
     8. Que el DB-SUA no se cita como norma armonizada.
   ================================================================ */
import { chromium } from 'playwright';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
const AQUI = dirname(fileURLToPath(import.meta.url));
const URL_APP = process.env.ARIZA_URL || 'http://127.0.0.1:8899/index.html';

const ajustes = JSON.parse(readFileSync(join(AQUI,'ajustes.json'),'utf8'));
const ENV = { ...process.env, LANG:'es_ES.UTF-8', LANGUAGE:'es_ES:es', LC_ALL:'es_ES.UTF-8' };
const nav = await chromium.launch({ env: ENV, args:['--lang=es-ES'] });
const errores = [];
const ctx = await nav.newContext({ viewport:{width:1320,height:1800}, locale:'es-ES', timezoneId:'Europe/Madrid' });
await ctx.addInitScript(a => { window.__AJUSTES = a; }, ajustes);
const pag = await ctx.newPage();
pag.on('pageerror', e => errores.push('JS: '+e.message));
pag.on('console', m => { if (m.type() === 'error') errores.push('consola: '+m.text()); });
await pag.goto(URL_APP);
await pag.waitForTimeout(1700);

let ok = 0, mal = 0;
const paso = (t, bien, extra='') => { bien ? ok++ : mal++;
  console.log((bien?'  OK  ':' FALLA ')+t+(extra!==''&&extra!==undefined?' → '+String(extra):'')); };
const bloque = t => console.log('\n· '+t);
const T = (f, arg) => arg === undefined ? pag.evaluate(f) : pag.evaluate(f, arg);

/* ---------------------------------------------------------------
   1. Los valores, tal como se verificaron en el documento
   --------------------------------------------------------------- */
bloque('Los valores del DB-SUA y de dónde sale cada uno');

const tabla = await T(() => {
  const C = window.__T.CTE_SUA;
  return C ? JSON.parse(JSON.stringify(C)) : null;
});
paso('la tabla del DB-SUA existe', !!tabla);
paso('la fuerza de apertura de una puerta de salida son 140 N', tabla.salida_n === 140, tabla.salida_n);
paso('en itinerario accesible son 25 N', tabla.accesible_n === 25, tabla.accesible_n);
paso('y 65 N si la puerta es resistente al fuego', tabla.accesible_rf_n === 65, tabla.accesible_rf_n);
paso('el apartado de la fuerza es el 1.3 de la SUA 3',
  /SUA 3/.test(tabla.fuerza_apartado) && /1\.3/.test(tabla.fuerza_apartado), tabla.fuerza_apartado);
paso('la holgura de la corredera manual son 20 cm', tabla.holgura_cm === 20, tabla.holgura_cm);
paso('y su apartado es el 2.1 de la SUA 2',
  /SUA 2/.test(tabla.holgura_apartado) && /2\.1/.test(tabla.holgura_apartado), tabla.holgura_apartado);
paso('dice a qué puertas aplica esa holgura, y dice «manual»',
  /manual/i.test(tabla.holgura_solo_para), tabla.holgura_solo_para);
paso('el método de medida es la UNE-EN 12046-2', /12046-2/.test(tabla.metodo), tabla.metodo);
paso('consta la versión del documento manejado', /2022/.test(tabla.version), tabla.version);
paso('y la fecha en que se verificó', /^\d{4}-\d{2}-\d{2}$/.test(tabla.verificado), tabla.verificado);

/* ---------------------------------------------------------------
   2. El límite se escribe entero, con sus tres casos
   ---------------------------------------------------------------
   Esto es la lección de los límites de evacuación de la 16005: un
   número suelto se mide bien y se compara mal. Si el técnico lee
   «140 N» y la puerta está en un itinerario accesible, aprueba una
   puerta que debería suspender por más de cinco veces el límite. */
bloque('El límite, escrito entero');

const lim = await T(() => {
  const g = window.__T;
  const r = g.limiteDe({ tabla:'sua', campo:'apertura_n' }, 'batiente');
  return r ? { valor:r.valor, validado:r.validado, fuente:r.fuente } : null;
});
paso('el límite de la fuerza de apertura se da', !!lim);
paso('lleva los 140 N', /140/.test(lim.valor));
paso('lleva los 25 N del itinerario accesible', /25/.test(lim.valor));
paso('lleva los 65 N de la resistente al fuego', /65/.test(lim.valor));
paso('y dice la CONDICIÓN de cada uno, no solo los números',
  /itinerario accesible/i.test(lim.valor) && /resistente al fuego/i.test(lim.valor));
paso('sale como contrastado con el texto: el DB-SUA se ha leído', lim.validado === true);
paso('y cita el documento y el apartado',
  /DB-SUA/.test(lim.fuente) && /1\.3/.test(lim.fuente), lim.fuente);

const limH = await T(() => {
  const r = window.__T.limiteDe({ tabla:'sua', campo:'holgura_cm' }, 'corredera');
  return r ? { valor:r.valor, fuente:r.fuente } : null;
});
paso('la holgura también se puede consultar', !!limH);
paso('y al darla dice que es solo de accionamiento manual',
  /manual/i.test(limH.valor), limH.valor);

/* ---------------------------------------------------------------
   3. El ámbito: sin obra en ámbito del CTE no se exige
   --------------------------------------------------------------- */
bloque('El ámbito, que es lo que evita exigir de más');

const amb = await T(() => {
  const g = window.__T;
  const con = ob => g.procede(g.APLICA_COMPROBACION, 'cte_apertura',
    { datos:{ puerta:{ tipo:'Seccional' }, obra: ob } });
  const r = x => x === null ? 'null' : (x === true ? 'true' : ('no: '+x.no));
  return {
    vacio:      r(con({})),
    nose:       r(con({ ambito_cte:'nd' })),
    fuera:      r(con({ ambito_cte:'no' })),
    sinsalida:  r(con({ ambito_cte:'si' })),
    noessalida: r(con({ ambito_cte:'si', puerta_salida:'no' })),
    salidaNose: r(con({ ambito_cte:'si', puerta_salida:'nd' })),
    procede:    r(con({ ambito_cte:'si', puerta_salida:'si' })),
  };
});
paso('sin contestar el ámbito, ni se exige ni se descarta', amb.vacio === 'null', amb.vacio);
paso('«no se ha podido determinar» tampoco lo descarta', amb.nose === 'null', amb.nose);
paso('sin obra en ámbito del CTE, no procede', /^no: /.test(amb.fuera));
paso('y lo dice POR QUÉ, nombrando el ámbito', /ámbito del Código Técnico/i.test(amb.fuera), amb.fuera);
paso('además deja claro que la puerta sigue teniendo que ser segura',
  /sigue teniendo que ser segura/i.test(amb.fuera));
paso('con obra en ámbito pero sin decir si es puerta de salida, se queda abierto',
  amb.sinsalida === 'null', amb.sinsalida);
paso('si no es puerta de salida, no procede y se explica',
  /^no: /.test(amb.noessalida) && /puertas de salida/i.test(amb.noessalida), amb.noessalida);
paso('«no se sabe si es de salida» tampoco cierra el punto', amb.salidaNose === 'null');
paso('obra en ámbito y puerta de salida: ENTONCES se exige', amb.procede === 'true');

/* ---------------------------------------------------------------
   4. Está en las cuatro familias, con el mismo enunciado
   ---------------------------------------------------------------
   El mismo enunciado no es un capricho: la guía se busca por el texto
   normalizado del punto, así que si una familia lo escribe distinto,
   esa familia se queda sin guía y nadie se entera. */
bloque('Las cuatro familias');

const fam = await T(() => {
  const E = window.__T.EXP_COMPROBACIONES;
  const out = {};
  ['industrial','peatonal','barrera','cortafuegos'].forEach(f => {
    const c = (E[f] || []).find(x => x[0] === 'cte_apertura');
    out[f] = c ? { texto:c[1], norma:c[2], foto:c[3], critico:c[4],
                   primero: (E[f]||[])[0][0] === 'cte_apertura' } : null;
  });
  return out;
});
['industrial','peatonal','barrera','cortafuegos'].forEach(f => {
  paso('la familia '+f+' tiene el punto de la fuerza de apertura', !!fam[f]);
});
const textos = Object.values(fam).filter(Boolean).map(x => x.texto);
paso('las cuatro lo escriben IGUAL, para que la guía las encuentre',
  new Set(textos).size === 1, new Set(textos).size + ' enunciado(s)');
paso('el enunciado habla de la fuerza de apertura de la puerta de salida',
  /fuerza de apertura/i.test(textos[0]) && /salida/i.test(textos[0]), textos[0]);
paso('las cuatro citan el apartado del DB-SUA',
  Object.values(fam).every(x => x && /DB-SUA/.test(x.norma) && /1\.3/.test(x.norma)));
paso('es un punto imprescindible: una salida que no se abre impide certificar',
  Object.values(fam).every(x => x && x.critico === 1));
paso('y pide foto', Object.values(fam).every(x => x && x.foto === 1));

/* ---------------------------------------------------------------
   5. La guía: el método con su alcance Y sus exclusiones
   ---------------------------------------------------------------
   El apartado 1.4 del DB-SUA cita la UNE-EN 12046-2, pero NO para
   todas las puertas: excluye las de cierre automático y las de
   herrajes de emergencia. Citar ese método en una peatonal automática
   o en una con antipánico sería citarlo mal, y la guía tiene que
   decirlo donde el técnico lo lee. */
bloque('La guía de cómo se mide');

const guia = await T(() => {
  const g = window.__T;
  const c = (g.EXP_COMPROBACIONES.industrial || []).find(x => x[0] === 'cte_apertura');
  const L = g.lineasAyuda({ t: c[1] }, 'corredera');
  return L ? L.map(([a,b]) => a+': '+b).join('\n') : null;
});
paso('el punto tiene guía', !!guia);
paso('dice qué se mide y que NO es la fuerza del motor contra un obstáculo',
  /no es la fuerza del motor/i.test(guia));
paso('manda medir con dinamómetro en el sentido de evacuación',
  /dinam[óo]metro/i.test(guia) && /sentido de evacuaci[óo]n/i.test(guia));
paso('cita el método normalizado del apartado 1.4', /12046-2/.test(guia));
paso('Y DICE A QUÉ PUERTAS NO SE LE APLICA ese método',
  /cierre autom[áa]tico/i.test(guia) && /emergencia/i.test(guia));
paso('y que en las excluidas se mide igual, porque el valor se les sigue exigiendo',
  /mide igualmente/i.test(guia) && /aunque el m[ée]todo/i.test(guia));
paso('el límite aparece en la guía, con sus tres casos',
  /140/.test(guia) && /25/.test(guia) && /65/.test(guia));

/* ---------------------------------------------------------------
   6. Los 20 cm NO se han colado en el límite de separación
   ---------------------------------------------------------------
   Esta es la prueba que más vale de toda la suite. El campo de
   separación de obra nace vacío a propósito y se usa en correderas
   AUTOMÁTICAS. Los 20 cm del DB-SUA son de correderas MANUALES. Si
   algún día alguien rellena ese campo con 20 cm «porque ya lo
   sabemos», esta prueba se pone en rojo. */
bloque('Los 20 cm, donde no tocan');

const sep = await T(() => {
  const g = window.__T;
  const fila = (g.LIM_OBRA_CAMPOS || []).find(x => x[0] === 'separacion_mm');
  const l = g.limiteDe({ tabla:'obra', campo:'separacion_mm', u:'mm' }, 'corredera');
  /* Este punto es del GUIÓN DE REVISIÓN, no de las comprobaciones de
     normativa por familia: son dos listas distintas y la guía se indexa por el
     texto del guión. Se busca por la clave de AYUDA_PUNTO. */
  const clave = Object.keys(g.AYUDA_PUNTO)
    .find(k => /separacion entre hoja y elementos fijos/i.test(k));
  const L = clave ? g.lineasAyuda({ t:clave }, 'corredera') : null;
  return { norma: fila ? fila[3] : null,
           cargado: l ? l.valor : null,
           ayuda: L ? L.map(([a,b]) => a+': '+b).join('\n') : null };
});
paso('el límite de separación de obra sigue SIN cargar', sep.cargado === null, sep.cargado);
paso('y sigue atribuido a la 12604, no al Código Técnico',
  /12604/.test(sep.norma) && !/SUA/.test(sep.norma), sep.norma);
paso('la guía de ese punto existe', !!sep.ayuda);
/* Se comprueba que AVISA, no que escriba la cifra: el texto de una ayuda no
   lleva valores nunca, y eso lo vigila ayudas.mjs. (09-12-2026) */
paso('y AVISA de que la holgura del CTE es solo de correderas manuales',
  /SUA 2/.test(sep.ayuda) && /accionamiento manual/i.test(sep.ayuda));
paso('sin escribir la cifra en el texto, que es la regla de la casa',
  !/\d+\s*cm/.test(sep.ayuda), (sep.ayuda.match(/\d+\s*cm/)||['sin cifras'])[0]);
paso('diciendo expresamente que a una automática no se le aplica',
  /autom[áa]tica no se le aplica/i.test(sep.ayuda));

/* ---------------------------------------------------------------
   7. El DB-SUA en la lista de normas, pero no como armonizada
   ---------------------------------------------------------------
   El primer elemento de EXP_NORMAS se imprime como «norma armonizada»
   en la declaración de prestaciones. El DB-SUA no lo es: es
   reglamentación. Si acabara primero en alguna familia, la
   declaración diría una barbaridad. */
bloque('El DB-SUA entre las normas de referencia');

const nor = await T(() => {
  const E = window.__T.EXP_NORMAS;
  const out = {};
  ['industrial','peatonal','barrera','cortafuegos'].forEach(f => {
    const L = E[f] || [];
    const i = L.findIndex(x => /DB-SUA/.test(x[0]));
    out[f] = { hay: i >= 0, primero: i === 0, texto: i >= 0 ? L[i][1] : '',
               armonizada: (L[0]||[''])[0] };
  });
  return out;
});
['industrial','peatonal','barrera','cortafuegos'].forEach(f => {
  paso(f+': el DB-SUA está en su lista de normas', nor[f].hay);
  paso(f+': y NO es el primero, que es el que se imprime como armonizado',
    !nor[f].primero, nor[f].armonizada);
});
paso('el texto dice que es reglamentación y no norma técnica',
  /reglamentaci[óo]n de edificaci[óo]n, no norma t[ée]cnica/i.test(nor.industrial.texto));
paso('dice que solo cuenta cuando hay obra en su ámbito',
  /obra en su [áa]mbito/i.test(nor.industrial.texto));
paso('dice que para estas puertas REMITE a su reglamentación específica',
  /remite a la reglamentaci[óo]n espec[íi]fica/i.test(nor.industrial.texto));
paso('y lleva el apartado de esa remisión, para poder enseñarlo',
  /1\.2/.test(nor.industrial.texto) && /puntos 3 y 4/i.test(nor.industrial.texto));

/* ---------------------------------------------------------------
   8. En pantalla: lo que ve el técnico
   --------------------------------------------------------------- */
bloque('En pantalla, en las comprobaciones del expediente');

const verExp = ob => T(async (obra) => {
  const g = window.__T, S = g.S;
  const p = S.puertas[0];
  const e = { id:'xp-cte', puerta_id:p ? p.id : null, familia:'industrial',
    situacion:'adecuacion', estado:'borrador', referencia:'CTE',
    creado:new Date().toISOString(),
    datos:{ puerta:{ tipo:'Seccional', motorizada:'si' }, obra: obra } };
  S.expedientes.unshift(e);
  S.exp = e.id; S.expPaso = 'cumplimiento'; g.pintar();
  await new Promise(r => setTimeout(r, 650));
  const t = document.body.innerText;
  S.exp = null; S.expedientes.shift(); g.pintar();
  await new Promise(r => setTimeout(r, 200));
  return t;
}, ob);

const pSi = await verExp({ ambito_cte:'si', puerta_salida:'si' });
paso('con obra en ámbito y puerta de salida, el punto SALE',
  /Fuerza de apertura de la puerta de salida/i.test(pSi));
paso('sale marcado como imprescindible', /Imprescindible/.test(pSi));
paso('y la guía se puede abrir ahí mismo', /Cómo se comprueba y hasta dónde/.test(pSi));

const pNo = await verExp({ ambito_cte:'no' });
paso('sin obra en ámbito, el punto NO se pregunta',
  !/dentro del máximo admisible[\s\S]{0,40}Sin contestar/i.test(pNo));
paso('pero NO desaparece: sale como no aplicable', /No aplicable/.test(pNo));
paso('y con el motivo escrito, que es lo que queda en el documento',
  /ámbito del Código Técnico/i.test(pNo));

/* ---------------------------------------------------------------
   9. La pregunta del ámbito, en «Dónde y para quién»
   --------------------------------------------------------------- */
bloque('Dónde se contesta el ámbito');

const obraTxt = await T(async () => {
  const g = window.__T, S = g.S;
  const e = { id:'xp-cte2', puerta_id:null, familia:'industrial', situacion:'adecuacion',
    estado:'borrador', referencia:'CTE2', creado:new Date().toISOString(), datos:{} };
  S.expedientes.unshift(e);
  S.exp = e.id; S.expPaso = 'obra'; g.pintar();
  await new Promise(r => setTimeout(r, 600));
  const sin = document.body.innerText;
  e.datos.obra = { ambito_cte:'si' }; g.pintar();
  await new Promise(r => setTimeout(r, 600));
  const con = document.body.innerText;
  S.exp = null; S.expedientes.shift(); g.pintar();
  await new Promise(r => setTimeout(r, 200));
  return { sin, con };
});
paso('la pregunta del ámbito del CTE está en «Dónde y para quién»',
  /ámbito del Código Técnico/i.test(obraTxt.sin));
paso('con ayuda de cuándo lo está y cuándo no',
  /Obra nueva/i.test(obraTxt.sin) && /edificio terminado/i.test(obraTxt.sin));
paso('mientras no se diga que hay obra, no pregunta lo demás',
  !/puerta de salida del edificio/i.test(obraTxt.sin));
paso('al decir que sí, pregunta si es puerta de salida',
  /puerta de salida del edificio/i.test(obraTxt.con));
paso('y si está en itinerario accesible', /itinerario accesible/i.test(obraTxt.con));
paso('avisando de que ahí la fuerza admisible baja mucho',
  /de 140 N a 25 N/i.test(obraTxt.con.replace(/\s+/g,' ')));

/* ---------------------------------------------------------------
   10. La 12635, que es por donde empezó todo
   ---------------------------------------------------------------
   Está anulada desde el 20-10-2022 y la aplicación no la cita en
   ningún sitio, que es lo correcto. Esto ya lo vigila normas.mjs; se
   repite aquí la comprobación de que no ha vuelto por la puerta de
   atrás al meter el DB-SUA. */
bloque('La UNE-EN 12635, la norma de la pregunta');

const g12635 = await T(() => {
  const g = window.__T;
  const sitios = [];
  Object.entries(g.EXP_NORMAS).forEach(([f, L]) =>
    L.forEach(x => { if (/12635/.test(x[0]) || /12635/.test(x[1])) sitios.push('EXP_NORMAS.'+f); }));
  Object.entries(g.EXP_COMPROBACIONES).forEach(([f, L]) =>
    L.forEach(x => { if (/12635/.test(x[2]||'')) sitios.push('EXP_COMPROBACIONES.'+f); }));
  return sitios;
});
paso('al añadir el DB-SUA no se ha colado la 12635 anulada',
  g12635.length === 0, g12635.join(', ') || 'en ningún sitio');

console.log('\n'+ok+' bien, '+mal+' mal.');
const graves = errores.filter(x => !/fonts\.googleapis|ERR_TUNNEL|ERR_NAME|net::ERR|provocado por la prueba/.test(x));
if (graves.length) console.log('Errores de JavaScript:\n'+graves.join('\n'));
else console.log('Sin errores de JavaScript.');
await nav.close();
process.exit(mal || graves.length ? 1 : 0);
