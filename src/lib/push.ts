// Vraies notifications (Web Push) : abonnements rangés dans Postgres (Neon), envoi des nouvelles alertes.
// Actif dès que DATABASE_URL et CRON_SECRET sont définies : sans CRON_SECRET, les tâches planifiées de Vercel
// (vercel.json) seraient refusées et rien ne partirait, donc le site ne propose pas de s'abonner.
// Les clés VAPID, qui signent les envois, sont créées au premier usage et gardées dans la base
// (VAPID_PUBLIC_KEY et VAPID_PRIVATE_KEY les remplacent si elles sont définies toutes les deux).
// Données gardées : l'adresse d'abonnement fournie par le navigateur, ses clés de chiffrement,
// les codes INSEE suivis, les types d'alertes et les alertes déjà envoyées. Ni nom, ni e-mail, ni adresse IP.
import { neon } from "@neondatabase/serverless";
import { WebPushError, generateVAPIDKeys, sendNotification } from "web-push";
import { heureSilence, messages, notifiable, parseCodes, parseTypes, purgerVues, pushEndpointOk, type Alerte, type Message } from "@/lib/alertes-core";
import { etatLieux, todayParis } from "@/lib/alertes";

const SUJET = process.env.VAPID_SUBJECT || "https://pollutions-plus.vercel.app";
/** Un abonnement qui échoue à autant de tournées de suite (environ six jours) est abandonné. */
const ECHECS_MAX = 30;
/** Temps d'envoi au plus par tournée ; les abonnés restants sont servis à la suivante. */
const BUDGET_MS = 200_000;
const EN_PARALLELE = 10;

export const pushActif = () => !!process.env.DATABASE_URL && (process.env.CRON_SECRET ?? "").length >= 16;

type Sql = ReturnType<typeof neon>;
let ready: Promise<void> | null = null;

function sql(): Sql {
  if (!pushActif()) throw new Error("Web Push non configuré");
  return neon(process.env.DATABASE_URL!);
}

/** Crée les tables au premier usage : aucune migration à lancer à la main. */
async function schema(q: Sql) {
  const creer = () =>
    q.transaction([
      q`CREATE TABLE IF NOT EXISTS push_abonnements (
        endpoint text PRIMARY KEY,
        p256dh text NOT NULL,
        auth text NOT NULL,
        codes text[] NOT NULL,
        types text NOT NULL DEFAULT 'eau,air',
        vues text[] NOT NULL DEFAULT '{}',
        echecs integer NOT NULL DEFAULT 0,
        essai timestamptz,
        cree timestamptz NOT NULL DEFAULT now(),
        maj timestamptz NOT NULL DEFAULT now()
      )`,
      // une seule ligne : clés du serveur et dernière tournée
      q`CREATE TABLE IF NOT EXISTS push_etat (
        id integer PRIMARY KEY CHECK (id = 1),
        vapid_pub text NOT NULL,
        vapid_priv text NOT NULL,
        debut timestamptz,
        fin timestamptz,
        bilan jsonb
      )`,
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

type Cles = { publicKey: string; privateKey: string };
let cles: Promise<Cles> | null = null;

async function lireCles(): Promise<Cles> {
  const q = sql();
  await schema(q);
  const neuves = generateVAPIDKeys();
  // la première instance arrivée fixe les clés, les autres lisent les siennes
  await q`INSERT INTO push_etat (id, vapid_pub, vapid_priv) VALUES (1, ${neuves.publicKey}, ${neuves.privateKey}) ON CONFLICT (id) DO NOTHING`;
  const [r] = (await q`SELECT vapid_pub, vapid_priv FROM push_etat WHERE id = 1`) as { vapid_pub: string; vapid_priv: string }[];
  const { VAPID_PUBLIC_KEY: pub, VAPID_PRIVATE_KEY: priv } = process.env;
  return pub && priv ? { publicKey: pub, privateKey: priv } : { publicKey: r.vapid_pub, privateKey: r.vapid_priv };
}

function clesVapid(): Promise<Cles> {
  cles ??= lireCles().catch((e) => {
    cles = null;
    throw e;
  });
  return cles;
}

export const clePublique = async () => (await clesVapid()).publicKey;

export type Abonnement = { endpoint: string; keys: { p256dh: string; auth: string } };

export function validAbonnement(x: unknown): x is Abonnement {
  const a = x as Abonnement;
  return (
    !!a &&
    typeof a.endpoint === "string" &&
    pushEndpointOk(a.endpoint) &&
    typeof a.keys?.p256dh === "string" &&
    a.keys.p256dh.length < 200 &&
    typeof a.keys?.auth === "string" &&
    a.keys.auth.length < 100
  );
}

/** Enregistre ou met à jour un abonnement. Les alertes déjà vues sur l'appareil ne seront pas renvoyées. */
export async function enregistrer(sub: Abonnement, codesRaw: unknown, typesRaw: unknown, vuesRaw: unknown) {
  const codes = parseCodes(Array.isArray(codesRaw) ? codesRaw.join(",") : String(codesRaw ?? ""), 12);
  const t = parseTypes(typeof typesRaw === "string" ? typesRaw : null);
  const types = (["eau", "air", "pollens"] as const).filter((k) => t[k]).join(",") || "eau";
  const vues = purgerVues(Array.isArray(vuesRaw) ? vuesRaw.filter((v): v is string => typeof v === "string" && v.length < 80) : [], todayParis());
  const q = sql();
  await schema(q);
  if (!codes.length) {
    await q`DELETE FROM push_abonnements WHERE endpoint = ${sub.endpoint}`;
    return { codes };
  }
  await q`
    INSERT INTO push_abonnements (endpoint, p256dh, auth, codes, types, vues)
    VALUES (${sub.endpoint}, ${sub.keys.p256dh}, ${sub.keys.auth}, ${codes}, ${types}, ${vues})
    ON CONFLICT (endpoint) DO UPDATE SET
      p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, codes = EXCLUDED.codes, types = EXCLUDED.types,
      vues = COALESCE((SELECT (array_agg(DISTINCT v))[1:800] FROM unnest(push_abonnements.vues || EXCLUDED.vues) v), '{}'),
      echecs = 0, maj = now()`;
  return { codes };
}

export async function supprimer(endpoint: string) {
  const q = sql();
  await schema(q);
  await q`DELETE FROM push_abonnements WHERE endpoint = ${endpoint}`;
}

function envoyer(sub: Abonnement, m: Omit<Message, "ids">, vapid: Cles, urgent: boolean) {
  const { title, body, url, tag } = m;
  return sendNotification(sub, JSON.stringify({ title, body, url, tag }), {
    TTL: 12 * 3600,
    urgency: urgent ? "high" : "normal",
    timeout: 10_000,
    vapidDetails: { subject: SUJET, ...vapid },
  });
}

/** 404 / 410 : l'abonnement n'existe plus (désinstallation, autorisation retirée). */
const perime = (e: unknown) => e instanceof WebPushError && (e.statusCode === 404 || e.statusCode === 410);

/** Notification d'essai vers l'appareil qui la demande, et lui seul ; une par minute. */
export async function envoyerEssai(sub: Abonnement): Promise<"ok" | "attendre" | "inconnu" | "echec"> {
  const q = sql();
  const vapid = await clesVapid();
  // l'appareil prouve qu'il est bien l'abonné en donnant aussi sa clé
  const [r] = (await q`SELECT p256dh, auth FROM push_abonnements WHERE endpoint = ${sub.endpoint} AND auth = ${sub.keys.auth}`) as Abonnement["keys"][];
  if (!r) return "inconnu";
  const pris = (await q`UPDATE push_abonnements SET essai = now()
    WHERE endpoint = ${sub.endpoint} AND (essai IS NULL OR essai < now() - interval '1 minute') RETURNING endpoint`) as unknown[];
  if (!pris.length) return "attendre";
  try {
    const m = { title: "Pollutions+ : l'essai a marché", body: "Vous serez prévenu ici quand une alerte touchera l'un de vos lieux.", url: "/mes-lieux", tag: "pp-essai" };
    await envoyer({ endpoint: sub.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } }, m, vapid, true);
    return "ok";
  } catch (e) {
    console.error("push essai", e instanceof WebPushError ? e.statusCode : e);
    if (perime(e)) await q`DELETE FROM push_abonnements WHERE endpoint = ${sub.endpoint}`;
    return "echec";
  }
}

type Row = { endpoint: string; p256dh: string; auth: string; codes: string[]; types: string; vues: string[]; echecs: number };
export type Tournee = { abonnes: number; communes: number; envoyes: number; supprimes: number; erreurs: number; restants: number; airOk: boolean };

/** Vérifie les alertes de toutes les communes suivies et envoie les nouvelles. Ne fait rien la nuit. */
export async function envoyerAlertes(now = new Date()): Promise<Tournee | { ignore: string }> {
  if (heureSilence(now)) return { ignore: "nuit" };
  const debut = Date.now();
  const q = sql();
  const vapid = await clesVapid();
  // Vercel peut lancer deux fois la même tâche : la seconde tournée s'arrête ici
  const pris = (await q`UPDATE push_etat SET debut = now() WHERE id = 1 AND (debut IS NULL OR debut < now() - interval '10 minutes') RETURNING id`) as unknown[];
  if (!pris.length) return { ignore: "tournée déjà en cours" };
  const rows = (await q`SELECT endpoint, p256dh, auth, codes, types, vues, echecs FROM push_abonnements ORDER BY random()`) as Row[];

  // une seule vérification par commune, tous types confondus (par paquets de 20 communes)
  const all = [...new Set(rows.flatMap((r) => r.codes))].sort();
  const parCode = new Map<string, Alerte[]>();
  let airOk = true;
  for (let i = 0; i < all.length; i += 20) {
    const etat = await etatLieux(all.slice(i, i + 20), { eau: true, air: true, pollens: true });
    airOk &&= etat.airOk;
    for (const l of etat.lieux) parCode.set(l.code, l.alertes);
  }

  const today = todayParis(now);
  const bilan: Tournee = { abonnes: rows.length, communes: all.length, envoyes: 0, supprimes: 0, erreurs: 0, restants: 0, airOk };

  const servir = async (r: Row) => {
    const t = parseTypes(r.types);
    const seen = new Set(r.vues);
    const fresh = r.codes
      .flatMap((code) => parCode.get(code) ?? [])
      .filter((a) => (a.kind === "eau" ? t.eau : a.kind === "air" ? t.air : t.pollens) && notifiable(a) && !seen.has(a.id));
    if (!fresh.length) return;
    const partis: string[] = [];
    let erreur: unknown = null;
    try {
      for (const m of messages(fresh)) {
        const urgent = fresh.some((a) => a.level === "alerte" && m.ids.includes(a.id));
        await envoyer({ endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } }, m, vapid, urgent);
        partis.push(...m.ids);
        bilan.envoyes++;
      }
    } catch (e) {
      erreur = e;
    }
    if (erreur && (perime(erreur) || r.echecs + 1 >= ECHECS_MAX)) {
      await q`DELETE FROM push_abonnements WHERE endpoint = ${r.endpoint}`;
      bilan.supprimes++;
      return;
    }
    if (erreur) {
      bilan.erreurs++;
      console.error("push envoi", erreur instanceof WebPushError ? `${erreur.statusCode} ${erreur.body}` : erreur);
    }
    // ce qui est parti n'est pas renvoyé, même si la suite a échoué
    const vues = purgerVues([...r.vues, ...partis], today);
    await q`UPDATE push_abonnements SET vues = ${vues}, echecs = ${erreur ? r.echecs + 1 : 0} WHERE endpoint = ${r.endpoint}`;
  };

  let i = 0;
  await Promise.all(
    Array.from({ length: EN_PARALLELE }, async () => {
      while (i < rows.length && Date.now() - debut < BUDGET_MS) await servir(rows[i++]);
    }),
  );
  bilan.restants = rows.length - i;
  await q`UPDATE push_etat SET fin = now(), bilan = ${JSON.stringify(bilan)}::jsonb WHERE id = 1`;
  return bilan;
}

export type EtatPush = { actif: boolean; abonnes: number; fin: string | null; bilan: Tournee | null };

/** Pour le tableau de bord privé : combien d'abonnés, et ce qu'a donné la dernière tournée. */
export async function etatPush(): Promise<EtatPush> {
  if (!pushActif()) return { actif: false, abonnes: 0, fin: null, bilan: null };
  const q = sql();
  await clesVapid();
  const [r] = (await q`SELECT fin, bilan, (SELECT count(*)::int FROM push_abonnements) AS abonnes FROM push_etat WHERE id = 1`) as {
    fin: string | null;
    bilan: Tournee | null;
    abonnes: number;
  }[];
  return { actif: true, abonnes: r.abonnes, fin: r.fin ? new Date(r.fin).toISOString() : null, bilan: r.bilan };
}
