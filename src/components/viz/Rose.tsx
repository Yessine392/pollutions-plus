import { DOMAINS, DOMAIN_KEYS, GRADE_COLORS, GRADES, type Indice } from "@/lib/indice-shared";

const S = 300;
const C = S / 2;
const R = 112;

function petal(i: number, n: number, r: number) {
  const a0 = (i / n) * Math.PI * 2 - Math.PI / 2 + 0.06;
  const a1 = ((i + 1) / n) * Math.PI * 2 - Math.PI / 2 - 0.06;
  const p = (a: number, rr: number) => `${(C + rr * Math.cos(a)).toFixed(1)},${(C + rr * Math.sin(a)).toFixed(1)}`;
  return `M${p(a0, 10)}L${p(a0, r)}A${r},${r} 0 0 1 ${p(a1, r)}L${p(a1, 10)}A10,10 0 0 0 ${p(a0, 10)}Z`;
}

/** Rose des pollutions : un pétale par domaine de l'indice, d'autant plus long que la commune est exposée (A court, E long). */
export function Rose({ x }: { x: Indice }) {
  const n = DOMAIN_KEYS.length;
  return (
    <div className="rounded-3xl bg-white/[0.04] p-5 ring-1 ring-white/10">
      <p className="text-[11px] uppercase tracking-[0.18em] text-white/45">Rose des pollutions</p>
      <svg viewBox={`-34 -6 ${S + 68} ${S + 12}`} className="mx-auto mt-2 block w-full max-w-[320px]" role="img" aria-label={`Rose des pollutions de ${x.nom}`}>
        <style>{`@keyframes pp-petale{from{transform:scale(0);opacity:0}}.pp-petale{transform-origin:${C}px ${C}px;animation:pp-petale .9s cubic-bezier(.2,.8,.2,1) both}@media (prefers-reduced-motion:reduce){.pp-petale{animation:none}}`}</style>
        <defs>
          <filter id="rose-lueur" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="7" />
          </filter>
        </defs>
        {GRADES.map((g, j) => (
          <circle key={g} cx={C} cy={C} r={((j + 1) / 5) * R} fill="none" stroke="rgba(255,255,255,.07)" strokeDasharray={j === 4 ? undefined : "2 4"} />
        ))}
        {DOMAIN_KEYS.map((k, i) => {
          const note = x.notes[k];
          const lvl = note ? GRADES.indexOf(note.grade) + 1 : 0;
          const a = ((i + 0.5) / n) * Math.PI * 2 - Math.PI / 2;
          const lx = C + (R + 20) * Math.cos(a);
          const ly = C + (R + 20) * Math.sin(a);
          return (
            <g key={k}>
              {note ? (
                <g className="pp-petale" style={{ animationDelay: `${i * 90}ms` }}>
                  <path d={petal(i, n, (lvl / 5) * R)} fill={GRADE_COLORS[note.grade]} opacity={0.55} filter="url(#rose-lueur)" />
                  <path d={petal(i, n, (lvl / 5) * R)} fill={GRADE_COLORS[note.grade]} fillOpacity={0.35} stroke={GRADE_COLORS[note.grade]} strokeWidth={1.5} />
                </g>
              ) : (
                <path d={petal(i, n, R * 0.2)} fill="none" stroke="rgba(255,255,255,.25)" strokeDasharray="3 3" />
              )}
              <text x={lx} y={ly} textAnchor="middle" dominantBaseline="middle" fontSize={11} fill="rgba(255,255,255,.65)">
                {DOMAINS[k].label.replace(" (NO₂ satellite)", "").replace(" du robinet", "").replace(" proche", "")}
              </text>
              {note && (
                <text x={lx} y={ly + 13} textAnchor="middle" dominantBaseline="middle" fontSize={11} fontWeight={700} fill={GRADE_COLORS[note.grade]}>
                  {note.grade}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <p className="mt-2 text-xs text-white/45">Plus un pétale est long, plus la commune est exposée dans ce domaine (A au centre, E au bord). Pointillés : pas de mesure.</p>
    </div>
  );
}
