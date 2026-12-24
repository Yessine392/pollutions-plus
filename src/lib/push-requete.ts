// Lecture des requêtes de /api/push : seulement depuis les pages du site, 32 Ko au plus.
export const noStore = { "Cache-Control": "no-store" };

export async function corps(req: Request): Promise<Record<string, unknown> | null> {
  const origine = req.headers.get("sec-fetch-site");
  if (origine && origine !== "same-origin") return null;
  if (Number(req.headers.get("content-length") ?? 0) > 32_000) return null;
  try {
    const j = await req.json();
    return j && typeof j === "object" ? j : null;
  } catch {
    return null;
  }
}
