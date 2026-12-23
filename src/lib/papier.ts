// Thème « papier » : fond clair en relief et palettes d'encre, d'après les cinq cartes validées le 23 décembre 2026.
//
// Les rendus (scripts/rendus, Blender et Skia) sont des tuiles d'images servies par le site :
//   papier       le fond de toutes les vues : relief d'argile, terre crème, voisins en retrait ;
//   pesticides   colonnes hexagonales ; nuit : lumière restante (or) et éteinte (bleu) ;
//   billes       une bille par accident industriel, version claire et version foncée (billes-nuit) ;
//   rivieres-*   faisceaux de fils, transparents, un jeu par polluant.
// Ils portent la carte jusqu'à l'échelle d'une région, puis s'effacent devant les couches vectorielles,
// précises à la commune. Les strates de l'air, elles, sont calculées en direct (strateLayer.ts).
import type { ExpressionSpecification, GeoJSONSource, Map as MLMap } from "maplibre-gl";

export const PAPIER = "#ece8df"; // même valeur que dans scripts/rendus/base.py
export const NUIT = "#080c18";
export type RenduId = "pesticides" | "nuit" | "billes" | "billes-nuit" | "rivieres-no3" | "rivieres-gly" | "rivieres-ampa";
const RENDUS: RenduId[] = ["pesticides", "nuit", "billes", "billes-nuit", "rivieres-no3", "rivieres-gly", "rivieres-ampa"];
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

/** Billes des accidents : gravité 0 à 4 et plus (mêmes teintes que scripts/rendus/billes.py) */
export const BILLES = {
  papier: ["#F7CB2D", "#F0861F", "#D92B26", "#8C1234", "#17131A"],
  sombre: ["#E0A233", "#FB7A2C", "#F43F5E", "#E03AD0", "#FFF3DC"],
};

export const PEST_PAPIER = { seuils: [0, 40, 100, 200, 350, 600, 1000, 1800], couleurs: ["#F4EBD3", "#F2DCA6", "#EFBE6C", "#E98F4A", "#DD5A41", "#B92A4B", "#7A1650", "#3D0B3C"] };

const zoom = (...p: number[]) => ["interpolate", ["linear"], ["zoom"], ...p] as unknown as ExpressionSpecification;
/** Au-delà, les rendus ont laissé la place aux couches vectorielles */
export const ZOOM_RENDU = 8.4;
const FONDU: Record<string, ExpressionSpecification> = {
  papier: zoom(8, 1, 9.4, 0),
  opaque: zoom(7.6, 1, ZOOM_RENDU, 0),
  rivieres: zoom(7.4, 1, ZOOM_RENDU, 0),
};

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
    map.addSource(`rendu-${id}`, source(id));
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

/** Place de chaque bille à l'écran (scripts/rendus/billes.py) : invisible, elle sert à l'infobulle et au clic. */
export function poserBilles(map: MLMap) {
  map.addSource("billes", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  // rayon en km → pixels : l'échelle double à chaque zoom (latitude moyenne du pays)
  const px = (z: number) => ["*", ["get", "rayon"], (512 * 2 ** z) / (40075 * Math.cos((46.5 * Math.PI) / 180))];
  map.addLayer({
    id: "billes",
    type: "circle",
    source: "billes",
    maxzoom: ZOOM_RENDU,
    layout: { visibility: "none", "circle-sort-key": ["get", "ordre"] },
    paint: { "circle-radius": ["interpolate", ["exponential", 2], ["zoom"], 3, px(3), 9, px(9)] as unknown as ExpressionSpecification, "circle-color": "#000", "circle-opacity": 0 },
  });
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
