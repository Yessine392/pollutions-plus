import type { NextRequest } from "next/server";
import { CORS, isInsee } from "@/lib/api";
import { communeSise } from "@/lib/server-data";

// Contrôle sanitaire complet d'une commune, pour la fiche lieu de la carte (quelques centaines d'octets
// au lieu des 3 Mo de sise.json) : conformité sur 12 mois, paramètres en dépassement, TFA.
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/sise/[insee]">) {
  const insee = (await ctx.params).insee.toUpperCase();
  const s = isInsee(insee) ? await communeSise(insee) : null;
  return new Response(JSON.stringify(s), {
    status: s ? 200 : 404,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400", ...CORS },
  });
}
