/* ================================================================
   retoques2.mjs — los tres retoques del 26-12-2026.

   De la lista que David mandó usando la aplicación:

     1. «Necesito poder duplicar puertas. Tengo clientes con puertas
        iguales, cambiando solo número de serie, medidas, etc.»
     3. «Si damos de alta una puerta puedo o debo elegir número (QR)
        y si esa puerta se crea a través de un SAT el número se pone
        automáticamente. Debe de ser siempre automático, asignándose
        el siguiente número libre.»
     5. «Un detalle en la carga de datos de puertas es en la parte
        del motor: normalmente el valor de potencia los fabricantes
        dan ese valor en Newton o en Vatios. Y ahora lo pide en kg.»

   Los tres tenían algo en común: la aplicación ya hacía la mitad y
   la hacía distinto según por dónde entrases.

   Lo que fija:
     1. Que desde la ficha de una puerta se puede sacar otra igual.
     2. Que la copia trae lo del modelo y NO lo que identifica a esa
        puerta ni lo que alguien midió en ella.
     3. Que la copia nace en servicio, aunque se copie de una
        archivada.
     4. Que al dar de alta viene puesta la primera etiqueta libre.
     5. Que en una ficha que ya existe la etiqueta no se toca.
     6. Que se puede cambiar: las pegatinas son físicas.
     7. Que la potencia se pide con su unidad, W o N.
     8. Que el arrastre en kg ya no se pide pero no se borra.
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
   1. Otra igual que esta
   ================================================================ */
bloque('Duplicar una puerta');

const molde = await T(() => {
  const g = window.__T;
  const pu = g.S.puertas.find(x => x.codigo) || g.S.puertas[0];
  /* Una puerta con de todo: datos del modelo, medidas suyas y lo que la
     identifica. Así se ve qué viaja y qué se queda. */
  Object.assign(pu, {
    tipo:'Seccional', uso:'Industrial', marca:'Hörmann', modelo:'SPU F42',
    ancho_mm:4000, alto_mm:4500, dintel_mm:600,
    arrastre_kg:800, potencia:650, potencia_unidad:'W',
    matricula:'nº 4471-2019', ubicacion:'Muelle 2', num_serie:'SR-55',
    peso_kg:320, vueltas_muelle:7,
    ultima_revision:'2026-06-01', proxima_revision:'2027-06-01',
    notas:'Le cuesta arrancar en frío',
    archivada:true, archivada_motivo:'prueba',
  });
  const m = g.moldeDePuerta(pu);
  return { m, codigoOrigen: pu.codigo,
           copiado: (m.__copiado || []).map(x => x[0]) };
});
paso('lo que define al MODELO se copia',
  molde.m.tipo === 'Seccional' && molde.m.marca === 'Hörmann' && molde.m.modelo === 'SPU F42');
paso('y los datos del motor también: es el mismo motor',
  molde.m.potencia === 650 && molde.m.potencia_unidad === 'W' && molde.m.arrastre_kg === 800);
paso('LO QUE IDENTIFICA A ESA PUERTA NO SE COPIA: etiqueta, matrícula y sitio',
  !molde.m.codigo && !molde.m.matricula && !molde.m.ubicacion && !molde.m.num_serie,
  [molde.m.codigo, molde.m.matricula, molde.m.ubicacion].filter(Boolean).join(' / ') || '(ninguno)');
paso('ni lo que alguien MIDIÓ en ella: el peso y las vueltas de muelle',
  !molde.m.peso_kg && !molde.m.vueltas_muelle,
  [molde.m.peso_kg, molde.m.vueltas_muelle].filter(Boolean).join(' / ') || '(ninguno)');
paso('ni sus fechas de revisión, que son de su historia',
  !molde.m.ultima_revision && !molde.m.proxima_revision);
paso('ni sus observaciones', !molde.m.notas);
paso('LA COPIA NACE EN SERVICIO, aunque se copie de una archivada',
  molde.m.archivada !== true && !molde.m.archivada_motivo,
  String(molde.m.archivada));
paso('y nace operativa', molde.m.estado === 'operativa', molde.m.estado);
paso('se dice de qué puerta viene', molde.m.__copiadaDe === molde.codigoOrigen,
  molde.m.__copiadaDe);
paso('y qué se ha copiado, para poder repasarlo',
  molde.copiado.includes('Tipo') && molde.copiado.includes('Marca'),
  molde.copiado.join(', '));

const boton = await T(async () => {
  const g = window.__T;
  const pu = g.S.puertas.find(x => x.codigo) || g.S.puertas[0];
  g.dlgPuerta(pu.id);
  await new Promise(r => setTimeout(r, 1200));
  const html = (document.getElementById('dlg-form') || {}).innerHTML || '';
  g.cerrarDlg();
  await new Promise(r => setTimeout(r, 200));
  /* Y en una puerta nueva no tiene sentido: no hay nada que copiar todavía */
  g.dlgPuerta(null);
  await new Promise(r => setTimeout(r, 1200));
  const htmlNueva = (document.getElementById('dlg-form') || {}).innerHTML || '';
  g.cerrarDlg();
  return { enFicha: html.includes('data-act="puerta-copiar"'),
           enNueva: htmlNueva.includes('data-act="puerta-copiar"') };
});
paso('DESDE LA FICHA DE CUALQUIER PUERTA se puede sacar otra igual',
  boton.enFicha === true);
paso('y en un alta nueva no se ofrece: no hay nada que copiar',
  boton.enNueva === false);

/* ================================================================
   2. La etiqueta viene puesta
   ================================================================ */
bloque('El número QR');

const etiqueta = await T(async () => {
  const g = window.__T;
  const libres = g.etiquetasLibres().map(e => e.codigo);
  g.dlgPuerta(null);
  await new Promise(r => setTimeout(r, 1200));
  const sel = document.getElementById('f-cod');
  const puesta = sel ? sel.value : '(no hay campo)';
  const sePuedeCambiar = sel ? sel.options.length > 1 : false;
  /* La pista se busca desde la caja del campo, no desde el padre directo: la
     aplicación convierte los desplegables largos en combos con buscador y eso
     mete el select dentro de otro contenedor. */
  const caja = sel && sel.closest ? sel.closest('.campo') : null;
  const pista = caja ? (caja.querySelector('.pista') || {}).textContent || '' : '';
  g.cerrarDlg();
  await new Promise(r => setTimeout(r, 200));
  /* Y en una ficha que ya existe, la suya y no otra */
  const pu = g.S.puertas.find(x => x.codigo);
  g.dlgPuerta(pu.id);
  await new Promise(r => setTimeout(r, 1200));
  const selEx = document.getElementById('f-cod');
  const laSuya = selEx ? selEx.value : '';
  g.cerrarDlg();
  return { libres, puesta, sePuedeCambiar, pista, laSuya, suyaDeVerdad: pu.codigo };
});
paso('AL DAR DE ALTA VIENE PUESTA LA PRIMERA LIBRE, sin tener que elegirla',
  etiqueta.puesta === etiqueta.libres[0], etiqueta.puesta+' (libre: '+etiqueta.libres[0]+')');
paso('y se puede cambiar: las pegatinas son físicas y se pega la que se lleva',
  etiqueta.sePuedeCambiar === true);
paso('y se dice que se puede', /se puede cambiar/i.test(etiqueta.pista), etiqueta.pista);
paso('EN UNA FICHA QUE YA EXISTE NO SE TOCA: su etiqueta es la suya',
  etiqueta.laSuya === etiqueta.suyaDeVerdad,
  etiqueta.laSuya+' / '+etiqueta.suyaDeVerdad);

/* ================================================================
   3. La potencia del motor
   ================================================================ */
bloque('El dato del motor');

const motor = await T(async () => {
  const g = window.__T;
  const pu = g.S.puertas.find(x => x.codigo);
  pu.tipo = 'Corredera'; pu.arrastre_kg = 800; pu.potencia = null; pu.potencia_unidad = null;
  g.dlgPuerta(pu.id);
  await new Promise(r => setTimeout(r, 1300));
  const campo = document.getElementById('f-potencia');
  const unidad = document.getElementById('f-potencia-u');
  const arrastre = document.getElementById('f-arrastre');
  const unidades = unidad ? [...unidad.options].map(o => o.value).filter(Boolean) : [];
  /* El arrastre ya no se pide: si está anotado se enseña y no se toca */
  const cajaArrastre = [...document.querySelectorAll('#dlg-form .campo')]
    .find(c => /Arrastre máximo/.test((c.querySelector('label') || {}).textContent || ''));
  const arrastreDesactivado = cajaArrastre
    ? !!(cajaArrastre.querySelector('input[disabled]')) : false;
  const arrastreSeVe = cajaArrastre
    ? /800/.test((cajaArrastre.querySelector('input') || {}).value || '') : false;
  g.cerrarDlg();
  return { hayCampo: !!campo, hayUnidad: !!unidad, unidades,
           arrastreEditable: !!arrastre, arrastreDesactivado, arrastreSeVe };
});
paso('SE PIDE LA POTENCIA, que es lo que viene en la placa', motor.hayCampo === true);
paso('con su unidad al lado', motor.hayUnidad === true);
paso('y las unidades son las que dan los fabricantes: W y N',
  JSON.stringify(motor.unidades) === JSON.stringify(['W','N']), motor.unidades.join(','));
paso('EL ARRASTRE EN KG YA NO SE PIDE', motor.arrastreEditable === false);
paso('pero lo anotado antes no se borra: se enseña y no se toca',
  motor.arrastreDesactivado === true && motor.arrastreSeVe === true);

const sinSql = await T(async () => {
  const g = window.__T;
  g.S.sinPotencia = true;
  const pu = g.S.puertas.find(x => x.codigo);
  g.dlgPuerta(pu.id);
  await new Promise(r => setTimeout(r, 1200));
  const hay = !!document.getElementById('f-potencia');
  g.cerrarDlg();
  const falta = (g.QUE_HACE_FALTA || []).find(x => x.marca === 'sinPotencia');
  g.S.sinPotencia = false;
  return { hay, falta: falta ? falta.fichero : '(no está en la lista)' };
});
paso('sin el SQL ejecutado el campo no sale, en vez de romper el alta',
  sinSql.hay === false);
paso('y se dice qué fichero falta', sinSql.falta === 'potencia-motor.sql', sinSql.falta);

/* ================================================================
   Final
   ================================================================ */
console.log('\n' + '='.repeat(50));
if (errores.length){
  console.log('ERRORES DE LA PÁGINA:');
  errores.slice(0, 10).forEach(e => console.log('  · '+e));
  mal += errores.length;
}
console.log('retoques2.mjs → ' + ok + ' bien, ' + mal + ' mal');
await nav.close();
process.exit(mal ? 1 : 0);
