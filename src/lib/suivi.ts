// Tableau de bord privé /suivi : session et chiffres, côté serveur seulement.
import { cookies, headers } from "next/headers";
import { jourParis } from "@/lib/obs-core";
import { obsActive, schema, sql } from "@/lib/obs";
import { empreinte } from "@/lib/visites";
import { COOKIE_SUIVI, LONGUEUR_MIN, SESSION_JOURS, creerJeton, jetonValide, motDePasseOk } from "@/lib/suivi-core";

/** Mot de passe réglé sur Vercel, ou null s'il manque ou s'il est trop court : la page reste alors fermée. */
function motDePasse(): string | null {
  const m = process.env.SUIVI_MOT_DE_PASSE?.trim();
  return m && m.length >= LONGUEUR_MIN ? m : null;
}

export const suiviPret = () => !!motDePasse() && obsActive();

export async function estConnecte(): Promise<boolean> {
  const m = motDePasse();
  return !!m && jetonValide((await cookies()).get(COOKIE_SUIVI)?.value, m);
}

const MAX_ESSAIS = 8; // par quart d'heure et par connexion

export async function ouvrirSession(saisi: string): Promise<"ok" | "faux" | "bloque" | "ferme"> {
  const m = motDePasse();
  const q = sql();
  if (!m || !q) return "ferme";
  await schema(q);
  const cle = await empreinte(q, await headers());
  // l'essai est noté avant la vérification : des envois simultanés ne contournent pas la limite
  await q`INSERT INTO obs_essais (cle) VALUES (${cle})`;
  const [{ n }] = (await q`SELECT count(*)::int AS n FROM obs_essais WHERE cle = ${cle} AND quand > now() - interval '15 minutes'`) as { n: number }[];
  if (n > MAX_ESSAIS) return "bloque";
  if (!motDePasseOk(saisi.trim(), m)) return "faux";
  await q`DELETE FROM obs_essais WHERE cle = ${cle}`;
  (await cookies()).set(COOKIE_SUIVI, creerJeton(m), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: SESSION_JOURS * 86_400,
  });
  return "ok";
}

export type Totaux = { visiteurs: number; visites: number; pages: number; secondes: number; courtes: number };
export type Point = { debut: string; visiteurs: number; visites: number; pages: number };
export type Compte = { cle: string; n: number };
export type Suivi = {
  depuis: string | null; // premier jour mesuré
  actuels: number;
  total: Totaux;
  avant: Totaux | null;
  points: Point[];
  pas: "heure" | "jour" | "semaine";
  pages: Compte[];
  entrees: Compte[];
  cartes: { vue: string; couche: string; n: number }[];
  sources: Compte[];
  pays: Compte[];
  regions: Compte[];
  ecrans: Compte[];
  navigateurs: Compte[];
  systemes: Compte[];
  heures: { j: number; h: number; n: number }[];
  erreurs: { message: string; page: string; n: number }[];
};

/** Chiffres des `jours` derniers jours, aujourd'hui compris. À n'appeler qu'après estConnecte(). */
export async function chiffres(jours: number): Promise<Suivi> {
  const q = sql();
  if (!q) throw new Error("Base absente");
  await schema(q);
  const fin = jourParis();
  const d = jours - 1;
  const pas = jours === 1 ? "heure" : jours > 90 ? "semaine" : "jour";
  const unite = { heure: "hour", jour: "day", semaine: "week" }[pas];
  // un visiteur se compte par jour : l'empreinte change chaque nuit
  const totaux = (decalage: number) => q`
    SELECT count(DISTINCT (jour, visiteur))::int AS visiteurs, count(*)::int AS visites, coalesce(sum(pages), 0)::int AS pages,
      coalesce(percentile_cont(0.5) WITHIN GROUP (ORDER BY secondes) FILTER (WHERE secondes > 0), 0)::float AS secondes,
      (count(*) FILTER (WHERE pages = 1 AND cartes <= 1 AND secondes < 10))::int AS courtes
    FROM obs_visites
    WHERE jour BETWEEN ${fin}::date - ${d + decalage}::int AND ${fin}::date - ${decalage}::int
      AND debut <= now() - make_interval(days => ${decalage}::int)`;
  const par = (col: "source" | "pays" | "region" | "ecran" | "navigateur" | "systeme" | "entree", max: number) =>
    q.query(
      `SELECT ${col} AS cle, count(*)::int AS n FROM obs_visites WHERE jour >= $1::date - $2::int GROUP BY 1 ORDER BY n DESC, 1 LIMIT $3::int`,
      [fin, d, max],
    );
  const [t, a, points, pages, entrees, cartes, sources, pays, regions, ecrans, navigateurs, systemes, heures, erreurs, [infos]] = (await q.transaction(
    [
      totaux(0),
      totaux(jours),
      q`
        SELECT to_char(g, 'YYYY-MM-DD"T"HH24:MI') AS debut, (count(DISTINCT (v.jour, v.visiteur)) FILTER (WHERE v.id IS NOT NULL))::int AS visiteurs,
          count(v.id)::int AS visites, coalesce(sum(v.pages), 0)::int AS pages
        FROM generate_series(date_trunc(${unite}, ${fin}::date::timestamp - make_interval(days => ${d}::int)),
          ${fin}::date::timestamp + ${pas === "heure" ? "23 hours" : "0 hours"}::interval, ${`1 ${unite}`}::interval) g
        LEFT JOIN obs_visites v ON v.jour >= ${fin}::date - ${d}::int AND date_trunc(${unite}, v.debut AT TIME ZONE 'Europe/Paris') = g
        GROUP BY g ORDER BY g`,
      q`SELECT page AS cle, sum(n)::int AS n FROM obs_vues WHERE jour >= ${fin}::date - ${d}::int GROUP BY page ORDER BY n DESC, page LIMIT 100`,
      par("entree", 100),
      q`SELECT vue, couche, sum(n)::int AS n FROM obs_cartes WHERE jour >= ${fin}::date - ${d}::int GROUP BY vue, couche ORDER BY n DESC LIMIT 60`,
      par("source", 200),
      par("pays", 60),
      par("region", 30),
      par("ecran", 5),
      par("navigateur", 12),
      par("systeme", 12),
      q`
        SELECT extract(isodow FROM debut AT TIME ZONE 'Europe/Paris')::int AS j, extract(hour FROM debut AT TIME ZONE 'Europe/Paris')::int AS h, count(*)::int AS n
        FROM obs_visites WHERE jour >= ${fin}::date - ${d}::int GROUP BY 1, 2`,
      q`
        SELECT message, max(page) AS page, sum(n)::int AS n FROM obs_erreurs
        WHERE jour >= ${fin}::date - ${d}::int GROUP BY message ORDER BY n DESC LIMIT 8`,
      q`
        SELECT to_char(min(jour), 'YYYY-MM-DD') AS depuis,
          min(jour) <= ${fin}::date - ${2 * jours - 1}::int AS comparable,
          (count(DISTINCT visiteur) FILTER (WHERE fin > now() - interval '30 minutes'))::int AS actuels
        FROM obs_visites`,
    ],
    { readOnly: true },
  )) as Record<string, unknown>[][];
  return {
    depuis: (infos.depuis as string | null) ?? null,
    actuels: Number(infos.actuels),
    total: t[0] as Totaux,
    avant: infos.comparable ? (a[0] as Totaux) : null,
    points: points as Point[],
    pas,
    pages: pages as Compte[],
    entrees: entrees as Compte[],
    cartes: cartes as Suivi["cartes"],
    sources: sources as Compte[],
    pays: pays as Compte[],
    regions: regions as Compte[],
    ecrans: ecrans as Compte[],
    navigateurs: navigateurs as Compte[],
    systemes: systemes as Compte[],
    heures: heures as Suivi["heures"],
    erreurs: erreurs as Suivi["erreurs"],
  };
}
