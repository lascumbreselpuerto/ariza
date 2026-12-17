/* ================================================================
   ejercicio.mjs — que el año que empieza no se mezcle con el que
   acaba, y que se puedan comparar.

   POR QUÉ EXISTE ESTA SUITE.

   DAVID, 17-12-2026: «además tenemos que ir teniendo en cuenta que
   dentro de poco pasamos de año y que el programa deberá de separar
   el año anterior del que comienza».

   Lo que había: Gestión con un selector de meses (los dieciocho
   últimos, mezclando ejercicios) y un «Acumulado del año» que sumaba
   el año del mes que se estuviera mirando. Separar, separaba; lo que
   no se podía era ELEGIR el año (en enero de 2027, para ver cómo
   acabó 2026 había que ir buscando sus meses entre los dieciocho) ni
   comparar un año con otro.

   EL FALLO QUE ESTA SUITE VIGILA de verdad es el de sumar dos
   ejercicios en la misma cifra. Un facturable que arrastre diciembre
   del año pasado no es un error de pantalla: es un número con el que
   se decide una tarifa o un sueldo.

   Y la comparación se hace HASTA EL MISMO MES, no contra el año
   entero: en marzo, enero-marzo contra enero-marzo. Comparar tres
   meses contra doce diría que la empresa se hunde cada enero.

   Lo que fija:
     1. Que el selector de año lista los años que tienen visitas.
     2. Y el año en curso aunque todavía no tenga ninguna: el 1 de
        enero la pantalla no puede quedarse sin año que enseñar.
     3. Que al elegir un año los meses son solo de ese año.
     4. Que las cifras del ejercicio NO mezclan años.
     5. Que la comparación va hasta el mismo mes.
     6. Que el porcentaje sube y baja como debe.
     7. Que sin año anterior lo dice, en vez de inventar un número.
     8. Que la tabla mes a mes trae el año pasado al lado.
     9. Que una visita anulada no cuenta: no se hizo.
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
const ctx = await nav.newContext({ viewport:{width:1320,height:1600}, locale:'es-ES',
                                   timezoneId:'Europe/Madrid' });
const pag = await ctx.newPage();
pag.on('pageerror', e => errores.push('JS: '+e.message));
pag.on('console', m => { if (m.type() === 'error') errores.push('consola: '+m.text()); });
await pag.goto(URL_APP);
await pag.waitForTimeout(2200);
const T = (fn, arg) => pag.evaluate(fn, arg);

/* ---- Dos trampas del banco, no de la aplicación (17-12-2026) ----

   1. EL SEPARADOR DE MILES. La aplicación formatea los importes con
      Intl.NumberFormat('es-ES'), que en el navegador de David escribe
      «4.000,00 €». El Chromium de este banco no trae los datos de es-ES y
      resuelve el idioma como en-US, así que escribe «4000,00 €», sin el punto.
      Comprobado a mano: Intl.NumberFormat().resolvedOptions().locale devuelve
      «en-US» aquí. Así que una prueba que busque «4.000,00» se pone en rojo por
      algo que en producción está bien. Se busca con las dos formas.

   2. LAS MAYÚSCULAS DE LAS CABECERAS. El CSS pone las cabeceras de tabla en
      mayúsculas con text-transform, y innerText devuelve lo que se ve, no lo
      que pone el HTML: «FACTURABLE», no «Facturable». Se busca sin distinguir. */
const imp = (n) => {
  const entero = Math.floor(Math.abs(n));
  const conPunto = entero.toLocaleString('es-ES');
  const sinPunto = String(entero);
  const dec = (Math.abs(n) % 1).toFixed(2).slice(2);
  const escapa = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  /* Con un límite por delante: sin él, buscar «12000,00» casaría dentro de
     «412000,00» y una prueba diría que hay una cifra que no existe. */
  return new RegExp('(^|[^\\d.,])(' + escapa(conPunto) + '|' + escapa(sinPunto) + '),' + dec);
};

/* Dos ejercicios con números contados a mano, para poder comprobar las sumas
   sin fiarse de lo que diga la propia aplicación:

     2025 · enero    1.000 facturable · 600 coste · 400 margen
            febrero  2.000            · 1.200     · 800
            diciembre 5.000           · 3.000     · 2.000
            ------------------------------------------------
            año       8.000           · 4.800     · 3.200
            hasta feb 3.000           · 1.800     · 1.200

     2026 · enero    1.500            · 900       · 600
            febrero  2.500            · 1.600     · 900
            marzo      800            · 500       · 300  (ANULADA: no cuenta)
            ------------------------------------------------
            año       4.000           · 2.500     · 1.500
            hasta feb 4.000           · 2.500     · 1.500

   Comparando hasta febrero: 4.000 frente a 3.000 = +33,3 %
   Comparando el año entero sería 4.000 frente a 8.000, que es la trampa. */
const montar = () => T(async () => {
  const g = window.__T;
  const cli = g.S.clientes[0].id;
  const nuevas = [];
  const pon = (id, fecha, imp, coste, margen, extra) => {
    nuevas.push(Object.assign({ id, cliente_id:cli, tipo:'averia', estado:'cerrado',
      cerrado: fecha+'T10:00:00.000Z', anulada:false, horas:2 }, extra || {}));
    g.S.valoraciones[id] = { aviso_id:id, imp_total:imp, coste_total:coste,
      margen, facturado:false, no_facturar:false };
  };
  pon('e25a', '2025-01-15', 1000, 600, 400);
  pon('e25b', '2025-02-10', 2000, 1200, 800);
  pon('e25c', '2025-12-20', 5000, 3000, 2000);
  pon('e26a', '2026-01-12', 1500, 900, 600);
  pon('e26b', '2026-02-18', 2500, 1600, 900);
  /* Esta no puede contar en ningún sitio: se anuló, no se hizo. */
  pon('e26z', '2026-03-05', 800, 500, 300, { anulada:true });
  g.S.avisos = (g.S.avisos || []).filter(a => !/^e2[56]/.test(a.id)).concat(nuevas);
  return g.S.avisos.length;
});
await montar();

/* Devuelve SOLO el texto del panel del ejercicio, no el de toda la pantalla.
   Importa: al mirar la pantalla entera, la comprobación de «no suma los dos
   años» se ponía en rojo por culpa de «Pendiente de facturar», que suma todos
   los ejercicios... y hace bien, porque un trabajo de 2025 sin facturar sigue
   sin facturar en 2026. Una prueba tiene que mirar lo que dice comprobar. */
const verEjercicio = (anio, mes) => T(async (o) => {
  const g = window.__T;
  g.S.tab = 'gestion'; g.S.tabElegida = true;
  if (o.anio) g.S.anioGestion = o.anio;
  if (o.mes) g.S.mesGestion = o.mes;
  g.pintar();
  await new Promise(r => setTimeout(r, 700));
  const paneles = [...document.querySelectorAll('#vista .panel')];
  const el = paneles.find(x => /^El ejercicio/.test((x.innerText || '').trim()));
  return el ? el.innerText : '';
}, { anio, mes });

/* ================================================================
   1. Elegir el año
   ================================================================ */
bloque('Elegir el ejercicio');

const anios = await T(() => window.__T.aniosConVisitas());
paso('EL SELECTOR LISTA LOS AÑOS QUE TIENEN VISITAS',
  anios.includes('2025') && anios.includes('2026'), anios.join(', '));
paso('y del más nuevo al más viejo, que es como se busca',
  anios.join(',') === [...anios].sort().reverse().join(','), anios.join(', '));

const conElAnioEnCurso = await T(() => {
  const g = window.__T;
  const guardados = g.S.avisos;
  g.S.avisos = [];
  const r = g.aniosConVisitas();
  g.S.avisos = guardados;
  return r;
});
paso('Y EL AÑO EN CURSO SALE AUNQUE NO HAYA NINGUNA VISITA: '+
     'el 1 de enero la pantalla no se puede quedar sin año',
  conElAnioEnCurso.length === 1 && /^\d{4}$/.test(conElAnioEnCurso[0]),
  conElAnioEnCurso.join(', '));

const mesesDe2025 = await T(async () => {
  const g = window.__T;
  g.S.tab = 'gestion'; g.S.tabElegida = true;
  g.S.anioGestion = '2025'; g.S.mesGestion = '2025-12';
  g.pintar();
  await new Promise(r => setTimeout(r, 700));
  const sel = document.getElementById('g-mes');
  return sel ? [...sel.options].map(o => o.value) : [];
});
paso('AL ELEGIR 2025, LOS MESES SON SOLO DE 2025',
  mesesDe2025.length > 0 && mesesDe2025.every(m => m.startsWith('2025')),
  mesesDe2025.join(', '));
paso('y están sus tres meses con trabajo', mesesDe2025.length === 3, mesesDe2025.length);

/* ================================================================
   2. LO IMPORTANTE: que no se mezclen
   ================================================================ */
bloque('Que un año no arrastre al otro');

const t2026 = await verEjercicio('2026', '2026-02');
paso('EL EJERCICIO 2026 FACTURA 4.000, no 12.000 arrastrando 2025',
  imp(4000).test(t2026) && !imp(12000).test(t2026),
  (t2026.match(/[\d.][\d.,]*,\d\d/g) || []).join(' | '));
paso('y el coste del año es 2.500', imp(2500).test(t2026));
paso('y el margen 1.500', imp(1500).test(t2026));
paso('LA ANULADA DE MARZO NO CUENTA EN NINGUNA CIFRA',
  !imp(4800).test(t2026) && !imp(3000).test(t2026.split('De enero a')[0] || ''));
paso('y el título dice qué año se está mirando', /El ejercicio 2026/.test(t2026));

const t2025 = await verEjercicio('2025', '2025-12');
paso('EL EJERCICIO 2025 FACTURA 8.000', imp(8000).test(t2025),
  (t2025.match(/El ejercicio 2025[\s\S]{0,120}/) || [''])[0].replace(/\n/g, ' · ').slice(0, 110));
paso('y se puede ir a él en enero para ver cómo acabó', /El ejercicio 2025/.test(t2025));

/* ================================================================
   3. La comparación
   ================================================================ */
bloque('Comparar con el año pasado');

const comp = await verEjercicio('2026', '2026-02');
paso('COMPARA HASTA FEBRERO, no contra el año entero: 4.000 frente a 3.000',
  /De enero a [Ff]ebrero/.test(comp) && imp(3000).test(comp),
  (comp.match(/De enero a[^\n]*/) || ['no sale la comparación'])[0].slice(0, 120));
paso('Y NO COMPARA CONTRA LOS 8.000 DEL AÑO ENTERO, que sería la trampa',
  !new RegExp('frente a '+imp(8000).source).test(comp));
paso('el porcentaje es +33,3 %', /\+33,3 %/.test(comp),
  (comp.match(/[+-][\d,]+ %/g) || []).join(' '));

const compEnero = await verEjercicio('2026', '2026-01');
paso('en enero compara enero con enero: 1.500 frente a 1.000, +50 %',
  /\+50 %/.test(compEnero),
  (compEnero.match(/De enero a[^\n]*/) || [''])[0].slice(0, 120));

const sinAnterior = await verEjercicio('2025', '2025-01');
paso('Y SIN AÑO ANTERIOR LO DICE, en vez de inventarse un porcentaje',
  /No hay datos de 2024/.test(sinAnterior),
  (sinAnterior.match(/No hay datos[^\n]*/) || ['no lo dice'])[0]);

const baja = await T(() => {
  const g = window.__T;
  return { sube: g.compara(1500, 1000), baja: g.compara(800, 1000),
           igual: g.compara(1000, 1000), sinNada: g.compara(500, 0) };
});
paso('subir sale en verde y bajar en rojo',
  baja.sube.clase === 'bien' && baja.baja.clase === 'mal',
  baja.sube.txt + ' / ' + baja.baja.txt);
paso('y bajar un 20 % dice -20 %', baja.baja.txt === '-20 %', baja.baja.txt);
paso('sin nada con que comparar no se divide entre cero',
  /sin año anterior/.test(baja.sinNada.txt), baja.sinNada.txt);

/* ================================================================
   4. La tabla mes a mes
   ================================================================ */
bloque('Mes a mes, con el año pasado al lado');

const tabla = await T(async () => {
  const g = window.__T;
  g.S.anioGestion = '2026'; g.S.mesGestion = '2026-02';
  g.pintar();
  await new Promise(r => setTimeout(r, 700));
  const v = document.getElementById('vista');
  const tablas = [...v.querySelectorAll('table')];
  /* Sin distinguir mayúsculas: el CSS las pone en mayúsculas y innerText
     devuelve lo que se ve. */
  const t = tablas.find(x => /facturable/i.test(x.innerText) && /margen/i.test(x.innerText));
  if (!t) return { hay:false };
  const filas = [...t.querySelectorAll('tbody tr')].map(tr =>
    [...tr.children].map(td => td.innerText.trim()));
  return { hay:true, cabeceras: [...t.querySelectorAll('thead th')].map(x => x.innerText.trim()),
           filas };
});
paso('HAY TABLA MES A MES', tabla.hay);
paso('con columna del año pasado',
  (tabla.cabeceras || []).some(c => c.trim() === '2025'),
  (tabla.cabeceras || []).join(' | '));
paso('y solo los meses con trabajo de 2026', (tabla.filas || []).length === 2,
  (tabla.filas || []).map(f => f[0]).join(', '));
paso('ENERO DE 2026 LLEVA AL LADO EL ENERO DE 2025: 1.500 y 1.000',
  imp(1500).test(((tabla.filas||[])[0]||[])[1] || '') &&
  imp(1000).test(((tabla.filas||[])[0]||[])[5] || ''),
  ((tabla.filas||[])[0]||[]).join(' | '));
paso('y la anulada de marzo no tiene fila', !(tabla.filas || []).some(f => /marzo/i.test(f[0])));

console.log('\n'+ok+' bien, '+mal+' mal.');
const graves = errores.filter(x => !/fonts\.googleapis|ERR_TUNNEL|ERR_NAME|net::ERR|provocado por la prueba/.test(x));
if (graves.length) console.log('Errores de JavaScript:\n'+graves.join('\n'));
else console.log('Sin errores de JavaScript.');
await nav.close();
process.exit(mal || graves.length ? 1 : 0);
