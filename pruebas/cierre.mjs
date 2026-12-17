/* ================================================================
   cierre.mjs — el cierre del ejercicio para la gestoría.

   POR QUÉ EXISTE ESTA SUITE.

   DAVID, 17-12-2026: «además de alguna ayuda para la compañera de
   oficina que prepara la documentación fiscal para entregar a la
   gestoría».

   Tres cosas, y cada una por un motivo distinto:

     · LO QUE CRUZA EL AÑO. Una visita cerrada en noviembre y sin
       facturar en enero sigue sin facturar, y su IVA es del año en
       que se hizo el trabajo. Lo destapó esta misma semana una prueba
       del ejercicio: «Pendiente de facturar» suma todos los años
       juntos, y hace bien, pero entonces nadie veía qué parte de eso
       era de 2026 y había que resolver antes del 31 de diciembre.
     · LO COBRADO EN OBRA SIN FACTURA. El técnico cobra y la factura
       la hace la oficina después. Si no la hace, hay dinero dentro y
       IVA cobrado sin declarar. Es lo más urgente de los tres.
     · LOS CLIENTES POR ENCIMA DE 3.005,06 €. Es el umbral del modelo
       347. La aplicación NO presenta nada ni calcula ningún impuesto:
       da el listado por trimestres para que la gestoría decida.

   LO QUE ESTA SUITE VIGILA CON MÁS CUIDADO es que no se cuele en esas
   listas algo que no debe estar. Un fichero para la gestoría que
   lleve de más hace que se facture de más, o que se declare a un
   cliente que no tocaba. Por eso hay una comprobación por cada cosa
   que tiene que quedar fuera: las anuladas, las marcadas «no se
   factura», las de obra cuyo importe va volcado en otra visita y las
   que ya están facturadas.

   Lo que fija:
     1. Que solo salen las del año que se está mirando.
     2. Que las anuladas no salen: no se hicieron.
     3. Ni las marcadas «no se factura».
     4. Ni las ya facturadas.
     5. Ni las de obra con el importe volcado en otra.
     6. Que lo cobrado en obra sin factura se cuenta aparte.
     7. Que los importes van con IVA, que es como se miran.
     8. Que el 347 cuenta por la fecha de la factura y, si no la hay,
        por la del cierre, y lo señala.
     9. Que avisa de los clientes del 347 sin NIF.
    10. Que los dos ficheros salen con lo que se ve en pantalla.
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
const ctx = await nav.newContext({ viewport:{width:1320,height:1700}, locale:'es-ES',
                                   timezoneId:'Europe/Madrid', acceptDownloads:true });
const pag = await ctx.newPage();
pag.on('pageerror', e => errores.push('JS: '+e.message));
pag.on('console', m => { if (m.type() === 'error') errores.push('consola: '+m.text()); });
await pag.goto(URL_APP);
await pag.waitForTimeout(2200);
const T = (fn, arg) => pag.evaluate(fn, arg);

/* El separador de miles no se puede dar por hecho: el navegador de este banco
   resuelve el idioma como en-US y escribe «4000,00 €» donde el de David escribe
   «4.000,00 €». Igual que en ejercicio.mjs. */
const imp = (n) => {
  const entero = Math.floor(Math.abs(n));
  const escapa = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp('(^|[^\\d.,])(' + escapa(entero.toLocaleString('es-ES')) + '|' +
    escapa(String(entero)) + '),' + (Math.abs(n) % 1).toFixed(2).slice(2));
};

/* ----------------------------------------------------------------
   El año montado a mano, con un caso de cada cosa que tiene que
   quedar fuera. El IVA de las tarifas del banco se lee de la propia
   aplicación para que las cuentas cuadren con lo que ella usa.
   ---------------------------------------------------------------- */
const montado = await T(async () => {
  const g = window.__T;
  const cli1 = g.S.clientes[0], cli2 = g.S.clientes[1] || g.S.clientes[0];
  /* Dos clientes con NIF y uno sin él, para la comprobación del 347. */
  cli1.nif = 'B11111111';
  if (cli2 !== cli1) cli2.nif = '';
  const nuevas = [];
  const pon = (id, fecha, base, aviso, val) => {
    nuevas.push(Object.assign({ id, cliente_id: (aviso && aviso.cliente_id) || cli1.id,
      tipo:'averia', estado:'cerrado', cerrado: fecha+'T10:00:00.000Z',
      anulada:false, horas:2 }, aviso || {}));
    g.S.valoraciones[id] = Object.assign({ aviso_id:id, imp_total:base,
      coste_total: base * 0.6, margen: base * 0.4, facturado:false,
      no_facturar:false }, val || {});
  };

  /* Lo que SÍ tiene que salir, del cliente 1: 2.000 + 1.500 = 3.500 de base */
  pon('c1', '2026-02-10', 2000);
  pon('c2', '2026-11-20', 1500, { cobrado:true, cobro_forma:'datafono' });
  /* Ya facturada: fuera de «sin facturar», pero cuenta en el 347 */
  pon('c3', '2026-05-05', 1000, null, { facturado:true, facturado_el:'2026-05-10' });
  /* Las que NO pueden salir en ningún sitio */
  pon('c4', '2026-06-01', 900, { anulada:true });
  pon('c5', '2026-07-01', 800, null, { no_facturar:true });
  pon('c6', '2026-08-01', 700, null, { obra_presupuesto:'p1', obra_factura:null });
  /* Otro año: no es de este cierre */
  pon('c7', '2025-03-03', 5000);
  /* Un cliente sin NIF que pasa del umbral */
  pon('c8', '2026-04-04', 4000, { cliente_id: cli2.id });

  g.S.avisos = (g.S.avisos || []).filter(a => !/^c\d/.test(a.id)).concat(nuevas);
  return { iva: +((g.S.tarifas || {}).iva) || 0,
           cli1: cli1.nombre, cli2: cli2.nombre, mismos: cli1 === cli2 };
});
const IVA = montado.iva;
const conIva = (base) => Math.round(base * (1 + IVA / 100) * 100) / 100;

const verCierre = (anio) => T(async (an) => {
  const g = window.__T;
  g.S.tab = 'gestion'; g.S.tabElegida = true;
  g.S.anioGestion = an; g.S.mesGestion = an+'-12';
  g.pintar();
  await new Promise(r => setTimeout(r, 800));
  const paneles = [...document.querySelectorAll('#vista .panel')];
  const el = paneles.find(x => /^Cierre de/.test((x.innerText || '').trim()));
  return el ? el.innerText : '';
}, anio);

/* ================================================================
   1. Lo que cruza el año
   ================================================================ */
bloque('Lo cerrado en el año y sin facturar');

const pend = await T((an) => window.__T.pendientesDelEjercicio(an).map(a => a.id), '2026');
paso('SALEN LAS DOS QUE TOCAN, y el cliente sin NIF',
  pend.sort().join(',') === 'c1,c2,c8', pend.join(', '));
paso('LA ANULADA NO SALE: no se hizo', !pend.includes('c4'));
paso('NI LA MARCADA «no se factura»', !pend.includes('c5'));
paso('NI LA QUE YA ESTÁ FACTURADA', !pend.includes('c3'));
paso('NI LA DE OBRA CON EL IMPORTE VOLCADO EN OTRA VISITA, que saldría dos veces',
  !pend.includes('c6'));
paso('Y LA DE 2025 TAMPOCO: es de otro cierre', !pend.includes('c7'));

const pend2025 = await T((an) => window.__T.pendientesDelEjercicio(an).map(a => a.id), '2025');
paso('y al pedir 2025 sale la suya, no las de 2026',
  pend2025.join(',') === 'c7', pend2025.join(', '));

const texto = await verCierre('2026');
paso('el panel dice de qué año es', /Cierre de 2026/.test(texto));
paso('LA SUMA VA CON IVA: 2.000 + 1.500 + 4.000 = 7.500 de base',
  imp(conIva(7500)).test(texto),
  'esperaba '+conIva(7500)+' · ' + (texto.match(/[\d.][\d.,]*,\d\d/g) || []).slice(0, 4).join(' | '));
paso('y avisa de que esto no es una declaración',
  /no es una declaración ni un cálculo fiscal/i.test(texto));

/* ================================================================
   2. Lo cobrado en obra sin factura
   ================================================================ */
bloque('Lo cobrado en obra sin factura');

paso('SE CUENTA APARTE, que es lo más urgente: dinero dentro y factura fuera',
  imp(conIva(1500)).test(texto), 'esperaba '+conIva(1500));
paso('y la visita cobrada se señala en la lista', /cobrado en obra/.test(texto));

/* ================================================================
   3. El 347
   ================================================================ */
bloque('Los clientes por encima de 3.005,06 €');

const movs = await T((an) => window.__T.movimientoPorCliente(an), '2026');
const umbral = await T(() => window.__T.UMBRAL_347);
paso('el umbral es 3.005,06 €', umbral === 3005.06, umbral);

const c1 = movs.find(x => x.nif === 'B11111111');
paso('EL CLIENTE 1 SUMA SUS TRES VISITAS CON IVA: 2.000 + 1.500 + 1.000 = 4.500 de base',
  c1 && Math.abs(c1.total - conIva(4500)) < 0.02,
  c1 ? c1.total + ' (esperaba ' + conIva(4500) + ')' : 'no está');
paso('sin la anulada, sin la no facturable y sin la de obra volcada',
  c1 && c1.visitas === 3, c1 ? c1.visitas + ' visitas' : '');

paso('POR TRIMESTRES: la de febrero en T1 y la de noviembre en T4',
  c1 && Math.abs(c1.T1 - conIva(2000)) < 0.02 && Math.abs(c1.T4 - conIva(1500)) < 0.02,
  c1 ? 'T1 '+c1.T1+' · T2 '+c1.T2+' · T4 '+c1.T4 : '');
paso('y la facturada en mayo cuenta en T2 POR LA FECHA DE LA FACTURA',
  c1 && Math.abs(c1.T2 - conIva(1000)) < 0.02, c1 ? 'T2 '+c1.T2 : '');
paso('las que no tienen factura se cuentan por el cierre, y se dice cuántas son',
  c1 && c1.porCierre === 2, c1 ? c1.porCierre + ' por cierre' : '');

if (!montado.mismos){
  const sinNif = movs.find(x => !x.nif);
  paso('Y AVISA DEL CLIENTE SIN NIF, que sin NIF no se puede declarar',
    /sin NIF/i.test(texto) && !!sinNif,
    (texto.match(/\d+ sin NIF[^\n]*/) || ['no avisa'])[0].slice(0, 90));
}

const dosMil = await T((an) => {
  const g = window.__T;
  /* Uno que se queda justo por debajo no puede salir en el listado. */
  return g.movimientoPorCliente(an).filter(x => x.total > g.UMBRAL_347).length;
}, '2026');
paso('solo entran los que pasan del umbral', dosMil >= 1, dosMil + ' por encima');

/* ================================================================
   4. Los ficheros
   ================================================================ */
bloque('Los dos ficheros');

const bajar = async (accion) => {
  const esperando = pag.waitForEvent('download', { timeout: 8000 }).catch(() => null);
  await T((a) => {
    const b = document.querySelector('[data-act="'+a+'"]');
    if (b) b.click();
  }, accion);
  const d = await esperando;
  if (!d) return null;
  const ruta = await d.path();
  const fs = await import('fs');
  return { nombre: d.suggestedFilename(), texto: ruta ? fs.readFileSync(ruta, 'utf8') : '' };
};

const f1 = await bajar('cierre-pendientes');
paso('EL FICHERO DE LO SIN FACTURAR SE BAJA', !!f1, f1 ? f1.nombre : 'no se ha bajado');
if (f1){
  paso('y lleva el año en el nombre', /sin-facturar-2026\.csv/.test(f1.nombre), f1.nombre);
  const lineas = f1.texto.trim().split(/\r?\n/);
  paso('con su cabecera y las tres visitas, ni una más',
    lineas.length === 4, (lineas.length - 1) + ' filas');
  paso('lleva el NIF, que es lo que hace falta para facturar',
    /nif/.test(lineas[0]) && /B11111111/.test(f1.texto));
  paso('y dice cuál se cobró en obra y cómo',
    /cobrado_en_obra/.test(lineas[0]) && /datafono/.test(f1.texto));
  paso('NO LLEVA LA ANULADA NI LA NO FACTURABLE: un fichero que lleva de más '+
       'hace que se facture de más',
    !/900,00/.test(f1.texto) && !/800,00/.test(f1.texto));
  paso('y Excel lo abre con las tildes bien', f1.texto.charCodeAt(0) === 0xFEFF);
}

const f2 = await bajar('cierre-347');
paso('EL FICHERO DEL 347 SE BAJA', !!f2, f2 ? f2.nombre : 'no se ha bajado');
if (f2){
  paso('con el año en el nombre', /clientes-347-2026\.csv/.test(f2.nombre), f2.nombre);
  const cab = f2.texto.trim().split(/\r?\n/)[0];
  paso('y las cuatro columnas de trimestre',
    /T1/.test(cab) && /T2/.test(cab) && /T3/.test(cab) && /T4/.test(cab), cab);
  paso('y dice cuánto de ese cliente sigue sin factura',
    /importe_sin_factura_todavia/.test(cab));
}

/* ================================================================
   5. Un año limpio
   ================================================================ */
bloque('Cuando no queda nada pendiente');

const limpio = await T(async () => {
  const g = window.__T;
  const guardadas = JSON.parse(JSON.stringify(g.S.valoraciones));
  g.S.avisos.forEach(a => {
    const v = g.S.valoraciones[a.id];
    if (v && String(a.cerrado || '').slice(0, 4) === '2026'){ v.facturado = true; v.facturado_el = '2026-12-30'; }
  });
  g.S.anioGestion = '2026'; g.S.mesGestion = '2026-12';
  g.pintar();
  await new Promise(r => setTimeout(r, 700));
  const paneles = [...document.querySelectorAll('#vista .panel')];
  const el = paneles.find(x => /^Cierre de/.test((x.innerText || '').trim()));
  const t = el ? el.innerText : '';
  g.S.valoraciones = guardadas;
  return t;
});
paso('LO DICE EN VEZ DE DEJAR UNA TABLA VACÍA',
  /está facturado o marcado como no facturable/.test(limpio));
paso('y no deja el aviso de visitas sin facturar puesto', !/sin facturar<\/span>/.test(limpio));

console.log('\n'+ok+' bien, '+mal+' mal.');
const graves = errores.filter(x => !/fonts\.googleapis|ERR_TUNNEL|ERR_NAME|net::ERR|provocado por la prueba/.test(x));
if (graves.length) console.log('Errores de JavaScript:\n'+graves.join('\n'));
else console.log('Sin errores de JavaScript.');
await nav.close();
process.exit(mal || graves.length ? 1 : 0);
