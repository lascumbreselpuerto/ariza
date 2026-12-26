/* ================================================================
   papelera.mjs — archivar puertas y la papelera.

   POR QUÉ EXISTE ESTA SUITE.

   El 24-12-2026 desapareció una oferta aceptada de la aplicación.
   No había cambiado de estado: la fila ya no estaba. Nadie
   recordaba haberla borrado y no había forma de averiguarlo,
   porque un borrado no dejaba rastro en ninguna parte.

   Buscando por dónde se pudo ir apareció algo peor:

     · las asistencias y los clientes solo los borraba el
       administrador,
     · pero las PUERTAS las borraba cualquier técnico,
     · y borrar una puerta se lleva en cascada sus asistencias,
       fotos, componentes, documentos y expediente.

   Es decir: un técnico sin permiso para borrar ni una sola
   asistencia podía llevarse el historial entero de una puerta de
   un clic, porque una cascada no pregunta por las políticas de la
   tabla de al lado.

   TRES DECISIONES DE DAVID, 24-12-2026:
     1. Puertas y ofertas: las borran el administrador y la oficina.
     2. Una puerta con historial no se borra: se archiva.
     3. Lo borrado deja copia en una papelera, con quién y cuándo.

   Lo que fija aquí (lo del servidor va en sql/papelera-pruebas.sql):
     1. Que las puertas archivadas salen de la lista y se pueden ver.
     2. Que el contador de arriba cuenta las de servicio, no todas.
     3. Que la ficha ofrece archivar, y no borrar, cuando hay
        historial.
     4. Que una puerta vacía sí se puede borrar.
     5. Que la papelera enseña qué se borró, quién y cuándo.
     6. Que reponer solo se le ofrece al administrador.
     7. Que al técnico no se le enseña nada de esto.
     8. Que sin el SQL ejecutado se dice, en vez de romperse.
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

/* Los datos del caso: dos puertas, una archivada */
await T(() => {
  const g = window.__T;
  g.S.sinPapelera = false;
  const cli = g.S.clientes[0];
  g.S.puertas = [
    { id:'pz-1', codigo:'AR-9001', cliente:cli.nombre, cliente_id:cli.id, tipo:'Corredera',
      direccion:'Nave 1', estado:'operativa', archivada:false },
    { id:'pz-2', codigo:'AR-9002', cliente:cli.nombre, cliente_id:cli.id, tipo:'Seccional',
      direccion:'Nave 2', estado:'operativa', archivada:true,
      archivada_el:'2026-12-20T10:00:00Z', archivada_por:'La oficina',
      archivada_motivo:'Se retiró y se puso otra' },
    { id:'pz-3', codigo:'AR-9003', cliente:cli.nombre, cliente_id:cli.id, tipo:'Batiente',
      direccion:'Nave 3', estado:'operativa', archivada:false },
  ];
  /* La primera tiene una asistencia: eso es historial. La tercera, nada. */
  g.S.avisos = [{ id:'av-1', puerta_id:'pz-1', cliente_id:cli.id, tipo:'averia', estado:'recibido' }];
  g.S.componentes = []; g.S.expedientes = [];
  g.S.verArchivadas = false;
});

/* ================================================================
   1. Las archivadas salen de la lista
   ================================================================ */
bloque('Las puertas archivadas');

const lista = await T(() => {
  const g = window.__T;
  const sinVer = g.vistaPuertas();
  g.S.verArchivadas = true;
  const viendo = g.vistaPuertas();
  g.S.verArchivadas = false;
  return { sinVer, viendo };
});
/* En la lista, el código se pinta sin el prefijo: «AR-9001» sale como «9001».
   Comprobado en la propia pantalla antes de fijar la expresión. */
paso('UNA PUERTA ARCHIVADA NO SALE EN LA LISTA',
  lista.sinVer.includes('>9001<') && !lista.sinVer.includes('>9002<'));
paso('y la que está en servicio sí', lista.sinVer.includes('>9003<'));
paso('el contador cuenta las de SERVICIO, no todas',
  /2 puertas en servicio/.test(lista.sinVer),
  (lista.sinVer.match(/\d+ puertas en servicio/) || [''])[0]);
paso('se dice cuántas hay archivadas, con enlace para verlas',
  /1 archivada/.test(lista.sinVer) && lista.sinVer.includes('ver-archivadas'));
paso('AL PULSARLO SE VEN LAS ARCHIVADAS, y solo esas',
  lista.viendo.includes('>9002<') && !lista.viendo.includes('>9001<'));
paso('y se explica qué se está viendo',
  /conservan su historial/i.test(lista.viendo));
paso('las archivadas no cuentan como «sin ficha de cliente»',
  !/sin ficha de cliente/.test(lista.sinVer));

/* ================================================================
   2. Historial: archivar en vez de borrar
   ================================================================ */
bloque('Archivar en vez de borrar');

const hist = await T(() => {
  const g = window.__T;
  return {
    conAviso: g.puertaConHistorial('pz-1'),
    vacia: g.puertaConHistorial('pz-3'),
    nula: g.puertaConHistorial(null),
  };
});
paso('una puerta con una asistencia tiene historial', hist.conAviso === true);
paso('y una recién dada de alta, no', hist.vacia === false);
paso('sin id no revienta', hist.nula === false);

const ficha = await T(async () => {
  const g = window.__T;
  const sal = {};
  for (const id of ['pz-1', 'pz-3', 'pz-2']){
    g.dlgPuerta(id);
    await new Promise(r => setTimeout(r, 900));
    const d = document.getElementById('dlg-form');
    sal[id] = d ? d.innerHTML : '';
    g.cerrarDlg();
    await new Promise(r => setTimeout(r, 200));
  }
  return sal;
});
const tiene = (h, act) => h.includes('data-act="'+act+'"');
paso('A LA PUERTA CON HISTORIAL NO SE LE OFRECE BORRAR',
  !tiene(ficha['pz-1'], 'puerta-borrar'));
paso('se le ofrece archivar', tiene(ficha['pz-1'], 'puerta-archivar'));
paso('y a una vacía sí se le deja borrar', tiene(ficha['pz-3'], 'puerta-borrar'));
paso('a la ya archivada se le ofrece volver a ponerla en servicio',
  tiene(ficha['pz-2'], 'puerta-desarchivar'));
paso('y a esa no se le ofrece archivar otra vez',
  !tiene(ficha['pz-2'], 'puerta-archivar'));

/* ================================================================
   3. La papelera
   ================================================================ */
bloque('La papelera');

const pap = await T(() => {
  const g = window.__T;
  g.S.papelera = [
    { id:'pp-1', tabla:'presupuestos', fila_id:'pr-1',
      datos:{ referencia:'P-2026-014', titulo:'Corredera del muelle', total:4500 },
      quien:'La oficina', borrado_el:'2026-12-24T09:30:00Z' },
    { id:'pp-2', tabla:'puertas', fila_id:'pz-9',
      datos:{ codigo:'AR-8888' }, quien:'Juan', borrado_el:'2026-12-23T12:00:00Z' },
    { id:'pp-3', tabla:'avisos', fila_id:'av-9',
      datos:{ descripcion:'La corredera no cierra' }, quien:null,
      borrado_el:'2026-12-22T08:00:00Z' },
  ];
  const perfil = g.S.perfil;
  g.S.perfil = Object.assign({}, perfil, { rol:'admin' });
  const comoAdmin = g.panelPapelera();
  g.S.perfil = Object.assign({}, perfil, { rol:'oficina' });
  const comoOficina = g.panelPapelera();
  g.S.perfil = Object.assign({}, perfil, { rol:'tecnico' });
  const comoTecnico = g.panelPapelera();
  g.S.perfil = perfil;
  return { comoAdmin, comoOficina, comoTecnico };
});
paso('LA PAPELERA DICE QUÉ SE BORRÓ, con su nombre de verdad',
  pap.comoAdmin.includes('P-2026-014') && pap.comoAdmin.includes('AR-8888'));
paso('y en cristiano: «Oferta», no «presupuestos»',
  pap.comoAdmin.includes('Oferta:') && pap.comoAdmin.includes('Puerta:'));
paso('dice QUIÉN lo borró', pap.comoAdmin.includes('La oficina') && pap.comoAdmin.includes('Juan'));
paso('y si no se sabe quién, lo dice en vez de dejarlo en blanco',
  pap.comoAdmin.includes('sin identificar'));
paso('EL ADMINISTRADOR PUEDE REPONER', pap.comoAdmin.includes('papelera-reponer'));
paso('y puede quitar lo viejo', pap.comoAdmin.includes('papelera-vaciar'));
paso('LA OFICINA LA VE PERO NO REPONE',
  pap.comoOficina.includes('P-2026-014') && !pap.comoOficina.includes('papelera-reponer'),
  pap.comoOficina.includes('papelera-reponer') ? 'le sale el botón' : '');
paso('ni puede vaciarla', !pap.comoOficina.includes('papelera-vaciar'));
paso('AL TÉCNICO NO SE LE ENSEÑA NADA DE ESTO', pap.comoTecnico === '');

/* ================================================================
   4. Sin el SQL ejecutado
   ================================================================ */
bloque('Si falta el SQL');

const sinSql = await T(() => {
  const g = window.__T;
  const perfil = g.S.perfil;
  g.S.perfil = Object.assign({}, perfil, { rol:'admin' });
  g.S.sinPapelera = true;
  const panel = g.panelPapelera();
  const falta = (g.QUE_HACE_FALTA || []).find(x => x.marca === 'sinPapelera');
  g.S.sinPapelera = false;
  g.S.perfil = perfil;
  return { panel, falta };
});
paso('se dice qué fichero falta por ejecutar',
  /papelera\.sql/.test(sinSql.panel), sinSql.panel.slice(0, 80));
paso('y qué se pierde mientras tanto',
  /no deja copia ni rastro/i.test(sinSql.panel));
paso('está en la lista de lo que hace falta instalar', !!sinSql.falta);
paso('y esa lista avisa de lo de las puertas',
  !!sinSql.falta && /puerta/i.test(sinSql.falta.pierdes), sinSql.falta && sinSql.falta.pierdes);

/* ================================================================
   5. La copia de seguridad se lleva la papelera
   ================================================================ */
bloque('La copia de seguridad');

const copia = await T(() => ({ tablas: window.__T.TABLAS_COPIA }));
paso('la papelera entra en la copia: al restaurar es justo lo que hace falta mirar',
  copia.tablas.includes('papelera'));

/* ================================================================
   Final
   ================================================================ */
console.log('\n' + '='.repeat(50));
if (errores.length){
  console.log('ERRORES DE LA PÁGINA:');
  errores.slice(0, 10).forEach(e => console.log('  · '+e));
  mal += errores.length;
}
console.log('papelera.mjs → ' + ok + ' bien, ' + mal + ' mal');
await nav.close();
process.exit(mal ? 1 : 0);
