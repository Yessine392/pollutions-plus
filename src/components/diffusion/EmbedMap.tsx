"use client";

import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import { tuneBasemap } from "@/lib/basemap";
import { WATER, fmt, fmtMass, waterGradientCss, waterRamp } from "@/lib/pollutants";
import { periodeAnalyses } from "@/lib/fraicheur";
import { attribution } from "@/lib/sources";
import { EMBED_THEMES, type EmbedTheme } from "@/lib/embed";

maplibregl.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");
const STYLE = "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json";

const comIdNum = (code: string) => Number(code.replace("2A", "200").replace("2B", "201"));
const mix = (ramp: [number, [number, number, number]][], t: number) => {
  let i = 0;
  while (i < ramp.length - 2 && t > ramp[i + 1][0]) i++;
  const [t0, a] = ramp[i];
  const [t1, b] = ramp[i + 1];
  const u = Math.max(0, Math.min(1, (t - t0) / (t1 - t0)));
  return `rgb(${a.map((v, j) => Math.round(v + (b[j] - v) * u)).join(",")})`;
};

type Props = {
  theme: EmbedTheme;
  center: [number, number];
  zoom: number;
  insee?: string;
  titre?: string;
  legende: boolean;
  lien: string;
  /** Aperçu dans une page du site (fiche commune) : pas de cartouche titre, la page porte déjà le titre. */
  apercu?: boolean;
};

/** Carte intégrable : un thème, une vue, une légende, les crédits et un lien vers le site. */
export default function EmbedMap({ theme, center, zoom, insee, titre, legende, lien, apercu = false }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [stat, setStat] = useState<string | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!ref.current) return;
    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: ref.current,
        style: STYLE,
        ...(zoom < 5.5 && !insee ? { bounds: [-5.2, 41.3, 9.6, 51.1] as [number, number, number, number], fitBoundsOptions: { padding: 24 } } : { center, zoom }),
        minZoom: 3,
        maxZoom: 12,
        attributionControl: { compact: true, customAttribution: attribution(theme === "industrie" ? ["industrie"] : ["eau", "contours"]) },
        cooperativeGestures: true,
        locale: {
          "CooperativeGesturesHandler.WindowsHelpText": "Ctrl + molette pour zoomer",
          "CooperativeGesturesHandler.MacHelpText": "⌘ + molette pour zoomer",
          "CooperativeGesturesHandler.MobileHelpText": "Deux doigts pour déplacer la carte",
          "AttributionControl.ToggleAttribution": "Afficher les crédits",
        },
      });
    } catch {
      ref.current.innerHTML =
        '<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:rgba(255,255,255,.6);font-size:14px">La carte nécessite WebGL.</div>';
      return;
    }
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: "pp-embed-popup", maxWidth: "260px" });

    map.on("load", async () => {
      tuneBasemap(map);
      const firstSymbol = map.getStyle().layers?.find((l) => l.type === "symbol")?.id;
      try {
        if (theme === "industrie") {
          const d = await fetch("/data/industrie.json").then((r) => r.json());
          const c: string[] = d.columns;
          const at = (r: unknown[], k: string) => r[c.indexOf(k)];
          map.addSource("ind", {
            type: "geojson",
            data: {
              type: "FeatureCollection",
              features: d.rows.map((r: unknown[]) => ({
                type: "Feature",
                geometry: { type: "Point", coordinates: [at(r, "lon"), at(r, "lat")] },
                properties: { nom: at(r, "nom"), commune: at(r, "commune"), co2: (at(r, "co2") as number) || 0, pfas: (at(r, "pfas") as number) || 0 },
              })),
            },
          });
          const radius: maplibregl.ExpressionSpecification = ["interpolate", ["linear"], ["sqrt", ["get", "co2"]], 0, 2.5, 1000, 4, 20000, 10, 75000, 22];
          map.addLayer({ id: "ind-halo", type: "circle", source: "ind", paint: { "circle-radius": ["*", 2.2, radius], "circle-color": "#fb923c", "circle-opacity": 0.12, "circle-blur": 1 } }, firstSymbol);
          map.addLayer(
            {
              id: "ind",
              type: "circle",
              source: "ind",
              paint: {
                "circle-radius": radius,
                "circle-color": ["case", [">", ["get", "pfas"], 0], "#f43f5e", "#fb923c"],
                "circle-opacity": 0.8,
                "circle-stroke-color": "rgba(255,255,255,.6)",
                "circle-stroke-width": 0.6,
              },
            },
            firstSymbol,
          );
          setStat(`${d.rows.length.toLocaleString("fr-FR")} sites, déclarations ${d.annee ?? ""}`);
          map.on("mousemove", "ind", (e) => {
            const p = e.features?.[0]?.properties;
            if (!p) return;
            map.getCanvas().style.cursor = "pointer";
            popup
              .setLngLat(e.lngLat)
              .setHTML(`<strong>${esc(p.nom)}</strong><br>${esc(p.commune)}<br>CO₂ : ${fmtMass(p.co2)} par an${p.pfas > 0 ? `<br>PFAS : ${fmtMass(p.pfas)} par an` : ""}`)
              .addTo(map);
          });
          map.on("mouseleave", "ind", () => {
            map.getCanvas().style.cursor = "";
            popup.remove();
          });
        } else {
          const k = theme;
          const d = await fetch(`/api/v1/eau/${k}`).then((r) => r.json());
          const limit = WATER[k].limit;
          const rows: [string, string, number, number, number, number, string, number][] = d.communes;
          const bounds = [0, 0.1, 0.25, 0.5, 0.75, 1, 1.5, 2.5];
          const classes: number[][] = bounds.map(() => []);
          const byCode = new Map<string, (typeof rows)[number]>();
          let over = 0;
          for (const r of rows) {
            byCode.set(r[0], r);
            const ratio = r[4] / limit;
            if (ratio > 1) over++;
            let j = 0;
            while (j < bounds.length - 1 && ratio > bounds[j]) j++;
            classes[j].push(comIdNum(r[0]));
          }
          const fill: unknown[] = ["match", ["id"]];
          classes.forEach((ids, j) => {
            if (ids.length) fill.push(ids, mix(waterRamp(), j === 0 ? 0 : (bounds[j - 1] + bounds[j]) / 2));
          });
          fill.push("rgba(255,255,255,0.03)");
          map.addSource("com", {
            type: "vector",
            tiles: [`${window.location.origin}/data/geo/communes/{z}/{x}/{y}.pbf`],
            minzoom: 3,
            maxzoom: 8,
            bounds: [-5.2, 41.3, 9.6, 51.1],
          });
          map.addLayer(
            { id: "com-fill", type: "fill", source: "com", "source-layer": "commune", paint: { "fill-color": fill as maplibregl.ExpressionSpecification, "fill-opacity": 0.88, "fill-antialias": false } },
            firstSymbol,
          );
          map.addLayer(
            { id: "com-line", type: "line", source: "com", "source-layer": "commune", minzoom: 7, paint: { "line-color": "rgba(10,14,22,0.7)", "line-width": 0.4 } },
            firstSymbol,
          );
          // outre-mer : pas de tuiles de contours, un point par commune
          map.addSource("dom", {
            type: "geojson",
            data: {
              type: "FeatureCollection",
              features: rows
                .filter((r) => r[0].startsWith("97"))
                .map((r) => ({ type: "Feature", geometry: { type: "Point", coordinates: [r[2], r[3]] }, properties: { code: r[0], c: mix(waterRamp(), r[4] / limit) } })),
            },
          });
          map.addLayer({ id: "dom", type: "circle", source: "dom", paint: { "circle-radius": 5, "circle-color": ["get", "c"], "circle-stroke-color": "#0b0f17", "circle-stroke-width": 1 } });
          // d.communes : [code, nom, lon, lat, max, dernière valeur, date du dernier prélèvement, analyses]
          setDate(periodeAnalyses({ period: d.periode, derniere: rows.reduce((m, r) => (r[6] > m ? r[6] : m), "") || null }));
          setStat(`${over.toLocaleString("fr-FR")} communes au-dessus de la limite sur ${rows.length.toLocaleString("fr-FR")} analysées`);
          const show = (code: string, ll: maplibregl.LngLat) => {
            const r = byCode.get(code);
            const w = WATER[k];
            popup
              .setLngLat(ll)
              .setHTML(
                r
                  ? `<strong>${esc(r[1])}</strong><br>${w.short} : ${r[4] > 0 ? `${fmt(r[4], 3)} ${w.unit}` : "non détecté"}${r[4] > limit ? " · <span style='color:#fda4af'>au-dessus de la limite</span>" : ""}<br><span style="opacity:.6">${r[7]} analyse${r[7] > 1 ? "s" : ""} sur 12 mois</span>`
                  : "Pas d'analyse publiée sur 12 mois",
              )
              .addTo(map);
          };
          const codeOf = (f: maplibregl.MapGeoJSONFeature) => {
            const n = Number(f.id);
            if (n >= 200000) return (n >= 201000 ? "2B" : "2A") + String(n % 1000).padStart(3, "0");
            return String(n).padStart(5, "0");
          };
          map.on("mousemove", "com-fill", (e) => {
            const f = e.features?.[0];
            if (f) show(codeOf(f), e.lngLat);
          });
          map.on("mousemove", "dom", (e) => {
            const f = e.features?.[0];
            if (f) show(String(f.properties.code), e.lngLat);
          });
          for (const l of ["com-fill", "dom"]) map.on("mouseleave", l, () => popup.remove());
        }
        if (insee) {
          const r = await fetch(`/api/v1/communes?q=${insee}&limit=1`).then((x) => x.json());
          const c = r.communes?.[0];
          if (c) {
            const el = document.createElement("div");
            el.className = "pp-marker";
            el.title = c.nom;
            new maplibregl.Marker({ element: el }).setLngLat([c.lon, c.lat]).addTo(map);
          }
        }
      } catch {
        setErr("Les données n'ont pas pu être chargées.");
      }
    });
    return () => map.remove();
    // la carte est recréée par un rechargement de l'iframe quand les paramètres changent
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const t = EMBED_THEMES[theme];
  return (
    <div data-theme="sombre" className="absolute inset-0 overflow-hidden bg-[#070a12] text-white">
      <div className="absolute inset-0">
        <div ref={ref} className="h-full w-full" role="region" aria-label={`Carte : ${t.titre}`} />
      </div>
      <style>{`.maplibregl-ctrl-attrib{color:rgba(255,255,255,.6)!important;font-size:10px}`}</style>
      {!apercu && (
      <div className="absolute left-3 top-3 max-w-[calc(100%-4.5rem)] rounded-2xl bg-[#070a12]/85 px-3.5 py-2.5 ring-1 ring-white/10 backdrop-blur">
        <h1 className="text-sm font-semibold leading-snug sm:text-base">{titre || t.titre}</h1>
        <p className="text-[11px] text-white/60">{t.sous}</p>
        {stat && <p className="mt-0.5 text-[11px] font-medium text-teal-200/90">{stat}</p>}
        {date && <p className="mt-0.5 text-[11px] text-white/60">{date}</p>}
        <a href={lien} target="_blank" rel="noopener" className="mt-1.5 inline-block text-[11px] font-medium text-white hover:text-teal-200">
          Pollutions<span className="text-teal-300">+</span> · explorer la carte complète →
        </a>
      </div>
      )}
      {legende && (
        <div className="pointer-events-none absolute bottom-9 left-3 rounded-xl bg-[#070a12]/85 px-3 py-2 text-[10px] text-white/70 ring-1 ring-white/10 backdrop-blur">
          {theme === "industrie" ? (
            <div className="flex items-center gap-3">
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-full bg-orange-400" /> site déclarant
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-full bg-rose-500" /> rejette des PFAS
              </span>
            </div>
          ) : (
            <>
              <div className="h-2 w-44 rounded-full" style={{ background: waterGradientCss() }} />
              <div className="relative mt-1 h-3 w-44">
                <span className="absolute left-0">0</span>
                <span className="absolute left-[62%] -translate-x-1/2">limite</span>
                <span className="absolute right-0">×1,6 et +</span>
              </div>
            </>
          )}
        </div>
      )}
      {err && <p className="absolute inset-0 flex items-center justify-center text-sm text-white/60">{err}</p>}
    </div>
  );
}

function esc(s: unknown) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
