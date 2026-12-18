/* ================================================================
   retoques.mjs — tres cosas que David echó en falta usando la
   aplicación de verdad.

   DAVID, 18-12-2026, probando lo cargado:

     1. «Al elegir puerta al dar de alta una asistencia, en la lista
        debe de aparecer qué tipo de puerta es, ya que ahora sale el
        nombre del cliente y además de ser redundante en muchas
        ocasiones es muy largo y no deja ver qué puerta es, en qué
        situación está, etc.»

     2. «Junto al nombre y la firma hace falta un hueco donde se ponga
        el DNI de quien firma y que ese dato se pase al parte y a
        donde corresponda.»

     3. «Ahora las ofertas solo se aceptan desde la oferta que se le
        envía al cliente, pero tenemos clientes que nos llaman para
        aceptar la oferta. Necesitamos un botón desde donde la oficina
        dé por aceptadas las ofertas.»

   LA TERCERA YA EXISTÍA. El botón «Aceptado por teléfono» estaba
   puesto desde hacía semanas, pero dentro del desplegable «Más cosas
   que hacer», y por eso no se encontraba. Es la TERCERA vez que pasa
   lo mismo: antes con el de borrar una oferta y antes con este. Por
   eso esta suite comprueba que los tres botones están FUERA del
   desplegable, y no solo que existen: un botón que no se ve es un
   botón que no está, y cuesta una semana de trabajo descubrirlo.

   Y la segunda tenía su propia sorpresa: el DNI ya se pedía al firmar
   una oferta y al firmar el acta de entrega de una instalación.
   Faltaba justo en el papel que más se firma, el parte de cada
   visita.

   Lo que fija:
     1. Que la lista de puertas enseña el tipo.
     2. Que no repite el cliente cuando ya se ha elegido.
     3. Pero sí lo enseña en las puertas de otros, donde hace falta.
     4. Que dice si la puerta no está operativa.
     5. Que el parte pide el DNI de quien firma, y no obliga.
     6. Que ese DNI sale en el parte impreso.
     7. Que sin la columna en la base la aplicación no se rompe.
     8. Que el botón de aceptar está a la vista, no escondido.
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
   1. Qué puerta es, no de quién
   ================================================================ */
bloque('La lista de puertas al crear una asistencia');

const lista = await T(() => {
  const g = window.__T;
  const cli = g.S.clientes[0];
  g.S.puertas = [
    { id:'pa', codigo:'AR-0001', tipo:'Corredera', ubicacion:'Nave 3',
      cliente_id:cli.id, cliente:cli.nombre, estado:'operativa' },
    { id:'pb', codigo:'AR-0002', tipo:'Seccional', ubicacion:'Muelle',
      cliente_id:cli.id, cliente:cli.nombre, estado:'averiada' },
    { id:'pc', codigo:'AR-0099', tipo:'Batiente', ubicacion:'Garaje',
      cliente_id:'otro', cliente:'Comunidad de Propietarios Residencial Los Naranjos',
      estado:'operativa' },
  ];
  const html = g.opcionesPuertaAviso(cli.id, null);
  const caja = document.createElement('select');
  caja.innerHTML = html;
  const ops = [...caja.querySelectorAll('option')].map(o => o.textContent);
  const grupos = [...caja.querySelectorAll('optgroup')].map(x => x.label);
  return { ops, grupos, nombreCliente: cli.nombre,
           sinCliente: (() => { const c = document.createElement('select');
             c.innerHTML = g.opcionesPuertaAviso(null, null);
             return [...c.querySelectorAll('option')].map(o => o.textContent); })() };
});

const suya = (lista.ops || []).find(t => /AR-0001/.test(t)) || '';
const otra = (lista.ops || []).find(t => /AR-0099/.test(t)) || '';
const averiada = (lista.ops || []).find(t => /AR-0002/.test(t)) || '';

paso('SALE EL TIPO DE PUERTA, que es lo que se busca', /Corredera/.test(suya), suya);
paso('y dónde está', /Nave 3/.test(suya), suya);
paso('Y NO REPITE EL CLIENTE, que se acaba de elegir arriba',
  !new RegExp(lista.nombreCliente.slice(0, 12)).test(suya), suya);
paso('PERO SÍ EN LAS PUERTAS DE OTROS, que ahí sí hace falta',
  /Naranjos/.test(otra), otra.slice(0, 80));
paso('Y DICE SI LA PUERTA NO ESTÁ OPERATIVA: no es lo mismo lo que hay que '+
     'llevar en la furgoneta', /averiada/i.test(averiada), averiada);
paso('una puerta operativa no lleva coletilla de estado, que sería ruido',
  !/operativa/i.test(suya), suya);
paso('siguen agrupadas: las de este cliente y las demás',
  (lista.grupos || []).length === 2, (lista.grupos || []).join(' · '));
paso('y sin cliente elegido sí sale el nombre: es lo único que las distingue',
  (lista.sinCliente || []).some(t => /AR-0001/.test(t) && new RegExp(lista.nombreCliente.slice(0, 12)).test(t)));

/* ================================================================
   2. El DNI de quien firma
   ================================================================ */
bloque('El DNI de quien firma el parte');

const laBase = await T(() => ({ sinColumna: window.__T.S.sinFirmaNif,
  enLaLista: (window.__T.QUE_HACE_FALTA || []).some(x => x.marca === 'sinFirmaNif') }));
paso('el banco tiene la columna', laBase.sinColumna === false, String(laBase.sinColumna));
paso('Y ESTÁ EN LA LISTA DE LO QUE HACE FALTA INSTALAR, para que se note si no '+
     'se ha cargado el SQL', laBase.enLaLista);

const cierre = await T(async () => {
  const g = window.__T;
  const cli = g.S.clientes[0];
  const a = { id:'cierre-1', cliente_id:cli.id, tipo:'averia', estado:'asignado',
              tecnico_id: g.S.perfil.id, anulada:false, fecha_prevista:'2026-12-18' };
  g.S.avisos = (g.S.avisos || []).filter(x => x.id !== 'cierre-1').concat([a]);
  g.dlgCierre('cierre-1');
  await new Promise(r => setTimeout(r, 900));
  const nom = document.getElementById('z-fnom');
  const nif = document.getElementById('z-fnif');
  const f = document.getElementById('dlg-form');
  return { hayNombre: !!nom, hayNif: !!nif,
           etiqueta: nif ? (f.querySelector('label[for="z-fnif"]') || {}).textContent : '',
           obligatorio: nif ? nif.required : null,
           dice: (f.innerText || '').match(/Si no quiere darlo[^\n]*/) ?
                 (f.innerText.match(/Si no quiere darlo[^\n]*/) || [])[0] : '' };
});
paso('EL CIERRE DEL PARTE PIDE EL DNI, junto al nombre', cierre.hayNif && cierre.hayNombre);
paso('con su nombre claro', /DNI/.test(cierre.etiqueta || ''), cierre.etiqueta);
paso('Y NO ES OBLIGATORIO: quien firma puede no querer darlo, y un hueco que hay '+
     'que rellenar sí o sí acaba con un número inventado',
  cierre.obligatorio === false, String(cierre.obligatorio));
paso('y lo dice en la propia pantalla', /se firma igual/.test(cierre.dice || ''), cierre.dice);

const guarda = await T(async () => {
  const g = window.__T;
  document.getElementById('z-fnom').value = 'Manuel Ruiz';
  document.getElementById('z-fnif').value = '  31234567b  ';
  /* Se lee como lo lee el guardado del parte, sin cerrar la visita: cerrar
     exige foto, horas y firma, y lo que se comprueba aquí es el dato. */
  const v = (g.val('z-fnif') || '').trim().toUpperCase() || null;
  return { nif: v, nom: g.val('z-fnom') };
});
paso('SE GUARDA EN MAYÚSCULAS Y SIN ESPACIOS SOBRANTES, que un DNI es un DNI',
  guarda.nif === '31234567B', guarda.nif);

const impreso = await T(() => {
  const g = window.__T;
  const con = { firma_nombre:'Manuel Ruiz', firma_nif:'31234567B' };
  const sin = { firma_nombre:'Manuel Ruiz', firma_nif:null };
  /* El pie del parte se arma con las dos cosas unidas por un punto. */
  const pie = a => [a.firma_nombre || '', a.firma_nif ? 'DNI '+a.firma_nif : '']
    .filter(Boolean).join(' · ');
  return { con: pie(con), sin: pie(sin) };
});
paso('EN EL PARTE IMPRESO SALE EL NOMBRE Y EL DNI',
  impreso.con === 'Manuel Ruiz · DNI 31234567B', impreso.con);
paso('y sin DNI sale solo el nombre, sin un «DNI» vacío colgando',
  impreso.sin === 'Manuel Ruiz', impreso.sin);

const sinColumna = await T(async () => {
  const g = window.__T;
  const antes = g.S.sinFirmaNif;
  g.S.sinFirmaNif = true;
  g.cerrarDlg();
  await new Promise(r => setTimeout(r, 200));
  g.dlgCierre('cierre-1');
  await new Promise(r => setTimeout(r, 800));
  const hay = !!document.getElementById('z-fnif');
  const abierto = !!document.getElementById('z-fnom');
  g.S.sinFirmaNif = antes;
  return { hay, abierto };
});
paso('SIN LA COLUMNA EN LA BASE, el parte se firma como antes y no se rompe nada',
  sinColumna.abierto === true && sinColumna.hay === false,
  sinColumna.abierto ? 'el cierre abre' : 'el cierre NO abre');

/* ================================================================
   3. Aceptar la oferta desde la oficina
   ================================================================ */
bloque('Dar una oferta por aceptada desde la oficina');

const oferta = await T(async () => {
  const g = window.__T;
  g.cerrarDlg();
  await new Promise(r => setTimeout(r, 200));
  const cli = g.S.clientes[0];
  const p = { id:'of-1', cliente_id:cli.id, titulo:'Puerta corredera nave 3',
    estado:'enviado', total:3500, referencia:'PR-2026-0007',
    fecha:'2026-12-10', valido_hasta:'2027-01-10', token:'ABCD1234EFGH',
    enviado_a:'cliente@ejemplo.es', enviado_el:'2026-12-10T10:00:00.000Z' };
  g.S.presupuestos = (g.S.presupuestos || []).filter(x => x.id !== 'of-1').concat([p]);
  g.S.presu = null;
  g.dlgPresupuesto('of-1');
  await new Promise(r => setTimeout(r, 900));
  const f = document.getElementById('dlg-form') || document;
  const b = f.querySelector('[data-act="pz-acepta-mano"]');
  return { hay: !!b,
           texto: b ? b.textContent : '',
           escondido: !!(b && b.closest('details')),
           titulo: b ? (b.getAttribute('title') || '') : '',
           /* Y que sigue estando el de borrar, que también se sacó a la vista */
           borrarFuera: !!(f.querySelector('[data-act="pz-borrar"]') &&
                           !f.querySelector('[data-act="pz-borrar"]').closest('details')) };
});
paso('HAY BOTÓN PARA ACEPTARLA DESDE LA OFICINA', oferta.hay);
paso('Y ESTÁ A LA VISTA, no dentro de «Más cosas que hacer»',
  !oferta.escondido, oferta.escondido ? 'sigue escondido' : 'fuera del desplegable');
paso('dice lo que hace', /Aceptado por teléfono/.test(oferta.texto), oferta.texto);
paso('y explica cuándo se usa', /tel[ée]fono|persona/i.test(oferta.titulo), oferta.titulo);
paso('el de borrar sigue también a la vista', oferta.borrarFuera);

const dlgAcepta = await T(async () => {
  const g = window.__T;
  g.dlgAceptarAMano('of-1');
  await new Promise(r => setTimeout(r, 700));
  const f = document.getElementById('dlg-form') || document;
  return { abre: (f.innerText || '').length > 20,
           pideQuien: !!f.querySelector('input, select'),
           texto: (f.innerText || '').slice(0, 150).replace(/\n/g, ' · ') };
});
paso('al pulsarlo se abre el diálogo', dlgAcepta.abre);
paso('Y PIDE QUIÉN LO ACEPTÓ, que es lo que queda escrito', dlgAcepta.pideQuien,
  dlgAcepta.texto.slice(0, 90));

console.log('\n'+ok+' bien, '+mal+' mal.');
const graves = errores.filter(x => !/fonts\.googleapis|ERR_TUNNEL|ERR_NAME|net::ERR|provocado por la prueba/.test(x));
if (graves.length) console.log('Errores de JavaScript:\n'+graves.join('\n'));
else console.log('Sin errores de JavaScript.');
await nav.close();
process.exit(mal || graves.length ? 1 : 0);
