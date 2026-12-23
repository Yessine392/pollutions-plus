"use client";

import { useActionState } from "react";
import { entrer } from "@/app/suivi/actions";

export function Connexion({ pret }: { pret: boolean }) {
  const [erreur, action, attente] = useActionState(entrer, "");
  if (!pret) return <p className="pp-card mt-8 max-w-md p-5 text-white/70">Ce tableau de bord n&apos;est pas encore activé.</p>;
  return (
    <form action={action} className="pp-card mt-8 max-w-sm space-y-4 p-5">
      <label className="block text-sm text-white/75">
        Mot de passe
        <input
          type="password"
          name="mdp"
          required
          autoComplete="current-password"
          aria-invalid={!!erreur}
          aria-describedby={erreur ? "mdp-erreur" : undefined}
          className="mt-2 block w-full rounded-xl bg-white/5 px-3 py-2.5 text-base text-white outline-none ring-1 ring-white/20 focus:ring-2 focus:ring-white/60"
        />
      </label>
      {erreur && (
        <p id="mdp-erreur" role="alert" className="text-sm text-rose-300">
          {erreur}
        </p>
      )}
      <button className="pp-btn w-full" disabled={attente}>
        {attente ? "Vérification…" : "Ouvrir"}
      </button>
    </form>
  );
}
