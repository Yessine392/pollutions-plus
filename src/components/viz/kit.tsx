"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/** Fond des graphiques et encres : tout le texte porte une encre, jamais la couleur d'une série. */
export const FOND = "#070b12";
export const ENCRE = "rgba(255,255,255,.92)";
export const ENCRE2 = "rgba(255,255,255,.6)";
export const GRILLE = "rgba(255,255,255,.08)";

/** Huit teintes catégorielles, dans un ordre fixe, vérifiées sur fond sombre (écart suffisant
 * entre voisines, y compris en vision daltonienne). Une couleur suit toujours la même entité. */
export const CAT = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef", "#eb6263"];

/** Rampe à une seule teinte pour une grandeur : du fond vers le clair. */
export function rampe(t: number, teinte: [number, number, number] = [56, 189, 248]): string {
  const k = Math.max(0, Math.min(1, t));
  const a = [14, 22, 38];
  const e = Math.min(1, 0.06 + 1.25 * k);
  const c = a.map((v, i) => Math.round(v + (teinte[i] - v) * e));
  const b = k > 0.7 ? (k - 0.7) / 0.3 : 0; // le haut de l'échelle tire vers le blanc
  return `rgb(${c.map((v) => Math.round(v + (255 - v) * b * 0.8)).join(",")})`;
}

export const nf = (v: number | null | undefined, d = 0) => (v == null ? "–" : v.toLocaleString("fr-FR", { maximumFractionDigits: d, minimumFractionDigits: 0 }));

/** Masse lisible à partir de kilogrammes. */
export function masse(kg: number): string {
  if (kg >= 1e9) return `${nf(kg / 1e9, kg >= 1e10 ? 1 : 2)} Mt`;
  if (kg >= 1e6) return `${nf(kg / 1e6, kg >= 1e7 ? 0 : 1)} kt`;
  if (kg >= 1e3) return `${nf(kg / 1e3, kg >= 1e4 ? 0 : 1)} t`;
  return `${nf(kg, kg >= 10 ? 0 : 1)} kg`;
}

/** Largeur réelle d'un bloc, suivie quand la fenêtre change. */
export function useLargeur<T extends HTMLElement>(defaut = 900) {
  const ref = useRef<T>(null);
  const [w, setW] = useState(defaut);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.max(280, Math.round(el.clientWidth))));
    ro.observe(el);
    setW(Math.max(280, Math.round(el.clientWidth)));
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/** Bulle d'information posée dans un conteneur en position relative. x, y en pixels du conteneur. */
export function Bulle({ x, y, largeur, children }: { x: number; y: number; largeur: number; children: ReactNode }) {
  const droite = x > largeur * 0.6;
  return (
    <div
      role="status"
      className="pointer-events-none absolute z-10 max-w-[260px] rounded-xl bg-[#0b111c]/95 px-3 py-2 text-xs leading-relaxed text-white/75 shadow-xl ring-1 ring-white/15 backdrop-blur"
      style={{ left: x, top: y, transform: `translate(${droite ? "calc(-100% - 14px)" : "14px"}, -50%)` }}
    >
      {children}
    </div>
  );
}

export function Puces<K extends string>({ options, value, onChange, label }: { options: { key: K; label: string }[]; value: K; onChange: (k: K) => void; label: string }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.key} onClick={() => onChange(o.key)} data-active={o.key === value} aria-pressed={o.key === value} className="pp-chip">
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Choix entre plusieurs codages de la même donnée. */
export function Codage<K extends string>({ options, value, onChange }: { options: { key: K; label: string }[]; value: K; onChange: (k: K) => void }) {
  return (
    <div className="pp-seg inline-flex gap-1 p-1" role="group" aria-label="Façon de représenter">
      {options.map((o) => (
        <button key={o.key} onClick={() => onChange(o.key)} data-active={o.key === value} aria-pressed={o.key === value} className="pp-seg-btn rounded-xl px-3 py-1.5 text-xs font-medium">
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Legende({ items }: { items: { couleur: string; label: string; estompe?: boolean; onClick?: () => void }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-white/70">
      {items.map((it) => {
        const corps = (
          <>
            <span aria-hidden className="inline-block h-2.5 w-2.5 rounded-[3px]" style={{ background: it.couleur }} />
            {it.label}
          </>
        );
        return (
          <li key={it.label} style={{ opacity: it.estompe ? 0.35 : 1 }}>
            {it.onClick ? (
              <button onClick={it.onClick} className="flex items-center gap-1.5 hover:text-white" aria-pressed={!it.estompe}>
                {corps}
              </button>
            ) : (
              <span className="flex items-center gap-1.5">{corps}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Les mêmes chiffres en tableau, pour les lire sans le graphique. */
export function Tableau({ titre, colonnes, lignes }: { titre: string; colonnes: string[]; lignes: (string | number)[][] }) {
  return (
    <details className="mt-5 rounded-2xl bg-white/[0.03] ring-1 ring-white/10">
      <summary className="cursor-pointer px-4 py-3 text-sm text-white/70 hover:text-white">Voir les chiffres en tableau</summary>
      <div className="max-h-[420px] overflow-auto px-4 pb-4">
        <table className="w-full text-left text-xs">
          <caption className="sr-only">{titre}</caption>
          <thead className="sticky top-0 bg-[var(--pp-bg-2)] text-white/50">
            <tr>
              {colonnes.map((c, i) => (
                <th key={i} scope="col" className={`py-2 pr-4 font-medium ${i ? "text-right" : ""}`}>
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="text-white/75">
            {lignes.map((l, i) => (
              <tr key={i} className="border-t border-white/5">
                {l.map((c, j) => (
                  <td key={j} className={`py-1.5 pr-4 ${j ? "pp-num text-right" : ""}`}>
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

export function Cadre({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div data-theme="sombre" className={`relative overflow-hidden rounded-3xl bg-[#070b12] ring-1 ring-white/10 ${className}`}>{children}</div>;
}

/** Courbe lissée passant par les points, à tangentes horizontales (pas de dépassement). */
export function lisse(pts: [number, number][]): string {
  if (!pts.length) return "";
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    const m = (x0 + x1) / 2;
    d += `C${m.toFixed(1)},${y0.toFixed(1)} ${m.toFixed(1)},${y1.toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)}`;
  }
  return d;
}

/** Graduations rondes entre 0 et max. */
export function graduations(max: number, n = 4): number[] {
  if (!(max > 0)) return [0];
  const brut = max / n;
  const p = 10 ** Math.floor(Math.log10(brut));
  const pas = [1, 2, 2.5, 5, 10].map((k) => k * p).find((s) => s >= brut) ?? brut;
  const out: number[] = [];
  for (let v = 0; v <= max * 1.0001; v += pas) out.push(+v.toFixed(10));
  return out;
}
