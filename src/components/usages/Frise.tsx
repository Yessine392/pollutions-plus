import type { Serie } from "@/lib/usages";

const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const lbl = (m: string) => `${MOIS[Number(m.slice(5)) - 1]} ${m.slice(2, 4)}`;

/** Frise mensuelle : moyenne départementale (ligne pleine) face à la moyenne nationale (pointillés), et les analyses au-dessus du repère. */
export function Frise({ s, unit, repere, label }: { s: Serie; unit: string; repere: number; label: string }) {
  const W = 720;
  const H = 200;
  const P = { l: 36, r: 10, t: 14, b: 44 };
  const vals = [...s.dep, ...s.fr].filter((v): v is number => v != null);
  if (!vals.length) return null;
  const max = Math.max(...vals, repere * 0.2) * 1.1;
  const n = s.months.length;
  const x = (i: number) => P.l + (i * (W - P.l - P.r)) / Math.max(1, n - 1);
  const y = (v: number) => P.t + (1 - v / max) * (H - P.t - P.b);
  const path = (arr: (number | null)[]) =>
    arr.map((v, i) => (v == null ? "" : `${i === 0 || arr[i - 1] == null ? "M" : "L"}${x(i).toFixed(1)},${y(v).toFixed(1)}`)).join("");
  const area = (() => {
    const segs: string[] = [];
    let cur: number[] = [];
    const flush = () => {
      if (cur.length > 1)
        segs.push(
          `M${x(cur[0])},${y(0)}` + cur.map((i) => `L${x(i).toFixed(1)},${y(s.dep[i]!).toFixed(1)}`).join("") + `L${x(cur[cur.length - 1])},${y(0)}Z`,
        );
      cur = [];
    };
    s.dep.forEach((v, i) => (v == null ? flush() : cur.push(i)));
    flush();
    return segs.join("");
  })();
  const ticks = [0, max / 2, max].map((v) => Math.round(v * (max < 1 ? 1000 : 1)) / (max < 1 ? 1000 : 1));
  const overTotal = s.depOver.reduce((a, b) => a + b, 0);
  const nTotal = s.depN.reduce((a, b) => a + b, 0);
  const gid = `g-${label.replace(/\W/g, "")}`;
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${label}, mois par mois`}>
        <defs>
          <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#2dd4bf" stopOpacity="0.35" />
            <stop offset="1" stopColor="#2dd4bf" stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} stroke="var(--color-white)" strokeOpacity="0.07" />
            <text x={P.l - 6} y={y(t) + 3} fontSize="10" textAnchor="end" fill="var(--color-white)" fillOpacity="0.4">
              {t.toLocaleString("fr-FR")}
            </text>
          </g>
        ))}
        {repere <= max && (
          <g>
            <line x1={P.l} x2={W - P.r} y1={y(repere)} y2={y(repere)} stroke="#f43f5e" strokeDasharray="4 4" strokeOpacity="0.7" />
            <text x={W - P.r} y={y(repere) - 4} fontSize="10" textAnchor="end" fill="var(--color-rose-300)">
              repère {repere.toLocaleString("fr-FR")} {unit}
            </text>
          </g>
        )}
        {s.depOver.map((o, i) =>
          o > 0 ? <circle key={i} cx={x(i)} cy={H - P.b + 10} r={Math.min(7, 2 + Math.sqrt(o) * 1.5)} fill="#f43f5e" fillOpacity="0.8" /> : null,
        )}
        <path d={area} fill={`url(#${gid})`} />
        <path d={path(s.fr)} fill="none" stroke="var(--color-white)" strokeOpacity="0.45" strokeWidth="1.5" strokeDasharray="3 3" />
        <path d={path(s.dep)} fill="none" stroke="#2dd4bf" strokeWidth="2.5" strokeLinejoin="round" />
        {s.months.map((m, i) =>
          i % 3 === 0 || (i === n - 1 && i % 3 >= 2) ? (
            <text key={m} x={x(i)} y={H - 6} fontSize="10" textAnchor="middle" fill="var(--color-white)" fillOpacity="0.45">
              {lbl(m)}
            </text>
          ) : null,
        )}
      </svg>
      <figcaption className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-white/50">
        <span>
          <span className="mr-1 inline-block h-0.5 w-4 bg-teal-300 align-middle" /> moyenne des analyses du département
        </span>
        <span>
          <span className="mr-1 inline-block w-4 border-t border-dashed border-white/50 align-middle" /> moyenne nationale
        </span>
        <span>
          <span className="mr-1 inline-block h-2 w-2 rounded-full bg-rose-500 align-middle" /> analyses au-dessus du repère ({overTotal} sur {nTotal})
        </span>
      </figcaption>
    </figure>
  );
}
