import { connection } from "next/server";
import { SITE } from "@/components/Seo";
import { parseCodes, parseTypes, rss } from "@/lib/alertes-core";
import { etatLieux } from "@/lib/alertes";

// Flux RSS d'alertes : /rss/75056 pour une commune, /rss/75056,69123 pour plusieurs, ?t=eau,air,pollens pour choisir.
export async function GET(req: Request, ctx: RouteContext<"/rss/[codes]">) {
  await connection();
  const { codes: raw } = await ctx.params;
  const codes = parseCodes(raw.replace(/\.xml$/, ""));
  if (!codes.length) return new Response("Commune introuvable", { status: 404 });
  const url = new URL(req.url);
  const types = parseTypes(url.searchParams.get("t"));
  const { lieux } = await etatLieux(codes, types);
  if (!lieux.length) return new Response("Commune introuvable", { status: 404 });
  const noms = lieux.map((l) => l.nom);
  const titre = `Pollutions+ · Alertes ${noms.length <= 3 ? noms.join(", ") : `${noms.slice(0, 2).join(", ")} et ${noms.length - 2} autres`}`;
  const lien = lieux.length === 1 ? `/commune/${lieux[0].code}` : `/mes-lieux`;
  const body = rss({
    site: SITE,
    titre,
    self: url.pathname + url.search,
    lien,
    alertes: lieux.flatMap((l) => l.alertes),
    now: new Date(),
  });
  return new Response(body, {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=1800",
    },
  });
}
