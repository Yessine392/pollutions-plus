// Grille régulière couvrant la France métropolitaine (et ses voisins immédiats)
export const GRID = {
  latMin: 40.4,
  latMax: 52.3,
  lonMin: -7.2,
  lonMax: 11.0,
  step: 0.7,
};

export const LATS = Array.from(
  { length: Math.round((GRID.latMax - GRID.latMin) / GRID.step) + 1 },
  (_, i) => +(GRID.latMin + i * GRID.step).toFixed(2),
);
export const LONS = Array.from(
  { length: Math.round((GRID.lonMax - GRID.lonMin) / GRID.step) + 1 },
  (_, i) => +(GRID.lonMin + i * GRID.step).toFixed(2),
);

export type AirGrid = {
  source: string;
  generatedAt: string;
  times: string[]; // heures locales ISO (Europe/Paris)
  lats: number[];
  lons: number[];
  // values[var][timeIndex][latIndex * lons.length + lonIndex]
  values: Record<string, number[][]>;
  // vent à 10 m (m/s) sur une grille plus lâche : u vers l'est, v vers le nord
  wind?: { lats: number[]; lons: number[]; u: number[][]; v: number[][] };
  // variables nulles partout sur toute la période (pollens hors saison) : absentes de values
  // dans la réponse de /api/air, recréées par expandZeros() à la réception
  zeros?: string[];
  // villes[var][indice dans VILLES][timeIndex] : le modèle à l'emplacement exact des grandes villes (maille de 0,1°), en attendant la grille fine
  villes?: Record<string, (number | null)[][]>;
};

/** Série horaire d'une grande ville (indice dans VILLES) : sa propre maille, sinon la grille de la carte. */
export function serieVille(g: AirGrid, v: string, i: number, lat: number, lon: number): (number | null)[] {
  return g.villes?.[v]?.[i] ?? g.times.map((_, t) => sampleGridSmooth(g, v, t, lat, lon));
}

/** Recrée les variables omises car nulles partout : un seul tableau de zéros partagé par toutes les heures. */
export function expandZeros(g: AirGrid): AirGrid {
  if (!g.zeros?.length) return g;
  const zero = new Array<number>(g.lats.length * g.lons.length).fill(0);
  for (const k of g.zeros) g.values[k] ??= g.times.map(() => zero);
  return g;
}

// Interpolation bilinéaire d'une valeur en un point
export function sampleGrid(g: AirGrid, v: string, t: number, lat: number, lon: number): number | null {
  const frame = g.values[v]?.[t];
  if (!frame) return null;
  const nx = g.lons.length;
  const fx = (lon - g.lons[0]) / (g.lons[1] - g.lons[0]);
  const fy = (lat - g.lats[0]) / (g.lats[1] - g.lats[0]);
  if (fx < 0 || fy < 0 || fx > nx - 1 || fy > g.lats.length - 1) return null;
  const x0 = Math.min(Math.floor(fx), nx - 2);
  const y0 = Math.min(Math.floor(fy), g.lats.length - 2);
  const tx = fx - x0;
  const ty = fy - y0;
  const a = frame[y0 * nx + x0];
  const b = frame[y0 * nx + x0 + 1];
  const c = frame[(y0 + 1) * nx + x0];
  const d = frame[(y0 + 1) * nx + x0 + 1];
  return a * (1 - tx) * (1 - ty) + b * tx * (1 - ty) + c * (1 - tx) * ty + d * tx * ty;
}

/** Ce qu'il faut d'une grille pour y lire une valeur ; un cadre null est une heure sans donnée. */
export type Champ = { lats: number[]; lons: number[]; values: Record<string, (number[] | null)[]> };

// Interpolation bicubique (Catmull-Rom) : champ plus lisse, sans facettes visibles entre les mailles
export function sampleGridSmooth(g: Champ, v: string, t: number, lat: number, lon: number): number | null {
  const frame = g.values[v]?.[t];
  if (!frame) return null;
  const nx = g.lons.length;
  const ny = g.lats.length;
  const fx = (lon - g.lons[0]) / (g.lons[1] - g.lons[0]);
  const fy = (lat - g.lats[0]) / (g.lats[1] - g.lats[0]);
  if (fx < 0 || fy < 0 || fx > nx - 1 || fy > ny - 1) return null;
  const x1 = Math.min(Math.floor(fx), nx - 2);
  const y1 = Math.min(Math.floor(fy), ny - 2);
  const tx = fx - x1;
  const ty = fy - y1;
  const cr = (p0: number, p1: number, p2: number, p3: number, s: number) =>
    p1 + 0.5 * s * (p2 - p0 + s * (2 * p0 - 5 * p1 + 4 * p2 - p3 + s * (3 * (p1 - p2) + p3 - p0)));
  const at = (x: number, y: number) => frame[Math.max(0, Math.min(ny - 1, y)) * nx + Math.max(0, Math.min(nx - 1, x))];
  const row = (y: number) => cr(at(x1 - 1, y), at(x1, y), at(x1 + 1, y), at(x1 + 2, y), tx);
  return Math.max(0, cr(row(y1 - 1), row(y1), row(y1 + 1), row(y1 + 2), ty));
}
