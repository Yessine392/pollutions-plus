// La France face à ses voisins : un an de particules fines, filtre par filtre (scripts/build_voisins.py).
// Les filtres sont rangés sur une grille d'hexagones posée sur une projection équivalente, à quatre finesses
// emboîtées. La projection et la grille ci-dessous sont celles du script : elles doivent rester d'accord.
import { mercX, mercY } from "./flowLayer.ts";

export type PaysVoisin = {
  id: string;
  nom: string;
  /** moyenne de l'année pondérée par la population, µg/m³ */
  moy: number;
  /** médiane des stations, leur nombre, leur part qui rend une valeur par jour, leur nombre par million d'habitants */
  med: number | null;
  stations: number;
  jour: number | null;
  densite: number | null;
  /** eaux de baignade : [excellentes, toutes] */
  mer: [number, number] | null;
  lac: [number, number] | null;
};
/** [ligne, première colonne, un chiffre de pays par filtre (« . » : aucun), valeurs × 10] */
type Ligne = [number, number, string, number[]];
export type Niveau = { r: number; lignes: Ligne[] };
export type Ville = [nom: string, lon: number, lat: number, pays: number, habitants: number];
export type Voisins = { source: string; updated: string; annee: number; baignade: number; ecart: [number, number]; pays: PaysVoisin[]; niveaux: Niveau[]; villes: Ville[] };

/** Un filtre : place, rayon au sol (km), rang du pays, valeur en µg/m³ */
export type Filtre = { lon: number; lat: number; r: number; pays: number; v: number };

export const OMS = 5;
export const UE_2030 = 10;

const TERRE = 6371;
const RAD = Math.PI / 180;
const LAT0 = 46.5 * RAD;
const LON0 = 4;

/** Azimutale équivalente de Lambert, en km */
export function projeter(lon: number, lat: number): [number, number] {
  const p = lat * RAD;
  const l = (lon - LON0) * RAD;
  const k = Math.sqrt(2 / (1 + Math.sin(LAT0) * Math.sin(p) + Math.cos(LAT0) * Math.cos(p) * Math.cos(l)));
  return [TERRE * k * Math.cos(p) * Math.sin(l), TERRE * k * (Math.cos(LAT0) * Math.sin(p) - Math.sin(LAT0) * Math.cos(p) * Math.cos(l))];
}

export function deprojeter(x: number, y: number): [number, number] {
  const d = Math.hypot(x, y);
  if (d < 1e-9) return [LON0, LAT0 / RAD];
  const c = 2 * Math.asin(d / (2 * TERRE));
  const lat = Math.asin(Math.cos(c) * Math.sin(LAT0) + (y * Math.sin(c) * Math.cos(LAT0)) / d);
  const lon = Math.atan2(x * Math.sin(c), d * Math.cos(LAT0) * Math.cos(c) - y * Math.sin(LAT0) * Math.sin(c));
  return [LON0 + lon / RAD, lat / RAD];
}

const decale = (ligne: number, r: number) => (Math.abs(ligne % 2) === 1 ? r : 0);

/** Rang (ligne, colonne) de l'hexagone sous un point de la projection */
export function maille(x: number, y: number, r: number): [number, number] {
  const h = r * Math.sqrt(3);
  const q = Math.round(y / h);
  let mieux: [number, number] = [q, 0];
  let d0 = Infinity;
  for (const l of [q - 1, q, q + 1]) {
    const c = Math.round((x - decale(l, r)) / (2 * r));
    const d = (x - (2 * r * c + decale(l, r))) ** 2 + (y - l * h) ** 2;
    if (d < d0) [d0, mieux] = [d, [l, c]];
  }
  return mieux;
}

export type Tamis = { r: number; filtres: Filtre[]; index: Map<string, Filtre> };

export function deplier(n: Niveau): Tamis {
  const filtres: Filtre[] = [];
  const index = new Map<string, Filtre>();
  for (const [ligne, debut, pays, valeurs] of n.lignes) {
    let k = 0;
    for (let i = 0; i < pays.length; i++) {
      if (pays[i] === ".") continue;
      const c = debut + i;
      const [lon, lat] = deprojeter(2 * n.r * c + decale(ligne, n.r), ligne * n.r * Math.sqrt(3));
      const f = { lon, lat, r: n.r, pays: Number(pays[i]), v: valeurs[k++] / 10 };
      filtres.push(f);
      index.set(`${ligne}/${c}`, f);
    }
  }
  return { r: n.r, filtres, index };
}

export function filtreSous(t: Tamis, lon: number, lat: number): Filtre | null {
  return t.index.get(maille(...projeter(lon, lat), t.r).join("/")) ?? null;
}

/** Zoom à partir duquel chaque finesse prend la place de la précédente */
export const SEUILS_ZOOM = [-Infinity, 5.6, 6.6, 7.6];
/** Rang de la finesse montrée à ce zoom, sans dépasser celles qui sont chargées */
export const finesse = (z: number, chargees: number) => Math.min(chargees, SEUILS_ZOOM.filter((s) => z >= s).length) - 1;

// Teinte du dépôt : du papier blanc (guide de l'OMS) au noir, interpolée en lumière linéaire
export const PALIERS: [number, string][] = [[5, "#f4ecdb"], [7.5, "#ddbf8c"], [10, "#ad7440"], [15, "#5a3422"], [20, "#15100f"]];
const lineaire = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const ecran = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const RAMPE = PALIERS.map(([v, h]) => [v, [1, 3, 5].map((i) => lineaire(parseInt(h.slice(i, i + 2), 16) / 255))] as const);

/** Couleur du dépôt, en 0 à 1 */
export function teinteDepot(v: number): [number, number, number] {
  let i = 0;
  while (i < RAMPE.length - 2 && v > RAMPE[i + 1][0]) i++;
  const [[a, ca], [b, cb]] = [RAMPE[i], RAMPE[i + 1]];
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return [0, 1, 2].map((k) => ecran(ca[k] + (cb[k] - ca[k]) * t)) as [number, number, number];
}
export const cssDepot = (v: number) => `rgb(${teinteDepot(v).map((c) => Math.round(c * 255)).join(",")})`;

/** Rayon d'un filtre en unités de la carte (le monde vaut 1) */
export const rayonMercator = (f: Filtre) => f.r / (2 * Math.PI * TERRE * Math.cos(f.lat * RAD));
export const place = (f: Filtre): [number, number] => [mercX(f.lon), mercY(f.lat)];

/** La grande ville la plus proche, à moins de 120 km, et sa distance */
export function villeProche(villes: Ville[], f: { lon: number; lat: number }): { nom: string; km: number } | null {
  const [x, y] = projeter(f.lon, f.lat);
  let mieux: { nom: string; km: number } | null = null;
  for (const [nom, lon, lat] of villes) {
    const [a, b] = projeter(lon, lat);
    const km = Math.hypot(a - x, b - y);
    if (km < (mieux?.km ?? 120)) mieux = { nom, km };
  }
  return mieux;
}

/** Emprise [ouest, sud, est, nord] des filtres d'un pays */
export function emprise(t: Tamis, pays: number): [number, number, number, number] {
  const f = t.filtres.filter((x) => x.pays === pays);
  return [Math.min(...f.map((x) => x.lon)) - 0.5, Math.min(...f.map((x) => x.lat)) - 0.4, Math.max(...f.map((x) => x.lon)) + 0.5, Math.max(...f.map((x) => x.lat)) + 0.4];
}

/** Combien de filtres d'un pays dépassent un seuil */
export function comptes(t: Tamis, pays: number, seuil: number) {
  const f = t.filtres.filter((x) => x.pays === pays);
  return { total: f.length, audessus: f.filter((x) => x.v > seuil).length };
}
export const part = (p: [number, number] | null) => (p ? (100 * p[0]) / p[1] : null);
