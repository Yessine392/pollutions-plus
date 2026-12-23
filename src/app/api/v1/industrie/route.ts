import type { NextRequest } from "next/server";
import { tropVite } from "@/lib/debit";
import { apiError, apiJson, preflight } from "@/lib/api";
import { depOf, loadData } from "@/lib/indice";

const KEYS = ["co2", "nox", "so2", "pm10", "nh3", "cov", "metaux", "pfas"] as const;

// Département d'un point : celui de la commune la plus proche (centres des communes, grille de 0,1°)
let grid: Promise<Map<string, [number, number, string][]>> | null = null;
function communeGrid() {
  grid ??= loadData("eau").then((eau) => {
    const g = new Map<string, [number, number, string][]>();
    for (const r of eau?.rows ?? []) {
      const k = `${Math.floor((r[2] as number) * 10)}:${Math.floor((r[3] as number) * 10)}`;
      if (!g.has(k)) g.set(k, []);
      g.get(k)!.push([r[2] as number, r[3] as number, r[0] as string]);
    }
    return g;
  });
  return grid;
}
async function byDep<T extends { lon: number; lat: number }>(sites: T[], dep: string): Promise<T[]> {
  const g = await communeGrid();
  return sites.filter((s) => {
    const x0 = Math.floor(s.lon * 10);
    const y0 = Math.floor(s.lat * 10);
    let best = Infinity;
    let code = "";
    for (let dx = -2; dx <= 2; dx++)
      for (let dy = -2; dy <= 2; dy++)
        for (const [x, y, c] of g.get(`${x0 + dx}:${y0 + dy}`) ?? []) {
          const d = (x - s.lon) ** 2 * Math.cos((s.lat * Math.PI) / 180) ** 2 + (y - s.lat) ** 2;
          if (d < best) [best, code] = [d, c];
        }
    return code !== "" && depOf(code) === dep;
  });
}

// Sites industriels déclarant des rejets : /api/v1/industrie?dep=13 · ?format=geojson · ?polluant=pfas
export async function GET(req: NextRequest) {
  const stop = tropVite(req);
  if (stop) return stop;
  const d = await loadData<{ columns: string[]; rows: unknown[][]; annee?: number; updated?: string; ecartes?: Record<string, [string, number, number | null][]> }>("industrie");
  if (!d) return apiError(503, "Données industrielles indisponibles pour le moment.");
  const sp = req.nextUrl.searchParams;
  const dep = (sp.get("dep") ?? "").toUpperCase();
  const pol = sp.get("polluant");
  if (pol && !(KEYS as readonly string[]).includes(pol)) return apiError(400, `polluant attendu parmi : ${KEYS.join(", ")}.`);
  const c = d.columns;
  const at = (r: unknown[], k: string) => r[c.indexOf(k)];
  const sites = d.rows
    .filter((r) => !pol || ((at(r, pol) as number) ?? 0) > 0)
    .map((r) => ({
      id: at(r, "id") as string,
      nom: at(r, "nom") as string,
      commune: at(r, "commune") as string,
      activite: at(r, "activite") as string,
      lon: at(r, "lon") as number,
      lat: at(r, "lat") as number,
      rejets_kg_an: Object.fromEntries(KEYS.map((k) => [k, (at(r, k) as number) ?? 0])),
      principaux_rejets: ((at(r, "top") as [string, string, number][]) ?? []).map(([milieu, polluant, kg]) => ({ milieu, polluant, kg_an: kg })),
      // déclarations manifestement fausses, retirées des valeurs ci-dessus
      declarations_ecartees: (d.ecartes?.[at(r, "id") as string] ?? []).map(([polluant, kg, mediane]) => ({ polluant, kg_an_declares: kg, mediane_autres_annees: mediane })),
      fiche_georisques: `https://www.georisques.gouv.fr/risques/installations/donnees/details/${at(r, "id")}`,
    }));
  const list = dep ? await byDep(sites, dep) : sites;
  if (sp.get("format") === "geojson") {
    return apiJson(
      {
        type: "FeatureCollection",
        features: list.map(({ lon, lat, ...p }) => ({ type: "Feature", geometry: { type: "Point", coordinates: [lon, lat] }, properties: p })),
      },
      ["industrie"],
      { pretty: sp.has("pretty") },
    );
  }
  return apiJson({ annee: d.annee ?? null, mis_a_jour: d.updated ?? null, total: list.length, sites: list }, ["industrie"], { pretty: sp.has("pretty") });
}

export const OPTIONS = preflight;
