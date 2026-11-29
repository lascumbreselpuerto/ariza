/* ================================================================
   tarifa-cliente.mjs — la hora según el cliente, y por qué una
                        visita vale cero.            29-11-2026

   DE DÓNDE SALE
   David, 29-11-2026, probando con dos visitas del mismo cliente:

     «Veo las valoraciones en partes cerrados y no me cuadran. Hay
      dos cerradas de Mayoristas de Frutas y una de ellas da 0
      habiendo trabajado el técnico 1 hora.»
     «No veo dónde se dice el porqué.»
     «Hay un apartado de qué tarifa le aplica a cada cliente y
      ninguna es de 45 € la hora, ¿de dónde sale ese importe y cómo
      se cambia a usar los números de los clientes?»

   Eran dos cosas distintas y las dos eran fallos de la casa:

     · La visita valía cero porque el parte estaba marcado como que
       no se cobra, y eso NO SE DECÍA EN NINGUNA PANTALLA. Un cero
       sin explicación en la pantalla del dinero se acaba facturando
       mal, o no facturando.
     · Y las tres tarifas por tipo de cliente existían, pero solo las
       miraba el presupuesto: al cerrar un parte se cobraba el precio
       de referencia fuera quien fuera el cliente. Al mismo cliente
       se le cobraban dos precios según por dónde entrara el trabajo.

   LO QUE SE VIGILA AQUÍ

     · Que el precio de la hora que propone la pantalla sea el del
       cliente: el pactado si lo tiene, y si no el de su tipo.
     · Que se diga de dónde sale ese precio, con palabras.
     · Que la tarjeta de una visita a cero diga el motivo.
     · Que la valoración lo explique y diga qué hacer.
     · Y que cada motivo dé su explicación, no una genérica.

   Los importes los calcula el servidor y se prueban con números en
   pruebas/sql/tarifa-cliente-pruebas.sql. Esto es la pantalla.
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
    db.tarifas = [{ id:1, precio_hora:45, precio_hora_particular:40,
                    precio_hora_retail:48, precio_hora_industria:52,
                    coste_hora:25, minimo_horas:1, desplazamiento_fijo:30,
                    precio_km:0.45, coste_km:0.2, ruta1_importe:25,
                    recargo_material:40, iva:21 }];
    /* Cuatro clientes: uno de cada tipo y uno con precio pactado */
    db.clientes.push(
      { id:'tc-nave',    nombre:'Nave del polígono',  tipo:'Industria' },
      { id:'tc-chalet',  nombre:'Chalet de la playa', tipo:'Particular' },
      { id:'tc-pactado', nombre:'Cliente pactado',    tipo:'Industria', precio_hora:60 },
      { id:'tc-comu',    nombre:'Comunidad del centro', tipo:'Comunidad' });

    const cuando = d => { const x = new Date(); x.setHours(12,0,0,0);
                          x.setDate(x.getDate() - d); return x.toISOString(); };
    const base = { prioridad:'normal', tecnico_id:'usuario-admin', ruta:'ruta1',
                   estado:'cerrado', num_tecnicos:1, cerrado_por:'Juan el técnico' };

    /* Seis visitas a cero, una por cada motivo, y una normal de contraste */
    const mete = (id, extra, imp) => {
      db.avisos.push(Object.assign({}, base, { id, creado:cuando(6) }, extra));
      db.valoraciones.push({ aviso_id:id, imp_mano_obra: imp ? 104 : 0,
        imp_desplazamiento: imp ? 25 : 0, imp_materiales:0,
        imp_total: imp ? 129 : 0, coste_total:75, margen: imp ? 54 : -75,
        facturado:false, no_facturar:false });
    };
    mete('tc-sincargo', { tipo:'averia', subtipo:'averia', cliente_id:'tc-nave',
      horas:1, cerrado:cuando(2), sin_cargo:true,
      sin_cargo_motivo:'Cortesía: es la segunda vez por lo mismo',
      descripcion:'No cerraba', trabajo:'Ajustado' }, false);
    mete('tc-comercial', { tipo:'comercial', cliente_id:'tc-nave', horas:1,
      cerrado:cuando(3), descripcion:'Quiere oferta' }, false);
    mete('tc-garantia', { tipo:'averia', subtipo:'garantia', cliente_id:'tc-nave',
      horas:2, cerrado:cuando(4), descripcion:'Se paró otra vez' }, false);
    mete('tc-remate', { tipo:'puesta_servicio', cliente_id:'tc-nave', horas:2,
      cerrado:cuando(5), repercutible:false, instalacion_id:null,
      descripcion:'Faltaba la corriente' }, false);
    mete('tc-balde', { tipo:'averia', subtipo:'averia', cliente_id:'tc-nave',
      horas:1, cerrado:cuando(6), falso:true,
      descripcion:'No había nadie' }, false);
    mete('tc-sinhoras', { tipo:'averia', subtipo:'averia', cliente_id:'tc-nave',
      horas:0, cerrado:cuando(7), descripcion:'Un momento' }, false);
    mete('tc-normal', { tipo:'averia', subtipo:'averia', cliente_id:'tc-nave',
      horas:2, cerrado:cuando(1), descripcion:'No cerraba', trabajo:'Arreglado' }, true);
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
   1. El precio de la hora de cada cliente
   ================================================================ */
bloque('1. Qué hora le toca a cada cliente');

const precios = await T(() => {
  const g = window.__T;
  return {
    sinSql: !!g.S.sinTarifaCliente,
    nave: g.precioHoraCliente('tc-nave'),
    chalet: g.precioHoraCliente('tc-chalet'),
    pactado: g.precioHoraCliente('tc-pactado'),
    comu: g.precioHoraCliente('tc-comu'),
    sinCliente: g.precioHoraCliente(null),
    dNave: g.deDondeSalePrecioHora('tc-nave'),
    dPactado: g.deDondeSalePrecioHora('tc-pactado'),
  };
});
paso('la base tiene el precio por cliente', !precios.sinSql);
paso('una nave paga la tarifa de industria', precios.nave === 52, precios.nave);
paso('un chalet la de particulares', precios.chalet === 40, precios.chalet);
paso('el cliente con precio pactado manda sobre su tipo', precios.pactado === 60, precios.pactado);
paso('una comunidad cae en particulares, que es el reparto de fábrica',
  precios.comu === 40, precios.comu);
paso('sin cliente, el de particulares y no cero', precios.sinCliente === 40, precios.sinCliente);
paso('y se dice de dónde sale: por su tipo',
  /industria/i.test(precios.dNave), precios.dNave);
paso('y cuando es pactado, que es pactado',
  /pactado/i.test(precios.dPactado), precios.dPactado);

/* ================================================================
   2. La tarjeta dice por qué vale cero
   ================================================================ */
bloque('2. El motivo, en la tarjeta');

const tarjetas = await T(() => {
  const g = window.__T;
  const texto = id => {
    const a = g.S.avisos.find(x => x.id === id);
    return g.lineaValoracionAsis(a).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  };
  return {
    sincargo: texto('tc-sincargo'), comercial: texto('tc-comercial'),
    garantia: texto('tc-garantia'), remate: texto('tc-remate'),
    balde: texto('tc-balde'), sinhoras: texto('tc-sinhoras'),
    normal: texto('tc-normal'),
  };
});
paso('la que no se cobra lo dice, y con su motivo',
  /No se cobra/i.test(tarjetas.sincargo) && /Cortesía/i.test(tarjetas.sincargo),
  tarjetas.sincargo.slice(0, 80));
paso('una comercial dice que no se factura', /no se factura/i.test(tarjetas.comercial));
paso('una garantía dice que la paga la casa', /garant/i.test(tarjetas.garantia));
paso('un remate dice que no se repercute', /remate/i.test(tarjetas.remate));
paso('un viaje en balde lo dice', /balde/i.test(tarjetas.balde));
paso('una cerrada sin horas lo dice', /sin horas/i.test(tarjetas.sinhoras));
paso('y una visita normal no lleva ningún motivo colgado',
  !/No se cobra|garant|balde|sin horas/i.test(tarjetas.normal));

/* ================================================================
   3. La valoración lo explica y dice qué hacer
   ================================================================ */
bloque('3. El porqué y el arreglo, en la valoración');

const valoracion = await T(async () => {
  const g = window.__T;
  const leer = async id => {
    g.dlgValoracion(id);
    await new Promise(r => setTimeout(r, 700));
    const t = (document.getElementById('dlg') || document.body).innerText;
    if (typeof g.cerrarDlg === 'function') g.cerrarDlg();
    await new Promise(r => setTimeout(r, 250));
    return t;
  };
  return { sincargo: await leer('tc-sincargo'), balde: await leer('tc-balde'),
           normal: await leer('tc-normal') };
});
paso('la valoración tiene el apartado del porqué',
  /Por qué esta visita vale cero/i.test(valoracion.sincargo));
paso('y dice la causa con el motivo escrito en el parte',
  /no se cobra/i.test(valoracion.sincargo) && /Cortesía/i.test(valoracion.sincargo));
paso('y dice cómo arreglarlo si está mal',
  /Corregir el parte/i.test(valoracion.sincargo));
paso('y recuerda que el coste sí cuenta',
  /coste sí cuenta/i.test(valoracion.sincargo));
paso('un viaje en balde da SU explicación, no la genérica',
  /balde/i.test(valoracion.balde) && !/no es ninguna de las razones/i.test(valoracion.balde));
paso('y una visita normal no enseña ese apartado',
  !/Por qué esta visita vale cero/i.test(valoracion.normal));
paso('la valoración dice de dónde sale el precio de la hora',
  /industria/i.test(valoracion.normal), (valoracion.normal.match(/Mano de obra[^\n]*/) || [''])[0].slice(0, 90));

console.log('');
console.log(ok+' bien, '+mal+' mal.');
const graves = errores.filter(x => !/fonts\.googleapis|ERR_TUNNEL|ERR_NAME|net::ERR/.test(x));
if (graves.length){
  console.log('Errores de JavaScript:');
  [...new Set(graves)].slice(0, 8).forEach(e => console.log('   '+e));
} else console.log('Sin errores de JavaScript.');
await nav.close();
process.exit(mal || graves.length ? 1 : 0);
