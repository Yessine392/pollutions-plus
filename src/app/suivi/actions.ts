"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { COOKIE_SUIVI } from "@/lib/suivi-core";
import { ouvrirSession } from "@/lib/suivi";

const MESSAGES = {
  faux: "Ce n'est pas le bon mot de passe.",
  bloque: "Trop d'essais. Réessayez dans un quart d'heure.",
  ferme: "Le tableau de bord n'est pas encore activé.",
  panne: "La base de données ne répond pas. Réessayez dans un instant.",
};

export async function entrer(_: string, form: FormData): Promise<string> {
  const mdp = form.get("mdp");
  let r: Awaited<ReturnType<typeof ouvrirSession>> | "panne";
  try {
    r = await ouvrirSession(typeof mdp === "string" ? mdp.slice(0, 200) : "");
  } catch (e) {
    console.error("suivi : connexion", e);
    r = "panne";
  }
  if (r !== "ok") return MESSAGES[r];
  redirect("/suivi");
}

export async function sortir() {
  (await cookies()).delete(COOKIE_SUIVI);
  redirect("/suivi");
}
