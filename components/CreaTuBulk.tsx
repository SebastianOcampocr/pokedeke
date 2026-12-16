"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { agregarAlCarrito, cambiarCantidad, useCarrito } from "@/lib/carrito";
import { colones } from "@/lib/formato";
import {
  cartasDelBulk,
  coincide,
  PRODUCTOS,
  siglaDeCondicion,
  TIPOS_ENERGIA,
  type Producto,
} from "@/lib/productos";
import { sonar } from "@/lib/sonido";
import {
  conDatosVivos,
  useInventarioVivo,
  useOfertaBulk,
  type Oferta,
} from "@/lib/vivo";
import { volarAlCarrito } from "@/lib/volar";
import { FotoProducto } from "./FotoProducto";
import { IconoCheque, IconoMas } from "./Iconos";
import { IconoTipo } from "./IconoTipo";

const POR_TANDA = 30;

const ORDENES = [
  { id: "nuevo", texto: "Lo más nuevo" },
  { id: "nombre", texto: "Nombre, de la A a la Z" },
  { id: "coleccion", texto: "Por colección" },
];

/** "₡1 500" para 5, "₡3 000" para 10: lo que paga con la oferta. */
const ejemplos = (oferta: Oferta) =>
  [oferta.desde, oferta.desde * 2, oferta.desde * 4].map((cartas) => ({
    cartas,
    total: cartas * oferta.precio,
  }));

/**
 * Las cartas del bulk que hoy se pueden comprar. Con la oferta de la hoja manda
 * su lista; sin respuesta todavía, la regla de lib/productos.ts.
 */
function useCartasDelBulk() {
  const vivo = useInventarioVivo();
  const oferta = useOfertaBulk();
  const cartas = useMemo(() => {
    const anunciadas = oferta ? new Set(oferta.slugs) : null;
    const lista = anunciadas
      ? PRODUCTOS.filter((producto) => anunciadas.has(producto.slug))
      : cartasDelBulk();
    return lista
      .map((producto) => conDatosVivos(producto, vivo))
      .filter((producto) => producto.stock > 0);
  }, [oferta, vivo]);
  return { cartas, oferta, cargando: vivo === null };
}

export function CreaTuBulk() {
  const { cartas, oferta, cargando } = useCartasDelBulk();
  const { lineas } = useCarrito();
  const [busqueda, setBusqueda] = useState("");
  const [tipo, setTipo] = useState("");
  const [coleccion, setColeccion] = useState("");
  const [orden, setOrden] = useState("nuevo");
  const [tanda, setTanda] = useState({ clave: "", cantidad: POR_TANDA });

  // Lo que ya va en el carrito y cuenta para el bulk.
  const delBulk = useMemo(() => {
    const slugs = new Set(oferta ? oferta.slugs : cartas.map((carta) => carta.slug));
    return lineas.filter((linea) => slugs.has(linea.producto.slug));
  }, [lineas, oferta, cartas]);
  const llevas = delBulk.reduce((suma, linea) => suma + linea.cantidad, 0);
  const totalBulk = delBulk.reduce(
    (suma, linea) => suma + linea.precio * linea.cantidad,
    0,
  );
  const enCarrito = useMemo(
    () => new Map(lineas.map((linea) => [linea.producto.slug, linea.cantidad])),
    [lineas],
  );

  const colecciones = useMemo(
    () =>
      [...new Set(cartas.map((carta) => carta.carta?.coleccion ?? ""))]
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b, "es")),
    [cartas],
  );
  const tipos = useMemo(
    () => TIPOS_ENERGIA.filter((opcion) => cartas.some((carta) => carta.tipo === opcion)),
    [cartas],
  );

  const resultados = useMemo(() => {
    const filtradas = cartas.filter(
      (carta) =>
        (!tipo || carta.tipo === tipo) &&
        (!coleccion || carta.carta?.coleccion === coleccion) &&
        coincide(carta, busqueda),
    );
    return filtradas.sort((a, b) => {
      if (orden === "nombre") return a.nombre.localeCompare(b.nombre, "es");
      if (orden === "coleccion") {
        return (
          (a.carta?.coleccion ?? "").localeCompare(b.carta?.coleccion ?? "", "es") ||
          a.nombre.localeCompare(b.nombre, "es")
        );
      }
      return b.orden - a.orden;
    });
  }, [cartas, tipo, coleccion, busqueda, orden]);

  const clave = [busqueda, tipo, coleccion, orden].join("|");
  const cantidad = tanda.clave === clave ? tanda.cantidad : POR_TANDA;
  const visibles = resultados.slice(0, cantidad);
  const restantes = resultados.length - visibles.length;
  const hayFiltros = Boolean(busqueda || tipo || coleccion);

  // Completa lo que falta para la oferta con cartas al azar que todavía no lleva.
  const faltan = oferta ? Math.max(oferta.desde - llevas, 0) : 0;
  function completarAlAzar() {
    const libres = cartas.filter((carta) => !enCarrito.has(carta.slug));
    const elegidas = [...libres]
      .sort(() => Math.random() - 0.5)
      .slice(0, faltan);
    elegidas.forEach((carta) => agregarAlCarrito(carta, 1, { contar: false }));
    if (elegidas.length > 0) sonar("sello");
  }

  return (
    <div className="flex flex-col gap-6">
      <ComoFunciona
        oferta={oferta}
        cargando={cargando}
        alArmar={
          llevas === 0 && faltan > 0 && cartas.length >= faltan ? completarAlAzar : undefined
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1.5fr)_minmax(0,1fr)]">
        <div>
          <label htmlFor="bulk-busqueda" className="rotulo-campo">
            Buscar
          </label>
          <input
            id="bulk-busqueda"
            type="search"
            className="campo"
            placeholder="Pikachu, Eevee, Destined Rivals…"
            value={busqueda}
            onChange={(evento) => setBusqueda(evento.target.value)}
          />
        </div>
        <div>
          <label htmlFor="bulk-coleccion" className="rotulo-campo">
            Colección
          </label>
          <select
            id="bulk-coleccion"
            className="campo"
            value={coleccion}
            onChange={(evento) => setColeccion(evento.target.value)}
          >
            <option value="">Todas las colecciones</option>
            {colecciones.map((opcion) => (
              <option key={opcion} value={opcion}>
                {opcion}
              </option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-2 lg:col-span-1">
          <label htmlFor="bulk-orden" className="rotulo-campo">
            Ordenar por
          </label>
          <select
            id="bulk-orden"
            className="campo"
            value={orden}
            onChange={(evento) => setOrden(evento.target.value)}
          >
            {ORDENES.map((opcion) => (
              <option key={opcion.id} value={opcion.id}>
                {opcion.texto}
              </option>
            ))}
          </select>
        </div>
      </div>

      {tipos.length > 1 ? (
        <nav
          aria-label="Tipo de energía"
          className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:overflow-visible md:px-0"
        >
          {tipos.map((opcion) => (
            <button
              key={opcion}
              type="button"
              className="chip gap-2 pl-2"
              aria-pressed={tipo === opcion}
              onClick={() => setTipo((actual) => (actual === opcion ? "" : opcion))}
            >
              <IconoTipo tipo={opcion} tamano={26} />
              {opcion}
            </button>
          ))}
        </nav>
      ) : null}

      <div className="flex min-h-11 items-center justify-between gap-3">
        <p aria-live="polite" className="font-bold">
          {resultados.length === 1 ? "1 carta" : `${resultados.length} cartas`}
        </p>
        {hayFiltros ? (
          <button
            type="button"
            className="min-h-11 font-bold text-azul underline"
            onClick={() => {
              setBusqueda("");
              setTipo("");
              setColeccion("");
            }}
          >
            Limpiar filtros
          </button>
        ) : null}
      </div>

      {visibles.length > 0 ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 lg:grid-cols-5">
          {visibles.map((carta) => (
            <CartaDelBulk
              key={carta.slug}
              carta={carta}
              cantidad={enCarrito.get(carta.slug) ?? 0}
              oferta={oferta}
              conOferta={Boolean(oferta && llevas >= oferta.desde)}
            />
          ))}
        </ul>
      ) : (
        <div className="marco bg-crema p-6">
          <p className="font-display text-xl text-azul">
            {cartas.length === 0 && !cargando ? "Se acabó el bulk por hoy" : "No hallamos esa carta"}
          </p>
          <p className="mt-2">
            {cartas.length === 0 && !cargando
              ? "Estamos subiendo más cartas. Mientras tanto, date una vuelta por el catálogo."
              : "Probá con otra palabra o quitá algún filtro."}{" "}
            <Link href="/catalogo?categoria=Carta%20suelta%20(single)" className="font-bold text-azul underline">
              Ver todas las cartas sueltas
            </Link>
          </p>
        </div>
      )}

      {restantes > 0 ? (
        <button
          type="button"
          className="boton boton-amarillo w-full"
          onClick={() => setTanda({ clave, cantidad: cantidad + POR_TANDA })}
        >
          Ver más cartas ({restantes})
        </button>
      ) : null}

      <ContadorBulk
        oferta={oferta}
        llevas={llevas}
        total={totalBulk}
        faltan={faltan}
        alCompletar={completarAlAzar}
        puedeCompletar={
          faltan > 0 &&
          cartas.filter((carta) => !enCarrito.has(carta.slug)).length >= faltan
        }
      />
    </div>
  );
}

/** La explicación de arriba, con los números de la oferta que anuncia la hoja. */
function ComoFunciona({
  oferta,
  cargando,
  alArmar,
}: {
  oferta: Oferta | null;
  cargando: boolean;
  /** Arma el bulk con cartas al azar. Solo si todavía no lleva ninguna. */
  alArmar?: () => void;
}) {
  if (cargando) {
    return (
      <div className="marco bg-crema p-4 md:p-5">
        <p className="font-bold">Revisando los precios del bulk…</p>
      </div>
    );
  }
  if (!oferta) {
    return (
      <div className="marco bg-crema p-4 md:p-5">
        <p className="font-display text-xl text-azul">El precio por cantidad se activa muy pronto</p>
        <p className="mt-1 leading-snug font-medium">
          Por ahora cada carta va a su precio normal. Ya podés ir escogiendo:
          si querés llevarte varias, escribinos y te ayudamos.
        </p>
      </div>
    );
  }
  return (
    <div className="marco flex flex-col gap-4 bg-crema p-4 md:flex-row md:items-center md:justify-between md:p-5">
      <div className="flex max-w-xl flex-col gap-1">
        <p className="font-display text-xl leading-tight text-azul md:text-2xl">
          Desde {oferta.desde} cartas, cada una a {colones(oferta.precio)}
        </p>
        <p className="leading-snug font-medium">
          Escogé las cartas que querás de esta sección y mezclá colecciones como
          te dé la gana. Con {oferta.desde} o más, el carrito te las cobra a{" "}
          {colones(oferta.precio)} cada una.
        </p>
        {alArmar ? (
          <button
            type="button"
            className="mt-1 w-fit min-h-11 text-left font-bold text-azul underline underline-offset-2"
            onClick={alArmar}
          >
            ¿Con prisa? Armalo al azar con {oferta.desde} cartas
          </button>
        ) : null}
      </div>
      <ul className="flex shrink-0 gap-2" aria-label="Ejemplos de precio">
        {ejemplos(oferta).map(({ cartas, total }) => (
          <li
            key={cartas}
            className="flex min-w-20 flex-col items-center rounded-md border-2 border-tinta bg-white px-3 py-2 text-center"
          >
            <span className="text-sm font-bold">{cartas} cartas</span>
            <span className="font-extrabold text-azul">{colones(total)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function CartaDelBulk({
  carta,
  cantidad,
  oferta,
  conOferta,
}: {
  carta: Producto;
  cantidad: number;
  oferta: Oferta | null;
  /** Ya lleva las suficientes: se ve el precio de bulk. */
  conOferta: boolean;
}) {
  const enlace = `/producto/${carta.slug}`;
  const lleno = cantidad >= carta.stock;
  const condicion = siglaDeCondicion(carta);
  const detalle = [carta.carta?.coleccion, carta.idioma === "Otro" ? "" : carta.idioma, condicion]
    .filter(Boolean)
    .join(" · ");

  return (
    <li
      className={`marco flex flex-col overflow-hidden ${cantidad > 0 ? "outline-3 outline-offset-2 outline-verde" : ""}`}
    >
      <Link
        href={enlace}
        tabIndex={-1}
        aria-hidden="true"
        data-foto-tarjeta=""
        className="relative block aspect-[5/7] bg-white"
      >
        <FotoProducto
          producto={carta}
          alt=""
          sizes="(min-width: 1024px) 200px, (min-width: 640px) 30vw, 45vw"
          className="p-1.5"
        />
        {cantidad > 0 ? (
          <span className="absolute top-1.5 left-1.5 flex items-center gap-1 rounded-md border-2 border-tinta bg-verde px-1.5 py-0.5 text-xs font-extrabold text-white">
            <IconoCheque tamano={14} />
            {cantidad > 1 ? `${cantidad} en tu bulk` : "En tu bulk"}
          </span>
        ) : null}
      </Link>
      <div className="flex grow flex-col gap-1 border-t-2 border-tinta p-2">
        <Link
          href={enlace}
          className="line-clamp-2 text-sm leading-tight font-extrabold underline-offset-2 hover:underline"
        >
          {carta.nombre}
        </Link>
        {detalle ? <p className="line-clamp-1 text-xs text-gris">{detalle}</p> : null}
        <div className="mt-auto flex items-end justify-between gap-1 pt-1">
          <p className="flex flex-col leading-tight">
            {conOferta && oferta ? (
              <>
                <span className="text-[17px] font-extrabold text-verde-oscuro">
                  {colones(oferta.precio)}
                </span>
                <s className="text-xs text-gris">{colones(carta.precio)}</s>
              </>
            ) : (
              <>
                <span className="text-[17px] font-extrabold text-azul">
                  {colones(carta.precio)}
                </span>
                {oferta ? (
                  <span className="text-xs font-bold text-verde-oscuro">
                    {colones(oferta.precio)} desde {oferta.desde}
                  </span>
                ) : null}
              </>
            )}
          </p>
          <div className="flex gap-1">
            {cantidad > 0 ? (
              <button
                type="button"
                className="boton-mas bg-white"
                aria-label={`Quitar ${carta.nombre} de tu bulk`}
                onClick={() => cambiarCantidad(carta, cantidad - 1)}
              >
                <span aria-hidden="true" className="text-2xl leading-none font-extrabold">
                  −
                </span>
              </button>
            ) : null}
            {cantidad === 0 || !lleno ? (
              <button
                type="button"
                className="boton-mas"
                aria-label={`Agregar ${carta.nombre} a tu bulk`}
                onClick={(evento) => {
                  const foto = evento.currentTarget
                    .closest("li")
                    ?.querySelector<HTMLElement>("[data-foto-tarjeta]");
                  agregarAlCarrito(carta, 1);
                  volarAlCarrito(foto);
                  sonar("sello");
                }}
              >
                <IconoMas tamano={20} />
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </li>
  );
}

/** La barra de abajo: cuántas lleva, cuántas le faltan y el total del bulk. */
function ContadorBulk({
  oferta,
  llevas,
  total,
  faltan,
  alCompletar,
  puedeCompletar,
}: {
  oferta: Oferta | null;
  llevas: number;
  total: number;
  faltan: number;
  alCompletar: () => void;
  puedeCompletar: boolean;
}) {
  // Sin cartas todavía, lo explica el cuadro de arriba: la barra no tapa nada.
  if (llevas === 0) return null;
  const ranuras = oferta?.desde ?? 0;

  let mensaje: React.ReactNode;
  if (!oferta) {
    mensaje = `Llevás ${llevas === 1 ? "1 carta" : `${llevas} cartas`}: ${colones(total)}`;
  } else if (faltan > 0) {
    mensaje = (
      <>
        Llevás {llevas}. {faltan === 1 ? "Te falta 1" : `Te faltan ${faltan}`} para
        que cada una te quede en <strong>{colones(oferta.precio)}</strong>
      </>
    );
  } else {
    mensaje = (
      <>
        ¡Listo! {llevas} cartas a {colones(oferta.precio)}:{" "}
        <strong>{colones(total)}</strong>
      </>
    );
  }

  return (
    <div className="contador-bulk">
      <div className="flex min-w-0 grow flex-col gap-1.5">
        {ranuras > 0 ? (
          <span className="flex gap-1" aria-hidden="true">
            {Array.from({ length: ranuras }, (_, indice) => (
              <span
                key={indice}
                className="ranura-bulk"
                data-llena={indice < llevas ? "" : undefined}
              />
            ))}
          </span>
        ) : null}
        <p role="status" className="text-[15px] leading-snug font-semibold">
          {mensaje}
        </p>
        {puedeCompletar ? (
          <button
            type="button"
            className="w-fit text-left text-sm font-bold underline underline-offset-2"
            onClick={alCompletar}
          >
            Completalo con {faltan === 1 ? "1 carta" : `${faltan} cartas`} al azar
          </button>
        ) : null}
      </div>
      <Link href="/carrito" className="boton boton-chico boton-amarillo shrink-0">
        Ver carrito
      </Link>
    </div>
  );
}

/** La invitación de la portada. El precio sale solo si la hoja anuncia la oferta. */
export function BandaBulk() {
  const oferta = useOfertaBulk();
  // Cuatro cartas con foto para el abanico: siempre las mismas en servidor y teléfono.
  const abanico = useMemo(
    () =>
      cartasDelBulk()
        .filter((carta) => carta.fotos.length > 0)
        .sort((a, b) => b.orden - a.orden)
        .slice(0, 4),
    [],
  );
  if (abanico.length === 0) return null;

  return (
    <Link
      href="/bulk"
      className="marco tarjeta group flex items-center gap-4 overflow-hidden bg-azul p-4 text-white max-[359px]:flex-col max-[359px]:items-start md:gap-7 md:px-7"
    >
      <span className="relative block h-24 w-32 shrink-0 md:h-32 md:w-44" aria-hidden="true">
        {abanico.map((carta, indice) => (
          <span
            key={carta.slug}
            className="absolute top-0 left-1/2 block aspect-[5/7] h-full overflow-hidden rounded-[5px] border-2 border-tinta bg-white"
            style={{
              rotate: `${(indice - 1.5) * 10}deg`,
              translate: `calc(-50% + ${(indice - 1.5) * 10}px) ${Math.abs(indice - 1.5) * 4}px`,
              zIndex: indice,
            }}
          >
            <FotoProducto producto={carta} alt="" sizes="90px" className="p-0.5" />
          </span>
        ))}
      </span>
      <span className="flex grow flex-col gap-1">
        <span className="font-display text-[22px] leading-none md:text-4xl">
          Creá tu bulk
        </span>
        <span className="text-[15px] leading-snug font-medium md:text-[17px]">
          {oferta
            ? `Escogé ${oferta.desde} o más cartas sueltas y cada una te queda en ${colones(oferta.precio)}.`
            : "Escogé tus cartas sueltas favoritas, una por una."}
        </span>
      </span>
      <span className="boton boton-amarillo hidden shrink-0 md:inline-flex">
        Armar mi bulk
      </span>
    </Link>
  );
}
