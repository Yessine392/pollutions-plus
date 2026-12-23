import { BRUIT_SERVICE } from "@/lib/territoire";

// Légende des cartes de bruit de l'Agence européenne pour l'environnement : les cinq bandes de couleur
// telles que le serveur les dessine (vignettes PNG), pour que la légende du site corresponde toujours
// à l'image. Mise en cache une journée.
export async function GET() {
  try {
    const res = await fetch(`https://noise.discomap.eea.europa.eu/arcgis/rest/services/noiseStoryMap/${BRUIT_SERVICE.bruit}/ImageServer/legend?f=json`);
    if (!res.ok) throw new Error(`AEE ${res.status}`);
    const j = (await res.json()) as { layers?: { legend?: { label?: string; imageData?: string; contentType?: string }[] }[] };
    const items = (j.layers?.[0]?.legend ?? [])
      .filter((l) => l.imageData)
      .map((l) => ({ label: String(l.label ?? "").replace(/\s*-\s*/, " à ").replace(">", "plus de"), src: `data:${l.contentType ?? "image/png"};base64,${l.imageData}` }));
    return Response.json(items, { headers: { "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800" } });
  } catch (e) {
    return Response.json({ error: String(e) }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
