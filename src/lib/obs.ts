// Observabilité minimale, côté serveur : compteurs de pages vues et erreurs regroupées, rangés dans
// Postgres (Neon) quand DATABASE_URL est définie, sinon seulement écrits dans les journaux Vercel.
// Ni adresse IP, ni cookie, ni agent utilisateur, ni adresse complète ne sont gardés.
// Les visites elles-mêmes sont comptées par src/lib/visites.ts.
import { neon } from "@neondatabase/serverless";
import { cleErreur, jourParis, nettoyerMessage, type Erreur } from "@/lib/obs-core";

export type Sql = ReturnType<typeof neon>;
let ready: Promise<void> | null = null;
export const CONSERVATION_JOURS = 400;

export function sql(): Sql | null {
  const db = process.env.DATABASE_URL;
  return db ? neon(db) : null;
}

/** Tables créées au premier usage : aucune migration à lancer à la main. */
export async function schema(q: Sql) {
  const creer = () =>
    q.transaction([
      q`CREATE TABLE IF NOT EXISTS obs_vues (
        jour date NOT NULL,
        page text NOT NULL,
        ref text NOT NULL DEFAULT '',
        ecran text NOT NULL DEFAULT '',
        n integer NOT NULL DEFAULT 0,
        PRIMARY KEY (jour, page, ref, ecran)
      )`,
      q`CREATE TABLE IF NOT EXISTS obs_erreurs (
        jour date NOT NULL,
        cle text NOT NULL,
        origine text NOT NULL,
        message text NOT NULL,
        source text NOT NULL DEFAULT '',
        page text NOT NULL DEFAULT '',
        n integer NOT NULL DEFAULT 0,
        dernier timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (jour, cle)
      )`,
      q`CREATE TABLE IF NOT EXISTS obs_visites (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        jour date NOT NULL,
        visiteur text NOT NULL,
        debut timestamptz NOT NULL DEFAULT now(),
        fin timestamptz NOT NULL DEFAULT now(),
        secondes integer NOT NULL DEFAULT 0,
        pages integer NOT NULL DEFAULT 1,
        cartes integer NOT NULL DEFAULT 0,
        entree text NOT NULL,
        source text NOT NULL DEFAULT '',
        pays text NOT NULL DEFAULT '',
        region text NOT NULL DEFAULT '',
        ecran text NOT NULL DEFAULT '',
        navigateur text NOT NULL DEFAULT '',
        systeme text NOT NULL DEFAULT ''
      )`,
      q`CREATE INDEX IF NOT EXISTS obs_visites_jour ON obs_visites (jour, visiteur)`,
      q`CREATE TABLE IF NOT EXISTS obs_cartes (
        jour date NOT NULL,
        vue text NOT NULL,
        couche text NOT NULL,
        n integer NOT NULL DEFAULT 0,
        PRIMARY KEY (jour, vue, couche)
      )`,
      q`CREATE TABLE IF NOT EXISTS obs_sel (jour date PRIMARY KEY, sel text NOT NULL)`,
      q`CREATE TABLE IF NOT EXISTS obs_essais (cle text NOT NULL, quand timestamptz NOT NULL DEFAULT now())`,
    ]);
  // deux instances qui créent les tables au même instant peuvent se gêner : un second essai suffit
  ready ??= creer()
    .catch(creer)
    .then(
      () => undefined,
      (e) => {
        ready = null;
        throw e;
      },
    );
  return ready;
}

export const obsActive = () => !!process.env.DATABASE_URL;

export async function enregistrerErreur(e: Erreur) {
  // Toujours dans les journaux Vercel, même sans base
  console.error(`[obs] erreur ${e.origine} ${e.page} : ${e.message}${e.source ? ` (${e.source})` : ""}`);
  const q = sql();
  if (!q) return;
  await schema(q);
  await q`
    INSERT INTO obs_erreurs (jour, cle, origine, message, source, page, n)
    VALUES (${jourParis()}::date, ${cleErreur(e)}, ${e.origine}, ${e.message}, ${e.source}, ${e.page}, 1)
    ON CONFLICT (jour, cle) DO UPDATE SET n = obs_erreurs.n + 1, dernier = now(), page = EXCLUDED.page`;
}

/** Erreur côté serveur (rendu, route d'API), remontée par src/instrumentation.ts. */
export async function erreurServeur(err: unknown, path: string, route: string) {
  const digest = typeof err === "object" && err && "digest" in err ? String((err as { digest: unknown }).digest) : "";
  await enregistrerErreur({
    t: "err",
    origine: "serveur",
    page: path.split(/[?#]/)[0].slice(0, 120),
    message: nettoyerMessage(err) || `erreur ${digest}`,
    source: route.slice(0, 160),
  });
}

export type Bilan = {
  actif: boolean;
  jours: number;
  vues: { total: number; parJour: { jour: string; n: number }[]; pages: { page: string; n: number }[]; referents: { ref: string; n: number }[]; mobile: number };
  erreurs: { total: number; dernieres24h: number; liste: { origine: string; message: string; source: string; page: string; n: number; dernier: string }[] };
};

/** Bilan sur les derniers jours, pour la veille quotidienne. Purge au passage ce qui a plus de 400 jours. */
export async function bilan(jours: number): Promise<Bilan> {
  const vide: Bilan = { actif: false, jours, vues: { total: 0, parJour: [], pages: [], referents: [], mobile: 0 }, erreurs: { total: 0, dernieres24h: 0, liste: [] } };
  const q = sql();
  if (!q) return vide;
  await schema(q);
  const depuis = jours - 1;
  const jour = jourParis();
  await q`DELETE FROM obs_vues WHERE jour < ${jour}::date - ${CONSERVATION_JOURS}::int`;
  await q`DELETE FROM obs_erreurs WHERE jour < ${jour}::date - ${CONSERVATION_JOURS}::int`;
  const [parJour, pages, refs, ecrans, errs, recentes] = (await Promise.all([
    q`SELECT to_char(jour, 'YYYY-MM-DD') AS jour, sum(n)::int AS n FROM obs_vues WHERE jour >= ${jour}::date - ${depuis}::int GROUP BY jour ORDER BY jour`,
    q`SELECT page, sum(n)::int AS n FROM obs_vues WHERE jour >= ${jour}::date - ${depuis}::int GROUP BY page ORDER BY n DESC LIMIT 30`,
    q`SELECT ref, sum(n)::int AS n FROM obs_vues WHERE jour >= ${jour}::date - ${depuis}::int AND ref <> '' GROUP BY ref ORDER BY n DESC LIMIT 20`,
    q`SELECT ecran, sum(n)::int AS n FROM obs_vues WHERE jour >= ${jour}::date - ${depuis}::int GROUP BY ecran`,
    q`SELECT origine, message, source, max(page) AS page, sum(n)::int AS n, max(dernier) AS dernier
        FROM obs_erreurs WHERE jour >= ${jour}::date - ${depuis}::int GROUP BY cle, origine, message, source ORDER BY n DESC LIMIT 30`,
    q`SELECT coalesce(sum(n), 0)::int AS n FROM obs_erreurs WHERE dernier > now() - interval '24 hours'`,
  ])) as Record<string, unknown>[][];
  const total = parJour.reduce((s, r) => s + Number(r.n), 0);
  return {
    actif: true,
    jours,
    vues: {
      total,
      parJour: parJour.map((r) => ({ jour: String(r.jour), n: Number(r.n) })),
      pages: pages.map((r) => ({ page: String(r.page), n: Number(r.n) })),
      referents: refs.map((r) => ({ ref: String(r.ref), n: Number(r.n) })),
      mobile: Number(ecrans.find((r) => r.ecran === "mobile")?.n ?? 0),
    },
    erreurs: {
      total: errs.reduce((s, r) => s + Number(r.n), 0),
      dernieres24h: Number(recentes[0]?.n ?? 0),
      liste: errs.map((r) => ({
        origine: String(r.origine),
        message: String(r.message),
        source: String(r.source),
        page: String(r.page),
        n: Number(r.n),
        dernier: new Date(String(r.dernier)).toISOString(),
      })),
    },
  };
}
