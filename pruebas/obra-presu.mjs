/* ================================================================
   obra-presu.mjs — la obra vendida se factura una vez, no por visita.
                                                      28-11-2026

   DE DÓNDE SALE
   David, 25-11-2026, confirmado el 28-11-2026:

     1. La obra presupuestada se factura una vez, no por visita.
     2. El material y las horas se vuelcan en la última visita.
     3. Aviso cuando no quedan asistencias abiertas.
     4. Demasías: lo que se hizo de más sale aparte, y lo que venía en
        la oferta no se vuelve a cobrar.
     5. Una sola lista de pendiente de facturar, con marca de origen.

   LO QUE SE VIGILA AQUÍ, Y POR QUÉ CADA COSA

     · Que la obra sea la obra entera: la visita vendida y el remate
       que cuelga de ella. El remate no lleva presupuesto_id, lleva
       instalacion_id, y si la pantalla no sube ese escalón, el remate
       se queda fuera de la obra y su material no se cobra.
     · Que en «Pendiente de facturar» la obra sea UNA línea. Las
       visitas que van a cero no pueden salir sueltas: quien factura
       vería tres visitas de la misma obra a 0 € y no sabría qué son.
     · Que esa línea diga de dónde viene, con su referencia.
     · Que al apuntar la factura se marquen TODAS las visitas de la
       obra, no solo la que lleva el importe. Si no, las demás se
       quedan para siempre como cerradas y sin facturar, que es
       mentira y ensucia el informe del mes.
     · Que el parte de una visita de obra pregunte lo suyo: qué
       material venía en la oferta y cuántas horas fueron de más.
     · Y que en una visita suelta NO pregunte nada de eso: una casilla
       de más en un parte que no la necesita es una casilla que se
       marca sin leer.

   Los importes NO se calculan aquí: los calcula el servidor y se
   prueban en pruebas/sql/obra-presupuestada-pruebas.sql, con números
   a mano. Esto es la pantalla.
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
const ctx = await nav.newContext({ viewport:{width:1320,height:2600},
  locale:'es-ES', timezoneId:'Europe/Madrid' });
await ctx.addInitScript(a => { window.__AJUSTES = a; }, ajustes);
await ctx.addInitScript(() => {
  window.__PARCHE = db => {
    db.tarifas = [{ id:1, precio_hora:45, coste_hora:25, minimo_horas:1,
                    desplazamiento_fijo:30, precio_km:0.45, coste_km:0.2,
                    recargo_material:40, iva:21 }];
    const p = db.puertas[0];
    const cuando = d => { const x = new Date(); x.setHours(12,0,0,0);
                          x.setDate(x.getDate() - d); return x.toISOString(); };

    /* El presupuesto vendido: 1.000 € sin IVA, ya convertido en trabajo */
    db.presupuestos = db.presupuestos || [];
    db.presupuestos.push({ id:'ob-presu', referencia:'PR-9001', titulo:'Seccional del garaje',
      cliente_id:p.cliente_id, puerta_id:p.id, estado:'convertido', base:1000,
      tipo_iva:21, total:1210, convertido_aviso:'ob-v1', fecha:cuando(20) });

    const base = { prioridad:'normal', tecnico_id:'usuario-admin', cliente_id:p.cliente_id,
      puerta_id:p.id, ruta:'ruta1', estado:'cerrado' };

    /* La visita que nació del presupuesto, cerrada hace cinco días */
    db.avisos.push(Object.assign({}, base, { id:'ob-v1', tipo:'instalacion',
      descripcion:'Montar la seccional', trabajo:'Montada',
      presupuesto_id:'ob-presu', horas:8, num_tecnicos:2,
      cerrado:cuando(5), creado:cuando(20), cerrado_por:'Juan el técnico' }));

    /* Y el remate, cerrado ayer: es el que lleva la factura de la obra */
    db.avisos.push(Object.assign({}, base, { id:'ob-v2', tipo:'puesta_servicio',
      descripcion:'Faltaba la corriente', trabajo:'Puesta en marcha',
      instalacion_id:'ob-v1', repercutible:true, horas:2, num_tecnicos:1,
      horas_demasia:1, cerrado:cuando(1), creado:cuando(4), cerrado_por:'Juan el técnico' }));

    /* Una visita suelta, para comprobar que a ella no le cambia nada */
    db.avisos.push(Object.assign({}, base, { id:'ob-suelta', tipo:'averia',
      subtipo:'averia', descripcion:'No cerraba', trabajo:'Arreglado', horas:2,
      cerrado:cuando(3), creado:cuando(4), cerrado_por:'Juan el técnico' }));

    /* Lo que dejó escrito el servidor al volcar la obra: la última lleva
       1.000 pactados + 90 de más, y la primera va a cero. */
    db.valoraciones.push({ aviso_id:'ob-v1', imp_mano_obra:720, imp_desplazamiento:30,
      imp_materiales:140, imp_total:0, coste_total:430, margen:-430, facturado:false,
      no_facturar:false, imp_manual:0, manual_por:'obra',
      manual_nota:'Va en la factura de la obra PR-9001',
      obra_presupuesto:'ob-presu', obra_factura:false, revisado_en:cuando(2) });
    db.valoraciones.push({ aviso_id:'ob-v2', imp_mano_obra:90, imp_desplazamiento:30,
      imp_materiales:150, imp_total:1090, coste_total:175, margen:915, facturado:false,
      no_facturar:false, imp_manual:1090, manual_por:'obra',
      manual_nota:'Obra PR-9001: 1000.00 € pactados + 90.00 € de más',
      obra_presupuesto:'ob-presu', obra_factura:true, revisado_en:cuando(2) });
    /* revisado_en en las tres: sin eso se quedan en «Por revisar» y no llegan a
       «Cerrados», que es donde se factura desde el 30-11-2026. (10-12-2026) */
    db.valoraciones.push({ aviso_id:'ob-suelta', imp_mano_obra:90, imp_desplazamiento:30,
      imp_materiales:0, imp_total:120, coste_total:80, margen:40, facturado:false,
      no_facturar:false, revisado_en:cuando(2) });

    /* Material del remate: uno de la oferta y uno de más */
    db.articulos.push({ id:'art-cuadro', descripcion:'Cuadro de maniobra', unidad:'ud',
      coste:100, activo:true });
    db.catalogo = db.articulos;
    db.materiales.push({ id:'ob-m1', aviso_id:'ob-v2', articulo_id:'art-cuadro',
      descripcion:'Cuadro de maniobra', cantidad:1, coste:100, precio:140, de_oferta:true });
    db.materiales.push({ id:'ob-m2', aviso_id:'ob-v2', descripcion:'Banda de más',
      cantidad:1, coste:30, precio:50, de_oferta:false });
    /* Lo que la oficina apuntó al convertir el presupuesto: esto ES lo ofertado */
    db.materiales_previstos = db.materiales_previstos || [];
    db.materiales_previstos.push({ id:'ob-p1', aviso_id:'ob-v2', articulo_id:'art-cuadro',
      descripcion:'Cuadro de maniobra', cantidad:1, nota:'Del presupuesto PR-9001' });
  };
});
const pag = await ctx.newPage();
pag.on('pageerror', e => errores.push('JS: '+e.message));
pag.on('console', m => { if (m.type() === 'error') errores.push('consola: '+m.text()); });
await pag.goto(URL_APP);
await pag.waitForFunction(() => window.__T && window.__T.S && window.__T.S.perfil, null, { timeout: 30000 });
await pag.waitForTimeout(1500);

let ok = 0, mal = 0;
const paso = (t, bien, extra='') => { bien ? ok++ : mal++;
  console.log((bien?'  OK  ':' FALLA ')+t+(extra!==''&&extra!==undefined?' → '+String(extra):'')); };
const bloque = t => console.log('\n· '+t);
const T = (f, arg) => arg === undefined ? pag.evaluate(f) : pag.evaluate(f, arg);

/* ================================================================
   1. La obra es la obra entera
   ================================================================ */
bloque('1. Qué visitas son de la obra');

const laObra = await T(() => {
  const g = window.__T;
  const v1 = g.S.avisos.find(x => x.id === 'ob-v1');
  const v2 = g.S.avisos.find(x => x.id === 'ob-v2');
  const su = g.S.avisos.find(x => x.id === 'ob-suelta');
  return {
    sinSql: !!g.S.sinObraPresu,
    deV1: (g.presuDeObra(v1) || {}).referencia || null,
    deV2: (g.presuDeObra(v2) || {}).referencia || null,
    deSuelta: (g.presuDeObra(su) || {}).referencia || null,
    cuantas: g.avisosDeObra('ob-presu').map(x => x.id).sort().join(','),
  };
});
paso('la base tiene las columnas de la obra', !laObra.sinSql);
paso('la visita vendida es de la obra', laObra.deV1 === 'PR-9001', laObra.deV1);
paso('y el remate también, aunque cuelgue por la instalación',
  laObra.deV2 === 'PR-9001', laObra.deV2);
paso('una visita suelta no es de ninguna obra', laObra.deSuelta === null, laObra.deSuelta);
paso('la obra son sus dos visitas', laObra.cuantas === 'ob-v1,ob-v2', laObra.cuantas);

/* ================================================================
   2. La obra se cuenta una sola vez en lo que falta por facturar
   ================================================================ */
bloque('2. La obra se cuenta una vez');

/* ---- El panel se mudó el 30-11-2026, y esto se quedó mirando al hueco ----
   DAVID, 30-11-2026: «en cerrada se deben dar las cuatro funciones o botones que
   tiene pendiente de facturar.» Se hizo: el panel «Pendiente de facturar» de
   Gestión desapareció y su trabajo está en Realizadas, sección «Cerrados». Esta
   comprobación siguió buscándolo en Gestión y llevaba diez días en rojo,
   encontrada el 10-12-2026 al pasar la suite entera.

   Lo que fija es lo mismo: las visitas de una obra vendida con presupuesto no se
   cuentan una por una en lo que falta por facturar, porque su importe está
   volcado en la última. En la lista siguen saliendo todas, porque esa pantalla es
   el historial de lo que se ha hecho. */
const gestion = await T(async () => {
  const g = window.__T;
  g.S.tab = 'realizadas';
  g.pintar();
  await new Promise(r => setTimeout(r, 1500));
  const paneles = [...document.querySelectorAll('#vista .panel')]
    .filter(p => !p.classList.contains('eq-indice'));
  const pf = paneles.find(p => {
    const h = p.querySelector('.panel-h h2');
    return h && h.textContent.trim().indexOf('Cerrados') === 0;
  });
  if (!pf) return { sinPanel:true };
  const html = pf.innerHTML;
  return {
    html, texto: pf.innerText,
    pendientes: (pf.innerText.match(/(\d+) sin facturar, ([\d.,]+)/) || []).slice(1).join(' · '),
    tieneV1: /data-id="ob-v1"/.test(html),
    tieneV2: /data-id="ob-v2"/.test(html),
    tieneSuelta: /data-id="ob-suelta"/.test(html),
  };
});
paso('la sección donde se factura está', !gestion.sinPanel);
paso('la visita que lleva la factura de la obra sale', gestion.tieneV2);
/* Antes, en el panel de pendientes de Gestión, la visita volcada a cero NO
   salía: habría parecido una visita más que facturar. En Cerrados sí sale, y lo
   dice el propio código de esa pantalla: es el historial de lo que se ha hecho y
   una visita no desaparece de él por haberse volcado. Lo que la distingue es que
   no cuenta en lo que falta por facturar, que es la comprobación de abajo. */
paso('la que va a cero sale en el historial, porque se hizo',
  gestion.tieneV1);
paso('y una visita suelta sigue saliendo como siempre', gestion.tieneSuelta);
/* El panel de Gestión agrupaba las visitas de una obra en UNA LÍNEA que decía
   «Obra PR-9001 · 2 visitas». La pantalla de Cerrados no agrupa: lista las
   visitas, porque es el historial de lo que se ha hecho y una visita no
   desaparece de él. Lo que sigue haciendo falta, y es lo que se comprueba ahora,
   es que la obra se cuente UNA SOLA VEZ en lo que falta por facturar: 1.090 € de
   la obra y 120 € de la visita suelta, no los 1.210 € sumados dos veces ni los
   0 € de la visita volcada. */
/* El separador de miles se acepta o no: el eur() del navegador del banco no lo
   pone y el de un móvil sí. Lo que importa es la cifra. */
paso('lo que falta por facturar cuenta la obra una vez y la suelta otra',
  /^2 · 1\.?210,00$/.test(gestion.pendientes),
  gestion.pendientes || gestion.texto.slice(0,70));
paso('y cada visita dice a qué obra pertenece', /PR-9001/.test(gestion.texto),
  (gestion.texto.match(/[^\n]*PR-9001[^\n]*/) || [''])[0].slice(0, 70));
/* El aviso de «valoradas en 0 €» no puede saltar por las visitas de una obra:
   esas van a cero a propósito. */
paso('no se queja de las visitas a cero de la obra',
  !/valorada.{0,20}en 0/i.test(gestion.texto),
  (gestion.texto.match(/valorada[^\n]*/i) || [''])[0].slice(0, 70));

/* ================================================================
   3. Facturar la obra marca todas sus visitas
   ================================================================ */
bloque('3. Apuntar la factura');

const factura = await T(async () => {
  const g = window.__T;
  g.dlgFacturar('ob-v2');
  await new Promise(r => setTimeout(r, 800));
  const ref = document.getElementById('fa-ref');
  if (!ref) return { sinDlg:true };
  ref.value = 'F-2026-0300';
  const form = document.getElementById('dlg-form');
  form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit', { cancelable:true }));
  await new Promise(r => setTimeout(r, 2500));
  const v1 = g.valoracionDe('ob-v1') || {};
  const v2 = g.valoracionDe('ob-v2') || {};
  const su = g.valoracionDe('ob-suelta') || {};
  return { v1f: !!v1.facturado, v1ref: v1.factura_ref || null,
           v2f: !!v2.facturado, v2ref: v2.factura_ref || null,
           suf: !!su.facturado };
});
paso('la visita que lleva el importe queda facturada', factura.v2f, factura.v2ref);
paso('y la otra visita de la obra también: es la misma factura',
  factura.v1f && factura.v1ref === 'F-2026-0300', factura.v1ref);
paso('la visita suelta no se toca', !factura.suf);

/* ================================================================
   4. El parte de una visita de obra pregunta lo suyo
   ================================================================ */
bloque('4. Lo que pregunta el parte');

const parteObra = await T(async () => {
  const g = window.__T;
  g.dlgCierre('ob-v2');
  await new Promise(r => setTimeout(r, 1200));
  const form = document.getElementById('dlg-form');
  const html = form ? form.innerHTML : '';
  const dem = document.getElementById('z-demasia');
  /* Y la casilla del material: se pinta una fila nueva para verla */
  const fila = g.filaMaterial({ descripcion:'Prueba', cantidad:1, unidad:'ud' });
  const cerrar = document.querySelector('#dlg .pie .btn.plana');
  return { hayDemasia: !!dem, valor: dem ? dem.value : null,
           hayCasilla: /mat-oferta/.test(fila), html: html.slice(0, 0) };
});
paso('pregunta cuántas horas fueron de más', parteObra.hayDemasia);
paso('y trae la que ya estaba apuntada', parteObra.valor === '1', parteObra.valor);
paso('y el material lleva la casilla de «iba en el presupuesto»', parteObra.hayCasilla);

/* Lo que la oficina apuntó al convertir el presupuesto es, literalmente, lo
   ofertado: si el técnico apunta ese mismo material, la casilla viene marcada
   sola. Sin esto, el material de la oferta se cobraría dos veces cada vez que
   a alguien se le olvidara marcarla. */
const marcadoSolo = await T(() => {
  const g = window.__T;
  const previsto = g.filaMaterial({ descripcion:'Cuadro de maniobra', cantidad:1,
    unidad:'ud', articulo_id:'art-cuadro' });
  const nuevo = g.filaMaterial({ descripcion:'Tornillería', cantidad:1, unidad:'ud' });
  const guardadoSinMarcar = g.filaMaterial({ id:'ob-m2', descripcion:'Banda de más',
    cantidad:1, unidad:'ud', de_oferta:false });
  const marcada = h => /class="mat-oferta" checked/.test(h);
  return { previsto: marcada(previsto), nuevo: marcada(nuevo),
           guardado: marcada(guardadoSinMarcar) };
});
paso('un material que venía en el presupuesto se marca solo', marcadoSolo.previsto);
paso('y uno que no venía, no', !marcadoSolo.nuevo);
paso('una línea ya guardada manda lo que diga ella, no la propuesta',
  !marcadoSolo.guardado);

const parteSuelto = await T(async () => {
  const g = window.__T;
  if (typeof g.cerrarDlg === 'function') g.cerrarDlg();
  await new Promise(r => setTimeout(r, 400));
  g.dlgCierre('ob-suelta');
  await new Promise(r => setTimeout(r, 1200));
  const dem = document.getElementById('z-demasia');
  const fila = g.filaMaterial({ descripcion:'Prueba', cantidad:1, unidad:'ud' });
  if (typeof g.cerrarDlg === 'function') g.cerrarDlg();
  return { hayDemasia: !!dem, hayCasilla: /mat-oferta/.test(fila) };
});
paso('en una visita suelta no pregunta por las horas de más', !parteSuelto.hayDemasia);
paso('ni enseña la casilla del presupuesto', !parteSuelto.hayCasilla);

/* ================================================================
   5. La valoración explica por qué una visita vale cero
   ================================================================ */
bloque('5. Lo que se lee en la valoración');

const valoracion = await T(async () => {
  const g = window.__T;
  const a1 = g.S.avisos.find(x => x.id === 'ob-v1');
  const a2 = g.S.avisos.find(x => x.id === 'ob-v2');
  const texto = h => String(h || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  return { v1: texto(g.dlgValoracionHTML ? g.dlgValoracionHTML(a1) : ''),
           v2: texto(g.dlgValoracionHTML ? g.dlgValoracionHTML(a2) : ''),
           hayFuncion: typeof g.dlgValoracionHTML === 'function' };
});
if (valoracion.hayFuncion){
  paso('la que va a cero dice que la obra se factura una sola vez',
    /una sola vez/i.test(valoracion.v1));
  paso('y la que paga dice que lleva la factura de toda la obra',
    /factura de.{0,10}toda la obra/i.test(valoracion.v2));
} else {
  /* El HTML de la valoración se arma dentro del diálogo y no hay función
     suelta que devolverlo: se comprueba abriendo el diálogo. */
  const abierto = await T(async () => {
    const g = window.__T;
    g.dlgValoracion ? g.dlgValoracion('ob-v1') : null;
    await new Promise(r => setTimeout(r, 900));
    const t = (document.getElementById('dlg') || document.body).innerText;
    if (typeof g.cerrarDlg === 'function') g.cerrarDlg();
    return t;
  });
  paso('la que va a cero explica que la obra se factura una sola vez',
    /una sola vez/i.test(abierto), (abierto.match(/una sola vez[^\n]*/i) || [''])[0].slice(0, 60));
}

console.log('');
console.log(ok+' bien, '+mal+' mal.');
/* Las fuentes de Google no cargan en el banco porque no hay salida a internet.
   Es ruido del entorno, no de la aplicación, y se filtra como en las demás. */
const graves = errores.filter(x => !/fonts\.googleapis|ERR_TUNNEL|ERR_NAME|net::ERR/.test(x));
if (graves.length){
  console.log('Errores de JavaScript:');
  [...new Set(graves)].slice(0, 8).forEach(e => console.log('   '+e));
} else console.log('Sin errores de JavaScript.');
await nav.close();
process.exit(mal || graves.length ? 1 : 0);
