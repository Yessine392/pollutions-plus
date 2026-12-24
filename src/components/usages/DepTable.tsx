"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { DepRank } from "@/lib/usages";
import { GRADE_COLORS } from "@/lib/indice-shared";

type Col = { k: string; label: string; get: (d: DepRank) => number; fmt: (d: DepRank) => string; title?: string };
const pct = (a: [number, number]) => (a[1] ? a[0] / a[1] : 0);
const nf = (v: number, d = 0) => v.toLocaleString("fr-FR", { maximumFractionDigits: d });
/** « au-dessus / mesurées » ; un tiret quand rien n'a été mesuré, à ne pas confondre avec zéro dépassement. */
const surTotal = (a: [number, number]) => (a[1] ? (a[0] ? `${a[0]} / ${a[1]}` : "0") : "–");

const COLS: Col[] = [
  { k: "score", label: "Indice", get: (d) => d.score, fmt: (d) => `${d.score}` , title: "Moyenne de l'indice Pollutions+ des communes" },
  { k: "pfas", label: "PFAS robinet", get: (d) => pct(d.pfas), fmt: (d) => surTotal(d.pfas), title: "Communes au-dessus de la limite / communes testées" },
  { k: "no3", label: "Nitrates robinet", get: (d) => pct(d.no3), fmt: (d) => surTotal(d.no3), title: "Communes au-dessus de 50 mg/L / communes testées" },
  { k: "pest", label: "Pesticides robinet", get: (d) => pct(d.pest), fmt: (d) => surTotal(d.pest), title: "Communes au-dessus de la limite / communes testées" },
  { k: "gly", label: "Glyphosate rivières", get: (d) => pct(d.gly), fmt: (d) => surTotal(d.gly), title: "Stations au-dessus de 0,1 µg/L / stations suivies" },
  { k: "ind", label: "Sites industriels", get: (d) => d.ind, fmt: (d) => nf(d.ind) },
  { k: "sols", label: "Sols pollués", get: (d) => d.sols, fmt: (d) => nf(d.sols) },
];

/** Tableau des départements, triable par colonne (le plus exposé en haut). */
export function DepTable({ deps }: { deps: DepRank[] }) {
  const [sort, setSort] = useState("score");
  const rows = useMemo(() => {
    const c = COLS.find((x) => x.k === sort)!;
    // indice : le plus bas (le plus exposé) en premier ; ailleurs : la plus grande valeur en premier
    return [...deps].sort((a, b) => (sort === "score" ? c.get(a) - c.get(b) : c.get(b) - c.get(a)) || a.nom.localeCompare(b.nom));
  }, [deps, sort]);
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] text-sm">
        <thead>
          <tr className="text-left text-xs text-white/50">
            <th className="py-2 pr-3 font-normal">#</th>
            <th className="py-2 pr-3 font-normal">Département</th>
            {COLS.map((c) => (
              <th key={c.k} className="py-2 pr-3 font-normal" title={c.title} aria-sort={sort === c.k ? "descending" : "none"}>
                <button type="button" onClick={() => setSort(c.k)} className={sort === c.k ? "text-teal-300" : "hover:text-white"}>
                  {c.label} {sort === c.k ? "↓" : ""}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((d, i) => (
            <tr key={d.code} className="border-t border-white/5">
              <td className="py-2 pr-3 tabular-nums text-white/40">{i + 1}</td>
              <td className="py-2 pr-3">
                <Link href={`/territoire/dep/${d.code}`} className="hover:text-teal-300">
                  {d.nom} <span className="text-white/35">{d.code}</span>
                </Link>
              </td>
              {COLS.map((c) =>
                c.k === "score" ? (
                  <td key={c.k} className="py-2 pr-3">
                    <span className="inline-flex items-center gap-2 tabular-nums">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: GRADE_COLORS[d.grade] }} />
                      {d.score}
                    </span>
                  </td>
                ) : (
                  <td key={c.k} className={`py-2 pr-3 tabular-nums ${sort === c.k ? "text-white" : "text-white/65"}`}>
                    {c.fmt(d)}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
