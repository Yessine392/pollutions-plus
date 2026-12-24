import { envoyerEssai, pushActif, validAbonnement } from "@/lib/push";
import { corps, noStore } from "@/lib/push-requete";

// « Envoyer un essai » de la page Mes lieux : une notification vers l'appareil qui la demande.
const STATUT = { ok: 200, attendre: 429, inconnu: 404, echec: 502 } as const;

export async function POST(req: Request) {
  if (!pushActif()) return Response.json({ error: "Notifications push non configurées" }, { status: 503, headers: noStore });
  const b = await corps(req);
  if (!b || !validAbonnement(b.abonnement)) return Response.json({ error: "Abonnement invalide" }, { status: 400, headers: noStore });
  try {
    const etat = await envoyerEssai(b.abonnement);
    return Response.json({ etat }, { status: STATUT[etat], headers: noStore });
  } catch (e) {
    console.error("push essai", e);
    return Response.json({ error: "Base indisponible" }, { status: 502, headers: noStore });
  }
}
