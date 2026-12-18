// Archive au jour le jour (branche `historique` du dépôt, écrite par scripts/archive_historique.py).
// Le site la lit sur raw.githubusercontent.com : aucune base à configurer, et tout reste téléchargeable.
import { cacheLife } from "next/cache";
import { GRID, LATS, LONS } from "@/lib/grid";
import { HIST_POLS, type HistPol, type Serie } from "@/lib/historique-shared";

export const HIST_BASE = process.env.HISTORIQUE_BASE ?? "https://raw.githubusercontent.com/yessine392/pollutions-plus/historique/";

export type HistJeu = {
  id: string;
  titre: string;
  detail: string;
  source: string;
  debut: string;
  fin: string;
  n: number;
  unite: string;
  chemin: string;
  mois?: Record<string, string[]>;
};
export type HistIndex = { maj: string; jeux: HistJeu[] };
// [code, nom, commune, département, type, nombre de jours par polluant]
export type HistStation = [string, string, string, string | null, string, Partial<Record<HistPol, number>>];
export type HistZone = { debut: string } & Partial<Record<HistPol, { med: (number | null)[]; n: number[] }>>;
export type HistStationFile = { code: string } & Partial<Record<HistPol, Serie>>;

async function raw<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${HIST_BASE}${path}`, { cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export async function histIndex(): Promise<HistIndex | null> {
  "use cache";
  cacheLife("hours");
  return raw<HistIndex>("index.json");
}

export async function histStations(): Promise<{ debut: string; fin: string; stations: HistStation[] } | null> {
  "use cache";
  cacheLife("hours");
  return raw("air/stations.json");
}

export async function histZone(zone: string): Promise<HistZone | null> {
  "use cache";
  cacheLife("hours");
  if (!/^(FR|\d[\dAB]\d?)$/.test(zone)) return null;
  return raw<HistZone>(`air/zones/${zone}.json`);
}

export async function histStation(code: string): Promise<HistStationFile | null> {
  "use cache";
  cacheLife("hours");
  if (!/^FR\d{5}$/.test(code)) return null;
  return raw<HistStationFile>(`air/stations/${code}.json`);
}

/** Point de la grille CAMS le plus proche, ou null hors de la grille. */
export function gridIndex(lat: number, lon: number): number | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const i = Math.round((lat - GRID.latMin) / GRID.step);
  const j = Math.round((lon - GRID.lonMin) / GRID.step);
  if (i < 0 || j < 0 || i >= LATS.length || j >= LONS.length) return null;
  return i * LONS.length + j;
}

type CamsFile = { jours: Record<string, (number | null)[]> };

/** Air modélisé (CAMS) au point de grille donné, jour par jour, sur l'année en cours et la précédente. */
export async function histCams(idx: number): Promise<{ lat: number; lon: number } & Partial<Record<HistPol, Serie>>> {
  "use cache";
  cacheLife("hours");
  const lat = LATS[Math.floor(idx / LONS.length)];
  const lon = LONS[idx % LONS.length];
  const y = new Date().getFullYear();
  const keys = HIST_POLS.filter((k) => k !== "o3max");
  const out: { lat: number; lon: number } & Partial<Record<HistPol, Serie>> = { lat, lon };
  await Promise.all(
    keys.map(async (k) => {
      const files = await Promise.all([y - 1, y].map((yy) => raw<CamsFile>(`air/cams/${yy}/${k}.json`)));
      const jours = Object.assign({}, ...files.map((f) => f?.jours ?? {})) as CamsFile["jours"];
      const dates = Object.keys(jours).sort();
      if (!dates.length) return;
      const debut = dates[0];
      const t0 = Date.parse(debut);
      const n = Math.round((Date.parse(dates[dates.length - 1]) - t0) / 864e5) + 1;
      const v: (number | null)[] = Array(n).fill(null);
      for (const d of dates) v[Math.round((Date.parse(d) - t0) / 864e5)] = jours[d][idx] ?? null;
      out[k] = { debut, v };
    }),
  );
  return out;
}
