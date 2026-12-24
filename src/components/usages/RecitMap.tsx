"use client";

import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef } from "react";
import type { Couche, Etape, Grille, Pt } from "@/lib/recit-types";
import { creditsHtml } from "@/lib/sources";
import { STYLE_CARTO } from "@/lib/carto";

maplibregl.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");

export type { Etape };

const fc = (pts: Pt[]) => ({
  type: "FeatureCollection" as const,
  features: pts.map(([lon, lat, v]) => ({ type: "Feature" as const, properties: { v }, geometry: { type: "Point" as const, coordinates: [lon, lat] } })),
});

function colorExpr(c: Couche): maplibregl.ExpressionSpecification | string {
  if (!c.seuils.length) return c.couleurs[0];
  const e: unknown[] = ["case"];
  c.seuils.forEach((s, i) => e.push(["<=", ["get", "v"], s], c.couleurs[i]));
  e.push(c.couleurs[c.couleurs.length - 1]);
  return e as maplibregl.ExpressionSpecification;
}

/** Carte fixe des récits : les calques et le cadrage changent avec l'étape lue. */
export default function RecitMap({ etape, couches, grille }: { etape: Etape; couches: Couche[]; grille?: Grille }) {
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
        style: STYLE_CARTO,
        center: etape.vue.center,
        zoom: etape.vue.zoom - mobileShift(),
        interactive: false,
        attributionControl: { compact: true, ...(grille ? { customAttribution: creditsHtml(["no2_sat"]) } : {}) },
      });
    } catch {
      ref.current.innerHTML =
        '<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:rgba(255,255,255,.5);font-size:14px">La carte nécessite WebGL.</div>';
      return;
    }
    mapRef.current = map;
    let cancelled = false;
    map.on("load", async () => {
      // Grille satellite sous les points, sous les libellés du fond
      if (grille) {
        const img = await grilleImage(grille).catch(() => null);
        if (cancelled) return;
        if (img) {
          const firstSymbol = map.getStyle().layers.find((l) => l.type === "symbol")?.id;
          map.addSource("grille", { type: "image", url: img.url, coordinates: img.coords });
          map.addLayer(
            { id: "grille", type: "raster", source: "grille", paint: { "raster-opacity": 0, "raster-opacity-transition": { duration: 900 }, "raster-resampling": "linear" } },
            firstSymbol,
          );
        }
      }
      for (const c of couches) {
        const t = c.taille ?? 1;
        map.addSource(c.id, { type: "geojson", data: fc(c.pts) });
        map.addLayer({
          id: `${c.id}-halo`,
          type: "circle",
          source: c.id,
          filter: [">", ["get", "v"], c.fort],
          paint: {
            "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 10 * t, 9, 26 * t],
            "circle-color": c.couleurs[c.couleurs.length - 1],
            "circle-opacity": 0,
            "circle-blur": 1,
            "circle-opacity-transition": { duration: 900 },
          },
        });
        map.addLayer({
          id: c.id,
          type: "circle",
          source: c.id,
          paint: {
            "circle-radius": [
              "interpolate",
              ["linear"],
              ["zoom"],
              4,
              ["case", [">", ["get", "v"], c.fort], 3.6 * t, 1.6 * t],
              9,
              ["case", [">", ["get", "v"], c.fort], 9 * t, 4 * t],
            ],
            "circle-color": colorExpr(c),
            "circle-opacity": 0,
            "circle-opacity-transition": { duration: 900 },
            "circle-stroke-width": ["case", [">", ["get", "v"], c.fort], 1, 0],
            "circle-stroke-color": "#fff",
            "circle-stroke-opacity": 0,
            "circle-stroke-opacity-transition": { duration: 900 },
          },
        });
      }
      ready.current = true;
      apply(map, last.current, couches, false);
    });
    return () => {
      cancelled = true;
      ready.current = false;
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    last.current = etape;
    if (mapRef.current && ready.current) apply(mapRef.current, etape, couches, true);
  }, [etape, couches]);

  return (
    <div className="absolute inset-0">
      <div ref={ref} className="h-full w-full" />
    </div>
  );
}

function apply(map: maplibregl.Map, e: Etape, couches: Couche[], anim: boolean) {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const cam = { center: e.vue.center, zoom: e.vue.zoom - mobileShift(), padding: cardPadding() };
  if (anim && !reduce) map.flyTo({ ...cam, duration: 2200, essential: false });
  else map.jumpTo(cam);
  for (const c of couches) {
    const s = e.couches?.[c.id];
    const show = s !== undefined;
    map.setFilter(c.id, s == null ? ["has", "v"] : [">", ["get", "v"], s]);
    map.setPaintProperty(c.id, "circle-opacity", show ? 0.9 : 0);
    map.setPaintProperty(c.id, "circle-stroke-opacity", show ? 0.8 : 0);
    map.setPaintProperty(`${c.id}-halo`, "circle-opacity", show && e.halo === c.id ? 0.55 : 0);
  }
  if (map.getLayer("grille")) map.setPaintProperty("grille", "raster-opacity", e.grille ? 0.85 : 0);
}

// Sur grand écran, le texte occupe la gauche : on centre la carte sur la partie visible
function cardPadding() {
  const w = window.innerWidth;
  return { left: w >= 1024 ? Math.min(520, w * 0.4) : 0, top: 0, right: 0, bottom: 0 };
}

// Sur téléphone, on recule d'un cran pour que la France tienne en largeur
function mobileShift() {
  return window.innerWidth < 640 ? 1.1 : 0;
}

// ── Grille satellite → image ─────────────────────────────────────────────

const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mercY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const invMercY = (y: number) => (Math.atan(Math.exp(y)) * 360) / Math.PI - 90;

/**
 * Dessine la grille (mailles régulières en degrés) dans une image dont les lignes sont régulières en Mercator,
 * pour qu'elle tombe juste sur le fond de carte. Les valeurs sous le premier palier restent transparentes.
 */
async function grilleImage(g: Grille) {
  const d = (await (await fetch(g.url)).json()) as { lats: number[]; lons: number[]; values: (number | null)[] };
  const { lats, lons, values } = d;
  const W = lons.length;
  const dLat = Math.abs(lats[1] - lats[0]);
  const dLon = Math.abs(lons[1] - lons[0]);
  const north = Math.max(lats[0], lats[lats.length - 1]) + dLat / 2;
  const south = Math.min(lats[0], lats[lats.length - 1]) - dLat / 2;
  const west = lons[0] - dLon / 2;
  const east = lons[W - 1] + dLon / 2;
  const H = lats.length * 2;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const im = ctx.createImageData(W, H);
  const cols = g.couleurs.map(hex);
  const yN = mercY(north);
  const yS = mercY(south);
  const desc = lats[0] > lats[lats.length - 1];
  for (let y = 0; y < H; y++) {
    const lat = invMercY(yN + ((y + 0.5) / H) * (yS - yN));
    let row = Math.round((lat - lats[0]) / (desc ? -dLat : dLat));
    row = Math.max(0, Math.min(lats.length - 1, row));
    for (let x = 0; x < W; x++) {
      const v = values[row * W + x];
      const o = (y * W + x) * 4;
      if (v == null || v <= g.seuils[0]) continue;
      // interpolation entre paliers, opacité croissante
      let k = g.seuils.findIndex((s) => v <= s);
      if (k === -1) k = g.seuils.length;
      const a = Math.max(0, k - 1);
      const b = Math.min(cols.length - 1, k);
      const s0 = g.seuils[a];
      const s1 = g.seuils[Math.min(k, g.seuils.length - 1)];
      const f = s1 > s0 ? Math.min(1, Math.max(0, (v - s0) / (s1 - s0))) : 1;
      for (let i = 0; i < 3; i++) im.data[o + i] = cols[a][i] + (cols[b][i] - cols[a][i]) * f;
      im.data[o + 3] = Math.round(255 * Math.min(0.95, 0.15 + (0.8 * (a + f)) / Math.max(1, cols.length - 1)));
    }
  }
  ctx.putImageData(im, 0, 0);
  return {
    url: canvas.toDataURL("image/png"),
    coords: [
      [west, north],
      [east, north],
      [east, south],
      [west, south],
    ] as [[number, number], [number, number], [number, number], [number, number]],
  };
}
