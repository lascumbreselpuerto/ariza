// ARIZA SAT · avisos por correo
// Lo llama la base de datos cuando entra un aviso nuevo o se asigna a un técnico,
// y una vez por semana para las revisiones que vencen.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-ariza-secreto',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const ok = (c: unknown, e = 200) =>
  new Response(JSON.stringify(c), { status: e, headers: { ...cors, 'Content-Type': 'application/json' } });

const AMARILLO = '#FCBA1D';
const APP = 'https://arizapa.es/';

/* Los subtipos, para que el aviso al grupo diga «Correctiva (avería) · Garantía»
   y no solo «Correctiva». Desde el 04-11-2026. Si algún día se añaden más en la
   aplicación, aquí hay que añadirlos también: esta función no lee ese catálogo. */
const SUBTIPOS: Record<string, string> = {
  averia: 'Avería', garantia: 'Garantía',
  puerta_automatica: 'Puerta completa automática',
  puerta_manual: 'Puerta completa manual',
  puerta_peatonal: 'Puerta completa peatonal',
  automatismo: 'Automatismo sobre puerta existente',
  normativa: 'Normativa y adecuación',
  /* Los trabajos que no son una puerta entera, desde el 06-11-2026. Están en
     avería y en instalación: el tipo dice cómo se factura, el subtipo qué se
     hizo. */
  perifericos: 'Periféricos y seguridad',
  sust_motor: 'Sustitución de motor',
  sust_central: 'Sustitución de central',
  otros: 'Otros trabajos',
};
/* Los periféricos, con los mismos nombres que la aplicación. Escritos aquí
   porque esta función no comparte código con ella: si un día se añade uno en un
   sitio y no en el otro, el grupo recibirá la clave en crudo, que es fea pero
   no engaña a nadie. (06-11-2026) */
const PERIF_TG: Record<string, string> = {
  foto_sinc: 'fotocélula sincronizada',
  foto_comp: 'fotocélula compacta',
  barrera: 'barrera o cortina fotoeléctrica',
  radar: 'radar o detector de presencia',
  banda: 'banda de seguridad',
  banda_cuadro: 'cuadro de control de banda',
  limitador: 'limitador de fuerza',
  bucle: 'bucle magnético',
  lector: 'lector o teclado',
  mandos: 'mandos y receptor',
  columna: 'columna o pulsador',
  semaforo: 'semáforo',
  destellante: 'destellante o baliza',
  senal: 'señalización de puerta automática',
  paro: 'pulsador de emergencia',
  otro: 'otro',
};
/* Qué se montó o qué trabajo pidió la oficina, en una línea. El grupo lo lee
   desde el móvil: si solo pone «Instalación · Periféricos y seguridad», nadie
   sabe si fue una fotocélula o cuatro. */
const loQueSeMonta = (a: Record<string, unknown>) => {
  const ks = Array.isArray(a.perifericos) ? (a.perifericos as string[]) : [];
  if (!ks.length) return '';
  const otro = String(a.perifericos_otro || '').trim();
  return ks.map(k => k === 'otro'
    ? (otro ? 'otro (' + otro + ')' : 'otro')
    : (PERIF_TG[k] || k)).join(' · ');
};
const laVisita = (a: Record<string, unknown>) => {
  const base = TIPOS[String(a.tipo)] || String(a.tipo);
  const s = String(a.subtipo || '').trim();
  return s ? base + ' · ' + (SUBTIPOS[s] || s) : base;
};
/* ---- La toma de medidas de la comercial (05-11-2026) ----
   Los mismos textos que la aplicación, escritos aquí porque esta función no
   comparte código con ella. Si un día se añade una opción en un sitio y no en
   el otro, el grupo recibiría la clave en crudo («por_comprobar») en vez de la
   frase: fea, pero no engaña a nadie, que es lo que importa. */
const SIT_TG: Record<string, string> = {
  hueco: 'hueco vacío, obra nueva',
  manual: 'sustituye a una puerta manual',
  automatica: 'sustituye a una puerta automática',
  otro: 'otra situación, ver notas',
};
const ELEC_TG: Record<string, string> = {
  existe: 'hay acometida',
  llevar: '<b>hay que llevar la acometida</b>',
  por_comprobar: 'acometida por comprobar',
};
/* Las causas por las que una obra se queda sin terminar. Los mismos textos que
   la aplicacion, escritos aqui porque esta funcion no comparte codigo con ella. */
const PS_CAUSA_TG: Record<string, string> = {
  sin_corriente: 'no habia corriente definitiva',
  albanileria: 'albanileria u obra del cliente sin terminar',
  remates: 'remates del cliente',
  material_cli: 'faltaba material que pone el cliente',
  nuestra: 'causa nuestra',
  otra: 'otra',
};
/* Los milímetros, enteros: un hueco no mide 4000,5 mm */
const mmTg = (n: unknown) => String(Math.round(Number(n) || 0));
const TIPOS: Record<string, string> = {
  averia: 'Correctiva (avería)', mantenimiento: 'Preventiva (mantenimiento)', comercial: 'Comercial (ofertar)',
  instalacion: 'Instalación', puesta_servicio: 'Puesta en servicio', normativa: 'Normativa y adecuación',
  garantia: 'Garantía', falso: 'Desplazamiento en falso', urgencia: 'Urgencia fuera de horario',
};

/* ---- El botón del final, y a quién se le pone (10-12-2026) ----
   DAVID: «sigue apareciendo un enlace a la app que no pinta nada, ya te lleva a
   la pantalla de acceso que el cliente no va a tener nunca.»

   Tenía razón, y lo peor es que yo ya lo sabía: al montar el correo del
   presupuesto escribí en un comentario que «la plantilla general termina en
   Abrir ARIZA SAT, que al cliente no le sirve de nada», y en vez de arreglar la
   plantilla puse el enlace bueno DEBAJO. Así que el cliente recibía los dos: el
   que sirve y el que le lleva a una pantalla de acceso que no tiene.

   Y no era solo el presupuesto. El mismo botón iba en el correo del CONTRATO DE
   MANTENIMIENTO y en la COPIA DEL PARTE que se le manda al cliente al cerrar la
   visita. Tres correos, el mismo botón, y los tres a gente de fuera de la casa.

   Ahora el botón se pide. Los catorce correos internos no cambian: si no se dice
   nada, sale «Abrir ARIZA SAT» como siempre, porque al equipo sí le sirve. Los
   del cliente pasan SIN_BOTON y no lo llevan. */
const SIN_BOTON = null;
type Boton = { url: string; texto: string } | null | undefined;

function plantilla(titulo: string, lineas: string[][], texto: string, pie: string,
                   boton: Boton = undefined) {
  const filas = lineas.filter(l => l[1]).map(l =>
    `<tr><td style="padding:6px 14px 6px 0;color:#6B6560;font:13px/1.5 -apple-system,Segoe UI,Roboto,sans-serif;white-space:nowrap;vertical-align:top">${l[0]}</td>
         <td style="padding:6px 0;color:#1C1817;font:15px/1.5 -apple-system,Segoe UI,Roboto,sans-serif">${l[1]}</td></tr>`).join('');
  return `<div style="background:#F4F3F1;padding:24px 12px">
  <div style="max-width:560px;margin:0 auto;background:#fff;border-radius:10px;overflow:hidden;border:1px solid #E3E0DC">
    <div style="background:#222;padding:16px 20px">
      <span style="color:#fff;font:700 18px -apple-system,Segoe UI,Roboto,sans-serif;letter-spacing:.02em">ARIZA <span style="color:${AMARILLO}">SAT</span></span>
    </div>
    <div style="padding:20px">
      <h1 style="margin:0 0 4px;font:600 20px/1.3 -apple-system,Segoe UI,Roboto,sans-serif;color:#1C1817">${titulo}</h1>
      ${texto ? `<p style="margin:0 0 14px;font:15px/1.55 -apple-system,Segoe UI,Roboto,sans-serif;color:#45403C">${texto}</p>` : ''}
      <table style="border-collapse:collapse;width:100%">${filas}</table>
      ${boton === null ? '' : `
      <a href="${boton ? boton.url : APP}" style="display:inline-block;margin-top:18px;background:${AMARILLO};color:#1C1817;text-decoration:none;
         font:600 15px -apple-system,Segoe UI,Roboto,sans-serif;padding:10px 18px;border-radius:6px">${boton ? boton.texto : 'Abrir ARIZA SAT'}</a>`}
    </div>
    <div style="padding:12px 20px;border-top:1px solid #E3E0DC;color:#8A837D;font:12px/1.5 -apple-system,Segoe UI,Roboto,sans-serif">${pie}</div>
  </div></div>`;
}

async function enviar(to: string[], subject: string, html: string) {
  const KEY = Deno.env.get('RESEND_API_KEY');
  const DE = Deno.env.get('AVISOS_DE') || 'ARIZA SAT <avisos@arizapa.es>';
  const destinos = [...new Set(to.filter(Boolean))];
  if (!KEY || !destinos.length) return { enviado: false, destinos };
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: DE, to: destinos, subject, html }),
  });
  return { enviado: r.ok, destinos, detalle: r.ok ? '' : (await r.text()).slice(0, 300) };
}

/* ============================================================================
   AVISOS AL GRUPO DE TELEGRAM                                     03-11-2026

   POR QUÉ
   David, 03-11-2026: «Cuando se pulsa el botón de He llegado se le podría
   enviar a la oficina un whatsapp o similar e incluso cuando cierre el parte
   otro mensaje. De esta manera no tendrían que enviar un whatsapp al llegar y
   otro al salir al grupo de técnicos, que es lo que deben hacer pero muchas
   veces se les olvida.»

   El dato ya estaba: «He llegado» sella la hora y cerrar el parte sella el
   cierre. Lo que faltaba era que saliera del ordenador de la oficina.

   POR QUÉ TELEGRAM Y NO WHATSAPP
   Decisión de David el 03-11-2026, sobre cuatro opciones. La API oficial de
   WhatsApp no puede escribir en un grupo que ya existe, necesita un número
   dedicado, verificación de Meta y plantillas aprobadas, y cobra por mensaje.
   Los puentes no oficiales sí escriben en el grupo, pero van contra las
   condiciones de WhatsApp y el riesgo es que baneen el número de la empresa,
   que está impreso en las etiquetas QR de todas las puertas y en los contratos.
   Telegram es gratis, el grupo es un grupo de verdad y no hay nada que aprobar.

   DÓNDE VIVE EL TOKEN
   Aquí, en las variables de la función, NUNCA en la aplicación: el index.html
   es público y cualquiera podría escribir en el grupo.
   ============================================================================ */
const escTg = (s: unknown) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/* La hora, SIEMPRE en hora de Madrid. La función corre en UTC: sin esto, un
   técnico que llega a las 00:30 saldría llegando «a las 23:30 de ayer». */
const hhmm = (d: unknown) => d
  ? new Date(String(d)).toLocaleTimeString('es-ES',
      { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' })
  : '';
const diaES = (d: unknown) => d
  ? new Date(String(d)).toLocaleDateString('es-ES',
      { timeZone: 'Europe/Madrid', day: 'numeric', month: 'long' })
  : '';
const num = (n: unknown) => n == null || n === '' ? '' : String(n).replace('.', ',');
/* El dinero, siempre con sus dos decimales: «121 €» en una nota de la que sale
   una factura se lee como un redondeo, y «121,00 €» no. */
const eur = (n: unknown) => (Number(n) || 0).toFixed(2).replace('.', ',') + ' €';

async function telegram(texto: string) {
  const TOKEN = Deno.env.get('TELEGRAM_TOKEN');
  const CHAT = Deno.env.get('TELEGRAM_CHAT');
  if (!TOKEN || !CHAT) return { telegram: false, detalle: 'sin configurar' };
  try {
    const r = await fetch(`https://api.telegram.org/bot${TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: CHAT, text: texto, parse_mode: 'HTML',
        link_preview_options: { is_disabled: true },
      }),
    });
    return { telegram: r.ok, detalle: r.ok ? '' : (await r.text()).slice(0, 300) };
  } catch (e) {
    return { telegram: false, detalle: String(e).slice(0, 300) };
  }
}

/* ---- Las fotos de la visita, al grupo (07-11-2026) ----
   David: «Cuando recibimos el mensaje en Telegram del cierre de una asistencia,
   debemos encontrar toda la misma información que se envía al correo y las
   fotos que el técnico ha realizado.»

   Telegram admite hasta diez imágenes en un álbum, que es justo el tope de
   fotos por visita que puso David. Se mandan por URL: Telegram las descarga en
   el momento, así que basta con una firma corta del almacén. No se suben los
   bytes desde aquí, que sería lo mismo pagado dos veces.

   Lo que esto significa, y está dicho en el LEEME de la entrega: la foto queda
   guardada en los servidores de Telegram. Son fotos de puertas, y eso lo
   decidió David el 07-11-2026 sabiéndolo.

   Si falla, no pasa nada: el mensaje de texto ya se ha mandado y es lo que de
   verdad hace falta. Las fotos están en la aplicación de todas formas. */
async function telegramFotos(urls: string[], pie: string) {
  const TOKEN = Deno.env.get('TELEGRAM_TOKEN');
  const CHAT = Deno.env.get('TELEGRAM_CHAT');
  if (!TOKEN || !CHAT || !urls.length) return { fotos: 0 };
  const diez = urls.slice(0, 10);
  try {
    /* Una sola foto no puede ir como álbum: Telegram lo rechaza. */
    if (diez.length === 1) {
      const r = await fetch(`https://api.telegram.org/bot${TOKEN}/sendPhoto`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: CHAT, photo: diez[0], caption: pie, parse_mode: 'HTML' }),
      });
      return { fotos: r.ok ? 1 : 0 };
    }
    const media = diez.map((u, i) => ({
      type: 'photo', media: u,
      ...(i === 0 ? { caption: pie, parse_mode: 'HTML' } : {}),
    }));
    const r = await fetch(`https://api.telegram.org/bot${TOKEN}/sendMediaGroup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: CHAT, media }),
    });
    return { fotos: r.ok ? diez.length : 0 };
  } catch (_) {
    return { fotos: 0 };
  }
}

/* ---- Un aviso, una vez ----
   Los disparadores de la base pueden llamar aquí más de una vez para el mismo
   hecho (un update que vuelve a pasar por la misma condición, un reintento).
   Un correo repetido se perdona; un grupo que suena tres veces por la misma
   llegada se silencia, y entonces no sirve de nada. Así que cada aviso se
   apunta y el segundo no sale. */
async function yaAvisado(admin: ReturnType<typeof createClient>, clave: string) {
  const { error } = await admin.from('telegram_enviados').insert({ clave });
  // si la clave ya estaba, el insert falla por clave duplicada: ya se avisó
  return !!error;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const secreto = Deno.env.get('AVISOS_SECRETO') || '';
    if (!secreto || req.headers.get('x-ariza-secreto') !== secreto) return ok({ error: 'no autorizado' }, 401);

    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const ADMIN_MAIL = Deno.env.get('AVISOS_ADMIN') || 'arizapuertasautomaticas@gmail.com';
    const { tipo, aviso_id, contrato_id, jornada_id, mensaje_id, mes, presupuesto_id,
            destino, contacto_id, por, motivo, tecnico } = await req.json();

    /* ========================================================================
       LOS DOS INFORMES MENSUALES AL ADMINISTRADOR            27-11-2026

       David: «se enviará por correo al administrador los resultados de los
       márgenes mensualmente. Pero en documentos diferentes y correos
       diferentes. Llamémoslo "partes eliminados" y "Margen de Noviembre".»

       Dos correos y no uno, porque son dos cosas que se leen en momentos
       distintos: el margen es la marcha del negocio, y los partes eliminados
       son dinero puesto que no se cobró, que se lee para preguntar. Juntos, el
       segundo no se leería nunca.

       Los números salen de la vista margen_por_mes, la misma que usa la
       pantalla de Gestión: así el correo y la pantalla no pueden decir cosas
       distintas.
       ======================================================================== */
    const MESES_ES = ['enero','febrero','marzo','abril','mayo','junio','julio',
                      'agosto','septiembre','octubre','noviembre','diciembre'];
    /* El mes en palabras, que es como lo pidió David: «Margen de Noviembre». */
    const mesEnLetra = (m: string) => {
      const [a, mm] = String(m || '').split('-');
      const i = Number(mm) - 1;
      return (MESES_ES[i] ? MESES_ES[i][0].toUpperCase() + MESES_ES[i].slice(1) : m) + ' de ' + a;
    };
    const eur = (n: unknown) => (Number(n) || 0).toLocaleString('es-ES',
      { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
    const pct = (p: number, t: number) => t ? Math.round((p / t) * 1000) / 10 + ' %' : '—';
    /* Sin mes, el anterior: el que está cerrado y no va a cambiar. */
    const mesPedido = () => {
      if (mes) return String(mes);
      const d = new Date();
      d.setDate(1); d.setMonth(d.getMonth() - 1);
      return d.toISOString().slice(0, 7);
    };

    // ---- Margen del mes ----
    if (tipo === 'margen') {
      const m = mesPedido();
      const { data: fila } = await admin.from('margen_por_mes')
        .select('*').eq('mes', m).maybeSingle();
      if (!fila) {
        const r0 = await enviar([ADMIN_MAIL], `Margen de ${mesEnLetra(m)}`,
          plantilla(`Margen de ${mesEnLetra(m)}`,
            [['Visitas cerradas', '0']],
            'Ese mes no tiene ninguna visita cerrada. No es un fallo: es que no hubo.',
            'Informe mensual automático · ARIZA SAT'));
        return ok({ ok: true, vacio: true, ...r0 });
      }
      const facturable = Number(fila.facturable) || 0;
      const margen = Number(fila.margen) || 0;
      const filas: string[][] = [
        ['Visitas cerradas', String(fila.visitas ?? 0)],
        ['Facturable, sin IVA', `<b>${eur(fila.facturable)}</b>`],
        ['Coste', eur(fila.coste)],
        ['Margen', `<b style="color:${margen < 0 ? '#B3261E' : '#2E7D46'}">${eur(margen)}</b>` +
          ` <span style="color:#6B6560">· ${pct(margen, facturable)} sobre la venta</span>`],
        ['Facturadas', `${fila.facturadas ?? 0} de ${fila.visitas ?? 0}`],
        ['Cobrado', eur(fila.cobrado)],
      ];
      /* Lo no facturado se nombra aquí, pero su detalle va en el OTRO correo:
         este informe es la marcha del mes, no la lista de lo que se regaló. */
      if (Number(fila.no_facturadas) > 0)
        filas.push(['Partes no facturados',
          `${fila.no_facturadas} · coste perdido <b style="color:#B3261E">${eur(fila.coste_perdido)}</b>` +
          `<br><span style="color:#6B6560">El detalle va en el correo «Partes eliminados»</span>`]);
      const r = await enviar([ADMIN_MAIL], `Margen de ${mesEnLetra(m)}`,
        plantilla(`Margen de ${mesEnLetra(m)}`, filas,
          'Todas las visitas cerradas del mes, estén facturadas o no. Las anuladas quedan fuera, ' +
          'porque no se hicieron. El margen es sobre la venta: lo que queda después de pagar las ' +
          'horas, el desplazamiento y el material. Los partes que se decidió no facturar no entran ' +
          'en el facturable ni en el margen: su coste va aparte.',
          'Informe mensual automático · ARIZA SAT'));
      return ok({ ok: true, mes: m, ...r });
    }

    // ---- Partes eliminados del mes ----
    if (tipo === 'eliminados') {
      const m = mesPedido();
      /* Las visitas del mes que la oficina decidió no facturar. Se piden por el
         rango del mes y no por un campo «mes», porque avisos no lo tiene: lo
         calcula la vista, y aquí hace falta el detalle de cada visita. */
      const desde = m + '-01';
      const d2 = new Date(desde + 'T00:00:00Z');
      d2.setUTCMonth(d2.getUTCMonth() + 1);
      const hasta = d2.toISOString().slice(0, 10);
      const { data: vals } = await admin.from('valoraciones')
        .select('aviso_id, imp_total, coste_total, no_facturar_motivo, no_facturar_por, ' +
                'avisos!inner(cerrado, tipo, descripcion, horas, clientes(nombre), puertas(codigo))')
        .eq('no_facturar', true)
        .gte('avisos.cerrado', desde).lt('avisos.cerrado', hasta)
        .order('aviso_id');
      const lista = (vals || []).filter(v => (v as Record<string, unknown>).avisos);
      if (!lista.length) {
        const r0 = await enviar([ADMIN_MAIL], `Partes eliminados · ${mesEnLetra(m)}`,
          plantilla(`Partes eliminados · ${mesEnLetra(m)}`,
            [['Partes sin facturar', '0']],
            'Ese mes no se quedó ningún parte sin facturar. Mejor así.',
            'Informe mensual automático · ARIZA SAT'));
        return ok({ ok: true, vacio: true, ...r0 });
      }
      /* El material que se puso y no se va a cobrar, por visita */
      const { data: mats } = await admin.from('material_perdido')
        .select('aviso_id, descripcion, cantidad, coste').eq('mes', m);
      let costeTotal = 0;
      const filas: string[][] = lista.map(v => {
        const a = (v as Record<string, any>).avisos;
        costeTotal += Number(v.coste_total) || 0;
        const suyos = (mats || []).filter(x => x.aviso_id === v.aviso_id);
        const mat = suyos.length
          ? '<br><span style="color:#6B6560">Material: ' +
            suyos.map(x => `${x.descripcion || 'material'} × ${x.cantidad} (${eur(x.coste)})`).join(', ') +
            '</span>'
          : '';
        return [
          String(a.cerrado || '').slice(0, 10),
          `<b>${a.clientes?.nombre || 'Cliente'}</b>` +
          `${a.puertas?.codigo ? ' · ' + a.puertas.codigo : ''}` +
          `<br><span style="color:#6B6560">${a.descripcion || ''}` +
          `${a.horas != null ? ' · ' + a.horas + ' h' : ''}` +
          ` · se dejó de facturar ${eur(v.imp_total)}` +
          ` · coste <b style="color:#B3261E">${eur(v.coste_total)}</b></span>` +
          `<br><span style="color:#6B6560">Motivo: ${v.no_facturar_motivo || 'sin indicar'}` +
          `${v.no_facturar_por ? ' · ' + v.no_facturar_por : ''}</span>${mat}`,
        ];
      });
      filas.push(['<b>Coste perdido</b>',
        `<b style="color:#B3261E">${eur(costeTotal)}</b>`]);
      const r = await enviar([ADMIN_MAIL],
        `Partes eliminados · ${mesEnLetra(m)}: ${lista.length} sin facturar`,
        plantilla(`Partes eliminados · ${mesEnLetra(m)}`, filas,
          'Visitas que se hicieron y que la oficina decidió no facturar. Las horas del técnico se ' +
          'pagaron igual y el material ya salió del almacén, así que el coste de abajo es dinero ' +
          'puesto que no se va a cobrar. El material no se ha vuelto a dar de baja: ya salió al ' +
          'cerrar el parte.',
          'Informe mensual automático · ARIZA SAT'));
      return ok({ ok: true, mes: m, partes: lista.length, ...r });
    }

    // ---- Resumen semanal de revisiones ----
    if (tipo === 'revisiones') {
      const hasta = new Date(Date.now() + 8 * 86400000).toISOString().slice(0, 10);
      const { data: ptas } = await admin.from('puertas')
        .select('codigo, cliente, direccion, ubicacion, proxima_revision')
        .not('proxima_revision', 'is', null).lte('proxima_revision', hasta)
        .order('proxima_revision');
      if (!ptas || !ptas.length) return ok({ ok: true, nada: true });
      const hoy = new Date().toISOString().slice(0, 10);
      const filas = ptas.map(p => [
        p.proxima_revision + (p.proxima_revision < hoy ? ' · vencida' : ''),
        `<b>${p.codigo || ''}</b> · ${p.cliente || 'Sin cliente'}<br><span style="color:#6B6560">${[p.direccion, p.ubicacion].filter(Boolean).join(' · ')}</span>`,
      ]);
      const r = await enviar([ADMIN_MAIL],
        `Revisiones de esta semana: ${ptas.length} puerta${ptas.length === 1 ? '' : 's'}`,
        plantilla('Revisiones pendientes', filas,
          'Puertas con la próxima revisión vencida o dentro de los próximos ocho días.', 'Resumen semanal automático · ARIZA SAT'));
      return ok({ ok: true, ...r });
    }

    // ---- Contratos de mantenimiento por renovar ----
    if (tipo === 'contratos') {
      const { data: cs } = await admin.from('contratos')
        .select('*, clientes(nombre, telefono, email)')
        .eq('estado', 'activo').not('fecha_vencimiento', 'is', null)
        .lte('fecha_vencimiento', new Date(Date.now() + 45 * 86400000).toISOString().slice(0, 10))
        .order('fecha_vencimiento');
      if (!cs || !cs.length) return ok({ ok: true, nada: true });
      const hoy = new Date().toISOString().slice(0, 10);
      // solo los que ya han entrado en su ventana de aviso
      const tocan = cs.filter(c => {
        const d = Math.round((new Date(c.fecha_vencimiento).getTime() - Date.now()) / 86400000);
        return d <= (c.aviso_dias ?? 30);
      });
      if (!tocan.length) return ok({ ok: true, nada: true });
      const filas = tocan.map(c => [
        c.fecha_vencimiento + (c.fecha_vencimiento < hoy ? ' · vencido' : ''),
        `<b>${c.clientes?.nombre || 'Cliente'}</b>${c.referencia ? ' · ' + c.referencia : ''}` +
        `<br><span style="color:#6B6560">${c.precio_anual != null ? c.precio_anual + ' €/año · ' : ''}` +
        `${c.renovacion_auto ? 'se renueva solo' : 'hay que renovarlo a mano'}` +
        `${c.clientes?.telefono ? ' · ' + c.clientes.telefono : ''}</span>`,
      ]);
      const r = await enviar([ADMIN_MAIL],
        `Contratos de mantenimiento: ${tocan.length} por renovar`,
        plantilla('Contratos por renovar', filas,
          'Contratos activos cuyo vencimiento entra dentro del plazo de aviso que les pusiste.',
          'Resumen semanal automático · ARIZA SAT'));
      return ok({ ok: true, ...r });
    }

    // ---- Contrato de mantenimiento al cliente ----
    if (tipo === 'contrato') {
      const { data: k } = await admin.from('contratos')
        .select('*, clientes(nombre, email)').eq('id', contrato_id).maybeSingle();
      if (!k) return ok({ error: 'contrato no encontrado' }, 404);
      const mail = k.clientes?.email;
      if (!mail) return ok({ error: 'el cliente no tiene correo' }, 400);

      const { data: cps } = await admin.from('contrato_puertas')
        .select('cuota_anual, periodicidad_meses, puertas(codigo, tipo, direccion, ubicacion)')
        .eq('contrato_id', k.id);
      const puertas = (cps || []).map((x: any) => {
        const p = x.puertas || {};
        return `<b>${p.codigo || ''}</b> ${p.tipo || ''}<br><span style="color:#6B6560">${[p.direccion, p.ubicacion].filter(Boolean).join(' · ')}</span>`;
      }).join('<br><br>');

      const vigencia = k.a_peticion
        ? 'Sin plazo: revisiones a petición'
        : (k.fecha_vencimiento ? `Del ${k.fecha_alta} al ${k.fecha_vencimiento}` : `Desde ${k.fecha_alta}`);
      const cada = k.periodicidad_meses === 12 ? 'Una revisión al año'
                 : (k.periodicidad_meses === 6 ? 'Dos revisiones al año'
                 : `Una revisión cada ${k.periodicidad_meses} meses`);

      const filas: string[][] = [
        ['Referencia', k.referencia || ''],
        ['Titular', k.clientes?.nombre || ''],
        ['Vigencia', vigencia],
        ['Revisiones', cada],
        ['Puertas', puertas],
        ['Incluye', k.incluye || ''],
        ['No incluye', k.excluye || ''],
      ];
      const clausulas: string[] = Array.isArray(k.clausulas) ? k.clausulas as string[] : [];
      const cuerpo = plantilla(
        `Contrato de mantenimiento ${k.referencia || ''}`, filas,
        'Te adjuntamos las condiciones de tu contrato de mantenimiento. Puedes consultarlo en cualquier momento escaneando el código QR que figura en el documento impreso.',
        'ARIZA puertas automáticas · arizapa.es', SIN_BOTON) +
        (clausulas.length
          ? `<div style="max-width:560px;margin:0 auto;padding:18px 12px;color:#45403C;font:13px/1.6 -apple-system,Segoe UI,Roboto,sans-serif">
               <b style="display:block;margin-bottom:8px;color:#1C1817">Condiciones</b>
               <ol style="padding-left:18px;margin:0">${clausulas.map(t => `<li style="margin-bottom:7px">${t}</li>`).join('')}</ol>
             </div>`
          : '');
      const r = await enviar([mail], `Tu contrato de mantenimiento ${k.referencia || ''}`.trim(), cuerpo);
      return ok({ ok: true, ...r });
    }

    /* ========================================================================
       EL PRESUPUESTO, AL CLIENTE                             09-12-2026

       David, 09-12-2026: «a la hora de enviar, no envía el correo, no envía el
       presupuesto... se marca como enviado, pero no abre ninguna aplicación de
       correo ni envía nada.»

       Estaba sin hacer: el botón solo dejaba constancia. Esta es la pieza que
       faltaba. Lo que va en el correo NO es el PDF: es el enlace con su token,
       que es por donde el cliente lo ve y lo ACEPTA o lo rechaza desde el
       móvil, y donde queda escrito quién lo aceptó y cuándo. Un PDF adjunto no
       puede aceptarse.

       La hora de envío y el estado se escriben AQUÍ, cuando Resend acepta el
       correo, y no cuando se pide: si el envío falla, el presupuesto no puede
       quedar diciendo que salió. Es el mismo criterio que el parte.
       ======================================================================== */
    if (tipo === 'presupuesto') {
      const { data: pz } = await admin.from('presupuestos')
        .select('*, clientes(nombre, email)').eq('id', presupuesto_id).maybeSingle();
      if (!pz) return ok({ error: 'presupuesto no encontrado' }, 404);

      /* El destino lo resuelve la base de datos y lo manda hecho, para que no
         haya dos sitios decidiendo lo mismo. Si llegara vacío, se cae al correo
         de la ficha antes que no mandar nada. */
      const mail = String(destino || '').trim() || pz.clientes?.email || '';
      if (!mail || !mail.includes('@')) return ok({ error: 'sin correo al que mandarlo' }, 400);
      if (!pz.token) return ok({ error: 'el presupuesto no tiene enlace' }, 400);

      /* ---- El enlace del correo (10-12-2026) ----
         Aquí estaba escrito el dominio a mano, y era el viejo, así que el correo
         salía bien y el enlace llevaba a una página de aparcamiento. Ahora sale
         de APP, que es el único sitio donde se dice cuál es el dominio de la
         aplicación. Si algún día cambia, se cambia arriba y ya. */
      /* ---- Un enlace propio para este destinatario (16-12-2026) ----
         DAVID: quiere saber «si se ha abierto, cuántas veces y quién si son
         varios los receptores». Para eso cada envío necesita su propio enlace:
         con uno solo para todos no hay forma de saber cuál de los tres lo abrió.

         El envío se apunta AQUÍ, antes de mandar el correo, porque el enlace
         sale de su token y el token lo pone la base al insertarlo. Si luego el
         correo no sale, la fila se borra unas líneas más abajo: un envío
         apuntado de un correo que nunca salió sería peor que no apuntarlo.

         Si por lo que sea no se puede apuntar (la columna todavía no está,
         porque falta ejecutar presupuesto-varios.sql), se usa el enlace de
         siempre, el del presupuesto. El correo sale igual. */
      /* El nombre de a quién va, para que el historial diga «Mariano el
         conserje» y no solo su correo. */
      let nombreDestino = '';
      if (contacto_id) {
        try {
          const { data: ct } = await admin.from('contactos')
            .select('nombre').eq('id', contacto_id).maybeSingle();
          nombreDestino = (ct && ct.nombre) || '';
        } catch (_) { /* sin nombre, con el correo basta */ }
      }
      let envioId: string | null = null;
      let tokenEnlace = pz.token;
      try {
        const { data: env } = await admin.from('presupuesto_envios').insert({
          presupuesto_id: pz.id, contacto_id: contacto_id || null,
          destino: mail, nombre: nombreDestino || null,
          nota: 'Mandado por correo desde la aplicación',
          por: String(por || ''),
        }).select('id, token').maybeSingle();
        if (env && env.token){ envioId = env.id; tokenEnlace = env.token; }
        else if (env){ envioId = env.id; }
      } catch (_) { /* sin enlace propio: se manda con el de siempre */ }

      const url = APP.replace(/\/+$/, '') + '/#P-' + tokenEnlace;
      const eur = (n: unknown) => (Number(n) || 0).toLocaleString('es-ES',
        { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
      const dia = (d: unknown) => {
        const s = String(d || '').slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
        const [a, m, g] = s.split('-');
        return `${+g}/${+m}/${a}`;
      };

      const filas: string[][] = [
        ['Presupuesto', pz.referencia || ''],
        ['Concepto', pz.titulo || ''],
        ['Importe total', eur(pz.total) + ' (IVA incluido)'],
        ['Válido hasta', dia(pz.valido_hasta)],
      ];
      /* El único botón que ve el cliente es el de su presupuesto. El de la
         aplicación se quita con SIN_BOTON: hasta el 10-12-2026 salían los dos y
         el segundo le llevaba a una pantalla de acceso que no tiene. El enlace
         va en su propio bloque debajo, más grande y con la dirección escrita
         para poder copiarla, que es lo que vale cuando el correo se abre en un
         móvil que bloquea los botones. */
      const cuerpo = plantilla(
        `Presupuesto ${pz.referencia || ''}`.trim(), filas,
        'Le mandamos el presupuesto que nos pidió. Puede verlo entero, con su detalle, descargarlo en PDF y aceptarlo o rechazarlo desde el enlace de abajo, sin instalar nada.',
        'ARIZA puertas automáticas · arizapa.es · 661 352 795', SIN_BOTON) +
        `<div style="max-width:560px;margin:0 auto;padding:4px 12px 24px;text-align:center">
           <a href="${url}" style="display:inline-block;background:${AMARILLO};color:#1C1817;text-decoration:none;
              font:600 16px -apple-system,Segoe UI,Roboto,sans-serif;padding:13px 26px;border-radius:7px">
              Ver el presupuesto y aceptarlo</a>
           <p style="margin:12px 0 0;font:12px/1.6 -apple-system,Segoe UI,Roboto,sans-serif;color:#8A837D">
             Si el botón no funciona, copie esta dirección en el navegador:<br>
             <span style="color:#45403C">${url}</span></p>
         </div>`;

      const r = await enviar([mail], `Presupuesto ${pz.referencia || ''} · ${pz.titulo || ''}`.trim(), cuerpo);

      /* Solo si salió. Un presupuesto marcado como enviado que no salió es peor
         que uno sin marcar: nadie vuelve a mirarlo. */
      if (r.enviado) {
        const ahora = new Date().toISOString();
        await admin.from('presupuestos').update({
          estado: pz.estado === 'emitido' ? 'enviado' : pz.estado,
          enviado_el: ahora, actualizado: ahora,
          ...(contacto_id ? { contacto_id } : {}),
        }).eq('id', pz.id);
        /* El envío ya quedó apuntado arriba, antes de componer el enlace: es
           de donde sale su token. Aquí no hay nada que apuntar. */
      } else if (envioId) {
        /* El correo NO ha salido: se quita el envío que se había apuntado para
           sacarle el token. Si no, el historial diría que se mandó algo que
           nunca salió, y es justo el historial al que se mira cuando el cliente
           dice que no le ha llegado. (16-12-2026) */
        try { await admin.from('presupuesto_envios').delete().eq('id', envioId); }
        catch (_) { /* queda la fila: peor eso que perder el error de envío */ }
      }
      return ok({ ok: r.enviado, ...r, envio_id: envioId });
    }

    // ---- Avisos ----
    const { data: a } = await admin.from('avisos').select('*').eq('id', aviso_id).maybeSingle();
    if (!a) return ok({ error: 'aviso no encontrado' }, 404);
    const { data: p } = await admin.from('puertas').select('*').eq('id', a.puerta_id).maybeSingle();

    /* ---- Quién, dónde y qué, para los avisos de Telegram (03-11-2026) ----
       El grupo tiene que poder leerse de un vistazo y sin abrir nada: quién ha
       llegado, a casa de quién y a qué puerta. Así que el sitio se busca igual
       que lo hace la aplicación: el centro de la puerta, si lo tiene, y si no
       la dirección escrita en la puerta, y si no la del propio aviso. */
    let nombreCli = (p?.cliente || '').trim();
    const cliId = a.cliente_id || p?.cliente_id || null;
    if (!nombreCli && cliId) {
      const { data: c } = await admin.from('clientes').select('nombre').eq('id', cliId).maybeSingle();
      nombreCli = (c?.nombre || '').trim();
    }
    let donde = '';
    if (p?.centro_id) {
      const { data: ce } = await admin.from('centros')
        .select('nombre, direccion, poblacion').eq('id', p.centro_id).maybeSingle();
      if (ce) donde = [ce.nombre, ce.direccion, ce.poblacion].filter(Boolean).join(' · ');
    }
    if (!donde) donde = [p?.direccion, p?.ubicacion].filter(Boolean).join(' · ');
    if (!donde) donde = (a.direccion_libre || '').trim();
    const quien = (a.tecnico || a.cerrado_por || '').trim() || 'Un técnico';
    const laPuerta = p?.codigo ? `puerta ${p.codigo}` : 'sin puerta concreta';
    const cabecera = (titulo: string) => [
      `<b>${escTg(titulo)}</b> · ${escTg(quien)}`,
      escTg(nombreCli || 'Sin cliente en la ficha'),
      donde ? escTg(donde) : '',
      `${escTg(laVisita(a))} · ${escTg(laPuerta)}`,
    ].filter(Boolean);
    const pieTg = `\n${APP}`;

    /* ---- Ha llegado (03-11-2026) ----
       Lo dispara la base de datos cuando se sella la hora de entrada, que es lo
       que hace el botón «He llegado». Solo va a Telegram: un correo por cada
       llegada sería un correo que nadie abre. */
    if (tipo === 'llegada') {
      if (await yaAvisado(admin, 'llegada:' + a.id)) return ok({ ok: true, repetido: true });
      const r = await telegram([
        ...cabecera('HA LLEGADO'),
        `Hora de entrada: <b>${escTg(hhmm(a.hora_inicio))}</b>`,
        a.fecha_prevista ? `Estaba prevista para el ${escTg(a.fecha_prevista)}` : '',
        a.descripcion ? `Lo que dice el cliente: ${escTg(a.descripcion)}` : '',
      ].filter(Boolean).join('\n') + pieTg);
      return ok({ ok: true, ...r });
    }

    /* ---- Un mensaje del hilo de una asistencia (12-11-2026) ----
       El hilo de conversación vive dentro de la asistencia y de la puerta. Que
       un mensaje suene aquí o no lo decide la base de datos, en el disparador
       avisar_mensaje de servidor/mensajes.sql: suena cuando alguien escribe en
       la asistencia de otro, y siempre si va fijado con chincheta. Aquí no se
       vuelve a decidir nada, solo se escribe. */
    if (tipo === 'mensaje') {
      const { data: m } = await admin.from('mensajes')
        .select('id, texto, quien, fijado, foto_ruta').eq('id', mensaje_id).maybeSingle();
      if (!m) return ok({ error: 'mensaje no encontrado' }, 404);
      if (await yaAvisado(admin, 'mensaje:' + m.id)) return ok({ ok: true, repetido: true });
      /* A quién le toca leerlo. Como el bot escribe en un grupo y no a cada
         persona, el nombre va dentro del texto: es la única manera de que el
         técnico sepa de un vistazo que le hablan a él. Solo se pone cuando
         quien escribe no es el que tiene la asistencia, que es justo el caso
         en el que alguien quiere que otro se entere. */
      const deOtro = (m.quien || '').trim() && (m.quien || '').trim() !== quien;
      const r = await telegram([
        ...cabecera(m.fijado ? 'HAY QUE SABERLO' : 'MENSAJE EN LA ASISTENCIA'),
        deOtro && a.tecnico_id ? `<b>Para ${escTg(quien)}</b>` : '',
        `${escTg(m.quien || 'Alguien')} escribe:`,
        escTg(m.texto),
        m.foto_ruta ? 'Lleva una foto. Se ve abriendo la asistencia.' : '',
      ].filter(Boolean).join('\n') + pieTg);
      return ok({ ok: true, ...r });
    }

    /* ---- Obra sin terminar al final del día (03-11-2026) ----
       Lo que el técnico deja dicho para el día siguiente es lo que la oficina
       necesita para saber qué hay que llevar mañana, y hasta hoy solo lo veía
       quien abriera la asistencia. */
    if (tipo === 'jornada') {
      const { data: j } = await admin.from('jornadas').select('*').eq('id', jornada_id).maybeSingle();
      if (!j) return ok({ error: 'jornada no encontrada' }, 404);
      if (await yaAvisado(admin, 'jornada:' + j.id)) return ok({ ok: true, repetido: true });
      const r = await telegram([
        ...cabecera('OBRA SIN TERMINAR'),
        `Jornada del ${escTg(diaES(j.fecha))}: ` + [
          j.horas != null ? `<b>${escTg(num(j.horas))} h</b>` : '',
          j.num_tecnicos > 1 ? `${j.num_tecnicos} técnicos` : '',
          j.hora_inicio && j.hora_fin ? `de ${escTg(hhmm(j.hora_inicio))} a ${escTg(hhmm(j.hora_fin))}` : '',
        ].filter(Boolean).join(' · '),
        j.trabajo ? `Lo hecho hoy: ${escTg(j.trabajo)}` : '',
        j.proxima ? `<b>Para el día siguiente:</b> ${escTg(j.proxima)}` : 'No ha dejado dicho nada para el día siguiente.',
      ].filter(Boolean).join('\n') + pieTg);
      return ok({ ok: true, ...r });
    }

    /* ---- Parte cerrado (03-11-2026) ----
       Es el mensaje que sustituye al WhatsApp que el técnico tenía que mandar
       al salir. Va aparte del correo del parte a propósito: el correo lleva el
       parte entero para archivarlo, y esto es para leerlo de un vistazo en el
       móvil. Y va con su propio disparador, no colgado del que manda el correo:
       así uno no se lleva al otro por delante si algún día cambia. */
    /* ---- Un viaje en balde (24-12-2026) ----
       Desde hoy, un viaje en balde NO cierra la asistencia, así que el aviso de
       «parte cerrado» ya no salta. Si no hubiera este, la oficina se enteraría
       del viaje perdido cuando mirase la pantalla, y eso puede ser mañana.
       El mensaje dice lo único que hace falta para actuar: dónde fue, quién, qué
       se encontró y que hay que llamar al cliente.

       No se pasa por yaAvisado con la clave del aviso a secas: una asistencia
       puede tener varios viajes y cada uno es un aviso distinto. La clave lleva
       la fecha y el técnico, que es lo que los distingue. */
    if (tipo === 'balde') {
      const clave = 'balde:' + a.id + ':' + String(tecnico || '') + ':' + new Date().toISOString().slice(0, 10);
      if (await yaAvisado(admin, clave)) return ok({ ok: true, repetido: true });
      const r = await telegram([
        ...cabecera('VIAJE EN BALDE'),
        tecnico ? `Ha ido: <b>${escTg(String(tecnico))}</b>` : '',
        motivo ? `Qué se ha encontrado: ${escTg(String(motivo))}` : 'Sin explicación escrita',
        '',
        '<b>La asistencia sigue abierta.</b> Hay que llamar al cliente y poner fecha nueva.',
        'En Gestión se decide si el viaje se le cobra.',
      ].filter(Boolean).join('\n') + pieTg);
      return ok({ ok: true, ...r });
    }

    if (tipo === 'cierre') {
      if (await yaAvisado(admin, 'cierre:' + a.id)) return ok({ ok: true, repetido: true });
      const { data: mats } = await admin.from('materiales')
        .select('descripcion, cantidad, unidad, precio').eq('aviso_id', a.id).order('creado');
      /* El material gastado, para el mensaje: la oficina lo necesita para saber
         qué hay que reponer en la furgoneta. (07-11-2026) */
      const matFilas = (mats || []).map((m: Record<string, unknown>) =>
        escTg(String(m.descripcion || '')) +
        (m.cantidad != null ? ` · ${escTg(num(m.cantidad))} ${escTg(String(m.unidad || 'ud'))}` : ''))
        .filter(Boolean);
      /* El material que el técnico ha pedido dar de alta porque no está en el
         catálogo (08-11-2026). David lo pidió así: el técnico avisa y la
         oficina decide. Si no se dice aquí, la petición se queda esperando a
         que alguien entre en el almacén a mirar, y mientras ese material ya
         está gastado y sin precio. */
      const petFilas: string[] = [];
      try {
        const { data: pets } = await admin.from('peticiones_material')
          .select('descripcion, unidad, cantidad, ean, estado').eq('aviso_id', a.id);
        for (const p of (pets || [])) {
          if (String(p.estado || '') !== 'pendiente') continue;
          petFilas.push('· ' + escTg(String(p.descripcion || '')) +
            (p.cantidad != null ? ` · ${escTg(num(p.cantidad))} ${escTg(String(p.unidad || 'ud'))}` : '') +
            (p.ean ? ` · código ${escTg(String(p.ean))}` : ''));
        }
      } catch (_) { /* base sin barras.sql: no se dice nada y el aviso sale igual */ }

      /* Y el resultado de las revisiones: si una puerta queda NO APTA, eso es lo
         primero que tiene que ver la oficina al leer el mensaje. */
      const revFilas: string[] = [];
      try {
        const { data: revs } = await admin.from('revisiones')
          .select('resultado, riesgo, tipo_puerta, puerta_id').eq('aviso_id', a.id);
        const nombreRes: Record<string, string> = {
          apta: 'apta para el servicio', reservas: 'apta con reservas', no_apta: '<b>NO APTA</b>' };
        for (const rev of (revs || [])) {
          let cual = String(rev.tipo_puerta || '');
          if (rev.puerta_id) {
            const { data: pr } = await admin.from('puertas')
              .select('codigo').eq('id', rev.puerta_id).maybeSingle();
            if (pr?.codigo) cual = String(pr.codigo);
          }
          revFilas.push(`Revisión${cual ? ' de ' + escTg(cual) : ''}: ` +
            (nombreRes[String(rev.resultado || '')] || escTg(String(rev.resultado || 'sin resultado'))) +
            (rev.riesgo ? ' · <b>RIESGO PARA LAS PERSONAS</b>' : ''));
        }
      } catch (_) { /* sin revisiones el mensaje sale igual */ }
      /* Lo que hay que rematar antes de facturar. Esto no se le dice al cliente
         ni sale en el parte: es trabajo de oficina, y hasta hoy solo se veía si
         alguien entraba en Gestión a mirarlo. */
      const sinPrecio = (mats || []).filter((m: Record<string, unknown>) => m.precio == null);
      const pendientes: string[] = [];
      if (sinPrecio.length)
        pendientes.push(`${sinPrecio.length} material${sinPrecio.length === 1 ? '' : 'es'} sin precio: ` +
          sinPrecio.map((m: Record<string, string>) => m.descripcion).filter(Boolean).join(', ') +
          '. No entra en la factura hasta que se le ponga.');
      const ruta = String(a.ruta || '').trim();
      let nombreRuta = '';
      if (ruta && ruta !== 'km') {
        const { data: t } = await admin.from('tarifas').select('*').eq('id', 1).maybeSingle();
        const tt = (t || {}) as Record<string, unknown>;
        const imp = tt[ruta + '_importe'];
        nombreRuta = String(tt[ruta + '_nombre'] || '').trim() || 'Ruta ' + ruta.slice(-1);
        // la ruta 1 cae al importe fijo de siempre: solo está sin valorar si tampoco lo hay
        const respaldo = ruta === 'ruta1' ? tt.desplazamiento_fijo : null;
        if ((imp == null || imp === '') && (respaldo == null || respaldo === ''))
          pendientes.push(`la ruta ${nombreRuta} no tiene importe puesto en Tarifas: ` +
            'el desplazamiento de esta visita entra a cero euros.');
      }
      /* ---- El cobro y la factura, SIEMPRE los dos (04-11-2026) ----
         David: «Falta en la nota que envía a Telegram en el cierre si se ha
         cobrado o no, y el cómo, y si hay que facturar o no.»
         Antes la línea del cobro solo salía cuando se había cobrado. Y en un
         grupo donde la oficina se fía de lo que lee, que no aparezca nada no
         se entiende como «no se ha cobrado»: se entiende como «no se sabe».
         Así que las dos líneas salen siempre, pase lo que pase.
         Y van separadas a propósito, porque cobrar y facturar son dos cosas
         distintas: lo que se cobra en obra hay que facturarlo igual, y eso ya
         nos dejó una vez visitas cobradas que no facturaba nadie. */
      /* ---- Las medidas de la comercial (05-11-2026) ----
         De una visita comercial lo que espera la oficina es la medida, para
         ponerse a redactar la oferta sin llamar al tecnico. Una linea por
         hueco, igual que hay una linea por puerta en las revisiones. */
      const medFilas: string[] = [];
      if (a.tipo === 'comercial') {
        const { data: meds } = await admin.from('medidas').select('*').eq('aviso_id', a.id).order('orden');
        const lis = (meds || []) as Record<string, unknown>[];
        const variosH = lis.length > 1;
        lis.forEach((m, i) => {
          const et = variosH ? `Hueco ${i + 1}` : 'Hueco';
          if (m.sin_medir) {
            medFilas.push(`${et}: <b>SIN MEDIR</b>. ` +
              escTg(String(m.sin_medir_motivo || 'sin motivo apuntado')) + '. Hay que volver');
            return;
          }
          const trozos = [
            m.ubicacion ? escTg(String(m.ubicacion)) : '',
            m.tipo_puerta ? escTg(String(m.tipo_puerta)) : '',
            (Number(m.ancho_mm) > 0 && Number(m.alto_mm) > 0)
              ? `<b>${escTg(mmTg(m.ancho_mm))} x ${escTg(mmTg(m.alto_mm))} mm</b>` : '',
          ].filter(Boolean).join(' · ');
          medFilas.push(`${et}: ${trozos || 'sin datos'}`);
          const extra = [
            (m.dintel_mm != null && m.dintel_mm !== '') ? `dintel ${mmTg(m.dintel_mm)} mm` : '',
            (m.lateral_mm != null && m.lateral_mm !== '') ? `lateral ${mmTg(m.lateral_mm)} mm` : '',
            m.situacion ? SIT_TG[String(m.situacion)] || String(m.situacion) : '',
            m.electricidad ? ELEC_TG[String(m.electricidad)] || String(m.electricidad) : '',
          ].filter(Boolean).join(' · ');
          if (extra) medFilas.push('  ' + escTg(extra));
          if (m.auxiliares) medFilas.push('  Auxiliares: ' + escTg(String(m.auxiliares)));
          if (m.notas) medFilas.push('  Notas: ' + escTg(String(m.notas)));
        });
        if (!lis.length) medFilas.push('<b>Visita comercial cerrada sin ninguna medida apuntada.</b>');
      }
      /* ---- El remate de una obra (05-11-2026) ----
         La oficina tiene que saber, al leer el mensaje, que esa visita cierra
         una obra y por que se habia quedado a medias: de eso depende si se le
         puede repercutir el viaje al cliente. */
      const remate: string[] = [];
      if (a.tipo === 'puesta_servicio') {
        if (a.instalacion_id) {
          const { data: ob } = await admin.from('avisos')
            .select('cerrado, subtipo').eq('id', a.instalacion_id).maybeSingle();
          remate.push('Cierra la obra del ' + escTg(ob?.cerrado ? diaES(ob.cerrado) : 'sin fecha de cierre'));
        } else {
          remate.push('Obra anterior a la aplicacion: no esta enlazada');
        }
        remate.push('Se quedo pendiente por: <b>' +
          escTg(PS_CAUSA_TG[String(a.ps_causa || '')] || String(a.ps_causa || 'sin indicar')) + '</b>' +
          (a.ps_causa_detalle ? '. ' + escTg(String(a.ps_causa_detalle)) : ''));
      }
      const cobro = a.cobrado
        ? 'Cobro: <b>cobrado en obra</b>, ' + escTg(eur(a.cobro_importe)) +
          (a.cobro_forma ? ' en ' + escTg(a.cobro_forma) : '') +
          (a.cobro_ref ? ' (' + escTg(a.cobro_ref) + ')' : '')
        : 'Cobro: <b>no se ha cobrado en obra</b>';
      /* Por qué NO se factura, cuando no se factura. Dos motivos distintos:
         el que marcó el técnico a mano, y el que viene del tipo de visita. */
      /* La garantía es subtipo desde el 04-11-2026, pero el histórico la tiene
         como tipo. Se miran las dos, igual que en la base de datos. */
      const porTipo = (a.tipo === 'garantia' || a.subtipo === 'garantia') ? 'es una visita de garantía'
                    : (a.tipo === 'comercial' ? 'es una visita comercial, para ofertar' : '');
      const facturar = a.sin_cargo
        ? 'Facturar: <b>NO</b>. ' + escTg(a.sin_cargo_motivo || 'marcada como que no se cobra')
        : (porTipo
            ? 'Facturar: <b>NO</b>, ' + porTipo
            : (a.cobrado
                ? 'Facturar: <b>SÍ</b>. Hay que facturarla igual, aunque esté cobrada'
                : 'Facturar: <b>SÍ</b>. Queda pendiente de facturar'));
      const r = await telegram([
        ...cabecera('PARTE CERRADO'),
        [
          a.hora_inicio && a.hora_fin ? `De ${escTg(hhmm(a.hora_inicio))} a ${escTg(hhmm(a.hora_fin))}` : '',
          a.horas != null ? `<b>${escTg(num(a.horas))} h</b>` : '',
          a.num_tecnicos > 1 ? `${a.num_tecnicos} técnicos` : '',
        ].filter(Boolean).join(' · '),
        ruta ? `Desplazamiento: ${escTg(ruta === 'km'
          ? (a.desplazamiento != null ? num(a.desplazamiento) + ' km' : 'por kilómetros')
          : nombreRuta)}` : '',
        /* Lo que se montó, antes del trabajo escrito: en el grupo se lee desde
           el móvil, y «Periféricos y seguridad» sin más no dice si fue una
           fotocélula o cuatro. (06-11-2026) */
        loQueSeMonta(a) ? `Se monta: ${escTg(loQueSeMonta(a))}` : '',
        a.subtipo === 'otros' && a.subtipo_detalle
          ? `Trabajo pedido: ${escTg(String(a.subtipo_detalle))}` : '',
        /* ---- Lo mismo que lleva el correo (07-11-2026) ----
           David: «Cuando recibimos el mensaje en Telegram del cierre, debemos
           encontrar toda la misma información que se envía al correo.» Faltaban
           el diagnóstico, el material gastado, cómo queda la puerta y el
           resultado de la revisión: justo lo que la oficina necesita para saber
           si hay que volver, qué hay que reponer y qué se le puede decir al
           cliente si llama. */
        a.diagnostico ? `Encontrado: ${escTg(a.diagnostico)}` : '',
        a.trabajo ? `Trabajo: ${escTg(a.trabajo)}` : '',
        a.estado_final ? `Cómo queda: ${escTg(a.estado_final)}` : '',
        matFilas.length ? 'Material:\n' + matFilas.map(x => '· ' + x).join('\n') : '',
        petFilas.length
          ? '<b>PIDE DAR DE ALTA EN EL CATÁLOGO:</b>\n' + petFilas.join('\n') +
            '\nEstá en Almacén, con la foto de la caja.'
          : '',
        revFilas.length ? revFilas.join('\n') : '',
        medFilas.length ? medFilas.join('\n') : '',
        remate.length ? remate.join('\n') : '',
        a.firma_ruta
          /* Con su documento si lo dio: el aviso a la oficina sirve para saber
             quién firmó, y un nombre de pila no identifica a nadie.
             (18-12-2026) */
          ? `Firmado por ${escTg(a.firma_nombre || 'el cliente')}` +
            (a.firma_nif ? ` (DNI ${escTg(a.firma_nif)})` : '')
          : `<b>Sin firma del cliente.</b> ${escTg(a.firma_sin || '')}`,
        cobro,
        facturar,
        a.pendiente ? `<b>QUEDA PENDIENTE:</b> ${escTg(a.pendiente_texto || 'sí')}` : '',
        pendientes.length
          ? '<b>A rematar en oficina:</b>\n' + pendientes.map(x => '· ' + escTg(x)).join('\n')
          : '',
      ].filter(Boolean).join('\n') + pieTg);
      /* ---- Y las fotos que hizo el técnico (07-11-2026) ----
         Van DESPUÉS del texto y en su propio mensaje: así el resumen se lee
         entero aunque las fotos tarden o fallen. Se firman diez minutos, que es
         de sobra para que Telegram las descargue. */
      let fotos = { fotos: 0 };
      try {
        const { data: fs } = await admin.from('fotos')
          .select('ruta, etapa').eq('aviso_id', a.id).order('creado').limit(10);
        const rutas = (fs || []).map((f: Record<string, string>) => f.ruta).filter(Boolean);
        if (rutas.length) {
          const { data: firmadas } = await admin.storage.from('fotos')
            .createSignedUrls(rutas, 600);
          const urls = (firmadas || [])
            .map((x: Record<string, string>) => x.signedUrl).filter(Boolean);
          fotos = await telegramFotos(urls,
            `Fotos de la visita · ${escTg(nombreCli || '')} · ${escTg(laPuerta)}`);
        }
      } catch (_) { /* el resumen ya se mandó: las fotos son un extra */ }
      return ok({ ok: true, ...r, ...fotos });
    }

    const contacto = [a.contacto_nombre, a.contacto_telefono, a.contacto_email].filter(Boolean).join(' · ') || a.contacto || '';
    const tel = (a.contacto_telefono || '').replace(/\s/g, '');
    const filas: string[][] = [
      ['Puerta', `<b>${p?.codigo || ''}</b> · ${p?.tipo || ''} ${p?.marca || ''} ${p?.modelo || ''}`],
      ['Cliente', p?.cliente || ''],
      ['Dirección', [p?.direccion, p?.ubicacion].filter(Boolean).join(' · ')],
      ['Tipo', laVisita(a)],
      /* Qué se monta o qué trabajo pidió la oficina, en el aviso de la visita
         nueva: es lo que el técnico necesita para cargar la furgoneta antes de
         salir, y volver por la pieza que falta son dos viajes cobrados como
         uno. (06-11-2026) */
      ['Se monta', loQueSeMonta(a)],
      ['Trabajo pedido', a.subtipo === 'otros' ? String(a.subtipo_detalle || '') : ''],
      ['Lo que dice', a.descripcion || ''],
      ['Contacto', tel ? `${a.contacto_nombre || ''} · <a href="tel:${tel}" style="color:#1C1817">${a.contacto_telefono}</a>${a.contacto_email ? ' · ' + a.contacto_email : ''}` : contacto],
      ['Visita prevista', a.fecha_prevista || ''],
    ];

    /* ---- Obra terminada, lista para facturar (28-11-2026) ----
       David: «Que avise cuando no queden asistencias abiertas.»

       Lo dispara la base de datos al cerrar la ÚLTIMA visita de una obra
       vendida con presupuesto. Para entonces ya se ha volcado el importe en esa
       visita, así que aquí solo se cuenta lo que hay.

       Va a los dos sitios, y no es repetirse: al grupo porque es el momento en
       que el técnico sale de la obra y la oficina se entera sin preguntar, y
       por correo porque esto no se atiende en el momento, se atiende el día que
       se factura, y un mensaje de Telegram de hace tres días no se encuentra.

       Si algo de esto falla, no pasa nada: el importe ya está puesto y la obra
       sale igual en «Pendiente de facturar». Esto solo avisa. */
    if (tipo === 'obra_lista') {
      const presu = String(presupuesto_id || '');
      if (!presu) return ok({ error: 'falta el presupuesto' }, 400);
      if (await yaAvisado(admin, 'obra_lista:' + presu)) return ok({ ok: true, repetido: true });

      const { data: pre } = await admin.from('presupuestos')
        .select('referencia, titulo, base, cliente_id').eq('id', presu).maybeSingle();
      if (!pre) return ok({ error: 'presupuesto no encontrado' }, 404);

      /* Las demasías las calcula la base, no este programa: si el número se
         calculara aquí, el correo y la pantalla acabarían diciendo cosas
         distintas el día que cambie la regla. */
      let demasias = 0;
      try {
        const { data: d } = await admin.rpc('obra_demasias', { p_presupuesto: presu });
        demasias = Number(d) || 0;
      } catch (_) { demasias = 0; }
      const pactado = Number(pre.base) || 0;
      const total = Math.round((pactado + demasias) * 100) / 100;

      let visitas = 0;
      try {
        const { data: xs } = await admin.rpc('obra_avisos', { p_presupuesto: presu });
        visitas = Array.isArray(xs) ? xs.length : 0;
      } catch (_) { visitas = 0; }

      const laObra = [pre.referencia, pre.titulo].filter(Boolean).join(' · ');
      const rTg = await telegram([
        ...cabecera('OBRA TERMINADA'),
        `Obra: <b>${escTg(laObra)}</b>`,
        `Pactado: <b>${escTg(eur(pactado))}</b>`,
        demasias ? `De más, fuera del presupuesto: <b>${escTg(eur(demasias))}</b>` : 'Sin nada fuera del presupuesto.',
        `A facturar: <b>${escTg(eur(total))}</b> sin IVA`,
        `${visitas} visita${visitas === 1 ? '' : 's'} en esta obra, y no queda ninguna abierta.`,
        'Ya se puede facturar.',
      ].filter(Boolean).join('\n') + pieTg);

      const rMail = await enviar([ADMIN_MAIL],
        'Obra terminada · ' + (laObra || 'sin referencia'),
        plantilla('Obra terminada, lista para facturar', [
          ['Obra', laObra],
          ['Cliente', nombreCli || ''],
          ['Pactado', eur(pactado)],
          ['De más', demasias ? eur(demasias) : 'Nada fuera del presupuesto'],
          ['A facturar', '<b>' + eur(total) + '</b> sin IVA'],
          ['Visitas', String(visitas)],
        ],
        'Se ha cerrado la última visita de esta obra y no queda ninguna abierta. ' +
        'El importe ya está puesto en la última visita, con lo pactado y lo que se ' +
        'hizo de más; las anteriores van a cero para que la obra se facture una sola vez.',
        'Lo que se hizo de más sale del material no marcado como de la oferta y de las horas ' +
        'apuntadas como de más. Si no hay que cobrarlo, se quita desde la valoración de la visita.'));

      return ok({ ok: true, ...rTg, correo: rMail });
    }

    /* ---- Visita cerrada: parte completo ----
       Dos entradas al mismo sitio:
         · tipo 'cerrado': lo dispara la base de datos al cerrar la visita. Manda el
           parte a la oficina y, si el técnico marcó la casilla, copia al cliente.
         · tipo 'parte':   lo pide la oficina desde la aplicación, con enviar_parte.
           Manda SOLO la copia del cliente, y no mira la casilla: si se pide, se
           manda. Sirve para enviarlo después o para repetirlo si no llegó. */
    if (tipo === 'cerrado' || tipo === 'parte') {
      const { data: mats } = await admin.from('materiales').select('*').eq('aviso_id', a.id).order('creado');
      const material = (mats || []).map(m => `${m.descripcion} · ${m.cantidad} ${m.unidad || ''}`).join('<br>');
      /* El material que el técnico ha pedido dar de alta porque no está en el
         catálogo (08-11-2026). En el correo va porque el correo es lo que la
         oficina archiva: así queda constancia de que ese material se gastó
         antes de existir en el catálogo, que es lo que explica un parte sin
         precio tres meses después. */
      let pedidoAlta = '';
      try {
        const { data: pets } = await admin.from('peticiones_material')
          .select('descripcion, unidad, cantidad, ean, estado').eq('aviso_id', a.id);
        pedidoAlta = (pets || [])
          .filter(p => String(p.estado || '') === 'pendiente')
          .map(p => `${p.descripcion}${p.cantidad != null ? ` · ${p.cantidad} ${p.unidad || 'ud'}` : ''}` +
                    `${p.ean ? ` · código de barras ${p.ean}` : ''}`)
          .join('<br>');
      } catch (_) { /* base sin barras.sql: el correo sale igual, sin esta fila */ }
      /* ---- El resumen del guión, UNA POR PUERTA (04-11-2026) ----
         Desde hoy una preventiva puede llevar varias puertas y cada una deja su
         propia revisión. Antes se traía una sola con .limit(1), así que en una
         visita de cuatro puertas el correo contaba la primera y callaba las
         otras tres: tres puertas revisadas que no constaban en ninguna parte. */
      const { data: revs } = await admin.from('revisiones').select('*').eq('aviso_id', a.id);
      const revFilas: string[][] = [];
      const nombreRes: Record<string, string> = { apta: 'Apta para el servicio', reservas: 'Apta con reservas', no_apta: 'NO APTA' };
      const varias = (revs || []).length > 1;
      for (const rev of (revs || [])) {
        let cual = '';
        if (rev.puerta_id) {
          const { data: pr } = await admin.from('puertas').select('codigo').eq('id', rev.puerta_id).maybeSingle();
          cual = pr?.codigo ? String(pr.codigo) : '';
        }
        const et = (t: string) => varias ? `${t} · ${cual || rev.tipo_puerta || ''}` : t;
        const malos = (rev.puntos || []).filter((x: Record<string, unknown>) => x.r === 'mal');
        revFilas.push([et('Revisión'), `${rev.tipo_puerta || ''} · ${nombreRes[rev.resultado] || 'Apta'}`]);
        if (rev.riesgo) revFilas.push([et('Atención'), '<b style="color:#B3271E">Riesgo para las personas: procede dejarla fuera de servicio</b>']);
        revFilas.push([et('No conformes'), malos.length
          ? malos.map((x: Record<string, string>) => '· ' + x.t + (x.nota ? ' (' + x.nota + ')' : '')).join('<br>')
          : 'Ninguno']);
        const medidos = (rev.puntos || []).filter((x: Record<string, unknown>) => x.v != null);
        if (medidos.length) revFilas.push([et('Valores medidos'),
          medidos.map((x: Record<string, string>) => x.t + ': <b>' + x.v + '</b>').join('<br>')]);
        if (rev.recomendaciones) revFilas.push([et('Recomendaciones'), rev.recomendaciones]);
      }
      const cierre: string[][] = [
        ...filas,
        ...revFilas,
        ['Diagnóstico', a.diagnostico || ''],
        ['Trabajo realizado', a.trabajo || ''],
        ['Materiales', material],
        ['Pide dar de alta', pedidoAlta],
        ['Tiempo', [a.horas != null ? a.horas + ' h' : '', a.num_tecnicos > 1 ? a.num_tecnicos + ' técnicos' : '',
                    a.desplazamiento != null ? a.desplazamiento + ' km' : ''].filter(Boolean).join(' · ')],
        ['Cómo queda', a.estado_final || ''],
        ['Pendiente', a.pendiente ? (a.pendiente_texto || 'Sí') : ''],
        ['Cobro', a.cobrado ? `${a.cobro_importe || 0} € · ${a.cobro_forma || ''}${a.cobro_ref ? ' · ' + a.cobro_ref : ''}` : 'No se ha cobrado en obra'],
        ['Firma', a.firma_ruta ? ('Firmado por ' + (a.firma_nombre || 'el cliente')) : ('Sin firma. ' + (a.firma_sin || ''))],
        ['Cerró la visita', a.cerrado_por || ''],
      ];
      /* El correo del cliente: primero el contacto de esta asistencia y, si no hay,
         el de su ficha. Antes solo se miraba contacto_email, de modo que cuando el
         correo estaba en la ficha del cliente la aplicación ofrecía mandarle el
         parte y no salía nada. Es el mismo orden que usa la casilla en la app. */
      let mailCli = (a.contacto_email || '').trim();
      if (!mailCli) {
        const cid = a.cliente_id || p?.cliente_id || null;
        if (cid) {
          const { data: c } = await admin.from('clientes').select('email').eq('id', cid).maybeSingle();
          mailCli = (c?.email || '').trim();
        }
      }
      const copiaCliente = () => enviar([mailCli],
        `Parte de asistencia · ${p?.codigo || 'Ariza Puertas'}`,
        plantilla('Parte de la visita', cierre.filter(l => !['Cobro', 'Cerró la visita'].includes(l[0])),
          'Gracias por confiar en Ariza Puertas y Automatismos. Este es el resumen de la visita.',
          'Si algo no cuadra, responde a este correo.', SIN_BOTON));

      // La oficina pide la copia del cliente y nada más
      if (tipo === 'parte') {
        if (!mailCli) return ok({ error: 'no hay ningún correo al que mandarlo' }, 400);
        const rc = await copiaCliente();
        if (rc.enviado) {
          await admin.from('avisos')
            .update({ enviado_cliente: true, parte_enviado_el: new Date().toISOString() })
            .eq('id', a.id);
        }
        return ok({ ok: true, ...rc });
      }

      const asunto = `Visita cerrada · ${laVisita(a)} · ${p?.codigo || ''} ${p?.cliente || ''}`;
      const cuerpo = plantilla('Parte de asistencia', cierre,
        `${a.cerrado_por || 'El técnico'} ha cerrado la visita${a.pendiente ? '. <b>Queda algo pendiente.</b>' : '.'}`,
        'Parte generado por ARIZA SAT');
      const r = await enviar([ADMIN_MAIL], asunto, cuerpo);
      // copia al cliente, si el técnico lo marcó al cerrar
      if (a.enviado_cliente && mailCli) {
        const rc = await copiaCliente();
        if (rc.enviado) {
          await admin.from('avisos')
            .update({ parte_enviado_el: new Date().toISOString() })
            .eq('id', a.id);
        }
      }
      return ok({ ok: true, ...r, copiaCliente: a.enviado_cliente ? (mailCli || 'sin correo') : 'no pedida' });
    }

    if (tipo === 'asignado') {
      let mailTec = '';
      if (a.tecnico_id) {
        const { data: u } = await admin.auth.admin.getUserById(a.tecnico_id);
        mailTec = u?.user?.email || '';
      }
      const r = await enviar([mailTec, ADMIN_MAIL],
        `Trabajo asignado · ${p?.codigo || ''} · ${p?.cliente || ''}`,
        plantilla('Tienes un trabajo asignado', filas,
          `Se te ha asignado ${(TIPOS[a.tipo] || 'un aviso').toLowerCase()} en ${p?.cliente || 'un cliente'}.`,
          'Lo tienes también en la app, en «Mis avisos».'));
      return ok({ ok: true, ...r });
    }

    const comercial = a.tipo === 'comercial';
    const r = await enviar([ADMIN_MAIL],
      (comercial ? 'Piden presupuesto · ' : 'Aviso de avería · ') + (p?.codigo || '') + ' · ' + (p?.cliente || ''),
      plantilla(comercial ? 'Petición de presupuesto' : 'Aviso de avería', filas,
        comercial
          ? 'Un cliente ha pedido oferta escaneando el QR de esta puerta. Conviene llamarle hoy.'
          : 'Un cliente ha dado un aviso escaneando el QR de esta puerta.',
        'Entró por la etiqueta QR · ARIZA SAT'));
    return ok({ ok: true, ...r });
  } catch (e) {
    return ok({ error: String(e) }, 500);
  }
});
