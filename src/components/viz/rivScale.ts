// Échelle commune au rideau et au calendrier des rivières.
// Nitrates : moyenne du mois en mg/L. Glyphosate et AMPA : part des analyses au-dessus de 0,1 µg/L.
export type RivKey = "no3" | "gly" | "ampa";
export type Cell = [number, number, number | null]; // analyses, dépassements, moyenne

export const RIV: Record<RivKey, { label: string; short: string; unit: string; how: string; max: number }> = {
  no3: { label: "Nitrates", short: "Nitrates", unit: "mg/L", how: "moyenne des analyses du mois", max: 40 },
  gly: { label: "Glyphosate", short: "Glyphosate", unit: "%", how: "part des analyses du mois au-dessus de 0,1 µg/L", max: 40 },
  ampa: { label: "AMPA (dérivé du glyphosate)", short: "AMPA", unit: "%", how: "part des analyses du mois au-dessus de 0,1 µg/L", max: 60 },
};
export const MIN_N = 5; // en dessous, le mois reste gris : trop peu d'analyses

export function cellValue(key: RivKey, c: Cell | undefined): number | null {
  if (!c || c[0] < MIN_N) return null;
  if (key === "no3") return c[2];
  return (100 * c[1]) / c[0];
}

// nuit → bleu → cyan → ambre → rose, comme l'eau du site
const STOPS: [number, [number, number, number]][] = [
  [0, [30, 44, 66]],
  [0.25, [37, 99, 235]],
  [0.5, [34, 211, 238]],
  [0.75, [251, 191, 36]],
  [1, [244, 63, 94]],
];
export function rivColor(key: RivKey, v: number | null): string {
  if (v == null) return "rgba(255,255,255,0.05)";
  const t = Math.max(0, Math.min(1, v / RIV[key].max));
  let i = 0;
  while (i < STOPS.length - 2 && t > STOPS[i + 1][0]) i++;
  const [a, ca] = STOPS[i];
  const [b, cb] = STOPS[i + 1];
  const f = (t - a) / (b - a);
  const c = ca.map((x, j) => Math.round(x + (cb[j] - x) * f));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}
export const rivGradientCss = `linear-gradient(90deg,${STOPS.map(([t, c]) => `rgb(${c.join(",")}) ${t * 100}%`).join(",")})`;

const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
export const moisLabel = (m: string, long = false) => {
  const [y, mm] = m.split("-");
  return `${MOIS[+mm - 1]}${long ? ` ${y}` : ""}`;
};
export const fmtV = (key: RivKey, v: number | null) => (v == null ? "trop peu d'analyses" : `${v.toLocaleString("fr-FR", { maximumFractionDigits: key === "no3" ? 1 : 0 })} ${RIV[key].unit}`);
