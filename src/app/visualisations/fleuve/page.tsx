import type { Metadata } from "next";
import Fleuve from "@/components/viz/Fleuve";
import { fleuveData } from "@/lib/formes";
import { VizShell } from "@/components/viz/VizShell";

const title = "Le fleuve des rejets industriels, région par région depuis 2004 · Pollutions+";
const description = "Vingt ans de rejets industriels déclarés en France : le CO₂, les oxydes d'azote, le soufre et les solvants, en fleuve, empilés ou en parts.";
export const metadata: Metadata = { title, description, alternates: { canonical: "/visualisations/fleuve" }, openGraph: { title, description, url: "/visualisations/fleuve" } };

export default async function Page() {
  const d = await fleuveData();
  return (
    <VizShell
      current="/visualisations/fleuve"
      titre="Le fleuve des rejets"
      intro={<>Vingt ans de déclarations industrielles coulent de gauche à droite. Quand le fleuve s&apos;amincit, les industriels déclarent moins ; l&apos;épaisseur de chaque bras est la part d&apos;une région. Trois façons de lire le même empilement.</>}
      sources={d ? [d.source] : []}
    >
      {d && d.indics.length ? <Fleuve indics={d.indics} /> : <p className="text-white/50">Données indisponibles pour le moment.</p>}
    </VizShell>
  );
}
