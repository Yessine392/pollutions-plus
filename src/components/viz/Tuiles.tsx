"use client";

import { useMemo, useState } from "react";
import type { TuilesData } from "@/lib/formes";
import { Bulle, Cadre, Codage, ENCRE2, Puces, Tableau, lisse, nf, rampe, useLargeur } from "./kit";

type Mode = "courbes" | "bandes";
const TEINTE: [number, number, number] = [56, 189, 248];
const TRAIT = "#38bdf8";

/** La France en grille : une tuile par département, rangée au plus près de sa place. Chaque tuile
 * porte toute la série, en courbe (même échelle partout) ou en bandes de couleur, une par année. */
export default function Tuiles({ data }: { data: TuilesData }) {
  const [key, setKey] = useState(data.indics[0].key);
  const [mode, setMode] = useState<Mode>("bandes");
  const [hover, setHover] = useState<string | null>(null);
  const [ref, largeur] = useLargeur<HTMLDivElement>();
  const ind = data.indics.find((i) => i.key === key)!;
  const n = ind.annees.length;

  const max = useMemo(() => {
    // haut de l'échelle : la valeur dépassée par 2 % des mesures seulement, pour qu'un seul
    // département hors norme n'éteigne pas tous les autres
    const all: number[] = [];
    for (const s of Object.values(ind.dep)) for (const v of s) if (v != null) all.push(v);
    all.sort((a, b) => a - b);
    return all[Math.floor(all.length * 0.98)] || all[all.length - 1] || 1;
  }, [ind]);

  // grille resserrée sur les cases occupées
  const c0 = Math.min(...data.tuiles.map((t) => t.col)), c1 = Math.max(...data.tuiles.map((t) => t.col));
  const r0 = Math.min(...data.tuiles.map((t) => t.row)), r1 = Math.max(...data.tuiles.map((t) => t.row));
  const S = 100, G = 8;
  const W = (c1 - c0 + 1) * S, H = (r1 - r0 + 1) * S;
  const k = largeur / W;
  const tuile = hover ? data.tuiles.find((t) => t.code === hover) : null;
  const serie = tuile ? ind.dep[tuile.code] : null;
  const premier = (s: (number | null)[]) => s.findIndex((v) => v != null);
  const dernier = (s: (number | null)[]) => s.length - 1 - [...s].reverse().findIndex((v) => v != null);

  const dessin = (s: (number | null)[] | undefined, w: number, h: number, pad: number) => {
    if (!s) return null;
    if (mode === "bandes") {
      const bw = (w - 2 * pad) / n;
      return s.map((v, i) => (v == null ? null : <rect key={i} x={pad + i * bw} y={pad} width={bw + 0.4} height={h - 2 * pad} fill={rampe(v / max, TEINTE)} shapeRendering="crispEdges" />));
    }
    const pts: [number, number][][] = [[]];
    s.forEach((v, i) => {
      if (v == null) {
        if (pts[pts.length - 1].length) pts.push([]);
      } else pts[pts.length - 1].push([pad + (i / (n - 1)) * (w - 2 * pad), h - pad - Math.min(1, v / max) * (h - 2 * pad - 14)]);
    });
    return pts
      .filter((p) => p.length > 1)
      .map((p, i) => {
        const d = lisse(p);
        return (
          <g key={i}>
            <path d={`${d}L${p[p.length - 1][0]},${h - pad}L${p[0][0]},${h - pad}Z`} fill={TRAIT} fillOpacity={0.14} />
            <path d={d} fill="none" stroke={TRAIT} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </g>
        );
      });
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Puces label="Mesure" options={data.indics.map((i) => ({ key: i.key, label: i.court }))} value={key} onChange={setKey} />
        <Codage options={[{ key: "bandes", label: "Bandes" }, { key: "courbes", label: "Courbes" }]} value={mode} onChange={setMode} />
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <Cadre className="p-3 sm:p-5">
          <div ref={ref} className="relative">
            <svg viewBox={`0 0 ${W} ${H}`} className="block w-full" role="img" aria-label={`${ind.label}, par département, de ${ind.annees[0]} à ${ind.annees[n - 1]}`}>
              {data.tuiles.map((t) => {
                const x = (t.col - c0) * S + G / 2, y = (t.row - r0) * S + G / 2, w = S - G;
                const s = ind.dep[t.code];
                return (
                  <a key={t.code} href={`/territoire/dep/${t.code}`} aria-label={`${t.nom}`} onMouseEnter={() => setHover(t.code)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(t.code)} onBlur={() => setHover(null)}>
                    <g transform={`translate(${x},${y})`}>
                      <clipPath id={`t${t.code}`}>
                        <rect width={w} height={w} rx={12} />
                      </clipPath>
                      <rect width={w} height={w} rx={12} fill="rgba(255,255,255,.045)" />
                      <g clipPath={`url(#t${t.code})`}>{dessin(s, w, w, mode === "bandes" ? 0 : 7)}</g>
                      <rect width={w} height={w} rx={12} fill="none" stroke={hover === t.code ? "#fff" : "rgba(255,255,255,.1)"} strokeWidth={hover === t.code ? 3 : 1} />
                      <text x={9} y={24} fontSize={19} fontWeight={600} fill="#fff" style={{ paintOrder: "stroke", stroke: "rgba(7,11,18,.75)", strokeWidth: 5 }} className="pp-num pointer-events-none select-none">
                        {t.code}
                      </text>
                    </g>
                  </a>
                );
              })}
            </svg>
            {tuile && (
              <Bulle x={((tuile.col - c0) * S + S / 2) * k} y={((tuile.row - r0) * S + S / 2) * k} largeur={largeur}>
                <div className="font-semibold text-white">
                  {tuile.nom} <span className="text-white/40">{tuile.code}</span>
                </div>
                {serie && premier(serie) >= 0 ? (
                  <>
                    <div>
                      {ind.annees[premier(serie)]} : <b className="pp-num text-white">{nf(serie[premier(serie)], ind.dec)}</b> {ind.unite}
                    </div>
                    <div>
                      {ind.annees[dernier(serie)]} : <b className="pp-num text-white">{nf(serie[dernier(serie)], ind.dec)}</b> {ind.unite}
                    </div>
                  </>
                ) : (
                  <div>Pas de mesure suivie dans ce département.</div>
                )}
              </Bulle>
            )}
          </div>
        </Cadre>
        <aside className="space-y-4">
          <div className="rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10">
            <p className="pp-eyebrow">France entière</p>
            <svg viewBox="0 0 260 90" className="mt-2 block w-full" role="img" aria-label={`France : de ${nf(ind.fr[0], ind.dec)} à ${nf(ind.fr[n - 1], ind.dec)} ${ind.unite}`}>
              <clipPath id="tfr">
                <rect width={260} height={90} rx={10} />
              </clipPath>
              <rect width={260} height={90} rx={10} fill="rgba(255,255,255,.045)" />
              <g clipPath="url(#tfr)">{dessin(ind.fr, 260, 90, mode === "bandes" ? 0 : 8)}</g>
            </svg>
            <div className="mt-1 flex justify-between text-[11px] text-white/50 pp-num">
              <span>{ind.annees[0]}</span>
              <span>{ind.annees[n - 1]}</span>
            </div>
            <p className="mt-2 text-sm text-white/80">
              <b className="pp-num">{nf(ind.fr[premier(ind.fr)], ind.dec)}</b> <span className="text-white/40">→</span> <b className="pp-num">{nf(ind.fr[dernier(ind.fr)], ind.dec)}</b> <span className="text-white/50">{ind.unite}</span>
            </p>
          </div>
          {mode === "bandes" ? (
            <div className="text-xs text-white/60">
              <div className="h-2.5 rounded-full" style={{ background: `linear-gradient(90deg,${[0, 0.25, 0.5, 0.75, 1].map((t) => rampe(t, TEINTE)).join(",")})` }} />
              <div className="mt-1 flex justify-between pp-num">
                <span>0</span>
                <span>
                  {nf(max, ind.dec)} {ind.unite} et plus
                </span>
              </div>
              <p className="mt-2 leading-relaxed">Une bande par année, de {ind.annees[0]} à {ind.annees[n - 1]}. Plus la bande est claire, plus la valeur est haute ; le haut de l&apos;échelle est la valeur que seules 2 % des mesures dépassent. Case vide : pas de mesure cette année-là.</p>
            </div>
          ) : (
            <p className="text-xs leading-relaxed text-white/60">
              Toutes les courbes partagent la même échelle verticale, de 0 à {nf(max, ind.dec)} {ind.unite} (les rares valeurs au-delà plafonnent) : une courbe haute est une valeur haute, où qu&apos;elle soit.
            </p>
          )}
          <p className="text-xs leading-relaxed text-white/50">
            <span style={{ color: ENCRE2 }}>Ce qui est mesuré :</span> {ind.def}.{ind.repere != null ? ` Repère : ${nf(ind.repere, ind.dec)} ${ind.unite} (${ind.repereLabel}).` : ""}
            {ind.note ? ` ${ind.note}` : ""}
          </p>
        </aside>
      </div>
      <Tableau
        titre={`${ind.label} par département`}
        colonnes={["Département", ...ind.annees.filter((_, i) => i === 0 || i === n - 1 || (n - 1 - i) % 5 === 0).map(String)]}
        lignes={data.tuiles
          .filter((t) => ind.dep[t.code])
          .sort((a, b) => a.code.localeCompare(b.code))
          .map((t) => [`${t.code} ${t.nom}`, ...ind.dep[t.code].filter((_, i) => i === 0 || i === n - 1 || (n - 1 - i) % 5 === 0).map((v) => nf(v, ind.dec))])}
      />
    </div>
  );
}
