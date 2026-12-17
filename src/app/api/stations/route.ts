import { connection } from "next/server";

// Dernières mesures horaires des stations officielles (LCSQA, flux E2 « temps réel »).
// Réponse : { updated, values: { [codeSite]: { [polluant]: [valeur µg/m³, "AAAA-MM-JJTHH:00"] } } }
const BASE =
  "https://files.data.gouv.fr/ineris/lcsqa/concentrations-de-polluants-atmospheriques-reglementes/temps-reel/";
const KEYS: Record<string, string> = {
  NO2: "nitrogen_dioxide",
  PM10: "pm10",
  "PM2.5": "pm2_5",
  "PM2,5": "pm2_5",
  O3: "ozone",
};

function parisDate(offsetDays: number) {
  const d = new Date(Date.now() - offsetDays * 864e5);
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(d); // AAAA-MM-JJ
}

async function load(day: string) {
  const res = await fetch(`${BASE}${day.slice(0, 4)}/FR_E2_${day}.csv`);
  if (!res.ok) return "";
  return res.text();
}

export async function GET() {
  await connection();
  try {
    const texts = await Promise.all([load(parisDate(1)), load(parisDate(0))]);
    const values: Record<string, Record<string, [number, string]>> = {};
    let latest = "";
    for (const text of texts) {
      const lines = text.split("\n");
      const head = (lines[0] ?? "").split(";").map((h) => h.replace(/"/g, "").trim());
      const iStart = head.indexOf("Date de début");
      const iSite = head.indexOf("code site");
      const iPol = head.indexOf("Polluant");
      const iVal = head.indexOf("valeur");
      const iValid = head.indexOf("validité");
      for (let k = 1; k < lines.length; k++) {
        const c = lines[k].split(";");
        if (c.length < head.length - 2) continue;
        const key = KEYS[c[iPol]?.replace(/"/g, "")];
        if (!key) continue;
        const raw = c[iVal]?.replace(/"/g, "");
        if (!raw || c[iValid]?.replace(/"/g, "") === "-1") continue;
        const v = parseFloat(raw.replace(",", "."));
        if (!Number.isFinite(v) || v < 0) continue;
        // "2026/12/16 00:00:00" → "2026-12-16T00:00"
        const t = c[iStart].replace(/"/g, "").slice(0, 16).replace(/\//g, "-").replace(" ", "T");
        const site = c[iSite].replace(/"/g, "");
        const s = (values[site] ??= {});
        if (!s[key] || t >= s[key][1]) s[key] = [Math.round(v * 10) / 10, t];
        if (t > latest) latest = t;
      }
    }
    return Response.json(
      { source: "LCSQA / AASQA, mesures horaires temps réel non validées (Licence Ouverte 2.0)", updated: latest, values },
      { headers: { "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=1800" } },
    );
  } catch (e) {
    return Response.json({ error: String(e) }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
