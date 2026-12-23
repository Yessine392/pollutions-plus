// Observabilité minimale côté navigateur : erreurs JavaScript et mesure d'audience sans cookie
// (src/lib/audience.ts). Rien n'est stocké sur l'appareil du visiteur.
import { compterPage, envoyer, mesurerTemps } from "@/lib/audience";

const MAX_ERREURS = 10;

const vues = new Set<string>();
function erreur(message: unknown, source: string) {
  const m = message instanceof Error ? message.message : String(message ?? "");
  const cle = `${m}|${source}`;
  if (vues.has(cle) || vues.size >= MAX_ERREURS) return;
  vues.add(cle);
  envoyer({ t: "err", page: location.pathname, message: m, source });
}

if (typeof window !== "undefined") {
  try {
    window.addEventListener("error", (e) => {
      if (!(e instanceof ErrorEvent)) return; // image ou script qui ne charge pas : pas une erreur de code
      const pile = e.error instanceof Error ? (e.error.stack ?? "") : "";
      const ligne = pile.split("\n").find((l) => /https?:\/\//.test(l)) ?? "";
      erreur(e.error ?? e.message, e.filename ? `${e.filename}:${e.lineno}:${e.colno}` : ligne.trim());
    });
    window.addEventListener("unhandledrejection", (e) => {
      const r = e.reason;
      const pile = r instanceof Error ? (r.stack ?? "") : "";
      erreur(r instanceof Error ? r : `Promesse rejetée : ${String(r)}`, (pile.split("\n").find((l) => /https?:\/\//.test(l)) ?? "").trim());
    });
    compterPage(location.href);
    mesurerTemps();
  } catch {
    // idem
  }
}

/** Navigations internes de l'App Router : une page vue de plus. */
export function onRouterTransitionStart(url: string) {
  compterPage(url);
}
