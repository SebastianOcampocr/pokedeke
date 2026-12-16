import type { Metadata } from "next";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { BandaBulk } from "@/components/CreaTuBulk";
import { BotonGrupo, Cinta } from "@/components/Estructura";
import { FotoProducto } from "@/components/FotoProducto";
import { Deke } from "@/components/Deke";
import { Busca } from "@/components/Busca";
import { Letrero } from "@/components/Letrero";
import { RegaloNavidad, TextoNavidad } from "@/components/Navidad";
import { Opiniones } from "@/components/Opiniones";
import { ComoFunciona, ElMezzanine, QueBuscas } from "@/components/Marca";
import { Proximamente } from "@/components/Proximamente";
import { Revelar } from "@/components/Revelar";
import { SobreDibujo } from "@/components/SobreDibujo";
import { SoloAqui } from "@/components/SoloAqui";
import { RejillaProductos } from "@/components/TarjetaProducto";
import { Vitrina } from "@/components/Vitrina";
import {
  alcanza,
  cartasSueltas,
  categoriasConProducto,
  conFoto,
  destacados as elegirDestacados,
  disponibles,
  enCamino,
  novedadesVariadas,
  paraPresupuesto,
  porConsultar,
  PRESUPUESTOS,
  selladosDisponibles,
  type Producto,
} from "@/lib/productos";
import { masVistos } from "@/lib/extras";
import { INSTAGRAM, LEMA, SITIO, TIENDA } from "@/lib/tienda";
import { DatosEstructurados } from "@/components/DatosEstructurados";

export const metadata: Metadata = { alternates: { canonical: "/" } };

function Seccion({
  titulo,
  enlace,
  productos,
  texto,
  navidad,
  children,
}: {
  titulo: string;
  enlace: string;
  productos: Producto[];
  texto?: string;
  /** Título y texto que se ven en vez de los normales mientras es Navidad. */
  navidad?: { titulo: string; texto: string };
  /** Va debajo de los productos. */
  children?: ReactNode;
}) {
  if (productos.length === 0) return null;

  return (
    <section className="flex flex-col gap-5">
      <div className="flex items-center justify-between gap-4">
        <Revelar efecto="sello">
          <h2 className="titulo-seccion font-display text-[22px] text-rojo md:text-3xl">
            {navidad ? <TextoNavidad normal={titulo} navidad={navidad.titulo} /> : titulo}
          </h2>
        </Revelar>
        <Link
          href={enlace}
          className="min-h-11 content-center text-sm font-bold whitespace-nowrap text-azul underline-offset-4 hover:underline"
        >
          Ver todo
        </Link>
      </div>
      {texto ? (
        <p className="-mt-2 max-w-2xl leading-snug font-medium">
          {navidad ? <TextoNavidad normal={texto} navidad={navidad.texto} /> : texto}
        </p>
      ) : null}
      <RejillaProductos productos={productos} />
      {children}
    </section>
  );
}

// La del centro es lo más grande de la pantalla al abrir: es la que mide
// Cloudflare (LCP). Por eso sale primero, baja con prioridad y las otras dos
// esperan. `sizes` es el ancho real de la foto (la caja menos el p-2), para no
// bajar la versión de 640 px en los celulares.
const PIEZAS_HERO = [
  {
    clase: "size-[min(27vw,7rem)] -rotate-6 lg:size-36 xl:size-40",
    sizes: "(min-width: 1280px) 144px, (min-width: 1024px) 128px, 96px",
    retraso: "300ms",
    k: "22px",
  },
  {
    clase: "z-10 size-[min(36vw,9rem)] rotate-2 lg:size-48 xl:size-56",
    sizes: "(min-width: 1280px) 208px, (min-width: 1024px) 176px, 128px",
    retraso: "150ms",
    k: "10px",
    prioridad: true,
  },
  {
    clase: "size-[min(27vw,7rem)] rotate-6 lg:size-36 xl:size-44",
    sizes: "(min-width: 1280px) 160px, (min-width: 1024px) 128px, 96px",
    retraso: "420ms",
    k: "30px",
  },
];

/** Los tres productos con foto de mayor precio: el del centro es el más caro. */
function VitrinaHero() {
  const [centro, ...otros] = elegirDestacados(99)
    .filter(conFoto)
    .slice(0, 3);
  const orden = [otros[0], centro, otros[1]];

  return (
    <div
      data-paralaje=""
      className="relative flex items-end justify-center -space-x-3 pt-2 max-[319px]:scale-[0.85]"
    >
      {PIEZAS_HERO.map((pieza, indice) => {
        const producto = orden[indice];
        if (!producto) return null;
        return (
          <Link
            key={producto.slug}
            href={`/producto/${producto.slug}`}
            aria-label={producto.nombre}
            style={
              { "--retraso": pieza.retraso, "--k": pieza.k } as CSSProperties
            }
            className={`repartir marco shadow-dura block overflow-hidden p-2 ${pieza.clase}`}
          >
            <span className="brillo brillo-solo relative block size-full">
              <FotoProducto
                producto={producto}
                alt=""
                sizes={pieza.sizes}
                prioridad={pieza.prioridad}
              />
            </span>
          </Link>
        );
      })}
      {/* Deke va de último: -space-x-3 le mueve el margen a todos menos al último. */}
      <RegaloNavidad className="absolute -bottom-5 -left-1 z-20 h-11 -rotate-6 lg:-bottom-8 lg:-left-4 lg:h-16" />
      <Deke
        animo="guino"
        className="deke absolute -right-1 -bottom-6 z-20 h-14 lg:-right-3 lg:-bottom-9 lg:h-20"
      />
    </div>
  );
}

/** La invitación a abrir el sobre: lo más divertido de la página. */
function BandaSobre() {
  return (
    <Link
      href="/sobre"
      className="marco tarjeta group flex items-center gap-4 overflow-hidden bg-rojo p-4 text-white max-[319px]:flex-col max-[319px]:items-start md:gap-7 md:px-7"
    >
      <span className="brillo brillo-solo block w-20 shrink-0 -rotate-6 transition-transform group-hover:rotate-3 md:w-28">
        <SobreDibujo />
      </span>
      <span className="flex grow flex-col gap-1">
        <span className="font-display text-[22px] leading-none md:text-4xl">
          Abrí el sobre del día
        </span>
        <span className="text-[15px] leading-snug font-medium md:text-[17px]">
          Rasgalo, voltea las cartas y llená tu álbum.
        </span>
      </span>
      <span className="boton boton-amarillo hidden shrink-0 md:inline-flex">
        Probar suerte
      </span>
    </Link>
  );
}

export default function Inicio() {
  // Cuatro y no ocho: lo caro se ve, pero no ocupa toda la portada.
  const destacados = elegirDestacados(4);
  const porLlegar = enCamino().slice(0, 4);
  const consultables = porConsultar()
    .sort((a, b) => b.orden - a.orden)
    .slice(0, 4);
  const recientes = novedadesVariadas(4);
  // Sin repetir lo que ya sale más arriba.
  const vistos = masVistos(
    4,
    [...destacados, ...recientes].map((producto) => producto.slug),
  );
  const hayCartas = cartasSueltas().length > 0;

  // Por presupuesto: solo lo que hoy se puede comprar, sin repetir lo de arriba.
  // Una sección con menos de tres productos no sale.
  const yaSalio = new Set(
    [...destacados, ...recientes, ...vistos].map((producto) => producto.slug),
  );
  const sinRepetir = (lista: Producto[]) => {
    const libres = lista.filter((producto) => !yaSalio.has(producto.slug)).slice(0, 4);
    if (libres.length < 3) return [];
    libres.forEach((producto) => yaSalio.add(producto.slug));
    return libres;
  };
  const joyitas = sinRepetir(paraPresupuesto("joyitas", 12));
  const regalos = sinRepetir(paraPresupuesto("regalos", 12));
  const sellados = sinRepetir(selladosDisponibles().slice(0, 12));
  const presupuestos = PRESUPUESTOS.filter(
    (presupuesto) =>
      disponibles().filter((producto) => alcanza(presupuesto, producto)).length >= 3,
  );

  return (
    <>
      {/* Así Google muestra "Pokedeke" como nombre del sitio, no "pokedeke.store". */}
      <DatosEstructurados
        datos={{
          "@context": "https://schema.org",
          "@type": "WebSite",
          name: TIENDA.nombre,
          alternateName: [`${TIENDA.nombre} Store`, "Pokedeke TCG"],
          url: `${SITIO}/`,
        }}
      />
      <DatosEstructurados
        datos={{
          "@context": "https://schema.org",
          "@type": "Store",
          name: TIENDA.nombre,
          alternateName: [`${TIENDA.nombre} Store`, "Pokedeke TCG"],
          description: "Tienda de Pokémon TCG en Costa Rica: cartas sueltas, sobres, ETB y cajas en colones.",
          url: SITIO,
          logo: `${SITIO}/icono-512.png`,
          sameAs: [INSTAGRAM.enlace],
          email: TIENDA.correo,
          telephone: `+${TIENDA.whatsapp}`,
          currenciesAccepted: "CRC",
          paymentAccepted: "SINPE Móvil, tarjeta de débito o crédito (PayPal)",
          areaServed: { "@type": "Country", name: "Costa Rica" },
          address: { "@type": "PostalAddress", addressLocality: "San José", addressCountry: "CR" },
        }}
      />
      <section className="relative mx-auto grid w-full max-w-6xl items-center gap-8 px-4 pt-[60px] pb-7 md:grid-cols-2 md:py-10">
        <div className="absolute top-2 right-4 z-10 [--mecate:26px] md:top-9 md:[--mecate:54px] lg:right-[46%]">
          <Letrero />
        </div>
        <div className="flex flex-col gap-3.5">
          <p className="aparecer w-fit -rotate-1 rounded-md border-2 border-tinta bg-azul px-2.5 py-1 text-sm font-bold text-white">
            {LEMA}
          </p>
          <h1 className="titulo-rotulo font-display text-[46px] leading-none text-azul lg:text-7xl">
            <span className="sello inline-block">Cartas,</span>{" "}
            <span
              className="sello inline-block"
              style={{ animationDelay: "170ms" }}
            >
              sobres
            </span>{" "}
            <span
              className="sello inline-block"
              style={{ animationDelay: "340ms" }}
            >
              y cajas
            </span>
          </h1>
          <p
            className="aparecer max-w-md text-[17px] leading-snug font-medium"
            style={{ animationDelay: "200ms" }}
          >
            Desde cartas de ₡500 hasta cajas que no se consiguen en Costa Rica.
            Pagás por SINPE Móvil o con tarjeta y te lo mandamos a todo el país.
          </p>
          <div className="aparecer" style={{ animationDelay: "280ms" }}>
            <BotonGrupo className="w-full md:w-fit" />
          </div>
        </div>
        <VitrinaHero />
      </section>

      <Cinta />

      <div className="bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-10 px-4 py-6 md:py-10">
          <nav
            aria-label="Elegí una categoría"
            className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:overflow-visible md:px-0"
          >
            {categoriasConProducto().map((atajo) => (
              <Link
                key={atajo.categoria}
                href={`/catalogo?categoria=${encodeURIComponent(atajo.categoria)}`}
                className="chip"
              >
                {atajo.texto}
              </Link>
            ))}
            <Link href="/catalogo" className="chip">
              Ver todo
            </Link>
          </nav>

          <Seccion
            titulo="Destacados"
            enlace="/catalogo"
            productos={destacados}
          />
          <BandaBulk />
          {presupuestos.length > 1 ? (
            <section className="flex flex-col gap-3">
              <Revelar efecto="sello">
                <h2 className="titulo-seccion font-display text-[22px] text-rojo md:text-3xl">
                  ¿Cuánto querés gastar?
                </h2>
              </Revelar>
              <nav
                aria-label="Elegí un presupuesto"
                className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:overflow-visible md:px-0"
              >
                {presupuestos.map((presupuesto) => (
                  <Link
                    key={presupuesto.id}
                    href={`/catalogo?precio=${presupuesto.id}`}
                    className="chip"
                  >
                    {presupuesto.corto}
                  </Link>
                ))}
              </nav>
            </section>
          ) : null}
          <Seccion
            titulo="Joyitas hasta ₡5 000"
            enlace="/catalogo?precio=joyitas"
            productos={joyitas}
            texto="Para empezar la colección o darse un gusto sin gastar mucho."
          />
          {hayCartas ? <BandaSobre /> : null}
          <SoloAqui />
          <QueBuscas />
          <Busca origen="portada" />
          <Seccion
            titulo="Recién llegado"
            enlace="/catalogo"
            productos={recientes}
          />
          <Seccion
            titulo="Regalos de ₡10 000 a ₡25 000"
            enlace="/catalogo?precio=regalos"
            productos={regalos}
            texto="Ideas para regalar que ya están en el mezzanine."
            navidad={{
              titulo: "Regalos de Navidad de ₡10 000 a ₡25 000",
              texto: "Para dejar debajo del árbol: ya están en el mezzanine, listos para enviar.",
            }}
          />
          <Seccion
            titulo="Lo más visto"
            enlace="/catalogo"
            productos={vistos}
            texto="Lo que más está mirando la gente en la página."
          />
        </div>
      </div>

      <Vitrina />
      <ElMezzanine />

      <div className="bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-10 px-4 py-8 md:py-10">
          <Seccion
            titulo="Sellados disponibles"
            enlace="/catalogo?grupo=sellado&estado=Disponible"
            productos={sellados}
            texto="Cajas, bundles y sobres cerrados de fábrica, listos para enviar."
          />
          <Seccion
            titulo="En camino"
            enlace="/catalogo?estado=En%20camino"
            productos={porLlegar}
            texto="Ya los compramos y vienen para el mezzanine. Todavía no se pueden comprar: pedí que te avisemos cuando lleguen."
          />
          <Seccion
            titulo="Lo consultamos por vos"
            enlace="/catalogo?estado=Por%20consultar"
            productos={consultables}
            texto="No están en el mezzanine: son productos que podemos buscar, aquí o en Estados Unidos. Revisamos si se consiguen y te confirmamos disponibilidad y precio antes de que pagués nada."
          >
            <p className="font-medium">
              ¿Buscás otra cosa?{" "}
              <Link
                href="/busca"
                className="font-bold text-azul underline underline-offset-2"
              >
                Pedinos que la busquemos
              </Link>
              .
            </p>
          </Seccion>
          <Opiniones />
          <ComoFunciona />
          <Proximamente />
        </div>
      </div>

      <section className="border-t-3 border-tinta bg-amarillo">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 md:flex-row md:items-center md:justify-between">
          <h2 className="font-display text-[28px] leading-none text-azul">
            Lo nuevo sale primero en el grupo
          </h2>
          <BotonGrupo className="w-full md:w-fit" />
        </div>
      </section>
    </>
  );
}
