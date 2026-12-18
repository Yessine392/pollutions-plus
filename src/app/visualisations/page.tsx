import type { Metadata } from "next";
import Link from "next/link";
import { SiteNav } from "@/components/usages/SiteNav";
import { VIZ } from "@/components/viz/VizShell";

const title = "Visualisations des pollutions en France · Pollutions+";
const description = "Bulles par département, rideau avant-après, calendrier des rivières, carte croisée et visite guidée : les données publiques des pollutions autrement que par des points.";

export const metadata: Metadata = { title, description, alternates: { canonical: "/visualisations" }, openGraph: { title, description, url: "/visualisations" } };

const TEINTES = ["#f472b6", "#38bdf8", "#22d3ee", "#a78bfa", "#fb923c"];

export default function Page() {
  return (
    <main id="contenu" className="min-h-dvh overflow-y-auto bg-[#0b0f17] px-5 py-8 text-white sm:px-10">
      <div className="mx-auto max-w-6xl pb-16">
        <SiteNav current="/visualisations" />
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl pp-display">Voir autrement</h1>
        <p className="mt-3 max-w-2xl text-white/60">
          Les mêmes données publiques que la carte, mises en forme pour faire apparaître ce que les points cachent : les masses, les saisons,
          les évolutions et les croisements. Aucune valeur n&apos;est inventée : uniquement des sommes, des moyennes et des comptes.
        </p>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {VIZ.map((v, i) => (
            <Link key={v.href} href={v.href} className="group relative overflow-hidden rounded-3xl bg-white/[0.03] p-6 ring-1 ring-white/10 transition hover:bg-white/[0.06]">
              <span className="absolute -right-10 -top-10 h-32 w-32 rounded-full opacity-40 blur-2xl transition group-hover:opacity-70" style={{ background: TEINTES[i % TEINTES.length] }} />
              <h2 className="relative text-xl font-semibold">{v.titre}</h2>
              <p className="relative mt-2 text-sm text-white/60">{v.texte}</p>
              <span className="relative mt-4 inline-block text-sm" style={{ color: TEINTES[i % TEINTES.length] }}>
                Ouvrir →
              </span>
            </Link>
          ))}
        </div>
      </div>
    </main>
  );
}
