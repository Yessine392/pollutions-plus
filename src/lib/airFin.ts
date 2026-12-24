// Prévision de l'air tous les 10 km (scripts/build_air_fin.py), fondue dans la grille large de /api/air.
// Carte, grandes villes et fiches de lieu la lisent toutes par sampleGridSmooth : même endroit, même heure, même chiffre.
import { sampleGrid, sampleGridSmooth, type AirGrid } from "./grid.ts";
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
 * Les séries des villes sont retirées : elles viennent d'une seule maille, la carte en mélange plusieurs.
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
  // hors de France la carte est voilée : l'interpolation simple suffit, et coûte trois fois moins
  const autourDe = (t: number, c: number) => sampleGrid(large, k, t, lats[Math.floor(c / d.nx)], lons[c % d.nx]) ?? 0;
  const deLarge = (t: number, c: number) => sampleGridSmooth(large, k, t, lats[Math.floor(c / d.nx)], lons[c % d.nx]) ?? 0;
  const cadres = large.times.map((heure, t) => {
    const f = new Array<number>(d.nx * d.ny);
    const h = rang.get(heure);
    for (const c of autour) f[c] = autourDe(t, c);
    d.cellules.forEach((c, i) => {
      const o = h === undefined ? 255 : b.charCodeAt(h * n + i);
      f[c] = o === 255 ? deLarge(t, c) : (o / 254) ** 2 * d.max;
    });
    return f;
  });
  return { ...large, generatedAt: `${large.generatedAt}|${d.maj}`, lats, lons, values: { [k]: cadres }, zeros: undefined, villes: undefined };
}

/** Maille d'origine de CAMS Europe : centres tous les 0,1°, à partir de ce point. */
const ORIGINE = { lat: 41.05, lon: -5.55, pas: 0.1 };

/** Centre de la maille au sud-ouest d'un lieu : tout le voisinage partage la même demande, l'adresse n'est pas transmise. */
export function coinLieu(lat: number, lon: number): [number, number] {
  const caler = (x: number, o: number) => +(o + Math.floor((x - o) / ORIGINE.pas + 1e-6) * ORIGINE.pas).toFixed(2);
  return [caler(lat, ORIGINE.lat), caler(lon, ORIGINE.lon)];
}

/** Les quatre latitudes et les quatre longitudes autour d'un lieu, celles que lit sampleGridSmooth. */
export function autourDuLieu(lat: number, lon: number): { lats: number[]; lons: number[] } {
  const [a, o] = coinLieu(lat, lon);
  return { lats: suite(a - ORIGINE.pas, ORIGINE.pas, 4), lons: suite(o - ORIGINE.pas, ORIGINE.pas, 4) };
}

/** Ce que renvoie /api/air/lieu : un morceau de grille de 4 × 4 points ; null : heure sans donnée. */
export type AirLieu = { source: string; times: string[]; lats: number[]; lons: number[]; values: Record<string, (number[] | null)[]> };

/** Découpe le voisinage d'un lieu dans la grille fine. null si un des points n'est pas collecté (hors de France, autre maille). */
export function decouperLieu(d: AirFinBrut, lats: number[], lons: number[]): (number[] | null)[] | null {
  if (Math.abs(d.dlat - ORIGINE.pas) > 1e-9 || Math.abs(d.dlon - ORIGINE.pas) > 1e-9) return null;
  const rang = new Map(d.cellules.map((c, i) => [c, i]));
  const rangs = lats.flatMap((lat) =>
    lons.map((lon) => rang.get(Math.round((lat - d.lat0) / d.dlat) * d.nx + Math.round((lon - d.lon0) / d.dlon))),
  );
  if (rangs.some((r) => r === undefined)) return null;
  const b = atob(d.v);
  return d.heures.map((_, h) => {
    const o = rangs.map((r) => b.charCodeAt(h * d.cellules.length + r!));
    return o.includes(255) ? null : o.map((x) => (x / 254) ** 2 * d.max);
  });
}
