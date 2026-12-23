// Cadran circulaire du temps, repris des animations de mapped.earth (foudre, UV, baleines) : un anneau
// pour le cycle (les 24 heures d'une journée, les 12 mois d'une année), des graduations nommées autour,
// l'arc parcouru en couleur, un point sur le moment montré et la date au centre.
// Purement décoratif pour les lecteurs d'écran : la frise porte déjà la date et le curseur.

export type CadranData = {
  /** position dans le cycle, de 0 à 1 (0 = en haut, sens horaire) */
  pos: number;
  /** libellés posés autour de l'anneau, répartis régulièrement à partir du haut */
  graduations: string[];
  /** texte principal au centre (« 15 h », « mai ») */
  haut: string;
  /** texte secondaire au centre (« sam. 19 », « 2025 ») */
  bas?: string;
};

export default function Cadran({ pos, graduations, haut, bas, taille = 84 }: CadranData & { taille?: number }) {
  const C = 50;
  const R = 31;
  const p = ((pos % 1) + 1) % 1;
  const ang = (t: number) => (t * 2 - 0.5) * Math.PI; // 0 → en haut
  const pt = (t: number, r: number) => [C + r * Math.cos(ang(t)), C + r * Math.sin(ang(t))] as const;
  const [xp, yp] = pt(p, R);
  // arc parcouru depuis le haut (grand arc au-delà de la moitié)
  const arc = p < 0.002 ? "" : `M${C},${C - R} A${R},${R} 0 ${p > 0.5 ? 1 : 0} 1 ${xp.toFixed(2)},${yp.toFixed(2)}`;
  const n = graduations.length;
  return (
    <svg viewBox="0 0 100 100" width={taille} height={taille} className="pp-cadran shrink-0 overflow-visible" aria-hidden="true">
      <circle cx={C} cy={C} r={R} fill="color-mix(in srgb, var(--color-black) 35%, transparent)" stroke="color-mix(in srgb, var(--color-white) 14%, transparent)" strokeWidth="1.4" />
      {/* petites graduations régulières entre les libellés */}
      {Array.from({ length: n * 4 }, (_, i) => {
        const t = i / (n * 4);
        const [x1, y1] = pt(t, R + 2.2);
        const [x2, y2] = pt(t, R + (i % 4 === 0 ? 5.2 : 3.6));
        return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="color-mix(in srgb, var(--color-white) 28%, transparent)" strokeWidth={i % 4 === 0 ? 1 : 0.6} />;
      })}
      {graduations.map((g, i) => {
        const [x, y] = pt(i / n, R + 11.5);
        return (
          <text key={g + i} x={x} y={y} textAnchor="middle" dominantBaseline="central" className="pp-cadran-grad">
            {g}
          </text>
        );
      })}
      {arc && <path d={arc} fill="none" stroke="rgb(var(--accent))" strokeWidth="2.6" strokeLinecap="round" className="pp-cadran-arc" />}
      <circle cx={xp} cy={yp} r="3.4" fill="#fff" className="pp-cadran-pt" />
      <text x={C} y={bas ? C - 3 : C} textAnchor="middle" dominantBaseline="central" className="pp-cadran-haut">
        {haut}
      </text>
      {bas && (
        <text x={C} y={C + 10} textAnchor="middle" dominantBaseline="central" className="pp-cadran-bas">
          {bas}
        </text>
      )}
    </svg>
  );
}
