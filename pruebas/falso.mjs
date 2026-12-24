/* ================================================================
   falso.mjs — el desplazamiento en falso lo marca el técnico.
                                                      07-11-2026

   POR QUÉ EXISTE
   David, probando las asistencias en campo:

     «El desplazamiento en falso es un punto que me parece
      importante, pero no está donde debe. Este punto lo deben
      activar los técnicos. No en oficina, ni como parte de la
      creación de ninguna asistencia. Por lo tanto, debe aparecer en
      cualquiera de las diferentes asistencias que crea oficina. Y
      cuando el técnico valore que es una asistencia en falso,
      explicándolo en la app, pueda activarla, cerrando el parte para
      que desde oficina se vuelva a gestionar la asistencia con el
      cliente, pero cobrándole al cliente el desplazamiento.»

   LO QUE ESTABA MAL, Y ERA DOBLE
   Nadie sabe que un viaje ha sido en balde hasta que llega, así que
   pedirle a la oficina que lo elija al crear la visita es pedirle
   que adivine. Y además: la aplicación DECÍA que un falso no se
   factura, y se facturaba entero, con mano de obra de un trabajo
   que nadie hizo. Se comprobó con números antes de tocar nada.

   LO QUE SE VIGILA AQUÍ
     · que el tipo ya no se ofrezca al crear, pero las visitas
       antiguas con ese tipo se sigan pudiendo abrir;
     · que la casilla esté en CUALQUIER visita y pida explicación;
     · que al marcarla el parte se cierre sin pedir horas, ni ficha
       de puerta, ni firma: no se ha trabajado y no había nadie;
     · que la visita aparezca en la lista de la oficina y salga de
       ella solo cuando alguien lo dice;
     · que la visita nueva deje el rastro de cuál sustituye.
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
const ctx = await nav.newContext({ viewport:{width:1320,height:2200},
  locale:'es-ES', timezoneId:'Europe/Madrid' });
await ctx.addInitScript(a => { window.__AJUSTES = a; }, ajustes);
await ctx.addInitScript(() => {
  window.__PARCHE = db => {
    const cli = db.puertas[0].cliente_id;
    /* Una avería abierta, que va a salir en balde */
    db.avisos.push({ id:'fa-1', tipo:'averia', estado:'asignado', prioridad:'normal',
      tecnico_id:'usuario-admin', cliente_id:cli, puerta_id:db.puertas[0].id,
      descripcion:'La corredera no cierra del todo', creado:new Date().toISOString() });
    /* Una instalación, de las que exigen documentar la puerta: ahí el viaje en
       balde tiene que poder cerrarse igual, sin ficha ni fotos. */
    db.avisos.push({ id:'fa-obra', tipo:'instalacion', estado:'asignado', prioridad:'normal',
      tecnico_id:'usuario-admin', cliente_id:cli, puerta_id:null,
      descripcion:'Montar la puerta nueva del muelle', creado:new Date().toISOString() });
    /* Y una DE ANTES, del tipo viejo, ya cerrada */
    db.avisos.push({ id:'fa-vieja', tipo:'falso', estado:'cerrado', prioridad:'normal',
      tecnico_id:'usuario-admin', cliente_id:cli,
      descripcion:'No había nadie', trabajo:'Viaje en balde', horas:1,
      creado:'2026-10-15T09:00:00.000Z', cerrado:'2026-10-15T10:00:00.000Z' });
    /* ---- Una cerrada con la marca, de las de antes del 24-12-2026 ----
       Desde esa fecha un balde ya no cierra la asistencia, pero en producción
       hay varias cerradas así y el camino viejo (crear la visita nueva, darla
       por gestionada) tiene que seguir funcionando para ellas. Si no se
       sembrara una, ese camino se quedaría sin probar el día que cambió todo lo
       demás, que es justo cuando más falta hace. */
    db.avisos.push({ id:'fa-antes', tipo:'instalacion', estado:'cerrado', prioridad:'normal',
      tecnico_id:'usuario-admin', cliente_id:cli,
      descripcion:'Montar la puerta nueva del muelle', trabajo:'Desplazamiento en falso',
      falso:true, falso_motivo:'La obra civil no estaba hecha, no había hueco',
      falso_resuelto:false, horas:1,
      creado:'2026-12-18T09:00:00.000Z', cerrado:'2026-12-18T10:00:00.000Z' });
    /* ---- Una de cada tipo, para el repaso del 27-11-2026 ----
       El 07-11 se probó el balde en una avería y en una instalación, y así se
       escapó que en una preventiva no se podía cerrar: el guión de 43 puntos lo
       seguía exigiendo. Esta vez se prueban TODOS los tipos que la oficina
       puede crear, uno por uno, y no un par de ellos. */
    [['bl-averia','averia','averia'], ['bl-prev','mantenimiento',null],
     ['bl-com','comercial',null], ['bl-inst','instalacion','puerta_automatica'],
     ['bl-urg','urgencia',null], ['bl-norm','instalacion','normativa']].forEach(
      ([id, tipo, sub]) => db.avisos.push({ id, tipo, subtipo:sub, estado:'asignado',
        prioridad:'normal', tecnico_id:'usuario-admin', cliente_id:cli,
        puerta_id: tipo === 'comercial' ? null : db.puertas[0].id,
        tipos_puerta: tipo === 'comercial' ? ['Seccional'] : null,
        descripcion:'Para el repaso del viaje en balde',
        creado:new Date().toISOString() }));
  };
});
const pag = await ctx.newPage();
pag.on('pageerror', e => errores.push('JS: '+e.message));
pag.on('console', m => { if (m.type() === 'error') errores.push('consola: '+m.text()); });
await pag.goto(URL_APP);
await pag.waitForTimeout(1700);

let ok = 0, mal = 0;
const paso = (t, bien, extra='') => { bien ? ok++ : mal++;
  console.log((bien?'  OK  ':' FALLA ')+t+(extra!==''&&extra!==undefined?' → '+String(extra):'')); };
const bloque = t => console.log('\n· '+t);
const T = (f, arg) => arg === undefined ? pag.evaluate(f) : pag.evaluate(f, arg);

const faltan = await T(() => window.__T_FALTAN || []);
paso('el banco ve todas las funciones nuevas', faltan.length === 0, faltan.join(' · '));

/* ================================================================
   1. Ya no se crea desde la oficina
   ================================================================ */
bloque('1. El tipo deja de ofrecerse');

const tipos = await T(async () => {
  const g = window.__T;
  g.dlgAviso(null);
  await new Promise(r => setTimeout(r, 900));
  const nueva = [...document.querySelectorAll('#a-tipo option')].map(o => o.value);
  g.cerrarDlg();
  await new Promise(r => setTimeout(r, 400));
  /* Pero una que YA es de ese tipo se tiene que poder abrir y editar */
  g.dlgAviso(null, 'fa-vieja');
  await new Promise(r => setTimeout(r, 1000));
  const vieja = [...document.querySelectorAll('#a-tipo option')].map(o => o.value);
  const elegido = (document.getElementById('a-tipo') || {}).value || '';
  g.cerrarDlg();
  return { nueva, vieja, elegido, reglas: {
    marcado: g.esFalso({ falso:true }), porTipo: g.esFalso({ tipo:'falso' }),
    normal: g.esFalso({ tipo:'averia' }), nulo: g.esFalso(null) } };
});
paso('al crear una asistencia ya no se ofrece «desplazamiento en falso»',
  !tipos.nueva.includes('falso'), tipos.nueva.join(' · '));
paso('pero siguen estando los demás tipos',
  ['averia','instalacion','mantenimiento','urgencia'].every(t => tipos.nueva.includes(t)));
/* Si no se dejara, una visita de octubre no se podría ni abrir para corregir un
   teléfono: al guardar le cambiaría el tipo sin querer. */
paso('una visita antigua de ese tipo sí se puede abrir, con su tipo puesto',
  tipos.vieja.includes('falso') && tipos.elegido === 'falso', tipos.elegido);
paso('la marca nueva y el tipo viejo cuentan los dos como viaje en balde',
  tipos.reglas.marcado === true && tipos.reglas.porTipo === true);
paso('y una visita normal no', tipos.reglas.normal === false && tipos.reglas.nulo === false);

/* ================================================================
   2. La casilla, en el cierre de cualquier visita
   ================================================================ */
bloque('2. La casilla del técnico');

const casilla = await T(async () => {
  const g = window.__T;
  g.dlgCierre('fa-1');
  await new Promise(r => setTimeout(r, 1500));
  const hay = !!document.getElementById('z-falso');
  const motivoOculto = document.getElementById('z-caja-falso').hidden;
  const c = document.getElementById('z-falso');
  c.checked = true; c.dispatchEvent(new Event('change', { bubbles:true }));
  await new Promise(r => setTimeout(r, 300));
  const motivoVisible = !document.getElementById('z-caja-falso').hidden;
  /* Cerrar sin explicar */
  /* 09-12-2026: al crear hay que decir quien va */
  { const s = document.getElementById('a-sinasignar');
    if (s && !document.querySelector('.a-tec:checked')) s.checked = true; }
  document.querySelector('#dlg-form button[type="submit"]').click();
  await new Promise(r => setTimeout(r, 900));
  const err = (document.querySelector('#dlg-form .err') || {}).textContent || '';
  return { hay, motivoOculto, motivoVisible, err };
});
paso('la casilla está en el cierre de una avería', casilla.hay === true);
paso('y la explicación no estorba mientras no se marque', casilla.motivoOculto === true);
paso('al marcarla, se pide la explicación', casilla.motivoVisible === true);
/* Un viaje en balde sin explicación no se le puede reclamar a nadie */
paso('sin explicar, el parte no se cierra',
  /desplazamiento en falso/i.test(casilla.err) && /encontrado/i.test(casilla.err), casilla.err);

const cerrado = await T(async () => {
  const g = window.__T;
  document.getElementById('z-falsomot').value = 'Nave cerrada a las 9:15, nadie contesta al teléfono';
  /* 09-12-2026: al crear hay que decir quien va */
  { const s = document.getElementById('a-sinasignar');
    if (s && !document.querySelector('.a-tec:checked')) s.checked = true; }
  document.querySelector('#dlg-form button[type="submit"]').click();
  await new Promise(r => setTimeout(r, 2500));
  const abierto = !!document.getElementById('dlg').open;
  const a = g.S.avisos.find(x => x.id === 'fa-1');
  const b = g.baldesDe('fa-1');
  return { abierto, falso: !!a.falso, motivo: (b[0] || {}).motivo || a.falso_motivo || '',
           estado: a.estado, cerrado: !!a.cerrado, trabajo: a.trabajo || '',
           firmaSin: a.firma_sin || '', resuelto: !!a.falso_resuelto,
           espera: !!a.espera_fecha, viajes: b.length };
});
/* ---- Cambiado el 24-12-2026, y es un cambio deliberado ----
   Hasta hoy esto comprobaba que el parte quedaba CERRADO. David lo cambió:
   «lo correcto sería que dicho parte vuelva a abrirse igual de nuevo (…) pero
   que la asistencia siga activa para próxima acción». Así que lo que se
   comprueba ahora es lo contrario: que el formulario se remata (no se queda
   atascado pidiendo cosas) y que la asistencia NO se cierra. */
paso('con la explicación, el parte se remata y el formulario se cierra',
  cerrado.abierto === false);
paso('Y LA ASISTENCIA SIGUE ABIERTA, esperando fecha nueva',
  cerrado.cerrado === false && cerrado.espera === true,
  'cerrado: '+cerrado.cerrado+' · espera: '+cerrado.espera);
paso('el viaje queda apuntado aparte', cerrado.viajes === 1, cerrado.viajes);
/* Y la marca del aviso se limpia a propósito: es de ESTE viaje, ya guardado en
   su fila. Si se quedara puesta, el intento siguiente vendría marcado de antes
   y el servidor valoraría la visita buena como si fuera otro balde. */
paso('y la marca del aviso se limpia para el intento siguiente',
  cerrado.falso === false, String(cerrado.falso));
paso('con lo que se encontró el técnico', /Nave cerrada/.test(cerrado.motivo), cerrado.motivo);
paso('el parte dice lo que pasó, sin que el técnico escriba dos veces',
  /Desplazamiento en falso: Nave cerrada/.test(cerrado.trabajo), cerrado.trabajo);
/* No había nadie: por eso no hay firma, y esa es la explicación que se guarda */
paso('y la falta de firma queda explicada sola',
  /Desplazamiento en falso/.test(cerrado.firmaSin), cerrado.firmaSin);
paso('nace sin gestionar: hay que volver a quedar', cerrado.resuelto === false);

const obra = await T(async () => {
  const g = window.__T;
  /* Una instalación SIN puerta dada de alta: normalmente no deja cerrar */
  g.dlgCierre('fa-obra');
  await new Promise(r => setTimeout(r, 1500));
  const c = document.getElementById('z-falso');
  c.checked = true; c.dispatchEvent(new Event('change', { bubbles:true }));
  document.getElementById('z-falsomot').value = 'La obra civil no estaba hecha, no había hueco';
  await new Promise(r => setTimeout(r, 300));
  /* 09-12-2026: al crear hay que decir quien va */
  { const s = document.getElementById('a-sinasignar');
    if (s && !document.querySelector('.a-tec:checked')) s.checked = true; }
  document.querySelector('#dlg-form button[type="submit"]').click();
  await new Promise(r => setTimeout(r, 2500));
  const err = document.getElementById('dlg-form')
    ? ((document.querySelector('#dlg-form .err') || {}).textContent || '') : '';
  const a = g.S.avisos.find(x => x.id === 'fa-obra');
  if (document.getElementById('dlg').open) g.cerrarDlg();
  return { err, cerrado: !!a.cerrado, falso: !!a.falso,
           espera: !!a.espera_fecha, viajes: g.baldesDe('fa-obra').length };
});
/* Un bloqueo imposible de cumplir se acaba sorteando: el técnico no ha visto la
   puerta, así que no puede documentarla. */
/* Cambiado el 24-12-2026 por lo mismo que arriba: ya no se cierra, se remata.
   Lo que importa aquí es que NO HAY BLOQUEO, y eso se ve en que no queda error
   y el viaje se apunta. */
paso('una instalación en balde se remata sin exigir la ficha de la puerta',
  obra.err === '' && obra.viajes === 1, obra.err);
paso('y queda esperando fecha, como las demás',
  obra.cerrado === false && obra.espera === true,
  'cerrado: '+obra.cerrado+' · espera: '+obra.espera);

/* ================================================================
   3. La lista de la oficina
   ================================================================ */
bloque('3. Hay que volver a quedar');

const lista = await T(() => {
  const g = window.__T;
  const xs = g.falsosPendientes();
  return { ids: xs.map(a => a.id), cuantos: xs.length };
});
paso('los dos viajes en balde salen en la lista',
  lista.ids.includes('fa-1') && lista.ids.includes('fa-obra'), lista.ids.join(' · '));
/* Y las de antes del 24-12-2026, que quedaron cerradas con la marca, siguen
   saliendo: la lista junta las dos épocas hasta que se vacíe la vieja. */
paso('y también las cerradas de antes del 24-12', lista.ids.includes('fa-antes'),
  lista.ids.join(' · '));
/* La de octubre es del tipo viejo y no tiene la marca: no se la reclama a nadie
   ahora, que es lo correcto. Lo que cuenta es lo que se cierra desde hoy. */
paso('la de octubre, del tipo viejo, no se cuela en la lista de hoy',
  !lista.ids.includes('fa-vieja'));

const gestionada = await T(async () => {
  const g = window.__T;
  g.S.tab = 'gestion';
  g.pintar();
  await new Promise(r => setTimeout(r, 1200));
  /* ---- Sin el índice de la pantalla (27-11-2026) ----
     Gestión se pinta con un índice arriba, una fila de botones con el nombre de
     cada apartado, y solo aparece cuando la pantalla no se ve entera. Su texto
     contiene «Viajes en balde» como todos los demás nombres, así que buscar el
     panel por su texto se quedaba con el índice y no con el apartado. No
     fallaba por casualidad: hasta que Gestión creció con el acumulado del año,
     la pantalla cabía y el índice no salía. */
  const panel = [...document.querySelectorAll('#vista .panel')]
    .filter(p => !p.classList.contains('eq-indice'))
    .find(p => /Viajes en balde/i.test(p.textContent || ''));
  const texto = panel ? panel.textContent : '';
  /* La asistencia abierta se quita de la lista con «Ya está gestionada», que
     ahora es balde-ok: le quita el «esperando fecha» sin cerrar nada. El botón
     se busca por su fila, porque en el panel conviven las dos épocas. */
  const fila = panel ? [...panel.querySelectorAll('.item-plano')]
    .find(f => f.querySelector('[data-id="fa-1"]')) : null;
  const btn = fila ? fila.querySelector('[data-act="balde-ok"]') : null;
  if (btn) btn.click();
  await new Promise(r => setTimeout(r, 2000));
  const a = g.S.avisos.find(x => x.id === 'fa-1');
  return { hayPanel: !!panel, texto, espera: !!a.espera_fecha, cerrado: !!a.cerrado,
           quedan: g.falsosPendientes().map(x => x.id) };
});
paso('en Gestión hay un panel con los viajes en balde', gestionada.hayPanel === true);
/* Cambiado el 24-12-2026: antes el panel decía que se cobra el desplazamiento.
   Ahora eso lo decide la oficina en el panel de al lado, así que lo que este
   tiene que decir es que la asistencia sigue abierta y hay que poner fecha. */
paso('y dice que la asistencia sigue abierta y hay que poner fecha',
  /sigue abierta/i.test(gestionada.texto) && /fecha nueva/i.test(gestionada.texto),
  gestionada.texto.slice(0, 140));
paso('al decir que ya está gestionada, sale de la lista',
  gestionada.espera === false && !gestionada.quedan.includes('fa-1'),
  gestionada.quedan.join(' · '));
paso('Y NO LA CIERRA: el trabajo sigue pendiente', gestionada.cerrado === false);

const nueva = await T(async () => {
  const g = window.__T;
  const panel = [...document.querySelectorAll('#vista .panel')]
    .filter(p => !p.classList.contains('eq-indice'))   /* ver arriba (27-11-2026) */
    .find(p => /Viajes en balde/i.test(p.textContent || ''));
  /* «Crear la visita nueva» es el camino de las CERRADAS de antes del
     24-12-2026: las abiertas se arreglan poniéndoles fecha, que es la misma
     asistencia. Por eso aquí se usa fa-antes y no fa-obra. */
  const fila = panel ? [...panel.querySelectorAll('.item-plano')]
    .find(f => f.querySelector('[data-id="fa-antes"]')) : null;
  const btn = fila ? fila.querySelector('[data-act="falso-nueva"]') : null;
  if (!btn) return { sinBoton: true };
  btn.click();
  await new Promise(r => setTimeout(r, 1200));
  const desc = (document.getElementById('a-desc') || {}).value || '';
  const notas = (document.getElementById('a-notas') || {}).value || '';
  const cli = (document.getElementById('a-cliente') || {}).value || '';
  /* 09-12-2026: al crear hay que decir quien va */
  { const s = document.getElementById('a-sinasignar');
    if (s && !document.querySelector('.a-tec:checked')) s.checked = true; }
  document.querySelector('#dlg-form button[type="submit"]').click();
  await new Promise(r => setTimeout(r, 2500));
  const origen = g.S.avisos.find(x => x.id === 'fa-antes');
  return { desc, notas, cli,
           resuelto: !!origen.falso_resuelto, enlace: origen.falso_nueva_id || null,
           quedan: g.falsosPendientes().map(x => x.id) };
});
paso('el botón abre una visita nueva con lo que se iba a hacer',
  /puerta nueva del muelle/i.test(nueva.desc || ''), nueva.desc);
/* El técnico que vaya la segunda vez tiene que saber qué pasó la primera */
paso('y con el aviso de que ya se fue una vez en balde',
  /en balde/i.test(nueva.notas || '') && /obra civil/i.test(nueva.notas || ''), nueva.notas);
paso('con su cliente ya puesto', !!nueva.cli);
paso('al guardarla, la de origen queda gestionada', nueva.resuelto === true);
/* El rastro: cuántos viajes costó de verdad ese trabajo */
paso('y enlazada con la que la sustituye', !!nueva.enlace, nueva.enlace);
/* La de la instalación (fa-obra) se queda: está ABIERTA esperando fecha, y esa
   se arregla poniéndole fecha, no creando otra. Antes esta comprobación
   esperaba la lista vacía porque las dos se cerraban. (24-12-2026) */
paso('y en la lista solo queda la que sigue abierta',
  nueva.quedan.length === 1 && nueva.quedan[0] === 'fa-obra', nueva.quedan.join(' · '));

/* ================================================================
   El repaso que faltaba: un balde en CADA tipo de visita (27-11-2026)

   David: «Cuando una asistencia se marca como que no se ha podido
   trabajar, se debería poder cerrar una vez se ha marcado y dicho el
   porqué. Ahora no te deja cerrar sin rellenar lo obligatorio para
   cualquier asistencia.»

   Tenía razón, y lo que fallaba era la PREVENTIVA: el guión de revisión
   se quedó fuera del repaso del 07-11, así que el parte decía «te
   quedan 43 puntos del guión sin marcar» y no se podía cerrar de
   ninguna manera. El técnico llega, la nave está cerrada, lo marca, y
   la aplicación le pide marcar 43 puntos de una puerta que no ha visto.

   El 07-11 se probó en una avería y en una instalación y se dio por
   bueno. De ahí esta sección: se prueban TODOS los tipos que la oficina
   puede crear, uno a uno, porque el fallo estaba justo en el que no se
   probó. Si mañana se añade una exigencia nueva a cualquier parte, aquí
   sale en rojo el tipo en el que bloquea.
   ================================================================ */
bloque('Un viaje en balde se cierra en CUALQUIER tipo de visita');

const TIPOS_BALDE = [
  ['bl-averia', 'una avería'],
  ['bl-prev',   'una preventiva, la que fallaba'],
  ['bl-com',    'una comercial'],
  ['bl-inst',   'una instalación'],
  ['bl-urg',    'una urgencia'],
  ['bl-norm',   'una adecuación a normativa'],
];
for (const [id, comoSeLlama] of TIPOS_BALDE){
  const r = await T(async x => {
    const g = window.__T;
    g.cerrarDlg();
    await new Promise(f => setTimeout(f, 300));
    g.dlgCierre(x);
    await new Promise(f => setTimeout(f, 1700));
    const c = document.getElementById('z-falso');
    if (!c) return { sinCasilla:true };
    c.checked = true; c.dispatchEvent(new Event('change', { bubbles:true }));
    const m = document.getElementById('z-falsomot');
    if (m) m.value = 'Llegué y estaba todo cerrado, nadie contestaba al teléfono';
    await new Promise(f => setTimeout(f, 400));
    /* Lo único que se toca es la casilla y el motivo. Nada más: eso es
       justamente lo que se está probando. */
    await g.guardarCierre(g.S.avisos.find(y => y.id === x), true);
    await new Promise(f => setTimeout(f, 2000));
    const a = g.S.avisos.find(y => y.id === x) || {};
    g.cerrarDlg();
    return { cerrado: !!a.cerrado, trabajo: a.trabajo || '',
      espera: !!a.espera_fecha, viajes: g.baldesDe(x).length,
      err: (document.querySelector('#dlg-form .err') || {}).textContent || '' };
  }, id);
  /* ---- Cambiado el 24-12-2026 ----
     Antes se comprobaba que quedara cerrado. Desde hoy el balde no cierra la
     asistencia, así que lo que se comprueba es que SE PUEDE REMATAR sin nada
     más (ningún error pendiente) y que el viaje queda apuntado. Es lo mismo que
     se quería probar: que ningún tipo de visita bloquea al técnico. */
  paso('se remata marcando solo el balde y el motivo, en '+comoSeLlama,
    !r.sinCasilla && r.err === '' && r.viajes === 1,
    r.sinCasilla ? 'no sale la casilla' : (r.err || 'viajes: '+r.viajes));
  paso('  y la asistencia queda abierta esperando fecha, en '+comoSeLlama,
    r.cerrado === false && r.espera === true,
    'cerrado: '+r.cerrado+' · espera: '+r.espera);
  paso('  y el parte queda diciendo lo que pasó, en '+comoSeLlama,
    /desplazamiento en falso/i.test(r.trabajo || '') && /cerrado/i.test(r.trabajo || ''),
    (r.trabajo || '').slice(0, 70));
}

/* Y lo que se vio de paso: con el balde marcado, el guión se quita de la vista.
   Dejar 43 puntos a la vista es decirle al técnico que los rellene, aunque ya
   no se le exijan. Al desmarcar vuelve, porque pudo ser un error al marcar. */
const guionFuera = await T(async () => {
  const g = window.__T;
  g.cerrarDlg();
  await new Promise(f => setTimeout(f, 300));
  /* Una preventiva nueva, que la de arriba ya se cerró */
  const av = { id:'bl-prev2', tipo:'mantenimiento', estado:'asignado', prioridad:'normal',
    tecnico_id: g.S.perfil.id, cliente_id: g.S.puertas[0].cliente_id,
    puerta_id: g.S.puertas[0].id, descripcion:'Revisión anual',
    creado:new Date().toISOString() };
  await g.sb.from('avisos').insert(av);
  await g.cargar();
  g.dlgCierre('bl-prev2');
  await new Promise(f => setTimeout(f, 1700));
  const visible = () => { const x = document.querySelector('#dlg-form .guion');
    return !!(x && (x.closest('.grupo') || x).offsetParent !== null); };
  const antes = visible();
  const c = document.getElementById('z-falso');
  c.checked = true; c.dispatchEvent(new Event('change', { bubbles:true }));
  await new Promise(f => setTimeout(f, 400));
  const conBalde = visible();
  c.checked = false; c.dispatchEvent(new Event('change', { bubbles:true }));
  await new Promise(f => setTimeout(f, 400));
  const alDesmarcar = visible();
  g.cerrarDlg();
  return { antes, conBalde, alDesmarcar };
});
paso('en una preventiva normal el guión se ve', guionFuera.antes === true);
paso('al marcar el balde, el guión se quita de la vista', guionFuera.conBalde === false);
paso('y si se desmarca, vuelve: pudo ser un error al marcar',
  guionFuera.alDesmarcar === true);

/* Y que no quede una revisión fantasma: una revisión con los puntos en blanco
   diría en el histórico de la puerta que se revisó y salió bien. */
const sinRevision = await T(async () => {
  const g = window.__T;
  const { data } = await g.sb.from('revisiones').select('*').eq('aviso_id', 'bl-prev');
  return { n: (data || []).length };
});
paso('y la preventiva en balde NO deja una revisión en blanco en la puerta',
  sinRevision.n === 0, sinRevision.n+' revisiones');

console.log('\n'+ok+' bien, '+mal+' mal.');
const graves = errores.filter(x => !/fonts\.googleapis|ERR_TUNNEL|ERR_NAME|net::ERR|provocado por la prueba/.test(x));
if (graves.length) console.log('Errores de JavaScript:\n'+graves.join('\n'));
else console.log('Sin errores de JavaScript.');
await nav.close();
process.exit(mal || graves.length ? 1 : 0);
