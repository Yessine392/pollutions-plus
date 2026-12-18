import type { Metadata } from "next";
import Cretes from "@/components/viz/Cretes";
import { ROB, robinetData } from "@/lib/formes";
import { VizShell } from "@/components/viz/VizShell";

const title = "Les crêtes du robinet : où se situent les communes, région par région · Pollutions+";
const description = "Nitrates, pesticides, PFAS : la répartition des communes de chaque région selon la concentration mesurée dans l'eau du robinet, face à la limite.";
export const metadata: Metadata = { title, description, alternates: { canonical: "/visualisations/cretes" }, openGraph: { title, description, url: "/visualisations/cretes" } };

export default async function Page() {
  const d = await robinetData();
  return (
    <VizShell
      current="/visualisations/cretes"
      titre="Les crêtes du robinet"
      intro={<>Une moyenne cache tout. Ici, chaque région est une silhouette : là où elle est haute, beaucoup de communes ont cette concentration dans leur eau. Plus la crête s&apos;étale vers la droite, plus la région s&apos;approche de la limite, ou la dépasse.</>}
      sources={d ? [d.source] : []}
    >
      {d ? <Cretes data={d} meta={ROB} /> : <p className="text-white/50">Données indisponibles pour le moment.</p>}
    </VizShell>
  );
}
