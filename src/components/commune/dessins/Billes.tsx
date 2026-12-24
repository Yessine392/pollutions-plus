// Un accident, une bille : les accidents industriels voisins, empilés par année et colorés par gravité.
import { GRAVITE } from "@/lib/seveso";
import type { AnneeBilles } from "@/lib/portrait";

const W = 720;

export function Billes({ a, className = "", h = 150 }: { a: AnneeBilles[]; className?: string; h?: number }) {
  const n = a.length;
  const pas = Math.min(40, W / n);
  const haut = Math.max(...a.map((x) => x.g.length));
  const r = Math.max(1.6, Math.min(8, pas / 2 - 0.6, h / haut / 2));
  const H = Math.min(h, haut * r * 2 + 6);
  const x0 = (W - pas * n) / 2;
  const tous = n > 24 ? 10 : n > 10 ? 5 : 2;
  const total = a.reduce((s, x) => s + x.g.length, 0);
  return (
    <svg viewBox={`0 0 ${W} ${H + 26}`} className={className} role="img" aria-label={`${total} accidents de ${a[0].annee} à ${a[n - 1].annee}, une bille par accident`}>
      <defs>
        <radialGradient id="bille-reflet" cx="0.34" cy="0.28" r="0.8">
          <stop offset="0" stopColor="#fff" stopOpacity="0.8" />
          <stop offset="0.35" stopColor="#fff" stopOpacity="0.08" />
          <stop offset="1" stopColor="#000" stopOpacity="0.3" />
        </radialGradient>
      </defs>
      <line x1={0} x2={W} y1={H + 1} y2={H + 1} stroke="var(--color-white)" strokeOpacity={0.3} />
      {a.map((an, i) => {
        const x = x0 + pas * (i + 0.5);
        return (
          <g key={an.annee}>
            {an.g.length > 0 && <title>{`${an.annee} : ${an.g.length} accident${an.g.length > 1 ? "s" : ""}`}</title>}
            {an.g.map((g, j) => (
              <g key={j}>
                <circle cx={x} cy={H - r - j * r * 2} r={r * 0.96} fill={`var(--pp-grav-${g})`} />
                <circle cx={x} cy={H - r - j * r * 2} r={r * 0.96} fill="url(#bille-reflet)" />
              </g>
            ))}
            {(an.annee % tous === 0 || n === 1) && (
              <text x={Math.max(21, Math.min(W - 21, x))} y={H + 20} fontSize={17} textAnchor="middle" fill="var(--color-white)" fillOpacity={0.65}>
                {an.annee}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

export function LegendeBilles({ a }: { a: AnneeBilles[] }) {
  const n = [0, 1, 2, 3, 4].map((g) => a.reduce((s, x) => s + x.g.filter((v) => v === g).length, 0));
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-0.5 text-white/65">
      {GRAVITE.map((t, g) =>
        n[g] ? (
          <li key={g} className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-[0.75em] w-[0.75em] rounded-full" style={{ background: `var(--pp-grav-${g})` }} />
            {t} : {n[g]}
          </li>
        ) : null,
      )}
    </ul>
  );
}
