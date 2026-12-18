// Lignes de courant du vent, reprises de God's Eye View (licence MIT, © 2026 Bilawal Sidhu, voir README.md) :
// - bakeWindStreamlines() et advance() : src/layers/wind/streamlines.js
// - sampleWind(), gridCell(), interpolateCell(), metersPerDegreeLon() : src/layers/wind/model.js
// - hypot2() : src/geo/vector.js
// Adaptations : TypeScript ; grille régionale (France) rangée du sud au nord, sans tour du globe, au lieu
// de la grille mondiale rangée du nord au sud ; pas de temps et nombre de lignes réglés pour une région.

/** Une grille de vent : u vers l'est, v vers le nord (m/s), lignes du sud au nord. */
export type WindField = {
  nx: number;
  ny: number;
  lon0: number; // longitude de la première colonne
  lat0: number; // latitude de la première ligne (la plus au sud)
  dx: number;
  dy: number;
  u: ArrayLike<number>;
  v: ArrayLike<number>;
};

export type Streamline = { coordinates: [number, number][]; speed: number; seed: number; phase: number };

const DEGREE_METERS = 111320;
const GOLDEN_ANGLE = 137.50776405003785;

export function hypot2(x: number, y: number): number {
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  if (ax === Infinity || ay === Infinity) return Infinity;
  if (ax !== ax || ay !== ay) return ax + ay;
  const max = ax > ay ? ax : ay;
  if (max === 0) return max;
  const min = ax > ay ? ay : ax;
  const r = min / max;
  return max * Math.sqrt(1 + r * r);
}

export function metersPerDegreeLon(lat: number): number {
  return DEGREE_METERS * Math.cos((lat * Math.PI) / 180);
}

const cell = { a: 0, b: 0, c: 0, d: 0, tx: 0, ty: 0 };

/** Les quatre indices autour de (lon, lat) et leurs poids ; null hors de la grille. */
function gridCell(f: WindField, lon: number, lat: number) {
  const x = (lon - f.lon0) / f.dx;
  const y = (lat - f.lat0) / f.dy;
  if (!(x >= 0 && y >= 0 && x <= f.nx - 1 && y <= f.ny - 1)) return null;
  const x0 = Math.min(f.nx - 2, Math.floor(x));
  const y0 = Math.min(f.ny - 2, Math.floor(y));
  cell.a = y0 * f.nx + x0;
  cell.b = cell.a + 1;
  cell.c = cell.a + f.nx;
  cell.d = cell.c + 1;
  cell.tx = x - x0;
  cell.ty = y - y0;
  return cell;
}

function interpolateCell(values: ArrayLike<number>, { a, b, c, d, tx, ty }: typeof cell): number {
  return (values[a] * (1 - tx) + values[b] * tx) * (1 - ty) + (values[c] * (1 - tx) + values[d] * tx) * ty;
}

/** Vent interpolé (bilinéaire) en un point ; NaN hors de la grille. */
export function sampleWind(f: WindField, lon: number, lat: number, out = { u: 0, v: 0 }) {
  const at = Number.isFinite(lon) && Number.isFinite(lat) ? gridCell(f, lon, lat) : null;
  out.u = at ? interpolateCell(f.u, at) : NaN;
  out.v = at ? interpolateCell(f.v, at) : NaN;
  return out;
}

/** Un pas au point milieu, borné. L'intervalle d'intégration est le temps du champ, pas celui de l'animation. */
function advance(f: WindField, point: [number, number], seconds: number, s: { u: number; v: number }): [number, number] | null {
  sampleWind(f, point[0], point[1], s);
  if (!Number.isFinite(s.u + s.v) || hypot2(s.u, s.v) < 0.15) return null;
  const lonRate = s.u / metersPerDegreeLon(point[1]);
  const latRate = s.v / DEGREE_METERS;
  // chaque segment reste court, même par vent fort (0,75° dans GEV pour le globe ; 0,08° pour la France)
  const dt = Math.sign(seconds) * Math.min(Math.abs(seconds), 0.08 / Math.max(Math.abs(lonRate), Math.abs(latRate), 1e-12));
  const midLat = point[1] + latRate * dt * 0.5;
  sampleWind(f, point[0] + lonRate * dt * 0.5, midLat, s);
  if (!Number.isFinite(s.u + s.v)) return null;
  const lon = point[0] + (s.u * dt) / metersPerDegreeLon(midLat);
  const lat = point[1] + (s.v * dt) / DEGREE_METERS;
  if (Math.abs(lon - point[0]) + Math.abs(lat - point[1]) < 1e-8) return null;
  if (!gridCell(f, lon, lat)) return null;
  return [lon, lat];
}

/**
 * Trace une fois les lignes de courant d'un champ figé. Germes à aire égale (angle d'or en longitude,
 * arc sinus en latitude) ; la position croissante le long d'une ligne suit toujours le vent ; une ligne
 * s'arrête au calme, au bord de la grille ou sur une valeur manquante.
 */
export function bakeWindStreamlines(f: WindField, { count = 650, steps = 10, stepSeconds = 700 } = {}): Streamline[] {
  if (!f || f.nx < 2 || f.ny < 2 || !(f.dx > 0) || !(f.dy > 0)) return [];
  const paths: Streamline[] = [];
  const s = { u: 0, v: 0 };
  const rad = Math.PI / 180;
  const west = f.lon0;
  const lonSpan = (f.nx - 1) * f.dx;
  const south = f.lat0 * rad;
  const north = (f.lat0 + (f.ny - 1) * f.dy) * rad;
  for (let seed = 0; seed < count; seed++) {
    const lon = west + ((seed * GOLDEN_ANGLE) % lonSpan);
    const share = (seed + 0.5) / count;
    const lat = Math.asin(Math.sin(south) + share * (Math.sin(north) - Math.sin(south))) / rad;
    const center: [number, number] = [lon, lat];
    sampleWind(f, lon, lat, s);
    const speed = hypot2(s.u, s.v);
    if (!Number.isFinite(speed) || speed < 0.15) continue;
    const backward: [number, number][] = [];
    const forward: [number, number][] = [];
    for (const [direction, points] of [
      [-1, backward],
      [1, forward],
    ] as const) {
      let point: [number, number] | null = center;
      for (let step = 0; step < steps; step++) {
        point = advance(f, point, direction * stepSeconds, s);
        if (!point) break;
        points.push(point);
      }
    }
    const coordinates = [...backward.reverse(), center, ...forward];
    if (coordinates.length < 3) continue;
    paths.push({ coordinates, speed, seed, phase: ((seed + 1) * 0.6180339887498949) % 1 });
  }
  return paths;
}
