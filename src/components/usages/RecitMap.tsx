"use client";

import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef } from "react";

maplibregl.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");
const STYLE = "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json";

export type Etape = {
  vue: { center: [number, number]; zoom: number };
  robinet: "aucun" | "tous" | "detectes" | "depasse";
  nappes: boolean;
};

const fc = (pts: [number, number, number][]) => ({
  type: "FeatureCollection" as const,
  features: pts.map(([lon, lat, v]) => ({ type: "Feature" as const, properties: { v }, geometry: { type: "Point" as const, coordinates: [lon, lat] } })),
});

// Couleur selon le rapport à la limite (0,1 µg/L), alignée sur la vue eau de la carte
const COLOR: maplibregl.ExpressionSpecification = [
  "case",
  ["<=", ["get", "v"], 0],
  "#475569",
  ["<=", ["get", "v"], 0.05],
  "#38bdf8",
  ["<=", ["get", "v"], 0.1],
  "#fbbf24",
  "#f43f5e",
];

/** Carte fixe du récit : les calques changent avec l'étape lue. */
export default function RecitMap({ etape, robinet, nappes }: { etape: Etape; robinet: [number, number, number][]; nappes: [number, number, number][] }) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const ready = useRef(false);
  const last = useRef(etape);

  useEffect(() => {
    if (!ref.current) return;
    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: ref.current,
        style: STYLE,
        center: etape.vue.center,
        zoom: etape.vue.zoom - mobileShift(),
        interactive: false,
        attributionControl: { compact: true },
      });
    } catch {
      ref.current.innerHTML =
        '<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:rgba(255,255,255,.5);font-size:14px">La carte nécessite WebGL.</div>';
      return;
    }
    mapRef.current = map;
    map.on("load", () => {
      map.addSource("robinet", { type: "geojson", data: fc(robinet) });
      map.addSource("nappes", { type: "geojson", data: fc(nappes) });
      map.addLayer({
        id: "robinet-halo",
        type: "circle",
        source: "robinet",
        filter: [">", ["get", "v"], 0.1],
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, ["+", 8, ["*", 6, ["get", "v"]]], 9, ["+", 22, ["*", 10, ["get", "v"]]]],
          "circle-color": "#f43f5e",
          "circle-opacity": 0,
          "circle-blur": 1,
          "circle-opacity-transition": { duration: 900 },
        },
      });
      map.addLayer({
        id: "robinet",
        type: "circle",
        source: "robinet",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, ["case", [">", ["get", "v"], 0.1], 4, 1.6], 9, ["case", [">", ["get", "v"], 0.1], 9, 4]],
          "circle-color": COLOR,
          "circle-opacity": 0,
          "circle-opacity-transition": { duration: 900 },
          "circle-stroke-width": ["case", [">", ["get", "v"], 0.1], 1, 0],
          "circle-stroke-color": "#fff",
          "circle-stroke-opacity": 0,
          "circle-stroke-opacity-transition": { duration: 900 },
        },
      });
      map.addLayer({
        id: "nappes",
        type: "circle",
        source: "nappes",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, ["case", [">", ["get", "v"], 0.1], 4, 2], 9, ["case", [">", ["get", "v"], 0.1], 9, 5]],
          "circle-color": ["case", [">", ["get", "v"], 0.1], "#f43f5e", [">", ["get", "v"], 0], "#a78bfa", "#334155"],
          "circle-opacity": 0,
          "circle-opacity-transition": { duration: 900 },
        },
      });
      ready.current = true;
      apply(map, last.current, false);
    });
    return () => {
      ready.current = false;
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    last.current = etape;
    if (mapRef.current && ready.current) apply(mapRef.current, etape, true);
  }, [etape]);

  return (
    <div className="absolute inset-0">
      <div ref={ref} className="h-full w-full" />
    </div>
  );
}

function apply(map: maplibregl.Map, e: Etape, anim: boolean) {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const cam = { center: e.vue.center, zoom: e.vue.zoom - mobileShift() };
  if (anim && !reduce) map.flyTo({ ...cam, duration: 2200, essential: false });
  else map.jumpTo(cam);
  const show = e.robinet !== "aucun";
  const filter: maplibregl.FilterSpecification =
    e.robinet === "detectes" ? [">", ["get", "v"], 0] : e.robinet === "depasse" ? [">", ["get", "v"], 0.1] : ["has", "v"];
  map.setFilter("robinet", filter);
  map.setPaintProperty("robinet", "circle-opacity", show ? 0.9 : 0);
  map.setPaintProperty("robinet", "circle-stroke-opacity", show ? 0.8 : 0);
  map.setPaintProperty("robinet-halo", "circle-opacity", e.robinet === "depasse" ? 0.55 : 0);
  map.setPaintProperty("nappes", "circle-opacity", e.nappes ? 0.9 : 0);
}

// Sur téléphone, on recule d'un cran pour que la France tienne en largeur
function mobileShift() {
  return window.innerWidth < 640 ? 1.1 : 0;
}
