import type { Metadata } from "next";
import Link from "next/link";
import { SiteNav } from "@/components/usages/SiteNav";
import { recitsChiffres } from "@/lib/recits";
import { recitPfas } from "@/lib/usages";

const title = "Récits : les pollutions en France racontées par les données · Pollutions+";
const description =
  "Huit récits en carte, tirés des données publiques : PFAS dans l'eau du robinet, nitrates, pesticides et vignobles, friches industrielles, dioxyde d'azote au-dessus des villes, niveau de vie et usines Seveso, lumière la nuit, champs qui deviennent villes.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/recits" },
  openGraph: { title, description, url: "/recits" },
  twitter: { title, description },
};

const n = (v: number) => v.toLocaleString("fr-FR");

export default async function Page() {
  const [c, pfas] = await Promise.all([recitsChiffres(), recitPfas()]);
  const recits = [
    {
      href: "/recits/pfas",
      eyebrow: "Eau",
      titre: "Les polluants éternels",
      texte: "Où l'on cherche les PFAS dans l'eau du robinet, où on les trouve, et les communes au-dessus de la limite.",
      chiffre: n(pfas.over),
      legende: "communes au-dessus de la limite PFAS en un an",
      tone: "text-rose-300",
      glow: "from-rose-500/25",
    },
    {
      href: "/recits/niveau-de-vie",
      eyebrow: "Habitants",
      titre: "Qui vit à côté des usines ?",
      texte: "Une maison pour 50 000 habitants, une France qui gonfle là où l'on habite : ce que le niveau de vie change, et ce qu'il ne change pas.",
      chiffre: `${Math.round(c.niveau.modestes * 100)} %`,
      legende: `des habitants des communes les plus modestes près d'un site Seveso, ${Math.round(c.niveau.aises * 100)} % dans les plus aisées`,
      tone: "text-orange-300",
      glow: "from-orange-500/25",
    },
    {
      href: "/recits/nitrates",
      eyebrow: "Eau",
      titre: "Nitrates : l'engrais qui coule de source",
      texte: "Des rivières bretonnes aux nappes des grandes plaines : le trajet de l'azote agricole jusqu'au robinet.",
      chiffre: n(c.nitrates.robOver),
      legende: "communes au-dessus de 50 mg/L au robinet en un an",
      tone: "text-sky-300",
      glow: "from-sky-500/25",
    },
    {
      href: "/recits/pesticides",
      eyebrow: "Champs",
      titre: "Pesticides : ce que disent les registres de vente",
      texte: "Les grands crus en tête des achats par km², le glyphosate dans les rivières, les résidus au robinet.",
      chiffre: `${n(c.pesticides.tonnes)} t`,
      legende: `de substances achetées en ${c.pesticides.annee ?? "un an"}`,
      tone: "text-lime-300",
      glow: "from-lime-500/25",
    },
    {
      href: "/recits/friches",
      eyebrow: "Sols",
      titre: "Le sol se souvient",
      texte: "Anciennes usines, garages, usines à gaz : l'inventaire des sols pollués sous nos villes.",
      chiffre: n(c.friches.total),
      legende: "anciens sites industriels recensés",
      tone: "text-amber-300",
      glow: "from-amber-500/25",
    },
    {
      href: "/recits/air-no2",
      eyebrow: "Air",
      titre: "Ce que voit le satellite",
      texte: "Le dioxyde d'azote mesuré depuis l'espace : les villes s'allument, la campagne respire.",
      chiffre: c.no2.ratio ? `× ${c.no2.ratio}` : "NO₂",
      legende: "de NO₂ au-dessus de Paris qu'au-dessus de la Creuse",
      tone: "text-teal-300",
      glow: "from-teal-500/25",
    },
    {
      href: "/recits/nuit",
      eyebrow: "Nuit",
      titre: "La nuit revient",
      texte: "Des milliers de communes éteignent leurs rues en cœur de nuit. Vue du ciel, la France s'assombrit.",
      chiffre: c.nuit.evol == null ? "La nuit" : `− ${n(Math.abs(c.nuit.evol))} %`,
      legende: `de lumière vue par satellite en cœur de nuit depuis ${c.nuit.debut ?? "dix ans"}`,
      tone: "text-yellow-200",
      glow: "from-blue-500/30",
    },
    {
      href: "/recits/sols",
      eyebrow: "Sols",
      titre: "Quand les champs deviennent villes",
      texte: "Logements, entrepôts, routes : où la ville avance sur les champs et les forêts, même là où la population baisse.",
      chiffre: c.sols.ha == null ? "Les sols" : `${n(c.sols.ha)} ha`,
      legende: `de terres naturelles, agricoles ou forestières urbanisées depuis ${c.sols.debut ?? 2011}`,
      tone: "text-orange-300",
      glow: "from-orange-500/25",
    },
  ];

  return (
    <main id="contenu" className="min-h-dvh overflow-y-auto bg-[var(--pp-bg)] px-5 py-6 text-white sm:px-10">
      <div className="mx-auto max-w-5xl">
        <SiteNav current="/recits" />
        <header className="mb-10">
          <p className="text-[11px] uppercase tracking-[0.2em] text-teal-300/80">Récits</p>
          <h1 className="pp-display mt-2 text-5xl tracking-tight sm:text-6xl">Les pollutions, racontées par les données</h1>
          <p className="mt-4 max-w-2xl text-white/65">
            Des récits à faire défiler, avec une carte qui bouge au fil du texte. Chaque chiffre vient des fichiers publics que le site
            met à jour, et chaque récit cite ses sources. Pour savoir ce que veulent dire les seuils, voyez{" "}
            <Link href="/comprendre" className="text-white underline decoration-white/30 underline-offset-4 hover:decoration-white">
              Comprendre les chiffres
            </Link>
            .
          </p>
        </header>
        <div className="grid gap-4 sm:grid-cols-2">
          {recits.map((r, i) => (
            <Link
              key={r.href}
              href={r.href}
              className={`group relative overflow-hidden rounded-3xl bg-white/[0.04] p-6 ring-1 ring-white/10 transition hover:bg-white/[0.07] hover:ring-white/20 ${i === 0 ? "sm:col-span-2" : ""}`}
            >
              <div className={`pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-gradient-to-br ${r.glow} to-transparent blur-2xl`} />
              <p className="text-[11px] uppercase tracking-[0.2em] text-white/45">{r.eyebrow}</p>
              <h2 className="pp-display mt-2 text-[1.85rem] leading-tight">{r.titre}</h2>
              <p className="mt-2 max-w-md text-sm text-white/60">{r.texte}</p>
              <p className={`pp-tile-num mt-6 text-[3.6rem] leading-none ${r.tone}`}>{r.chiffre}</p>
              <p className="mt-1 text-sm text-white/50">{r.legende}</p>
              <p className="mt-5 text-sm text-white/80 transition group-hover:translate-x-1">Lire le récit →</p>
            </Link>
          ))}
        </div>
        <section className="mt-12 rounded-3xl bg-white/[0.03] p-6 ring-1 ring-white/10">
          <h2 className="pp-display text-[1.5rem]">Que signifie ce chiffre ?</h2>
          <p className="mt-2 max-w-2xl text-sm text-white/60">
            0,1 µg/L, 50 mg/L, catégorie 3, classe « insuffisante » : chaque repère a une histoire et des limites. La page Comprendre explique,
            pour chaque polluant suivi sur le site, d&apos;où vient le seuil, ce qu&apos;il protège et ce qu&apos;il ne dit pas.
          </p>
          <Link href="/comprendre" className="mt-4 inline-flex rounded-full bg-white px-4 py-2 text-sm font-medium text-slate-900 hover:bg-teal-200">
            Comprendre les chiffres →
          </Link>
        </section>
        <p className="mt-10 pb-10 text-xs text-white/40">
          Les récits citent des valeurs telles que publiées par les producteurs de données. Une valeur exceptionnelle est signalée, jamais
          corrigée. Voir la page{" "}
          <Link href="/donnees" className="underline underline-offset-2">
            Données
          </Link>{" "}
          pour la méthode et la fraîcheur de chaque source.
        </p>
      </div>
    </main>
  );
}
