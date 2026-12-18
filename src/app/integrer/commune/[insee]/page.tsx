import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AutoHeight } from "@/components/diffusion/AutoHeight";
import { GradeBadge } from "@/components/usages/ScoreCard";
import { DOMAIN_KEYS, DOMAINS, indiceCommune } from "@/lib/indice";
import { WATER, type WaterKey, fmt } from "@/lib/pollutants";
import { communeContext, communeSummary } from "@/lib/server-data";
import { COMMUNE_SOURCES, SOURCES } from "@/lib/sources";

type P = PageProps<"/integrer/commune/[insee]">;

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { insee } = await params;
  const s = await communeSummary(insee);
  return {
    title: s ? `Pollution à ${s.nom} · Pollutions+` : "Pollutions+",
    robots: { index: false, follow: true },
    alternates: { canonical: `/commune/${insee}` },
  };
}

const SITE = "https://pollutions-plus.vercel.app";

/** Fiche commune à intégrer dans un article ou un site (iframe). Aucun élément de navigation : un seul lien vers la fiche complète. */
async function Card({ params, searchParams }: P) {
  const { insee } = await params;
  const sp = await searchParams;
  const [s, x, ctx] = await Promise.all([communeSummary(insee), indiceCommune(insee), communeContext(insee)]);
  if (!s) notFound();
  const sans = typeof sp.sans === "string" ? sp.sans.split(",") : [];
  const showIndice = !!x && !sans.includes("indice");
  const showEau = !sans.includes("eau");
  const showAutour = !sans.includes("autour");
  const href = `${SITE}/commune/${s.code}?utm_source=integration`;
  const pct = x ? Math.round(x.rang * 100) : 0;
  return (
    <article className="flex min-h-dvh flex-col gap-4 p-4 sm:p-5">
      <AutoHeight id={`commune-${s.code}`} />
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] uppercase tracking-[0.2em] text-teal-300/80">Pollution à</p>
          <h1 className="truncate font-[family-name:var(--font-instrument-serif)] text-3xl leading-tight">{s.nom}</h1>
          <p className="text-xs text-white/50">
            {ctx.dep ? `${ctx.dep.nom} (${ctx.dep.code})` : ""} · INSEE {s.code}
          </p>
        </div>
        <a href={href} target="_blank" rel="noopener" className="shrink-0 text-sm font-semibold tracking-tight text-white/85 hover:text-white">
          Pollutions<span className="text-teal-300">+</span>
        </a>
      </header>

      {showIndice && x && (
        <section aria-label="Indice Pollutions+" className="rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10">
          <div className="flex items-center gap-4">
            <GradeBadge grade={x.grade} size="ml" />
            <div>
              <p className="text-2xl font-semibold tabular-nums">
                {x.score}
                <span className="text-sm text-white/45"> / 100</span>
              </p>
              <p className="text-xs text-white/60">
                {pct === 0 ? "Parmi les communes les moins exposées" : `Plus exposée que ${pct} % des communes françaises`}
              </p>
            </div>
          </div>
          <ul className="mt-3 grid grid-cols-5 gap-1.5">
            {DOMAIN_KEYS.map((k) => (
              <li key={k} className="flex flex-col items-center gap-1 text-center" title={x.notes[k]?.detail ?? "Pas de mesure"}>
                <GradeBadge grade={x.notes[k]?.grade ?? null} size="sm" />
                <span className="text-[10px] leading-tight text-white/55">{DOMAINS[k].label.replace(/ \(.*\)/, "")}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {showEau && (
        <section aria-label="Eau du robinet">
          <h2 className="mb-2 text-xs font-medium uppercase tracking-[0.15em] text-white/50">Eau du robinet, pire analyse sur 12 mois</h2>
          <div className="grid grid-cols-3 gap-2">
            {(Object.keys(WATER) as WaterKey[]).map((k) => {
              const e = s.eau[k];
              const over = !!e && e.max > WATER[k].limit;
              return (
                <div key={k} className={`rounded-xl p-2.5 ring-1 ${over ? "bg-rose-500/10 ring-rose-400/30" : "bg-white/5 ring-white/10"}`}>
                  <p className="text-[10px] uppercase tracking-wider text-white/50">{WATER[k].short}</p>
                  <p className={`text-base font-semibold tabular-nums ${over ? "text-rose-300" : ""}`}>
                    {!e ? "–" : e.max > 0 ? fmt(e.max, k === "no3" ? 1 : 3) : "non détecté"}
                    {e && e.max > 0 && <span className="text-[10px] font-normal text-white/50"> {WATER[k].unit}</span>}
                  </p>
                  <p className="text-[10px] text-white/45">{!e ? "pas d'analyse" : over ? "au-dessus de la limite" : `limite ${fmt(WATER[k].limit, 3)}`}</p>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {showAutour && (
        <section aria-label="Autour de la commune" className="grid grid-cols-2 gap-2 text-sm">
          <p className="rounded-xl bg-white/5 p-2.5 ring-1 ring-white/10">
            <strong className="text-lg tabular-nums text-orange-200">{s.industrie.length}</strong>{" "}
            <span className="text-xs text-white/60">site{s.industrie.length > 1 ? "s" : ""} industriel{s.industrie.length > 1 ? "s" : ""} déclarant des rejets à 10 km</span>
          </p>
          <p className="rounded-xl bg-white/5 p-2.5 ring-1 ring-white/10">
            <strong className="text-lg tabular-nums text-amber-200">{s.sols.length}</strong>{" "}
            <span className="text-xs text-white/60">sol{s.sols.length > 1 ? "s" : ""} pollué{s.sols.length > 1 ? "s" : ""} recensé{s.sols.length > 1 ? "s" : ""} à 3 km</span>
          </p>
        </section>
      )}

      <footer className="mt-auto flex flex-wrap items-end justify-between gap-2 border-t border-white/10 pt-3 text-[10px] leading-snug text-white/50">
        <p className="max-w-[70%]">
          Sources : {COMMUNE_SOURCES.map((id) => SOURCES[id].mention).join(" ; ")}. Licence Ouverte 2.0 et ODbL.
        </p>
        <a href={href} target="_blank" rel="noopener" className="rounded-full bg-white px-3 py-1 text-[11px] font-medium text-slate-900 hover:bg-teal-200">
          Fiche complète →
        </a>
      </footer>
    </article>
  );
}

export default function Page(props: P) {
  return (
    <main id="contenu" className="min-h-dvh bg-[#070a12] text-white">
      <Suspense fallback={<p className="p-4 text-sm text-white/50">Chargement…</p>}>
        <Card {...props} />
      </Suspense>
    </main>
  );
}
