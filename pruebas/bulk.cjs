// Creá tu bulk: la oferta por cantidad de las cartas sueltas de ₡500 o menos.
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
let ok = 0;
const prueba = (nombre, fn) => { fn(); ok += 1; console.log("✓", nombre); };

// [id, producto, categoría, stock, sugerido, venta, extra]
const PRODUCTOS = [
  ["C001", "Pikachu #001 (Set A)", "Carta suelta (single)", 3, 500],
  ["C002", "Eevee #002 (Set A)", "Carta suelta (single)", 1, 500],
  ["C003", "Charmander #003 (Set B)", "Carta suelta (single)", 2, 500],
  ["C004", "Rayquaza #004 (Set B)", "Carta suelta (single)", 1, 800],
  ["C005", "Mew #005 (Set C)", "Carta suelta (single)", 1, 500, "", { estado: "En camino" }],
  ["C006", "Sobre de 500", "Booster pack", 5, 500],
  ["C007", "Snorlax #007 (Set C)", "Carta suelta (single)", 2, 1000, "", { oferta: 450 }],
  ["C008", "Ditto #008 (Set C)", "Carta suelta (single)", 0, 500],
  ["C009", "Mewtwo #009 (Set D)", "Carta suelta (single)", 1, 500, 2000],
  ...[24, 37, 39, 49, 52].map((numero, indice) => [`C1${indice}`, `Pikachu #0${numero} (30th Celebration)`, "Carta suelta (single)", 1, 800]),
];
const archivo = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "bulk-")), "productos.json");
fs.writeFileSync(archivo, JSON.stringify(PRODUCTOS));
process.env.HOJA_PRODUCTOS = archivo;
const { nuevaHoja } = require("./hoja-falsa.cjs");

// Cada prueba con su hoja: un pedido aparta stock y le cambiaría el inventario a la siguiente.
const tienda = () => {
  const m = nuevaHoja();
  return {
    stock: () => JSON.parse(m.get({ accion: "stock" }).t),
    pedido: (lineas) => m.post({ accion: "pedido", cliente: "Ana Pérez", whatsapp: "8888-1234", correo: "ana@ejemplo.cr", envio: "retiro-omni", lineas }),
  };
};
const bulkDe = (respuesta) => respuesta.ofertas.find((oferta) => oferta.id === "bulk");

prueba("la hoja anuncia el bulk con las sueltas de ₡500 o menos que están Disponibles", () => {
  const bulk = bulkDe(tienda().stock());
  assert.ok(bulk, "no salió la oferta del bulk");
  assert.deepStrictEqual(
    [bulk.desde, bulk.precio, bulk.enlace, bulk.femenino, bulk.nombre],
    [5, 300, "/bulk", true, "cartas del bulk"],
  );
  assert.deepStrictEqual(bulk.slugs.sort(), [
    "charmander-003-set-b",
    "eevee-002-set-a",
    "pikachu-001-set-a",
    "snorlax-007-set-c",
  ]);
});

prueba("con 4 cartas del bulk se cobran a su precio normal", () => {
  const r = tienda().pedido([{ slug: "pikachu-001-set-a", cantidad: 3 }, { slug: "eevee-002-set-a", cantidad: 1 }]);
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.strictEqual(r.subtotal, 2000);
  assert.ok(r.lineas.every((linea) => !linea.oferta));
});

prueba("con 5 cartas del bulk cada una queda en ₡300 (₡1 500)", () => {
  const r = tienda().pedido([
    { slug: "pikachu-001-set-a", cantidad: 3 },
    { slug: "eevee-002-set-a", cantidad: 1 },
    { slug: "charmander-003-set-b", cantidad: 1 },
  ]);
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.strictEqual(r.subtotal, 1500);
  assert.strictEqual(r.total, 1500);
  assert.ok(r.lineas.every((linea) => linea.precio === 300 && linea.precioNormal === 500 && linea.oferta === "del bulk"));
});

prueba("las cartas más caras van a su precio aunque el bulk aplique", () => {
  const r = tienda().pedido([
    { slug: "pikachu-001-set-a", cantidad: 3 },
    { slug: "charmander-003-set-b", cantidad: 2 },
    { slug: "rayquaza-004-set-b", cantidad: 1 },
  ]);
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.strictEqual(r.subtotal, 5 * 300 + 800);
  assert.strictEqual(r.lineas.find((linea) => linea.slug === "rayquaza-004-set-b").oferta, undefined);
});

prueba("una carta rebajada a ₡450 entra al bulk", () => {
  const r = tienda().pedido([{ slug: "pikachu-001-set-a", cantidad: 3 }, { slug: "snorlax-007-set-c", cantidad: 2 }]);
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.strictEqual(r.subtotal, 1500);
});

prueba("lo que no es carta suelta no cuenta para el bulk aunque cueste ₡500", () => {
  const r = tienda().pedido([
    { slug: "pikachu-001-set-a", cantidad: 3 },
    { slug: "eevee-002-set-a", cantidad: 1 },
    { slug: "sobre-de-500", cantidad: 1 },
  ]);
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.strictEqual(r.subtotal, 2500);
});

prueba("una carta con precio de venta mayor a ₡500 queda fuera del bulk", () => {
  const bulk = bulkDe(tienda().stock());
  assert.ok(!bulk.slugs.includes("mewtwo-009-set-d"));
});

prueba("la oferta de los Pikachus de 30th Celebration sigue igual y no se mezcla con el bulk", () => {
  const t = tienda();
  const ofertas = t.stock().ofertas;
  const pikachus = ofertas.find((oferta) => oferta.id === "pikachus-30th");
  assert.strictEqual(pikachus.slugs.length, 5);
  assert.ok(!bulkDe({ ofertas }).slugs.some((slug) => slug.includes("30th")), "los Pikachus de ₡800 no son del bulk");
  const r = t.pedido(pikachus.slugs.map((slug) => ({ slug, cantidad: 1 })));
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.strictEqual(r.subtotal, 5 * 750);
  assert.ok(r.lineas.every((linea) => linea.oferta === "Pikachus de 30th Celebration"));
});

prueba("el pedido y el correo dicen \"oferta del bulk\"", () => {
  const m = nuevaHoja();
  const r = m.post({ accion: "pedido", cliente: "Ana Pérez", whatsapp: "8888-1234", correo: "ana@ejemplo.cr", envio: "retiro-omni", lineas: [
    { slug: "pikachu-001-set-a", cantidad: 3 }, { slug: "eevee-002-set-a", cantidad: 1 }, { slug: "charmander-003-set-b", cantidad: 1 },
  ] });
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  const pedidos = m.hojas["Pedidos web"];
  const fila = Array.from({ length: 30 }, (_, i) => String(pedidos.leer(pedidos.getLastRow(), i + 1))).join(" | ");
  assert.match(fila, /oferta del bulk/);
  assert.ok(m.correos.some((correo) => /Oferta del bulk, antes ₡500/.test(correo.htmlBody || correo.body || "")), "ningún correo dice Oferta del bulk");
});

console.log(`\n${ok} pruebas del bulk bien`);
