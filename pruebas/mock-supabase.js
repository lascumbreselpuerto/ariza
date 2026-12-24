/* ================================================================
   Simulador de Supabase para el banco de pruebas de ARIZA SAT.
   Reconstruido el 10-10-2026 después de que el entorno se reciclara.

   No pretende imitar Postgres: imita exactamente lo que la aplicación
   le pide. Una base de datos en memoria por pestaña, un constructor de
   consultas con los métodos que la aplicación encadena, almacenamiento
   de ficheros en memoria y los procedimientos (RPC) que la aplicación
   llama de verdad.
   ================================================================ */

let n = 0;
const id = () => 'id-' + (++n).toString().padStart(6, '0');
const ahora = () => new Date().toISOString();

/* Tokens de etiqueta: cuatro caracteres del mismo alfabeto que usa la
   aplicación (ACDEFHJKLMNPQRTUVWXY3479, sin letras que se confundan a simple
   vista). Fijos y no aleatorios, para que una prueba pueda escribir el código
   entero de una etiqueta concreta y no cambie de una vuelta a otra. */
const TOKENS = ['KJ47','M3QP','RTUV','WXY9','ACDE','FHJK','LMNP','QRTU','VWXY','3479','AC34','DE79'];
/* Y para las pruebas que se inventan etiquetas sobre la marcha: un token válido
   deducido del código, siempre el mismo para el mismo código. */
const ABC_TOKEN = 'ACDEFHJKLMNPQRTUVWXY3479';
function tokenDe(cod){
  const s = String(cod || '');
  let n = 7;
  for (let i = 0; i < s.length; i++) n = (n * 31 + s.charCodeAt(i)) >>> 0;
  let t = '';
  for (let i = 0; i < 4; i++){ t += ABC_TOKEN[n % ABC_TOKEN.length]; n = Math.floor(n / ABC_TOKEN.length) + 11; }
  return t;
}
if (typeof window !== 'undefined') window.__TOKEN = tokenDe;

/* ---- Semilla ---- */
function semilla(){
  const cliente = {
    id: id(), nombre: 'Comunidad Las Flores', nif: 'H11223344',
    direccion: 'Avenida de la Bajamar 14, 11500 El Puerto de Santa María',
    telefono: '600 000 001', email: 'presidencia@lasflores.es',
    contrato: false, archivado: false, creado: ahora(),
  };
  const cliente2 = {
    id: id(), nombre: 'Talleres Guadalete', nif: 'B11556677',
    direccion: 'Polígono El Palmar, nave 7, 11500 El Puerto de Santa María',
    telefono: '600 000 002', email: 'taller@guadalete.es',
    contrato: true, archivado: false, creado: ahora(),
  };
  const puerta = {
    id: id(), codigo: 'AR-0001', cliente_id: cliente.id, cliente: cliente.nombre,
    direccion: cliente.direccion, ubicacion: 'Rampa de garaje',
    tipo: 'Corredera', marca: 'Erreka', modelo: 'Rino 4',
    estado: 'ok', token: TOKENS[0], creado: ahora(),
  };
  const puerta2 = {
    id: id(), codigo: 'AR-0002', cliente_id: cliente2.id, cliente: cliente2.nombre,
    direccion: cliente2.direccion, ubicacion: 'Muelle 2',
    tipo: 'Seccional', marca: 'Hörmann', modelo: 'SPU F42',
    estado: 'ok', token: TOKENS[1], creado: ahora(),
  };
  const perfil = {
    id: 'usuario-admin', nombre: 'David Ariza Arana',
    rol: 'admin', activo: true, creado: ahora(),
  };
  /* ---- Un segundo técnico (22-11-2026) ----
     Hasta hoy el simulador tenía una sola ficha de equipo, y con una no se
     puede probar lo que se hace entre dos: asignar una instalación a los dos,
     que al segundo le salga en su pantalla, o que el parte cambie de dueño.

     La prueba de asignar en basico.mjs daba verde con una sola ficha porque no
     había a quién más marcar, o sea que decía «OK» sin haber probado nada. Con
     este segundo técnico esa comprobación pasa a probarse de verdad. */
  const perfil2 = {
    id: 'usuario-tecnico2', nombre: 'Dani Segundo',
    rol: 'tecnico', activo: true, creado: ahora(),
  };
  return {
    clientes: [cliente, cliente2],
    puertas: [puerta, puerta2],
    perfiles: [perfil, perfil2],
    /* Doce etiquetas, de las que dos están ya puestas en las puertas de arriba.
       Eran tres hasta el 09-11-2026, y con tres bastaba porque nadie las
       gastaba. Ese día la etiqueta pasó a ser obligatoria al crear una puerta
       desde una asistencia, así que cada alta consume una: con tres, la segunda
       prueba de una misma suite se quedaba sin ninguna libre y fallaba por eso,
       no por lo que estaba probando. Un rollo de etiquetas de verdad tampoco
       trae tres. */
    /* Los tokens son de CUATRO caracteres del alfabeto de la aplicación
       (ACDEFHJKLMNPQRTUVWXY3479), como los que genera token() de verdad.
       Hasta el 10-11-2026 aquí ponía 'tok-0001', que no es un token: no encaja
       con el formato, así que ninguna prueba podía escanear una etiqueta y el
       hueco del escaneo llevaba meses sin tapar. Un simulador con datos que no
       existen prueba cosas que no pasan. */
    etiquetas: Array.from({ length: 12 }, (_, i) => ({
      codigo: 'AR-' + String(i + 1).padStart(4, '0'),
      token: TOKENS[i],
      creado: ahora(),
    })),
    avisos: [],
    ajustes: [],
    contratos: [],
    contrato_puertas: [],
    tarifas: [{
      id: id(), hora_tecnico: 38, hora_equipo: 62, desplazamiento: 25,
      minimo_horas: 1, margen_material: 35, kilometro: 0.45,
    }],
    catalogo: [],
    valoraciones: [],
    expedientes: [],
    expediente_fotos: [],
    expediente_docs: [],
    materiales: [],
    documentos: [],
    fotos: [],
    /* Las peticiones de material a la oficina: servidor/barras.sql (08-11-2026) */
    peticiones_material: [],
    articulos: [],
    movimientos: [],
    revisiones: [],
    /* Cómo está la puerta de normativa en cada visita:
       servidor/conformidad-visita.sql (09-11-2026) */
    conformidad_visita: [],
    /* El hilo de conversación de una asistencia y de una puerta:
       servidor/mensajes.sql (12-11-2026) */
    mensajes: [],
    medidas: [],
    componentes: [],
    centros: [],
    partes: [],
    lineas_parte: [],
    historico: [],
    ubicaciones: [{ id:'ubi-nave', nombre:'Nave', tipo:'nave', activo:true, creado: ahora() }],
    presupuestos: [],
    presupuesto_lineas: [],
    textos_presu: [],
    contactos: [],
    presupuesto_envios: [],   /* al insertar se les pone token, como en el servidor */
    presupuesto_visitas: [],
    presupuesto_adjuntos: [],
    /* Lo que lleva cada kit (servidor/kits.sql, 11-12-2026) */
    articulo_kit: [],
    proveedores: [],
    conjuntos: [],
    conjunto_lineas: [],
    jornadas: [],
    entregas_obra: [],
    aviso_puertas: [],
    /* Los viajes en balde de cada asistencia (servidor/baldes.sql, 24-12-2026).
       Si esta tabla no estuviera, el cierre en balde fallaría al apuntar el
       viaje y el parte no se guardaría: así se comporta igual que el servidor. */
    aviso_baldes: [],
    movimientos_material: [],
    __bajas: [],          /* la vista bajas_material, recalculada al leerla */
    materiales_previstos: [],
  };
}

function existenciasCalculadas(){
  const suma = {};
  (DB.movimientos_material || []).forEach(m => {
    const n = Number(m.cantidad || 0);
    if (m.hasta){ const k = m.articulo_id+'|'+m.hasta; suma[k] = (suma[k] || 0) + n; }
    if (m.desde){ const k = m.articulo_id+'|'+m.desde; suma[k] = (suma[k] || 0) - n; }
  });
  return Object.keys(suma).filter(k => suma[k] !== 0).map(k => ({
    articulo_id: k.split('|')[0], ubicacion_id: k.split('|')[1], cantidad: suma[k] }));
}

const DB = semilla();

/* Los tres campos de empresa que el servidor manda a las pantallas públicas:
   los mismos que van impresos en la etiqueta de la puerta, y ni uno más. Si no
   hay ajustes de empresa, el servidor devuelve null y la aplicación se queda
   sin pie, que es mejor que un pie con el nombre de otra empresa. */
const soloMarca = () => {
  const em = ((DB.ajustes.find(x => x.clave === 'empresa') || {}).valor) || null;
  if (!em) return null;
  return { razon_social: em.razon_social || '',
           nombre_comercial: em.nombre_comercial || '',
           telefono: em.telefono || '' };
};

/* Los ajustes de arranque llegan desde la prueba, como en el entorno real
   llegan de la tabla «ajustes». */
if (typeof window !== 'undefined' && window.__AJUSTES)
  Object.entries(window.__AJUSTES).forEach(([clave, valor]) =>
    DB.ajustes.push({ clave, valor, actualizado: ahora() }));

/* Cada prueba puede retocar la semilla antes de que arranque la aplicación. */
if (typeof window !== 'undefined' && typeof window.__PARCHE === 'function')
  window.__PARCHE(DB);

if (typeof window !== 'undefined') window.__DB = DB;

/* ---- Utilidades ---- */
const clonar = x => (x === undefined || x === null) ? x : JSON.parse(JSON.stringify(x));

/* ---------------------------------------------------------------------------
   «catalogo» ES UNA VISTA, no una tabla                        11-12-2026

   POR QUÉ ESTO EXISTE
   David, probando los productos en kit: «he ido a almacén, he editado un
   producto, le he marcado kit y no hace nada diferente, e incluso si vuelves a
   entrar en editar de nuevo esa marca de kit sale desmarcado.»

   Tenía razón. En la base de verdad hay dos sitios: la tabla «articulos», con
   todas sus columnas, y la VISTA «catalogo», que es la que la aplicación lee en
   casi todas las pantallas y que enumera 18 columnas A MANO. La marca de kit se
   guardaba en la tabla y se leía de la vista, donde esa columna no existía. Así
   que se guardaba bien y al repintar salía desmarcada.

   Y el fallo gordo era el otro: el descuento del material al cerrar la visita
   también lee de la vista, así que tampoco reconocía el kit y habría descontado
   el kit entero en vez de sus piezas. Eso no se ve hasta que no cuadra el
   inventario, que es la peor forma de enterarse.

   POR QUÉ NO LO CAZARON LAS 50 PRUEBAS DE LOS KITS
   Porque aquí «catalogo» era la MISMA LISTA que «articulos»: las suites hacen
   «db.catalogo = db.articulos» y se daba por bueno. Un simulador que no
   reproduce la diferencia entre una tabla y una vista deja pasar exactamente
   esto. Mismo caso que las columnas uuid del 08-11-2026.

   Así que ahora la vista se construye al leerla, con SUS columnas y nada más,
   y da igual lo que una prueba haya metido en db.catalogo: se ignora. Si la
   aplicación lee del catálogo una columna que la vista no tiene, aquí sale
   undefined igual que en producción.

   SI SE AÑADE UNA COLUMNA A LA VISTA EN servidor/, HAY QUE AÑADIRLA AQUÍ.
   La lista se lee de la vista de verdad: ver «create or replace view
   public.catalogo» en servidor/instalar-ariza-sat.sql. */
const COLUMNAS_CATALOGO = [
  'id', 'descripcion', 'referencia', 'unidad', 'codigo', 'token', 'familia',
  'marca', 'proveedor', 'proveedor_id', 'minimo', 'ubicacion', 'ean', 'notas',
  'activo', 'detalle', 'foto_ruta',
  /* Añadidas el 11-12-2026 con los productos en kit: sin ellas, la ficha del
     artículo y el descuento al cerrar la visita no sabían que algo era un kit. */
  'es_kit', 'kit_descuenta',
];
const vistaCatalogo = () => (DB.articulos || []).map(a => {
  const o = {};
  COLUMNAS_CATALOGO.forEach(c => { o[c] = a[c]; });
  return o;
});

const tabla = t => {
  if (t === 'catalogo') return vistaCatalogo();
  return (DB[t] = DB[t] || []);
};

/* ---------------------------------------------------------------------------
   Las columnas que en la base de datos de verdad son UUID       08-11-2026

   POR QUÉ ESTO EXISTE
   David: «Cuando la oficina da de alta un producto que los técnicos han
   solicitado, sigue apareciendo en material que piden los técnicos.»

   La causa era que la aplicación mandaba el NOMBRE de quien resolvía la
   petición («David Ariza») a una columna que guarda el IDENTIFICADOR del
   usuario. Postgres rechazaba el cambio entero y la petición se quedaba
   pendiente. Pero el banco de pruebas lo daba por bueno, porque este simulador
   guardaba lo que le echaran sin mirar el tipo.

   Un banco que no castiga lo que la base de datos castiga sirve para la mitad
   de lo que uno cree. Así que ahora estas columnas se comprueban aquí igual
   que allí: si no parece un uuid, la orden falla.

   La lista se amplía según hagan falta: no están todas las columnas uuid de la
   aplicación, están las que una persona puede confundir con un nombre o un
   texto, que son las que de verdad se equivocan.

   CÓMO SE HIZO ESTA LISTA, QUE TAMBIÉN TIENE SU HISTORIA
   La primera versión la escribí de memoria y traía dos errores: puse
   «ubicaciones.creado_por» como identificador cuando es TEXTO, y me inventé una
   columna «tecnico_id» que en realidad se llama «perfil_id». Resultado: cinco
   pruebas del almacén en rojo por culpa de la comprobación, no del programa.
   Esta lista está sacada LEYENDO los ficheros de servidor/, columna a columna.
   Solo están las tablas cuyo SQL está en el repositorio: de «avisos»,
   «puertas» y «perfiles» no está, así que no se adivinan.

   OJO con una cosa que se ve aquí y vale la pena entender: en el almacén
   conviven «creado_por», que guarda el NOMBRE para leerlo de un vistazo en el
   historial, y «creado_por_id», que guarda QUIÉN es de verdad. Son dos
   columnas distintas a propósito. El fallo del 08-11-2026 fue meter un nombre
   donde iba un identificador. */
const COLUMNAS_UUID = {
  /* servidor/barras.sql */
  peticiones_material: ['aviso_id', 'articulo_id', 'creado_por', 'resuelto_por'],
  /* servidor/almacen.sql y servidor/almacenes.sql. «creado_por» NO está: ahí
     es texto, el nombre de quien lo hizo. El identificador es creado_por_id. */
  movimientos_material: ['articulo_id', 'desde', 'hasta', 'aviso_id',
                         'puerta_id', 'creado_por_id'],
  /* servidor/almacen.sql. «creado_por» tampoco: es texto. */
  ubicaciones: ['perfil_id'],
  /* servidor/conformidad-visita.sql. «quien» NO está: es el nombre escrito
     del técnico, a propósito, para que un parte entregado no se reescriba. */
  conformidad_visita: ['aviso_id', 'puerta_id', 'perfil_id'],
  /* servidor/mensajes.sql. «quien» NO está, por lo mismo: es el nombre escrito
     en el momento, para que el mensaje siga diciendo quién lo escribió aunque
     ese técnico se dé de baja. */
  mensajes: ['aviso_id', 'puerta_id', 'perfil_id'],
};
/* Vale cualquier cosa con pinta de uuid, y también los identificadores que
   fabrica este simulador («id-000007») y los que inventan las pruebas
   («art-banda»): lo que NO vale es un nombre de persona o una frase, que es lo
   que se escapó. */
const PARECE_UUID = v =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) ||
  /^[a-z0-9]+(-[a-z0-9]+)*$/i.test(v) && !/\s/.test(v);

function vigilarUuid(nombreTabla, payload){
  const cols = COLUMNAS_UUID[nombreTabla];
  if (!cols || !payload) return null;
  const filas = Array.isArray(payload) ? payload : [payload];
  for (const fila of filas){
    for (const c of cols){
      const v = fila[c];
      if (v === undefined || v === null || v === '') continue;
      if (typeof v !== 'string' || !PARECE_UUID(v))
        return { message: 'invalid input syntax for type uuid: "' + v + '" (columna ' +
                          nombreTabla + '.' + c + ')',
                 code: '22P02' };
    }
  }
  return null;
}

/* Constructor de consultas. Es «thenable»: al esperarlo resuelve {data,error}. */
class Consulta {
  constructor(t){
    this.t = t; this.op = 'select'; this.filtros = []; this.ord = null;
    this.lim = null; this.payload = null; this.devolver = false;
    this.uno = false; this.conflicto = null; this.contar = false;
  }
  /* --- operaciones --- */
  select(cols, opciones){
    if (this.op === 'select') this.cols = cols || '*';
    else this.devolver = true;
    if (opciones && opciones.count) this.contar = true;
    return this;
  }
  insert(o){ this.op = 'insert'; this.payload = o; return this; }
  update(o){ this.op = 'update'; this.payload = o; return this; }
  upsert(o, opciones){
    this.op = 'upsert'; this.payload = o;
    this.conflicto = (opciones && opciones.onConflict) || 'id';
    return this;
  }
  delete(){ this.op = 'delete'; return this; }
  /* --- filtros --- */
  eq(c, v){ this.filtros.push(x => String(x[c]) === String(v)); return this; }
  neq(c, v){ this.filtros.push(x => String(x[c]) !== String(v)); return this; }
  is(c, v){ this.filtros.push(x => (v === null ? (x[c] === null || x[c] === undefined) : x[c] === v)); return this; }
  not(c, op, v){ this.filtros.push(x => !(op === 'is' ? (x[c] === null || x[c] === undefined) : String(x[c]) === String(v))); return this; }
  in(c, arr){ this.filtros.push(x => arr.map(String).indexOf(String(x[c])) >= 0); return this; }
  gte(c, v){ this.filtros.push(x => x[c] >= v); return this; }
  lte(c, v){ this.filtros.push(x => x[c] <= v); return this; }
  gt(c, v){ this.filtros.push(x => x[c] > v); return this; }
  lt(c, v){ this.filtros.push(x => x[c] < v); return this; }
  like(c, v){ const r = new RegExp(String(v).replace(/%/g,'.*'), 'i'); this.filtros.push(x => r.test(x[c]||'')); return this; }
  ilike(c, v){ return this.like(c, v); }
  or(expr){
    /* Solo lo que usa la aplicación: "campo.eq.valor,campo2.eq.valor" */
    const partes = String(expr).split(',').map(p => p.split('.'));
    this.filtros.push(x => partes.some(([c, op, v]) =>
      op === 'eq' ? String(x[c]) === String(v) : op === 'is' ? (x[c] === null || x[c] === undefined) : false));
    return this;
  }
  order(c, o){ this.ord = { c, asc: !(o && o.ascending === false) }; return this; }
  limit(k){ this.lim = k; return this; }
  range(a, b){ this.desde = a; this.lim = (b - a + 1); return this; }
  single(){ this.uno = 'estricto'; return this; }
  maybeSingle(){ this.uno = 'quizas'; return this; }
  /* --- ejecución --- */
  _filas(){
    /* «existencias_material» no es una tabla: en Postgres es una vista que suma
       los movimientos. Aquí se calcula igual, para que el banco pruebe lo mismo
       que ocurre de verdad y no un número guardado a mano. */
    let f = this.t === 'existencias_material' ? existenciasCalculadas() : tabla(this.t);
    this.filtros.forEach(fn => { f = f.filter(fn); });
    return f;
  }
  _ejecutar(){
    const t = tabla(this.t);
    let data = null;
    try {
      /* Lo mismo que haría Postgres: si a una columna uuid le llega algo que no
         lo es, la orden entera falla. (08-11-2026) */
      if (this.op === 'insert' || this.op === 'update' || this.op === 'upsert'){
        const mal = vigilarUuid(this.t, this.payload);
        if (mal) return { data: null, error: mal, count: null };
      }
      if (this.op === 'select'){
        let f = this._filas().slice();
        if (this.ord) f.sort((a, b) => {
          const x = a[this.ord.c], y = b[this.ord.c];
          const r = (x === y) ? 0 : ((x === null || x === undefined) ? -1 :
                     (y === null || y === undefined) ? 1 : (x > y ? 1 : -1));
          return this.ord.asc ? r : -r;
        });
        if (this.desde) f = f.slice(this.desde);
        if (this.lim !== null) f = f.slice(0, this.lim);
        data = clonar(f);
      }
      else if (this.op === 'insert'){
        const arr = Array.isArray(this.payload) ? this.payload : [this.payload];
        const nuevas = arr.map(o => Object.assign({ id: id(), creado: ahora() }, clonar(o)));
        /* Lo mismo que hace el disparador del servidor desde el 16-12-2026: a
           cada envío se le pone su token si no trae uno. Es de donde sale el
           enlace propio de cada destinatario, así que sin esto el simulador no
           se parecería a la realidad y las pruebas del enlace propio no
           probarían nada. */
        if (this.t === 'presupuesto_envios')
          nuevas.forEach(x => { if (!x.token) x.token = 'ENV' + id().slice(0, 9).toUpperCase(); });
        nuevas.forEach(x => t.push(x));
        data = clonar(nuevas);
      }
      else if (this.op === 'update'){
        const f = this._filas();
        f.forEach(x => Object.assign(x, clonar(this.payload)));
        data = clonar(f);
      }
      else if (this.op === 'upsert'){
        const arr = Array.isArray(this.payload) ? this.payload : [this.payload];
        const claves = String(this.conflicto).split(',').map(s => s.trim());
        const hechas = [];
        arr.forEach(o => {
          const ya = t.find(x => claves.every(k => String(x[k]) === String(o[k])));
          if (ya){ Object.assign(ya, clonar(o)); hechas.push(ya); }
          else { const nueva = Object.assign({ id: id(), creado: ahora() }, clonar(o));
                 t.push(nueva); hechas.push(nueva); }
        });
        data = clonar(hechas);
      }
      else if (this.op === 'delete'){
        const f = this._filas();
        f.forEach(x => { const i = t.indexOf(x); if (i >= 0) t.splice(i, 1); });
        data = clonar(f);
      }
    } catch(err){
      return { data:null, error:{ message: err.message } };
    }
    if (this.uno){
      const uno = Array.isArray(data) ? (data[0] || null) : data;
      if (this.uno === 'estricto' && !uno)
        return { data:null, error:{ message:'No se ha encontrado la fila' } };
      return { data: uno, error:null, count: Array.isArray(data) ? data.length : (data?1:0) };
    }
    if (this.op !== 'select' && !this.devolver) return { data:null, error:null };
    return { data, error:null, count: Array.isArray(data) ? data.length : 0 };
  }
  then(resolver, rechazar){
    try { return Promise.resolve(this._ejecutar()).then(resolver, rechazar); }
    catch(err){ return Promise.resolve({ data:null, error:{ message:err.message } }).then(resolver); }
  }
  catch(fn){ return this.then(x => x).catch(fn); }
  finally(fn){ return this.then(x => x).finally(fn); }
}

/* ---- Almacenamiento de ficheros ---- */
const FICHEROS = new Map();   // bucket/ruta -> { blob, tipo }
const PNG_VACIO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJ'+
                  'AAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==';
function almacen(bucket){
  return {
    async upload(ruta, blob, opciones){
      FICHEROS.set(bucket + '/' + ruta, { blob, tipo: (opciones||{}).contentType || '' });
      return { data:{ path: ruta }, error:null };
    },
    async remove(rutas){
      (rutas||[]).forEach(r => FICHEROS.delete(bucket + '/' + r));
      return { data:[], error:null };
    },
    async download(ruta){
      const x = FICHEROS.get(bucket + '/' + ruta);
      return x ? { data: x.blob, error:null }
               : { data:null, error:{ message:'No existe el fichero' } };
    },
    /* Listado por carpeta, como el de verdad: las carpetas vienen con id y
       metadata a null, y los ficheros con su tamaño. */
    async list(prefijo, opciones){
      const pre = prefijo ? String(prefijo).replace(/^\/+|\/+$/g, '') : '';
      const raiz = pre ? pre + '/' : '';
      const vistos = new Map();
      for (const clave of FICHEROS.keys()){
        if (!clave.startsWith(bucket + '/')) continue;
        const ruta = clave.slice(bucket.length + 1);
        if (raiz && !ruta.startsWith(raiz)) continue;
        const resto = ruta.slice(raiz.length);
        if (!resto) continue;
        const corte = resto.indexOf('/');
        if (corte < 0){
          const x = FICHEROS.get(clave);
          let tam = 0;
          try { tam = (x.blob && x.blob.size) || 0; } catch(_){}
          vistos.set(resto, { name: resto, id: 'f-'+resto,
                              metadata: { size: tam, mimetype: x.tipo || '' } });
        } else {
          const carpeta = resto.slice(0, corte);
          if (!vistos.has(carpeta))
            vistos.set(carpeta, { name: carpeta, id: null, metadata: null });
        }
      }
      return { data: [...vistos.values()], error: null };
    },
    async createSignedUrl(ruta){
      const x = FICHEROS.get(bucket + '/' + ruta);
      if (!x) return { data:null, error:{ message:'No existe el fichero' } };
      let url = PNG_VACIO;
      try { if (x.blob instanceof Blob) url = URL.createObjectURL(x.blob); } catch(_){}
      return { data:{ signedUrl: url }, error:null };
    },
    async createSignedUrls(rutas){
      const out = [];
      for (const r of (rutas||[])){
        const u = await this.createSignedUrl(r);
        out.push(u.data ? { path:r, signedUrl:u.data.signedUrl } : { path:r, error:'no existe' });
      }
      return { data: out, error:null };
    },
    /* Devuelve una dirección que el navegador PUEDA cargar, igual que la de
       verdad. Hasta el 02-11-2026 devolvía la cadena «blob:bucket/ruta», que no
       es una dirección válida: Chromium la rechazaba y dejaba un error de
       consola en cada prueba que pintaba una foto. Ese error no era de la
       aplicación, pero ensuciaba el banco, y un banco con ruido de fondo acaba
       siendo un banco donde no se mira el ruido. */
    getPublicUrl(ruta){
      /* Se apunta qué ha pedido la aplicación, que es lo que importa de
         verdad: de qué cubo y con qué ruta, y sin firmar. */
      DB.__publicas = (DB.__publicas || []).concat([bucket + '/' + ruta]);
      const x = FICHEROS.get(bucket + '/' + ruta);
      let url = PNG_VACIO;
      try { if (x && x.blob instanceof Blob) url = URL.createObjectURL(x.blob); } catch(_){}
      return { data:{ publicUrl: url } };
    },
  };
}

/* ---- Procedimientos ---- */
/* ---- Las bajas de material con su coste (08-11-2026) ----
   Es una VISTA en la base de datos, así que aquí se calcula al leerla, igual
   que la calcula Postgres: de los movimientos con motivo de baja, con el coste
   del artículo. La regla de que solo la ve gestión la pone el servidor con
   es_gestion(); aquí el usuario del simulador es administrador, así que la ve. */
function bajasMaterial(){
  const nombreMotivo = { baja_roto:'Roto', baja_perdido:'Perdido', baja_otro:'Otro' };
  return (DB.movimientos_material || [])
    .filter(m => ['baja_roto','baja_perdido','baja_otro','baja'].includes(String(m.motivo||'')))
    .map(m => {
      const a = (DB.articulos || []).find(x => String(x.id) === String(m.articulo_id)) || {};
      const u = (DB.ubicaciones || []).find(x => String(x.id) === String(m.desde)) || null;
      const p = (DB.perfiles || []).find(x => String(x.id) === String(m.creado_por_id)) || null;
      const coste = Number(a.coste || 0) * Number(m.cantidad || 0);
      return { id: m.id, creado: m.creado, motivo: m.motivo,
               motivo_nombre: nombreMotivo[m.motivo] || 'Baja (antes del 08-11-2026)',
               cantidad: m.cantidad, nota: m.nota,
               articulo_id: m.articulo_id, articulo: a.descripcion,
               articulo_codigo: a.codigo, unidad: a.unidad, familia: a.familia,
               coste_unidad: a.coste == null ? null : Number(a.coste),
               coste_total: Math.round(coste * 100) / 100,
               ubicacion_id: m.desde, almacen: u ? u.nombre : null,
               almacen_tipo: u ? u.tipo : null,
               creado_por: m.creado_por, creado_por_id: m.creado_por_id,
               quien: p ? p.nombre : null,
               aviso_id: m.aviso_id, puerta_id: m.puerta_id };
    });
}

const RPC = {
  /* El resumen de bajas por mes, almacén y motivo, igual que la función de la
     base de datos. */
  resumen_bajas({ p_desde, p_hasta } = {}){
    const filas = bajasMaterial().filter(b => {
      if (p_desde && String(b.creado || '') < String(p_desde)) return false;
      if (p_hasta && String(b.creado || '').slice(0,10) > String(p_hasta)) return false;
      return true;
    });
    const mapa = new Map();
    filas.forEach(b => {
      const clave = [String(b.creado||'').slice(0,7), b.almacen || 'Sin almacén', b.motivo_nombre].join('|');
      const ya = mapa.get(clave) || { mes: String(b.creado||'').slice(0,7),
        almacen: b.almacen || 'Sin almacén', motivo_nombre: b.motivo_nombre,
        cuantas: 0, coste_total: 0 };
      ya.cuantas++; ya.coste_total += Number(b.coste_total || 0);
      mapa.set(clave, ya);
    });
    return [...mapa.values()]
      .map(x => ({ ...x, coste_total: Math.round(x.coste_total * 100) / 100 }))
      .sort((a, b) => (b.mes || '').localeCompare(a.mes || '') ||
                      Number(b.coste_total) - Number(a.coste_total));
  },
  /* Enviar el parte al cliente. En la aplicación de verdad esto encola un correo
     en el servidor; aquí se apunta la llamada en DB.__partes para que el banco
     pueda comprobar que se ha pedido, a qué visita y a qué correo. */
  enviar_parte({ p_aviso }){
    const a = DB.avisos.find(x => String(x.id) === String(p_aviso));
    if (!a || !a.cerrado) return false;
    const pu = a.puerta_id ? DB.puertas.find(x => String(x.id) === String(a.puerta_id)) : null;
    const c1 = a.cliente_id ? DB.clientes.find(x => String(x.id) === String(a.cliente_id)) : null;
    const c2 = pu && pu.cliente_id ? DB.clientes.find(x => String(x.id) === String(pu.cliente_id)) : null;
    const mail = ((a.contacto_email||'').trim()) || ((c1&&c1.email||'').trim()) || ((c2&&c2.email||'').trim());
    if (!mail) return false;
    (DB.__partes = DB.__partes || []).push({ aviso_id: a.id, mail, cuando: ahora() });
    a.enviado_cliente = true;
    a.parte_enviado_el = ahora();
    return true;
  },
  crear_expediente({ p_puerta, p_situacion, p_familia, p_aviso }){
    const pu = DB.puertas.find(x => String(x.id) === String(p_puerta));
    if (!pu) return { ok:false, motivo:'sin_puerta' };
    const nro = DB.expedientes.length + 1;
    const referencia = 'EXP-2026-' + String(nro).padStart(4, '0');
    const fila = {
      id: id(), referencia, puerta_id: pu.id, cliente_id: pu.cliente_id,
      aviso_id: p_aviso || null, situacion: p_situacion || '', familia: p_familia || '',
      estado: 'borrador', datos: {}, fecha_puesta_servicio: null,
      autor: 'David Ariza Arana', creado: ahora(), actualizado: ahora(),
    };
    DB.expedientes.push(fila);
    return { ok:true, id: fila.id, referencia };
  },
  emitir_expediente({ p_exp, p_firmante, p_cargo }){
    if (!p_firmante) return { ok:false, motivo:'sin_firmante' };
    const e = DB.expedientes.find(x => String(x.id) === String(p_exp));
    if (!e) return { ok:false, motivo:'sin_expediente' };
    e.estado = 'emitido';
    e.firmante = p_firmante;
    e.firmante_cargo = p_cargo || '';
    e.fecha_emision = ahora().slice(0, 10);
    e.actualizado = ahora();
    return { ok:true, id: e.id, referencia: e.referencia };
  },
  siguiente_contrato(){ return 'CT-2026-' + String(DB.contratos.length + 1).padStart(3, '0'); },
  generar_preventivas(){ return { ok:true, creadas:0 }; },
  /* El simulador NO calcula los importes de la visita: esa fórmula vive en
     Supabase y se prueba aparte, contra un Postgres de verdad, en
     pruebas/sql/valoracion-pruebas.sql. Duplicarla aquí sería tener la misma
     cuenta escrita en dos sitios, que es justo lo que no se quiere.

     Lo que SÍ hace, desde el 02-11-2026, es lo único que la aplicación mira
     después de llamarla: poner precio a las líneas de material que puedan
     tenerlo. Sin esto no se podía probar la diferencia entre «se ha puesto el
     precio» y «no se ha puesto», que es el fallo que apareció en campo.
     Y deja constancia de a qué avisos se le ha pedido el cálculo. */
  valorar_aviso({ p_aviso }){
    DB.__valorados = (DB.__valorados || []).concat([String(p_aviso)]);
    const tar = (DB.tarifas || [])[0] || {};
    const rec2 = (art, c) => Math.round(c * (1 + (art.recargo != null ? art.recargo
                                                 : (tar.recargo_material || 0)) / 100) * 100) / 100;
    /* El mismo nombre que para el servidor: minúsculas y sin espacios a los
       lados. Ni se quitan acentos ni signos, igual que en valoracion.sql. */
    const mismo = (a, b) => String(a == null ? '' : a).trim().toLowerCase() ===
                            String(b == null ? '' : b).trim().toLowerCase();
    const mios = (DB.materiales || []).filter(m => String(m.aviso_id) === String(p_aviso));
    const arts = DB.articulos || [];
    /* (a) sin enlazar y con un artículo que se llama igual: lo enlaza SOLO.
       Es lo que hace que dar de alta el material una vez valga para siempre. */
    mios.forEach(m => {
      if (m.articulo_id) return;
      const art = arts.find(a => mismo(a.descripcion, m.descripcion));
      if (!art) return;
      m.articulo_id = art.id;
      const c = m.coste != null ? m.coste : art.coste;
      if (c == null) return;
      m.coste = c; m.precio = rec2(art, c);
    });
    /* (b) enlazada a mano desde la oficina y sin coste: lo coge de la ficha */
    mios.forEach(m => {
      if (!m.articulo_id || m.coste != null) return;
      const art = arts.find(a => String(a.id) === String(m.articulo_id));
      if (!art || art.coste == null) return;
      m.coste = art.coste; m.precio = rec2(art, art.coste);
    });
    /* (c) con coste y sin precio: recargo general */
    mios.forEach(m => {
      if (m.coste == null || m.precio != null) return;
      m.precio = Math.round(m.coste * (1 + (tar.recargo_material || 0) / 100) * 100) / 100;
    });
    /* lo que no tiene ni enlace ni coste se queda sin precio, y vale cero */
    /* ---- El importe puesto a mano (27-11-2026) ----
       El simulador NO calcula la valoración: los importes se siembran en cada
       prueba. Pero esta regla sí se aplica aquí, porque es la que hace que la
       PANTALLA enseñe lo que va a facturarse: si la oficina ha puesto un
       importe a mano, ese es el total, y el margen sale contra el coste que
       hubiera. La cuenta de verdad se prueba contra Postgres en
       sql/precio-a-mano-pruebas.sql; aquí solo se refleja su resultado. */
    const val = (DB.valoraciones || []).find(v => String(v.aviso_id) === String(p_aviso));
    if (val){
      /* Con importe a mano, ese es el total. Sin él, vuelve la suma de las tres
         partes, que es lo que hace el servidor al quitarlo: si aquí no se
         reflejara, el total se quedaría con el importe que ya se quitó y la
         pantalla enseñaría un número que no existe. */
      const suma = Math.round(((+val.imp_mano_obra || 0) + (+val.imp_desplazamiento || 0) +
                               (+val.imp_materiales || 0)) * 100) / 100;
      val.imp_total = val.imp_manual != null
        ? Math.round((+val.imp_manual || 0) * 100) / 100
        : suma;
      val.margen = Math.round((val.imp_total - (+val.coste_total || 0)) * 100) / 100;
    }
    return { ok:true };
  },
  /* ---- Lo que hay que cobrar en obra (27-11-2026) ----
     OJO con lo que esto es y lo que NO es. El cálculo de verdad lo hace la
     función del servidor, que usa valorar_aviso, y se prueba contra Postgres
     de verdad en sql/cobro-en-obra-pruebas.sql. Aquí solo hace falta un número
     para poder probar la PANTALLA: que el botón guarde el parte antes de
     preguntar, que el desglose se pinte, que el total pase al importe, que no
     se pise lo que el técnico ya hubiera escrito y que un nulo no se enseñe
     como cero euros.
     Por eso la cuenta de aquí es la mínima y está a la vista: horas por el
     precio de la hora, el desplazamiento de la tarifa y la suma de los precios
     de los materiales. Si algún día esto se pareciera más a la de verdad sería
     peor, no mejor: una prueba que se mide contra su propia copia del cálculo
     no prueba nada. */
  cobro_en_obra({ p_aviso }){
    const av = (DB.avisos || []).find(x => String(x.id) === String(p_aviso));
    if (!av) return null;
    /* Como en el servidor: si la visita no es de este técnico, no se dice. El
       simulador entra siempre como administrador, así que esto solo salta con
       la marca que ponen las pruebas a propósito. */
    if (DB.__cobroAjeno) return null;
    const tar = (DB.tarifas || [])[0] || {};
    const mats = (DB.materiales || []).filter(m => String(m.aviso_id) === String(p_aviso));
    const r2 = n => Math.round((+n || 0) * 100) / 100;
    const mano = r2((+av.horas || 0) * (+tar.precio_hora || 0));
    const desp = r2(av.sin_cargo ? 0 : (+tar.desplazamiento_fijo || 0));
    const mat  = r2(mats.reduce((s, m) => s + (+m.precio || 0) * (+m.cantidad || 1), 0));
    const base = r2(mano + desp + mat);
    const tipo = (+tar.iva || 21);
    const iva  = r2(base * tipo / 100);
    return { mano, desplazamiento: desp, materiales: mat, base,
             tipo_iva: tipo, iva, total: r2(base + iva) };
  },
  /* ---- Los dos informes mensuales (27-11-2026) ----
     El simulador no manda correos: apunta que se han pedido, con su mes, que es
     lo que la pantalla tiene que conseguir. El contenido del correo lo arma la
     función de correo (servidor/avisar.ts) y eso no se prueba desde aquí. */
  /* Existe y no hace nada: es lo que la aplicación usa para saber si los
     informes están instalados, sin llamar a una que manda correos. */
  informes_disponibles(){ return true; },
  informe_margen({ p_mes }){
    DB.__informes = (DB.__informes || []).concat([{ tipo:'margen', mes: p_mes || null }]);
    return true;
  },
  informe_eliminados({ p_mes }){
    DB.__informes = (DB.__informes || []).concat([{ tipo:'eliminados', mes: p_mes || null }]);
    return true;
  },
  archivar_asistencia(){ return { ok:true }; },
  borrar_asistencia({ p_aviso }){
    DB.avisos = DB.avisos.filter(x => String(x.id) !== String(p_aviso));
    return { ok:true };
  },
  reabrir_asistencia(){ return { ok:true }; },
  duplicar_asistencia(){ return { ok:true }; },
  anular_asistencia(){ return { ok:true }; },
  archivar_cliente(){ return { ok:true }; },
  borrar_cliente({ p_cliente }){
    DB.clientes = DB.clientes.filter(x => String(x.id) !== String(p_cliente));
    return { ok:true };
  },
  enviar_contrato(){ return { ok:true }; },
  /* ---- Mandar la oferta por correo (16-12-2026) ----
     No estaba simulado: la llamada devolvía «procedimiento no simulado» y las
     pruebas no podían ver nada de lo que pasa al mandar un presupuesto. Imita a
     la vez lo que hacen la función del servidor (comprobar que se puede mandar y
     a qué correo) y el servidor de correo (apuntar el envío con su propio
     enlace y pasar el presupuesto a enviado). */
  enviar_presupuesto({ p_presupuesto, p_destino, p_contacto }){
    const p = DB.presupuestos.find(x => x.id === p_presupuesto);
    if (!p) return { ok:false, motivo:'no_existe' };
    if ((p.estado || 'borrador') === 'borrador') return { ok:false, motivo:'borrador' };
    if (!p.token) return { ok:false, motivo:'sin_enlace' };
    /* El correo: el que llega, el del contacto elegido o el de la ficha del
       cliente, en ese orden, igual que correo_del_presupuesto en el servidor. */
    const ct = p_contacto ? DB.contactos.find(c => c.id === p_contacto) : null;
    const cli = DB.clientes.find(c => c.id === p.cliente_id);
    const mail = String(p_destino || '').trim() || (ct && ct.email) || (cli && cli.email) || '';
    if (!mail || !mail.includes('@')) return { ok:false, motivo:'sin_correo' };
    /* El envío, con su token: es de donde sale el enlace propio. Lo pone el
       insert, como el disparador del servidor. */
    const envio = { id:'env-'+(DB.presupuesto_envios.length+1),
      presupuesto_id:p.id, contacto_id: p_contacto || null,
      destino: mail, nombre: ct ? ct.nombre : null,
      nota:'Mandado por correo desde la aplicación', por:'prueba',
      token:'ENV'+String(DB.presupuesto_envios.length+1).padStart(9,'0'),
      cuando: ahora() };
    DB.presupuesto_envios.push(envio);
    if (p.estado === 'emitido') p.estado = 'enviado';
    p.enviado_el = ahora();
    p.enviado_a = mail;
    if (p_contacto) p.contacto_id = p_contacto;
    return { ok:true, correo: mail, envio_id: envio.id };
  },
  /* El contrato que ve el cliente por su enlace. Devolvía siempre «sin_token»,
     así que esta pantalla tampoco se podía probar. (13-12-2026) */
  contrato_publico({ p_token }){
    const k = (DB.contratos || []).find(x => x.token === p_token && x.estado !== 'baja');
    if (!k) return null;
    const cli = (DB.clientes || []).find(c => c.id === k.cliente_id);
    if (!cli) return null;   // el servidor une por cliente: sin cliente no hay fila
    const puertas = (DB.contrato_puertas || [])
      .filter(cp => cp.contrato_id === k.id)
      .map(cp => (DB.puertas || []).find(p => p.id === cp.puerta_id))
      .filter(Boolean)
      .sort((a, b) => (a.codigo || '').localeCompare(b.codigo || ''))
      .map(p => ({ codigo:p.codigo, tipo:p.tipo, direccion:p.direccion,
                   ubicacion:p.ubicacion, marca:p.marca, modelo:p.modelo,
                   ultima_revision:p.ultima_revision, proxima_revision:p.proxima_revision }));
    return {
      referencia: k.referencia, estado: k.estado, cliente: cli.nombre,
      alta: k.fecha_alta, vence: k.fecha_vencimiento, a_peticion: k.a_peticion,
      periodicidad_meses: k.periodicidad_meses,
      incluye: k.incluye, excluye: k.excluye, clausulas: k.clausulas,
      prioridad_horas: k.prioridad_horas, firmado_el: k.firmado_el,
      puertas, empresa: soloMarca(),
    };
  },
  aviso_publico(){ return { ok:false, motivo:'sin_token' }; },
  /* Los dos procedimientos del presupuesto público. Imitan lo que hace el
     servidor: devuelven el documento SIN costes y solo dejan responder a lo que
     está enviado, en plazo y sin respuesta previa. */
  presupuesto_publico({ p_token }){
    let p = DB.presupuestos.find(x => x.token === p_token);
    /* El enlace propio de cada destinatario, como el servidor desde el
       16-12-2026: si el token no es el del presupuesto, se busca entre los
       envíos. Así se sabe por el enlace de quién se ha entrado. */
    let envio = null;
    if (!p){
      envio = (DB.presupuesto_envios || []).find(e => e.token === p_token) || null;
      if (envio) p = DB.presupuestos.find(x => x.id === envio.presupuesto_id);
    }
    /* Con el teléfono, como el servidor desde el 13-12-2026: es cuando el
       cliente necesita llamar y la pantalla lo llevaba escrito a mano. */
    if (!p) return { ok:false, motivo:'no_existe', empresa: soloMarca() };
    if (p.estado === 'borrador') return { ok:false, motivo:'no_enviado', empresa: soloMarca() };
    const cli = DB.clientes.find(c => c.id === p.cliente_id);
    const pu = DB.puertas.find(x => x.id === p.puerta_id);
    const hoyISO = new Date().toISOString().slice(0,10);
    /* Igual que en el servidor: cada apertura del enlace queda apuntada */
    DB.presupuesto_visitas.push({ id:'vis-'+DB.presupuesto_visitas.length,
      presupuesto_id:p.id, envio_id: envio ? envio.id : null, cuando: ahora() });
    return {
      ok:true, referencia:p.referencia, titulo:p.titulo,
      descripcion:p.descripcion,
      adjuntos: DB.presupuesto_adjuntos.filter(a => a.presupuesto_id === p.id && a.publico)
        .sort((x,y) => (x.orden||0)-(y.orden||0))
        .map(a => ({ nombre:a.nombre, descripcion:a.descripcion, ruta:a.ruta,
                     tipo:a.tipo, bytes:a.bytes })),
      estado:p.estado, fecha:p.fecha, valido_hasta:p.valido_hasta,
      caducado: !!(p.valido_hasta && p.valido_hasta < hoyISO &&
                   !['aceptado','convertido'].includes(p.estado)),
      cliente: cli ? cli.nombre : '', puerta: pu ? pu.codigo : '',
      materiales:p.materiales, mano_obra:p.mano_obra, desplazamiento:p.desplazamiento,
      descuento:p.descuento, base:p.base, tipo_iva:p.tipo_iva, iva:p.iva, total:p.total,
      condiciones:p.condiciones, anexos:p.anexos,
      aceptado_el:p.aceptado_el, aceptado_por:p.aceptado_por,
      rechazado_el:p.rechazado_el,
      /* Quién emite la oferta, para que el cliente pueda descargarla como
         documento (servidor/presupuesto-pdf.sql, 10-12-2026). Campos nombrados,
         igual que en el servidor: NO el objeto entero de ajustes, que ahí hay
         tarifas y límites que no son del cliente. */
      empresa: (() => {
        const em = ((DB.ajustes.find(x => x.clave === 'empresa') || {}).valor) || {};
        const c = k => String(em[k] == null ? '' : em[k]);
        return { razon_social:c('razon_social'), nombre_comercial:c('nombre_comercial'),
                 nif:c('nif'), domicilio:c('domicilio'),
                 cp:c('cp'), poblacion:c('poblacion'), provincia:c('provincia'),
                 telefono:c('telefono'), email:c('email'), web:c('web'),
                 representante:c('representante') };
      })(),
      /* Y lo que hace que el documento del cliente sea EL MISMO que el de la
         oficina: el logo, los sellos, a quién va dirigida y sobre qué puerta.
         (13-12-2026) */
      marca: (() => {
        const mk = ((DB.ajustes.find(x => x.clave === 'marca') || {}).valor) || {};
        return { logo: String(mk.logo == null ? '' : mk.logo),
                 sellos: Array.isArray(mk.sellos) ? mk.sellos : [] };
      })(),
      cliente_datos: cli
        ? { id:cli.id, nombre:cli.nombre || '', nif:cli.nif || '',
            direccion:cli.direccion || '', poblacion:cli.poblacion || '',
            telefono:cli.telefono || '', email:cli.email || '' }
        : {},
      contacto: (() => {
        const ct = (DB.contactos || []).find(x => p.contacto_id
          ? x.id === p.contacto_id
          : (x.cliente_id === p.cliente_id && x.principal));
        return ct ? { nombre:ct.nombre || '', cargo:ct.cargo || '' } : {};
      })(),
      puerta_datos: pu
        ? { codigo:pu.codigo || '', tipo:pu.tipo || '',
            ubicacion:pu.ubicacion || '', direccion:pu.direccion || '' }
        : {},
      token: p.token, subtitulo: p.subtitulo,
      firma_nombre: p.firma_nombre, firma_nif: p.firma_nif,
      firma_el: p.firma_el, firma_info: p.firma_info,
      lineas: DB.presupuesto_lineas.filter(l => l.presupuesto_id === p.id)
        .sort((a,b) => (a.orden||0)-(b.orden||0))
        .map(l => ({ descripcion:l.descripcion, nombre:l.nombre, referencia:l.referencia,
                     cantidad:l.cantidad, unidad:l.unidad, detalle:l.detalle, dto:l.dto,
                     precio:l.precio, importe:l.importe, tipo:l.tipo,
                     /* La foto del producto y las piezas del kit: el documento
                        las pinta. El COSTE no sale, igual que en el servidor. */
                     foto_ruta:l.foto_ruta, kit_piezas:l.kit_piezas })),
    };
  },
  responder_presupuesto({ p_token, p_acepta, p_nombre, p_motivo }){
    const p = DB.presupuestos.find(x => x.token === p_token);
    /* Con el teléfono, como el servidor desde el 13-12-2026: es cuando el
       cliente necesita llamar y la pantalla lo llevaba escrito a mano. */
    if (!p) return { ok:false, motivo:'no_existe', empresa: soloMarca() };
    if (p.estado === 'borrador') return { ok:false, motivo:'no_enviado', empresa: soloMarca() };
    if (['aceptado','convertido'].includes(p.estado)) return { ok:false, motivo:'ya_aceptado' };
    if (p.estado === 'rechazado') return { ok:false, motivo:'ya_rechazado' };
    const hoyISO = new Date().toISOString().slice(0,10);
    if (p.valido_hasta && p.valido_hasta < hoyISO) return { ok:false, motivo:'caducado' };
    if (p_acepta && !String(p_nombre||'').trim()) return { ok:false, motivo:'sin_nombre' };
    if (p_acepta){ p.estado='aceptado'; p.aceptado_el=ahora(); p.aceptado_por=String(p_nombre).trim(); }
    else { p.estado='rechazado'; p.rechazado_el=ahora(); p.rechazado_motivo=p_motivo||null; }
    return { ok:true, estado:p.estado };
  },
  /* ---- La ficha que ve quien escanea el QR de una puerta ----
     Esto devolvía { ok, puerta } y el servidor devuelve el objeto PLANO, con
     'codigo', 'tipo' y 'estado' en la raíz. O sea que el simulador no se
     parecía a la realidad, y no lo notó nadie porque ninguna prueba entraba en
     esta pantalla, que es la cara que ve el cliente al escanear la pegatina.
     Arreglado el 13-12-2026, con la clave «empresa» que el servidor añadió ese
     mismo día para que el pie no lleve ningún nombre escrito a mano. */
  ficha_publica({ p_codigo, p_token }){
    const pu = DB.puertas.find(x => x.codigo === p_codigo);
    if (!pu) return null;
    const et = (DB.etiquetas || []).find(x => x.codigo === p_codigo);
    if (p_token && et && et.token && et.token !== p_token) return null;
    const av = (DB.avisos || []).filter(x => x.puerta_id === pu.id && !x.cerrado && x.tipo !== 'comercial')
      .sort((x, y) => (y.creado || '').localeCompare(x.creado || ''))[0];
    return {
      codigo: pu.codigo, tipo: pu.tipo, uso: pu.uso,
      marca: pu.marca, modelo: pu.modelo, ubicacion: pu.ubicacion,
      estado: pu.estado, estado_desde: pu.estado_desde,
      ultima_revision: pu.ultima_revision, proxima_revision: pu.proxima_revision,
      aviso: av ? { tipo:av.tipo, estado:av.estado, creado:av.creado,
                    fecha_prevista:av.fecha_prevista } : null,
      documentos: (DB.documentos || [])
        .filter(d => d.puerta_id === pu.id && d.publico)
        .map(d => ({ nombre:d.nombre, tipo:d.tipo, ruta:d.ruta })),
      empresa: soloMarca(),
    };
  },
};

/* ---- Cliente ---- */
export function createClient(){
  const sesion = {
    user: { id:'usuario-admin', email:'arizapuertasautomaticas@gmail.com' },
    access_token: 'prueba',
  };
  return {
    from: t => {
      /* «bajas_material» es una vista: se calcula al leerla, igual que la
         calcula Postgres, y no se guarda como tabla. */
      if (t === 'bajas_material'){ DB.__bajas = bajasMaterial(); return new Consulta('__bajas'); }
      return new Consulta(t);
    },
    rpc: async (nombre, args) => {
      const fn = RPC[nombre];
      if (!fn) return { data:null, error:{ message:'Procedimiento no simulado: '+nombre } };
      try { return { data: fn(args || {}), error:null }; }
      catch(err){ return { data:null, error:{ message:err.message } }; }
    },
    auth: {
      async getSession(){ return { data:{ session: sesion }, error:null }; },
      async getUser(){ return { data:{ user: sesion.user }, error:null }; },
      onAuthStateChange(){ return { data:{ subscription:{ unsubscribe(){} } } }; },
      async signInWithPassword(){ return { data:{ session: sesion }, error:null }; },
      async signOut(){ return { error:null }; },
      async resetPasswordForEmail(){ return { data:{}, error:null }; },
      async updateUser(){ return { data:{ user: sesion.user }, error:null }; },
    },
    storage: { from: almacen },
    functions: { invoke: async () => ({ data:{ ok:true }, error:null }) },
    channel(){ return { on(){ return this; }, subscribe(){ return this; }, unsubscribe(){} }; },
    removeChannel(){},
  };
}
export default { createClient };
