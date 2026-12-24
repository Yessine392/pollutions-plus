import { AIR_FIN } from "@/lib/airFin";
import { lireAirFin } from "@/lib/airFinServeur";

// Grille de l'air tous les 10 km, écrite trois fois par jour sur la branche « air-fin » du dépôt par
// .github/workflows/data-air-fin.yml. Absente : 404, et la carte garde la grille large de /api/air.
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams.get("p") ?? "";
  if (!(AIR_FIN as readonly string[]).includes(p)) return Response.json({ error: "polluant inconnu" }, { status: 400 });
  const d = await lireAirFin(p);
  if (!d?.heures?.length) return Response.json({ error: "grille fine absente" }, { status: 404, headers: { "Cache-Control": "public, s-maxage=600" } });
  return Response.json(d, { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=7200" } });
}
