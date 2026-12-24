"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { DepMetricKey, DepShape } from "@/lib/depviz";
import { encre } from "@/lib/theme";

type Meta = { label: string; short: string; unit: string; how: string; color: string };
type Props = {
  shapes: DepShape[];
  values: Record<string, Partial<Record<DepMetricKey, number>>>;
  metrics: Record<DepMetricKey, Meta>;
  w: number;
  h: number;
};

const fmt = (v: number) => v.toLocaleString("fr-FR", { maximumFractionDigits: v < 10 ? 1 : 0 });
const KEYS: DepMetricKey[] = ["pest", "casias", "co2", "nox", "pfas", "no3"];

/** Cartogramme de Dorling : chaque département devient un cercle dont l'aire est proportionnelle
 * à la valeur, puis les cercles s'écartent les uns des autres en restant au plus près de leur place. */
export default function Bulles({ shapes, values, metrics, w, h }: Props) {
  const [key, setKey] = useState<DepMetricKey>("pest");
  const [morph, setMorph] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const pos = useRef(new Map<string, { x: number; y: number; r: number; tr: number }>());
  type C = { x: number; y: number; r: number };
  const [frame, setFrame] = useState<Map<string, C>>(() => new Map());

  // rayon cible : l'ensemble des cercles couvre environ 28 % du cadre
  const target = useMemo(() => {
    const vals = shapes.map((s) => values[s.code]?.[key] ?? 0);
    const sum = vals.reduce((a, b) => a + b, 0) || 1;
    const k = Math.sqrt((w * h * 0.28) / (Math.PI * sum));
    return new Map(shapes.map((s, i) => [s.code, Math.max(1.5, k * Math.sqrt(vals[i]))]));
  }, [shapes, values, key, w, h]);

  // départ : chaque cercle au centre de son département
  useEffect(() => {
    const p = pos.current;
    for (const s of shapes) if (!p.has(s.code)) p.set(s.code, { x: s.cx, y: s.cy, r: 0, tr: 0 });
  }, [shapes]);

  useEffect(() => {
    const t = setTimeout(() => setMorph(true), 900);
    return () => clearTimeout(t);
  }, []);

  // relaxation animée : chaque image, les cercles grossissent vers leur taille, se repoussent et sont rappelés vers leur place
  useEffect(() => {
    const p = pos.current;
    for (const s of shapes) {
      const c = p.get(s.code);
      if (c) c.tr = morph ? target.get(s.code)! : 0;
    }
    let frames = 0;
    let raf = 0;
    const home = new Map(shapes.map((s) => [s.code, s]));
    const list = shapes.map((s) => s.code);
    const step = () => {
      frames++;
      let moved = 0;
      for (const code of list) {
        const c = p.get(code)!;
        const dr = (c.tr - c.r) * 0.12;
        c.r += dr;
        const hm = home.get(code)!;
        c.x += (hm.cx - c.x) * 0.012;
        c.y += (hm.cy - c.y) * 0.012;
        moved += Math.abs(dr);
      }
      for (let i = 0; i < list.length; i++) {
        const a = p.get(list[i])!;
        for (let j = i + 1; j < list.length; j++) {
          const b = p.get(list[j])!;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const d = Math.hypot(dx, dy) || 0.01;
          const min = a.r + b.r + 1.5;
          if (d < min) {
            const push = ((min - d) / d) * 0.5;
            const wa = b.r / (a.r + b.r || 1);
            a.x -= dx * push * wa;
            a.y -= dy * push * wa;
            b.x += dx * push * (1 - wa);
            b.y += dy * push * (1 - wa);
            moved += min - d;
          }
        }
      }
      setFrame(new Map([...p].map(([k, c]) => [k, { x: c.x, y: c.y, r: c.r }])));
      if (frames < 700 && (moved > 0.05 || frames < 30)) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, morph, shapes]);

  const m = metrics[key];
  const total = shapes.reduce((s, x) => s + (values[x.code]?.[key] ?? 0), 0);
  const top = [...shapes].sort((a, b) => (values[b.code]?.[key] ?? 0) - (values[a.code]?.[key] ?? 0)).slice(0, 5);
  const hv = hover ? shapes.find((s) => s.code === hover) : null;
  const hp = hover ? frame.get(hover) : null;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
      <div data-theme="sombre" className="relative overflow-hidden rounded-3xl bg-[#070b12] ring-1 ring-white/10">
        <svg ref={svg} viewBox={`0 0 ${w} ${h}`} className="mx-auto block h-[min(78vh,760px)] w-full" role="img" aria-label={`${m.label} par département, en cercles proportionnels`}>
          <defs>
            <filter id="lueur" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="8" />
            </filter>
          </defs>
          <g style={{ opacity: morph ? 0.16 : 0.9, transition: "opacity 1.2s ease" }}>
            {shapes.map((s) => (
              <path key={s.code} d={s.d} fill="#1b2638" stroke="#3b4b66" strokeWidth={0.7} />
            ))}
          </g>
          <g filter="url(#lueur)" opacity={0.3}>
            {shapes.map((s) => {
              const c = frame.get(s.code);
              return c && c.r > 0.5 ? <circle key={s.code} cx={c.x} cy={c.y} r={c.r} fill={m.color} /> : null;
            })}
          </g>
          <g>
            {shapes.map((s) => {
              const c = frame.get(s.code);
              if (!c || c.r < 0.5) return null;
              return (
                <g key={s.code} onMouseEnter={() => setHover(s.code)} onMouseLeave={() => setHover(null)} style={{ cursor: "pointer" }}>
                  <a href={`/territoire/dep/${s.code}`} aria-label={`${s.nom} : ${fmt(values[s.code]?.[key] ?? 0)} ${m.unit}`}>
                    <circle cx={c.x} cy={c.y} r={c.r} fill={m.color} fillOpacity={hover === s.code ? 0.65 : 0.4} stroke={hover === s.code ? "#fff" : m.color} strokeWidth={hover === s.code ? 2 : 1.2} />
                    {c.r > 15 && (
                      <text x={c.x} y={c.y + 4} textAnchor="middle" className="pointer-events-none select-none" fontSize={Math.min(16, c.r * 0.55)} fill="rgba(255,255,255,.9)" fontWeight={600}>
                        {s.code}
                      </text>
                    )}
                  </a>
                </g>
              );
            })}
          </g>
        </svg>
        {hv && hp && (
          <div
            className="pointer-events-none absolute rounded-xl bg-[#0b111c]/95 px-3 py-2 text-xs ring-1 ring-white/15"
            style={{ left: `${(hp.x / w) * 100}%`, top: `${((hp.y - hp.r) / h) * 100}%`, transform: "translate(-50%, -110%)" }}
          >
            <div className="font-semibold">
              {hv.nom} <span className="text-white/40">{hv.code}</span>
            </div>
            <div className="text-white/70">
              <b className="pp-num" style={{ color: encre(m.color) }}>
                {fmt(values[hv.code]?.[key] ?? 0)}
              </b>{" "}
              {m.unit}
            </div>
          </div>
        )}
        <button onClick={() => setMorph((x) => !x)} className="absolute bottom-3 right-3 rounded-full bg-white/10 px-3 py-1.5 text-xs text-white/80 ring-1 ring-white/15 hover:bg-white/15">
          {morph ? "Revoir la carte" : "Changer en bulles"}
        </button>
      </div>
      <aside className="space-y-4">
        <div className="flex flex-wrap gap-1.5">
          {KEYS.map((k) => (
            <button key={k} onClick={() => setKey(k)} data-active={k === key} aria-pressed={k === key} className="pp-chip">
              {metrics[k].short}
            </button>
          ))}
        </div>
        <div className="rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10">
          <p className="text-3xl font-semibold pp-num" style={{ color: encre(m.color) }}>
            {fmt(total)} <span className="text-base text-white/50">{m.unit}</span>
          </p>
          <p className="mt-1 text-xs leading-relaxed text-white/60">{m.how}, en métropole. L&apos;aire de chaque cercle est proportionnelle à la valeur du département.</p>
        </div>
        <ol className="space-y-1 text-sm">
          {top.map((s, i) => (
            <li key={s.code}>
              <a
                href={`/territoire/dep/${s.code}`}
                onMouseEnter={() => setHover(s.code)}
                onMouseLeave={() => setHover(null)}
                className="flex items-baseline gap-2 rounded-lg px-2 py-1 hover:bg-white/5"
              >
                <span className="w-4 text-white/35 pp-num">{i + 1}</span>
                <span className="flex-1 truncate text-white/80">{s.nom}</span>
                <span className="pp-num text-white/60">
                  {fmt(values[s.code]?.[key] ?? 0)} {m.unit}
                </span>
              </a>
            </li>
          ))}
        </ol>
      </aside>
    </div>
  );
}
