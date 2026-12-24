import { cacheLife } from "next/cache";
import { AIR_FIN, type AirFinBrut } from "@/lib/airFin";

// Grille de l'air tous les 20 km, écrite trois fois par jour sur la branche « air-fin » du dépôt par
// .github/workflows/data-air-fin.yml. Absente : 404, et la carte garde la grille large de /api/air.
const BASE = process.env.AIR_FIN_BASE ?? "https://raw.githubusercontent.com/yessine392/pollutions-plus/air-fin/";

async function lire(p: string): Promise<AirFinBrut | null> {
  "use cache";
  cacheLife("hours");
  try {
    const res = await fetch(`${BASE}${p}.json`, { cache: "no-store" });
    return res.ok ? ((await res.json()) as AirFinBrut) : null;
  } catch {
    return null;
  }
}

export async function GET(req: Request) {
  const p = new URL(req.url).searchParams.get("p") ?? "";
  if (!(AIR_FIN as readonly string[]).includes(p)) return Response.json({ error: "polluant inconnu" }, { status: 400 });
  const d = await lire(p);
  if (!d?.heures?.length) return Response.json({ error: "grille fine absente" }, { status: 404, headers: { "Cache-Control": "public, s-maxage=600" } });
  return Response.json(d, { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=7200" } });
}
