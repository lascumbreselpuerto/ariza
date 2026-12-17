/* ================================================================
   portada.mjs — la primera página.

   POR QUÉ EXISTE ESTA SUITE.

   DAVID, 17-12-2026: «te propongo una idea, no de funcionalidad pero
   sí de estética y resumen visual. Qué te parece si montamos una
   primera página tipo portada, donde tengamos una visual de todo lo
   que se ha ido haciendo. Tipo importe de ofertas, media de ofertas
   aceptadas, costes, ingresos y beneficio etc.»

   Y sobre lo que ve el técnico: «debe de incluir un toque de
   motivación para los técnicos, sin pasarnos, simplemente un
   conocimiento de su evolución que lleve a más».

   DOS PORTADAS, Y LA FRONTERA ENTRE ELLAS ES LO QUE MÁS SE VIGILA
   AQUÍ. La de oficina lleva dinero; la del técnico no lleva ni un
   euro. En esta casa los precios y el margen los ven el
   administrador y la oficina, y una portada es justo el sitio donde
   es fácil que se escape una cifra, porque se pinta sola al entrar y
   nadie la pide. Por eso hay una comprobación que barre el texto
   entero del técnico buscando el símbolo del euro.

   Y lo del «toque de motivación» tiene su propia regla, que también
   se comprueba: cada técnico se compara CONSIGO MISMO y nunca con
   sus compañeros. Una tabla de quién va primero, en una empresa con
   dos técnicos, es señalar a uno.

   Lo que fija:
     1. Que al entrar se abre la portada, no la lista de puertas.
     2. Que la de oficina lleva el ejercicio y su comparación.
     3. Que las ofertas traen el porcentaje de aceptación.
     4. Y que ese porcentaje se cuenta sobre las CONTESTADAS: un
        borrador sin mandar no lo ha rechazado nadie.
     5. Que el gráfico tiene leyenda con dos series y tabla debajo.
     6. Que el número sale solo en la columna más alta.
     7. Que el cartel al pasar por encima da las dos series.
     8. Que la portada del técnico NO LLEVA NI UN EURO.
     9. Que compara al técnico consigo mismo, no con otros.
    10. Que con una sola serie no se pone leyenda.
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
const ctx = await nav.newContext({ viewport:{width:1200,height:1500}, locale:'es-ES',
                                   timezoneId:'Europe/Madrid' });
const pag = await ctx.newPage();
pag.on('pageerror', e => errores.push('JS: '+e.message));
pag.on('console', m => { if (m.type() === 'error') errores.push('consola: '+m.text()); });
await pag.goto(URL_APP);
await pag.waitForTimeout(2300);
const T = (fn, arg) => pag.evaluate(fn, arg);

/* El separador de miles no se da por hecho: el navegador del banco resuelve el
   idioma como en-US. Igual que en ejercicio.mjs y cierre.mjs. */
const imp = (n) => {
  const entero = Math.floor(Math.abs(n));
  const escapa = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp('(^|[^\\d.,])(' + escapa(entero.toLocaleString('es-ES')) + '|' +
    escapa(String(entero)) + '),' + (Math.abs(n) % 1).toFixed(2).slice(2));
};

/* ================================================================
   1. Se entra por la portada
   ================================================================ */
bloque('La primera página');

const arranque = await T(() => ({ tab: window.__T.S.tab,
  hayPestana: !!document.querySelector('#tabs button[data-tab="inicio"]') }));
paso('AL ENTRAR SE ABRE LA PORTADA, no la lista de puertas',
  arranque.tab === 'inicio', arranque.tab);
paso('y tiene su pestaña, para volver cuando se quiera', arranque.hayPestana);

/* El año montado a mano, con números contados para poder comprobar las sumas. */
const mesAhora = await T(() => window.__T.mesActual());
const anio = mesAhora.slice(0, 4);
const anioAntes = String(Number(anio) - 1);

await T(async (o) => {
  const g = window.__T;
  const cli = g.S.clientes[0].id;
  const nuevas = [];
  const pon = (id, fecha, imp, coste, margen) => {
    nuevas.push({ id, cliente_id:cli, tipo:'averia', estado:'cerrado',
      cerrado: fecha+'T10:00:00.000Z', anulada:false, horas:2, fecha_prevista:fecha });
    g.S.valoraciones[id] = { aviso_id:id, imp_total:imp, coste_total:coste,
      margen, facturado:false, no_facturar:false };
  };
  /* Este año: 4.000 + 6.000 = 10.000 facturable · 6.000 coste · 4.000 margen */
  pon('z1', o.anio+'-01-10', 4000, 2400, 1600);
  pon('z2', o.anio+'-02-14', 6000, 3600, 2400);
  /* El año pasado, hasta el mismo mes: 2.000 de margen */
  pon('z3', o.antes+'-01-10', 5000, 3000, 2000);
  g.S.avisos = (g.S.avisos || []).filter(a => !/^z\d/.test(a.id)).concat(nuevas);

  /* Ofertas: 2 aceptadas, 1 rechazada, 1 esperando y 1 sin mandar */
  g.S.presupuestos = [
    { id:'o1', cliente_id:cli, titulo:'A', estado:'aceptado', total:3000, fecha:o.anio+'-01-05' },
    { id:'o2', cliente_id:cli, titulo:'B', estado:'aceptado', total:1000, fecha:o.anio+'-02-05' },
    { id:'o3', cliente_id:cli, titulo:'C', estado:'rechazado', total:4000, fecha:o.anio+'-02-07' },
    { id:'o4', cliente_id:cli, titulo:'D', estado:'enviado',  total:2000, fecha:o.anio+'-03-01' },
    { id:'o5', cliente_id:cli, titulo:'E', estado:'borrador', total:9000, fecha:o.anio+'-03-02' },
  ];
}, { anio, antes: anioAntes });

const verPortada = () => T(async () => {
  const g = window.__T;
  g.S.tab = 'inicio'; g.S.tabElegida = true;
  g.pintar();
  await new Promise(r => setTimeout(r, 800));
  return (document.getElementById('vista') || {}).innerText || '';
});

/* ================================================================
   2. La portada de oficina
   ================================================================ */
bloque('Lo que ve la oficina');

const ofi = await verPortada();
paso('EL MARGEN DEL AÑO ABRE LA PORTADA: 4.000', imp(4000).test(ofi),
  (ofi.match(/Margen de \d{4}[\s\S]{0,40}/) || [''])[0].replace(/\n/g, ' · '));
paso('con el facturable del año: 10.000', imp(10000).test(ofi));
paso('y el coste: 6.000', imp(6000).test(ofi));
paso('Y LA COMPARACIÓN CON EL AÑO PASADO, hasta el mismo mes',
  new RegExp('frente a .*'+anioAntes).test(ofi) || imp(2000).test(ofi),
  (ofi.match(/De enero a[^\n]*/) || ['no compara'])[0].slice(0, 110));

const soloUnHero = await T(() => document.querySelectorAll('#vista .hero').length);
paso('UNA SOLA CIFRA GRANDE, que si hay tres no hay ninguna', soloUnHero === 1, soloUnHero);

/* ================================================================
   3. Las ofertas
   ================================================================ */
bloque('Las ofertas y su porcentaje');

/* «Ofertado y mandado» es todo lo que salió de la casa, esperando respuesta
   incluido: 3.000 + 1.000 + 4.000 + 2.000 = 10.000. Los porcentajes, en cambio,
   van sobre lo contestado, y los dos sobre la misma base. */
paso('SALE EL IMPORTE QUE SALIÓ DE LA CASA: 10.000',
  imp(10000).test(ofi), (ofi.match(/Ofertado[^\n]*/) || [''])[0]);
paso('y el aceptado: 4.000', imp(4000).test(ofi));
/* Se mira SOLO el panel de ofertas: en la pantalla entera hay otro «40,0%»
   que es el margen sobre la venta (4.000 de 10.000) y está bien. Una prueba que
   busca un número suelto en toda la página acaba cazando otra cosa. */
const panelOf = await T(() => {
  const p = [...document.querySelectorAll('#vista .panel')]
    .find(x => /^Ofertas de/.test((x.innerText || '').trim()));
  return p ? p.innerText : '';
});
paso('EL PORCENTAJE VA SOBRE LAS CONTESTADAS: 2 de 3 = 66,7 %',
  /66,7%/.test(panelOf), (panelOf.match(/[\d,]+%/g) || []).join(' '));
paso('Y NO SOBRE TODAS LAS HECHAS, que serían 2 de 5 = 40 %: un borrador sin '+
     'mandar no lo ha rechazado nadie', !/40,0%/.test(panelOf),
  (panelOf.match(/[\d,]+%/g) || []).join(' '));
paso('Y POR IMPORTE, SOBRE LA MISMA BASE: 4.000 de 8.000 contestados = 50 %',
  /50,0%/.test(panelOf), (panelOf.match(/[\d,]+%/g) || []).join(' '));
paso('y dice cuántas esperan respuesta, que no cuentan todavía',
  /1 esperando respuesta/.test(ofi), (ofi.match(/\d esperando[^\n.]*/) || [''])[0]);

/* ================================================================
   4. El gráfico
   ================================================================ */
bloque('El gráfico de la evolución');

const graf = await T(() => {
  const caja = document.querySelector('#vista .g-caja');
  if (!caja) return { hay:false };
  const cols = [...caja.querySelectorAll('.g-col')];
  return { hay:true,
           columnas: cols.length,
           leyenda: [...caja.querySelectorAll('.g-leyenda span')].map(x => x.textContent),
           valores: [...caja.querySelectorAll('.g-val')].map(x => x.textContent),
           tabla: !!caja.querySelector('.g-tabla table'),
           filasTabla: caja.querySelectorAll('.g-tabla tbody tr').length,
           /* Cada columna tiene que decir lo suyo a quien no ve la pantalla. */
           conEtiqueta: cols.filter(c => (c.getAttribute('aria-label') || '').length > 5).length,
           /* Y ser alcanzable con el tabulador: son botones de verdad. */
           botones: cols.filter(c => c.tagName === 'BUTTON').length };
});
paso('HAY GRÁFICO', graf.hay);
paso('con dos columnas por mes: facturable y coste',
  graf.columnas === graf.filasTabla * 2, graf.columnas + ' columnas, ' + graf.filasTabla + ' meses');
paso('LEYENDA CON LAS DOS SERIES, que el color no puede ser el único indicio',
  (graf.leyenda || []).length === 2, (graf.leyenda || []).join(' · '));
paso('EL NÚMERO SOLO EN LA COLUMNA MÁS ALTA: uno en cada columna no lo lee nadie',
  (graf.valores || []).length === 1, (graf.valores || []).join(', ') || 'ninguno');
paso('y la tabla con los números debajo, para quien no distinga los colores '+
     'o quiera el dato exacto', graf.tabla);
paso('cada columna dice lo suyo para quien no ve la pantalla',
  graf.conEtiqueta === graf.columnas, graf.conEtiqueta + ' de ' + graf.columnas);
paso('Y SE LLEGA A ELLAS CON EL TABULADOR', graf.botones === graf.columnas);

const tip = await T(async () => {
  const col = document.querySelector('#vista .g-col');
  if (!col) return 'no hay columnas';
  col.dispatchEvent(new PointerEvent('pointerover', { bubbles:true }));
  await new Promise(r => setTimeout(r, 200));
  const t = document.querySelector('.g-tip');
  return t && !t.hidden ? t.innerText.replace(/\n/g, ' | ') : 'no sale el cartel';
});
paso('AL PASAR POR ENCIMA SALEN LAS DOS SERIES DEL MES, no solo la tocada',
  /Facturable/.test(tip) && /Coste/.test(tip), tip);

/* ================================================================
   5. LA FRONTERA: el técnico y el dinero
   ================================================================ */
bloque('La portada del técnico');

const tec = await T(async (o) => {
  const g = window.__T;
  g.S.perfil.rol = 'tecnico';
  g.S.perfil.nombre = 'Dani Pérez';
  const yo = g.S.perfil.id, cli = g.S.clientes[0].id;
  const nuevas = [];
  const pon = (id, cerrado, prev, abierta) => nuevas.push({ id, cliente_id:cli,
    tipo:'averia', estado: abierta ? 'asignado' : 'cerrado',
    cerrado: abierta ? null : cerrado+'T10:00:00.000Z',
    fecha_prevista: prev, tecnico_id: yo, anulada:false });
  /* Tres este mes y dos el pasado: +50 % */
  pon('t1', o.mes+'-02', o.mes+'-02'); pon('t2', o.mes+'-05', o.mes+'-05');
  pon('t3', o.mes+'-09', o.mes+'-09');
  pon('t4', o.antes+'-10', o.antes+'-10'); pon('t5', o.antes+'-18', o.antes+'-18');
  /* Y una de OTRO técnico, que no puede contar en lo suyo. */
  nuevas.push({ id:'tx', cliente_id:cli, tipo:'averia', estado:'cerrado',
    cerrado: o.mes+'-07T10:00:00.000Z', tecnico_id:'otro-tecnico', anulada:false });
  g.S.avisos = (g.S.avisos || []).filter(a => !/^t\d|^tx$/.test(a.id)).concat(nuevas);
  g.S.tab = 'inicio'; g.S.tabElegida = true;
  g.pintar();
  await new Promise(r => setTimeout(r, 800));
  const v = document.getElementById('vista');
  return { texto: v.innerText || '',
           html: v.innerHTML || '',
           leyendas: v.querySelectorAll('.g-leyenda').length,
           heroes: v.querySelectorAll('.hero').length,
           hero: (v.querySelector('.hero') || {}).textContent || '' };
}, { mes: mesAhora, antes: await T((m) => window.__T.mesMenos(m, 1), mesAhora) });

paso('NO SALE NI UN EURO EN TODA LA PANTALLA', !/€/.test(tec.texto),
  (tec.texto.match(/[^\n]*€[^\n]*/) || ['ninguno'])[0].slice(0, 80));
paso('ni escondido en el HTML', !/€/.test(tec.html));
paso('la cifra grande son sus visitas cerradas, 3', tec.hero.trim() === '3', tec.hero.trim());
paso('SE COMPARA CONSIGO MISMO: el mes pasado cerró 2, +50 %',
  /El mes pasado cerraste 2/.test(tec.texto) && /\+50 %/.test(tec.texto),
  (tec.texto.match(/El mes pasado[^\n]*/) || ['no compara'])[0]);
paso('Y LA VISITA DE OTRO TÉCNICO NO CUENTA EN LA SUYA',
  tec.hero.trim() === '3', 'si contara serían 4');
paso('no se nombra a ningún compañero: nada de quién va primero',
  !/compañer|ranking|mejor técnico/i.test(tec.texto));
paso('y lo dice: esto es solo tuyo', /no se compara con nadie/.test(tec.texto));
paso('CON UNA SOLA SERIE NO SE PONE LEYENDA, que sobra', tec.leyendas === 0, tec.leyendas);
paso('y una sola cifra grande, también aquí', tec.heroes === 1, tec.heroes);

/* ================================================================
   6. Las cuentas de debajo
   ================================================================ */
bloque('Las cuentas');

const cuentas = await T(() => {
  const g = window.__T;
  return { m1: g.mesMenos('2026-12', 1), m12: g.mesMenos('2026-12', 12),
           salto: g.mesMenos('2026-01', 1), dos: g.mesMenos('2026-03', 14),
           e1: g.escalaBonita(6800), e2: g.escalaBonita(0), e3: g.escalaBonita(3),
           n1: g.ejeNum(8000), n2: g.ejeNum(25000) };
});
paso('un mes antes de diciembre es noviembre', cuentas.m1 === '2026-11', cuentas.m1);
paso('Y DOCE MESES ANTES ES EL MISMO MES DEL AÑO PASADO',
  cuentas.m12 === '2025-12', cuentas.m12);
paso('y el salto de enero a diciembre del año anterior está bien',
  cuentas.salto === '2025-12', cuentas.salto);
paso('y catorce meses atrás también', cuentas.dos === '2025-01', cuentas.dos);
paso('la escala del eje sube a un número redondo por encima del mayor',
  cuentas.e1.tope >= 6800 && cuentas.e1.tope % cuentas.e1.paso === 0,
  'tope '+cuentas.e1.tope+' de '+cuentas.e1.paso+' en '+cuentas.e1.paso);
paso('y con todo a cero no se divide entre cero', cuentas.e2.tope > 0, cuentas.e2.tope);
paso('con números pequeños la escala también es usable',
  cuentas.e3.tope >= 3 && cuentas.e3.tope <= 10, cuentas.e3.tope);
paso('el eje escribe 8000 entero y 25.000 abreviado, que es lo que cabe',
  /8\.?000/.test(cuentas.n1) && cuentas.n2 === '25K', cuentas.n1+' · '+cuentas.n2);

console.log('\n'+ok+' bien, '+mal+' mal.');
const graves = errores.filter(x => !/fonts\.googleapis|ERR_TUNNEL|ERR_NAME|net::ERR|provocado por la prueba/.test(x));
if (graves.length) console.log('Errores de JavaScript:\n'+graves.join('\n'));
else console.log('Sin errores de JavaScript.');
await nav.close();
process.exit(mal || graves.length ? 1 : 0);
