// « Autour de chez moi » sur la carte : le cercle du rayon, le reste du pays en retrait, et un point par site ou
// lieu de mesure, de la couleur de sa famille. Posé au sommet du style, par-dessus la vue ouverte.
import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource, Map as MLMap } from "maplibre-gl";
import { CAT, cercle, distanceTexte, type PointAutour } from "./autour.ts";
import { distKm } from "./coupe.ts";
import { margeGauche, margesTelephone } from "./panneau.ts";

export type AutourCarte = { lat: number; lon: number; rayon: number; points: PointAutour[]; choisi: string | null };

const COUCHES = ["autour-voile", "autour-cercle", "autour-pts", "autour-choisi"];
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);

export const dansLeCercle = (a: AutourCarte, ll: { lng: number; lat: number }) => distKm([a.lon, a.lat], [ll.lng, ll.lat]) <= a.rayon;

/** Identifiant du point sous le pointeur, avec quelques pixels de marge pour le doigt. */
export function pointSous(map: MLMap, p: { x: number; y: number }, marge = 7): string | null {
  if (!map.getLayer("autour-pts")) return null;
  const pts = map.queryRenderedFeatures([[p.x - marge, p.y - marge], [p.x + marge, p.y + marge]], { layers: ["autour-pts"] });
  let mieux: { id: string; d: number } | null = null;
  for (const f of pts) {
    const c = map.project((f.geometry as GeoJSON.Point).coordinates as [number, number]);
    const d = Math.hypot(c.x - p.x, c.y - p.y);
    if (!mieux || d < mieux.d) mieux = { id: String(f.properties?.id), d };
  }
  return mieux?.id ?? null;
}

function poser(map: MLMap, papier: boolean) {
  const vide = { type: "FeatureCollection" as const, features: [] };
  map.addSource("autour-zone", { type: "geojson", data: vide });
  map.addSource("autour-pts", { type: "geojson", data: vide });
  const encre = papier ? "#2b2721" : "#f4f1ea";
  map.addLayer({ id: "autour-voile", type: "fill", source: "autour-zone", filter: ["==", ["get", "k"], "voile"], paint: { "fill-color": papier ? "#efe9dc" : "#04060c", "fill-opacity": papier ? 0.62 : 0.6 } });
  map.addLayer({ id: "autour-cercle", type: "line", source: "autour-zone", filter: ["==", ["get", "k"], "cercle"], paint: { "line-color": encre, "line-width": 1.6, "line-opacity": 0.85, "line-dasharray": [2, 2] } });
  map.addLayer({
    id: "autour-pts",
    type: "circle",
    source: "autour-pts",
    // le plus proche et le plus notable passent devant
    layout: { "circle-sort-key": ["get", "ordre"] },
    paint: {
      "circle-color": ["get", "couleur"],
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 8, ["case", ["get", "alerte"], 4, 3], 11, ["case", ["get", "alerte"], 7, 5.5], 13, ["case", ["get", "alerte"], 9, 7.5]],
      "circle-stroke-color": ["case", ["get", "alerte"], "#d81e45", "#ffffff"],
      "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 8, 0.8, 11, 1.8, 13, 2.2],
      "circle-pitch-alignment": "viewport",
    },
  });
  map.addLayer({
    id: "autour-choisi",
    type: "circle",
    source: "autour-pts",
    filter: ["==", ["get", "id"], ""],
    paint: { "circle-color": "rgba(0,0,0,0)", "circle-radius": 15, "circle-stroke-color": encre, "circle-stroke-width": 2.5 },
  });
}

/** Met la carte à jour ; `null` retire tout. */
export function dessinerAutour(map: MLMap, a: AutourCarte | null, papier: boolean) {
  if (!map.getSource("autour-pts")) {
    if (!a) return;
    poser(map, papier);
  }
  const zone: GeoJSON.Feature[] = [];
  if (a) {
    const c = cercle(a, a.rayon);
    zone.push({ type: "Feature", properties: { k: "voile" }, geometry: { type: "Polygon", coordinates: [[[-179, -80], [179, -80], [179, 80], [-179, 80], [-179, -80]], c] } });
    zone.push({ type: "Feature", properties: { k: "cercle" }, geometry: { type: "LineString", coordinates: c } });
  }
  (map.getSource("autour-zone") as GeoJSONSource).setData({ type: "FeatureCollection", features: zone });
  const n = a?.points.length ?? 0;
  (map.getSource("autour-pts") as GeoJSONSource).setData({
    type: "FeatureCollection",
    features: (a?.points ?? []).map((p, i) => ({
      type: "Feature",
      properties: { id: p.id, couleur: CAT[p.cat].couleur, alerte: !!p.alerte, ordre: n - i + (p.alerte ? n : 0) },
      geometry: { type: "Point", coordinates: [p.lon, p.lat] },
    })),
  });
  map.setFilter("autour-choisi", ["==", ["get", "id"], a?.choisi ?? ""]);
  for (const id of COUCHES) map.moveLayer(id);
}

/** Cadre le cercle entre le panneau de gauche et la fiche (au-dessus de la fiche, sur téléphone). */
export function cadrerAutour(map: MLMap, a: { lat: number; lon: number; rayon: number }) {
  const [w, h] = [window.innerWidth, window.innerHeight];
  const c = cercle(a, a.rayon, 32);
  const x = c.map((p) => p[0]);
  const y = c.map((p) => p[1]);
  let padding = { top: margesTelephone().top, bottom: Math.round(h * 0.52) + 16, left: 18, right: 18 };
  if (w >= 640) {
    const [left, right] = [margeGauche(), 420];
    // entre deux volets sur un petit écran, il reste peu : on garde au moins 200 px au cercle
    const k = Math.min(1, Math.max(0, w - 200) / (left + right));
    padding = { top: 40, bottom: 60, left: left * k, right: right * k };
  }
  map.fitBounds([Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)], { padding, bearing: map.getBearing(), pitch: map.getPitch(), duration: 1200, maxZoom: 13 });
}

/** Infobulle d'un point : au survol, et tant qu'il est choisi. */
export function infobulleAutour(map: MLMap) {
  const bulle = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: "pp-popup pp-popup-autour", offset: 14, maxWidth: "280px" });
  return (p: PointAutour | null) => {
    if (!p) return void bulle.remove();
    bulle
      .setLngLat([p.lon, p.lat])
      .setHTML(
        `<strong>${esc(p.nom)}</strong><br/><span style="opacity:.75">${esc(p.resume)}</span><br/>${esc(distanceTexte(p.d))}${p.d < 0.05 ? "" : ` ${esc(p.cap)}`}${p.alerte ? ` · <span style="font-weight:600">${esc(p.alerte)}</span>` : ""}`,
      )
      .addTo(map);
  };
}
