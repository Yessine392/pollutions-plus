// Thème « papier » : fond clair en relief et palettes d'encre, d'après les cinq cartes validées le 23 décembre 2026.
//
// Les rendus (scripts/rendus, Blender et Skia) sont des tuiles d'images servies par le site :
//   papier       le fond de toutes les vues : relief d'argile, terre crème, voisins en retrait ;
//   artif        piles de blocs sur une motte de terre ;
//   radon, zones  socle soulevé par classe de radon, plateau labouré des zones vulnérables aux nitrates ;
//   baignade     une perle par site ; littoral : une éprouvette par point de suivi des coquillages ;
//   plages       les déchets de chaque plage suivie, flottant au large : un objet vaut 20 déchets pour 100 m ;
//   steu         un bassin rond par station d'épuration, son volume suit la pollution reçue ;
//   medicaments  la France en plaquette d'aluminium, une gélule par alvéole de 34 × 25 km ;
//   dechets      une butte en couches par décharge, une cheminée par incinérateur (vue Industrie) ;
//   mines        la roche ouverte en géode sous les anciens titres miniers, un cristal par minerai ;
//   algues       une feuille d'ulve par secteur breton d'échouage, cent fois la surface mesurée ;
//   radio        une gerbe de traces par balise de radioactivité, une trace par nanosievert par heure ;
//   pesticides   colonnes hexagonales ; nuit : lumière restante (or) et éteinte (bleu) ;
//   nappes-*     la France creusée en terrasses, transparente hors du bloc, en clair et en foncé (-sombre) ;
//   puits-*      un puits par maille de 17,5 km, rempli jusqu'à la valeur mesurée, plein au repère ;
//   masses-*     une étendue d'eau par nappe, dans ses contours officiels ;
//   billes       une bille par accident industriel, sur son propre sol, opaque en clair comme en foncé ;
//   rivieres-*   faisceaux de fils, transparents, un jeu par polluant ;
//   rouille      la tôle d'acier des anciens sites industriels, rongée selon leur nombre au km² ;
//   carton       un trou par commune devant une lampe, bouché de la part de lumière disparue ;
//   buvard       une goutte d'encre par grappe de sols pollués, un anneau par famille de polluants (vue Industrie) ;
//   briques      une brique par site du plastique, une noire par accident (vue Industrie) ;
//   *-sombre     les mêmes, transparents et aux couleurs de la nuit, posés sur le socle foncé (socle.ts).
// Ils portent la carte jusqu'à l'échelle d'une région, puis s'effacent devant les mêmes volumes dessinés en
// direct, qui s'adaptent à l'échelle : volumesPres.ts, plateaux.ts et, pour les nappes, strateLayer.ts. Les strates de l'air, elles, sont calculées en direct (strateLayer.ts).
import { bulleGoutte, bullePile } from "./cinqTeintes.ts";
import { deplier, indexer, type Colonnes } from "./colonnes.ts";
import { MEDIC_CLASSES, fmtMedic, medicClass } from "./medicaments.ts";
import { ALGUES_MILIEUX, BAIGNADE_Q, STEU_ETATS, type Algues } from "./territoire.ts";
import { OBJETS, contourObjet, type RenduPlages } from "./plages.ts";
import type { ExpressionSpecification, GeoJSONSource, Map as MLMap } from "maplibre-gl";
import { AIR_COLORS, encrePapier } from "./pollutants.ts";

export const PAPIER = "#ece8df"; // même valeur que dans scripts/rendus/base.py
export const NUIT = "#080c18";
/** Les trois visages des nappes : la France creusée, les puits, les nappes par leur nom */
export type GenreNappe = "nappes" | "puits" | "masses";
type NappeId = `${GenreNappe}-${"no3" | "ades" | "pfas"}`;
const NAPPES: NappeId[] = (["nappes", "puits", "masses"] as const).flatMap((g) => (["no3", "ades", "pfas"] as const).map((p): NappeId => `${g}-${p}`));
/** « ges » et « tissu » n'ont pas d'image : ballons (volumesPres.ts) et étoffe (tissuLayer.ts) sont dessinés en direct à tous les zooms */
export type RenduId = "ges" | "tissu" | "rouille" | "carton" | "buvard" | "briques" | "pesticides" | "artif" | "radon" | "baignade" | "littoral" | "plages" | "steu" | "radio" | "medicaments" | "algues" | "mines" | "zones" | "nuit" | "billes" | "dechets" | "rivieres-no3" | "rivieres-gly" | "rivieres-ampa" | NappeId;
const RENDUS: RenduId[] = ["pesticides", "artif", "radon", "baignade", "littoral", "plages", "steu", "medicaments", "mines", "algues", "radio", "zones", "nuit", "billes", "dechets", "rouille", "carton", "buvard", "briques", "rivieres-no3", "rivieres-gly", "rivieres-ampa", ...NAPPES];
/** Emprise des tuiles (ouest, sud, est, nord), imprimée par `tuiler` */
export const EMPRISE: [number, number, number, number] = [-7.99, 40.38, 12.56, 52.23];

/** Encre des rivières : rapport au repère → couleur (mêmes paliers que scripts/rendus/rivieres.py) */
export const RIVIERE_PAPIER: [number, [number, number, number]][] = [
  [0, [31, 79, 160]],
  [0.1, [44, 127, 196]],
  [0.2, [79, 176, 207]],
  [0.32, [156, 207, 180]],
  [0.44, [240, 203, 92]],
  [0.6, [240, 152, 58]],
  [0.8, [223, 75, 46]],
  [1, [195, 32, 58]],
  [1.5, [126, 15, 58]],
];

/** Les mêmes paliers en foncé : bleu quand l'eau est claire, braise puis rose au-dessus du repère */
export const RIVIERE_SOMBRE: [number, [number, number, number]][] = [
  [0, [47, 95, 158]],
  [0.1, [46, 143, 214]],
  [0.2, [56, 189, 248]],
  [0.32, [127, 227, 224]],
  [0.44, [216, 238, 154]],
  [0.6, [251, 191, 36]],
  [0.8, [251, 122, 60]],
  [1, [244, 63, 94]],
  [1.5, [255, 95, 162]],
];

/** NO₂ satellite : treize niveaux (µmol/m²), resserrés sur les campagnes, espacés sur les villes */
export const SAT_NIVEAUX = [22, 26, 30, 35, 41, 48, 56, 66, 80, 100, 130, 170, 215];
const SAT_PAPIER = ["#F6F0EC", "#F0E3E6", "#E9D3E2", "#DFBFE0", "#D2A8DE", "#C190DB", "#AB77D6", "#925FCE", "#784AC2", "#5E39B0", "#472B97", "#33207A", "#22175A", "#120D38"];

/** Quatorze feuilles ; en foncé, elles reprennent le dégradé de l'air (et sa version pour daltoniens) */
export const couleursSat = () =>
  encrePapier()
    ? SAT_PAPIER
    : SAT_PAPIER.map((_, i, l) => {
        const x = (i / (l.length - 1)) * (AIR_COLORS.length - 1);
        const k = Math.min(Math.floor(x), AIR_COLORS.length - 2);
        return `#${AIR_COLORS[k].map((c, j) => Math.round(c + (AIR_COLORS[k + 1][j] - c) * (x - k)).toString(16).padStart(2, "0")).join("")}`;
      });

/** Billes des accidents : gravité 0 à 4 et plus (mêmes teintes que scripts/rendus/billes.py) */
export const BILLES = {
  papier: ["#F7CB2D", "#F0861F", "#D92B26", "#8C1234", "#17131A"],
  sombre: ["#E0A233", "#FB7A2C", "#F43F5E", "#E03AD0", "#FFF3DC"],
};

export const PEST_PAPIER = { seuils: [0, 40, 100, 200, 350, 600, 1000, 1800], couleurs: ["#F4EBD3", "#F2DCA6", "#EFBE6C", "#E98F4A", "#DD5A41", "#B92A4B", "#7A1650", "#3D0B3C"] };
export const PEST_SOMBRE: typeof PEST_PAPIER = { seuils: PEST_PAPIER.seuils, couleurs: ["#1E2A3D", "#3A2A52", "#5E2F70", "#8B3A8F", "#D9556B", "#F07F50", "#F8B544", "#FDE047"] };

/** Potentiel radon : hauteur et couleur du socle, par classe (scripts/rendus/radon.py) */
export const RADON_SOCLE = { papier: ["#F3ECDD", "#EBB48A", "#A3263F"], sombre: ["#46536F", "#C98A3E", "#BE1A3C"] };

/** Sols consommés : part du sol bâtie depuis 2011 à 15 km à la ronde (%), mêmes paliers que scripts/rendus/artif.py */
export const ARTIF_BLOCS = {
  seuils: [0.2, 0.5, 0.9, 1.5, 2.4, 4],
  papier: ["#F3E3C8", "#EBC79C", "#DE9A68", "#C8603F", "#972F2E", "#541628"],
  sombre: ["#5B7D48", "#A2A557", "#D6B46A", "#E9906A", "#F3B9A0", "#FBF4EA"],
};

/** Nappes creusées : la surface puis les neuf paliers (mêmes valeurs que scripts/rendus/nappes.py). Le bleu dirait
 *  une réserve d'eau : on descend du soufre au rouge puis au noir (en foncé, vers la braise). */
export const NAPPES_CREUX = {
  papier: ["#F3F1E8", "#EFF0BE", "#E6E77A", "#DED23A", "#E0A92A", "#DB7C27", "#C24E27", "#98292E", "#5E1433", "#280A22"],
  sombre: ["#2A3040", "#3A3F3E", "#54543A", "#7B7431", "#A8912A", "#D09A28", "#E8842A", "#F05F2C", "#F03A32", "#FF2F4A"],
  perle: "#E0FF2E",
  seuils: { nno3: [4, 8, 12, 16, 20, 25, 30, 40, 50], ades: [0.002, 0.005, 0.01, 0.015, 0.02, 0.03, 0.045, 0.07, 0.1], npfas: [0.002, 0.005, 0.01, 0.015, 0.02, 0.03, 0.045, 0.07, 0.1] },
};
export type NappeKey = keyof typeof NAPPES_CREUX.seuils;
/** Puits et nappes nommées : l'eau, du plus pâle au plus chargé, mêmes paliers (scripts/rendus/puits.py) */
export const NAPPES_EAU = {
  papier: ["#CFEAE6", "#DDEFC4", "#E9EA84", "#E6D43E", "#E5AE2C", "#DE8128", "#C75127", "#A62B33", "#7A1740", "#45103A"],
  sombre: ["#5E6F6C", "#87946F", "#B9BE62", "#DDC93C", "#EDAF34", "#F28A2E", "#F2632E", "#EE3F44", "#D92E6E", "#FF6FB5"],
};
/** Sol nu d'une nappe qui a moins de trois points de mesure (scripts/rendus/masses.py) */
export const NAPPES_SOL = { papier: "#F4F0E6", sombre: "#3B4966" };
export const renduNappe = (k: NappeKey, genre: GenreNappe = "nappes"): RenduId => `${genre}-${k === "nno3" ? "no3" : k === "npfas" ? "pfas" : "ades"}`;
export const genreNappe = (id: RenduId | null) => (NAPPES.includes(id as NappeId) ? (id!.split("-")[0] as GenreNappe) : null);

const zoom = (...p: number[]) => ["interpolate", ["linear"], ["zoom"], ...p] as unknown as ExpressionSpecification;
/** Au-delà, les rendus ont laissé la place aux couches vectorielles */
export const ZOOM_RENDU = 8.4;
const FONDU: Record<string, ExpressionSpecification> = {
  papier: zoom(8, 1, 9.4, 0),
  opaque: zoom(7.6, 1, ZOOM_RENDU, 0),
  rivieres: zoom(7.4, 1, ZOOM_RENDU, 0),
};

/** Dossier des tuiles : la nuit n'a qu'un jeu, déjà noir */
const jeu = (id: RenduId) => (encrePapier() || id === "nuit" ? id : `${id}-sombre`);
const source = (id: string, maxzoom = 8, tileSize = 512) => ({
  type: "raster" as const,
  tiles: [`${window.location.origin}/data/rendus/${id}/{z}/{x}/{y}.webp`],
  tileSize,
  minzoom: 3,
  maxzoom,
  bounds: EMPRISE,
  attribution: "Rendu © Pollutions+",
});

/** Le fond papier, sous toutes les données : à appeler avant la première d'entre elles. */
export function poserPapier(map: MLMap, before: string | undefined) {
  map.addSource("papier", source("papier"));
  map.addLayer({ id: "papier", type: "raster", source: "papier", maxzoom: 9.4, layout: { visibility: "none" }, paint: { "raster-opacity": FONDU.papier, "raster-fade-duration": 200 } }, before);
}

/** Les rendus, au-dessus des aplats et de l'ombrage ; une couche masquée ne demande aucune tuile. */
export function poserRendus(map: MLMap, before: string | undefined) {
  for (const id of RENDUS) {
    // tuiles des nappes : 512 px affichés en 256, pour des terrasses nettes sur écran dense (elles sont légères) ;
    // atrazine et PFAS, aux formes larges, s'arrêtent au zoom 7
    const nappe = genreNappe(id) !== null;
    map.addSource(`rendu-${id}`, source(jeu(id), nappe && !id.endsWith("no3") ? 7 : 8, nappe ? 256 : 512));
    map.addLayer(
      {
        id: `rendu-${id}`,
        type: "raster",
        source: `rendu-${id}`,
        maxzoom: ZOOM_RENDU,
        layout: { visibility: "none" },
        paint: { "raster-opacity": id.startsWith("rivieres") ? FONDU.rivieres : FONDU.opaque, "raster-fade-duration": 250 },
      },
      before,
    );
  }
  // la colonne survolée, seule, cernée et éclaircie
  map.addSource("rendu-colonne", { type: "geojson", data: VIDE });
  map.addLayer({ id: "rendu-colonne", type: "fill", source: "rendu-colonne", maxzoom: ZOOM_COLONNES, paint: { "fill-color": "#fff", "fill-opacity": 0.22, "fill-antialias": false } }, before);
  map.addLayer({ id: "rendu-colonne-trait", type: "line", source: "rendu-colonne", maxzoom: ZOOM_COLONNES, layout: { "line-join": "round" }, paint: { "line-color": encrePapier() ? "#2a1630" : "#ffffff", "line-width": 1.6 } }, before);
}

const VIDE: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };
/** Jusqu'ici on lit les colonnes ; au-delà, les communes */
export const ZOOM_COLONNES = 7.9;

type Volume = "pesticides" | "artif" | "baignade" | "littoral" | "plages" | "steu" | "medicaments" | "dechets" | "algues" | "radio" | "buvard" | "briques";
const VOLUMES: Volume[] = ["pesticides", "artif", "baignade", "littoral", "plages", "steu", "medicaments", "dechets", "algues", "radio", "buvard", "briques"];
export type Survol = { html: string; /** groupe de sites d'une goutte ou d'une pile : le clic l'approche, ou ouvre son seul site */ groupe?: { lonlat: [number, number]; seul: "sol" | "plastique" | null }; commune?: { code: string; nom: string }; /** point de mesure que représente le volume : sa fiche s'ouvre au clic */ point?: { quoi: "baignade"; nom: string; insee: string } | { quoi: "littoral"; nom: string; lonlat: [number, number] } | { quoi: "steu" | "medicaments"; code: string } | { quoi: "dechets"; code: string } | { quoi: "algues"; code: string } | { quoi: "plages"; code: string } | { quoi: "radio"; code: string } };
const FICHE = `<div style="opacity:.72;font-size:11px;margin-top:3px">Cliquer : la fiche des relevés</div>`;
type Lot = { col: Colonnes; lire: (i: number) => Survol };
const lots: Partial<Record<Volume, Lot | "attente">> = {};
let volume: Volume | null = null;

const nb = (v: number) => v.toLocaleString("fr-FR");
const sous = (t: string) => `<div style="opacity:.8;font-size:12px">${t}</div>`;
const PRES = `<div style="opacity:.72;font-size:11px;margin-top:3px">Approchez pour lire commune par commune</div>`;
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

function lotPesticides(d: { rows: [number | null, [number, number], number[]][] }): Lot {
  return {
    col: indexer(d.rows.map((r) => r[2])),
    lire: (i) => {
      const v = d.rows[i][0];
      return { html: `<div>${v == null ? "Pas d'achat publié" : `${nb(v)} kg/km²`}</div>${sous(v == null ? "secret statistique ou aucune déclaration" : "de pesticides achetés dans l'année, moyenne sur 45 km²")}${PRES}` };
    },
  };
}

function lotArtif(d: { case_km: number; noms: [string, string][]; rows: [number, number, number, number[]][] }): Lot {
  return {
    col: indexer(d.rows.map((r) => deplier(r[3]))),
    lire: (i) => {
      const [ha, logements, k] = d.rows[i];
      const [code, nom] = d.noms[k];
      return {
        html: `<div style="font-weight:600">Vers ${esc(nom)}</div><div>${nb(ha)} hectares consommés</div>${sous(`depuis 2011, sur ${nb(d.case_km ** 2)} km², dont ${logements} % pour des logements`)}${PRES}`,
        commune: { code, nom },
      };
    },
  };
}

function lotBaignade(d: { rows: [string, string, string, string, number, number[]][] }): Lot {
  return {
    col: indexer(d.rows.map((r) => deplier(r[5]))),
    lire: (i) => {
      const [nom, commune, code, eau, q] = d.rows[i];
      const { label, color } = BAIGNADE_Q[q] ?? BAIGNADE_Q[0];
      return {
        html: `<div style="font-weight:600">${esc(nom)}</div>${sous(`${esc(commune)} · ${eau === "mer" ? "eau de mer" : "eau douce"}`)}<div>Qualité : <span style="display:inline-block;width:8px;height:8px;border-radius:9px;background:${color}"></span> <b>${label.toLowerCase()}</b></div>${FICHE}`,
        commune: { code, nom: commune },
        point: { quoi: "baignade", nom, insee: code },
      };
    },
  };
}

function lotLittoral(d: { rows: [string, number, "CD" | "PB", number, number, number[]][] }): Lot {
  return {
    col: indexer(d.rows.map((r) => deplier(r[5]))),
    lire: (i) => {
      const [nom, part, metal, lon, lat] = d.rows[i];
      return {
        html: `<div style="font-weight:600">${esc(nom)}</div><div>${nb(Math.round(part * 100))} % du maximum autorisé</div>${sous(`${metal === "CD" ? "cadmium" : "plomb"} dans les moules ou les huîtres`)}${FICHE}`,
        point: { quoi: "littoral", nom, lonlat: [lon, lat] },
      };
    },
  };
}

function lotSteu(d: { annee: number; rows: [string, string, string, number, number | null, number, number[]][] }): Lot {
  return {
    col: indexer(d.rows.map((r) => deplier(r[6]))),
    lire: (i) => {
      const [code, nom, commune, etat, charge, capacite] = d.rows[i];
      const { label, color } = STEU_ETATS[etat];
      return {
        html: `<div style="font-weight:600">${esc(nom)}</div>${sous(esc(commune))}<div><span style="display:inline-block;width:8px;height:8px;border-radius:9px;background:${color}"></span> Rejets en ${d.annee} : <b>${label}</b></div>${sous(charge ? `Reçoit jusqu'à la pollution de ${nb(charge)} habitants` : `Taille : ${nb(capacite)} équivalents-habitants`)}${FICHE}`,
        point: { quoi: "steu", code },
      };
    },
  };
}

/** Un objet flottant sous le pointeur : sa plage, et ce que lui-même représente. */
function lotPlages(d: RenduPlages): Lot {
  return {
    col: indexer(d.rows.map((r) => contourObjet(r[3], r[4], d.objet_km))),
    lire: (i) => {
      const [p, f] = d.rows[i];
      const [code, nom, commune, mediane] = d.plages[p];
      return { html: bulleObjet({ nom, commune, mediane, famille: OBJETS[d.familles[f]].label, part: d.part }), point: { quoi: "plages", code } };
    },
  };
}
/** Bulle d'un objet flottant, la même de loin et de près. */
export const bulleObjet = (o: { nom: string; commune: string; mediane: number; famille: string; part: number }) =>
  `<div style="font-weight:600">${esc(o.nom)}</div>${sous(esc(o.commune))}<div><b>${nb(Math.round(o.mediane))}</b> déchets pour 100 m, relevé médian</div>${sous(`Cet objet : ${o.part} déchets, ${esc(o.famille.charAt(0).toLowerCase() + o.famille.slice(1))}`)}${FICHE}`;

function lotMedicaments(d: { rows: [number | null, number | null, string[], number[]][] }): Lot {
  return {
    col: indexer(d.rows.map((r) => deplier(r[3]))),
    lire: (i) => {
      const [n8, total, points] = d.rows[i];
      const nb8 = n8 == null ? "" : n8.toLocaleString("fr-FR", { maximumFractionDigits: 1 });
      return {
        html:
          `<div style="font-weight:600">${n8 == null ? "Analyses trop peu sensibles ou incomplètes" : n8 ? `${nb8} médicament${n8 >= 2 ? "s" : ""} sur 8 par prélèvement` : "Aucun des huit médicaments, le plus souvent"}</div>` +
          `<div><span style="display:inline-block;width:8px;height:8px;border-radius:9px;background:${MEDIC_CLASSES[medicClass(n8)].color}"></span> ${n8 == null ? "impossible de comparer aux autres" : `${fmtMedic(total ?? 0)} en tout`}</div>` +
          sous(points.length > 1 ? `Médiane de ${points.length} points de mesure sur 34 × 25 km` : "Un seul point de mesure sur 34 × 25 km") +
          `<div style="opacity:.72;font-size:11px;margin-top:3px">Cliquer : la fiche du point${points.length > 1 && n8 != null ? " le plus chargé" : ""}</div>`,
        point: { quoi: "medicaments", code: points[0] },
      };
    },
  };
}

/** Sa bulle vient des données de la carte (dechetsHtml) : l'image n'apporte que la silhouette de chaque site. */
function lotDechets(d: { rows: [string, number[]][] }): Lot {
  return { col: indexer(d.rows.map((r) => deplier(r[1]))), lire: (i) => ({ html: "", point: { quoi: "dechets", code: d.rows[i][0] } }) };
}

function lotAlgues(d: { rows: [string, string, Algues["milieu"], number, number, number[]][] }): Lot {
  return {
    col: indexer(d.rows.map((r) => deplier(r[5]))),
    lire: (i) => {
      const [code, nom, milieu, ha, depuis] = d.rows[i];
      const m = ALGUES_MILIEUX[milieu];
      return {
        html: `<div style="font-weight:600">${esc(nom)}</div><div><span style="display:inline-block;width:8px;height:8px;border-radius:9px;background:${m.color}"></span> <b>${nb(ha)} hectares</b> d'algues échouées</div>${sous(`${m.mesure}, depuis ${depuis}`)}${FICHE}`,
        point: { quoi: "algues", code },
      };
    },
  };
}

// les mesures changent chaque semaine, le dessin chaque trimestre : la bulle est écrite par PollutionMap, d'après le code
function lotRadio(d: { rows: [string, number[]][] }): Lot {
  return { col: indexer(d.rows.map((r) => deplier(r[1]))), lire: (i) => ({ html: "", point: { quoi: "radio", code: d.rows[i][0] } }) };
}

const milieu = (c: [number, number][]): [number, number] => [0, 1].map((k) => c.reduce((s, p) => s + p[k], 0) / c.length) as [number, number];
const themeRendu = () => (encrePapier() ? "papier" : "sombre");
/** Un site est posé au pied de sa pile, au milieu de sa goutte. */
function lotBuvard(d: { rows: [number, number[], string, number[]][] }): Lot {
  const col = indexer(d.rows.map((r) => deplier(r[3])));
  return {
    col,
    lire: (i) => {
      const [n, parts, commune] = d.rows[i];
      const titre = n > 1 ? `${nb(n)} sites pollués autour de ${commune}` : `Un site pollué à ${commune}`;
      return { html: bulleGoutte({ sites: n, parts, titre, theme: themeRendu(), separable: n > 1 }), groupe: { lonlat: milieu(col.contour(i).slice(1)), seul: n > 1 ? null : "sol" } };
    },
  };
}
function lotBriques(d: { rows: [number[], number, string, string, number[]][] }): Lot {
  const col = indexer(d.rows.map((r) => deplier(r[4])));
  return {
    col,
    lire: (i) => {
      const [parts, accidents, commune] = d.rows[i];
      const n = parts.reduce((s, v) => s + v, 0);
      const c = col.contour(i);
      const sud = Math.min(...c.map((p) => p[1]));
      return { html: bullePile({ parts, accidents, commune, theme: themeRendu() }), groupe: { lonlat: [milieu(c.slice(1))[0], sud + 0.036], seul: n > 1 ? null : "plastique" } };
    },
  };
}

const LOTS = { pesticides: lotPesticides, artif: lotArtif, baignade: lotBaignade, littoral: lotLittoral, plages: lotPlages, steu: lotSteu, medicaments: lotMedicaments, dechets: lotDechets, algues: lotAlgues, radio: lotRadio, buvard: lotBuvard, briques: lotBriques } as Record<Volume, (d: never) => Lot>;
/** Points exacts qui prennent la suite d'un rendu : cachés tant que celui-ci les remplace */
const POINTS: Partial<Record<Volume, string[]>> = { baignade: ["baignade", "baignade-glow"], littoral: ["rocch", "rocch-glow"], steu: ["steu"], medicaments: ["medic"], dechets: ["dechets"], algues: ["algues"], radio: ["radio"] };

/** Les colonnes se lisent-elles en ce moment (vue en volume, vue d'assez loin) ? */
export const colonnesLisibles = (map: MLMap) => volume !== null && map.getZoom() < ZOOM_COLONNES;

/** Colonne visible en ce point, ou null. */
export function colonneEn(map: MLMap, lon: number, lat: number): (Survol & { i: number; contour: [number, number][] }) | null {
  if (!volume || !colonnesLisibles(map)) return null;
  const lot = lots[volume];
  if (!lot || lot === "attente") return null;
  const i = lot.col.trouver(lon, lat);
  return i < 0 ? null : { i, contour: lot.col.contour(i), ...lot.lire(i) };
}

/** Milieu de chaque colonne lisible en ce moment, pour la viser au clavier. */
export function milieuxColonnes(map: MLMap): [number, number][] {
  // un arrêt par plage, sur son repère (POINTS de clavierCarte.ts), pas un par objet flottant
  if (!volume || volume === "plages" || !colonnesLisibles(map)) return [];
  const lot = lots[volume];
  if (!lot || lot === "attente") return [];
  return Array.from({ length: lot.col.n }, (_, i) => {
    const c = lot.col.contour(i).slice(1); // le premier sommet est répété à la fin
    return [c.reduce((s, p) => s + p[0], 0) / c.length, c.reduce((s, p) => s + p[1], 0) / c.length];
  });
}

/** Cerne une colonne, ou aucune. */
export function cernerColonne(map: MLMap, contour: [number, number][] | null) {
  (map.getSource("rendu-colonne") as GeoJSONSource | undefined)?.setData(
    contour ? { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [contour] } } : VIDE,
  );
}

/** Place de chaque bille à l'écran (scripts/rendus/billes.py) : invisible, elle sert à l'infobulle et au clic. */
export function poserBilles(map: MLMap) {
  map.addSource("billes", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  // rayon en km → pixels : l'échelle double à chaque zoom (latitude moyenne du pays)
  const px = (z: number) => ["*", ["get", "rayon"], (512 * 2 ** z) / (40075 * Math.cos((46.5 * Math.PI) / 180))];
  map.addLayer({
    id: "billes",
    type: "circle",
    source: "billes",
    maxzoom: ZOOM_COLONNES, // au-delà, les tas dessinés en direct répondent eux-mêmes au survol
    layout: { visibility: "none", "circle-sort-key": ["get", "ordre"] },
    paint: { "circle-radius": ["interpolate", ["exponential", 2], ["zoom"], 3, px(3), 9, px(9)] as unknown as ExpressionSpecification, "circle-color": "#000", "circle-opacity": 0 },
  });
}

/** Place de chaque puits à l'écran (scripts/rendus/puits.py) : invisible, elle sert à l'infobulle et au clic. */
export function poserPuits(map: MLMap) {
  map.addSource("puits", { type: "geojson", data: VIDE });
  const px = (z: number) => ["*", ["get", "rayon"], ["/", (512 * 2 ** z) / 40075, ["get", "cos"]]];
  map.addLayer({
    id: "puits",
    type: "circle",
    source: "puits",
    maxzoom: ZOOM_COLONNES, // au-delà, les puits dessinés en direct répondent eux-mêmes au survol
    layout: { visibility: "none" },
    paint: { "circle-radius": ["interpolate", ["exponential", 2], ["zoom"], 3, px(3), 9, px(9)] as unknown as ExpressionSpecification, "circle-color": "#000", "circle-opacity": 0 },
  });
}
export type PuitsLoin = Tableau & { rayon_km: number };
export function puitsGeoJSON(d: PuitsLoin): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: d.rows.map((r) => {
      const p = Object.fromEntries(d.columns.map((c, i) => [c, r[i]])) as { lon: number; lat: number };
      return { type: "Feature", geometry: { type: "Point", coordinates: [p.lon, p.lat] }, properties: { ...p, rayon: d.rayon_km, cos: Math.cos((p.lat * Math.PI) / 180) } };
    }),
  };
}

type Tableau = { columns: string[]; rows: (string | number | null)[][] };
/** Chaque bille reprend la fiche de son accident ; le n° ARIA fait le lien. */
export function billesGeoJSON(d: Tableau, accidents: GeoJSON.FeatureCollection): GeoJSON.FeatureCollection {
  const fiche = new Map(accidents.features.map((f) => [f.properties?.aria, f.properties]));
  const [a, lon, lat, r, o] = ["aria", "lon", "lat", "rayon_km", "ordre"].map((c) => d.columns.indexOf(c));
  return {
    type: "FeatureCollection",
    features: d.rows.flatMap((b) => {
      const p = fiche.get(b[a]);
      return p ? [{ type: "Feature" as const, geometry: { type: "Point" as const, coordinates: [b[lon] as number, b[lat] as number] }, properties: { ...p, rayon: b[r], ordre: b[o] } }] : [];
    }),
  };
}

/** Montre un rendu (ou aucun). */
export function syncRendu(map: MLMap, actif: RenduId | null, papier: boolean) {
  const vis = (id: string, on: boolean) => {
    if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
  };
  vis("papier", papier);
  for (const id of RENDUS) vis(`rendu-${id}`, id === actif);
  const v: Volume | null = VOLUMES.find((x) => x === actif) ?? null;
  if (v !== volume) cernerColonne(map, null);
  volume = v;
  // sous un rendu opaque, l'aplat communal ne se voit pas : ni dessin ni recherche au survol avant le fondu
  if (map.getLayer("tc-fill-fr")) map.setLayerZoomRange("tc-fill-fr", v ? 7.4 : 0, 9);
  // les colonnes foncées sont transparentes : l'aplat ne monte qu'à mesure qu'elles s'effacent
  if (map.getLayer("tc-fill-fr")) map.setPaintProperty("tc-fill-fr", "fill-opacity", v === "pesticides" && !encrePapier() ? zoom(7.6, 0, ZOOM_RENDU, 0.85) : 0.85);
  // tôle, carton et étoffe portent eux-mêmes les communes : l'aplat reste, transparent, pour la bulle et le clic ; pas
  // outre-mer, que ces rendus ne couvrent pas
  const nu = actif === "rouille" || actif === "carton" || actif === "tissu";
  if (nu) {
    map.setPaintProperty("tc-fill-fr", "fill-opacity", ["case", ["all", [">=", ["id"], 97000], ["<", ["id"], 98000]], 0.85, 0]);
    map.setPaintProperty("tc-fill", "fill-opacity", ["case", ["==", ["slice", ["to-string", ["get", "code_insee"]], 0, 2], "97"], 0.85, 0]);
  } else if (map.getLayer("tc-fill")) map.setPaintProperty("tc-fill", "fill-opacity", 0.85);
  if (map.getLayer("tc-line")) map.setPaintProperty("tc-line", "line-opacity", actif === "tissu" ? 0.45 : nu ? 0 : 1);
  for (const [x, ids] of Object.entries(POINTS)) for (const id of ids) if (map.getLayer(id)) map.setLayerZoomRange(id, x === v ? ZOOM_COLONNES : 0, 24);
  if (!v || lots[v]) return;
  lots[v] = "attente";
  void fetch(`/data/rendus/${v}.json`)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .then((d) => {
      lots[v] = LOTS[v](d as never);
    })
    .catch(() => {
      delete lots[v]; // nouvel essai au prochain passage sur la vue
    });
}
