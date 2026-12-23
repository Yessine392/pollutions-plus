// Thème « papier » : fond clair en relief et palettes d'encre, d'après les cinq cartes validées le 23 décembre 2026.
//
// Les rendus (scripts/rendus, Blender et Skia) sont des tuiles d'images servies par le site :
//   papier       le fond de toutes les vues : relief d'argile, terre crème, voisins en retrait ;
//   pesticides   colonnes hexagonales ; nuit : lumière restante (or) et éteinte (bleu) ;
//   nappes-*     la France creusée en terrasses, transparente hors du bloc, en clair et en foncé (-sombre) ;
//   rivieres-*   faisceaux de fils, transparents, un jeu par polluant.
// Ils portent la carte jusqu'à l'échelle d'une région, puis s'effacent devant les couches vectorielles,
// précises à la commune. Les strates de l'air, elles, sont calculées en direct (strateLayer.ts).
import type { ExpressionSpecification, GeoJSONSource, Map as MLMap } from "maplibre-gl";

export const PAPIER = "#ece8df"; // même valeur que dans scripts/rendus/base.py
export const NUIT = "#080c18";
type NappeId = "nappes-no3" | "nappes-ades" | "nappes-pfas";
export type RenduId = "pesticides" | "nuit" | "rivieres-no3" | "rivieres-gly" | "rivieres-ampa" | NappeId;
const NAPPES: NappeId[] = ["nappes-no3", "nappes-ades", "nappes-pfas"];
const RENDUS: RenduId[] = ["pesticides", "nuit", "rivieres-no3", "rivieres-gly", "rivieres-ampa", ...NAPPES];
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

/** NO₂ satellite : treize niveaux (µmol/m²), resserrés sur les campagnes, espacés sur les villes */
export const SAT_NIVEAUX = [22, 26, 30, 35, 41, 48, 56, 66, 80, 100, 130, 170, 215];
export const SAT_COULEURS = ["#F6F0EC", "#F0E3E6", "#E9D3E2", "#DFBFE0", "#D2A8DE", "#C190DB", "#AB77D6", "#925FCE", "#784AC2", "#5E39B0", "#472B97", "#33207A", "#22175A", "#120D38"];

export const PEST_PAPIER = { seuils: [0, 40, 100, 200, 350, 600, 1000, 1800], couleurs: ["#F4EBD3", "#F2DCA6", "#EFBE6C", "#E98F4A", "#DD5A41", "#B92A4B", "#7A1650", "#3D0B3C"] };

/** Nappes creusées : la surface puis les neuf paliers (mêmes valeurs que scripts/rendus/nappes.py). Le bleu dirait
 *  une réserve d'eau : on descend du soufre au rouge puis au noir (en foncé, vers la braise). */
export const NAPPES_CREUX = {
  papier: ["#F3F1E8", "#EFF0BE", "#E6E77A", "#DED23A", "#E0A92A", "#DB7C27", "#C24E27", "#98292E", "#5E1433", "#280A22"],
  sombre: ["#2A3040", "#3A3F3E", "#54543A", "#7B7431", "#A8912A", "#D09A28", "#E8842A", "#F05F2C", "#F03A32", "#FF2F4A"],
  perle: "#E0FF2E",
  seuils: { nno3: [4, 8, 12, 16, 20, 25, 30, 40, 50], ades: [0.002, 0.005, 0.01, 0.015, 0.02, 0.03, 0.045, 0.07, 0.1], npfas: [0.002, 0.005, 0.01, 0.015, 0.02, 0.03, 0.045, 0.07, 0.1] },
};
export type NappeKey = keyof typeof NAPPES_CREUX.seuils;
export const renduNappe = (k: NappeKey): RenduId => (k === "nno3" ? "nappes-no3" : k === "npfas" ? "nappes-pfas" : "nappes-ades");

const zoom = (...p: number[]) => ["interpolate", ["linear"], ["zoom"], ...p] as unknown as ExpressionSpecification;
/** Au-delà, les rendus ont laissé la place aux couches vectorielles */
export const ZOOM_RENDU = 8.4;
const FONDU: Record<string, ExpressionSpecification> = {
  papier: zoom(8, 1, 9.4, 0),
  opaque: zoom(7.6, 1, ZOOM_RENDU, 0),
  rivieres: zoom(7.4, 1, ZOOM_RENDU, 0),
};

const source = (id: string, maxzoom = 8, tileSize = 512) => ({
  type: "raster" as const,
  tiles: [`${window.location.origin}/data/rendus/${id}/{z}/{x}/{y}.webp`],
  tileSize,
  minzoom: 3,
  maxzoom,
  bounds: EMPRISE,
});

/** Le fond papier, sous toutes les données : à appeler avant la première d'entre elles. */
export function poserPapier(map: MLMap, before: string | undefined) {
  map.addSource("papier", source("papier"));
  map.addLayer({ id: "papier", type: "raster", source: "papier", maxzoom: 9.4, layout: { visibility: "none" }, paint: { "raster-opacity": FONDU.papier, "raster-fade-duration": 200 } }, before);
}

/** Les rendus, au-dessus des aplats et de l'ombrage ; une couche masquée ne demande aucune tuile. */
export function poserRendus(map: MLMap, before: string | undefined, papier: boolean) {
  for (const id of RENDUS) {
    // tuiles des nappes : 512 px affichés en 256, pour des terrasses nettes sur écran dense (elles sont légères) ;
    // elles ont une version foncée ; atrazine et PFAS, aux formes larges, s'arrêtent au zoom 7
    const nappe = id.startsWith("nappes");
    map.addSource(`rendu-${id}`, source(nappe && !papier ? `${id}-sombre` : id, nappe && id !== "nappes-no3" ? 7 : 8, nappe ? 256 : 512));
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
    { id: "rendu-hex-trait", type: "line", source: "rendu-hex", maxzoom: 7.9, filter: ["==", ["get", "i"], -1], layout: { visibility: "none", "line-join": "round" }, paint: { "line-color": "#2a1630", "line-width": 1.6 } },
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
