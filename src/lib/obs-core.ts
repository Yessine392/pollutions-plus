// Observabilité minimale, partie pure (testée par npm test) : nettoyage des pages vues et des erreurs
// avant tout enregistrement. Principe : aucun identifiant. Ni cookie, ni stockage local, ni adresse IP,
// ni empreinte du navigateur ; seulement des compteurs par jour et par page, et des erreurs regroupées.

export type Vue = { t: "vue"; page: string; ref: string; ecran: "mobile" | "ordinateur" };
export type Erreur = { t: "err"; page: string; message: string; source: string; origine: "client" | "serveur" };

const MAX_PAGE = 120;
const MAX_MSG = 300;

/** Chemin sans requête ni ancre (une adresse peut porter une position ou une recherche), borné en longueur. */
export function normaliserPage(x: unknown): string | null {
  if (typeof x !== "string") return null;
  let p = x.trim();
  try {
    if (/^https?:\/\//.test(p)) p = new URL(p).pathname;
  } catch {
    return null;
  }
  p = p.split(/[?#]/)[0];
  if (!p.startsWith("/") || p.startsWith("//")) return null;
  if (p.startsWith("/api/") || p.startsWith("/_next/")) return null;
  p = p.replace(/\/{2,}/g, "/");
  if (p.length > 1) p = p.replace(/\/$/, "");
  return p.slice(0, MAX_PAGE);
}

/** Domaine d'origine d'une visite (moteur, réseau social, média), jamais l'adresse complète. Vide si direct ou interne. */
export function domaineReferent(x: unknown, site = "pollutions-plus.vercel.app"): string {
  if (typeof x !== "string" || !x) return "";
  try {
    const h = new URL(x).hostname.replace(/^www\./, "").toLowerCase();
    if (!h || h === site || h === "localhost") return "";
    return h.slice(0, 80);
  } catch {
    return "";
  }
}

/** Message d'erreur sans adresses complètes ni nombres variables, pour regrouper les mêmes erreurs. */
export function nettoyerMessage(x: unknown): string {
  const s = typeof x === "string" ? x : x instanceof Error ? x.message : String(x ?? "");
  return s
    .split("\n")[0]
    .replace(/https?:\/\/[^\s)'"]+/g, (u) => {
      try {
        const v = new URL(u);
        return v.origin + v.pathname;
      } catch {
        return "<url>";
      }
    })
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "<e-mail>")
    .trim()
    .slice(0, MAX_MSG);
}

/** Fichier et ligne d'où vient l'erreur, débarrassés de la requête (hash de build). */
export function nettoyerSource(x: unknown): string {
  if (typeof x !== "string") return "";
  return x
    .replace(/\?[^:\s)]*/g, "")
    .replace(/^https?:\/\/[^/]+/, "")
    .slice(0, 160);
}

/** Erreurs qui ne viennent pas du site : extensions du navigateur, scripts tiers, bruit connu. */
export function erreurIgnoree(message: string, source: string): boolean {
  if (!message) return true;
  if (/(chrome|moz|safari(-web)?)-extension:\/\//.test(source + message)) return true;
  if (/^Script error\.?$/i.test(message)) return true; // script d'un autre domaine, sans détail
  if (/ResizeObserver loop/i.test(message)) return true; // avertissement bénin des navigateurs
  if (/^AbortError|aborted/i.test(message)) return true; // requête annulée en quittant la page
  return false;
}

/** Clé de regroupement : même message et même source = même erreur. */
export function cleErreur(e: Pick<Erreur, "message" | "source" | "origine">): string {
  const s = `${e.origine}|${e.message.replace(/\d+/g, "#")}|${e.source.replace(/:\d+(:\d+)?$/, "")}`;
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/** Robots d'indexation et outils de supervision : ne comptent pas comme visites. */
export const estRobot = (ua: string | null) =>
  !ua || /bot|crawl|spider|slurp|preview|headless|lighthouse|pingdom|uptime|curl|wget|python|node-fetch|go-http/i.test(ua);

/** Valide un message envoyé par le navigateur. */
export function lireEvenement(x: unknown): Vue | Erreur | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  const page = normaliserPage(o.page);
  if (!page) return null;
  if (o.t === "vue") return { t: "vue", page, ref: domaineReferent(o.ref), ecran: o.ecran === "mobile" ? "mobile" : "ordinateur" };
  if (o.t === "err") {
    const message = nettoyerMessage(o.message);
    const source = nettoyerSource(o.source);
    if (erreurIgnoree(message, source)) return null;
    return { t: "err", page, message, source, origine: "client" };
  }
  return null;
}
