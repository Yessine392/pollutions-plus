import type { Metadata } from "next";
import Tuiles from "@/components/viz/Tuiles";
import { tuilesData } from "@/lib/formes";
import { VizShell } from "@/components/viz/VizShell";

const title = "La France en tuiles : jusqu'à vingt-cinq ans de mesures par département · Pollutions+";
const description = "Une tuile par département, une bande de couleur par année : nitrates des rivières et des nappes, glyphosate, eau du robinet, air. Toute l'histoire d'un coup d'œil.";
export const metadata: Metadata = { title, description, alternates: { canonical: "/visualisations/tuiles" }, openGraph: { title, description, url: "/visualisations/tuiles" } };

export default async function Page() {
  const d = await tuilesData();
  return (
    <VizShell
      current="/visualisations/tuiles"
      titre="La France en tuiles"
      intro={<>Chaque département devient une tuile de même taille, rangée au plus près de sa place sur la carte. Dans chaque tuile, toute l&apos;histoire de la mesure : une bande par année, ou une courbe. Les petits départements comptent autant que les grands.</>}
      sources={d ? [d.source] : []}
    >
      {d ? <Tuiles data={d} /> : <p className="text-white/50">Données indisponibles pour le moment.</p>}
    </VizShell>
  );
}
