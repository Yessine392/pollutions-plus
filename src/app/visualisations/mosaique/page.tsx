import type { Metadata } from "next";
import Mosaique from "@/components/viz/Mosaique";
import { SECTEURS, SITE_KEYS, SITE_LABELS, sitesData } from "@/lib/formes";
import { VizShell } from "@/components/viz/VizShell";

const title = "La mosaïque des rejets industriels : qui pèse combien · Pollutions+";
const description = "La surface de chaque case est la quantité de polluant déclarée par un site industriel : les secteurs et les sites qui font l'essentiel des rejets en France.";
export const metadata: Metadata = { title, description, alternates: { canonical: "/visualisations/mosaique" }, openGraph: { title, description, url: "/visualisations/mosaique" } };

export default async function Page() {
  const d = await sitesData();
  return (
    <VizShell current="/visualisations/mosaique" titre="La mosaïque des rejets" intro={<>Si tous les rejets industriels du pays tenaient dans un rectangle, voici la place de chacun. Les grands blocs sont les secteurs, les cases sont les sites.</>} sources={d ? [d.source] : []}>
      {d ? <Mosaique sites={d.sites} secteurs={SECTEURS} keys={SITE_KEYS} labels={SITE_LABELS} annee={d.annee} /> : <p className="text-white/50">Données indisponibles pour le moment.</p>}
    </VizShell>
  );
}
