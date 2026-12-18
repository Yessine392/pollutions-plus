"use client";

import { useMemo, useState } from "react";
import type { NuageData } from "@/lib/formes";
import { Bulle, Cadre, ENCRE2, FOND, GRILLE, Tableau, graduations, nf, useLargeur } from "./kit";

const POINT = "#38bdf8";

/** Corrélation de rang de Spearman : compare les classements, sans supposer une relation en ligne droite. */
function spearman(a: number[], b: number[]): number | null {
  const n = a.length;
  if (n < 8) return null;
  const rang = (v: number[]) => {
    const idx = v.map((x, i) => [x, i]).sort((p, q) => p[0] - q[0]);
    const r = new Array<number>(n);
    for (let i = 0; i < n; ) {
      let j = i;
      while (j + 1 < n && idx[j + 1][0] === idx[i][0]) j++;
      for (let k = i; k <= j; k++) r[idx[k][1]] = (i + j) / 2 + 1;
      i = j + 1;
    }
    return r;
  };
  const ra = rang(a), rb = rang(b);
  const m = (n + 1) / 2;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < n; i++) {
    num += (ra[i] - m) * (rb[i] - m);
    da += (ra[i] - m) ** 2;
    db += (rb[i] - m) ** 2;
  }
  return da && db ? num / Math.sqrt(da * db) : null;
}
const force = (r: number) => (Math.abs(r) < 0.2 ? "aucun lien net" : Math.abs(r) < 0.4 ? "lien faible" : Math.abs(r) < 0.6 ? "lien modéré" : "lien fort");

/** Nuage : un point par département, placé selon deux mesures. Si le nuage s'étire en diagonale,
 * les deux mesures vont ensemble. */
export default function Nuage({ data }: { data: NuageData }) {
  const [kx, setKx] = useState("pest_km2");
  const [ky, setKy] = useState("riv_gly_part");
  const [hover, setHover] = useState<string | null>(null);
  const [ref, largeur] = useLargeur<HTMLDivElement>();
  const mx = data.metrics.find((m) => m.key === kx)!, my = data.metrics.find((m) => m.key === ky)!;
  const H = largeur < 620 ? 440 : 560;
  const mg = { l: 54, r: 20, t: 22, b: 48 };

  const calc = useMemo(() => {
    const pts = data.deps.filter((d) => d.v[kx] != null && d.v[ky] != null && (!mx.log || (d.v[kx] as number) > 0) && (!my.log || (d.v[ky] as number) > 0));
    const axe = (k: string, log: boolean | undefined, a: number, b: number) => {
      const v = pts.map((p) => p.v[k] as number);
      if (!v.length) return { f: () => a, ticks: [] as number[] };
      if (log) {
        const lo = Math.floor(Math.log10(Math.min(...v))), hi = Math.ceil(Math.log10(Math.max(...v)) + 1e-9);
        const ticks: number[] = [];
        for (let d = lo; d <= hi; d++) ticks.push(10 ** d);
        return { f: (x: number) => +(a + ((Math.log10(x) - lo) / Math.max(1, hi - lo)) * (b - a)).toFixed(1), ticks };
      }
      const ticks = graduations(Math.max(...v) * 1.04, 5);
      const hi = ticks[ticks.length - 1] < Math.max(...v) ? ticks[ticks.length - 1] + (ticks[1] - ticks[0]) : ticks[ticks.length - 1];
      if (hi !== ticks[ticks.length - 1]) ticks.push(hi);
      return { f: (x: number) => +(a + (x / hi) * (b - a)).toFixed(1), ticks };
    };
    const X = axe(kx, mx.log, mg.l, largeur - mg.r), Y = axe(ky, my.log, H - mg.b, mg.t);
    const med = (k: string) => {
      const v = pts.map((p) => p.v[k] as number).sort((a, b) => a - b);
      return v.length ? v[Math.floor(v.length / 2)] : 0;
    };
    const rho = spearman(pts.map((p) => p.v[kx] as number), pts.map((p) => p.v[ky] as number));
    // on nomme les extrêmes, sans chevauchement
    const cand = [...[...pts].sort((a, b) => (b.v[kx] as number) - (a.v[kx] as number)).slice(0, 3), ...[...pts].sort((a, b) => (b.v[ky] as number) - (a.v[ky] as number)).slice(0, 3), ...[...pts].sort((a, b) => (a.v[kx] as number) - (b.v[kx] as number)).slice(0, 1)];
    const noms: { code: string; x: number; y: number }[] = [];
    for (const p of cand) {
      const x = X.f(p.v[kx] as number), y = Y.f(p.v[ky] as number);
      if (noms.some((q) => q.code === p.code || (Math.abs(q.x - x) < 90 && Math.abs(q.y - y) < 16))) continue;
      noms.push({ code: p.code, x, y });
    }
    return { pts, X, Y, mdx: med(kx), mdy: med(ky), rho, noms: new Set(noms.map((q) => q.code)) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, kx, ky, largeur, H]);

  const hv = calc.pts.find((p) => p.code === hover);
  const sel = (v: string, set: (k: string) => void, autre: string, label: string) => (
    <label className="flex items-center gap-2 text-sm text-white/70">
      {label}
      <select value={v} onChange={(e) => set(e.target.value)} className="max-w-[230px] rounded-xl bg-white/[0.06] px-3 py-1.5 text-sm text-white ring-1 ring-white/15 [color-scheme:dark]">
        {data.metrics.filter((m) => m.key !== autre).map((m) => (
          <option key={m.key} value={m.key}>
            {m.court}
          </option>
        ))}
      </select>
    </label>
  );
  const tick = (t: number, m: typeof mx) => nf(t, t < 10 && !m.log ? Math.min(1, m.dec) : 0);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-2">
        {sel(kx, setKx, ky, "En largeur")}
        {sel(ky, setKy, kx, "En hauteur")}
        <button onClick={() => { setKx(ky); setKy(kx); }} className="pp-chip">
          Inverser
        </button>
      </div>
      {calc.rho != null && (
        <p className="mb-3 text-sm text-white/75">
          Sur {calc.pts.length} départements, corrélation de rang : <b className="pp-num text-white">{nf(calc.rho, 2)}</b>, {force(calc.rho)}
          {Math.abs(calc.rho) >= 0.2 ? (calc.rho > 0 ? " (les deux mesures montent ensemble)" : " (quand l'une monte, l'autre baisse)") : ""}. Un lien n&apos;est pas une cause.
        </p>
      )}
      <Cadre>
        <div ref={ref} className="relative">
          <svg width={largeur} height={H} viewBox={`0 0 ${largeur} ${H}`} className="block" role="img" aria-label={`${mx.label} et ${my.label} : un point par département`} onMouseLeave={() => setHover(null)}>
            {calc.X.ticks.map((t) => (
              <g key={`x${t}`}>
                <line x1={calc.X.f(t)} x2={calc.X.f(t)} y1={mg.t} y2={H - mg.b} stroke={GRILLE} />
                <text x={calc.X.f(t)} y={H - mg.b + 18} textAnchor="middle" fontSize={11} fill={ENCRE2} className="pp-num">
                  {tick(t, mx)}
                </text>
              </g>
            ))}
            {calc.Y.ticks.map((t) => (
              <g key={`y${t}`}>
                <line x1={mg.l} x2={largeur - mg.r} y1={calc.Y.f(t)} y2={calc.Y.f(t)} stroke={GRILLE} />
                <text x={mg.l - 8} y={calc.Y.f(t) + 4} textAnchor="end" fontSize={11} fill={ENCRE2} className="pp-num">
                  {tick(t, my)}
                </text>
              </g>
            ))}
            <text x={largeur - mg.r} y={H - 8} textAnchor="end" fontSize={11.5} fill={ENCRE2}>
              {mx.court}, {mx.unite}
              {mx.log ? " (échelle ×10)" : ""} →
            </text>
            <text x={mg.l - 44} y={13} fontSize={11.5} fill={ENCRE2}>
              ↑ {my.court}, {my.unite}
              {my.log ? " (échelle ×10)" : ""}
            </text>
            <line x1={calc.X.f(calc.mdx)} x2={calc.X.f(calc.mdx)} y1={mg.t} y2={H - mg.b} stroke={ENCRE2} strokeWidth={1.5} strokeDasharray="6 4" opacity={0.6} />
            <line x1={mg.l} x2={largeur - mg.r} y1={calc.Y.f(calc.mdy)} y2={calc.Y.f(calc.mdy)} stroke={ENCRE2} strokeWidth={1.5} strokeDasharray="6 4" opacity={0.6} />
            <text x={calc.X.f(calc.mdx) + 5} y={mg.t + 11} fontSize={10.5} fill={ENCRE2}>
              médiane {nf(calc.mdx, mx.dec)}
            </text>
            <text x={largeur - mg.r - 4} y={calc.Y.f(calc.mdy) - 5} textAnchor="end" fontSize={10.5} fill={ENCRE2}>
              médiane {nf(calc.mdy, my.dec)}
            </text>
            {calc.pts.map((p) => {
              const x = calc.X.f(p.v[kx] as number), y = calc.Y.f(p.v[ky] as number);
              const on = hover === p.code;
              const meme = hv && hv.reg === p.reg;
              return (
                <g key={p.code} onMouseEnter={() => setHover(p.code)} onClick={() => setHover(p.code)}>
                  <circle cx={x} cy={y} r={14} fill="transparent" />
                  <circle cx={x} cy={y} r={on ? 7.5 : 5.5} fill={hv && !meme ? "#7c8aa0" : POINT} fillOpacity={hv && !meme ? 0.6 : 0.92} stroke={on ? "#fff" : FOND} strokeWidth={2} />
                  {(calc.noms.has(p.code) || on) && (
                    <text x={x + (x > largeur - 130 ? -10 : 10)} y={y + 4} textAnchor={x > largeur - 130 ? "end" : "start"} fontSize={11.5} fill="#fff" className="pointer-events-none" style={{ paintOrder: "stroke", stroke: FOND, strokeWidth: 4 }}>
                      {p.nom}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
          {hv && (
            <Bulle x={calc.X.f(hv.v[kx] as number)} y={calc.Y.f(hv.v[ky] as number) + 46} largeur={largeur}>
              <div className="font-semibold text-white">
                {hv.nom} <span className="text-white/40">{hv.code}</span>
              </div>
              <div className="text-white/50">{hv.regNom} (région en bleu)</div>
              <div>
                {mx.court} : <b className="pp-num text-white">{nf(hv.v[kx], mx.dec)}</b> {mx.unite}
              </div>
              <div>
                {my.court} : <b className="pp-num text-white">{nf(hv.v[ky], my.dec)}</b> {my.unite}
              </div>
            </Bulle>
          )}
        </div>
      </Cadre>
      <p className="mt-3 max-w-3xl text-xs leading-relaxed text-white/50">
        En largeur : {mx.label.toLowerCase()}, {mx.quoi}. En hauteur : {my.label.toLowerCase()}, {my.quoi}. Les départements sans mesure pour l&apos;une des deux ne sont pas tracés. « Échelle ×10 » : chaque graduation vaut dix fois la précédente. Les pesticides sont comptés là où ils sont achetés, pas forcément là où ils sont épandus.
      </p>
      <Tableau titre={`${mx.label} et ${my.label} par département`} colonnes={["Département", `${mx.court} (${mx.unite})`, `${my.court} (${my.unite})`]} lignes={[...calc.pts].sort((a, b) => a.code.localeCompare(b.code)).map((p) => [`${p.code} ${p.nom}`, nf(p.v[kx], mx.dec), nf(p.v[ky], my.dec)])} />
    </div>
  );
}
