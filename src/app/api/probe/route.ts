import { connection } from "next/server";

// Sonde temporaire : inspecte le format des fichiers LCSQA (à supprimer)
export async function GET() {
  await connection();
  const d = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  const base = "https://files.data.gouv.fr/ineris/lcsqa/concentrations-de-polluants-atmospheriques-reglementes/temps-reel/";
  const out: Record<string, unknown> = {};
  try {
    const r = await fetch(`${base}${d.slice(0, 4)}/FR_E2_${d}.csv`);
    const t = await r.text();
    const lines = t.split("\n");
    out.csv = { status: r.status, n: lines.length, head: lines.slice(0, 6) };
  } catch (e) {
    out.csvErr = String(e);
  }
  try {
    const r = await fetch(
      "https://static.data.gouv.fr/resources/donnees-temps-reel-de-mesure-des-concentrations-de-polluants-atmospheriques-reglementes-1/20260825-130000/fr-2026-d-07082026-1.xml",
    );
    const t = await r.text();
    const i = t.indexOf("<aqd:AQD_SamplingPoint");
    out.xml = { status: r.status, len: t.length, sample: t.slice(i, i + 3000) };
    const j = t.indexOf("<aqd:AQD_Station");
    out.station = t.slice(j, j + 2500);
  } catch (e) {
    out.xmlErr = String(e);
  }
  return Response.json(out);
}
