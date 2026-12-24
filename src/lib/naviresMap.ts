// Couches MapLibre de la pollution des navires : la teinte de l'eau, la version à plat, le contour de la maille
// sous le pointeur, et l'infobulle. Le filet lui-même est une couche de la carte graphique (filetLayer.ts).
import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource, Map as MLMap } from "maplibre-gl";
import { FiletLayer } from "./filetLayer.ts";
import { SEUILS_NAVIRES, type NaviresData, carre, centreMaille, mailleEn, naviresGeoJSON, naviresHtml } from "./navires.ts";
import { encrePapier } from "./pollutants.ts";
import { NAVIRES_COULEURS } from "./territoire.ts";

const VIDE: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };
/** Emprise des eaux françaises de métropole */
export const EMPRISE_MERS: [number, number, number, number] = [-9.95, 41.2, 9.9, 51.6];

export type VueNavires = {
  /** `filet` : les cordes ; `plat` : une couleur par maille ; null : la couche est éteinte */
  montrer: (vue: "filet" | "plat" | null, d: NaviresData | undefined, surFondDuSite: boolean) => void;
  /** Maille sous un point de l'écran, en mer seulement ; -1 sinon */
  sous: (p: { x: number; y: number }) => number;
  /** Milieu des mailles, pour le viseur du clavier ; vide si la couche est éteinte */
  centres: () => [number, number][];
};

/** À appeler après le voile de la France détachée : la mer française reste au-dessus. */
export function poserNavires(map: MLMap): VueNavires {
  const papier = encrePapier();
  const eau = map.getStyle().layers.find((l) => /^water$/i.test(l.id) && l.type === "fill") as maplibregl.FillLayerSpecification | undefined;
  map.addSource("navires", { type: "geojson", data: VIDE });
  map.addSource("navires-maille", { type: "geojson", data: VIDE });
  if (eau)
    map.addLayer({
      id: "navires-eau",
      type: "fill",
      source: eau.source,
      "source-layer": eau["source-layer"],
      ...(eau.filter ? { filter: eau.filter } : {}),
      layout: { visibility: "none" },
      paint: { "fill-color": papier ? "#A6C9C8" : "#0C1B2B", "fill-antialias": false },
    });
  map.addLayer({
    id: "navires-plat",
    type: "fill",
    source: "navires",
    layout: { visibility: "none" },
    paint: {
      "fill-color": ["step", ["get", "v"], NAVIRES_COULEURS[0], ...SEUILS_NAVIRES.flatMap((s, i) => [s, NAVIRES_COULEURS[i + 1]])] as unknown as maplibregl.ExpressionSpecification,
      "fill-opacity": 0.92,
      "fill-antialias": false,
    },
  });
  let filet: FiletLayer | null = null;
  let voulu: Parameters<VueNavires["montrer"]> = [null, undefined, true];
  let pose: NaviresData | null = null;
  // la carte graphique ne sait pas dessiner le filet : la version à plat le remplace, hors du dessin en cours
  filet = new FiletLayer("filet", !papier, () => setTimeout(() => montrer(...voulu), 0));
  map.addLayer(filet);
  map.addLayer({
    id: "navires-maille",
    type: "line",
    source: "navires-maille",
    layout: { visibility: "none", "line-join": "round" },
    paint: { "line-color": papier ? "#1E2A30" : "#FFFFFF", "line-width": 1.6, "line-opacity": 0.85 },
  });

  function montrer(...args: typeof voulu) {
    voulu = args;
    const [vue, d, site] = args;
    const cordes = vue === "filet" && filet?.state !== "failed";
    if (vue && d && d !== pose) {
      pose = d;
      filet?.setDonnees(d);
      (map.getSource("navires") as GeoJSONSource | undefined)?.setData(naviresGeoJSON(d));
    }
    filet?.setVisible(cordes && !!d);
    const voir = (id: string, on: boolean) => map.getLayer(id) && map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
    voir("navires-plat", vue !== null && !cordes);
    voir("navires-maille", vue !== null);
    voir("navires-eau", vue !== null);
    // sur une image (satellite, cartes anciennes), l'eau garde son aspect : la couche ne sert qu'à reconnaître la mer
    if (map.getLayer("navires-eau")) map.setPaintProperty("navires-eau", "fill-opacity", site ? 1 : 0);
    if (!vue) quitter();
  }

  const sous: VueNavires["sous"] = (p) => {
    const [vue, d] = voulu;
    if (!vue || !d) return -1;
    // une maille de la côte déborde sur la terre : là, le clic vaut pour la commune (sans tuiles d'eau, on ne peut pas le savoir)
    const eau = { layers: ["navires-eau"] };
    if (map.getLayer("navires-eau") && !map.queryRenderedFeatures([p.x, p.y], eau).length && map.queryRenderedFeatures(eau).length) return -1;
    const { lng, lat } = map.unproject([p.x, p.y]);
    return mailleEn(d, lng, lat);
  };

  const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: "pp-popup", offset: 14 });
  let survolee = -1;
  let demande = 0;
  function quitter() {
    cancelAnimationFrame(demande);
    if (survolee < 0) return;
    survolee = -1;
    map.getCanvas().style.cursor = "";
    popup.remove();
    (map.getSource("navires-maille") as GeoJSONSource | undefined)?.setData(VIDE);
  }
  map.on("mousemove", (e) => {
    if (!voulu[0]) return;
    cancelAnimationFrame(demande);
    demande = requestAnimationFrame(() => {
      const i = sous(e.point);
      const d = voulu[1];
      // un site superposé (industrie, Seveso…) garde sa propre infobulle
      if (i < 0 || !d || (map.getCanvas().style.cursor === "pointer" && survolee < 0)) return quitter();
      if (i !== survolee) {
        popup.setHTML(naviresHtml(d, i, papier));
        (map.getSource("navires-maille") as GeoJSONSource | undefined)?.setData({ type: "Feature", geometry: carre(d.rows[i]), properties: {} });
      }
      survolee = i;
      map.getCanvas().style.cursor = "pointer";
      popup.setLngLat(e.lngLat).addTo(map);
    });
  });
  map.on("mouseout", quitter);
  return { montrer, sous, centres: () => (voulu[0] && voulu[1] ? voulu[1].rows.map(centreMaille) : []) };
}
