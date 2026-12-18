import Link from "next/link";
import type { ReactNode } from "react";
import { SiteNav } from "@/components/usages/SiteNav";

export const VIZ = [
  { href: "/visualisations/bulles", titre: "Bulles par département", texte: "La carte se change en cercles proportionnels : pesticides achetés, friches, CO₂, communes hors limite." },
  { href: "/visualisations/rideau", titre: "Rideau : avant, après", texte: "Glissez le rideau pour comparer deux mois de nitrates ou de glyphosate dans les rivières." },
  { href: "/visualisations/calendrier", titre: "Calendrier des rivières", texte: "Chaque département, mois par mois : la saison des épandages se lit d'un coup d'œil." },
  { href: "/visualisations/visite", titre: "Visite guidée", texte: "Un survol animé des records réels de la carte, calculés à partir des dernières données." },
  { href: "/?vue=territoire&p=x-pest", titre: "Carte croisée", texte: "Deux mesures par commune : pesticides achetés et eau du robinet, friches et PFAS." },
];

/** Cadre commun des pages de visualisation. */
export function VizShell({ current, titre, intro, children, sources }: { current: string; titre: string; intro: ReactNode; children: ReactNode; sources?: string[] }) {
  return (
    <main id="contenu" className="min-h-dvh overflow-y-auto bg-[#0b0f17] px-5 py-8 text-white sm:px-10">
      <div className="mx-auto max-w-6xl pb-16">
        <SiteNav current="/visualisations" />
        <p className="pp-eyebrow">
          <Link href="/visualisations" className="hover:text-white">
            Visualisations
          </Link>
        </p>
        <h1 className="mt-1 text-4xl font-semibold tracking-tight sm:text-5xl pp-display">{titre}</h1>
        <div className="mt-3 max-w-2xl text-white/60">{intro}</div>
        <div className="mt-8">{children}</div>
        {sources && sources.length > 0 && <p className="mt-8 text-xs leading-relaxed text-white/40">Sources : {sources.join(" · ")}.</p>}
        <nav className="mt-10 flex flex-wrap gap-2 text-sm" aria-label="Autres visualisations">
          {VIZ.filter((v) => v.href !== current).map((v) => (
            <Link key={v.href} href={v.href} className="rounded-full bg-white/5 px-3 py-1 text-white/70 ring-1 ring-white/10 hover:text-white">
              {v.titre} →
            </Link>
          ))}
        </nav>
      </div>
    </main>
  );
}
