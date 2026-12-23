// Accès au tableau de bord privé /suivi, partie pure (testée par npm test). Le mot de passe est la variable
// SUIVI_MOT_DE_PASSE de Vercel ; le cookie de session ne contient qu'une date d'expiration signée.
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const COOKIE_SUIVI = "pp-suivi";
export const SESSION_JOURS = 30;
/** En dessous, le mot de passe est refusé : la page reste fermée. */
export const LONGUEUR_MIN = 12;

const hache = (s: string) => createHash("sha256").update(s).digest();
const signer = (exp: string, mdp: string) => createHmac("sha256", hache(`pp-suivi:${mdp}`)).update(exp).digest("hex");
const egal = (a: string, b: string) => timingSafeEqual(hache(a), hache(b));

export const motDePasseOk = (saisi: string, mdp: string) => egal(saisi, mdp);

export function creerJeton(mdp: string, maintenant = Date.now()): string {
  const exp = String(maintenant + SESSION_JOURS * 86_400_000);
  return `${exp}.${signer(exp, mdp)}`;
}

/** Valable si la signature est bonne et la date non dépassée. Changer le mot de passe ferme toutes les sessions. */
export function jetonValide(jeton: string | undefined, mdp: string, maintenant = Date.now()): boolean {
  const [exp, sig, reste] = (jeton ?? "").split(".");
  if (!exp || !sig || reste !== undefined || !/^\d{13}$/.test(exp)) return false;
  return egal(sig, signer(exp, mdp)) && Number(exp) > maintenant;
}

// ── Mise en forme des chiffres ────────────────────────────────

export const PERIODES = [
  { jours: 1, label: "Aujourd'hui" },
  { jours: 7, label: "7 jours" },
  { jours: 30, label: "30 jours" },
  { jours: 90, label: "3 mois" },
  { jours: 365, label: "1 an" },
] as const;

export const lirePeriode = (x: unknown): number => PERIODES.find((p) => String(p.jours) === x)?.jours ?? 30;

const SOURCES: [RegExp, string][] = [
  [/(^|\.)google\.|^com\.google\.android/, "Google"],
  [/(^|\.)bing\.com$/, "Bing"],
  [/(^|\.)duckduckgo\.com$/, "DuckDuckGo"],
  [/(^|\.)(qwant|ecosia|yahoo|brave)\./, "Autres moteurs de recherche"],
  [/(^|\.)facebook\.com$|^facebook$|^fb$/, "Facebook"],
  [/(^|\.)instagram\.com$|^instagram$|^ig$/, "Instagram"],
  [/^t\.co$|(^|\.)(x|twitter)\.com$|^(x|twitter)$/, "X (Twitter)"],
  [/(^|\.)linkedin\.com$|^lnkd\.in$|^linkedin$/, "LinkedIn"],
  [/(^|\.)tiktok\.com$|^tiktok$/, "TikTok"],
  [/(^|\.)youtube\.com$|^youtu\.be$|^youtube$/, "YouTube"],
  [/(^|\.)reddit\.com$|^reddit$/, "Reddit"],
  [/(^|\.)bsky\.app$|^bluesky$/, "Bluesky"],
  [/^(chatgpt\.com|chat\.openai\.com)$/, "ChatGPT"],
  [/(^|\.)claude\.ai$/, "Claude"],
  [/(^|\.)perplexity\.ai$/, "Perplexity"],
];
/** Nom lisible d'une provenance ; un site inconnu garde son domaine. */
export const nomSource = (s: string) => (s ? (SOURCES.find(([re]) => re.test(s))?.[1] ?? s) : "Accès direct ou inconnu");

export type Ligne = { nom: string; n: number };
/** Additionne les lignes de même nom et les range de la plus grande à la plus petite. */
export function regrouper(lignes: { cle: string; n: number }[], nommer: (cle: string) => string): Ligne[] {
  const m = new Map<string, number>();
  for (const l of lignes) m.set(nommer(l.cle), (m.get(nommer(l.cle)) ?? 0) + l.n);
  return [...m].map(([nom, n]) => ({ nom, n })).sort((a, b) => b.n - a.n || a.nom.localeCompare(b.nom, "fr"));
}

export function duree(s: number): string {
  if (s < 60) return `${Math.round(s)} s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m} min ${String(Math.round(s % 60)).padStart(2, "0")}` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
}

/** Évolution en % ; null s'il n'y a rien à quoi comparer. */
export const evolution = (n: number, avant: number | null) => (avant ? Math.round(((n - avant) / avant) * 100) : null);
