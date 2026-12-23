"use client";

import { useRef, useState } from "react";
import type { DepShape } from "@/lib/depviz";
import { type Cell, MIN_N, RIV, type RivKey, cellValue, fmtV, moisLabel, rivColor, rivGradientCss } from "./rivScale";

type Props = { shapes: DepShape[]; months: string[]; dep: Record<string, Record<string, Cell[]>>; w: number; h: number };

/** Deux cartes superposées, deux mois : un rideau qu'on fait glisser révèle l'une ou l'autre. */
export default function Rideau({ shapes, months, dep, w, h }: Props) {
  const [key, setKey] = useState<RivKey>("gly");
  // par défaut : le même mois à un an d'écart, en pleine saison d'épandage si possible
  // dernier mois assez renseigné (les plus récents arrivent au compte-gouttes)
  const [def] = useState(() => {
    const filled = months.map((_, i) => Object.values(dep).filter((d) => (d.gly?.[i]?.[0] ?? 0) >= MIN_N).length);
    const top = Math.max(...filled);
    let b = months.length - 1;
    while (b > 12 && filled[b] < top * 0.6) b--;
    return { a: Math.max(0, b - 12), b };
  });
  const [a, setA] = useState(def.a);
  const [b, setB] = useState(def.b);
  const [split, setSplit] = useState(0.5);
  const [hover, setHover] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef(false);

  const move = (clientX: number) => {
    const r = box.current?.getBoundingClientRect();
    if (r) setSplit(Math.max(0.02, Math.min(0.98, (clientX - r.left) / r.width)));
  };

  const layer = (mi: number) =>
    shapes.map((s) => (
      <path
        key={s.code}
        d={s.d}
        fill={rivColor(key, cellValue(key, dep[s.code]?.[key]?.[mi]))}
        stroke={hover === s.code ? "#fff" : "rgba(8,12,20,.9)"}
        strokeWidth={hover === s.code ? 2 : 0.8}
        onMouseEnter={() => setHover(s.code)}
        onMouseLeave={() => setHover(null)}
      />
    ));

  const hv = hover ? shapes.find((s) => s.code === hover) : null;
  const sel = (v: number, set: (n: number) => void, label: string) => (
    <label className="flex items-center gap-2 text-xs text-white/60">
      {label}
      <select value={v} onChange={(e) => set(+e.target.value)} className="rounded-lg bg-white/5 px-2 py-1 text-white ring-1 ring-white/10">
        {months.map((m, i) => (
          <option key={m} value={i} className="bg-[var(--pp-bg-2)]">
            {moisLabel(m, true)}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex gap-1.5">
          {(Object.keys(RIV) as RivKey[]).map((k) => (
            <button key={k} onClick={() => setKey(k)} data-active={k === key} aria-pressed={k === key} className="pp-chip">
              {RIV[k].short}
            </button>
          ))}
        </div>
        <div className="ml-auto flex flex-wrap gap-3">
          {sel(a, setA, "À gauche")}
          {sel(b, setB, "À droite")}
        </div>
      </div>
      <div
        ref={box}
        data-theme="sombre"
        className="relative touch-none select-none overflow-hidden rounded-3xl bg-[#070b12] ring-1 ring-white/10"
        onPointerDown={(e) => {
          drag.current = true;
          (e.target as Element).setPointerCapture?.(e.pointerId);
          move(e.clientX);
        }}
        onPointerMove={(e) => drag.current && move(e.clientX)}
        onPointerUp={() => (drag.current = false)}
      >
        <svg viewBox={`0 0 ${w} ${h}`} className="block h-[min(76vh,740px)] w-full" role="img" aria-label={`${RIV[key].label} dans les rivières, ${moisLabel(months[a], true)} à gauche, ${moisLabel(months[b], true)} à droite`}>
          <g>{layer(b)}</g>
        </svg>
        <svg viewBox={`0 0 ${w} ${h}`} className="absolute inset-0 block h-full w-full" style={{ clipPath: `inset(0 ${(1 - split) * 100}% 0 0)` }} aria-hidden>
          <rect width={w} height={h} fill="#070b12" />
          <g>{layer(a)}</g>
        </svg>
        <div className="pointer-events-none absolute inset-y-0" style={{ left: `${split * 100}%` }}>
          <div className="absolute inset-y-0 -ml-px w-0.5 bg-white/80 shadow-[0_0_18px_4px_rgba(255,255,255,.35)]" />
          <div className="absolute top-1/2 -ml-5 -mt-5 flex h-10 w-10 items-center justify-center rounded-full bg-white text-sm text-slate-900 shadow-lg">⇆</div>
        </div>
        <span className="pointer-events-none absolute left-4 top-4 rounded-full bg-black/50 px-3 py-1 text-sm ring-1 ring-white/10">{moisLabel(months[a], true)}</span>
        <span className="pointer-events-none absolute right-4 top-4 rounded-full bg-black/50 px-3 py-1 text-sm ring-1 ring-white/10">{moisLabel(months[b], true)}</span>
        {hv && (
          <div className="pointer-events-none absolute bottom-4 left-4 rounded-xl bg-[#0b111c]/95 px-3 py-2 text-xs ring-1 ring-white/15">
            <div className="font-semibold">
              {hv.nom} <span className="text-white/40">{hv.code}</span>
            </div>
            <div className="text-white/70">
              {moisLabel(months[a], true)} : {fmtV(key, cellValue(key, dep[hv.code]?.[key]?.[a]))}
            </div>
            <div className="text-white/70">
              {moisLabel(months[b], true)} : {fmtV(key, cellValue(key, dep[hv.code]?.[key]?.[b]))}
            </div>
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3 text-xs text-white/55">
        <span>0</span>
        <span className="h-2 w-48 rounded-full" style={{ background: rivGradientCss }} />
        <span>
          {RIV[key].max} {RIV[key].unit} et plus
        </span>
        <span className="text-white/40">· {RIV[key].how} · gris : moins de 5 analyses</span>
      </div>
    </div>
  );
}
