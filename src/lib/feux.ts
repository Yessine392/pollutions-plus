// Feux et fumée, jour par jour : lecture de public/data/feux.json et feux/AAAA-MM.json (scripts/build_feux.py).
// Un feu est une allumette dont la surface dessinée suit les hectares brûlés ; de près, elle laisse la place à une
// allumette pour 100 hectares, plantées dans le contour du feu. La fumée est calculée (Copernicus), les points sont
// mesurés (stations) : les deux ne se mélangent jamais.
// Séparé des couches WebGL (feuxLayer.ts) pour se tester sans navigateur.
import { mercX, mercY } from "./flowLayer.ts";

export type Feu = {
  id: number;
  date: string;
  commune: string;
  dep: string;
  ha: number;
  /** part de la surface brûlée, en % */
  bois: number;
  landes: number;
  agri: number;
  lon: number;
  lat: number;
  /** anneaux en cent-millièmes de degré, chaque sommet en écart au précédent */
  contour: number[][];
};
export type StationFeux = [code: string, nom: string, lon: number, lat: number, influence: string];
/** jour, fumée calculée moyenne sur la France (null : pas de calcul), stations lues, stations au-dessus de la limite */
export type JourFeux = [date: string, fumee: number | null, stations: number, depassements: number];
export type FeuxData = {
  source: string;
  updated: string;
  seuil_ha: number;
  limite: number;
  grille: { lat0: number; lon0: number; pas: number; nl: number; nc: number };
  stations: StationFeux[];
  jours: JourFeux[];
  feux: Feu[];
};
export type MoisFeux = { jours: Record<string, { fumee: string | null; france: number | null; pm10: Record<string, number> }> };

/** Un feu garde la tête rouge pendant la semaine qui suit son départ : la source ne donne pas de date d'extinction. */
export const JOURS_ROUGE = 7;

/** Octet du fichier → µg/m³ (échelle logarithmique, voir `coder` dans build_feux.py). */
export const decoder = (o: number) => (o ? 2 ** (o / 23) - 1 : 0);

export function lireFumee(b64: string | null): Uint8Array | null {
  if (!b64) return null;
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/** Fumée calculée en un point, µg/m³ ; null hors du cadre. */
export function fumeeEn(g: FeuxData["grille"], f: Uint8Array, lon: number, lat: number): number | null {
  const x = (lon - g.lon0) / g.pas;
  const y = (g.lat0 - lat) / g.pas;
  if (x < 0 || y < 0 || x > g.nc - 1 || y > g.nl - 1) return null;
  const [i, j] = [Math.min(g.nc - 2, Math.floor(x)), Math.min(g.nl - 2, Math.floor(y))];
  const [u, v] = [x - i, y - j];
  const c = (a: number, b: number) => decoder(f[b * g.nc + a]);
  return (c(i, j) * (1 - u) + c(i + 1, j) * u) * (1 - v) + (c(i, j + 1) * (1 - u) + c(i + 1, j + 1) * u) * v;
}

/** Contour déplié en degrés. */
export const anneaux = (f: Feu): [number, number][][] =>
  f.contour.map((r) => {
    let [x, y] = [0, 0];
    const out: [number, number][] = [];
    for (let k = 0; k < r.length; k += 2) out.push([(x += r[k]) / 1e5, (y += r[k + 1]) / 1e5]);
    return out;
  });

export const contoursGeoJSON = (d: FeuxData): GeoJSON.FeatureCollection => ({
  type: "FeatureCollection",
  features: d.feux.map((f) => ({
    type: "Feature",
    geometry: { type: "MultiPolygon", coordinates: anneaux(f).map((a) => [a]) },
    properties: { id: f.id, jour: indexJour(d, f.date) },
  })),
});
export const pointsGeoJSON = (d: FeuxData): GeoJSON.FeatureCollection => ({
  type: "FeatureCollection",
  features: d.feux.map((f) => ({ type: "Feature", geometry: { type: "Point", coordinates: [f.lon, f.lat] }, properties: { id: f.id, jour: indexJour(d, f.date), ha: f.ha } })),
});
export const mesuresGeoJSON = (d: FeuxData, pm10: Record<string, number>): GeoJSON.FeatureCollection => ({
  type: "FeatureCollection",
  features: d.stations
    .filter((s) => pm10[s[0]] != null)
    .map(([code, nom, lon, lat, influence]) => ({ type: "Feature", geometry: { type: "Point", coordinates: [lon, lat] }, properties: { code, nom, influence, v: pm10[code] } })),
});

/** Rang du jour dans le fichier ; un feu ne tombe jamais hors de la période. */
export function indexJour(d: Pick<FeuxData, "jours">, date: string): number {
  const i = Math.round((Date.parse(date) - Date.parse(d.jours[0][0])) / 864e5);
  return Math.max(0, Math.min(d.jours.length - 1, i));
}
/** Le jour où la fumée calculée a le plus couvert la France. */
export const jourLePlusEnfume = (d: Pick<FeuxData, "jours">) => d.jours.reduce((m, j, i) => ((j[1] ?? 0) > (d.jours[m][1] ?? 0) ? i : m), 0);

export const allume = (d: FeuxData, f: Feu, jour: number) => {
  const age = jour - indexJour(d, f.date);
  return age >= 0 && age < JOURS_ROUGE;
};

/** Paliers des particules mesurées, µg/m³ en moyenne sur un jour */
export const PALIERS_PM10: { max: number; couleur: string; mot: string }[] = [
  { max: 20, couleur: "#ffffff", mot: "< 20" },
  { max: 30, couleur: "#f6d98c", mot: "20 à 30" },
  { max: 50, couleur: "#ee9a3c", mot: "30 à 50" },
  { max: Infinity, couleur: "#c8321e", mot: "> 50 µg/m³" },
];
/** 50 est la limite : elle n'est dépassée qu'au-delà. */
export const couleurPm10 = (v: number) => (v < 20 ? PALIERS_PM10[0] : v < 30 ? PALIERS_PM10[1] : v <= 50 ? PALIERS_PM10[2] : PALIERS_PM10[3]).couleur;

// --- Les allumettes

/** Une allumette à dessiner : pied (Mercator), hectares du feu, largeur du feu en km, part noircie, jour, graine. */
export type Allumette = { x: number; y: number; feu: number; ha: number; km: number; noir: number; jour: number; graine: number; bosquet: boolean };

const PAR_ALLUMETTE = 100; // hectares
/** Points d'une trame en quinconce décalés au hasard, dans le contour : environ un pour 100 ha, toujours au moins un. */
export function semer(f: Feu): [number, number][] {
  const r = anneaux(f);
  const kx = 111.32 * Math.cos((f.lat * Math.PI) / 180);
  const ky = 110.57;
  const pas = Math.sqrt((PAR_ALLUMETTE / 100) * (2 / Math.sqrt(3))); // km, trame triangulaire
  const xs = r.flatMap((a) => a.map((p) => p[0]));
  const ys = r.flatMap((a) => a.map((p) => p[1]));
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  let g = f.id % 2147483647 || 1;
  const hasard = () => (g = (g * 48271) % 2147483647) / 2147483647;
  const out: [number, number][] = [];
  for (let j = 0, y = y0 + hasard() * 0.3 * (pas / ky); y <= y1; j++, y += (pas * Math.sqrt(3)) / 2 / ky)
    for (let x = x0 + (j & 1 ? pas / 2 / kx : 0); x <= x1; x += pas / kx) {
      const p: [number, number] = [x + ((hasard() - 0.5) * 0.5 * pas) / kx, y + ((hasard() - 0.5) * 0.5 * pas) / ky];
      if (r.some((a) => dedans(p[0], p[1], a))) out.push(p);
    }
  return out.length ? out : [[f.lon, f.lat]];
}
export function dedans(x: number, y: number, a: [number, number][]): boolean {
  let d = false;
  for (let i = 0, j = a.length - 1; i < a.length; j = i++) {
    const [[xi, yi], [xj, yj]] = [a[i], a[j]];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) d = !d;
  }
  return d;
}

export function allumettes(d: FeuxData): Allumette[] {
  const out: Allumette[] = [];
  d.feux.forEach((f, feu) => {
    const base = { feu, ha: f.ha, km: Math.sqrt(f.ha / 100), noir: Math.min(1, f.bois / 100), jour: indexJour(d, f.date) };
    out.push({ ...base, x: mercX(f.lon), y: mercY(f.lat), graine: (f.id * 0.618034) % 1, bosquet: false });
    semer(f).forEach(([lon, lat], k) => out.push({ ...base, x: mercX(lon), y: mercY(lat), graine: (f.id * 0.618034 + k * 0.754878) % 1, bosquet: true }));
  });
  return out;
}

const pxKm = (z: number) => (512 * 2 ** z) / (40075.017 * Math.cos((46.5 * Math.PI) / 180));
/** Longueur à l'écran de l'allumette d'un feu : proportionnelle à la racine des hectares, donc surface ∝ hectares. */
export const parRacine = (z: number) => 1.45 * pxKm(Math.min(z, 6)) * 1.22 ** Math.max(0, z - 6);
export const longueur = (ha: number, z: number) => Math.max(7, parRacine(z) * Math.sqrt(ha));
/** Longueur des allumettes plantées dans le contour (une pour 100 ha) */
export const longueurBosquet = (z: number) => Math.min(74, 2.7 * pxKm(z));
/** 0 : une seule allumette pour le feu ; 1 : le bosquet dans son contour, dès qu'il est assez large à l'écran */
export function eclate(km: number, z: number): number {
  const t = Math.max(0, Math.min(1, (km * pxKm(z) - 80) / 50));
  return t * t * (3 - 2 * t);
}

/** « 26 juillet 2026 » */
export const jourLong = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }).replace(/^1 /, "1er ");
export const jourCourt = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "long" }).replace(/^1 /, "1er ");
/** « juil. », avec l'année aux deux bouts de la frise */
export const moisCourt = (date: string, annee: boolean) => new Date(`${date}T12:00:00`).toLocaleDateString("fr-FR", { month: "short", ...(annee ? { year: "numeric" } : {}) });
export const hectares = (n: number) => `${Math.round(n).toLocaleString("fr-FR")} ha`;
