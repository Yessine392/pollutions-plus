import type { Metadata } from "next";
import Calendrier from "@/components/viz/Calendrier";
import { VizShell } from "@/components/viz/VizShell";
import { VIEW, depShapes, rivMois } from "@/lib/depviz";

const title = "Calendrier des rivières : le glyphosate et les nitrates mois par mois · Pollutions+";
const description = "Chaque département de métropole, chaque mois : la part des analyses de rivière au-dessus de 0,1 µg/L de glyphosate, l'AMPA et les nitrates.";
export const metadata: Metadata = { title, description, alternates: { canonical: "/visualisations/calendrier" }, openGraph: { title, description, url: "/visualisations/calendrier" } };

export default async function Page() {
  const [shapes, r] = await Promise.all([depShapes(), rivMois()]);
  return (
    <VizShell
      current="/visualisations/calendrier"
      titre="Le calendrier des rivières"
      intro={<>Une ligne par département, une case par mois. Le glyphosate pointe à la fin du printemps, quand les herbicides partent dans les cours d&apos;eau ; l&apos;AMPA, son principal produit de dégradation, culmine en été ; les nitrates montent avec les pluies d&apos;hiver. Survolez une case pour voir tout le pays ce mois-là.</>}
      sources={r ? [r.source] : []}
    >
      {r ? <Calendrier shapes={shapes} months={r.months} dep={r.dep} depReg={r.depReg} regNom={r.regNom} w={VIEW.w} h={VIEW.h} /> : <p className="text-white/50">Données des rivières indisponibles.</p>}
    </VizShell>
  );
}
