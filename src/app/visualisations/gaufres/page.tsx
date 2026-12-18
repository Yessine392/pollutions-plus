import type { Metadata } from "next";
import Gaufres from "@/components/viz/Gaufres";
import { ROB, robinetData } from "@/lib/formes";
import { VizShell } from "@/components/viz/VizShell";

const title = "Sur 1 000 communes : l'eau du robinet case par case · Pollutions+";
const description = "Mille cases pour mille communes : combien ont une eau sans trace, proche de la limite ou au-dessus, pour les nitrates, les pesticides et les PFAS.";
export const metadata: Metadata = { title, description, alternates: { canonical: "/visualisations/gaufres" }, openGraph: { title, description, url: "/visualisations/gaufres" } };

export default async function Page() {
  const d = await robinetData();
  const fmt = (s: string) => new Date(s).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
  return (
    <VizShell
      current="/visualisations/gaufres"
      titre="Sur 1 000 communes"
      intro={<>Un pourcentage se lit mal, mille cases se comptent. Chaque case vaut une commune sur mille parmi celles dont l&apos;eau a été analysée, colorée selon le pire résultat de l&apos;année{d?.periode ? ` (du ${fmt(d.periode.from)} au ${fmt(d.periode.to)})` : ""}. Les cases rouges sont en haut : même rares, elles se voient.</>}
      sources={d ? [d.source] : []}
    >
      {d ? <Gaufres data={d} meta={ROB} /> : <p className="text-white/50">Données indisponibles pour le moment.</p>}
    </VizShell>
  );
}
