// « Autour de chez moi » : tout ce qui a une position précise, rangé en petites cases géographiques
// (carte/autour/<x>_<y>.json, une demi-case de degré de côté). La page ne charge que les quelques cases voisines
// d'une adresse au lieu des fichiers nationaux. Lecture : src/lib/autour.ts, mêmes colonnes et même pas.

/** Côté d'une case, en degrés */
export const PAS = 0.5;
export const nomCase = (lon, lat) => `${Math.floor(lon / PAS)}_${Math.floor(lat / PAS)}`;

const rangees = (d) => {
  if (!d) return [];
  const i = Object.fromEntries(d.columns.map((c, k) => [c, k]));
  return d.rows.map((r) => (c) => r[i[c]] ?? null);
};
const cle = (t) => String(t ?? "").toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");

/**
 * Les sites industriels de cinq fichiers, une seule fois chacun : le même numéro AIOT désigne le même
 * établissement dans les listes Seveso, plastique, rejets (IREP) et déchets.
 * @param {{ seveso?: any, industrie?: any, plastique?: any, datacenters?: any, dechets?: any }} d
 */
export function sitesIndustriels({ seveso, industrie, plastique, datacenters, dechets }) {
  const sites = new Map();
  const site = (id, g) => {
    const s = sites.get(id) ?? { nom: g("nom"), lon: g("lon"), lat: g("lat"), commune: g("commune"), seveso: null, plastique: null, activite: null, rejets: null, accidents: 0, data: 0, dechets: null, precis: g("precis") ?? 1 };
    sites.set(id, s);
    return s;
  };
  for (const g of rangees(industrie)) {
    const s = site(g("id"), g);
    s.activite = g("activite") || null;
    s.rejets = (g("top") ?? []).slice(0, 3);
  }
  for (const g of rangees(seveso)) {
    const s = site(g("aiot") || `s${g("nom")}${g("lon")}`, g);
    s.seveso = g("seuil");
    s.accidents = Math.max(s.accidents, g("accidents") ?? 0);
  }
  for (const g of rangees(plastique)) {
    const s = site(g("aiot") || `p${g("nom")}${g("lon")}`, g);
    s.plastique = g("cat");
    s.accidents = Math.max(s.accidents, g("accidents") ?? 0);
  }
  for (const g of rangees(dechets)) {
    const s = site(g("id"), g);
    s.dechets = [g("sorte"), g("id")];
    if (g("centre_commune")) s.precis = 0;
  }
  for (const g of rangees(datacenters)) {
    const s = site(`d${g("osm")}`, g);
    s.nom ||= "Centre de données";
    s.commune = g("operateur") && g("operateur") !== g("nom") ? g("operateur") : null;
    s.data = 1;
  }
  return [...sites.values()].map((s) => [s.nom, s.lon, s.lat, s.commune, s.seveso, s.plastique, s.data, s.activite, s.rejets, s.accidents, s.precis, s.dechets]);
}

/**
 * Sites pollués et secteurs d'information sur les sols : un secteur porte le code du site suivi de deux chiffres.
 * Un même site publié deux fois (même nom, même endroit) ne compte qu'une fois.
 * @param {{ sols?: any, sis?: any }} d
 */
export function solsPollues({ sols, sis }) {
  const parCode = new Map();
  const vus = new Map();
  const ajouter = (code, g, sisOn) => {
    const endroit = `${cle(g("nom"))}|${Number(g("lon")).toFixed(3)}|${Number(g("lat")).toFixed(3)}`;
    const deja = parCode.get(code) ?? vus.get(endroit);
    if (deja) {
      if (sisOn) deja[6] = 1;
      return;
    }
    const l = [g("nom"), g("lon"), g("lat"), g("commune"), sisOn ? null : g("statut"), sisOn ? [] : (g("polluants") ?? []), sisOn ? 1 : 0, g("precis") ?? 1];
    parCode.set(code, l);
    vus.set(endroit, l);
  };
  for (const g of rangees(sols)) ajouter(g("code"), g, false);
  for (const g of rangees(sis)) ajouter(String(g("code")).slice(0, -2), g, true);
  return [...parCode.values()];
}

const stationsEau = (d, cles) =>
  rangees(d)
    .filter((g) => cles.some((k) => g(`${k}_n`)))
    .map((g) => [
      g("nom"),
      g("lon"),
      g("lat"),
      g("code"),
      // pas d'analyse : null, à ne pas confondre avec 0 (cherché, jamais trouvé)
      cles.map((k) => (g(`${k}_n`) ? (g(`${k}_max`) ?? 0) : null)),
      cles.map((k) => g(`${k}_date`) ?? "").sort().at(-1) || null,
    ]);

/**
 * Toutes les cases : { "4_91": { industrie: [...], sols: [...], … } }
 * @param {Record<string, any>} d
 * @returns {Record<string, Record<string, any[][]>>}
 */
export function casesAutour(d) {
  const listes = {
    industrie: sitesIndustriels(d),
    sols: solsPollues(d),
    riviere: stationsEau(d.rivieres, ["no3", "gly", "ampa"]),
    nappe: stationsEau(d.nappes, ["nno3", "ades", "npfas"]),
    epuration: rangees(d.steu).map((g) => [g("nom"), g("lon"), g("lat"), g("commune"), g("code"), g("perf"), g("perf_avant"), g("charge"), g("capacite"), d.steu.annee]),
    radio: rangees(d.radio).map((g) => [g("nom"), g("lon"), g("lat"), g("commune"), g("code"), g("med"), g("ciel")]),
    baignade: rangees(d.baignade).map((g) => [g("nom"), g("lon"), g("lat"), g("commune"), g("insee"), g("eau"), g("qualite"), g("precis") ?? 1]),
    air: rangees(d.stations).map((g) => [g("nom"), g("lon"), g("lat"), g("commune"), g("code"), g("influence")]),
  };
  const cases = {};
  for (const [cat, lignes] of Object.entries(listes))
    for (const l of lignes) {
      if (typeof l[1] !== "number" || typeof l[2] !== "number") continue;
      const c = (cases[nomCase(l[1], l[2])] ??= {});
      (c[cat] ??= []).push(l);
    }
  return cases;
}
