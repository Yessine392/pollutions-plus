"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { HIST_LABEL, dayAdd, joursAuDessus, rolling, tail, type HistPol, type Serie } from "@/lib/historique-shared";
import { encre } from "@/lib/theme";

type Props = {
  series: Partial<Record<HistPol, Serie>>;
  /** nombre de jours affichés (les plus récents) */
  jours?: number;
  /** comparaison en pointillés (ex. médiane de France) */
  compare?: Partial<Record<HistPol, Serie>> | null;
  refLabel?: string;
  height?: number;
  label: string;
};

const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const nf = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
const dateLongue = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "long", year: "numeric" });

// Couleur d'un jour selon son rapport au repère OMS : calme, proche, au-dessus, très au-dessus
const STOPS: [number, [number, number, number]][] = [
  [0, [45, 212, 191]],
  [0.6, [163, 230, 53]],
  [1, [250, 204, 21]],
  [1.6, [251, 146, 60]],
  [2.5, [244, 63, 94]],
  [4, [192, 38, 211]],
];
export function couleur(ratio: number, a = 1) {
  const r = Math.max(0, ratio);
  let k = 0;
  while (k < STOPS.length - 2 && r > STOPS[k + 1][0]) k++;
  const [r0, c0] = STOPS[k];
  const [r1, c1] = STOPS[k + 1];
  const t = Math.min(1, (r - r0) / (r1 - r0));
  const c = c0.map((x, i) => Math.round(x + (c1[i] - x) * t));
  return `rgba(${c[0]},${c[1]},${c[2]},${a})`;
}

function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const m = v / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
}

/** Une année jour par jour : un trait par jour coloré selon le repère OMS, la moyenne sur 30 jours, et le calendrier. */
export function JourParJour({ series, jours = 366, compare, refLabel = "médiane des stations de France", height = 220, label }: Props) {
  const pols = (Object.keys(HIST_LABEL) as HistPol[]).filter((k) => series[k]?.v.some((x) => x != null));
  const [pol, setPol] = useState<HistPol | null>(null);
  const k = pol && pols.includes(pol) ? pol : pols[0];
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(760);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const [hover, setHover] = useState<number | null>(null);
  const id = useId().replace(/:/g, "");

  const data = useMemo(() => {
    if (!k) return null;
    const s = tail(series[k], jours);
    if (!s) return null;
    const r = compare?.[k];
    // la comparaison est alignée jour pour jour sur la série affichée
    const refV = r ? s.v.map((_, i) => {
      const j = Math.round((Date.parse(dayAdd(s.debut, i)) - Date.parse(r.debut)) / 864e5);
      return j >= 0 && j < r.v.length ? r.v[j] : null;
    }) : null;
    return { s, moy: rolling(s.v, 30), refV };
  }, [k, series, compare, jours]);

  if (!k || !data) return <p className="text-sm text-white/50">Pas encore de mesures archivées.</p>;
  const { s, moy, refV } = data;
  const L = HIST_LABEL[k];
  const n = s.v.length;
  const H = W < 480 ? Math.round(height * 0.8) : height;
  const P = { l: 34, r: 8, t: 12, b: 22 };
  const vals = s.v.filter((x): x is number => x != null);
  const sorted = [...vals].sort((a, b) => a - b);
  const p98 = sorted[Math.floor(sorted.length * 0.98)] ?? 1;
  const top = niceMax(Math.max(p98 * 1.1, L.oms * 1.15));
  const bw = (W - P.l - P.r) / n;
  const x = (i: number) => P.l + i * bw;
  const y = (v: number) => P.t + (1 - Math.min(v, top) / top) * (H - P.t - P.b);
  const ticks = [0, top / 2, top];
  const mois: { i: number; m: number; an: number }[] = [];
  for (let i = 0; i < n; i++) {
    const d = dayAdd(s.debut, i);
    if (d.endsWith("-01")) mois.push({ i, m: Number(d.slice(5, 7)) - 1, an: Number(d.slice(0, 4)) });
  }
  const path = (v: (number | null)[]) => {
    let d = "";
    let pen = false;
    v.forEach((m, i) => {
      if (m == null) {
        pen = false;
        return;
      }
      d += `${pen ? "L" : "M"}${(x(i) + bw / 2).toFixed(1)},${y(m).toFixed(1)}`;
      pen = true;
    });
    return d;
  };
  const au = joursAuDessus(s.v, L.oms);
  const moyenne = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  const pire = vals.length ? s.v.reduce<number>((best, v, i) => ((v ?? -1) > (s.v[best] ?? -1) ? i : best), 0) : null;
  const h = hover != null && hover >= 0 && hover < n ? hover : null;

  // calendrier : colonnes = semaines (lundi en haut)
  const d0 = new Date(`${s.debut}T12:00:00`);
  const lundi0 = (d0.getDay() + 6) % 7;
  const semaines = Math.ceil((n + lundi0) / 7);
  const cell = Math.max(4, Math.min(13, Math.floor((W - 30) / semaines) - 2));

  const pick = (clientX: number, el: Element) => {
    const r = el.getBoundingClientRect();
    const i = Math.floor(((clientX - r.left) * (W / r.width) - P.l) / bw);
    setHover(i >= 0 && i < n ? i : null);
  };

  return (
    <div ref={box} className="w-full">
      {pols.length > 1 && (
        <div className="pp-seg mb-4 inline-flex flex-wrap gap-0.5 p-1" role="tablist" aria-label="Polluant">
          {pols.map((p) => (
            <button
              key={p}
              role="tab"
              aria-selected={p === k}
              data-active={p === k}
              onClick={() => setPol(p)}
              className="pp-seg-btn rounded-xl px-3 py-1.5 text-sm"
            >
              {HIST_LABEL[p].court}
            </button>
          ))}
        </div>
      )}

      <div className="mb-3 grid grid-cols-3 gap-3 text-sm">
        <div>
          <p className="text-xs text-white/50">Moyenne sur la période</p>
          <p className="pp-num text-2xl font-semibold">
            {moyenne == null ? "–" : nf.format(moyenne)}
            <span className="ml-1 text-xs font-normal text-white/45">µg/m³</span>
          </p>
        </div>
        <div>
          <p className="text-xs text-white/50">Jours au-dessus du repère OMS ({L.oms})</p>
          <p className="pp-num text-2xl font-semibold" style={{ color: au.n ? encre(couleur(1.7)) : undefined }}>
            {au.n}
            <span className="ml-1 text-xs font-normal text-white/45">sur {au.mesures}</span>
          </p>
        </div>
        <div>
          <p className="text-xs text-white/50">Pire journée</p>
          <p className="pp-num text-2xl font-semibold">
            {pire == null ? "–" : nf.format(s.v[pire]!)}
            <span className="ml-1 text-xs font-normal text-white/45">{pire == null ? "" : new Date(`${dayAdd(s.debut, pire)}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "2-digit" })}</span>
          </p>
        </div>
      </div>

      <div className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          width="100%"
          height={H}
          role="img"
          aria-label={`${label} : ${L.nom}, moyenne journalière sur ${n} jours`}
          className="touch-pan-y select-none"
          onPointerMove={(e) => pick(e.clientX, e.currentTarget)}
          onPointerDown={(e) => pick(e.clientX, e.currentTarget)}
          onPointerLeave={() => setHover(null)}
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") setHover((v) => Math.max(0, (v ?? n) - 1));
            if (e.key === "ArrowRight") setHover((v) => Math.min(n - 1, (v ?? n - 2) + 1));
          }}
        >
          <defs>
            <linearGradient id={`g${id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--color-white)" stopOpacity="1" />
              <stop offset="1" stopColor="var(--color-white)" stopOpacity="0.35" />
            </linearGradient>
            <filter id={`f${id}`} x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="2.4" />
            </filter>
          </defs>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} stroke="color-mix(in srgb, var(--color-white) 7%, transparent)" />
              <text x={P.l - 6} y={y(t) + 3.5} textAnchor="end" className="pp-num" fontSize="10" fill="color-mix(in srgb, var(--color-white) 40%, transparent)">
                {nf.format(t)}
              </text>
            </g>
          ))}
          {mois.map(({ i, m, an }) => (
            <g key={i}>
              <line x1={x(i)} x2={x(i)} y1={P.t} y2={H - P.b} stroke="color-mix(in srgb, var(--color-white) 5%, transparent)" />
              <text x={x(i) + 3} y={H - 7} fontSize="10" fill="color-mix(in srgb, var(--color-white) 40%, transparent)">
                {m === 0 ? an : MOIS[m]}
              </text>
            </g>
          ))}
          {/* les jours au-dessus du repère brillent */}
          <g filter={`url(#f${id})`} opacity="0.7">
            {s.v.map((v, i) =>
              v != null && v > L.oms ? <rect key={i} x={x(i)} y={y(v)} width={Math.max(1, bw)} height={H - P.b - y(v)} fill={couleur(v / L.oms)} /> : null,
            )}
          </g>
          <g>
            {s.v.map((v, i) =>
              v == null ? null : (
                <rect
                  key={i}
                  x={x(i) + (bw > 3 ? 0.5 : 0)}
                  y={y(v)}
                  width={Math.max(0.8, bw - (bw > 3 ? 1 : 0))}
                  height={Math.max(0.5, H - P.b - y(v))}
                  rx={bw > 4 ? 1 : 0}
                  fill={couleur(v / L.oms, h == null || h === i ? 0.95 : 0.45)}
                />
              ),
            )}
          </g>
          <line x1={P.l} x2={W - P.r} y1={y(L.oms)} y2={y(L.oms)} stroke="color-mix(in srgb, var(--color-white) 55%, transparent)" strokeDasharray="3 4" />
          <text x={W - P.r - 2} y={y(L.oms) - 5} textAnchor="end" fontSize="10" fill="color-mix(in srgb, var(--color-white) 85%, transparent)" stroke="var(--pp-bg)" strokeWidth="3" paintOrder="stroke">
            repère OMS {L.oms}
          </text>
          {refV && <path d={path(rolling(refV, 30))} fill="none" stroke="color-mix(in srgb, var(--color-white) 45%, transparent)" strokeWidth="1.4" strokeDasharray="5 4" />}
          <path d={path(moy)} fill="none" stroke={`url(#g${id})`} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
          {h != null && <line x1={x(h) + bw / 2} x2={x(h) + bw / 2} y1={P.t} y2={H - P.b} stroke="color-mix(in srgb, var(--color-white) 50%, transparent)" />}
        </svg>
        {h != null && (
          <div
            className="glass pointer-events-none absolute top-1 z-10 rounded-xl px-3 py-2 text-xs shadow-lg"
            style={{ left: `${Math.min(Math.max(((x(h) + bw / 2) / W) * 100, 12), 78)}%`, transform: "translateX(-50%)" }}
          >
            <p className="text-white/60">{dateLongue(dayAdd(s.debut, h))}</p>
            <p className="pp-num text-base font-semibold" style={{ color: s.v[h] == null ? undefined : encre(couleur(s.v[h]! / L.oms)) }}>
              {s.v[h] == null ? "pas de mesure" : `${nf.format(s.v[h]!)} µg/m³`}
            </p>
            {moy[h] != null && <p className="text-white/60">moyenne 30 j : {nf.format(moy[h]!)}</p>}
            {refV?.[h] != null && <p className="text-white/45">{refLabel} : {nf.format(refV[h]!)}</p>}
          </div>
        )}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-white/45">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 rounded bg-white" /> moyenne sur 30 jours
        </span>
        {refV && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 border-t border-dashed border-white/50" /> {refLabel}
          </span>
        )}
        <span className="inline-flex items-center gap-1">
          {[0.3, 0.8, 1.2, 2, 3].map((r) => (
            <span key={r} className="h-2 w-2 rounded-sm" style={{ background: couleur(r) }} />
          ))}
          <span className="ml-1">du calme au rouge, par rapport au repère OMS</span>
        </span>
      </div>

      {/* calendrier façon contributions : une case par jour */}
      <div className="mt-5 overflow-x-auto" tabIndex={0} role="region" aria-label="Calendrier jour par jour">
        <svg width={semaines * (cell + 2) + 26} height={7 * (cell + 2) + 2} aria-hidden="true">
          {["L", "", "M", "", "V", "", "D"].map((t, i) => (
            <text key={i} x={0} y={i * (cell + 2) + cell - 1} fontSize="9" fill="color-mix(in srgb, var(--color-white) 35%, transparent)">
              {t}
            </text>
          ))}
          {s.v.map((v, i) => {
            const pos = i + lundi0;
            const col = Math.floor(pos / 7);
            const row = pos % 7;
            return (
              <rect
                key={i}
                x={22 + col * (cell + 2)}
                y={row * (cell + 2)}
                width={cell}
                height={cell}
                rx={Math.min(3, cell / 3)}
                fill={v == null ? "color-mix(in srgb, var(--color-white) 5%, transparent)" : couleur(v / L.oms, h === i ? 1 : 0.85)}
                stroke={h === i ? "var(--color-white)" : "none"}
                onPointerEnter={() => setHover(i)}
                onPointerLeave={() => setHover(null)}
              />
            );
          })}
        </svg>
      </div>
    </div>
  );
}
