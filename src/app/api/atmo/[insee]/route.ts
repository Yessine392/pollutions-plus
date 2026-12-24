import type { NextRequest } from "next/server";
import { CORS, isInsee } from "@/lib/api";
import { ATMO_RESOURCE, type AtmoJour } from "@/lib/atmo";

// Indice ATMO officiel d'une commune (aujourd'hui et les jours suivants), publié chaque jour vers 14 h par
// les associations régionales de surveillance (AASQA) via Atmo France, lu dans l'API tabulaire de
// data.gouv.fr. Les régions qui publient par intercommunalité n'ont pas de ligne par commune : l'indice de
// l'intercommunalité vaut alors pour toutes ses communes (même règle que scripts/build_atmo.py).
const TABULAR = `https://tabular-api.data.gouv.fr/api/resources/${ATMO_RESOURCE}/data/`;

async function lignes(zone: string): Promise<Record<string, unknown>[]> {
  const q = new URLSearchParams({ code_zone__exact: zone, page_size: "10" });
  const res = await fetch(`${TABULAR}?${q}`, { headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`data.gouv ${res.status}`);
  return ((await res.json()) as { data?: Record<string, unknown>[] }).data ?? [];
}

async function lignesEpci(insee: string) {
  const res = await fetch(`https://geo.api.gouv.fr/communes/${insee}?fields=codeEpci`);
  const epci = res.ok ? ((await res.json()) as { codeEpci?: string }).codeEpci : undefined;
  return epci ? lignes(epci) : [];
}

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/atmo/[insee]">) {
  const insee = (await ctx.params).insee.toUpperCase();
  if (!isInsee(insee)) return Response.json(null, { status: 400, headers: CORS });
  try {
    const communales = await lignes(insee);
    const jours: AtmoJour[] = (communales.length ? communales : await lignesEpci(insee))
      .map((r) => ({
        date: String(r.date_ech ?? "").slice(0, 10),
        code: Number(r.code_qual ?? 0),
        libelle: String(r.lib_qual ?? ""),
        couleur: String(r.coul_qual ?? ""),
        sous: { no2: Number(r.code_no2 ?? 0), o3: Number(r.code_o3 ?? 0), pm10: Number(r.code_pm10 ?? 0), pm25: Number(r.code_pm25 ?? 0), so2: Number(r.code_so2 ?? 0) },
        source: String(r.source ?? ""),
      }))
      .filter((j) => j.date)
      .sort((a, b) => a.date.localeCompare(b.date));
    return Response.json(jours.length ? { commune: insee, jours } : null, {
      status: jours.length ? 200 : 404,
      headers: { "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=3600", ...CORS },
    });
  } catch (e) {
    return Response.json({ error: String(e) }, { status: 502, headers: { "Cache-Control": "no-store", ...CORS } });
  }
}
