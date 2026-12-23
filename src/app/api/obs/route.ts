import { connection } from "next/server";
import { estRobot, lireEvenement } from "@/lib/obs-core";
import { bilan, enregistrerErreur, obsActive } from "@/lib/obs";
import { estConnecte } from "@/lib/suivi";
import { completerVisite, compterVue } from "@/lib/visites";

// Observabilité minimale (voir src/lib/obs.ts et src/instrumentation-client.ts).
// POST : page vue, carte regardée, temps passé ou erreur, envoyés par le navigateur (navigator.sendBeacon).
// GET : bilan des derniers jours, réservé à la veille (Authorization: Bearer CRON_SECRET).
const noStore = { "Cache-Control": "no-store" };

// Garde-fou simple par instance : au plus 30 erreurs et 600 mesures par minute, le reste est ignoré
let fenetre = 0;
let nErreurs = 0;
let nMesures = 0;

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
  // seulement les pages du site elles-mêmes, pas un script posé ailleurs
  const origine = req.headers.get("sec-fetch-site");
  if (origine && origine !== "same-origin") return new Response(null, { status: 204, headers: noStore });
  const m = Math.floor(Date.now() / 60_000);
  if (m !== fenetre) [fenetre, nErreurs, nMesures] = [m, 0, 0];
  try {
    if (ev.t === "err") {
      if (++nErreurs <= 30) await enregistrerErreur(ev);
    } else if (!estRobot(req.headers.get("user-agent")) && !(await estConnecte()) && ++nMesures <= 600) {
      // les visites faites depuis un appareil connecté au tableau de bord ne sont pas comptées
      if (ev.t === "vue") await compterVue(ev, req.headers);
      else await completerVisite(ev, req.headers);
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
