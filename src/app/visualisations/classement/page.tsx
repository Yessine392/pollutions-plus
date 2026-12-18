import type { Metadata } from "next";
import Classement from "@/components/viz/Classement";
import { bumpData } from "@/lib/formes";
import { VizShell } from "@/components/viz/VizShell";

const title = "Le classement mouvant des régions : qui passe devant qui · Pollutions+";
const description = "Le rang de chaque région année après année pour les nitrates des rivières, des nappes et du robinet, le glyphosate et l'air.";
export const metadata: Metadata = { title, description, alternates: { canonical: "/visualisations/classement" }, openGraph: { title, description, url: "/visualisations/classement" } };

export default async function Page() {
  const d = await bumpData();
  return (
    <VizShell
      current="/visualisations/classement"
      titre="Le classement mouvant"
      intro={<>Chaque ligne est une région, sa hauteur est son rang cette année-là. Les lignes se croisent quand une région en dépasse une autre : on suit les remontées et les dégringolades, pas les valeurs.</>}
      sources={d ? [d.source] : []}
    >
      {d && d.indics.length ? <Classement indics={d.indics} /> : <p className="text-white/50">Données indisponibles pour le moment.</p>}
    </VizShell>
  );
}
