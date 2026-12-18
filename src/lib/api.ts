// Aides communes aux routes de l'API publique /api/v1 : réponses JSON ouvertes à tous les sites (CORS),
// mises en cache par le CDN, et toujours accompagnées des sources et licences des données renvoyées.
import { credits, type SourceId } from "@/lib/sources";

export const API_VERSION = "1.0.0";
export const API_BASE = "/api/v1";

export const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, OPTIONS",
  "access-control-allow-headers": "content-type",
  "access-control-max-age": "86400",
};

// Les données changent au plus une fois par jour : une heure de cache, une journée de grâce
const CACHE = "public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400";

export function preflight() {
  return new Response(null, { status: 204, headers: CORS });
}

/** Réponse JSON avec ses sources et licences ; `pretty` (?pretty=1) indente le résultat. */
export function apiJson(data: Record<string, unknown>, sources: SourceId[], opts: { status?: number; pretty?: boolean } = {}) {
  const body = {
    ...data,
    _meta: {
      api: `Pollutions+ API ${API_VERSION}`,
      documentation: "https://pollutions-plus.vercel.app/api",
      ...credits(sources),
    },
  };
  return new Response(JSON.stringify(body, null, opts.pretty ? 2 : undefined), {
    status: opts.status ?? 200,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": CACHE, ...CORS },
  });
}

export function apiError(status: number, message: string, aide?: string) {
  return new Response(JSON.stringify({ erreur: message, ...(aide ? { aide } : {}), documentation: "https://pollutions-plus.vercel.app/api" }), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=300", ...CORS },
  });
}

export const isInsee = (c: string) => /^(\d{5}|2[AB]\d{3})$/.test(c);

/** Minuscules sans accents ni ponctuation, pour la recherche de communes. */
export function fold(s: string) {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
