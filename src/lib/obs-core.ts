// Observabilité minimale, partie pure (testée par npm test) : nettoyage des pages vues et des erreurs
// avant tout enregistrement. Ni cookie, ni stockage local, ni adresse IP gardée : des compteurs par jour,
// des visites sans nom (src/lib/visites.ts) et des erreurs regroupées.

export type Ecran = "mobile" | "tablette" | "ordinateur";
/** src : nom de campagne (utm_source) quand le lien en porte un. */
export type Vue = { t: "vue"; page: string; ref: string; src: string; ecran: Ecran };
/** Une carte regardée : la vue (air, eau…) et la couche (pfas, no2…). */
export type CarteVue = { t: "carte"; vue: string; couche: string };
/** Secondes passées, onglet visible, depuis le dernier envoi. */
export type Fin = { t: "fin"; s: number };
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

const ECRANS: Ecran[] = ["mobile", "tablette", "ordinateur"];
export const VUES_CARTE = ["air", "eau", "rivieres", "nappes", "industrie", "territoire"] as const;

/** Nom de campagne d'un lien partagé (utm_source), réduit à des caractères simples. */
export const campagne = (x: unknown): string =>
  typeof x === "string"
    ? x
        .toLowerCase()
        .replace(/[^a-z0-9._-]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 40)
    : "";

/** Famille du navigateur et du système : jamais la version ni l'agent utilisateur complet. */
export function lireAppareil(ua: string | null): { navigateur: string; systeme: string } {
  const u = ua ?? "";
  const navigateur = /Edg(e|A|iOS)?\//.test(u)
    ? "Edge"
    : /OPR\/|Opera/.test(u)
      ? "Opera"
      : /SamsungBrowser/.test(u)
        ? "Samsung Internet"
        : /FBAN|FBAV|Instagram|LinkedInApp|TikTok|musical_ly/.test(u)
          ? "Navigateur d'une application"
          : /Firefox\/|FxiOS/.test(u)
            ? "Firefox"
            : /Chrome\/|CriOS/.test(u)
              ? "Chrome"
              : /Safari\//.test(u)
                ? "Safari"
                : "Autre";
  const systeme = /iPhone|iPad|iPod/.test(u)
    ? "iOS"
    : /Android/.test(u)
      ? "Android"
      : /Windows/.test(u)
        ? "Windows"
        : /Mac OS X|Macintosh/.test(u)
          ? "macOS"
          : /CrOS/.test(u)
            ? "ChromeOS"
            : /Linux/.test(u)
              ? "Linux"
              : "Autre";
  return { navigateur, systeme };
}

const codeLieu = (x: string | null) => (x && /^[A-Z0-9]{2,3}$/.test(x) ? x : "");
/** Pays et, en France, région : déduits par Vercel de la connexion, jamais la ville. */
export function lireLieu(h: Headers): { pays: string; region: string } {
  const pays = codeLieu(h.get("x-vercel-ip-country"));
  return { pays, region: pays === "FR" ? codeLieu(h.get("x-vercel-ip-country-region")) : "" };
}

/** Jour à Paris, AAAA-MM-JJ : les journées du tableau de bord sont celles de la France, pas celles du serveur. */
export const jourParis = (d = new Date()) => d.toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });

/** Valide un message envoyé par le navigateur. */
export function lireEvenement(x: unknown): Vue | CarteVue | Fin | Erreur | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  const page = normaliserPage(o.page);
  if (!page) return null;
  if (o.t !== "err" && /^\/suivi(\/|$)/.test(page)) return null; // le tableau de bord privé ne se compte pas
  if (o.t === "vue") {
    const ecran = ECRANS.find((e) => e === o.ecran) ?? "ordinateur";
    return { t: "vue", page, ref: domaineReferent(o.ref), src: campagne(o.src), ecran };
  }
  if (o.t === "carte") {
    const vue = VUES_CARTE.find((v) => v === o.vue);
    if (!vue || typeof o.couche !== "string" || !/^[a-z0-9_-]{1,24}$/i.test(o.couche)) return null;
    return { t: "carte", vue, couche: o.couche };
  }
  if (o.t === "fin") {
    const s = Math.round(Number(o.s));
    return s > 0 ? { t: "fin", s: Math.min(s, 1800) } : null; // onglet oublié ouvert : une demi-heure au plus
  }
  if (o.t === "err") {
    const message = nettoyerMessage(o.message);
    const source = nettoyerSource(o.source);
    if (erreurIgnoree(message, source)) return null;
    return { t: "err", page, message, source, origine: "client" };
  }
  return null;
}
