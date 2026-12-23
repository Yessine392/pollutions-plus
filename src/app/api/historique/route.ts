import type { NextRequest } from "next/server";
import { tropVite } from "@/lib/debit";
import { gridIndex, histCams, histIndex, histStation, histStations, histZone } from "@/lib/historique";

// Archive jour par jour (branche `historique`).
//   /api/historique                       inventaire
//   /api/historique?stations=1            liste des stations archivées
//   /api/historique?zone=FR | ?zone=69    médiane journalière des stations
//   /api/historique?station=FR04143      une station
//   /api/historique?lat=45.7&lon=4.8      air modélisé (CAMS) au point de grille le plus proche
const headers = { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400", "Access-Control-Allow-Origin": "*" };
const miss = (msg: string, status = 404) => Response.json({ error: msg }, { status, headers: { "Cache-Control": "public, s-maxage=300" } });

export async function GET(req: NextRequest) {
  const stop = tropVite(req);
  if (stop) return stop;
  const sp = req.nextUrl.searchParams;
  const station = sp.get("station");
  const zone = sp.get("zone");
  const lat = sp.get("lat");
  const lon = sp.get("lon");
  if (station) {
    const s = await histStation(station.toUpperCase());
    return s ? Response.json(s, { headers }) : miss("Station inconnue ou pas encore archivée");
  }
  if (zone) {
    const z = await histZone(zone.toUpperCase());
    return z ? Response.json(z, { headers }) : miss("Zone inconnue ou pas encore archivée");
  }
  if (lat != null && lon != null) {
    const idx = gridIndex(Number(lat), Number(lon));
    if (idx == null) return miss("Point hors de la grille (France métropolitaine)", 400);
    const c = await histCams(idx);
    return Object.keys(c).length > 2 ? Response.json({ source: "Copernicus CAMS Europe via Open-Meteo (CC BY 4.0)", ...c }, { headers }) : miss("Pas encore archivé");
  }
  if (sp.get("stations")) {
    const l = await histStations();
    return l ? Response.json(l, { headers }) : miss("Pas encore archivé");
  }
  const i = await histIndex();
  return i ? Response.json(i, { headers }) : miss("Archive en cours de constitution");
}
