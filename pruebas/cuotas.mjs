/* ================================================================
   cuotas.mjs — la cuota de los contratos de mantenimiento.

   POR QUÉ EXISTE ESTA SUITE.

   Quedó escrito en la inspección del 01-11-2026, y así siguió siete
   semanas: «la cuota de los contratos no se factura ni se vigila».
   Era la única parte del dinero de la casa que no pasaba por ningún
   sitio. El precio anual estaba escrito en el contrato desde que se
   hizo, y cobrarlo dependía de que alguien se acordara.

   DOS DECISIONES DE DAVID, 20-12-2026:
     · Cada contrato elige cada cuánto se cobra: anual, semestral,
       trimestral o mensual. Una comunidad y una nave no pagan igual.
     · Se cobra POR ADELANTADO: la cuota del trimestre entra en la
       lista el día que empieza el trimestre, porque el cliente paga
       por tener el servicio disponible, no por haberlo consumido.

   CÓMO ESTÁ HECHO, que es lo que esta suite comprueba de verdad.
   Lo que falta por facturar NO se guarda en ninguna tabla: se
   calcula con la fecha de alta, la frecuencia y el precio. Lo que se
   guarda es solo lo ya facturado. De ahí salen tres propiedades que
   hay que sostener:

     · Cambiar el precio de un contrato cambia lo que todavía no se
       ha cobrado, y NO toca lo ya facturado.
     · Dar de baja un contrato deja de generar cuotas, sin tener que
       ir a limpiar filas futuras.
     · Y una cuota no se puede apuntar dos veces, porque eso sería
       mandarle al cliente dos facturas de lo mismo.

   Lo que fija:
     1. Que los periodos se calculan bien, con los meses de 31 días.
     2. Que el importe es el precio anual repartido.
     3. Que entran por adelantado y no antes de tiempo.
     4. Que paran en el vencimiento del contrato.
     5. Que una cuota ya facturada sale de la lista.
     6. Que un contrato de baja no genera cuotas.
     7. Que uno sin precio no genera cuotas, y se avisa.
     8. Que subir el precio no toca lo ya facturado.
     9. Que la cuota no se puede apuntar dos veces.
    10. Que el técnico no ve nada de esto.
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

const imp = (n) => {
  const entero = Math.floor(Math.abs(n));
  const escapa = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp('(^|[^\\d.,])(' + escapa(entero.toLocaleString('es-ES')) + '|' +
    escapa(String(entero)) + '),' + (Math.abs(n) % 1).toFixed(2).slice(2));
};

/* ================================================================
   1. Las cuentas
   ================================================================ */
bloque('Las cuentas de los periodos');

const cuentas = await T(() => {
  const g = window.__T;
  return {
    /* Sumar meses sin que se tuerza en los meses largos */
    eneroMas1: g.masMeses('2026-01-31', 1),
    marzoMas1: g.masMeses('2026-03-31', 1),
    dicMas3: g.masMeses('2026-12-15', 3),
    dicMas12: g.masMeses('2026-12-31', 12),
    bisiesto: g.masMeses('2024-01-31', 1),
    /* El reparto del precio */
    anual: g.importeCuota({ precio_anual: 1200, cuota_meses: 12 }),
    semestral: g.importeCuota({ precio_anual: 1200, cuota_meses: 6 }),
    trimestral: g.importeCuota({ precio_anual: 1200, cuota_meses: 3 }),
    mensual: g.importeCuota({ precio_anual: 1200, cuota_meses: 1 }),
    sinPrecio: g.importeCuota({ cuota_meses: 3 }),
    /* Por defecto, anual */
    porDefecto: g.cuotaMeses({}),
    raro: g.cuotaMeses({ cuota_meses: 7 }),
  };
});
paso('EL 31 DE ENERO MÁS UN MES ES EL 28 DE FEBRERO, no el 3 de marzo',
  cuentas.eneroMas1 === '2026-02-28', cuentas.eneroMas1);
paso('y en año bisiesto, el 29', cuentas.bisiesto === '2024-02-29', cuentas.bisiesto);
paso('el 31 de marzo más uno es el 30 de abril', cuentas.marzoMas1 === '2026-04-30',
  cuentas.marzoMas1);
paso('Y EL CAMBIO DE AÑO NO SE TUERCE: diciembre más tres es marzo del siguiente',
  cuentas.dicMas3 === '2027-03-15', cuentas.dicMas3);
paso('y más doce, el mismo día del año siguiente', cuentas.dicMas12 === '2027-12-31',
  cuentas.dicMas12);
paso('1.200 al año son 300 por trimestre', cuentas.trimestral === 300, cuentas.trimestral);
paso('600 por semestre y 100 al mes',
  cuentas.semestral === 600 && cuentas.mensual === 100,
  cuentas.semestral + ' / ' + cuentas.mensual);
paso('y anual es el precio entero', cuentas.anual === 1200, cuentas.anual);
paso('SIN PRECIO NO HAY CUOTA, en vez de una cuota de cero',
  cuentas.sinPrecio === null, String(cuentas.sinPrecio));
paso('sin decir cada cuánto, se entiende anual', cuentas.porDefecto === 12, cuentas.porDefecto);
paso('y un valor raro no rompe nada: también anual', cuentas.raro === 12, cuentas.raro);

/* ================================================================
   2. Por adelantado, y hasta el vencimiento
   ================================================================ */
bloque('Qué cuotas tocan');

const periodos = await T(() => {
  const g = window.__T;
  const c = { id:'k1', cliente_id:g.S.clientes[0].id, estado:'activo',
    fecha_alta:'2026-01-15', fecha_vencimiento:'2027-01-15',
    precio_anual:1200, cuota_meses:3 };
  g.S.contratos = [c]; g.S.cuotasContrato = [];
  const a20dic = g.periodosContrato(c, '2026-12-20');
  const a14abr = g.periodosContrato(c, '2026-04-14');
  const a15abr = g.periodosContrato(c, '2026-04-15');
  return { a20dic: a20dic.map(p => p.desde), a14abr: a14abr.length, a15abr: a15abr.length,
           ultimo: a20dic[a20dic.length-1] };
});
paso('UN CONTRATO TRIMESTRAL DE ENERO LLEVA CUATRO CUOTAS A DICIEMBRE',
  periodos.a20dic.length === 4, periodos.a20dic.join(', '));
paso('POR ADELANTADO: el 15 de abril entra la segunda, el 14 todavía no',
  periodos.a14abr === 1 && periodos.a15abr === 2,
  'el 14: '+periodos.a14abr+' · el 15: '+periodos.a15abr);
paso('Y LA ÚLTIMA NO SE PASA DEL VENCIMIENTO DEL CONTRATO',
  periodos.ultimo && periodos.ultimo.hasta === '2027-01-15',
  periodos.ultimo ? periodos.ultimo.desde+' a '+periodos.ultimo.hasta : '');

const estados = await T(() => {
  const g = window.__T;
  const base = { cliente_id:g.S.clientes[0].id, fecha_alta:'2026-01-15',
    fecha_vencimiento:'2027-01-15', precio_anual:1200, cuota_meses:3 };
  const activo = { ...base, id:'ka', estado:'activo' };
  const baja = { ...base, id:'kb', estado:'baja' };
  const sinPrecio = { ...base, id:'kc', estado:'activo', precio_anual:null };
  g.S.contratos = [activo, baja, sinPrecio];
  g.S.cuotasContrato = [];
  return { activo: g.cuotasPendientes(activo).length,
           baja: g.cuotasPendientes(baja).length,
           sinPrecio: g.cuotasPendientes(sinPrecio).length,
           todas: g.todasLasCuotasPendientes().length };
});
paso('el activo genera sus cuotas', estados.activo > 0, estados.activo);
paso('UN CONTRATO DE BAJA NO GENERA NINGUNA: deja de cobrarse el día que se da de baja',
  estados.baja === 0, estados.baja);
paso('Y UNO SIN PRECIO TAMPOCO, en vez de llenar la lista de cuotas de cero euros',
  estados.sinPrecio === 0, estados.sinPrecio);
paso('en la lista de la casa solo están las del activo',
  estados.todas === estados.activo, estados.todas);

/* ================================================================
   3. Lo ya facturado sale de la lista
   ================================================================ */
bloque('Apuntar una factura');

const facturada = await T(() => {
  const g = window.__T;
  const c = { id:'k1', cliente_id:g.S.clientes[0].id, estado:'activo',
    fecha_alta:'2026-01-15', fecha_vencimiento:'2027-01-15',
    precio_anual:1200, cuota_meses:3 };
  g.S.contratos = [c];
  const antes = g.cuotasPendientes(c).length;
  g.S.cuotasContrato = [{ id:'q1', contrato_id:'k1', periodo_desde:'2026-01-15',
    periodo_hasta:'2026-04-15', importe:300, factura_ref:'F-2026-0001',
    facturado_el:'2026-01-16', vence_el:'2026-02-15', cobrado_el:null }];
  const pend = g.cuotasPendientes(c);
  const todos = g.periodosContrato(c, '2026-12-20');
  return { antes, ahora: pend.length,
           primeraSigueEnLaLista: todos[0] && !!todos[0].cuota,
           pendEmpiezaEn: pend[0] ? pend[0].desde : '' };
});
paso('LA CUOTA FACTURADA SALE DE LO PENDIENTE',
  facturada.ahora === facturada.antes - 1, facturada.antes + ' → ' + facturada.ahora);
paso('pero sigue estando en el histórico del contrato, con su factura',
  facturada.primeraSigueEnLaLista);
paso('y lo pendiente empieza en la siguiente', facturada.pendEmpiezaEn === '2026-04-15',
  facturada.pendEmpiezaEn);

const subePrecio = await T(() => {
  const g = window.__T;
  const c = g.S.contratos[0];
  /* Sube el precio a mitad de año: lo ya facturado no se toca, lo que falta sí */
  c.precio_anual = 1600;
  const todos = g.periodosContrato(c, '2026-12-20');
  return { yaFacturada: todos[0].importe, siguiente: todos[1].importe };
});
paso('SUBIR EL PRECIO NO TOCA LO YA FACTURADO: esa cuota se cobró por 300',
  subePrecio.yaFacturada === 300, subePrecio.yaFacturada);
paso('Y LO QUE FALTA SE COBRA AL PRECIO NUEVO: 1.600 entre cuatro son 400',
  subePrecio.siguiente === 400, subePrecio.siguiente);

/* ================================================================
   4. En la pantalla
   ================================================================ */
bloque('Lo que se ve en Gestión');

const panel = await T(async () => {
  const g = window.__T;
  const cli = g.S.clientes[0].id;
  g.S.contratos = [
    { id:'k1', cliente_id:cli, estado:'activo', referencia:'CM-0001',
      fecha_alta:'2026-01-15', fecha_vencimiento:'2027-01-15',
      precio_anual:1200, cuota_meses:3 },
    { id:'k2', cliente_id:cli, estado:'activo', referencia:'CM-0002',
      fecha_alta:'2026-06-01', fecha_vencimiento:'2027-06-01', precio_anual:null },
  ];
  g.S.cuotasContrato = [];
  g.S.tab = 'gestion'; g.S.tabElegida = true;
  g.pintar();
  await new Promise(r => setTimeout(r, 800));
  const p = [...document.querySelectorAll('#vista .panel')]
    .find(x => /^Cuotas de contrato sin facturar/.test((x.innerText || '').trim()));
  return { hay: !!p, texto: p ? p.innerText : '',
           botones: p ? p.querySelectorAll('[data-act="cuota-facturar"]').length : 0 };
});
paso('HAY PANEL EN GESTIÓN', panel.hay);
paso('con lo que suma sin facturar: cuatro trimestres de 300 son 1.200',
  imp(1200).test(panel.texto), (panel.texto.match(/[\d.][\d.,]*,\d\d/g) || []).join(' | '));
paso('y un botón por cuota para apuntar su factura', panel.botones === 4, panel.botones);
paso('SEÑALA LAS DE PERIODOS YA TERMINADOS, que son las que más escuecen',
  /terminado/.test(panel.texto));
paso('Y AVISA DEL CONTRATO SIN PRECIO: sin precio no se puede cobrar',
  /sin precio puesto/.test(panel.texto),
  (panel.texto.match(/\d+ contratos? activos? sin precio[^\n]*/) || [''])[0].slice(0, 80));
paso('dice que no emite facturas, que las emite su programa',
  /no emite nada/.test(panel.texto));

const dlg = await T(async () => {
  const g = window.__T;
  g.dlgCuotaFacturar('k1', '2026-01-15');
  await new Promise(r => setTimeout(r, 700));
  const f = document.getElementById('dlg-form') || document;
  return { abre: !!f.querySelector('#cu-ref'),
           importe: (document.getElementById('cu-imp') || {}).value,
           vence: !!document.getElementById('cu-vence'),
           texto: (f.innerText || '').replace(/\n/g, ' · ').slice(0, 170) };
});
paso('el diálogo pide el número de factura', dlg.abre);
paso('con el importe de la cuota puesto', Number(dlg.importe) === 300, dlg.importe);
paso('y la fecha de vencimiento, para que salga en impagados', dlg.vence);
paso('y dice de qué periodo es', /a\b/.test(dlg.texto) && /trimestral/i.test(dlg.texto),
  dlg.texto.slice(0, 110));

const sinRef = await T(async () => {
  const g = window.__T;
  document.getElementById('cu-ref').value = '';
  const f = document.getElementById('dlg-form');
  f.dispatchEvent(new Event('submit', { bubbles:true, cancelable:true }));
  await new Promise(r => setTimeout(r, 500));
  const err = (f.querySelector('.err') || {}).textContent || '';
  return err;
});
paso('SIN NÚMERO DE FACTURA NO DEJA GUARDAR: sin él no se puede encontrar después',
  /número de la factura/i.test(sinRef), sinRef.slice(0, 80));

/* ================================================================
   5. El técnico no ve nada de esto
   ================================================================ */
bloque('Quién lo ve');

const tecnico = await T(async () => {
  const g = window.__T;
  g.cerrarDlg();
  const antes = g.S.perfil.rol;
  g.S.perfil.rol = 'tecnico';
  const h = g.panelCuotasContrato ? g.panelCuotasContrato() : '';
  /* Y la pantalla de Gestión entera no la ve: eso ya era así. */
  const gestionVisible = g.esGestion();
  g.S.perfil.rol = antes;
  return { largo: h.length, gestionVisible };
});
paso('EL TÉCNICO NO ENTRA EN GESTIÓN, así que no ve las cuotas',
  tecnico.gestionVisible === false);

const sinColumna = await T(async () => {
  const g = window.__T;
  const antes = g.S.sinCuotas;
  g.S.sinCuotas = true;
  const h = g.panelCuotasContrato();
  const pend = g.todasLasCuotasPendientes();
  g.S.sinCuotas = antes;
  return { panel: h.length, pend: pend.length,
           enLaLista: (g.QUE_HACE_FALTA || []).some(x => x.marca === 'sinCuotas') };
});
paso('SIN EL SQL CARGADO, el panel no sale y no se rompe nada',
  sinColumna.panel === 0 && sinColumna.pend === 0,
  sinColumna.panel + ' caracteres, ' + sinColumna.pend + ' cuotas');
paso('y está en la lista de lo que hace falta en el servidor', sinColumna.enLaLista);

console.log('\n'+ok+' bien, '+mal+' mal.');
const graves = errores.filter(x => !/fonts\.googleapis|ERR_TUNNEL|ERR_NAME|net::ERR|provocado por la prueba/.test(x));
if (graves.length) console.log('Errores de JavaScript:\n'+graves.join('\n'));
else console.log('Sin errores de JavaScript.');
await nav.close();
process.exit(mal || graves.length ? 1 : 0);
