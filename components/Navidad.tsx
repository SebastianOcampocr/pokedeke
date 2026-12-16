"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLayoutEffect, useSyncExternalStore } from "react";
import { esNavidad } from "@/lib/tienda";

/*
 * La decoración de Navidad es una capa encima del rótulo: no cambia el amarillo
 * ni acomoda nada. Todo va siempre en el HTML y el CSS lo muestra solo con
 * `html[data-navidad]`, que pone el script de app/layout.tsx según la fecha del
 * teléfono. Lo que depende de la fecha exacta (la nieve, la cuenta de días) se
 * dibuja solo en el navegador, después de cargar.
 */

const nadaQueEscuchar = () => () => {};
const enElServidor = () => false;

/** ¿Es Navidad en este teléfono? En el servidor siempre dice que no. */
export function useNavidad() {
  return useSyncExternalStore(nadaQueEscuchar, esNavidad, enElServidor);
}

/** Copos repartidos a mano: posición, tamaño, duración, retraso y vaivén. */
const COPOS_FONDO = [
  [2, 7, 12, 0, 18], [6, 10, 15, 6, 26], [11, 6, 11, 3, 14], [15, 9, 14, 9, 22],
  [19, 5, 13, 1, 30], [24, 11, 16, 7, 16], [28, 6, 12, 4, 24], [33, 8, 17, 10, 20],
  [37, 5, 12, 2, 28], [42, 10, 14, 8, 18], [46, 6, 16, 5, 26], [51, 7, 11, 11, 14],
  [55, 9, 13, 3, 22], [60, 5, 15, 9, 30], [64, 11, 12, 6, 16], [69, 6, 17, 1, 24],
  [73, 8, 18, 13, 20], [78, 5, 19, 15, 28], [82, 10, 18, 12, 18], [87, 6, 20, 14, 22],
  [91, 9, 19, 16, 26], [96, 7, 18, 12, 14], [9, 8, 21, 17, 20], [31, 7, 22, 19, 24],
  [53, 9, 20, 18, 18], [75, 7, 21, 20, 22], [93, 10, 23, 21, 26], [44, 12, 24, 5, 30],
];

/** Pocos copos por encima de todo, para que se vea nevar también sobre lo blanco. */
const COPOS_FRENTE = [
  [4, 6, 16, 2, 22], [17, 7, 19, 9, 30], [29, 5, 14, 5, 18], [41, 6, 21, 13, 26],
  [56, 5, 17, 1, 20], [67, 7, 20, 11, 28], [79, 5, 15, 7, 16], [90, 6, 18, 15, 24],
  [12, 5, 22, 18, 20], [48, 5, 23, 20, 26], [72, 6, 21, 4, 22], [97, 5, 19, 12, 18],
];

// Aquí la nieve de encima no va: hay que leer números, pagar o trabajar tranquilo.
const SIN_NIEVE_ENCIMA = ["/carrito", "/pago", "/pagar", "/pedido", "/comprobante", "/panel", "/estudio"];

function Copos({ copos, clase }: { copos: number[][]; clase: string }) {
  return (
    <div className={clase} aria-hidden="true">
      {copos.map(([x, tamano, duracion, retraso, vaiven], indice) => (
        <span
          key={indice}
          style={
            {
              "--x": `${x}%`,
              "--t": `${tamano}px`,
              "--d": `${duracion}s`,
              "--r": `-${retraso}s`,
              "--s": `${indice % 2 ? -vaiven : vaiven}px`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}

/** La nieve que cae. Si el teléfono pide menos movimiento, no sale (CSS). */
export function Nieve() {
  const activa = useNavidad();
  const ruta = usePathname();

  // En desarrollo React le borra a <html> el atributo que puso el script: se repone.
  useLayoutEffect(() => {
    if (esNavidad()) document.documentElement.setAttribute("data-navidad", "");
  }, []);

  if (!activa) return null;
  const encima = !SIN_NIEVE_ENCIMA.some((opcion) => ruta.startsWith(opcion));
  return (
    <>
      <Copos copos={COPOS_FONDO} clase="nieve" />
      {encima ? <Copos copos={COPOS_FRENTE} clase="nieve nieve-frente" /> : null}
    </>
  );
}

/** Lo que dice el cintillo según el día: cuenta los días hasta Navidad. */
function saludoDelDia(hoy = new Date()) {
  const mes = hoy.getMonth();
  const dia = hoy.getDate();
  if (mes === 11 && dia < 24) return `¡Faltan ${25 - dia} días para Navidad!`;
  if (mes === 11 && dia === 24) return "¡Mañana es Navidad!";
  if (mes === 11 && dia === 25) return "¡Feliz Navidad!";
  if (mes === 11) return "¡Felices fiestas desde el mezzanine!";
  return `¡Feliz ${hoy.getFullYear()} desde el mezzanine!`;
}

const SALUDO = "¡Feliz Navidad desde el mezzanine!";
const saludoEnElServidor = () => SALUDO;
const saludoEnElNavegador = () => (esNavidad() ? saludoDelDia() : SALUDO);

/** La franja de arriba en Navidad. Fuera de temporada no se ve ni la leen los lectores de pantalla. */
export function CintilloNavidad() {
  const saludo = useSyncExternalStore(nadaQueEscuchar, saludoEnElNavegador, saludoEnElServidor);
  return (
    <Link href="/bulk" className="cintillo-navidad">
      <span className="cintillo-estrella" aria-hidden="true">
        ★
      </span>
      <span>
        {saludo}{" "}
        <span className="font-extrabold whitespace-nowrap underline underline-offset-2">
          Creá tu bulk de cartas →
        </span>
      </span>
      <span className="cintillo-estrella max-sm:hidden" aria-hidden="true">
        ★
      </span>
    </Link>
  );
}

// 26 px cada uno: alcanzan para pantallas de casi 3 000 px; lo que sobra se recorta.
const FOCOS = 110;

/** La guirnalda con luces que cuelga del toldo. */
export function LucesNavidad() {
  return (
    <span className="luces-navidad" aria-hidden="true">
      {Array.from({ length: FOCOS }, (_, indice) => (
        <span key={indice} className="foco" />
      ))}
    </span>
  );
}

/** Esferas colgando del toldo a los lados, donde la página no tiene nada (pantallas anchas). */
const ESFERAS = [
  { lado: "left", distancia: 22, largo: 58, color: "var(--color-rojo)" },
  { lado: "left", distancia: 66, largo: 104, color: "var(--color-azul)" },
  { lado: "right", distancia: 22, largo: 84, color: "var(--color-verde)" },
  { lado: "right", distancia: 66, largo: 46, color: "#fff" },
] as const;

export function EsferasNavidad() {
  return (
    <span className="esferas-navidad" aria-hidden="true">
      {ESFERAS.map((esfera, indice) => (
        <span
          key={indice}
          className="esfera"
          style={
            {
              [esfera.lado]: `${esfera.distancia}px`,
              "--largo": `${esfera.largo}px`,
              "--esfera": esfera.color,
              animationDelay: `-${indice * 0.7}s`,
            } as React.CSSProperties
          }
        />
      ))}
    </span>
  );
}

/** Un regalo envuelto, dibujado a mano para la portada. */
export function RegaloNavidad({ className = "" }: { className?: string }) {
  const borde = { stroke: "#141414", strokeWidth: 4, strokeLinejoin: "round" as const };
  return (
    <svg viewBox="0 0 110 100" aria-hidden="true" className={`regalo-navidad ${className}`}>
      <path d="M55 24C44 6 22 8 30 22c4 6 16 4 25 2Z" fill="#0E7C43" {...borde} />
      <path d="M55 24C66 6 88 8 80 22c-4 6-16 4-25 2Z" fill="#0E7C43" {...borde} />
      <rect x="12" y="44" width="86" height="52" rx="4" fill="#C8201A" {...borde} />
      <rect x="6" y="24" width="98" height="22" rx="4" fill="#C8201A" {...borde} />
      <rect x="46" y="24" width="18" height="72" fill="#0E7C43" {...borde} />
      <path
        d="M22 62h6M34 80h6M76 60h6M84 80h6"
        stroke="#FFCE1F"
        strokeWidth="5"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Pinos y nieve al final del pie de página. */
export function PaisajeNavidad() {
  return (
    <div className="paisaje-navidad">
      <div className="paisaje-pinos" aria-hidden="true" />
      <p className="paisaje-texto">
        ¡Feliz Navidad y próspero Año Nuevo de parte de todo el mezzanine!
      </p>
    </div>
  );
}

/**
 * Un texto que cambia en Navidad. Van los dos en el HTML y el CSS deja ver uno:
 * así no importa cuándo se armó la página.
 */
export function TextoNavidad({ normal, navidad }: { normal: string; navidad: string }) {
  return (
    <>
      <span className="sin-navidad">{normal}</span>
      <span className="solo-navidad">{navidad}</span>
    </>
  );
}
