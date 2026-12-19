import type { GeoJSONSource, LayerSpecification, Map as MLMap } from "maplibre-gl";
import type { Profil } from "./fonds";

// « France détachée » : idée reprise des cartes de mapped.earth (River Pulse, bassins, pluie) où seule
// la région étudiée est dessinée, posée comme une découpe de papier sur la table. Ici :
//   1. un voile couvre le monde entier sauf la France (métropole, Corse et DROM), qui reste nette ;
//   2. une ombre portée, décalée vers l'extérieur du contour, soulève le pays au-dessus du voile ;
//   3. un liseré fin et un halo à la couleur de la vue soulignent le trait de côte.
// Le contour vient de public/data/geo/france.json (scripts/build_france_masque.py).
// Les couches sont posées au sommet du style CARTO, libellés compris : les noms des pays voisins s'effacent.

type Poly = number[][][];
type Contour = { polys: Poly[]; ombre: number[][][] };
let contour: Contour | null = null;
let chargement: Promise<Contour | null> | null = null;

function charger(): Promise<Contour | null> {
  if (contour) return Promise.resolve(contour);
  chargement ??= fetch("/data/geo/france.json")
    .then((r) => (r.ok ? r.json() : null))
    .then((f) => (contour = f?.geometry?.coordinates ? { polys: f.geometry.coordinates, ombre: f.properties?.ombre ?? [] } : null))
    .catch(() => null);
  return chargement;
}

const VOILE: Record<Profil, string> = {
  sombre: "rgba(4,6,12,0.7)",
  image: "rgba(4,6,12,0.58)",
  clair: "rgba(236,239,243,0.72)",
};

/** Ajoute les sources et couches (vides et masquées) ; à appeler une fois, au chargement de la carte. */
export function poserMasque(map: MLMap, before: string | undefined) {
  if (map.getSource("masque")) return;
  const vide = { type: "FeatureCollection" as const, features: [] };
  map.addSource("masque", { type: "geojson", data: vide });
  map.addSource("masque-contour", { type: "geojson", data: vide });
  map.addSource("masque-ombre", { type: "geojson", data: vide });
  const couches: LayerSpecification[] = [
    {
      id: "masque-voile",
      type: "fill",
      source: "masque",
      layout: { visibility: "none" },
      paint: { "fill-color": VOILE.sombre, "fill-antialias": false },
    },
    {
      // ombre portée : décalée vers l'extérieur (anneaux extérieurs horaires : le décalage positif tombe dehors)
      id: "masque-ombre",
      type: "line",
      source: "masque-ombre",
      layout: { visibility: "none", "line-join": "round" },
      paint: {
        "line-color": "#000",
        "line-opacity": 0.55,
        "line-width": ["interpolate", ["linear"], ["zoom"], 4, 12, 8, 30],
        "line-offset": ["interpolate", ["linear"], ["zoom"], 4, 6, 8, 15],
        "line-blur": ["interpolate", ["linear"], ["zoom"], 4, 12, 8, 28],
        "line-translate": [2, 5],
      },
    },
    {
      id: "masque-halo",
      type: "line",
      source: "masque-contour",
      layout: { visibility: "none", "line-join": "round" },
      paint: { "line-color": "rgb(94,234,212)", "line-opacity": 0.22, "line-width": 4, "line-blur": 4 },
    },
    {
      id: "masque-trait",
      type: "line",
      source: "masque-contour",
      layout: { visibility: "none", "line-join": "round" },
      paint: { "line-color": "rgba(226,232,240,0.42)", "line-width": ["interpolate", ["linear"], ["zoom"], 4, 0.6, 9, 1.2] },
    },
  ];
  for (const c of couches) map.addLayer(c, before);
}

/** Montre ou cache le masque, accordé au fond (sombre, clair, image) et à la couleur de la vue. */
export function syncMasque(map: MLMap, on: boolean, profil: Profil, accent: [number, number, number]) {
  if (!map.getSource("masque")) return;
  const ids = ["masque-voile", "masque-ombre", "masque-halo", "masque-trait"];
  for (const id of ids) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
  if (!on) return;
  map.setPaintProperty("masque-voile", "fill-color", VOILE[profil]);
  map.setPaintProperty("masque-ombre", "line-opacity", profil === "clair" ? 0.22 : 0.55);
  map.setPaintProperty("masque-halo", "line-color", `rgb(${accent.join(",")})`);
  map.setPaintProperty("masque-halo", "line-opacity", profil === "clair" ? 0.35 : 0.22);
  map.setPaintProperty("masque-trait", "line-color", profil === "clair" ? "rgba(30,41,59,0.45)" : "rgba(226,232,240,0.42)");
  void charger().then((c) => {
    if (!c || !map.getSource("masque")) return;
    const polys = c.polys;
    const src = map.getSource("masque") as GeoJSONSource;
    // le monde entier, percé de chaque morceau de France (anneaux extérieurs seulement)
    const monde = [
      [-180, -85],
      [180, -85],
      [180, 85],
      [-180, 85],
      [-180, -85],
    ];
    const trous = polys.map((p) => p[0]); // anneaux horaires (voir le script) : de vrais trous
    src.setData({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [monde, ...trous] } });
    (map.getSource("masque-contour") as GeoJSONSource).setData({
      type: "Feature",
      properties: {},
      geometry: { type: "MultiLineString", coordinates: polys.map((p) => p[0]) },
    });
    (map.getSource("masque-ombre") as GeoJSONSource).setData({ type: "Feature", properties: {}, geometry: { type: "MultiLineString", coordinates: c.ombre } });
  });
}
