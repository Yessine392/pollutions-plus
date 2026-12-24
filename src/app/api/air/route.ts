import { connection } from "next/server";
import { LATS, LONS, type AirGrid } from "@/lib/grid";
import { openMeteo } from "@/lib/openMeteo";
import { VILLES } from "@/lib/villes";
import { ZONES_AIR, type ZoneAir, grilleZone } from "@/lib/outremer";

// Prévisions CAMS Europe (Copernicus, ~10 km) via l'API ouverte Open-Meteo.
// Outre-mer (?zone=reunion…), hors du modèle européen : CAMS mondial (~45 km), sans pollens.
// La réponse est mise en cache 3 h par le CDN.
export const maxDuration = 180; // jusqu'à 70 s d'attente pour l'air, puis pour le vent, si le quota de la minute est dépassé

const VARS = [
  "pm2_5",
  "pm10",
  "nitrogen_dioxide",
  "ozone",
  // pollens : prévus par CAMS pendant la saison, à zéro le reste de l'année
  "alder_pollen",
  "birch_pollen",
  "grass_pollen",
  "olive_pollen",
  "mugwort_pollen",
  "ragweed_pollen",
] as const;
const VARS_MONDE = VARS.filter((v) => !v.endsWith("_pollen"));
const CHUNK = 120; // 486 points de grille et 30 villes, sous la limite de 600 appels/min d'Open-Meteo

type OMResponse = { hourly: { time: string[] } & Record<string, (number | null)[]> };

async function fetchChunk(points: [number, number][], monde: boolean): Promise<OMResponse[]> {
  const params = new URLSearchParams({
    latitude: points.map((p) => p[0]).join(","),
    longitude: points.map((p) => p[1]).join(","),
    hourly: (monde ? VARS_MONDE : VARS).join(","),
    domains: monde ? "cams_global" : "cams_europe",
    timezone: "Europe/Paris",
    past_days: "1",
    forecast_days: "3",
  });
  const json = await openMeteo<OMResponse | OMResponse[]>(`https://air-quality-api.open-meteo.com/v1/air-quality?${params}`);
  return Array.isArray(json) ? json : [json];
}

// Vent à 10 m (modèle météo Open-Meteo), un point de grille sur deux en métropole : il sert à animer les particules
const W_LATS = LATS.filter((_, i) => i % 2 === 0);
const W_LONS = LONS.filter((_, i) => i % 2 === 0);

async function fetchWind(times: string[], lats: number[], lons: number[]): Promise<AirGrid["wind"]> {
  const pts: [number, number][] = [];
  for (const lat of lats) for (const lon of lons) pts.push([lat, lon]);
  const params = new URLSearchParams({
    latitude: pts.map((p) => p[0]).join(","),
    longitude: pts.map((p) => p[1]).join(","),
    hourly: "wind_speed_10m,wind_direction_10m",
    wind_speed_unit: "ms",
    timezone: "Europe/Paris",
    past_days: "1",
    forecast_days: "3",
  });
  const json = await openMeteo<OMResponse | OMResponse[]>(`https://api.open-meteo.com/v1/forecast?${params}`);
  const list: OMResponse[] = Array.isArray(json) ? json : [json];
  const idx = times.map((t) => list[0].hourly.time.indexOf(t));
  const comp = (sign: (d: number) => number) =>
    idx.map((ti) =>
      list.map((r) => {
        const sp = ti < 0 ? null : r.hourly.wind_speed_10m?.[ti];
        const dir = ti < 0 ? null : r.hourly.wind_direction_10m?.[ti];
        if (sp == null || dir == null) return 0;
        // la direction météo indique d'où vient le vent
        return Math.round(-sp * sign((dir * Math.PI) / 180) * 10) / 10;
      }),
    );
  return { lats, lons, u: comp(Math.sin), v: comp(Math.cos) };
}

export async function GET(req: Request) {
  await connection();
  const zone = new URL(req.url).searchParams.get("zone");
  if (zone && !Object.hasOwn(ZONES_AIR, zone)) return Response.json({ error: "zone inconnue" }, { status: 400 });
  const { lats, lons } = zone ? grilleZone(zone as ZoneAir) : { lats: LATS, lons: LONS };
  const points: [number, number][] = [];
  for (const lat of lats) for (const lon of lons) points.push([lat, lon]);

  try {
    const chunks: [number, number][][] = [];
    for (let i = 0; i < points.length; i += CHUNK) chunks.push(points.slice(i, i + CHUNK));
    const [results, villes] = await Promise.all([
      Promise.all(chunks.map((c) => fetchChunk(c, !!zone))).then((r) => r.flat()),
      // les grandes villes à leur emplacement exact : entre deux points de la grille, elles seraient lissées
      zone
        ? null
        : fetchChunk(VILLES.map(([, lat, lon]) => [lat, lon]), false).catch((e) => {
            console.error(e);
            return null;
          }),
    ]);
    // Dernières heures pas encore calculées par le modèle : on les retire, un zéro passerait pour de l'air pur
    const calculee = (t: number) => results.some((r) => r.hourly.nitrogen_dioxide?.[t] != null);
    let fin = results[0].hourly.time.length;
    while (fin > 0 && !calculee(fin - 1)) fin--;
    if (!fin) throw new Error("Open-Meteo : aucune heure calculée");
    const times = results[0].hourly.time.slice(0, fin);
    const wind = await fetchWind(times, zone ? lats : W_LATS, zone ? lons : W_LONS).catch((e) => {
      console.error(e);
      return undefined;
    });

    const values: AirGrid["values"] = {};
    const zeros: string[] = [];
    for (const v of zone ? VARS_MONDE : VARS) {
      const series = times.map((_, t) =>
        results.map((r) => {
          const x = r.hourly[v]?.[t];
          return x == null ? 0 : Math.round(x * 10) / 10;
        }),
      );
      // un pollen hors saison est nul partout : on ne l'envoie pas (jusqu'à 60 % de la réponse en hiver)
      if (series.every((f) => f.every((x) => x === 0))) zeros.push(v);
      else values[v] = series;
    }

    const body: AirGrid = {
      source: zone ? "Copernicus CAMS mondial via Open-Meteo (CC BY 4.0)" : "Copernicus CAMS Europe via Open-Meteo (CC BY 4.0)",
      generatedAt: new Date().toISOString(),
      times,
      lats,
      lons,
      values,
      wind,
      zeros,
      villes: villes
        ? Object.fromEntries(VARS.filter((v) => !zeros.includes(v)).map((v) => [v, villes.map((r) => times.map((_, t) => r.hourly[v]?.[t] ?? null))]))
        : undefined,
    };
    return Response.json(body, {
      // outre-mer, peu consulté : la dernière réponse sert encore 12 h pendant que la suivante se prépare
      headers: { "Cache-Control": `public, s-maxage=10800, stale-while-revalidate=${zone ? 43200 : 3600}` },
    });
  } catch (e) {
    return Response.json({ error: String(e) }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
