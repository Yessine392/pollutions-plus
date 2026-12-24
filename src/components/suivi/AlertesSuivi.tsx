import type { EtatPush } from "@/lib/push";

const quand = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Paris" });

/** Notifications de « Mes lieux » : abonnés et dernière tournée d'envoi. */
export function AlertesSuivi({ e }: { e: EtatPush }) {
  const b = e.bilan;
  return (
    <section className="pp-card mt-4 p-4 sm:p-5">
      <h2 className="text-lg">Notifications d&apos;alerte</h2>
      {!e.actif ? (
        <p className="mt-2 text-sm text-white/70">Pas encore actives : il manque la variable CRON_SECRET (16 caractères au moins) dans Vercel.</p>
      ) : (
        <p className="mt-2 text-sm leading-relaxed text-white/70">
          {e.abonnes} appareil{e.abonnes > 1 ? "s" : ""} abonné{e.abonnes > 1 ? "s" : ""}.{" "}
          {e.fin && b
            ? `Dernier passage le ${quand.format(new Date(e.fin))} : ${b.communes} commune${b.communes > 1 ? "s" : ""} vérifiée${b.communes > 1 ? "s" : ""}, ${b.envoyes} notification${b.envoyes > 1 ? "s" : ""} envoyée${b.envoyes > 1 ? "s" : ""}, ${b.erreurs} échec${b.erreurs > 1 ? "s" : ""}.${b.airOk ? "" : " La prévision de l'air ne répondait pas."}`
            : "Aucun passage pour le moment : le premier a lieu entre 7 h et 22 h."}
        </p>
      )}
    </section>
  );
}
