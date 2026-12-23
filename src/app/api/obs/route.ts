import { connection } from "next/server";
import { estRobot, lireEvenement } from "@/lib/obs-core";
import { bilan, compterVue, enregistrerErreur, obsActive } from "@/lib/obs";

// Observabilité minimale (voir src/lib/obs.ts et src/instrumentation-client.ts).
// POST : une page vue ou une erreur envoyée par le navigateur (navigator.sendBeacon), sans identifiant.
// GET : bilan des derniers jours, réservé à la veille (Authorization: Bearer CRON_SECRET).
const noStore = { "Cache-Control": "no-store" };

// Garde-fou simple par instance : au plus 30 erreurs par minute enregistrées, le reste est ignoré
let fenetre = 0;
let nErreurs = 0;

export async function POST(req: Request) {
  await connection();
  if (Number(req.headers.get("content-length") ?? 0) > 4_000) return new Response(null, { status: 413 });
  let ev;
  try {
    ev = lireEvenement(JSON.parse(await req.text()));
  } catch {
    ev = null;
  }
  if (!ev) return new Response(null, { status: 204 });
  try {
    if (ev.t === "vue") {
      if (!estRobot(req.headers.get("user-agent"))) await compterVue(ev);
    } else {
      const m = Math.floor(Date.now() / 60_000);
      if (m !== fenetre) [fenetre, nErreurs] = [m, 0];
      if (++nErreurs <= 30) await enregistrerErreur(ev);
    }
  } catch (e) {
    console.error("obs POST", e);
  }
  return new Response(null, { status: 204, headers: noStore });
}

export async function GET(req: Request) {
  await connection();
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`)
    return Response.json({ error: "Accès réservé" }, { status: 401, headers: noStore });
  if (!obsActive()) return Response.json({ actif: false }, { headers: noStore });
  const jours = Math.min(400, Math.max(1, Number(new URL(req.url).searchParams.get("jours")) || 30));
  try {
    return Response.json(await bilan(jours), { headers: noStore });
  } catch (e) {
    console.error("obs GET", e);
    return Response.json({ error: "Base indisponible" }, { status: 502, headers: noStore });
  }
}
