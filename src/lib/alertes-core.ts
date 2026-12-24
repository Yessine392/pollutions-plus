// Alertes par commune : règles de déclenchement et flux RSS.
// Fonctions pures (sans accès réseau ni fichier), partagées par l'API, le flux RSS, la page « Mes lieux » et les tests.

export type AlerteKind = "eau" | "air" | "pollen";
export type AlerteLevel = "alerte" | "vigilance";

export type Alerte = {
  /** Identifiant stable : une même alerte n'est notifiée qu'une fois. */
  id: string;
  code: string;
  commune: string;
  kind: AlerteKind;
  level: AlerteLevel;
  titre: string;
  texte: string;
  /** Date de l'analyse (eau) ou du jour prévu (air, pollens), AAAA-MM-JJ. */
  date: string;
  lien: string;
};

// ── Eau du robinet ─────────────────────────────────────────────────────────

export type EauStat = { max: number; last: number; date: string; n: number } | null;
export type EauLimits = Record<string, { short: string; unit: string; limit: number }>;

const nf = (v: number, d = 3) => v.toLocaleString("fr-FR", { maximumFractionDigits: d });

/**
 * Dernière analyse au-dessus de la limite de qualité : alerte.
 * Limite dépassée dans l'année mais dernière analyse conforme : vigilance.
 */
export function alertesEau(code: string, commune: string, eau: Record<string, EauStat>, limits: EauLimits): Alerte[] {
  const out: Alerte[] = [];
  for (const [k, s] of Object.entries(eau)) {
    const L = limits[k];
    if (!s || !L || !(s.max > L.limit)) continue;
    const lien = `/commune/${code}`;
    if (s.last > L.limit) {
      out.push({
        id: `${code}-eau-${k}-${s.date}`,
        code,
        commune,
        kind: "eau",
        level: "alerte",
        titre: `${commune} : ${L.short} au-dessus de la limite dans l'eau du robinet`,
        texte: `Dernière analyse du ${frDate(s.date)} : ${nf(s.last)} ${L.unit}, pour une limite de qualité de ${nf(L.limit)} ${L.unit} (${nf(s.last / L.limit, 1)} fois la limite). Les consignes éventuelles de consommation sont données par la mairie et l'ARS.`,
        date: s.date,
        lien,
      });
    } else {
      out.push({
        id: `${code}-eau-${k}-max-${s.date}`,
        code,
        commune,
        kind: "eau",
        level: "vigilance",
        titre: `${commune} : ${L.short} au-dessus de la limite dans l'année`,
        texte: `Jusqu'à ${nf(s.max)} ${L.unit} sur 12 mois (limite ${nf(L.limit)} ${L.unit}). La dernière analyse, le ${frDate(s.date)}, est sous la limite : ${nf(s.last)} ${L.unit}.`,
        date: s.date,
        lien,
      });
    }
  }
  return out;
}

// ── Air et pollens (prévision CAMS) ───────────────────────────────────────

/**
 * Seuils du niveau « mauvais » de l'indice ATMO (arrêté du 10 juillet 2020) :
 * moyenne journalière pour les particules, maximum horaire pour le NO₂ et l'ozone.
 * Le niveau « très mauvais » déclenche une alerte, « mauvais » une vigilance.
 */
export const AIR_SEUILS: Record<string, { de: string; mode: "moyenne" | "max"; mauvais: number; tresMauvais: number }> = {
  pm2_5: { de: "de particules fines PM2,5", mode: "moyenne", mauvais: 25, tresMauvais: 50 },
  pm10: { de: "de particules PM10", mode: "moyenne", mauvais: 50, tresMauvais: 100 },
  nitrogen_dioxide: { de: "de dioxyde d'azote (NO₂)", mode: "max", mauvais: 120, tresMauvais: 230 },
  ozone: { de: "d'ozone", mode: "max", mauvais: 130, tresMauvais: 240 },
};

/** Grille de l'indice ATMO (bornes hautes de bon, moyen, dégradé, mauvais, très mauvais ; au-delà : extrêmement mauvais). */
export const ATMO_GRILLE: Record<string, number[]> = {
  pm2_5: [10, 20, 25, 50, 75],
  pm10: [20, 40, 50, 100, 150],
  nitrogen_dioxide: [40, 90, 120, 230, 340],
  ozone: [50, 100, 130, 240, 380],
};
export const ATMO_NIVEAUX = [
  { label: "Bon", color: "#50f0e6" },
  { label: "Moyen", color: "#50ccaa" },
  { label: "Dégradé", color: "#f0e641" },
  { label: "Mauvais", color: "#ff5050" },
  { label: "Très mauvais", color: "#c0285a" },
  { label: "Extrêmement mauvais", color: "#a34fbd" },
];

/** Niveau ATMO (0 = bon … 5 = extrêmement mauvais) d'une valeur journalière, ou null. */
export function niveauAtmo(k: string, v: number | null | undefined): number | null {
  const g = ATMO_GRILLE[k];
  if (!g || v == null || Number.isNaN(v)) return null;
  const i = g.findIndex((b) => v <= b);
  return i < 0 ? g.length : i;
}

/** Niveau du jour : le pire des quatre polluants, et celui qui le fixe. */
export function niveauJour(j: Jour): { niveau: number; polluant: string } | null {
  let best: { niveau: number; polluant: string } | null = null;
  for (const k of Object.keys(ATMO_GRILLE)) {
    const n = niveauAtmo(k, j.values[k]);
    if (n != null && (!best || n > best.niveau)) best = { niveau: n, polluant: k };
  }
  return best;
}

/** Pollens : seuil d'exposition élevée de l'indice pollen d'Atmo France (grains/m³, maximum horaire du jour). */
export const POLLEN_SEUILS: Record<string, { short: string; seuil: number }> = {
  alder_pollen: { short: "Pollen d'aulne", seuil: 100 },
  birch_pollen: { short: "Pollen de bouleau", seuil: 100 },
  grass_pollen: { short: "Pollen de graminées", seuil: 50 },
  olive_pollen: { short: "Pollen d'olivier", seuil: 200 },
  mugwort_pollen: { short: "Pollen d'armoise", seuil: 50 },
  ragweed_pollen: { short: "Pollen d'ambroisie", seuil: 50 },
};

export type Hourly = { time: string[] } & Record<string, (number | null)[] | string[]>;
export type Jour = { date: string; values: Record<string, number | null> };

/** Résumé jour par jour d'une prévision horaire : moyenne ou maximum selon le polluant. */
export function resumeJours(h: Hourly): Jour[] {
  const days = new Map<string, number[]>();
  h.time.forEach((t, i) => {
    const d = t.slice(0, 10);
    let a = days.get(d);
    if (!a) days.set(d, (a = []));
    a.push(i);
  });
  const keys = [...Object.keys(AIR_SEUILS), ...Object.keys(POLLEN_SEUILS)];
  const out: Jour[] = [];
  for (const [date, idx] of days) {
    const values: Record<string, number | null> = {};
    for (const k of keys) {
      const serie = h[k] as (number | null)[] | undefined;
      const xs = idx.map((i) => serie?.[i]).filter((x): x is number => typeof x === "number");
      // une journée à moitié couverte ne dit rien de sa moyenne
      if (xs.length < Math.max(12, idx.length / 2)) {
        values[k] = null;
        continue;
      }
      const moyenne = AIR_SEUILS[k]?.mode === "moyenne";
      const v = moyenne ? xs.reduce((a, b) => a + b, 0) / xs.length : Math.max(...xs);
      values[k] = Math.round(v * 10) / 10;
    }
    // un jour au-delà de l'horizon de prévision n'a aucune valeur : on ne l'affiche pas
    if (Object.values(values).some((v) => v != null)) out.push({ date, values });
  }
  return out;
}

/** Alertes de l'air et des pollens pour les jours à venir (à partir de `today`, inclus). */
export function alertesAir(code: string, commune: string, jours: Jour[], today: string, pollens: boolean): Alerte[] {
  const out: Alerte[] = [];
  for (const j of jours) {
    if (j.date < today) continue;
    const quand = j.date === today ? "aujourd'hui" : `le ${frDate(j.date, true)}`;
    for (const [k, s] of Object.entries(AIR_SEUILS)) {
      const v = j.values[k];
      if (v == null || v <= s.mauvais) continue;
      const tres = v > s.tresMauvais;
      const stat = s.mode === "moyenne" ? "en moyenne sur la journée" : "au plus haut de la journée";
      out.push({
        // passer de « mauvais » à « très mauvais » est une nouvelle alerte
        id: `${code}-air-${k}-${j.date}${tres ? "-alerte" : ""}`,
        code,
        commune,
        kind: "air",
        level: tres ? "alerte" : "vigilance",
        titre: `${commune} : pic ${s.de} prévu ${quand}`,
        texte: `Prévision ${nf(v, 0)} µg/m³ ${stat}, niveau « ${tres ? "très mauvais" : "mauvais"} » de l'indice ATMO (au-delà de ${tres ? s.tresMauvais : s.mauvais} µg/m³). Prévision du modèle européen CAMS : les mesures et les procédures préfectorales font foi.`,
        date: j.date,
        lien: `/commune/${code}#alertes`,
      });
    }
    if (!pollens) continue;
    for (const [k, s] of Object.entries(POLLEN_SEUILS)) {
      const v = j.values[k];
      if (v == null || v < s.seuil) continue;
      out.push({
        id: `${code}-pollen-${k}-${j.date}`,
        code,
        commune,
        kind: "pollen",
        level: v >= s.seuil * 2 ? "alerte" : "vigilance",
        titre: `${commune} : ${s.short} en forte concentration ${quand}`,
        texte: `Prévision jusqu'à ${nf(v, 0)} grains/m³, au-delà du seuil d'exposition élevée (${s.seuil} grains/m³). Prévision du modèle européen CAMS.`,
        date: j.date,
        lien: `/commune/${code}#alertes`,
      });
    }
  }
  return out;
}

// ── Mise en forme ──────────────────────────────────────────────────────────

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];

/** « 28 octobre 2026 », ou « jeudi 18 décembre » pour un jour proche. */
export function frDate(iso: string, weekday = false): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return iso;
  if (weekday) return `${JOURS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${d} ${MOIS[m - 1]}`;
  return `${d} ${MOIS[m - 1]} ${y}`;
}

/** Codes INSEE valides, sans doublon, au plus `max`. */
export function parseCodes(raw: string | null | undefined, max = 20): string[] {
  const out: string[] = [];
  let s = raw ?? "";
  try {
    s = decodeURIComponent(s);
  } catch {
    /* « % » isolé dans l'adresse : lu tel quel */
  }
  for (const c of s.split(/[,\s]+/)) {
    const v = c.trim().toUpperCase();
    if (/^(\d{5}|2[AB]\d{3})$/.test(v) && !out.includes(v)) out.push(v);
    if (out.length >= max) break;
  }
  return out;
}

export type Types = { eau: boolean; air: boolean; pollens: boolean };
export function parseTypes(raw: string | null | undefined): Types {
  if (!raw) return { eau: true, air: true, pollens: false };
  const s = new Set(raw.split(","));
  return { eau: s.has("eau"), air: s.has("air"), pollens: s.has("pollens") };
}

/** Faut-il notifier ? L'eau seulement si la dernière analyse dépasse ; l'air et les pollens dès la vigilance. */
export const notifiable = (a: Pick<Alerte, "level" | "kind">) => a.level === "alerte" || a.kind !== "eau";

export type Message = { title: string; body: string; url: string; tag: string; ids: string[] };

/** Notifications à montrer : une seule par commune, trois communes au plus, puis un récapitulatif. */
export function messages(fresh: Alerte[]): Message[] {
  const parCommune = new Map<string, Alerte[]>();
  for (const a of trierAlertes(fresh)) parCommune.set(a.code, [...(parCommune.get(a.code) ?? []), a]);
  const groupes = [...parCommune.values()];
  const out = groupes.slice(0, 3).map((g): Message => {
    // dans l'ordre du temps : l'eau déjà analysée, aujourd'hui, puis les jours suivants
    g.sort((x, y) => x.date.localeCompare(y.date));
    const [a] = g;
    const ids = g.map((x) => x.id);
    if (g.length === 1) return { title: a.titre, body: a.texte, url: a.lien, tag: a.id, ids };
    const sujets = g.map((x) => {
      const s = x.titre.replace(`${x.commune} : `, "");
      return s[0].toUpperCase() + s.slice(1);
    });
    const reste = sujets.length - 4;
    const body = sujets.slice(0, 4).join(". ") + (reste > 0 ? `. Et ${reste} autre${reste > 1 ? "s" : ""}.` : ".");
    return { title: `${a.commune} : ${g.length} alertes`, body, url: `/commune/${a.code}#alertes`, tag: a.id, ids };
  });
  const autres = groupes.slice(3).flat();
  if (autres.length)
    out.push({
      title: `Pollutions+ : ${autres.length} autre${autres.length > 1 ? "s" : ""} alerte${autres.length > 1 ? "s" : ""}`,
      body: "Ouvrez « Mes lieux » pour tout voir.",
      url: "/mes-lieux",
      tag: "pp-recap",
      ids: autres.map((a) => a.id),
    });
  return out;
}

/** Alertes déjà montrées à garder en mémoire : celles des jours passés (air, pollens) ne reviendront plus. */
export function purgerVues(ids: string[], today: string): string[] {
  return [...new Set(ids)]
    .filter((id) => {
      const m = /-(?:air|pollen)-\w+-(\d{4}-\d{2}-\d{2})/.exec(id);
      return !m || m[1] >= today;
    })
    .slice(-400);
}

/** Entre 22 h et 7 h (heure de Paris), aucun téléphone ne sonne. */
export function heureSilence(now = new Date()): boolean {
  const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", hourCycle: "h23" }).format(now));
  return h < 7 || h >= 22;
}

/** Services de notification des navigateurs : le serveur n'envoie rien ailleurs. */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^web\.push\.apple\.com$/, /\.notify\.windows\.com$/, /^push\.services\.mozilla\.com$/];
export function pushEndpointOk(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    return u.protocol === "https:" && endpoint.length < 1000 && PUSH_HOSTS.some((h) => h.test(u.hostname));
  } catch {
    return false;
  }
}

const LEVEL_ORDER: Record<AlerteLevel, number> = { alerte: 0, vigilance: 1 };
export function trierAlertes(a: Alerte[]): Alerte[] {
  return [...a].sort((x, y) => LEVEL_ORDER[x.level] - LEVEL_ORDER[y.level] || y.date.localeCompare(x.date) || x.id.localeCompare(y.id));
}

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Flux RSS 2.0 : une entrée par alerte en cours (vide quand tout va bien). */
export function rss({
  site,
  titre,
  self,
  lien,
  alertes,
  now,
}: {
  site: string;
  titre: string;
  self: string;
  lien: string;
  alertes: Alerte[];
  now: Date;
}): string {
  const items = alertes.map((a) => {
    const prefix = a.level === "alerte" ? "⚠️ " : "";
    // date de publication : jour de l'analyse ou de la prévision, à 7 h (heure de Paris en hiver)
    const pub = new Date(`${a.date}T06:00:00Z`);
    return `    <item>
      <title>${esc(prefix + a.titre)}</title>
      <link>${esc(site + a.lien)}</link>
      <guid isPermaLink="false">${esc(a.id)}</guid>
      <category>${a.kind === "eau" ? "Eau du robinet" : a.kind === "air" ? "Qualité de l'air" : "Pollens"}</category>
      <pubDate>${(Number.isNaN(pub.getTime()) ? now : pub).toUTCString()}</pubDate>
      <description>${esc(a.texte)}</description>
    </item>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${esc(titre)}</title>
    <link>${esc(site + lien)}</link>
    <atom:link href="${esc(site + self)}" rel="self" type="application/rss+xml"/>
    <description>Alertes Pollutions+ : eau du robinet au-dessus des limites de qualité et pics de pollution de l'air prévus. Données publiques (Hub'Eau, Copernicus CAMS).</description>
    <language>fr-FR</language>
    <ttl>180</ttl>
    <lastBuildDate>${now.toUTCString()}</lastBuildDate>
${items.join("\n")}
  </channel>
</rss>
`;
}
