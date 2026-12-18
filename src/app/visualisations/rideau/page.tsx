import type { Metadata } from "next";
import Rideau from "@/components/viz/Rideau";
import { VizShell } from "@/components/viz/VizShell";
import { VIEW, depShapes, rivMois } from "@/lib/depviz";

const title = "Rideau avant-après : nitrates et glyphosate dans les rivières · Pollutions+";
const description = "Faites glisser le rideau pour comparer deux mois de pollution des rivières, département par département : nitrates, glyphosate, AMPA.";
export const metadata: Metadata = { title, description, alternates: { canonical: "/visualisations/rideau" }, openGraph: { title, description, url: "/visualisations/rideau" } };

export default async function Page() {
  const [shapes, r] = await Promise.all([depShapes(), rivMois()]);
  return (
    <VizShell
      current="/visualisations/rideau"
      titre="Avant, après"
      intro={<>Deux mois côte à côte, sur la même carte. Faites glisser le rideau blanc pour passer de l&apos;un à l&apos;autre. Par défaut, le dernier mois bien renseigné et le même mois un an plus tôt.</>}
      sources={r ? [r.source] : []}
    >
      {r ? <Rideau shapes={shapes} months={r.months} dep={r.dep} w={VIEW.w} h={VIEW.h} /> : <p className="text-white/50">Données des rivières indisponibles.</p>}
    </VizShell>
  );
}
