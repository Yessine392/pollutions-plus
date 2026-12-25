"use client";

import { tuneBasemap } from "@/lib/basemap";
import { appliquerFond, relief3d, snapshotBase } from "@/lib/fondMap";
import { poserMasque, syncMasque } from "@/lib/masque";
import { FOND_DEFAUT, FOND_PAR_ID, type FondState } from "@/lib/fonds";
import { ZOOM_COLONNES, NAPPES_CREUX, RIVIERE_PAPIER, RIVIERE_SOMBRE, SAT_NIVEAUX, ZOOM_RENDU, billesGeoJSON, cernerColonne, colonneEn, couleursSat, milieuxColonnes, poserBilles, genreNappe, poserPapier, poserPuits, poserRendus, puitsGeoJSON, renduNappe, syncRendu, type NappeKey, type PuitsLoin, type GenreNappe, type RenduId, type Survol } from "@/lib/papier";
import { StrateLayer, champDepuisGrille, champCreux, champSatellite, type Champ, type Strates } from "@/lib/strateLayer";
import { type FormeAir, NIVEAUX_BRUME, couleurBrume, couleurForme, echelleBrume, solDe } from "@/lib/airFormes";
import { BrumeLayer } from "@/lib/brumeLayer";
import { FleursLayer } from "@/lib/fleursLayer";
import { type Pollens, htmlSaison, htmlSurvol } from "@/lib/pollens";
import { Vitrail } from "@/lib/vitrail";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { reprendreCadrage } from "@/lib/cadrage";
import FondsPanel from "./FondsPanel";
import { IconePleinEcran } from "./carte/PanneauBoutons";
import { margeGauche, margesTelephone } from "@/lib/panneau";
import { encreStation, iconeRejet, precisionEau, versStation } from "@/lib/rejets";
import { Echelle } from "@/lib/echelle";
import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource, ImageSource, Map as MLMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { type AirGrid, sampleGridSmooth } from "@/lib/grid";
import { libelleDureeGuide } from "@/lib/guideOms";
import { type Mesure, heureDuLieu, trancheHoraire } from "@/lib/mesures";
import { type Emitter, PlumeLayer } from "@/lib/plumeLayer";
import { type Releve, cleBaignade, cleMasse, ligneBaignade, mesureEau } from "@/lib/releves";
import { SpikeLayer } from "@/lib/spikeLayer";
import { cernerApprox, mentionPosition, positionHTML } from "@/lib/positions";
import { type HexPoint, hexBin, hexRadius } from "@/lib/hex";
import { WindLayer } from "@/lib/windLayer";
import { FlowLayer, RIVER_STYLE, byZoom, mercX, mercY, type FlowPath } from "@/lib/flowLayer";
import { FieldLayer, type FieldScale } from "@/lib/fieldLayer";
import { TROIS, disposer, encreGouttes, goutteHTML, type Goutte, type RobinetData } from "@/lib/gouttes";
import { GROSSIT, GouttesLayer, ZOOM_PLEIN } from "@/lib/gouttesLayer";
import { type Bache, css, lireCarreau, teinteAmmoniac } from "@/lib/ammoniac";
import { type Lichens, classe, cssRvb, dose, lireLichen, teinteClasse } from "@/lib/azote";
import { LichenLayer } from "@/lib/lichenLayer";
import { AtmoLayer } from "@/lib/atmoLayer";
import { BacheLayer } from "@/lib/bacheLayer";
import { MoulinsLayer } from "@/lib/moulinsLayer";
import { type LieuAir, dominanteAir, lireMoulin, moyenneAir, pic, teintesMoulins } from "@/lib/moulins";
import { JOURS_ROUGE, contoursGeoJSON, couleurPm10, PALIERS_PM10, fumeeEn, hectares, jourLong, mesuresGeoJSON, pointsGeoJSON } from "@/lib/feux";
import { AllumettesLayer, FumeeLayer } from "@/lib/feuxLayer";
import type { FeuxCarte } from "./carte/useFeux";
import { type Maille, couleurClasse, lireMaille, teintesAtmo } from "@/lib/atmoCarte";
import { type MasqueFrance, masqueFrance } from "@/lib/franceMask";
import { type ZoneAir, ZONES_AIR } from "@/lib/outremer";
import { poserOmbrage, poserSocle, surSocle } from "@/lib/socle";
import { placerAnnots } from "@/lib/placerAnnots";
import { type ReseauCarte, decodeTrace, reseauPaths, rubansPaths, widthFromDischarge } from "@/lib/rivers";
import { coursDuReseau, coursSelection, emprise, nomCours } from "@/lib/cours";
import { bivariate, BRETAGNE, type EN_VOLUME, isVolume, communeValues, isAbsent, isLum, isMetal, isEvolution, ligneAlgues, ligneSteu, ligneRadio, TERR, type TerrLayers, type TerrKey } from "@/lib/territoire";
import { type AutourCarte, cadrerAutour, dansLeCercle, dessinerAutour, infobulleAutour, pointSous } from "@/lib/autourMap";
import type { Site } from "@/lib/vueSite";
import type { Annot } from "@/lib/annotations";
import { PLAST_ACC, PLAST_CATS, PLAST_COLOR, PLAST_FEU, PLAST_LABEL, plastAccidentHTML, plastAccidentsGeoJSON, plastiqueGeoJSON, plastiqueHTML, type PlastCat, type PlastiqueData } from "@/lib/plastique";
import { ZOOM_EPCI, bouquet, mailleGes, rayonBallon } from "@/lib/ges";
import { ACC_RAMP, SEVESO_BAS, SEVESO_HAUT, accidentHTML, accidentsGeoJSON, ficheAria, sevesoGeoJSON, sevesoHTML } from "@/lib/seveso";
import { chargerObjets, lignePlage, type RenduPlages } from "@/lib/plages";
import { FeutreLayer } from "@/lib/feutreLayer";
import { type Creux, type RejetsEau, type SitePoids, type Usines, creuser, ligneEau, poidsHtml, poserUsines, sitesPoids, syncUsines, tuyauHtml, vanneHtml } from "@/lib/usines";
import { dechetsHtml, ligneDechets, poserDechets, syncDechets } from "@/lib/dechets";
import { encre } from "@/lib/theme";
import { AIDE_CLAVIER, clavierCarte } from "@/lib/clavierCarte";
import { MetauxLayer } from "@/lib/metauxLayer";
import { SequinsLayer } from "@/lib/sequinsLayer";
import { type LigneEvolution, milieuEvolution, MIN_POINTS, type Sequin, treillis, viser, ZOOM_POINTS } from "@/lib/evolution";
import { METAUX, couleeSous, coulees, type Coulee } from "@/lib/metaux";
import { evolutionHtml, metauxHtml, addTerritoireLayers, bindTerritoirePopups, communeSous, gesHtml, rocchHtml, baignadeHtml, steuHtml, reperesPlages, creuserMines, mineHtml, mineSous, alguesHtml, caseAlguesHtml, radioHtml, LIGNE_FICHE, LIGNE_FICHE_GES, syncTerritoire, medicHtml, maisonHtml } from "@/lib/territoireMap";
import { ligneMedic } from "@/lib/medicaments";
import { syncPlateaux } from "@/lib/plateaux";
import { syncMatieres } from "@/lib/matieres";
import { TissuLayer, TRAME, lireQuadrillage, tisser } from "@/lib/tissuLayer";
import { bulleGoutte } from "@/lib/cinqTeintes";
import { type CartonRendu, type SolsCarte, trouLoin, vueBriques, vueBuvard, vueCarton, vueRivets } from "@/lib/cinqVues";
import { VagueLayer } from "@/lib/vagueLayer";
import { adapterFinesse } from "@/lib/finesse";
import { couleurCommune } from "@/lib/tableCommunes";
import { VolumeLayer } from "@/lib/volumeLayer";
import { cernerMasse, syncMasses, type Masses } from "@/lib/nappesNommees";
import { EMPRISE_MERS, type VueNavires, poserNavires } from "@/lib/naviresMap";
import { cleMaille } from "@/lib/navires";
import { type Cible, VolumesPres, piedSurCarte, vueAlgues, vueArtif, vueBaignade, vueBilles, vueDechets, vueGes, vueLittoral, vueMedicaments, vueMaisons, vueMasses, vueMines, vueNappes, vuePesticides, vuePlages, vuePoids, vueVannes, vuePuits, vueRadio, vueSteu, type Puits, type VuePres } from "@/lib/volumesPres";
import { ZOOM_PRES, lisse } from "@/lib/volumes";
import { STYLE_CARTO } from "@/lib/carto";
import { sourcesCarte } from "@/lib/creditsCarte";
import { creditsHtml } from "@/lib/sources";
import {
  AIR,
  AIR_COLORS,
  type AirKey,
  INDUS,
  type IndusKey,
  RIVER,
  type SatData,
  airUnit,
  satAt,
  satColor,
  isMg,
  bassinStats,
  type RiverKey,
  EAU,
  type WaterKey,
  type EauKey,
  WATER_STEPS,
  waterRamp,
  hexRgb,
  encrePapier,
  airColor,
  fmt,
  fmtMass,
} from "@/lib/pollutants";

maplibregl.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");

// Tuiles communales du site : le code INSEE devient un nombre (2A004 → 200004, 2B004 → 201004),
// même règle que scripts/build_communes_tiles.py
function comCode(f: maplibregl.MapGeoJSONFeature): string {
  if (f.properties?.code_insee) return String(f.properties.code_insee);
  const n = Number(f.id);
  if (n >= 200000) return (n >= 201000 ? "2B" : "2A") + String(n % 1000).padStart(3, "0");
  return String(n).padStart(5, "0");
}

export type EauData = {
  /** rivières outre-mer : période lue quand la publication est en retard */
  periodes?: Record<string, [string, string]>;
  updated: string | null;
  columns: string[];
  rows: (string | number | null)[][];
};

export type Station = {
  code: string;
  nom: string;
  commune: string;
  zone: string;
  lon: number;
  lat: number;
  values: Record<string, Mesure>;
};

export type IndusData = {
  /** Déclarations manifestement fausses, retirées des valeurs : [polluant, kg déclarés, médiane des autres années] */
  ecartes?: Record<string, [string, number, number | null][]>;
  source: string;
  annee: number;
  columns: string[];
  rows: (string | number | [string, string, number][])[][];
};

export type Mode = "air" | "eau" | "rivieres" | "industrie" | "territoire";
const NO_CALQUES: Mode[] = [];
/** La vue est-elle affichée, en principale ou en couche superposée ? */
/** Passe les noms de villes du fond par-dessus une couche, et les renforce en foncé ; renvoie de quoi les remettre à leur place. */
function monterVilles(map: MLMap, sur: string): () => void {
  const ordre = map.getLayersOrder();
  const noms = ordre.filter((id) => /place|city|town|village/i.test(id) && !/country|state|continent/i.test(id) && map.getLayer(id)?.type === "symbol");
  const suivant = new Map(noms.map((id) => [id, ordre[ordre.indexOf(id) + 1]]));
  const avant = ordre[ordre.indexOf(sur) + 1];
  for (const id of noms) map.moveLayer(id, avant);
  // En foncé, le gris discret du fond se perd sur les jetons : texte blanc, halo plein
  const encre = encrePapier() ? [] : ([["text-color", "#f6f8fc"], ["text-halo-color", "rgba(5,8,16,0.95)"], ["text-halo-width", 1.8]] as const);
  const repris = noms.flatMap((id) =>
    encre.map(([cle, valeur]) => {
      const ancien = map.getPaintProperty(id, cle);
      map.setPaintProperty(id, cle, valeur);
      return { id, cle, valeur, ancien };
    }),
  );
  return () => {
    // un changement de fond a pu recolorer les noms entre-temps : ne rendre que ce qui est encore à nous
    for (const { id, cle, valeur, ancien } of repris) if (map.getLayer(id) && map.getPaintProperty(id, cle) === valeur) map.setPaintProperty(id, cle, ancien);
    // de la dernière à la première : la couche qui la suivait est déjà revenue
    [...noms].reverse().forEach((id) => map.getLayer(id) && map.moveLayer(id, map.getLayer(suivant.get(id) ?? "") ? suivant.get(id) : undefined));
  };
}
/** Couches de la vue Industrie, de la plus basse à la plus haute. */
const SITES = ["sols", "industrie-glow", "industrie", "datacenters-glow", "datacenters", "accidents", "accidents-grands", "accidents-noms", "billes", "plast-acc", "plastique", "seveso-halo", "seveso"];
/** Couches que la carte des déchets remplace, en volume comme à plat */
const AUTRES_SITES = SITES.filter((l) => l !== "billes");
/** Accidents ARIA : tous en points, les plus connus avec un anneau et leur nom */
const ACCIDENTS = ["accidents", "accidents-grands"];
/** De près, les billes se dressent devant les sites, qui restent à leur pied ; sans elles, les sites reviennent au-dessus de tout. */
function rangerSites(map: MLMap, enBilles: boolean) {
  const ordre = map.getLayersOrder();
  const la = SITES.filter((id) => ordre.includes(id));
  const devant = ordre.indexOf("volumes-pres") > ordre.indexOf(la[la.length - 1]);
  if (!la.length || !ordre.includes("volumes-pres") || devant === enBilles) return;
  const avant = enBilles ? "volumes-pres" : ordre.includes("coupe-halo") ? "coupe-halo" : undefined;
  for (const id of la) map.moveLayer(id, avant);
}
/** L'indice ATMO remplace le champ d'air sur la vue détaillée. */
const atmoOn = (st: { mode: Mode; scale: Scale; atmo: unknown }) => st.mode === "air" && st.scale === "points" && !!st.atmo;
/** La bâche de l'ammoniac aussi. */
const nh3On = (st: { mode: Mode; scale: Scale; nh3: unknown }) => st.mode === "air" && st.scale === "points" && !!st.nh3;
/** Les lichens de l'azote déposé aussi. */
const azoteOn = (st: { mode: Mode; scale: Scale; azote: unknown }) => st.mode === "air" && st.scale === "points" && !!st.azote;
/** Les moulins des pesticides aussi. */
const moulinsOn = (st: { mode: Mode; scale: Scale; moulins: unknown }) => st.mode === "air" && st.scale === "points" && !!st.moulins;
/** Les feux et leur fumée, à la place du champ d'air sur la vue détaillée. */
const feuxOn = (st: { mode: Mode; scale: Scale; feux: unknown }) => st.mode === "air" && st.scale === "points" && !!st.feux;
/** Une carte de la vue Air qui remplace le champ des concentrations. */
const airRemplace = (st: { mode: Mode; scale: Scale; atmo: unknown; nh3: unknown; azote: unknown; moulins: unknown; feux: unknown }) => atmoOn(st) || nh3On(st) || azoteOn(st) || moulinsOn(st) || feuxOn(st);
const COUCHES_FEUX = ["feux-contour", "feux-trait", "feux-disques", "feux-mesures"];
const vueOn = (st: { mode: Mode; calques: Mode[] }, m: Mode) => st.mode === m || st.calques.includes(m);

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);

export type Scale = "gouttes" | "masses" | "puits" | "creux" | "champ" | "points" | "hex" | "dep" | "reg" | "tiles" | "rubans" | "bassins" | "communes";
export type Parc = {
  nom: string;
  type: "pn" | "pnr";
  bbox: [number, number, number, number];
  eau: Record<WaterKey, [number, number, number]>;
  riv: Record<RiverKey, [number, number, number]>;
  ind: { n: number; co2: number };
  sols: number;
};
export type RubansData = {
  fleuves: ({ nom: string; sens: boolean; km: number; stations: number } & Record<RiverKey, { n: number; moy: number | null; over: number }>)[];
  troncons: [number, [number, number][], number | null, number | null, number | null][];
};
// Valeur affichée pour un territoire : couleur de l'aplat et texte de l'infobulle
export type TerrVals = Record<string, { color: string; text: string; nom: string; /** hauteur du relief, 0 à 1 */ h?: number }>;

// Couleur d'accent de chaque vue (mêmes triplets que --pp-* dans globals.css), pour le liseré de côte
const ACCENTS: Record<Mode | "nappes", [number, number, number]> = {
  air: [94, 234, 212],
  eau: [251, 113, 133],
  rivieres: [56, 189, 248],
  nappes: [129, 140, 248],
  industrie: [251, 146, 60],
  territoire: [190, 242, 100],
};

// Hauteur du relief des territoires au sommet de l'échelle, en mètres (la France fait ~1 000 km de large)
const RELIEF_M = 90000;
// Colonnes de la maille : plus fines, donc un peu plus hautes pour se lire
const HEX_RELIEF_M = 110000;
const HEX_FILL_OPACITY: maplibregl.ExpressionSpecification = ["case", ["!=", ["get", "has"], true], 0, ["boolean", ["feature-state", "hover"], false], 1, 0.82];
// Sites industriels : les gros disques laissent voir ce qu'ils recouvrent, leur bord net les cerne
const INDUS_OPACITY: maplibregl.ExpressionSpecification = ["interpolate", ["linear"], ["get", "size"], 0, 0.6, 0.12, 0.85, 0.5, 0.55, 1, 0.45];
const INDUS_VERS_STATION: maplibregl.ExpressionSpecification = [">", ["get", "station"], ["*", 0.5, ["get", "v"]]];
const INDUS_STROKE: maplibregl.ExpressionSpecification = ["interpolate", ["linear"], ["zoom"], 4, ["case", INDUS_VERS_STATION, 1.8, 0.6], 10, ["case", INDUS_VERS_STATION, 3, 1.4]];
const TERR_FILL_OPACITY: maplibregl.ExpressionSpecification = ["case", ["boolean", ["feature-state", "hover"], false], 0.92, 0.68];

// Cadrage d'ouverture : la France entière dans l'espace libre, à droite du panneau et du cartouche, au-dessus
// de la frise. Sur téléphone, entre la barre du haut et le volet du bas. Panneau masqué : la place est rendue à la carte.
/** Marge du haut sur ordinateur ; les ballons montent au-dessus de leur attache et dépasseraient au nord. */
const margeHaut = (st: { mode: Mode; terrKey: TerrKey; aPlat: boolean }) => (st.mode === "territoire" && st.terrKey === "ges" && !st.aPlat ? 105 : 40);
function cadrage(menuFerme = false, top = 40): { center: [number, number]; zoom: number } | { bounds: [number, number, number, number]; fitBoundsOptions: maplibregl.FitBoundsOptions } {
  const w = window.innerWidth;
  if (w < 640) return { bounds: [-5.2, 41.3, 9.6, 51.1], fitBoundsOptions: { padding: { ...margesTelephone(), left: 6, right: 6 } } };
  const large = w >= 1280;
  return {
    bounds: [-5.2, 41.3, 9.6, 51.1],
    fitBoundsOptions: { padding: { left: (large ? 480 : 400) - (menuFerme ? 160 : 0), right: large ? 30 : 60, top, bottom: Math.min(110, window.innerHeight * 0.13) } },
  };
}

export type Place = {
  label: string;
  lat: number;
  lon: number;
  citycode?: string;
  /** une adresse ou une rue, pas une commune entière : la fiche s'ouvre sur ce qui l'entoure */
  adresse?: boolean;
  /** position de l'appareil : jamais écrite dans l'adresse de la page ni gardée ; précision annoncée, en mètres */
  appareil?: { precision: number };
};

type Props = {
  mode: Mode;
  airKey: AirKey;
  airGrid: AirGrid | null;
  /** territoire d'outre-mer survolé : le champ d'air s'y découpe sur son propre contour */
  zoneAir?: ZoneAir | null;
  timeIdx: number;
  waterKey: EauKey;
  eau: EauData | null;
  /** Gouttes : les polluants du robinet côte à côte ; `ensemble` montre les trois à la fois */
  robinet?: RobinetData | null;
  ensemble?: boolean;
  /** la carte graphique ne sait pas dessiner les gouttes : la page reprend le champ */
  onSansGouttes?: () => void;
  /** la carte graphique ne sait pas dessiner le métal en volume */
  onSansMetal?: () => void;
  onSansSequins?: () => void;
  place: Place | null;
  onPick: (p: Place) => void;
  /** Un second clic sur le point choisi, ou sur son repère, le désélectionne */
  onUnpick: () => void;
  /** Panneau de gauche masqué : la carte se recadre dans la place libérée */
  menuFerme: boolean;
  pleinEcran: boolean;
  onPleinEcran: () => void;
  /** Clic sur un site (usine, sol pollué, SIS, data center) : ouvre la vue satellite */
  /** clic sur un point de mesure : sa fiche s'ouvre à la place de celle du lieu */
  onReleve?: (r: Releve) => void;
  /** la carte en ballons passe des départements aux intercommunalités, ou l'inverse */
  onGesPres?: (pres: boolean) => void;
  /** endroit marqué sur la carte : le lieu choisi, ou le point de mesure dont la fiche est ouverte */
  /** `zoom` : approche à ne pas dépasser ; `zoomMin` : approche au moins jusque-là (9,5 sinon) */
  repere?: { lat: number; lon: number; zoom?: number; zoomMin?: number } | null;
  /** bilan des nappes nommées, chargé avec leur carte */
  masses?: Masses | null;
  onSite?: (s: Site) => void;
  /** « Autour de chez moi » : le cercle du rayon et ce qu'il contient ; clic sur un point, ou à côté (null) */
  autour?: AutourCarte | null;
  onAutour?: (id: string | null) => void;
  stations: Station[];
  indus: IndusData | null;
  indusKey: IndusKey;
  riv: EauData | null;
  rivKey: RiverKey;
  sols: EauData | null;
  showSols: boolean;
  dc: EauData | null;
  showDc: boolean;
  /** Établissements Seveso (Géorisques) et accidents liés (ARIA, BARPI) */
  seveso?: EauData | null;
  showSeveso?: boolean;
  accidents?: EauData | null;
  showAccidents?: boolean;
  /** Accidents en billes empilées, à la place des disques et des points de la vue Industrie */
  billes?: boolean;
  /** Carte des décharges et des incinérateurs, à la place des autres sites de la vue Industrie */
  dechets?: boolean;
  /** vue Industrie : rejets des usines dans l'eau (vannes) ou dans l'air (poids), seuls sur la carte */
  usines?: Usines | null;
  /** Sols pollués en gouttes d'encre, ou sites du plastique en briques, à la place des autres sites */
  formeSites?: FormeSites | null;
  /** Sites du plastique (Géorisques) et accidents qui citent un plastique (ARIA) */
  plastique?: PlastiqueData | null;
  showPlast?: boolean;
  showPlastAcc?: boolean;
  plastCats?: PlastCat[];
  showWind: boolean;
  /** apparition des cartes en vague (coupée avec les autres animations) */
  vagues?: boolean;
  scale: Scale;
  terrVals: TerrVals | null;
  showPlumes: boolean;
  showSpikes?: boolean;
  rubans: RubansData | null;
  reseau?: ReseauCarte | null;
  /** cours d'eau choisi dans le réseau détaillé (et, si bassin, tous ses affluents) */
  coursSel?: { id: number; bassin: boolean } | null;
  onCours?: (id: number | null) => void;
  parcs: Parc[] | null;
  showParcs: boolean;
  sat: SatData | null;
  showSat: boolean;
  /** indice ATMO officiel du jour choisi, en jetons empilés ; null : la carte des concentrations */
  atmo?: { mailles: Maille[]; pas: number } | null;
  onAtmoFail?: () => void;
  /** ammoniac de l'agriculture, en bâche gonflée ; null : la carte des concentrations */
  nh3?: Bache | null;
  onNh3Fail?: () => void;
<<<<<<< HEAD
  /** azote déposé sur les bois, en lichens ; null : la carte des concentrations */
  azote?: Lichens | null;
  onAzoteFail?: () => void;
=======
  /** ouvre Lyon rue par rue ; absent : pas d'entrée sur la carte */
  onLyon?: () => void;
>>>>>>> origin/main
  /** pesticides mesurés dans l'air, un moulin par lieu ; null : la carte des concentrations */
  moulins?: { lieux: LieuAir[]; aPlat: boolean } | null;
  onMoulinsFail?: () => void;
  /** feux, fumée et mesures du jour choisi ; null : une autre carte de l'air */
  feux?: FeuxCarte | null;
  feuxPlat?: boolean;
  onFeuxFail?: () => void;
  terrKey: TerrKey;
  terrData: TerrLayers;
  /** Territoire : aplats et points au lieu des volumes */
  aPlat?: boolean;
  /** Air : vitrail (ozone), brume (particules) ou fleurs (pollens) ; null : les feuilles de papier découpé */
  forme?: FormeAir | null;
  pollens?: Pollens | null;
  /** pollen mis en avant dans les fleurs ; null : tous */
  pollenSel?: AirKey | null;
  /** autres vues superposées à la vue principale (rendu allégé) */
  calques?: Mode[];
  /** Aplats par territoire en relief 3D (hauteur = valeur) */
  relief?: boolean;
  /** valeurs extrêmes nommées à leur place sur la carte (façon mapped.earth) */
  annots?: Annot[] | null;
  /** profil en coupe : extrémités A et B, et position survolée (0..1) dans le profil */
  coupe?: { pts: [number, number][]; survol: number | null } | null;
  /** Fond de carte, teinte et habillage (relief, courbes, cours d'eau, limites) */
  fond?: FondState;
  onFond?: (f: FondState) => void;
};

/** Couches du territoire dessinées en volume, sur fond clair comme sur fond foncé ; null : aucun rendu, le filet des navires est dessiné en direct */
const TERR_RENDU: Record<Exclude<(typeof EN_VOLUME)[number], "niveau">, RenduId | null> = { ges: "ges", pesticides: "pesticides", artif: "artif", radon: "radon", baignade: "baignade", littoral: "littoral", nitrates: "zones", steu: "steu", plages: "plages", medicaments: "medicaments", mines: "mines", algues: "algues", navires: null, radio: "radio", casias: "rouille", "x-pest": "tissu", "lumiere-ext": "carton" };
/** Formes de la vue Industrie qui remplacent les points des sites */
export type FormeSites = "buvard" | "briques";

// Strates de l'air : trois feuilles par palier de la légende ; la couleur est celle du milieu de la feuille
function stratesAir(k: AirKey): Strates {
  const { bands, who } = AIR[k];
  const niveaux: number[] = [];
  for (let i = 0; i < bands.length - 1; i++) for (const t of [1 / 3, 2 / 3, 1]) niveaux.push(bands[i] + (bands[i + 1] - bands[i]) * t);
  return { niveaux, couleurs: [0, ...niveaux].map((v, i, l) => airColor(k, (v + (l[i + 1] ?? v)) / 2)), guide: who };
}
/** Échelles de la vue Nappes portées par un rendu */
const GENRES: Partial<Record<Scale, GenreNappe>> = { creux: "nappes", puits: "puits", masses: "masses" };
/** Les maisons sont dessinées en direct à tous les zooms : aucun rendu calculé d'avance, mêmes conditions que les autres volumes. */
const maisonsVoulues = (st: { mode: Mode; calques: Mode[]; terrKey: TerrKey; aPlat: boolean }, f: FondState) =>
  st.mode === "territoire" && st.terrKey === "niveau" && !st.aPlat && !f.hab.relief3d && !st.calques.includes("air") && (f.fond === "papier" || f.fond === "sombre");
/** Vannes et poids des usines : eux aussi dessinés en direct à tous les zooms. */
const usinesEnVolume = (st: { usines: Usines | null; aPlat: boolean }, f: FondState) => (st.usines && !st.aPlat && !f.hab.relief3d && (f.fond === "papier" || f.fond === "sombre") ? st.usines : null);
/** Rendu calculé d'avance à montrer pour la vue en cours (sur les deux fonds du site, le clair et le foncé). */
function renduVoulu(st: { mode: Mode; calques: Mode[]; scale: Scale; terrKey: TerrKey; rivKey: RiverKey; coursSel: unknown; billes: boolean; dechets: boolean; formeSites: FormeSites | null; aPlat: boolean }, f: FondState): RenduId | null {
  // le bloc des nappes est détouré : il se pose sur tous les fonds
  const genre = GENRES[st.scale];
  if (st.mode === "rivieres" && genre && RIVER[st.rivKey].milieu === "nap") return renduNappe(st.rivKey as NappeKey, genre);
  // les billes ont leur propre sol : elles s'affichent quel que soit le fond
  if (st.mode === "industrie" && st.billes && st.scale === "points" && !st.calques.length) return f.hab.relief3d ? null : "billes";
  if (f.fond !== "papier" && f.fond !== "sombre") return null;
  if (st.mode === "industrie" && st.formeSites) return f.hab.relief3d || st.aPlat ? null : st.formeSites;
  if (st.mode === "industrie" && st.dechets) return f.hab.relief3d || st.aPlat ? null : "dechets";
  if (st.mode === "territoire" && !st.calques.includes("air")) {
    // volumes dessinés couchés vers le nord : ils ne se drapent pas sur un terrain en 3D
    if (st.terrKey === "niveau") return null;
    if (isVolume(st.terrKey)) return f.hab.relief3d || st.aPlat ? null : TERR_RENDU[st.terrKey];
    if (st.terrKey === "lumiere") return "nuit";
  }
  if (st.mode === "rivieres" && st.scale === "rubans" && !st.coursSel && (st.rivKey === "no3" || st.rivKey === "gly" || st.rivKey === "ampa")) return `rivieres-${st.rivKey}`;
  return null;
}

/** Bulles des gouttes d'encre et des briques vues de près */
function gouttePres(d: SolsCarte, g: { sites: number[]; parts: number[]; exact: boolean }): string {
  const [iNom, iCom, iStatut] = ["nom", "commune", "statut"].map((c) => d.columns.indexOf(c));
  const r = d.rows[g.sites[0]];
  const seul = g.sites.length === 1;
  return bulleGoutte({
    sites: g.sites.length,
    parts: g.parts,
    titre: seul ? String(r[iNom] || "Site pollué") : `${fmt(g.sites.length)} sites pollués`,
    lieu: seul ? `${r[iCom]} · instruction ${String(r[iStatut]).toLowerCase()}` : g.exact ? `au même endroit, à ${r[iCom]}` : `autour de ${r[iCom]}`,
    theme: encrePapier() ? "papier" : "sombre",
    separable: !seul && !g.exact,
  });
}
function briquePres(d: PlastiqueData, b: { site: number; accident: boolean; pile: number }): string {
  const p = Object.fromEntries(d.columns.map((c, i) => [c, d.rows[b.site][i]])) as Record<string, string | number>;
  return (b.accident ? `<div style="font-weight:600">Un accident sur ce site</div>` : "") + plastiqueHTML(p) + positionHTML(p.precis);
}

/** Métaux des sols et sequins en volume : dessinés en direct, sur les deux fonds du site comme les autres volumes. */
const enDirect = (st: { mode: Mode; calques: Mode[]; terrKey: TerrKey; aPlat: boolean }, f: FondState) =>
  st.mode === "territoire" && (isMetal(st.terrKey) || isEvolution(st.terrKey)) && !st.aPlat && !st.calques.includes("air") && (f.fond === "papier" || f.fond === "sombre") && !f.hab.relief3d;

// Rend l'image du NO2 satellite : une maille par pixel en longitude, lignes rééchantillonnées en Mercator
function renderSat(d: SatData): string {
  const W = d.lons.length;
  const H = Math.round(d.lats.length * 1.45);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const img = ctx.createImageData(W, H);
  const merc = (x: number) => Math.log(Math.tan(Math.PI / 4 + (x * Math.PI) / 360));
  const invMerc = (y: number) => 2 * Math.atan(Math.exp(y)) - Math.PI / 2;
  const top = merc(d.lats[0]);
  const bottom = merc(d.lats[d.lats.length - 1]);
  const dLat = d.lats[0] - d.lats[1];
  for (let py = 0; py < H; py++) {
    const lat = (invMerc(top - (py / (H - 1)) * (top - bottom)) * 180) / Math.PI;
    const f = Math.min(d.lats.length - 1, Math.max(0, (d.lats[0] - lat) / dLat));
    const j0 = Math.floor(f);
    const j1 = Math.min(d.lats.length - 1, j0 + 1);
    const t = f - j0;
    for (let px = 0; px < W; px++) {
      const a = d.values[j0 * W + px];
      const b = d.values[j1 * W + px];
      const o = (py * W + px) * 4;
      if (a < 0 && b < 0) continue; // pas assez de passages sans nuage : transparent
      const v = a < 0 ? b : b < 0 ? a : a + (b - a) * t;
      const [r, g, bl] = satColor(v);
      const edge = Math.min(px, W - 1 - px, py, H - 1 - py) / (Math.min(W, H) * 0.08);
      img.data[o] = r;
      img.data[o + 1] = g;
      img.data[o + 2] = bl;
      img.data[o + 3] = (90 + 150 * Math.min(1, v / 110)) * Math.min(1, edge);
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL("image/png");
}

// Rend une image (dataURL) du champ de pollution pour une heure donnée
function renderFrame(g: AirGrid, key: AirKey, t: number, canvas: HTMLCanvasElement): string {
  const W = canvas.width;
  const H = canvas.height;
  const ctx = canvas.getContext("2d")!;
  const img = ctx.createImageData(W, H);
  const lonMin = g.lons[0];
  const lonMax = g.lons[g.lons.length - 1];
  const latMin = g.lats[0];
  const latMax = g.lats[g.lats.length - 1];
  const merc = (d: number) => Math.log(Math.tan(Math.PI / 4 + (d * Math.PI) / 360));
  const invMerc = (y: number) => 2 * Math.atan(Math.exp(y)) - Math.PI / 2;
  const mercMin = merc(latMin);
  const mercMax = merc(latMax);
  const who = AIR[key].who;
  const frame = g.values[key]?.[t];
  const vals = new Float32Array(W * H);
  if (frame) {
    // Même interpolation bicubique que sampleGridSmooth, mais séparée : chaque ligne de la grille
    // est d'abord interpolée en longitude pour toutes les colonnes de l'image (une seule fois),
    // puis chaque pixel ne mélange plus que 4 valeurs en latitude. Environ 5 fois moins de calcul.
    const nx = g.lons.length;
    const ny = g.lats.length;
    const cr = (p0: number, p1: number, p2: number, p3: number, s: number) =>
      p1 + 0.5 * s * (p2 - p0 + s * (2 * p0 - 5 * p1 + 4 * p2 - p3 + s * (3 * (p1 - p2) + p3 - p0)));
    const cx = (x: number) => Math.max(0, Math.min(nx - 1, x));
    const rowsX = new Float32Array(ny * W);
    for (let px = 0; px < W; px++) {
      const lon = lonMin + (px / (W - 1)) * (lonMax - lonMin);
      const fx = (lon - g.lons[0]) / (g.lons[1] - g.lons[0]);
      const x1 = Math.min(Math.floor(fx), nx - 2);
      const tx = fx - x1;
      const a = cx(x1 - 1);
      const b = cx(x1);
      const c = cx(x1 + 1);
      const d = cx(x1 + 2);
      for (let j = 0; j < ny; j++) rowsX[j * W + px] = cr(frame[j * nx + a], frame[j * nx + b], frame[j * nx + c], frame[j * nx + d], tx);
    }
    const cy = (y: number) => Math.max(0, Math.min(ny - 1, y)) * W;
    for (let py = 0; py < H; py++) {
      // l'image est étirée en projection Mercator : on échantillonne donc à latitude Mercator régulière
      const lat = (invMerc(mercMax - (py / (H - 1)) * (mercMax - mercMin)) * 180) / Math.PI;
      const fy = (lat - g.lats[0]) / (g.lats[1] - g.lats[0]);
      const y1 = Math.min(Math.floor(fy), ny - 2);
      const ty = fy - y1;
      const r0 = cy(y1 - 1);
      const r1 = cy(y1);
      const r2 = cy(y1 + 1);
      const r3 = cy(y1 + 2);
      for (let px = 0; px < W; px++) vals[py * W + px] = Math.max(0, cr(rowsX[r0 + px], rowsX[r1 + px], rowsX[r2 + px], rowsX[r3 + px], ty));
    }
  }
  // couleurs : table de 1 024 teintes calculée une fois, plutôt qu'un dégradé recalculé à chaque pixel
  const bands = AIR[key].bands;
  const vMax = bands[bands.length - 1] * 1.05;
  const LUT = 1024;
  const lut = new Uint8ClampedArray(LUT * 3);
  for (let i = 0; i < LUT; i++) {
    const [r, gg, b] = airColor(key, (i / (LUT - 1)) * vMax);
    lut[i * 3] = r;
    lut[i * 3 + 1] = gg;
    lut[i * 3 + 2] = b;
  }
  const iso: [number, number][] = [
    [who, 0.55],
    [who * 2, 0.3],
  ];
  const data = img.data;
  for (let py = 0; py < H; py++) {
    for (let px = 0; px < W; px++) {
      const o = py * W + px;
      const v = vals[o];
      const li = v > 0 ? Math.max(1, Math.min(LUT - 1, Math.round((v / vMax) * (LUT - 1)))) * 3 : 0;
      let r = lut[li];
      let gg = lut[li + 1];
      let b = lut[li + 2];
      // plus c'est pollué, plus c'est opaque ; bords fondus vers la transparence
      const level = Math.min(1, v / who);
      const edge = Math.min(px, W - 1 - px, py, H - 1 - py) / (Math.min(W, H) * 0.1);
      let alpha = 95 + 140 * level;
      // isolignes : trait clair là où le champ franchit la valeur guide OMS (et son double, plus discret)
      if (px < W - 1 && py < H - 1) {
        for (const [th, k] of iso) {
          const a0 = v > th;
          if (a0 !== vals[o + 1] > th || a0 !== vals[o + W] > th) {
            r += (255 - r) * k;
            gg += (255 - gg) * k;
            b += (255 - b) * k;
            alpha = Math.max(alpha, 200);
          }
        }
      }
      const i = o * 4;
      data[i] = r;
      data[i + 1] = gg;
      data[i + 2] = b;
      data[i + 3] = Math.round(alpha * Math.min(1, edge));
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL("image/png");
}

function toGeoJSON(eau: EauData, key: EauKey): GeoJSON.FeatureCollection {
  const c = eau.columns;
  const iMax = c.indexOf(`${key}_max`);
  const iLast = c.indexOf(`${key}_last`);
  const iDate = c.indexOf(`${key}_date`);
  const iN = c.indexOf(`${key}_n`);
  const limit = EAU[key].limit;
  const features: GeoJSON.Feature[] = [];
  for (const r of eau.rows) {
    const n = (r[iN] as number) || 0;
    if (!n) continue;
    const max = (r[iMax] as number) ?? 0;
    features.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: [r[2] as number, r[3] as number] },
      properties: {
        code: r[0],
        nom: r[1],
        max,
        last: r[iLast],
        date: r[iDate],
        n,
        ratio: max / limit,
      },
    });
  }
  return { type: "FeatureCollection", features };
}

function stationsGeoJSON(st: Station[], key: AirKey, forme?: FormeAir | null): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: st
      .filter((s) => s.values[key])
      .map((s) => {
        const [v, t, moy] = s.values[key];
        const [r, g, b] = forme ? couleurForme(key, v) : airColor(key, v);
        return {
          type: "Feature",
          geometry: { type: "Point", coordinates: [s.lon, s.lat] },
          properties: { nom: s.nom, commune: s.commune, zone: s.zone, v, moy, t: `${trancheHoraire(t)}${heureDuLieu(s.code) ? ", heure locale" : ""}`, color: `rgb(${r},${g},${b})`, ratio: v / AIR[key].who },
        };
      }),
  };
}

/** Bulle d'une station de rivière ou d'un point d'eau souterraine. */
function eauHtml(d: EauData, r: EauData["rows"][number], key: RiverKey): string {
  const k = RIVER[key];
  const m = mesureEau(d, r, key);
  if (!m) return "";
  return `<strong>${esc(String(r[1]))}</strong><br/>${k.short} : pire valeur <strong>${m.max > 0 ? `${fmt(m.max, 3)} ${k.unit}` : "non quantifié"}</strong><br/><span style="opacity:.7">moyenne ${fmt(m.moy ?? 0, 3)} ${k.unit} · quantifié dans ${m.nq} analyses sur ${m.n} (24 mois)</span>${LIGNE_FICHE}`;
}

/** Un puits : sa médiane, et ce qu'il réunit de loin. */
function puitsHtml(p: Puits, key: RiverKey): string {
  const k = RIVER[key];
  const seul = p.n === 1;
  return `<strong>${esc(p.nom)}</strong>${seul ? "" : ` <span style="opacity:.7">et environs</span>`}<br/>${k.short} : ${seul ? "moyenne" : "médiane"} <strong>${p.mediane ? `${fmt(p.mediane, k.ref < 1 ? 3 : 1)} ${k.unit}` : "non quantifié"}</strong><br/><span style="opacity:.7">${seul ? "un point de mesure" : `${p.n} points de mesure`}${p.au_dessus ? `, ${seul ? "déjà passé" : `dont ${p.au_dessus} déjà ${p.au_dessus > 1 ? "passés" : "passé"}`} au-dessus du repère` : ""} · puits plein : ${fmt(k.ref, 2)} ${k.unit}</span><br/><span style="opacity:.6">Cliquer : ${seul ? "la fiche du point" : "la fiche de son point médian"}</span>`;
}
function masseHtml(d: Masses, code: string, key: RiverKey): string {
  const m = d.v[code];
  if (!m) return "";
  const k = RIVER[key];
  const [mediane, n, haut] = m[4][key] ?? [null, 0, 0];
  const pts = `${n} point${n > 1 ? "s" : ""} de mesure`;
  return `<strong>${esc(m[0])}</strong><br/>${k.short} : ${mediane == null ? "pas assez de mesures" : `médiane <strong>${mediane ? `${fmt(mediane, k.ref < 1 ? 3 : 1)} ${k.unit}` : "non quantifié"}</strong>`}<br/><span style="opacity:.7">${n ? pts : "aucun point de mesure"}${haut ? `, dont ${haut} au-dessus du repère en moyenne` : ""}</span><br/><span style="opacity:.6">Cliquer : la fiche de la nappe</span>`;
}

function rivGeoJSON(d: EauData, key: RiverKey): GeoJSON.FeatureCollection {
  const c = d.columns;
  const [iMax, iMoy, iN, iNq, iDate] = ["max", "moy", "n", "nq", "date"].map((s) => c.indexOf(`${key}_${s}`));
  const ref = RIVER[key].ref;
  const features: GeoJSON.Feature[] = [];
  for (const r of d.rows) {
    const n = (r[iN] as number) || 0;
    if (!n) continue;
    const max = (r[iMax] as number) ?? 0;
    features.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: [r[2] as number, r[3] as number] },
      properties: { code: r[0], nom: r[1], max, moy: r[iMoy], n, nq: r[iNq], date: r[iDate], ratio: max / ref },
    });
  }
  return { type: "FeatureCollection", features };
}

// Échelle du champ continu : rapport à la limite en cinq bandes (couleur au milieu de chaque bande,
// méthode de God's Eye View), trait clair sur la limite elle-même.
function fieldScale(): FieldScale {
  const ramp = waterRamp();
  const at = (t: number): [number, number, number] => {
    const m = mix(ramp, t).match(/\d+/g)!.map(Number);
    return [m[0], m[1], m[2]];
  };
  return {
    bands: [at(0.06), at(0.38), at(0.75), at(1.3), at(1.6)],
    limits: [0.25, 0.5, 1, 2],
    limit: 1,
    opacity: { base: 0.5, perBand: 0.1, max: 0.9 },
  };
}

// Dégradé continu entre des couleurs repères
function mix(stops: [number, [number, number, number]][], t: number): string {
  if (t <= stops[0][0]) return `rgb(${stops[0][1].join(",")})`;
  for (let i = 1; i < stops.length; i++) {
    if (t <= stops[i][0]) {
      const f = (t - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]);
      const a = stops[i - 1][1];
      const b = stops[i][1];
      return `rgb(${[0, 1, 2].map((k) => Math.round(a[k] + (b[k] - a[k]) * f)).join(",")})`;
    }
  }
  return `rgb(${stops[stops.length - 1][1].join(",")})`;
}
// eau : du bleu nuit (rien) au bleu vif (moitié de la limite), ambre (limite), rose (au-delà) ; suit la palette choisie
const INDUS_PAPIER: [number, [number, number, number]][] = [
  [0, [236, 224, 238]],
  [0.35, [190, 140, 208]],
  [0.7, [122, 62, 168]],
  [1, [46, 11, 74]],
];
const INDUS_RAMP: [number, [number, number, number]][] = [
  [0, [120, 70, 40]],
  [0.35, [251, 146, 60]],
  [0.7, [244, 63, 94]],
  [1, [217, 70, 239]],
];

/** Couleurs des rivières, celles des faisceaux de fils */
const encreRiviere = () => (encrePapier() ? RIVIERE_PAPIER : RIVIERE_SOMBRE);

/** Infobulle des colonnes dessinées dans les rendus : au plus une recherche par image, et rien à refaire
 * tant que le pointeur reste sur la même colonne (l'infobulle ne fait que le suivre). */
function lierRendu(map: MLMap, bulle: (p: Survol["point"]) => string | null) {
  const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: "pp-popup", offset: 14 });
  let point: maplibregl.LngLat | null = null;
  let image = 0;
  let vue = -1;
  const quitter = () => {
    cancelAnimationFrame(image);
    image = 0;
    point = null;
    if (vue < 0) return;
    vue = -1;
    cernerColonne(map, null);
    popup.remove();
    map.getCanvas().style.cursor = "";
  };
  const suivre = () => {
    image = 0;
    const c = point && !map.isMoving() ? colonneEn(map, point.lng, point.lat) : null;
    if (!c || !point) return quitter();
    popup.setLngLat(point);
    if (c.i === vue) return;
    if (vue < 0) {
      popup.addTo(map);
      map.getCanvas().style.cursor = "pointer";
    }
    vue = c.i;
    popup.setHTML(bulle(c.point) ?? c.html);
    cernerColonne(map, c.contour);
  };
  map.on("mousemove", (e) => {
    point = e.lngLat;
    image ||= requestAnimationFrame(suivre);
  });
  map.on("mouseout", quitter);
  map.on("movestart", quitter);
}

/** Zoom à partir duquel chaque goutte porte le nom de sa commune */
const ZOOM_NOMS = 9.4;

type HexState = {
  scale: Scale;
  mode: Mode;
  eau: EauData | null;
  waterKey: EauKey;
  riv: EauData | null;
  rivKey: RiverKey;
  indus: IndusData | null;
  indusKey: IndusKey;
};

// Résume la vue en cours dans une maille hexagonale
function hexGeoJSON(st: HexState, zoom: number): GeoJSON.FeatureCollection {
  // Bassins versants : chaque hexagone prend la couleur du bilan de son grand bassin
  if (st.scale === "bassins") {
    if (!st.riv) return { type: "FeatureCollection", features: [] };
    const stats = Object.fromEntries(bassinStats(st.riv, st.rivKey).map((b) => [b.code, b]));
    const pts: HexPoint[] = [];
    for (const r of st.riv.rows) {
      const g = String(r[0]).slice(0, 2);
      if (g in stats) pts.push({ lon: r[2] as number, lat: r[3] as number, v: 0, g });
    }
    return {
      type: "FeatureCollection",
      features: hexBin(pts, hexRadius(Math.floor(zoom), 11), 0.97).map((c) => {
        const b = stats[c.g ?? ""];
        return {
          type: "Feature",
          geometry: { type: "Polygon", coordinates: [c.ring] },
          properties: {
            color: mix(waterRamp(), Math.sqrt(b.over / b.n) * 1.6),
            h: Math.min(1, Math.sqrt(b.over / b.n) * 1.6),
            text: `Bassin ${b.nom} : ${b.over} stations sur ${b.n} au-dessus du repère, moyenne ${fmt(b.moy, isMg(st.rivKey) ? 1 : 3)} ${RIVER[st.rivKey].unit}`,
            has: true,
            over: false,
          },
        };
      }),
    };
  }
  const pts: HexPoint[] = [];
  let unit = "";
  let ref = 1;
  if (st.mode === "eau" && st.eau) {
    const c = st.eau.columns;
    const iMax = c.indexOf(`${st.waterKey}_max`);
    const iN = c.indexOf(`${st.waterKey}_n`);
    ref = EAU[st.waterKey].limit;
    unit = EAU[st.waterKey].unit;
    for (const r of st.eau.rows) {
      const tested = !!r[iN];
      const v = (r[iMax] as number) ?? 0;
      pts.push({ lon: r[2] as number, lat: r[3] as number, v: tested ? v : null, over: tested && v > ref });
    }
  } else if (st.mode === "rivieres" && st.riv) {
    const c = st.riv.columns;
    const [iMax, iMoy, iN] = ["max", "moy", "n"].map((x) => c.indexOf(`${st.rivKey}_${x}`));
    ref = RIVER[st.rivKey].ref;
    unit = RIVER[st.rivKey].unit;
    for (const r of st.riv.rows) {
      const tested = !!r[iN];
      pts.push({
        lon: r[2] as number,
        lat: r[3] as number,
        v: tested ? ((r[iMoy] as number) ?? 0) : null,
        over: tested && ((r[iMax] as number) ?? 0) > ref,
      });
    }
  } else if (st.mode === "industrie" && st.indus) {
    const c = st.indus.columns;
    const i = c.indexOf(st.indusKey);
    const iLon = c.indexOf("lon");
    const iLat = c.indexOf("lat");
    for (const r of st.indus.rows) {
      const v = (r[i] as number) || 0;
      if (v > 0) pts.push({ lon: r[iLon] as number, lat: r[iLat] as number, v });
    }
  }
  const cells = hexBin(pts, hexRadius(Math.floor(zoom), 13), 0.93);
  const maxSum = Math.max(1, ...cells.map((c) => c.sum));
  const what = st.mode === "eau" ? "commune" : st.mode === "rivieres" ? "station" : "site";
  return {
    type: "FeatureCollection",
    features: cells.map((c) => {
      const s = (n: number) => (n > 1 ? "s" : "");
      let color = "rgba(0,0,0,0)";
      let h = 0; // hauteur du relief, 0 à 1
      let text: string;
      if (!c.n) text = `${c.empty} ${what}${s(c.empty)} sans analyse`;
      else if (st.mode === "industrie") {
        color = mix(encrePapier() ? INDUS_PAPIER : INDUS_RAMP, Math.sqrt(c.sum / maxSum));
        h = Math.sqrt(c.sum / maxSum);
        text = `${fmtMass(c.sum)} déclarés par ${c.n} site${s(c.n)}`;
      } else {
        color = mix(waterRamp(), c.mean / ref);
        h = Math.sqrt(Math.min(1, c.mean / ref)); // racine : les faibles valeurs restent lisibles
        const digits = unit === "mg/L" ? 1 : 3;
        text =
          `moyenne ${fmt(c.mean, digits)} ${unit} sur ${c.n} ${what}${s(c.n)}` +
          (c.over ? ` · ${c.over} au-dessus ${st.mode === "eau" ? "de la limite" : "du repère"}` : "") +
          (st.mode === "eau" ? ` · pire valeur ${fmt(c.max, digits)} ${unit}` : "");
      }
      return {
        type: "Feature",
        geometry: { type: "Polygon", coordinates: [c.ring] },
        properties: { color, text, h, has: c.n > 0, over: c.over > 0 },
      };
    }),
  };
}

function indusGeoJSON(d: IndusData, key: IndusKey): GeoJSON.FeatureCollection {
  const c = d.columns;
  const i = c.indexOf(key);
  const vals = d.rows.map((r) => (r[i] as number) || 0).filter((v) => v > 0).sort((a, b) => a - b);
  const max = vals[vals.length - 1] || 1;
  const features: GeoJSON.Feature[] = [];
  for (const r of d.rows) {
    const v = (r[i] as number) || 0;
    if (v <= 0) continue;
    // rang (0..1) pour la couleur, racine pour la taille (surface ∝ quantité)
    let lo = 0;
    let hi = vals.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (vals[m] < v) lo = m + 1;
      else hi = m;
    }
    features.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: [r[c.indexOf("lon")] as number, r[c.indexOf("lat")] as number] },
      properties: {
        id: r[0],
        nom: r[c.indexOf("nom")],
        commune: r[c.indexOf("commune")],
        activite: r[c.indexOf("activite")],
        v,
        size: Math.sqrt(v / max),
        station: versStation(c, r, key),
        rank: vals.length > 1 ? lo / (vals.length - 1) : 1,
        top: JSON.stringify(r[c.indexOf("top")]),
        precis: (r[c.indexOf("precis")] as number | undefined) ?? 1,
      },
    });
  }
  return { type: "FeatureCollection", features };
}

export default function PollutionMap({
  mode,
  airKey,
  airGrid,
  zoneAir = null,
  timeIdx,
  waterKey,
  eau,
  robinet = null,
  ensemble = false,
  onSansGouttes,
  onSansMetal,
  onSansSequins,
  place,
  onPick,
  onUnpick,
  onReleve,
  onGesPres,
  repere = null,
  masses = null,
  menuFerme,
  pleinEcran,
  onPleinEcran,
  onSite,
  autour = null,
  onAutour,
  stations,
  indus,
  indusKey,
  riv,
  rivKey,
  sols,
  showSols,
  dc,
  showDc,
  seveso = null,
  showSeveso = false,
  accidents = null,
  showAccidents = false,
  billes = false,
  dechets = false,
  usines = null,
  formeSites = null,
  plastique = null,
  showPlast = false,
  showPlastAcc = false,
  plastCats = PLAST_CATS,
  showWind,
  vagues = true,
  scale,
  terrVals,
  showPlumes,
  showSpikes = false,
  rubans,
  reseau = null,
  coursSel = null,
  onCours,
  parcs,
  showParcs,
  sat,
  showSat,
  atmo = null,
  onAtmoFail,
  nh3 = null,
  onNh3Fail,
<<<<<<< HEAD
  azote = null,
  onAzoteFail,
=======
  onLyon,
>>>>>>> origin/main
  moulins = null,
  onMoulinsFail,
  feux = null,
  feuxPlat = false,
  onFeuxFail,
  terrKey,
  terrData,
  forme = null,
  pollens = null,
  pollenSel = null,
  aPlat = false,
  calques = NO_CALQUES,
  relief = false,
  annots = null,
  coupe = null,
  fond = FOND_DEFAUT,
  onFond,
}: Props) {
  // PollutionMap n'est rendu que dans le navigateur (ssr: false) : document existe
  const [fondHost] = useState(() => {
    const el = document.createElement("div");
    el.className = "maplibregl-ctrl pp-fond-ctrl";
    return el;
  });
  const [pleinHost] = useState(() => {
    const el = document.createElement("div");
    el.className = "maplibregl-ctrl maplibregl-ctrl-group";
    return el;
  });
  const fondRef = useRef(fond);
  fondRef.current = fond;
  const parcsLoadedRef = useRef(false);
  const communesLoadedRef = useRef(false);
  const terrLoadedRef = useRef(new Set<string>());
  const satDoneRef = useRef<SatData | null>(null);
  const comHintRef = useRef<HTMLDivElement>(null);
  const comIndexRef = useRef<{ src: EauData; idx: Map<string, EauData["rows"][number]> } | null>(null);
  const plumeRef = useRef<PlumeLayer | null>(null);
  const spikeCanvasRef = useRef<HTMLCanvasElement>(null);
  const spikeRef = useRef<SpikeLayer | null>(null);
  const windCanvasRef = useRef<HTMLCanvasElement>(null);
  const creditsRef = useRef(new maplibregl.AttributionControl({ compact: true }));
  const windRef = useRef<WindLayer | null>(null);
  // Couches WebGL personnalisées : champ continu (robinet, nappes), rivières qui s'écoulent, lignes de courant
  const fieldRef = useRef<FieldLayer | null>(null);
  const fieldFailedRef = useRef(false);
  const syncAllRef = useRef<() => void>(() => {});
  const flowRef = useRef<FlowLayer | null>(null);
  const gouttesRef = useRef<GouttesLayer | null>(null);
  const naviresRef = useRef<VueNavires | null>(null);
  const metauxRef = useRef<MetauxLayer | null>(null);
  const sequinsRef = useRef<SequinsLayer | null>(null);
  const treillisRef = useRef<{ points: LigneEvolution[]; masque: MasqueFrance; sequins: Sequin[] } | null>(null);
  const couleesRef = useRef<{ data: unknown; key: TerrKey; liste: Coulee[] } | null>(null);
  /** libellés des villages, bourgs et villes du fond de carte, avec leurs zooms d'origine */
  const bourgsRef = useRef<[string, [number, number]][]>([]);
  const airRef = useRef<StrateLayer | null>(null);
  const brumeRef = useRef<BrumeLayer | null>(null);
  const fleursRef = useRef<FleursLayer | null>(null);
  const vitrailRef = useRef<Vitrail | null>(null);
  const surRoutesRef = useRef<string | undefined>(undefined);
  const satRef = useRef<StrateLayer | null>(null);
  const atmoRef = useRef<AtmoLayer | null>(null);
  const bacheRef = useRef<BacheLayer | null>(null);
  const lichenRef = useRef<LichenLayer | null>(null);
  const feutreRef = useRef<FeutreLayer | null>(null);
  const pesesRef = useRef<{ indus: IndusData | null; sites: SitePoids[]; creux: Creux | null }>({ indus: null, sites: [], creux: null });
  const moulinsRef = useRef<MoulinsLayer | null>(null);
  const creuxRef = useRef<StrateLayer | null>(null);
  const presRef = useRef<VolumesPres | null>(null);
  const vagueRef = useRef<VagueLayer | null>(null);
  const vaguesRef = useRef(vagues);
  vaguesRef.current = vagues;
  const beforeRef = useRef<string | undefined>(undefined);
  const villesRef = useRef<(() => void) | null>(null);
  const onAtmoFailRef = useRef(onAtmoFail);
  onAtmoFailRef.current = onAtmoFail;
  const onNh3FailRef = useRef(onNh3Fail);
  onNh3FailRef.current = onNh3Fail;
<<<<<<< HEAD
  const onAzoteFailRef = useRef(onAzoteFail);
  onAzoteFailRef.current = onAzoteFail;
=======
  const onLyonRef = useRef(onLyon);
  onLyonRef.current = onLyon;
>>>>>>> origin/main
  const onMoulinsFailRef = useRef(onMoulinsFail);
  onMoulinsFailRef.current = onMoulinsFail;
  const fumeeRef = useRef<FumeeLayer | null>(null);
  const allumettesRef = useRef<AllumettesLayer | null>(null);
  const onFeuxFailRef = useRef(onFeuxFail);
  onFeuxFailRef.current = onFeuxFail;
  const masqueRef = useRef<MasqueFrance | null>(null);
  const horsSocleRef = useRef(false);
  const probeRef = useRef<HTMLDivElement>(null);
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const readyRef = useRef(false);
  const framesRef = useRef<{ key: string; frames: string[] } | null>(null);
  const markerRef = useRef<maplibregl.Marker | null>(null);
  const bulleAutourRef = useRef<ReturnType<typeof infobulleAutour> | null>(null);
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;
  const onUnpickRef = useRef(onUnpick);
  onUnpickRef.current = onUnpick;
  const placeRef = useRef(place);
  placeRef.current = place;
  // Un clic choisit un lieu ; un second au même endroit (ou dans la même commune) le désélectionne
  function choisir(p: Place, point: maplibregl.Point) {
    const cur = placeRef.current;
    // dans le cercle d'« Autour de chez moi », un clic à côté d'un point ne déplace pas l'adresse
    if (autourRef.current && mapRef.current && dansLeCercle(autourRef.current, mapRef.current.unproject(point))) return onAutourRef.current?.(null);
    const memePoint = !!cur && !!mapRef.current && mapRef.current.project([cur.lon, cur.lat]).dist(point) < 16;
    if (memePoint || (cur?.citycode && cur.citycode === p.citycode)) onUnpickRef.current();
    else onPickRef.current(p);
  }
  const onSansGouttesRef = useRef(onSansGouttes);
  onSansGouttesRef.current = onSansGouttes;
  const onSansMetalRef = useRef(onSansMetal);
  onSansMetalRef.current = onSansMetal;
  const onSansSequinsRef = useRef(onSansSequins);
  onSansSequinsRef.current = onSansSequins;
  const onReleveRef = useRef(onReleve);
  onReleveRef.current = onReleve;
  const onGesPresRef = useRef(onGesPres);
  onGesPresRef.current = onGesPres;
  const autourRef = useRef(autour);
  autourRef.current = autour;
  const onAutourRef = useRef(onAutour);
  onAutourRef.current = onAutour;
  const onSiteRef = useRef(onSite);
  onSiteRef.current = onSite;
  const onCoursRef = useRef(onCours);
  onCoursRef.current = onCours;
  // clé stable : la liste est recréée à chaque rendu de la page
  const calquesKey = calques.join();
  const plastCatsKey = plastCats.join();
  const stateRef = useRef({ mode, airKey, airGrid, zoneAir, timeIdx, waterKey, eau, robinet, ensemble, stations, indus, indusKey, riv, rivKey, sols, showSols, dc, showDc, seveso, showSeveso, accidents, showAccidents, billes, dechets, usines, formeSites, plastique, showPlast, showPlastAcc, plastCats, scale, terrVals, rubans, reseau, coursSel, parcs, showParcs, sat, showSat, atmo, nh3, azote, moulins, feux, feuxPlat, terrKey, terrData, aPlat, masses, forme, pollens, pollenSel, calques, relief });
  stateRef.current = { mode, airKey, airGrid, zoneAir, timeIdx, waterKey, eau, robinet, ensemble, stations, indus, indusKey, riv, rivKey, sols, showSols, dc, showDc, seveso, showSeveso, accidents, showAccidents, billes, dechets, usines, formeSites, plastique, showPlast, showPlastAcc, plastCats, scale, terrVals, rubans, reseau, coursSel, parcs, showParcs, sat, showSat, atmo, nh3, azote, moulins, feux, feuxPlat, terrKey, terrData, aPlat, masses, forme, pollens, pollenSel, calques, relief };

  const goutteSous = (ll: maplibregl.LngLat) => gouttesRef.current?.toucher(mercX(ll.lng), mercY(ll.lat)) ?? null;

  /** Coulées du métal choisi, recalculées seulement quand il change ; null hors de cette vue. */
  function couleesVues(): Coulee[] | null {
    const { terrKey: key, terrData } = stateRef.current;
    const data = terrData.metaux;
    if (!vueOn(stateRef.current, "territoire") || !isMetal(key) || !data || isAbsent(data)) return null;
    if (couleesRef.current?.data !== data || couleesRef.current.key !== key) couleesRef.current = { data, key, liste: coulees(data, key) };
    return couleesRef.current.liste;
  }
  const couleeEn = (ll: maplibregl.LngLat) => {
    const l = couleesVues();
    return l && mapRef.current ? couleeSous(l, mercX(ll.lng), mercY(ll.lat), mapRef.current.getZoom()) : null;
  };
  /** Points suivis depuis vingt ans, dans le milieu choisi ; null hors de cette vue. */
  function evolutionVue() {
    const { terrKey: key, terrData } = stateRef.current;
    const d = terrData["carte/evolution"];
    return vueOn(stateRef.current, "territoire") && isEvolution(key) && d && !isAbsent(d) ? { d, key, points: d[milieuEvolution(key)] } : null;
  }
  /** Sequins du treillis, recalculés seulement quand les points ou le contour du pays changent ; null à plat. */
  function sequinsVus(): Sequin[] | null {
    const e = evolutionVue();
    const m = masqueRef.current;
    if (!e || !m || !enDirect(stateRef.current, fondRef.current)) return null;
    if (treillisRef.current?.points !== e.points || treillisRef.current.masque !== m) treillisRef.current = { points: e.points, masque: m, sequins: treillis(e.points, (x, y) => m.doux(x, y) > 0.5) };
    return treillisRef.current.sequins;
  }
  const evolutionEn = (ll: maplibregl.LngLat) => {
    const e = evolutionVue();
    const vu = e && mapRef.current && viser(e.points, sequinsVus(), mercX(ll.lng), mercY(ll.lat), mapRef.current.getZoom());
    return vu && vu.ligne >= 0 ? { ...e!, vu } : null;
  };
  /** Pour le viseur du clavier : les sequins du treillis de loin, les points de mesure de près ou à plat. */
  function sequinsAuClavier(map: MLMap): [number, number][] {
    const l = sequinsVus();
    if (l && map.getZoom() < ZOOM_POINTS) return l.filter((s) => s.n >= MIN_POINTS).map((s) => new maplibregl.MercatorCoordinate(s.x, s.y).toLngLat().toArray());
    return evolutionVue()?.points.map((r) => [r[3], r[4]]) ?? [];
  }
  const etatTerritoire = () => {
    const st = stateRef.current;
    const liste = couleesVues();
    return {
      active: vueOn(st, "territoire"),
      key: st.terrKey,
      data: st.terrData,
      sol: renduVoulu(st, fondRef.current) === "artif",
      maisons: maisonsVoulues(st, fondRef.current),
      sansAplat: renduVoulu(st, fondRef.current) === "ges",
      metal: liste && { liste, volume: enDirect(st, fondRef.current) },
      evol: evolutionVue() && { points: evolutionVue()!.points, volume: enDirect(st, fondRef.current) },
    };
  };
  /** Le ballon du milieu de chaque bouquet, pour le viseur du clavier. */
  function bouquetsVus(map: MLMap): [number, number][] {
    const d = stateRef.current.terrData.ges;
    if (!d || isAbsent(d) || renduVoulu(stateRef.current, fondRef.current) !== "ges") return [];
    const maille = mailleGes(map.getZoom());
    const diametre = 2 * rayonBallon(d.diametre[maille], map.getZoom());
    const ecran = map.getBounds();
    return d[maille].flatMap(([, , lon, lat, ex, ey, nombres]) => {
      const b = bouquet(nombres).at(-1);
      if (!b || !ecran.contains([lon, lat])) return [];
      const p = map.project([lon, lat]);
      const l = map.unproject([p.x + (ex + b.x) * diametre, p.y - (ey + b.y) * diametre]);
      return [[l.lng, l.lat] as [number, number]];
    });
  }
  const metalPoseRef = useRef<Coulee[] | null>(null);
  function syncMetaux() {
    const layer = metauxRef.current;
    if (!layer || !readyRef.current) return;
    const { terrKey: key } = stateRef.current;
    const liste = enDirect(stateRef.current, fondRef.current) ? couleesVues() : null;
    layer.setVisible(!!liste);
    if (!liste || !isMetal(key) || metalPoseRef.current === liste) return;
    metalPoseRef.current = liste;
    layer.setCoulees(liste, METAUX[key].vif, METAUX[key].terne);
  }
  const sequinsPosesRef = useRef<Sequin[] | null>(null);
  function syncSequins() {
    const layer = sequinsRef.current;
    if (!layer || !readyRef.current) return;
    const l = sequinsVus();
    if (l && sequinsPosesRef.current !== l) {
      sequinsPosesRef.current = l;
      layer.setPoints(evolutionVue()!.points, l);
    }
    layer.setVisible(!!l);
  }

  // Point de mesure sous le clic : un volume (sur toute sa hauteur), un point à quelques pixels près, ou de loin la
  // perle ou l'éprouvette du rendu
  const masseSous = (map: MLMap, p: maplibregl.Point): string | null =>
    map.getLayer("masses-eau") && map.getLayoutProperty("masses-eau", "visibility") !== "none" ? ((map.queryRenderedFeatures(p, { layers: ["masses-eau"] })[0]?.properties?.code as string | undefined) ?? null) : null;
  /** À plat, le viseur du clavier trouve les disques ; en volume, on lui donne le pied des allumettes. */
  function feuxAuClavier(): [number, number][] {
    const st = stateRef.current;
    return feuxOn(st) && !st.feuxPlat ? st.feux!.data.feux.filter((f) => f.date <= st.feux!.data.jours[st.feux!.jour][0]).map((f) => [f.lon, f.lat]) : [];
  }
  function feuSous(map: MLMap, p: maplibregl.Point): number | null {
    const st = stateRef.current;
    if (!feuxOn(st)) return null;
    const id = st.feuxPlat ? null : allumettesRef.current?.sous(p);
    if (id != null) return id;
    const f = map.queryRenderedFeatures([[p.x - 3, p.y - 3], [p.x + 3, p.y + 3]], { layers: ["feux-disques", "feux-contour"] })[0];
    return f ? Number(f.properties.id) : null;
  }
  /** Pied du volume sous le pointeur ; de loin, un trou du carton s'est parfois écarté de sa commune. */
  function piedSous(p: { x: number; y: number }): maplibregl.Point | null {
    const map = mapRef.current;
    const v = presRef.current?.sous(p);
    if (v) return new maplibregl.Point(v.pied.x, v.pied.y);
    const { lumiere } = stateRef.current.terrData;
    if (!map || !cartonRef.current || !lumiere || isAbsent(lumiere) || map.getZoom() >= ZOOM_COLONNES || renduVoulu(stateRef.current, fondRef.current) !== "carton") return null;
    const { lng, lat } = map.unproject([p.x, p.y]);
    const t = trouLoin(cartonRef.current, lumiere, lng, lat);
    return t && map.project([t.lon, t.lat]);
  }
  /** Goutte ou pile du rendu sous le clic : son seul site, ou l'endroit à approcher pour séparer le groupe. */
  function cibleLoin(ll: maplibregl.LngLat): Cible | null {
    const map = mapRef.current;
    const g = map && colonneEn(map, ll.lng, ll.lat)?.groupe;
    if (!g) return null;
    const { sols: s, plastique: p } = stateRef.current;
    const d = g.seul === "sol" ? s : g.seul === "plastique" ? p : null;
    if (!g.seul || !d?.rows) return { groupe: g.lonlat };
    const [iNom, iCom, iLon, iLat] = ["nom", "commune", "lon", "lat"].map((c) => d.columns.indexOf(c));
    const loin = (r: (typeof d.rows)[number]) => Math.hypot(((r[iLon] as number) - g.lonlat[0]) * 0.69, (r[iLat] as number) - g.lonlat[1]);
    const r = d.rows.reduce((a, b) => (loin(b) < loin(a) ? b : a));
    return { site: { nom: String(r[iNom] || "Site"), lon: r[iLon] as number, lat: r[iLat] as number, kind: g.seul, details: [String(r[iCom])] } };
  }
  function releveSous(map: MLMap, e: maplibregl.MapMouseEvent, pres: { cle?: unknown } | null | undefined): Releve | null {
    const feu = feuSous(map, e.point);
    if (feu != null) return { quoi: "feu", cle: String(feu) };
    const volume = presRef.current?.releve(pres ?? null);
    if (volume) return volume;
    const { terrData: d, rivKey: k } = stateRef.current;
    const maille = naviresRef.current?.sous(e.point) ?? -1;
    if (maille >= 0 && d.navires) return { quoi: "navires", cle: cleMaille(d.navires.rows[maille]) };
    const metal = couleeEn(e.lngLat);
    if (metal && d.metaux && !isAbsent(d.metaux)) return { quoi: "metaux", cle: String(d.metaux.rows[metal.ligne][0]) };
    const sequin = evolutionEn(e.lngLat);
    if (sequin) return { quoi: "evolution", cle: sequin.points[sequin.vu.ligne][0] };
    const couches = ["baignade", "rocch", "chlord", "steu", "plages", "medic", "dechets", "usines", "algues", "radio", "riv-dots", "puits"].filter((l) => map.getLayer(l) && map.getLayoutProperty(l, "visibility") !== "none");
    const { x, y } = e.point;
    const autour = couches.length ? map.queryRenderedFeatures([[x - 5, y - 5], [x + 5, y + 5]], { layers: couches }) : [];
    const distance = (f: maplibregl.MapGeoJSONFeature) => map.project((f.geometry as GeoJSON.Point).coordinates as [number, number]).dist(e.point);
    const f = autour.sort((a, b) => distance(a) - distance(b))[0];
    if (f) {
      const p = f.properties as Record<string, string | number>;
      const i = Number(p.i);
      if (f.layer.id === "riv-dots") return { quoi: RIVER[k].milieu === "nap" ? "nappe" : "riviere", cle: String(p.code) };
      if (f.layer.id === "puits") return { quoi: "nappe", cle: String(p.code) };
      if (f.layer.id === "baignade" && d.baignade) {
        const l = ligneBaignade(d.baignade, i);
        return { quoi: "baignade", cle: cleBaignade(l.insee, l.nom) };
      }
      if (f.layer.id === "rocch" && d.rocch && !isAbsent(d.rocch)) return { quoi: "littoral", cle: d.rocch.rows[i][0] };
      if (f.layer.id === "chlord" && d.chlordecone && !isAbsent(d.chlordecone)) return { quoi: "chlordecone", cle: d.chlordecone.rows[i][0] };
      if (f.layer.id === "plages" && d.plages) return { quoi: "plages", cle: lignePlage(d.plages, i).code };
      if (f.layer.id === "algues" && d.algues) return { quoi: "algues", cle: ligneAlgues(d.algues, i).code };
      if (f.layer.id === "steu" && d.steu) return { quoi: "steu", cle: ligneSteu(d.steu, i).code };
      if (f.layer.id === "radio" && d.radio) return { quoi: "radio", cle: ligneRadio(d.radio, i).code };
      if (f.layer.id === "medic" && d.medicaments) return { quoi: "medicaments", cle: ligneMedic(d.medicaments, i).code };
      if (f.layer.id === "usines") return { quoi: "usine", cle: String(p.id) };
      if (f.layer.id === "dechets" && d.dechets) return { quoi: "dechets", cle: ligneDechets(d.dechets, i).id };
    }
    if (d.mines && map.getLayer("mines-fill") && map.getLayoutProperty("mines-fill", "visibility") !== "none") {
      const cle = mineSous(d.mines, map.queryRenderedFeatures([[x - 4, y - 4], [x + 4, y + 4]], { layers: ["mines-points", "mines-fill"] }), e.lngLat);
      if (cle) return { quoi: "mines", cle };
    }
    const masse = masseSous(map, e.point);
    if (masse) return { quoi: "masse", cle: cleMasse(masse, e.lngLat.lat, e.lngLat.lng) };
    const point = colonneEn(map, e.lngLat.lng, e.lngLat.lat)?.point;
    if (point?.quoi === "baignade") return { quoi: "baignade", cle: cleBaignade(point.insee, point.nom) };
    if (point && "code" in point) return { quoi: point.quoi, cle: point.code };
    if (point && d.rocch && !isAbsent(d.rocch)) {
      // deux points portent le même nom : la position les départage
      const [lon, lat] = point.lonlat;
      const r = d.rocch.rows.find((l) => l[1] === point.nom && Math.hypot(l[2] - lon, l[3] - lat) < 0.01);
      if (r) return { quoi: "littoral", cle: r[0] };
    }
    return null;
  }

  // Initialisation de la carte
  useEffect(() => {
    if (!ref.current) return;
    let map: MLMap;
    try {
      map = new maplibregl.Map({
      container: ref.current,
      style: STYLE_CARTO,
      ...(reprendreCadrage() ?? cadrage(false, margeHaut(stateRef.current))),
      minZoom: 3.5,
      maxZoom: 13,
      maxPitch: 0,
      dragRotate: false,
      pitchWithRotate: false,
      attributionControl: false, // posé plus bas : ses crédits changent avec la vue
      // libellés des contrôles en français (lecteurs d'écran, infobulles)
      locale: {
        "Map.Title": `Carte des pollutions. ${AIDE_CLAVIER}`,
        "NavigationControl.ZoomIn": "Zoomer",
        "NavigationControl.ZoomOut": "Dézoomer",
        "NavigationControl.ResetBearing": "Remettre le nord en haut",
        "GeolocateControl.FindMyLocation": "Me localiser",
        "AttributionControl.ToggleAttribution": "Afficher les crédits",
        "ScaleControl.Kilometers": "km",
        "ScaleControl.Meters": "m",
      },
      });
      map.touchZoomRotate.disableRotation();
      map.keyboard.disableRotation();
    } catch (err) {
      console.error(err);
      ref.current.innerHTML =
        '<div style="position:absolute;inset:0;display:flex;align-items:flex-end;justify-content:center;padding:2rem;color:rgba(255,255,255,.6);font-size:14px">La carte nécessite WebGL : activez l’accélération matérielle de votre navigateur.</div>';
      return;
    }
    mapRef.current = map;
    const debrancherClavier = clavierCarte(map, () => {
      const bulles = [...map.getContainer().querySelectorAll<HTMLElement>(".pp-popup .maplibregl-popup-content")].map((b) => b.innerText);
      const sonde = probeRef.current;
      return [...bulles, sonde?.style.opacity === "1" ? sonde.innerText : ""].join("\n");
    }, (a, b) => {
      const sols = stateRef.current.terrData.metaux;
      const metal = sols && !isAbsent(sols) ? (couleesVues() ?? []).map((c) => sols.rows[c.ligne].slice(2, 4) as [number, number]) : [];
      const places = [...milieuxColonnes(map), ...(gouttesRef.current?.centres() ?? []), ...(fleursRef.current?.centres() ?? []), ...(bacheRef.current?.centres() ?? []), ...(lichenRef.current?.centres() ?? []), ...(moulinsRef.current?.centres() ?? []), ...metal, ...sequinsAuClavier(map), ...(naviresRef.current?.centres() ?? []), ...bouquetsVus(map), ...feuxAuClavier()];
      if (!map.getLayer("reseau-hit") || map.getLayoutProperty("reseau-hit", "visibility") === "none") return places;
      // un point par cours d'eau dessiné : son sommet le plus proche du milieu
      const milieu = map.unproject([(a.x + b.x) / 2, (a.y + b.y) / 2]);
      const [so, ne] = [map.unproject([a.x, b.y]), map.unproject([b.x, a.y])];
      const seuil = byZoom(RIVER_STYLE.cullByZoom ?? [[0, 0]], map.getZoom());
      const proche = new Map<number, { d: number; l: [number, number] }>();
      for (const f of map.queryRenderedFeatures([[a.x, a.y], [b.x, b.y]], { layers: ["reseau-hit"] })) {
        if (f.geometry.type !== "LineString" || Number(f.properties.w) < seuil * 0.8) continue;
        const c = Number(f.properties.c);
        for (const [lon, lat] of f.geometry.coordinates) {
          if (lon < so.lng || lon > ne.lng || lat < so.lat || lat > ne.lat) continue;
          const d = Math.hypot((lon - milieu.lng) * 0.7, lat - milieu.lat);
          if (d < (proche.get(c)?.d ?? Infinity)) proche.set(c, { d, l: [lon, lat] });
        }
      }
      return [...places, ...[...proche.values()].map((p) => p.l)];
    });
    (window as unknown as { __carte?: MLMap }).__carte = map; // pratique pour le débogage dans la console
    adapterFinesse(map);
    if (windCanvasRef.current) windRef.current = new WindLayer(map, windCanvasRef.current);
    plumeRef.current = new PlumeLayer(map, encrePapier());
    if (spikeCanvasRef.current) spikeRef.current = new SpikeLayer(map, spikeCanvasRef.current);
    // la mention des sources se lit quelques secondes, puis se replie sous son « i » quand elle prend la place d'autre
    // chose : l'écran d'un téléphone, ou la frise du temps, dont elle couvrait les dates
    map.once("styledata", () =>
      setTimeout(() => {
        if (window.innerWidth >= 640 && !document.querySelector(".pp-frise")) return;
        const mention = map.getContainer().querySelector(".maplibregl-ctrl-attrib");
        mention?.classList.remove("maplibregl-compact-show");
      }, 6000),
    );
    // premier ajouté, donc tout en bas, juste au-dessus de la mention des sources
    const zoomFrance = () => {
      const vue = cadrage(false, margeHaut(stateRef.current));
      return ("bounds" in vue ? map.cameraForBounds(vue.bounds, vue.fitBoundsOptions)?.zoom : vue.zoom) ?? 5;
    };
    map.addControl(creditsRef.current, "bottom-right");
    map.addControl(new Echelle(zoomFrance), "bottom-right");
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
    map.addControl({ onAdd: () => pleinHost, onRemove: () => pleinHost.remove() }, "bottom-right");
    // Choix du fond : un contrôle de la carte (empilé au-dessus du zoom), rempli par React via un portail
    map.addControl({ onAdd: () => fondHost, onRemove: () => fondHost.remove() }, "bottom-right");

    // Dès que le style est lu (et non à « load », qui attend toutes les tuiles du fond de carte) :
    // les couches de données s'affichent sans attendre le fond.
    map.once("style.load", () => {
      snapshotBase(map); // avant toute retouche : le relevé des couches du fond CARTO
      tuneBasemap(map);
      const layers = map.getStyle().layers ?? [];
      const water = layers.find((l) => /water/i.test(l.id) && l.type === "fill");
      const firstSymbol = layers.find((l) => l.type === "symbol");
      bourgsRef.current = layers.filter((l) => l.type === "symbol" && /^place_(hamlet|suburb|village|town|city_r)/.test(l.id)).map((l) => [l.id, [l.minzoom ?? 0, l.maxzoom ?? 24]]);
      const beforeAir = water?.id ?? firstSymbol?.id;
      // France détachée : voile sur le reste du monde, au-dessus du fond et de ses libellés (sinon les
      // noms des pays voisins restent vifs) ; les couches de données posées sous les libellés passent
      // dessous, mais le pays est un trou du voile : seul ce qui déborde à l'étranger s'estompe
      beforeRef.current = beforeAir;
      poserMasque(map, undefined);
      // au-dessus du voile : les piles de la côte nord débordent sur la mer
      atmoRef.current = new AtmoLayer("atmo-jetons", !encrePapier(), () => setTimeout(() => onAtmoFailRef.current?.(), 0));
      map.addLayer(atmoRef.current);
      bacheRef.current = new BacheLayer("ammoniac-bache", !encrePapier(), () => setTimeout(() => onNh3FailRef.current?.(), 0));
      map.addLayer(bacheRef.current);
      lichenRef.current = new LichenLayer("azote-lichens", !encrePapier(), () => setTimeout(() => onAzoteFailRef.current?.(), 0));
      map.addLayer(lichenRef.current);
      feutreRef.current = new FeutreLayer("feutre", !encrePapier());
      map.addLayer(feutreRef.current);
      moulinsRef.current = new MoulinsLayer("moulins", !encrePapier(), () => setTimeout(() => onMoulinsFailRef.current?.(), 0));
      map.addLayer(moulinsRef.current);
      poserFeux(map);

      // Socle en relief, sous toutes les données
      poserSocle(map, beforeAir);
      poserPapier(map, beforeAir);
      // apparition en vague : cette couche-ci relève le fond nu, sa jumelle se pose tout en haut
      const base = new Set(layers.map((l) => ("source" in l ? l.source : "")));
      const vague = new VagueLayer(() => cartePrete(map, base), () => vaguesRef.current);
      vagueRef.current = vague;
      map.addLayer(vague.fond, beforeAir);
      const papier = encrePapier();

      // Champ de l'air en image : ne sert plus qu'avec le relief 3D, où l'image se drape sur le terrain
      map.addSource("air", {
        type: "image",
        url: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
        coordinates: [
          [-5.5, 51.5],
          [10, 51.5],
          [10, 41],
          [-5.5, 41],
        ],
      });
      map.addLayer(
        {
          id: "air",
          type: "raster",
          source: "air",
          paint: { "raster-opacity": 0, "raster-resampling": "linear", "raster-fade-duration": 0 },
        },
        beforeAir,
      );

      // Champ de l'air calculé sur la carte graphique
      airRef.current = new StrateLayer("air-champ", !papier);
      map.addLayer(airRef.current, beforeAir);
      satRef.current = new StrateLayer("sat-champ", !papier);
      map.addLayer(satRef.current, beforeAir);
      // nappes creusées vues de près : les mêmes terrasses, découpées en direct
      creuxRef.current = new StrateLayer("nappes-creux", !papier);
      creuxRef.current.fondu = (z) => lisse(ZOOM_PRES[0], 8, z);
      map.addLayer(creuxRef.current, beforeAir);

      // formes propres à un polluant : brume (et son sol en relief), fleurs, vitrail
      brumeRef.current = new BrumeLayer("air-brume", !papier);
      map.addLayer(brumeRef.current, beforeAir);
      fleursRef.current = new FleursLayer("air-fleurs", !papier);
      // fleurs et vitrail couvrent aussi les routes du fond, qui les rayeraient
      surRoutesRef.current = firstSymbol?.id ?? beforeAir;
      map.addLayer(fleursRef.current, surRoutesRef.current);

      // NO2 vu du satellite : même principe, une seule image (moyenne des derniers jours)
      map.addSource("no2sat", {
        type: "image",
        url: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
        coordinates: [
          [-5.5, 51.5],
          [10, 51.5],
          [10, 41],
          [-5.5, 41],
        ],
      });
      map.addLayer(
        { id: "no2sat", type: "raster", source: "no2sat", paint: { "raster-opacity": 0, "raster-resampling": "linear", "raster-fade-duration": 0 } },
        beforeAir,
      );

      // Champ continu (robinet, nappes) : sous l'eau du fond de carte, comme le champ de l'air
      fieldRef.current = new FieldLayer("champ", 5, 7, () => {
        fieldFailedRef.current = true;
        // en dehors du rendu de la carte : les points reprennent la place du champ
        setTimeout(() => syncAllRef.current(), 0);
      });
      map.addLayer(fieldRef.current, beforeAir);

      // Eau du robinet : un point lumineux par commune
      map.addSource("eau", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      const colorExpr: maplibregl.ExpressionSpecification = [
        "case",
        ["<=", ["get", "ratio"], 0],
        WATER_STEPS[0].color,
        ["<=", ["get", "ratio"], 0.5],
        WATER_STEPS[1].color,
        ["<=", ["get", "ratio"], 1],
        WATER_STEPS[2].color,
        WATER_STEPS[3].color,
      ];
      const heat = (id: string, source: string, rgb: string) =>
        map.addLayer({
          id,
          type: "heatmap",
          source,
          maxzoom: 8.5,
          filter: [">", ["get", "ratio"], 1],
          paint: {
            "heatmap-weight": ["interpolate", ["linear"], ["get", "ratio"], 1, 0.4, 5, 1],
            "heatmap-intensity": ["interpolate", ["linear"], ["zoom"], 4, 0.7, 8, 1.6],
            "heatmap-radius": ["interpolate", ["linear"], ["zoom"], 4, 14, 8, 34],
            "heatmap-color": [
              "interpolate",
              ["linear"],
              ["heatmap-density"],
              0,
              `rgba(${rgb},0)`,
              0.25,
              `rgba(${rgb},0.25)`,
              0.6,
              `rgba(${rgb},0.55)`,
              1,
              papier ? `rgba(${rgb},0.72)` : "rgba(255,214,222,0.85)",
            ],
            "heatmap-opacity": ["interpolate", ["linear"], ["zoom"], 6.5, 0.9, 8.5, 0],
          },
        });
      heat("eau-heat", "eau", hexRgb(WATER_STEPS[3].color).join(","));
      map.addLayer({
        id: "eau-glow",
        type: "circle",
        source: "eau",
        filter: [">", ["get", "ratio"], 1],
        paint: {
          "circle-color": WATER_STEPS[3].color,
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 6, 8, 16, 12, 30],
          "circle-blur": 1,
          "circle-opacity": 0.55,
        },
      });
      map.addLayer({
        id: "eau-dots",
        type: "circle",
        source: "eau",
        layout: { "circle-sort-key": ["get", "ratio"] },
        paint: {
          "circle-color": colorExpr,
          "circle-radius": [
            "interpolate",
            ["linear"],
            ["zoom"],
            4,
            ["case", [">", ["get", "ratio"], 1], 2.6, 1.2],
            8,
            ["case", [">", ["get", "ratio"], 1], 6, 3.5],
            12,
            ["case", [">", ["get", "ratio"], 1], 11, 7],
          ],
          "circle-opacity": ["case", ["<=", ["get", "ratio"], 0], 0.55, 0.95],
          "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 6, 0, 10, 1],
          "circle-stroke-color": "rgba(0,0,0,0.5)",
        },
      });

      map.addLayer({
        id: "eau-core",
        type: "circle",
        source: "eau",
        filter: [">", ["get", "ratio"], 1],
        paint: {
          "circle-color": "#fff1f3",
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 0.7, 8, 2, 12, 4],
          "circle-opacity": 0.9,
          "circle-blur": 0.3,
        },
      });
      naviresRef.current = poserNavires(map);
      // Eau du robinet en gouttes : au-dessus de la mer et du voile, qui les couperaient au trait de côte
      gouttesRef.current = new GouttesLayer("gouttes", encreGouttes(), !papier, () => setTimeout(() => onSansGouttesRef.current?.(), 0));
      map.addLayer(gouttesRef.current);
      // de près, le nom de chaque commune sous sa goutte (qui couvre celui du fond de carte)
      const police = firstSymbol ? (map.getLayoutProperty(firstSymbol.id, "text-font") as string[] | undefined) : undefined;
      map.addSource("gouttes-noms", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({
        id: "gouttes-noms",
        type: "symbol",
        source: "gouttes-noms",
        minzoom: ZOOM_NOMS,
        layout: {
          visibility: "none",
          "text-field": ["get", "nom"],
          "text-font": Array.isArray(police) ? police : ["Open Sans Regular"],
          "text-size": 11.5,
          "text-variable-anchor": ["top"],
          // sous le bord de la goutte, qui grossit un peu avec le zoom
          "text-radial-offset": ["+", 0.2, ["*", GROSSIT, ["get", "r"]]],
          "symbol-sort-key": ["-", 0, ["get", "ratio"]],
          "text-padding": 4,
        },
        paint: {
          "text-color": papier ? "#2a1a28" : "#f6f8fc",
          "text-halo-color": papier ? "rgba(250,246,238,0.95)" : "rgba(5,8,16,0.9)",
          "text-halo-width": 1.5,
        },
      });

      // Stations de mesure officielles : anneau blanc, cœur coloré par la dernière mesure
      map.addSource("stations", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({
        id: "stations",
        type: "circle",
        source: "stations",
        layout: { "circle-sort-key": ["get", "ratio"] },
        paint: {
          "circle-color": ["get", "color"],
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, papier ? 1.6 : 1.9, 8, papier ? 5 : 6, 12, 9],
          "circle-stroke-color": papier ? "#fffdf8" : "rgba(255,255,255,0.85)",
          "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 4, 0.8, 10, 1.6],
        },
      });
      // Parcs nationaux et régionaux : un liseré vert, et le bilan de ce qui y est mesuré
      map.addSource("parcs", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer(
        {
          id: "parc-fill",
          type: "fill",
          source: "parcs",
          layout: { visibility: "none" },
          paint: {
            "fill-color": ["match", ["get", "type"], "pn", "#34d399", "#86efac"],
            "fill-opacity": ["case", ["boolean", ["feature-state", "hover"], false], 0.28, ["match", ["get", "type"], "pn", 0.14, 0.07]],
          },
        },
        firstSymbol?.id,
      );
      map.addLayer(
        {
          id: "parc-line",
          type: "line",
          source: "parcs",
          layout: { visibility: "none", "line-join": "round" },
          paint: {
            "line-color": ["match", ["get", "type"], "pn", "#6ee7b7", "#86efac"],
            "line-width": ["match", ["get", "type"], "pn", 1.8, 1],
            "line-opacity": ["match", ["get", "type"], "pn", 0.95, 0.6],
            "line-blur": 0.5,
          },
        },
        firstSymbol?.id,
      );
      const parcPopup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: "pp-popup", offset: 12, maxWidth: "300px" });
      let parcHover: number | string | undefined;
      map.on("mousemove", "parc-fill", (e) => {
        const f = e.features?.[0];
        if (!f) return;
        if (f.id !== parcHover) {
          if (parcHover !== undefined) map.setFeatureState({ source: "parcs", id: parcHover }, { hover: false });
          parcHover = f.id;
          if (parcHover !== undefined) map.setFeatureState({ source: "parcs", id: parcHover }, { hover: true });
        }
        const st = stateRef.current;
        const pc = st.parcs?.[Number(f.properties?.i)];
        let line = "";
        if (pc) {
          const s = (n: number) => (n > 1 ? "s" : "");
          if (st.mode === "eau") {
            const [n, over, max] = (pc.eau as Partial<Record<EauKey, [number, number, number]>>)[st.waterKey] ?? [0, 0, 0];
            line = n
              ? `${EAU[st.waterKey].short} : ${over} commune${s(over)} sur ${n} au-dessus de la limite, pire valeur ${fmt(max, 3)} ${EAU[st.waterKey].unit}`
              : "aucune commune analysée pour ce paramètre";
          } else if (st.mode === "rivieres") {
            const [n, found, over] = pc.riv[st.rivKey];
            line = n
              ? `${RIVER[st.rivKey].short} : détecté dans ${found} station${s(found)} sur ${n}, ${over} au-dessus du repère`
              : "aucune station de rivière suivie pour ce paramètre";
          } else {
            line = `${pc.ind.n} site${s(pc.ind.n)} industriel${s(pc.ind.n)} déclarant des rejets${pc.ind.co2 ? ` (${fmtMass(pc.ind.co2)} de CO₂)` : ""} · ${pc.sols} sol${s(pc.sols)} pollué${s(pc.sols)}`;
          }
        }
        parcPopup
          .setLngLat(e.lngLat)
          .setHTML(
            `<div style="font-size:10px;letter-spacing:.12em;text-transform:uppercase;color:${encre("#6ee7b7")}">${f.properties?.type === "pn" ? "Parc national" : "Parc naturel régional"}</div>` +
              `<div style="font-weight:600">${esc(String(f.properties?.nom ?? "").replace(/^Parc (national|naturel régional) (de la |de l'|des |du |de |d')?/i, ""))}</div>` +
              (line ? `<div style="opacity:.8;font-size:12px;margin-top:2px">${esc(line)}</div>` : ""),
          )
          .addTo(map);
      });
      map.on("mouseleave", "parc-fill", () => {
        if (parcHover !== undefined) map.setFeatureState({ source: "parcs", id: parcHover }, { hover: false });
        parcHover = undefined;
        parcPopup.remove();
      });

      // Robinet par commune. Jusqu'au zoom 9 : tuiles vectorielles statiques servies par le site
      // (scripts/build_communes_tiles.py, moins d'1 Mo pour la France entière, rien à découper
      // dans le navigateur). Au-delà : contours précis des tuiles IGN Admin Express.
      map.addSource("communes-fr", {
        type: "vector",
        tiles: [`${window.location.origin}/data/geo/communes/{z}/{x}/{y}.pbf`],
        minzoom: 3,
        maxzoom: 8,
        // pas de « bounds » : les tuiles couvrent aussi les cinq départements d'outre-mer
      });
      map.addLayer(
        {
          id: "com-fill-fr",
          type: "fill",
          source: "communes-fr",
          "source-layer": "commune",
          layout: { visibility: "none" },
          maxzoom: 9,
          paint: { "fill-color": "rgba(255,255,255,0.03)", "fill-opacity": 0.85 },
        },
        beforeAir,
      );
      map.addLayer(
        {
          id: "com-line-fr",
          type: "line",
          source: "communes-fr",
          "source-layer": "commune",
          layout: { visibility: "none" },
          minzoom: 7,
          maxzoom: 9,
          paint: { "line-color": papier ? "rgba(255,253,248,0.8)" : "rgba(10,14,22,0.7)", "line-width": 0.3 },
        },
        beforeAir,
      );
      map.addSource("communes", {
        type: "vector",
        tiles: ["https://data.geopf.fr/tms/1.0.0/ADMIN_EXPRESS/{z}/{x}/{y}.pbf"],
        minzoom: 9,
        maxzoom: 12,
        attribution: "© IGN Admin Express",
      });
      map.addLayer(
        {
          id: "com-fill",
          type: "fill",
          source: "communes",
          "source-layer": "commune",
          layout: { visibility: "none" },
          minzoom: 9,
          paint: { "fill-color": "rgba(255,255,255,0.03)", "fill-opacity": 0.85 },
        },
        beforeAir,
      );
      map.addLayer(
        {
          id: "com-line",
          type: "line",
          source: "communes",
          "source-layer": "commune",
          layout: { visibility: "none" },
          minzoom: 9,
          paint: { "line-color": papier ? "rgba(255,253,248,0.8)" : "rgba(10,14,22,0.7)", "line-width": ["interpolate", ["linear"], ["zoom"], 9, 0.4, 11, 0.9] },
        },
        beforeAir,
      );
      const comPopup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: "pp-popup", offset: 12 });
      const comRow = (code: string) => {
        const st = stateRef.current;
        if (!st.eau) return null;
        if (comIndexRef.current?.src !== st.eau) comIndexRef.current = { src: st.eau, idx: new Map(st.eau.rows.map((r) => [r[0] as string, r])) };
        return comIndexRef.current.idx.get(code) ?? null;
      };
      const comLayers = ["com-fill", "com-fill-fr"];
      map.on("mousemove", comLayers, (e) => {
        const f = e.features?.[0];
        const p = f?.properties;
        if (!f || !p) return;
        const st = stateRef.current;
        const row = comRow(comCode(f));
        const c = st.eau?.columns ?? [];
        const w = EAU[st.waterKey];
        const n = row ? ((row[c.indexOf(`${st.waterKey}_n`)] as number) ?? 0) : 0;
        const max = row ? ((row[c.indexOf(`${st.waterKey}_max`)] as number) ?? 0) : 0;
        map.getCanvas().style.cursor = "pointer";
        comPopup
          .setLngLat(e.lngLat)
          .setHTML(
            `<div style="font-weight:600">${esc(String(p.nom_officiel ?? row?.[1] ?? ""))}</div><div style="opacity:.8;font-size:12px;margin-top:2px">` +
              (n
                ? `${esc(w.short)} : pire valeur ${max > 0 ? `${fmt(max, 3)} ${w.unit}` : "non détectée"} sur ${n} analyse${n > 1 ? "s" : ""}` +
                  (max > w.limit ? ` · <span style="color:${encre("#fda4af")}">${fmt(max / w.limit, 1)} × la limite</span>` : "")
                : "aucune analyse sur 12 mois") +
              "</div>",
          )
          .addTo(map);
      });
      map.on("mouseleave", comLayers, () => {
        map.getCanvas().style.cursor = "";
        comPopup.remove();
      });
      map.on("click", comLayers, (e) => {
        if (onSiteRef.current && map.queryRenderedFeatures(e.point, { layers: ["industrie", "seveso", ...ACCIDENTS, "sols", "datacenters", "sis"].filter((l) => map.getLayer(l)) }).length) return;
        const f = e.features?.[0];
        if (!f) return;
        const code = comCode(f);
        e.preventDefault(); // la commune est choisie : le clic général ne la remplace pas par un simple point
        choisir({ label: String(f.properties?.nom_officiel ?? comRow(code)?.[1] ?? "Commune"), lat: e.lngLat.lat, lon: e.lngLat.lng, citycode: code }, e.point);
      });

      // Vue Territoire : aplats par commune (pesticides, anciens sites industriels, radon) et points (baignade, SIS)
      addTerritoireLayers(map, beforeAir, firstSymbol?.id);
      bindTerritoirePopups(map, () => ({ active: vueOn(stateRef.current, "territoire"), key: stateRef.current.terrKey, data: stateRef.current.terrData }), piedSous);

      // Rivières en rubans : le tracé des grands cours d'eau, coloré par les stations qui le jalonnent
      map.addSource("rubans", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      const rubLayout = { visibility: "none", "line-cap": "round", "line-join": "round" } as const;
      map.addLayer(
        {
          id: "rub-glow",
          type: "line",
          source: "rubans",
          layout: rubLayout,
          paint: { "line-color": "#38bdf8", "line-width": ["interpolate", ["linear"], ["zoom"], 4, 7, 9, 22], "line-blur": 8, "line-opacity": 0.45 },
        },
        firstSymbol?.id,
      );
      map.addLayer(
        {
          id: "rub-line",
          type: "line",
          source: "rubans",
          layout: rubLayout,
          paint: { "line-color": "#38bdf8", "line-width": ["interpolate", ["linear"], ["zoom"], 4, 2.2, 9, 7] },
        },
        firstSymbol?.id,
      );
      map.addLayer(
        {
          id: "rub-flow",
          type: "line",
          source: "rubans",
          filter: ["==", ["get", "sens"], true],
          layout: { visibility: "none", "line-cap": "butt" },
          paint: {
            "line-color": "rgba(255,255,255,0.75)",
            "line-width": ["interpolate", ["linear"], ["zoom"], 4, 0.8, 9, 2.2],
            "line-dasharray": [0, 4, 3],
          },
        },
        firstSymbol?.id,
      );
      const rubPopup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: "pp-popup", offset: 12 });
      map.on("mousemove", "rub-line", (e) => {
        const p = e.features?.[0]?.properties;
        if (!p) return;
        const k = stateRef.current.rivKey;
        const r = Number(p[k]);
        map.getCanvas().style.cursor = "pointer";
        rubPopup
          .setLngLat(e.lngLat)
          .setHTML(
            `<div style="font-weight:600">${esc(String(p.nom))}</div><div style="opacity:.8;font-size:12px;margin-top:2px">` +
              (r < 0
                ? "tronçon sans station à proximité"
                : `${esc(RIVER[k].short)} : environ ${fmt(r * RIVER[k].ref, isMg(k) ? 1 : 3)} ${RIVER[k].unit} en moyenne<br/><span style="opacity:.7">estimation entre les stations voisines</span>`) +
              "</div>",
          )
          .addTo(map);
      });
      map.on("mouseleave", "rub-line", () => {
        map.getCanvas().style.cursor = "";
        rubPopup.remove();
      });

      // Cours d'eau choisi : un halo clair sous le tracé animé
      map.addSource("cours-sel", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer(
        {
          id: "cours-sel",
          type: "line",
          source: "cours-sel",
          layout: { visibility: "none", "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": "#e0f7ff",
            "line-width": ["interpolate", ["linear"], ["zoom"], 4, ["+", 4, ["get", "w"]], 10, ["+", 10, ["*", 3, ["get", "w"]]]],
            "line-blur": ["interpolate", ["linear"], ["zoom"], 4, 4, 10, 10],
            "line-opacity": 0.28,
          },
        },
        firstSymbol?.id,
      );
      map.addSource("reseau-hit", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      // Couloir de près : large d'environ 900 m sur le terrain, l'ordre de grandeur de l'écart entre le réseau et le vrai lit
      map.addLayer(
        {
          id: "reseau-couloir",
          type: "line",
          source: "reseau-hit",
          minzoom: 10.4,
          layout: { visibility: "none", "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": "#38bdf8",
            "line-width": ["interpolate", ["exponential", 2], ["zoom"], 10, 9, 15, 288],
            "line-blur": ["interpolate", ["exponential", 2], ["zoom"], 10, 6, 15, 190],
            "line-opacity": ["interpolate", ["linear"], ["zoom"], 10.4, 0, 11.8, 0.5],
          },
        },
        firstSymbol?.id,
      );
      // Rivières qui s'écoulent (WebGL) : au-dessus des rubans, qui ne servent plus qu'aux infobulles
      flowRef.current = new FlowLayer("flux", RIVER_STYLE);
      map.addLayer(flowRef.current, firstSymbol?.id);
      // Réseau détaillé : tracé invisible, large, pour survoler et choisir un cours d'eau
      map.addLayer(
        {
          id: "reseau-hit",
          type: "line",
          source: "reseau-hit",
          layout: { visibility: "none" },
          paint: { "line-color": "#000", "line-opacity": 0, "line-width": ["interpolate", ["linear"], ["zoom"], 4, 8, 10, 16] },
        },
        firstSymbol?.id,
      );
      const coursPopup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: "pp-popup", offset: 12 });
      map.on("mousemove", "reseau-hit", (e) => {
        const f = pickReach(e.features);
        const st = stateRef.current;
        if (!f || !st.reseau) {
          map.getCanvas().style.cursor = "";
          coursPopup.remove();
          return;
        }
        const { cours } = coursDuReseau(st.reseau);
        const t = st.reseau.troncons[f.i];
        const iv = st.reseau.colonnes.indexOf(st.rivKey);
        const r = iv >= 0 ? (t[iv] as number) : -1;
        const k = st.rivKey;
        map.getCanvas().style.cursor = "pointer";
        coursPopup
          .setLngLat(e.lngLat)
          .setHTML(
            `<div style="font-weight:600">${esc(nomCours(cours, f.c))}</div><div style="opacity:.8;font-size:12px;margin-top:2px">` +
              (r < 0
                ? "aucune station assez proche"
                : `${esc(RIVER[k].short)} : environ ${fmt(r * RIVER[k].ref, isMg(k) ? 1 : 3)} ${RIVER[k].unit} en moyenne`) +
              `<br/><span style="opacity:.72">cliquez pour suivre ce cours d'eau</span></div>`,
          )
          .addTo(map);
      });
      map.on("mouseleave", "reseau-hit", () => {
        map.getCanvas().style.cursor = "";
        coursPopup.remove();
      });

      // Maille hexagonale : mosaïque lumineuse qui résume les points mesurés
      map.addSource("hex", { type: "geojson", data: { type: "FeatureCollection", features: [] }, generateId: true });
      map.addLayer(
        {
          id: "hex-fill",
          type: "fill",
          source: "hex",
          layout: { visibility: "none" },
          paint: {
            "fill-color": ["get", "color"],
            "fill-opacity": HEX_FILL_OPACITY,
          },
        },
        firstSymbol?.id,
      );
      // Relief de la maille et des bassins : des colonnes hexagonales, hautes comme leur valeur
      map.addLayer(
        {
          id: "hex-relief",
          type: "fill-extrusion",
          source: "hex",
          layout: { visibility: "none" },
          filter: ["==", ["get", "has"], true],
          paint: {
            "fill-extrusion-color": ["get", "color"],
            "fill-extrusion-height": ["*", ["coalesce", ["get", "h"], 0], HEX_RELIEF_M],
            "fill-extrusion-base": 0,
            "fill-extrusion-opacity": 0.95,
            "fill-extrusion-vertical-gradient": true,
          },
        },
        firstSymbol?.id,
      );
      map.addLayer(
        {
          id: "hex-line",
          type: "line",
          source: "hex",
          layout: { visibility: "none" },
          paint: {
            // rose si un dépassement se cache dans la moyenne, pointillé discret là où rien n'est mesuré
            "line-color": [
              "case",
              ["boolean", ["feature-state", "hover"], false],
              papier ? "#2a1a28" : "rgba(255,255,255,0.95)",
              ["==", ["get", "over"], true],
              papier ? "rgba(150,20,50,0.95)" : "rgba(255,120,150,0.95)",
              ["==", ["get", "has"], true],
              papier ? "rgba(255,253,248,0.7)" : "rgba(255,255,255,0.10)",
              papier ? "rgba(70,50,60,0.22)" : "rgba(255,255,255,0.22)",
            ],
            "line-width": ["case", ["boolean", ["feature-state", "hover"], false], 2, ["==", ["get", "over"], true], 1.4, 0.7],
          },
        },
        firstSymbol?.id,
      );
      const hexPopup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: "pp-popup", offset: 12 });
      let hexHover: number | string | undefined;
      map.on("mousemove", "hex-fill", (e) => {
        const f = e.features?.[0];
        if (!f) return;
        if (f.id !== hexHover) {
          if (hexHover !== undefined) map.setFeatureState({ source: "hex", id: hexHover }, { hover: false });
          hexHover = f.id;
          if (hexHover !== undefined) map.setFeatureState({ source: "hex", id: hexHover }, { hover: true });
        }
        hexPopup.setLngLat(e.lngLat).setHTML(`<div style="font-size:12px">${esc(String(f.properties?.text ?? ""))}</div>`).addTo(map);
      });
      map.on("mouseleave", "hex-fill", () => {
        if (hexHover !== undefined) map.setFeatureState({ source: "hex", id: hexHover }, { hover: false });
        hexHover = undefined;
        hexPopup.remove();
      });
      let hexZoom = Math.floor(map.getZoom());
      map.on("zoomend", () => {
        const z = Math.floor(map.getZoom());
        if (z !== hexZoom) {
          hexZoom = z;
          syncHex();
        }
      });

      // Territoires : aplats par département ou région, colorés par l'état de la carte
      const terrPopup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: "pp-popup", offset: 12 });
      for (const id of ["dep", "reg"] as const) {
        // contours chargés à la première ouverture de la vue (syncMode), pas au démarrage de la carte
        map.addSource(`terr-${id}`, { type: "geojson", data: { type: "FeatureCollection", features: [] }, promoteId: "code" });
        map.addLayer(
          {
            id: `terr-${id}-fill`,
            type: "fill",
            source: `terr-${id}`,
            layout: { visibility: "none" },
            paint: {
              "fill-color": ["coalesce", ["feature-state", "color"], "rgba(255,255,255,0.03)"],
              "fill-opacity": TERR_FILL_OPACITY,
            },
          },
          beforeAir,
        );
        map.addLayer(
          {
            id: `terr-${id}-line`,
            type: "line",
            source: `terr-${id}`,
            layout: { visibility: "none" },
            paint: {
              "line-color": ["case", ["boolean", ["feature-state", "hover"], false], papier ? "#2a1a28" : "rgba(255,255,255,0.95)", papier ? "rgba(255,253,248,0.95)" : "rgba(10,14,22,0.9)"],
              "line-width": ["case", ["boolean", ["feature-state", "hover"], false], 1.8, 0.8],
            },
          },
          firstSymbol?.id,
        );
        // Relief : chaque territoire s'élève à la hauteur de sa valeur (façon « Rain as a surface »)
        map.addLayer(
          {
            id: `terr-${id}-relief`,
            type: "fill-extrusion",
            source: `terr-${id}`,
            layout: { visibility: "none" },
            paint: {
              "fill-extrusion-color": ["coalesce", ["feature-state", "color"], "rgba(255,255,255,0.05)"],
              "fill-extrusion-height": ["*", ["coalesce", ["feature-state", "h"], 0], RELIEF_M],
              "fill-extrusion-base": 0,
              "fill-extrusion-opacity": 0.94,
              "fill-extrusion-vertical-gradient": true,
            },
          },
          firstSymbol?.id,
        );
        let hovered: string | null = null;
        const unhover = () => {
          if (hovered) map.setFeatureState({ source: `terr-${id}`, id: hovered }, { hover: false });
          hovered = null;
        };
        map.on("mousemove", `terr-${id}-fill`, (e) => {
          const f = e.features?.[0];
          if (!f) return;
          const code = String(f.id);
          if (code !== hovered) {
            unhover();
            hovered = code;
            map.setFeatureState({ source: `terr-${id}`, id: code }, { hover: true });
          }
          const v = stateRef.current.terrVals?.[code];
          map.getCanvas().style.cursor = "pointer";
          terrPopup
            .setLngLat(e.lngLat)
            .setHTML(
              `<div style="font-weight:600">${esc(String(f.properties?.nom ?? ""))}</div>` +
                (v ? `<div style="opacity:.8;font-size:12px;margin-top:2px">${esc(v.text)}</div>` : ""),
            )
            .addTo(map);
        });
        map.on("mouseleave", `terr-${id}-fill`, () => {
          unhover();
          map.getCanvas().style.cursor = "";
          terrPopup.remove();
        });
        map.on("click", `terr-${id}-fill`, (e) => {
          const g = e.features?.[0]?.geometry;
          if (!g || (g.type !== "Polygon" && g.type !== "MultiPolygon")) return;
          const b = new maplibregl.LngLatBounds();
          const polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
          for (const poly of polys) for (const pt of poly[0]) b.extend(pt as [number, number]);
          map.fitBounds(b, { padding: { ...(window.innerWidth < 640 ? margesTelephone() : { top: 60, bottom: 110 }), left: margeGauche(), right: 40 }, duration: 900 });
        });
      }

      // Air : valeurs du modèle semées sur la carte (façon Ventusky), sous les stations
      const baseFont = firstSymbol ? (map.getLayoutProperty(firstSymbol.id, "text-font") as string[] | undefined) : undefined;
      map.addSource("air-values", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer(
        {
          id: "air-values",
          type: "symbol",
          source: "air-values",
          layout: {
            "text-field": ["get", "v"],
            "text-font": Array.isArray(baseFont) ? baseFont : ["Open Sans Regular"],
            "text-size": ["interpolate", ["linear"], ["zoom"], 4, 10, 9, 12.5],
            "text-allow-overlap": true,
            "text-ignore-placement": true,
          },
          paint: {
            "text-color": papier ? "#2a1a28" : "rgba(255,255,255,0.82)",
            "text-halo-color": papier ? "rgba(250,246,240,0.75)" : "rgba(8,12,20,0.55)",
            "text-halo-width": 1.2,
          },
        },
        "stations",
      );
      map.on("moveend", () => syncAirValues());

      const stPopup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: "pp-popup", offset: 10 });
      map.on("mousemove", "stations", (e) => {
        map.getCanvas().style.cursor = "pointer";
        const p = e.features?.[0]?.properties as Record<string, string | number> | undefined;
        if (!p) return;
        const k = AIR[stateRef.current.airKey];
        // la moyenne, elle, se compare au guide de l'OMS ; une propriété nulle disparaît du GeoJSON
        const moy = p.moy == null ? "" : `<br/><span style="opacity:.7">${libelleDureeGuide(stateRef.current.airKey)} : ${fmt(+p.moy, 1)} µg/m³, guide OMS ${k.who}</span>`;
        stPopup
          .setLngLat(e.lngLat)
          .setHTML(
            `<strong>${p.nom}</strong><br/><span style="opacity:.7">Station ${String(p.zone || "").replace("suburban", "périurbaine").replace("urban", "urbaine").replace("rural", "rurale")} · ${p.commune}</span><br/>${k.short} mesuré : <strong>${fmt(+p.v, 1)} µg/m³</strong> ${p.t}${moy}`,
          )
          .addTo(map);
      });
      map.on("mouseleave", "stations", () => {
        map.getCanvas().style.cursor = "";
        stPopup.remove();
      });

      // Rivières : stations de surveillance des cours d'eau (point cerclé de bleu clair)
      map.addSource("rivieres", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      heat("riv-heat", "rivieres", hexRgb(WATER_STEPS[3].color).join(","));
      map.addLayer({
        id: "riv-glow",
        type: "circle",
        source: "rivieres",
        filter: [">", ["get", "ratio"], 1],
        paint: {
          "circle-color": WATER_STEPS[3].color,
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 3.5, 8, 12, 12, 24],
          "circle-blur": 1,
          "circle-opacity": ["interpolate", ["linear"], ["zoom"], 4, 0.25, 9, 0.45],
        },
      });
      map.addLayer({
        id: "riv-dots",
        type: "circle",
        source: "rivieres",
        layout: { "circle-sort-key": ["get", "ratio"] },
        paint: {
          "circle-color": colorExpr,
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 1.6, 8, 4.5, 12, 8],
          "circle-opacity": ["case", ["<=", ["get", "ratio"], 0], 0.6, 0.95],
          "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 5, 0, 8, 1],
          "circle-stroke-color": "rgba(186,230,253,0.55)",
        },
      });
      map.addLayer({
        id: "riv-core",
        type: "circle",
        source: "rivieres",
        filter: [">", ["get", "ratio"], 1],
        paint: {
          "circle-color": "#fff1f3",
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 0.7, 8, 2, 12, 4],
          "circle-opacity": 0.9,
          "circle-blur": 0.3,
        },
      });
      const rivPopup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: "pp-popup", offset: 10 });
      map.on("mousemove", "riv-dots", (e) => {
        const d = stateRef.current.riv;
        const code = e.features?.[0]?.properties?.code;
        const r = d?.rows.find((l) => l[0] === code);
        // de près, les billes des nappes répondent elles-mêmes, sur toute leur hauteur
        if (!d || !r || presRef.current?.sous(e.point)) return void rivPopup.remove();
        map.getCanvas().style.cursor = "pointer";
        rivPopup.setLngLat(e.lngLat).setHTML(eauHtml(d, r, stateRef.current.rivKey)).addTo(map);
      });
      map.on("mouseleave", "riv-dots", () => {
        map.getCanvas().style.cursor = "";
        rivPopup.remove();
      });

      // Puits de loin et nappes nommées : l'infobulle suit le curseur, un volume dessiné de près passe avant
      poserPuits(map);
      const sousPopup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: "pp-popup", offset: 12, maxWidth: "320px" });
      map.on("mousemove", "puits", (e) => {
        const p = e.features?.[0]?.properties;
        if (!p) return;
        map.getCanvas().style.cursor = "pointer";
        sousPopup.setLngLat(e.lngLat).setHTML(puitsHtml(p as Puits, stateRef.current.rivKey)).addTo(map);
      });
      let masseVue: string | null = null;
      const quitterMasse = () => {
        if (masseVue) cernerMasse(map, null);
        masseVue = null;
        map.getCanvas().style.cursor = "";
        sousPopup.remove();
      };
      map.on("mouseleave", "puits", quitterMasse);
      map.on("mousemove", (e) => {
        const { masses: d, rivKey: k } = stateRef.current;
        const code = d && !map.isMoving() && !presRef.current?.sous(e.point) ? masseSous(map, e.point) : null;
        if (!code) return void (masseVue && quitterMasse());
        if (code !== masseVue) cernerMasse(map, code);
        masseVue = code;
        map.getCanvas().style.cursor = "pointer";
        sousPopup.setLngLat(e.lngLat).setHTML(masseHtml(d!, code, k)).addTo(map);
      });
      map.on("mouseout", () => masseVue && quitterMasse());

      // Sites industriels : halo + disque, surface proportionnelle aux rejets
      map.addSource("industrie", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      // couleur ET taille selon la quantité : braise sombre pour les milliers de petits sites, incandescent pour
      // les quelques géants. (Avant, la couleur suivait le rang : la moitié des sites criaient aussi fort que Dunkerque.)
      const indusColor: maplibregl.ExpressionSpecification = [
        "interpolate-lab",
        ["linear"],
        ["get", "size"],
        ...(papier ? [0, "#4a206e", 0.06, "#863aaa", 1, "#863aaa"] : [0, "#8f5a36", 0.06, "#d98841", 0.2, "#ff8a3d", 0.45, "#ff4d5e", 1, "#e35bff"]),
      ];
      const indusRadius = (k: number): maplibregl.ExpressionSpecification => [
        "interpolate",
        ["linear"],
        ["zoom"],
        4,
        ["+", 1.5 * k, ["*", 22 * k, ["get", "size"]]],
        8,
        ["+", 3 * k, ["*", 40 * k, ["get", "size"]]],
        12,
        ["+", 5 * k, ["*", 70 * k, ["get", "size"]]],
      ];
      map.addLayer({
        id: "industrie-glow",
        type: "circle",
        source: "industrie",
        layout: { "circle-sort-key": ["get", "v"] },
        paint: { "circle-color": indusColor, "circle-radius": indusRadius(1.8), "circle-blur": 1, "circle-opacity": papier ? 0 : 0.35 },
      });
      map.addLayer({
        id: "industrie",
        type: "circle",
        source: "industrie",
        layout: { "circle-sort-key": ["get", "v"] },
        paint: {
          "circle-color": indusColor,
          "circle-radius": indusRadius(1),
          "circle-opacity": INDUS_OPACITY,
          // contour bleu : l'essentiel part à une station d'épuration, pas à la rivière (métaux, PFAS)
          "circle-stroke-color": [
            "case",
            INDUS_VERS_STATION,
            encreStation(papier),
            papier ? "rgba(60,16,92,0.9)" : ["interpolate", ["linear"], ["get", "size"], 0, "rgba(255,214,170,0.12)", 0.1, "rgba(255,226,196,0.55)", 0.5, "rgba(255,240,235,0.9)"],
          ],
          "circle-stroke-width": INDUS_STROKE,
        },
      });
      // Sites et sols pollués (ex-BASOL) : petits carrés terre de Sienne
      map.addSource("sols", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({
        id: "sols",
        type: "circle",
        source: "sols",
        paint: {
          "circle-color": ["case", ["==", ["get", "statut"], "Clôturée"], "#8b6b4a", "#e0a96d"],
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 0.8, 7, 2.2, 9, 4, 12, 7],
          "circle-opacity": ["interpolate", ["linear"], ["zoom"], 6, 0.12, 8, 0.9],
          "circle-stroke-color": papier ? "#fffdf8" : "#1c1208",
          "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 7, 0, 10, 1.2],
        },
      }, "industrie-glow");
      const solPopup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: "pp-popup", offset: 10, maxWidth: "340px" });
      // Le texte descriptif des sites (60 % du poids du fichier) n'est lu qu'au premier survol
      let extraits: Record<string, string> | null = null;
      let extraitsLoading = false;
      let solHover: { p: Record<string, string>; at: maplibregl.LngLat } | null = null;
      const showSol = () => {
        if (!solHover) return;
        const { p, at } = solHover;
        let pols: string[] = [];
        try {
          pols = JSON.parse(p.polluants);
        } catch {}
        const ex = (extraits ? (extraits[p.code] ?? "") : "…") + positionHTML(p.precis);
        solPopup
          .setLngLat(at)
          .setHTML(
            `<strong>${p.nom || "Site pollué"}</strong><br/><span style="opacity:.7">${p.commune} · instruction ${String(p.statut).toLowerCase()}</span>${pols.length ? `<br/>${pols.join(" · ")}` : ""}${ex ? `<div style="opacity:.72;font-size:11px;margin-top:4px">${ex}</div>` : ""}<div style="margin-top:5px;font-size:10.5px;opacity:.72">Cliquer : vue satellite, avant / après</div>`,
          )
          .addTo(map);
      };
      map.on("mousemove", "sols", (e) => {
        map.getCanvas().style.cursor = "pointer";
        const p = e.features?.[0]?.properties as Record<string, string> | undefined;
        if (!p) return;
        solHover = { p, at: e.lngLat };
        showSol();
        if (!extraits && !extraitsLoading) {
          extraitsLoading = true;
          fetch("/data/carte/sols-extraits.json")
            .then((r) => (r.ok ? r.json() : {}))
            .catch(() => ({}))
            .then((d: Record<string, string>) => {
              extraits = d;
              showSol();
            });
        }
      });
      map.on("mouseleave", "sols", () => {
        map.getCanvas().style.cursor = "";
        solHover = null;
        solPopup.remove();
      });

      // Centres de données (OpenStreetMap) : carrés violets lumineux
      map.addSource("datacenters", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({
        id: "datacenters-glow",
        type: "circle",
        source: "datacenters",
        paint: {
          "circle-color": "#a78bfa",
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 3, 8, 11, 12, 22],
          "circle-blur": 1,
          "circle-opacity": papier ? 0 : ["interpolate", ["linear"], ["zoom"], 5.8, 0.06, 7.4, 0.3],
        },
      });
      map.addLayer({
        id: "datacenters",
        type: "circle",
        source: "datacenters",
        paint: {
          "circle-color": papier ? "#8b7bd0" : "#c4b5fd",
          "circle-opacity": ["interpolate", ["linear"], ["zoom"], 5.8, 0.25, 7.4, 1],
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 1.3, 8, 4, 12, 7],
          "circle-stroke-color": "#4c1d95",
          "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 6, 0, 9, 1],
        },
      });
      const dcPopup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: "pp-popup", offset: 10 });
      map.on("mousemove", "datacenters", (e) => {
        map.getCanvas().style.cursor = "pointer";
        const p = e.features?.[0]?.properties as Record<string, string> | undefined;
        if (!p) return;
        dcPopup
          .setLngLat(e.lngLat)
          .setHTML(
            `<strong>${p.nom || "Centre de données"}</strong>${p.operateur && p.operateur !== p.nom ? `<br/><span style="opacity:.7">${p.operateur}</span>` : ""}<br/><span style="opacity:.72;font-size:11px">Data center · OpenStreetMap</span><div style="margin-top:5px;font-size:10.5px;opacity:.72">Cliquer : vue satellite, avant / après</div>`,
          )
          .addTo(map);
      });
      map.on("mouseleave", "datacenters", () => {
        map.getCanvas().style.cursor = "";
        dcPopup.remove();
      });

      // Accidents liés à un site Seveso (ARIA) : éclats sous les sites, couleur et taille selon la gravité
      const policeAcc = firstSymbol ? (map.getLayoutProperty(firstSymbol.id, "text-font") as string[] | undefined) : undefined;
      map.addSource("accidents", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({
        id: "accidents",
        type: "circle",
        source: "accidents",
        paint: {
          "circle-color": ["interpolate", ["linear"], ["get", "gravite"], 0, ACC_RAMP[0], 1, ACC_RAMP[1], 2, ACC_RAMP[2], 3, ACC_RAMP[3], 4, ACC_RAMP[4]],
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, ["+", 1, ["*", 0.5, ["get", "gravite"]]], 9, ["+", 2.5, ["get", "gravite"]], 13, ["+", 4, ["*", 1.6, ["get", "gravite"]]]],
          "circle-opacity": ["interpolate", ["linear"], ["zoom"], 6, 0.14, 7.6, ["interpolate", ["linear"], ["get", "age"], 0, 0.95, 20, 0.55, 40, 0.35]],
          "circle-stroke-color": "#1a0606",
          "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 6, 0, 10, 0.8],
          "circle-blur": 0.15,
        },
      });
      // Les grands accidents (AZF, Feyzin…) gardent leur nom et un anneau, que leur âge pâlirait trop vus de loin
      const nommes: maplibregl.FilterSpecification = ["!=", ["get", "grand"], ""];
      map.addLayer({
        id: "accidents-grands",
        type: "circle",
        source: "accidents",
        filter: nommes,
        paint: {
          "circle-color": ["interpolate", ["linear"], ["get", "gravite"], 0, ACC_RAMP[0], 1, ACC_RAMP[1], 2, ACC_RAMP[2], 3, ACC_RAMP[3], 4, ACC_RAMP[4]],
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 3.5, 9, 7, 13, 11],
          "circle-stroke-color": papier ? "#2a1a28" : "#ffffff",
          "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 4, 1.2, 10, 2],
        },
      });
      map.addLayer({
        id: "accidents-noms",
        type: "symbol",
        source: "accidents",
        filter: nommes,
        minzoom: 5.4,
        layout: {
          "text-field": ["get", "grand"],
          "text-font": Array.isArray(policeAcc) ? policeAcc : ["Open Sans Regular"],
          "text-size": 11.5,
          "text-variable-anchor": ["top", "bottom", "left", "right"],
          "text-radial-offset": 1.3,
          "text-max-width": 9,
          "symbol-sort-key": ["-", 0, ["get", "humain"]],
        },
        paint: {
          "text-color": papier ? "#2a1a28" : "#ffffff",
          "text-halo-color": papier ? "rgba(250,246,240,0.9)" : "rgba(8,12,20,0.85)",
          "text-halo-width": 1.4,
        },
      });
      const accPopup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: "pp-popup", offset: 10, maxWidth: "320px" });
      map.on("mousemove", ACCIDENTS, (e) => {
        if (map.queryRenderedFeatures(e.point, { layers: ["seveso"] }).length) return;
        map.getCanvas().style.cursor = "pointer";
        const p = e.features?.[0]?.properties as Record<string, string | number> | undefined;
        if (!p) return;
        accPopup.setLngLat(e.lngLat).setHTML(accidentHTML(p)).addTo(map);
      });
      poserBilles(map);
      map.on("mousemove", "billes", (e) => {
        map.getCanvas().style.cursor = "pointer";
        const p = e.features?.[0]?.properties as Record<string, string | number> | undefined;
        if (p) accPopup.setLngLat(e.lngLat).setHTML(accidentHTML(p)).addTo(map);
      });
      map.on("mouseleave", "billes", () => {
        map.getCanvas().style.cursor = "";
        accPopup.remove();
      });
      map.on("mouseleave", ACCIDENTS, () => {
        map.getCanvas().style.cursor = "";
        accPopup.remove();
      });

      poserDechets(map);
      const dechetsPopup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: "pp-popup", offset: 12, maxWidth: "320px" });
      map.on("mousemove", "dechets", (e) => {
        const d = stateRef.current.terrData.dechets;
        const i = Number(e.features?.[0]?.properties?.i);
        // en volume, la butte ou la cheminée répond elle-même, sur toute sa hauteur
        if (!d?.rows[i] || renduVoulu(stateRef.current, fondRef.current) === "dechets") return void dechetsPopup.remove();
        map.getCanvas().style.cursor = "pointer";
        dechetsPopup.setLngLat(e.lngLat).setHTML(dechetsHtml(d, i)).addTo(map);
      });
      map.on("mouseleave", "dechets", () => {
        map.getCanvas().style.cursor = "";
        dechetsPopup.remove();
      });
      poserUsines(map);
      const usinesPopup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: "pp-popup", offset: 12, maxWidth: "320px" });
      map.on("mousemove", ["usines", "tuyaux"], (e) => {
        const st = stateRef.current;
        const f = e.features?.[0];
        // en volume, le volant ou le poids répond lui-même ; un tuyau ne répond que là où rien d'autre ne le fait
        if (!f || (usinesEnVolume(st, fondRef.current) && (f.layer.id === "usines" || presRef.current?.sous(e.point)))) return void usinesPopup.remove();
        const p = f.properties as Record<string, number>;
        const [eau, sites] = [st.terrData.rejets_eau, pesesRef.current.sites];
        const html = f.layer.id === "tuyaux" ? tuyauHtml(p.t, p.mgl < 0 ? null : p.mgl) : st.usines === "vannes" ? eau && vanneHtml(ligneEau(eau, p.i), eau.annee) : sites[p.i] && poidsHtml(sites[p.i], null, st.indus!.annee);
        if (!html) return;
        map.getCanvas().style.cursor = f.layer.id === "usines" ? "pointer" : "";
        usinesPopup.setLngLat(e.lngLat).setHTML(html).addTo(map);
      });
      map.on("mouseleave", ["usines", "tuyaux"], () => {
        map.getCanvas().style.cursor = "";
        usinesPopup.remove();
      });
      // Plastique : accidents (incendies orange, autres roses) sous les sites, sites en carrés colorés par activité
      map.addSource("plast-acc", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({
        id: "plast-acc",
        type: "circle",
        source: "plast-acc",
        layout: { visibility: "none" },
        paint: {
          "circle-color": ["case", ["==", ["get", "incendie"], 1], PLAST_FEU, PLAST_ACC],
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, ["+", 1.2, ["*", 0.5, ["get", "gravite"]]], 9, ["+", 3, ["get", "gravite"]], 13, ["+", 5, ["*", 1.6, ["get", "gravite"]]]],
          "circle-opacity": ["interpolate", ["linear"], ["get", "age"], 0, 0.95, 20, 0.55, 40, 0.3],
          "circle-stroke-color": "#1c0a02",
          "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 6, 0, 10, 0.8],
          "circle-blur": 0.2,
        },
      });
      map.addSource("plastique", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({
        id: "plastique",
        type: "circle",
        source: "plastique",
        layout: { visibility: "none", "circle-sort-key": ["get", "rang"] },
        paint: {
          "circle-color": ["match", ["get", "cat"], "production", PLAST_COLOR.production, "transformation", PLAST_COLOR.transformation, "dechets", PLAST_COLOR.dechets, PLAST_COLOR.stockage],
          // les grosses capacités de transformation (t/jour) un peu plus grandes
          "circle-radius": [
            "interpolate", ["linear"], ["zoom"],
            4, ["case", ["==", ["get", "cat"], "production"], 2.4, 1.3],
            8, ["+", ["case", ["==", ["get", "cat"], "production"], 4.5, 2.6], ["min", 2, ["/", ["sqrt", ["get", "q"]], 6]]],
            12, ["+", ["case", ["==", ["get", "cat"], "production"], 8, 5], ["min", 4, ["/", ["sqrt", ["get", "q"]], 3]]],
          ],
          "circle-opacity": 0.92,
          "circle-stroke-color": "#0b0a12",
          "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 4, 0.2, 8, 0.8, 12, 1.4],
        },
      });
      const plPopup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: "pp-popup", offset: 10, maxWidth: "320px" });
      map.on("mousemove", "plastique", (e) => {
        if (map.getLayer("seveso") && map.queryRenderedFeatures(e.point, { layers: ["seveso"] }).length) return;
        map.getCanvas().style.cursor = "pointer";
        const p = e.features?.[0]?.properties as Record<string, string | number> | undefined;
        if (!p) return;
        plPopup.setLngLat(e.lngLat).setHTML(plastiqueHTML(p) + positionHTML(p.precis)).addTo(map);
      });
      map.on("mouseleave", "plastique", () => {
        map.getCanvas().style.cursor = "";
        plPopup.remove();
      });
      map.on("mousemove", "plast-acc", (e) => {
        if (map.queryRenderedFeatures(e.point, { layers: ["plastique", "seveso"].filter((l) => map.getLayer(l)) }).length) return;
        map.getCanvas().style.cursor = "pointer";
        const p = e.features?.[0]?.properties as Record<string, string | number> | undefined;
        if (!p) return;
        plPopup.setLngLat(e.lngLat).setHTML(plastAccidentHTML(p)).addTo(map);
      });
      map.on("mouseleave", "plast-acc", () => {
        map.getCanvas().style.cursor = "";
        plPopup.remove();
      });

      // Établissements Seveso : losanges rouges (seuil haut) ou ambre (seuil bas) cerclés d'un halo de danger
      map.addSource("seveso", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({
        id: "seveso-halo",
        type: "circle",
        source: "seveso",
        paint: {
          "circle-color": "rgba(0,0,0,0)",
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, ["case", ["get", "haut"], 4, 2.5], 8, ["case", ["get", "haut"], 12, 8], 12, ["case", ["get", "haut"], 26, 18]],
          "circle-stroke-color": ["case", ["get", "haut"], SEVESO_HAUT, SEVESO_BAS],
          "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 4, 0.6, 10, 1.4],
          "circle-stroke-opacity": ["interpolate", ["linear"], ["zoom"], 5.8, 0, 7.2, 0.55],
        },
      });
      map.addLayer({
        id: "seveso",
        type: "circle",
        source: "seveso",
        layout: { "circle-sort-key": ["case", ["get", "haut"], 2, 1] },
        paint: {
          "circle-color": ["case", ["get", "haut"], SEVESO_HAUT, SEVESO_BAS],
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, ["case", ["get", "haut"], 1.5, 0.9], 6, ["case", ["get", "haut"], 2.2, 1.3], 8, ["case", ["get", "haut"], 5, 3.8], 12, ["case", ["get", "haut"], 9, 7]],
          "circle-stroke-color": "#fff7ed",
          // France entière : des points discrets, sinon 1 300 sites recouvrent la carte des rejets
          "circle-opacity": ["interpolate", ["linear"], ["zoom"], 5.8, 0.3, 7, 1],
          "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 5.8, 0, 8, 1.2, 12, 2],
        },
      });
      cernerApprox(map, ["sols", "industrie", "plastique", "seveso"], papier ? "#1b2430" : "#f6f8fc");
      const sevPopup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: "pp-popup", offset: 12, maxWidth: "320px" });
      map.on("mousemove", "seveso", (e) => {
        if (presRef.current?.sous(e.point)) return void sevPopup.remove(); // une bille d'accident passe devant
        map.getCanvas().style.cursor = "pointer";
        const p = e.features?.[0]?.properties as Record<string, string | number> | undefined;
        if (!p) return;
        sevPopup.setLngLat(e.lngLat).setHTML(sevesoHTML(p) + positionHTML(p.precis)).addTo(map);
      });
      map.on("mouseleave", "seveso", () => {
        map.getCanvas().style.cursor = "";
        sevPopup.remove();
      });

      const inPopup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: "pp-popup", offset: 10, maxWidth: "320px" });
      map.on("mousemove", "industrie", (e) => {
        // un site Seveso au même endroit a sa propre bulle : une seule à la fois
        if (map.getLayer("seveso") && map.queryRenderedFeatures(e.point, { layers: ["seveso"] }).length) {
          inPopup.remove();
          return;
        }
        map.getCanvas().style.cursor = "pointer";
        const p = e.features?.[0]?.properties as Record<string, string | number> | undefined;
        if (!p) return;
        const k = INDUS[stateRef.current.indusKey];
        let top: [string, string, number][] = [];
        try {
          top = JSON.parse(String(p.top));
        } catch {}
        const list = top
          .slice(0, 4)
          .map(([m, pol, q]) => `<div style="opacity:.75;font-size:11px">${iconeRejet(m)} ${pol} : ${fmtMass(q)}${precisionEau(m)}</div>`)
          .join("") + positionHTML(p.precis);
        inPopup
          .setLngLat(e.lngLat)
          .setHTML(
            `<strong>${p.nom}</strong><br/><span style="opacity:.7">${p.commune} · ${p.activite || "activité non précisée"}</span><br/>${k.short} rejeté : <strong>${fmtMass(+p.v)}/an</strong>${+p.station > 0 ? `, dont ${fmtMass(+p.station)} vers une station d'épuration` : ""}${list ? `<div style="margin-top:4px">${list}</div>` : ""}<div style="margin-top:5px;font-size:10.5px;opacity:.72">Cliquer : vue satellite, avant / après</div>`,
          )
          .addTo(map);
      });
      map.on("mouseleave", "industrie", () => {
        map.getCanvas().style.cursor = "";
        inPopup.remove();
      });

      // Air : valeur du modèle sous le curseur (façon Ventusky)
      let surMoulin = false;
      let surBache = false;
      let surLichen = false;
      map.on("mousemove", (e) => {
        const el = probeRef.current;
        if (!el) return;
        const st = stateRef.current;
        if (feuxOn(st)) {
          const f = st.feux!;
          const v = f.fumee ? fumeeEn(f.data.grille, f.fumee, e.lngLat.lng, e.lngLat.lat) : null;
          const objet = allumettesRef.current?.sous(e.point) != null || map.queryRenderedFeatures(e.point, { layers: ["feux-mesures", "feux-disques", "feux-contour"] }).length > 0;
          el.style.opacity = v != null && v >= 1 && !objet ? "1" : "0";
          el.style.transform = `translate(${e.point.x + 14}px, ${e.point.y + 14}px)`;
          el.innerHTML = `${fmt(v ?? 0, 0)} µg/m³ <span style="opacity:.55">de fumée, calculé</span>`;
          return;
        }
        const m = atmoOn(st) ? atmoRef.current?.sous(e.lngLat.lng, e.lngLat.lat) : null;
        if (atmoOn(st)) {
          el.style.opacity = m ? "1" : "0";
          if (m) {
            el.style.transform = `translate(${e.point.x + 14}px, ${e.point.y + 14}px)`;
            el.innerHTML = `<span style="display:inline-block;width:8px;height:8px;border-radius:9999px;background:${couleurClasse(m.indice)};margin-right:6px"></span>${lireMaille(m)}`;
          }
          return;
        }
        if (nh3On(st)) {
          // un site superposé (industrie, Seveso…) garde sa propre infobulle
          const c = st.calques.length && map.getCanvas().style.cursor === "pointer" && !surBache ? null : bacheRef.current?.sous(e.point.x, e.point.y);
          el.style.opacity = c ? "1" : "0";
          if (c) {
            map.getCanvas().style.cursor = "pointer";
            el.style.transform = `translate(${e.point.x + 14}px, ${e.point.y + 14}px)`;
            el.innerHTML = `<span style="display:inline-block;width:8px;height:8px;border-radius:9999px;background:${css(teinteAmmoniac(c.dens, c.part))};margin-right:6px"></span>${lireCarreau(c)}`;
          } else if (surBache) map.getCanvas().style.cursor = "";
          surBache = !!c;
          return;
        }
        if (azoteOn(st)) {
          // un site superposé (industrie, Seveso…) garde sa propre infobulle
          const l = st.calques.length && map.getCanvas().style.cursor === "pointer" && !surLichen ? null : lichenRef.current?.sous(e.point.x, e.point.y);
          el.style.opacity = l ? "1" : "0";
          if (l) {
            map.getCanvas().style.cursor = "pointer";
            el.style.transform = `translate(${e.point.x + 14}px, ${e.point.y + 14}px)`;
            el.innerHTML = `<span style="display:inline-block;width:8px;height:8px;border-radius:9999px;background:${cssRvb(teinteClasse(classe(dose(l))))};margin-right:6px"></span>${lireLichen(l)}`;
          } else if (surLichen) map.getCanvas().style.cursor = "";
          surLichen = !!l;
          return;
        }
        if (moulinsOn(st)) {
          // un site superposé (industrie, Seveso…) garde sa propre infobulle
          const s = st.calques.length && map.getCanvas().style.cursor === "pointer" && !surMoulin ? null : moulinsRef.current?.sous(e.point);
          el.style.opacity = s ? "1" : "0";
          if (s) {
            map.getCanvas().style.cursor = "pointer";
            const vals = s.rang === null ? (pic(s.lieu)?.v ?? moyenneAir(s.lieu)) : (s.semaines ? s.lieu.sem : s.lieu.mois)[s.rang];
            el.style.transform = `translate(${e.point.x + 14}px, ${e.point.y + 14}px)`;
            el.innerHTML = `<span style="display:inline-block;width:8px;height:8px;border-radius:9999px;background:${vals ? teintesMoulins()[dominanteAir(vals)] : "#8a8f94"};margin-right:6px"></span>${esc(lireMoulin(s.lieu, s.rang, s.semaines))}`;
          } else if (surMoulin) map.getCanvas().style.cursor = "";
          surMoulin = !!s;
          return;
        }
        if (st.forme === "fleurs") {
          const f = fleursRef.current?.sous(e.lngLat.lng, e.lngLat.lat);
          el.style.opacity = f ? "1" : "0";
          map.getCanvas().style.cursor = f ? "pointer" : "";
          if (f && st.pollens) {
            el.style.transform = `translate(${e.point.x + 14}px, ${e.point.y + 14}px)`;
            el.innerHTML = htmlSurvol(st.pollens, f.p, f.semaine, st.pollenSel ? st.pollens.especes.indexOf(st.pollenSel) : null);
          }
          return;
        }
        const v =
          st.mode === "air" && st.scale === "points" && st.showSat && st.sat
            ? satAt(st.sat, e.lngLat.lat, e.lngLat.lng)
            : st.airGrid && ((st.mode === "air" && st.scale === "points") || st.calques.includes("air"))
              ? sampleGridSmooth(st.airGrid, st.airKey, st.timeIdx, e.lngLat.lat, e.lngLat.lng)
              : null;
        const sous = st.calques.length ? ["stations", "eau-dots", "riv-dots", "industrie", "sols", "baignade", "sis", "chlord", "steu", "plages", "medic", "mines-points", "algues", "radio"].filter((l) => map.getLayer(l)) : ["stations"];
        if (v == null || map.queryRenderedFeatures(e.point, { layers: sous }).length) {
          el.style.opacity = "0";
          return;
        }
        const satOn = st.mode === "air" && st.showSat && !!st.sat;
        const [r, g2, b] = satOn ? satColor(v) : st.forme ? couleurForme(st.airKey, v) : airColor(st.airKey, v);
        el.style.opacity = "1";
        el.style.transform = `translate(${e.point.x + 14}px, ${e.point.y + 14}px)`;
        el.innerHTML = `<span style="display:inline-block;width:8px;height:8px;border-radius:9999px;background:rgb(${r},${g2},${b});margin-right:6px"></span>${fmt(v, 0)} <span style="opacity:.72">${satOn ? "µmol/m² (satellite)" : airUnit(st.airKey)}</span>`;
      });
      map.on("mouseout", () => {
        if (probeRef.current) probeRef.current.style.opacity = "0";
      });

      const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: "pp-popup", offset: 10 });
      map.on("mousemove", "eau-dots", (e) => {
        map.getCanvas().style.cursor = "pointer";
        const f = e.features?.[0];
        if (!f) return;
        const p = f.properties as Record<string, number | string>;
        const w = EAU[stateRef.current.waterKey];
        popup
          .setLngLat(e.lngLat)
          .setHTML(
            `<strong>${p.nom}</strong><br/>${w.short} : pire valeur ${fmt(+p.max, 3)} ${w.unit}<br/><span style="opacity:.7">limite ${fmt(w.limit, 3)} ${w.unit} · ${p.n} analyse${+p.n > 1 ? "s" : ""} sur 12 mois</span>`,
          )
          .addTo(map);
      });
      map.on("mouseleave", "eau-dots", () => {
        map.getCanvas().style.cursor = "";
        popup.remove();
      });
      // Gouttes : dessinées par la carte graphique, le survol les cherche lui-même (une fois par image)
      const popGoutte = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: "pp-popup", offset: 14 });
      let survolee: Goutte | null = null;
      let demande = 0;
      const quitter = () => {
        cancelAnimationFrame(demande);
        if (!survolee) return;
        survolee = null;
        map.getCanvas().style.cursor = "";
        popGoutte.remove();
      };
      map.on("mousemove", (e) => {
        if (!gouttesRef.current?.visible) return quitter();
        cancelAnimationFrame(demande);
        demande = requestAnimationFrame(() => {
          const g = goutteSous(e.lngLat);
          const r = g && stateRef.current.robinet?.rows[g.ligne];
          // un site superposé (industrie, Seveso…) garde sa propre infobulle
          if (!g || !r || (stateRef.current.calques.length && map.getCanvas().style.cursor === "pointer" && !survolee)) return quitter();
          if (g !== survolee) popGoutte.setHTML(goutteHTML(g, r, stateRef.current.ensemble ? TROIS : [stateRef.current.waterKey], encreGouttes()));
          survolee = g;
          map.getCanvas().style.cursor = "pointer";
          popGoutte.setLngLat(e.lngLat).addTo(map);
        });
      });
      map.on("mouseout", quitter);
      // Coulées de métal, en volume comme à plat : même recherche, une fois par image
      const popMetal = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: "pp-popup", offset: 14 });
      let metalVu: Coulee | null = null;
      let demandeMetal = 0;
      const quitterMetal = () => {
        cancelAnimationFrame(demandeMetal);
        if (!metalVu) return;
        metalVu = null;
        map.getCanvas().style.cursor = "";
        popMetal.remove();
      };
      map.on("mousemove", (e) => {
        if (!couleesVues()) return quitterMetal();
        cancelAnimationFrame(demandeMetal);
        demandeMetal = requestAnimationFrame(() => {
          const c = couleeEn(e.lngLat);
          const { terrKey: k, terrData: d, calques: sup } = stateRef.current;
          if (!c || !isMetal(k) || !d.metaux || isAbsent(d.metaux) || (sup.length && map.getCanvas().style.cursor === "pointer" && !metalVu)) return quitterMetal();
          if (c !== metalVu) popMetal.setHTML(metauxHtml(d.metaux, c, k));
          metalVu = c;
          map.getCanvas().style.cursor = "pointer";
          popMetal.setLngLat(e.lngLat).addTo(map);
        });
      });
      map.on("mouseout", quitterMetal);
      // Sequins de vingt ans de nitrates : de même
      const popSequin = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: "pp-popup", offset: 14 });
      let sequinVu = "";
      let demandeSequin = 0;
      const quitterSequin = () => {
        cancelAnimationFrame(demandeSequin);
        if (!sequinVu) return;
        sequinVu = "";
        map.getCanvas().style.cursor = "";
        popSequin.remove();
      };
      map.on("mousemove", (e) => {
        if (!evolutionVue()) return quitterSequin();
        cancelAnimationFrame(demandeSequin);
        demandeSequin = requestAnimationFrame(() => {
          const s = evolutionEn(e.lngLat);
          if (!s || (stateRef.current.calques.length && map.getCanvas().style.cursor === "pointer" && !sequinVu)) return quitterSequin();
          const html = evolutionHtml(s.d, s.vu, s.key);
          if (html !== sequinVu) popSequin.setHTML(html);
          sequinVu = html;
          map.getCanvas().style.cursor = "pointer";
          popSequin.setLngLat(e.lngLat).addTo(map);
        });
      });
      map.on("mouseout", quitterSequin);
      // Autour de chez moi : ses points passent avant tout ce que la vue montre dessous
      const bulleAutour = infobulleAutour(map);
      bulleAutourRef.current = bulleAutour;
      const pointAutour = (id: string | null | undefined) => (id ? (autourRef.current?.points.find((p) => p.id === id) ?? null) : null);
      let survolAutour: string | null = null;
      map.on("mousemove", (e) => {
        const id = autourRef.current ? pointSous(map, e.point, 3) : null;
        if (id) map.getCanvas().style.cursor = "pointer";
        if (id === survolAutour) return;
        survolAutour = id;
        map.getContainer().classList.toggle("pp-survol-autour", !!id);
        if (!id) map.getCanvas().style.cursor = "";
        bulleAutour(pointAutour(id ?? autourRef.current?.choisi));
      });
      map.on("click", (e) => {
        if (autourRef.current && dansLeCercle(autourRef.current, e.lngLat)) {
          onAutourRef.current?.(pointSous(map, e.point));
          return;
        }
        // une fleur : la saison des pollens de ce lieu, avec un lien vers sa fiche complète
        const fleur = stateRef.current.forme === "fleurs" ? fleursRef.current?.sous(e.lngLat.lng, e.lngLat.lat) : null;
        const { pollens: saison } = stateRef.current;
        if (fleur && saison) {
          const [lon, lat] = saison.points[fleur.p];
          const bulle = new maplibregl.Popup({ className: "pp-popup", offset: 12, maxWidth: "320px" }).setLngLat([lon, lat]).setHTML(`${htmlSaison(saison, fleur.p)}<button type="button" class="pp-fleur-lieu">Ouvrir la fiche du lieu</button>`).addTo(map);
          bulle.getElement().querySelector(".pp-fleur-lieu")?.addEventListener("click", () => {
            bulle.remove();
            choisir({ label: "Point sur la carte", lat, lon }, map.project([lon, lat]));
          });
          return;
        }
        // un site sous le pointeur : vue satellite plutôt que la fiche du lieu
        // accident ARIA : sa fiche officielle s'ouvre dans un nouvel onglet
        const bille = map.getLayer("billes") && map.getLayoutProperty("billes", "visibility") !== "none" ? map.queryRenderedFeatures(e.point, { layers: ["billes"] })[0] : undefined;
        if (bille) {
          window.open(ficheAria(bille.properties?.aria, bille.properties?.fiche), "_blank", "noopener");
          return;
        }
        const pres = presRef.current?.sous(e.point);
        const pied = piedSous(e.point);
        const cible = onSiteRef.current ? (presRef.current?.viser(pres ?? null) ?? cibleLoin(e.lngLat)) : null;
        if (cible) {
          if ("site" in cible) onSiteRef.current!(cible.site);
          else map.easeTo({ center: cible.groupe, zoom: Math.min(15, Math.max(9.2, map.getZoom() + 1.5)), duration: 900 });
          return;
        }
        const tas = pres?.cle as Record<string, unknown> | undefined;
        if (tas?.aria) {
          window.open(ficheAria(tas.aria, tas.fiche), "_blank", "noopener");
          return;
        }
        const accLayer = map.getLayer("accidents") && map.getLayoutProperty("accidents", "visibility") !== "none";
        const acc = accLayer ? map.queryRenderedFeatures(e.point, { layers: ACCIDENTS })[0] : undefined;
        if (acc && !map.queryRenderedFeatures(e.point, { layers: ["seveso"] }).length) {
          window.open(ficheAria(acc.properties?.aria, acc.properties?.fiche), "_blank", "noopener");
          return;
        }
        const plAccOn = map.getLayer("plast-acc") && map.getLayoutProperty("plast-acc", "visibility") !== "none";
        const plAcc = plAccOn ? map.queryRenderedFeatures(e.point, { layers: ["plast-acc"] })[0] : undefined;
        if (plAcc && !map.queryRenderedFeatures(e.point, { layers: ["seveso", "plastique"].filter((l) => map.getLayer(l)) }).length) {
          window.open(ficheAria(plAcc.properties?.aria, plAcc.properties?.fiche), "_blank", "noopener");
          return;
        }
        const moulin = onReleveRef.current && moulinsOn(stateRef.current) ? moulinsRef.current?.sous(e.point) : null;
        if (moulin) {
          onReleveRef.current!({ quoi: "pesticides-air", cle: moulin.lieu.cle });
          return;
        }
        const siteLayers = ["seveso", "industrie", "plastique", "sols", "datacenters", "sis"].filter((l) => map.getLayer(l) && map.getLayoutProperty(l, "visibility") !== "none");
        const s = onSiteRef.current && siteLayers.length ? map.queryRenderedFeatures(e.point, { layers: siteLayers })[0] : undefined;
        if (s) {
          const p = s.properties as Record<string, string | number>;
          const [lon, lat] = (s.geometry as GeoJSON.Point).coordinates;
          const kind = s.layer.id === "industrie" ? "industrie" : s.layer.id === "seveso" ? "seveso" : s.layer.id === "plastique" ? "plastique" : s.layer.id === "sols" ? "sol" : s.layer.id === "sis" ? "sis" : "datacenter";
          const details = [p.commune, kind === "seveso" ? `Seveso seuil ${p.seuil}` : kind === "plastique" ? PLAST_LABEL[String(p.cat) as PlastCat] : kind === "industrie" ? p.activite : kind === "sol" ? `instruction ${String(p.statut ?? "").toLowerCase()}` : kind === "datacenter" ? p.operateur : null, mentionPosition(p.precis)]
            .filter((x) => x != null && x !== "" && x !== p.nom)
            .map(String);
          onSiteRef.current!({ nom: String(p.nom || (kind === "datacenter" ? "Centre de données" : "Site")), lat, lon, kind, details });
          return;
        }
        const releve = onReleveRef.current ? releveSous(map, e, pres) : null;
        if (releve) {
          onReleveRef.current!(releve);
          return;
        }
        const maison = presRef.current?.commune(pres ?? null);
        if (maison) {
          choisir({ label: maison.nom, lat: maison.lat, lon: maison.lon, citycode: maison.code }, e.point);
          return;
        }
        const st0 = stateRef.current;
        const lichen = onReleveRef.current && azoteOn(st0) ? lichenRef.current?.sous(e.point.x, e.point.y) : null;
        if (lichen) {
          onReleveRef.current!({ quoi: "azote", cle: lichen.cle });
          return;
        }
        const carreau = onReleveRef.current && nh3On(st0) ? bacheRef.current?.sous(e.point.x, e.point.y) : null;
        if (carreau) {
          onReleveRef.current!({ quoi: "ammoniac", cle: carreau.cle });
          return;
        }
        if (st0.scale === "rubans" && st0.reseau && st0.mode === "rivieres") {
          const f = pickReach(map.queryRenderedFeatures(e.point, { layers: ["reseau-hit"] }));
          if (f) {
            onCoursRef.current?.(f.c);
            return;
          }
        }
        // une goutte : la commune qu'elle représente (de loin, une petite goutte en résume plusieurs : le lieu cliqué)
        const g = goutteSous(e.lngLat);
        const gr = g && g.sorte !== "maille" ? st0.robinet?.rows[g.ligne] : undefined;
        if (gr) {
          choisir({ label: String(gr[1]), lat: gr[3] as number, lon: gr[2] as number, citycode: String(gr[0]) }, e.point);
          return;
        }
        // une pile penche vers le nord : le clic vaut pour la commune à son pied, pas pour le sol caché derrière
        const pile = colonneEn(map, e.lngLat.lng, e.lngLat.lat);
        if (pile?.commune) {
          const [lon, lat] = pile.contour.reduce((a, b) => (b[1] < a[1] ? b : a));
          choisir({ label: pile.commune.nom, lat, lon, citycode: pile.commune.code }, e.point);
          return;
        }
        const hit = map.queryRenderedFeatures(e.point, { layers: ["eau-dots"] })[0];
        const tc = vueOn(stateRef.current, "territoire") ? communeSous(map, e.point, pied) : undefined;
        if (hit && vueOn(stateRef.current, "eau")) {
          const p = hit.properties as Record<string, string>;
          const [lon, lat] = (hit.geometry as GeoJSON.Point).coordinates;
          choisir({ label: p.nom, lat, lon, citycode: p.code }, e.point);
        } else if (tc?.properties?.nom_officiel) {
          const { lat, lng: lon } = pied ? piedSurCarte(map, pied) : e.lngLat;
          choisir({ label: String(tc.properties.nom_officiel), lat, lon, citycode: String(tc.properties.code_insee) }, e.point);
        } else if (!e.defaultPrevented) {
          choisir({ label: "Point sur la carte", lat: e.lngLat.lat, lon: e.lngLat.lng }, e.point);
        }
      });

      // Relief de la France par-dessus tous les aplats posés sous l'eau du fond
      poserOmbrage(map, beforeAir);
      // les strates portent leurs propres ombres : elles passent au-dessus du relief
      for (const id of ["air-champ", "sat-champ"]) map.moveLayer(id, beforeAir);
      poserRendus(map, beforeAir);
      lierRendu(map, (p) => {
        if (p?.quoi === "radio") {
          // le rendu ne porte que le code des balises : leurs mesures changent chaque semaine, pas lui
          const r = stateRef.current.terrData.radio;
          const k = r ? r.rows.findIndex((l) => l[0] === p.code) : -1;
          return k < 0 ? "Balise retirée du réseau" : radioHtml(r!, k);
        }
        const d = stateRef.current.terrData.dechets;
        const i = p?.quoi === "dechets" && d ? d.rows.findIndex((r) => r[0] === p.code) : -1;
        return d && i >= 0 ? dechetsHtml(d, i) : null;
      });
      const volumes = new VolumeLayer("volumes-pres", !papier);
      map.addLayer(volumes, firstSymbol?.id);
      // le voile posé hors de France couperait en deux les disques du bord de mer
      map.moveLayer("plages");
      presRef.current = new VolumesPres(map, volumes);
      tissuRef.current = new TissuLayer("tissu", !papier);
      map.addLayer(tissuRef.current, "volumes-pres");
      metauxRef.current = new MetauxLayer("metal", !papier, () => setTimeout(() => onSansMetalRef.current?.(), 0));
      map.addLayer(metauxRef.current, "volumes-pres");
      sequinsRef.current = new SequinsLayer("sequins", !papier, () => setTimeout(() => onSansSequinsRef.current?.(), 0));
      map.addLayer(sequinsRef.current, "volumes-pres");
      map.addLayer(sequinsRef.current.bord, map.getLayer("atmo-jetons") ? "atmo-jetons" : undefined);
      windRef.current?.setPapier(papier);
      void chargerMasque();
      let gesPres = false;
      const suivreGes = () => {
        const pres = map.getZoom() >= ZOOM_EPCI;
        if (pres !== gesPres) onGesPresRef.current?.((gesPres = pres));
      };
      map.on("zoom", suivreGes);
      suivreGes();
      // outre-mer, le socle n'existe pas : l'eau du fond vectoriel y revient
      let surMetropole = true;
      map.on("moveend", () => {
        const c = map.getCenter();
        if (surSocle(c.lng, c.lat) === surMetropole) return;
        surMetropole = !surMetropole;
        horsSocleRef.current = !surMetropole;
        syncFond();
        syncMode();
      });

      readyRef.current = true;
      syncFond();
      syncAll();
      map.addLayer(vague.dessus);
      vague.ouvrir();
      if (reliefVuRef.current) syncInclinaison();
    });

    syncAllRef.current = syncAll;
    function syncAll() {
      syncMode();
      if (mapRef.current) syncTerritoire(mapRef.current, etatTerritoire());
      syncMetaux();
      syncSequins();
      syncPres();
      syncNavires();
      syncAtmo();
      syncMoulins();
      syncFeux();
      syncAir();
      syncAirValues();
      syncTerr();
      syncHex();
      syncRubans();
      syncCommunes();
      syncEau();
      syncGouttes();
      syncStations();
      syncIndus();
      syncRiv();
      syncSols();
      syncDc();
      syncSeveso();
      syncAccidents();
      syncPlastique();
      syncVent();
    }

    return () => {
      plumeRef.current?.destroy();
      plumeRef.current = null;
      spikeRef.current?.destroy();
      spikeRef.current = null;
      windRef.current?.destroy();
      windRef.current = null;
      vitrailRef.current?.detruire();
      vitrailRef.current = null;
      readyRef.current = false;
      debrancherClavier();
      map.remove();
    };
  }, []);

  // La carte demandée est-elle là, données et tuiles ? (areTilesLoaded() compte aussi le fond et des sources vides)
  function cartePrete(map: MLMap, base: Set<string>) {
    const st = stateRef.current;
    const rendu = renduVoulu(st, fondRef.current);
    // un rendu en tuiles se suffit ; un volume dessiné en direct attend ses données
    const enTuiles = !!rendu && !!map.getLayer(`rendu-${rendu}`);
    const la = {
      air: st.showSat ? st.sat : st.forme === "fleurs" ? st.pollens : (st.nh3 ?? st.azote ?? st.moulins ?? st.feux ?? st.atmo ?? st.airGrid),
      eau: st.scale === "gouttes" ? st.robinet : st.eau,
      rivieres: st.scale === "rubans" ? (st.reseau ?? st.rubans) : st.riv,
      industrie: st.formeSites ? enTuiles || (st.formeSites === "buvard" ? st.sols : st.plastique) : st.dechets ? enTuiles || st.terrData.dechets : st.usines === "vannes" ? st.terrData.rejets_eau : st.indus,
      territoire: enTuiles || (rendu === "tissu" ? tissuRef.current?.prete : TERR[st.terrKey].files.every((f) => st.terrData[f])),
    }[st.mode];
    if (!la) return false;
    const z = map.getZoom();
    const vues = new Set<string>();
    for (const id of map.getLayersOrder()) {
      const l = map.getLayer(id);
      if (!l || !l.source || base.has(l.source) || l.source === "air-values" || l.source === "anim-dep" || (l.minzoom ?? 0) > z || (l.maxzoom ?? 24) <= z) continue;
      if (map.getLayoutProperty(id, "visibility") !== "none") vues.add(l.source);
    }
    return [...vues].every((s) => map.isSourceLoaded(s));
  }
  // Une autre carte : la vague part de celle qui est à l'écran. Placé avant les mises à jour ci-dessous, donc
  // avant que la carte ne change. L'heure, la date et les réglages de détail ne déclenchent rien.
  const cleCarte = [mode, scale, { air: `${airKey}${showSat}${!!atmo}${!!nh3}${!!azote}${!!moulins}${!!feux}${!!feux && feuxPlat}${forme}${forme === "fleurs" ? pollenSel : ""}`, eau: `${waterKey}${ensemble}`, rivieres: rivKey, industrie: `${indusKey}${billes}${dechets}${usines}${formeSites}${(dechets || !!usines || !!formeSites) && aPlat}`, territoire: `${terrKey}${aPlat}` }[mode]].join("|");
  const cleVueRef = useRef(cleCarte);
  useEffect(() => {
    if (cleVueRef.current === cleCarte) return;
    cleVueRef.current = cleCarte;
    if (readyRef.current) vagueRef.current?.partir();
  }, [cleCarte]);

  function syncFond() {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const f = fondRef.current;
    const st = stateRef.current;
    const surPapier = f.fond === "papier";
    const rendu = renduVoulu(st, f);
    const nuit = rendu === "nuit" || (surPapier && st.mode === "territoire" && isLum(st.terrKey) && rendu !== "carton");
    const strates = vueOn(st, "air");
    const image = rendu === "ges" || rendu === "tissu" ? null : rendu; // ballons et étoffe n'ont pas leur propre sol
    syncRendu(map, rendu, surPapier && !nuit);
    appliquerFond(map, f, { masqueMer: st.mode === "air", centre: map.getCenter(), nuit, sansOmbrage: strates || image !== null || (surPapier && st.mode === "industrie" && st.scale === "points"), sansOmbrageFin: strates });
    const profil = nuit ? "sombre" : (FOND_PAR_ID[f.fond] ?? FOND_PAR_ID.papier).profil;
    relief3d(map, f.hab.relief3d, profil);
    map.getContainer().dataset.profil = profil; // le cartouche posé sur la carte s'accorde au fond clair
    const accent = ACCENTS[st.mode === "rivieres" && RIVER[st.rivKey].milieu === "nap" ? "nappes" : st.mode];
    syncMasque(map, f.hab.france !== false && (image === null || image.startsWith("rivieres")), profil, accent, surPapier && !nuit);
    syncMasqueGl();
  }
  // Les champs calculés sur la carte graphique s'arrêtent au contour du pays quand la France est détachée
  /** Contour de la métropole, ou du territoire d'outre-mer où se trouve la carte. */
  async function chargerMasque() {
    const zone = stateRef.current.zoneAir;
    const m = await masqueFrance(zone ? ZONES_AIR[zone] : undefined);
    if (!m || !mapRef.current || stateRef.current.zoneAir !== zone) return;
    masqueRef.current = m;
    windRef.current?.setPays(m.doux);
    syncMasqueGl();
    syncAirValues();
  }
  function syncMasqueGl() {
    const m = masqueRef.current;
    airRef.current?.setMasque(m);
    satRef.current?.setMasque(m);
    creuxRef.current?.setMasque(m);
    metauxRef.current?.setMasque(m);
    sequinsRef.current?.setMasque(m);
    syncSequins();
    bacheRef.current?.setMasque(m);
    lichenRef.current?.setMasque(m);
    if (stateRef.current.usines === "poids") syncPres();
    brumeRef.current?.setMasque(m);
    fieldRef.current?.setMasque(m, fondRef.current.hab.france !== false);
    syncAirRendu();
  }
  // opacité du champ d'air : couche graphique à plat, image drapée quand le terrain est en 3D
  const airOpRef = useRef(0);
  const satOnRef = useRef(false);
  function syncAirRendu() {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const drape = fondRef.current.hab.relief3d;
    map.setPaintProperty("air", "raster-opacity", drape ? airOpRef.current : 0);
    const france = fondRef.current.hab.france !== false;
    // strates : pleines sur le papier ; sur le noir ou sur une image, un peu transparentes pour ne pas éblouir
    const plein = fondRef.current.fond === "papier" ? 1 : 0.82;
    airRef.current?.setRendu(drape ? 0 : (airOpRef.current / 0.85) * plein, france);
    satRef.current?.setRendu(!drape && satOnRef.current ? plein : 0, france);
    const { forme, pollens: d, pollenSel, airKey: k } = stateRef.current;
    const f = drape ? null : (forme ?? null);
    if (f === "brume" || f === "fleurs") {
      const [bas, haut] = solDe(f);
      brumeRef.current?.setSol({ bas, haut }, f === "brume" ? { echelle: echelleBrume(k), niveaux: NIVEAUX_BRUME, couleurs: NIVEAUX_BRUME.map((v) => couleurBrume("pm2_5", v)) } : null);
    }
    brumeRef.current?.setRendu(f === "brume" || f === "fleurs" ? 1 : 0, france);
    if (d) fleursRef.current?.setDonnees(d, pollenSel ? d.especes.indexOf(pollenSel) : null);
    fleursRef.current?.setVisible(f === "fleurs" && !!d);
    if (f === "vitrail") vitrailRef.current ??= new Vitrail(map, surRoutesRef.current);
    vitrailRef.current?.montrer(f === "vitrail");
    if (drape) syncAir();
  }
  useEffect(syncFond, [fond, mode, rivKey, scale, terrKey, coursSel, calquesKey, billes, dechets, usines, formeSites, aPlat]);

  // De près, les rendus s'effacent : les mêmes volumes, dessinés en direct, prennent la suite
  const vueRef = useRef<{ cle: string; donnee: unknown; vue: VuePres | null }>({ cle: "", donnee: null, vue: null });
  const objetsRef = useRef<RenduPlages | null>(null);
  const cartonRef = useRef<CartonRendu | null>(null);
  const tissuRef = useRef<TissuLayer | null>(null);
  const tisseRef = useRef<{ ids: Promise<Uint32Array> | null; eau: unknown; pest: unknown }>({ ids: null, eau: null, pest: null });
  const opacitesRef = useRef<Record<string, unknown[]>>({});
  /** Usines pesées et creux du tapis : refaits quand le registre change, ou quand le contour du pays arrive. */
  function peser() {
    const p = pesesRef.current;
    const { indus: d, usines: vue } = stateRef.current;
    if (vue !== "poids" || !d) return p;
    if (p.indus !== d) pesesRef.current = { indus: d, sites: sitesPoids(d), creux: null };
    if (masqueRef.current) pesesRef.current.creux ??= creuser(pesesRef.current.sites, masqueRef.current.rect);
    return pesesRef.current;
  }
  function syncPres() {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const st = stateRef.current;
    const f = fondRef.current;
    const rendu = renduVoulu(st, f);
    const { terrData: d } = st;
    const genre = genreNappe(rendu);
    const nappe = genre ? (st.rivKey as NappeKey) : null;
    const rocch = d.rocch && !isAbsent(d.rocch) ? d.rocch : null;
    const ges = d.ges && !isAbsent(d.ges) ? d.ges : null;
    const enVolume = usinesEnVolume(st, f);
    const peses = peser();
    const lumiere = d.lumiere && !isAbsent(d.lumiere) ? d.lumiere : null;
    // [donnée dont dépend la vue, fabrique] : la vue n'est refaite que si la donnée change
    const [donnee, faire]: [unknown, () => VuePres | null] =
      rendu === "pesticides" || rendu === "artif"
        ? [
            rendu === "artif" ? d.artif : d.pesticides,
            () => {
              const v = communeValues(rendu, d);
              return v && (rendu === "artif" ? vueArtif(v) : vuePesticides(v));
            },
          ]
        : rendu === "ges"
          ? [ges, () => vueGes(ges!, (r) => gesHtml(ges!, r) + LIGNE_FICHE_GES)]
        : rendu === "baignade"
          ? [d.baignade, () => vueBaignade(d.baignade!, (i) => baignadeHtml(d.baignade!, i) + positionHTML(d.baignade!.rows[i][d.baignade!.columns.indexOf("precis")]))]
          : rendu === "littoral"
            ? [rocch, () => vueLittoral(rocch!, (i) => rocchHtml(rocch!, rocch!.rows[i]))]
            : maisonsVoulues(st, f)
              ? [d.niveau_vie, () => vueMaisons(d.niveau_vie!, (g) => maisonHtml(d.niveau_vie!, g))]
            : rendu === "steu"
              ? [d.steu, () => vueSteu(d.steu!, (i) => steuHtml(d.steu!, i))]
              : rendu === "radio"
                ? [d.radio, () => vueRadio(d.radio!, (i) => radioHtml(d.radio!, i))]
                : rendu === "plages"
              ? [d.plages && objetsRef.current, () => vuePlages(d.plages!, objetsRef.current!)]
            : rendu === "medicaments"
              ? [d.medicaments, () => vueMedicaments(d.medicaments!, (i) => medicHtml(d.medicaments!, i))]
            : enVolume
              ? enVolume === "vannes"
                ? [d.rejets_eau, () => vueVannes(d.rejets_eau!, (s) => vanneHtml(s, d.rejets_eau!.annee))]
                : [peses.creux, () => vuePoids(peses.sites, peses.creux!, ({ site, k }) => poidsHtml(site, k, st.indus!.annee))]
              : rendu === "dechets"
              ? [d.dechets, () => vueDechets(d.dechets!, (i) => dechetsHtml(d.dechets!, i))]
            : rendu === "rouille"
              ? [d.sis, () => vueRivets(d.sis!)]
            : rendu === "carton"
              ? [lumiere && cartonRef.current, () => vueCarton(lumiere!, cartonRef.current!)]
            : rendu === "buvard"
              ? [st.sols, () => vueBuvard(st.sols as SolsCarte, (g) => gouttePres(st.sols as SolsCarte, g))]
            : rendu === "briques"
              ? [st.plastique?.rows ? st.plastique : null, () => vueBriques(st.plastique!, (b) => briquePres(st.plastique!, b))]
            : rendu === "mines"
              ? [d.mines, () => vueMines(d.mines!, (cle) => mineHtml(d.mines!, cle))]
            : rendu === "algues"
              ? [d.algues && (d.algues_grille ?? d.algues), () => vueAlgues(d.algues!, d.algues_grille ?? null, (i) => alguesHtml(d.algues!, i), (c) => caseAlguesHtml(d.algues_grille!, c))]
            : rendu === "billes"
              ? [st.accidents?.rows ? st.accidents : null, () => vueBilles(accidentsGeoJSON(st.accidents!), accidentHTML)]
              : nappe
                ? [st.riv?.columns.includes(`${nappe}_max`) ? st.riv : null, () => (genre === "puits" ? vuePuits(st.riv!, nappe, RIVER[nappe].ref, (p) => puitsHtml(p, nappe)) : (genre === "masses" ? vueMasses : vueNappes)(st.riv!, nappe, RIVER[nappe].ref, (r) => eauHtml(st.riv!, r, nappe)))]
                : [null, () => null];
    const cle = `${rendu}|${nappe}|${maisonsVoulues(st, f)}|${enVolume}`;
    const avant = vueRef.current;
    if (avant.cle !== cle || avant.donnee !== donnee) vueRef.current = { cle, donnee, vue: donnee ? faire() : null };
    presRef.current?.montrer(vueRef.current.vue);
    if (beforeRef.current) syncPlateaux(map, rendu === "radon" ? "radon" : rendu === "zones" ? "zones" : null, d.radon?.v, beforeRef.current);
    if (beforeRef.current) syncMatieres(map, rendu === "rouille" || rendu === "carton" ? rendu : null, d.casias, beforeRef.current);
    if (rendu === "carton" && !cartonRef.current)
      void fetch("/data/rendus/carton.json")
        .then((r) => (r.ok ? (r.json() as Promise<CartonRendu>) : Promise.reject(new Error(String(r.status)))))
        .then(
          (c) => {
            cartonRef.current = c;
            syncPres();
          },
          () => {}, // réseau coupé : la carte d'ensemble reste, nouvel essai au prochain passage
        );
    tissuRef.current?.setVisible(rendu === "tissu");
    if (rendu === "tissu") tisserCarte();
    // les cercles restent sous les volumes, invisibles : ils portent toujours l'infobulle et le clic
    const cacher = (id: string, on: boolean) => {
      if (!map.getLayer(id)) return;
      const props = ["circle-opacity", "circle-stroke-opacity"] as const;
      const avant = (opacitesRef.current[id] ??= props.map((p) => map.getPaintProperty(id, p) ?? 1));
      props.forEach((p, i) => map.setPaintProperty(id, p, on ? 0 : (avant[i] as number)));
    };
    for (const id of ["baignade", "baignade-glow"]) cacher(id, rendu === "baignade");
    for (const id of ["rocch", "rocch-glow"]) cacher(id, rendu === "littoral");
    cacher("steu", rendu === "steu");
    cacher("sis", rendu === "rouille");
    reperesPlages(map, rendu === "plages");
    if (rendu === "plages" && !objetsRef.current)
      void chargerObjets().then(
        (o) => {
          objetsRef.current = o;
          syncPres();
        },
        () => {}, // réseau coupé : la carte d'ensemble reste, nouvel essai au prochain passage
      );
    cacher("medic", rendu === "medicaments");
    cacher("dechets", rendu === "dechets");
    cacher("usines", !!enVolume);
    feutreRef.current?.montrer(enVolume === "poids" ? masqueRef.current : null, peses.creux);
    if (map.getLayer("usines")) syncUsines(map, st.usines, peses.sites, d.rejets_eau ?? null, !!enVolume);
    cacher("mines-points", rendu === "mines");
    creuserMines(map, rendu === "mines");
    cacher("algues", rendu === "algues");
    cacher("radio", rendu === "radio");
    // sur une image (satellite, cartes anciennes), le bloc s'efface toujours de près : on a choisi ce fond pour le voir
    const site = f.fond === "papier" || f.fond === "sombre";
    creuxRef.current?.setRendu(genre === "nappes" && site && !f.hab.relief3d ? 1 : 0, true);
    if (nappe && genre === "nappes") chargerCreux(nappe);
    if (map.getLayer("puits")) map.setLayoutProperty("puits", "visibility", genre === "puits" ? "visible" : "none");
    if (nappe && genre === "puits") chargerPuits(nappe);
    if (beforeRef.current) syncMasses(map, genre === "masses" ? st.masses : null, nappe, beforeRef.current, nappe ? RIVER[nappe].unit : "");
  }
  /** Tisse l'étoffe des pesticides quand ses deux mesures et le quadrillage des communes sont là. */
  function tisserCarte() {
    const { terrData: d } = stateRef.current;
    const t = tisseRef.current;
    if (!d.eau || !d.pesticides || !tissuRef.current || (t.eau === d.eau && t.pest === d.pesticides && tissuRef.current.prete)) return;
    const b = bivariate("x-pest", d);
    if (!b) return;
    t.ids ??= lireQuadrillage();
    [t.eau, t.pest] = [d.eau, d.pesticides];
    void t.ids.then(
      (ids) => {
        if (t.eau !== d.eau || t.pest !== d.pesticides) return;
        tissuRef.current?.setEtoffe(tisser(ids, TRAME.large, TRAME.haut, b.x, new Map([...b.y].map(([c, v]) => [c, v / b.yLimit]))));
      },
      () => {
        t.ids = null; // réseau coupé : nouvel essai au prochain passage
        t.eau = t.pest = null;
      },
    );
  }
  const puitsLusRef = useRef<{ cle: NappeKey | null; lus: Map<NappeKey, Promise<PuitsLoin | null>> }>({ cle: null, lus: new Map() });
  function chargerPuits(k: NappeKey) {
    const c = puitsLusRef.current;
    if (c.cle === k) return;
    c.cle = k;
    const p = c.lus.get(k) ?? fetch(`/data/rendus/${renduNappe(k, "puits")}.json`).then((r) => (r.ok ? (r.json() as Promise<PuitsLoin>) : null)).catch(() => null);
    c.lus.set(k, p);
    void p.then((d) => {
      if (!d) {
        c.lus.delete(k);
        if (c.cle === k) c.cle = null;
      } else if (c.cle === k) (mapRef.current?.getSource("puits") as GeoJSONSource | undefined)?.setData(puitsGeoJSON(d));
    });
  }
  const creuxLusRef = useRef<{ cle: NappeKey | null; lus: Map<NappeKey, Promise<Champ | null>> }>({ cle: null, lus: new Map() });
  function chargerCreux(k: NappeKey) {
    const c = creuxLusRef.current;
    if (c.cle === k) return;
    c.cle = k;
    const p = c.lus.get(k) ?? champCreux(k);
    c.lus.set(k, p);
    void p.then((champ) => {
      if (!champ) {
        // réseau coupé : nouvel essai au prochain passage
        c.lus.delete(k);
        c.cle = null;
        return;
      }
      if (c.cle !== k) return;
      const teintes = NAPPES_CREUX[encrePapier() ? "papier" : "sombre"].map(hexRgb);
      const s = NAPPES_CREUX.seuils[k];
      // sous le premier niveau, aucun point de mesure assez proche : le gris du rendu
      creuxRef.current?.setChamp(champ, { niveaux: [-0.5, ...s.map((v) => v / s[0])], couleurs: [hexRgb(encrePapier() ? "#D5D1C8" : "#1B1F2B"), ...teintes], creux: true });
    });
  }
  const rivCouleurRef = useRef<maplibregl.ExpressionSpecification | null>(null);
  function syncMode() {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const sc = stateRef.current.scale;
    // les gouttes remplacent les points et le champ, comme un aplat
    const gouttes = sc === "gouttes" && stateRef.current.mode === "eau";
    gouttesRef.current?.setVisible(gouttes);
    map.getContainer().toggleAttribute("data-gouttes", gouttes);
    map.setLayoutProperty("gouttes-noms", "visibility", gouttes ? "visible" : "none");
    // villages, bourgs et villes du fond : leur nom passerait à moitié sous la goutte de la commune
    for (const [id, [min, max]] of bourgsRef.current) map.setLayerZoomRange(id, min, gouttes ? Math.min(max, ZOOM_NOMS) : max);
    // en vue par territoire, les aplats remplacent les points et le champ d'air
    // champ continu : sur la carte graphique, sinon (WebGL2 sans textures flottantes) retour aux points
    const champ = sc === "champ" && !fieldFailedRef.current;
    // nappes creusées : une image calculée d'avance, relayée par les points de mesure en zoomant
    const creux = sc === "creux";
    // puits et nappes nommées : rien d'autre que leur rendu et ses volumes
    const neuf = sc === "puits" || sc === "masses";
    const m = sc === "points" || sc === "champ" || creux || neuf ? stateRef.current.mode : ("territoires" as const);
    for (const id of ["dep", "reg"] as const) {
      for (const l of ["fill", "line", "relief"]) {
        const on = sc === id && (l === "relief" ? stateRef.current.relief : true);
        map.setLayoutProperty(`terr-${id}-${l}`, "visibility", on ? "visible" : "none");
      }
      // en relief, l'aplat devient transparent mais garde le survol et l'infobulle
      map.setPaintProperty(`terr-${id}-fill`, "fill-opacity", stateRef.current.relief ? 0 : encrePapier() ? 0.92 : TERR_FILL_OPACITY);
    }
    for (const id of ["dep", "reg"] as const) {
      if (sc !== id || terrLoadedRef.current.has(id)) continue;
      terrLoadedRef.current.add(id);
      (map.getSource(`terr-${id}`) as GeoJSONSource | undefined)?.setData(`/data/geo/${id === "dep" ? "departements" : "regions"}.geojson`);
      const done = (e: maplibregl.MapSourceDataEvent) => {
        if (e.sourceId !== `terr-${id}` || !map.isSourceLoaded(`terr-${id}`)) return;
        map.off("sourcedata", done);
        syncTerr();
      };
      map.on("sourcedata", done);
    }
    const hexOn = sc === "hex" || sc === "bassins";
    const hexRelief = hexOn && stateRef.current.relief;
    // en relief, l'aplat reste là mais transparent : il porte toujours le survol et l'infobulle
    map.setLayoutProperty("hex-fill", "visibility", hexOn ? "visible" : "none");
    map.setPaintProperty("hex-fill", "fill-opacity", hexRelief ? 0 : HEX_FILL_OPACITY);
    map.setLayoutProperty("hex-line", "visibility", hexOn && !hexRelief ? "visible" : "none");
    map.setLayoutProperty("hex-relief", "visibility", hexRelief ? "visible" : "none");
    // les volumes passent au-dessus du voile de la France détachée et de son liseré : une colonne
    // qui déborde du contour à l'écran ne doit pas être voilée ni barrée par le trait de côte
    if (stateRef.current.relief) for (const id of ["terr-dep-relief", "terr-reg-relief", "hex-relief"]) if (map.getLayer(id)) map.moveLayer(id);
    for (const l of ["parc-fill", "parc-line"]) map.setLayoutProperty(l, "visibility", stateRef.current.showParcs ? "visible" : "none");
    if (stateRef.current.showParcs && !parcsLoadedRef.current) {
      parcsLoadedRef.current = true;
      (map.getSource("parcs") as GeoJSONSource | undefined)?.setData("/data/geo/parcs.geojson");
    }
    for (const l of ["com-fill", "com-line", "com-fill-fr", "com-line-fr"]) map.setLayoutProperty(l, "visibility", sc === "communes" ? "visible" : "none");
    if ((sc === "communes" || m === "territoire") && !communesLoadedRef.current) {
      communesLoadedRef.current = true;
      // premières tuiles : on le dit plutôt que de laisser une carte vide
      const hint = comHintRef.current;
      if (hint) hint.style.opacity = "1";
      const done = (e: maplibregl.MapSourceDataEvent) => {
        if (e.sourceId !== "communes-fr" || !map.isSourceLoaded("communes-fr")) return;
        map.off("sourcedata", done);
        if (hint) hint.style.opacity = "0";
      };
      map.on("sourcedata", done);
    }
    if (sc !== "communes" && m !== "territoire" && comHintRef.current) comHintRef.current.style.opacity = "0";
    for (const l of ["rub-glow", "rub-line", "rub-flow"]) map.setLayoutProperty(l, "visibility", sc === "rubans" ? "visible" : "none");
    // couches superposées : dessinées quel que soit le découpage de la vue principale, en rendu allégé
    const ov = stateRef.current.calques.filter((c) => c !== stateRef.current.mode);
    const on = (x: Mode) => m === x || ov.includes(x);
    const aplats = on("territoire");
    const satOn = m === "air" && stateRef.current.showSat && !!stateRef.current.sat;
    const indiceOn = atmoOn(stateRef.current);
    const moulinOn = moulinsOn(stateRef.current);
    atmoRef.current?.setVisible(indiceOn);
    const bacheOn = nh3On(stateRef.current);
    bacheRef.current?.setPlat(stateRef.current.aPlat);
    bacheRef.current?.setVisible(bacheOn);
    const lichensOn = azoteOn(stateRef.current);
    lichenRef.current?.setPlat(stateRef.current.aPlat);
    lichenRef.current?.setVisible(lichensOn);
    moulinsRef.current?.setVisible(moulinOn);
    const lesFeux = feuxOn(stateRef.current);
    const volumeFeux = lesFeux && !stateRef.current.feuxPlat;
    fumeeRef.current?.setVisible(lesFeux);
    allumettesRef.current?.setVisible(volumeFeux);
    for (const id of COUCHES_FEUX) map.setLayoutProperty(id, "visibility", lesFeux && (id !== "feux-disques" || !volumeFeux) ? "visible" : "none");
    const villesSur = indiceOn ? "atmo-jetons" : bacheOn ? "ammoniac-bache" : lichensOn ? "azote-lichens" : lesFeux ? "feux-mesures" : null;
    if (villesSur && !villesRef.current) villesRef.current = monterVilles(map, villesSur);
    else if (!villesSur && villesRef.current) {
      villesRef.current();
      villesRef.current = null;
    }
    // l'air couvre tout : plus transparent quand il partage la carte avec des aplats
    const airOp = m === "air" ? (aplats ? 0.6 : 0.85) : ov.includes("air") ? (aplats ? 0.45 : 0.6) : 0;
    airOpRef.current = satOn || indiceOn || bacheOn || lichensOn || moulinOn || lesFeux || stateRef.current.forme ? 0 : airOp;
    satOnRef.current = satOn;
    syncAirRendu();
    map.setPaintProperty("no2sat", "raster-opacity", satOn && fondRef.current.hab.relief3d ? 0.9 : 0.0);
    if (satOn && satDoneRef.current !== stateRef.current.sat) {
      const d = stateRef.current.sat!;
      satDoneRef.current = d;
      satRef.current?.setChamp(champSatellite(d.values, d.lons, d.lats), { niveaux: SAT_NIVEAUX, couleurs: couleursSat().map(hexRgb) });
      (map.getSource("no2sat") as ImageSource | undefined)?.updateImage({
        url: renderSat(d),
        coordinates: [
          [d.lons[0], d.lats[0]],
          [d.lons[d.lons.length - 1], d.lats[0]],
          [d.lons[d.lons.length - 1], d.lats[d.lats.length - 1]],
          [d.lons[0], d.lats[d.lats.length - 1]],
        ],
      });
    }
    map.setLayoutProperty("stations", "visibility", m === "air" && !stateRef.current.showSat && !indiceOn && !bacheOn && !lichensOn && !moulinOn && !lesFeux ? "visible" : "none");
    // en couche : les points et leur cœur lumineux, sans la nappe de chaleur qui masquerait le reste
    for (const id of ["eau-dots", "eau-core"]) map.setLayoutProperty(id, "visibility", on("eau") ? "visible" : "none");
    for (const id of ["eau-glow", "eau-heat"]) map.setLayoutProperty(id, "visibility", m === "eau" ? "visible" : "none");
    // hors métropole, aucun tracé de cours d'eau : les stations prennent la place des rubans
    const rivPoints = on("rivieres") || (sc === "rubans" && horsSocleRef.current);
    for (const id of ["riv-dots", "riv-core"]) map.setLayoutProperty(id, "visibility", rivPoints ? "visible" : "none");
    for (const id of ["riv-glow", "riv-heat"]) map.setLayoutProperty(id, "visibility", m === "rivieres" ? "visible" : "none");
    for (const id of ["industrie", "industrie-glow"])
      map.setLayoutProperty(id, "visibility", on("industrie") ? "visible" : "none");
    // En champ : la nappe de couleur remplace la chaleur et les points ; les dépassements gardent leur
    // cœur lumineux, et les points reviennent en zoomant (ils portent les infobulles et le clic).
    const fieldMode = champ && (m === "eau" || m === "rivieres");
    fieldRef.current?.setVisible(fieldMode);
    if (fieldMode) {
      for (const id of ["eau-heat", "riv-heat"]) map.setLayoutProperty(id, "visibility", "none");
      syncField();
    }
    // les perles du rendu disent déjà les dépassements
    if (creux && m === "rivieres") for (const id of ["riv-heat", "riv-glow", "riv-core"]) map.setLayoutProperty(id, "visibility", "none");
    if (neuf && m === "rivieres") for (const id of ["riv-heat", "riv-glow", "riv-core", "riv-dots"]) map.setLayoutProperty(id, "visibility", "none");
    // nappes creusées : les perles en volume les remplacent, eux ne gardent que l'infobulle
    const dotFade = (near: number): maplibregl.ExpressionSpecification | number =>
      creux ? 0 : fieldMode ? ["interpolate", ["linear"], ["zoom"], 8.2, 0, 10, near] : ["case", ["<=", ["get", "ratio"], 0], near === 0.95 ? 0.55 : 0.6, 0.95];
    // en couche, chaque point porte un liseré à la couleur de sa vue : on sait d'où il vient
    const lisere = (id: "eau-dots" | "riv-dots", rgb: string | null, def: [string, maplibregl.ExpressionSpecification | number]) => {
      map.setPaintProperty(id, "circle-stroke-color", rgb ?? def[0]);
      map.setPaintProperty(id, "circle-stroke-width", rgb ? ["interpolate", ["linear"], ["zoom"], 4, 0.9, 10, 1.6] : def[1]);
    };
    lisere("eau-dots", ov.includes("eau") ? "rgba(251,113,133,0.9)" : null, ["rgba(0,0,0,0.5)", ["interpolate", ["linear"], ["zoom"], 6, 0, 10, 1]]);
    const napOv = RIVER[stateRef.current.rivKey].milieu === "nap";
    lisere("riv-dots", ov.includes("rivieres") ? (napOv ? "rgba(129,140,248,0.95)" : "rgba(56,189,248,0.95)") : null, ["rgba(186,230,253,0.55)", ["interpolate", ["linear"], ["zoom"], 5, 0, 8, 1]]);
    // nappes creusées : de près, chaque point garde la teinte des paliers, trait sombre pour les plus pâles
    rivCouleurRef.current ??= map.getPaintProperty("riv-dots", "circle-color") as maplibregl.ExpressionSpecification;
    if (creux && m === "rivieres") {
      const k = stateRef.current.rivKey as NappeKey;
      const teintes = NAPPES_CREUX[encrePapier() ? "papier" : "sombre"];
      const paliers = NAPPES_CREUX.seuils[k].flatMap((v, i) => [v / RIVER[k].ref, teintes[i + 1]]);
      map.setPaintProperty("riv-dots", "circle-color", ["step", ["get", "ratio"], teintes[0], ...paliers] as unknown as maplibregl.ExpressionSpecification);
      map.setPaintProperty("riv-dots", "circle-radius", ["interpolate", ["linear"], ["zoom"], 4, 1.6, 8, 6, 12, 10]);
      map.setPaintProperty("riv-dots", "circle-stroke-color", encrePapier() ? "rgba(42,18,32,0.7)" : "rgba(255,255,255,0.45)");
    } else {
      map.setPaintProperty("riv-dots", "circle-color", rivCouleurRef.current);
      map.setPaintProperty("riv-dots", "circle-radius", ["interpolate", ["linear"], ["zoom"], 4, 1.6, 8, 4.5, 12, 8]);
    }
    // le fondu au zoom ne vaut que pour la vue en champ, pas pour une couche posée dessus
    for (const [id, vue] of [["eau-dots", "eau"], ["riv-dots", "rivieres"]] as const) {
      const fade = (fieldMode || creux) && m === vue;
      const dot = fade ? dotFade(0.95) : (["case", ["<=", ["get", "ratio"], 0], 0.55, 0.95] as maplibregl.ExpressionSpecification);
      map.setPaintProperty(id, "circle-opacity", dot);
      map.setPaintProperty(id, "circle-stroke-opacity", fade ? (creux ? 0 : ["interpolate", ["linear"], ["zoom"], 8.2, 0, 10, 1]) : 1);
    }
    // Rivières qui s'écoulent : le tracé WebGL remplace les rubans, gardés invisibles pour les infobulles
    const flowOn = sc === "rubans";
    // algues vertes : de près, les rivières bretonnes et leurs nitrates prennent la suite du rendu
    const versLesAlgues = renduVoulu(stateRef.current, fondRef.current) === "algues";
    flowRef.current?.setVisible(flowOn || versLesAlgues);
    if (versLesAlgues && !flowOn) {
      flowRef.current?.setTrace([[7.4, 0], [8.4, 1]]);
      syncFlow();
    }
    if (flowOn) {
      // de loin, les faisceaux de fils portent la couleur : le flux n'y pose que ses reflets
      flowRef.current?.setTrace(renduVoulu(stateRef.current, fondRef.current) ? [[7.4, 0], [8.4, 1]] : null);
      for (const l of ["rub-glow", "rub-flow"]) map.setLayoutProperty(l, "visibility", "none");
      map.setPaintProperty("rub-line", "line-opacity", 0);
      syncFlow();
    }
    // avec le réseau détaillé, c'est lui qui répond au survol (les rubans gardent les grands fleuves)
    const hitOn = flowOn && !!stateRef.current.reseau;
    map.setLayoutProperty("reseau-hit", "visibility", hitOn ? "visible" : "none");
    map.setLayoutProperty("reseau-couloir", "visibility", hitOn ? "visible" : "none");
    map.setLayoutProperty("cours-sel", "visibility", hitOn && stateRef.current.coursSel ? "visible" : "none");
    if (hitOn) map.setLayoutProperty("rub-line", "visibility", "none");
    map.setLayoutProperty("sols", "visibility", on("industrie") && stateRef.current.showSols ? "visible" : "none");
    for (const id of ["datacenters", "datacenters-glow"])
      map.setLayoutProperty(id, "visibility", on("industrie") && stateRef.current.showDc ? "visible" : "none");
    for (const id of ["seveso", "seveso-halo"])
      map.setLayoutProperty(id, "visibility", on("industrie") && stateRef.current.showSeveso ? "visible" : "none");
    for (const id of [...ACCIDENTS, "accidents-noms"])
      map.setLayoutProperty(id, "visibility", on("industrie") && stateRef.current.showAccidents ? "visible" : "none");
    map.setLayoutProperty("plastique", "visibility", on("industrie") && stateRef.current.showPlast ? "visible" : "none");
    map.setLayoutProperty("plast-acc", "visibility", on("industrie") && stateRef.current.showPlastAcc ? "visible" : "none");
    // les billes portent la carte à tous les zooms ; les sites reviennent de près, à leur pied
    const enBilles = renduVoulu(stateRef.current, fondRef.current) === "billes";
    map.setLayoutProperty("billes", "visibility", enBilles ? "visible" : "none");
    for (const l of ["industrie", "industrie-glow", "sols", "datacenters", "datacenters-glow", "seveso", "seveso-halo", "accidents", "plastique", "plast-acc"])
      if (map.getLayer(l)) map.setLayerZoomRange(l, enBilles ? ZOOM_RENDU - 0.4 : 0, 24);
    // les accidents et les rejets, eux, laissent toute la place aux tas de billes, à tous les zooms
    if (enBilles) for (const l of ["industrie", "industrie-glow", ...ACCIDENTS, "accidents-noms"]) map.setLayoutProperty(l, "visibility", "none");
    rangerSites(map, enBilles);
    if (enBilles) chargerBilles();
    if (stateRef.current.usines) for (const l of AUTRES_SITES) if (map.getLayer(l)) map.setLayoutProperty(l, "visibility", "none");
    // buvard, briques : seuls au monde ; à plat, les points de leurs seuls sites
    const { formeSites: fs, aPlat: plat } = stateRef.current;
    if (on("industrie") && fs) {
      for (const l of AUTRES_SITES) if (map.getLayer(l)) map.setLayoutProperty(l, "visibility", "none");
      if (plat || fondRef.current.hab.relief3d) for (const l of fs === "buvard" ? ["sols"] : ["plastique", "plast-acc"]) map.setLayoutProperty(l, "visibility", "visible");
    }
    const enDechets = on("industrie") && stateRef.current.dechets;
    map.setLayoutProperty("dechets", "visibility", enDechets ? "visible" : "none");
    if (enDechets) {
      for (const l of AUTRES_SITES) if (map.getLayer(l)) map.setLayoutProperty(l, "visibility", "none");
      syncDechets(map, stateRef.current.terrData.dechets);
    }
  }

  function syncPlastique() {
    const map = mapRef.current;
    const { plastique: d, plastCats: cats } = stateRef.current;
    if (!map || !readyRef.current || !d || !d.rows) return;
    (map.getSource("plastique") as GeoJSONSource | undefined)?.setData(plastiqueGeoJSON(d, cats));
    if (d.accidents?.rows) (map.getSource("plast-acc") as GeoJSONSource | undefined)?.setData(plastAccidentsGeoJSON(d.accidents));
  }

  function syncSeveso() {
    const map = mapRef.current;
    const { seveso: d } = stateRef.current;
    if (!map || !readyRef.current || !d || !d.rows) return;
    (map.getSource("seveso") as GeoJSONSource | undefined)?.setData(sevesoGeoJSON(d));
  }

  function syncAccidents() {
    const map = mapRef.current;
    const { accidents: d } = stateRef.current;
    if (!map || !readyRef.current || !d || !d.rows) return;
    (map.getSource("accidents") as GeoJSONSource | undefined)?.setData(accidentsGeoJSON(d));
  }

  function syncDc() {
    const map = mapRef.current;
    const { dc: d } = stateRef.current;
    if (!map || !readyRef.current || !d) return;
    (map.getSource("datacenters") as GeoJSONSource | undefined)?.setData({
      type: "FeatureCollection",
      features: d.rows.map((r) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [r[2] as number, r[3] as number] },
        properties: { nom: r[0], operateur: r[1] },
      })),
    });
  }

  function syncAtmo() {
    const { atmo: d } = stateRef.current;
    if (d) atmoRef.current?.setMailles(d.mailles, d.pas, teintesAtmo());
    if (stateRef.current.nh3) bacheRef.current?.setBache(stateRef.current.nh3);
    if (stateRef.current.azote) lichenRef.current?.setLichens(stateRef.current.azote);
  }

  function syncMoulins() {
    const { moulins: d } = stateRef.current;
    if (d) moulinsRef.current?.setLieux(d.lieux, teintesMoulins(), d.aPlat);
  }
  function poserFeux(map: MLMap) {
    const vide = { type: "FeatureCollection" as const, features: [] };
    const clair = encrePapier();
    for (const id of ["feux-contours", "feux-points", "feux-stations"]) map.addSource(id, { type: "geojson", data: vide });
    const cache = { visibility: "none" } as const;
    map.addLayer({ id: "feux-contour", type: "fill", source: "feux-contours", layout: cache, paint: { "fill-color": clair ? "#1c1714" : "#2a1610", "fill-opacity": ["interpolate", ["linear"], ["zoom"], 9, 0.9, 13, 0.55] } });
    map.addLayer({ id: "feux-trait", type: "line", source: "feux-contours", layout: cache, paint: { "line-color": clair ? "#1c1714" : "#d9622b", "line-width": clair ? 0.8 : 1, "line-opacity": 0.8 } });
    const sans = () => setTimeout(() => onFeuxFailRef.current?.(), 0);
    fumeeRef.current = new FumeeLayer("feux-fumee", !clair, sans);
    map.addLayer(fumeeRef.current);
    map.addLayer({
      id: "feux-disques",
      type: "circle",
      source: "feux-points",
      layout: { ...cache, "circle-sort-key": ["-", 0, ["get", "ha"]] },
      paint: {
        "circle-radius": ["interpolate", ["exponential", 1.3], ["zoom"], 4, ["max", 2, ["*", 0.1, ["sqrt", ["get", "ha"]]]], 9, ["max", 5, ["*", 0.34, ["sqrt", ["get", "ha"]]]]],
        "circle-color": "#241c18",
        // de près, le vrai contour prend la place du disque
        "circle-opacity": ["interpolate", ["linear"], ["zoom"], 8, 0.82, 10, 0],
        "circle-stroke-opacity": ["interpolate", ["linear"], ["zoom"], 8, 1, 10, 0],
        "circle-stroke-color": clair ? "#fffdf8" : "rgba(255,255,255,0.8)",
        "circle-stroke-width": 1,
      },
    });
    map.addLayer({
      id: "feux-mesures",
      type: "circle",
      source: "feux-stations",
      layout: { ...cache, "circle-sort-key": ["get", "v"] },
      paint: {
        "circle-color": ["step", ["get", "v"], PALIERS_PM10[0].couleur, 20, PALIERS_PM10[1].couleur, 30, PALIERS_PM10[2].couleur, 51, PALIERS_PM10[3].couleur],
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, ["step", ["get", "v"], 1.7, 20, 2.6, 51, 4.2], 8, ["step", ["get", "v"], 4, 20, 5.5, 51, 8], 12, 9],
        "circle-stroke-color": "#241c18",
        "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 4, 0.7, 10, 1.4],
      },
    });
    allumettesRef.current = new AllumettesLayer("feux-allumettes", !clair, sans);
    map.addLayer(allumettesRef.current);

    const bulle = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: "pp-popup", offset: 10 });
    let ouverte = false;
    map.on("mousemove", (e) => {
      const st = stateRef.current;
      const f = feuxOn(st) ? st.feux! : null;
      const id = f && feuSous(map, e.point);
      const feu = id != null ? f!.data.feux.find((x) => x.id === id) : undefined;
      const mesure = f && !feu ? map.queryRenderedFeatures(e.point, { layers: ["feux-mesures"] })[0] : undefined;
      if (!feu && !mesure) {
        if (ouverte) {
          ouverte = false;
          bulle.remove();
          map.getCanvas().style.cursor = "";
        }
        return;
      }
      ouverte = true;
      map.getCanvas().style.cursor = "pointer";
      if (feu)
        bulle.setHTML(
          `<strong>${esc(feu.commune)}</strong> <span style="opacity:.7">${esc(feu.dep)}</span><br/><strong>${hectares(feu.ha)}</strong> brûlés, feu du ${jourLong(feu.date)}<div style="margin-top:5px;font-size:10.5px;opacity:.55">Cliquer : la fiche du feu</div>`,
        );
      else {
        const p = mesure!.properties as { nom: string; v: number };
        const [lon, lat] = (mesure!.geometry as GeoJSON.Point).coordinates;
        const c = f!.fumee ? fumeeEn(f!.data.grille, f!.fumee, lon, lat) : null;
        bulle.setHTML(
          `<strong>${esc(p.nom)}</strong><br/><span style="display:inline-block;width:8px;height:8px;border-radius:9999px;background:${couleurPm10(p.v)};margin-right:5px;box-shadow:0 0 0 1px #0006"></span>PM10 mesurées : <strong>${p.v} µg/m³</strong>${c == null ? "" : `<br/><span style="opacity:.7">Fumée calculée : ${c < 1 ? "moins de 1" : fmt(c, 0)} µg/m³</span>`}`,
        );
      }
      bulle.setLngLat(e.lngLat).addTo(map);
    });
  }
  const feuxLusRef = useRef<{ data: unknown; pm10: unknown }>({ data: null, pm10: null });
  function syncFeux() {
    const map = mapRef.current;
    const { feux: f, feuxPlat: plat } = stateRef.current;
    if (!map || !fumeeRef.current || !f) return;
    const lu = feuxLusRef.current;
    const source = (id: string) => map.getSource(id) as GeoJSONSource | undefined;
    if (lu.data !== f.data) {
      source("feux-contours")?.setData(contoursGeoJSON(f.data));
      source("feux-points")?.setData(pointsGeoJSON(f.data));
    }
    if (lu.pm10 !== f.pm10) source("feux-stations")?.setData(mesuresGeoJSON(f.data, f.pm10));
    feuxLusRef.current = { data: f.data, pm10: f.pm10 };
    for (const id of ["feux-contour", "feux-trait", "feux-disques"]) map.setFilter(id, ["<=", ["get", "jour"], f.jour]);
    const recent = [">", ["get", "jour"], f.jour - JOURS_ROUGE] as maplibregl.ExpressionSpecification;
    map.setPaintProperty("feux-disques", "circle-stroke-color", ["case", recent, "#ff7a2e", encrePapier() ? "#fffdf8" : "rgba(255,255,255,0.8)"]);
    map.setPaintProperty("feux-disques", "circle-stroke-width", ["case", recent, 2.6, 1]);
    fumeeRef.current.setFumee(f.data.grille, f.fumee, plat);
    allumettesRef.current?.setJour(f.data, f.jour, JOURS_ROUGE);
  }

  function syncSols() {
    const map = mapRef.current;
    const { sols: d } = stateRef.current;
    if (!map || !readyRef.current || !d) return;
    (map.getSource("sols") as GeoJSONSource | undefined)?.setData({
      type: "FeatureCollection",
      features: d.rows.map((r) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [r[4] as number, r[5] as number] },
        properties: { code: r[0], nom: r[1], commune: r[2], statut: r[3], polluants: JSON.stringify(r[6]), precis: (r[d.columns.indexOf("precis")] as number | undefined) ?? 1 },
      })),
    });
  }

  function syncRiv() {
    const map = mapRef.current;
    const { riv: d, rivKey: k } = stateRef.current;
    if (!map || !readyRef.current || !d) return;
    (map.getSource("rivieres") as GeoJSONSource | undefined)?.setData(rivGeoJSON(d, k));
  }

  const billesRef = useRef<Parameters<typeof billesGeoJSON>[0] | "attente" | null>(null);
  function chargerBilles() {
    const map = mapRef.current;
    const { accidents: d } = stateRef.current;
    if (!map || !d || !d.rows) return;
    const b = billesRef.current;
    if (b && b !== "attente") {
      (map.getSource("billes") as GeoJSONSource | undefined)?.setData(billesGeoJSON(b, accidentsGeoJSON(d)));
      return;
    }
    if (b) return;
    billesRef.current = "attente";
    void fetch("/data/rendus/billes.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        billesRef.current = j;
        if (j && readyRef.current) chargerBilles();
      })
      .catch(() => {
        billesRef.current = null;
      });
  }
  function syncIndus() {
    const map = mapRef.current;
    const { indus: d, indusKey: k } = stateRef.current;
    if (!map || !readyRef.current || !d) return;
    (map.getSource("industrie") as GeoJSONSource | undefined)?.setData(indusGeoJSON(d, k));
  }

  function syncAirValues() {
    const map = mapRef.current;
    const { airGrid: g, airKey: k, timeIdx: t, mode: m } = stateRef.current;
    if (!map || !readyRef.current) return;
    const src = map.getSource("air-values") as GeoJSONSource | undefined;
    if (!src) return;
    const pays = fondRef.current.hab.france !== false ? masqueRef.current?.doux : null;
    const features: GeoJSON.Feature[] = [];
    if (g && m === "air" && stateRef.current.scale === "points" && !stateRef.current.showSat && !airRemplace(stateRef.current) && (stateRef.current.forme ?? "brume") === "brume") {
      // pas régulier en degrés, choisi pour garder environ 90 px entre deux valeurs
      const pxPerDeg = (512 * 2 ** map.getZoom()) / 360;
      const step = [4, 2, 1, 0.5, 0.25, 0.125, 0.0625].find((s) => s * pxPerDeg <= 110) ?? 0.0625;
      const b = map.getBounds();
      const w = Math.max(b.getWest(), g.lons[0]);
      const e = Math.min(b.getEast(), g.lons[g.lons.length - 1]);
      const so = Math.max(b.getSouth(), g.lats[0]);
      const n = Math.min(b.getNorth(), g.lats[g.lats.length - 1]);
      for (let lat = Math.ceil(so / step) * step + step / 2; lat < n; lat += step) {
        // lignes décalées en quinconce : la trame se lit moins comme une grille
        const off = Math.round(lat / step) % 2 ? step / 2 : 0;
        const yMerc = 0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI);
        for (let lon = Math.ceil(w / step) * step + off; lon < e; lon += step) {
          // seulement dans le pays : au large, les chiffres faisaient du bruit autour de la carte
          if (pays && pays((lon + 180) / 360, yMerc) < 0.62) continue;
          const v = sampleGridSmooth(g, k, t, lat, lon);
          if (v == null) continue;
          features.push({
            type: "Feature",
            geometry: { type: "Point", coordinates: [lon, lat] },
            properties: { v: String(Math.round(v)) },
          });
        }
      }
    }
    src.setData({ type: "FeatureCollection", features });
  }

  const airVuRef = useRef({ cle: "", t: -1 });
  function syncAir() {
    const map = mapRef.current;
    const { airGrid: g, airKey: k, timeIdx: t } = stateRef.current;
    // le champ d'air n'est calculé que s'il est affiché (il coûtait une seconde de calcul aux autres vues)
    if (!map || !readyRef.current || !g || !vueOn(stateRef.current, "air")) return;
    const { forme } = stateRef.current;
    if (forme === "fleurs") return;
    if (forme === "vitrail") {
      vitrailRef.current?.setHeure({ grille: g, t });
      return;
    }
    if (!fondRef.current.hab.relief3d) {
      const vals = g.values[k]?.[t];
      const cle = `${forme ?? ""}|${k}|${g.generatedAt}|${AIR_COLORS.join()}`;
      const vu = airVuRef.current;
      if (!vals || (vu.cle === cle && vu.t === t)) return;
      // une heure de plus : fondu calé sur le pas de la lecture ; un saut dans la frise : transition brève
      const calme = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const duree = calme || vu.cle !== cle ? 0 : 300;
      const champ = champDepuisGrille(vals, g.lons, g.lats, 512);
      if (forme === "brume") brumeRef.current?.setChamp(champ, duree, t);
      else airRef.current?.setChamp(champ, stratesAir(k), duree);
      airVuRef.current = { cle, t };
      return;
    }
    const id = `${g.generatedAt}-${k}`;
    if (framesRef.current?.key !== id) {
      const canvas = document.createElement("canvas");
      const px = Math.min(20, 1240 / (g.lons.length - 1)); // grille fine : pas d'image géante
      canvas.width = Math.round((g.lons.length - 1) * px);
      canvas.height = Math.round((g.lats.length - 1) * px * 1.4); // compense l'étirement en latitude
      framesRef.current = { key: id, frames: new Array(g.times.length) };
      (framesRef.current as { canvas?: HTMLCanvasElement }).canvas = canvas;
    }
    const cache = framesRef.current as { key: string; frames: string[]; canvas: HTMLCanvasElement };
    if (!cache.frames[t]) cache.frames[t] = renderFrame(g, k, t, cache.canvas);
    const src = map.getSource("air") as ImageSource | undefined;
    src?.updateImage({
      url: cache.frames[t],
      coordinates: [
        [g.lons[0], g.lats[g.lats.length - 1]],
        [g.lons[g.lons.length - 1], g.lats[g.lats.length - 1]],
        [g.lons[g.lons.length - 1], g.lats[0]],
        [g.lons[0], g.lats[0]],
      ],
    });
    // pré-calcul de l'heure suivante pour une animation fluide
    const next = (t + 1) % g.times.length;
    if (!cache.frames[next]) {
      const cb = () => {
        if (!cache.frames[next]) cache.frames[next] = renderFrame(g, k, next, cache.canvas);
      };
      if ("requestIdleCallback" in window) requestIdleCallback(cb);
      else setTimeout(cb, 0);
    }
  }

  function syncEau() {
    const map = mapRef.current;
    const { eau: e, waterKey: k } = stateRef.current;
    if (!map || !readyRef.current || !e) return;
    (map.getSource("eau") as GeoJSONSource | undefined)?.setData(toGeoJSON(e, k));
  }

  function syncStations() {
    const map = mapRef.current;
    const { stations: st, airKey: k, forme } = stateRef.current;
    if (!map || !readyRef.current) return;
    (map.getSource("stations") as GeoJSONSource | undefined)?.setData(stationsGeoJSON(st, k, forme));
  }

  // Communes : une couleur par classe de valeur, les communes sans analyse restent presque transparentes
  function syncCommunes() {
    const map = mapRef.current;
    const { eau: e, waterKey: k, scale: sc } = stateRef.current;
    if (!map || !readyRef.current || !e || sc !== "communes") return;
    const c = e.columns;
    const iMax = c.indexOf(`${k}_max`);
    const iN = c.indexOf(`${k}_n`);
    const limit = EAU[k as EauKey].limit;
    const bounds = [0, 0.1, 0.25, 0.5, 0.75, 1, 1.5, 2.5];
    const classes: string[][] = bounds.map(() => []);
    for (const r of e.rows) {
      if (!r[iN]) continue;
      const ratio = ((r[iMax] as number) ?? 0) / limit;
      let j = 0;
      while (j < bounds.length - 1 && ratio > bounds[j]) j++;
      classes[j].push(r[0] as string);
    }
    const couleurs = bounds.map((_, j) => mix(waterRamp(), j === 0 ? 0 : (bounds[j - 1] + bounds[j]) / 2));
    for (const [couche, cle] of [["com-fill-fr", "id"], ["com-fill", "code_insee"]] as const)
      map.setPaintProperty(couche, "fill-color", couleurCommune(classes, couleurs, "rgba(255,255,255,0.03)", cle));
  }

  function syncRubans() {
    const map = mapRef.current;
    const { rubans: d, rivKey: k } = stateRef.current;
    if (!map || !readyRef.current || !d) return;
    (map.getSource("rubans") as GeoJSONSource | undefined)?.setData({
      type: "FeatureCollection",
      features: d.troncons.map(([f, ligne, no3, gly, ampa]) => ({
        type: "Feature",
        geometry: { type: "LineString", coordinates: ligne },
        properties: { nom: d.fleuves[f].nom, sens: d.fleuves[f].sens, no3: no3 ?? -1, gly: gly ?? -1, ampa: ampa ?? -1 },
      })),
    });
    const color: maplibregl.ExpressionSpecification = [
      "case",
      ["<", ["get", k], 0],
      "rgba(148,163,184,0.35)",
      ["interpolate", ["linear"], ["get", k], ...encreRiviere().flatMap(([t, c]) => [t, `rgb(${c.join(",")})`])],
    ];
    map.setPaintProperty("rub-line", "line-color", color);
    map.setPaintProperty("rub-glow", "line-color", color);
    map.setPaintProperty("rub-glow", "line-opacity", ["case", ["<", ["get", k], 0], 0, 0.45]);
  }

  // Champ continu : chaque commune (robinet) ou point de nappe, rapporté à sa limite
  const fieldDoneRef = useRef<unknown[]>([]);
  function syncField() {
    const map = mapRef.current;
    const f = fieldRef.current;
    const st = stateRef.current;
    if (!map || !readyRef.current || !f || st.scale !== "champ") return;
    const nap = st.mode === "rivieres" && RIVER[st.rivKey].milieu === "nap";
    const d = st.mode === "eau" ? st.eau : nap ? st.riv : null;
    const key = st.mode === "eau" ? st.waterKey : st.rivKey;
    if (!d) return;
    const deps = [d, key, st.mode];
    if (deps.every((x, i) => x === fieldDoneRef.current[i])) return;
    fieldDoneRef.current = deps;
    const c = d.columns;
    const iMax = c.indexOf(`${key}_max`);
    const iN = c.indexOf(`${key}_n`);
    const ref = st.mode === "eau" ? EAU[key as EauKey].limit : RIVER[key as RiverKey].ref;
    const pts: [number, number, number][] = [];
    for (const r of d.rows) if (r[iN]) pts.push([r[2] as number, r[3] as number, ((r[iMax] as number) ?? 0) / ref]);
    f.setData(pts, fieldScale(), nap ? 9 : 5);
  }

  // Eau du robinet en gouttes : les trois polluants ensemble, ou un seul
  function syncGouttes() {
    const { robinet: d, scale: sc, ensemble: tous, waterKey: k } = stateRef.current;
    if (!readyRef.current || !d || sc !== "gouttes") return;
    const gouttes = disposer(d.rows, tous ? TROIS : [k]);
    gouttesRef.current?.setGouttes(gouttes);
    (mapRef.current?.getSource("gouttes-noms") as GeoJSONSource | undefined)?.setData({
      type: "FeatureCollection",
      features: gouttes
        .filter((g) => g.rPres > 0)
        .map((g) => ({
          type: "Feature",
          geometry: { type: "Point", coordinates: [d.rows[g.ligne][2] as number, d.rows[g.ligne][3] as number] },
          properties: { nom: d.rows[g.ligne][1], ratio: g.ratio, r: (g.rPres * 512 * 2 ** ZOOM_PLEIN) / 11.5 },
        })),
    });
  }

  // Rivières : le réseau détaillé s'il est publié, sinon les grands cours d'eau
  const flowDoneRef = useRef<unknown[]>([]);
  function syncFlow() {
    const f = flowRef.current;
    const st = stateRef.current;
    if (!f || !readyRef.current) return;
    if (st.scale !== "rubans" && renduVoulu(st, fondRef.current) === "algues") {
      const deps = ["algues", st.reseau];
      if (!st.reseau || deps.every((x, i) => x === flowDoneRef.current[i])) return;
      flowDoneRef.current = deps;
      const [o, s, e, n] = BRETAGNE;
      // la Loire-Atlantique, au sud de la Vilaine, n'est pas couverte
      const bretonne = ({ coords: [[x, y]] }: FlowPath) => x > o && x < e && y > s && y < n && (y > 47.5 || x < -2.45);
      f.setPaths(reseauPaths(st.reseau, "no3", encreRiviere()).filter(bretonne), "algues");
      f.setLod(true);
      return;
    }
    if (st.scale !== "rubans") return;
    const deps = [st.reseau, st.rubans, st.rivKey, st.coursSel?.id, st.coursSel?.bassin];
    if (deps.every((x, i) => x === flowDoneRef.current[i])) return;
    flowDoneRef.current = deps;
    const sel = st.reseau && st.coursSel ? coursSelection(st.reseau, st.coursSel.id, st.coursSel.bassin) : null;
    const paths: FlowPath[] = st.reseau ? reseauPaths(st.reseau, st.rivKey, encreRiviere(), sel) : st.rubans ? rubansPaths(st.rubans, st.rivKey, encreRiviere()) : [];
    selRef.current = sel;
    syncCours(sel);
    const couleurs = encreRiviere().flatMap(([t, c]) => [t, `rgb(${c.join(",")})`]);
    mapRef.current?.setPaintProperty("reseau-couloir", "line-color", ["case", ["<", ["coalesce", ["get", st.rivKey], -1], 0], "rgba(148,163,184,0.35)", ["interpolate", ["linear"], ["get", st.rivKey], ...couleurs]] as unknown as maplibregl.ExpressionSpecification);
    // même réseau, autre polluant : seules les couleurs repartent vers la carte graphique
    f.setPaths(paths, st.reseau ?? st.rubans);
    // niveau de détail pour le réseau dense seulement (les rubans ne gardent que les grands fleuves)
    f.setLod(!!st.reseau);
  }

  function syncHex() {
    const map = mapRef.current;
    const st = stateRef.current;
    if (!map || !readyRef.current) return;
    const src = map.getSource("hex") as GeoJSONSource | undefined;
    if (!src) return;
    src.setData(st.scale === "hex" || st.scale === "bassins" ? hexGeoJSON(st, map.getZoom()) : { type: "FeatureCollection", features: [] });
  }

  function syncTerr() {
    const map = mapRef.current;
    const { scale: sc, terrVals: tv } = stateRef.current;
    if (!map || !readyRef.current || (sc !== "dep" && sc !== "reg") || !tv) return;
    const source = `terr-${sc}`;
    for (const [code, v] of Object.entries(tv)) map.setFeatureState({ source, id: code }, { color: v.color, h: v.h ?? 0 });
  }

  useEffect(syncMode, [mode, terrKey, aPlat, showSols, showDc, showSeveso, showAccidents, showPlast, showPlastAcc, scale, showParcs, sat, showSat, atmo, nh3, azote, moulins, !!feux, feuxPlat, calquesKey, rivKey, relief, billes, dechets, usines, formeSites, terrData.dechets, accidents, fond, forme, airKey, pollens, pollenSel]);
  // le relief se lit de biais : la carte s'incline à l'allumage et se redresse à l'extinction
  const reliefVu = relief && (scale === "dep" || scale === "reg" || scale === "hex" || scale === "bassins");
  const reliefVuRef = useRef(reliefVu);
  reliefVuRef.current = reliefVu;
  // Inclinaison du relief : appelée au changement, et une fois la carte prête (un clic avant la fin
  // du chargement serait sinon perdu). Si un autre mouvement de caméra coupe l'animation, on finit d'un coup.
  function syncInclinaison() {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    if (fondRef.current.hab.relief3d) return; // le relief du terrain gère déjà l'inclinaison
    if (reliefVuRef.current) {
      map.setMaxPitch(70);
      map.dragRotate.enable();
      map.touchPitch.enable();
      map.touchZoomRotate.enableRotation();
      map.easeTo({ pitch: 52, bearing: -12, duration: 1400 });
      map.once("moveend", () => {
        if (reliefVuRef.current && map.getPitch() < 45) map.jumpTo({ pitch: 52, bearing: -12 });
      });
    } else if (map.getPitch() > 0 || map.getBearing() !== 0) {
      map.easeTo({ pitch: 0, bearing: 0, duration: 900 });
      map.once("moveend", () => {
        if (map.getTerrain() || reliefVuRef.current) return;
        if (map.getPitch() > 0) map.jumpTo({ pitch: 0, bearing: 0 });
        map.setMaxPitch(0);
        map.dragRotate.disable();
        map.touchZoomRotate.disableRotation();
      });
    }
  }
  useEffect(syncInclinaison, [reliefVu]);
  useEffect(syncTerr, [scale, terrVals]);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    syncTerritoire(map, etatTerritoire());
    syncMetaux();
    syncSequins();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- l'état se lit dans stateRef
  }, [mode, terrKey, terrData, calquesKey, fond, aPlat]);
  useEffect(syncPres, [mode, rivKey, riv, scale, terrKey, terrData, calquesKey, coursSel, billes, dechets, usines, formeSites, indus, sols, plastique, accidents, fond, aPlat, masses]);
  // Filet des navires : dessiné en direct à tous les zooms ; à plat au choix, en couche superposée et sur le terrain en 3D
  function syncNavires() {
    const st = stateRef.current;
    const f = fondRef.current;
    const on = vueOn(st, "territoire") && st.terrKey === "navires";
    const plat = st.mode !== "territoire" || st.aPlat || f.hab.relief3d;
    naviresRef.current?.montrer(on ? (plat ? "plat" : "filet") : null, st.terrData.navires, f.fond === "papier" || f.fond === "sombre");
  }
  useEffect(syncNavires, [mode, terrKey, terrData, calquesKey, fond, aPlat]);
  // les eaux françaises débordent du cadrage habituel : la carte recule pour les montrer, sauf si l'on s'est déjà approché
  const surNavires = mode === "territoire" && terrKey === "navires" && !!terrData.navires;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !surNavires) return;
    const pays = cadrage();
    const zoom = "bounds" in pays ? map.cameraForBounds(pays.bounds, pays.fitBoundsOptions)?.zoom : pays.zoom;
    if (zoom == null || Math.abs(map.getZoom() - zoom) > 0.15) return;
    // à droite, les boutons de la carte ne doivent pas couvrir la Corse
    const marges = { padding: window.innerWidth < 640 ? { ...margesTelephone(), left: 6, right: 6 } : { left: margeGauche(), right: 70, top: 40, bottom: 60 } };
    map.fitBounds(EMPRISE_MERS, { ...marges, duration: 900 });
    return () => {
      // en partant, on rend le cadrage du pays si la vue n'a pas bougé
      const large = map.cameraForBounds(EMPRISE_MERS, marges);
      if (large?.zoom != null && Math.abs(map.getZoom() - large.zoom) < 0.05 && "bounds" in pays) map.fitBounds(pays.bounds, { ...pays.fitBoundsOptions, duration: 900 });
    };
  }, [surNavires]);
  useEffect(syncRubans, [rubans, rivKey]);
  useEffect(syncGouttes, [scale, robinet, ensemble, waterKey]);
  useEffect(syncField, [scale, mode, eau, waterKey, riv, rivKey]);
  useEffect(syncFlow, [mode, terrKey, aPlat, scale, rubans, reseau, rivKey, coursSel]);
  useEffect(() => {
    const map = mapRef.current;
    if (map && readyRef.current) syncMode();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reseau, coursSel]);

  // cadrer le cours d'eau choisi (ou son bassin)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !reseau || !coursSel) return;
    const { troncons } = coursDuReseau(reseau);
    const ids = [...coursSelection(reseau, coursSel.id, coursSel.bassin)].flatMap((c) => troncons[c] ?? []);
    const b = emprise(reseau, ids, decodeTrace);
    if (!b) return;
    const small = window.innerWidth < 640;
    map.fitBounds(b, { padding: { ...(small ? margesTelephone() : { top: 70, bottom: 90 }), left: margeGauche(), right: 50 }, maxZoom: 11, duration: 1100 });
  }, [reseau, coursSel]);

  // le tronçon visible le plus large sous le pointeur (les petits ruisseaux s'effacent quand on dézoome)
  const selRef = useRef<Set<number> | null>(null);
  function pickReach(fs: maplibregl.MapGeoJSONFeature[] | undefined) {
    const map = mapRef.current;
    if (!fs?.length || !map) return null;
    const cull = byZoom(RIVER_STYLE.cullByZoom ?? [[0, 0]], map.getZoom());
    let best: { i: number; c: number; w: number } | null = null;
    for (const f of fs) {
      const p = f.properties as { i: number; c: number; w: number };
      const w = Number(p.w);
      if ((w >= cull * 0.8 || selRef.current?.has(Number(p.c))) && (!best || w > best.w)) best = { i: Number(p.i), c: Number(p.c), w };
    }
    return best;
  }

  // tronçons invisibles pour le survol : une fois par fichier
  const hitDoneRef = useRef<unknown>(null);
  function syncCours(sel: Set<number> | null) {
    const map = mapRef.current;
    const d = stateRef.current.reseau;
    if (!map || !d) return;
    const { troncons } = coursDuReseau(d);
    if (hitDoneRef.current !== d) {
      hitDoneRef.current = d;
      const iC = d.colonnes.indexOf("cours");
      const polluants = d.colonnes.filter((k) => k in RIVER);
      (map.getSource("reseau-hit") as GeoJSONSource | undefined)?.setData({
        type: "FeatureCollection",
        features: d.troncons.map((t, i) => ({
          type: "Feature",
          geometry: { type: "LineString", coordinates: decodeTrace(t[0] as number[]) },
          properties: { i, c: t[iC] as number, ...Object.fromEntries(polluants.map((k) => [k, t[d.colonnes.indexOf(k)] as number])), w: Math.round(widthFromDischarge(t[2] as number) * 100) / 100 },
        })),
      });
    }
    const feats: GeoJSON.Feature[] = [];
    if (sel)
      for (const c of sel)
        for (const i of troncons[c] ?? [])
          feats.push({
            type: "Feature",
            geometry: { type: "LineString", coordinates: decodeTrace(d.troncons[i][0] as number[]) },
            properties: { w: Math.round(widthFromDischarge(d.troncons[i][2] as number) * 100) / 100 },
          });
    (map.getSource("cours-sel") as GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features: feats });
  }
  useEffect(syncCommunes, [scale, eau, waterKey]);
  // le courant : des tirets clairs glissent de l'amont vers l'aval
  useEffect(() => {
    if (scale !== "rubans" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const seq = [
      [0, 4, 3],
      [0.5, 4, 2.5],
      [1, 4, 2],
      [1.5, 4, 1.5],
      [2, 4, 1],
      [2.5, 4, 0.5],
      [3, 4, 0],
      [0, 0.5, 3, 3.5],
      [0, 1, 3, 3],
      [0, 1.5, 3, 2.5],
      [0, 2, 3, 2],
      [0, 2.5, 3, 1.5],
      [0, 3, 3, 1],
      [0, 3.5, 3, 0.5],
    ];
    let step = -1;
    const id = setInterval(() => {
      const map = mapRef.current;
      if (!map || !readyRef.current) return;
      step = (step + 1) % seq.length;
      map.setPaintProperty("rub-flow", "line-dasharray", seq[step]);
    }, 70);
    return () => clearInterval(id);
  }, [scale]);
  useEffect(syncHex, [scale, mode, eau, waterKey, riv, rivKey, indus, indusKey]);

  // Industrie : les halos « respirent », comme des panaches qui se diffusent
  useEffect(() => {
    if (mode !== "industrie" || encrePapier() || showPlumes || showSpikes || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    let last = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const map = mapRef.current;
      if (!map || !readyRef.current || now - last < 50) return;
      last = now;
      const ph = (now % 2600) / 2600; // 0 → 1 : le halo grandit et s'efface
      const k = 1.2 + 1.6 * ph;
      map.setPaintProperty("industrie-glow", "circle-radius", [
        "interpolate",
        ["linear"],
        ["zoom"],
        4,
        ["+", 1.5 * k, ["*", 22 * k, ["get", "size"]]],
        8,
        ["+", 3 * k, ["*", 40 * k, ["get", "size"]]],
        12,
        ["+", 5 * k, ["*", 70 * k, ["get", "size"]]],
      ]);
      map.setPaintProperty("industrie-glow", "circle-opacity", 0.5 * (1 - ph));
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [mode, showPlumes, showSpikes]);
  useEffect(syncDc, [dc]);
  // Vent : particules animées (rendu d'origine, préféré aux lignes de courant)
  const showWindRef = useRef(showWind);
  showWindRef.current = showWind;
  function syncVent() {
    const w = windRef.current;
    if (!w) return;
    const { airGrid, mode, timeIdx } = stateRef.current;
    w.setWind(airGrid?.wind ?? null, timeIdx);
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    w.setActive(mode === "air" && !stateRef.current.showSat && !airRemplace(stateRef.current) && (stateRef.current.forme ?? "brume") === "brume" && showWindRef.current && !!airGrid?.wind && !calm);
  }
  // Annotations : un repère, un trait fin et un libellé posés sur la donnée elle-même. Effacées de
  // trop près (la carte montre alors chaque point avec son infobulle) et de trop loin.
  const annotRef = useRef<maplibregl.Marker[]>([]);
  useEffect(() => {
    const map = mapRef.current;
    for (const m of annotRef.current) m.remove();
    annotRef.current = [];
    if (!map || !annots?.length) return;
    const reduit = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    annotRef.current = annots.map((a, i) => {
      // l'élément du repère est déplacé par MapLibre (transform) : l'animation vit sur un enfant
      const el = document.createElement("div");
      el.className = "pp-annot";
      const corps = document.createElement("div");
      corps.className = "pp-annot-corps";
      corps.style.setProperty("--i", String(i));
      if (reduit) corps.style.animation = "none";
      const txt = document.createElement("div");
      txt.className = "pp-annot-txt";
      const nom = document.createElement("span");
      nom.className = "pp-annot-nom";
      nom.textContent = a.nom;
      const val = document.createElement("span");
      val.className = "pp-annot-val";
      val.textContent = a.valeur;
      txt.append(nom, val);
      if (a.note) {
        const note = document.createElement("span");
        note.className = "pp-annot-note";
        note.textContent = a.note;
        txt.append(note);
      }
      const trait = document.createElement("span");
      trait.className = "pp-annot-trait";
      const point = document.createElement("span");
      point.className = "pp-annot-point";
      corps.append(txt, trait, point);
      el.append(corps);
      el.setAttribute("aria-hidden", "true");
      // l'élément n'a pas de taille : le corps se déploie autour de lui, du côté libre (placerAnnots)
      return new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat([a.lon, a.lat]).addTo(map);
    });
    const placer = () => {
      const z = map.getZoom();
      placerAnnots(map, annotRef.current, z >= 3.6 && z <= 8.2);
    };
    // les polices et le cartouche se posent après le premier rendu : une passe tout de suite, une au repos
    placer();
    map.once("idle", placer);
    map.on("moveend", placer);
    map.on("resize", placer);
    return () => {
      map.off("idle", placer);
      map.off("moveend", placer);
      map.off("resize", placer);
    };
  }, [annots]);

  // Crédits des données affichées, à côté de ceux du fond de carte
  const creditsDonnees = creditsHtml(
    sourcesCarte({
      modes: [mode, ...calques.filter((c) => c !== mode)],
      sat: showSat,
      atmo: !!atmo,
      nh3: !!nh3,
      azote: !!azote,
      feux: !!feux,
      brume: forme === "brume",
      waterKey,
      nappes: RIVER[rivKey].milieu === "nap",
      nappesNommees: mode === "rivieres" && scale === "masses",
      trace: mode === "rivieres" && scale === "rubans" ? (reseau ? "reseau" : "fleuves") : null,
      terrKey,
      dechets,
      usines,
      sols: showSols || formeSites === "buvard",
      datacenters: showDc,
      seveso: !!showSeveso || !!billes,
      accidents: !!showAccidents || !!showPlastAcc || !!billes,
      plastique: !!showPlast || formeSites === "briques",
      parcs: showParcs,
      relief: !fond || fond.fond === "papier" || fond.fond === "sombre" || fond.fond === "clair",
    }),
  );
  useEffect(() => {
    const c = creditsRef.current;
    c.options.customAttribution = creditsDonnees;
    if (c._map) c._updateAttributions();
  }, [creditsDonnees]);

  // Ligne de coupe : un trait lumineux (halo flou + cœur blanc), A et B nommés, et le point survolé
  // dans le profil. Posée au sommet du style, au-dessus du voile de la France détachée.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const poser = () => {
      if (!map.getSource("coupe")) {
        // la police des lettres A et B doit exister dans les glyphes du fond : on reprend celle de ses libellés
        const sym = map.getStyle().layers.find((l) => l.type === "symbol" && map.getLayoutProperty(l.id, "text-font"));
        const police = sym ? (map.getLayoutProperty(sym.id, "text-font") as string[]) : ["Open Sans Regular"];
        map.addSource("coupe", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        map.addLayer({ id: "coupe-halo", type: "line", source: "coupe", filter: ["==", ["geometry-type"], "LineString"], layout: { "line-cap": "round" }, paint: { "line-color": "rgb(255,236,170)", "line-width": 9, "line-blur": 7, "line-opacity": 0.75 } });
        map.addLayer({ id: "coupe-trait", type: "line", source: "coupe", filter: ["==", ["geometry-type"], "LineString"], layout: { "line-cap": "round" }, paint: { "line-color": "#fff7dc", "line-width": 1.6 } });
        map.addLayer({
          id: "coupe-pts",
          type: "circle",
          source: "coupe",
          filter: ["==", ["geometry-type"], "Point"],
          paint: {
            "circle-radius": ["case", ["==", ["get", "k"], "survol"], 6, 4.5],
            "circle-color": "#fff",
            "circle-stroke-color": "rgba(255,236,170,0.6)",
            "circle-stroke-width": ["case", ["==", ["get", "k"], "survol"], 6, 3],
            "circle-blur": 0.1,
          },
        });
        map.addLayer({
          id: "coupe-lettres",
          type: "symbol",
          source: "coupe",
          filter: ["all", ["==", ["geometry-type"], "Point"], ["!=", ["get", "k"], "survol"]],
          layout: { "text-field": ["get", "k"], "text-size": 13, "text-offset": [0, -1.4], "text-allow-overlap": true, "text-font": police },
          paint: { "text-color": "#fff", "text-halo-color": "rgba(3,5,10,0.9)", "text-halo-width": 1.6 },
        });
      }
      for (const id of ["coupe-halo", "coupe-trait", "coupe-pts", "coupe-lettres"]) map.moveLayer(id);
      const f: GeoJSON.Feature[] = [];
      const p = coupe?.pts ?? [];
      if (p.length >= 2) f.push({ type: "Feature", geometry: { type: "LineString", coordinates: p }, properties: {} });
      p.forEach((c, i) => f.push({ type: "Feature", geometry: { type: "Point", coordinates: c }, properties: { k: i ? "B" : "A" } }));
      if (p.length >= 2 && coupe?.survol != null) {
        const t = coupe.survol;
        f.push({ type: "Feature", geometry: { type: "Point", coordinates: [p[0][0] + (p[1][0] - p[0][0]) * t, p[0][1] + (p[1][1] - p[0][1]) * t] }, properties: { k: "survol" } });
      }
      (map.getSource("coupe") as GeoJSONSource).setData({ type: "FeatureCollection", features: f });
    };
    if (readyRef.current) poser();
    else map.once("idle", poser);
  }, [coupe]);

  useEffect(syncVent, [mode, scale, showWind, showSat, atmo, nh3, azote, moulins, !!feux, airGrid, timeIdx, forme]);
  // Panaches : les 150 plus gros émetteurs dans l'air soufflent dans le sens du vent réel
  useEffect(() => {
    const pl = plumeRef.current;
    if (!pl) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const airborne = indusKey !== "metaux" && indusKey !== "pfas";
    const on = mode === "industrie" && scale === "points" && showPlumes && airborne && !!indus && !!airGrid?.wind && !calm;
    if (on && indus) {
      const c = indus.columns;
      const i = c.indexOf(indusKey);
      const iLon = c.indexOf("lon");
      const iLat = c.indexOf("lat");
      const top = indus.rows
        .map((r) => ({ lon: r[iLon] as number, lat: r[iLat] as number, v: (r[i] as number) || 0 }))
        .filter((e) => e.v > 0)
        .sort((a, b) => b.v - a.v)
        .slice(0, 150);
      const max = top[0]?.v || 1;
      const em: Emitter[] = top.map((e, j) => ({ lon: e.lon, lat: e.lat, w: Math.sqrt(e.v / max), rank: 1 - j / top.length }));
      pl.setEmitters(em);
      pl.setWind(airGrid?.wind ?? null, timeIdx);
    }
    pl.setActive(on);
  }, [mode, scale, showPlumes, indus, indusKey, airGrid, timeIdx]);
  // Aiguilles : un trait par site, haut comme ses rejets déclarés
  useEffect(() => {
    const sp = spikeRef.current;
    if (!sp) return;
    const on = mode === "industrie" && scale === "points" && showSpikes && !!indus;
    if (on && indus) {
      const c = indus.columns;
      const i = c.indexOf(indusKey);
      const iLon = c.indexOf("lon");
      const iLat = c.indexOf("lat");
      sp.setData(indus.rows.map((r) => ({ lon: r[iLon] as number, lat: r[iLat] as number, v: (r[i] as number) || 0 })));
    }
    sp.setActive(on);
    // les disques s'effacent derrière les aiguilles
    const map = mapRef.current;
    if (map && readyRef.current && map.getLayer("industrie")) {
      map.setPaintProperty("industrie", "circle-opacity", on ? 0.12 : INDUS_OPACITY);
      map.setPaintProperty("industrie", "circle-stroke-width", on ? 0 : INDUS_STROKE);
      map.setPaintProperty("industrie-glow", "circle-opacity", on || encrePapier() ? 0 : 0.35);
    }
  }, [mode, scale, showSpikes, indus, indusKey]);
  useEffect(syncSols, [sols]);
  useEffect(syncSeveso, [seveso]);
  useEffect(syncAccidents, [accidents]);
  useEffect(syncPlastique, [plastique, plastCatsKey]);
  useEffect(syncStations, [stations, airKey, forme]);
  useEffect(() => {
    if (readyRef.current) void chargerMasque();
  }, [zoneAir]);
  useEffect(syncAir, [airGrid, airKey, timeIdx, mode, calquesKey, forme]);
  useEffect(syncAirValues, [airGrid, airKey, timeIdx, mode, scale, showSat, atmo, nh3, azote, moulins, !!feux, forme]);
  useEffect(syncAtmo, [atmo, nh3, azote]);
  useEffect(syncMoulins, [moulins]);
  useEffect(syncFeux, [feux, feuxPlat]);
  useEffect(syncEau, [eau, waterKey]);
  useEffect(syncIndus, [indus, indusKey]);
  useEffect(syncRiv, [riv, rivKey]);

  // Marqueur et vol vers le lieu choisi
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!repere) {
      markerRef.current?.remove();
      return;
    }
    if (!markerRef.current) {
      const el = document.createElement("button");
      el.type = "button";
      el.className = "pp-marker";
      el.title = "Désélectionner ce point";
      el.addEventListener("click", (e) => {
        e.stopPropagation(); // sinon la carte choisirait aussitôt un nouveau point
        onUnpickRef.current();
        mapRef.current?.getCanvas().focus({ preventScroll: true });
      });
      markerRef.current = new maplibregl.Marker({ element: el });
      el.setAttribute("aria-label", "Désélectionner ce point"); // MapLibre pose son propre libellé
    }
    markerRef.current.setLngLat([repere.lon, repere.lat]).addTo(map);
    if (autourRef.current) return; // le cercle du rayon décide du cadrage
    // téléphone : la fiche couvre la moitié basse, le lieu se pose au milieu de ce qui reste visible
    const offset: [number, number] = [0, window.innerWidth < 640 ? -window.innerHeight * 0.2 : 0];
    map.flyTo({ center: [repere.lon, repere.lat], zoom: repere.zoom != null ? Math.min(Math.max(map.getZoom(), 6), repere.zoom) : Math.max(map.getZoom(), repere.zoomMin ?? 9.5), offset, speed: 1.4, curve: 1.6 });
  }, [repere]);

  // Vue Air, en approchant de Lyon : l'entrée vers la ville rue par rue
  const lyonOuvert = !!onLyon;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !lyonOuvert) return;
    const el = document.createElement("button");
    el.type = "button";
    el.className = "pp-ville";
    el.textContent = "Lyon en 3D";
    el.addEventListener("click", (e) => {
      e.stopPropagation(); // sinon la carte choisirait aussi un point
      onLyonRef.current?.();
    });
    const m = new maplibregl.Marker({ element: el, anchor: "bottom", offset: [0, -14] }).setLngLat([4.835, 45.758]).addTo(map);
    el.setAttribute("aria-label", "Ouvrir Lyon en 3D, rue par rue");
    const voir = () => (el.hidden = map.getZoom() < 7);
    voir();
    map.on("zoom", voir);
    return () => {
      map.off("zoom", voir);
      m.remove();
    };
  }, [lyonOuvert]);

  // Autour de chez moi : le cercle et ses points, puis le cadrage quand le lieu ou le rayon change
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const poser = () => {
      dessinerAutour(map, autour, encrePapier());
      bulleAutourRef.current?.(autour?.points.find((p) => p.id === autour.choisi) ?? null);
    };
    if (readyRef.current) return poser();
    map.once("idle", poser);
    return () => void map.off("idle", poser);
  }, [autour]);
  const [latAutour, lonAutour, rayonAutour] = [autour?.lat, autour?.lon, autour?.rayon];
  useEffect(() => {
    const map = mapRef.current;
    if (!map || latAutour == null || lonAutour == null || rayonAutour == null) return;
    // le curseur passe par plusieurs rayons : la carte attend qu'il s'arrête
    const t = setTimeout(() => cadrerAutour(map, { lat: latAutour, lon: lonAutour, rayon: rayonAutour }), 180);
    return () => clearTimeout(t);
  }, [latAutour, lonAutour, rayonAutour]);

  // Panneau masqué ou plein écran : la France entière se recadre dans la place libre ; de près, ou
  // outre-mer, la vue glisse seulement de la moitié du panneau pour garder son centre au milieu.
  // Les ballons demandent plus de place en haut : en arrivant sur leur carte, la France se recadre aussi.
  const haut = margeHaut({ mode, terrKey, aPlat });
  const cadreRef = useRef({ menuFerme, pleinEcran, haut });
  useEffect(() => {
    const avant = cadreRef.current;
    const map = mapRef.current;
    if (!map || (avant.menuFerme === menuFerme && avant.pleinEcran === pleinEcran && avant.haut >= haut)) return;
    // en plein écran, la fenêtre change de taille un instant plus tard
    const t = setTimeout(() => {
      cadreRef.current = { menuFerme, pleinEcran, haut };
      const c = map.getCenter();
      const nationale = !stateRef.current.coursSel && !placeRef.current && map.getZoom() < 6.5 && surSocle(c.lng, c.lat);
      if (nationale) {
        const vue = cadrage(menuFerme, haut);
        const bearing = map.getBearing();
        if ("bounds" in vue) map.fitBounds(vue.bounds, { ...vue.fitBoundsOptions, bearing, duration: 600 });
        else map.easeTo({ ...vue, bearing, duration: 600 });
      } else if (avant.menuFerme !== menuFerme && window.innerWidth >= 640) map.panBy([menuFerme ? 190 : -190, 0], { duration: 400 });
    }, avant.pleinEcran === pleinEcran ? 0 : 350);
    return () => clearTimeout(t);
  }, [menuFerme, pleinEcran, haut]);

  // MapLibre impose position: relative sur son conteneur : on le place dans un parent absolu
  return (
    <div className="absolute inset-0" role="region" aria-label="Carte">
      <div ref={ref} className="h-full w-full" />
      <div
        ref={probeRef}
        className="pointer-events-none absolute left-0 top-0 rounded-full border border-white/10 bg-[var(--pp-bg-2)] px-2.5 py-1 font-mono text-xs tabular-nums shadow-lg backdrop-blur text-white opacity-0 transition-opacity"
      />
      <div
        ref={comHintRef}
        role="status"
        className="pointer-events-none absolute left-1/2 top-6 -translate-x-1/2 rounded-full border border-white/10 bg-[var(--pp-bg-2)] px-4 py-2 text-xs text-white/80 opacity-0 transition-opacity duration-300"
      >
        Chargement des communes…
      </div>
      <canvas ref={windCanvasRef} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full transition-opacity duration-500" />
      <canvas ref={spikeCanvasRef} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full opacity-0 transition-opacity duration-500" />
      {createPortal(
        <button
          type="button"
          onClick={onPleinEcran}
          aria-pressed={pleinEcran}
          aria-label={pleinEcran ? "Quitter le plein écran" : "Carte en plein écran"}
          title={pleinEcran ? "Quitter le plein écran (Échap)" : "Carte en plein écran"}
        >
          <span className="maplibregl-ctrl-icon !flex items-center justify-center" aria-hidden="true">
            <IconePleinEcran actif={pleinEcran} />
          </span>
        </button>,
        pleinHost,
      )}
      {onFond && createPortal(<FondsPanel value={fond} onChange={onFond} />, fondHost)}
    </div>
  );
}
