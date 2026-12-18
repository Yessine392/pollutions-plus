import { connection } from "next/server";
import { lireWindy } from "@/lib/vueSite";

// Webcams autour d'un point (API Windy Webcams v3, ~60 000 caméras publiques). La clé gratuite se crée sur
// https://api.windy.com/keys et se range dans la variable d'environnement WINDY_WEBCAMS_KEY (Vercel).
// Sans clé, la réponse dit { cle: false } et la vue propose la carte des webcams de Windy.
// Les adresses d'images expirent au bout de 10 minutes : cache CDN de 5 minutes seulement.
// Conditions : chaque image renvoie vers sa page Windy, et la mention « Webcams provided by windy.com » est affichée.

export async function GET(req: Request) {
  await connection();
  const u = new URL(req.url);
  const lat = Number(u.searchParams.get("lat"));
  const lon = Number(u.searchParams.get("lon"));
  const r = Math.min(50, Math.max(1, Number(u.searchParams.get("r")) || 15));
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180)
    return Response.json({ cle: false, webcams: [], erreur: "lat et lon attendus" }, { status: 400 });
  const key = process.env.WINDY_WEBCAMS_KEY;
  if (!key) return Response.json({ cle: false, webcams: [] }, { headers: { "Cache-Control": "public, s-maxage=3600" } });
  const q = new URLSearchParams({
    nearby: `${lat.toFixed(4)},${lon.toFixed(4)},${r}`,
    include: "images,location,urls,player",
    limit: "12",
  });
  try {
    const res = await fetch(`https://api.windy.com/webcams/api/v3/webcams?${q}`, { headers: { "x-windy-api-key": key } });
    if (!res.ok) throw new Error(`Windy ${res.status}`);
    const webcams = lireWindy(await res.json());
    return Response.json({ cle: true, webcams }, { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=60" } });
  } catch (e) {
    return Response.json({ cle: true, webcams: [], erreur: String(e) }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
