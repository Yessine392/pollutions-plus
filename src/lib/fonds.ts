// Fonds de carte et couches d'habillage de la carte principale.
//
// Principe repris de « Carto Routes » et « Rando + » (les apps de Yessine) : on ne change jamais de style
// MapLibre (setStyle effacerait toutes les couches de données). Le style vectoriel CARTO reste chargé ;
// un fond « image » est une couche raster posée tout en dessous, et l'on masque les couches du style
// vectoriel qu'il remplace. Les libellés vectoriels restent au-dessus des images sans texte (satellite,
// géologie…), ils sont masqués sous les plans qui ont les leurs (Plan IGN, OSM…).
//
// Toutes les sources sont gratuites, sans clé, et servent des tuiles lisibles par WebGL (CORS vérifié le
// 2026-12-19 depuis un navigateur). Les tuiles raster de CARTO demandent désormais une clé : le fond
// « Clair » est donc le style vectoriel sombre recoloré, pas Positron.

import { ESRI_ATTR, ESRI_TILES, IGN_ACTUELLE, IGN_HISTORIQUES, eoxAnnees, eoxTiles, ignTiles, tileOf, tileUrl, type Epoque } from "./imagerie.ts";

/** Couleur dominante du fond, pour adapter libellés et contrastes */
export type Profil = "sombre" | "clair" | "image";

export type FondId =
  | "papier"
  | "sombre"
  | "clair"
  | "plan"
  | "plan-nuit"
  | "osm"
  | "topo"
  | "satellite"
  | "nuit"
  | "geologie"
  | "occupation"
  | "relief"
  | "etat-major"
  | "cassini";

export type Fond = {
  id: FondId;
  label: string;
  /** Une ligne pour l'infobulle et la légende du panneau */
  info: string;
  groupe: "Cartes" | "Images" | "Thèmes" | "Cartes anciennes";
  profil: Profil;
  /** Absent : fond vectoriel CARTO (sombre ou recoloré) */
  tiles?: string[];
  tileSize?: number;
  minzoom?: number;
  maxzoom?: number;
  attribution?: string;
  /** Le fond porte ses propres noms de lieux : on masque ceux du style vectoriel */
  sesLibelles?: boolean;
  /** Réglages raster propres au fond (inversion du Plan IGN pour la version nuit…) */
  paint?: Record<string, number>;
  /** Vignette : tuile réelle (gabarit {z}/{x}/{y}) et lieu montré */
  vignette: { tiles: string; z: number; lat: number; lon: number; filtre?: string };
};

const IGN = '<a href="https://geoservices.ign.fr/" target="_blank" rel="noopener">© IGN</a>';
const OSM = `<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© les contributeurs d'OpenStreetMap</a>`;
const PLAN_IGN = ignTiles("GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2", "png");
const OSMFR = ["a", "b", "c"].map((h) => `https://${h}.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png`);
const TOPO = ["a", "b", "c"].map((h) => `https://${h}.tile.opentopomap.org/{z}/{x}/{y}.png`);
const BLACK_MARBLE =
  "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png";
const BRGM =
  "https://geoservices.brgm.fr/geologie?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=GEOLOGIE&STYLES=&CRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256&FORMAT=image/png";
const CLC = ignTiles("LANDCOVER.CLC18", "png", "CORINE%20Land%20Cover");

// Lieux des vignettes : Lyon (villes, fleuves), les Alpes pour le relief, Paris pour les cartes anciennes
const LYON = { lat: 45.75, lon: 4.85 };
const PARIS = { lat: 48.853, lon: 2.35 };

export const FONDS: Fond[] = [
  {
    id: "papier",
    label: "Papier",
    info: "Le relief modelé en argile sur une feuille claire, la carte d'origine du site",
    groupe: "Cartes",
    profil: "clair",
    vignette: { tiles: "/data/rendus/papier/{z}/{x}/{y}.webp", z: 6, ...LYON },
  },
  {
    id: "sombre",
    label: "Sombre",
    info: "Toute l'interface en sombre, données lumineuses",
    groupe: "Cartes",
    profil: "sombre",
    vignette: { tiles: PLAN_IGN, z: 8, ...LYON, filtre: "invert(1) hue-rotate(185deg) saturate(.35) brightness(.55) contrast(1.3)" },
  },
  {
    id: "clair",
    label: "Clair",
    info: "Le même fond vectoriel en clair, sobre, pour imprimer ou lire en plein jour",
    groupe: "Cartes",
    profil: "clair",
    vignette: { tiles: PLAN_IGN, z: 8, ...LYON, filtre: "grayscale(.85) brightness(1.12) contrast(.85)" },
  },
  {
    id: "plan",
    label: "Plan IGN",
    info: "Plan IGN : routes, forêts, cours d'eau, noms des lieux en français",
    groupe: "Cartes",
    profil: "clair",
    tiles: [PLAN_IGN],
    maxzoom: 19,
    attribution: `${IGN} Plan IGN`,
    sesLibelles: true,
    vignette: { tiles: PLAN_IGN, z: 8, ...LYON },
  },
  {
    id: "plan-nuit",
    label: "Plan IGN nuit",
    info: "Le Plan IGN inversé : tout le détail de l'IGN sur un fond sombre",
    groupe: "Cartes",
    profil: "sombre",
    tiles: [PLAN_IGN],
    maxzoom: 19,
    attribution: `${IGN} Plan IGN, couleurs inversées`,
    sesLibelles: true,
    // inversion des luminosités (min > max), puis rotation de teinte pour garder l'eau bleue et les forêts vertes
    paint: { "raster-brightness-min": 0.92, "raster-brightness-max": 0.06, "raster-hue-rotate": 180, "raster-saturation": -0.25, "raster-contrast": 0.1 },
    vignette: { tiles: PLAN_IGN, z: 8, ...LYON, filtre: "invert(.94) hue-rotate(180deg) saturate(.75)" },
  },
  {
    id: "osm",
    label: "OSM France",
    info: "OpenStreetMap France : très détaillé (usines, zones industrielles, chemins)",
    groupe: "Cartes",
    profil: "clair",
    tiles: OSMFR,
    maxzoom: 19,
    attribution: `${OSM}, style OSM France`,
    sesLibelles: true,
    vignette: { tiles: OSMFR[0], z: 8, ...LYON },
  },
  {
    id: "topo",
    label: "Topographie",
    info: "OpenTopoMap : courbes de niveau, relief ombré, sentiers",
    groupe: "Cartes",
    profil: "clair",
    tiles: TOPO,
    maxzoom: 17,
    attribution: `${OSM}, SRTM ; style © <a href="https://opentopomap.org" target="_blank" rel="noopener">OpenTopoMap</a> (<a href="https://creativecommons.org/licenses/by-sa/3.0/deed.fr" target="_blank" rel="noopener">CC BY-SA</a>)`,
    sesLibelles: true,
    vignette: { tiles: TOPO[0], z: 8, ...LYON },
  },
  {
    id: "satellite",
    label: "Satellite",
    info: "Photo aérienne ou satellite, à la date de votre choix (1950 à aujourd'hui)",
    groupe: "Images",
    profil: "image",
    tiles: [ESRI_TILES],
    maxzoom: 19,
    vignette: { tiles: ESRI_TILES, z: 12, lat: 45.74, lon: 4.82 },
  },
  {
    id: "nuit",
    label: "Lumières la nuit",
    info: "La France de nuit vue par satellite (NASA Black Marble) : la pollution lumineuse",
    groupe: "Images",
    profil: "image",
    tiles: [BLACK_MARBLE],
    maxzoom: 8,
    attribution: 'Black Marble 2016 <a href="https://earthdata.nasa.gov/gibs" target="_blank" rel="noopener">NASA GIBS</a>',
    vignette: { tiles: BLACK_MARBLE, z: 6, ...PARIS },
  },
  {
    id: "geologie",
    label: "Géologie",
    info: "Carte géologique du BRGM : les roches sous les sols et les nappes",
    groupe: "Thèmes",
    profil: "clair",
    tiles: [BRGM],
    maxzoom: 16,
    attribution: '<a href="https://www.brgm.fr/" target="_blank" rel="noopener">© BRGM</a> carte géologique',
    vignette: { tiles: BRGM, z: 8, ...LYON },
  },
  {
    id: "occupation",
    label: "Occupation du sol",
    info: "Corine Land Cover 2018 : villes, cultures, forêts, zones humides",
    groupe: "Thèmes",
    profil: "clair",
    tiles: [CLC],
    maxzoom: 16,
    attribution: "Corine Land Cover 2018, UE Copernicus, diffusion " + IGN,
    vignette: { tiles: CLC, z: 8, ...LYON },
  },
  {
    id: "relief",
    label: "Relief",
    info: "Relief ombré clair (EOX, données SRTM et OpenStreetMap)",
    groupe: "Thèmes",
    profil: "clair",
    tiles: ["https://tiles.maps.eox.at/wmts/1.0.0/terrain-light_3857/default/g/{z}/{y}/{x}.jpg"],
    maxzoom: 16,
    attribution: 'Terrain Light © <a href="https://maps.eox.at" target="_blank" rel="noopener">EOX</a>, ' + OSM,
    vignette: { tiles: "https://tiles.maps.eox.at/wmts/1.0.0/terrain-light_3857/default/g/{z}/{y}/{x}.jpg", z: 9, lat: 45.1, lon: 6.1 },
  },
  {
    id: "etat-major",
    label: "État-major",
    info: "Carte d'état-major (1820-1866) : où étaient les usines, les marais et les villages",
    groupe: "Cartes anciennes",
    profil: "clair",
    tiles: [ignTiles("GEOGRAPHICALGRIDSYSTEMS.ETATMAJOR40", "jpeg")],
    minzoom: 6,
    maxzoom: 15,
    attribution: `${IGN} carte de l'état-major (1820-1866)`,
    sesLibelles: true,
    vignette: { tiles: ignTiles("GEOGRAPHICALGRIDSYSTEMS.ETATMAJOR40", "jpeg"), z: 12, ...PARIS },
  },
  {
    id: "cassini",
    label: "Cassini",
    info: "Carte de Cassini (XVIIIe siècle), la première carte de toute la France",
    groupe: "Cartes anciennes",
    profil: "clair",
    tiles: [ignTiles("BNF-IGNF_GEOGRAPHICALGRIDSYSTEMS.CASSINI", "png")],
    minzoom: 6,
    maxzoom: 15,
    attribution: `${IGN}, BnF, carte de Cassini`,
    sesLibelles: true,
    vignette: { tiles: ignTiles("BNF-IGNF_GEOGRAPHICALGRIDSYSTEMS.CASSINI", "png"), z: 12, ...PARIS },
  },
];

export const FOND_PAR_ID = Object.fromEntries(FONDS.map((f) => [f.id, f])) as Record<FondId, Fond>;
export const GROUPES = ["Cartes", "Images", "Thèmes", "Cartes anciennes"] as const;

export function vignetteUrl(f: Fond) {
  const v = f.vignette;
  const t = tileOf(v.lat, v.lon, v.z);
  if (v.tiles.includes("{bbox-epsg-3857}")) {
    // tuile WMS : emprise de la tuile en Web Mercator
    const R = 20037508.342789244;
    const s = (2 * R) / 2 ** t.z;
    const bbox = [-R + t.x * s, R - (t.y + 1) * s, -R + (t.x + 1) * s, R - t.y * s].map((n) => n.toFixed(1)).join(",");
    return v.tiles.replace("{bbox-epsg-3857}", bbox);
  }
  return tileUrl(v.tiles, t);
}

/* ── Dates de l'image satellite ─────────────────────────────────────── */

/** Esri actuel en premier, puis IGN récent, Sentinel-2 par année, et les photos IGN historiques */
export function epoquesSatellite(): Epoque[] {
  const esri: Epoque = { ...IGN_ACTUELLE, id: "esri", label: "Esri", kind: "esri", tiles: ESRI_TILES, attribution: ESRI_ATTR, resolution: "30 à 50 cm", quand: "fond mondial actuel" };
  return [esri, IGN_ACTUELLE, ...eoxAnnees(2018, 2025).reverse(), ...IGN_HISTORIQUES.slice().reverse()];
}
export const EPOQUE_DEFAUT = "esri";
export { eoxTiles };

/* ── Habillage : couches au-dessus du fond ──────────────────────────── */

export type Habillage = {
  /** Ombrage du relief calculé dans le navigateur (modèle de terrain Terrarium) */
  ombrage: boolean;
  /** Courbes de niveau IGN (zoom 11 et plus) */
  courbes: boolean;
  /** Cours d'eau et plans d'eau de l'IGN (BD TOPO) */
  hydro: boolean;
  /** Limites des régions, départements, communes */
  limites: boolean;
  /** Noms des lieux */
  libelles: boolean;
  /** Relief en 3D (carte inclinable) */
  relief3d: boolean;
  /** France détachée : le reste du monde estompé, une ombre portée sous le pays (façon mapped.earth) */
  france: boolean;
};

export const HABILLAGE_DEFAUT: Habillage = { ombrage: false, courbes: false, hydro: false, limites: false, libelles: true, relief3d: false, france: true };

export const COURBES_TILES = ignTiles("ELEVATION.CONTOUR.LINE", "png");
export const HYDRO_TILES = ignTiles("HYDROGRAPHY.HYDROGRAPHY", "png");

/* ── Teintes (réglages raster, comme dans Carto Routes) ─────────────── */

export type TeinteId = "normale" | "nb" | "estompee" | "froide" | "chaude" | "sepia" | "nuit";
export const TEINTES: { id: TeinteId; label: string; p: Record<string, number> }[] = [
  { id: "normale", label: "Normale", p: {} },
  { id: "estompee", label: "Estompée", p: { "raster-saturation": -0.55, "raster-contrast": -0.2 } },
  { id: "nb", label: "N&B", p: { "raster-saturation": -1 } },
  { id: "froide", label: "Froide", p: { "raster-hue-rotate": 30, "raster-saturation": -0.1 } },
  { id: "chaude", label: "Chaude", p: { "raster-hue-rotate": -30 } },
  { id: "sepia", label: "Sépia", p: { "raster-saturation": -0.7, "raster-hue-rotate": -18, "raster-contrast": -0.08 } },
  { id: "nuit", label: "Assombrie", p: { "raster-brightness-max": 0.5, "raster-saturation": -0.3 } },
];
export const RASTER_NEUTRE: Record<string, number> = {
  "raster-hue-rotate": 0,
  "raster-saturation": 0,
  "raster-contrast": 0,
  "raster-brightness-min": 0,
  "raster-brightness-max": 1,
};

/** Réglages raster finaux d'un fond : ceux du fond, puis la teinte choisie par-dessus */
export function paintFond(f: Fond, teinte: TeinteId, opacite: number): Record<string, number> {
  const t = TEINTES.find((x) => x.id === teinte)?.p ?? {};
  const base = { ...RASTER_NEUTRE, ...(f.paint ?? {}) };
  for (const [k, v] of Object.entries(t)) {
    if (k === "raster-hue-rotate") base[k] = (base[k] ?? 0) + v;
    else if (k === "raster-brightness-max" && f.paint?.["raster-brightness-min"] !== undefined) {
      // fond inversé : « assombrir » baisse le blanc d'arrivée, qui est brightness-min
      base["raster-brightness-min"] = Math.min(base["raster-brightness-min"], v + 0.2);
    } else base[k] = v;
  }
  base["raster-opacity"] = opacite;
  return base;
}

/* ── Préférences enregistrées ───────────────────────────────────────── */

/** Thème imposé par un fond : foncé pour les fonds nocturnes, clair pour le papier. Les autres vont avec les deux. */
export const themeDuFond = (id: FondId): "papier" | "sombre" | null =>
  id === "sombre" || id === "plan-nuit" || id === "nuit" ? "sombre" : id === "papier" || id === "clair" ? "papier" : null;

export type FondState = {
  fond: FondId;
  epoque: string;
  teinte: TeinteId;
  /** Intensité du fond, 0,3 à 1 : estomper le fond fait ressortir les données */
  opacite: number;
  hab: Habillage;
};

export const FOND_DEFAUT: FondState = { fond: "papier", epoque: EPOQUE_DEFAUT, teinte: "normale", opacite: 1, hab: HABILLAGE_DEFAUT };
// « pp-fond » gardait le fond sombre, alors seul fond d'origine : les autres réglages sont repris
const KEY = "pp-fond-2";
const ANCIENNE = "pp-fond";

export function lireFond(): FondState {
  try {
    const neuf = localStorage.getItem(KEY);
    const raw = neuf ?? localStorage.getItem(ANCIENNE);
    if (!raw) return FOND_DEFAUT;
    const v = JSON.parse(raw) as Partial<FondState>;
    if (!neuf && v.fond === "sombre") v.fond = "papier";
    return {
      fond: v.fond && v.fond in FOND_PAR_ID ? v.fond : "papier",
      epoque: typeof v.epoque === "string" ? v.epoque : EPOQUE_DEFAUT,
      teinte: TEINTES.some((t) => t.id === v.teinte) ? (v.teinte as TeinteId) : "normale",
      opacite: typeof v.opacite === "number" ? Math.min(1, Math.max(0.3, v.opacite)) : 1,
      hab: { ...HABILLAGE_DEFAUT, ...(v.hab ?? {}), relief3d: false },
    };
  } catch {
    return FOND_DEFAUT;
  }
}

export function ecrireFond(s: FondState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* navigation privée */
  }
}
