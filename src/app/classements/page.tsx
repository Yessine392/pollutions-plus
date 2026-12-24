import type { Metadata } from "next";
import { SourcesDonnees } from "@/components/site/SourcesDonnees";
import { CLASSEMENTS_SOURCES } from "@/lib/sources";
import Link from "next/link";
import { DepTable } from "@/components/usages/DepTable";
import { GradeBadge } from "@/components/usages/ScoreCard";
import { ShareBar } from "@/components/usages/ShareBar";
import { SiteNav } from "@/components/usages/SiteNav";
import { WATER, fmt } from "@/lib/pollutants";
import { classements } from "@/lib/usages";

export const metadata: Metadata = {
  title: "Classements : les départements et communes les plus exposés à la pollution · Pollutions+",
  description:
    "Départements classés par indice Pollutions+, PFAS, nitrates et pesticides dans l'eau du robinet, glyphosate dans les rivières, industrie et sols pollués.",
  alternates: { canonical: "/classements" },
};

function Liste({ titre, sous, items, total, unit, digits }: { titre: string; sous: string; items: { code: string; nom: string; v: number }[]; total: number; unit: string; digits: number }) {
  return (
    <div className="rounded-3xl bg-white/[0.03] p-5 ring-1 ring-white/10">
      <h3 className="font-semibold">{titre}</h3>
      <p className="mb-3 text-xs text-white/45">{sous}</p>
      {items.length === 0 ? (
        <p className="text-sm text-white/55">Aucune commune au-dessus de la limite.</p>
      ) : (
        <ol className="space-y-1 text-sm">
          {items.slice(0, 15).map((x, i) => (
            <li key={x.code} className="flex items-baseline justify-between gap-3">
              <Link href={`/commune/${x.code}`} className="truncate hover:text-teal-300">
                <span className="mr-2 tabular-nums text-white/35">{i + 1}</span>
                {x.nom} <span className="text-white/30">{x.code.startsWith("97") ? x.code.slice(0, 3) : x.code.slice(0, 2)}</span>
              </Link>
              <span className="shrink-0 tabular-nums text-rose-300">
                {fmt(x.v, digits)} {unit}
              </span>
            </li>
          ))}
        </ol>
      )}
      {total > 15 && <p className="mt-2 text-xs text-white/40">Les 15 premières, sur {total.toLocaleString("fr-FR")} communes au-dessus de la limite.</p>}
    </div>
  );
}

export default async function Page() {
  const c = await classements();
  return (
    <main id="contenu" className="min-h-dvh overflow-y-auto bg-[var(--pp-bg)] px-5 py-8 text-white sm:px-10">
      <div className="mx-auto max-w-6xl pb-16">
        <SiteNav current="/classements" />
        <h1 className="pp-display text-5xl tracking-tight sm:text-6xl">Classements</h1>
        <p className="mt-3 max-w-2xl text-white/60">
          Où la pollution mesurée est-elle la plus forte ? Les départements et les communes, classés à partir des mêmes données publiques que
          la carte. Cliquez sur une colonne pour changer de critère.
        </p>
        <nav className="mt-5 flex flex-wrap gap-2 text-sm">
          {[
            ["#departements", "Départements"],
            ["#communes", "Communes à l'indice le plus bas"],
            ["#robinet", "Eau du robinet hors limite"],
          ].map(([h, l]) => (
            <a key={h} href={h} className="rounded-full bg-white/5 px-3 py-1 text-white/70 ring-1 ring-white/10 hover:text-white">
              {l}
            </a>
          ))}
        </nav>

        <section id="departements" className="mt-10 scroll-mt-6">
          <h2 className="pp-display mb-4 text-[1.75rem]">Les départements</h2>
          <DepTable deps={c.deps} />
          <p className="mt-2 text-xs text-white/40">
            Indice : moyenne de l&apos;indice Pollutions+ des communes du département (
            <Link href="/methode/indice" className="underline">
              méthode
            </Link>
            ). Robinet : communes au-dessus de la limite sur 12 mois / communes testées. Rivières : stations au-dessus de 0,1 µg/L au moins une fois sur 24 mois / stations suivies. Un tiret : aucune mesure.
          </p>
        </section>

        <section id="communes" className="mt-14 scroll-mt-6">
          <h2 className="pp-display mb-1 text-[1.75rem]">Les communes à l&apos;indice le plus bas</h2>
          <p className="mb-4 text-sm text-white/55">Sur {c.total.toLocaleString("fr-FR")} communes notées. L&apos;indice suit le domaine le plus défavorable, eau du robinet ou air. {c.auPlancher > 1 ? `${c.auPlancher.toLocaleString("fr-FR")} communes ont la note la plus basse, ${c.plancher} : elles sont départagées par l'ampleur du dépassement.` : ""}</p>
          <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {c.pires.map((x, i) => (
              <li key={x.code}>
                <Link href={`/commune/${x.code}`} className="flex items-center gap-3 rounded-2xl bg-white/[0.03] p-3 ring-1 ring-white/5 hover:bg-white/[0.07]">
                  <span className="w-6 text-right text-xs tabular-nums text-white/35">{i + 1}</span>
                  <GradeBadge grade={x.grade} size="sm" />
                  <span className="min-w-0 flex-1 truncate">
                    {x.nom} <span className="text-white/30">{x.dep}</span>
                    {x.pire.fois > 1 && (
                      <span className="block truncate text-xs text-white/45">
                        {x.pire.label} : {x.pire.fois.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} fois la limite
                      </span>
                    )}
                  </span>
                  <span className="tabular-nums text-white/70">{x.score}</span>
                </Link>
              </li>
            ))}
          </ol>
        </section>

        <section id="robinet" className="mt-14 scroll-mt-6">
          <h2 className="pp-display mb-4 text-[1.75rem]">L&apos;eau du robinet au-dessus de la limite</h2>
          <div className="grid gap-4 md:grid-cols-3">
            <Liste titre="PFAS" sous={`Somme de 20 PFAS, limite ${fmt(WATER.pfas.limit)} µg/L`} {...c.pfas} unit="µg/L" digits={3} />
            <Liste titre="Nitrates" sous={`Limite ${WATER.no3.limit} mg/L`} {...c.no3} unit="mg/L" digits={0} />
            <Liste titre="Pesticides" sous={`Total des pesticides, limite ${fmt(WATER.pest.limit)} µg/L`} {...c.pest} unit="µg/L" digits={2} />
          </div>
          <p className="mt-2 text-xs text-white/40">Pire valeur mesurée sur 12 mois par le contrôle sanitaire des ARS (Hub&apos;Eau){c.derniere ? `, dernières analyses publiées : ${new Date(c.derniere).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}` : ""}.</p>
        </section>

        <div className="mt-12">
          <ShareBar
            title="Classements de la pollution en France · Pollutions+"
            text="Départements et communes classés selon la pollution mesurée (eau, rivières, industrie, sols), d'après les données publiques."
            path="/classements"
          />
        </div>
        <SourcesDonnees ids={CLASSEMENTS_SOURCES} className="mt-6" />
      </div>
    </main>
  );
}
