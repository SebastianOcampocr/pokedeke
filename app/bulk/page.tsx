import type { Metadata } from "next";
import { CreaTuBulk } from "@/components/CreaTuBulk";
import { CabeceraPagina, ZonaBlanca } from "@/components/Estructura";

export const metadata: Metadata = {
  title: "Creá tu bulk",
  description:
    "Escogé tus cartas sueltas de Pokémon TCG una por una y armá tu propio bulk. En colones, con envío a todo Costa Rica.",
  alternates: { canonical: "/bulk" },
};

export default function PaginaBulk() {
  return (
    <>
      <CabeceraPagina
        titulo="Creá tu bulk"
        texto="Escogé las cartas que querás, una por una, y armá tu propio bulk."
      />
      <ZonaBlanca alta>
        <CreaTuBulk />
      </ZonaBlanca>
    </>
  );
}
