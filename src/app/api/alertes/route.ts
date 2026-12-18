import type { NextRequest } from "next/server";
import { connection } from "next/server";
import { parseCodes, parseTypes } from "@/lib/alertes-core";
import { etatLieux } from "@/lib/alertes";

// État et alertes de quelques communes : /api/alertes?c=75056,69123&t=eau,air,pollens
// Sert la page « Mes lieux », la vérification en arrière-plan du service worker et les notifications.
export async function GET(req: NextRequest) {
  await connection();
  const codes = parseCodes(req.nextUrl.searchParams.get("c"));
  if (!codes.length) return Response.json({ error: "Paramètre c : un ou plusieurs codes INSEE séparés par des virgules" }, { status: 400 });
  const types = parseTypes(req.nextUrl.searchParams.get("t"));
  const { lieux, airOk } = await etatLieux(codes, types);
  return Response.json(
    {
      source: "Hub'Eau (contrôle sanitaire des ARS, Licence Ouverte 2.0) ; prévision Copernicus CAMS Europe via Open-Meteo (CC BY 4.0)",
      genere: new Date().toISOString(),
      airOk,
      lieux,
    },
    { headers: { "Cache-Control": `public, s-maxage=${airOk ? 1800 : 120}, stale-while-revalidate=1800` } },
  );
}
