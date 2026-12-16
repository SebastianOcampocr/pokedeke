"use client";

import Link from "next/link";
import { useLayoutEffect, useSyncExternalStore } from "react";
import { esNavidad } from "@/lib/tienda";

/*
 * La decoración de Navidad es una capa encima del rótulo: no cambia colores ni
 * acomoda nada. El cintillo, las luces y el gorro de Deke siempre van en el HTML
 * y el CSS los muestra solo con `html[data-navidad]`, que pone el script de
 * app/layout.tsx según la fecha. La nieve se dibuja solo en el navegador.
 */

const nadaQueEscuchar = () => () => {};
const enElServidor = () => false;

/** Copos repartidos a mano: posición, tamaño, duración, retraso y vaivén. */
const COPOS = [
  [3, 6, 11, 0, 18], [9, 4, 14, 6, 26], [15, 7, 12, 3, 14], [21, 5, 16, 9, 22],
  [27, 4, 13, 1, 30], [33, 8, 15, 7, 16], [39, 5, 11, 4, 24], [45, 6, 17, 10, 20],
  [51, 4, 12, 2, 28], [57, 7, 14, 8, 18], [63, 5, 16, 5, 26], [69, 4, 11, 11, 14],
  [75, 6, 13, 3, 22], [81, 8, 15, 9, 30], [87, 5, 12, 6, 16], [93, 4, 17, 1, 24],
  [6, 5, 18, 13, 20], [24, 6, 19, 15, 28], [42, 4, 18, 12, 18], [60, 6, 20, 14, 22],
  [78, 5, 19, 16, 26], [96, 6, 18, 12, 14],
];

/** Copos que caen detrás del rótulo. Si el teléfono pide menos movimiento, no salen (CSS). */
export function Nieve() {
  const activa = useSyncExternalStore(nadaQueEscuchar, esNavidad, enElServidor);

  // En desarrollo React le borra a <html> el atributo que puso el script: se repone.
  useLayoutEffect(() => {
    if (esNavidad()) document.documentElement.setAttribute("data-navidad", "");
  }, []);

  if (!activa) return null;
  return (
    <div className="nieve" aria-hidden="true">
      {COPOS.map(([x, tamano, duracion, retraso, vaiven], indice) => (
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

/** La franja de arriba en Navidad. Fuera de temporada no se ve ni la leen los lectores de pantalla. */
export function CintilloNavidad() {
  return (
    <Link href="/bulk" className="cintillo-navidad">
      <span className="cintillo-estrella" aria-hidden="true">
        ★
      </span>
      <span>
        ¡Feliz Navidad desde el mezzanine!{" "}
        <span className="font-extrabold whitespace-nowrap underline underline-offset-2">
          Creá tu bulk de cartas →
        </span>
      </span>
    </Link>
  );
}

// 26 px cada uno: alcanzan para pantallas de casi 3 000 px; lo que sobra se recorta.
const FOCOS = 110;

/** La tira de luces que cuelga del toldo. */
export function LucesNavidad() {
  return (
    <span className="luces-navidad" aria-hidden="true">
      {Array.from({ length: FOCOS }, (_, indice) => (
        <span key={indice} className="foco" />
      ))}
    </span>
  );
}
