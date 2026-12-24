import Link from "next/link";
import type { ReactNode } from "react";
import { SiteNav } from "@/components/usages/SiteNav";
import { CartePill } from "@/components/usages/CartePill";

export const VIZ = [
  { id: "voisins", href: "/visualisations/voisins", titre: "La France et ses voisins", forme: "Filtres à particules", texte: "Un an de particules fines dans des filtres, de l'Écosse à la Sicile, et les eaux de baignade comparées pays par pays." },
  { id: "tuiles", href: "/visualisations/tuiles", titre: "La France en tuiles", forme: "Grille et bandes", texte: "Une tuile par département, une bande par année : les nitrates depuis 2000, le glyphosate depuis 2008, l'air depuis 2021." },
  { id: "cretes", href: "/visualisations/cretes", titre: "Les crêtes du robinet", forme: "Crêtes", texte: "La silhouette de chaque région : où se situent ses communes face à la limite des nitrates, des pesticides, des PFAS." },
  { id: "essaim", href: "/visualisations/essaim", titre: "L'essaim des sites industriels", forme: "Essaim", texte: "Un point par site, du plus petit rejet au plus gros : la foule au milieu, quelques géants isolés à droite." },
  { id: "mosaique", href: "/visualisations/mosaique", titre: "La mosaïque des rejets", forme: "Mosaïque", texte: "La surface de chaque case est ce qu'un site rejette : qui pèse combien dans le total du pays." },
  { id: "fleuve", href: "/visualisations/fleuve", titre: "Le fleuve des rejets", forme: "Fleuve", texte: "Vingt ans de rejets industriels qui coulent région par région, en fleuve, empilés ou en parts." },
  { id: "nuage", href: "/visualisations/nuage", titre: "Le nuage des départements", forme: "Nuage de points", texte: "Deux mesures face à face : les pesticides achetés se retrouvent-ils dans les rivières ? Avec la corrélation." },
  { id: "classement", href: "/visualisations/classement", titre: "Le classement mouvant", forme: "Courbes de rang", texte: "Le rang des régions année après année : qui passe devant qui pour les nitrates, le glyphosate, l'air." },
  { id: "gaufres", href: "/visualisations/gaufres", titre: "Sur 1 000 communes", forme: "Gaufres", texte: "Mille cases pour mille communes : combien ont une eau où rien n'est détecté, proche de la limite ou au-dessus." },
  { id: "bulles", href: "/visualisations/bulles", titre: "Bulles par département", forme: "Cercles proportionnels", texte: "La carte se change en cercles proportionnels : pesticides achetés, anciens sites industriels, CO₂, communes hors limite." },
  { id: "rideau", href: "/visualisations/rideau", titre: "Rideau : avant, après", forme: "Rideau", texte: "Glissez le rideau pour comparer deux mois de nitrates ou de glyphosate dans les rivières." },
  { id: "calendrier", href: "/visualisations/calendrier", titre: "Calendrier des rivières", forme: "Calendrier", texte: "Chaque département, mois par mois : la saison des épandages se lit d'un coup d'œil." },
  { id: "visite", href: "/visualisations/visite", titre: "Visite guidée", forme: "Survol animé", texte: "Un survol animé des records réels de la carte, calculés à partir des dernières données." },
  { id: "croisee", href: "/?vue=territoire&p=x-pest", titre: "Carte croisée", forme: "Deux couleurs croisées", texte: "Deux mesures par commune : pesticides achetés et eau du robinet, anciens sites industriels et PFAS." },
];

/** Cadre commun des pages de visualisation. */
export function VizShell({ current, titre, intro, children, sources }: { current: string; titre: string; intro: ReactNode; children: ReactNode; sources?: string[] }) {
  return (
    <main id="contenu" className="min-h-dvh overflow-y-auto bg-[var(--pp-bg)] px-5 py-8 text-white sm:px-10">
      <div className="mx-auto max-w-6xl pb-16">
        <SiteNav current={current} />
        <p className="pp-eyebrow">
          <Link href="/visualisations" className="hover:text-white">
            Visualisations
          </Link>
        </p>
        <h1 className="mt-1 pp-display text-[2.6rem] leading-[1.05] sm:text-5xl pp-display">{titre}</h1>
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
      <CartePill path={current} />
    </main>
  );
}
