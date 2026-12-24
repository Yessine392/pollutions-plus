// Prévision de l'air tous les 20 km (scripts/build_air_fin.py), fondue dans la grille large de /api/air.
import { sampleGridSmooth, type AirGrid } from "./grid.ts";
import type { AirKey } from "./pollutants.ts";

export const AIR_FIN = ["pm2_5", "pm10", "nitrogen_dioxide", "ozone"] as const;
export const aGrilleFine = (k: AirKey) => (AIR_FIN as readonly string[]).includes(k);

export type AirFinBrut = {
  maj: string;
  /** valeur = (octet / 254)² × max ; 255 : pas de donnée */
  max: number;
  heures: string[];
  lat0: number;
  dlat: number;
  ny: number;
  lon0: number;
  dlon: number;
  nx: number;
  /** rangs (ligne × nx + colonne) des points collectés, en France et juste autour */
  cellules: number[];
  /** octets en base 64 : heure après heure, un par point */
  v: string;
};

const suite = (d: number, pas: number, n: number) => Array.from({ length: n }, (_, i) => +(d + pas * i).toFixed(4));

/**
 * Grille fine d'un seul polluant, calée sur les heures de la grille large. Hors de France, et pour les heures que la
 * grille fine n'a pas, on lit la grille large. null si aucune heure n'est commune (collecte trop ancienne).
 */
export function fondreAirFin(large: AirGrid, d: AirFinBrut, k: AirKey): AirGrid | null {
  const rang = new Map(d.heures.map((h, i) => [h, i]));
  if (!large.values[k] || !large.times.some((t) => rang.has(t))) return null;
  const lats = suite(d.lat0, d.dlat, d.ny);
  const lons = suite(d.lon0, d.dlon, d.nx);
  const n = d.cellules.length;
  const b = atob(d.v);
  const dedans = new Set(d.cellules);
  const autour: number[] = [];
  for (let c = 0; c < d.nx * d.ny; c++) if (!dedans.has(c)) autour.push(c);
  const deLarge = (t: number, c: number) => sampleGridSmooth(large, k, t, lats[Math.floor(c / d.nx)], lons[c % d.nx]) ?? 0;
  const cadres = large.times.map((heure, t) => {
    const f = new Array<number>(d.nx * d.ny);
    const h = rang.get(heure);
    for (const c of autour) f[c] = deLarge(t, c);
    d.cellules.forEach((c, i) => {
      const o = h === undefined ? 255 : b.charCodeAt(h * n + i);
      f[c] = o === 255 ? deLarge(t, c) : (o / 254) ** 2 * d.max;
    });
    return f;
  });
  return { ...large, generatedAt: `${large.generatedAt}|${d.maj}`, lats, lons, values: { [k]: cadres }, zeros: undefined };
}
