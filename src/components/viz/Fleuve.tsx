"use client";

import { useMemo, useState } from "react";
import type { RegSeries } from "@/lib/formes";
import { Bulle, CAT, Cadre, Codage, ENCRE2, FOND, GRILLE, Legende, Puces, Tableau, graduations, lisse, masse, nf, useLargeur } from "./kit";

type Mode = "fleuve" | "empile" | "part";

/** Fleuve : l'épaisseur de chaque bras est la quantité déclarée par une région, l'épaisseur totale
 * celle du pays. Le même empilement peut se lire posé sur zéro, ou ramené à 100 %. */
export default function Fleuve({ indics }: { indics: RegSeries[] }) {
  const [key, setKey] = useState(indics[0].key);
  const [mode, setMode] = useState<Mode>("fleuve");
  const [hi, setHi] = useState<number | null>(null);
  const [ref, largeur] = useLargeur<HTMLDivElement>();
  const ind = indics.find((i) => i.key === key)!;
  const n = ind.annees.length;
  const H = largeur < 620 ? 420 : 500;
  const mg = { l: mode === "fleuve" ? 14 : 52, r: 14, t: 18, b: 34 };

  // les sept premières régions pour le CO₂ gardent leur couleur quel que soit le polluant
  const noms = useMemo(() => {
    const ref = indics[0];
    const rang = [...ref.regions].sort((a, b) => b.serie.reduce<number>((s, v) => s + (v ?? 0), 0) - a.serie.reduce<number>((s, v) => s + (v ?? 0), 0));
    return rang.slice(0, 7).map((r) => r.code);
  }, [indics]);

  const couches = useMemo(() => {
    const tete = noms.map((c) => ind.regions.find((r) => r.code === c)).filter((r): r is NonNullable<typeof r> => !!r);
    const autres = ind.regions.filter((r) => !noms.includes(r.code));
    const L = tete.map((r) => ({ nom: r.nom, i: noms.indexOf(r.code), v: r.serie.map((x) => (x ?? 0) * 1000) }));
    L.push({ nom: "Autres régions", i: 7, v: ind.annees.map((_, j) => autres.reduce((s, r) => s + (r.serie[j] ?? 0) * 1000, 0)) });
    return L;
  }, [ind, noms]);

  const tot = ind.annees.map((_, j) => couches.reduce((s, c) => s + c.v[j], 0));
  const maxT = Math.max(...tot, 1);
  const an0 = ind.annees[0], duree = Math.max(1, ind.annees[n - 1] - an0);
  const X = (j: number) => mg.l + ((ind.annees[j] - an0) / duree) * (largeur - mg.l - mg.r);
  const manquantes = Array.from({ length: duree }, (_, i) => an0 + i).filter((a) => !ind.annees.includes(a));
  const ph = H - mg.t - mg.b;
  const Y = (v: number, j: number) => {
    if (mode === "part") return mg.t + ph - (v / (tot[j] || 1)) * ph;
    if (mode === "empile") return mg.t + ph - (v / maxT) * ph;
    return mg.t + ph / 2 + ((tot[j] / 2 - v) / maxT) * ph; // centré : v = 0 en bas du fleuve
  };
  const bandes = useMemo(() => {
    const cum = ind.annees.map(() => 0);
    return couches.map((c) => {
      const bas = cum.map((v, j) => [X(j), Y(v, j)] as [number, number]);
      c.v.forEach((v, j) => (cum[j] += v));
      const haut = cum.map((v, j) => [X(j), Y(v, j)] as [number, number]);
      // meilleure place pour le nom : là où le bras est le plus épais, loin des bords
      let bj = -1, be = 0;
      for (let j = 1; j < n - 1; j++) {
        const e = bas[j][1] - haut[j][1];
        if (e > be) { be = e; bj = j; }
      }
      return { ...c, d: lisse(haut) + "L" + lisse([...bas].reverse()).slice(1) + "Z", lx: bj >= 0 ? X(bj) : 0, ly: bj >= 0 ? (bas[bj][1] + haut[bj][1]) / 2 : 0, ep: be };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [couches, mode, largeur, H]);

  const ticks = mode === "part" ? [0, 25, 50, 75, 100] : graduations(maxT, 4);
  const viser = (e: React.PointerEvent) => {
    const b = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - b.left;
    setHi(ind.annees.reduce((m, _, j) => (Math.abs(X(j) - x) < Math.abs(X(m) - x) ? j : m), 0));
  };
  const pasAn = n > 16 && largeur < 620 ? 5 : n > 12 ? 4 : 2;
  const ech = graduations(maxT, 4)[1] ?? maxT;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Puces label="Polluant" options={indics.map((i) => ({ key: i.key, label: i.court.replace(" (industrie)", "") }))} value={key} onChange={setKey} />
        <Codage options={[{ key: "fleuve", label: "Fleuve" }, { key: "empile", label: "Empilé" }, { key: "part", label: "Parts en %" }]} value={mode} onChange={setMode} />
      </div>
      <Cadre>
        <div ref={ref} className="relative">
          <svg width={largeur} height={H} viewBox={`0 0 ${largeur} ${H}`} className="block touch-pan-y" role="img" aria-label={`${ind.label} : quantités déclarées par région de ${ind.annees[0]} à ${ind.annees[n - 1]}`} onPointerMove={viser} onPointerDown={viser} onPointerLeave={() => setHi(null)}>
            {mode !== "fleuve" &&
              ticks.map((t) => {
                const y = mg.t + ph - (mode === "part" ? t / 100 : t / maxT) * ph;
                return (
                  <g key={t}>
                    <line x1={mg.l} x2={largeur - mg.r} y1={y} y2={y} stroke={GRILLE} />
                    <text x={mg.l - 8} y={y + 4} textAnchor="end" fontSize={11} fill={ENCRE2} className="pp-num">
                      {mode === "part" ? `${t} %` : t === 0 ? "0" : masse(t)}
                    </text>
                  </g>
                );
              })}
            {bandes.map((b) => (
              <path key={b.nom} d={b.d} fill={CAT[b.i]} fillOpacity={0.82} stroke={FOND} strokeWidth={2} strokeLinejoin="round" />
            ))}
            {bandes.map((b) =>
              b.ep > 22 && largeur > 520 ? (
                <text key={b.nom} x={Math.max(mg.l + 8 + b.nom.length * 3.6, Math.min(largeur - mg.r - 8 - b.nom.length * 3.6, b.lx))} y={b.ly + 4} textAnchor="middle" fontSize={12} fontWeight={600} fill="#fff" className="pointer-events-none select-none" style={{ paintOrder: "stroke", stroke: "rgba(7,11,18,.45)", strokeWidth: 3 }}>
                  {b.nom}
                </text>
              ) : null,
            )}
            {ind.annees.map((a, j) =>
              (n - 1 - j) % pasAn === 0 ? (
                <text key={a} x={X(j)} y={H - 12} textAnchor={j === n - 1 ? "end" : j === 0 ? "start" : "middle"} fontSize={11} fill={ENCRE2} className="pp-num">
                  {a}
                </text>
              ) : null,
            )}
            {mode === "fleuve" && (
              <g>
                <line x1={largeur - mg.r - 6} x2={largeur - mg.r - 6} y1={H - mg.b - 4 - (ech / maxT) * ph} y2={H - mg.b - 4} stroke="rgba(255,255,255,.75)" strokeWidth={2} strokeLinecap="round" />
                <text x={largeur - mg.r - 14} y={H - mg.b - 8} textAnchor="end" fontSize={11} fill={ENCRE2}>
                  cette hauteur = {masse(ech)}
                </text>
              </g>
            )}
            {hi != null && <line x1={X(hi)} x2={X(hi)} y1={mg.t} y2={H - mg.b} stroke="rgba(255,255,255,.6)" />}
          </svg>
          {hi != null && (
            <Bulle x={X(hi)} y={mg.t + 110} largeur={largeur}>
              <div className="font-semibold text-white">
                {ind.annees[hi]} · <span className="pp-num">{masse(tot[hi])}</span>
              </div>
              {[...couches].sort((a, b) => b.v[hi] - a.v[hi]).map((c) => (
                <div key={c.nom} className="flex items-baseline gap-1.5 whitespace-nowrap">
                  <span aria-hidden className="inline-block h-2 w-2 rounded-sm" style={{ background: CAT[c.i] }} />
                  <span className="flex-1">{c.nom}</span>
                  <b className="pp-num text-white">{mode === "part" ? `${nf((100 * c.v[hi]) / (tot[hi] || 1), 1)} %` : masse(c.v[hi])}</b>
                </div>
              ))}
            </Bulle>
          )}
        </div>
      </Cadre>
      <div className="mt-4">
        <Legende items={couches.map((c) => ({ couleur: CAT[c.i], label: c.nom }))} />
      </div>
      <p className="mt-3 max-w-3xl text-xs leading-relaxed text-white/50">
        Somme des quantités déclarées chaque année par les établissements au registre des émissions polluantes (IREP), de {ind.annees[0]} à {ind.annees[n - 1]}. Seuls les sites au-dessus du seuil de déclaration y figurent, et leur nombre change d&apos;une année à l&apos;autre : une baisse peut aussi venir d&apos;un site passé sous le seuil ou fermé. Les erreurs de saisie manifestes sont écartées, comme sur la page Tendances.
        {manquantes.length ? ` Aucune valeur disponible pour ${manquantes.join(", ")} : la courbe relie les années voisines.` : ""}
      </p>
      <Tableau titre={`${ind.label} par région`} colonnes={["Région", ...ind.annees.filter((_, j) => (n - 1 - j) % 4 === 0).map(String)]} lignes={couches.map((c) => [c.nom, ...c.v.filter((_, j) => (n - 1 - j) % 4 === 0).map((v) => masse(v))])} />
    </div>
  );
}
