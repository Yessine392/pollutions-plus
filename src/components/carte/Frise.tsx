"use client";

import { useId } from "react";
import Cadran, { type CadranData } from "./Cadran";

// Frise temporelle façon mapped.earth (River Pulse, pluie, foudre) : la courbe de toute la période en
// aire pâle derrière le curseur, la valeur du moment au-dessus du repère, la date en grand à gauche.
// Le curseur reste un <input type="range"> natif (clavier, lecteurs d'écran), posé par-dessus l'aire.

export default function Frise({
  serie,
  idx,
  onIdx,
  playing,
  onPlay,
  date,
  etat,
  valeur,
  reperes,
  label,
  valueText,
  action,
  cadran,
}: {
  serie: number[];
  idx: number;
  onIdx: (i: number) => void;
  playing: boolean;
  onPlay: () => void;
  /** Date affichée en grand (serif) */
  date: string;
  /** Petite mention sous la date (prévision, analyse…) */
  etat?: React.ReactNode;
  /** Valeur au-dessus du repère, ex. « 23 µg/m³ · moyenne des grandes villes » */
  valeur: string;
  /** Repères sous l'axe : [position 0..1, texte] */
  reperes: [number, string][];
  label: string;
  valueText: string;
  action?: React.ReactNode;
  /** cadran circulaire du cycle (heures du jour, mois de l'année), à la place de la date en grand */
  cadran?: CadranData;
}) {
  const gid = useId().replace(/:/g, "");
  const n = serie.length;
  const max = Math.max(1e-9, ...serie);
  const W = 1000;
  const H = 60;
  const x = (i: number) => (n > 1 ? (i / (n - 1)) * W : 0);
  const y = (v: number) => H - 4 - (v / max) * (H - 10);
  const ligne = serie.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const aire = n ? `M0,${H} L${ligne.replace(/ /g, " L")} L${W},${H} Z` : "";
  const pos = n > 1 ? idx / (n - 1) : 0;
  return (
    <div className="pp-frise pp-rise pointer-events-auto flex w-full max-w-3xl items-center gap-3 rounded-[20px] px-3 py-2 lg:items-end lg:gap-5 lg:rounded-[22px] lg:px-5 lg:py-3">
      {cadran ? (
        <div className="hidden w-[150px] shrink-0 items-center gap-2 lg:flex">
          <Cadran {...cadran} taille={78} />
          <div className="min-w-0">
            {etat && <div className="pp-mono text-[10px] uppercase leading-snug tracking-[0.14em] text-white/55">{etat}</div>}
            {action}
          </div>
        </div>
      ) : (
        <div className="hidden w-44 shrink-0 pb-1 lg:block">
          <p className="pp-display text-[23px] leading-[1.05] text-white">{date}</p>
          {etat && <div className="pp-mono mt-1.5 text-[10px] uppercase tracking-[0.14em] text-white/50">{etat}</div>}
          {action}
        </div>
      )}
      <button
        onClick={onPlay}
        className="pp-play flex lg:mb-3 h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm transition hover:scale-105"
        aria-label={playing ? "Pause" : "Lecture"}
      >
        <span aria-hidden="true">{playing ? "❚❚" : "▶"}</span>
      </button>
      <div className="min-w-0 flex-1">
        {/* Téléphone : la date sur une ligne, au-dessus de la courbe */}
        <div className="flex h-5 items-center justify-between gap-2 lg:hidden">
          <p className="pp-display truncate text-[15px] leading-none text-white">{date}</p>
          <div className="flex shrink-0 items-center gap-2 text-[11px] text-white/60 [&_button]:!mt-0 [&_button]:!text-[11px]">{action ?? etat}</div>
        </div>
        <div className="relative h-[34px] lg:h-[60px]">
          <p
            className="pp-mono pointer-events-none absolute -top-1 hidden whitespace-nowrap text-[10.5px] text-white/80 lg:block"
            style={{ left: `${pos * 100}%`, transform: `translate(${pos > 0.7 ? "-100%" : pos < 0.3 ? "0" : "-50%"}, -100%)` }}
          >
            {valeur}
          </p>
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden="true">
            <defs>
              <linearGradient id={`fa${gid}`} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="rgb(var(--accent))" stopOpacity="0.38" />
                <stop offset="1" stopColor="rgb(var(--accent))" stopOpacity="0.03" />
              </linearGradient>
              <clipPath id={`fc${gid}`}>
                <rect x="0" y="0" width={pos * W} height={H} />
              </clipPath>
            </defs>
            <path d={aire} fill="color-mix(in srgb, var(--color-white) 5%, transparent)" />
            <path d={aire} fill={`url(#fa${gid})`} clipPath={`url(#fc${gid})`} />
            <polyline points={ligne} fill="none" stroke="color-mix(in srgb, var(--color-white) 28%, transparent)" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
            <polyline points={ligne} fill="none" stroke="rgb(var(--accent))" strokeWidth="1.6" vectorEffect="non-scaling-stroke" clipPath={`url(#fc${gid})`} />
            <line x1={pos * W} x2={pos * W} y1="0" y2={H} stroke="color-mix(in srgb, var(--color-white) 85%, transparent)" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
          </svg>
          {n > 0 && (
            <span
              className="pointer-events-none absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_10px_white]"
              style={{ left: `${pos * 100}%`, top: `${(y(serie[idx] ?? 0) / H) * 100}%` }}
            />
          )}
          <input
            type="range"
            min={0}
            max={Math.max(0, n - 1)}
            value={idx}
            aria-label={label}
            aria-valuetext={valueText}
            onChange={(e) => onIdx(+e.target.value)}
            className="pp-frise-range absolute inset-0 h-full w-full cursor-ew-resize"
          />
        </div>
        <div className="pp-mono relative mt-1 hidden h-3 text-[9.5px] lg:block uppercase tracking-[0.12em] text-white/40">
          {reperes.map(([p, t], i) => (
            <span key={t + p} className={`absolute whitespace-nowrap ${i > 0 && i < reperes.length - 1 ? "hidden lg:block" : ""}`} style={{ left: `${p * 100}%`, transform: p > 0.9 ? "translateX(-100%)" : p < 0.1 ? "none" : "translateX(-50%)" }}>
              {t}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
