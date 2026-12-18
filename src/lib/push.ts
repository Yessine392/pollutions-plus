// Vraies notifications (Web Push) : abonnements rangés dans Postgres (Neon), envoi des nouvelles alertes.
// Rien n'est actif tant que DATABASE_URL, VAPID_PUBLIC_KEY et VAPID_PRIVATE_KEY ne sont pas définies.
// Données gardées : l'adresse d'abonnement fournie par le navigateur, ses clés de chiffrement,
// les codes INSEE suivis et les alertes déjà envoyées. Ni nom, ni e-mail, ni adresse IP.
import { neon } from "@neondatabase/serverless";
import { WebPushError, sendNotification } from "web-push";
import { notifiable, parseCodes, pushEndpointOk, parseTypes, type Alerte } from "@/lib/alertes-core";
import { etatLieux } from "@/lib/alertes";

export function pushConfig() {
  const db = process.env.DATABASE_URL;
  const pub = process.env.VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!db || !pub || !priv) return null;
  return { db, pub, priv, subject: process.env.VAPID_SUBJECT || "https://pollutions-plus.vercel.app" };
}

type Sql = ReturnType<typeof neon>;
let ready: Promise<void> | null = null;

function sql(): Sql {
  const c = pushConfig();
  if (!c) throw new Error("Web Push non configuré");
  return neon(c.db);
}

/** Crée la table au premier usage : aucune migration à lancer à la main. */
async function schema(q: Sql) {
  ready ??= q`
    CREATE TABLE IF NOT EXISTS push_abonnements (
      endpoint text PRIMARY KEY,
      p256dh text NOT NULL,
      auth text NOT NULL,
      codes text[] NOT NULL,
      types text NOT NULL DEFAULT 'eau,air',
      vues text[] NOT NULL DEFAULT '{}',
      echecs integer NOT NULL DEFAULT 0,
      cree timestamptz NOT NULL DEFAULT now(),
      maj timestamptz NOT NULL DEFAULT now()
    )`.then(
    () => undefined,
    (e) => {
      ready = null;
      throw e;
    },
  );
  return ready;
}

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
  const vues = Array.isArray(vuesRaw) ? vuesRaw.filter((v): v is string => typeof v === "string" && v.length < 80).slice(-400) : [];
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
      vues = COALESCE((SELECT array_agg(DISTINCT v) FROM unnest(push_abonnements.vues || EXCLUDED.vues) v), '{}'),
      echecs = 0, maj = now()`;
  return { codes };
}

export async function supprimer(endpoint: string) {
  const q = sql();
  await schema(q);
  await q`DELETE FROM push_abonnements WHERE endpoint = ${endpoint}`;
}

type Row = { endpoint: string; p256dh: string; auth: string; codes: string[]; types: string; vues: string[]; echecs: number };

/** Ce qu'un abonné doit recevoir : au plus trois alertes, puis un récapitulatif. */
export function messages(fresh: Alerte[]) {
  const out = fresh.slice(0, 3).map((a) => ({ title: a.titre, body: a.texte, url: a.lien, tag: a.id }));
  if (fresh.length > 3)
    out.push({ title: `Pollutions+ : ${fresh.length - 3} autres alertes`, body: "Ouvrez « Mes lieux » pour tout voir.", url: "/mes-lieux", tag: "pp-recap" });
  return out;
}

/** Vérifie les alertes de toutes les communes suivies et envoie les nouvelles. */
export async function envoyerAlertes() {
  const c = pushConfig();
  if (!c) throw new Error("Web Push non configuré");
  const q = sql();
  await schema(q);
  const rows = (await q`SELECT endpoint, p256dh, auth, codes, types, vues, echecs FROM push_abonnements`) as Row[];

  // une seule vérification par commune, tous types confondus (par paquets de 20 communes)
  const all = [...new Set(rows.flatMap((r) => r.codes))];
  const parCode = new Map<string, Alerte[]>();
  for (let i = 0; i < all.length; i += 20) {
    const { lieux } = await etatLieux(all.slice(i, i + 20), { eau: true, air: true, pollens: true });
    for (const l of lieux) parCode.set(l.code, l.alertes);
  }

  let envoyes = 0;
  let supprimes = 0;
  let erreurs = 0;
  for (const r of rows) {
    const t = parseTypes(r.types);
    const seen = new Set(r.vues);
    const fresh = r.codes
      .flatMap((code) => parCode.get(code) ?? [])
      .filter((a) => (a.kind === "eau" ? t.eau : a.kind === "air" ? t.air : t.pollens) && notifiable(a) && !seen.has(a.id));
    if (!fresh.length) continue;
    const sub = { endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } };
    try {
      for (const m of messages(fresh)) {
        await sendNotification(sub, JSON.stringify(m), {
          TTL: 12 * 3600,
          urgency: fresh.some((a) => a.level === "alerte") ? "high" : "normal",
          vapidDetails: { subject: c.subject, publicKey: c.pub, privateKey: c.priv },
        });
        envoyes++;
      }
      const vues = [...r.vues, ...fresh.map((a) => a.id)].slice(-400);
      await q`UPDATE push_abonnements SET vues = ${vues}, echecs = 0 WHERE endpoint = ${r.endpoint}`;
    } catch (e) {
      const status = e instanceof WebPushError ? e.statusCode : 0;
      // 404 / 410 : l'abonnement n'existe plus (désinstallation, autorisation retirée)
      if (status === 404 || status === 410 || r.echecs >= 5) {
        await q`DELETE FROM push_abonnements WHERE endpoint = ${r.endpoint}`;
        supprimes++;
      } else {
        await q`UPDATE push_abonnements SET echecs = echecs + 1 WHERE endpoint = ${r.endpoint}`;
        erreurs++;
      }
    }
  }
  return { abonnes: rows.length, communes: all.length, envoyes, supprimes, erreurs };
}
