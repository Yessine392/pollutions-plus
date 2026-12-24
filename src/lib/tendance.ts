// Tendance d'une série annuelle : pente de Theil-Sen et test de Mann-Kendall.
// Méthodes robustes aux valeurs extrêmes, utilisées par les agences de l'eau et l'EEA pour les séries
// environnementales. Aucune valeur n'est inventée : les années sans mesure sont simplement ignorées.

export type Sens = "hausse" | "baisse" | "stable" | "court";

export type Tendance = {
  sens: Sens;
  /** pente en unité par an (Theil-Sen) */
  pente: number;
  /** pente rapportée à la valeur médiane, en % par an (null si la médiane est nulle) */
  penteRel: number | null;
  /** probabilité que la tendance soit due au hasard (test de Mann-Kendall bilatéral) */
  p: number;
  n: number;
  debut: number;
  fin: number;
  /** valeur de la droite de tendance au début et à la fin */
  a: number;
  b: number;
  /** moyenne des trois premières et des trois dernières années mesurées (null sous six années) */
  bouts: { de: [number, number]; a: [number, number]; vDe: number; vA: number } | null;
};

/** Nombre minimal d'années mesurées pour parler de tendance. */
export const MIN_ANNEES = 5;
/** Seuil de signification et pente minimale (en %/an) pour annoncer une hausse ou une baisse. */
export const P_MAX = 0.05;
export const PENTE_MIN = 1;

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// Fonction de répartition de la loi normale (Abramowitz et Stegun 7.1.26, erreur < 1,5e-7)
function phi(z: number): number {
  const t = 1 / (1 + 0.3275911 * (Math.abs(z) / Math.SQRT2));
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(z * z) / 2);
  return z >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}

/**
 * Tendance d'une série. `exclure` : une année à ne pas compter (l'année en cours, incomplète).
 */
export function tendance(annees: number[], valeurs: (number | null | undefined)[], exclure?: number | null): Tendance {
  const pts: [number, number][] = [];
  annees.forEach((y, i) => {
    const v = valeurs[i];
    if (v != null && Number.isFinite(v) && y !== exclure) pts.push([y, v]);
  });
  const n = pts.length;
  const debut = n ? pts[0][0] : annees[0];
  const fin = n ? pts[n - 1][0] : annees[annees.length - 1];
  if (n < MIN_ANNEES) return { sens: "court", pente: 0, penteRel: null, p: 1, n, debut, fin, a: 0, b: 0, bouts: null };

  const slopes: number[] = [];
  let s = 0;
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      const d = pts[j][1] - pts[i][1];
      slopes.push(d / (pts[j][0] - pts[i][0]));
      s += Math.sign(d);
    }
  const pente = median(slopes);
  // variance de S corrigée des ex aequo
  const ties = new Map<number, number>();
  for (const [, v] of pts) ties.set(v, (ties.get(v) ?? 0) + 1);
  let tieTerm = 0;
  for (const t of ties.values()) tieTerm += t * (t - 1) * (2 * t + 5);
  const variance = (n * (n - 1) * (2 * n + 5) - tieTerm) / 18;
  const z = variance > 0 ? (s - Math.sign(s)) / Math.sqrt(variance) : 0;
  const p = Math.min(1, 2 * (1 - phi(Math.abs(z))));

  const medV = median(pts.map((x) => x[1]));
  const medY = median(pts.map((x) => x[0]));
  const intercept = medV - pente * medY;
  const a = intercept + pente * debut;
  const b = intercept + pente * fin;
  const penteRel = medV > 0 ? (100 * pente) / medV : null;
  const fort = penteRel == null ? pente !== 0 : Math.abs(penteRel) >= PENTE_MIN;
  const sens: Sens = p < P_MAX && fort ? (pente > 0 ? "hausse" : "baisse") : "stable";
  const moy = (xs: [number, number][]) => xs.reduce((t, x) => t + x[1], 0) / xs.length;
  const tete = pts.slice(0, 3), queue = pts.slice(-3);
  const bouts: Tendance["bouts"] = n >= 6 ? { de: [tete[0][0], tete[2][0]], a: [queue[0][0], queue[2][0]], vDe: moy(tete), vA: moy(queue) } : null;
  return { sens, pente, penteRel, p, n, debut, fin, a: Math.max(0, a), b: Math.max(0, b), bouts };
}

/**
 * Variation totale en %, entre la moyenne des trois premières et celle des trois dernières années mesurées.
 * On ne la lit pas sur la droite de tendance : quand la baisse ralentit, la droite plonge sous les mesures
 * (-95 % annoncés pour les NOx industriels, quand les quantités déclarées ont baissé de 75 %).
 */
export function variationTotale(t: Tendance): number | null {
  if (t.sens === "court" || !t.bouts || t.bouts.vDe <= 0) return null;
  const v = (100 * (t.bouts.vA - t.bouts.vDe)) / t.bouts.vDe;
  return Math.sign(v) === Math.sign(t.pente) ? v : null;
}

const nf = (d: number) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: d, minimumFractionDigits: 0 });

/** Phrase courte : « En baisse de 2,1 % par an depuis 2000 ». */
export function phrase(t: Tendance, unite?: string): string {
  if (t.sens === "court") return `Pas assez d'années mesurées (${t.n}) pour dégager une tendance`;
  const rythme =
    t.penteRel != null
      ? `${nf(1).format(Math.abs(t.penteRel))} % par an`
      : `${nf(3).format(Math.abs(t.pente))}${unite ? ` ${unite}` : ""} par an`;
  if (t.sens === "stable") return `Pas d'évolution nette entre ${t.debut} et ${t.fin}`;
  return `En ${t.sens} de ${rythme} entre ${t.debut} et ${t.fin}`;
}
