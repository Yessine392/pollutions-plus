import { connection } from "next/server";
import { clePublique, enregistrer, pushActif, supprimer, validAbonnement } from "@/lib/push";
import { corps, noStore } from "@/lib/push-requete";

// Abonnements aux vraies notifications (Web Push).
// GET : le service est-il actif, et sa clé publique. POST : s'abonner ou mettre à jour ses lieux. DELETE : se désabonner.

// Garde-fou simple par instance : au plus 120 abonnements enregistrés par minute
let fenetre = 0;
let n = 0;

export async function GET() {
  await connection();
  if (!pushActif()) return Response.json({ actif: false, cle: null }, { headers: noStore });
  try {
    return Response.json({ actif: true, cle: await clePublique() }, { headers: noStore });
  } catch (e) {
    console.error("push GET", e);
    return Response.json({ error: "Base indisponible" }, { status: 502, headers: noStore });
  }
}

export async function POST(req: Request) {
  if (!pushActif()) return Response.json({ error: "Notifications push non configurées" }, { status: 503, headers: noStore });
  const b = await corps(req);
  if (!b || !validAbonnement(b.abonnement)) return Response.json({ error: "Abonnement invalide" }, { status: 400, headers: noStore });
  const m = Math.floor(Date.now() / 60_000);
  if (m !== fenetre) [fenetre, n] = [m, 0];
  if (++n > 120) return Response.json({ error: "Trop de demandes" }, { status: 429, headers: noStore });
  try {
    const { codes } = await enregistrer(b.abonnement, b.codes, b.types, b.vues);
    return Response.json({ ok: true, codes }, { headers: noStore });
  } catch (e) {
    console.error("push POST", e);
    return Response.json({ error: "Base indisponible" }, { status: 502, headers: noStore });
  }
}

export async function DELETE(req: Request) {
  if (!pushActif()) return Response.json({ ok: true }, { headers: noStore });
  const b = await corps(req);
  if (!b || typeof b.endpoint !== "string") return Response.json({ error: "endpoint manquant" }, { status: 400, headers: noStore });
  try {
    await supprimer(b.endpoint);
    return Response.json({ ok: true }, { headers: noStore });
  } catch (e) {
    console.error("push DELETE", e);
    return Response.json({ error: "Base indisponible" }, { status: 502, headers: noStore });
  }
}
