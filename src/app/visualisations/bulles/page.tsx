import type { Metadata } from "next";
import Bulles from "@/components/viz/Bulles";
import { VizShell } from "@/components/viz/VizShell";
import { DEP_METRICS, VIEW, depMetrics, depShapes } from "@/lib/depviz";

const title = "Les départements en bulles : pesticides, anciens sites, rejets industriels · Pollutions+";
const description = "La carte de France se transforme en cercles proportionnels : pesticides achetés, anciens sites industriels, CO₂ et NOx de l'industrie, communes hors limite au robinet.";
export const metadata: Metadata = { title, description, alternates: { canonical: "/visualisations/bulles" }, openGraph: { title, description, url: "/visualisations/bulles" } };

export default async function Page() {
  const [shapes, m] = await Promise.all([depShapes(), depMetrics()]);
  return (
    <VizShell
      current="/visualisations/bulles"
      titre="Les départements en bulles"
      intro={
        <>
          Chaque département devient un cercle dont l&apos;aire suit la quantité choisie, puis les cercles se poussent pour ne pas se chevaucher,
          au plus près de leur place. Survolez un cercle pour le chiffre, cliquez pour la fiche du département.
          {m.annees.pest ? ` Pesticides : achats ${m.annees.pest}.` : ""}
          {m.annees.ind ? ` Industrie : déclarations ${m.annees.ind}.` : ""}
        </>
      }
      sources={m.sources}
    >
      <Bulles shapes={shapes} values={m.v} metrics={DEP_METRICS} w={VIEW.w} h={VIEW.h} />
    </VizShell>
  );
}
