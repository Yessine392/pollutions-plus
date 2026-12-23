"use client";

import { useMemo, useState } from "react";
import type { DepShape } from "@/lib/depviz";
import { type Cell, RIV, type RivKey, cellValue, fmtV, moisLabel, rivColor, rivGradientCss } from "./rivScale";

type Props = {
  shapes: DepShape[];
  months: string[];
  dep: Record<string, Record<string, Cell[]>>;
  depReg: Record<string, string>;
  regNom: Record<string, string>;
  w: number;
  h: number;
};

/** Matrice départements × mois, rangée par région, reliée à une petite carte du mois survolé. */
export default function Calendrier({ shapes, months, dep, depReg, regNom, w, h }: Props) {
  const [key, setKey] = useState<RivKey>("gly");
  const [cur, setCur] = useState<{ code: string | null; m: number }>({ code: null, m: months.length - 1 });
  const nom = useMemo(() => new Map(shapes.map((s) => [s.code, s.nom])), [shapes]);

  const groups = useMemo(() => {
    const g = new Map<string, string[]>();
    for (const s of shapes) {
      if (!dep[s.code]) continue;
      const r = depReg[s.code] ?? "?";
      (g.get(r) ?? g.set(r, []).get(r)!).push(s.code);
    }
    return [...g.entries()].sort((a, b) => (regNom[a[0]] ?? a[0]).localeCompare(regNom[b[0]] ?? b[0], "fr")).map(([r, codes]) => ({ r, codes: codes.sort() }));
  }, [shapes, dep, depReg, regNom]);

  const v = (code: string, m: number) => cellValue(key, dep[code]?.[key]?.[m]);
  const curV = cur.code ? v(cur.code, cur.m) : null;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="min-w-0">
        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          {(Object.keys(RIV) as RivKey[]).map((k) => (
            <button key={k} onClick={() => setKey(k)} data-active={k === key} aria-pressed={k === key} className="pp-chip">
              {RIV[k].short}
            </button>
          ))}
          <span className="ml-auto flex items-center gap-2 text-[11px] text-white/50">
            0 <span className="h-2 w-28 rounded-full" style={{ background: rivGradientCss }} /> {RIV[key].max} {RIV[key].unit}
          </span>
        </div>
        <div data-theme="sombre" className="overflow-x-auto rounded-3xl bg-[#070b12] p-4 ring-1 ring-white/10" onMouseLeave={() => setCur((c) => ({ ...c, code: null }))}>
          <table className="border-separate border-spacing-[2px] text-[10px]">
            <thead>
              <tr>
                <th />
                {months.map((m, i) => (
                  <th key={m} className={`w-6 font-normal ${i === cur.m ? "text-white" : "text-white/40"}`}>
                    <span className="block -rotate-45 whitespace-nowrap">{moisLabel(m).slice(0, 4)}</span>
                    {(i === 0 || m.endsWith("-01")) && <span className="block text-[9px] text-white/30">{m.slice(0, 4)}</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => [
                <tr key={`r${g.r}`}>
                  <td colSpan={months.length + 1} className="pb-1 pt-3 text-[10px] uppercase tracking-widest text-white/35">
                    {regNom[g.r] ?? g.r}
                  </td>
                </tr>,
                ...g.codes.map((code) => (
                  <tr key={code}>
                    <th scope="row" className={`max-w-[150px] truncate pr-2 text-left font-normal ${cur.code === code ? "text-white" : "text-white/55"}`}>
                      <a href={`/territoire/dep/${code}`} className="hover:underline">
                        <span className="pp-num text-white/35">{code}</span> {nom.get(code)}
                      </a>
                    </th>
                    {months.map((m, i) => {
                      const x = v(code, i);
                      const on = cur.code === code && cur.m === i;
                      return (
                        <td
                          key={m}
                          onMouseEnter={() => setCur({ code, m: i })}
                          title={`${nom.get(code)}, ${moisLabel(m, true)} : ${fmtV(key, x)}`}
                          className="h-4 w-6 rounded-[3px] transition-[box-shadow]"
                          style={{
                            background: rivColor(key, x),
                            boxShadow: on ? "0 0 0 1.5px #fff, 0 0 14px rgba(255,255,255,.5)" : x != null && x >= RIV[key].max ? `0 0 8px ${rivColor(key, x)}` : undefined,
                          }}
                        />
                      );
                    })}
                  </tr>
                )),
              ])}
            </tbody>
          </table>
        </div>
      </div>
      <aside className="space-y-3 lg:sticky lg:top-6 lg:self-start">
        <div data-theme="sombre" className="rounded-3xl bg-[#070b12] p-3 ring-1 ring-white/10">
          <svg viewBox={`0 0 ${w} ${h}`} className="block h-auto w-full" role="img" aria-label={`${RIV[key].label}, ${moisLabel(months[cur.m], true)}, par département`}>
            {shapes.map((s) => (
              <path
                key={s.code}
                d={s.d}
                fill={rivColor(key, v(s.code, cur.m))}
                stroke={cur.code === s.code ? "#fff" : "rgba(8,12,20,.9)"}
                strokeWidth={cur.code === s.code ? 3 : 0.8}
                onMouseEnter={() => dep[s.code] && setCur((c) => ({ ...c, code: s.code }))}
              />
            ))}
          </svg>
        </div>
        <div className="rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10">
          <p className="pp-eyebrow">{moisLabel(months[cur.m], true)}</p>
          {cur.code ? (
            <>
              <p className="mt-1 font-semibold">{nom.get(cur.code)}</p>
              <p className="text-2xl pp-num text-white">{fmtV(key, curV)}</p>
              <p className="text-xs text-white/50">
                {RIV[key].how}, {dep[cur.code]?.[key]?.[cur.m]?.[0] ?? 0} analyses
              </p>
            </>
          ) : (
            <p className="mt-1 text-xs text-white/55">Survolez une case : la carte montre ce mois-là pour toute la France.</p>
          )}
        </div>
        <input
          type="range"
          min={0}
          max={months.length - 1}
          value={cur.m}
          onChange={(e) => setCur((c) => ({ ...c, m: +e.target.value }))}
          className="w-full accent-cyan-300"
          aria-label="Mois affiché sur la carte"
        />
      </aside>
    </div>
  );
}
