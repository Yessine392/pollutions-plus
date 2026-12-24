// Vingt ans de nitrates (scripts/build_evolution.mjs) : points suivis du début à la fin de la période, treillis de
// sequins et bilan. Sans carte ni WebGL : partagé par le dessin en direct, la version à plat, la légende et la fiche.
import { mercX, mercY } from "./flowLayer.ts";
import type { EvolutionKey } from "./territoire.ts";

/** [identifiant, nom, département, lon, lat, médiane du début, médiane de la fin, moyenne de chaque année] en mg/L */
export type LigneEvolution = [string, string, string, number, number, number, number, (number | null)[]];
export type EvolutionData = {
  source: string;
  updated: string;
  annees: number[];
  avant: [number, number];
  apres: [number, number];
  columns: string[];
  rivieres: LigneEvolution[];
  nappes: LigneEvolution[];
};

export type Milieu = "rivieres" | "nappes";
export const milieuEvolution = (k: EvolutionKey): Milieu => (k === "evolution" ? "rivieres" : "nappes");

/** En dessous, un écart (mg/L) n'est compté ni en hausse ni en baisse. */
export const NET = 2;
/** Écart (mg/L) à partir duquel un sequin est couché à plat. */
export const PLEIN = 10;
export const ecart = (r: LigneEvolution) => r[6] - r[5];

/** Un sequin tous les 10 km, qui lit les points à moins de 25 km ; sous deux points, le tissu reste nu. */
export const PAS_KM = 10;
export const PORTEE_KM = 25;
export const MIN_POINTS = 2;
const SIGMA_KM = 11;
/** Rayon d'un sequin et distance de sa couture à son centre, en pas du treillis. */
export const RAYON = 0.66;
export const COUTURE = 0.86;
/** À partir de ce zoom, chaque point de mesure porte son propre sequin et le treillis s'efface. */
export const ZOOM_POINTS = 8;
/** Taille d'un sequin de point, en pixels. */
export const rayonPoint = (z: number) => 12 * 1.13 ** (Math.max(ZOOM_POINTS, Math.min(z, 14)) - ZOOM_POINTS);

/** Inclinaison d'un sequin, en radians : 0 debout ; négative, couché vers le bas (baisse) ; positive, vers le haut. */
export function inclinaison(v: number): number {
  return Math.sign(v) * Math.min(1, Math.abs(v) / PLEIN) ** 0.55 * ((77 * Math.PI) / 180);
}

type Rampe = { baisse: string[]; hausse: string[] };
/** Du sequin debout, doré, au sequin couché. */
export const RAMPES: Record<"clair" | "sombre", Rampe> = {
  clair: { baisse: ["#F0D898", "#8CC7A4", "#17A08C", "#0A7480"], hausse: ["#F0D898", "#F2A071", "#E8503A", "#B81A3C"] },
  sombre: { baisse: ["#D9C48C", "#8FD6B4", "#2CC4AE", "#19A6BC"], hausse: ["#D9C48C", "#F7AE82", "#F4664C", "#E23358"] },
};
export type RGB = [number, number, number];
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB;
/** Couleur d'un écart, 0 à 255 par composante. */
export function teinteEcart(v: number, sombre: boolean): RGB {
  const l = RAMPES[sombre ? "sombre" : "clair"][v < 0 ? "baisse" : "hausse"].map(rgb);
  const u = Math.min(1, Math.abs(v) / PLEIN) ** 0.7 * (l.length - 1);
  const i = Math.min(Math.floor(u), l.length - 2);
  return l[i].map((c, k) => Math.round(c + (l[i + 1][k] - c) * (u - i))) as RGB;
}
export const cssEcart = (v: number, sombre: boolean) => `rgb(${teinteEcart(v, sombre).join(" ")})`;

/** Un sequin : couture (Mercator), écart moyen, nombre de points lus ; `n` < 2 : tissu nu, simple piqûre. */
export type Sequin = { x: number; y: number; v: number; n: number };
/** Pixels (ou unités Mercator) : un km à 46,5° nord. Le treillis est régulier à l'écran, donc en Mercator. */
export const KM = 1 / (40075.017 * Math.cos((46.5 * Math.PI) / 180));
const CADRE = { x0: mercX(-5.4), x1: mercX(9.8), y0: mercY(51.3), y1: mercY(41.2) };

/** Treillis de la métropole ; `dans` dit si un point Mercator est dans le pays. */
export function treillis(points: LigneEvolution[], dans: (x: number, y: number) => boolean): Sequin[] {
  const P = PORTEE_KM * KM;
  const cases = new Map<string, { x: number; y: number; v: number }[]>();
  const cle = (i: number, j: number) => `${i},${j}`;
  for (const r of points) {
    const p = { x: mercX(r[3]), y: mercY(r[4]), v: ecart(r) };
    const k = cle(Math.floor(p.x / P), Math.floor(p.y / P));
    const c = cases.get(k);
    if (c) c.push(p);
    else cases.set(k, [p]);
  }
  const pas = PAS_KM * KM;
  const rang = (pas * Math.sqrt(3)) / 2;
  const l: Sequin[] = [];
  for (let j = 0; CADRE.y0 + j * rang < CADRE.y1; j++)
    for (let i = 0; CADRE.x0 + i * pas < CADRE.x1; i++) {
      const x = CADRE.x0 + (i + (j % 2) / 2) * pas;
      const y = CADRE.y0 + j * rang;
      if (!dans(x, y)) continue;
      let [s, w, n] = [0, 0, 0];
      const [ci, cj] = [Math.floor(x / P), Math.floor(y / P)];
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++)
          for (const p of cases.get(cle(ci + a, cj + b)) ?? []) {
            const d = Math.hypot(p.x - x, p.y - y) / KM;
            if (d > PORTEE_KM) continue;
            const g = Math.exp(-(d * d) / (2 * SIGMA_KM * SIGMA_KM));
            s += g * p.v;
            w += g;
            n++;
          }
      l.push({ x, y, v: n >= MIN_POINTS ? s / w : 0, n });
    }
  return l;
}

/** Milieu visible d'un sequin de rayon `r` cousu en (x, y) : il penche du côté où il est couché. */
const milieuY = (y: number, v: number, r: number) => y - Math.sin(inclinaison(v)) * COUTURE * r;

/** Ce que montre la carte sous un point (Mercator) : un sequin du treillis, de loin ; un point de mesure, de près. */
export type Vise = { sequin: Sequin | null; ligne: number };
export function viser(points: LigneEvolution[], sequins: Sequin[] | null, x: number, y: number, zoom: number, marge = 6): Vise | null {
  const monde = 512 * 2 ** zoom;
  const proche = (max: number, penche: boolean) => {
    let [mieux, d] = [-1, max];
    points.forEach((r, i) => {
      const py = penche ? milieuY(mercY(r[4]), ecart(r), rayonPoint(zoom) / monde) : mercY(r[4]);
      const e = Math.hypot(mercX(r[3]) - x, py - y);
      if (e < d) [mieux, d] = [i, e];
    });
    return mieux;
  };
  if (sequins && zoom < ZOOM_POINTS) {
    const r = RAYON * PAS_KM * KM;
    let [s, d] = [null as Sequin | null, r * 1.1 + marge / monde];
    for (const q of sequins) {
      const e = Math.hypot(q.x - x, milieuY(q.y, q.v, r) - y);
      if (q.n >= MIN_POINTS && e < d) [s, d] = [q, e];
    }
    return s && { sequin: s, ligne: proche(PORTEE_KM * 2 * KM, false) };
  }
  const ligne = proche(((sequins ? rayonPoint(zoom) : rayonPlat(zoom)) + marge) / monde, !!sequins);
  return ligne < 0 ? null : { sequin: null, ligne };
}
/** Rayon d'un disque de la version à plat, en pixels. */
export const rayonPlat = (z: number) => 2.6 * 1.28 ** (Math.max(5, Math.min(z, 12)) - 5);

export type BilanEvolution = { n: number; baisse: number; hausse: number; avant: number; apres: number };
export function bilanEvolution(l: LigneEvolution[]): BilanEvolution {
  const moyenne = (k: 5 | 6) => l.reduce((s, r) => s + r[k], 0) / Math.max(1, l.length);
  return { n: l.length, baisse: l.filter((r) => ecart(r) < -NET).length, hausse: l.filter((r) => ecart(r) > NET).length, avant: moyenne(5), apres: moyenne(6) };
}
/** Écart moyen par département d'au moins 8 points suivis, de la plus forte baisse à la plus forte hausse. */
export function departementsExtremes(l: LigneEvolution[]): { dep: string; n: number; ecart: number }[] {
  const g = new Map<string, number[]>();
  for (const r of l) g.set(r[2], [...(g.get(r[2]) ?? []), ecart(r)]);
  return [...g]
    .filter(([, e]) => e.length >= 8)
    .map(([dep, e]) => ({ dep, n: e.length, ecart: e.reduce((a, b) => a + b, 0) / e.length }))
    .sort((a, b) => a.ecart - b.ecart);
}

/** Toutes les lignes, rivières puis nappes : la fiche d'un point y est désignée par son rang. */
export function ligneEvolution(d: EvolutionData, i: number): { r: LigneEvolution; milieu: Milieu } {
  const n = d.rivieres.length;
  return i < n ? { r: d.rivieres[i], milieu: "rivieres" } : { r: d.nappes[i - n], milieu: "nappes" };
}
export function rangEvolution(d: EvolutionData, id: string): number {
  const i = d.rivieres.findIndex((r) => r[0] === id);
  if (i >= 0) return i;
  const j = d.nappes.findIndex((r) => r[0] === id);
  return j < 0 ? -1 : d.rivieres.length + j;
}
/** « RAU DE L'ISLET à ERQUY » → « Rau de l'Islet à Erquy » : beaucoup de noms de stations sont en capitales. */
export const nomPoint = (r: LigneEvolution) =>
  /\p{Lu}{3}/u.test(r[1])
    ? r[1].toLowerCase().replace(/(^|[\s'’(-])(\p{L})(?=\p{L}{2})/gu, (_, a, b) => a + b.toUpperCase()).replace(/^./, (c) => c.toUpperCase())
    : r[1];
export const periodes = (d: EvolutionData) => `${d.avant.join("-")} comparé à ${d.apres.join("-")}`;

/** « −12,4 », « +3 », « 0 ». */
export function fmtEcart(v: number, chiffres = 1): string {
  const t = Math.abs(v).toLocaleString("fr-FR", { maximumFractionDigits: chiffres });
  return t === "0" ? "0" : `${v < 0 ? "−" : "+"}${t}`;
}
export const motEcart = (v: number) => (v < -NET ? "en baisse" : v > NET ? "en hausse" : "à peu près stable");
