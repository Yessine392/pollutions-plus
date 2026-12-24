import { timingSafeEqual } from "node:crypto";
import { connection } from "next/server";
import { envoyerAlertes, pushActif } from "@/lib/push";

// Envoi des nouvelles alertes à tous les abonnés. Appelé par les tâches planifiées de Vercel (vercel.json) : l'offre
// gratuite en permet cent, à condition que chacune ne passe qu'une fois par jour, d'où cinq lignes pour cinq passages.
// Protégé par CRON_SECRET, que Vercel joint de lui-même à ses appels.
export const maxDuration = 300;

function autorise(req: Request) {
  const secret = process.env.CRON_SECRET;
  const got = req.headers.get("authorization") ?? "";
  if (!secret || secret.length < 16) return false;
  const a = Buffer.from(got);
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function run(req: Request) {
  await connection();
  if (!autorise(req)) return Response.json({ error: "Non autorisé" }, { status: 401 });
  if (!pushActif()) return Response.json({ error: "Notifications push non configurées" }, { status: 503 });
  try {
    const r = await envoyerAlertes();
    console.log("alertes push", r);
    return Response.json(r, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("alertes push", e);
    return Response.json({ error: "Tournée interrompue, voir les journaux" }, { status: 500 });
  }
}

export const GET = run;
export const POST = run;
