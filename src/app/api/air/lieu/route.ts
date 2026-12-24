import type { NextRequest } from "next/server";
import { AIR_FIN, type AirLieu, autourDuLieu, decouperLieu } from "@/lib/airFin";
import { lireAirFin } from "@/lib/airFinServeur";
import { GRID } from "@/lib/grid";
import { openMeteo } from "@/lib/openMeteo";

// Prévision CAMS Europe autour d'un lieu : les 4 × 4 points de 0,1° (environ 10 km) entre lesquels la carte interpole.
// Le navigateur refait le même calcul que la carte à l'adresse exacte, qu'il n'a donc pas à transmettre.
// Ils sortent de la grille fine de la carte ; si elle manque, ou hors de France, l'API d'Open-Meteo donne les mêmes points.
export const maxDuration = 90; // jusqu'à 70 s d'attente si le quota de la minute est dépassé
const CACHE = { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=7200" };

async function depuisLaGrille(lats: number[], lons: number[]): Promise<AirLieu | null> {
  const grilles = await Promise.all(AIR_FIN.map((k) => lireAirFin(k)));
  const [g] = grilles;
  // une grille d'avant-hier ne dit plus rien d'aujourd'hui
  if (!g || !(Date.parse(`${g.heures.at(-1)}Z`) > Date.now() + 12 * 3_600_000)) return null;
  const values: AirLieu["values"] = {};
  for (const [i, k] of AIR_FIN.entries()) {
    const d = grilles[i];
    const cadres = d && d.maj === g.maj ? decouperLieu(d, lats, lons) : null;
    if (!cadres) return null;
    values[k] = cadres.map((f) => f && f.map((v) => Math.round(v * 1000) / 1000));
  }
  return { source: "Copernicus CAMS Europe via Open-Meteo (CC BY 4.0)", times: g.heures, lats, lons, values };
}

async function depuisOpenMeteo(lats: number[], lons: number[]): Promise<AirLieu> {
  const pts = lats.flatMap((lat) => lons.map((lon) => [lat, lon]));
  const params = new URLSearchParams({
    latitude: pts.map((p) => p[0]).join(","),
    longitude: pts.map((p) => p[1]).join(","),
    hourly: AIR_FIN.join(","),
    domains: "cams_europe",
    timezone: "Europe/Paris",
    past_days: "1",
    forecast_days: "3",
  });
  const rep = await openMeteo<{ hourly: { time: string[] } & Record<string, (number | null)[]> }[]>(
    `https://air-quality-api.open-meteo.com/v1/air-quality?${params}`,
  );
  const times = rep[0].hourly.time;
  const cadre = (k: string, t: number) => {
    const f = rep.map((r) => r.hourly[k]?.[t] ?? null);
    return f.includes(null) ? null : (f as number[]);
  };
  return {
    source: "Copernicus CAMS Europe via Open-Meteo (CC BY 4.0)", times, lats, lons,
    values: Object.fromEntries(AIR_FIN.map((k) => [k, times.map((_, t) => cadre(k, t))])),
  };
}

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const [lat, lon] = ["lat", "lon"].map((k) => (q.get(k) ? Number(q.get(k)) : NaN));
  if (!(lat >= GRID.latMin && lat <= GRID.latMax && lon >= GRID.lonMin && lon <= GRID.lonMax))
    return Response.json({ error: "hors du modèle européen" }, { status: 400 });
  const { lats, lons } = autourDuLieu(lat, lon);
  try {
    return Response.json((await depuisLaGrille(lats, lons)) ?? (await depuisOpenMeteo(lats, lons)), { headers: CACHE });
  } catch (e) {
    return Response.json({ error: String(e) }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
