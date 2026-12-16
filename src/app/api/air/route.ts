import { connection } from "next/server";
import { LATS, LONS, type AirGrid } from "@/lib/grid";

// Prévisions CAMS Europe (Copernicus, ~10 km) via l'API ouverte Open-Meteo.
// La réponse est mise en cache 3 h par le CDN.
const VARS = ["pm2_5", "pm10", "nitrogen_dioxide", "ozone"] as const;
const CHUNK = 120; // 468 points au total, sous la limite de 600 appels/min d'Open-Meteo

type OMResponse = { hourly: { time: string[] } & Record<string, (number | null)[]> };

async function fetchChunk(points: [number, number][]): Promise<OMResponse[]> {
  const params = new URLSearchParams({
    latitude: points.map((p) => p[0]).join(","),
    longitude: points.map((p) => p[1]).join(","),
    hourly: VARS.join(","),
    domains: "cams_europe",
    timezone: "Europe/Paris",
    past_days: "1",
    forecast_days: "3",
  });
  const res = await fetch(`https://air-quality-api.open-meteo.com/v1/air-quality?${params}`);
  if (!res.ok) throw new Error(`Open-Meteo ${res.status}: ${await res.text()}`);
  const json = await res.json();
  return Array.isArray(json) ? json : [json];
}

export async function GET() {
  await connection();
  const points: [number, number][] = [];
  for (const lat of LATS) for (const lon of LONS) points.push([lat, lon]);

  try {
    const chunks: [number, number][][] = [];
    for (let i = 0; i < points.length; i += CHUNK) chunks.push(points.slice(i, i + CHUNK));
    const results = (await Promise.all(chunks.map(fetchChunk))).flat();
    const times = results[0].hourly.time;

    const values: AirGrid["values"] = {};
    for (const v of VARS) {
      values[v] = times.map((_, t) =>
        results.map((r) => {
          const x = r.hourly[v]?.[t];
          return x == null ? 0 : Math.round(x * 10) / 10;
        }),
      );
    }

    const body: AirGrid = {
      source: "Copernicus CAMS Europe via Open-Meteo (CC BY 4.0)",
      generatedAt: new Date().toISOString(),
      times,
      lats: LATS,
      lons: LONS,
      values,
    };
    return Response.json(body, {
      headers: { "Cache-Control": "public, s-maxage=10800, stale-while-revalidate=3600" },
    });
  } catch (e) {
    return Response.json({ error: String(e) }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
