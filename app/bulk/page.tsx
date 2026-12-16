import type { Metadata } from "next";
import { CreaTuBulk } from "@/components/CreaTuBulk";
import { CabeceraPagina, ZonaBlanca } from "@/components/Estructura";

export const metadata: Metadata = {
  title: "Creá tu bulk",
  description:
    "Escogé tus cartas sueltas de Pokémon TCG y armá tu propio bulk: llevando varias, cada carta te sale más barata. En colones, con envío a todo Costa Rica.",
  alternates: { canonical: "/bulk" },
};

export default function PaginaBulk() {
  return (
    <>
      <CabeceraPagina
        titulo="Creá tu bulk"
        texto="Escogé las cartas que querás, una por una. Entre más llevás, menos pagás por carta."
      />
      <ZonaBlanca alta>
        <CreaTuBulk />
      </ZonaBlanca>
    </>
  );
}
