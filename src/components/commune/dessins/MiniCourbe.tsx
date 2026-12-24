// Petite courbe annuelle dessinée sur le serveur, pour la feuille imprimée (la fiche en ligne garde TrendChart, qui se survole).
type Pt = [number, number];

export function MiniCourbe({ annees, v, couleur, repere, repereNom, unite, dec = 1, partielle, label, className = "" }: { annees: number[]; v: (number | null)[]; couleur: string; repere?: number; repereNom?: string; unite: string; dec?: number; partielle?: number | null; label: string; className?: string }) {
  const [W, H, G, D, T, B] = [250, 104, 4, 6, 20, 86];
  const i0 = v.findIndex((x) => x != null);
  if (i0 < 0) return null;
  let i1 = v.length - 1;
  while (v[i1] == null) i1--;
  const max = Math.max(...v.map((x) => x ?? 0));
  const avec = repere != null && repere <= Math.max(max * 2.2, 1e-9);
  const top = (Math.max(max, avec ? repere! : 0) || 1) * 1.08;
  const x = (i: number) => (i1 === i0 ? W / 2 : G + ((i - i0) / (i1 - i0)) * (W - G - D));
  const y = (a: number) => B - (a / top) * (B - T);
  const suites: Pt[][] = [];
  for (let i = i0; i <= i1; i++) {
    const a = v[i];
    if (a == null) continue;
    if (i === i0 || v[i - 1] == null) suites.push([]);
    suites[suites.length - 1].push([x(i), y(a)]);
  }
  const l = (s: Pt[]) => s.map(([a, b], i) => `${i ? "L" : "M"}${a.toFixed(1)},${b.toFixed(1)}`).join("");
  const fin = v[i1]!;
  const creux = annees[i1] === partielle;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={className} role="img" aria-label={label}>
      <line x1={0} x2={W} y1={B} y2={B} stroke="var(--color-white)" strokeOpacity={0.25} />
      {suites.map((s, i) => (
        <g key={i}>
          {s.length > 1 && <path d={`${l(s)}L${s[s.length - 1][0].toFixed(1)},${B}L${s[0][0].toFixed(1)},${B}Z`} fill={couleur} fillOpacity={0.16} />}
          <path d={l(s)} fill="none" stroke={couleur} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {s.length === 1 && <circle cx={s[0][0]} cy={s[0][1]} r={2.2} fill={couleur} />}
        </g>
      ))}
      {avec && (
        <>
          <line x1={0} x2={W} y1={y(repere!)} y2={y(repere!)} stroke="var(--color-white)" strokeOpacity={0.6} strokeDasharray="4 3" />
          <text x={0} y={y(repere!) - 3} fontSize={8.5} fill="var(--color-white)" fillOpacity={0.75}>
            {repereNom}
          </text>
        </>
      )}
      <circle cx={x(i1)} cy={y(fin)} r={3.2} fill={creux ? "var(--pp-bg-2)" : couleur} stroke={couleur} strokeWidth={1.6} />
      <text x={W} y={9} fontSize={10.5} fontWeight={700} textAnchor="end" fill="var(--color-white)">
        {fin.toLocaleString("fr-FR", { maximumFractionDigits: dec })} {unite}
      </text>
      <text x={G} y={H - 5} fontSize={9.5} fill="var(--color-white)" fillOpacity={0.65}>
        {annees[i0]}
      </text>
      {i1 > i0 && (
        <text x={W} y={H - 5} fontSize={9.5} textAnchor="end" fill="var(--color-white)" fillOpacity={0.65}>
          {annees[i1]}
          {creux ? ", en cours" : ""}
        </text>
      )}
    </svg>
  );
}
