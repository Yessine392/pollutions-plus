import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CommuneSearch } from "@/components/usages/CommuneSearch";
import { GradeBadge, ScoreCard } from "@/components/usages/ScoreCard";
import { ShareBar } from "@/components/usages/ShareBar";
import { SiteNav } from "@/components/usages/SiteNav";
import { indiceCommune } from "@/lib/indice";
import { WATER, type WaterKey, fmt } from "@/lib/pollutants";
import { communeSummary } from "@/lib/server-data";
import { COMMUNE_SOURCES } from "@/lib/sources";
import { SourcesDonnees } from "@/components/site/SourcesDonnees";

export const metadata: Metadata = {
  title: "Comparer des communes : eau, air, industrie, sols · Pollutions+",
  description: "Comparez jusqu'à quatre communes françaises : eau du robinet, air, rivières, industrie et sols pollués.",
  alternates: { canonical: "/comparer" },
};

type Row = { label: string; unit?: string; get: (d: Data) => number | null; digits?: number; lowerIsBetter?: boolean };
type Data = { s: NonNullable<Awaited<ReturnType<typeof communeSummary>>>; x: Awaited<ReturnType<typeof indiceCommune>> };

const ROWS: Row[] = [
  { label: "Indice Pollutions+", unit: "/100", get: (d) => d.x?.score ?? null, digits: 0, lowerIsBetter: false },
  ...(Object.keys(WATER) as WaterKey[]).map(
    (k): Row => ({ label: `${WATER[k].short} au robinet (pire, 12 mois)`, unit: WATER[k].unit, get: (d) => d.s.eau[k]?.max ?? null, digits: 3 }),
  ),
  { label: "Nitrates, rivière proche", unit: "mg/L", get: (d) => d.s.riviere?.no3 ?? null, digits: 0 },
  { label: "Glyphosate, rivière proche", unit: "µg/L", get: (d) => d.s.riviere?.gly ?? null, digits: 3 },
  { label: "Sites industriels à 10 km", get: (d) => d.x?.nInd ?? d.s.industrie.length, digits: 0 },
  { label: "Sols pollués à 3 km", get: (d) => d.x?.nSols ?? d.s.sols.length, digits: 0 },
  { label: "Data centers à 10 km", get: (d) => d.s.datacenters, digits: 0 },
];

async function Content({ searchParams }: { searchParams: PageProps<"/comparer">["searchParams"] }) {
  const sp = await searchParams;
  const raw = typeof sp.c === "string" ? sp.c : "";
  const codes = [...new Set(raw.split(",").filter((c) => /^[0-9AB]{5}$/.test(c)))].slice(0, 4);
  const data = (await Promise.all(codes.map(async (c) => ({ s: await communeSummary(c), x: await indiceCommune(c) })))).filter(
    (d): d is Data => !!d.s,
  );
  const cols = data.length;
  const without = (code: string) => {
    const rest = data.map((d) => d.s.code).filter((c) => c !== code);
    return rest.length ? `/comparer?c=${rest.join(",")}` : "/comparer";
  };

  return (
    <>
      <div className="mt-6 max-w-xl">
        <CommuneSearch target="comparer" current={data.map((d) => d.s.code)} placeholder={cols ? "Ajouter une commune…" : "Première commune…"} />
        {cols === 0 && (
          <p className="mt-3 text-sm text-white/50">
            Exemples :{" "}
            <Link className="underline decoration-white/30 hover:text-white" href="/comparer?c=69123,13055,75056">
              Lyon, Marseille, Paris
            </Link>{" "}
            ·{" "}
            <Link className="underline decoration-white/30 hover:text-white" href="/comparer?c=35238,44109,29019">
              Rennes, Nantes, Brest
            </Link>
          </p>
        )}
      </div>

      {cols > 0 && (
        <>
          <div className={`mt-8 grid gap-4 ${cols > 1 ? "md:grid-cols-2" : ""} ${cols > 2 ? "xl:grid-cols-4" : ""}`}>
            {data.map((d) => (
              <div key={d.s.code}>
                <div className="mb-2 flex items-baseline justify-between gap-2">
                  <Link href={`/commune/${d.s.code}`} className="text-lg font-semibold hover:text-teal-300">
                    {d.s.nom}
                  </Link>
                  <Link href={without(d.s.code)} className="text-xs text-white/40 hover:text-rose-300" aria-label={`Retirer ${d.s.nom}`}>
                    retirer ✕
                  </Link>
                </div>
                {d.x ? <ScoreCard x={d.x} compact /> : <p className="text-white/50">Pas d&apos;indice disponible.</p>}
              </div>
            ))}
          </div>

          {cols > 1 && (
            <div className="mt-10 overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="text-left text-white/50">
                    <th className="py-2 pr-4 font-normal">Mesure</th>
                    {data.map((d) => (
                      <th key={d.s.code} className="py-2 pr-4 font-medium text-white">
                        <span className="inline-flex items-center gap-2">
                          <GradeBadge grade={d.x?.grade ?? null} size="sm" />
                          {d.s.nom}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {ROWS.map((r) => {
                    const vals = data.map((d) => r.get(d));
                    const nums = vals.filter((v): v is number => v != null);
                    const best = nums.length > 1 ? (r.lowerIsBetter === false ? Math.max(...nums) : Math.min(...nums)) : null;
                    const worst = nums.length > 1 ? (r.lowerIsBetter === false ? Math.min(...nums) : Math.max(...nums)) : null;
                    return (
                      <tr key={r.label} className="border-t border-white/5">
                        <td className="py-2.5 pr-4 text-white/65">{r.label}</td>
                        {vals.map((v, i) => (
                          <td
                            key={i}
                            className={`py-2.5 pr-4 tabular-nums ${v != null && best !== worst && v === worst ? "text-rose-300" : v != null && best !== worst && v === best ? "text-teal-300" : ""}`}
                          >
                            {v == null ? "–" : `${fmt(v, r.digits)}${r.unit ? ` ${r.unit}` : ""}`}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="mt-2 text-xs text-white/40">En vert la valeur la plus favorable, en rose la moins favorable.</p>
            </div>
          )}

          <div className="mt-8">
            <ShareBar
              title={`Comparaison : ${data.map((d) => d.s.nom).join(", ")} · Pollutions+`}
              text={`${data.map((d) => `${d.s.nom} ${d.x?.score ?? "?"}/100`).join(" · ")} : la pollution comparée, d'après les données publiques.`}
              path={`/comparer?c=${data.map((d) => d.s.code).join(",")}`}
              csv={`/api/export/${data.map((d) => d.s.code).join(",")}?format=csv`}
              json={`/api/export/${data.map((d) => d.s.code).join(",")}?format=json`}
            />
          </div>
          <SourcesDonnees ids={COMMUNE_SOURCES} className="mt-6" />
        </>
      )}
    </>
  );
}

export default function Page({ searchParams }: PageProps<"/comparer">) {
  return (
    <main id="contenu" className="min-h-dvh overflow-y-auto bg-[var(--pp-bg)] px-5 py-8 text-white sm:px-10">
      <div className="mx-auto max-w-6xl pb-16">
        <SiteNav current="/comparer" />
        <h1 className="pp-display text-[2.6rem] leading-[1.05] sm:text-5xl">Comparer des communes</h1>
        <p className="mt-3 max-w-2xl text-white/60">
          Jusqu&apos;à quatre communes côte à côte : l&apos;indice, ses notes d&apos;eau et d&apos;air et les mesures qui les fondent.
        </p>
        <Suspense fallback={<p className="mt-6 text-white/50">Chargement…</p>}>
          <Content searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}
