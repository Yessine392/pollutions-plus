// Observabilité minimale côté navigateur : erreurs JavaScript et mesure d'audience sans traceur.
// Aucun cookie, aucun stockage local, aucun identifiant : chaque envoi est un compteur anonyme
// (page sans requête, domaine d'origine, téléphone ou ordinateur). La mesure d'audience s'arrête
// si le navigateur demande de ne pas être suivi (Do Not Track ou Global Privacy Control).
// Les messages partent par navigator.sendBeacon vers /api/obs, qui les nettoie encore (src/lib/obs-core.ts).

const ENDPOINT = "/api/obs";
const MAX_ERREURS = 10;
const local = typeof location !== "undefined" && /^(localhost|127\.|\[::1\])/.test(location.hostname);

function envoyer(corps: Record<string, unknown>) {
  if (local) return;
  try {
    const data = JSON.stringify(corps);
    if (!navigator.sendBeacon?.(ENDPOINT, data)) {
      void fetch(ENDPOINT, { method: "POST", body: data, keepalive: true }).catch(() => {});
    }
  } catch {
    // l'observabilité ne doit jamais casser le site
  }
}

const nav = typeof navigator !== "undefined" ? (navigator as Navigator & { globalPrivacyControl?: boolean }) : null;
const pasDeSuivi = !!nav && (nav.doNotTrack === "1" || nav.globalPrivacyControl === true);
let premiere = true;
let dernierePage = "";

function vue(url: string) {
  if (pasDeSuivi) return;
  let page: string;
  try {
    page = new URL(url, location.href).pathname;
  } catch {
    return;
  }
  if (page === dernierePage) return; // changement de paramètres sur la même page : pas une nouvelle vue
  dernierePage = page;
  envoyer({
    t: "vue",
    page,
    ref: premiere ? document.referrer : "",
    ecran: innerWidth < 640 ? "mobile" : "ordinateur",
  });
  premiere = false;
}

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
    vue(location.href);
  } catch {
    // idem
  }
}

/** Navigations internes de l'App Router : une page vue de plus. */
export function onRouterTransitionStart(url: string) {
  vue(url);
}
