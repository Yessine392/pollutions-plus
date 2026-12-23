// Thème « papier » : fond clair en relief et palettes d'encre, d'après les cinq cartes validées le 23 décembre 2026.
//
// Les rendus (scripts/rendus, Blender et Skia) sont des tuiles d'images servies par le site :
//   papier       le fond de toutes les vues : relief d'argile, terre crème, voisins en retrait ;
//   pesticides   colonnes hexagonales ; nuit : lumière restante (or) et éteinte (bleu) ;
//   rivieres-*   faisceaux de fils, transparents, un jeu par polluant ;
//   *-sombre     les mêmes, transparents et aux couleurs de la nuit, posés sur le socle foncé (socle.ts).
// Ils portent la carte jusqu'à l'échelle d'une région, puis s'effacent devant les couches vectorielles,
// précises à la commune. Les strates de l'air, elles, sont calculées en direct (strateLayer.ts).
import type { ExpressionSpecification, GeoJSONSource, Map as MLMap } from "maplibre-gl";
import { AIR_COLORS, encrePapier } from "./pollutants.ts";

export const PAPIER = "#ece8df"; // même valeur que dans scripts/rendus/base.py
export const NUIT = "#080c18";
export type RenduId = "pesticides" | "nuit" | "rivieres-no3" | "rivieres-gly" | "rivieres-ampa";
const RENDUS: RenduId[] = ["pesticides", "nuit", "rivieres-no3", "rivieres-gly", "rivieres-ampa"];
/** Emprise des tuiles (ouest, sud, est, nord), imprimée par `tuiler` */
const EMPRISE: [number, number, number, number] = [-7.99, 40.38, 12.56, 52.23];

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

export const PEST_PAPIER = { seuils: [0, 40, 100, 200, 350, 600, 1000, 1800], couleurs: ["#F4EBD3", "#F2DCA6", "#EFBE6C", "#E98F4A", "#DD5A41", "#B92A4B", "#7A1650", "#3D0B3C"] };
export const PEST_SOMBRE: typeof PEST_PAPIER = { seuils: PEST_PAPIER.seuils, couleurs: ["#1E2A3D", "#3A2A52", "#5E2F70", "#8B3A8F", "#D9556B", "#F07F50", "#F8B544", "#FDE047"] };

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
const source = (id: string) => ({
  type: "raster" as const,
  tiles: [`${window.location.origin}/data/rendus/${id}/{z}/{x}/{y}.webp`],
  tileSize: 512,
  minzoom: 3,
  maxzoom: 8,
  bounds: EMPRISE,
});

/** Le fond papier, sous toutes les données : à appeler avant la première d'entre elles. */
export function poserPapier(map: MLMap, before: string | undefined) {
  map.addSource("papier", source("papier"));
  map.addLayer({ id: "papier", type: "raster", source: "papier", maxzoom: 9.4, layout: { visibility: "none" }, paint: { "raster-opacity": FONDU.papier, "raster-fade-duration": 200 } }, before);
}

/** Les rendus, au-dessus des aplats et de l'ombrage ; une couche masquée ne demande aucune tuile. */
export function poserRendus(map: MLMap, before: string | undefined) {
  for (const id of RENDUS) {
    map.addSource(`rendu-${id}`, source(jeu(id)));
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
  // silhouettes des colonnes, invisibles, pour l'infobulle
  map.addSource("rendu-hex", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  map.addLayer(
    { id: "rendu-hex", type: "fill", source: "rendu-hex", maxzoom: 7.9, layout: { visibility: "none", "fill-sort-key": ["get", "i"] }, paint: { "fill-color": "#fff", "fill-opacity": 0 } },
    before,
  );
  map.addLayer(
    { id: "rendu-hex-trait", type: "line", source: "rendu-hex", maxzoom: 7.9, filter: ["==", ["get", "i"], -1], layout: { visibility: "none", "line-join": "round" }, paint: { "line-color": encrePapier() ? "#2a1630" : "#ffffff", "line-width": 1.6 } },
    before,
  );
}

let hexCharge = false;
/** Montre un rendu (ou aucun). */
export function syncRendu(map: MLMap, actif: RenduId | null, papier: boolean) {
  const vis = (id: string, on: boolean) => {
    if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
  };
  vis("papier", papier);
  for (const id of RENDUS) vis(`rendu-${id}`, id === actif);
  const hex = actif === "pesticides";
  vis("rendu-hex", hex);
  vis("rendu-hex-trait", hex);
  // en foncé, les colonnes sont transparentes : l'aplat des communes n'arrive dessous que lorsqu'elles s'effacent
  if (map.getLayer("tc-fill-fr")) map.setPaintProperty("tc-fill-fr", "fill-opacity", hex ? zoom(7.6, 0, ZOOM_RENDU, 0.85) : 0.85);
  if (!hex || hexCharge) return;
  hexCharge = true;
  void fetch("/data/rendus/pesticides.json")
    .then((r) => (r.ok ? r.json() : null))
    .then((d: { rows: [number | null, [number, number], number[]][] } | null) => {
      if (!d) {
        hexCharge = false;
        return;
      }
      (map.getSource("rendu-hex") as GeoJSONSource | undefined)?.setData({
        type: "FeatureCollection",
        features: d.rows.map(([v, , c], i) => {
          const anneau: [number, number][] = [];
          for (let k = 0; k < c.length; k += 2) anneau.push([c[k], c[k + 1]]);
          anneau.push(anneau[0]);
          return { type: "Feature", properties: { i, v }, geometry: { type: "Polygon", coordinates: [anneau] } };
        }),
      });
    })
    .catch(() => {
      hexCharge = false;
    });
}
