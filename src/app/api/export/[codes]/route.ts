import type { NextRequest } from "next/server";
import { tropVite } from "@/lib/debit";
import { CONTEXTE_KEYS, DOMAIN_KEYS, DOMAINS, indiceCommune } from "@/lib/indice";
import { WATER, type WaterKey } from "@/lib/pollutants";
import { communeSummary } from "@/lib/server-data";

// Export des données d'une ou plusieurs communes : /api/export/69123,75056?format=csv|json
async function rows(codes: string[]) {
  const out = [];
  for (const code of codes.slice(0, 10)) {
    const [s, x] = await Promise.all([communeSummary(code), indiceCommune(code)]);
    if (!s) continue;
    out.push({ s, x });
  }
  return out;
}

const cell = (v: unknown) => {
  const t = v == null ? "" : String(v);
  return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

export async function GET(req: NextRequest, ctx: RouteContext<"/api/export/[codes]">) {
  const stop = tropVite(req);
  if (stop) return stop;
  const { codes } = await ctx.params;
  const list = decodeURIComponent(codes)
    .split(",")
    .map((c) => c.trim())
    .filter((c) => /^[0-9AB]{5}$/.test(c));
  const data = await rows(list);
  if (!data.length) return new Response("Commune introuvable", { status: 404 });
  const name = data.length === 1 ? `pollutions-plus-${data[0].s.code}` : "pollutions-plus-comparaison";
  const source =
    "Pollutions+ (pollutions-plus.vercel.app) d'après Hub'Eau, IREP et Géorisques (Licence Ouverte 2.0), Copernicus Sentinel-5P ; data centers © les contributeurs d'OpenStreetMap (ODbL). Conditions : pollutions-plus.vercel.app/licences";

  if (req.nextUrl.searchParams.get("format") === "json") {
    const body = {
      source,
      genere: new Date().toISOString(),
      communes: data.map(({ s, x }) => ({
        ...s,
        indice: x
          ? { version: x.version, score: x.score, note: x.grade, complet: x.complet, domaines_manquants: x.manquants, eau_non_analyses: x.nonAnalyses, plus_expose_que: x.rang, notes: x.notes, contexte: x.contexte }
          : null,
      })),
    };
    return new Response(JSON.stringify(body, null, 2), {
      headers: { "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="${name}.json"` },
    });
  }

  // CSV « long » : une ligne par mesure, lisible dans un tableur (séparateur point-virgule, BOM pour Excel)
  const lines: string[][] = [["code_insee", "commune", "theme", "indicateur", "valeur", "unite", "detail"]];
  for (const { s, x } of data) {
    const add = (theme: string, ind: string, v: unknown, unit = "", detail = "") => lines.push([s.code, s.nom, theme, ind, String(v ?? ""), unit, detail]);
    if (x) {
      add("indice", "score", x.score, "/100", `note ${x.grade}${x.complet ? "" : `, provisoire (${[...x.manquants, ...x.nonAnalyses].join(", ")} non mesuré)`} · méthode v${x.version}`);
      add("indice", "plus_expose_que", Math.round(x.rang * 100), "% des communes");
      for (const k of DOMAIN_KEYS) add("indice", `note_${k}`, x.notes[k]?.grade ?? "", "", `${DOMAINS[k].label} : ${x.notes[k]?.detail ?? "pas de mesure"}`);
      for (const k of CONTEXTE_KEYS) if (x.contexte[k]) add("contexte", k, x.contexte[k]!.statut, "", x.contexte[k]!.detail);
    }
    for (const k of Object.keys(WATER) as WaterKey[]) {
      const e = s.eau[k];
      if (!e) continue;
      add("eau du robinet", `${k}_max_12_mois`, e.max, WATER[k].unit, `${e.n} analyses, limite ${WATER[k].limit}`);
      add("eau du robinet", `${k}_derniere`, e.last, WATER[k].unit, e.date);
    }
    if (s.sise) {
      add("eau du robinet", "prelevements_12_mois", s.sise.n, "", `du ${s.sise.period.from} au ${s.sise.period.to}, base SISE-Eaux`);
      add("eau du robinet", "non_conformites_bacteries", s.sise.ncBact);
      add("eau du robinet", "non_conformites_chimie", s.sise.ncPc, "", s.sise.paramsNc.map(([l, n]) => `${l} (${n})`).join(", "));
      add("eau du robinet", "prelevements_sous_derogation", s.sise.derog);
    }
    if (s.riviere) {
      for (const k of ["no3", "gly", "ampa"] as const)
        add("riviere", `${k}_max_24_mois`, s.riviere[k], k === "no3" ? "mg/L" : "µg/L", `${s.riviere.nom}, ${s.riviere.d.toFixed(1)} km`);
    }
    for (const i of s.industrie) add("industrie", "site_10_km", i.nom, "", `${i.activite} · ${i.d.toFixed(1)} km · CO2 ${i.co2} kg/an`);
    for (const so of s.sols) add("sols", "site_pollue_3_km", so.nom, "", `${so.statut} · ${so.d.toFixed(1)} km · ${so.polluants.join(", ")}`);
    add("data centers", "nombre_10_km", s.datacenters);
  }
  lines.push([], ["source", source]);
  const csv = "\ufeff" + lines.map((l) => l.map(cell).join(";")).join("\r\n");
  return new Response(csv, {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}.csv"` },
  });
}
