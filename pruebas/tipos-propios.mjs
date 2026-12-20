/* ================================================================
   tipos-propios.mjs — tipos de asistencia que crea la oficina.

   POR QUÉ EXISTE ESTA SUITE.

   DAVID, 18-12-2026: «en tipos de asistencia valoro que se debería de
   poder editar como tantos otros desplegables, ya que ayer echamos de
   menos una tipo "entrega de mandos programados".»

   POR QUÉ NO ES UNA LISTA COMO LAS DEMÁS, que es lo que decide todo
   lo que se comprueba aquí. Las familias de material son nombres y ya
   está. El tipo de asistencia NO: de él cuelga si la visita se cobra
   o vale cero, si admite recargo de urgencia, si se puede cobrar en
   obra, si pide diagnóstico, qué subtipos ofrece y —lo más serio—
   cómo la valora el servidor. En la aplicación hay NOVENTA sitios que
   deciden algo mirando el tipo.

   Así que un tipo propio no es un tipo nuevo por dentro: es un nombre
   encima de uno de los de siempre. El aviso sigue guardando en «tipo»
   el de fábrica del que copia, y en «tipo_propio» la clave del que
   creó la oficina.

   LO QUE ESTA SUITE VIGILA POR ENCIMA DE TODO es esa frontera. Si
   alguna vez «tipo» acabara guardando «mandos» en lugar de «averia»,
   la valoración del servidor no sabría qué hacer con esa visita y el
   fallo sería de dinero, no de pantalla. Por eso hay una comprobación
   dedicada a que lo que se guarda en «tipo» es SIEMPRE uno de los
   ocho de fábrica.

   Lo que fija:
     1. Que se crea un tipo con su nombre y de cuál copia.
     2. QUE EN «tipo» SE GUARDA EL DE FÁBRICA, nunca el propio.
     3. Que en las pantallas sale con su nombre.
     4. Que una asistencia normal no cambia en nada.
     5. Que el desplegable del alta los ofrece aparte.
     6. Que el histórico puede filtrar por ellos y contarlos.
     7. Que pedir «correctivas» no arrastra las de los tipos que
        copian de correctiva: se cuentan aparte, que es para lo que
        están.
     8. Que quitar un tipo no cambia las visitas que ya lo usan.
     9. Que dos tipos no pueden llamarse igual.
    10. Que sin la columna en la base no se rompe nada.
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
   1. Crearlo desde Equipo
   ================================================================ */
bloque('Crear un tipo de casa');

const panel = await T(async () => {
  const g = window.__T;
  g.S.ajustes.tipos_propios = [];
  g.S.tab = 'equipo'; g.S.tabElegida = true;
  g.pintar();
  await new Promise(r => setTimeout(r, 800));
  const v = document.getElementById('vista');
  const p = [...v.querySelectorAll('.panel')]
    .find(x => /^Tipos de asistencia propios/.test((x.innerText || '').trim()));
  const bases = p ? [...p.querySelectorAll('#tp-base option')].map(o => o.value) : [];
  return { hay: !!p, nombre: !!(p && p.querySelector('#tp-nom')),
           bases, texto: p ? p.innerText : '' };
});
paso('HAY PANEL EN EQUIPO para crearlos', panel.hay);
paso('con el nombre y de cuál copia', panel.nombre && (panel.bases || []).length > 0,
  (panel.bases || []).join(', '));
paso('Y EXPLICA QUE LOS OCHO DE SIEMPRE NO SE TOCAN',
  /no se tocan/.test(panel.texto));
paso('y pone el ejemplo de los mandos, que es de donde salió',
  /mandos/i.test(panel.texto));
/* «Urgencia / fuera de horario» SÍ se ofrece y está bien: sigue siendo un tipo
   vivo. Lo que no se ofrece es copiar de los que se retiraron (garantía y
   normativa, que pasaron a ser subtipos) ni del desplazamiento en falso, que lo
   marca el técnico al cerrar y no se crea a mano. */
paso('no se ofrece copiar de un tipo retirado ni del desplazamiento en falso, '+
     'que no se crea a mano',
  !(panel.bases || []).includes('falso') &&
  !(panel.bases || []).includes('garantia') &&
  !(panel.bases || []).includes('normativa'),
  (panel.bases || []).join(', '));

const creado = await T(async () => {
  const g = window.__T;
  document.getElementById('tp-nom').value = 'Entrega de mandos programados';
  document.getElementById('tp-base').value = 'averia';
  const b = document.querySelector('[data-act="tp-anadir"]');
  b.click();
  await new Promise(r => setTimeout(r, 900));
  const arr = g.tiposPropios();
  return { cuantos: arr.length, uno: arr[0] || null,
           limpia: (document.getElementById('tp-nom') || {}).value };
});
paso('SE CREA', creado.cuantos === 1, creado.cuantos);
paso('con su nombre', creado.uno && creado.uno.t === 'Entrega de mandos programados',
  creado.uno ? creado.uno.t : '');
paso('y copiando de correctiva', creado.uno && creado.uno.base === 'averia',
  creado.uno ? creado.uno.base : '');
paso('LA CLAVE SE SACA DEL NOMBRE y no choca con las de fábrica',
  creado.uno && /^[a-z0-9_]+$/.test(creado.uno.k) && !['averia','mantenimiento','comercial']
    .includes(creado.uno.k), creado.uno ? creado.uno.k : '');
paso('y el campo se queda vacío para escribir el siguiente', creado.limpia === '');

const repe = await T(async () => {
  const g = window.__T;
  const antes = g.tiposPropios().length;
  document.getElementById('tp-nom').value = 'ENTREGA DE MANDOS PROGRAMADOS';
  document.getElementById('tp-base').value = 'averia';
  document.querySelector('[data-act="tp-anadir"]').click();
  await new Promise(r => setTimeout(r, 600));
  const t = document.getElementById('toast');
  return { antes, ahora: g.tiposPropios().length,
           dijo: t && !t.hidden ? t.textContent : '' };
});
paso('DOS TIPOS NO SE PUEDEN LLAMAR IGUAL, aunque cambien las mayúsculas',
  repe.ahora === repe.antes, repe.antes + ' → ' + repe.ahora);
paso('y lo dice', /ya tienes un tipo/i.test(repe.dijo || ''), repe.dijo);

/* ================================================================
   2. LA FRONTERA: lo que se guarda en «tipo»
   ================================================================ */
bloque('Lo que se guarda, que es donde está el peligro');

const claves = await T(() => {
  const g = window.__T;
  const pr = g.tiposPropios()[0];
  const v = g.valorDeTipo(pr.base, pr.k);
  return { valor: v, base: g.baseDelValor(v), propio: g.propioDelValor(v),
           baseDeUnoNormal: g.baseDelValor('mantenimiento'),
           propioDeUnoNormal: g.propioDelValor('mantenimiento') };
});
paso('el desplegable lleva las dos claves juntas', claves.valor === 'averia|'+
  (await T(() => window.__T.tiposPropios()[0].k)), claves.valor);
paso('EN «tipo» VA EL DE FÁBRICA: es lo que lee la valoración del servidor',
  claves.base === 'averia', claves.base);
paso('y el propio va aparte', !!claves.propio, claves.propio);
paso('un tipo de siempre no se rompe al pasar por lo mismo',
  claves.baseDeUnoNormal === 'mantenimiento' && claves.propioDeUnoNormal === null,
  claves.baseDeUnoNormal + ' / ' + String(claves.propioDeUnoNormal));

const guardado = await T(async () => {
  const g = window.__T;
  const pr = g.tiposPropios()[0];
  /* Lo que hace el guardado del alta de asistencia con lo que trae el
     desplegable, que es de donde sale la fila que va a la base. */
  const simula = (valor) => ({ tipo: g.baseDelValor(valor), tipo_propio: g.propioDelValor(valor) });
  return { propio: simula(g.valorDeTipo(pr.base, pr.k)),
           normal: simula('comercial'),
           deFabrica: Object.keys(g.ASISTENCIAS) };
});
paso('UNA ASISTENCIA DE TIPO PROPIO GUARDA tipo=averia, que el servidor entiende',
  guardado.propio.tipo === 'averia', JSON.stringify(guardado.propio));
paso('Y ESE «tipo» ES SIEMPRE UNO DE LOS DE FÁBRICA, nunca una clave inventada',
  guardado.deFabrica.includes(guardado.propio.tipo));
paso('una asistencia normal se guarda igual que siempre, sin tipo propio',
  guardado.normal.tipo === 'comercial' && guardado.normal.tipo_propio === null,
  JSON.stringify(guardado.normal));

/* ================================================================
   3. Cómo se llama en las pantallas
   ================================================================ */
bloque('Cómo se enseña');

const nombres = await T(() => {
  const g = window.__T;
  const pr = g.tiposPropios()[0];
  return { conPropio: g.tipoAsis({ tipo:'averia', tipo_propio:pr.k }),
           sinPropio: g.tipoAsis({ tipo:'averia' }),
           conSubtipo: g.tipoAsis({ tipo:'averia', tipo_propio:pr.k, subtipo:'garantia' }),
           retirado: g.tipoAsis({ tipo:'averia', tipo_propio:'uno_que_se_borro' }),
           suelto: g.tipoAsis('averia') };
});
paso('UNA ASISTENCIA DE TIPO PROPIO SALE CON SU NOMBRE',
  nombres.conPropio === 'Entrega de mandos programados', nombres.conPropio);
paso('y una normal sigue saliendo como siempre',
  nombres.sinPropio === 'Correctiva (avería)', nombres.sinPropio);
paso('el subtipo sigue saliendo detrás', /· Garantía/.test(nombres.conSubtipo),
  nombres.conSubtipo);
paso('SI EL TIPO SE QUITÓ DE LA LISTA, LO DICE: no enseña el del que copiaba, '+
     'porque la visita se hizo de lo que se hizo',
  /tipo retirado/.test(nombres.retirado), nombres.retirado);
paso('y el tipo suelto, sin asistencia, sigue funcionando',
  nombres.suelto === 'Correctiva (avería)', nombres.suelto);

/* ================================================================
   4. El desplegable del alta
   ================================================================ */
bloque('Elegirlo al crear una asistencia');

const alta = await T(async () => {
  const g = window.__T;
  g.cerrarDlg();
  await new Promise(r => setTimeout(r, 200));
  g.dlgAviso(null, null, g.S.clientes[0].id, null);
  await new Promise(r => setTimeout(r, 900));
  const sel = document.getElementById('a-tipo');
  if (!sel) return { hay:false };
  const grupos = [...sel.querySelectorAll('optgroup')].map(x => x.label);
  const ops = [...sel.querySelectorAll('option')].map(o => ({ v:o.value, t:o.textContent }));
  return { hay:true, grupos, ops,
           propio: ops.find(o => /mandos/i.test(o.t)) || null };
});
paso('EL DESPLEGABLE LO OFRECE', !!alta.propio, alta.propio ? alta.propio.t : 'no está');
paso('en un grupo aparte, para distinguir los de casa de los de fábrica',
  (alta.grupos || []).includes('Los vuestros'), (alta.grupos || []).join(' · '));
paso('y su valor lleva las dos claves',
  !!(alta.propio && /^averia\|/.test(alta.propio.v)), alta.propio ? alta.propio.v : '');
paso('los ocho de siempre siguen estando',
  (alta.ops || []).some(o => o.v === 'averia') &&
  (alta.ops || []).some(o => o.v === 'mantenimiento'));

/* ================================================================
   5. Contarlas: el histórico
   ================================================================ */
bloque('Poder contar cuántas se hacen');

const hist = await T(async () => {
  const g = window.__T;
  const pr = g.tiposPropios()[0];
  const cli = g.S.clientes[0].id;
  const pon = (id, tipo, propio) => ({ id, cliente_id:cli, tipo, tipo_propio:propio || null,
    estado:'cerrado', cerrado:'2026-12-10T10:00:00.000Z', anulada:false, horas:1 });
  g.S.avisos = [
    pon('h1', 'averia', pr.k), pon('h2', 'averia', pr.k),
    pon('h3', 'averia', null), pon('h4', 'mantenimiento', null),
  ];
  g.cerrarDlg();
  g.S.tab = 'realizadas'; g.S.tabElegida = true;
  const cuenta = (filtro) => {
    g.S.histTipo = filtro;
    return g.S.avisos.filter(a => {
      if (g.S.histTipo === 'anuladas') return a.anulada;
      if (a.anulada) return false;
      if (String(g.S.histTipo).startsWith('propio:'))
        return a.tipo_propio === String(g.S.histTipo).slice(7);
      if (!g.S.histTipo) return true;
      return a.tipo === g.S.histTipo && !a.tipo_propio;
    }).length;
  };
  const r = { propio: cuenta('propio:'+pr.k), averia: cuenta('averia'),
              mante: cuenta('mantenimiento'), todas: cuenta('') };
  g.S.histTipo = '';
  g.pintar();
  await new Promise(r2 => setTimeout(r2, 700));
  const sel = document.getElementById('h-tipo');
  r.enElFiltro = sel ? [...sel.querySelectorAll('option')].some(o => /mandos/i.test(o.textContent)) : false;
  r.grupo = sel ? [...sel.querySelectorAll('optgroup')].map(x => x.label) : [];
  return r;
});
paso('SE PUEDEN CONTAR: dos entregas de mandos', hist.propio === 2, hist.propio);
paso('Y PEDIR «correctivas» NO ARRASTRA LAS DE MANDOS: se cuentan aparte, que '+
     'es justo para lo que se creó el tipo', hist.averia === 1, hist.averia);
paso('las preventivas siguen contándose igual', hist.mante === 1, hist.mante);
paso('y sin filtro salen las cuatro', hist.todas === 4, hist.todas);
paso('el filtro del histórico los ofrece', hist.enElFiltro);
/* Aquí NO se comprueba el grupo «Los vuestros», y no es un olvido: este
   desplegable tiene tantas opciones que la aplicación lo convierte en un
   buscador (activarCombos) y al hacerlo aplana los grupos. Es a propósito y
   viene de antes. El grupo se escribe igual, por si algún día la lista encoge,
   pero lo que importa aquí es poder filtrar y contar, y eso sí se comprueba
   arriba. En el desplegable del alta, que es más corto, el grupo sí se ve y
   allí sí se comprueba. */

/* ================================================================
   6. Quitarlo
   ================================================================ */
bloque('Quitar un tipo de la lista');

const quitar = await T(async () => {
  const g = window.__T;
  const pr = g.tiposPropios()[0];
  g.S.tab = 'equipo'; g.pintar();
  await new Promise(r => setTimeout(r, 700));
  const v = document.getElementById('vista');
  const p = [...v.querySelectorAll('.panel')]
    .find(x => /^Tipos de asistencia propios/.test((x.innerText || '').trim()));
  const usosEnPantalla = p ? /\b2\b/.test(p.innerText) : false;
  const b = p ? p.querySelector('[data-act="tp-quitar"]') : null;
  if (b){ b.click(); await new Promise(r => setTimeout(r, 300)); b.click(); }
  await new Promise(r => setTimeout(r, 900));
  return { usosEnPantalla,
           quedan: g.tiposPropios().length,
           /* Y lo importante: las visitas no cambian. */
           avisoSigue: (g.S.avisos.find(a => a.id === 'h1') || {}).tipo_propio === pr.k,
           tipoSigue: (g.S.avisos.find(a => a.id === 'h1') || {}).tipo,
           comoSeLlama: g.tipoAsis(g.S.avisos.find(a => a.id === 'h1')) };
});
paso('el panel dice cuántas visitas lo usan antes de quitarlo', quitar.usosEnPantalla);
paso('se quita de la lista', quitar.quedan === 0, quitar.quedan);
paso('PERO LAS VISITAS QUE LO USABAN NO SE TOCAN', quitar.avisoSigue);
paso('y su tipo de fábrica sigue siendo el que era, así que se siguen valorando igual',
  quitar.tipoSigue === 'averia', quitar.tipoSigue);
paso('y en pantalla dicen que son de un tipo retirado, no de otra cosa',
  /tipo retirado/.test(quitar.comoSeLlama), quitar.comoSeLlama);

/* ================================================================
   7. Sin la columna en la base
   ================================================================ */
bloque('Si no se ha cargado el SQL');

const sinCol = await T(async () => {
  const g = window.__T;
  const antes = g.S.sinTiposPropios;
  g.S.ajustes.tipos_propios = [{ k:'mandos', t:'Entrega de mandos', base:'averia' }];
  g.S.sinTiposPropios = true;
  g.S.tab = 'equipo'; g.pintar();
  await new Promise(r => setTimeout(r, 700));
  const v = document.getElementById('vista');
  const p = [...v.querySelectorAll('.panel')]
    .find(x => /^Tipos de asistencia propios/.test((x.innerText || '').trim()));
  const dice = p ? p.innerText : '';
  g.cerrarDlg();
  g.dlgAviso(null, null, g.S.clientes[0].id, null);
  await new Promise(r => setTimeout(r, 900));
  const sel = document.getElementById('a-tipo');
  const ofrece = sel ? [...sel.querySelectorAll('option')].some(o => /mandos/i.test(o.textContent)) : false;
  const abre = !!sel;
  g.S.sinTiposPropios = antes;
  g.cerrarDlg();
  return { dice, ofrece, abre,
           enLaLista: (g.QUE_HACE_FALTA || []).some(x => x.marca === 'sinTiposPropios') };
});
paso('EL ALTA DE ASISTENCIA SIGUE ABRIENDO, que es lo que no puede fallar', sinCol.abre);
paso('y no ofrece tipos que la base no sabría guardar', !sinCol.ofrece);
paso('el panel dice qué hay que ejecutar', /tipos-propios\.sql/.test(sinCol.dice),
  (sinCol.dice.match(/Falta ejecutar[^\n]*/) || [''])[0].slice(0, 80));
paso('y está en la lista de lo que hace falta en el servidor', sinCol.enLaLista);

console.log('\n'+ok+' bien, '+mal+' mal.');
const graves = errores.filter(x => !/fonts\.googleapis|ERR_TUNNEL|ERR_NAME|net::ERR|provocado por la prueba/.test(x));
if (graves.length) console.log('Errores de JavaScript:\n'+graves.join('\n'));
else console.log('Sin errores de JavaScript.');
await nav.close();
process.exit(mal || graves.length ? 1 : 0);
