/**
 * Servidor de Pokedeke. Vive adentro de la hoja "Control del negocio TCG",
 * en Extensiones > Apps Script. Hace cuatro cosas:
 *
 * 1. Recibe los pedidos de la página y los anota en "Pedidos web".
 * 2. Avisa por correo cuando entra un pedido o un comprobante, y le escribe al
 *    cliente al hacer el pedido y al confirmarse el pago.
 * 3. Cuando el Estado de un pedido pasa a "Pagado", anota la venta en "Ventas".
 * 4. Le entrega a GitHub el catálogo, a la página el stock en vivo y a cada
 *    cliente el estado de su pedido.
 * 5. "Avisame cuando vuelva": anota a quien espera un producto agotado y le
 *    escribe cuando vuelve a haber.
 * 6. Cuenta cuántas veces se ve y se agrega al carrito cada producto, en
 *    "Lo más visto", sin datos personales.
 * 7. Dos días después de marcar un pedido Entregado, le pide al cliente su
 *    opinión. Las opiniones marcadas para publicar salen en la portada.
 * 8. Pokedeke Busca: anota en "Solicitudes" lo que la gente pide y no está en
 *    la página, y avisa a la tienda una vez por hora si entró algo.
 * 9. Anota en "Búsquedas" qué se busca en la página y qué no dio resultados,
 *    sin datos de quién buscó.
 * 10. Cada 5 minutos, si el catálogo cambió, le pide a GitHub rearmar la página.
 * 11. Cada Domingo guarda una copia de respaldo de toda la hoja.
 * 12. Cada hora llena la pestaña "Demanda": qué mira, pide y busca la gente, con
 *     el stock de ese momento y una sugerencia.
 *
 * Los precios y el stock siempre se leen de la hoja: lo que manda el navegador
 * nunca se usa para calcular cuánto se cobra.
 *
 * Todo corre con la cuenta de la tienda: la implementación se crea desde esa
 * cuenta y ahí mismo se corre instalarAvisos() una vez (y otra vez cada vez que
 * este archivo traiga activadores nuevos).
 */

const CONFIG = {
  correoAvisos: "pokedekestore@gmail.com",
  // Servicio al cliente: las respuestas de los clientes van aquí (llega a la misma cuenta).
  correoCliente: "sac@pokedeke.store",
  nombreTienda: "Pokedeke",
  canal: "Página web",
  metodoPago: "SINPE Móvil",
  sinpe: "8781-2831",
  whatsapp: "50687812831",
  // Dirección de la página: si cambia, hay que cambiarla aquí. Los correos sacan
  // de aquí las imágenes y el enlace para ver el pedido.
  sitio: "https://pokedeke.store/",
  horasApartado: 24,
  adelantoPreventa: 0.5,
  envioGratisDesde: 50000,
  maxLlamadasPorHora: 60,
  // Avisos anónimos de la pestaña Carritos: llevan su propio límite para no
  // gastar el de los pedidos.
  maxCarritosPorHora: 600,
  maxComentariosPorHora: 30,
  maxAvisosPorHora: 60,
  // Cada visita a un producto cuenta una vez al día por navegador.
  maxVistasPorHora: 3000,
  // Google deja mandar unos 100 correos al día: cada revisión manda como mucho estos.
  maxCorreosPorRevision: 40,
  // Días después de marcar Entregado para pedir la opinión.
  diasParaOpinion: 2,
  // Las opiniones se piden de día, entre estas horas (hora de Costa Rica).
  horasParaEscribir: [9, 19],
  maxLineasPorPedido: 100,
  // Pago con tarjeta por PayPal: PayPal no cobra en colones, así que el total se
  // pasa a dólares con este tipo de cambio. Debe ser el mismo que muestra la página
  // (la página lo lee de aquí). Las llaves van en Propiedades del script:
  // PAYPAL_CLIENT_ID, PAYPAL_SECRET y PAYPAL_MODO ("sandbox" o "live").
  // Respaldo: el tipo de cambio de verdad lo trae colonesPorDolar() del Banco Central.
  colonesPorDolar: 448,
  maxPagosPaypalPorHora: 120,
  maxSolicitudesPorHora: 40,
  maxVerificacionesPorHora: 600,
  maxBusquedasPorHora: 1500,
  // Tope de términos distintos en la pestaña Búsquedas, para que nadie la llene de basura.
  maxTerminos: 3000,
  // De dónde sale la página: publicarSiCambio le pide a GitHub rearmarla. La llave
  // va en Propiedades del script, como GITHUB_TOKEN.
  repositorio: "SebastianOcampocr/pokedeke",
  flujo: "publicar-demo.yml",
  // Estos valores deben coincidir con lib/tienda.ts.
  // `despacho`: sale en los días de despacho (ver diaDeDespacho).
  envios: {
    correos: { nombre: "Correos de Costa Rica", pideDireccion: true, despacho: true },
    // El cliente elige una tienda de CONFIG.tiendas y el envío se suma al SINPE.
    // Con "Otra tienda" escribe cuál; el monto se le confirma por WhatsApp y va
    // en el mismo SINPE. La tienda queda en la columna Dirección.
    "entre-tiendas": {
      nombre: "Envío entre tiendas",
      pideDireccion: false,
      pideTienda: true,
      despacho: true,
    },
    "retiro-omni": { nombre: "Retiro en Edificio Omni", pideDireccion: false },
  },
  // Tiendas del envío entre tiendas. Debe coincidir con TIENDAS_DESTINO en lib/tienda.ts.
  tiendas: {
    "kira-barrio-chino": { nombre: "Kira Shop / Barrio Chino", detalle: "Costado este del Parque de las Garantías Sociales.", precio: 600 },
    "perron-zapote": { nombre: "Perron Store / Zapote", detalle: "Centro Comercial Plaza del Castillo.", precio: 800 },
    "omega-heredia": { nombre: "OMEGA Card Games Store / Heredia", detalle: "125 metros al norte de la Municipalidad de Heredia.", precio: 700 },
    "omega-alajuela": { nombre: "OMEGA Card Games Store / Alajuela", detalle: "175 metros al norte de la Municipalidad de Alajuela.", precio: 900 },
    "omega-cartago": { nombre: "OMEGA Card Games Store / Cartago", detalle: "100 metros noroeste de los Tribunales de Justicia de Cartago.", precio: 900 },
  },
  // EMS Nacional Paquetes saliendo de la GAM, con IVA. correos.go.cr/servicio-ems
  tarifaCorreos: {
    gam: { primerKilo: 2450, kiloAdicional: 1400 },
    resto: { primerKilo: 3350, kiloAdicional: 1550 },
  },
  pesoEmpaque: 100,
  cantonesGam: {
    "San José": ["Central", "Escazú", "Desamparados", "Aserrí", "Mora", "Goicoechea", "Santa Ana", "Alajuelita", "Vázquez De Coronado", "Tibás", "Moravia", "Montes De Oca", "Curridabat"],
    Alajuela: ["Central", "Atenas", "Poás"],
    Cartago: ["Central", "Paraíso", "La Unión", "Alvarado", "Oreamuno", "El Guarco"],
    Heredia: ["Central", "Barva", "Santo Domingo", "Santa Barbara", "San Rafael", "San Isidro", "Belén", "Flores", "San Pablo"],
  },
  // Gramos estimados: se usan solo si la columna Peso (g) de Catálogo web está vacía.
  pesos: {
    "Carta suelta (single)": 30,
    "Carta gradada": 150,
    "Booster pack": 30,
    "Blister / sleeved booster": 80,
    "Booster bundle": 200,
    "Tin o caja de colección": 400,
    ETB: 800,
    "Booster box": 800,
    "Colección premium / UPC": 2500,
    Mazos: 200,
    "Sleeves y fundas": 150,
    Accesorios: 200,
  },
  pesoSinCategoria: 300,
  // Apagados hasta decidir las promociones. Deben coincidir con lib/tienda.ts.
  cupones: {},
  // Precio especial por llevar varias unidades de un grupo. Entran los productos
  // cuyo enlace calza con `slug`, o los de una `categoria` que cuestan hasta
  // `precioHasta`. Solo baja precios: lo que ya cuesta menos o no está Disponible
  // queda por fuera. La página muestra la oferta solo cuando este script la
  // anuncia, así que no hay que copiarla en lib/tienda.ts.
  ofertasPorCantidad: [
    {
      id: "pikachus-30th",
      nombre: "Pikachus de 30th Celebration",
      slug: /^pikachu-\d+-30th-celebration$/,
      // Lo que la página escribe en el buscador para mostrarlos.
      buscar: "Pikachu",
      desde: 5,
      precio: 750,
    },
    {
      // Creá tu bulk: toda carta suelta de ₡500 o menos entra sola. Si en la hoja le
      // suben el precio a una, sale del bulk; si se lo bajan a ₡500, entra.
      id: "bulk",
      nombre: "cartas del bulk",
      // Así sale en el pedido, los correos y Ventas: "Oferta del bulk".
      rotulo: "del bulk",
      femenino: true,
      categoria: "Carta suelta (single)",
      precioHasta: 500,
      // La página del bulk, para "Seguir armando tu bulk".
      enlace: "/bulk",
      desde: 5,
      precio: 300,
    },
  ],
};

const HOJAS = {
  pedidos: "Pedidos web",
  catalogo: "Catálogo web",
  compras: "Compras",
  ventas: "Ventas",
  interesados: "Interesados",
  carritos: "Carritos",
  comentarios: "Comentarios",
  avisos: "Avisos de stock",
  masVistos: "Lo más visto",
  solicitudes: "Solicitudes",
  busquedas: "Búsquedas",
  demanda: "Demanda",
  sistema: "Sistema",
  contenido: "Contenido",
  especiales: "Pedidos especiales",
};

// Sube con cada cambio: la página y las pruebas leen esta marca con un GET.
const VERSION = "2026-12-16-bulk";
const ENTREGADO = "Entregado";
const PEDIDO_ESPECIAL = "Pedido especial";
// Estados del inventario. Los escribe la tienda en la columna "Estado en la página"
// de "Catálogo web"; vacío es Disponible. Solo Disponible se puede comprar.
const ESTADOS = {
  disponible: "Disponible",
  enCamino: "En camino",
  porConsultar: "Por consultar",
  agotado: "Agotado",
  noPublicado: "No publicado",
  // Pago anticipado del 100% para importar algo puntual. Solo vale si la tienda lo
  // escribe a mano en esa fila, con Precio de venta y fecha de entrega, y si la
  // propiedad PEDIDOS_ESPECIALES está en "si". Si no, se muestra como Por consultar.
  pedidoEspecial: "Pedido especial",
};
const COLUMNA_ESTADO = "Estado en la página";
// La fecha máxima de entrega de un pedido especial. Antes la columna se llamaba así:
const COLUMNAS_ENTREGA = ["Entrega máxima (pedido especial)", "Llega (preventas)"];
// Sube si cambian las condiciones: el pedido guarda cuál versión aceptó la persona.
const CONDICIONES_ESPECIAL = "condiciones-2026-11-10";

/** La recepción de pagos anticipados se enciende a mano con la propiedad PEDIDOS_ESPECIALES = si. */
function especialesActivos() {
  return PropertiesService.getScriptProperties().getProperty("PEDIDOS_ESPECIALES") === "si";
}

/** La fecha máxima de entrega escrita en la fila, o null. Acepta fecha de la hoja o dd/mm/yyyy. */
function entregaDe(fila) {
  const valor = COLUMNAS_ENTREGA.map((columna) => fila[columna]).find((celda) => celda !== undefined && celda !== "");
  if (esFecha(valor)) return valor;
  const partes = String(valor || "").trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return partes ? new Date(Number(partes[3]), Number(partes[2]) - 1, Number(partes[1]), 12) : null;
}
// Formularios que piden la comprobación de Cloudflare cuando hay TURNSTILE_SECRET.
const CON_VERIFICACION = ["pedido", "solicitud", "comentario", "aviso", "interesado"];
const PRIMERA_FILA = 5;
const PENDIENTE = "Pendiente de pago";
const PAGADO = "Pagado";
// Lo pone solo el pago con tarjeta: así se distingue de un SINPE confirmado a mano.
const PAGADO_PAYPAL = "Pagado (PayPal)";
// Venta por WhatsApp con una parte pagada: ya entra a Ventas con el precio completo.
const ABONADO = "Abonado";
const METODO_TARJETA = "Tarjeta (PayPal)";
// Solo para pedidos especiales ya pagados: avisa al cliente que ya lo tenemos.
const CONSEGUIDO = "Conseguido";
const CLAVE_STOCK = "stock-vivo";
const CLAVE_VERSION = "stock-version";
// Todo pedido y toda edición de la hoja borran esta memoria, así que no atrasa nada.
const SEGUNDOS_STOCK = 60;

// Columnas de "Pedidos web", contando desde 1.
const COL = {
  numero: 1,
  fecha: 2,
  estado: 3,
  cliente: 4,
  whatsapp: 5,
  envio: 6,
  comprobante: 7,
  total: 8,
  productos: 9,
  ubicacion: 10,
  direccion: 11,
  correo: 12,
  subtotal: 13,
  descuento: 14,
  costoEnvio: 15,
  metodoPago: 16,
  guia: 17,
  notas: 18,
  enVentas: 19,
  detalle: 20,
  clave: 21,
};
const TOTAL_COLUMNAS = 21;

function libro() {
  return SpreadsheetApp.getActiveSpreadsheet();
}

function hoja(nombre) {
  return libro().getSheetByName(nombre);
}

/* ---------- Puertas de entrada ---------- */

function doGet(e) {
  const parametros = (e && e.parameter) || {};
  if (parametros.accion === "catalogo") {
    return ContentService.createTextOutput(catalogoEnCsv()).setMimeType(
      ContentService.MimeType.CSV,
    );
  }
  if (parametros.accion === "stock") {
    return ContentService.createTextOutput(stockEnVivo(parametros.version)).setMimeType(
      ContentService.MimeType.JSON,
    );
  }
  if (parametros.accion === "estado") {
    return responder(consultarPedido(parametros));
  }
  if (parametros.accion === "comprobante") {
    return responder(consultarComprobante(parametros));
  }
  if (parametros.accion === "paypal") {
    return responder(configPaypalPublica());
  }
  if (parametros.accion === "extras") {
    return responder({ ok: true, opiniones: opinionesPublicadas(), masVistos: listaMasVistos() });
  }
  return responder({ ok: true, tienda: CONFIG.nombreTienda, version: VERSION });
}

function doPost(e) {
  try {
    const datos = JSON.parse(e.postData.contents);
    // Campo escondido del formulario: solo los robots lo llenan.
    if (datos.sitio) return responder({ ok: true });

    const acciones = {
      pedido: crearPedido,
      comprobante: guardarComprobante,
      interesado: guardarInteresado,
      carrito: guardarCarrito,
      comentario: guardarComentario,
      aviso: guardarAviso,
      visto: anotarVisto,
      solicitud: guardarSolicitud,
      busqueda: anotarBusqueda,
      "paypal-crear": crearPagoPaypal,
      "paypal-capturar": capturarPagoPaypal,
    };
    const accion = acciones[datos.accion];
    if (!accion) return responder({ ok: false, error: "Acción desconocida." });
    if (CON_VERIFICACION.includes(datos.accion) && !esHumano(datos.verificacion)) {
      return responder({
        ok: false,
        verificar: true,
        error: "No pudimos comprobar que sos una persona. Recargá la página e intentá otra vez, o escribinos por WhatsApp.",
      });
    }
    if (datos.accion === "carrito") {
      if (!hayCupo("carritos", CONFIG.maxCarritosPorHora)) return responder({ ok: false });
      return responder(conCandado(() => accion(datos)));
    }
    if (datos.accion === "visto" || datos.accion === "busqueda") {
      // Si la hoja está ocupada, esta visita no se cuenta: no vale la pena esperar.
      const cupo =
        datos.accion === "visto"
          ? hayCupo("vistas", CONFIG.maxVistasPorHora)
          : hayCupo("busquedas", CONFIG.maxBusquedasPorHora);
      if (!cupo) return responder({ ok: false });
      return responder(siEstaLibre(() => accion(datos)));
    }
    if (datos.accion === "solicitud") {
      if (!hayCupo("solicitudes", CONFIG.maxSolicitudesPorHora)) {
        return responder({ ok: false, error: "Recibimos muchas solicitudes. Escribinos por WhatsApp." });
      }
      return responder(conCandado(() => accion(datos)));
    }
    if (datos.accion === "paypal-crear" || datos.accion === "paypal-capturar") {
      if (!hayCupo("paypal", CONFIG.maxPagosPaypalPorHora)) {
        return responder({ ok: false, error: "Hay muchos pagos en este momento. Intentá en un rato." });
      }
      // Crear no escribe en la hoja; capturar sí, y pasa la venta a Ventas.
      return responder(datos.accion === "paypal-crear" ? accion(datos) : conCandado(() => accion(datos)));
    }
    if (datos.accion === "aviso") {
      if (!hayCupo("avisos", CONFIG.maxAvisosPorHora)) {
        return responder({ ok: false, error: "Recibimos muchos avisos. Intentá en un rato." });
      }
      return responder(conCandado(() => accion(datos)));
    }
    if (datos.accion === "comentario") {
      if (!hayCupo("comentarios", CONFIG.maxComentariosPorHora)) {
        return responder({ ok: false, error: "Recibimos muchos comentarios. Intentá en un rato." });
      }
      return responder(conCandado(() => accion(datos)));
    }
    if (!hayCupo()) {
      return responder({
        ok: false,
        error: "Estamos recibiendo muchos pedidos. Intentá en un rato.",
      });
    }
    return responder(conCandado(() => accion(datos)));
  } catch (error) {
    console.error(error);
    return responder({
      ok: false,
      error: "No pudimos guardar tu pedido. Intentá otra vez.",
    });
  }
}

function responder(datos) {
  return ContentService.createTextOutput(JSON.stringify(datos)).setMimeType(
    ContentService.MimeType.JSON,
  );
}

/** Evita que dos personas escriban al mismo tiempo en la hoja. */
function conCandado(tarea) {
  const candado = LockService.getDocumentLock();
  candado.waitLock(20000);
  try {
    return tarea();
  } finally {
    SpreadsheetApp.flush();
    candado.releaseLock();
  }
}

/** Como conCandado, pero si la hoja está ocupada más de 5 segundos se rinde. */
function siEstaLibre(tarea) {
  const candado = LockService.getDocumentLock();
  if (!candado.tryLock(5000)) return { ok: false };
  try {
    return tarea();
  } finally {
    SpreadsheetApp.flush();
    candado.releaseLock();
  }
}

/**
 * Con la propiedad TURNSTILE_SECRET, los formularios deben traer la prueba de
 * Cloudflare Turnstile y aquí se le pregunta a Cloudflare si es buena. Sin la
 * propiedad no se pide nada. Si Cloudflare no responde, no pasa: es preferible
 * perder un rato de pedidos que llenar la hoja de pedidos falsos.
 */
function esHumano(prueba) {
  const secreto = PropertiesService.getScriptProperties().getProperty("TURNSTILE_SECRET");
  if (!secreto) return true;
  if (!prueba || typeof prueba !== "string") return false;
  if (!hayCupo("verificaciones", CONFIG.maxVerificacionesPorHora)) return false;
  try {
    const respuesta = UrlFetchApp.fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "post",
      payload: { secret: secreto, response: prueba.slice(0, 2100) },
      muteHttpExceptions: true,
    });
    return JSON.parse(respuesta.getContentText()).success === true;
  } catch (error) {
    console.error(error);
    return false;
  }
}

/** Sin tildes ni mayúsculas, para comparar lo que alguien escribió a mano. */
function sinTildes(valor) {
  return String(valor == null ? "" : valor).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

/** Frena a quien mande pedidos falsos sin parar. */
function hayCupo(tipo, maximo) {
  const memoria = CacheService.getScriptCache();
  const hora = Utilities.formatDate(new Date(), "UTC", "yyyyMMddHH");
  const clave = (tipo || "pedidos") + "-" + hora;
  const cuenta = Number(memoria.get(clave) || 0);
  if (cuenta >= (maximo || CONFIG.maxLlamadasPorHora)) return false;
  memoria.put(clave, String(cuenta + 1), 3700);
  return true;
}

/**
 * Lo que de verdad se puede comprar ahora: stock menos lo apartado. Se guarda un
 * rato para que muchas visitas no lean la hoja al mismo tiempo. Si la página ya
 * tiene esta versión, responde "igual" y evita repetir todo el inventario.
 */
function stockEnVivo(versionDeLaPagina) {
  const memoria = CacheService.getScriptCache();
  const guardada = memoria.get(CLAVE_VERSION);
  const guardado = guardada ? memoria.get(CLAVE_STOCK) : null;
  if (guardado) return respuestaDeStock(guardado, guardada, versionDeLaPagina);

  const reservado = apartados(filasDePedidos());
  const todos = productosPorSlug();
  const productos = {};
  Object.values(todos).forEach((producto) => {
    const especial = producto.estado === ESTADOS.pedidoEspecial;
    productos[producto.slug] = {
      stock: Math.max((especial ? producto.cupos : producto.stock) - (reservado[producto.slug] || 0), 0),
      precio: producto.precio,
      ...(producto.precioAntes ? { precioAntes: producto.precioAntes } : {}),
      peso: producto.peso,
      estado: producto.estado,
      ...(especial ? { entrega: fechaIso(producto.llegada) } : {}),
    };
  });
  const ofertas = ofertasVigentes(todos);
  const contenido = JSON.stringify({ productos, ofertas });
  const version = Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, contenido),
  );
  const respuesta = JSON.stringify({ ok: true, version, productos, ofertas });
  try {
    memoria.put(CLAVE_STOCK, respuesta, SEGUNDOS_STOCK);
    memoria.put(CLAVE_VERSION, version, SEGUNDOS_STOCK);
  } catch (error) {
    // Google guarda hasta 100 KB. Sin memoria funciona igual, solo que más lento.
    console.error(error);
  }
  return respuestaDeStock(respuesta, version, versionDeLaPagina);
}

function respuestaDeStock(respuesta, version, versionDeLaPagina) {
  return version === versionDeLaPagina ? '{"ok":true,"igual":true}' : respuesta;
}

function olvidarStock() {
  CacheService.getScriptCache().removeAll([CLAVE_STOCK, CLAVE_VERSION, CLAVE_NOMBRES]);
}

/* ---------- Limpieza de lo que escribe la gente ---------- */

function texto(valor, maximo) {
  return String(valor === null || valor === undefined ? "" : valor)
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .trim()
    .slice(0, maximo);
}

/**
 * El apóstrofe hace que la hoja lo guarde como texto. Sin esto, alguien podría
 * escribir una fórmula como nombre y la hoja la ejecutaría.
 */
function comoTexto(valor) {
  return valor ? "'" + valor : "";
}

function sinApostrofe(valor) {
  return String(valor).replace(/^'/, "");
}

function soloDigitos(valor) {
  return String(valor === null || valor === undefined ? "" : valor).replace(/\D/g, "");
}

/** 88881234, 8888-1234 y +506 8888 1234 son el mismo número. */
function normalizarWhatsapp(valor) {
  const digitos = soloDigitos(valor);
  const local = digitos.length === 11 && digitos.startsWith("506") ? digitos.slice(3) : digitos;
  if (local.length !== 8) return "";
  return local.slice(0, 4) + "-" + local.slice(4);
}

function aSlug(valor) {
  return String(valor)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function colones(monto) {
  return "₡" + String(Math.round(monto)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

/* ---------- Catálogo ---------- */

function filasDeCatalogo() {
  const pestana = hoja(HOJAS.catalogo);
  const ultima = pestana.getLastRow();
  const crudo = pestana.getRange(4, 1, Math.max(ultima - 3, 1), Math.max(pestana.getLastColumn(), 17)).getValues();
  const titulos = crudo[0].map((titulo) => String(titulo).trim());
  return crudo
    .slice(1)
    .map((fila) => Object.fromEntries(titulos.map((titulo, i) => [titulo, fila[i]])))
    .filter((fila) => fila.ID && fila.Producto);
}

function esPokemon(juego) {
  return String(juego).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim() === "pokemon";
}

/**
 * Lo que GitHub necesita para armar la página, y nada más: solo lo publicado, y
 * sin el precio sugerido de lo que ya tiene precio de venta (de ahí se podría
 * sacar cuánto costó). Esta dirección la puede abrir cualquiera.
 */
function catalogoEnCsv() {
  const pestana = hoja(HOJAS.catalogo);
  const ultima = pestana.getLastRow();
  const filas = pestana.getRange(4, 1, Math.max(ultima - 3, 1), Math.max(pestana.getLastColumn(), 16)).getDisplayValues();
  const titulos = filas[0].map((titulo) => String(titulo).trim());
  const juego = titulos.indexOf("Juego");
  const publicado = titulos.indexOf("Publicado (sí/no)");
  const sugerido = titulos.indexOf("Precio sugerido (₡)");
  const venta = titulos.indexOf("Precio de venta (₡)");
  const estado = titulos.indexOf(COLUMNA_ESTADO);
  return filas
    .filter((fila, indice) => {
      if (indice === 0) return true;
      if (!fila[0]) return false;
      if (publicado !== -1 && /^no$/i.test(String(fila[publicado]).trim())) return false;
      if (estado !== -1 && sinTildes(fila[estado]) === sinTildes(ESTADOS.noPublicado)) return false;
      return juego === -1 || esPokemon(fila[juego]);
    })
    .map((fila, indice) => {
      const copia = fila.slice();
      if (indice > 0 && sugerido !== -1 && venta !== -1 && String(copia[venta]).trim()) {
        copia[sugerido] = copia[venta];
      }
      return copia.map((celda) => '"' + String(celda).replace(/"/g, '""') + '"').join(",");
    })
    .join("\n");
}

/**
 * El estado de una fila de "Catálogo web". Vacío o Disponible se vende si hay
 * unidades. Cualquier otra cosa no se vende aunque la hoja muestre stock: así lo
 * que es de un proveedor o viene de camino nunca pasa por inventario propio. Las
 * etiquetas viejas "Preventa" y "Pedido especial" cuentan como Por consultar, y
 * un estado que no se entiende, como Agotado. Debe decidir igual que
 * estadoDelLote en scripts/traer-catalogo.mjs.
 */
function estadoDelLote(fila) {
  if (/^no$/.test(sinTildes(fila["Publicado (sí/no)"]))) return ESTADOS.noPublicado;
  const escrito = sinTildes(fila[COLUMNA_ESTADO]);
  if (!escrito) {
    const etiqueta = String(fila.Etiqueta || "").trim();
    return etiqueta === "Preventa" || etiqueta === PEDIDO_ESPECIAL ? ESTADOS.porConsultar : ESTADOS.disponible;
  }
  return Object.values(ESTADOS).find((estado) => sinTildes(estado) === escrito) || ESTADOS.agotado;
}

/** Debe agrupar igual que scripts/traer-catalogo.mjs. */
function productosPorSlug() {
  const grupos = {};
  filasDeCatalogo().forEach((fila) => {
    if (!esPokemon(fila.Juego)) return;
    let estado = estadoDelLote(fila);
    if (estado === ESTADOS.noPublicado) return;

    const slug = aSlug(fila.Producto);
    const grupo = grupos[slug] || { slug, nombre: fila.Producto, stock: 0, cupos: 0, vendidas: 0, lotes: [], estados: {} };
    // Solo cuenta lo que está en el mezzanine: lo demás no es para vender hoy.
    if (estado === ESTADOS.disponible) grupo.stock += Math.max(Number(fila["En stock"]) || 0, 0);
    // Pedido especial: "En stock" son los cupos que la tienda puede importar. Sin Precio
    // de venta escrito o sin una fecha de entrega futura no se vende: queda Por consultar.
    if (estado === ESTADOS.pedidoEspecial) {
      const entrega = entregaDe(fila);
      const precioFijo = Number(fila["Precio de venta (₡)"]) || 0;
      if (precioFijo > 0 && entrega && entrega.getTime() > Date.now()) {
        grupo.cupos += Math.max(Number(fila["En stock"]) || 0, 0);
        grupo.entrega = entrega;
        grupo.precioEspecial = precioFijo;
      } else {
        estado = ESTADOS.porConsultar;
      }
    }
    grupo.vendidas += Math.max(Number(fila.Vendidas) || 0, 0);
    grupo.estados[estado] = true;
    grupo.lotes.push(fila);
    grupos[slug] = grupo;
  });

  Object.values(grupos).forEach((grupo) => {
    const recientes = grupo.lotes.slice().reverse();
    const ultimo = (columna) =>
      recientes.map((lote) => lote[columna]).find((valor) => valor !== "" && valor !== 0);
    const precio = Number(ultimo("Precio de venta (₡)") || ultimo("Precio sugerido (₡)")) || 0;
    grupo.nombre = String(ultimo("Nombre para mostrar") || grupo.nombre);
    // Lo del mezzanine manda; después el pedido especial, solo si está encendido.
    const especial = grupo.estados[ESTADOS.pedidoEspecial] && grupo.cupos > 0 && especialesActivos();
    if (grupo.estados[ESTADOS.pedidoEspecial] && !especial) grupo.estados[ESTADOS.porConsultar] = true;
    grupo.estado =
      grupo.stock > 0
        ? ESTADOS.disponible
        : especial
          ? ESTADOS.pedidoEspecial
          : grupo.estados[ESTADOS.enCamino]
          ? ESTADOS.enCamino
          : grupo.estados[ESTADOS.porConsultar]
            ? ESTADOS.porConsultar
            : ESTADOS.agotado;
    grupo.precio = grupo.estado === ESTADOS.pedidoEspecial ? grupo.precioEspecial : precio;
    // Precio de oferta: si la tienda escribe uno menor que el normal, se cobra ese
    // y la página tacha el normal. Debe decidir igual que scripts/traer-catalogo.mjs.
    const oferta = Number(ultimo("Precio de oferta (₡)")) || 0;
    if (grupo.estado !== ESTADOS.pedidoEspecial && oferta > 0 && oferta < grupo.precio) {
      grupo.precioAntes = grupo.precio;
      grupo.precio = oferta;
    }
    // Ya no hay adelantos ni apartados: todo se cobra completo.
    grupo.precioCobrado = grupo.precio;
    grupo.llegada = grupo.estado === ESTADOS.pedidoEspecial ? grupo.entrega : null;
    grupo.categoria = String(ultimo("Categoría") || "");
    grupo.peso =
      Number(ultimo("Peso (g)")) ||
      CONFIG.pesos[grupo.categoria] ||
      CONFIG.pesoSinCategoria;
  });
  return grupos;
}

/**
 * Unidades de pedidos sin pagar que siguen en plazo: no se le venden a otra persona
 * mientras tanto. Los pedidos especiales ya pagados también ocupan su cupo hasta
 * entregarse, porque pasan a Ventas recién al entregarlos.
 */
function apartados(filasPedidos) {
  const limite = Date.now() - CONFIG.horasApartado * 3600 * 1000;
  const cuenta = {};
  filasPedidos.forEach((fila) => {
    const estado = fila[COL.estado - 1];
    const enPlazo = estado === PENDIENTE && new Date(fila[COL.fecha - 1]).getTime() >= limite;
    const anticipo = [PAGADO, PAGADO_PAYPAL, CONSEGUIDO].includes(estado) && esAnticipo(fila);
    if (!enPlazo && !anticipo) return;
    leerDetalle(fila).lineas.forEach((linea) => {
      cuenta[linea.slug] = (cuenta[linea.slug] || 0) + linea.cantidad;
    });
  });
  return cuenta;
}

/** Pedido especial pagado que todavía no pasa a Ventas: la plata es del cliente hasta entregarlo. */
const ANTICIPO = "Anticipo";
function esAnticipo(fila) {
  return String(fila[COL.enVentas - 1]).indexOf(ANTICIPO) === 0;
}

function leerDetalle(fila) {
  try {
    return JSON.parse(sinApostrofe(fila[COL.detalle - 1]));
  } catch (error) {
    return { lineas: [], descuento: 0, subtotal: 0 };
  }
}

/* ---------- Pedidos ---------- */

function leerPedidos() {
  const pestana = hoja(HOJAS.pedidos);
  const ultima = pestana.getLastRow();
  if (ultima < PRIMERA_FILA) return [];
  return pestana
    .getRange(PRIMERA_FILA, 1, ultima - PRIMERA_FILA + 1, TOTAL_COLUMNAS)
    .getValues()
    .map((fila, indice) => ({ fila, numeroFila: indice + PRIMERA_FILA }))
    .filter(({ fila }) => fila[COL.numero - 1]);
}

function filasDePedidos() {
  return leerPedidos().map(({ fila }) => fila);
}

function siguienteNumero(filas) {
  const mayor = filas.reduce((maximo, fila) => {
    const numero = Number(soloDigitos(fila[COL.numero - 1]));
    return numero > maximo ? numero : maximo;
  }, 0);
  return "TCG-" + String(mayor + 1).padStart(4, "0");
}

function calcularDescuento(codigo, subtotal) {
  const cupon = CONFIG.cupones[texto(codigo, 30).toUpperCase()];
  if (!cupon) return 0;
  return cupon.tipo === "porcentaje"
    ? Math.round((subtotal * cupon.valor) / 100)
    : Math.min(cupon.valor, subtotal);
}

/** Cada oferta con los productos que entran hoy. Las que no tienen ninguno no salen. */
function ofertasVigentes(productos) {
  const entra = (oferta, producto) =>
    (!oferta.slug || oferta.slug.test(producto.slug)) &&
    (!oferta.categoria || producto.categoria === oferta.categoria) &&
    (!oferta.precioHasta || producto.precioCobrado <= oferta.precioHasta) &&
    producto.estado === ESTADOS.disponible &&
    producto.precioCobrado > oferta.precio;
  return CONFIG.ofertasPorCantidad
    .map((oferta) => ({
      id: oferta.id || "",
      nombre: oferta.nombre,
      rotulo: oferta.rotulo || oferta.nombre,
      ...(oferta.femenino ? { femenino: true } : {}),
      buscar: oferta.buscar || "",
      ...(oferta.enlace ? { enlace: oferta.enlace } : {}),
      desde: oferta.desde,
      precio: oferta.precio,
      slugs: Object.values(productos)
        .filter((producto) => entra(oferta, producto))
        .map((producto) => producto.slug),
    }))
    .filter((oferta) => oferta.slugs.length > 0);
}

/**
 * Si el pedido junta las unidades que pide una oferta, cada una baja al precio de
 * la oferta. Debe calcular igual que aplicarOfertas en lib/carrito.ts.
 */
function aplicarOfertas(lineas, ofertas) {
  ofertas.forEach((oferta) => {
    const delGrupo = lineas.filter((linea) => oferta.slugs.includes(linea.slug));
    const unidades = delGrupo.reduce((suma, linea) => suma + linea.cantidad, 0);
    if (unidades < oferta.desde) return;
    delGrupo.forEach((linea) => {
      if (linea.precio <= oferta.precio) return;
      linea.precioNormal = linea.precioNormal || linea.precio;
      linea.precio = oferta.precio;
      linea.oferta = oferta.rotulo || oferta.nombre;
    });
  });
}

/** La ubicación llega como "Provincia, Cantón, Distrito". */
function costoDeCorreos(ubicacion, gramos) {
  const [provincia, canton] = ubicacion.split(", ");
  const enGam = (CONFIG.cantonesGam[provincia] || []).includes(canton);
  const tarifa = enGam ? CONFIG.tarifaCorreos.gam : CONFIG.tarifaCorreos.resto;
  const kilos = Math.max(Math.ceil((gramos + CONFIG.pesoEmpaque) / 1000), 1);
  return tarifa.primerKilo + (kilos - 1) * tarifa.kiloAdicional;
}

function esCorreo(valor) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor);
}

function crearPedido(datos) {
  // Si la página manda dos veces el mismo intento (doble toque, mala señal), se
  // devuelve el pedido que ya se anotó en vez de hacer otro.
  const intento = texto(datos.intento, 60).replace(/[^\w-]/g, "");
  const memoria = CacheService.getScriptCache();
  if (intento) {
    const anterior = memoria.get("intento-" + intento);
    if (anterior) return JSON.parse(anterior);
  }
  const cliente = texto(datos.cliente, 80);
  const whatsapp = normalizarWhatsapp(datos.whatsapp);
  const correo = texto(datos.correo, 120);
  const envio = CONFIG.envios[datos.envio];
  const pedidas = Array.isArray(datos.lineas) ? datos.lineas : [];

  if (cliente.length < 3) return { ok: false, error: "Escribí tu nombre completo." };
  if (!whatsapp) return { ok: false, error: "Revisá tu WhatsApp: deben ser 8 números." };
  if (!esCorreo(correo)) return { ok: false, error: "Revisá tu correo: ahí te llega la confirmación." };
  if (!envio) return { ok: false, error: "Elegí cómo te llega el pedido." };
  if (pedidas.length === 0) return { ok: false, error: "Tu carrito está vacío." };
  if (pedidas.length > CONFIG.maxLineasPorPedido) {
    return { ok: false, error: "Tu carrito tiene demasiados productos distintos. Dividilo en dos pedidos." };
  }

  const ubicacion = envio.pideDireccion ? texto(datos.ubicacion, 150) : "";
  // Envío entre tiendas: una tienda de la lista tiene precio fijo; "otra" se cuadra por WhatsApp.
  const tienda = envio.pideTienda ? CONFIG.tiendas[texto(datos.tienda, 60)] : null;
  const aparte = Boolean(envio.pideTienda && !tienda);
  if (envio.pideTienda && !tienda && texto(datos.tienda, 60) !== "otra") {
    return { ok: false, error: "Elegí en cuál tienda lo retirás." };
  }
  const direccion = tienda
    ? tienda.nombre + " (" + tienda.detalle + ")"
    : envio.pideDireccion || envio.pideTienda
      ? texto(datos.direccion, 250)
      : "Retiro coordinado por WhatsApp";
  if (envio.pideDireccion && (!ubicacion || !direccion)) {
    return { ok: false, error: "Falta la dirección de entrega." };
  }
  if (aparte && direccion.length < 3) {
    return { ok: false, error: "Escribí a qué tienda te lo enviamos." };
  }

  const filas = filasDePedidos();
  const productos = productosPorSlug();
  const reservado = apartados(filas);
  const lineas = [];
  let gramos = 0;
  // Un pedido especial va solo, con las condiciones aceptadas: no se mezcla con lo del mezzanine.
  const traeEspecial = pedidas.some((pedida) => (productos[texto(pedida.slug, 200)] || {}).estado === ESTADOS.pedidoEspecial);
  if (traeEspecial) {
    if (pedidas.length !== 1) {
      return { ok: false, error: "El pedido especial va en un pedido aparte: dejalo solo en el carrito." };
    }
    if (datos.aceptaCondiciones !== CONDICIONES_ESPECIAL) {
      return { ok: false, error: "Para hacer un pedido especial tenés que aceptar sus condiciones." };
    }
  }

  for (const pedida of pedidas) {
    const slug = texto(pedida.slug, 200);
    const cantidad = Math.floor(Number(pedida.cantidad));
    const producto = productos[slug];
    if (!producto || producto.precioCobrado <= 0) {
      return { ok: false, error: "Un producto de tu carrito ya no está disponible." };
    }
    if (!Number.isInteger(cantidad) || cantidad < 1) {
      return { ok: false, error: "Revisá las cantidades de tu carrito." };
    }
    const especial = producto.estado === ESTADOS.pedidoEspecial;
    if (!especial && producto.estado !== ESTADOS.disponible && producto.estado !== ESTADOS.agotado) {
      return { ok: false, agotado: slug, error: producto.nombre + " no se puede comprar por ahora (" + producto.estado.toLowerCase() + "). Quitalo del carrito para seguir." };
    }
    const hay = (especial ? producto.cupos : producto.stock) - (reservado[slug] || 0);
    if (cantidad > hay) {
      return {
        ok: false,
        agotado: slug,
        error: especial ? "Ya no quedan cupos de " + producto.nombre + " para este pedido especial." : "Se acaba de agotar: " + producto.nombre + ".",
      };
    }
    gramos += producto.peso * cantidad;
    lineas.push({
      slug,
      nombre: producto.nombre,
      cantidad,
      precio: producto.precioCobrado,
      ...(especial ? { especial: true, llega: fechaIso(producto.llegada) } : {}),
      quedan: hay - cantidad,
    });
  }
  aplicarOfertas(lineas, ofertasVigentes(productos));

  const subtotal = lineas.reduce((suma, linea) => suma + linea.precio * linea.cantidad, 0);
  const descuento = calcularDescuento(datos.cupon, subtotal);
  const tarifa = envio.pideDireccion ? costoDeCorreos(ubicacion, gramos) : 0;
  // El envío entre tiendas lo pagamos al mandarlo: no entra en el envío gratis.
  const costoEnvio = envio.pideTienda
    ? (tienda ? tienda.precio : 0)
    : subtotal >= CONFIG.envioGratisDesde ? 0 : tarifa;
  const total = subtotal - descuento + costoEnvio;
  const numero = siguienteNumero(filas);
  const clave = Utilities.getUuid();
  const resumen = lineas
    .map(
      (linea) =>
        linea.cantidad + " × " + linea.nombre + " (" + colones(linea.precio) +
        (linea.oferta ? ", oferta " + linea.oferta : "") + ")",
    )
    .join("\n");

  const fila = new Array(TOTAL_COLUMNAS).fill("");
  fila[COL.numero - 1] = numero;
  fila[COL.fecha - 1] = new Date();
  fila[COL.estado - 1] = PENDIENTE;
  fila[COL.cliente - 1] = comoTexto(cliente);
  fila[COL.whatsapp - 1] = comoTexto(whatsapp);
  fila[COL.envio - 1] = envio.nombre;
  fila[COL.total - 1] = total;
  fila[COL.productos - 1] = comoTexto(resumen);
  fila[COL.ubicacion - 1] = comoTexto(ubicacion);
  fila[COL.direccion - 1] = comoTexto(direccion);
  fila[COL.correo - 1] = comoTexto(correo);
  fila[COL.subtotal - 1] = subtotal;
  fila[COL.descuento - 1] = descuento;
  fila[COL.costoEnvio - 1] = costoEnvio;
  // Eligió tarjeta en la página: el pago se confirma solo cuando PayPal cobra.
  const conTarjeta = datos.metodo === "tarjeta" && !aparte && llavesPaypal().listo;
  fila[COL.metodoPago - 1] = conTarjeta ? METODO_TARJETA : CONFIG.metodoPago;
  const cupon = descuento ? texto(datos.cupon, 30).toUpperCase() : "";
  fila[COL.detalle - 1] = comoTexto(JSON.stringify({ lineas, subtotal, descuento, cupon }));
  fila[COL.clave - 1] = clave;
  if (traeEspecial) {
    fila[COL.notas - 1] = "Pedido especial con pago anticipado. Aceptó las condiciones (" + CONDICIONES_ESPECIAL + ") el " + fechaLegible(fila[COL.fecha - 1]) + ".";
  }
  const pestanaPedidos = hoja(HOJAS.pedidos);
  pestanaPedidos.appendRow(fila);
  const filaDelPedido = pestanaPedidos.getLastRow();
  // Desde aquí el pedido ya existe y aparta lo suyo: la persona tiene que recibir su
  // número para poder pagar, aunque después falle un correo. Si no, la página dice que
  // falló, no deja pagar y al reintentar se duplica el pedido.
  const respuesta = { ok: true, numero, clave, subtotal, descuento, costoEnvio, total, lineas };
  if (intento) {
    try {
      memoria.put("intento-" + intento, JSON.stringify(respuesta), 6 * 3600);
    } catch (error) {
      console.error(error);
    }
  }
  try {
    avisarPedidoNuevo();
  } catch (error) {
    console.error(error);
    try {
      pestanaPedidos
        .getRange(filaDelPedido, COL.notas)
        .setValue(comoTexto((fila[COL.notas - 1] ? fila[COL.notas - 1] + " " : "") + "Ojo: el pedido quedó anotado, pero falló un aviso: " + String(error).slice(0, 300)));
    } catch (otroError) {
      console.error(otroError);
    }
  }
  return respuesta;

  /** Lo que se hace después de anotar el pedido: nada de esto puede tumbarlo. */
  function avisarPedidoNuevo() {
  if (traeEspecial) anotarPedidoEspecial(fila, lineas[0]);
  olvidarStock();
  try {
    anotarCarrito(
      texto(datos.carrito, 40),
      {
        resumen: lineas.map((linea) => linea.cantidad + " × " + linea.nombre).join("\n"),
        unidades: lineas.reduce((suma, linea) => suma + linea.cantidad, 0),
        total: subtotal - descuento,
        estado: "Pidió " + numero,
      },
      true,
    );
  } catch (error) {
    // La pestaña Carritos es solo para mirar: nunca debe frenar un pedido.
    console.error(error);
  }

  const montos = resumenDeMontos(subtotal, descuento, cupon, costoEnvio, total, aparte);
  const masEnvio = aparte ? " más el envío" : "";
  const especial = entregaEspecial(lineas);
  const despacho = envio.despacho && !especial ? textoDespacho(fila[COL.fecha - 1]) : "";
  const entrega = datosDeEntrega(envio, envio.nombre, ubicacion, direccion, despacho, aparte, especial);

  avisar(
    "Nuevo pedido " + numero + " · " + colones(total) + " · " + cliente,
    [
      conTarjeta
        ? "Entró un pedido nuevo. Eligió pagar con tarjeta (PayPal): si paga, pasa solo a " + PAGADO_PAYPAL + "."
        : "Entró un pedido nuevo. Falta confirmar el SINPE.",
      "",
      "Pedido: " + numero,
      "Cliente: " + cliente,
      "WhatsApp: " + whatsapp,
      correo ? "Correo: " + correo : "",
      "Envío: " + envio.nombre,
      envio.pideDireccion ? "Dirección: " + ubicacion + ". " + direccion : "",
      envio.pideTienda ? "Tienda: " + direccion : "",
      "",
      resumen,
      "",
      "Subtotal: " + colones(subtotal),
      descuento ? "Descuento: " + colones(descuento) : "",
      aparte
        ? "Envío: varía según la tienda. Confirmale el monto por WhatsApp; va en el mismo SINPE."
        : "Envío: " + colones(costoEnvio),
      "Total a recibir por SINPE: " + colones(total) + masEnvio,
      especial ? "Trae un pedido especial: se entrega " + especial + "." : "",
      "",
      "Cuando el SINPE entre, cambiá el Estado a Pagado en la pestaña Pedidos web.",
    ],
    correo,
    correoConDiseno({
      etiqueta: "Pedido nuevo",
      numero,
      fecha: fila[COL.fecha - 1],
      total,
      rotuloTotal: aparte ? "Productos (falta sumar el envío)" : "Total a recibir por SINPE",
      caja: datosDePago(numero, fila[COL.fecha - 1]),
      cliente: [
        ["Nombre", cliente],
        ["WhatsApp", whatsapp],
        ["Correo", correo],
      ],
      entrega: envio.pideDireccion
        ? entrega.concat([["Peso", "Unos " + (gramos + CONFIG.pesoEmpaque) + " g con empaque"]])
        : entrega,
      lineas,
      resumen: montos,
      pasos: (aparte
        ? ["Escribile por WhatsApp con el costo del envío entre tiendas. El SINPE debe ser " + colones(total) + " más ese envío."]
        : []
      ).concat(conTarjeta ? [
        "Eligió pagar con tarjeta: cuando PayPal cobre, el pedido pasa solo a " + PAGADO_PAYPAL + " y a Ventas, y te llega otro correo.",
        "Si en un rato no paga, escribile por WhatsApp: también puede pagar por SINPE.",
      ] : [
        "Esperá el comprobante del cliente. Te llega en otro correo.",
        "Revisá en tu banco que entró el monto exacto, con " + numero + " en el detalle.",
        "Cambiá el Estado a Pagado en Pedidos web. La venta pasa sola a Ventas.",
      ]).concat([
        especial
          ? "Trae un pedido especial: entregalo " + especial + ". Si al final no se consigue, devolvele el 100% por el mismo medio con que pagó (SINPE o PayPal)."
          : despacho
            ? "Si paga a tiempo, despachalo el " + despacho + ". Antes de enviarlo, tomale fotos al producto y al empaque y mandáselas por WhatsApp."
            : "Escribile por WhatsApp para coordinar la entrega.",
      ]),
      botones: botonesDelDueno(numero, whatsapp, cliente),
    }),
  );

  confirmarAlCliente({
    correo,
    numero,
    fecha: fila[COL.fecha - 1],
    total,
    cliente,
    whatsapp,
    entrega,
    lineas: lineas.map(({ quedan, ...linea }) => linea),
    resumen,
    montos,
    precioAparte: aparte,
    despacho,
    especial,
    conTarjeta,
  });
  }
}

function esRetiro(fila) {
  return fila[COL.envio - 1] === CONFIG.envios["retiro-omni"].nombre;
}

/** La opción de envío por el nombre que queda en Pedidos web. */
function envioPorNombre(nombre) {
  return Object.values(CONFIG.envios).find((envio) => envio.nombre === nombre) || {};
}

/** Envío a una tienda fuera de la lista: su costo se cuadró por WhatsApp y no está en el total. */
function envioAparte(fila) {
  return Boolean(envioPorNombre(fila[COL.envio - 1]).pideTienda && !Number(fila[COL.costoEnvio - 1]));
}

// Con mayúscula: así escribe la tienda los días y los meses.
const DIAS = ["", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
// Días que faltan para despachar según el día del pedido (1 es lunes, 7 domingo).
const FALTAN_PARA_DESPACHO = { 1: 2, 2: 1, 3: 3, 4: 2, 5: 1, 6: 4, 7: 3 };

/**
 * Los envíos salen los miércoles y sábados: lo que se pide de sábado a martes
 * sale el miércoles, y de miércoles a viernes, el sábado. Debe calcular igual
 * que diaDeDespacho en lib/tienda.ts.
 */
function diaDeDespacho(desde) {
  const zona = libro().getSpreadsheetTimeZone();
  const dia = Number(Utilities.formatDate(new Date(desde), zona, "u"));
  return new Date(new Date(desde).getTime() + FALTAN_PARA_DESPACHO[dia] * 86400000);
}

/** La fecha de la hoja como "2026-12-05", para guardarla en el detalle del pedido. */
function fechaIso(valor) {
  if (!valor) return "";
  const fecha = valor instanceof Date ? valor : new Date(valor);
  if (isNaN(fecha.getTime())) return "";
  return Utilities.formatDate(fecha, libro().getSpreadsheetTimeZone(), "yyyy-MM-dd");
}

/**
 * "a más tardar el 5/12" si el pedido trae algo de pedido especial, "" si no. Con
 * varios, vale la fecha más tardía: todo se entrega junto.
 */
function entregaEspecial(lineas) {
  const especiales = (lineas || []).filter((linea) => linea.especial);
  if (especiales.length === 0) return "";
  const fechas = especiales.map((linea) => linea.llega).filter(Boolean).sort();
  if (fechas.length === 0) return "cuando llegue";
  const [anio, mes, dia] = fechas[fechas.length - 1].split("-");
  return "a más tardar el " + Number(dia) + "/" + Number(mes);
}

/** "Miércoles 11/11". */
function textoDespacho(desde) {
  const zona = libro().getSpreadsheetTimeZone();
  const fecha = diaDeDespacho(desde);
  return DIAS[Number(Utilities.formatDate(fecha, zona, "u"))] + " " + Utilities.formatDate(fecha, zona, "d/M");
}

function datosDeEntrega(envio, nombre, ubicacion, direccion, despacho, aparte, especial) {
  return [
    ["Método", nombre],
    ["Dirección", envio.pideDireccion ? ubicacion + ". " + direccion : ""],
    ["Tienda", envio.pideTienda ? direccion : ""],
    ["Costo del envío", aparte ? "Varía según la tienda, se confirma por WhatsApp" : ""],
    ["Sale el", despacho || ""],
    ["Se entrega", especial ? especial.charAt(0).toUpperCase() + especial.slice(1) + " (de Estados Unidos)" : ""],
  ];
}

/** El día de despacho se cuenta desde hoy: si el pago llegó tarde, sale en el siguiente. */
function entregaDeFila(fila) {
  const nombre = fila[COL.envio - 1];
  const envio = envioPorNombre(nombre);
  const especial = entregaEspecial(leerDetalle(fila).lineas);
  return datosDeEntrega(
    envio,
    nombre,
    fila[COL.ubicacion - 1],
    fila[COL.direccion - 1],
    envio.despacho && !especial ? textoDespacho(new Date()) : "",
    envioAparte(fila),
    especial,
  );
}

function buscarFilaDePedido(numero) {
  const buscado = texto(numero, 20).toUpperCase();
  return leerPedidos().find(({ fila }) => fila[COL.numero - 1] === buscado) || null;
}

function guardarComprobante(datos) {
  const hallado = buscarFilaDePedido(datos.numero);
  const comprobante = texto(datos.comprobante, 60);
  if (!comprobante) return { ok: false, error: "Escribí el número de comprobante." };
  if (!hallado || hallado.fila[COL.clave - 1] !== texto(datos.clave, 60)) {
    return { ok: false, error: "No hallamos ese pedido." };
  }
  if (hallado.fila[COL.estado - 1] !== PENDIENTE) {
    return { ok: false, error: "Ese pedido ya no está pendiente de pago." };
  }

  hoja(HOJAS.pedidos)
    .getRange(hallado.numeroFila, COL.comprobante)
    .setValue(comoTexto(comprobante));

  const fila = hallado.fila;
  const numero = fila[COL.numero - 1];
  const cliente = fila[COL.cliente - 1];
  const detalle = leerDetalle(fila);
  const aparte = envioAparte(fila);
  avisar(
    "Comprobante de " + numero + " · " + colones(fila[COL.total - 1]) + " · " + cliente,
    [
      "El cliente dice que ya pagó. Revisá que el SINPE haya entrado.",
      "",
      "Pedido: " + numero,
      "Cliente: " + cliente,
      "WhatsApp: " + fila[COL.whatsapp - 1],
      "Comprobante SINPE: " + comprobante,
      "Monto que debió entrar: " + colones(fila[COL.total - 1]) + (aparte ? " más el envío que le confirmaste" : ""),
      "",
      "Si entró, cambiá el Estado a Pagado en la pestaña Pedidos web.",
    ],
    "",
    correoConDiseno({
      etiqueta: "Comprobante recibido",
      numero,
      fecha: fila[COL.fecha - 1],
      total: fila[COL.total - 1],
      rotuloTotal: aparte ? "Productos (más el envío que le confirmaste)" : "Monto que debió entrar",
      caja: datosDePago(numero, fila[COL.fecha - 1], comprobante),
      cliente: [
        ["Nombre", cliente],
        ["WhatsApp", fila[COL.whatsapp - 1]],
        ["Correo", fila[COL.correo - 1]],
      ],
      entrega: entregaDeFila(fila),
      lineas: detalle.lineas.map(({ quedan, ...linea }) => linea),
      resumen: resumenDeMontos(detalle.subtotal, detalle.descuento, detalle.cupon, fila[COL.costoEnvio - 1], fila[COL.total - 1], aparte),
      pasos: [
        "Revisá en tu banco que entró el monto exacto, con " + numero + " en el detalle. El número de comprobante solo no prueba el pago.",
        "Si entró, cambiá el Estado a Pagado en Pedidos web. La venta pasa sola a Ventas.",
        "Escribile por WhatsApp para coordinar la entrega.",
      ],
      botones: botonesDelDueno(numero, fila[COL.whatsapp - 1], cliente),
    }),
  );
  return { ok: true };
}

/* ---------- Carritos: qué tiene la gente en el carrito, sin datos personales ---------- */

// Columnas de "Carritos", contando desde 1.
const COL_CARRITO = { id: 1, empezo: 2, ultima: 3, productos: 4, unidades: 5, total: 6, estado: 7 };
const ABIERTO = "Abierto";
const VACIADO = "Vaciado";

/** La página manda el carrito unos segundos después de cada cambio. Los precios salen de la hoja. */
function guardarCarrito(datos) {
  const pedidas = Array.isArray(datos.lineas) ? datos.lineas.slice(0, CONFIG.maxLineasPorPedido) : [];
  const productos = productosPorSlug();
  const lineas = [];
  pedidas.forEach((pedida) => {
    const producto = productos[texto(pedida && pedida.slug, 200)];
    const cantidad = Math.floor(Number(pedida && pedida.cantidad));
    if (!producto || !Number.isInteger(cantidad) || cantidad < 1) return;
    lineas.push({ slug: producto.slug, nombre: producto.nombre, cantidad: Math.min(cantidad, 99), precio: producto.precioCobrado });
  });
  aplicarOfertas(lineas, ofertasVigentes(productos));
  anotarCarrito(texto(datos.id, 40), {
    resumen: lineas.map((linea) => linea.cantidad + " × " + linea.nombre).join("\n"),
    unidades: lineas.reduce((suma, linea) => suma + linea.cantidad, 0),
    total: lineas.reduce((suma, linea) => suma + linea.precio * linea.cantidad, 0),
    estado: lineas.length ? ABIERTO : VACIADO,
  });
  return { ok: true };
}

/**
 * Una fila por carrito. Un carrito vacío que nunca tuvo nada no se anota, uno
 * vaciado guarda lo último que tuvo, y uno que terminó en pedido ya no cambia
 * salvo que lo marque el pedido mismo (`desdePedido`).
 */
function anotarCarrito(id, { resumen, unidades, total, estado }, desdePedido) {
  if (!/^[a-z0-9-]{8,40}$/.test(id)) return;
  const pestana = hoja(HOJAS.carritos);
  if (!pestana) return;
  const ultima = pestana.getLastRow();
  const ids = ultima >= PRIMERA_FILA ? pestana.getRange(PRIMERA_FILA, 1, ultima - PRIMERA_FILA + 1, 1).getValues() : [];
  const indice = ids.findIndex(([valor]) => String(valor) === id);
  const ahora = new Date();

  if (indice === -1) {
    if (estado === VACIADO) return;
    pestana.appendRow([id, ahora, ahora, comoTexto(resumen), unidades, total, estado]);
    return;
  }
  const fila = PRIMERA_FILA + indice;
  const anterior = String(pestana.getRange(fila, COL_CARRITO.estado, 1, 1).getValues()[0][0]);
  if (anterior.indexOf("Pidió") === 0 && !desdePedido) return;
  if (estado === VACIADO) {
    pestana.getRange(fila, COL_CARRITO.ultima, 1, 1).setValues([[ahora]]);
    pestana.getRange(fila, COL_CARRITO.estado, 1, 1).setValues([[estado]]);
    return;
  }
  pestana
    .getRange(fila, COL_CARRITO.ultima, 1, 5)
    .setValues([[ahora, comoTexto(resumen), unidades, total, estado]]);
}

/**
 * "Danos tu opinión": se guarda en Comentarios y le llega un correo a la tienda.
 * Si viene del correo de "¿Cómo te fue?", trae el pedido y su clave: así se sabe
 * que es una compra real. Sale en la portada solo si la persona dio permiso y
 * además alguien de la tienda pone sí en Publicar.
 */
function guardarComentario(datos) {
  const comentario = texto(datos.comentario, 1000);
  const calificacion = Math.floor(Number(datos.calificacion));
  const estrellas = calificacion >= 1 && calificacion <= 5 ? calificacion : "";
  const nombre = texto(datos.nombre, 80);
  const contacto = texto(datos.contacto, 120);
  if (comentario.length < 3) return { ok: false, error: "Escribí tu comentario." };
  const pestana = hoja(HOJAS.comentarios);
  if (!pestana) return { ok: false, error: "No pudimos guardarlo." };
  const pedido = pedidoVerificado(datos.pedido, datos.clave);
  const permiso = datos.permiso === true;
  pestana.appendRow([
    new Date(),
    estrellas,
    comoTexto(comentario),
    comoTexto(nombre),
    comoTexto(contacto),
    permiso ? "sí" : "no",
    "",
    pedido,
  ]);
  avisar(
    "Comentario nuevo" + (estrellas ? " · " + "★".repeat(estrellas) + "☆".repeat(5 - estrellas) : ""),
    [
      pedido ? "El cliente del pedido " + pedido + " dejó su opinión." : "Alguien dejó un comentario en la página.",
      "",
      estrellas ? "Calificación: " + estrellas + " de 5" : "",
      "Comentario: " + comentario,
      nombre ? "Nombre: " + nombre : "",
      contacto ? "Contacto: " + contacto : "",
      "",
      permiso
        ? "Dio permiso para mostrarlo. Si querés que salga en la portada, poné sí en la columna Publicar de la pestaña Comentarios."
        : "No dio permiso para mostrarlo en la página. Está en la pestaña Comentarios.",
    ],
    esCorreo(contacto) ? contacto : "",
  );
  return { ok: true };
}

/** El número del pedido si la clave calza; si no, vacío. */
function pedidoVerificado(numero, clave) {
  if (!numero || !clave) return "";
  const hallado = buscarFilaDePedido(numero);
  if (!hallado || hallado.fila[COL.clave - 1] !== texto(clave, 60)) return "";
  return hallado.fila[COL.numero - 1];
}

/** Con permiso y sí en Publicar, de la más nueva a la más vieja. Solo el primer nombre. */
function opinionesPublicadas() {
  const pestana = hoja(HOJAS.comentarios);
  if (!pestana || pestana.getLastRow() < PRIMERA_FILA) return [];
  const esSi = (valor) => /^s[ií]$/i.test(String(valor).trim());
  return pestana
    .getRange(PRIMERA_FILA, 1, pestana.getLastRow() - PRIMERA_FILA + 1, 8)
    .getValues()
    .filter((fila) => esSi(fila[5]) && esSi(fila[6]) && String(fila[2]).trim())
    .reverse()
    .slice(0, 12)
    .map((fila) => ({
      fecha: fila[0] instanceof Date ? Utilities.formatDate(fila[0], "UTC", "yyyy-MM-dd") : "",
      estrellas: Number(fila[1]) || 0,
      comentario: sinApostrofe(fila[2]),
      nombre: sinApostrofe(fila[3]).trim().split(/\s+/)[0] || "",
      compra: Boolean(String(fila[7]).trim()),
    }));
}

function guardarInteresado(datos) {
  const nombre = texto(datos.nombre, 80);
  const contacto = texto(datos.contacto, 120);
  const producto = texto(datos.producto, 150);
  if (!nombre || !contacto) return { ok: false, error: "Faltan tus datos." };
  hoja(HOJAS.interesados).appendRow([
    new Date(),
    comoTexto(nombre),
    comoTexto(contacto),
    comoTexto(producto),
  ]);
  return { ok: true };
}

/* ---------- Avisame cuando vuelva ---------- */

// Columnas de "Avisos de stock", contando desde 1.
const COL_AVISO = { fecha: 1, producto: 2, nombre: 3, contacto: 4, estado: 5, avisado: 6, slug: 7 };
const ESPERANDO = "Esperando";
const AVISADO_POR_CORREO = "Avisado por correo";
const AVISALE_POR_WHATSAPP = "Avisale por WhatsApp";

/** Un producto agotado: la persona deja su correo o WhatsApp para el aviso. */
function guardarAviso(datos) {
  const pestana = hoja(HOJAS.avisos);
  if (!pestana) return { ok: false, error: "No pudimos guardarlo." };
  const producto = productosPorSlug()[texto(datos.slug, 200)];
  if (!producto) return { ok: false, error: "Ese producto ya no está en la página." };
  const nombre = texto(datos.nombre, 80);
  const escrito = texto(datos.contacto, 120);
  const contacto = esCorreo(escrito) ? escrito.toLowerCase() : normalizarWhatsapp(escrito);
  if (!contacto) return { ok: false, error: "Escribí un correo o un WhatsApp de 8 números." };

  const repetido = filasDeAvisos(pestana).some(
    ({ valores }) =>
      valores[COL_AVISO.estado - 1] === ESPERANDO &&
      valores[COL_AVISO.slug - 1] === producto.slug &&
      sinApostrofe(valores[COL_AVISO.contacto - 1]).toLowerCase() === contacto,
  );
  if (!repetido) {
    pestana.appendRow([
      new Date(),
      comoTexto(producto.nombre),
      comoTexto(nombre),
      comoTexto(contacto),
      ESPERANDO,
      "",
      producto.slug,
    ]);
  }
  return { ok: true, porCorreo: esCorreo(contacto) };
}

function filasDeAvisos(pestana) {
  const ultima = pestana.getLastRow();
  if (ultima < PRIMERA_FILA) return [];
  return pestana
    .getRange(PRIMERA_FILA, 1, ultima - PRIMERA_FILA + 1, 7)
    .getValues()
    .map((valores, indice) => ({ fila: PRIMERA_FILA + indice, valores }));
}

/**
 * Le escribe a quien esperaba un producto que volvió a haber (stock menos lo
 * apartado). Corre con cada edición de Compras, Ventas, Catálogo web o Pedidos
 * web, y cada hora por los apartados que vencen solos. Los que dejaron WhatsApp
 * le llegan a la tienda en un solo correo, con el mensaje listo para mandar.
 */
function revisarAvisos() {
  const pestana = hoja(HOJAS.avisos);
  if (!pestana) return;
  const esperando = filasDeAvisos(pestana).filter(
    ({ valores }) => valores[COL_AVISO.estado - 1] === ESPERANDO,
  );
  if (esperando.length === 0) return;

  const productos = productosPorSlug();
  const reservado = apartados(filasDePedidos());
  const hay = (slug) => productos[slug] && productos[slug].stock - (reservado[slug] || 0) > 0;
  const ahora = new Date();
  const porWhatsapp = [];
  let correos = 0;

  esperando.forEach(({ fila, valores }) => {
    const producto = productos[valores[COL_AVISO.slug - 1]];
    if (!hay(valores[COL_AVISO.slug - 1])) return;
    const nombre = sinApostrofe(valores[COL_AVISO.nombre - 1]);
    const contacto = sinApostrofe(valores[COL_AVISO.contacto - 1]);
    let estado = AVISALE_POR_WHATSAPP;
    if (esCorreo(contacto)) {
      if (correos >= CONFIG.maxCorreosPorRevision) return;
      if (!avisarQueVolvio(contacto, nombre, producto)) return;
      correos += 1;
      estado = AVISADO_POR_CORREO;
    } else {
      porWhatsapp.push({ nombre, contacto, producto });
    }
    pestana.getRange(fila, COL_AVISO.estado, 1, 2).setValues([[estado, ahora]]);
  });
  if (porWhatsapp.length > 0) avisarWhatsappsPendientes(porWhatsapp);
}

function avisarQueVolvio(correo, nombre, producto) {
  const enlace = sitio() + "producto/" + producto.slug;
  const saludo = nombre ? "¡Hola " + nombre.split(" ")[0] + "!" : "¡Hola!";
  const parrafos = [
    saludo + " Nos pediste que te avisáramos: " + producto.nombre + " ya está otra vez en la página, a " + colones(producto.precio) + ".",
    "Quedan pocas unidades, así que si lo querés, no te durmás.",
  ];
  const pie = "Es un solo aviso: no te vamos a escribir más por esto. Tus datos son solo para este aviso.";
  return mandarAlCliente({
    to: correo,
    subject: "¡Volvió " + producto.nombre + "! · " + CONFIG.nombreTienda,
    body: [...parrafos, "", enlace, "", pie].join("\n"),
    htmlBody: correoSencillo({
      etiqueta: "Volvió",
      titulo: producto.nombre,
      parrafos,
      botones: [botonDeCorreo("Verlo en la página", enlace, "#c9201c")],
      pie,
    }),
  });
}

/** A la tienda: un botón de WhatsApp por persona, con el mensaje ya escrito. */
function avisarWhatsappsPendientes(lista) {
  const enlaces = lista.map(({ nombre, contacto, producto }) => {
    const mensaje =
      "¡Hola" + (nombre ? " " + nombre.split(" ")[0] : "") + "! Te escribimos de " + CONFIG.nombreTienda +
      ": ya volvió " + producto.nombre + ", a " + colones(producto.precio) + ". Lo ves aquí: " +
      sitio() + "producto/" + producto.slug;
    return {
      texto: (nombre || contacto) + " · " + producto.nombre,
      enlace: "https://wa.me/506" + soloDigitos(contacto) + "?text=" + encodeURIComponent(mensaje),
    };
  });
  const parrafos = [
    "Estas personas pidieron que les avisáramos y dejaron WhatsApp. Tocá cada botón: el mensaje ya va escrito.",
    "Cuando les escribás, cambiá el Estado a Avisado en la pestaña Avisos de stock.",
  ];
  avisar(
    "Volvieron productos: avisale a " + lista.length + " por WhatsApp",
    [...parrafos, "", ...enlaces.map(({ texto: rotulo, enlace }) => rotulo + ": " + enlace)],
    "",
    correoSencillo({
      etiqueta: "Avisos de stock",
      titulo: "Avisales por WhatsApp",
      parrafos,
      botones: enlaces.map(({ texto: rotulo, enlace }) => botonDeCorreo(rotulo, enlace, "#127a43")),
      pie: "Aviso automático de la tienda.",
    }),
  );
}

/* ---------- Lo más visto: cuántas veces se ve y se agrega cada producto ---------- */

// Columnas de "Lo más visto", contando desde 1.
const COL_VISTO = { producto: 1, vistas: 2, carrito: 3, ultima: 4, slug: 5, whatsapp: 6 };
const CLAVE_NOMBRES = "nombres-productos";

/** Nombre de cada producto publicado, guardado un rato para no leer el catálogo con cada visita. */
function nombresDeProductos() {
  const memoria = CacheService.getScriptCache();
  const guardado = memoria.get(CLAVE_NOMBRES);
  if (guardado) return JSON.parse(guardado);
  const nombres = {};
  Object.values(productosPorSlug()).forEach((producto) => {
    nombres[producto.slug] = producto.nombre;
  });
  try {
    memoria.put(CLAVE_NOMBRES, JSON.stringify(nombres), 6 * 3600);
  } catch (error) {
    console.error(error);
  }
  return nombres;
}

/** La columna de consultas por WhatsApp llegó después: si la pestaña no la tiene, se la pone. */
function prepararColumnaWhatsapp(pestana) {
  if (pestana.getMaxColumns() < COL_VISTO.whatsapp) pestana.insertColumnAfter(COL_VISTO.whatsapp - 1);
  const titulo = pestana.getRange(PRIMERA_FILA - 1, COL_VISTO.whatsapp);
  if (!titulo.getValue()) titulo.setValue("Consultas por WhatsApp");
}

/**
 * La página manda una "vista" al abrir un producto, un "carrito" al agregarlo y
 * un "whatsapp" al tocar el botón de preguntar o apartar por WhatsApp, una vez
 * al día por navegador.
 */
function anotarVisto(datos) {
  const slug = texto(datos.slug, 200);
  const nombre = nombresDeProductos()[slug];
  const columnas = { vista: COL_VISTO.vistas, carrito: COL_VISTO.carrito, whatsapp: COL_VISTO.whatsapp };
  const columna = Object.prototype.hasOwnProperty.call(columnas, datos.tipo) ? columnas[datos.tipo] : 0;
  const pestana = hoja(HOJAS.masVistos);
  if (!nombre || !columna || !pestana) return { ok: false };
  if (columna === COL_VISTO.whatsapp) prepararColumnaWhatsapp(pestana);

  const ultima = pestana.getLastRow();
  const slugs =
    ultima >= PRIMERA_FILA
      ? pestana.getRange(PRIMERA_FILA, COL_VISTO.slug, ultima - PRIMERA_FILA + 1, 1).getValues()
      : [];
  const indice = slugs.findIndex(([valor]) => valor === slug);
  const ahora = new Date();
  if (indice === -1) {
    pestana.appendRow([
      comoTexto(nombre),
      columna === COL_VISTO.vistas ? 1 : 0,
      columna === COL_VISTO.carrito ? 1 : 0,
      ahora,
      slug,
    ].concat(columna === COL_VISTO.whatsapp ? [1] : []));
    return { ok: true };
  }
  const fila = PRIMERA_FILA + indice;
  const celda = pestana.getRange(fila, columna);
  celda.setValue((Number(celda.getValue()) || 0) + 1);
  pestana.getRange(fila, COL_VISTO.ultima).setValue(ahora);
  return { ok: true };
}

/** Para la portada: agregar al carrito pesa como tres vistas. */
function listaMasVistos() {
  const pestana = hoja(HOJAS.masVistos);
  if (!pestana || pestana.getLastRow() < PRIMERA_FILA) return [];
  const puntos = (producto) => producto.vistas + 3 * producto.agregados;
  return pestana
    .getRange(PRIMERA_FILA, 1, pestana.getLastRow() - PRIMERA_FILA + 1, 5)
    .getValues()
    .filter((fila) => fila[COL_VISTO.slug - 1])
    .map((fila) => ({
      slug: String(fila[COL_VISTO.slug - 1]),
      vistas: Number(fila[COL_VISTO.vistas - 1]) || 0,
      agregados: Number(fila[COL_VISTO.carrito - 1]) || 0,
    }))
    .sort((a, b) => puntos(b) - puntos(a))
    .slice(0, 40);
}

/* ---------- Pestañas que este script lleva solo ---------- */

/** Si la pestaña no existe todavía, la crea con sus títulos en la fila 4. */
function pestanaCon(nombre, ayuda, columnas) {
  const existente = hoja(nombre);
  if (existente) return existente;
  // De última, para no mover las pestañas de siempre.
  const nueva = libro().insertSheet(nombre, libro().getNumSheets());
  nueva.getRange(1, 1).setValue(nombre);
  nueva.getRange(2, 1).setValue(ayuda);
  nueva.getRange(PRIMERA_FILA - 1, 1, 1, columnas.length).setValues([columnas]);
  nueva.setFrozenRows(PRIMERA_FILA - 1);
  return nueva;
}

/* ---------- Pokedeke Busca ---------- */

// Columnas de "Solicitudes", contando desde 1.
const COL_SOLICITUD = { fecha: 1, producto: 2, cantidad: 3, detalle: 4, presupuesto: 5, origen: 6, estado: 7, notas: 8, slug: 9, whatsapp: 10 };
const TITULOS_SOLICITUD = ["Fecha", "Qué busca", "Cantidad", "Enlace o detalle", "Presupuesto", "De dónde llegó", "Estado", "Notas", "Producto del catálogo", "WhatsApp"];
const AYUDA_SOLICITUDES =
  "Lo que la gente pide en Pokedeke Busca, con su WhatsApp para escribirle si no escribió. Aquí queda qué se pidió. Cambiá el Estado a mano: Nueva, Revisando, Cotizada y al final Conseguida, No disponible o Cerrada. Nada se compra solo: cada solicitud la revisa una persona.";
// En orden: así se ve en el menú de la columna Estado.
const ESTADOS_SOLICITUD = ["Nueva", "Revisando", "Cotizada", "Conseguida", "No disponible", "Cerrada"];
const SOLICITUD_NUEVA = "Nueva";
const CLAVE_SOLICITUDES = "solicitudes-avisadas";
const ORIGENES = {
  portada: "Portada",
  busca: "Página Pokedeke Busca",
  catalogo: "Catálogo sin resultados",
  buscador: "Buscador sin resultados",
  agotado: "Producto agotado",
  consultar: "Producto por consultar",
  camino: "Producto en camino",
  eeuu: "Catálogo de Estados Unidos",
};

/** Las columnas del producto y del WhatsApp llegaron después: si la pestaña no las tiene, se las pone. */
function prepararColumnaSolicitud(pestana) {
  [COL_SOLICITUD.slug, COL_SOLICITUD.whatsapp].forEach((columna) => {
    if (pestana.getMaxColumns() < columna) pestana.insertColumnAfter(pestana.getMaxColumns());
    const titulo = pestana.getRange(PRIMERA_FILA - 1, columna);
    if (!titulo.getValue()) titulo.setValue(TITULOS_SOLICITUD[columna - 1]);
  });
}

/**
 * "¿Buscás algo que no está aquí?": queda anotado aunque la persona no llegue a
 * mandar el WhatsApp, con su número para que la tienda le escriba. Un número mal
 * escrito no tumba la solicitud: queda sin número. Nunca promete nada: la tienda
 * revisa y confirma disponibilidad y precio.
 */
function guardarSolicitud(datos) {
  const producto = texto(datos.producto, 150);
  if (producto.length < 3) return { ok: false, error: "Decinos qué producto andás buscando." };
  const cantidad = Math.min(Math.max(Math.floor(Number(datos.cantidad)) || 1, 1), 99);
  const origen = Object.prototype.hasOwnProperty.call(ORIGENES, datos.origen) ? ORIGENES[datos.origen] : "Otro";
  // Si viene de la ficha de un producto, queda con cuál: así cuenta en su demanda.
  const slug = aSlug(texto(datos.slug, 200));
  const pestana = pestanaCon(HOJAS.solicitudes, AYUDA_SOLICITUDES, TITULOS_SOLICITUD);
  prepararColumnaSolicitud(pestana);
  pestana.appendRow([
    new Date(),
    comoTexto(producto),
    cantidad,
    comoTexto(texto(datos.detalle, 300)),
    comoTexto(texto(datos.presupuesto, 40)),
    origen,
    SOLICITUD_NUEVA,
    "",
    slug && nombresDeProductos()[slug] ? slug : "",
    comoTexto(normalizarWhatsapp(datos.whatsapp)),
  ]);
  return { ok: true };
}

/** Una vez por hora: si entraron solicitudes, un solo correo a la tienda con todas. */
function avisarSolicitudesNuevas() {
  const pestana = hoja(HOJAS.solicitudes);
  if (!pestana) return;
  const propiedades = PropertiesService.getScriptProperties();
  const ultima = pestana.getLastRow();
  const avisadas = Math.max(Number(propiedades.getProperty(CLAVE_SOLICITUDES)) || 0, PRIMERA_FILA - 1);
  if (ultima === avisadas) return;
  propiedades.setProperty(CLAVE_SOLICITUDES, String(ultima));
  // Si borraron filas, se empieza a contar desde donde quedó la pestaña.
  if (ultima < avisadas) return;
  const nuevas = pestana
    .getRange(avisadas + 1, 1, ultima - avisadas, COL_SOLICITUD.whatsapp)
    .getValues()
    .filter((fila) => fila[COL_SOLICITUD.producto - 1]);
  if (nuevas.length === 0) return;

  const lineas = nuevas.slice(0, 20).map((fila) => {
    const extras = [
      fila[COL_SOLICITUD.detalle - 1] ? "detalle: " + fila[COL_SOLICITUD.detalle - 1] : "",
      fila[COL_SOLICITUD.presupuesto - 1] ? "presupuesto: " + fila[COL_SOLICITUD.presupuesto - 1] : "",
      String(fila[COL_SOLICITUD.origen - 1]),
      fila[COL_SOLICITUD.whatsapp - 1] ? "WhatsApp " + sinApostrofe(fila[COL_SOLICITUD.whatsapp - 1]) : "",
    ].filter(Boolean);
    return fila[COL_SOLICITUD.cantidad - 1] + " × " + fila[COL_SOLICITUD.producto - 1] + " (" + extras.join("; ") + ")";
  });
  const titulo =
    nuevas.length === 1
      ? "Hay 1 solicitud nueva en Pokedeke Busca"
      : "Hay " + nuevas.length + " solicitudes nuevas en Pokedeke Busca";
  const cierre = "Si no te escribió por WhatsApp, podés escribirle al número que dejó. Igual queda como señal de qué anda buscando la gente.";
  avisar(
    titulo + " · " + CONFIG.nombreTienda,
    [titulo + ":", ""].concat(lineas).concat(["", cierre]),
    null,
    correoSencillo({
      etiqueta: "Pokedeke Busca",
      titulo,
      parrafos: lineas.concat([cierre]),
      botones: [botonDeCorreo("Abrir Solicitudes", libro().getUrl() + "#gid=" + pestana.getSheetId(), "#1437a8")],
      pie: "Este correo sale como mucho una vez por hora, solo si entró algo.",
    }),
  );
}

/* ---------- Qué busca la gente ---------- */

// Columnas de "Búsquedas", contando desde 1.
const COL_BUSQUEDA = { termino: 1, veces: 2, sinResultado: 3, resultados: 4, ultima: 5 };
const TITULOS_BUSQUEDA = ["Lo que buscaron", "Veces", "Veces sin resultados", "Productos que salieron la última vez", "Última vez"];
const AYUDA_BUSQUEDAS =
  "Lo que la gente escribe en el buscador y en el catálogo. Una fila por búsqueda, sin datos de quién buscó. Lo que tiene muchas veces sin resultados es lo que la gente quiere y no tenemos.";

/** "Charizárd  EX " y "charizard ex" son la misma búsqueda. */
function terminoDeBusqueda(valor) {
  return texto(valor, 80)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9#/&.' -]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
}

/**
 * La página avisa qué se buscó y cuántos productos salieron, una vez al día por
 * navegador y búsqueda.
 */
function anotarBusqueda(datos) {
  const termino = terminoDeBusqueda(datos.texto);
  if (termino.length < 3) return { ok: false };
  const resultados = Math.min(Math.max(Math.floor(Number(datos.resultados)) || 0, 0), 9999);
  const pestana = pestanaCon(HOJAS.busquedas, AYUDA_BUSQUEDAS, TITULOS_BUSQUEDA);
  const cuantos = Math.max(pestana.getLastRow() - PRIMERA_FILA + 1, 0);
  const terminos = cuantos ? pestana.getRange(PRIMERA_FILA, COL_BUSQUEDA.termino, cuantos, 1).getValues() : [];
  const indice = terminos.findIndex(([valor]) => String(valor) === termino);
  const ahora = new Date();
  if (indice === -1) {
    if (cuantos >= CONFIG.maxTerminos) return { ok: false };
    pestana.appendRow([comoTexto(termino), 1, resultados === 0 ? 1 : 0, resultados, ahora]);
    return { ok: true };
  }
  const fila = PRIMERA_FILA + indice;
  const cuenta = pestana.getRange(fila, COL_BUSQUEDA.veces, 1, 2).getValues()[0];
  pestana
    .getRange(fila, COL_BUSQUEDA.veces, 1, 4)
    .setValues([[(Number(cuenta[0]) || 0) + 1, (Number(cuenta[1]) || 0) + (resultados === 0 ? 1 : 0), resultados, ahora]]);
  return { ok: true };
}

/* ---------- Demanda: qué quiere la gente ---------- */

const TITULOS_DEMANDA = ["Prioridad", "Qué", "Estado", "Stock", "Vendidas", "Vistas", "Al carrito", "WhatsApp", "Avisame", "Búsquedas sin resultado", "Solicitudes (Busca)", "Última señal", "Sugerencia", "Enlace"];
const AYUDA_DEMANDA =
  "Se llena sola cada hora con lo que pasa en la página. Es una pista para decidir qué revisar y qué publicar, no una orden: con pocos datos puede equivocarse. Una vista o una búsqueda no es una venta: lo vendido de verdad está en la columna Vendidas. No escribás aquí: se borra y se vuelve a llenar.";
// Puntos: una vista vale 1; agregarlo al carrito, 3; preguntar por WhatsApp, 4; pedir aviso o
// pedirlo en Busca, 5; buscarlo sin encontrarlo, 1.
const PUNTOS_ALTA = 10;
const PUNTOS_MEDIA = 4;
const SOLICITUDES_CERRADAS = ["Conseguida", "No disponible", "Cerrada", "No se consiguió"];

function prioridadDe(puntos) {
  return puntos >= PUNTOS_ALTA ? "Alta" : puntos >= PUNTOS_MEDIA ? "Media" : "Baja";
}

function esFecha(valor) {
  return Object.prototype.toString.call(valor) === "[object Date]";
}

function masReciente(actual, otra) {
  if (!esFecha(otra)) return actual;
  return !actual || otra.getTime() > actual.getTime() ? otra : actual;
}

/**
 * Corre sola cada hora: junta en la pestaña Demanda lo que la gente mira, agrega
 * al carrito, pregunta, espera, busca sin encontrar y pide en Busca, con el stock
 * de este momento y una sugerencia. Solo sugiere: comprar o no lo decide la tienda.
 */
function actualizarDemanda() {
  const productos = productosPorSlug();
  const reservado = apartados(filasDePedidos());
  const senales = {};
  const de = (slug) => (senales[slug] = senales[slug] || { vistas: 0, carrito: 0, whatsapp: 0, avisos: 0, solicitudes: 0, ultima: null });

  const vistos = hoja(HOJAS.masVistos);
  if (vistos && vistos.getLastRow() >= PRIMERA_FILA) {
    const columnas = Math.min(vistos.getMaxColumns(), COL_VISTO.whatsapp);
    vistos
      .getRange(PRIMERA_FILA, 1, vistos.getLastRow() - PRIMERA_FILA + 1, columnas)
      .getValues()
      .forEach((fila) => {
        const slug = String(fila[COL_VISTO.slug - 1]);
        if (!slug) return;
        const senal = de(slug);
        senal.vistas += Number(fila[COL_VISTO.vistas - 1]) || 0;
        senal.carrito += Number(fila[COL_VISTO.carrito - 1]) || 0;
        senal.whatsapp += Number(fila[COL_VISTO.whatsapp - 1]) || 0;
        senal.ultima = masReciente(senal.ultima, fila[COL_VISTO.ultima - 1]);
      });
  }
  const avisos = hoja(HOJAS.avisos);
  if (avisos) {
    filasDeAvisos(avisos).forEach(({ valores }) => {
      const slug = String(valores[COL_AVISO.slug - 1]);
      if (!slug || valores[COL_AVISO.estado - 1] !== ESPERANDO) return;
      const senal = de(slug);
      senal.avisos += 1;
      senal.ultima = masReciente(senal.ultima, valores[COL_AVISO.fecha - 1]);
    });
  }

  // Las solicitudes abiertas: las que salieron de la ficha de un producto cuentan para ese producto.
  const sueltas = [];
  const solicitudes = hoja(HOJAS.solicitudes);
  if (solicitudes && solicitudes.getLastRow() >= PRIMERA_FILA) {
    const columnas = Math.min(solicitudes.getMaxColumns(), COL_SOLICITUD.slug);
    solicitudes
      .getRange(PRIMERA_FILA, 1, solicitudes.getLastRow() - PRIMERA_FILA + 1, columnas)
      .getValues()
      .forEach((fila) => {
        if (SOLICITUDES_CERRADAS.includes(String(fila[COL_SOLICITUD.estado - 1]))) return;
        const slug = String(fila[COL_SOLICITUD.slug - 1] || "");
        if (!slug || !productos[slug]) {
          sueltas.push(fila);
          return;
        }
        const senal = de(slug);
        senal.solicitudes += 1;
        senal.ultima = masReciente(senal.ultima, fila[COL_SOLICITUD.fecha - 1]);
      });
  }

  const filas = [];
  const stockDe = (slug) => Math.max(productos[slug].stock - (reservado[slug] || 0), 0);
  Object.keys(senales).forEach((slug) => {
    // Lo que ya no está publicado no se sugiere.
    if (!productos[slug]) return;
    const senal = senales[slug];
    const puntos = senal.vistas + 3 * senal.carrito + 4 * senal.whatsapp + 5 * senal.avisos + 5 * senal.solicitudes;
    if (puntos === 0) return;
    const stock = stockDe(slug);
    const estado = stock > 0 ? ESTADOS.disponible : productos[slug].estado === ESTADOS.disponible ? ESTADOS.agotado : productos[slug].estado;
    const sugerencia =
      estado === ESTADOS.porConsultar
        ? "Es por consultar y hay interés: revisar si se puede conseguir."
        : estado === ESTADOS.enCamino
          ? "Viene en camino y ya hay interés: avisar cuando llegue."
          : estado === ESTADOS.agotado
            ? "Se agotó y lo siguen buscando: revisar si conviene reponerlo."
            : puntos >= PUNTOS_ALTA
              ? "Hay interés y hay stock: darle prioridad en el contenido."
              : "Tiene interés: buen candidato para una publicación.";
    filas.push({
      puntos,
      celdas: [prioridadDe(puntos), comoTexto(productos[slug].nombre), estado, stock, productos[slug].vendidas, senal.vistas, senal.carrito, senal.whatsapp, senal.avisos, "", senal.solicitudes || "", senal.ultima || "", sugerencia, sitio() + "producto/" + slug],
    });
  });

  // Lo que no está en la página: búsquedas que hoy siguen sin dar nada y solicitudes abiertas.
  const fuera = {};
  const deFuera = (termino, nombre) => (fuera[termino] = fuera[termino] || { nombre, sin: 0, solicitudes: 0, ultima: null });
  const busquedas = hoja(HOJAS.busquedas);
  if (busquedas && busquedas.getLastRow() >= PRIMERA_FILA) {
    busquedas
      .getRange(PRIMERA_FILA, 1, busquedas.getLastRow() - PRIMERA_FILA + 1, 5)
      .getValues()
      .forEach((fila) => {
        const termino = String(fila[COL_BUSQUEDA.termino - 1]);
        const sin = Number(fila[COL_BUSQUEDA.sinResultado - 1]) || 0;
        if (!termino || sin === 0 || Number(fila[COL_BUSQUEDA.resultados - 1]) > 0) return;
        const senal = deFuera(termino, termino);
        senal.sin += sin;
        senal.ultima = masReciente(senal.ultima, fila[COL_BUSQUEDA.ultima - 1]);
      });
  }
  sueltas.forEach((fila) => {
    const producto = String(fila[COL_SOLICITUD.producto - 1]);
    const termino = terminoDeBusqueda(producto);
    if (!termino) return;
    const senal = deFuera(termino, producto);
    senal.nombre = producto;
    senal.solicitudes += 1;
    senal.ultima = masReciente(senal.ultima, fila[COL_SOLICITUD.fecha - 1]);
  });
  Object.keys(fuera).forEach((termino) => {
    const senal = fuera[termino];
    const puntos = senal.sin + 5 * senal.solicitudes;
    filas.push({
      puntos,
      celdas: [prioridadDe(puntos), comoTexto(senal.nombre), "No está en la página", "", "", "", "", "", "", senal.sin || "", senal.solicitudes || "", senal.ultima || "",
        senal.solicitudes ? "Lo pidieron en Busca: revisar si se puede conseguir." : "Lo buscan y no está: revisar si se puede conseguir.", ""],
    });
  });
  filas.sort((a, b) => b.puntos - a.puntos);

  // Lo que tiene stock y nadie ha mirado: lo de más valor primero.
  const quietos = Object.keys(productos)
    .filter((slug) => !senales[slug] && stockDe(slug) >= 3)
    .sort((a, b) => productos[b].precio * stockDe(b) - productos[a].precio * stockDe(a))
    .slice(0, 10)
    .map((slug) => ({
      puntos: 0,
      celdas: ["Sin movimiento", comoTexto(productos[slug].nombre), ESTADOS.disponible, stockDe(slug), productos[slug].vendidas, 0, 0, 0, 0, "", "", "", "Tiene stock y nadie lo ha mirado: darle visibilidad con contenido.", sitio() + "producto/" + slug],
    }));

  const todas = filas.concat(quietos).map((fila) => fila.celdas);
  const pestana = pestanaCon(HOJAS.demanda, AYUDA_DEMANDA, TITULOS_DEMANDA);
  // Los títulos se reescriben: la pestaña pudo nacer con una versión vieja de las columnas.
  pestana.getRange(2, 1).setValue(AYUDA_DEMANDA);
  pestana.getRange(PRIMERA_FILA - 1, 1, 1, TITULOS_DEMANDA.length).setValues([TITULOS_DEMANDA]);
  const viejas = pestana.getLastRow() - PRIMERA_FILA + 1;
  if (viejas > 0) pestana.getRange(PRIMERA_FILA, 1, viejas, TITULOS_DEMANDA.length).clearContent();
  if (todas.length > 0) pestana.getRange(PRIMERA_FILA, 1, todas.length, TITULOS_DEMANDA.length).setValues(todas);
  const ahora = Utilities.formatDate(new Date(), libro().getSpreadsheetTimeZone(), "dd/MM/yyyy HH:mm");
  pestana.getRange(3, 1).setValue("Actualizado: " + ahora + ". Con señales: " + filas.length + ".");
  return todas.length;
}

/* ---------- Pedidos especiales: pago anticipado para importar algo puntual ---------- */

// Columnas de "Pedidos especiales", contando desde 1. Una fila por pedido especial; lo
// demás del pedido (dirección, correo, productos) sigue en Pedidos web.
const COL_ESPECIAL = { pedido: 1, fecha: 2, producto: 3, cliente: 4, whatsapp: 5, precio: 6, pagado: 7, fechaPago: 8, entrega: 9, proveedor: 10, adquisicion: 11, seguimiento: 12, devolucion: 13, notas: 14 };
const TITULOS_ESPECIAL = ["Pedido", "Fecha del pedido", "Producto y versión", "Cliente", "WhatsApp", "Precio acordado (₡)", "Monto pagado (₡)", "Fecha de pago", "Entrega máxima", "Proveedor", "Adquisición", "Seguimiento", "Devolución", "Notas"];
const AYUDA_ESPECIAL =
  "Pedidos con pago anticipado del 100%. La plata es del cliente hasta entregarlo: pasa a Ventas recién cuando el pedido se marca Entregado en Pedidos web. Llená Proveedor, Adquisición y Seguimiento. Si no se consigue, poné Adquisición en No se consiguió o Cancelado: la devolución queda pendiente. Marcá Devolución en Devuelto solo cuando el banco o PayPal confirme.";
const ADQUISICION = ["Esperando pago", "Por comprar al proveedor", "Comprado al proveedor", "En tránsito", "Recibido en el mezzanine", "Entregado", "No se consiguió", "Cancelado"];
const SIN_ADQUISICION = ["No se consiguió", "Cancelado"];
const DEVOLUCION_PENDIENTE = "Pendiente de devolver";
const DEVUELTO = "Devuelto (confirmado)";

function pestanaEspeciales() {
  return pestanaCon(HOJAS.especiales, AYUDA_ESPECIAL, TITULOS_ESPECIAL);
}

/** Al crearse el pedido especial: una fila con lo acordado. */
function anotarPedidoEspecial(fila, linea) {
  pestanaEspeciales().appendRow([
    fila[COL.numero - 1],
    fila[COL.fecha - 1],
    comoTexto(linea.nombre),
    fila[COL.cliente - 1],
    fila[COL.whatsapp - 1],
    linea.precio * linea.cantidad,
    "",
    "",
    linea.llega ? new Date(linea.llega + "T12:00:00") : "",
    "",
    "Esperando pago",
    "",
    "",
    linea.cantidad > 1 ? linea.cantidad + " unidades" : "",
  ]);
}

function filaDeEspecial(numero) {
  const pestana = hoja(HOJAS.especiales);
  if (!pestana || pestana.getLastRow() < PRIMERA_FILA) return 0;
  const pedidos = pestana.getRange(PRIMERA_FILA, 1, pestana.getLastRow() - PRIMERA_FILA + 1, 1).getValues();
  const indice = pedidos.findIndex(([valor]) => String(valor) === String(numero));
  return indice === -1 ? 0 : PRIMERA_FILA + indice;
}

function marcarEspecial(numero, { adquisicion, devolucion }) {
  const numeroFila = filaDeEspecial(numero);
  if (!numeroFila) return;
  const pestana = hoja(HOJAS.especiales);
  if (adquisicion) pestana.getRange(numeroFila, COL_ESPECIAL.adquisicion).setValue(adquisicion);
  if (devolucion) pestana.getRange(numeroFila, COL_ESPECIAL.devolucion).setValue(devolucion);
}

function marcarPagoEspecial(numero, monto) {
  const numeroFila = filaDeEspecial(numero);
  if (!numeroFila) return;
  hoja(HOJAS.especiales).getRange(numeroFila, COL_ESPECIAL.pagado, 1, 2).setValues([[Number(monto) || 0, new Date()]]);
  marcarEspecial(numero, { adquisicion: "Por comprar al proveedor" });
}

/**
 * Si no se consigue o se cancela, la devolución queda pendiente y a la tienda le
 * llega cómo devolver. Al marcar Devuelto (cuando el banco o PayPal ya lo
 * confirmó), se le avisa al cliente. Nunca se da por devuelto solo.
 */
function alEditarEspecial(numeroFila, columna, valor) {
  const pestana = hoja(HOJAS.especiales);
  const fila = pestana.getRange(numeroFila, 1, 1, TITULOS_ESPECIAL.length).getValues()[0];
  const numero = fila[COL_ESPECIAL.pedido - 1];
  const pagado = Number(fila[COL_ESPECIAL.pagado - 1]) || 0;
  const hallado = buscarFilaDePedido(numero);
  if (columna === COL_ESPECIAL.adquisicion && SIN_ADQUISICION.includes(valor)) {
    if (!pagado) return numero + ": no hay pago registrado, no hay nada que devolver.";
    if (fila[COL_ESPECIAL.devolucion - 1]) return "";
    pestana.getRange(numeroFila, COL_ESPECIAL.devolucion).setValue(DEVOLUCION_PENDIENTE);
    const comprobante = hallado ? String(hallado.fila[COL.comprobante - 1]) : "";
    const porPaypal = comprobante.indexOf("PayPal") === 0;
    avisar("Devolver " + colones(pagado) + " del pedido especial " + numero, [
      "El pedido especial " + numero + " (" + sinApostrofe(fila[COL_ESPECIAL.producto - 1]) + ") quedó como " + valor + ".",
      "Hay que devolverle al cliente el 100% de lo que pagó: " + colones(pagado) + ", sin rebajos.",
      porPaypal
        ? "Pagó con PayPal (" + comprobante + "): hacé el reembolso completo desde tu cuenta de PayPal."
        : "Pagó por SINPE: devolvé por SINPE Móvil al número desde el que pagó (WhatsApp registrado: " + fila[COL_ESPECIAL.whatsapp - 1] + ").",
      "Cuando el banco o PayPal confirme la devolución, cambiá Devolución a «" + DEVUELTO + "» en la pestaña Pedidos especiales. Ahí le avisamos al cliente.",
    ]);
    return "Devolución pendiente: te mandamos un correo con cómo hacerla.";
  }
  if (columna === COL_ESPECIAL.devolucion && valor === DEVUELTO) {
    if (!hallado) return "";
    pestana.getRange(numeroFila, COL_ESPECIAL.notas).setValue(comoTexto("Devolución confirmada el " + fechaLegible(new Date()) + ". " + sinApostrofe(fila[COL_ESPECIAL.notas - 1])));
    hoja(HOJAS.pedidos).getRange(hallado.numeroFila, COL.notas).setValue("Pedido especial devuelto: " + colones(pagado) + " el " + fechaLegible(new Date()) + ".");
    const correo = String(hallado.fila[COL.correo - 1]).replace(/^'/, "");
    if (!esCorreo(correo)) return "Devolución anotada. El pedido no tiene correo: avisale por WhatsApp.";
    const primerNombre = String(hallado.fila[COL.cliente - 1]).replace(/^'/, "").split(" ")[0];
    const parrafos = [
      "Hola " + primerNombre + ". Te devolvimos " + colones(pagado) + " del pedido especial " + numero + ", por el mismo medio con que pagaste.",
      "Sentimos no haber podido traerlo. Si querés, te avisamos si vuelve a aparecer.",
    ];
    mandarAlCliente({
      to: correo,
      subject: "Te devolvimos tu pago del pedido " + numero + " · " + CONFIG.nombreTienda,
      body: parrafos.join("\n\n"),
      htmlBody: correoSencillo({ etiqueta: "Devolución", titulo: "Te devolvimos tu pago", parrafos, botones: botonesDelCliente(numero), pie: "Si no ves el dinero en unos días, respondé este correo." }),
    });
    return "Devolución anotada y le avisamos al cliente.";
  }
  return "";
}

/** Para Sistema: lo que se le debe a clientes de pedidos especiales y lo que hay que atender. */
function resumenDeEspeciales() {
  const pestana = hoja(HOJAS.especiales);
  const resumen = { retenido: 0, porComprar: 0, devolver: 0, devolverMonto: 0, alertas: [] };
  if (!pestana || pestana.getLastRow() < PRIMERA_FILA) return resumen;
  pestana
    .getRange(PRIMERA_FILA, 1, pestana.getLastRow() - PRIMERA_FILA + 1, TITULOS_ESPECIAL.length)
    .getValues()
    .forEach((fila) => {
      const pagado = Number(fila[COL_ESPECIAL.pagado - 1]) || 0;
      const adquisicion = String(fila[COL_ESPECIAL.adquisicion - 1]);
      const devolucion = String(fila[COL_ESPECIAL.devolucion - 1]);
      if (!pagado || adquisicion === "Entregado" || devolucion === DEVUELTO) return;
      resumen.retenido += pagado;
      if (adquisicion === "Por comprar al proveedor") resumen.porComprar += 1;
      if (devolucion === DEVOLUCION_PENDIENTE) {
        resumen.devolver += 1;
        resumen.devolverMonto += pagado;
        resumen.alertas.push("Pedido especial " + fila[COL_ESPECIAL.pedido - 1] + ": falta devolver " + colones(pagado) + ".");
      }
      const entrega = fila[COL_ESPECIAL.entrega - 1];
      if (esFecha(entrega) && entrega.getTime() < Date.now() && !SIN_ADQUISICION.includes(adquisicion)) {
        resumen.alertas.push("Pedido especial " + fila[COL_ESPECIAL.pedido - 1] + ": pasó la entrega máxima (" + fechaIso(entrega) + "). Ofrecé la devolución del 100%.");
      }
    });
  return resumen;
}

/* ---------- Contenido: lo que se va a publicar en redes ---------- */

// Columnas de "Contenido", contando desde 1. Es también el calendario: se ordena por Fecha.
const COL_CONTENIDO = { fecha: 1, tipo: 2, que: 3, productos: 4, texto: 5, estado: 6, revision: 7, enlace: 8, notas: 9 };
const TITULOS_CONTENIDO = ["Para cuándo", "Tipo", "Qué se publica", "Productos y precio al crearlo", "Texto", "Estado", "Revisión de inventario", "Enlace de la publicación", "Notas"];
const AYUDA_CONTENIDO =
  "Lo que se va a publicar. Pegá aquí la fila que te da el Estudio y cambiá el Estado: Borrador, Revisión, Aprobado, Programado, Publicado. Cada hora (y al aprobar) se revisa que lo anunciado siga disponible y al mismo precio; si no, pasa a Error y no se debe publicar.";
const ESTADOS_CONTENIDO = ["Borrador", "Revisión", "Aprobado", "Programado", "Publicado", "Error"];
const CONTENIDO_A_REVISAR = ["Revisión", "Aprobado", "Programado"];

/** "etb-x=35600; carta-y=1500" → [{ slug, precio }]. */
function productosDeContenido(celda) {
  return String(celda || "")
    .split(/[;\n]+/)
    .map((parte) => parte.trim().match(/^([a-z0-9-]+)\s*=\s*(\d+)$/))
    .filter(Boolean)
    .map((partes) => ({ slug: partes[1], precio: Number(partes[2]) }));
}

/** Lo que cambió desde que se hizo la publicación. Vacío si todo sigue igual. */
function problemasDeContenido(lista, productos, reservado) {
  const problemas = [];
  lista.forEach(({ slug, precio }) => {
    const producto = productos[slug];
    if (!producto) return problemas.push(slug + " ya no está en la página");
    const libres = producto.stock - (reservado[slug] || 0);
    if (producto.estado !== ESTADOS.disponible || libres <= 0) {
      problemas.push(producto.nombre + " ya no está disponible (" + (producto.estado === ESTADOS.disponible ? "agotado" : producto.estado.toLowerCase()) + ")");
    } else if (producto.precio !== precio) {
      problemas.push(producto.nombre + " cambió de precio: " + colones(precio) + " → " + colones(producto.precio));
    }
  });
  return problemas;
}

/**
 * Revisa lo que está en Revisión, Aprobado o Programado. Si algo anunciado se
 * agotó o cambió de precio, lo anota; lo Aprobado o Programado pasa a Error para
 * que nadie publique disponibilidad falsa. Con `soloFila`, revisa solo esa fila.
 */
function revisarContenido(soloFila) {
  const pestana = hoja(HOJAS.contenido);
  if (!pestana || pestana.getLastRow() < PRIMERA_FILA) return 0;
  const productos = productosPorSlug();
  const reservado = apartados(filasDePedidos());
  const desde = soloFila || PRIMERA_FILA;
  const cuantas = soloFila ? 1 : pestana.getLastRow() - PRIMERA_FILA + 1;
  const filas = pestana.getRange(desde, 1, cuantas, TITULOS_CONTENIDO.length).getValues();
  const ahora = fechaYHora(Date.now());
  let errores = 0;
  filas.forEach((fila, indice) => {
    const estado = String(fila[COL_CONTENIDO.estado - 1]).trim();
    if (!CONTENIDO_A_REVISAR.includes(estado)) return;
    const lista = productosDeContenido(fila[COL_CONTENIDO.productos - 1]);
    if (lista.length === 0) return;
    const problemas = problemasDeContenido(lista, productos, reservado);
    const numero = desde + indice;
    if (problemas.length === 0) {
      pestana.getRange(numero, COL_CONTENIDO.revision).setValue("Todo sigue igual · " + ahora);
      return;
    }
    errores += 1;
    const nota = comoTexto(problemas.join(". ") + ". Revisado " + ahora + (estado === "Revisión" ? "" : ". Estaba " + estado + "."));
    pestana.getRange(numero, COL_CONTENIDO.revision).setValue(nota);
    if (estado !== "Revisión") pestana.getRange(numero, COL_CONTENIDO.estado).setValue("Error");
  });
  return errores;
}

/* ---------- Sistema: cómo está el inventario y la sincronización ---------- */

const TITULOS_SISTEMA = ["Qué", "Valor", "Detalle"];
const AYUDA_SISTEMA =
  "Se llena sola cada hora y cada vez que cambia el inventario. De aquí saca sus números la pestaña Inicio. No escribás aquí: se borra y se vuelve a llenar.";
const CLAVE_FECHA_PUBLICADO = "catalogo-publicado-fecha";
const CLAVE_FECHA_RESPALDO = "respaldo-fecha";

function fechaYHora(valor) {
  if (!valor) return "";
  return Utilities.formatDate(new Date(Number(valor) || valor), libro().getSpreadsheetTimeZone(), "dd/MM/yyyy HH:mm");
}

/** Lo que dice la página armada de sí misma: cuándo se armó y con cuántos productos. */
function paginaArmada() {
  const memoria = CacheService.getScriptCache();
  const guardado = memoria.get("pagina-armada");
  if (guardado) return JSON.parse(guardado);
  try {
    const respuesta = UrlFetchApp.fetch(sitio() + "sincronizado.json", { muteHttpExceptions: true });
    if (respuesta.getResponseCode() !== 200) return null;
    const datos = JSON.parse(respuesta.getContentText());
    if (!datos || !datos.fecha) return null;
    // Se guarda 5 minutos: editar la hoja varias veces seguidas no vuelve a preguntar.
    memoria.put("pagina-armada", JSON.stringify({ fecha: datos.fecha, productos: datos.productos }), 300);
    return datos;
  } catch (error) {
    console.error(error);
    return null;
  }
}

/**
 * Cuenta el inventario por estado, anota cuándo se armó la página por última vez
 * y junta las alertas. Solo usa lo que ya está en la hoja y en la página.
 */
function actualizarSistema() {
  const productos = Object.values(productosPorSlug());
  const reservado = apartados(filasDePedidos());
  const cuenta = { [ESTADOS.disponible]: 0, [ESTADOS.enCamino]: 0, [ESTADOS.porConsultar]: 0, [ESTADOS.agotado]: 0, [ESTADOS.pedidoEspecial]: 0 };
  let unidades = 0;
  const alertas = [];
  productos.forEach((producto) => {
    cuenta[producto.estado] += 1;
    if (producto.estado === ESTADOS.disponible) {
      unidades += Math.max(producto.stock - (reservado[producto.slug] || 0), 0);
      if (!producto.precio) alertas.push(producto.nombre + " tiene unidades pero no tiene precio: no sale en la página.");
    }
  });

  let sinPublicar = 0;
  const validos = Object.values(ESTADOS).map(sinTildes);
  filasDeCatalogo().forEach((fila, indice) => {
    if (!esPokemon(fila.Juego)) return;
    if (estadoDelLote(fila) === ESTADOS.noPublicado) sinPublicar += 1;
    const escrito = sinTildes(fila[COLUMNA_ESTADO]);
    if (escrito && !validos.includes(escrito)) {
      alertas.push("Fila " + (indice + PRIMERA_FILA) + " de Catálogo web: el estado \"" + fila[COLUMNA_ESTADO] + "\" no se entiende y no se vende. Usá el menú de la celda.");
    }
    ["En stock", "Precio sugerido (₡)", "Precio de venta (₡)"].forEach((columna) => {
      if (String(fila[columna]).charAt(0) === "#") {
        alertas.push("Fila " + (indice + PRIMERA_FILA) + " de Catálogo web: la columna " + columna + " tiene un error de fórmula (" + fila[columna] + ").");
      }
    });
  });

  const contenido = hoja(HOJAS.contenido);
  if (contenido && contenido.getLastRow() >= PRIMERA_FILA) {
    contenido
      .getRange(PRIMERA_FILA, 1, contenido.getLastRow() - PRIMERA_FILA + 1, TITULOS_CONTENIDO.length)
      .getValues()
      .forEach((fila, indice) => {
        if (String(fila[COL_CONTENIDO.estado - 1]).trim() !== "Error") return;
        alertas.push("Contenido, fila " + (indice + PRIMERA_FILA) + " (" + fila[COL_CONTENIDO.que - 1] + "): " + fila[COL_CONTENIDO.revision - 1]);
      });
  }

  const propiedades = PropertiesService.getScriptProperties();
  const pagina = paginaArmada();
  const conPrecio = productos.filter((producto) => producto.precio > 0).length;
  if (!pagina) {
    alertas.push("No se pudo leer cuándo se armó la página por última vez.");
  } else if (Number(pagina.productos) !== conPrecio) {
    alertas.push("La página muestra " + pagina.productos + " productos y la hoja tiene " + conPrecio + ": falta que se vuelva a armar.");
  }

  const especiales = resumenDeEspeciales();
  especiales.alertas.forEach((alerta) => alertas.push(alerta));

  const filas = [
    ["Productos disponibles", cuenta[ESTADOS.disponible], unidades + " unidades en el mezzanine"],
    ["Productos en camino", cuenta[ESTADOS.enCamino], "Comprados, todavía no llegan"],
    ["Productos por consultar", cuenta[ESTADOS.porConsultar], "No son nuestros: se consultan"],
    ["Productos agotados", cuenta[ESTADOS.agotado], ""],
    ["Filas sin publicar", sinPublicar, ""],
    ["Pedido especial a la venta", cuenta[ESTADOS.pedidoEspecial] || 0, especialesActivos() ? "Pago anticipado encendido" : "Pago anticipado apagado"],
    ["Anticipos de clientes (no es ganancia)", especiales.retenido, "Pedidos especiales pagados y sin entregar"],
    ["Pedidos especiales por comprar", especiales.porComprar, ""],
    ["Devoluciones pendientes", especiales.devolver, especiales.devolverMonto ? colones(especiales.devolverMonto) + " por devolver" : ""],
    ["Inventario revisado", fechaYHora(Date.now()), ""],
    ["La página se armó", pagina ? fechaYHora(pagina.fecha) : "Sin dato", pagina ? pagina.productos + " productos en la página" : ""],
    ["Publicación pedida a GitHub", fechaYHora(propiedades.getProperty(CLAVE_FECHA_PUBLICADO)) || "Sin dato", ""],
    ["Último respaldo", fechaYHora(propiedades.getProperty(CLAVE_FECHA_RESPALDO)) || "Sin dato", ""],
    ["Versión del servidor", VERSION, esPrueba() ? "Hoja de prueba" : ""],
    ["Alertas", alertas.length, alertas.length ? "" : "Todo en orden"],
  ].concat(alertas.slice(0, 30).map((alerta) => ["Alerta", comoTexto(alerta), ""]));

  const pestana = pestanaCon(HOJAS.sistema, AYUDA_SISTEMA, TITULOS_SISTEMA);
  const viejas = pestana.getLastRow() - PRIMERA_FILA + 1;
  if (viejas > 0) pestana.getRange(PRIMERA_FILA, 1, viejas, TITULOS_SISTEMA.length).clearContent();
  pestana.getRange(PRIMERA_FILA, 1, filas.length, TITULOS_SISTEMA.length).setValues(filas);
  return alertas.length;
}

/* ---------- ¿Cómo te fue? ---------- */

const PREFIJO_OPINION = "opinion:";

/** Al marcar Entregado: se guarda cuándo, y tareasCadaHora() escribe días después. */
function programarOpinion(numero) {
  PropertiesService.getScriptProperties().setProperty(PREFIJO_OPINION + numero, String(Date.now()));
}

function pedirOpiniones() {
  const hora = Number(Utilities.formatDate(new Date(), libro().getSpreadsheetTimeZone(), "H"));
  if (hora < CONFIG.horasParaEscribir[0] || hora >= CONFIG.horasParaEscribir[1]) return;
  const propiedades = PropertiesService.getScriptProperties();
  const limite = Date.now() - CONFIG.diasParaOpinion * 24 * 3600 * 1000;
  const pendientes = Object.entries(propiedades.getProperties()).filter(
    ([clave, cuando]) => clave.indexOf(PREFIJO_OPINION) === 0 && Number(cuando) <= limite,
  );
  if (pendientes.length === 0) return;

  const pedidos = leerPedidos();
  pendientes.slice(0, CONFIG.maxCorreosPorRevision).forEach(([clave, cuando]) => {
    const numero = clave.slice(PREFIJO_OPINION.length);
    const hallado = pedidos.find(({ fila }) => fila[COL.numero - 1] === numero);
    // Si el Estado cambió (por ejemplo, a Cancelado), no se escribe.
    const entregado = Boolean(hallado) && hallado.fila[COL.estado - 1] === ENTREGADO;
    const salio = entregado && pedirOpinion(hallado.fila);
    // Tiene correo pero no salió (el script corrió con otra cuenta o Google no dejó):
    // se intenta en la próxima hora. Después de una semana se deja.
    const reintentar =
      entregado && !salio && esCorreo(String(hallado.fila[COL.correo - 1])) &&
      Date.now() - Number(cuando) < (CONFIG.diasParaOpinion + 7) * 24 * 3600 * 1000;
    if (!reintentar) propiedades.deleteProperty(clave);
  });
}

function pedirOpinion(fila) {
  const correo = String(fila[COL.correo - 1]);
  if (!esCorreo(correo)) return false;
  const numero = fila[COL.numero - 1];
  const primerNombre = String(fila[COL.cliente - 1]).split(" ")[0];
  const enlace =
    sitio() + "comentarios?pedido=" + encodeURIComponent(numero) +
    "&clave=" + encodeURIComponent(fila[COL.clave - 1]);
  const nombres = leerDetalle(fila).lineas.map((linea) => linea.nombre);
  const queLlevaste = nombres.length === 1 ? nombres[0] : nombres.length + " productos";
  const parrafos = [
    "Ya tenés tu pedido " + numero + " (" + queLlevaste + "). ¿Llegó bien? ¿Qué te pareció?",
    "Contanos en un minuto: nos ayuda a mejorar y a que más gente se anime a comprarnos.",
    "Si algo llegó mal, respondé este correo y lo arreglamos.",
  ];
  const pie = "Te escribimos una sola vez por este pedido.";
  return mandarAlCliente({
    to: correo,
    subject: "¿Cómo te fue con tu pedido " + numero + "? · " + CONFIG.nombreTienda,
    body: ["¡Hola " + primerNombre + "!", "", ...parrafos, "", "Dejá tu opinión aquí: " + enlace, "", pie].join("\n"),
    htmlBody: correoSencillo({
      etiqueta: "Tu opinión",
      titulo: "¿Cómo te fue, " + primerNombre + "?",
      parrafos,
      botones: [botonDeCorreo("Dejar mi opinión", enlace, "#c9201c")],
      pie,
    }),
  });
}

/** Corre sola cada hora, gracias a instalarAvisos(). */
function tareasCadaHora() {
  try {
    conCandado(() => revisarAvisos());
  } catch (error) {
    console.error(error);
  }
  try {
    avisarSolicitudesNuevas();
  } catch (error) {
    console.error(error);
  }
  try {
    actualizarDemanda();
  } catch (error) {
    console.error(error);
  }
  try {
    revisarContenido();
  } catch (error) {
    console.error(error);
  }
  try {
    actualizarSistema();
  } catch (error) {
    console.error(error);
  }
  pedirOpiniones();
}

/* ---------- Publicación y respaldo ---------- */

const CLAVE_PUBLICADO = "catalogo-publicado";

function huellaDe(contenido) {
  return Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, contenido, Utilities.Charset.UTF_8),
  );
}

/**
 * Corre sola cada 5 minutos, gracias a instalarAvisos(). Si el catálogo cambió
 * desde la última vez, le pide a GitHub rearmar la página: así lo nuevo sale en
 * minutos y no depende del reloj de GitHub. Ocupa la propiedad GITHUB_TOKEN (una
 * llave que solo puede correr la publicación de este repositorio); sin ella no
 * hace nada. Devuelve qué pasó, para verlo al correrla a mano.
 */
function publicarSiCambio() {
  const propiedades = PropertiesService.getScriptProperties();
  const llave = propiedades.getProperty("GITHUB_TOKEN");
  if (!llave) return "Falta la propiedad GITHUB_TOKEN: no se pidió nada.";
  const huella = huellaDe(catalogoEnCsv());
  if (propiedades.getProperty(CLAVE_PUBLICADO) === huella) return "El catálogo no ha cambiado.";
  const respuesta = UrlFetchApp.fetch(
    "https://api.github.com/repos/" + CONFIG.repositorio + "/actions/workflows/" + CONFIG.flujo + "/dispatches",
    {
      method: "post",
      contentType: "application/json",
      headers: {
        Authorization: "Bearer " + llave,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      payload: JSON.stringify({ ref: "main" }),
      muteHttpExceptions: true,
    },
  );
  const codigo = respuesta.getResponseCode();
  if (codigo !== 204) {
    console.error("GitHub respondió " + codigo + ": " + respuesta.getContentText().slice(0, 300));
    return "GitHub respondió " + codigo + ": revisá la llave GITHUB_TOKEN.";
  }
  propiedades.setProperty(CLAVE_PUBLICADO, huella);
  propiedades.setProperty(CLAVE_FECHA_PUBLICADO, String(Date.now()));
  return "Listo: se pidió rearmar la página. Tarda unos 3 minutos.";
}

/**
 * Corre sola cada Domingo, gracias a instalarAvisos(): deja en el Drive de la
 * tienda una copia completa de la hoja, "Respaldo Pokedeke 2026-11-15". Las
 * copias viejas se pueden borrar a mano.
 */
function respaldarHoja() {
  const fecha = Utilities.formatDate(new Date(), libro().getSpreadsheetTimeZone(), "yyyy-MM-dd");
  libro().copy("Respaldo " + CONFIG.nombreTienda + " " + fecha);
  PropertiesService.getScriptProperties().setProperty(CLAVE_FECHA_RESPALDO, String(Date.now()));
}

/* ---------- Pago con tarjeta por PayPal ---------- */

/** Las llaves viven en Propiedades del script: nunca en este archivo ni en la página. */
function llavesPaypal() {
  const propiedades = PropertiesService.getScriptProperties();
  const clientId = propiedades.getProperty("PAYPAL_CLIENT_ID") || "";
  const secreto = propiedades.getProperty("PAYPAL_SECRET") || "";
  const modo = propiedades.getProperty("PAYPAL_MODO") === "live" ? "live" : "sandbox";
  return { clientId, secreto, modo, listo: Boolean(clientId && secreto) };
}

/** Lo que la página necesita para mostrar el botón. El Client ID es público. */
function configPaypalPublica() {
  const llaves = llavesPaypal();
  if (!llaves.listo) return { ok: false };
  return { ok: true, clientId: llaves.clientId, modo: llaves.modo, colonesPorDolar: colonesPorDolar() };
}

const CLAVE_TIPO_CAMBIO = "tipo-cambio";
const PREFIJO_ORDEN_PAYPAL = "paypal-orden-";

/**
 * Colones por dólar para cobrar con tarjeta: el tipo de cambio de venta del Banco
 * Central, que publica Hacienda sin llave. Se pregunta como mucho cada 6 horas. Si
 * no responde, sigue el último que dio; si nunca ha respondido, CONFIG.colonesPorDolar.
 */
function colonesPorDolar() {
  const memoria = CacheService.getScriptCache();
  const guardado = Number(memoria.get(CLAVE_TIPO_CAMBIO));
  if (guardado > 0) return guardado;
  const propiedades = PropertiesService.getScriptProperties();
  let valor = 0;
  try {
    const respuesta = UrlFetchApp.fetch("https://api.hacienda.go.cr/indicadores/tc/dolar", { muteHttpExceptions: true });
    if (respuesta.getResponseCode() === 200) {
      const datos = JSON.parse(respuesta.getContentText() || "{}");
      valor = Math.round(Number(datos && datos.venta && datos.venta.valor) * 100) / 100;
    }
  } catch (error) {
    console.error(error);
  }
  // Un número raro (la respuesta cambió o vino vacía) nunca se usa para cobrar.
  if (valor >= 300 && valor <= 1000) {
    memoria.put(CLAVE_TIPO_CAMBIO, String(valor), 6 * 3600);
    propiedades.setProperty(CLAVE_TIPO_CAMBIO, String(valor));
    return valor;
  }
  const ultimo = Number(propiedades.getProperty(CLAVE_TIPO_CAMBIO));
  const respaldo = ultimo > 0 ? ultimo : CONFIG.colonesPorDolar;
  memoria.put(CLAVE_TIPO_CAMBIO, String(respaldo), 3600);
  return respaldo;
}

/** ₡120 000 a ₡448 son 267.86. Siempre con dos decimales, como lo pide PayPal. */
function montoEnDolares(colonesTotal) {
  return (Math.round((Number(colonesTotal) / colonesPorDolar()) * 100) / 100).toFixed(2);
}

function apiPaypal(metodo, ruta, cuerpo, idempotencia) {
  const llaves = llavesPaypal();
  const base = llaves.modo === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com";
  const memoria = CacheService.getScriptCache();
  const claveToken = "paypal-token-" + llaves.modo;
  let token = memoria.get(claveToken);
  if (!token) {
    const respuesta = UrlFetchApp.fetch(base + "/v1/oauth2/token", {
      method: "post",
      payload: { grant_type: "client_credentials" },
      headers: { Authorization: "Basic " + Utilities.base64Encode(llaves.clientId + ":" + llaves.secreto) },
      muteHttpExceptions: true,
    });
    const datos = JSON.parse(respuesta.getContentText() || "{}");
    if (!datos.access_token) throw new Error("PayPal no dio permiso: revisá PAYPAL_CLIENT_ID, PAYPAL_SECRET y PAYPAL_MODO.");
    token = datos.access_token;
    memoria.put(claveToken, token, Math.max(Math.min(Number(datos.expires_in) || 3600, 21600) - 300, 60));
  }
  const encabezados = { Authorization: "Bearer " + token };
  if (idempotencia) encabezados["PayPal-Request-Id"] = idempotencia;
  const respuesta = UrlFetchApp.fetch(base + ruta, {
    method: metodo,
    contentType: "application/json",
    payload: cuerpo ? JSON.stringify(cuerpo) : undefined,
    headers: encabezados,
    muteHttpExceptions: true,
  });
  return { estado: respuesta.getResponseCode(), datos: JSON.parse(respuesta.getContentText() || "{}") };
}

/** El pedido tiene que existir, ser de quien tiene la clave y estar pendiente con el monto ya fijo. */
function pedidoParaPagar(datos) {
  const hallado = buscarFilaDePedido(datos.numero);
  if (!hallado || hallado.fila[COL.clave - 1] !== texto(datos.clave, 60)) {
    return { error: "No hallamos ese pedido." };
  }
  if (envioAparte(hallado.fila)) {
    return { error: "Este pedido lleva un envío que se confirma por WhatsApp: pagalo por SINPE cuando te pasemos el total." };
  }
  return { hallado };
}

/** La página pide crear el cobro; el monto sale de la hoja, nunca del navegador. */
function crearPagoPaypal(datos) {
  if (!llavesPaypal().listo) return { ok: false, error: "El pago con tarjeta todavía no está activo." };
  const { hallado, error } = pedidoParaPagar(datos);
  if (error) return { ok: false, error };
  const fila = hallado.fila;
  if (fila[COL.estado - 1] !== PENDIENTE) return { ok: false, error: "Ese pedido ya no está pendiente de pago." };
  // Con un abono, cobrar el total con tarjeta cobraría de más.
  if (pagosDelPedido(fila).pagado > 0) return { ok: false, error: "Este pedido ya tiene un abono: el saldo se paga por SINPE Móvil." };
  const limite = Date.now() - CONFIG.horasApartado * 3600 * 1000;
  if (new Date(fila[COL.fecha - 1]).getTime() < limite) {
    return { ok: false, error: "El plazo para pagar este pedido ya venció. Hacé el pedido otra vez." };
  }
  const numero = fila[COL.numero - 1];
  const dolares = montoEnDolares(fila[COL.total - 1]);
  const respuesta = apiPaypal(
    "post",
    "/v2/checkout/orders",
    {
      intent: "CAPTURE",
      purchase_units: [
        {
          reference_id: numero,
          custom_id: numero,
          description: "Pedido " + numero + " · " + CONFIG.nombreTienda,
          amount: { currency_code: "USD", value: dolares },
        },
      ],
      application_context: {
        brand_name: CONFIG.nombreTienda,
        shipping_preference: "NO_SHIPPING",
        user_action: "PAY_NOW",
      },
    },
    "crear-" + numero + "-" + dolares,
  );
  if (respuesta.estado >= 300 || !respuesta.datos.id) {
    console.error(JSON.stringify(respuesta.datos));
    return { ok: false, error: "PayPal no respondió. Intentá otra vez o pagá por SINPE." };
  }
  // El tipo de cambio se mueve cada día: al cobrar se compara con lo que se pidió aquí.
  CacheService.getScriptCache().put(PREFIJO_ORDEN_PAYPAL + respuesta.datos.id, dolares, 6 * 3600);
  return { ok: true, id: respuesta.datos.id, dolares };
}

/**
 * La persona aprobó el pago en PayPal: aquí se cobra de verdad. Solo si PayPal
 * confirma el monto completo, el pedido pasa a Pagado y a Ventas, como si se
 * hubiera cambiado el Estado a mano.
 */
function capturarPagoPaypal(datos) {
  if (!llavesPaypal().listo) return { ok: false, error: "El pago con tarjeta todavía no está activo." };
  const { hallado, error } = pedidoParaPagar(datos);
  if (error) return { ok: false, error };
  const numeroFila = hallado.numeroFila;
  const fila = hallado.fila;
  const numero = fila[COL.numero - 1];
  // Si ya quedó pagado (por ejemplo, la página reintentó), no se cobra dos veces.
  if (String(fila[COL.comprobante - 1]).indexOf("PayPal") === 0 && fila[COL.estado - 1] !== PENDIENTE) {
    return { ok: true, numero };
  }
  const orden = texto(datos.orden, 40);
  if (!/^[A-Z0-9]{8,30}$/.test(orden)) return { ok: false, error: "Pago no válido." };

  const respuesta = apiPaypal("post", "/v2/checkout/orders/" + orden + "/capture", {}, "capturar-" + orden);
  const unidad = (respuesta.datos.purchase_units || [])[0] || {};
  const captura = ((unidad.payments || {}).captures || [])[0] || {};
  const esperado = CacheService.getScriptCache().get(PREFIJO_ORDEN_PAYPAL + orden) || montoEnDolares(fila[COL.total - 1]);
  const calza =
    respuesta.estado < 300 &&
    captura.status === "COMPLETED" &&
    captura.custom_id === numero &&
    captura.amount && captura.amount.currency_code === "USD" && captura.amount.value === esperado;
  if (!calza) {
    console.error(JSON.stringify(respuesta.datos));
    const pendiente = captura.status === "PENDING";
    avisar(
      (pendiente ? "Pago con PayPal en revisión: " : "Revisá un pago con PayPal: ") + numero,
      [
        "PayPal no confirmó el pago completo del pedido " + numero + ".",
        "Estado de PayPal: " + (captura.status || respuesta.datos.name || "sin respuesta"),
        "Monto esperado: $" + esperado + (captura.amount ? " · cobrado: " + captura.amount.currency_code + " " + captura.amount.value : ""),
        "Orden de PayPal: " + orden,
        "",
        "Revisalo en tu cuenta de PayPal antes de cambiar el Estado.",
      ],
    );
    return {
      ok: false,
      error: pendiente
        ? "PayPal está revisando tu pago. Te escribimos apenas se confirme."
        : "No se pudo completar el cobro. No se te cobró nada: probá otra vez o pagá por SINPE.",
    };
  }

  const desglose = captura.seller_receivable_breakdown || {};
  const comision = desglose.paypal_fee ? desglose.paypal_fee.value : "";
  const neto = desglose.net_amount ? desglose.net_amount.value : "";
  const pestana = hoja(HOJAS.pedidos);
  pestana.getRange(numeroFila, COL.comprobante).setValue(comoTexto("PayPal " + captura.id));
  pestana.getRange(numeroFila, COL.metodoPago).setValue("PayPal (tarjeta)");
  pestana
    .getRange(numeroFila, COL.notas)
    .setValue(
      comoTexto(
        "Pagado con PayPal: $" + esperado + (comision ? " · comisión $" + comision + " · te queda $" + neto : "") + " · orden " + orden,
      ),
    );
  pestana.getRange(numeroFila, COL.estado).setValue(PAGADO_PAYPAL);
  const resultado = pasarAVentas(numeroFila, PAGADO_PAYPAL);
  olvidarStock();
  if (!resultado.fila) {
    // La plata ya entró: el pedido queda pagado aunque falte pasarlo a Ventas.
    pestana.getRange(numeroFila, COL.estado).setValue(PAGADO_PAYPAL);
    pestana.getRange(numeroFila, COL.notas).setValue(comoTexto("Pagado con PayPal ($" + esperado + "), pero no pasó a Ventas: " + resultado.aviso));
  }
  try {
    const filaFinal = pestana.getRange(numeroFila, 1, 1, TOTAL_COLUMNAS).getValues()[0];
    confirmarPago(filaFinal);
    avisar(
      "Pago con tarjeta: " + numero + " · $" + esperado,
      [
        "Entró un pago con PayPal del pedido " + numero + ": $" + esperado + ".",
        comision ? "Comisión de PayPal: $" + comision + " · te queda $" + neto + "." : "",
        resultado.fila ? "Ya está en " + PAGADO_PAYPAL + " y pasó a Ventas. Al cliente le llegó el correo de gracias." : "OJO: quedó " + PAGADO_PAYPAL + " pero no pasó a Ventas: " + resultado.aviso,
        "",
        "Coordiná la entrega como siempre.",
      ],
    );
  } catch (error) {
    // La plata ya entró y quedó anotada: eso es lo que hay que responderle al cliente.
    console.error(error);
  }
  return { ok: true, numero };
}

/** Correr una vez desde el editor después de pegar las llaves: dice si PayPal responde. */
function probarPaypal() {
  const llaves = llavesPaypal();
  if (!llaves.listo) {
    console.log("Faltan las llaves: agregá PAYPAL_CLIENT_ID y PAYPAL_SECRET en Propiedades del script.");
    return;
  }
  CacheService.getScriptCache().remove("paypal-token-" + llaves.modo);
  const respuesta = apiPaypal("get", "/v1/identity/oauth2/userinfo?schema=paypalv1.1");
  console.log(
    respuesta.estado < 300
      ? "PayPal conectado en modo " + llaves.modo + "."
      : "PayPal respondió " + respuesta.estado + ": revisá las llaves y el modo.",
  );
}

function consultarPedido(parametros) {
  const hallado = buscarFilaDePedido(parametros.numero);
  const whatsapp = normalizarWhatsapp(parametros.whatsapp);
  if (!hallado || !whatsapp || normalizarWhatsapp(hallado.fila[COL.whatsapp - 1]) !== whatsapp) {
    return { ok: false, error: "No hallamos ese pedido." };
  }
  const fila = hallado.fila;
  return {
    ok: true,
    pedido: {
      numero: fila[COL.numero - 1],
      estado: fila[COL.estado - 1],
      total: Number(fila[COL.total - 1]),
      envio: fila[COL.envio - 1],
      guia: String(fila[COL.guia - 1] || ""),
      lineas: leerDetalle(fila).lineas.map(({ nombre, cantidad }) => ({ nombre, cantidad })),
      especial: entregaEspecial(leerDetalle(fila).lineas),
    },
  };
}

function escapar(valor) {
  return String(valor === null || valor === undefined ? "" : valor)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function botonDeCorreo(texto, enlace, fondo) {
  return (
    '<a href="' + escapar(enlace) + '" style="display:inline-block;margin:4px 8px 4px 0;' +
    "padding:12px 18px;border-radius:8px;background:" + fondo + ";color:#ffffff;" +
    'font-weight:bold;text-decoration:none;">' + escapar(texto) + "</a>"
  );
}

/** Hasta cuándo se puede pagar un pedido. */
function finDelApartado(fecha) {
  return fechaLegible(new Date(fecha).getTime() + CONFIG.horasApartado * 3600 * 1000);
}

function datosDePago(numero, fecha, comprobante) {
  return [
    ["SINPE Móvil", CONFIG.sinpe],
    ["En el detalle", numero],
    ["Comprobante que escribió el cliente", comprobante],
    ["Pagá antes del", finDelApartado(fecha)],
  ];
}

function fechaLegible(fecha) {
  return Utilities.formatDate(new Date(fecha), libro().getSpreadsheetTimeZone(), "dd/MM/yyyy h:mm a");
}

/** Con `aparte`, el envío se confirma por WhatsApp y no está en estos montos. */
function resumenDeMontos(subtotal, descuento, cupon, costoEnvio, total, aparte) {
  return [
    ["Subtotal", colones(subtotal)],
    ["Cupón " + (cupon || ""), descuento ? "−" + colones(descuento) : ""],
    ["Envío", aparte ? "Se confirma por WhatsApp" : costoEnvio ? colones(costoEnvio) : "Gratis"],
    ["Total", colones(total)],
  ];
}

function tituloDeCorreo(titulo) {
  return (
    '<h2 style="margin:22px 0 6px;padding-bottom:4px;border-bottom:2px solid #141414;font-size:15px;color:#c9201c;text-transform:uppercase;letter-spacing:.5px;">' +
    escapar(titulo) + "</h2>"
  );
}

/**
 * Los correos no aceptan hojas de estilo: todo va dentro de cada etiqueta.
 * Gmail en modo oscuro cambia los colores pero no las imágenes. Por eso el toldo
 * y los patrones son imágenes, las etiquetas llevan letra blanca sobre color
 * fuerte y ningún texto va directo sobre el amarillo.
 */
function correoConDiseno({ etiqueta, estado, colorEstado, saludo, numero, fecha, total, rotuloTotal, caja, tituloCliente, cliente, entrega, lineas, resumen, pasos, botones, pie }) {
  const filaDeDato = ([rotulo, valor]) =>
    valor
      ? '<tr><td style="width:96px;padding:5px 12px 5px 0;color:#444444;white-space:nowrap;vertical-align:top;">' +
        escapar(rotulo) + '</td><td style="padding:5px 0;font-weight:bold;">' + escapar(valor) + "</td></tr>"
      : "";
  const filaDeProducto = (linea) =>
    '<tr><td style="padding:9px 12px 9px 0;border-bottom:1px solid #e3d6ad;">' +
    '<div style="font-weight:bold;">' + escapar(linea.nombre) + "</div>" +
    '<div style="font-size:13px;color:#444444;">' + escapar(linea.cantidad) + " × " + escapar(colones(linea.precio)) +
    (linea.preventa ? " · Adelanto de preventa" : "") +
    (linea.especial ? " · De Estados Unidos, se entrega " + entregaEspecial([linea]) : "") +
    (linea.oferta ? " · Oferta " + escapar(linea.oferta) + ", antes " + escapar(colones(linea.precioNormal)) : "") +
    (linea.quedan === undefined ? "" : " · " + (linea.quedan > 0 ? "Quedan " + escapar(linea.quedan) : "Era la última")) +
    '</div></td><td style="padding:9px 0;border-bottom:1px solid #e3d6ad;text-align:right;white-space:nowrap;font-weight:bold;vertical-align:top;">' +
    escapar(colones(linea.precio * linea.cantidad)) + "</td></tr>";
  const filaDeResumen = ([rotulo, valor], indice, todas) => {
    if (!valor) return "";
    const ultima = indice === todas.length - 1;
    const estilo = ultima ? "padding:8px 0 0;font-size:18px;font-weight:900;" : "padding:3px 0;";
    return (
      '<tr><td style="' + estilo + '">' + escapar(rotulo) +
      '</td><td style="' + estilo + 'text-align:right;">' + escapar(valor) + "</td></tr>"
    );
  };
  const paso = (textoPaso, indice) =>
    '<tr><td style="padding:5px 10px 5px 0;vertical-align:top;"><span style="display:inline-block;width:24px;height:24px;line-height:24px;text-align:center;border-radius:6px;background:#1437a8;color:#ffffff;font-weight:bold;font-size:13px;">' +
    (indice + 1) + '</span></td><td style="padding:5px 0;">' + escapar(textoPaso) + "</td></tr>";

  const filaDeCaja = ([rotulo, valor]) =>
    valor ? escapar(rotulo) + ": <strong>" + escapar(valor) + "</strong>" : "";

  return marcoDeCorreo(
    '<span style="display:inline-block;padding:4px 10px;border-radius:6px;background:#1437a8;color:#ffffff;font-size:13px;font-weight:bold;">' + escapar(etiqueta) + "</span> " +
    '<span style="display:inline-block;padding:4px 10px;border-radius:6px;background:' + (colorEstado || "#c9201c") + ';color:#ffffff;font-size:13px;font-weight:bold;">' + escapar(estado || PENDIENTE) + "</span>" +
    '<h1 style="margin:12px 0 0;font-size:30px;color:#1437a8;">' + escapar(numero) + "</h1>" +
    '<p style="margin:2px 0 14px;font-size:13px;color:#444444;">' + escapar(fechaLegible(fecha)) + "</p>" +
    (saludo ? '<p style="margin:0 0 14px;font-size:16px;line-height:1.45;">' + escapar(saludo) + "</p>" : "") +
    '<p style="margin:0;color:#444444;">' + escapar(rotuloTotal) + "</p>" +
    '<p style="margin:2px 0 12px;font-size:36px;font-weight:900;">' + escapar(colones(total)) + "</p>" +
    '<div style="padding:12px;border:2px solid #141414;border-radius:8px;background:#ffffff;font-size:14px;line-height:1.5;">' +
    caja.map(filaDeCaja).filter(Boolean).join("<br>") + "</div>" +
    (cliente
      ? tituloDeCorreo(tituloCliente || "Cliente") +
        '<table style="width:100%;border-collapse:collapse;font-size:15px;">' + cliente.map(filaDeDato).join("") + "</table>"
      : "") +
    tituloDeCorreo("Entrega") +
    '<table style="width:100%;border-collapse:collapse;font-size:15px;">' + entrega.map(filaDeDato).join("") + "</table>" +
    tituloDeCorreo("Productos") +
    '<table style="width:100%;border-collapse:collapse;font-size:15px;">' + lineas.map(filaDeProducto).join("") + "</table>" +
    '<table style="width:100%;border-collapse:collapse;font-size:15px;margin-top:8px;">' + resumen.map(filaDeResumen).join("") + "</table>" +
    tituloDeCorreo("Qué sigue") +
    '<table style="width:100%;border-collapse:collapse;font-size:15px;">' + pasos.map(paso).join("") + "</table>" +
    '<div style="margin-top:16px;">' + botones.join("") + "</div>" +
    '<p style="margin:16px 0 0;font-size:12px;color:#444444;">' + escapar(pie || "Aviso automático de la tienda. Los datos del cliente son solo para este pedido.") + "</p>",
  );
}

/** El toldo, el nombre y la tarjeta crema de todos los correos; `interior` va adentro de la tarjeta. */
function marcoDeCorreo(interior) {
  const imagenes = sitio() + "correo/";
  const patron = (archivo) => "background-image:url(" + imagenes + archivo + ");background-repeat:repeat;";
  return (
    '<div style="margin:0;padding:0;background-color:#ffce1f;font-family:Arial,Helvetica,sans-serif;color:#141414;">' +
    '<div style="height:16px;border-bottom:3px solid #141414;background-color:#c9201c;' + patron("toldo.png") + '"></div>' +
    '<div style="max-width:580px;margin:0 auto;padding:6px 12px 4px;">' +
    '<img src="' + imagenes + 'nombre.png" alt="POKEDEKE" width="556" style="display:block;width:100%;max-width:556px;height:auto;margin:0 auto;font-size:34px;font-weight:900;color:#c9201c;text-align:center;">' +
    "</div>" +
    '<div style="padding:0 0 24px;background-color:#ffce1f;' + patron("fondo.png") + '">' +
    '<div style="max-width:580px;margin:0 auto;padding:12px 12px 0;">' +
    '<div style="background-color:#fff4d6;' + patron("fondo-tarjeta.png") + 'border:3px solid #141414;border-radius:12px;padding:22px;">' +
    interior +
    "</div></div></div></div>"
  );
}

/** Correo corto: etiqueta, título, unos párrafos y botones. */
function correoSencillo({ etiqueta, titulo, parrafos, botones, pie }) {
  return marcoDeCorreo(
    '<span style="display:inline-block;padding:4px 10px;border-radius:6px;background:#1437a8;color:#ffffff;font-size:13px;font-weight:bold;">' + escapar(etiqueta) + "</span>" +
    '<h1 style="margin:12px 0 14px;font-size:26px;line-height:1.2;color:#1437a8;">' + escapar(titulo) + "</h1>" +
    parrafos.map((parrafo) => '<p style="margin:0 0 12px;font-size:16px;line-height:1.45;">' + escapar(parrafo) + "</p>").join("") +
    '<div style="margin-top:16px;">' + botones.join("") + "</div>" +
    '<p style="margin:16px 0 0;font-size:12px;color:#444444;">' + escapar(pie) + "</p>",
  );
}

function botonesDelDueno(numero, whatsapp, cliente) {
  const digitos = soloDigitos(whatsapp);
  const primerNombre = String(cliente).split(" ")[0];
  const saludo = "¡Hola " + primerNombre + "! Te escribimos de " + CONFIG.nombreTienda + " por tu pedido " + numero + ".";
  const enlaceWhatsapp = "https://wa.me/506" + digitos + "?text=" + encodeURIComponent(saludo);
  const enlaceHoja = libro().getUrl() + "#gid=" + hoja(HOJAS.pedidos).getSheetId();
  return [
    digitos.length === 8 ? botonDeCorreo("Escribir por WhatsApp", enlaceWhatsapp, "#127a43") : "",
    botonDeCorreo("Abrir Pedidos web", enlaceHoja, "#1437a8"),
  ];
}

function botonesDelCliente(numero) {
  const mensaje = "¡Hola! Les escribo por mi pedido " + numero + ".";
  return [
    botonDeCorreo("Ver mi pedido", sitio() + "pedido?numero=" + numero, "#1437a8"),
    botonDeCorreo("Escribinos por WhatsApp", "https://wa.me/" + CONFIG.whatsapp + "?text=" + encodeURIComponent(mensaje), "#127a43"),
  ];
}

/** Devuelve si salió. */
/** La hoja de prueba lleva la propiedad MODO_PRUEBA = si: sus correos lo dicen en el asunto. */
function esPrueba() {
  return PropertiesService.getScriptProperties().getProperty("MODO_PRUEBA") === "si";
}

/** La página a la que apuntan los correos. La hoja de prueba la cambia con la propiedad SITIO. */
function sitio() {
  return PropertiesService.getScriptProperties().getProperty("SITIO") || CONFIG.sitio;
}

function mandarCorreo(opciones) {
  try {
    const asunto = (esPrueba() ? "[PRUEBA] " : "") + opciones.subject;
    MailApp.sendEmail({ name: CONFIG.nombreTienda, ...opciones, subject: asunto });
    return true;
  } catch (error) {
    // Un correo que falla no debe perder el pedido: ya quedó en la hoja.
    console.error(error);
    return false;
  }
}

/**
 * Al cliente solo se le escribe desde la cuenta de la tienda: el correo personal
 * de quien administra la hoja nunca debe quedar a la vista. Devuelve si salió.
 */
function mandarAlCliente(opciones) {
  let cuenta = "";
  try {
    cuenta = String(Session.getEffectiveUser().getEmail() || "").toLowerCase();
  } catch (error) {
    console.error(error);
  }
  if (cuenta !== CONFIG.correoAvisos) {
    console.error("No se le escribió al cliente: el script corre con otra cuenta.");
    return false;
  }
  return mandarCorreo({ replyTo: CONFIG.correoCliente, ...opciones });
}

function avisar(asunto, lineas, responderA, html) {
  const opciones = {
    to: CONFIG.correoAvisos,
    subject: asunto,
    body: lineas.filter((linea, i) => linea || lineas[i - 1]).join("\n"),
    htmlBody: html,
  };
  if (esCorreo(responderA)) opciones.replyTo = responderA;
  mandarCorreo(opciones);
}

/** Las respuestas del cliente llegan al correo de la tienda. */
function confirmarAlCliente({ correo, numero, fecha, total, cliente, whatsapp, entrega, lineas, resumen, montos, precioAparte, despacho, especial, conTarjeta }) {
  const primerNombre = String(cliente).split(" ")[0];
  const pasos = conTarjeta
    ? [
        "Pagá con tarjeta en la página, en el botón de PayPal: se cobra en dólares ($" + montoEnDolares(total) + ").",
        "Si PayPal no te dejó o se te cerró la página, podés pagar por SINPE Móvil al " + CONFIG.sinpe + " con " + numero + " en el detalle, y respondé este correo con el comprobante.",
        "Apenas entre el pago te llega otro correo.",
      ]
    : (precioAparte
    ? [
        "Esperá nuestro WhatsApp con el costo del envío entre tiendas.",
        "Hacé un solo SINPE Móvil por los productos más el envío, con " + numero + " en el detalle.",
      ]
    : ["Hacé el SINPE Móvil por el monto exacto, con " + numero + " en el detalle."]
  ).concat([
    "Escribí el número de comprobante en la página. Si ya la cerraste, respondé este correo con ese número.",
    "Cuando confirmemos el pago te llega otro correo y te escribimos por WhatsApp.",
  ]);
  const etiquetaPago = conTarjeta ? "Pagás con tarjeta (PayPal)" : "";
  if (especial) {
    pasos.push(
      "Tu pedido trae productos que importamos de Estados Unidos: se entrega " + especial +
        ". No lo tenemos en el mezzanine: lo compramos al proveedor cuando entre tu pago. Si no lo conseguimos, el proveedor cancela o no llega a esa fecha, te devolvemos el 100% por el mismo medio, sin rebajos. Podés cancelarlo dentro de los 8 días hábiles desde que pagaste y te devolvemos todo.",
    );
  } else if (despacho) {
    pasos.push("Los envíos salen los Miércoles y Sábados: si pagás a tiempo, tu pedido sale el " + despacho + ".");
  }
  mandarAlCliente({
    to: correo,
    subject: "Recibimos tu pedido " + numero + " · " + CONFIG.nombreTienda,
    body: [
      "¡Gracias, " + primerNombre + "! Recibimos tu pedido " + numero + ".",
      "",
      resumen,
      "",
      precioAparte
        ? "Tus productos suman " + colones(total) + ". El envío entre tiendas te lo confirmamos por WhatsApp y va en el mismo SINPE."
        : "Total a pagar: " + colones(total),
      "SINPE Móvil al " + CONFIG.sinpe + ", con " + numero + " en el detalle.",
      "Tenés " + CONFIG.horasApartado + " horas para hacer el pago.",
      "",
      "Qué sigue:",
      ...pasos,
    ].join("\n"),
    htmlBody: correoConDiseno({
      etiqueta: "Pedido recibido",
      saludo:
        "¡Gracias, " + primerNombre + "! Recibimos tu pedido. Tenés " +
        CONFIG.horasApartado + " horas para hacer el pago.",
      numero,
      fecha,
      total,
      rotuloTotal: precioAparte ? "Tus productos suman (más el envío)" : "Total a pagar",
      caja: conTarjeta
        ? [["Pagás con", etiquetaPago], ["Se cobra", "$" + montoEnDolares(total) + " (" + colones(total) + ")"], ["Pagá antes del", finDelApartado(fecha)]]
        : datosDePago(numero, fecha).filter(([rotulo]) => !rotulo.startsWith("Comprobante")),
      tituloCliente: "Tus datos",
      cliente: [
        ["Nombre", cliente],
        ["WhatsApp", whatsapp],
        ["Correo", correo],
      ],
      entrega,
      lineas,
      resumen: montos,
      pasos,
      botones: botonesDelCliente(numero),
      pie: "Si algún dato está mal, respondé este correo o escribinos. Tus datos son solo para este pedido.",
    }),
  });
}

function pasosTrasElPago(fila, lineas) {
  const envio = envioPorNombre(fila[COL.envio - 1]);
  const despacho = envio.despacho ? textoDespacho(new Date()) : "";
  const especial = entregaEspecial(lineas);
  if (especial) {
    return [
      "Recibimos tu pago del pedido especial. Ahora hacemos la compra al proveedor y te vamos contando por WhatsApp. Se entrega " + especial + ".",
      "Si por algo no lo podemos traer, te devolvemos el 100% por el mismo medio: SINPE Móvil a la misma cuenta o PayPal a la misma tarjeta.",
    ];
  }
  const pasos = esRetiro(fila)
    ? ["Te escribimos por WhatsApp para cuadrar el día y la hora del retiro."]
    : envio.pideTienda
      ? [
          "Lo enviamos el " + despacho + " a la tienda que nos dijiste. Antes te mandamos por WhatsApp fotos de cómo va empacado.",
          "Lo que tarda en llegar depende de la tienda.",
        ]
      : [
          "Sale el " + despacho + ". Los envíos salen los Miércoles y Sábados.",
          "Te escribimos por WhatsApp con fotos de cómo va empacado y el número de guía.",
        ];
  if (lineas.some((linea) => linea.preventa)) {
    pasos.unshift("Recibimos tu adelanto. Te avisamos cuando llegue la preventa para cobrar el resto.");
  }
  return pasos;
}

function confirmarPago(fila) {
  const correo = String(fila[COL.correo - 1]);
  if (!esCorreo(correo)) return;

  const numero = fila[COL.numero - 1];
  const primerNombre = String(fila[COL.cliente - 1]).split(" ")[0];
  const total = fila[COL.total - 1];
  const detalle = leerDetalle(fila);
  const pasos = pasosTrasElPago(fila, detalle.lineas);
  const aparte = envioAparte(fila);
  // Pagó con tarjeta por PayPal: el correo le da las gracias y le dice cuánto se cobró en dólares.
  const conPaypal = String(fila[COL.comprobante - 1]).indexOf("PayPal") === 0;
  const dolares = montoEnDolares(total);
  const saludo = conPaypal
    ? "¡Gracias por tu compra, " + primerNombre + "! Recibimos tu pago con tarjeta por PayPal y tu pedido ya está confirmado."
    : "¡Listo, " + primerNombre + "! Confirmamos tu pago. Gracias por comprar en " + CONFIG.nombreTienda + ".";
  mandarAlCliente({
    to: correo,
    subject: conPaypal
      ? "¡Gracias por tu compra con PayPal! " + numero + " · " + CONFIG.nombreTienda
      : "Pago confirmado de tu pedido " + numero + " · " + CONFIG.nombreTienda,
    body: [
      conPaypal ? saludo + " (pedido " + numero + ")" : "¡Listo, " + primerNombre + "! Confirmamos tu pago del pedido " + numero + ".",
      "",
      conPaypal
        ? "Se cobró: $" + dolares + " (" + colones(total) + "). En tu estado de cuenta sale como PayPal."
        : aparte ? "Productos: " + colones(total) + ", más el envío que cuadramos por WhatsApp." : "Total pagado: " + colones(total),
      "",
      "Qué sigue:",
      ...pasos,
    ].join("\n"),
    htmlBody: correoConDiseno({
      etiqueta: conPaypal ? "Gracias por tu compra" : "Pago confirmado",
      estado: conPaypal ? PAGADO_PAYPAL : PAGADO,
      colorEstado: "#127a43",
      saludo,
      numero,
      fecha: fila[COL.fecha - 1],
      total,
      rotuloTotal: aparte ? "Productos (el envío fue aparte)" : "Total pagado",
      caja: conPaypal
        ? [
            ["Pagaste con", "Tarjeta (PayPal)"],
            ["Se cobró", "$" + dolares + " (" + colones(total) + ")"],
            ["Comprobante de PayPal", String(fila[COL.comprobante - 1]).replace(/^PayPal /, "")],
          ]
        : [
            ["Pagaste por", fila[COL.metodoPago - 1]],
            ["Comprobante", fila[COL.comprobante - 1]],
          ],
      entrega: entregaDeFila(fila),
      lineas: detalle.lineas.map(({ quedan, ...linea }) => linea),
      resumen: resumenDeMontos(detalle.subtotal, detalle.descuento, detalle.cupon, fila[COL.costoEnvio - 1], total, aparte),
      pasos,
      botones: botonesDelCliente(numero),
      pie: conPaypal
        ? "En tu estado de cuenta el cobro aparece como PayPal. Si tenés alguna duda, respondé este correo o escribinos."
        : "Si tenés alguna duda, respondé este correo o escribinos. Tus datos son solo para este pedido.",
    }),
  });
}

/**
 * Quien administra la tienda cambia el Estado a "Conseguido" cuando ya tiene el
 * pedido especial. Solo escribe si el pedido trae uno y ya está pagado. Devuelve
 * el aviso para la hoja.
 */
function avisarConseguido(fila) {
  const numero = fila[COL.numero - 1];
  const detalle = leerDetalle(fila);
  const especial = entregaEspecial(detalle.lineas);
  if (!especial) return numero + " no trae un pedido especial: no se mandó correo.";
  if (!fila[COL.enVentas - 1]) return numero + " todavía no está pagado: marcalo Pagado primero. No se mandó correo.";
  const correo = String(fila[COL.correo - 1]);
  if (!esCorreo(correo)) return numero + " no tiene correo: avisale por WhatsApp.";

  const primerNombre = String(fila[COL.cliente - 1]).split(" ")[0];
  const nombres = detalle.lineas.filter((linea) => linea.especial).map((linea) => linea.nombre).join(", ");
  const pasos = [
    "Ya tenemos " + nombres + ". Se entrega " + especial + ".",
    "Te escribimos por WhatsApp para coordinar la entrega.",
  ];
  mandarAlCliente({
    to: correo,
    subject: "¡Ya tenemos tu producto de Estados Unidos! " + numero + " · " + CONFIG.nombreTienda,
    body: [
      "¡Buenas noticias, " + primerNombre + "! Ya tenemos lo que te trajimos de Estados Unidos (pedido " + numero + ") y pronto está listo para entregar.",
      "",
      "Qué sigue:",
      ...pasos,
    ].join("\n"),
    htmlBody: correoConDiseno({
      etiqueta: "De Estados Unidos",
      estado: CONSEGUIDO,
      colorEstado: "#127a43",
      saludo: "¡Buenas noticias, " + primerNombre + "! Ya tenemos lo que te trajimos de Estados Unidos y pronto está listo para entregar.",
      numero,
      fecha: fila[COL.fecha - 1],
      total: fila[COL.total - 1],
      rotuloTotal: "Total pagado",
      caja: [["Se entrega", especial]],
      entrega: entregaDeFila(fila),
      lineas: detalle.lineas.map(({ quedan, ...linea }) => linea),
      resumen: resumenDeMontos(detalle.subtotal, detalle.descuento, detalle.cupon, fila[COL.costoEnvio - 1], fila[COL.total - 1], envioAparte(fila)),
      pasos,
      botones: botonesDelCliente(numero),
      pie: "Si tenés alguna duda, respondé este correo o escribinos. Tus datos son solo para este pedido.",
    }),
  });
  return "Le avisamos a " + primerNombre + " que ya conseguiste su pedido especial " + numero + ".";
}

/* ---------- Pasar a Ventas ---------- */

/**
 * Correr desde el editor, con la cuenta de la tienda, una vez y otra vez cada
 * vez que este archivo traiga activadores nuevos. Google no deja mandar correos
 * desde un onEdit común: ocupa estos activadores instalados.
 */
function instalarAvisos() {
  const propios = ["alEditarHoja", "tareasCadaHora", "publicarSiCambio", "respaldarHoja"];
  ScriptApp.getProjectTriggers()
    .filter((activador) => propios.includes(activador.getHandlerFunction()))
    .forEach((activador) => ScriptApp.deleteTrigger(activador));
  ScriptApp.newTrigger("alEditarHoja").forSpreadsheet(libro()).onEdit().create();
  ScriptApp.newTrigger("tareasCadaHora").timeBased().everyHours(1).create();
  ScriptApp.newTrigger("publicarSiCambio").timeBased().everyMinutes(5).create();
  ScriptApp.newTrigger("respaldarHoja").timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(3).create();
}

/** Corre con cada edición de la hoja, gracias a instalarAvisos(). */
function alEditarHoja(e) {
  const rango = e.range;
  const pestana = rango.getSheet().getName();
  if ([HOJAS.compras, HOJAS.ventas, HOJAS.catalogo, HOJAS.pedidos].includes(pestana)) {
    olvidarStock();
    // Si volvió a haber algo que alguien esperaba, le avisa.
    try {
      conCandado(() => revisarAvisos());
    } catch (error) {
      console.error(error);
    }
    if (pestana !== HOJAS.pedidos) {
      try {
        actualizarSistema();
      } catch (error) {
        console.error(error);
      }
    }
  }
  if (pestana === HOJAS.especiales && rango.getNumRows() === 1 && rango.getRow() >= PRIMERA_FILA) {
    const aviso = alEditarEspecial(rango.getRow(), rango.getColumn(), String(e.value || ""));
    if (aviso) libro().toast(aviso, CONFIG.nombreTienda, 10);
    return;
  }
  if (pestana === HOJAS.contenido && rango.getColumn() === COL_CONTENIDO.estado && rango.getNumRows() === 1 && rango.getRow() >= PRIMERA_FILA) {
    if (CONTENIDO_A_REVISAR.includes(String(e.value))) {
      const errores = revisarContenido(rango.getRow());
      libro().toast(
        errores ? "Ojo: algo de esta publicación cambió. Mirá la columna Revisión de inventario." : "Revisado: lo anunciado sigue disponible y al mismo precio.",
        CONFIG.nombreTienda,
        8,
      );
    }
    return;
  }
  if (pestana !== HOJAS.pedidos) return;
  if (rango.getColumn() !== COL.estado || rango.getRow() < PRIMERA_FILA) return;
  if (rango.getNumRows() !== 1) return;
  if (e.value === ENTREGADO) {
    const numero = hoja(HOJAS.pedidos).getRange(rango.getRow(), COL.numero).getValue();
    if (!numero) return;
    const filaEntregada = hoja(HOJAS.pedidos).getRange(rango.getRow(), 1, 1, TOTAL_COLUMNAS).getValues()[0];
    if (esAnticipo(filaEntregada)) {
      const resultado = conCandado(() => pasarAVentas(rango.getRow(), e.oldValue, true));
      if (resultado.fila) marcarEspecial(numero, { adquisicion: "Entregado" });
      olvidarStock();
      libro().toast(resultado.aviso, CONFIG.nombreTienda, 8);
    }
    programarOpinion(numero);
    libro().toast(
      "En " + CONFIG.diasParaOpinion + " días le pedimos su opinión por correo a " + numero + ".",
      CONFIG.nombreTienda,
      8,
    );
    return;
  }
  if (e.value === CONSEGUIDO) {
    const fila = hoja(HOJAS.pedidos).getRange(rango.getRow(), 1, 1, TOTAL_COLUMNAS).getValues()[0];
    libro().toast(avisarConseguido(fila), CONFIG.nombreTienda, 8);
    return;
  }
  if (e.value === ABONADO) {
    const abono = conCandado(() => pasarAVentas(rango.getRow(), e.oldValue));
    olvidarStock();
    libro().toast(abono.aviso, CONFIG.nombreTienda, 8);
    return;
  }
  if (e.value !== PAGADO && e.value !== PAGADO_PAYPAL) return;

  const resultado = conCandado(() => pasarAVentas(rango.getRow(), e.oldValue));
  olvidarStock();
  libro().toast(resultado.aviso, CONFIG.nombreTienda, 8);
  if (resultado.fila) confirmarPago(resultado.fila);
}

/** De la compra más vieja a la más nueva, solo donde todavía haya stock. */
function repartirEnLotes(slug, cantidad, compras) {
  const reparto = [];
  let falta = cantidad;
  compras.forEach((compra) => {
    if (falta <= 0 || compra.slug !== slug || compra.stock <= 0) return;
    const toma = Math.min(compra.stock, falta);
    reparto.push({ producto: compra.producto, cantidad: toma });
    compra.stock -= toma;
    falta -= toma;
  });
  return falta > 0 ? null : reparto;
}

function leerCompras() {
  const pestana = hoja(HOJAS.compras);
  const ultima = pestana.getLastRow();
  return pestana
    .getRange(PRIMERA_FILA, 1, Math.max(ultima - PRIMERA_FILA + 1, 1), 22)
    .getValues()
    .filter((fila) => fila[0] && fila[2])
    .map((fila) => ({
      slug: aSlug(fila[2]),
      stock: Number(fila[15]) || 0,
      producto: fila[21],
    }));
}

/** Nunca se usa appendRow en Ventas: sus fórmulas llegan hasta abajo. */
function filasLibresDeVentas(cuantas) {
  const pestana = hoja(HOJAS.ventas);
  const total = pestana.getMaxRows() - PRIMERA_FILA + 1;
  const valores = pestana.getRange(PRIMERA_FILA, 1, total, 2).getValues();
  const libres = [];
  for (let i = 0; i < valores.length && libres.length < cuantas; i += 1) {
    if (!valores[i][0] && !valores[i][1]) libres.push(i + PRIMERA_FILA);
  }
  return libres.length === cuantas ? libres : null;
}

function fechaDeHoy() {
  const zona = libro().getSpreadsheetTimeZone();
  const dia = Utilities.formatDate(new Date(), zona, "dd/MM/yyyy");
  return Utilities.parseDate(dia + " 12:00", zona, "dd/MM/yyyy HH:mm");
}

function pasarAVentas(numeroFila, estadoAnterior, alEntregar) {
  const pestana = hoja(HOJAS.pedidos);
  const fila = pestana.getRange(numeroFila, 1, 1, TOTAL_COLUMNAS).getValues()[0];
  const numero = fila[COL.numero - 1];
  const detalle = leerDetalle(fila);
  const especial = detalle.lineas.some((linea) => linea.especial);

  // Pedido especial pagado: la plata queda como anticipo del cliente, no como venta,
  // hasta que se entregue (o se devuelva). Así no se cuenta como ganancia antes de tiempo.
  if (especial && !alEntregar) {
    if (fila[COL.enVentas - 1]) return { aviso: numero + " ya estaba anotado." };
    pestana.getRange(numeroFila, COL.enVentas).setValue(ANTICIPO + ": pasa a Ventas al entregarlo");
    marcarPagoEspecial(numero, fila[COL.total - 1]);
    return { aviso: numero + " quedó pagado como anticipo. Pasa a Ventas cuando lo entreguen.", fila };
  }
  // Un pedido entra a Ventas una sola vez, aunque el Estado se cambie varias.
  if (fila[COL.enVentas - 1] && !(alEntregar && esAnticipo(fila))) return { aviso: numero + " ya estaba en Ventas." };

  const volver = (motivo) => {
    if (alEntregar) {
      pestana.getRange(numeroFila, COL.notas).setValue(motivo);
      return { aviso: numero + " no pasó a Ventas. " + motivo };
    }
    pestana.getRange(numeroFila, COL.estado).setValue(estadoAnterior || PENDIENTE);
    pestana.getRange(numeroFila, COL.notas).setValue(motivo);
    return { aviso: numero + " no pasó a Ventas. " + motivo };
  };
  if (detalle.lineas.length === 0) return volver("Falta el detalle del pedido.");

  const compras = leerCompras();
  const porcion = detalle.subtotal > 0 ? 1 - detalle.descuento / detalle.subtotal : 1;
  const nuevas = [];

  for (const linea of detalle.lineas) {
    const reparto = repartirEnLotes(linea.slug, linea.cantidad, compras);
    if (!reparto) return volver("No hay stock suficiente de " + linea.nombre + ".");
    reparto.forEach((lote) => {
      nuevas.push({
        producto: lote.producto,
        cantidad: lote.cantidad,
        precio: Math.round(linea.precio * porcion),
      });
    });
  }

  const libres = filasLibresDeVentas(nuevas.length);
  if (!libres) return volver("No quedan filas libres en Ventas.");

  const cliente = String(fila[COL.cliente - 1]);
  const porWhatsapp = detalle.origen === ORIGEN_WHATSAPP;
  const cuenta = pagosDelPedido(fila);
  const notas = [
    numero,
    porWhatsapp ? "Venta por WhatsApp" : "",
    fila[COL.envio - 1],
    porWhatsapp
      ? fila[COL.metodoPago - 1] + (fila[COL.comprobante - 1] ? " " + fila[COL.comprobante - 1] : "")
      : String(fila[COL.comprobante - 1]).indexOf("PayPal") === 0
        ? fila[COL.comprobante - 1]
        : "SINPE " + (fila[COL.comprobante - 1] || "sin número"),
    fila[COL.whatsapp - 1] ? "WhatsApp " + fila[COL.whatsapp - 1] : "",
    porWhatsapp && cuenta.saldo > 0 ? "Abonó " + colones(cuenta.pagado) + ", falta " + colones(cuenta.saldo) : "",
    detalle.lineas.some((linea) => linea.preventa) ? "Adelanto de preventa" : "",
    detalle.lineas.some((linea) => linea.especial) ? "Pedido especial (" + entregaEspecial(detalle.lineas) + ")" : "",
    ...[...new Set(detalle.lineas.map((linea) => linea.oferta).filter(Boolean))].map(
      (oferta) => "Oferta " + oferta,
    ),
  ]
    .filter(Boolean)
    .join(" · ");
  const fecha = fechaDeHoy();
  const ventas = hoja(HOJAS.ventas);

  nuevas.forEach((venta, indice) => {
    ventas
      .getRange(libres[indice], 1, 1, 7)
      .setValues([
        [
          fecha,
          venta.producto,
          venta.cantidad,
          venta.precio,
          canalDeVenta(detalle.canal),
          comoTexto(cliente),
          comoTexto(notas),
        ],
      ]);
  });

  pestana
    .getRange(numeroFila, COL.enVentas)
    .setValue("Fila " + libres.join(", "));
  return { aviso: numero + " pasó a Ventas.", fila };
}

/* ---------- Ventas por WhatsApp y comprobantes ---------- */

// Las ventas por WhatsApp van en "Pedidos web" con su propio número TCG y su clave:
// así tienen comprobante y seguimiento igual que los pedidos de la página. Los pagos
// quedan en el Detalle (no tocar). La venta entra a Ventas con el precio completo
// apenas hay un pago, aunque sea un abono.
const ORIGEN_WHATSAPP = "whatsapp";
const METODOS_MANUALES = ["SINPE Móvil", "Efectivo", "Transferencia", "PayPal"];
const SIN_ENVIO = "Por coordinar por WhatsApp";
const ESTADOS_PAGADOS = [PAGADO, PAGADO_PAYPAL, CONSEGUIDO, "Enviado", ENTREGADO];

/** La lista "Canal de venta" de Config. Si no se halla, la de siempre. */
function canalesDeVenta() {
  const respaldo = ["Grupo de WhatsApp TCG CR", "Grupo de Facebook TCG CR", "Instagram", "Marketplace", "En persona o torneo", "Conocidos", "Otro", CONFIG.canal];
  try {
    const pestana = hoja("Config");
    if (!pestana) return respaldo;
    const valores = pestana.getRange(1, 1, Math.min(Math.max(pestana.getLastRow(), 1), 80), 10).getDisplayValues();
    for (let r = 0; r < valores.length; r += 1) {
      const columna = valores[r].indexOf("Canal de venta");
      if (columna === -1) continue;
      const lista = [];
      for (let i = r + 1; i < valores.length && valores[i][columna]; i += 1) lista.push(valores[i][columna]);
      return lista.length ? lista : respaldo;
    }
  } catch (error) {
    console.error(error);
  }
  return respaldo;
}

function canalDeVenta(canal) {
  return canal && canalesDeVenta().includes(canal) ? canal : CONFIG.canal;
}

/**
 * Lo pagado y lo que falta. Si alguien marcó Pagado (o más adelante) a mano, el
 * pedido cuenta como pagado completo aunque no se anotaran los abonos.
 */
function pagosDelPedido(fila) {
  const detalle = leerDetalle(fila);
  const total = Number(fila[COL.total - 1]) || 0;
  let pagos = (Array.isArray(detalle.pagos) ? detalle.pagos : [])
    .filter((pago) => Number(pago.monto) > 0)
    .map((pago) => ({ fecha: String(pago.fecha || ""), monto: Number(pago.monto), metodo: String(pago.metodo || "") }));
  let pagado = pagos.reduce((suma, pago) => suma + pago.monto, 0);
  if (ESTADOS_PAGADOS.includes(String(fila[COL.estado - 1])) && pagado < total) {
    pagos = pagos.concat([{ fecha: "", monto: total - pagado, metodo: String(fila[COL.metodoPago - 1] || "") }]);
    pagado = total;
  }
  return { pagos, pagado, saldo: Math.max(total - pagado, 0), total };
}

function enlaceComprobante(numero, clave) {
  return sitio() + "comprobante?pedido=" + encodeURIComponent(numero) + "&clave=" + encodeURIComponent(clave);
}

/** El link y el mensaje para mandarle al cliente por WhatsApp. */
function paraCompartir(fila) {
  const numero = String(fila[COL.numero - 1]);
  const cuenta = pagosDelPedido(fila);
  const detalle = leerDetalle(fila);
  const enlace = enlaceComprobante(numero, String(fila[COL.clave - 1]));
  const nombre = sinApostrofe(fila[COL.cliente - 1]).split(" ")[0];
  const mensaje = [
    "Hola " + nombre + ", ¡gracias por tu compra en Pokedeke! Tu pedido es el " + numero + ".",
    "Aquí está tu comprobante y podés ver en qué va tu pedido: " + enlace,
    cuenta.saldo > 0 && cuenta.pagado > 0
      ? "Abonaste " + colones(cuenta.pagado) + " y te faltan " + colones(cuenta.saldo) + (detalle.saldoCuando ? " (" + detalle.saldoCuando + ")" : "") + "."
      : cuenta.saldo > 0
        ? "Total a pagar: " + colones(cuenta.saldo) + " por SINPE Móvil al " + CONFIG.sinpe + ", con " + numero + " en el detalle."
        : "",
  ].filter(Boolean).join("\n");
  const whatsapp = soloDigitos(fila[COL.whatsapp - 1]);
  return {
    ok: true,
    numero,
    estado: String(fila[COL.estado - 1]),
    total: cuenta.total,
    pagado: cuenta.pagado,
    saldo: cuenta.saldo,
    enlace,
    mensaje,
    abrirWhatsapp: whatsapp.length === 8 ? "https://wa.me/506" + whatsapp + "?text=" + encodeURIComponent(mensaje) : "",
  };
}

/** Lo que ve el cliente con el link del comprobante. Sin la clave no se ve nada. */
function consultarComprobante(parametros) {
  const hallado = buscarFilaDePedido(parametros.numero);
  const clave = texto(parametros.clave, 60);
  if (!hallado || !clave || String(hallado.fila[COL.clave - 1]) !== clave) {
    return { ok: false, error: "No hallamos ese comprobante. Revisá que el link esté completo." };
  }
  const fila = hallado.fila;
  const detalle = leerDetalle(fila);
  const cuenta = pagosDelPedido(fila);
  return {
    ok: true,
    pedido: {
      numero: String(fila[COL.numero - 1]),
      fecha: fechaIso(fila[COL.fecha - 1]),
      estado: String(fila[COL.estado - 1]),
      cliente: sinApostrofe(fila[COL.cliente - 1]),
      whatsapp: sinApostrofe(fila[COL.whatsapp - 1]),
      correo: sinApostrofe(fila[COL.correo - 1]),
      envio: String(fila[COL.envio - 1]),
      direccion: sinApostrofe(fila[COL.direccion - 1]),
      ubicacion: sinApostrofe(fila[COL.ubicacion - 1]),
      guia: String(fila[COL.guia - 1] || ""),
      lineas: detalle.lineas.map(({ slug, nombre, cantidad, precio }) => ({ slug, nombre, cantidad, precio })),
      subtotal: Number(fila[COL.subtotal - 1]) || 0,
      descuento: Number(fila[COL.descuento - 1]) || 0,
      costoEnvio: Number(fila[COL.costoEnvio - 1]) || 0,
      total: cuenta.total,
      pagado: cuenta.pagado,
      saldo: cuenta.saldo,
      pagos: cuenta.pagos,
      saldoCuando: String(detalle.saldoCuando || ""),
      entrega: String(detalle.entrega || ""),
      especial: entregaEspecial(detalle.lineas),
    },
  };
}

function hoyIso() {
  return Utilities.formatDate(new Date(), libro().getSpreadsheetTimeZone(), "yyyy-MM-dd");
}

/** Anota una venta hecha por WhatsApp. Lo llama la ventana del menú Pokedeke. */
function anotarVentaWhatsapp(datos) {
  datos = datos || {};
  const cliente = texto(datos.cliente, 80);
  const whatsapp = normalizarWhatsapp(datos.whatsapp);
  const correo = texto(datos.correo, 120);
  if (cliente.length < 3) return { ok: false, error: "Escribí el nombre del cliente." };
  if (texto(datos.whatsapp, 30) && !whatsapp) return { ok: false, error: "Revisá el WhatsApp: deben ser 8 números." };
  if (correo && !esCorreo(correo)) return { ok: false, error: "Revisá el correo del cliente." };
  const pedidas = Array.isArray(datos.lineas) ? datos.lineas.slice(0, CONFIG.maxLineasPorPedido) : [];
  if (pedidas.length === 0) return { ok: false, error: "Agregá al menos un producto." };

  const productos = productosPorSlug();
  const lineas = [];
  for (const pedida of pedidas) {
    const producto = productos[texto(pedida.slug, 200)];
    if (!producto) return { ok: false, error: "No hallé \"" + texto(pedida.nombre, 80) + "\" en el Catálogo web. Elegilo de la lista." };
    const cantidad = Math.floor(Number(pedida.cantidad));
    const precio = Math.round(Number(pedida.precio));
    if (!Number.isInteger(cantidad) || cantidad < 1) return { ok: false, error: "Revisá la cantidad de " + producto.nombre + "." };
    if (!Number.isFinite(precio) || precio < 0) return { ok: false, error: "Revisá el precio de " + producto.nombre + "." };
    lineas.push({ slug: producto.slug, nombre: producto.nombre, cantidad, precio });
  }
  const subtotal = lineas.reduce((suma, linea) => suma + linea.precio * linea.cantidad, 0);
  const costoEnvio = Math.max(Math.round(Number(datos.costoEnvio) || 0), 0);
  const total = subtotal + costoEnvio;
  if (total <= 0) return { ok: false, error: "El total tiene que ser mayor que cero." };
  const pago = Math.max(Math.round(Number(datos.pago) || 0), 0);
  if (pago > total) return { ok: false, error: "Lo que pagó (" + colones(pago) + ") es más que el total (" + colones(total) + ")." };
  const metodo = METODOS_MANUALES.includes(datos.metodo) ? datos.metodo : CONFIG.metodoPago;
  const referencia = texto(datos.referencia, 60);
  const canales = canalesDeVenta();
  const canal = canales.includes(datos.canal) ? datos.canal : canales.includes("Otro") ? "Otro" : CONFIG.canal;
  const envio = texto(datos.envio, 80) || SIN_ENVIO;
  const pagos = pago > 0 ? [{ fecha: hoyIso(), monto: pago, metodo, referencia }] : [];
  const estado = pago >= total ? PAGADO : pago > 0 ? ABONADO : PENDIENTE;
  const resumen = lineas.map((linea) => linea.cantidad + " × " + linea.nombre + " (" + colones(linea.precio) + ")").join("\n");
  const notas = ["Venta por WhatsApp", texto(datos.notas, 300)].filter(Boolean).join(". ");

  return conCandado(() => {
    const pestana = hoja(HOJAS.pedidos);
    const fila = new Array(TOTAL_COLUMNAS).fill("");
    fila[COL.numero - 1] = siguienteNumero(filasDePedidos());
    fila[COL.fecha - 1] = new Date();
    fila[COL.estado - 1] = estado;
    fila[COL.cliente - 1] = comoTexto(cliente);
    fila[COL.whatsapp - 1] = comoTexto(whatsapp);
    fila[COL.envio - 1] = comoTexto(envio);
    fila[COL.comprobante - 1] = comoTexto(referencia);
    fila[COL.total - 1] = total;
    fila[COL.productos - 1] = comoTexto(resumen);
    fila[COL.direccion - 1] = comoTexto(texto(datos.direccion, 250));
    fila[COL.correo - 1] = comoTexto(correo);
    fila[COL.subtotal - 1] = subtotal;
    fila[COL.descuento - 1] = 0;
    fila[COL.costoEnvio - 1] = costoEnvio;
    fila[COL.metodoPago - 1] = metodo;
    fila[COL.notas - 1] = comoTexto(notas);
    fila[COL.detalle - 1] = comoTexto(JSON.stringify({
      lineas, subtotal, descuento: 0, cupon: "",
      origen: ORIGEN_WHATSAPP, canal, pagos,
      saldoCuando: texto(datos.saldoCuando, 120),
      entrega: texto(datos.entrega, 160),
    }));
    fila[COL.clave - 1] = Utilities.getUuid();
    pestana.appendRow(fila);
    const numeroFila = pestana.getLastRow();
    const aviso = estado === PENDIENTE ? "" : pasarAVentas(numeroFila, PENDIENTE).aviso;
    olvidarStock();
    const guardada = pestana.getRange(numeroFila, 1, 1, TOTAL_COLUMNAS).getValues()[0];
    return { ...paraCompartir(guardada), aviso };
  });
}

/** Anota un pago (abono o el resto) del pedido. Si con eso queda pagado, pasa a Pagado. */
function anotarPagoDePedido(datos) {
  datos = datos || {};
  const monto = Math.round(Number(datos.monto));
  if (!Number.isFinite(monto) || monto <= 0) return { ok: false, error: "Escribí cuánto pagó." };
  const metodo = METODOS_MANUALES.includes(datos.metodo) ? datos.metodo : CONFIG.metodoPago;
  const referencia = texto(datos.referencia, 60);
  return conCandado(() => {
    const hallado = buscarFilaDePedido(datos.numero);
    if (!hallado) return { ok: false, error: "No hallé ese pedido." };
    const { fila, numeroFila } = hallado;
    const estadoAntes = String(fila[COL.estado - 1]);
    if (estadoAntes === "Cancelado") return { ok: false, error: "Ese pedido está cancelado." };
    const cuenta = pagosDelPedido(fila);
    if (cuenta.saldo <= 0) return { ok: false, error: "Ese pedido ya está pagado." };
    if (monto > cuenta.saldo) return { ok: false, error: "Con ese pago se pasa: solo faltan " + colones(cuenta.saldo) + "." };
    const pestana = hoja(HOJAS.pedidos);
    const detalle = leerDetalle(fila);
    detalle.pagos = (Array.isArray(detalle.pagos) ? detalle.pagos : []).concat([{ fecha: hoyIso(), monto, metodo, referencia }]);
    pestana.getRange(numeroFila, COL.detalle).setValue(comoTexto(JSON.stringify(detalle)));
    if (referencia) {
      const antes = sinApostrofe(fila[COL.comprobante - 1]);
      pestana.getRange(numeroFila, COL.comprobante).setValue(comoTexto(antes ? antes + " · " + referencia : referencia));
    }
    const estado = monto >= cuenta.saldo ? PAGADO : ABONADO;
    pestana.getRange(numeroFila, COL.estado).setValue(estado);
    let aviso = "";
    let paraCorreo = null;
    if (!fila[COL.enVentas - 1]) {
      const resultado = pasarAVentas(numeroFila, estadoAntes);
      aviso = resultado.aviso;
      paraCorreo = resultado.fila;
    }
    olvidarStock();
    // Pedido de la página que se paga por aquí: el cliente recibe el mismo correo de siempre.
    if (estado === PAGADO && paraCorreo && detalle.origen !== ORIGEN_WHATSAPP) {
      try {
        confirmarPago(paraCorreo);
      } catch (error) {
        console.error(error);
      }
    }
    const guardada = pestana.getRange(numeroFila, 1, 1, TOTAL_COLUMNAS).getValues()[0];
    return { ...paraCompartir(guardada), aviso };
  });
}

/** El link del comprobante de un pedido. Si no tiene clave (muy viejo), le pone una. */
function comprobanteDePedido(numero) {
  const hallado = buscarFilaDePedido(numero);
  if (!hallado) return { ok: false, error: "No hallé ese pedido." };
  if (!hallado.fila[COL.clave - 1]) {
    const clave = Utilities.getUuid();
    hoja(HOJAS.pedidos).getRange(hallado.numeroFila, COL.clave).setValue(clave);
    hallado.fila[COL.clave - 1] = clave;
  }
  return paraCompartir(hallado.fila);
}

/* Menú y ventanas de la hoja. getUi solo funciona con la hoja abierta. */

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu(CONFIG.nombreTienda)
    .addItem("Anotar venta por WhatsApp", "abrirVentaWhatsapp")
    .addItem("Anotar un pago del pedido seleccionado", "abrirPagoDePedido")
    .addItem("Link del comprobante del pedido seleccionado", "abrirComprobanteDePedido")
    .addToUi();
}

function abrirVentaWhatsapp() {
  const productos = Object.values(productosPorSlug())
    .map((producto) => ({ slug: producto.slug, nombre: producto.nombre, precio: producto.precio || 0, estado: producto.estado }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre));
  const envios = Object.values(CONFIG.envios).map((envio) => envio.nombre).concat([SIN_ENVIO]);
  mostrarVentana("venta", { productos, envios, canales: canalesDeVenta(), metodos: METODOS_MANUALES }, "Venta por WhatsApp");
}

function pedidoSeleccionado() {
  const pestana = SpreadsheetApp.getActiveSheet();
  if (pestana.getName() !== HOJAS.pedidos) return null;
  const numeroFila = pestana.getActiveRange().getRow();
  if (numeroFila < PRIMERA_FILA) return null;
  const fila = pestana.getRange(numeroFila, 1, 1, TOTAL_COLUMNAS).getValues()[0];
  return fila[COL.numero - 1] ? fila : null;
}

function abrirPagoDePedido() {
  const fila = pedidoSeleccionado();
  if (!fila) {
    SpreadsheetApp.getUi().alert("Abrí la pestaña Pedidos web y hacé clic en cualquier celda de la fila del pedido.");
    return;
  }
  const cuenta = pagosDelPedido(fila);
  mostrarVentana("pago", {
    numero: String(fila[COL.numero - 1]),
    cliente: sinApostrofe(fila[COL.cliente - 1]),
    total: cuenta.total,
    pagado: cuenta.pagado,
    saldo: cuenta.saldo,
    metodos: METODOS_MANUALES,
  }, "Pago del pedido " + fila[COL.numero - 1]);
}

function abrirComprobanteDePedido() {
  const fila = pedidoSeleccionado();
  if (!fila) {
    SpreadsheetApp.getUi().alert("Abrí la pestaña Pedidos web y hacé clic en cualquier celda de la fila del pedido.");
    return;
  }
  mostrarVentana("link", comprobanteDePedido(fila[COL.numero - 1]), "Comprobante " + fila[COL.numero - 1]);
}

function mostrarVentana(modo, datos, titulo) {
  const html = HtmlService.createHtmlOutput(htmlDeVentana(modo, datos)).setWidth(620).setHeight(modo === "venta" ? 720 : 520);
  SpreadsheetApp.getUi().showModalDialog(html, titulo);
}

function htmlDeVentana(modo, datos) {
  const json = JSON.stringify({ modo, datos }).replace(/</g, "\\u003c");
  return HTML_VENTANA.replace("__DATOS__", () => json);
}

const HTML_VENTANA = `<!doctype html>
<html><head><meta charset="utf-8"><base target="_top">
<style>
  * { box-sizing: border-box; }
  body { font-family: Arial, sans-serif; font-size: 14px; color: #141414; margin: 0; padding: 4px 6px 16px; }
  h3 { margin: 14px 0 6px; font-size: 13px; text-transform: uppercase; letter-spacing: .5px; color: #c8201a; }
  label { display: block; font-weight: bold; margin: 8px 0 3px; }
  input, select, textarea { width: 100%; padding: 8px; font-size: 14px; border: 2px solid #141414; border-radius: 6px; font-family: inherit; }
  textarea { min-height: 70px; }
  .dos { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .linea { display: grid; grid-template-columns: 1fr 70px 110px 34px; gap: 6px; margin-bottom: 6px; align-items: center; }
  .quitar { border: 0; background: none; font-size: 20px; cursor: pointer; color: #a01712; }
  button.principal { margin-top: 16px; width: 100%; padding: 12px; font-size: 16px; font-weight: bold; color: #fff; background: #c8201a; border: 3px solid #141414; border-radius: 8px; cursor: pointer; }
  button.principal:disabled { opacity: .6; cursor: wait; }
  button.chico { padding: 6px 10px; font-weight: bold; border: 2px solid #141414; border-radius: 6px; background: #ffce1f; cursor: pointer; }
  .total { margin-top: 12px; padding: 10px; background: #fff3c2; border: 2px solid #141414; border-radius: 8px; font-weight: bold; display: flex; justify-content: space-between; }
  .error { color: #a01712; font-weight: bold; margin-top: 10px; }
  .ayuda { color: #555; font-size: 12px; margin-top: 3px; }
  .listo { background: #e9f6ee; border: 2px solid #0e7c43; border-radius: 8px; padding: 10px; font-weight: bold; color: #0b6636; }
  .fila-copiar { display: flex; gap: 6px; }
  .fila-copiar input { flex: 1; }
  a.wa { display: inline-block; margin-top: 8px; padding: 10px 14px; background: #0e7c43; color: #fff; font-weight: bold; border-radius: 8px; text-decoration: none; }
</style></head>
<body><div id="app"></div>
<script>
const { modo, datos } = __DATOS__;
const app = document.getElementById("app");
const colones = (n) => "₡" + String(Math.round(n || 0)).replace(/\\B(?=(\\d{3})+(?!\\d))/g, " ");
const esc = (t) => String(t == null ? "" : t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const opciones = (lista, elegida) => lista.map((o) => '<option' + (o === elegida ? " selected" : "") + ">" + esc(o) + "</option>").join("");

function copiar(id, boton) {
  const campo = document.getElementById(id);
  campo.select();
  let bien = false;
  try { bien = document.execCommand("copy"); } catch (e) {}
  if (!bien && navigator.clipboard) navigator.clipboard.writeText(campo.value).catch(() => {});
  boton.textContent = "¡Copiado!";
  setTimeout(() => { boton.textContent = "Copiar"; }, 1500);
}

function mostrarResultado(r) {
  if (!r || !r.ok) { mostrarError((r && r.error) || "Algo falló. Probá otra vez."); return; }
  app.innerHTML =
    '<p class="listo">' + esc(r.numero) + " quedó anotado como " + esc(r.estado) + ". Total " + colones(r.total) +
    (r.pagado ? ", pagado " + colones(r.pagado) : "") + (r.saldo ? ", falta " + colones(r.saldo) : "") + ".</p>" +
    (r.aviso ? "<p>" + esc(r.aviso) + "</p>" : "") +
    "<label>Link del comprobante</label>" +
    '<div class="fila-copiar"><input id="enlace" readonly value="' + esc(r.enlace) + '"><button class="chico" onclick="copiar(\\'enlace\\', this)">Copiar</button></div>' +
    "<label>Mensaje para el cliente</label>" +
    '<textarea id="mensaje" readonly>' + esc(r.mensaje) + "</textarea>" +
    '<button class="chico" onclick="copiar(\\'mensaje\\', this)">Copiar</button>' +
    (r.abrirWhatsapp ? ' <a class="wa" href="' + esc(r.abrirWhatsapp) + '" target="_blank">Abrir WhatsApp con el mensaje</a>' : "") +
    '<button class="principal" onclick="google.script.host.close()">Listo</button>';
}

function mostrarError(texto) {
  const caja = document.getElementById("error");
  if (caja) caja.textContent = texto;
  const boton = document.getElementById("guardar");
  if (boton) boton.disabled = false;
}

function lineaHtml() {
  return '<div class="linea"><input list="productos" class="producto" placeholder="Producto (elegilo de la lista)">' +
    '<input type="number" class="cantidad" min="1" value="1">' +
    '<input type="number" class="precio" min="0" placeholder="Precio c/u">' +
    '<button type="button" class="quitar" title="Quitar">×</button></div>';
}

function totalVenta() {
  let suma = 0;
  document.querySelectorAll(".linea").forEach((l) => {
    suma += (Number(l.querySelector(".cantidad").value) || 0) * (Number(l.querySelector(".precio").value) || 0);
  });
  suma += Number(document.getElementById("costoEnvio").value) || 0;
  const pago = Number(document.getElementById("pago").value) || 0;
  document.getElementById("total").innerHTML = "<span>Total " + colones(suma) + "</span><span>" +
    (pago > 0 ? (pago >= suma ? "Pagado completo" : "Falta " + colones(suma - pago)) : "Sin pago todavía") + "</span>";
}

function pintarVenta() {
  app.innerHTML =
    '<datalist id="productos">' + datos.productos.map((p) => '<option value="' + esc(p.nombre) + '">' + esc(p.estado + (p.precio ? " · " + colones(p.precio) : "")) + "</option>").join("") + "</datalist>" +
    "<h3>Cliente</h3>" +
    '<label>Nombre</label><input id="cliente" autocomplete="off">' +
    '<div class="dos"><div><label>WhatsApp</label><input id="whatsapp" placeholder="8888-8888"></div>' +
    '<div><label>Correo (opcional)</label><input id="correo" type="email"></div></div>' +
    '<label>¿De dónde llegó?</label><select id="canal">' + opciones(datos.canales, datos.canales.indexOf("Otro") >= 0 ? "Otro" : datos.canales[0]) + "</select>" +
    "<h3>Productos</h3>" +
    '<div id="lineas">' + lineaHtml() + "</div>" +
    '<button type="button" class="chico" id="otra">+ Otro producto</button>' +
    '<p class="ayuda">El precio se llena con el de la página: cambialo si acordaron otro.</p>' +
    "<h3>Entrega</h3>" +
    '<div class="dos"><div><label>Envío</label><select id="envio">' + opciones(datos.envios, datos.envios[datos.envios.length - 1]) + "</select></div>" +
    '<div><label>Costo del envío</label><input id="costoEnvio" type="number" min="0" value="0"></div></div>' +
    '<label>Dirección (si se envía)</label><input id="direccion">' +
    '<label>¿Cuándo se entrega?</label><input id="entrega" placeholder="Ej.: Llega entre el 19 y el 22 de Noviembre.">' +
    "<h3>Pago</h3>" +
    '<div class="dos"><div><label>¿Cuánto pagó hoy?</label><input id="pago" type="number" min="0" value="0"></div>' +
    '<div><label>¿Cómo pagó?</label><select id="metodo">' + opciones(datos.metodos, datos.metodos[0]) + "</select></div></div>" +
    '<div class="dos"><div><label>Comprobante (opcional)</label><input id="referencia"></div>' +
    '<div><label>¿Cuándo paga el resto?</label><input id="saldoCuando" placeholder="Ej.: el 30 de Noviembre"></div></div>' +
    '<label>Notas (solo para ustedes)</label><input id="notas">' +
    '<div class="total" id="total"></div>' +
    '<p class="error" id="error"></p>' +
    '<button class="principal" id="guardar">Anotar venta</button>';

  const lineas = document.getElementById("lineas");
  lineas.addEventListener("input", (e) => {
    if (e.target.classList.contains("producto")) {
      const elegido = datos.productos.find((p) => p.nombre === e.target.value);
      const precio = e.target.closest(".linea").querySelector(".precio");
      if (elegido && !precio.value) precio.value = elegido.precio || "";
    }
    totalVenta();
  });
  lineas.addEventListener("click", (e) => {
    if (e.target.classList.contains("quitar") && document.querySelectorAll(".linea").length > 1) {
      e.target.closest(".linea").remove();
      totalVenta();
    }
  });
  document.getElementById("otra").onclick = () => { lineas.insertAdjacentHTML("beforeend", lineaHtml()); };
  ["costoEnvio", "pago"].forEach((id) => document.getElementById(id).addEventListener("input", totalVenta));
  totalVenta();

  document.getElementById("guardar").onclick = () => {
    const valor = (id) => document.getElementById(id).value;
    const elegidas = [];
    for (const l of document.querySelectorAll(".linea")) {
      const nombre = l.querySelector(".producto").value.trim();
      if (!nombre) continue;
      const producto = datos.productos.find((p) => p.nombre === nombre);
      if (!producto) { mostrarError("\\"" + nombre + "\\" no está en el Catálogo web. Elegilo de la lista."); return; }
      elegidas.push({ slug: producto.slug, nombre, cantidad: l.querySelector(".cantidad").value, precio: l.querySelector(".precio").value });
    }
    document.getElementById("guardar").disabled = true;
    document.getElementById("error").textContent = "";
    google.script.run.withSuccessHandler(mostrarResultado).withFailureHandler((e) => mostrarError(e.message)).anotarVentaWhatsapp({
      cliente: valor("cliente"), whatsapp: valor("whatsapp"), correo: valor("correo"), canal: valor("canal"),
      lineas: elegidas, envio: valor("envio"), costoEnvio: valor("costoEnvio"), direccion: valor("direccion"),
      entrega: valor("entrega"), pago: valor("pago"), metodo: valor("metodo"), referencia: valor("referencia"),
      saldoCuando: valor("saldoCuando"), notas: valor("notas"),
    });
  };
}

function pintarPago() {
  app.innerHTML =
    "<p><strong>" + esc(datos.numero) + "</strong> · " + esc(datos.cliente) + "</p>" +
    '<div class="total"><span>Total ' + colones(datos.total) + "</span><span>Pagado " + colones(datos.pagado) + " · Falta " + colones(datos.saldo) + "</span></div>" +
    (datos.saldo > 0
      ? '<div class="dos"><div><label>¿Cuánto pagó?</label><input id="monto" type="number" min="1" value="' + datos.saldo + '"></div>' +
        '<div><label>¿Cómo pagó?</label><select id="metodo">' + opciones(datos.metodos, datos.metodos[0]) + "</select></div></div>" +
        '<label>Comprobante (opcional)</label><input id="referencia">' +
        '<p class="error" id="error"></p><button class="principal" id="guardar">Anotar pago</button>'
      : "<p>Este pedido ya está pagado.</p>");
  const boton = document.getElementById("guardar");
  if (!boton) return;
  boton.onclick = () => {
    boton.disabled = true;
    google.script.run.withSuccessHandler(mostrarResultado).withFailureHandler((e) => mostrarError(e.message)).anotarPagoDePedido({
      numero: datos.numero, monto: document.getElementById("monto").value,
      metodo: document.getElementById("metodo").value, referencia: document.getElementById("referencia").value,
    });
  };
}

if (modo === "venta") pintarVenta();
else if (modo === "pago") pintarPago();
else mostrarResultado(datos);
</script></body></html>`;
