import type { Metadata } from "next";
import Nuage from "@/components/viz/Nuage";
import { nuageData } from "@/lib/formes";
import { VizShell } from "@/components/viz/VizShell";

const title = "Le nuage des départements : deux pollutions face à face · Pollutions+";
const description = "Un point par département, deux mesures au choix : les pesticides achetés et ceux du robinet, les nitrates des rivières et des nappes, l'air et les anciens sites industriels. Avec la corrélation.";
export const metadata: Metadata = { title, description, alternates: { canonical: "/visualisations/nuage" }, openGraph: { title, description, url: "/visualisations/nuage" } };

export default async function Page() {
  const d = await nuageData();
  return (
    <VizShell
      current="/visualisations/nuage"
      titre="Le nuage des départements"
      intro={<>Là où l&apos;on achète le plus de pesticides, les rivières portent-elles plus de glyphosate ? Choisissez deux mesures : chaque département se place selon l&apos;une en largeur, l&apos;autre en hauteur. La forme du nuage répond.</>}
      sources={d ? [...new Set(d.sources)] : []}
    >
      {d ? <Nuage data={d} /> : <p className="text-white/50">Données indisponibles pour le moment.</p>}
    </VizShell>
  );
}
