import type { Metadata } from "next";
import Link from "next/link";
import { SiteNav } from "@/components/usages/SiteNav";
import { Vignette } from "@/components/viz/Vignette";
import { VIZ } from "@/components/viz/VizShell";

const title = "Visualisations des pollutions en France · Pollutions+";
const description = "Quatorze façons de voir les données publiques des pollutions : filtres, tuiles, crêtes, essaim, mosaïque, fleuve, nuage, classement mouvant, gaufres, bulles, rideau, calendrier, carte croisée et visite guidée.";

export const metadata: Metadata = { title, description, alternates: { canonical: "/visualisations" }, openGraph: { title, description, url: "/visualisations" } };

export default function Page() {
  return (
    <main id="contenu" className="min-h-dvh overflow-y-auto bg-[var(--pp-bg)] px-5 py-8 text-white sm:px-10">
      <div className="mx-auto max-w-6xl pb-16">
        <SiteNav current="/visualisations" />
        <h1 className="pp-display text-[2.6rem] leading-[1.05] sm:text-5xl pp-display">Voir autrement</h1>
        <p className="mt-3 max-w-2xl text-white/60">
          Les mêmes données publiques que la carte, sous {VIZ.length} formes différentes. Chaque forme fait apparaître ce qu&apos;une autre cache : les masses, les
          répartitions, les saisons, les évolutions, les croisements. Aucune valeur n&apos;est inventée : uniquement des sommes, des moyennes, des médianes et des comptes.
        </p>
        <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {VIZ.map((v) => (
            <li key={v.href}>
              <Link href={v.href} className="group flex h-full flex-col overflow-hidden rounded-3xl bg-white/[0.03] ring-1 ring-white/10 transition hover:bg-white/[0.06] hover:ring-white/25">
                <div data-theme="sombre" className="bg-[#070b12] px-4 pt-4 transition group-hover:scale-[1.02]">
                  <Vignette id={v.id} />
                </div>
                <div className="flex flex-1 flex-col p-5">
                  <p className="pp-eyebrow">{v.forme}</p>
                  <h2 className="pp-display mt-1 text-[1.45rem] leading-tight">{v.titre}</h2>
                  <p className="mt-2 flex-1 text-sm text-white/60">{v.texte}</p>
                  <span className="mt-4 inline-block text-sm text-teal-300">Ouvrir →</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}
