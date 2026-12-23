"use client";

import { useEffect, useRef, useState } from "react";
import { evolution } from "@/lib/suivi-core";
import type { Point, Suivi, Totaux } from "@/lib/suivi";
import s from "./suivi.module.css";

type Mesure = "visiteurs" | "visites" | "pages";
const MESURES: { k: Mesure; label: string; un: string }[] = [
  { k: "visiteurs", label: "Visiteurs", un: "visiteur" },
  { k: "visites", label: "Visites", un: "visite" },
  { k: "pages", label: "Pages vues", un: "page vue" },
];
const nf = new Intl.NumberFormat("fr-FR");
const pluriel = (n: number, un: string) => `${nf.format(n)} ${n > 1 ? un.split(" ").map((m) => `${m}s`).join(" ") : un}`;

function plafond(v: number) {
  const p = 10 ** Math.floor(Math.log10(Math.max(v, 1)));
  const m = v / p;
  return Math.max(4, (m <= 1 ? 1 : m <= 2 ? 2 : m <= 4 ? 4 : m <= 6 ? 6 : m <= 8 ? 8 : 10) * p);
}
// les débuts de tranche sont des heures de Paris sans fuseau : lus et écrits en UTC, ils ne bougent pas
const date = (iso: string, o: Intl.DateTimeFormatOptions) => new Date(`${iso}:00Z`).toLocaleDateString("fr-FR", { timeZone: "UTC", ...o });
const court = (p: Point, pas: Suivi["pas"]) => (pas === "heure" ? `${Number(p.debut.slice(11, 13))} h` : date(p.debut, { day: "numeric", month: "short" }));
const long = (p: Point, pas: Suivi["pas"]) => {
  if (pas === "heure") return `De ${Number(p.debut.slice(11, 13))} h à ${Number(p.debut.slice(11, 13)) + 1} h`;
  return `${pas === "semaine" ? "Semaine du " : ""}${date(p.debut, { ...(pas === "jour" && { weekday: "long" }), day: "numeric", month: "long" })}`;
};

/** Trois chiffres clés ; celui qu'on choisit est tracé dessous, tranche par tranche. */
export function Evolution({ points, pas, total, avant }: { points: Point[]; pas: Suivi["pas"]; total: Totaux; avant: Totaux | null }) {
  const [k, setK] = useState<Mesure>("visiteurs");
  const [survol, setSurvol] = useState<number | null>(null);
  const boite = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(900);
  useEffect(() => {
    if (!boite.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(260, Math.round(e.contentRect.width))));
    ro.observe(boite.current);
    return () => ro.disconnect();
  }, []);

  const m = MESURES.find((x) => x.k === k)!;
  const H = 240;
  const P = { l: 44, r: 4, t: 14, b: 26 };
  const n = points.length;
  const haut = plafond(Math.max(...points.map((p) => p[k])));
  const bande = (W - P.l - P.r) / n;
  const lb = Math.max(1, Math.min(24, bande - 2));
  const y = (v: number) => P.t + (1 - v / haut) * (H - P.t - P.b);
  const pasLabel = Math.ceil(n / Math.max(2, Math.floor((W - P.l) / 64)));
  const barre = (i: number, v: number) => {
    const x0 = P.l + i * bande + (bande - lb) / 2;
    const h = y(0) - y(v);
    const r = Math.min(4, lb / 2, h);
    return `M${x0},${y(0)}v${-(h - r)}q0,${-r} ${r},${-r}h${lb - 2 * r}q${r},0 ${r},${r}v${h - r}z`;
  };
  const viser = (clientX: number, el: SVGSVGElement) => {
    const b = el.getBoundingClientRect();
    const i = Math.floor((clientX - b.left - P.l) / bande);
    setSurvol(i >= 0 && i < n ? i : null);
  };
  const p = survol != null ? points[survol] : null;
  const gauche = survol != null ? P.l + (survol + 0.5) * bande : 0;

  return (
    <section aria-label="Évolution des visites">
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {MESURES.map((x) => {
          const ev = evolution(total[x.k], avant?.[x.k] ?? null);
          return (
            <button key={x.k} aria-pressed={x.k === k} onClick={() => setK(x.k)} className={`pp-card p-3 text-left sm:p-4 ${s.tuile}`}>
              <span className="block text-xs text-white/65 sm:text-sm">{x.label}</span>
              <span className="pp-tile-num mt-1 block text-2xl sm:text-4xl">{nf.format(total[x.k])}</span>
              {ev != null && (
                <span className="mt-1 block text-xs text-white/65">
                  {ev > 0 ? "+" : ev < 0 ? "−" : ""}
                  {nf.format(Math.abs(ev))} % <span className="max-sm:hidden">par rapport à la période d&apos;avant</span>
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div ref={boite} className="relative mt-5">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="block w-full touch-pan-y select-none outline-none focus-visible:ring-2 focus-visible:ring-white/40"
          role="img"
          aria-label={`${m.label} par ${pas}. Les flèches du clavier parcourent les valeurs.`}
          tabIndex={0}
          onPointerMove={(e) => viser(e.clientX, e.currentTarget)}
          onPointerDown={(e) => viser(e.clientX, e.currentTarget)}
          onPointerLeave={() => setSurvol(null)}
          onBlur={() => setSurvol(null)}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") setSurvol((i) => Math.min(n - 1, (i ?? -1) + 1));
            if (e.key === "ArrowLeft") setSurvol((i) => Math.max(0, (i ?? n) - 1));
          }}
        >
          {[0, haut / 2, haut].map((t) => (
            <g key={t}>
              <line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} stroke="var(--color-white)" strokeOpacity={t ? 0.08 : 0.2} />
              <text x={P.l - 8} y={y(t) + 4} fontSize="11" textAnchor="end" fill="var(--color-white)" fillOpacity="0.6" className="pp-num">
                {nf.format(t)}
              </text>
            </g>
          ))}
          {points.map((q, i) => (
            <g key={q.debut}>
              {q[k] > 0 && <path d={barre(i, q[k])} className={s.barre} fillOpacity={survol == null || survol === i ? 1 : 0.45} />}
              {(n - 1 - i) % pasLabel === 0 && (
                <text
                  x={i === n - 1 && n > 12 ? W - P.r : P.l + (i + 0.5) * bande}
                  y={H - 8}
                  fontSize="11"
                  textAnchor={i === n - 1 && n > 12 ? "end" : "middle"}
                  fill="var(--color-white)"
                  fillOpacity="0.6"
                >
                  {court(q, pas)}
                </text>
              )}
            </g>
          ))}
        </svg>
        {p && (
          <div
            role="status"
            className="pointer-events-none absolute top-0 z-10 rounded-xl bg-[var(--pp-bg-2)] px-3 py-2 text-xs shadow-xl ring-1 ring-white/15"
            style={gauche > W * 0.6 ? { right: W - gauche + 14 } : { left: gauche + 14 }}
          >
            <p className="font-medium text-white">{long(p, pas)}</p>
            {MESURES.map((x) => (
              <p key={x.k} className={x.k === k ? "text-white" : "text-white/65"}>
                {pluriel(p[x.k], x.un)}
              </p>
            ))}
          </div>
        )}
      </div>
      <details className="mt-2 text-sm text-white/65">
        <summary className="cursor-pointer hover:text-white">Voir les chiffres en tableau</summary>
        <div className="mt-3 max-h-80 overflow-auto">
          <table className="w-full max-w-xl text-left">
            <thead className="text-white/60">
              <tr>
                <th className="py-1 font-medium">{pas === "heure" ? "Heure" : pas === "jour" ? "Jour" : "Semaine du"}</th>
                {MESURES.map((x) => (
                  <th key={x.k} className="py-1 text-right font-medium">
                    {x.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...points].reverse().map((q) => (
                <tr key={q.debut} className="border-t border-white/10">
                  <td className="py-1">{court(q, pas)}</td>
                  {MESURES.map((x) => (
                    <td key={x.k} className="pp-num py-1 text-right text-white/85">
                      {nf.format(q[x.k])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
