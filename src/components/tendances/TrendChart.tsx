"use client";

import { useEffect, useId, useRef, useState } from "react";
import s from "./tendances.module.css";

export type ChartSerie = {
  label: string;
  v: (number | null)[];
  color: string;
  /** main : courbe principale avec aire ; ref : comparaison en pointillés ; points : nuage discret (ex. maxima) */
  kind?: "main" | "ref" | "points";
};

type Props = {
  annees: number[];
  series: ChartSerie[];
  unite: string;
  dec?: number;
  repere?: { v: number; label: string };
  /** droite de tendance (Theil-Sen) de la courbe principale */
  tendance?: { debut: number; fin: number; a: number; b: number } | null;
  /** année en cours, incomplète : point creux et trait pointillé */
  partielle?: number | null;
  height?: number;
  label: string;
};


function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const m = v / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
}

/** Courbe annuelle interactive : survol (souris, doigt ou clavier) pour lire chaque année. */
export function TrendChart({ annees, series, unite, dec = 1, repere, tendance, partielle, height = 230, label }: Props) {
  // la largeur suit celle du conteneur : le texte garde sa taille réelle sur mobile comme sur grand écran
  const box = useRef<HTMLElement>(null);
  const [W, setW] = useState(720);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(260, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = W < 480 ? Math.round(height * 0.85) : height;
  const P = { l: 40, r: 10, t: 16, b: 26 };
  const id = useId().replace(/:/g, "");
  const ref = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const nf = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: dec });

  const all = series.flatMap((x) => x.v).filter((v): v is number => v != null && Number.isFinite(v));
  if (!all.length || annees.length < 2) return null;
  const top = niceMax(Math.max(...all, repere && repere.v < Math.max(...all) * 3 ? repere.v : 0) * 1.08);
  const n = annees.length;
  const x = (i: number) => P.l + (i * (W - P.l - P.r)) / (n - 1);
  const xy = (yr: number) => x(annees.indexOf(yr));
  const y = (v: number) => P.t + (1 - Math.min(v, top) / top) * (H - P.t - P.b);
  const iPart = partielle != null ? annees.indexOf(partielle) : -1;

  const segments = (v: (number | null)[], skipPartial: boolean) => {
    let d = "";
    let pen = false;
    v.forEach((val, i) => {
      if (val == null || (skipPartial && i === iPart)) {
        pen = false;
        return;
      }
      d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(val).toFixed(1)}`;
      pen = true;
    });
    return d;
  };
  const area = (v: (number | null)[]) => {
    const out: string[] = [];
    let run: number[] = [];
    const flush = () => {
      if (run.length > 1)
        out.push(`M${x(run[0])},${y(0)}${run.map((i) => `L${x(i).toFixed(1)},${y(v[i]!).toFixed(1)}`).join("")}L${x(run[run.length - 1])},${y(0)}Z`);
      run = [];
    };
    v.forEach((val, i) => (val == null || i === iPart ? flush() : run.push(i)));
    flush();
    return out.join("");
  };
  const ticks = [0, top / 2, top];
  const fit = Math.max(1, Math.floor((W - P.l - P.r) / 46)); // années lisibles côte à côte
  const step = [1, 2, 5, 10].find((k) => Math.ceil(n / k) <= fit) ?? 10;

  const onMove = (clientX: number) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const px = ((clientX - r.left) / r.width) * W;
    const i = Math.round(((px - P.l) / (W - P.l - P.r)) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  };

  const main = series.find((x) => (x.kind ?? "main") === "main");
  const tip =
    hover != null
      ? series
          .filter((sr) => sr.v[hover] != null)
          .map((sr) => ({ label: sr.label, color: sr.color, v: sr.v[hover]! }))
      : [];
  const tipX = hover != null ? x(hover) : 0;
  const tipLeft = tipX > W * 0.62;

  return (
    <figure ref={box} className="relative">
      <svg
        ref={ref}
        viewBox={`0 0 ${W} ${H}`}
        className="w-full touch-pan-y select-none outline-none focus-visible:ring-2 focus-visible:ring-white/30"
        role="img"
        aria-label={label}
        tabIndex={0}
        onPointerMove={(e) => onMove(e.clientX)}
        onPointerDown={(e) => onMove(e.clientX)}
        onPointerLeave={() => setHover(null)}
        onBlur={() => setHover(null)}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") setHover((h) => Math.min(n - 1, (h ?? -1) + 1));
          if (e.key === "ArrowLeft") setHover((h) => Math.max(0, (h ?? n) - 1));
        }}
      >
        <defs>
          {main && (
            <linearGradient id={`a${id}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor={main.color} stopOpacity="0.32" />
              <stop offset="1" stopColor={main.color} stopOpacity="0" />
            </linearGradient>
          )}
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} stroke="var(--color-white)" strokeOpacity={t === 0 ? 0.14 : 0.06} />
            <text x={P.l - 8} y={y(t) + 3.5} fontSize="11" textAnchor="end" fill="var(--color-white)" fillOpacity="0.4" className="pp-num">
              {nf.format(t)}
            </text>
          </g>
        ))}
        {annees.map((yr, i) =>
          (i % step === 0 && n - 1 - i >= Math.max(1, step - 1)) || i === n - 1 ? (
            <text
              key={yr}
              x={x(i)}
              y={H - 8}
              fontSize="11"
              textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"}
              fill="var(--color-white)"
              fillOpacity={hover === i ? 0.9 : 0.42}
              className="pp-num"
            >
              {yr}
              {i === iPart ? "*" : ""}
            </text>
          ) : null,
        )}
        {repere && repere.v <= top && (
          <g>
            <line x1={P.l} x2={W - P.r} y1={y(repere.v)} y2={y(repere.v)} stroke="#f43f5e" strokeDasharray="5 5" strokeOpacity="0.65" />
            <text x={W - P.r} y={y(repere.v) - 5} fontSize="11" textAnchor="end" fill="var(--color-rose-300)">
              {repere.label}
            </text>
          </g>
        )}
        {main && <path d={area(main.v)} fill={`url(#a${id})`} className={s.fade} />}
        {series.map((sr) =>
          sr.kind === "points" ? (
            <g key={sr.label} className={s.fade}>
              {sr.v.map((v, i) => (v == null ? null : <circle key={i} cx={x(i)} cy={y(v)} r={2.6} fill={sr.color} fillOpacity={0.55} />))}
            </g>
          ) : sr.kind === "ref" ? (
            <path key={sr.label} d={segments(sr.v, true)} fill="none" stroke={sr.color} strokeOpacity="0.55" strokeWidth="1.6" strokeDasharray="4 4" />
          ) : (
            <g key={sr.label}>
              <path d={segments(sr.v, true)} pathLength={1} fill="none" stroke={sr.color} strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" className={s.draw} />
              {iPart > 0 && sr.v[iPart] != null && sr.v[iPart - 1] != null && (
                <line x1={x(iPart - 1)} y1={y(sr.v[iPart - 1]!)} x2={x(iPart)} y2={y(sr.v[iPart]!)} stroke={sr.color} strokeWidth="2" strokeDasharray="3 4" strokeOpacity="0.7" />
              )}
              {sr.v.map((v, i) =>
                v == null ? null : (
                  <circle
                    key={i}
                    cx={x(i)}
                    cy={y(v)}
                    r={hover === i ? 5 : (W - P.l) / n < 22 ? 2.2 : 3.2}
                    fill={i === iPart ? "var(--pp-bg)" : sr.color}
                    stroke={sr.color}
                    strokeWidth={i === iPart ? 1.8 : 0}
                    className={s.fade}
                  />
                ),
              )}
            </g>
          ),
        )}
        {tendance && annees.includes(tendance.debut) && annees.includes(tendance.fin) && main && (
          <line
            x1={xy(tendance.debut)}
            y1={y(tendance.a)}
            x2={xy(tendance.fin)}
            y2={y(tendance.b)}
            stroke="var(--color-white)"
            strokeOpacity="0.5"
            strokeWidth="1.2"
            strokeDasharray="1 5"
            strokeLinecap="round"
            className={s.fade}
          />
        )}
        {hover != null && <line x1={tipX} x2={tipX} y1={P.t} y2={H - P.b} stroke="var(--color-white)" strokeOpacity="0.25" />}
      </svg>
      {hover != null && (
        <div
          className="pointer-events-none absolute top-1 z-10 min-w-36 rounded-xl bg-[var(--pp-bg-2)]/95 px-3 py-2 text-xs shadow-xl ring-1 ring-white/10 backdrop-blur"
          style={tipLeft ? { right: `${100 - (tipX / W) * 100 + 1.5}%` } : { left: `${(tipX / W) * 100 + 1.5}%` }}
        >
          <p className="mb-1 font-medium text-white">
            {annees[hover]}
            {hover === iPart ? " (année en cours)" : ""}
          </p>
          {tip.length === 0 ? (
            <p className="text-white/50">pas de mesure</p>
          ) : (
            tip.map((t) => (
              <p key={t.label} className="flex items-center justify-between gap-3 text-white/70">
                <span className="flex items-center gap-1.5">
                  <span className="inline-block h-2 w-2 rounded-full" style={{ background: t.color }} />
                  {t.label}
                </span>
                <span className="pp-num text-white">
                  {nf.format(t.v)} {unite}
                </span>
              </p>
            ))
          )}
        </div>
      )}
      <figcaption className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-white/50">
        {series.map((sr) => (
          <span key={sr.label} className="inline-flex items-center gap-1.5">
            {sr.kind === "points" ? (
              <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: sr.color, opacity: 0.7 }} />
            ) : (
              <span
                className="inline-block w-4"
                style={sr.kind === "ref" ? { borderTop: `1.5px dashed ${sr.color}`, opacity: 0.7 } : { height: 2.5, background: sr.color, borderRadius: 2 }}
              />
            )}
            {sr.label}
          </span>
        ))}
        {tendance && main && (
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-4 border-t border-dotted border-white/60" /> tendance
          </span>
        )}
        {iPart >= 0 && <span>* année en cours, incomplète</span>}
      </figcaption>
    </figure>
  );
}

/** Petite courbe sans axes, pour les listes. */
export function Sparkline({ v, color, partielle, annees, wide }: { v: (number | null)[]; color: string; annees: number[]; partielle?: number | null; wide?: boolean }) {
  const vals = v.filter((x): x is number => x != null);
  if (vals.length < 2) return null;
  const w = 120;
  const h = 32;
  const max = Math.max(...vals) || 1;
  const n = v.length;
  const iPart = partielle != null ? annees.indexOf(partielle) : -1;
  let d = "";
  let pen = false;
  v.forEach((val, i) => {
    if (val == null || i === iPart) {
      pen = false;
      return;
    }
    d += `${pen ? "L" : "M"}${((i * (w - 4)) / (n - 1) + 2).toFixed(1)},${(h - 3 - (val / max) * (h - 6)).toFixed(1)}`;
    pen = true;
  });
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className={wide ? "h-9 w-full" : "h-8 w-28 shrink-0"} aria-hidden="true">
      <path d={d} fill="none" stroke={color} strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
