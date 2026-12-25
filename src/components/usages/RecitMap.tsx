"use client";

import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef } from "react";
import { STYLE_CARTO } from "@/lib/carto";
import { EMPRISE, NUIT } from "@/lib/papier";
import type { Couche, Etape, Grille, Pt, Rendu, Repere } from "@/lib/recit-types";
import { creditsHtml, type SourceId } from "@/lib/sources";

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
export default function RecitMap({ etape, couches, grille, rendus }: { etape: Etape; couches: Couche[]; grille?: Grille; rendus?: Rendu[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const ready = useRef(false);
  const last = useRef(etape);
  const poses = useRef<maplibregl.Marker[]>([]);

  useEffect(() => {
    if (!ref.current) return;
    const sources = [...(grille ? (["no2_sat"] as const) : []), ...(rendus ?? []).map((id) => SOURCE_RENDU[id])];
    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: ref.current,
        style: STYLE_CARTO,
        center: etape.vue.center,
        zoom: etape.vue.zoom - recul(),
        interactive: false,
        attributionControl: { compact: true, ...(sources.length ? { customAttribution: creditsHtml(sources) } : {}) },
      });
    } catch {
      ref.current.innerHTML =
        '<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:rgba(255,255,255,.5);font-size:14px">La carte nécessite WebGL.</div>';
      return;
    }
    mapRef.current = map;
    let cancelled = false;
    map.on("load", async () => {
      nomsLisibles(map);
      if (rendus?.length) poserRendus(map, rendus);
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
      // les points passent sous les noms de lieux, qui restent lisibles même quand ils couvrent le pays
      const noms = map.getStyle().layers.find((l) => l.type === "symbol")?.id;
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
        }, noms);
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
        }, noms);
      }
      ready.current = true;
      apply(map, last.current, couches, false);
      poses.current = etiqueter(map, last.current, poses.current);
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
    if (!mapRef.current || !ready.current) return;
    apply(mapRef.current, etape, couches, true);
    poses.current = etiqueter(mapRef.current, etape, poses.current);
  }, [etape, couches]);

  return (
    <div className="pp-recit-carte absolute inset-0">
      <div ref={ref} className="h-full w-full" />
    </div>
  );
}

function apply(map: maplibregl.Map, e: Etape, couches: Couche[], anim: boolean) {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const cam = { center: e.vue.center, zoom: e.vue.zoom - recul(), padding: cardPadding() };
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
  if (map.getLayer("rendu-fond")) {
    map.setPaintProperty("rendu-fond", "background-opacity", e.rendu ? 1 : 0);
    for (const id of RENDUS) if (map.getLayer(`rendu-${id}`)) map.setPaintProperty(`rendu-${id}`, "raster-opacity", e.rendu === id ? (e.force ?? 1) : 0);
  }
  if (map.getLayer("grille")) map.setPaintProperty("grille", "raster-opacity", e.grille ? 0.85 : 0);
}

// ── Cartes en volume ─────────────────────────────────────────────────────

const RENDUS: Rendu[] = ["nuit", "artif-sombre"];
const SOURCE_RENDU = { nuit: "lumiere", "artif-sombre": "artif" } as const satisfies Record<Rendu, SourceId>;

/** Les noms du fond sont gris et fins : sur les lumières ou les points, il leur faut du blanc et un contour franc. */
function nomsLisibles(map: maplibregl.Map) {
  for (const l of map.getStyle().layers) {
    if (l.type !== "symbol" || !l.layout?.["text-field"]) continue;
    map.setPaintProperty(l.id, "text-color", "#f4f6fb");
    map.setPaintProperty(l.id, "text-halo-color", NUIT);
    map.setPaintProperty(l.id, "text-halo-width", 2);
    map.setPaintProperty(l.id, "text-halo-blur", 0.5);
  }
}

/** Un fond uni, de la couleur du bord des rendus, puis les rendus : le fond de carte disparaît dessous, ses noms restent dessus. */
function poserRendus(map: maplibregl.Map, rendus: Rendu[]) {
  const noms = map.getStyle().layers.find((l) => l.type === "symbol")?.id;
  const fondu = { duration: 900 };
  map.addLayer({ id: "rendu-fond", type: "background", paint: { "background-color": NUIT, "background-opacity": 0, "background-opacity-transition": fondu } }, noms);
  for (const id of rendus) {
    map.addSource(`rendu-${id}`, { type: "raster", tiles: [`${window.location.origin}/data/rendus/${id}/{z}/{x}/{y}.webp`], tileSize: 512, minzoom: 3, maxzoom: 8, bounds: EMPRISE, attribution: "Rendu © Pollutions+" });
    map.addLayer({ id: `rendu-${id}`, type: "raster", source: `rendu-${id}`, paint: { "raster-opacity": 0, "raster-opacity-transition": fondu, "raster-fade-duration": 200 } }, noms);
  }
}

/** Remplace les étiquettes de l'étape précédente ; celles qui en recouvriraient une déjà posée sont laissées de côté. */
function etiqueter(map: maplibregl.Map, e: Etape, avant: maplibregl.Marker[]) {
  avant.forEach((m) => m.remove());
  // places à l'arrivée du vol, en pixels
  const monde = 512 * 2 ** (e.vue.zoom - recul());
  const place = ([lon, lat]: Repere) => [(lon / 360) * monde, (-mercY(lat) / (2 * Math.PI)) * monde];
  const posees: Repere[] = [];
  for (const r of e.reperes ?? []) {
    const [x, y] = place(r);
    if (posees.every((p) => Math.abs(place(p)[0] - x) > 80 || Math.abs(place(p)[1] - y) > 60)) posees.push(r);
  }
  return posees.map(([lon, lat, lieu, valeur]) => {
    const el = document.createElement("div");
    el.className = "pointer-events-none flex flex-col items-center text-center leading-tight";
    const boite = document.createElement("div");
    boite.className = "rounded-lg bg-[#080c18]/75 px-2 py-1 text-[11px] text-white/75 ring-1 ring-white/15";
    const fort = document.createElement("b");
    fort.className = "block text-sm tabular-nums text-white";
    fort.textContent = valeur;
    boite.append(fort, lieu);
    const tige = document.createElement("div");
    tige.className = "h-4 w-px bg-white/60";
    el.append(boite, tige);
    return new maplibregl.Marker({ element: el, anchor: "bottom" }).setLngLat([lon, lat]).addTo(map);
  });
}

// Sur grand écran, le texte occupe la gauche : on centre la carte sur la partie visible ; ailleurs, le texte monte
// du bas, donc la carte se tient dans le haut de l'écran
const TEXTE = 500; // bord droit du bloc de texte, marge comprise (Recit.tsx)
const LARGEUR_PAYS = 660; // la France au zoom des vues d'ensemble, en pixels
function cardPadding() {
  const w = window.innerWidth;
  if (w >= 1024) return { left: TEXTE, top: 0, right: 0, bottom: 0 };
  return { left: 0, top: 0, right: 0, bottom: window.innerHeight * 0.3 };
}

// On recule pour que la France tienne en largeur : d'un cran sur téléphone, un peu à côté du texte sur un petit ordinateur
function recul() {
  const w = window.innerWidth;
  if (w < 640) return 1.1;
  return w >= 1024 ? Math.max(0, Math.log2(LARGEUR_PAYS / (w - TEXTE))) : 0;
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
