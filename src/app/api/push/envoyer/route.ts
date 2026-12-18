import { timingSafeEqual } from "node:crypto";
import { connection } from "next/server";
import { envoyerAlertes, pushConfig } from "@/lib/push";

// Envoi des nouvelles alertes à tous les abonnés. Appelé toutes les deux heures par .github/workflows/alertes-push.yml
// (le plan gratuit de Vercel limite ses propres tâches planifiées à une par jour). Protégé par CRON_SECRET.
export const maxDuration = 60;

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
  if (!pushConfig()) return Response.json({ error: "Notifications push non configurées" }, { status: 503 });
  try {
    const r = await envoyerAlertes();
    console.log("alertes push", r);
    return Response.json(r, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("alertes push", e);
    return Response.json({ error: String(e) }, { status: 500 });
  }
}

export const GET = run;
export const POST = run;
