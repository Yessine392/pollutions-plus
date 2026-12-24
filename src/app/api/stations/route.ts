import { connection } from "next/server";
import { lireE2 } from "@/lib/mesures";

// Dernières mesures horaires des stations officielles (LCSQA, flux E2 « temps réel »).
// Réponse : { updated, values: { [codeSite]: { [polluant]: [valeur µg/m³, début de l'heure (locale), moyenne comparable au guide OMS] } } }
const BASE =
  "https://files.data.gouv.fr/ineris/lcsqa/concentrations-de-polluants-atmospheriques-reglementes/temps-reel/";

async function load(offsetDays: number) {
  // un fichier par jour, en temps universel (heure locale outre-mer)
  const day = new Date(Date.now() + offsetDays * 864e5).toISOString().slice(0, 10);
  const res = await fetch(`${BASE}${day.slice(0, 4)}/FR_E2_${day}.csv`);
  if (!res.ok) return "";
  return res.text();
}

export async function GET() {
  await connection();
  try {
    // demain : à La Réunion et à Mayotte, le jour change avant minuit en temps universel
    const mesures = lireE2(await Promise.all([load(-1), load(0), load(1).catch(() => "")]));
    return Response.json(
      { source: "LCSQA / AASQA, mesures horaires temps réel non validées (Licence Ouverte 2.0)", ...mesures },
      { headers: { "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=1800" } },
    );
  } catch (e) {
    return Response.json({ error: String(e) }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
