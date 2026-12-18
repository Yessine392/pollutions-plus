"use client";

import { useMemo, useState } from "react";
import type { RegSeries } from "@/lib/formes";
import { Cadre, ENCRE2, FOND, Puces, Tableau, lisse, nf, useLargeur } from "./kit";

const ACCENT = "#5eead4";
const ord = (r: number) => (r === 1 ? "1re" : `${r}e`);

/** Classement mouvant : la hauteur d'une ligne est le rang de la région cette année-là, pas sa
 * valeur. Les croisements montrent qui passe devant qui. */
export default function Classement({ indics }: { indics: RegSeries[] }) {
  const [key, setKey] = useState(indics[0].key);
  const [choix, setChoix] = useState<string | null>(null);
  const [survol, setSurvol] = useState<string | null>(null);
  const [ref, largeur] = useLargeur<HTMLDivElement>();
  const ind = indics.find((i) => i.key === key)!;
  const n = ind.annees.length;
  const etroit = largeur < 700;

  const { rangs, regs } = useMemo(() => {
    // on ne classe que les régions mesurées toutes les années : sinon un rang changerait faute de mesure
    const regs = ind.regions.filter((r) => r.serie.every((v) => v != null));
    const rangs: Record<string, number[]> = {};
    for (const r of regs) rangs[r.code] = [];
    for (let j = 0; j < n; j++) {
      const tri = [...regs].sort((a, b) => (b.serie[j] as number) - (a.serie[j] as number));
      tri.forEach((r, i) => rangs[r.code].push(i + 1));
    }
    return { rangs, regs };
  }, [ind, n]);

  const defaut = regs.find((r) => rangs[r.code][n - 1] === 1)?.code ?? null;
  const actif = survol ?? (choix && rangs[choix] ? choix : defaut);
  const mg = { l: etroit ? 26 : 214, r: etroit ? 150 : 236, t: 30, b: 36 };
  const pas = etroit ? 30 : 36;
  const H = mg.t + pas * (regs.length - 1) + mg.b;
  const X = (j: number) => mg.l + (j / Math.max(1, n - 1)) * (largeur - mg.l - mg.r);
  const Y = (rg: number) => mg.t + (rg - 1) * pas;
  const absents = ind.regions.filter((r) => !rangs[r.code]).map((r) => r.nom);
  const A = regs.find((r) => r.code === actif);
  const pasAn = Math.ceil(n / ((largeur - mg.l - mg.r) / 44));
  const ordre = [...regs].sort((a, b) => (a.code === actif ? 1 : 0) - (b.code === actif ? 1 : 0));

  return (
    <div>
      <div className="mb-4">
        <Puces label="Mesure" options={indics.map((i) => ({ key: i.key, label: i.court }))} value={key} onChange={setKey} />
      </div>
      {A && (
        <p className="mb-3 text-sm text-white/75">
          <b className="text-white">{A.nom}</b> : {ord(rangs[A.code][0])} en {ind.annees[0]} ({nf(A.serie[0], ind.dec)} {ind.unite}), {ord(rangs[A.code][n - 1])} en {ind.annees[n - 1]} ({nf(A.serie[n - 1], ind.dec)} {ind.unite}).
        </p>
      )}
      <Cadre>
        <div ref={ref}>
          <svg width={largeur} height={H} viewBox={`0 0 ${largeur} ${H}`} className="block" role="img" aria-label={`Rang des régions pour ${ind.label}, de ${ind.annees[0]} à ${ind.annees[n - 1]}`} onMouseLeave={() => setSurvol(null)}>
            {ind.annees.map((a, j) =>
              (n - 1 - j) % pasAn === 0 ? (
                <g key={a}>
                  <line x1={X(j)} x2={X(j)} y1={mg.t - 8} y2={H - mg.b + 8} stroke="rgba(255,255,255,.06)" />
                  <text x={X(j)} y={H - 10} textAnchor="middle" fontSize={11} fill={ENCRE2} className="pp-num">
                    {a}
                  </text>
                </g>
              ) : null,
            )}
            {ordre.map((r) => {
              const on = r.code === actif;
              const d = lisse(rangs[r.code].map((rg, j) => [X(j), Y(rg)] as [number, number]));
              const r0 = rangs[r.code][0], r1 = rangs[r.code][n - 1];
              return (
                <g key={r.code} onMouseEnter={() => setSurvol(r.code)} onClick={() => setChoix(r.code)} style={{ cursor: "pointer" }}>
                  <path d={d} fill="none" stroke={FOND} strokeWidth={on ? 8 : 5} />
                  <path d={d} fill="none" stroke={on ? ACCENT : "rgba(255,255,255,.2)"} strokeWidth={on ? 3.5 : 2} strokeLinecap="round" strokeLinejoin="round" style={{ transition: "stroke .2s" }} />
                  <path d={d} fill="none" stroke="transparent" strokeWidth={16} />
                  {on && rangs[r.code].map((rg, j) => (j === 0 || j === n - 1 || (largeur - mg.l - mg.r) / n > 14) && <circle key={j} cx={X(j)} cy={Y(rg)} r={n > 14 ? 3 : 4.5} fill={ACCENT} stroke={FOND} strokeWidth={2} />)}
                  {!on && [0, n - 1].map((j) => <circle key={j} cx={X(j)} cy={Y(rangs[r.code][j])} r={4} fill="#6b7689" stroke={FOND} strokeWidth={2} />)}
                  {!etroit && (
                    <text x={mg.l - 14} y={Y(r0) + 4} textAnchor="end" fontSize={12.5} fill={on ? "#fff" : "rgba(255,255,255,.62)"} fontWeight={on ? 600 : 400}>
                      {r.nom} <tspan className="pp-num" fill={on ? "#fff" : "rgba(255,255,255,.45)"}>{r0}</tspan>
                    </text>
                  )}
                  {etroit && (
                    <text x={mg.l - 12} y={Y(r0) + 4} textAnchor="end" fontSize={11} fill="rgba(255,255,255,.45)" className="pp-num">
                      {r0}
                    </text>
                  )}
                  <text x={largeur - mg.r + 14} y={Y(r1) + 4} fontSize={etroit ? 11.5 : 12.5} fill={on ? "#fff" : "rgba(255,255,255,.62)"} fontWeight={on ? 600 : 400}>
                    <tspan className="pp-num" fill={on ? "#fff" : "rgba(255,255,255,.45)"}>{r1}</tspan> {etroit && r.nom.length > 19 ? r.nom.slice(0, 18) + "…" : r.nom}
                    {!etroit && <tspan className="pp-num" fill="rgba(255,255,255,.45)"> {nf(r.serie[n - 1], ind.dec)}</tspan>}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </Cadre>
      <p className="mt-3 max-w-3xl text-xs leading-relaxed text-white/50">
        Rang 1 : la valeur la plus haute de l&apos;année. {ind.def.charAt(0).toUpperCase() + ind.def.slice(1)}, en {ind.unite}. Un rang ne dit rien de l&apos;écart : deux régions voisines au classement peuvent être très proches ou très éloignées, les valeurs sont dans le tableau. Touchez une ligne pour suivre une région.
        {absents.length ? ` Non classées, faute de mesure chaque année : ${absents.join(", ")}.` : ""}
      </p>
      <Tableau
        titre={`${ind.label} par région`}
        colonnes={["Région", ...ind.annees.filter((_, j) => (n - 1 - j) % 5 === 0).flatMap((a) => [`${a}`, `rang ${a}`])]}
        lignes={[...regs].sort((a, b) => rangs[a.code][n - 1] - rangs[b.code][n - 1]).map((r) => [r.nom, ...ind.annees.flatMap((_, j) => ((n - 1 - j) % 5 === 0 ? [nf(r.serie[j], ind.dec), rangs[r.code][j]] : []))])}
      />
    </div>
  );
}
