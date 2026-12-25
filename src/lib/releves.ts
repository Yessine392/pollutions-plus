// Fiche d'un relevé : ce que l'on ouvre en cliquant sur un point de mesure de la carte (eau de baignade, coquillages
// du littoral, déchets d'une plage, station d'épuration, maille de mer, médicaments, ancienne mine, décharge ou incinérateur, usine, algues vertes, balise de radioactivité, nappe, rivière, chlordécone) ou un carreau de la carte de l'ammoniac, un lichen de celle de l'azote. Ici la lecture des fichiers, sans carte ni React ; l'affichage
// est dans components/ReleveCard.tsx.
import { ligneEvolution, rangEvolution } from "./evolution.ts";
import type { Masses } from "./nappesNommees.ts";
import { type Ammoniac, type Bache, carreauDe, centreCarreau } from "./ammoniac.ts";
import type { Azote, Lichens } from "./azote.ts";
import type { Registre } from "./usines.ts";
import type { PesticidesAir } from "./moulins.ts";
import { centreMaille, ligneNavires, nomMaille } from "./navires.ts";
import { epciParCommune, fmtTonnes, GES_SECTEURS, partsGes, somme, territoireGes } from "./ges.ts";
import { contoursMines, type MinesData, type PointsData, type TerrKey, type TerrLayers, FOOT_HA, RADON_LABELS, isAbsent, isArtif, isLum, PRATIQUE, fmtKg, fmtN, NIVEAU_MOTS, NIVEAU_NO2, ligneNiveau, niveauBornes, niveauClasse } from "./territoire.ts";

export type Quoi = "baignade" | "littoral" | "chlordecone" | "plages" | "steu" | "navires" | "medicaments" | "dechets" | "usine" | "mines" | "algues" | "radio" | "nappe" | "masse" | "riviere" | "metaux" | "evolution" | "ges" | "feu" | "pesticides-air" | "ammoniac" | "azote";
export type Releve = { quoi: Quoi; cle: string };
const QUOI: Quoi[] = ["baignade", "littoral", "chlordecone", "plages", "steu", "navires", "medicaments", "dechets", "usine", "mines", "algues", "radio", "nappe", "masse", "riviere", "metaux", "evolution", "ges", "feu", "pesticides-air", "ammoniac", "azote"];

/** ?releve=baignade:33009|plage pereire : lien partageable vers une fiche. */
export const releveVersParam = (r: Releve) => `${r.quoi}:${r.cle}`;
export function releveDepuisParam(p: string | null): Releve | null {
  const i = p?.indexOf(":") ?? -1;
  const quoi = QUOI.find((q) => q === p?.slice(0, i));
  return quoi && p!.length > i + 1 ? { quoi, cle: p!.slice(i + 1) } : null;
}

/** Une nappe entière : son code, et l'endroit cliqué, pour dire aussi ce qui se trouve dessous. */
export const cleMasse = (code: string, lat: number, lon: number) => `${code}@${lat.toFixed(3)},${lon.toFixed(3)}`;
export function lireCleMasse(cle: string): { code: string; lat: number | null; lon: number | null } {
  const [code, lieu] = cle.split("@");
  const [lat, lon] = (lieu ?? "").split(",").map(Number);
  return lieu && Number.isFinite(lat) && Number.isFinite(lon) ? { code, lat, lon } : { code, lat: null, lon: null };
}
/** Nappes que celle du dessus recouvre à cet endroit, de la moins à la plus profonde. */
export function nappesDessous(d: GeoJSON.FeatureCollection, lon: number, lat: number): { code: string; nom: string; horizon: number }[] {
  return d.features
    .filter((f) => dansZone(f.geometry, lon, lat))
    .map((f) => f.properties as { code: string; nom: string; horizon: number })
    .sort((a, b) => a.horizon - b.horizon);
}
export type PointMasse = { cle: string; nom: string; moy: number };
/** Points de mesure d'une nappe pour un polluant, du plus au moins chargé en moyenne. */
export function pointsMasse(d: Tableau, code: string, k: string): PointMasse[] {
  const [iM, iMoy] = [d.columns.indexOf("masses"), d.columns.indexOf(`${k}_moy`)];
  if (iM < 0) return [];
  return d.rows
    .filter((r) => r[iMoy] != null && String(r[iM] ?? "").split(" ").includes(code))
    .map((r) => ({ cle: String(r[0]), nom: String(r[1]).split(" · ")[0], moy: Number(r[iMoy]) }))
    .sort((a, b) => b.moy - a.moy);
}

type Ligne = (string | number | null)[];
export type Tableau = { columns: string[]; rows: Ligne[]; source?: string; updated?: string | null; debut?: string; periodes?: Record<string, [string, string]> };

/** Clé d'un site de baignade, la même que scripts/build_territoire.py (cle_site) : aucun code dans le fichier de la carte. */
export const cleBaignade = (insee: string, nom: string) =>
  `${insee}|${nom
    .normalize("NFD")
    .replace(/[^\x00-\x7f]/g, "")
    .toLowerCase()
    .replace(/[\s_]+/g, " ")
    .trim()}`;
/** Fichier des relevés d'un site : un par département, trois chiffres outre-mer. */
export const fichierBaignade = (cle: string) => `/data/baignade/${cle.slice(0, cle.startsWith("97") ? 3 : 2)}.json`;

/** Un prélèvement : date, entérocoques, E. coli (négatifs sous la limite de détection), moment (STATUTS). */
export type Prelevement = [string, number, number, 0 | 1 | 2 | 3];
export type SiteBaignade = { eau: Eau; id: string | null; q: Record<string, number>; p: Record<string, Prelevement[]>; e: [string, string, string | null][] };
export type FichierBaignade = { updated: string; saisons: number[]; sites: Record<string, SiteBaignade> };
export const MOMENTS = ["", "avant la saison", "pendant une pollution passagère", "fin d'une pollution passagère"];

/** Limites d'un prélèvement (germes pour 100 mL) affichées par le ministère : bon/moyen, puis moyen/mauvais. */
export const LIMITES_BAIGNADE = { mer: { ent: [100, 370], esch: [100, 1000] }, douce: { ent: [100, 660], esch: [100, 1800] } } as const;
export type Eau = keyof typeof LIMITES_BAIGNADE;
/** 0 bon, 1 moyen, 2 mauvais : le pire des deux germes. */
export function qualifier(eau: Eau, ent: number, esch: number): 0 | 1 | 2 {
  const l = LIMITES_BAIGNADE[eau];
  const n = (v: number, [a, b]: readonly [number, number]) => (v > b ? 2 : v > a ? 1 : 0);
  return Math.max(n(ent, l.ent), n(esch, l.esch)) as 0 | 1 | 2;
}
/** Avant la saison 2025, le fichier écrit 15 pour « 15 ou moins » : la limite de détection n'y est pas distinguée. */
export const germes = (v: number, saison: number) => (v < 0 ? `< ${-v}` : v === 15 && saison < 2025 ? "≤ 15" : v.toLocaleString("fr-FR"));

export const pageBaignade = (id: string, annee: number) => `https://baignades.sante.gouv.fr/baignades/consultSite.do?dptddass=${id.slice(0, 3)}&site=${id}&annee=${annee}&plv=all`;

const ESPECES: [RegExp, string][] = [
  [/mytilus/i, "Moules"],
  [/gigas|crassostrea|ostrea|magallana/i, "Huîtres"],
  [/ruditapes/i, "Palourdes"],
  [/cerastoderma/i, "Coques"],
  [/donax/i, "Tellines"],
  [/crepidula/i, "Crépidules"],
  [/spisula/i, "Spisules"],
];
export const espece = (latin: string) => ESPECES.find(([r]) => r.test(latin))?.[1] ?? latin;

/** Familles des contaminants mesurés dans les coquillages, hors métaux. */
export function familleRocch(code: string): string | null {
  if (/^(PF|FOSA|GENX|ADONA|HFPO)/i.test(code)) return "PFAS";
  if (/^CB\d/.test(code)) return "PCB";
  if (/^PCD[DF]/.test(code)) return "Dioxines et furanes";
  if (/^(BZ|CHRYSEN)/.test(code)) return "Hydrocarbures (HAP)";
  return code === "MS%" ? null : "Autres";
}

export type Mesure = { max: number; moy: number | null; n: number; nq: number; date: string | null };
export function mesureEau(d: Tableau, r: Ligne, k: string): Mesure | null {
  const v = (s: string) => r[d.columns.indexOf(`${k}_${s}`)] ?? null;
  const n = Number(v("n") ?? 0);
  return n ? { max: Number(v("max") ?? 0), moy: v("moy") as number | null, n, nq: Number(v("nq") ?? 0), date: v("date") as string | null } : null;
}

/** Points d'eau publiés à la même position (la moitié des nappes, jusqu'à 29) : un seul reçoit le clic, le plus chargé d'abord. */
export function memeEndroit(d: Tableau, i: number, k: string): { cle: string; nom: string; max: number | null }[] {
  const [, , lon, lat] = d.rows[i];
  return d.rows
    .filter((r) => r[2] === lon && r[3] === lat)
    .map((r) => ({ cle: String(r[0]), nom: String(r[1]), max: mesureEau(d, r, k)?.max ?? null }))
    .sort((a, b) => (b.max ?? -1) - (a.max ?? -1));
}

export type Trouve = { nom: string; lon: number; lat: number; ligne: number; /** approche au moins jusque-là (9,5 sinon) */ zoomMin?: number };
/** Le point de la carte que désigne une fiche, ou null s'il n'est pas (encore) dans les données chargées. */
export function trouver(r: Releve, d: { terr: TerrLayers; eaux: Tableau | null; masses?: Masses | null; air?: PesticidesAir | null; nh3?: { d: Ammoniac; bache: Bache } | null; azote?: { d: Azote; lichens: Lichens } | null; indus?: Registre | null }): Trouve | null {
  if (r.quoi === "feu") return null; // les feux ont leur propre fichier (feux.ts)
  if (r.quoi === "ammoniac") {
    const c = d.nh3 && carreauDe(d.nh3.bache, r.cle);
    if (!c) return null;
    const [lon, lat] = centreCarreau(c);
    return { nom: d.nh3!.d.departements[c.dep].nom, lon, lat, ligne: c.dep, zoomMin: c.l === 3 ? 6.8 : 8.2 };
  }
  if (r.quoi === "azote") {
    const l = d.azote?.lichens.parCle.get(r.cle);
    return l ? { nom: d.azote!.d.departements[l.dep].nom, lon: l.lon, lat: l.lat, ligne: l.dep, zoomMin: r.cle.startsWith("m") ? 8.6 : 6.6 } : null;
  }
  const { terr } = d;
  if (r.quoi === "masse") {
    const { code, lat, lon } = lireCleMasse(r.cle);
    const m = d.masses?.v[code];
    return m ? { nom: m[0], lon: lon ?? m[1], lat: lat ?? m[2], ligne: -1 } : null;
  }
  if (r.quoi === "pesticides-air") {
    const ligne = d.air?.lieux.findIndex((l) => l.cle === r.cle) ?? -1;
    const l = d.air?.lieux[ligne];
    return l ? { nom: l.nom, lon: l.lon, lat: l.lat, ligne } : null;
  }
  if (r.quoi === "baignade") {
    const b = terr.baignade;
    if (!b) return null;
    const [n, i, x, y] = ["nom", "insee", "lon", "lat"].map((c) => b.columns.indexOf(c));
    const ligne = b.rows.findIndex((l) => cleBaignade(String(l[i]), String(l[n])) === r.cle);
    const l = b.rows[ligne];
    return l ? { nom: String(l[n]), lon: Number(l[x]), lat: Number(l[y]), ligne } : null;
  }
  if (r.quoi === "navires") {
    const ligne = terr.navires ? ligneNavires(terr.navires, r.cle) : -1;
    if (!terr.navires || ligne < 0) return null;
    const l = terr.navires.rows[ligne];
    const [lon, lat] = centreMaille(l);
    return { nom: nomMaille(l), lon, lat, ligne };
  }
  if (r.quoi === "ges") {
    const g = terr.ges && !isAbsent(terr.ges) ? terr.ges : null;
    const l = g && territoireGes(g, r.cle);
    return l ? { nom: l[1], lon: l[2], lat: l[3], ligne: 0 } : null;
  }
  if (r.quoi === "evolution") {
    const e = terr["carte/evolution"];
    const ligne = e && !isAbsent(e) ? rangEvolution(e, r.cle) : -1;
    if (!e || isAbsent(e) || ligne < 0) return null;
    const [, nom, , lon, lat] = ligneEvolution(e, ligne).r;
    return { nom, lon, lat, ligne };
  }
  if (r.quoi === "mines") return terr.mines ? trouverMine(terr.mines, r.cle) : null;
  const t = r.quoi === "littoral" ? terr.rocch : r.quoi === "chlordecone" ? terr.chlordecone : r.quoi === "steu" ? terr.steu : r.quoi === "plages" ? terr.plages : r.quoi === "medicaments" ? terr.medicaments : r.quoi === "dechets" ? terr.dechets : r.quoi === "metaux" ? terr.metaux : r.quoi === "usine" ? (d.indus as Tableau | null | undefined) : r.quoi === "algues" ? terr.algues : r.quoi === "radio" ? terr.radio : d.eaux;
  if (!t || isAbsent(t)) return null;
  const [x, y] = [t.columns.indexOf("lon"), t.columns.indexOf("lat")];
  const rows = t.rows as unknown as Ligne[];
  const ligne = rows.findIndex((l) => l[0] === r.cle);
  const l = rows[ligne];
  return l ? { nom: String(l[t.columns.indexOf("nom")] ?? l[1]), lon: Number(l[x]), lat: Number(l[y]), ligne } : null;
}

/** Une fiche de mine : secteur classé « s:… », site d'uranium « u:… » ou titre minier « t:… ». */
export function trouverMine(d: MinesData, cle: string): Trouve | null {
  const [genre, id] = [cle[0], cle.slice(2)];
  if (genre === "t") {
    const ligne = d.titres.rows.findIndex((t) => t[0] === id);
    if (ligne < 0) return null;
    const [lon, lat] = milieu(contoursMines(d)[ligne][0][0]);
    return { nom: d.titres.rows[ligne][1], lon, lat, ligne };
  }
  const rows = genre === "s" ? d.secteurs.rows : d.uranium.rows;
  const ligne = rows.findIndex((l) => l[0] === id);
  const l = rows[ligne];
  return l ? { nom: l[1], lon: l[2], lat: l[3], ligne } : null;
}
/** Centre de gravité d'un anneau fermé, en degrés. */
function milieu(a: GeoJSON.Position[]): [number, number] {
  let [s, x, y] = [0, 0, 0];
  const [ox, oy] = a[0];
  for (let i = 1; i < a.length; i++) {
    const [px, py, qx, qy] = [a[i - 1][0] - ox, a[i - 1][1] - oy, a[i][0] - ox, a[i][1] - oy];
    const c = px * qy - qx * py;
    s += c;
    x += (px + qx) * c;
    y += (py + qy) * c;
  }
  return s ? [ox + x / (3 * s), oy + y / (3 * s)] : [ox, oy];
}
const dansTitre = (polys: GeoJSON.Position[][][], x: number, y: number) => polys.some(([bord, ...trous]) => dansAnneau(x, y, bord) && !trous.some((t) => dansAnneau(x, y, t)));
/** Titres qui contiennent ce point, du plus petit au plus grand (lignes du fichier). */
export function titresEn(d: MinesData, lon: number, lat: number): number[] {
  const c = contoursMines(d);
  return c.flatMap((polys, i) => (dansTitre(polys, lon, lat) ? [i] : [])).reverse();
}

export const ligneBaignade = (d: PointsData, i: number) => Object.fromEntries(d.columns.map((c, k) => [c, d.rows[i][k]])) as Record<"nom" | "commune" | "insee" | "eau", string> & { qualite: number };

/** Ce que dit d'une commune la carte affichée : en tête de la fiche du lieu, avant l'air et l'eau. */
export type Lecture = { sur: string; titre: string; valeur: string; unite: string; lignes: string[] };
const dansAnneau = (x: number, y: number, a: GeoJSON.Position[]) => {
  let dedans = false;
  for (let i = 0, j = a.length - 1; i < a.length; j = i++) {
    const [[xi, yi], [xj, yj]] = [a[i], a[j]];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dedans = !dedans;
  }
  return dedans;
};
const dansZone = (g: GeoJSON.Geometry, x: number, y: number) =>
  (g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : []).some(([bord, ...trous]) => dansAnneau(x, y, bord) && !trous.some((t) => dansAnneau(x, y, t)));

export function lectureCommune(key: TerrKey, d: TerrLayers, code: string, lieu: { lon: number; lat: number }): Lecture | null {
  const pc = (v: number, n = 1) => `${fmtN(v, n)} %`;
  if (key === "pesticides" && d.pesticides && !isAbsent(d.pesticides)) {
    const p = d.pesticides;
    const r = p.rows.find((l) => l[6].includes(code));
    const base = { sur: "Pesticides achetés", titre: "Ce que montre la colonne" };
    if (!r) return { ...base, valeur: "–", unite: "", lignes: [`Aucun achat publié en ${p.annee} : secret statistique, ou aucune déclaration.`] };
    const rang = p.rows.filter((l) => l[1] > r[1]).length + 1;
    return {
      ...base,
      valeur: fmtN(r[1]),
      unite: "kg par km²",
      lignes: [
        `${fmtKg(r[2])} de substances actives achetées en ${p.annee} au code postal ${r[0].replace(/\+/g, ", ")}${r[6].length > 1 ? `, partagé par ${r[6].length} communes` : ""}.`,
        ...(r[3] ? [`Dont ${fmtKg(r[3])} classées cancérogènes, mutagènes ou toxiques pour la reproduction.`] : []),
        ...(r[4] ? [`Dont ${fmtKg(r[4])} de glyphosate.`] : []),
        `${rang === 1 ? "1er" : `${fmtN(rang)}e`} sur ${fmtN(p.rows.length)} codes postaux, du plus chargé au moins chargé.`,
      ],
    };
  }
  if (key === "ges" && d.ges && !isAbsent(d.ges)) {
    const r = epciParCommune(d.ges).get(code);
    if (!r) return null;
    const [premier, second] = partsGes(r);
    const part = (p: typeof premier) => `${GES_SECTEURS[p.secteur].mot} (${Math.round(p.part * 100)} %)`;
    return {
      sur: "Gaz à effet de serre",
      titre: "Ce qu'émet l'intercommunalité",
      valeur: fmtN(somme(r[7]) / 1000),
      unite: `milliers de tonnes en ${d.ges.annee}`,
      lignes: [`${r[1]} : ${fmtTonnes(somme(r[7]))} en équivalent CO₂.`, `D'abord : ${part(premier)}, puis ${part(second)}.`, "C'est une estimation, qui ne vaut pas à l'échelle d'une seule commune."],
    };
  }
  if (isArtif(key) && d.artif && !isAbsent(d.artif)) {
    const [ha, part, ocs, imp] = d.artif.v[code] ?? [];
    if (ha == null && ocs == null) return null;
    const [a, b] = d.artif.periode;
    return {
      sur: "Artificialisation",
      titre: "Le sol consommé",
      valeur: ha == null ? "–" : fmtN(ha, ha < 10 ? 1 : 0),
      unite: `hectares depuis ${a}`,
      lignes: [
        ...(ha != null ? [`${part != null ? `${pc(part, 2)} de la commune` : "Consommés"} entre ${a} et ${b}${ha >= 1 ? `, soit ${fmtN(ha / FOOT_HA)} terrains de football` : ""}.`] : []),
        ...(ocs != null ? [`Sol déjà artificialisé : ${pc(ocs)}.`] : []),
        ...(imp != null ? [`Sol imperméabilisé : ${pc(imp)}.`] : []),
      ],
    };
  }
  if (key === "niveau" && d.niveau_vie) {
    const n = d.niveau_vie;
    const r = n.rows.find((l) => l[0] === code) ?? n.villes.find((l) => l[0] === code);
    const base = { sur: "Niveau de vie et pollution", titre: "Ce que montre la maison" };
    if (!r) return { ...base, valeur: "–", unite: "", lignes: ["L'Insee ne publie pas le niveau de vie de cette commune : trop peu d'habitants, ou hors de métropole."] };
    const l = ligneNiveau(n, r);
    return {
      ...base,
      valeur: `${fmtN(l.niveau)} €`,
      unite: `par personne et par an, médiane ${n.annee}`,
      lignes: [
        `Groupe ${NIVEAU_MOTS[niveauClasse(n, l.niveau)]} : ${niveauBornes(n, niveauClasse(n, l.niveau))}.`,
        `Mairie à ${l.seveso < 1 ? "moins de 1" : fmtN(l.seveso, l.seveso < 10 ? 1 : 0)} km du site Seveso le plus proche.`,
        ...(l.no2 == null ? [] : [`Air : ${fmtN(l.no2, 1)} µg/m³ de NO₂ en moyenne ${n.annees_air.join("-")}, ${l.no2 > NIVEAU_NO2 ? "au-dessus" : "en dessous"} du repère de l'OMS (${NIVEAU_NO2}).`]),
        "La moitié des habitants vit avec moins que la médiane, l'autre avec plus.",
      ],
    };
  }
  if (key === "radon" && d.radon) {
    const v = d.radon.v[code];
    if (!v) return null;
    return {
      sur: "Radon",
      titre: "Ce que dégage la roche",
      valeur: String(v),
      unite: `sur 3 · potentiel ${RADON_LABELS[v].toLowerCase()}`,
      lignes: [v === 3 ? "Une mesure du radon est recommandée dans les logements." : "Le niveau d'un logement dépend aussi de son aération et de ses fondations.", "C'est un classement de la commune, pas une mesure."],
    };
  }
  if (key === "nitrates" && d.nitrates_zv && !isAbsent(d.nitrates_zv)) {
    const z = d.nitrates_zv.features.find((f) => dansZone(f.geometry, lieu.lon, lieu.lat))?.properties;
    return {
      sur: "Zones vulnérables aux nitrates",
      titre: "Le classement de ce lieu",
      valeur: z ? "Classé" : "Hors zone",
      unite: z ? `bassin ${z.bassin}` : "",
      lignes: z
        ? ["L'épandage d'engrais azotés y est encadré par un programme d'action obligatoire.", ...(z.maj ? [`Délimitation mise à jour le ${jour(String(z.maj))}.`] : [])]
        : ["Aucun programme d'action obligatoire contre les nitrates à cet endroit."],
    };
  }
  if (isLum(key) && d.lumiere && !isAbsent(d.lumiere)) {
    const r = d.lumiere.v[code];
    if (!r || r[0] == null) return null;
    const { annees } = d.lumiere;
    return {
      sur: "Lumière la nuit",
      titre: "Ce que la commune envoie au ciel",
      valeur: fmtN(r[0], r[0] < 10 ? 2 : 1),
      unite: `nW/cm²/sr en ${annees[annees.length - 1]}`,
      lignes: [...(r[1] != null ? [`${r[1] > 0 ? "+" : "−"}${fmtN(Math.abs(r[1]))} % depuis ${annees[0]}.`] : []), ...(PRATIQUE[r[2]] ? [`Éclairage public : ${PRATIQUE[r[2]].label.toLowerCase()}.`] : [])],
    };
  }
  if (key === "casias" && d.casias) {
    const [n, , km2] = d.casias.v[code] ?? [0, 0, 0];
    return {
      sur: "Anciens sites industriels",
      titre: "Ce que le sol a porté",
      valeur: fmtN(n),
      unite: n > 1 ? "anciens sites recensés" : "ancien site recensé",
      lignes: [...(n && km2 ? [`Soit ${fmtN(n / km2, 2)} par km².`] : []), "Un site recensé n'est pas forcément pollué."],
    };
  }
  return null;
}

/** 2025-08-04 → 04/08/2025 */
export const jour = (t: string) => t.slice(0, 10).split("-").reverse().join("/");
