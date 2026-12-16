"use client";

import { useMemo, useSyncExternalStore } from "react";
import { buscarProducto, type Estado, type Producto } from "./productos";
import { PEDIDOS_ESPECIALES, PEDIDOS_URL, TIENDA_ABIERTA } from "./tienda";

type Inventario = Record<
  string,
  {
    stock: number;
    precio: number;
    /** Solo con precio de oferta: el precio normal, que la página tacha. */
    precioAntes?: number;
    peso?: number;
    estado?: Estado;
    entrega?: string;
  }
>;

/** Precio especial por llevar varias unidades. La anuncia la hoja, que es la que cobra. */
export type Oferta = {
  /** "bulk" es Creá tu bulk. Un servidor viejo no lo manda. */
  id?: string;
  nombre: string;
  /** Lo que dicen el pedido y los correos ("del bulk"). La página no lo usa. */
  rotulo?: string;
  /** Para escribir "cada una" en vez de "cada uno". */
  femenino?: boolean;
  desde: number;
  precio: number;
  slugs: string[];
  /** Lo que se escribe en el buscador del catálogo para encontrarlos. */
  buscar?: string;
  /** Página propia de la oferta, como /bulk. Manda sobre `buscar`. */
  enlace?: string;
};

export const ID_BULK = "bulk";

/** "cada uno" o "cada una", según la oferta. */
export const cadaUno = (oferta: Pick<Oferta, "femenino">) =>
  oferta.femenino ? "cada una" : "cada uno";

/** A dónde manda "Ver cuáles hay" de una oferta. */
export function enlaceDeOferta(oferta: Oferta) {
  if (oferta.enlace) return oferta.enlace;
  return oferta.buscar ? `/catalogo?q=${encodeURIComponent(oferta.buscar)}` : "";
}

/**
 * Solo para revisar el bulk en la dirección de prueba antes de pegar el script:
 * con NEXT_PUBLIC_BULK_DE_PRUEBA=si y la tienda en demo (sin cobrar nada), la
 * página arma la oferta con la misma regla que Pedidos.gs. En pokedeke.store
 * nunca corre: ahí la oferta siempre la anuncia la hoja.
 */
const BULK_DE_PRUEBA =
  process.env.NEXT_PUBLIC_BULK_DE_PRUEBA === "si" && !TIENDA_ABIERTA;

function bulkDePrueba(productos: Inventario): Oferta {
  return {
    id: ID_BULK,
    nombre: "cartas del bulk",
    femenino: true,
    enlace: "/bulk",
    desde: 5,
    precio: 300,
    slugs: Object.entries(productos)
      .filter(
        ([slug, dato]) =>
          buscarProducto(slug)?.categoria === "Carta suelta (single)" &&
          dato.estado === "Disponible" &&
          dato.precio <= 500 &&
          dato.precio > 300,
      )
      .map(([slug]) => slug),
  };
}

const SIN_OFERTAS: Oferta[] = [];

/** Cada cuánto se pregunta mientras la pestaña esté a la vista. */
const CADA_MILISEGUNDOS = 15_000;

let inventario: Inventario | null = null;
let ofertas = SIN_OFERTAS;
/** Con esto la hoja responde "igual" y no repite todo el inventario. */
let version = "";
let reloj: number | undefined;
const oyentes = new Set<() => void>();

/** La página armada puede tener minutos de atraso: esto trae el dato de la hoja. */
export async function refrescarInventario() {
  if (!PEDIDOS_URL) return;
  try {
    const consulta = new URLSearchParams({ accion: "stock", version });
    const respuesta = await fetch(`${PEDIDOS_URL}?${consulta}`);
    const datos = await respuesta.json();
    if (!datos.ok || datos.igual || !datos.productos) return;
    inventario = datos.productos as Inventario;
    ofertas = Array.isArray(datos.ofertas)
      ? (datos.ofertas as Oferta[])
      : SIN_OFERTAS;
    if (BULK_DE_PRUEBA && !ofertas.some((oferta) => oferta.id === ID_BULK)) {
      ofertas = [...ofertas, bulkDePrueba(inventario)];
    }
    version = datos.version ?? "";
    oyentes.forEach((oyente) => oyente());
  } catch {
    // Sin conexión se queda lo último que hubo. Al pedir, la hoja revisa igual.
  }
}

function alVolverALaPestana() {
  if (document.visibilityState === "visible") void refrescarInventario();
}

function suscribir(oyente: () => void) {
  oyentes.add(oyente);
  if (oyentes.size === 1) {
    void refrescarInventario();
    reloj = window.setInterval(alVolverALaPestana, CADA_MILISEGUNDOS);
    document.addEventListener("visibilitychange", alVolverALaPestana);
  }
  return () => {
    oyentes.delete(oyente);
    if (oyentes.size === 0) {
      window.clearInterval(reloj);
      document.removeEventListener("visibilitychange", alVolverALaPestana);
    }
  };
}

const leer = () => inventario;
const leerEnServidor = () => null;

export function useInventarioVivo() {
  return useSyncExternalStore(suscribir, leer, leerEnServidor);
}

const leerOfertas = () => ofertas;
const sinOfertas = () => SIN_OFERTAS;

/** Sin respuesta de la hoja no hay ofertas: así nunca se muestra un precio que no se cobra. */
export function useOfertasVivas() {
  return useSyncExternalStore(suscribir, leerOfertas, sinOfertas);
}

/**
 * La oferta de un producto, solo si en este momento alcanza el stock para
 * llegar a la cantidad que pide. Si no, sería prometer algo imposible.
 */
export function useOfertaDe(slug: string) {
  const vivo = useInventarioVivo();
  const vigentes = useOfertasVivas();
  return useMemo(() => {
    const oferta = vigentes.find((opcion) => opcion.slugs.includes(slug));
    if (!oferta || !vivo) return null;
    const hay = oferta.slugs.reduce(
      (suma, otro) => suma + (vivo[otro]?.stock ?? 0),
      0,
    );
    return hay >= oferta.desde ? oferta : null;
  }, [slug, vivo, vigentes]);
}

/** Lo que ya no sale en la hoja se trata como agotado. */
export function conDatosVivos(producto: Producto, vivo: Inventario | null): Producto {
  if (!vivo) return producto;
  const dato = vivo[producto.slug];
  if (!dato) return { ...producto, stock: 0 };
  // Un servidor viejo no manda el estado: se queda el de la página, y lo que
  // la página sabe que no se vende sigue sin venderse.
  const estado = dato.estado ?? producto.estado;
  const seVende = Boolean(dato.estado) || !estado || estado === "Disponible";
  // Si la página tiene el pago anticipado apagado, el pedido especial no se ofrece
  // aunque la hoja lo tenga encendido.
  if (estado === "Pedido especial" && !PEDIDOS_ESPECIALES) {
    return { ...producto, estado: "Por consultar" as const, stock: 0, precio: dato.precio, precioAntes: undefined };
  }
  return {
    ...producto,
    stock: seVende ? dato.stock : 0,
    precio: dato.precio,
    // El tachado lo manda la hoja, que es la que cobra: un servidor viejo no lo manda
    // y entonces no se muestra, aunque la página lo traiga de cuando se armó.
    precioAntes:
      dato.precioAntes && dato.precioAntes > dato.precio ? dato.precioAntes : undefined,
    peso: dato.peso,
    estado,
    entrega: dato.entrega ?? (estado === "Pedido especial" ? producto.entrega : undefined),
  };
}

/** Lo agotado siempre va de último, con el stock de este momento. */
export function useAgotadosAlFinal(productos: Producto[]) {
  const vivo = useInventarioVivo();
  return useMemo(() => {
    const quedan = (producto: Producto) =>
      conDatosVivos(producto, vivo).stock > 0;
    return [
      ...productos.filter(quedan),
      ...productos.filter((producto) => !quedan(producto)),
    ];
  }, [productos, vivo]);
}

export function useProductoVivo(producto: Producto) {
  const vivo = useInventarioVivo();
  return useMemo(() => conDatosVivos(producto, vivo), [producto, vivo]);
}

/** La oferta del bulk tal como la anuncia la hoja, o null si hoy no está. */
export function useOfertaBulk() {
  const vigentes = useOfertasVivas();
  return useMemo(
    () => vigentes.find((oferta) => oferta.id === ID_BULK) ?? null,
    [vigentes],
  );
}
