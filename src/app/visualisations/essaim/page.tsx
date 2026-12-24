import type { Metadata } from "next";
import Essaim from "@/components/viz/Essaim";
import { SECTEURS, SITE_KEYS, SITE_LABELS, sitesData } from "@/lib/formes";
import { VizShell } from "@/components/viz/VizShell";

const title = "L'essaim des sites industriels : chaque site est un point · Pollutions+";
const description = "Tous les sites industriels du registre des émissions, un point chacun, rangés du plus petit au plus gros émetteur : CO₂, NOx, SO₂, COV, ammoniac, métaux.";
export const metadata: Metadata = { title, description, alternates: { canonical: "/visualisations/essaim" }, openGraph: { title, description, url: "/visualisations/essaim" } };

export default async function Page() {
  const d = await sitesData();
  return (
    <VizShell current="/visualisations/essaim" titre="L'essaim des sites industriels" intro={<>Un point par site qui déclare le polluant choisi, du plus petit rejet à gauche au plus gros à droite. La foule est au milieu ; à droite, une minorité de sites pèse autant que tous les autres réunis.</>} sources={d ? [d.source] : []}>
      {d ? <Essaim sites={d.sites} secteurs={SECTEURS} keys={SITE_KEYS} labels={SITE_LABELS} annee={d.annee} /> : <p className="text-white/50">Données indisponibles pour le moment.</p>}
    </VizShell>
  );
}
