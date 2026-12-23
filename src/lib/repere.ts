// Repères plans en kilomètres pour les volumes dessinés en direct : le Lambert 93 des rendus Blender en
// métropole (mêmes cases, au même endroit), un simple Mercator à l'échelle locale outre-mer.
import { mercX, mercY } from "./flowLayer.ts";

export type Repere = {
  id: string;
  /** Mercator (0 à 1, y vers le sud) → km (y vers le nord) */
  vers(mx: number, my: number): [number, number];
  /** km → Mercator */
  depuis(x: number, y: number): [number, number];
};

/** Kilomètres au sol pour une unité Mercator, à cette latitude */
export const kmParUnite = (lat: number) => 40075.017 * Math.cos((lat * Math.PI) / 180);

// Lambert 93 (EPSG:2154), constantes de l'IGN, longueurs en km
const N = 0.725607765053267;
const C = 11754.2554260960;
const XS = 700;
const YS = 12655.612049876;
const E = 0.0818191910428158;
const L0 = (3 * Math.PI) / 180;

const L93: Repere = {
  id: "l93",
  vers(mx, my) {
    const l = mx * 2 * Math.PI - Math.PI;
    // latitude isométrique de l'ellipsoïde ; Mercator donne celle de la sphère
    const psi = (0.5 - my) * 2 * Math.PI;
    const s = E * Math.tanh(psi);
    const iso = psi - E * Math.atanh(s);
    const r = C * Math.exp(-N * iso);
    const t = N * (l - L0);
    return [XS + r * Math.sin(t), YS - r * Math.cos(t)];
  },
  depuis(x, y) {
    const [dx, dy] = [x - XS, YS - y];
    const l = Math.atan2(dx, dy) / N + L0;
    const iso = -Math.log(Math.hypot(dx, dy) / C) / N;
    let psi = iso;
    for (let i = 0; i < 5; i++) psi = iso + E * Math.atanh(E * Math.tanh(psi));
    return [(l + Math.PI) / (2 * Math.PI), 0.5 - psi / (2 * Math.PI)];
  },
};

/** Le repère à utiliser autour de ce point. */
export function repereEn(lon: number, lat: number): Repere {
  if (lon > -7 && lon < 12 && lat > 40 && lat < 53) return L93;
  const k = kmParUnite(Math.round(lat));
  return { id: `local${Math.round(lat)}`, vers: (mx, my) => [mx * k, -my * k], depuis: (x, y) => [x / k, -y / k] };
}
export const enMercator = (lon: number, lat: number): [number, number] => [mercX(lon), mercY(lat)];
