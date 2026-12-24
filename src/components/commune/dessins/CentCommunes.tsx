// Cent communes de France rangées de la moins à la plus chargée, et la place de celle-ci.
import type { Place } from "@/lib/commune-portrait";
import { fmt, WATER } from "@/lib/pollutants";
import { hauteurCent, palierEau, phraseCent } from "@/lib/portrait";

const W = 600;
const [HAUT, BAS] = [28, 91];
const y = (r: number) => BAS - hauteurCent(r) * (BAS - HAUT);

export function CentCommunes({ p, nom, className = "" }: { p: Place; nom: string; className?: string }) {
  const { cent, ratio, cle } = p;
  const x = (i: number) => i * 6;
  const ici = x(cent.place) + 2.2;
  const cote = cent.place > 60 ? "end" : "start";
  return (
    <svg viewBox={`0 0 ${W} 93`} className={className} role="img" aria-label={`${WATER[cle].short} : ${nom} parmi cent communes. ${phraseCent(cent, ratio)}`}>
      {cent.barres.map((r, i) =>
        i === cent.place ? null : (
          <rect key={i} x={x(i)} y={Math.min(y(r), BAS - 2)} width={4.4} height={Math.max(2, BAS - y(r))} rx={1.6} fill={`var(--pp-palier-${palierEau(r)})`} fillOpacity={0.62} />
        ),
      )}
      <line x1={0} x2={W} y1={y(1)} y2={y(1)} stroke="var(--color-white)" strokeOpacity={0.5} strokeDasharray="4 4" />
      <text x={2} y={y(1) - 5} fontSize={14} fill="var(--color-white)" fillOpacity={0.7}>
        limite {fmt(WATER[cle].limit, 1)} {WATER[cle].unit}
      </text>
      <line x1={ici} x2={ici} y1={18} y2={BAS} stroke="var(--color-white)" strokeWidth={1.2} />
      <rect x={ici - 3.6} y={Math.min(y(ratio), BAS - 4)} width={7.2} height={Math.max(4, BAS - y(ratio))} rx={2} fill={`var(--pp-palier-${palierEau(ratio)})`} stroke="var(--color-white)" strokeWidth={1.6} />
      <text x={cote === "end" ? ici + 2 : ici - 2} y={13} textAnchor={cote} fontSize={16} fontWeight={700} fill="var(--color-white)">
        {nom}
      </text>
    </svg>
  );
}
