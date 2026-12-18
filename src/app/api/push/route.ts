import { connection } from "next/server";
import { enregistrer, pushConfig, supprimer, validAbonnement } from "@/lib/push";

// Abonnements aux vraies notifications (Web Push).
// GET : le service est-il actif, et sa clé publique. POST : s'abonner ou mettre à jour ses lieux. DELETE : se désabonner.
const noStore = { "Cache-Control": "no-store" };

export async function GET() {
  await connection();
  const c = pushConfig();
  return Response.json({ actif: !!c, cle: c?.pub ?? null }, { headers: noStore });
}

async function body(req: Request): Promise<Record<string, unknown> | null> {
  if (Number(req.headers.get("content-length") ?? 0) > 32_000) return null;
  try {
    const j = await req.json();
    return j && typeof j === "object" ? j : null;
  } catch {
    return null;
  }
}

export async function POST(req: Request) {
  if (!pushConfig()) return Response.json({ error: "Notifications push non configurées" }, { status: 503, headers: noStore });
  const b = await body(req);
  if (!b || !validAbonnement(b.abonnement)) return Response.json({ error: "Abonnement invalide" }, { status: 400, headers: noStore });
  try {
    const { codes } = await enregistrer(b.abonnement, b.codes, b.types, b.vues);
    return Response.json({ ok: true, codes }, { headers: noStore });
  } catch (e) {
    console.error("push POST", e);
    return Response.json({ error: "Base indisponible" }, { status: 502, headers: noStore });
  }
}

export async function DELETE(req: Request) {
  if (!pushConfig()) return Response.json({ ok: true }, { headers: noStore });
  const b = await body(req);
  if (!b || typeof b.endpoint !== "string") return Response.json({ error: "endpoint manquant" }, { status: 400, headers: noStore });
  try {
    await supprimer(b.endpoint);
    return Response.json({ ok: true }, { headers: noStore });
  } catch (e) {
    console.error("push DELETE", e);
    return Response.json({ error: "Base indisponible" }, { status: 502, headers: noStore });
  }
}
