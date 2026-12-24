// Pesticides mesurés dans l'air : lecture de public/data/pesticides-air.json (scripts/build_pesticides_air.py),
// teintes et géométrie des moulins. Un moulin par lieu, une pale par mois (janvier en haut, sens horaire), dont la
// surface suit la concentration ; de près, une pale par semaine. Séparé de la couche WebGL (moulinsLayer.ts) pour
// se tester sans navigateur.
import { encrePapier, paletteCvd } from "./pollutants.ts";

/** Herbicides, fongicides, insecticides, en ng/m³ : l'ordre du fichier */
export type Trio = [number, number, number];
export type Substance = [nom: string, famille: 0 | 1 | 2, part: number, frequence: number];
export type LieuAir = {
  cle: string;
  nom: string;
  insee: string | null;
  lon: number;
  lat: number;
  /** prélèvements retenus */
  n: number;
  annees: number[];
  /** 12 mois et 52 semaines ; null : jamais mesuré à cette période */
  mois: (Trio | null)[];
  sem: (Trio | null)[];
  subst: Substance[];
};
export type PesticidesAir = {
  source: string;
  updated: string;
  annees: [number, number];
  substances: string[];
  prelevements: number;
  tete: [string, number];
  lindane: [number, number, number, number];
  lieux: LieuAir[];
};

export const FAMILLES_AIR = ["herbicides", "fongicides", "insecticides"] as const;
export const MOIS_LONGS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
export const somme = (v: Trio) => v[0] + v[1] + v[2];
export const dominanteAir = (v: Trio): 0 | 1 | 2 => v.indexOf(Math.max(...v)) as 0 | 1 | 2;
/** « 133 ng/m³ », « 0,2 ng/m³ » */
export const ng = (v: number) => `${v > 0 && v < 0.1 ? "moins de 0,1" : v.toLocaleString("fr-FR", { maximumFractionDigits: v < 10 ? 1 : 0 })} ng/m³`;

/** Le mois le plus chargé d'un lieu ; null si rien n'y a jamais été quantifié. */
export function pic(l: Pick<LieuAir, "mois">): { mois: number; v: Trio; total: number } | null {
  let out: { mois: number; v: Trio; total: number } | null = null;
  l.mois.forEach((v, mois) => {
    if (v && somme(v) > (out?.total ?? 0)) out = { mois, v, total: somme(v) };
  });
  return out;
}
/** Moyenne des mois mesurés, famille par famille. */
export function moyenneAir(l: Pick<LieuAir, "mois">): Trio {
  const m = l.mois.filter((v) => v !== null);
  return [0, 1, 2].map((f) => m.reduce((a, v) => a + v[f], 0) / Math.max(1, m.length)) as Trio;
}
/** « 2022 », « 2019 à 2024 », « 2019, 2021 et 2024 » */
export function periodeAir(annees: number[]): string {
  const [a, b] = [annees[0], annees[annees.length - 1]];
  if (annees.length < 2) return String(a ?? "");
  if (b - a === annees.length - 1) return annees.length === 2 ? `${a} et ${b}` : `${a} à ${b}`;
  return `${annees.slice(0, -1).join(", ")} et ${b}`;
}

const TEINTES = {
  clair: ["#0f7a68", "#f28e2b", "#6a3fa0"],
  sombre: ["#2fc3a2", "#ffa64d", "#b093ff"],
  // daltonisme (Okabe-Ito), avec des clartés étagées
  cvd: ["#0b4f86", "#e69f00", "#cc79a7"],
} as const;
export function teintesMoulins(): readonly [string, string, string] {
  if (!paletteCvd()) return TEINTES[encrePapier() ? "clair" : "sombre"];
  return encrePapier() ? TEINTES.cvd : ["#4f9fe0", TEINTES.cvd[1], TEINTES.cvd[2]];
}

// ── Géométrie, en pixels ──────────────────────────────────────

const ZOOM_PLEIN = 6.8; // au-delà, les moulins grossissent bien moins vite que la carte
const GROSSIT = 1.16;
const PX_KM = 512 / 40075.017 / Math.cos((46.5 * Math.PI) / 180); // au zoom 0, à la latitude de la France
/** Longueur d'une pale pour 1 ng/m³ ; elle suit la racine de la concentration, sa surface suit donc la concentration. */
export const unite = (zoom: number) => Math.max(4.5, 8.6 * PX_KM * 2 ** Math.min(zoom, ZOOM_PLEIN) * GROSSIT ** Math.max(0, zoom - ZOOM_PLEIN));
/** 0 : une pale par mois ; 1 : une pale par semaine. */
export const enSemaines = (zoom: number) => {
  const t = Math.max(0, Math.min(1, (zoom - 7.8) / 0.5));
  return t * t * (3 - 2 * t);
};
/** Une pale est plus courte du côté de son bord fuyant (s = 0) que de sa pointe (s = 1). */
export const contour = (s: number) => 1 - 0.3 * (1 - s) ** 1.6;
export const LARGEUR = 0.93; // part de son secteur qu'une pale occupe

const taille = (l: LieuAir) => Math.sqrt(pic(l)?.total ?? 0);
/** Hauteur de la tige, en unités : assez pour que les pales ne balaient pas leur pied. */
export const tige = (l: LieuAir) => 0.75 + 0.32 * taille(l);

/** Écarte les têtes qui se couvriraient ; le pied des tiges reste au lieu exact. Positions Mercator de 0 à 1. */
export function ecarter(lieux: LieuAir[], pos: [number, number][], zoom: number): [number, number][] {
  const monde = 512 * 2 ** zoom;
  const k = unite(zoom);
  const r = lieux.map((l) => k * (0.95 * Math.sqrt(somme(moyenneAir(l))) + 0.7));
  const p = pos.map(([x, y]) => [x * monde, y * monde]);
  const q = p.map(([x, y], i) => [x + 0.01 * Math.cos(i), y + 0.01 * Math.sin(i)]);
  // seuls les moulins assez proches peuvent se gêner
  const paires: [number, number][] = [];
  for (let i = 0; i < p.length; i++) for (let j = 0; j < i; j++) if (Math.hypot(p[i][0] - p[j][0], p[i][1] - p[j][1]) < 3 * (r[i] + r[j])) paires.push([i, j]);
  for (let tour = 0; tour < 200 && paires.length; tour++) {
    const pas = q.map((a, i) => [(p[i][0] - a[0]) * 0.02, (p[i][1] - a[1]) * 0.02]);
    for (const [i, j] of paires) {
      const [dx, dy] = [q[i][0] - q[j][0], q[i][1] - q[j][1]];
      const d = Math.hypot(dx, dy) || 1e-6;
      const trop = Math.max(0, r[i] + r[j] - d) * 0.25;
      pas[i][0] += (dx / d) * trop;
      pas[i][1] += (dy / d) * trop;
      pas[j][0] -= (dx / d) * trop;
      pas[j][1] -= (dy / d) * trop;
    }
    pas.forEach(([x, y], i) => {
      q[i][0] += x;
      q[i][1] += y;
    });
  }
  return q.map(([x, y], i) => [x - p[i][0], y - p[i][1]]);
}

/** La pale sous un point donné par rapport à la tête du moulin (pixels, y vers le haut) : rang, ou null. */
export function paleSous(vals: (Trio | null)[], x: number, y: number, k: number): number | null {
  const n = vals.length;
  const secteur = (2 * Math.PI) / n;
  const a = (Math.atan2(x, y) + 2 * Math.PI) % (2 * Math.PI);
  const i = Math.round(a / secteur) % n;
  const v = vals[i];
  if (!v) return null;
  let ecart = a - i * secteur;
  if (ecart > Math.PI) ecart -= 2 * Math.PI;
  const s = Math.max(0, Math.min(1, ecart / (secteur * LARGEUR) + 0.5));
  return Math.hypot(x, y) <= k * Math.sqrt(somme(v)) * contour(s) + 2 ? i : null;
}

const jourSemaine = (s: number) => new Date(Date.UTC(2023, 0, 1 + s * 7)).toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "UTC" });
/** Texte de survol : « Reims · octobre : 20 ng/m³, surtout des herbicides ». */
export function lireMoulin(l: LieuAir, rang: number | null, semaines: boolean): string {
  const p = pic(l);
  if (rang === null) return `${l.nom} · ${p ? `pic en ${MOIS_LONGS[p.mois]}, ${ng(p.total)}` : "rien de quantifié"}`;
  const v = (semaines ? l.sem : l.mois)[rang];
  const quand = semaines ? `semaine du ${jourSemaine(rang)}` : MOIS_LONGS[rang];
  if (!v) return `${l.nom} · ${quand} : pas de mesure`;
  return `${l.nom} · ${quand} : ${somme(v) ? `${ng(somme(v))}, surtout des ${FAMILLES_AIR[dominanteAir(v)]}` : "rien de quantifié"}`;
}
