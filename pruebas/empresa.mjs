/* ================================================================
   empresa.mjs — los datos de la empresa, tal como se imprimen.

   POR QUÉ EXISTE ESTA SUITE.

   Caso real, y de los caros. La razón social guardada en Equipo era
   la antigua, con una errata: «Ariza P y Automatismos S.L.U.» en vez
   de «Ariza Puertas y Automatismos S.L.U.», que es la que David
   confirmó el 11-10-2026. Estuvo así meses sin que nadie la viera,
   porque media aplicación llevaba el nombre bueno ESCRITO A MANO en
   el código y los papeles salían bien.

   El 13-12-2026 se quitó todo lo escrito a mano para que Safe2door
   pudiera servir a cualquier empresa. A partir de ahí el nombre
   empezó a salir de Equipo... y la errata con él. La detectó una
   comprobación contra el servidor de verdad, no la aplicación.

   La aplicación NO PUEDE saber cuál es la razón social correcta:
   «Ariza P y Automatismos S.L.U.» lleva su forma jurídica y parece
   bien escrita. Lo que sí puede hacer es poner delante, con el
   formato del papel, lo que va a imprimir. Una errata así la ve
   enseguida quien sí conoce el nombre.

   Lo que fija:
     1. Que la previa enseña las cuatro cosas que se imprimen.
     2. Que sale de las MISMAS funciones que los documentos, no de una
        copia parecida que mañana dirá otra cosa.
     3. Que refleja lo ESCRITO en los campos, no lo guardado: la
        errata hay que verla antes de darle a guardar.
     4. Que se actualiza al teclear sin perder el cursor.
     5. Que un dato que falta se señala en vez de salir en blanco.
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
const ctx = await nav.newContext({ viewport:{width:1320,height:1600}, locale:'es-ES',
                                   timezoneId:'Europe/Madrid' });
/* Se arranca con la errata puesta, que es como estaba de verdad. */
await ctx.addInitScript(() => {
  window.__AJUSTES = { empresa: {
    razon_social:'Ariza P y Automatismos S.L.U.',
    nombre_comercial:'ARIZA Puertas Automáticas',
    nif:'B72004849', domicilio:'Calle Orilla 19', cp:'11500',
    poblacion:'El Puerto de Santa María', provincia:'Cádiz',
    telefono:'661 35 27 95', email:'arizapuertasautomaticas@gmail.com',
    representante:'David Ariza Arana', cargo_firmante:'Administrador único',
  } };
});
const pag = await ctx.newPage();
pag.on('pageerror', e => errores.push('JS: '+e.message));
pag.on('console', m => { if (m.type() === 'error') errores.push('consola: '+m.text()); });
await pag.goto(URL_APP);
await pag.waitForTimeout(2200);
const T = (fn, arg) => pag.evaluate(fn, arg);

/* ================================================================
   1. La previa está y enseña lo que se imprime
   ================================================================ */
bloque('La previa de Equipo');

const abierto = await T(async () => {
  const g = window.__T;
  g.S.tab = 'equipo'; g.S.tabElegida = true;
  g.pintar();
  await new Promise(r => setTimeout(r, 700));
  const caja = document.getElementById('emp-previa');
  return { hay: !!caja, texto: caja ? caja.innerText : '',
           campos: document.querySelectorAll('[data-emp]').length };
});
paso('el panel de la empresa tiene sus campos', abierto.campos >= 10,
  abierto.campos + ' campos');
paso('Y ESTÁ LA PREVIA DE CÓMO SE IMPRIMEN', abierto.hay);
paso('enseña el pie de los presupuestos y partes',
  /Pie de los presupuestos/.test(abierto.texto));
paso('enseña el «Fabricante» de la declaración de prestaciones',
  /Fabricante/.test(abierto.texto) && /declaración de prestaciones/i.test(abierto.texto));
paso('enseña el pie de firma', /Pie de firma/.test(abierto.texto));
paso('y el logotipo de los documentos', /Logotipo/.test(abierto.texto));

/* LA ERRATA, que es de lo que va todo esto: tiene que verse escrita. */
paso('Y AHÍ SE LEE LA RAZÓN SOCIAL TAL CUAL ESTÁ GUARDADA',
  /Ariza P y Automatismos S\.L\.U\./.test(abierto.texto),
  (abierto.texto.match(/Ariza[^\n·]*/) || [''])[0]);

/* ================================================================
   2. Sale de las mismas funciones que los papeles
   ================================================================
   Si la previa se escribiera aparte, diría la verdad hoy y mentiría
   al mes. Así que se comprueba que el texto de la previa es EL MISMO
   que el que compone el documento de verdad. */
bloque('La previa y el papel dicen lo mismo');

const igual = await T(() => {
  const g = window.__T;
  const em = g.datosEmpresa();
  const dela = {
    pie: g.lineaPieEmpresa(em),
    fab: g.bloqueFabricante(em),
    firma: g.lineaFirmaEmpresa(em, em.representante),
  };
  const texto = document.getElementById('emp-previa').innerText;
  return { dela, estanTodas: Object.values(dela).every(t =>
    t.split('\n').every(linea => !linea.trim() || texto.includes(linea.trim()))) };
});
paso('el pie que compone el documento está en la previa, letra por letra',
  igual.estanTodas, igual.dela.pie);
paso('y el pie lleva razón social, NIF y teléfono, en ese orden',
  /^Ariza P y Automatismos S\.L\.U\. · NIF B72004849 · 661 35 27 95$/.test(igual.dela.pie),
  igual.dela.pie);
paso('y el bloque del fabricante lleva el domicilio completo debajo',
  /Calle Orilla 19, 11500, El Puerto de Santa María, Cádiz/.test(igual.dela.fab),
  igual.dela.fab.replace(/\n/g, ' | '));

/* ================================================================
   3. Refleja lo escrito, no lo guardado
   ================================================================
   Es el punto importante: la errata hay que verla ANTES de guardar.
   Se corrige la razón social en el campo, sin tocar el botón, y la
   previa tiene que cambiar sola. */
bloque('Corregir la errata y verlo antes de guardar');

const corregido = await T(async () => {
  const campo = document.querySelector('[data-emp="razon_social"]');
  campo.focus();
  campo.value = 'Ariza Puertas y Automatismos S.L.U.';
  campo.dispatchEvent(new Event('input', { bubbles:true }));
  await new Promise(r => setTimeout(r, 300));
  const texto = document.getElementById('emp-previa').innerText;
  return { texto,
    guardado: window.__T.datosEmpresa().razon_social,
    enfocado: document.activeElement === campo };
});
paso('AL CORREGIR EL CAMPO, LA PREVIA LO DICE YA',
  /Ariza Puertas y Automatismos S\.L\.U\./.test(corregido.texto),
  (corregido.texto.match(/Ariza[^\n·]*/) || [''])[0]);
paso('y ya no se lee la errata en ninguna de las cuatro',
  !/Ariza P y Automatismos/.test(corregido.texto));
paso('sin haber guardado todavía: lo guardado sigue con la errata',
  corregido.guardado === 'Ariza P y Automatismos S.L.U.', corregido.guardado);
paso('y el cursor no se ha ido del campo', corregido.enfocado);

/* El teléfono, lo mismo: se teclea cifra a cifra y no se baila. */
const tecleado = await T(async () => {
  const campo = document.querySelector('[data-emp="telefono"]');
  campo.focus(); campo.value = '';
  for (const c of '661 352 795'){
    campo.value += c;
    campo.dispatchEvent(new Event('input', { bubbles:true }));
    await new Promise(r => setTimeout(r, 40));
  }
  return { valor: campo.value, enfocado: document.activeElement === campo,
           texto: document.getElementById('emp-previa').innerText };
});
paso('el teléfono se teclea entero sin bailarse', tecleado.valor === '661 352 795',
  tecleado.valor);
paso('el cursor aguanta en el campo', tecleado.enfocado);
paso('y la previa lo enseña ya agrupado como va a salir',
  /661 352 795/.test(tecleado.texto));

/* ================================================================
   4. Un dato que falta se señala
   ================================================================
   En blanco no se ve; «(falta)» sí. Y estos datos son obligatorios
   para poder firmar una declaración. */
bloque('Lo que falta, señalado');

const sinNif = await T(async () => {
  const campo = document.querySelector('[data-emp="nif"]');
  campo.value = '';
  campo.dispatchEvent(new Event('input', { bubbles:true }));
  await new Promise(r => setTimeout(r, 300));
  return document.getElementById('emp-previa').innerText;
});
paso('sin NIF, el pie no deja un hueco suelto',
  !/· NIF ·|NIF\s+·/.test(sinNif),
  (sinNif.match(/[^\n]*NIF[^\n]*/) || ['sin NIF en el pie'])[0]);
paso('y en el bloque del fabricante tampoco queda una coma colgando',
  !/, NIF\s*$/m.test(sinNif));

const sinRazon = await T(async () => {
  const campo = document.querySelector('[data-emp="razon_social"]');
  campo.value = '';
  campo.dispatchEvent(new Event('input', { bubbles:true }));
  await new Promise(r => setTimeout(r, 300));
  return document.getElementById('emp-previa').innerText;
});
/* Sin razón social, los tres recuadros siguen enseñando algo (el NIF, el
   teléfono) y parecen correctos de un vistazo. Por eso tiene que decirlo
   expresamente, y decir además por qué importa: es el dato que identifica a
   quien firma la declaración. */
paso('Y SIN RAZÓN SOCIAL LO DICE CLARO, no deja recuadros que parecen bien',
  /Falta la razón social/.test(sinRazon),
  (sinRazon.match(/[^\n]*[Ff]alta la razón social[^\n]*/) || ['no lo dice'])[0].slice(0, 70));
paso('y dice por qué importa, que es lo que mueve a arreglarlo',
  /declaración de prestaciones|registro mercantil/.test(sinRazon));

console.log('\n'+ok+' bien, '+mal+' mal.');
const graves = errores.filter(x => !/fonts\.googleapis|ERR_TUNNEL|ERR_NAME|net::ERR|provocado por la prueba/.test(x));
if (graves.length) console.log('Errores de JavaScript:\n'+graves.join('\n'));
else console.log('Sin errores de JavaScript.');
await nav.close();
process.exit(mal || graves.length ? 1 : 0);
