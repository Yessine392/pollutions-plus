// Couches MapLibre de la vue Territoire. Séparé de territoire.ts pour que la bibliothèque de carte
// (plus de 1 Mo) ne fasse pas partie du JavaScript chargé avant l'affichage de la page.
import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource } from "maplibre-gl";
import type { Groupe } from "./maison.ts";
import { colonneEn, colonnesLisibles } from "./papier.ts";
import { PLAGES_CLASSES, lignePlage, plageClass, type PlagesData } from "./plages.ts";
import { encrePapier } from "./pollutants.ts";
import { epciParCommune, fmtTonnes, GES_SECTEURS, partsGes, somme, type GesData, type GesDep, type GesEpci } from "./ges.ts";
import { cernerApprox, positionHTML } from "./positions.ts";
import { MEDIC_CLASSES, type MedicData, fmtMedic, ligneMedic, medicClass, plusTrouvees } from "./medicaments.ts";
import { espece, ligneBaignade, titresEn, trouverMine } from "./releves.ts";
import { teinteRampe } from "./volumes.ts";
import { METAUX, depasse, fmtTeneur, mesureMetal, pxParKm, type Coulee } from "./metaux.ts";
import { ecart, fmtEcart, type EvolutionData, type LigneEvolution, milieuEvolution, motEcart, nomPoint, PORTEE_KM, rayonPlat, teinteEcart, type Vise } from "./evolution.ts";
import { encre } from "./theme.ts";
import { EVOLUTION_KEYS, isEvolution, type EvolutionKey, METAUX_KEYS, isMetal, type MetalKey, type MetauxData, BRUIT_KEYS, BRUIT_TUILES, BRUIT_ZOOM_VRAI, bruitClasses, BRUIT_OMS, type BruitKey, isBruitNuit, ROCCH_CLASSES, ROCCH_NC, rocchClass, rocchRatio, teneurHumide, type RocchData, ALGUES_MILIEUX, ligneAlgues, type AlguesData, type AlguesGrille, STEU_ETATS, ligneSteu, steuEtat, type SteuData, CLASSES_MINE, MINERAIS, contoursMines, type MinesData, RADIO_RAMPE, ligneRadio, radioSol, type RadioData, ARTIF_RAMP, EVOL_RAMP, FOOT_HA, isArtif, isLum, LUM_RAMP, PRATIQUE, BAIGNADE_Q, BIV_COLORS, CHLORD_CLASSES, ZV_COLOR, chlordClass, isAbsent, type Biv, type PestData, type PointsData, RADON_LABELS, type TerrKey, type TerrLayers, bivExprs, bivariate, classify, comCode, communeValues, esc, fillExprs, fmtKg, fmtN, isBiv, type LigneNiveau, type NiveauData, ligneNiveau, niveauClasse, NIVEAU_COULEURS, NIVEAU_KM, NIVEAU_MOTS, NIVEAU_NO2 } from "./territoire";

const FILL_LAYERS = ["tc-fill-fr", "tc-fill", "tc-line"];
const POINT_LAYERS = ["baignade-glow", "baignade", "sis", "chlord-glow", "chlord", "rocch-glow", "rocch", "steu", "plages", "medic", "mines-points", "algues", "radio"];
const POINT_KEYS: TerrKey[] = ["baignade", "nitrates", "chlordecone", "littoral", "steu", "navires", "plages", "medicaments", "mines", "algues", "radio", ...BRUIT_KEYS, ...METAUX_KEYS, ...EVOLUTION_KEYS]; // couches sans aplat communal

/** Ajoute les couches (masquées) ; à appeler une fois le style chargé. Les sources vectorielles
 * « communes-fr » (tuiles statiques du site, jusqu'au zoom 8) et « communes » (tuiles IGN) existent déjà. */
export function addTerritoireLayers(map: maplibregl.Map, beforeId: string | undefined, pointsBefore: string | undefined) {
  map.addLayer(
    {
      id: "tc-fill-fr",
      type: "fill",
      source: "communes-fr",
      "source-layer": "commune",
      layout: { visibility: "none" },
      maxzoom: 9,
      paint: { "fill-color": "rgba(255,255,255,0.03)", "fill-opacity": 0.85 },
    },
    beforeId,
  );
  map.addLayer(
    {
      id: "tc-fill",
      type: "fill",
      source: "communes",
      "source-layer": "commune",
      layout: { visibility: "none" },
      minzoom: 9,
      paint: { "fill-color": "rgba(255,255,255,0.03)", "fill-opacity": 0.85 },
    },
    beforeId,
  );
  map.addLayer(
    {
      id: "tc-line",
      type: "line",
      source: "communes",
      "source-layer": "commune",
      layout: { visibility: "none" },
      minzoom: 9,
      paint: { "line-color": encrePapier() ? "rgba(255,253,248,0.8)" : "rgba(10,14,22,0.7)", "line-width": ["interpolate", ["linear"], ["zoom"], 9, 0.4, 11, 0.9] },
    },
    beforeId,
  );
  const empty: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };
  map.addSource("baignade", { type: "geojson", data: empty });
  map.addSource("sis", { type: "geojson", data: empty });
  const qColor = ["match", ["get", "q"], ...[4, 3, 2, 1].flatMap((q) => [q, BAIGNADE_Q[q].color]), BAIGNADE_Q[0].color] as unknown as maplibregl.ExpressionSpecification;
  map.addLayer(
    {
      id: "baignade-glow",
      type: "circle",
      source: "baignade",
      layout: { visibility: "none" },
      paint: {
        "circle-color": qColor,
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, ["case", ["<=", ["get", "q"], 2], 9, 4], 10, ["case", ["<=", ["get", "q"], 2], 22, 12]],
        "circle-blur": 1,
        "circle-opacity": ["case", ["<=", ["get", "q"], 2], 0.55, 0.25],
      },
    },
    pointsBefore,
  );
  map.addLayer(
    {
      id: "baignade",
      type: "circle",
      source: "baignade",
      layout: { visibility: "none", "circle-sort-key": ["-", 5, ["get", "q"]] },
      paint: {
        "circle-color": qColor,
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 2.2, 10, 6],
        "circle-stroke-color": "rgba(5,8,14,0.8)",
        "circle-stroke-width": 0.6,
      },
    },
    pointsBefore,
  );
  map.addLayer(
    {
      id: "sis",
      type: "circle",
      source: "sis",
      layout: { visibility: "none" },
      paint: {
        "circle-color": "#fde68a",
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 1.6, 10, 5],
        "circle-stroke-color": "#7c2d12",
        "circle-stroke-width": 0.8,
        "circle-opacity": 0.9,
      },
    },
    pointsBefore,
  );

  cernerApprox(map, ["baignade", "sis"], encrePapier() ? "#1b2430" : "#f6f8fc");

  // Zones vulnérables aux nitrates : voile couleur de blé et liseré, sous les libellés
  map.addSource("nitrates_zv", { type: "geojson", data: empty, tolerance: 0.6 });
  map.addLayer(
    {
      id: "zv-fill",
      type: "fill",
      source: "nitrates_zv",
      layout: { visibility: "none" },
      paint: { "fill-color": ZV_COLOR, "fill-opacity": ["interpolate", ["linear"], ["zoom"], 4, 0.3, 10, 0.18], "fill-antialias": false },
    },
    beforeId,
  );
  map.addLayer(
    {
      id: "zv-line",
      type: "line",
      source: "nitrates_zv",
      layout: { visibility: "none" },
      paint: { "line-color": ZV_COLOR, "line-opacity": 0.75, "line-width": ["interpolate", ["linear"], ["zoom"], 4, 0.3, 10, 1.2] },
    },
    beforeId,
  );

  // Chlordécone : un point par rivière (plein) ou captage d'eau souterraine (cerclé de blanc)
  map.addSource("chlord", { type: "geojson", data: empty });
  const cColor = ["match", ["get", "c"], ...CHLORD_CLASSES.flatMap((k, i) => [i, k.color]), CHLORD_CLASSES[0].color] as unknown as maplibregl.ExpressionSpecification;
  map.addLayer(
    {
      id: "chlord-glow",
      type: "circle",
      source: "chlord",
      layout: { visibility: "none" },
      filter: [">=", ["get", "c"], 2],
      paint: {
        "circle-color": cColor,
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 6, ["*", 4, ["get", "c"]], 12, ["*", 11, ["get", "c"]]],
        "circle-blur": 1,
        "circle-opacity": 0.5,
      },
    },
    pointsBefore,
  );
  map.addLayer(
    {
      id: "chlord",
      type: "circle",
      source: "chlord",
      layout: { visibility: "none", "circle-sort-key": ["get", "c"] },
      paint: {
        "circle-color": cColor,
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 6, ["+", 2, ["*", 0.7, ["get", "c"]]], 12, ["+", 5, ["*", 1.6, ["get", "c"]]]],
        "circle-stroke-color": ["case", ["==", ["get", "m"], "nap"], "rgba(255,255,255,0.9)", "rgba(5,8,14,0.85)"],
        "circle-stroke-width": ["case", ["==", ["get", "m"], "nap"], 1.4, 0.6],
      },
    },
    pointsBefore,
  );

  // Bruit : tuiles vectorielles du site, une source par carte. Une couche masquée ne demande aucune tuile.
  // Jusqu'au zoom 8, chaque point porte le niveau dépassé sur un dixième du carré de 850 m qui l'entoure (scripts/bruit_loin.py).
  for (const k of BRUIT_KEYS) {
    const classes = bruitClasses(k);
    const couleur = ["match", ["get", "n"], ...classes.flatMap((c) => [c.cle, c.color]), "rgba(0,0,0,0)"] as unknown as maplibregl.ExpressionSpecification;
    map.addSource(`bruit-${k}`, {
      type: "vector",
      tiles: [`${window.location.origin}/data/bruit/${BRUIT_TUILES[k]}/{z}/{x}/{y}.pbf`],
      minzoom: 3,
      maxzoom: 10,
      attribution: "Cerema, DRIEAT, cartes de bruit stratégiques 2022",
    });
    map.addLayer(
      {
        id: `bruit-${k}`,
        type: "fill",
        source: `bruit-${k}`,
        "source-layer": "bruit",
        layout: { visibility: "none", "fill-sort-key": ["match", ["get", "n"], ...classes.flatMap((c, i) => [c.cle, i]), 0] as unknown as maplibregl.ExpressionSpecification },
        // de près, le plan ou la photo doit rester lisible sous la couleur
        paint: { "fill-color": couleur, "fill-antialias": false, "fill-opacity": ["interpolate", ["linear"], ["zoom"], 8, 0.92, 12, 0.72, 15, 0.55] },
      },
      beforeId,
    );
  }

  // Coquillages du littoral (ROCCH) : un point par lieu de prélèvement, coloré par la pire teneur en métal
  map.addSource("rocch", { type: "geojson", data: empty });
  const rColor = ["match", ["get", "c"], ...ROCCH_CLASSES.flatMap((k, i) => [i, k.color]), ROCCH_NC] as unknown as maplibregl.ExpressionSpecification;
  map.addLayer(
    {
      id: "rocch-glow",
      type: "circle",
      source: "rocch",
      layout: { visibility: "none" },
      filter: [">=", ["get", "c"], 3],
      paint: { "circle-color": rColor, "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 9, 10, 24], "circle-blur": 1, "circle-opacity": 0.5 },
    },
    pointsBefore,
  );
  map.addLayer(
    {
      id: "rocch",
      type: "circle",
      source: "rocch",
      layout: { visibility: "none", "circle-sort-key": ["get", "c"] },
      paint: {
        "circle-color": rColor,
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 3.2, 10, 8],
        "circle-stroke-color": "rgba(5,8,14,0.85)",
        "circle-stroke-width": 0.8,
      },
    },
    pointsBefore,
  );

  // Métaux des sols, à plat : un cercle par prélèvement, de surface proportionnelle à la teneur
  map.addSource("metaux", { type: "geojson", data: empty });
  map.addLayer(
    {
      id: "metaux",
      type: "circle",
      source: "metaux",
      layout: { visibility: "none", "circle-sort-key": ["-", 0, ["get", "r"]] },
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], ...Array.from({ length: 23 }, (_, i) => 4 + i / 2).flatMap((z) => [z, ["*", pxParKm(z), ["get", "r"]]])] as unknown as maplibregl.ExpressionSpecification,
        "circle-opacity": 0.92,
        "circle-stroke-color": encrePapier() ? "rgba(255,253,248,0.9)" : "rgba(5,8,14,0.85)",
        "circle-stroke-width": 0.6,
      },
    },
    pointsBefore,
  );
  // Vingt ans de nitrates, à plat : un disque par point suivi, de la couleur de son écart
  const ecarts = [-10, -6, -3, -1, -0.01, 0.01, 1, 3, 6, 10];
  map.addSource("evolution", { type: "geojson", data: empty });
  map.addLayer(
    {
      id: "evolution",
      type: "circle",
      source: "evolution",
      layout: { visibility: "none", "circle-sort-key": ["abs", ["get", "e"]] },
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], ...Array.from({ length: 15 }, (_, i) => 5 + i / 2).flatMap((z) => [z, rayonPlat(z)])] as unknown as maplibregl.ExpressionSpecification,
        "circle-color": ["interpolate", ["linear"], ["get", "e"], ...ecarts.flatMap((v) => [v, `rgb(${teinteEcart(v, !encrePapier()).join(",")})`])] as unknown as maplibregl.ExpressionSpecification,
        "circle-stroke-color": encrePapier() ? "rgba(255,253,248,0.9)" : "rgba(5,8,14,0.85)",
        "circle-stroke-width": 0.6,
      },
    },
    pointsBefore,
  );
  ajouterSteu(map, pointsBefore);
  ajouterPlages(map, pointsBefore);
  ajouterMedic(map, pointsBefore);
  ajouterMines(map, beforeId, pointsBefore);
  ajouterAlgues(map, pointsBefore);
  ajouterRadio(map, pointsBefore);
}

/** Anciennes mines : le contour des titres expirés, puis un disque par secteur classé et par site d'uranium. */
function ajouterMines(map: maplibregl.Map, avant: string | undefined, pointsAvant: string | undefined) {
  const vide: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };
  map.addSource("mines-titres", { type: "geojson", data: vide, tolerance: 0.2 });
  map.addSource("mines-points", { type: "geojson", data: vide });
  const masque = { visibility: "none" } as const;
  map.addLayer({ id: "mines-fill", type: "fill", source: "mines-titres", layout: masque, paint: {} }, avant);
  map.addLayer({ id: "mines-bord", type: "line", source: "mines-titres", layout: { ...masque, "line-join": "round" }, paint: {} }, avant);
  map.addLayer(
    {
      id: "mines-points",
      type: "circle",
      source: "mines-points",
      // l'uranium dessous, puis les secteurs, du risque le plus faible au plus fort
      layout: { ...masque, "circle-sort-key": ["get", "t"] },
      paint: {
        "circle-color": teinteMinerai(),
        "circle-stroke-color": encrePapier() ? "#fffdf8" : "#0a0f1c",
        "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 4, 0.7, 10, 1.6],
      },
    },
    pointsAvant,
  );
  creuserMines(map, false);
}
const teinteMinerai = () => ["match", ["get", "k"], ...MINERAIS.flatMap((m, i) => [i, m.color]), MINERAIS[0].color] as unknown as maplibregl.ExpressionSpecification;
/** Rayon (km) des gerbes et des bouquets du rendu, par rang de point (scripts/rendus/mines.py). */
const EMPREINTE = [4, 8, 8, 13, 19];
/** Sous les cristaux, le contour d'un titre est une cavité sombre ; à plat, un aplat à la couleur du minerai. */
export function creuserMines(map: maplibregl.Map, volume: boolean) {
  if (!map.getLayer("mines-fill")) return;
  const papier = encrePapier();
  map.setPaintProperty("mines-fill", "fill-color", volume ? (papier ? "#4a403b" : "#0a0e18") : teinteMinerai());
  map.setPaintProperty("mines-fill", "fill-opacity", volume ? ["interpolate", ["linear"], ["zoom"], 9, 0.85, 11, 0.6, 13, 0.3] : ["interpolate", ["linear"], ["zoom"], 8, 0.85, 12, 0.45]);
  map.setPaintProperty("mines-bord", "line-color", volume ? (papier ? "#fffaf0" : "#8b97b4") : teinteMinerai());
  map.setPaintProperty("mines-bord", "line-opacity", volume ? ["interpolate", ["linear"], ["zoom"], 9, 0.5, 12, 0.9] : 1);
  // de loin, le disque invisible couvre toute la gerbe peinte dans l'image ; de près, les cristaux répondent eux-mêmes
  const gerbe = (z: number) => ["*", ["at", ["get", "t"], ["literal", EMPREINTE]], (512 * 2 ** z) / (40075 * Math.cos((46.5 * Math.PI) / 180))];
  map.setPaintProperty(
    "mines-points",
    "circle-radius",
    (volume
      ? ["interpolate", ["exponential", 2], ["zoom"], 3, gerbe(3), 7.9, gerbe(7.9), 8, 5]
      : ["interpolate", ["linear"], ["zoom"], 4, ["+", 1.6, ["*", 1.5, ["get", "t"]]], 10, ["+", 4.5, ["*", 3, ["get", "t"]]]]) as unknown as maplibregl.ExpressionSpecification,
  );
  map.setPaintProperty("mines-bord", "line-width", ["interpolate", ["linear"], ["zoom"], 5, volume ? 0.4 : 0.8, 12, 1.6]);
}

/** Plages suivies : un disque par plage, à sa place exacte. Sous les objets flottants, il ne garde que le repère. */
function ajouterPlages(map: maplibregl.Map, avant: string | undefined) {
  map.addSource("plages", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  map.addLayer(
    {
      id: "plages",
      type: "circle",
      source: "plages",
      layout: { visibility: "none", "circle-sort-key": ["get", "v"] },
      paint: {
        "circle-color": ["match", ["get", "c"], ...PLAGES_CLASSES.slice(1).flatMap((c, i) => [i + 1, c.color]), PLAGES_CLASSES[0].color] as unknown as maplibregl.ExpressionSpecification,
        "circle-radius": rayonPlages(false),
        "circle-stroke-color": encrePapier() ? "rgba(255,253,248,0.95)" : "rgba(5,8,14,0.85)",
        "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 4, 0.8, 10, 1.6],
      },
    },
    avant,
  );
}
/** L'aire suit le nombre de déchets ; en volume, ce sont les objets qui le disent et le disque reste petit. */
const rayonPlages = (repere: boolean) =>
  (repere ? ["interpolate", ["linear"], ["zoom"], 4, 1.8, 8, 4, 12, 7] : ["interpolate", ["linear"], ["zoom"], 4, ["+", 2, ["*", 0.22, ["sqrt", ["get", "v"]]]], 10, ["+", 6, ["*", 0.5, ["sqrt", ["get", "v"]]]]]) as unknown as maplibregl.ExpressionSpecification;
/** Adapte les disques des plages à la présence des objets flottants. */
export const reperesPlages = (map: maplibregl.Map, repere: boolean) => void (map.getLayer("plages") && map.setPaintProperty("plages", "circle-radius", rayonPlages(repere)));

/** Algues vertes : à l'embouchure, un disque d'aire proportionnelle à la surface échouée, sous les feuilles en volume. */
function ajouterAlgues(map: maplibregl.Map, avant: string | undefined) {
  map.addSource("algues", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  const rayon = (k: number) => ["+", 2.5, ["*", k, ["get", "r"]]];
  map.addLayer(
    {
      id: "algues",
      type: "circle",
      source: "algues",
      layout: { visibility: "none", "circle-sort-key": ["-", ["get", "r"]] },
      paint: {
        "circle-color": ["match", ["get", "m"], "plage", ALGUES_MILIEUX.plage.color, ALGUES_MILIEUX.vasiere.color] as unknown as maplibregl.ExpressionSpecification,
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 5, rayon(0.5), 8, rayon(1.6), 12, rayon(2.4)] as unknown as maplibregl.ExpressionSpecification,
        "circle-opacity": 0.88,
        "circle-stroke-color": encrePapier() ? "#2B5B1A" : "rgba(5,8,14,0.85)",
        "circle-stroke-width": 1,
      },
    },
    avant,
  );
}

/** Balises de radioactivité : un disque par balise, sous les gerbes en volume. */
function ajouterRadio(map: maplibregl.Map, avant: string | undefined) {
  map.addSource("radio", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  const couleur = ["interpolate", ["linear"], ["get", "s"], ...RADIO_RAMPE.seuils.flatMap((s, i) => [s, RADIO_RAMPE.couleurs[i]])];
  map.addLayer(
    {
      id: "radio",
      type: "circle",
      source: "radio",
      // les valeurs fortes passent devant ; s vaut -1 pour une balise non comparable
      layout: { visibility: "none", "circle-sort-key": ["get", "s"] },
      paint: {
        "circle-color": ["case", ["<", ["get", "s"], 0], RADIO_RAMPE.nc, couleur] as unknown as maplibregl.ExpressionSpecification,
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, ["case", ["<", ["get", "s"], 0], 2, 3.4], 10, ["case", ["<", ["get", "s"], 0], 6, 10]] as unknown as maplibregl.ExpressionSpecification,
        "circle-opacity": 0.92,
        "circle-stroke-color": encrePapier() ? "rgba(255,253,248,0.9)" : "rgba(5,8,14,0.85)",
        "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 4, 0.5, 10, 1.2],
      },
    },
    avant,
  );
}

/** Stations d'épuration : un disque par station, d'aire et de couleur parlantes, sous les bassins en volume. */
function ajouterSteu(map: maplibregl.Map, avant: string | undefined) {
  map.addSource("steu", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  const rayon = (base: number, pas: number) => ["+", base, ["*", pas, ["get", "t"]]];
  map.addLayer(
    {
      id: "steu",
      type: "circle",
      source: "steu",
      // les petites stations passent devant les grandes
      layout: { visibility: "none", "circle-sort-key": ["-", ["get", "t"]] },
      paint: {
        "circle-color": ["match", ["get", "e"], ...STEU_ETATS.slice(0, 3).flatMap((e, i) => [i, e.color]), STEU_ETATS[3].color] as unknown as maplibregl.ExpressionSpecification,
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, rayon(0.9, 0.045), 10, rayon(3.5, 0.16)] as unknown as maplibregl.ExpressionSpecification,
        "circle-opacity": 0.92,
        "circle-stroke-color": encrePapier() ? "rgba(255,253,248,0.9)" : "rgba(5,8,14,0.85)",
        "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 4, 0.4, 10, 1],
      },
    },
    avant,
  );
}

/** Médicaments : un disque par point de mesure ; les plus chargés devant, les points non comparables derrière. */
function ajouterMedic(map: maplibregl.Map, avant: string | undefined) {
  map.addSource("medic", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  const taille = (nc: number, base: number, pas: number) => ["case", ["==", ["get", "c"], 6], nc, ["+", base, ["*", pas, ["get", "c"]]]];
  map.addLayer(
    {
      id: "medic",
      type: "circle",
      source: "medic",
      layout: { visibility: "none", "circle-sort-key": ["%", ["+", ["get", "c"], 1], 7] },
      paint: {
        "circle-color": ["match", ["get", "c"], ...MEDIC_CLASSES.slice(0, 6).flatMap((c, i) => [i, c.color]), MEDIC_CLASSES[6].color] as unknown as maplibregl.ExpressionSpecification,
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, taille(0.9, 1.4, 0.3), 10, taille(4, 5.5, 0.9)] as unknown as maplibregl.ExpressionSpecification,
        "circle-opacity": 0.92,
        "circle-stroke-color": encrePapier() ? "rgba(40,60,80,0.45)" : "rgba(5,8,14,0.85)",
        "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 4, 0.3, 10, 1],
      },
    },
    avant,
  );
}

const fmtUg = (v: number) => `${v.toLocaleString("fr-FR", { maximumFractionDigits: v < 0.1 ? 3 : v < 10 ? 2 : 1 })} µg/L`;

/** Mini-histogramme SVG du maximum annuel (bulle de survol). */
function yearBars(years: string[], vals: (number | null)[], lim: number) {
  const top = Math.max(lim * 2, ...vals.map((v) => v ?? 0));
  const w = 14;
  const h = 34;
  const bars = vals
    .map((v, i) => {
      if (v == null) return `<rect x="${i * w + 3}" y="${h - 1}" width="${w - 6}" height="1" fill="rgba(255,255,255,.25)"/>`;
      const bh = Math.max(1.5, (Math.sqrt(v) / Math.sqrt(top)) * (h - 2));
      const col = CHLORD_CLASSES[chlordClass(v, v > 0 ? 1 : 0)].color;
      return `<rect x="${i * w + 3}" y="${h - bh}" width="${w - 6}" height="${bh}" rx="1.5" fill="${col}"/>`;
    })
    .join("");
  const ly = h - (Math.sqrt(lim) / Math.sqrt(top)) * (h - 2);
  const labels = years.map((y, i) => `<text x="${i * w + w / 2}" y="${h + 9}" font-size="7" text-anchor="middle" fill="rgba(255,255,255,.5)">${y.slice(2)}</text>`).join("");
  return `<svg width="${years.length * w}" height="${h + 11}" style="display:block;margin-top:6px">${bars}<line x1="0" x2="${years.length * w}" y1="${ly}" y2="${ly}" stroke="rgba(255,255,255,.55)" stroke-dasharray="2 2"/>${labels}</svg>`;
}

type State = { active: boolean; key: TerrKey; data: TerrLayers };
type Point = { x: number; y: number };

/** Commune à lire en ce point de l'écran : un volume penche vers le nord et cache le sol derrière lui, il
 * vaut donc pour la commune où il est posé. `pied` : pied de la colonne sous le pointeur, s'il y en a une. */
export function communeSous(map: maplibregl.Map, point: Point, pied: Point | null | undefined): maplibregl.MapGeoJSONFeature | undefined {
  const l = ["tc-fill-fr", "tc-fill"].filter((x) => map.getLayer(x));
  const p = pied ?? point;
  return map.queryRenderedFeatures([p.x, p.y], { layers: l })[0];
}

const ligneBulle = (s: string) => `<div style="opacity:.8;font-size:12px;margin-top:2px">${s}</div>`;
/** Les trois données d'une commune : niveau de vie, sites Seveso, air. */
export function niveauLignes(d: NiveauData, l: LigneNiveau): string {
  const k = niveauClasse(d, l.niveau);
  return (
    ligneBulle(`<span style="display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:5px;background:${NIVEAU_COULEURS[k]}"></span>Niveau de vie médian : <b>${fmtN(l.niveau)} €</b> par an (groupe ${NIVEAU_MOTS[k]})`) +
    ligneBulle(`Site Seveso le plus proche : <b>${l.seveso < 1 ? "moins de 1" : fmtN(l.seveso, l.seveso < 10 ? 1 : 0)} km</b> de la mairie`) +
    ligneBulle(l.no2 == null ? "NO₂ non publié" : `NO₂ : <b>${fmtN(l.no2, 1)} µg/m³</b> (repère OMS : ${NIVEAU_NO2})`)
  );
}
/** Bulle d'une maison : une commune, ou la plus peuplée d'un groupe avec ce que vivent ses voisines. */
export function maisonHtml(d: NiveauData, g: Groupe): string {
  const l = ligneNiveau(d, d.rows[g.i]);
  const titre = `<div style="font-weight:600">${esc(l.nom)}</div>`;
  if (g.communes === 1) return titre + niveauLignes(d, l);
  const pc = (v: number) => `<b>${fmtN((100 * v) / g.pop)} %</b>`;
  return (
    `<div style="font-weight:600">${esc(l.nom)} et ${fmtN(g.communes - 1)} commune${g.communes > 2 ? "s" : ""} voisine${g.communes > 2 ? "s" : ""}</div>` +
    ligneBulle(`<span style="display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:5px;background:${NIVEAU_COULEURS[g.toit]}"></span>${fmtN(g.pop)} habitants, surtout dans le groupe ${NIVEAU_MOTS[g.toit]}`) +
    ligneBulle(`${pc(g.parUsine)} ont leur mairie à moins de ${NIVEAU_KM} km d'un site Seveso`) +
    ligneBulle(`${pc(g.parAir)} au-dessus du repère de l'OMS pour le NO₂`) +
    `<div style="opacity:.5;font-size:10px;margin-top:3px">Zoomez : chaque commune aura sa maison</div>`
  );
}

/** Bulles au survol. `get` lit l'état courant (la carte garde ses écouteurs pour toute sa vie) ; `pied` donne
 * le pied de la colonne dessinée sous un point de l'écran. */
export function bindTerritoirePopups(map: maplibregl.Map, get: () => State, pied: (p: Point) => Point | null) {
  const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: "pp-popup", offset: 12 });
  let pestIdx: { src: PestData; idx: Map<string, PestData["rows"][number]> } | null = null;
  let nivIdx: { src: NiveauData; idx: Map<string, LigneNiveau> } | null = null;
  let bivCache: { src: TerrLayers; key: TerrKey; b: Biv | null } | null = null;
  const show = (e: maplibregl.MapMouseEvent, html: string) => {
    map.getCanvas().style.cursor = "pointer";
    popup.setLngLat(e.lngLat).setHTML(html).addTo(map);
  };
  const line = (s: string) => `<div style="opacity:.8;font-size:12px;margin-top:2px">${s}</div>`;
  for (const k of BRUIT_KEYS) {
    map.on("mousemove", `bruit-${k}`, (e) => {
      if (!get().active) return;
      // là où deux bandes se touchent, la plus forte
      const classes = bruitClasses(k);
      const i = Math.max(...(e.features ?? []).map((f) => classes.findIndex((c) => c.cle === f.properties.n)));
      if (i >= 0) show(e, bruitHtml(k, i, map.getZoom() < BRUIT_ZOOM_VRAI));
    });
    map.on("mouseleave", `bruit-${k}`, () => {
      map.getCanvas().style.cursor = "";
      popup.remove();
    });
  }
  map.on("mousemove", ["tc-fill-fr", "tc-fill"], (e) => {
    const st = get();
    if (!st.active) return;
    if (colonnesLisibles(map)) return void popup.remove();
    const f = communeSous(map, e.point, pied(e.point)) ?? e.features?.[0];
    const p = f?.properties;
    if (!f || !p) return;
    const code = p.code_insee ? String(p.code_insee) : comCode(Number(f.id));
    const nom = p.nom_officiel ? `<div style="font-weight:600">${esc(String(p.nom_officiel))}</div>` : "";
    if (isBiv(st.key)) {
      if (bivCache?.src !== st.data || bivCache.key !== st.key) bivCache = { src: st.data, key: st.key, b: bivariate(st.key, st.data) };
      const b = bivCache.b;
      if (!b) return;
      const xv = b.x.get(code);
      const yv = b.y.get(code);
      const c = b.cls.get(code);
      const tiers = ["dans le tiers le moins chargé", "dans le tiers du milieu", "dans le tiers le plus chargé"];
      const eauTxt = ["moins d'un quart de la limite", "entre un quart de la limite et la limite", "au-dessus de la limite"];
      show(
        e,
        nom +
          line(`${b.xLabel} : ${xv == null ? "pas de donnée" : `<b>${fmtN(xv, b.key === "x-pfas" ? 2 : 0)}</b> ${b.xUnit}` + (c ? ` (${tiers[c[0]]})` : "")}`) +
          line(`${b.yLabel} : ${yv == null ? "pas d'analyse sur un an" : `<b>${fmtN(yv, 3)}</b> ${b.yUnit} au pire` + (c ? `, ${eauTxt[c[1]]}` : "")}`) +
          (c ? `<div style="margin-top:6px;height:6px;border-radius:3px;background:${BIV_COLORS[c[1]][c[0]]}"></div>` : ""),
      );
    } else if (isArtif(st.key)) {
      const a = st.data.artif;
      if (!a || isAbsent(a)) return;
      const r = a.v[code];
      if (!r) return show(e, nom + line("Pas de mesure pour cette commune"));
      const [ha, pct, ocs, imp] = r;
      const pc = (v: number | null, d = 1) => (v == null ? "–" : `${fmtN(v, d)} %`);
      const bar = (v: number | null, col: string) =>
        v == null ? "" : `<div style="height:4px;border-radius:2px;background:rgba(255,255,255,.08);margin-top:3px"><div style="height:4px;border-radius:2px;width:${Math.min(100, v)}%;background:${col}"></div></div>`;
      const hi = (k: string) => (st.key === k ? "font-weight:600;opacity:1" : "opacity:.8");
      show(
        e,
        `<div style="font-size:10px;letter-spacing:.12em;text-transform:uppercase;color:${encre(ARTIF_RAMP[3])}">Artificialisation des sols</div>` +
          nom +
          `<div style="font-size:12px;margin-top:4px;${hi("artif")}">${ha == null ? "Consommation non mesurée" : `<b>${fmtN(ha, ha < 10 ? 1 : 0)} ha</b> consommés de ${a.periode[0]} à ${a.periode[1]}${ha >= 1 ? ` (${fmtN(ha / FOOT_HA)} terrains de foot)` : ""} · ${pc(pct, 2)} de la commune`}</div>` +
          `<div style="font-size:12px;margin-top:4px;${hi("artif-ocs")}">Sol artificialisé : <b>${pc(ocs)}</b></div>` +
          bar(ocs, ARTIF_RAMP[3]) +
          `<div style="font-size:12px;margin-top:4px;${hi("artif-imp")}">Sol imperméabilisé : <b>${pc(imp)}</b></div>` +
          bar(imp, ARTIF_RAMP[5]),
      );
    } else if (isLum(st.key)) {
      const l = st.data.lumiere;
      if (!l || isAbsent(l)) return;
      const r = l.v[code];
      if (!r) return show(e, nom + line("Pas de mesure pour cette commune"));
      const [rad, ev, p] = r;
      const pr = PRATIQUE[p];
      const a1 = l.annees[l.annees.length - 1];
      const hi = (k: string) => (st.key === k ? "font-weight:600;opacity:1" : "opacity:.8");
      show(
        e,
        `<div style="font-size:10px;letter-spacing:.12em;text-transform:uppercase;color:${encre(LUM_RAMP[5])}">Pollution lumineuse</div>` +
          nom +
          `<div style="font-size:12px;margin-top:4px;${hi("lumiere")}">${rad == null ? "Lumière non mesurée" : `Lumière vers le ciel en ${a1} : <b>${fmtN(rad, rad < 10 ? 2 : 1)}</b> nW/cm²/sr`}</div>` +
          `<div style="font-size:12px;margin-top:4px;${hi("lumiere-evol")}">${ev == null ? "Évolution non calculable (ciel trop sombre)" : `Depuis ${l.annees[0]} : <b style="color:${ev <= -10 ? EVOL_RAMP[1] : ev >= 10 ? EVOL_RAMP[4] : "inherit"}">${ev > 0 ? "+" : ""}${fmtN(ev, 0)} %</b>`}</div>` +
          (pr ? `<div style="font-size:12px;margin-top:4px;${hi("lumiere-ext")}"><span style="display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:5px;background:${pr.color}"></span>${pr.label}</div>` : ""),
      );
    } else if (st.key === "niveau") {
      const d = st.data.niveau_vie;
      if (!d) return;
      if (nivIdx?.src !== d) nivIdx = { src: d, idx: new Map([...d.rows, ...d.villes].map((r) => [String(r[0]), ligneNiveau(d, r)])) };
      const l = nivIdx.idx.get(code);
      show(e, nom + (l ? niveauLignes(d, l) : line("Niveau de vie non publié : trop peu d'habitants, ou hors de métropole")));
    } else if (st.key === "radon") {
      const v = st.data.radon?.v[code];
      show(e, nom + line(v ? `Potentiel radon : catégorie ${v} (${RADON_LABELS[v].toLowerCase()})` : "Potentiel radon non renseigné"));
    } else if (st.key === "casias") {
      const v = st.data.casias?.v[code];
      show(
        e,
        nom +
          line(
            v
              ? `${fmtN(v[0])} ancien${v[0] > 1 ? "s" : ""} site${v[0] > 1 ? "s" : ""} industriel${v[0] > 1 ? "s" : ""} recensé${v[0] > 1 ? "s" : ""}` +
                  ` · ${fmtN(v[2] > 0 ? v[0] / v[2] : 0, 2)} par km²`
              : "Aucun ancien site industriel recensé",
          ),
      );
    } else if (st.key === "ges") {
      const g = st.data.ges;
      const r = g && !isAbsent(g) ? epciParCommune(g).get(code) : undefined;
      show(e, r ? nom + gesHtml(g as GesData, r) : nom + line("Pas d'estimation pour cette commune"));
    } else if (st.key === "pesticides") {
      const d = st.data.pesticides;
      if (!d) return;
      if (pestIdx?.src !== d) {
        const idx = new Map<string, PestData["rows"][number]>();
        for (const r of d.rows) for (const c of r[6]) idx.set(c, r);
        pestIdx = { src: d, idx };
      }
      const r = pestIdx.idx.get(code);
      show(
        e,
        nom +
          (r
            ? line(`Code postal ${esc(r[0].replace(/\+/g, ", "))} (${r[6].length} commune${r[6].length > 1 ? "s" : ""}) : <b>${fmtKg(r[2])}</b> de substances achetées en ${d.annee}`) +
              line(`soit ${fmtN(r[1])} kg/km²` + (r[3] ? ` · dont ${fmtKg(r[3])} cancérogènes, mutagènes ou reprotoxiques` : "") + (r[4] ? ` · glyphosate ${fmtKg(r[4])}` : ""))
            : line("Pas d'achat déclaré (ou secret statistique)")),
      );
    }
  });
  map.on("mouseleave", ["tc-fill-fr", "tc-fill"], () => {
    map.getCanvas().style.cursor = "";
    popup.remove();
  });
  map.on("mousemove", "baignade", (e) => {
    const d = get().data.baignade;
    const i = Number(e.features?.[0]?.properties?.i);
    // un volume répond lui-même, sur toute sa hauteur
    if (pied(e.point)) return void popup.remove();
    if (d?.rows[i]) show(e, baignadeHtml(d, i) + positionHTML(d.rows[i][d.columns.indexOf("precis")]));
  });
  map.on("mousemove", "sis", (e) => {
    const p = e.features?.[0]?.properties;
    if (!p) return;
    show(e, `<div style="font-weight:600">${esc(String(p.nom))}</div>` + line(`${esc(String(p.commune))} · secteur d'information sur les sols : étude de sol obligatoire avant de construire`) + positionHTML(p.precis));
  });
  map.on("mousemove", "chlord", (e) => {
    const p = e.features?.[0]?.properties;
    const d = get().data.chlordecone;
    if (!p || !d || isAbsent(d)) return;
    const r = d.rows[Number(p.i)];
    if (!r) return;
    const [, nom, milieu, , , max, moy, n, nq, over, date, dernier, annuel] = r;
    const c = CHLORD_CLASSES[chlordClass(max, nq)];
    show(
      e,
      `<div style="font-size:10px;letter-spacing:.12em;text-transform:uppercase;color:${encre(c.color)}">${milieu === "nap" ? "Eau souterraine" : "Rivière"} · chlordécone</div>` +
        `<div style="font-weight:600">${esc(nom)}</div>` +
        (nq
          ? line(`Maximum <b style="color:${encre(c.color)}">${fmtUg(max)}</b>${max > d.limite ? `, soit ${fmtN(max / d.limite, max / d.limite < 10 ? 1 : 0)} fois la limite au robinet` : ""}`) +
            line(`Moyenne ${fmtUg(moy)} · quantifiée dans ${fmtN(nq)} analyse${nq > 1 ? "s" : ""} sur ${fmtN(n)}${over ? ` · ${fmtN(over)} au-dessus de 0,1 µg/L` : ""}`)
          : line(`Jamais quantifiée en ${fmtN(n)} analyse${n > 1 ? "s" : ""}`)) +
        line(`Dernière analyse : ${date.split("-").reverse().join("/")}${dernier != null && nq ? ` (${dernier > 0 ? fmtUg(dernier) : "non quantifiée"})` : ""}`) +
        yearBars(d.annees, annuel, d.limite) +
        `<div style="opacity:.72;font-size:10px">maximum par année · pointillés : 0,1 µg/L</div>` +
        LIGNE_FICHE,
    );
  });
  map.on("mousemove", "zv-fill", (e) => {
    const p = e.features?.[0]?.properties;
    if (!p || !get().active || get().key !== "nitrates") return;
    show(
      e,
      `<div style="font-size:10px;letter-spacing:.12em;text-transform:uppercase;color:${encre(ZV_COLOR)}">Zone vulnérable aux nitrates</div>` +
        `<div style="font-weight:600">Bassin ${esc(String(p.bassin))}</div>` +
        line("Programme d'action obligatoire pour limiter les fuites d'azote agricole") +
        (p.maj ? line(`Délimitation mise à jour le ${String(p.maj).split("-").reverse().join("/")}`) : ""),
    );
  });
  map.on("mousemove", "rocch", (e) => {
    if (pied(e.point)) return void popup.remove();
    const p = e.features?.[0]?.properties;
    const d = get().data.rocch;
    if (!p || !d || isAbsent(d)) return;
    const r = d.rows[Number(p.i)];
    if (r) show(e, rocchHtml(d, r));
  });
  map.on("mousemove", "steu", (e) => {
    if (pied(e.point)) return void popup.remove();
    const d = get().data.steu;
    const i = Number(e.features?.[0]?.properties?.i);
    if (d?.rows[i]) show(e, steuHtml(d, i));
  });
  map.on("mousemove", "plages", (e) => {
    // un objet flottant sous le pointeur a déjà sa bulle
    if (pied(e.point) || colonneEn(map, e.lngLat.lng, e.lngLat.lat)) return void popup.remove();
    const d = get().data.plages;
    const i = Number(e.features?.[0]?.properties?.i);
    if (d?.rows[i]) show(e, plageHtml(d, i));
  });
  map.on("mousemove", "medic", (e) => {
    if (pied(e.point)) return void popup.remove();
    const d = get().data.medicaments;
    const i = Number(e.features?.[0]?.properties?.i);
    if (d?.rows[i]) show(e, medicHtml(d, i));
  });
  map.on("mousemove", ["mines-fill", "mines-points"], (e) => {
    if (pied(e.point)) return void popup.remove();
    const d = get().data.mines;
    const cle = d && mineSous(d, e.features ?? [], e.lngLat);
    if (d && cle) show(e, mineHtml(d, cle));
  });
  map.on("mousemove", "algues", (e) => {
    if (pied(e.point)) return void popup.remove();
    const d = get().data.algues;
    const i = Number(e.features?.[0]?.properties?.i);
    if (d?.rows[i]) show(e, alguesHtml(d, i));
  });
  map.on("mousemove", "radio", (e) => {
    if (pied(e.point)) return void popup.remove();
    const d = get().data.radio;
    const i = Number(e.features?.[0]?.properties?.i);
    if (d?.rows[i]) show(e, radioHtml(d, i));
  });
  for (const l of ["mines-fill", "mines-points", "baignade", "sis", "chlord", "zv-fill", "rocch", "steu", "plages", "medic", "algues", "radio"])
    map.on("mouseleave", l, () => {
      map.getCanvas().style.cursor = "";
      popup.remove();
    });
}

export const LIGNE_FICHE_GES = `<div style="opacity:.72;font-size:10.5px;margin-top:5px">Cliquer : la fiche du territoire</div>`;
export const LIGNE_FICHE = `<div style="opacity:.72;font-size:10.5px;margin-top:5px">Cliquer : la fiche des relevés</div>`;

/** Bulle d'un bouquet de ballons, ou de l'intercommunalité d'une commune sur la carte à plat. */
export function gesHtml(d: GesData, r: GesDep | GesEpci) {
  const teinte = (s: number) => GES_SECTEURS[s][encrePapier() ? "clair" : "sombre"];
  return (
    `<div style="font-weight:600">${esc(r[1])}</div><div style="font-size:12px;margin-top:2px"><b>${fmtTonnes(somme(r[7]))}</b> en équivalent CO₂, estimation ${d.annee}</div>` +
    `<div style="display:flex;height:6px;border-radius:3px;overflow:hidden;margin:6px 0 4px">${r[7].map((t, s) => `<i style="flex:${t};background:${teinte(s)}"></i>`).join("")}</div>` +
    partsGes(r)
      .slice(0, 3)
      .map((p) => `<div style="opacity:.85;font-size:12px"><span style="display:inline-block;width:8px;height:8px;border-radius:9px;background:${teinte(p.secteur)}"></span> ${GES_SECTEURS[p.secteur].mot} : ${Math.round(p.part * 100)} %</div>`)
      .join("")
  );
}

/** Bulle d'une eau de baignade. */
export function baignadeHtml(d: PointsData, i: number) {
  const { nom, commune, eau, qualite } = ligneBaignade(d, i);
  const q = BAIGNADE_Q[qualite] ?? BAIGNADE_Q[0];
  const ligne = (t: string) => `<div style="opacity:.8;font-size:12px;margin-top:2px">${t}</div>`;
  return `<div style="font-weight:600">${esc(nom)}</div>${ligne(`${esc(commune)} · ${eau === "mer" ? "eau de mer" : "eau douce"}`)}${ligne(`Qualité${d.classement ? ` ${d.classement}` : ""} : <b style="color:${encre(q.color)}">${q.label}</b>`)}${LIGNE_FICHE}`;
}

/** Bulle d'une plage suivie. */
export function plageHtml(d: PlagesData, i: number) {
  const p = lignePlage(d, i);
  const ligne = (t: string) => `<div style="opacity:.8;font-size:12px;margin-top:2px">${t}</div>`;
  return (
    `<div style="font-weight:600">${esc(p.nom)}</div>${ligne(esc(p.commune))}` +
    `<div style="font-size:12px;margin-top:3px"><span style="display:inline-block;width:8px;height:8px;border-radius:9px;background:${PLAGES_CLASSES[plageClass(p.mediane)].color}"></span> <b>${fmtN(Math.round(p.mediane))}</b> déchets pour 100 m, relevé médian</div>` +
    ligne(`Valeur seuil européenne : ${d.seuil}`) +
    LIGNE_FICHE
  );
}

/** Bulle d'une station d'épuration. */
export function steuHtml(d: SteuData, i: number) {
  const s = ligneSteu(d, i);
  const e = STEU_ETATS[steuEtat(s)];
  const ligne = (t: string) => `<div style="opacity:.8;font-size:12px;margin-top:2px">${t}</div>`;
  return (
    `<div style="font-weight:600">${esc(s.nom)}</div>${ligne(esc(s.commune))}` +
    `<div style="font-size:12px;margin-top:3px"><span style="display:inline-block;width:8px;height:8px;border-radius:9px;background:${e.color}"></span> Rejets en ${d.annee} : <b>${e.label}</b></div>` +
    ligne(s.charge ? `Reçoit jusqu'à la pollution de ${fmtN(s.charge)} habitants` : `Taille : ${fmtN(s.capacite)} équivalents-habitants`) +
    LIGNE_FICHE
  );
}

/** Bulle d'un point de mesure des médicaments. */
export function medicHtml(d: MedicData, i: number) {
  const m = ligneMedic(d, i);
  const ligne = (t: string) => `<div style="opacity:.8;font-size:12px;margin-top:2px">${t}</div>`;
  const l = plusTrouvees(d, m);
  return (
    `<div style="font-weight:600">${esc(m.nom)}</div>` +
    `<div style="font-size:12px;margin-top:3px"><span style="display:inline-block;width:8px;height:8px;border-radius:9px;background:${MEDIC_CLASSES[medicClass(m.n8)].color}"></span> ${
      m.n8 == null ? "Analyses trop peu sensibles ou incomplètes pour comparer" : `<b>${fmtN(m.n8, 1)}</b> médicament${m.n8 >= 2 ? "s" : ""} sur 8 par prélèvement · ${fmtMedic(m.total ?? 0)}`
    }</div>` +
    (l.length ? ligne(`Le plus souvent : ${l.join(", ")}`) : m.n8 === 0 ? ligne("Aucun des huit n'a été trouvé") : "") +
    LIGNE_FICHE
  );
}

/** La fiche de mine sous le pointeur : un secteur ou un site d'uranium d'abord, sinon le plus petit titre. */
export function mineSous(d: MinesData, f: maplibregl.MapGeoJSONFeature[], ici: { lng: number; lat: number }): string | null {
  // plusieurs gerbes se chevauchent : la plus proche de son cœur, à sa taille
  const ecart = (x: maplibregl.MapGeoJSONFeature) => {
    const [lon, lat] = (x.geometry as GeoJSON.Point).coordinates;
    return Math.hypot((lon - ici.lng) * 0.69, lat - ici.lat) / EMPREINTE[Number(x.properties.t)];
  };
  const points = f.filter((x) => x.layer.id === "mines-points").sort((a, b) => ecart(a) - ecart(b));
  if (points[0]) return String(points[0].properties.cle);
  if (!f.some((x) => x.layer.id === "mines-fill")) return null;
  // de loin, le contour dessiné est simplifié : le titre le plus proche du sommet de la pile fait foi
  const i = titresEn(d, ici.lng, ici.lat)[0] ?? Number(f[0].properties.i);
  return `t:${d.titres.rows[i][0]}`;
}

/** Bulle d'un secteur de déchets miniers, d'un site d'uranium ou d'un titre minier. */
export function mineHtml(d: MinesData, cle: string): string {
  const t = trouverMine(d, cle);
  if (!t) return "";
  const ligne = (s: string) => `<div style="opacity:.8;font-size:12px;margin-top:2px">${s}</div>`;
  const tete = (k: number, sur: string) => `<div style="font-size:10px;letter-spacing:.1em;text-transform:uppercase;opacity:.75"><span style="display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:5px;background:${MINERAIS[k].color}"></span>${sur}</div><div style="font-weight:600">${esc(t.nom)}</div>`;
  if (cle[0] === "s") {
    const s = d.secteurs.rows[t.ligne];
    return tete(s[8], "Déchets miniers") + ligne(`${esc(s[7])} · vers ${esc(s[4])}`) + ligne(`Classe <b>${s[9]}</b> : ${CLASSES_MINE[s[9]].label}`) + LIGNE_FICHE;
  }
  if (cle[0] === "u") {
    const u = d.uranium.rows[t.ligne];
    return tete(8, "Uranium") + ligne(esc(u[4])) + ligne(d.uranium.types[u[6]]) + LIGNE_FICHE;
  }
  const r = d.titres.rows[t.ligne];
  return tete(r[2], "Titre minier expiré") + ligne(`${esc(r[3].slice(0, 3).map((i) => d.substances[i]).join(", "))} · ${fmtN(r[6], r[6] < 10 ? 1 : 0)} km²`) + ligne(r[5] ? `Expiré en ${r[5]}` : "Expiré") + LIGNE_FICHE;
}

/** Bulle d'un secteur d'échouage d'algues vertes. */
export function alguesHtml(d: AlguesData, i: number) {
  const s = ligneAlgues(d, i);
  const m = ALGUES_MILIEUX[s.milieu];
  const ligne = (t: string) => `<div style="opacity:.8;font-size:12px;margin-top:2px">${t}</div>`;
  return (
    `<div style="font-weight:600">${esc(s.nom)}</div>` +
    `<div style="font-size:12px;margin-top:3px"><span style="display:inline-block;width:8px;height:8px;border-radius:9px;background:${m.color}"></span> <b>${fmtN(s.ha, 1)} hectares</b> d'algues échouées</div>` +
    ligne(`${m.mesure}, depuis ${s.depuis}`) +
    ligne(`Nitrates de ses rivières en 2024 : ${fmtN(s.no3_2024, 1)} mg/L`) +
    LIGNE_FICHE
  );
}
/** Bulle d'une case de la grille : `part`, couverture additionnée sur les inventaires ; `cote`, en mètres. */
export function caseAlguesHtml(d: AlguesGrille, c: { part: number; cote: number }) {
  const pct = Math.max(1, Math.round((100 * c.part) / d.inventaires));
  return (
    `<div style="font-weight:600">Algues en putréfaction</div>` +
    `<div style="font-size:12px;margin-top:3px"><b>${pct} %</b> du sol couvert en moyenne, là où il y en a</div>` +
    `<div style="opacity:.8;font-size:12px;margin-top:2px">${d.inventaires} inventaires d'été, de 2008 à 2022 · carré de ${fmtN(c.cote)} m</div>`
  );
}

/** Bulle d'une balise de radioactivité. */
export function radioHtml(d: RadioData, i: number) {
  const b = ligneRadio(d, i);
  const ligne = (t: string) => `<div style="opacity:.8;font-size:12px;margin-top:2px">${t}</div>`;
  const sol = radioSol(b);
  return (
    `<div style="font-weight:600">${esc(b.nom)}</div>${b.commune ? ligne(esc(b.commune)) : ""}` +
    (b.med == null
      ? ligne("Pas assez de mesures valides cette semaine")
      : `<div style="font-size:12px;margin-top:3px"><span style="display:inline-block;width:8px;height:8px;border-radius:9px;background:${sol == null ? RADIO_RAMPE.nc : teinteRadio(sol)}"></span> Niveau habituel : <b>${fmtN(Math.round(b.med))} nSv/h</b></div>` +
        ligne(sol == null ? "Balise non comparable aux autres" : `Environ ${fmtN(Math.round(b.ciel!))} du ciel, ${fmtN(Math.round(sol))} surtout du sol`)) +
    LIGNE_FICHE
  );
}
const teinteRadio = (sol: number) => `rgb(${teinteRampe(RADIO_RAMPE, sol).map((v) => Math.round(v * 255)).join()})`;

/** Bulle d'un point ROCCH : métaux réglementés face au maximum autorisé, puis les autres familles mesurées. */
export function rocchHtml(d: RocchData, r: RocchData["rows"][number]) {
  const [, nom, , , especeLatine, date, mes] = r;
  const ratio = rocchRatio(d, mes);
  const c = rocchClass(ratio);
  const col = c < 0 ? ROCCH_NC : ROCCH_CLASSES[c].color;
  const nf = (v: number) => v.toLocaleString("fr-FR", { maximumFractionDigits: v < 0.1 ? 3 : 2 });
  const metaux = Object.entries(d.seuils)
    .filter(([k]) => mes[k])
    .map(([k, s]) => {
      const [v, u, lt] = mes[k];
      const frais = lt ? null : teneurHumide(mes, k);
      const pct = frais == null ? null : Math.round((frais / s.max) * 100);
      return `<div style="font-size:12px;margin-top:3px">${s.libelle} : <b>${lt ? "< " : ""}${nf(v)}</b> ${esc(u)}${pct != null ? ` · <span style="color:${pct > 100 ? encre("#f43f5e") : "inherit"}">${pct} % du maximum</span>` : ""}</div>`;
    })
    .join("");
  const autres = Object.keys(mes).filter((k) => !(k in d.seuils));
  const pfas = autres.filter((k) => /^(PF|FOSA|GENX|ADONA|HFPO)/i.test(k));
  const espTxt = especeLatine ? `${esc(espece(especeLatine))} · ` : "";
  return (
    `<div style="font-size:10px;letter-spacing:.12em;text-transform:uppercase;color:${encre(col)}">Coquillages · ROCCH</div>` +
    `<div style="font-weight:600">${esc(nom)}</div>` +
    `<div style="opacity:.75;font-size:12px">${espTxt}prélevés le ${date.split("-").reverse().join("/")}</div>` +
    metaux +
    (autres.length ? `<div style="opacity:.72;font-size:11px;margin-top:5px">Aussi mesurés : ${autres.length} autres contaminants${pfas.length ? `, dont ${pfas.length} PFAS` : ""}.</div>` : "") +
    LIGNE_FICHE
  );
}

/** Bulle d'une coulée de métal : la teneur, face à l'ordinaire de la région. */
export function metauxHtml(d: MetauxData, c: Coulee, k: MetalKey) {
  const m = METAUX[k];
  const r = d.rows[c.ligne];
  const v = mesureMetal(d, r, m.id);
  const ligne = (t: string) => `<div style="opacity:.8;font-size:12px;margin-top:2px">${t}</div>`;
  const x = v.seuil ? v.surf! / v.seuil : 0;
  return (
    `<div style="font-size:10px;letter-spacing:.12em;text-transform:uppercase;opacity:.7">${m.nom} dans le sol</div>` +
    `<div style="font-weight:600">Secteur de ${esc(String(r[1]))}</div>` +
    ligne(`<b>${fmtTeneur(v.surf!)}</b> mg par kg de terre`) +
    ligne(
      v.seuil == null
        ? "Pas de repère publié pour cette région"
        : depasse(v)
          ? `${x >= 1.5 ? `<b>${fmtN(x, x < 10 ? 1 : 0)} fois</b>` : "Au-dessus de"} la limite haute habituelle de la région (${fmtTeneur(v.seuil)})`
          : `Dans l'ordinaire de la région (jusqu'à ${fmtTeneur(v.seuil)})`,
    ) +
    LIGNE_FICHE
  );
}

/** Bulle d'un sequin : la moyenne des points voisins, de loin ; avant et après à un point de mesure, de près. */
export function evolutionHtml(d: EvolutionData, vu: Vise, k: EvolutionKey) {
  const lieu = k === "evolution" ? "les rivières" : "les nappes";
  const ligne = (t: string) => `<div style="opacity:.8;font-size:12px;margin-top:2px">${t}</div>`;
  const tete = (t: string) => `<div style="font-size:10px;letter-spacing:.12em;text-transform:uppercase;opacity:.7">Nitrates dans ${lieu}</div><div style="font-weight:600">${t}</div>`;
  const { sequin: s } = vu;
  if (s) return tete(`${fmtEcart(s.v)} mg par litre`) + ligne(`Moyenne de ${s.n} points à moins de ${PORTEE_KM} km, ${motEcart(s.v)}`) + ligne("Cliquer : la fiche du point le plus proche");
  const r = d[milieuEvolution(k)][vu.ligne];
  return tete(esc(nomPoint(r))) + ligne(`<b>${fmtN(r[5], 1)}</b> puis <b>${fmtN(r[6], 1)}</b> mg par litre (${fmtEcart(ecart(r))})`) + ligne(`${d.avant.join("-")}, puis ${d.apres.join("-")}`) + LIGNE_FICHE;
}

/** Bulle d'une carte de bruit : le niveau à cet endroit, comparé au repère de l'OMS. */
function bruitHtml(k: BruitKey, i: number, loin: boolean) {
  const c = bruitClasses(k)[i];
  const quoi = `${k.startsWith("bruit-rail") ? "Trains" : "Routes"} · ${isBruitNuit(k) ? "la nuit, de 22 h à 6 h" : "moyenne sur 24 heures"}`;
  return (
    `<div style="font-size:10px;letter-spacing:.12em;text-transform:uppercase;opacity:.75">${quoi}</div>` +
    `<div style="font-weight:600"><span style="display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:6px;background:${c.color}"></span>${c.label}</div>` +
    `<div style="opacity:.8;font-size:12px;margin-top:2px">Repère de l'OMS : ${BRUIT_OMS[k]} dB</div>` +
    (loin ? `<div style="opacity:.8;font-size:12px;margin-top:2px">Vue d'ensemble : niveau dépassé sur un dixième des environs. Zoomez pour voir chaque bande.</div>` : "")
  );
}

function pointsGeoJSON(d: PointsData | undefined, props: (r: (string | number)[], i: number) => Record<string, string | number>): GeoJSON.FeatureCollection {
  if (!d) return { type: "FeatureCollection", features: [] };
  const iLon = d.columns.indexOf("lon");
  const iLat = d.columns.indexOf("lat");
  return {
    type: "FeatureCollection",
    features: d.rows.map((r, i) => ({ type: "Feature", geometry: { type: "Point", coordinates: [r[iLon] as number, r[iLat] as number] }, properties: props(r, i) })),
  };
}

/** Sous les blocs de sols consommés, le terrain dit la part déjà artificialisée (teintes de scripts/rendus/artif.py). */
function solDesVilles(d: TerrLayers) {
  const byCode = communeValues("artif-ocs", d);
  const colors = encrePapier()
    ? ["#7C9068", "#93A67B", "#ADBB90", "#C4CDA8", "#D8D8C1", "#E6DFD0", "#DDD6CE"]
    : ["#0D3B2C", "#12492F", "#1C5A3C", "#35674A", "#56705A", "#6B7568", "#777A74"];
  return byCode && { breaks: [3, 6, 10, 18, 35, 70], colors, byCode };
}

const poses = new WeakMap<maplibregl.Map, Coulee[]>();
const evolPosee = new WeakMap<maplibregl.Map, LigneEvolution[]>();
const done = new WeakMap<maplibregl.Map, Set<object>>();

/** Met la carte à jour pour l'état courant. Retourne les classes de l'aplat (pour la légende). */
export function syncTerritoire(map: maplibregl.Map, st: State & { sol?: boolean; maisons?: boolean; sansAplat?: boolean; metal?: { liste: Coulee[]; volume: boolean } | null; evol?: { points: LigneEvolution[]; volume: boolean } | null }): void {
  // des maisons ou des ballons dessinés remplacent les aplats
  const fills = st.active && !st.maisons && !st.sansAplat && !POINT_KEYS.includes(st.key);
  for (const l of FILL_LAYERS) map.setLayoutProperty(l, "visibility", fills ? "visible" : "none");
  map.setLayoutProperty("baignade", "visibility", st.active && st.key === "baignade" ? "visible" : "none");
  map.setLayoutProperty("baignade-glow", "visibility", st.active && st.key === "baignade" ? "visible" : "none");
  map.setLayoutProperty("sis", "visibility", st.active && st.key === "casias" ? "visible" : "none");
  for (const l of ["zv-fill", "zv-line"]) map.setLayoutProperty(l, "visibility", st.active && st.key === "nitrates" ? "visible" : "none");
  for (const l of ["chlord", "chlord-glow"]) map.setLayoutProperty(l, "visibility", st.active && st.key === "chlordecone" ? "visible" : "none");
  for (const l of ["rocch", "rocch-glow"]) map.setLayoutProperty(l, "visibility", st.active && st.key === "littoral" ? "visible" : "none");
  map.setLayoutProperty("plages", "visibility", st.active && st.key === "plages" ? "visible" : "none");
  map.setLayoutProperty("steu", "visibility", st.active && st.key === "steu" ? "visible" : "none");
  map.setLayoutProperty("medic", "visibility", st.active && st.key === "medicaments" ? "visible" : "none");
  for (const l of ["mines-fill", "mines-bord", "mines-points"]) map.setLayoutProperty(l, "visibility", st.active && st.key === "mines" ? "visible" : "none");
  map.setLayoutProperty("algues", "visibility", st.active && st.key === "algues" ? "visible" : "none");
  for (const k of BRUIT_KEYS) if (map.getLayer(`bruit-${k}`)) map.setLayoutProperty(`bruit-${k}`, "visibility", st.active && st.key === k ? "visible" : "none");
  const metal = st.active && isMetal(st.key) && !st.metal?.volume;
  map.setLayoutProperty("metaux", "visibility", metal ? "visible" : "none");
  const evol = st.active && isEvolution(st.key) && st.evol && !st.evol.volume ? st.evol.points : null;
  map.setLayoutProperty("evolution", "visibility", evol ? "visible" : "none");
  map.setLayoutProperty("radio", "visibility", st.active && st.key === "radio" ? "visible" : "none");
  if (!st.active) return;
  const seen = done.get(map) ?? new Set<object>();
  done.set(map, seen);
  const b = st.data.baignade;
  if (b && !seen.has(b)) {
    seen.add(b);
    const c = b.columns;
    (map.getSource("baignade") as GeoJSONSource | undefined)?.setData(
      pointsGeoJSON(b, (r, i) => ({ i, q: r[c.indexOf("qualite")], precis: r[c.indexOf("precis")] ?? 1 })),
    );
  }
  const s = st.data.sis;
  if (s && !seen.has(s)) {
    seen.add(s);
    const c = s.columns;
    (map.getSource("sis") as GeoJSONSource | undefined)?.setData(pointsGeoJSON(s, (r) => ({ nom: r[c.indexOf("nom")], commune: r[c.indexOf("commune")], precis: r[c.indexOf("precis")] ?? 1 })));
  }
  const zv = st.data.nitrates_zv;
  if (zv && !isAbsent(zv) && !seen.has(zv)) {
    seen.add(zv);
    (map.getSource("nitrates_zv") as GeoJSONSource | undefined)?.setData(zv);
  }
  const ch = st.data.chlordecone;
  if (ch && !isAbsent(ch) && !seen.has(ch)) {
    seen.add(ch);
    (map.getSource("chlord") as GeoJSONSource | undefined)?.setData({
      type: "FeatureCollection",
      features: ch.rows.map((r, i) => ({ type: "Feature", geometry: { type: "Point", coordinates: [r[3], r[4]] }, properties: { i, m: r[2], c: chlordClass(r[5], r[8]) } })),
    });
  }
  const ro = st.data.rocch;
  if (ro && !isAbsent(ro) && !seen.has(ro)) {
    seen.add(ro);
    (map.getSource("rocch") as GeoJSONSource | undefined)?.setData({
      type: "FeatureCollection",
      features: ro.rows.map((r, i) => ({ type: "Feature", geometry: { type: "Point", coordinates: [r[2], r[3]] }, properties: { i, c: rocchClass(rocchRatio(ro, r[6])) } })),
    });
  }
  if (metal && st.metal && isMetal(st.key) && poses.get(map) !== st.metal.liste) {
    poses.set(map, st.metal.liste);
    const { vif, terne } = METAUX[st.key];
    (map.getSource("metaux") as GeoJSONSource | undefined)?.setData({
      type: "FeatureCollection",
      features: st.metal.liste.map((c) => ({ type: "Feature", geometry: { type: "Point", coordinates: (st.data.metaux as MetauxData).rows[c.ligne].slice(2, 4) as number[] }, properties: { r: c.r, f: c.fort ? 1 : 0 } })),
    });
    map.setPaintProperty("metaux", "circle-color", ["match", ["get", "f"], 1, vif, terne]);
  }
  if (evol && evolPosee.get(map) !== evol) {
    evolPosee.set(map, evol);
    (map.getSource("evolution") as GeoJSONSource | undefined)?.setData({
      type: "FeatureCollection",
      features: evol.map((r) => ({ type: "Feature", geometry: { type: "Point", coordinates: [r[3], r[4]] }, properties: { e: ecart(r) } })),
    });
  }
  const ep = st.data.steu;
  if (ep && !seen.has(ep)) {
    seen.add(ep);
    (map.getSource("steu") as GeoJSONSource | undefined)?.setData({
      type: "FeatureCollection",
      features: ep.rows.map((_, i) => {
        const s = ligneSteu(ep, i);
        return { type: "Feature", geometry: { type: "Point", coordinates: [s.lon, s.lat] }, properties: { i, e: steuEtat(s), t: Math.cbrt(s.charge ?? s.capacite) } };
      }),
    });
  }
  const pl = st.data.plages;
  if (pl && !seen.has(pl)) {
    seen.add(pl);
    (map.getSource("plages") as GeoJSONSource | undefined)?.setData({
      type: "FeatureCollection",
      features: pl.rows.map((_, i) => {
        const p = lignePlage(pl, i);
        return { type: "Feature", geometry: { type: "Point", coordinates: [p.lon, p.lat] }, properties: { i, c: plageClass(p.mediane), v: p.mediane } };
      }),
    });
  }
  const md = st.data.medicaments;
  if (md && !seen.has(md)) {
    seen.add(md);
    (map.getSource("medic") as GeoJSONSource | undefined)?.setData({
      type: "FeatureCollection",
      features: md.rows.map((_, i) => {
        const m = ligneMedic(md, i);
        return { type: "Feature", geometry: { type: "Point", coordinates: [m.lon, m.lat] }, properties: { i, c: medicClass(m.n8) } };
      }),
    });
  }
  const mi = st.data.mines;
  if (mi && !seen.has(mi)) {
    seen.add(mi);
    (map.getSource("mines-titres") as GeoJSONSource | undefined)?.setData({
      type: "FeatureCollection",
      features: contoursMines(mi).map((coordinates, i) => ({ type: "Feature", geometry: { type: "MultiPolygon", coordinates }, properties: { i, k: mi.titres.rows[i][2] } })),
    });
    const point = (lon: number, lat: number, properties: Record<string, string | number>): GeoJSON.Feature => ({ type: "Feature", geometry: { type: "Point", coordinates: [lon, lat] }, properties });
    (map.getSource("mines-points") as GeoJSONSource | undefined)?.setData({
      type: "FeatureCollection",
      features: [
        ...mi.uranium.rows.map((u) => point(u[2], u[3], { cle: `u:${u[0]}`, k: 8, t: u[6] >= 2 ? 1 : 0 })),
        ...mi.secteurs.rows.map((s) => point(s[2], s[3], { cle: `s:${s[0]}`, k: s[8], t: 1 + CLASSES_MINE[s[9]].rang })),
      ],
    });
  }
  const al = st.data.algues;
  if (al && !seen.has(al)) {
    seen.add(al);
    (map.getSource("algues") as GeoJSONSource | undefined)?.setData({
      type: "FeatureCollection",
      features: al.rows.map((_, i) => {
        const s = ligneAlgues(al, i);
        return { type: "Feature", geometry: { type: "Point", coordinates: [s.lon, s.lat] }, properties: { i, m: s.milieu, r: Math.sqrt(s.ha) } };
      }),
    });
  }
  const ra = st.data.radio;
  if (ra && !seen.has(ra)) {
    seen.add(ra);
    (map.getSource("radio") as GeoJSONSource | undefined)?.setData({
      type: "FeatureCollection",
      features: ra.rows.map((_, i) => {
        const b = ligneRadio(ra, i);
        return { type: "Feature", geometry: { type: "Point", coordinates: [b.lon, b.lat] }, properties: { i, s: radioSol(b) ?? -1 } };
      }),
    });
  }
  if (fills) colorier(map, st);
}

/** Ce dont dépendent les couleurs de l'aplat : tant que rien n'y change, elles ne sont pas refaites. */
const sources = ({ key, data: d, sol }: State & { sol?: boolean }): unknown[] => [
  key,
  !!sol,
  encrePapier(),
  ...(isBiv(key) ? [d.eau, d.casias, d.pesticides] : isArtif(key) ? [d.artif] : isLum(key) ? [d.lumiere] : key === "niveau" ? [d.niveau_vie] : [d[key as "pesticides"]]),
];
const coloriees = new WeakMap<maplibregl.Map, unknown[]>();

function colorier(map: maplibregl.Map, st: State & { sol?: boolean }) {
  const de = sources(st);
  if (coloriees.get(map)?.every((x, i) => x === de[i])) return;
  coloriees.set(map, de);
  let [byId, byCode]: [unknown, unknown] = ["rgba(255,255,255,0.03)", "rgba(255,255,255,0.03)"];
  if (isBiv(st.key)) {
    const b = bivariate(st.key, st.data);
    if (b) [byId, byCode] = bivExprs(b);
  } else {
    const vals = communeValues(st.key, st.data);
    if (vals) [byId, byCode] = fillExprs(st.key, st.sol ? (solDesVilles(st.data) ?? classify(st.key, vals, st.data)) : classify(st.key, vals, st.data));
  }
  map.setPaintProperty("tc-fill-fr", "fill-color", byId as maplibregl.ExpressionSpecification);
  map.setPaintProperty("tc-fill", "fill-color", byCode as maplibregl.ExpressionSpecification);
}

export { POINT_LAYERS };
