import type { NextRequest } from "next/server";
import { tropVite } from "@/lib/debit";
import { cacheLife } from "next/cache";
import { apiError, apiJson, fold, preflight } from "@/lib/api";
import { loadData, depOf } from "@/lib/indice";

type Row = { code: string; nom: string; cle: string; lon: number; lat: number };

async function index(): Promise<Row[]> {
  "use cache";
  cacheLife("days");
  const eau = await loadData("eau");
  if (!eau) return [];
  return eau.rows.map((r) => ({ code: r[0] as string, nom: r[1] as string, cle: fold(r[1] as string), lon: r[2] as number, lat: r[3] as number }));
}

// Recherche de communes : /api/v1/communes?q=saint-etienne · ?dep=42 · ?limit=20
export async function GET(req: NextRequest) {
  const stop = tropVite(req);
  if (stop) return stop;
  const sp = req.nextUrl.searchParams;
  const q = fold(sp.get("q") ?? "");
  const dep = (sp.get("dep") ?? "").toUpperCase();
  const limit = Math.min(Math.max(Number(sp.get("limit")) || 20, 1), dep ? 1000 : 100);
  if (!q && !dep) return apiError(400, "Paramètre q (nom de commune ou code INSEE) ou dep (code de département) attendu.", "/api/v1/communes?q=lyon");
  const all = await index();
  let hits: Row[];
  if (dep) hits = all.filter((c) => depOf(c.code) === dep && (!q || c.cle.includes(q)));
  else if (/^\d[\dab]\d{3}$/i.test(q.replace(/ /g, ""))) hits = all.filter((c) => c.code === q.toUpperCase());
  else {
    // les noms qui commencent par la recherche d'abord, puis ceux qui la contiennent, les plus courts en tête
    const starts = all.filter((c) => c.cle.startsWith(q));
    const inside = all.filter((c) => !c.cle.startsWith(q) && c.cle.includes(q));
    hits = [...starts.sort((a, b) => a.cle.length - b.cle.length), ...inside.sort((a, b) => a.cle.length - b.cle.length)];
  }
  const communes = hits.slice(0, limit).map(({ code, nom, lon, lat }) => ({
    code,
    nom,
    departement: depOf(code),
    lon,
    lat,
    fiche: `https://pollutions-plus.vercel.app/commune/${code}`,
    api: `https://pollutions-plus.vercel.app/api/v1/communes/${code}`,
  }));
  return apiJson({ total: hits.length, communes }, ["eau", "contours"], { pretty: sp.has("pretty") });
}

export const OPTIONS = preflight;
