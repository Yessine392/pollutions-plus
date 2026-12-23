// Mesure des visites, côté serveur (tables obs_vues, obs_visites, obs_cartes de src/lib/obs.ts).
// Pour distinguer deux visiteurs d'une même journée, l'adresse IP et l'agent sont hachés avec un secret tiré
// au hasard chaque jour et effacé le lendemain : ensuite, plus personne ne peut remonter à une adresse ni
// relier deux journées. L'adresse IP n'est jamais enregistrée.
import { createHmac, randomBytes } from "node:crypto";
import { CONSERVATION_JOURS, schema, sql, type Sql } from "@/lib/obs";
import { jourParis, lireAppareil, lireLieu, type CarteVue, type Fin, type Vue } from "@/lib/obs-core";

let selDuJour: { jour: string; sel: string } | null = null;

/** Secret du jour. Le premier appel de la journée efface celui de la veille et ce qui a dépassé 400 jours. */
async function sel(q: Sql, jour: string): Promise<string> {
  if (selDuJour?.jour === jour) return selDuJour.sel;
  const cree = (await q`
    INSERT INTO obs_sel (jour, sel) VALUES (${jour}::date, ${randomBytes(32).toString("hex")})
    ON CONFLICT (jour) DO NOTHING RETURNING sel`) as { sel: string }[];
  if (cree.length) {
    await q.transaction([
      q`DELETE FROM obs_sel WHERE jour < ${jour}::date`,
      q`DELETE FROM obs_visites WHERE jour < ${jour}::date - ${CONSERVATION_JOURS}::int`,
      q`DELETE FROM obs_cartes WHERE jour < ${jour}::date - ${CONSERVATION_JOURS}::int`,
      q`DELETE FROM obs_essais WHERE quand < now() - interval '1 day'`,
    ]);
  }
  const s = cree[0]?.sel ?? ((await q`SELECT sel FROM obs_sel WHERE jour = ${jour}::date`) as { sel: string }[])[0].sel;
  selDuJour = { jour, sel: s };
  return s;
}

/** Empreinte du visiteur, valable la journée seulement. */
export async function empreinte(q: Sql, h: Headers, jour = jourParis()): Promise<string> {
  const ip = h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0].trim() ?? "";
  return createHmac("sha256", await sel(q, jour)).update(`${ip}|${h.get("user-agent") ?? ""}`).digest("hex").slice(0, 20);
}

const MAX_PAGES_VISITE = 300; // au-delà, ce n'est plus une personne

/** Page vue : un compteur par page, et la visite en cours (moins de 30 minutes d'inactivité) ou une nouvelle. */
export async function compterVue(v: Vue, h: Headers) {
  const q = sql();
  if (!q) return;
  await schema(q);
  const jour = jourParis();
  const visiteur = await empreinte(q, h, jour);
  const { navigateur, systeme } = lireAppareil(h.get("user-agent"));
  const { pays, region } = lireLieu(h);
  const visite = (await q`
    WITH courante AS (
      SELECT id FROM obs_visites
      WHERE jour = ${jour}::date AND visiteur = ${visiteur} AND fin > now() - interval '30 minutes'
      ORDER BY fin DESC LIMIT 1
    ), suite AS (
      UPDATE obs_visites SET fin = now(), pages = pages + 1 WHERE id = (SELECT id FROM courante) RETURNING pages
    ), nouvelle AS (
      INSERT INTO obs_visites (jour, visiteur, entree, source, pays, region, ecran, navigateur, systeme)
      SELECT ${jour}::date, ${visiteur}, ${v.page}, ${v.src || v.ref}, ${pays}, ${region}, ${v.ecran}, ${navigateur}, ${systeme}
      WHERE NOT EXISTS (SELECT 1 FROM courante)
      RETURNING pages
    )
    SELECT pages FROM suite UNION ALL SELECT pages FROM nouvelle`) as { pages: number }[];
  if ((visite[0]?.pages ?? 0) > MAX_PAGES_VISITE) return;
  await q`
    INSERT INTO obs_vues (jour, page, ref, ecran, n) VALUES (${jour}::date, ${v.page}, ${v.ref}, ${v.ecran}, 1)
    ON CONFLICT (jour, page, ref, ecran) DO UPDATE SET n = obs_vues.n + 1`;
}

/** Carte regardée ou temps passé : rattachés à la dernière visite du jour ; ignorés s'il n'y en a pas. */
export async function completerVisite(e: CarteVue | Fin, h: Headers) {
  const q = sql();
  if (!q) return;
  await schema(q);
  const jour = jourParis();
  const visiteur = await empreinte(q, h, jour);
  const carte = e.t === "carte" ? 1 : 0;
  const s = e.t === "fin" ? e.s : 0;
  const maj = (await q`
    UPDATE obs_visites SET fin = now(), cartes = cartes + ${carte}::int, secondes = secondes + ${s}::int
    WHERE id = (SELECT id FROM obs_visites WHERE jour = ${jour}::date AND visiteur = ${visiteur} ORDER BY fin DESC LIMIT 1)
      AND cartes < ${MAX_PAGES_VISITE}::int
    RETURNING id`) as unknown[];
  if (e.t === "carte" && maj.length)
    await q`
      INSERT INTO obs_cartes (jour, vue, couche, n) VALUES (${jour}::date, ${e.vue}, ${e.couche}, 1)
      ON CONFLICT (jour, vue, couche) DO UPDATE SET n = obs_cartes.n + 1`;
}
