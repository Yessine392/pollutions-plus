// Alertes par commune, côté serveur : eau du robinet (eau.json) et prévision de l'air (CAMS via Open-Meteo).
import { cacheLife } from "next/cache";
import { loadData, indiceCommune } from "@/lib/indice";
import { WATER } from "@/lib/pollutants";
import {
  AIR_SEUILS,
  POLLEN_SEUILS,
  alertesAir,
  alertesEau,
  resumeJours,
  trierAlertes,
  type Alerte,
  type EauStat,
  type Hourly,
  type Jour,
  type Types,
} from "@/lib/alertes-core";

export type LieuEtat = {
  code: string;
  nom: string;
  lat: number;
  lon: number;
  score: number | null;
  grade: string | null;
  eau: Record<string, EauStat>;
  jours: Jour[];
  alertes: Alerte[];
};

type EauRow = { code: string; nom: string; lon: number; lat: number; eau: Record<string, EauStat> };

async function eauRows(codes: string[]): Promise<EauRow[]> {
  "use cache";
  cacheLife("days");
  const eau = await loadData("eau");
  if (!eau) return [];
  const c = eau.columns;
  const want = new Set(codes);
  const out: EauRow[] = [];
  for (const r of eau.rows) {
    if (!want.has(r[0] as string)) continue;
    const stat = (k: string): EauStat => {
      const n = (r[c.indexOf(`${k}_n`)] as number) || 0;
      if (!n) return null;
      return {
        max: r[c.indexOf(`${k}_max`)] as number,
        last: r[c.indexOf(`${k}_last`)] as number,
        date: r[c.indexOf(`${k}_date`)] as string,
        n,
      };
    };
    out.push({ code: r[0] as string, nom: r[1] as string, lon: r[2] as number, lat: r[3] as number, eau: { pfas: stat("pfas"), no3: stat("no3"), pest: stat("pest") } });
  }
  // dans l'ordre demandé
  return codes.map((code) => out.find((x) => x.code === code)).filter((x): x is EauRow => !!x);
}

/** Prévision horaire CAMS pour quelques points (une seule requête), gardée 1 h. */
async function previsions(points: [number, number][]): Promise<Hourly[]> {
  "use cache";
  cacheLife("hours");
  if (!points.length) return [];
  const params = new URLSearchParams({
    latitude: points.map((p) => p[0].toFixed(3)).join(","),
    longitude: points.map((p) => p[1].toFixed(3)).join(","),
    hourly: [...Object.keys(AIR_SEUILS), ...Object.keys(POLLEN_SEUILS)].join(","),
    domains: "cams_europe",
    timezone: "Europe/Paris",
    forecast_days: "4",
  });
  // une panne lève une erreur : elle n'est donc pas gardée en cache comme le serait une réponse
  const res = await fetch(`https://air-quality-api.open-meteo.com/v1/air-quality?${params}`, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`Open-Meteo ${res.status}`);
  const json = await res.json();
  const list = Array.isArray(json) ? json : [json];
  return list.map((x: { hourly: Hourly }) => x.hourly);
}

/** Jour courant à Paris, AAAA-MM-JJ. */
export function todayParis(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(now);
}

/** État et alertes de chaque commune demandée. */
export async function etatLieux(codes: string[], types: Types): Promise<{ lieux: LieuEtat[]; airOk: boolean }> {
  const rows = await eauRows(codes);
  const needAir = types.air || types.pollens;
  // la prévision sert aussi au tableau de bord, même si l'on ne veut pas d'alerte pour l'air
  const prev = await previsions(rows.map((r) => [r.lat, r.lon])).catch(() => null);
  const today = todayParis();
  const lieux = await Promise.all(
    rows.map(async (r, i) => {
      const x = await indiceCommune(r.code);
      const jours = prev?.[i] ? resumeJours(prev[i]).filter((j) => j.date >= today) : [];
      const alertes = trierAlertes([
        ...(types.eau ? alertesEau(r.code, r.nom, r.eau, WATER) : []),
        ...(needAir ? alertesAir(r.code, r.nom, jours, today, types.pollens).filter((a) => a.kind !== "air" || types.air) : []),
      ]);
      return { code: r.code, nom: r.nom, lat: r.lat, lon: r.lon, score: x?.score ?? null, grade: x?.grade ?? null, eau: r.eau, jours, alertes };
    }),
  );
  return { lieux, airOk: prev != null };
}
