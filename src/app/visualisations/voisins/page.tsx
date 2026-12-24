import type { Metadata } from "next";
import Voisins from "@/components/viz/Voisins";
import { VizShell } from "@/components/viz/VizShell";
import { lireVoisins } from "@/lib/formes";
import { SOURCES } from "@/lib/sources";

const title = "La France et ses voisins : un an d'air dans un filtre · Pollutions+";
const description = "Particules fines et eaux de baignade : la France comparée à l'Allemagne, à la Belgique, au Luxembourg, à la Suisse, à l'Italie, à l'Espagne et au Royaume-Uni.";
export const metadata: Metadata = { title, description, alternates: { canonical: "/visualisations/voisins" }, openGraph: { title, description, url: "/visualisations/voisins" } };

export default async function Page() {
  const d = await lireVoisins();
  return (
    <VizShell
      current="/visualisations/voisins"
      titre="Un an d'air dans un filtre"
      intro={
        <>
          Pour doser les particules fines, la méthode de référence aspire l&apos;air à travers un filtre blanc, puis le pèse. Chaque filtre montre la teinte qu&apos;aurait
          laissée l&apos;année {d?.annee ?? ""} : en France, cerclée de bleu, et chez ses voisins.
        </>
      }
      sources={(["satpm", "aee_stations", "eurostat", "naturalearth"] as const).map((s) => SOURCES[s].mention)}
    >
      {d ? <Voisins d={d} /> : <p className="text-white/60">Les données de cette page ne sont pas disponibles pour le moment.</p>}
    </VizShell>
  );
}
