"use client";

import { useEffect, useMemo, useRef } from "react";
import { usePiege } from "@/lib/usePiege";
import { ACCENT, type Echelle, type France, type Zone, couleur, depsOf, fmtVal, valeurA } from "@/lib/animation";

export type DepGeo = { code: string; nom: string; rings: [number, number][][] };

/**
 * Plusieurs pollutions côte à côte : une petite carte par pollution choisie, toutes animées sur
 * la même année. Projection équirectangulaire corrigée de la latitude (suffisante à cette taille).
 */
export default function Mosaique({
  fr,
  geo,
  keys,
  zone,
  y,
  annee,
  echelles,
  onClose,
}: {
  fr: France;
  geo: DepGeo[];
  keys: string[];
  zone: Zone;
  y: number;
  annee: number;
  echelles: Record<string, Echelle>;
  onClose: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  usePiege(box); // avant le focus : il retient d'où l'on vient
  useEffect(() => {
    box.current?.focus();
  }, []);

  const deps = depsOf(zone);
  const { paths, vb } = useMemo(() => {
    const feats = geo.filter((f) => (deps ? deps.includes(f.code) : !f.code.startsWith("97")));
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const f of feats)
      for (const r of f.rings)
        for (const [lon, lat] of r) {
          x0 = Math.min(x0, lon);
          x1 = Math.max(x1, lon);
          y0 = Math.min(y0, lat);
          y1 = Math.max(y1, lat);
        }
    const k = Math.cos((((y0 + y1) / 2) * Math.PI) / 180);
    const W = 300;
    const s = W / ((x1 - x0) * k || 1);
    const H = (y1 - y0) * s;
    const out = feats.map((f) => ({
      code: f.code,
      nom: f.nom,
      d: f.rings
        .map((r) => {
          // simplification grossière : un point sur deux suffit à cette échelle
          const pts = r.filter((_, i) => i % 2 === 0 || i === r.length - 1);
          return "M" + pts.map(([lon, lat]) => `${((lon - x0) * k * s).toFixed(1)},${((y1 - lat) * s).toFixed(1)}`).join("L") + "Z";
        })
        .join(""),
    }));
    return { paths: out, vb: `-4 -4 ${W + 8} ${H + 8}` };
  }, [geo, deps]);

  return (
    <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#060912]/80 p-3 backdrop-blur-md sm:p-6" onClick={onClose}>
      <div
        ref={box}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Pollutions côte à côte"
        onClick={(e) => e.stopPropagation()}
        className="glass pp-panel pp-rise max-h-[calc(100dvh-1.5rem)] w-full max-w-6xl overflow-y-auto rounded-3xl p-4 outline-none sm:p-6"
      >
        <div className="flex items-center justify-between">
          <div>
            <p className="pp-eyebrow">Côte à côte · même échelle d&apos;une année à l&apos;autre</p>
            <p className="pp-num text-4xl font-semibold tracking-tight">{annee}</p>
          </div>
          <button onClick={onClose} className="rounded-full p-2.5 text-white/70 hover:bg-white/10 hover:text-white" aria-label="Fermer la vue côte à côte">
            <span aria-hidden="true">✕</span>
          </button>
        </div>
        <div className={`mt-4 grid gap-4 ${keys.length <= 2 ? "sm:grid-cols-2" : keys.length <= 4 ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-3"}`}>
          {keys.map((k) => {
            const ind = fr.indicateurs[k];
            const ech = echelles[k];
            if (!ind || !ech) return null;
            const mesure = ind.annees.includes(annee);
            const zv = valeurA(ind.annees, ind.zones[zone] ?? [], y);
            return (
              <figure key={k} className="rounded-2xl bg-white/[0.03] p-3 ring-1 ring-white/10">
                <figcaption className="flex items-center gap-1.5 text-xs text-white/80">
                  <span className="h-2 w-2 rounded-full" style={{ background: ACCENT[ind.milieu] }} />
                  <span className="truncate">{ind.court}</span>
                  <span className="pp-num ml-auto text-white/60">{mesure ? fmtVal(zv, ind) : "–"}</span>
                </figcaption>
                <svg viewBox={vb} className="mt-2 w-full" role="img" aria-label={`${ind.court} en ${annee} par département`}>
                  {paths.map((p) => {
                    const t = mesure ? ech.t(valeurA(ind.annees, ind.zones[`d${p.code}`] ?? [], y)) : null;
                    return (
                      <path key={p.code} d={p.d} fill={couleur(t)} stroke="#060912" strokeWidth={0.6}>
                        <title>{`${p.nom} : ${mesure ? fmtVal(ind.zones[`d${p.code}`]?.[ind.annees.indexOf(annee)], ind) : "pas encore mesuré"}`}</title>
                      </path>
                    );
                  })}
                </svg>
                {!mesure && <p className="mt-1 text-[11px] text-white/45">Série commencée en {ind.annees[0]}.</p>}
              </figure>
            );
          })}
        </div>
        <p className="mt-4 text-[11px] text-white/45">
          Chaque carte a sa propre échelle de couleurs, fixe sur toute la période : bleu nuit pour les valeurs basses, magenta pour les plus hautes des départements. La lecture continue sous cette vue
          : utilisez la frise en bas ou la barre d&apos;espace.
        </p>
      </div>
    </div>
  );
}
