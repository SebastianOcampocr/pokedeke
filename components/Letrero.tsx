"use client";

import { useEffect, useState } from "react";
import { categoriasConProducto } from "@/lib/productos";
import { useNavidad } from "./Navidad";

const AVISOS = [
  ...categoriasConProducto().map(({ texto }) => `¡Hay ${texto.toLowerCase()}!`),
  "¡Si no está, lo buscamos!",
];

if (AVISOS.length === 0) AVISOS.push("¡Pase adelante!");

// En Navidad se intercalan con los de siempre.
const AVISOS_NAVIDAD = AVISOS.flatMap((aviso, indice) =>
  indice % 2 ? [aviso] : [["¡Feliz Navidad!", "¡Creá tu bulk!", "¡Hay regalos!"][(indice / 2) % 3], aviso],
);

/** El letrero colgado de la portada: cambia solo y se mece si lo tocan. */
export function Letrero({ className = "" }: { className?: string }) {
  const [indice, setIndice] = useState(0);
  const avisos = useNavidad() ? AVISOS_NAVIDAD : AVISOS;

  useEffect(() => {
    const reloj = window.setInterval(
      () => setIndice((valor) => valor + 1),
      6500,
    );
    return () => window.clearInterval(reloj);
  }, []);

  return (
    <button
      key={indice}
      type="button"
      aria-label="Cambiar el letrero"
      className={`letrero ${className}`}
      onClick={() => setIndice((valor) => valor + 1)}
    >
      {avisos[indice % avisos.length]}
    </button>
  );
}
