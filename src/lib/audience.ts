// Mesure d'audience côté navigateur, sans cookie ni stockage local. Chaque envoi part par
// navigator.sendBeacon vers /api/obs, qui le nettoie encore (src/lib/obs-core.ts). Tout s'arrête si le
// navigateur demande de ne pas être suivi (Do Not Track ou Global Privacy Control).

const ENDPOINT = "/api/obs";
const local = typeof location !== "undefined" && /^(localhost|127\.|\[::1\])/.test(location.hostname);

export function envoyer(corps: Record<string, unknown>) {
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
export const pasDeSuivi = !!nav && (nav.doNotTrack === "1" || nav.globalPrivacyControl === true);

/** Le tableau de bord privé ne se compte pas lui-même. */
const horsMesure = (page: string) => page === "/suivi" || page.startsWith("/suivi/");

// ── Pages ─────────────────────────────────────────────────────

let premiere = true;
let dernierePage = "";

function typeEcran(): "mobile" | "tablette" | "ordinateur" {
  if (!matchMedia("(pointer: coarse)").matches) return innerWidth < 640 ? "mobile" : "ordinateur";
  return Math.min(screen.width, screen.height) < 600 ? "mobile" : "tablette";
}

export function compterPage(url: string) {
  if (pasDeSuivi) return;
  let page: string;
  let campagne = "";
  try {
    const u = new URL(url, location.href);
    page = u.pathname;
    campagne = u.searchParams.get("utm_source") ?? "";
  } catch {
    return;
  }
  if (page === dernierePage) return; // changement de paramètres sur la même page : pas une nouvelle vue
  dernierePage = page;
  if (horsMesure(page)) return;
  envoyer({ t: "vue", page, ref: premiere ? document.referrer : "", src: premiere ? campagne : "", ecran: typeEcran() });
  premiere = false;
}

// ── Cartes regardées ──────────────────────────────────────────

const cartesVues = new Set<string>();
let attente: ReturnType<typeof setTimeout> | undefined;

/** Une carte affichée au moins deux secondes : comptée une fois par chargement de la page. */
export function compterCarte(vue: string, couche: string) {
  if (pasDeSuivi) return;
  clearTimeout(attente);
  attente = setTimeout(() => {
    const cle = `${vue}|${couche}`;
    if (cartesVues.has(cle)) return;
    cartesVues.add(cle);
    envoyer({ t: "carte", page: location.pathname, vue, couche });
  }, 2_000);
}

// ── Temps passé ───────────────────────────────────────────────

/** Compte les secondes où l'onglet est visible et les envoie quand il est masqué ou fermé. */
export function mesurerTemps() {
  if (pasDeSuivi) return;
  let debut = document.visibilityState === "visible" ? Date.now() : 0;
  const finir = () => {
    if (!debut) return;
    const s = Math.round((Date.now() - debut) / 1000);
    debut = 0;
    if (s > 0 && !horsMesure(location.pathname)) envoyer({ t: "fin", page: location.pathname, s });
  };
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") finir();
    else debut = Date.now();
  });
  window.addEventListener("pagehide", finir);
  window.addEventListener("pageshow", () => {
    if (!debut && document.visibilityState === "visible") debut = Date.now();
  });
}
