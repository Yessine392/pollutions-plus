"use client";

import { useMemo, useState } from "react";
import type { RobData, RobKey } from "@/lib/formes";
import { WATER_STEPS } from "@/lib/pollutants";
import { Bulle, Cadre, ENCRE2, FOND, Puces, Tableau, nf, useLargeur } from "./kit";

type Meta = Record<RobKey, { label: string; court: string; unite: string; limite: number; dec: number; quoi: string }>;

/** Lissage gaussien des tranches (la dernière, qui réunit tout ce qui dépasse 2 fois la limite, reste à part). */
function lisser(bins: number[], sigma = 1.4): number[] {
  const n = bins.length - 1;
  const out = new Array<number>(n).fill(0);
  const R = Math.ceil(sigma * 3);
  for (let i = 0; i < n; i++) {
    let s = 0, w = 0;
    for (let j = -R; j <= R; j++) {
      const k = i + j;
      if (k < 0 || k >= n) continue;
      const g = Math.exp(-(j * j) / (2 * sigma * sigma));
      s += bins[k] * g;
      w += g;
    }
    out[i] = s / w;
  }
  return out;
}

/** Crêtes : une silhouette par région. Sa hauteur dit combien de communes ont cette concentration ;
 * les crêtes se chevauchent pour se comparer d'un regard. */
export default function Cretes({ data, meta }: { data: RobData; meta: Meta }) {
  const [key, setKey] = useState<RobKey>("no3");
  const [hover, setHover] = useState<string | null>(null);
  const [ref, largeur] = useLargeur<HTMLDivElement>();
  const m = meta[key];
  const etroit = largeur < 620;

  const lignes = useMemo(() => {
    const zs = data.zones[key].filter((z) => z.n >= 30);
    const fr = zs.find((z) => z.code === "FR");
    const regs = zs.filter((z) => z.code !== "FR").sort((a, b) => b.classes[3] / b.n - a.classes[3] / a.n);
    return (fr ? [fr, ...regs] : regs).map((z) => {
      const det = z.n - z.classes[0];
      const d = lisser(z.bins).map((v) => (det ? v / z.n : 0)); // part des communes analysées par tranche
      return { z, d };
    });
  }, [data, key]);

  const nb = lignes[0]?.d.length ?? 79;
  const maxD = Math.max(...lignes.flatMap((l) => l.d), 1e-9);
  const mg = { l: etroit ? 8 : 204, r: etroit ? 46 : 96, t: 130, b: 44 };
  const pas = etroit ? 54 : 46;
  const ampl = pas * 3.4;
  const W = largeur, H = mg.t + pas * (lignes.length - 1) + mg.b;
  const x1 = W - mg.r;
  const X = (ratio: number) => mg.l + (ratio / 2) * (x1 - mg.l) * (nb / (nb + 1));
  const grad = `cr-${key}`;
  const hv = lignes.findIndex((l) => l.z.code === hover);

  return (
    <div>
      <div className="mb-4">
        <Puces label="Substance" options={(Object.keys(meta) as RobKey[]).map((k) => ({ key: k, label: meta[k].court }))} value={key} onChange={setKey} />
      </div>
      <Cadre>
        <div ref={ref} className="relative">
          <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="block" role="img" aria-label={`Répartition des communes selon la concentration maximale en ${m.quoi} dans l'eau du robinet, par région`}>
            <defs>
              <linearGradient id={grad} gradientUnits="userSpaceOnUse" x1={X(0)} x2={X(2)} y1={0} y2={0}>
                <stop offset="0" stopColor={WATER_STEPS[1].color} />
                <stop offset="0.25" stopColor={WATER_STEPS[1].color} />
                <stop offset="0.48" stopColor={WATER_STEPS[2].color} />
                <stop offset="0.56" stopColor={WATER_STEPS[3].color} />
                <stop offset="1" stopColor={WATER_STEPS[3].color} />
              </linearGradient>
            </defs>
            {[0, 0.5, 1, 1.5, 2].map((r) => (
              <g key={r}>
                <line x1={X(r)} x2={X(r)} y1={mg.t - ampl * 0.55} y2={H - mg.b + 6} stroke="rgba(255,255,255,.07)" />
                <text x={X(r)} y={H - mg.b + 22} textAnchor="middle" fontSize={11} fill={ENCRE2} className="pp-num">
                  {nf(r * m.limite, m.dec + (r % 1 ? 1 : 0))}
                  {r === 2 ? " +" : ""}
                </text>
              </g>
            ))}
            <text x={x1} y={H - 6} textAnchor="end" fontSize={11} fill={ENCRE2}>
              pire résultat de l&apos;année, en {m.unite}
            </text>
            {lignes.map((l, i) => {
              const y0 = mg.t + i * pas;
              const pts = l.d.map((v, j) => [X(((j + 0.5) / (nb + 1)) * 2), y0 - (v / maxD) * ampl] as [number, number]);
              const ligne = "M" + pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join("L");
              const on = hover === l.z.code;
              const fr = l.z.code === "FR";
              return (
                <g key={l.z.code} onMouseEnter={() => setHover(l.z.code)} onMouseLeave={() => setHover(null)} opacity={hover && !on ? 0.45 : 1} style={{ transition: "opacity .2s" }}>
                  <path d={`${ligne}L${pts[pts.length - 1][0].toFixed(1)},${y0}L${pts[0][0].toFixed(1)},${y0}Z`} fill={FOND} />
                  <path d={`${ligne}L${pts[pts.length - 1][0].toFixed(1)},${y0}L${pts[0][0].toFixed(1)},${y0}Z`} fill={`url(#${grad})`} fillOpacity={on ? 0.75 : 0.5} />
                  <path d={ligne} fill="none" stroke={`url(#${grad})`} strokeWidth={fr ? 2.4 : 1.6} strokeLinejoin="round" />
                  <line x1={mg.l} x2={x1} y1={y0} y2={y0} stroke="rgba(255,255,255,.14)" />
                  <rect x={0} y={y0 - pas} width={W} height={pas} fill="transparent" />
                </g>
              );
            })}
            {lignes.map((l, i) => {
              const y0 = mg.t + i * pas;
              const on = hover === l.z.code;
              const fr = l.z.code === "FR";
              return (
                <g key={l.z.code} className="pointer-events-none" opacity={hover && !on ? 0.45 : 1}>
                  <text x={etroit ? mg.l + 2 : mg.l - 12} y={etroit ? y0 - pas + 16 : y0 - 4} textAnchor={etroit ? "start" : "end"} fontSize={etroit ? 11.5 : 13} fontWeight={fr ? 600 : 400} fill={fr || on ? "#fff" : "rgba(255,255,255,.78)"} style={{ paintOrder: "stroke", stroke: FOND, strokeWidth: 4 }}>
                    {l.z.nom}
                  </text>
                  <text x={W - 8} y={y0 - 4} textAnchor="end" fontSize={12} fill={on ? "#fff" : "rgba(255,255,255,.75)"} className="pp-num" style={{ paintOrder: "stroke", stroke: FOND, strokeWidth: 4 }}>
                    {nf((100 * l.z.classes[3]) / l.z.n, 1)} %
                  </text>
                </g>
              );
            })}
            <line x1={X(1)} x2={X(1)} y1={28} y2={H - mg.b + 6} stroke={ENCRE2} strokeWidth={1.5} strokeDasharray="6 4" />
            <text x={X(1) - 6} y={24} textAnchor="end" fontSize={11.5} fill="#fff">
              limite {nf(m.limite, 2)} {m.unite}
            </text>
            <text x={W - 8} y={24} textAnchor="end" fontSize={11} fill={ENCRE2}>
              au-dessus
            </text>
          </svg>
          {hv >= 0 && (
            <Bulle x={X(1.12)} y={mg.t + hv * pas - pas * 0.4} largeur={W * 3}>
              <div className="font-semibold text-white">{lignes[hv].z.nom}</div>
              <div>
                <b className="pp-num text-white">{nf(lignes[hv].z.n)}</b> communes analysées
              </div>
              <div>
                Non détecté : <b className="pp-num text-white">{nf((100 * lignes[hv].z.classes[0]) / lignes[hv].z.n, 1)} %</b>
              </div>
              <div>
                Médiane quand la substance est trouvée : <b className="pp-num text-white">{nf(lignes[hv].z.mediane, m.dec + 1)}</b> {m.unite}
              </div>
              <div>
                Au-dessus de la limite : <b className="pp-num text-white">{nf((100 * lignes[hv].z.classes[3]) / lignes[hv].z.n, 1)} %</b> ({nf(lignes[hv].z.classes[3])})
              </div>
            </Bulle>
          )}
        </div>
      </Cadre>
      <p className="mt-3 max-w-3xl text-xs leading-relaxed text-white/50">
        Chaque crête compte les communes selon le pire résultat de l&apos;année en {m.quoi}. Sa hauteur à un endroit donné est la part des communes analysées qui s&apos;y trouvent ; la courbe est lissée. Les communes où la substance n&apos;est pas détectée ne sont pas dans la crête, leur part est dans la bulle. La crête s&apos;arrête à deux fois la limite : les communes au-delà sont comptées dans la colonne « au-dessus ». Régions rangées de la plus touchée à la moins touchée ; celles de moins de 30 communes analysées ne sont pas tracées.
      </p>
      <Tableau
        titre={`${m.label} dans l'eau du robinet par région`}
        colonnes={["Territoire", "Communes analysées", "Non détecté", `Médiane si détecté (${m.unite})`, "Au-dessus de la limite"]}
        lignes={lignes.map((l) => [l.z.nom, nf(l.z.n), `${nf((100 * l.z.classes[0]) / l.z.n, 1)} %`, nf(l.z.mediane, m.dec + 1), `${nf((100 * l.z.classes[3]) / l.z.n, 1)} %`])}
      />
    </div>
  );
}
