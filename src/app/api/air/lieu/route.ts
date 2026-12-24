import type { NextRequest } from "next/server";
import { GRID } from "@/lib/grid";
import { openMeteo } from "@/lib/openMeteo";

// Prévision CAMS Europe à un endroit précis, dans sa propre maille de 0,1° (environ 10 km).
// La carte, elle, n'a qu'un point tous les 0,7° (environ 78 km) : entre deux points, elle lisse les villes et les vallées.
// Coordonnées arrondies à la maille : le cache est commun à tout le voisinage, et l'adresse exacte n'est pas transmise.
const VARS = ["pm2_5", "pm10", "nitrogen_dioxide", "ozone"] as const;

export const maxDuration = 90; // jusqu'à 70 s d'attente si le quota de la minute est dépassé

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const [lat, lon] = ["lat", "lon"].map((k) => (q.get(k) ? Math.round(Number(q.get(k)) * 10) / 10 : NaN));
  if (!(lat >= GRID.latMin && lat <= GRID.latMax && lon >= GRID.lonMin && lon <= GRID.lonMax))
    return Response.json({ error: "hors du modèle européen" }, { status: 400 });
  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    hourly: VARS.join(","),
    domains: "cams_europe",
    timezone: "Europe/Paris",
    past_days: "1",
    forecast_days: "3",
  });
  try {
    const { hourly } = await openMeteo<{ hourly: { time: string[] } & Record<string, (number | null)[]> }>(
      `https://air-quality-api.open-meteo.com/v1/air-quality?${params}`,
    );
    return Response.json(
      { source: "Copernicus CAMS Europe via Open-Meteo (CC BY 4.0)", times: hourly.time, values: Object.fromEntries(VARS.map((v) => [v, hourly[v]])) },
      { headers: { "Cache-Control": "public, s-maxage=10800, stale-while-revalidate=3600" } },
    );
  } catch (e) {
    return Response.json({ error: String(e) }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
