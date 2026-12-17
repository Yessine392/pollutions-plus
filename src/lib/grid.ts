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
};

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
