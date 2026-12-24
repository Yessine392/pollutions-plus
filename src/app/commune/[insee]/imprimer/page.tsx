// La fiche commune dessinée pour le papier : une ou deux pages A4, toujours claires, à imprimer ou à enregistrer en PDF.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { communeArtif } from "@/lib/commune-artif";
import { communeExtra } from "@/lib/commune-extra";
import { accidentsParAnnee, carteDix, derogations, placesCommune } from "@/lib/commune-portrait";
import { depOf, indiceCommune } from "@/lib/indice";
import { queFaire } from "@/lib/que-faire";
import { communeContext, communeSise, communeSummary, eauUpdated } from "@/lib/server-data";
import { communeTendances } from "@/lib/tendances";
import { Feuille } from "@/components/commune/feuille/Feuille";
import { Pages } from "@/components/commune/feuille/Pages";

export async function generateMetadata({ params }: PageProps<"/commune/[insee]/imprimer">): Promise<Metadata> {
  const { insee } = await params;
  const s = await communeSummary(insee);
  // le titre devient le nom du fichier PDF
  return {
    title: s ? `Pollution à ${s.nom} · fiche Pollutions+` : "Commune introuvable · Pollutions+",
    robots: { index: false, follow: true },
    alternates: { canonical: `/commune/${insee}` },
  };
}

async function Contenu({ params }: { params: PageProps<"/commune/[insee]/imprimer">["params"] }) {
  const { insee } = await params;
  const [s, ctx] = await Promise.all([communeSummary(insee), communeContext(insee)]);
  if (!s) notFound();
  const dep = depOf(s.code);
  const [x, extra, artif, dix, places, billes, sise, tend, maj, derog] = await Promise.all([
    indiceCommune(insee),
    communeExtra(insee, { lon: s.lon, lat: s.lat }),
    communeArtif(insee),
    carteDix(insee, s.lon, s.lat),
    placesCommune(insee),
    accidentsParAnnee(s.lon, s.lat),
    communeSise(insee),
    communeTendances(insee, { lon: s.lon, lat: s.lat }, [...new Set([dep, ...ctx.voisines.map((v) => depOf(v.code))])]),
    eauUpdated(),
    derogations(insee),
  ]);
  const qf = queFaire({ nom: s.nom, s, extra, dep: ctx.dep, reg: ctx.reg });
  return (
    <Pages retour={`/commune/${s.code}`} nom={s.nom}>
      <Feuille {...{ s, ctx, x, extra, artif, dix, places, billes, sise, derog, tend, maj, qf }} />
    </Pages>
  );
}

export default function Page({ params }: PageProps<"/commune/[insee]/imprimer">) {
  return (
    <main id="contenu">
      <Suspense fallback={<p className="p-10 text-white/50">Mise en page…</p>}>
        <Contenu params={params} />
      </Suspense>
    </main>
  );
}
