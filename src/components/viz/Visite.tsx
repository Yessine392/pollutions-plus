"use client";

import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { tuneBasemap } from "@/lib/basemap";
import type { Escale } from "@/lib/depviz";

maplibregl.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");
const STYLE =
  "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json";
const DUREE = 9000;

/** Visite guidée : la carte vole d'un record à l'autre, avec une légende par escale. */
export default function Visite({ escales }: { escales: Escale[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markers = useRef<maplibregl.Marker[]>([]);
  const [i, setI] = useState(-1); // -1 : vue d'ensemble
  const [play, setPlay] = useState(true);

  useEffect(() => {
    if (!ref.current) return;
    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: ref.current,
        style: STYLE,
        center: [2.4, 46.6],
        zoom: 4.6,
        attributionControl: { compact: true },
        dragRotate: false,
        pitchWithRotate: false,
      });
    } catch {
      return;
    }
    mapRef.current = map;
    map.on("load", () => tuneBasemap(map));
    markers.current = escales.map((e, j) => {
      const el = document.createElement("button");
      el.className = "pp-escale";
      el.style.setProperty("--c", e.couleur);
      el.setAttribute("aria-label", `${j + 1}. ${e.titre}`);
      el.textContent = String(j + 1);
      el.onclick = () => {
        setPlay(false);
        setI(j);
      };
      return new maplibregl.Marker({ element: el })
        .setLngLat([e.lon, e.lat])
        .addTo(map);
    });
    return () => {
      markers.current.forEach((m) => m.remove());
      map.remove();
      mapRef.current = null;
    };
  }, [escales]);

  // vol vers l'escale
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    markers.current.forEach((m, j) =>
      m.getElement().toggleAttribute("data-on", j === i),
    );
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const small = window.innerWidth < 640;
    if (i < 0)
      map.flyTo({
        center: [2.4, 46.6],
        zoom: small ? 4.2 : 4.8,
        duration: calm ? 0 : 2500,
      });
    else {
      const e = escales[i];
      map.flyTo({
        center: [e.lon, e.lat],
        zoom: small ? 9 : 10,
        speed: 0.9,
        curve: 1.7,
        offset: small ? [0, -80] : [180, 0],
        duration: calm ? 0 : undefined,
        essential: true,
      });
    }
  }, [i, escales]);

  // lecture automatique
  useEffect(() => {
    if (!play) return;
    const t = setTimeout(
      () => setI((x) => (x + 1 >= escales.length ? -1 : x + 1)),
      i < 0 ? 3500 : DUREE,
    );
    return () => clearTimeout(t);
  }, [i, play, escales.length]);

  const go = useCallback(
    (d: number) => {
      setPlay(false);
      setI((x) => Math.max(-1, Math.min(escales.length - 1, x + d)));
    },
    [escales.length],
  );
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
      if (e.key === " ") {
        e.preventDefault();
        setPlay((p) => !p);
      }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [go]);

  const e = i >= 0 ? escales[i] : null;
  return (
    <div className="fixed inset-0 bg-[#0b0f17] text-white">
      <div className="absolute inset-0">
        <div ref={ref} className="h-full w-full" />
      </div>
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center gap-3 p-4">
        <Link
          href="/visualisations"
          className="pointer-events-auto rounded-full bg-black/50 px-3 py-1.5 text-sm text-white/80 ring-1 ring-white/10 backdrop-blur hover:text-white"
        >
          ← Visualisations
        </Link>
        <div className="pointer-events-auto ml-auto flex gap-1 rounded-full bg-black/50 p-1 ring-1 ring-white/10 backdrop-blur">
          {escales.map((x, j) => (
            <button
              key={j}
              onClick={() => {
                setPlay(false);
                setI(j);
              }}
              aria-label={`Escale ${j + 1} : ${x.titre}`}
              className="h-2.5 w-2.5 rounded-full transition"
              style={{
                background: j === i ? x.couleur : "rgba(255,255,255,.25)",
                boxShadow: j === i ? `0 0 10px ${x.couleur}` : undefined,
              }}
            />
          ))}
        </div>
      </div>
      <div className="absolute bottom-4 left-4 right-4 max-w-md sm:bottom-8 sm:left-8 sm:right-auto">
        <div aria-live="polite" className="glass pp-panel rounded-3xl p-5">
          {e ? (
            <div key={i} className="pp-rise">
              <p className="pp-eyebrow" style={{ color: e.couleur }}>
                Escale {i + 1} sur {escales.length}
              </p>
              <h1 className="mt-1 text-2xl font-semibold pp-display">
                {e.titre}
              </h1>
              <p className="mt-1 text-sm text-white/80">{e.lieu}</p>
              <p
                className="mt-3 text-2xl font-semibold pp-num"
                style={{
                  color: e.couleur,
                  textShadow: `0 0 24px ${e.couleur}66`,
                }}
              >
                {e.valeur}
              </p>
              <p className="mt-3 text-sm leading-relaxed text-white/65">
                {e.texte}
              </p>
              <p className="mt-3 text-[11px] text-white/35">
                Source : {e.source}
              </p>
              <Link
                href={e.lien}
                className="mt-3 inline-block text-sm underline decoration-white/30 hover:text-white"
              >
                Voir le détail →
              </Link>
            </div>
          ) : (
            <div className="pp-rise">
              <p className="pp-eyebrow">Visite guidée</p>
              <h1 className="mt-1 text-2xl font-semibold pp-display">
                Les records de la carte
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-white/65">
                {escales.length} escales, chacune calculée à partir des
                dernières données publiques du site : rien n&apos;est choisi à
                la main, les records changent avec les mises à jour.
              </p>
            </div>
          )}
          <div className="mt-4 flex items-center gap-2">
            <button
              onClick={() => go(-1)}
              className="rounded-full bg-white/10 px-3 py-1.5 text-sm ring-1 ring-white/15 hover:bg-white/15"
              aria-label="Escale précédente"
            >
              ←
            </button>
            <button
              onClick={() => setPlay((p) => !p)}
              className="rounded-full bg-white px-4 py-1.5 text-sm font-medium text-slate-900 hover:bg-teal-100"
            >
              {play ? "Pause" : "Lecture"}
            </button>
            <button
              onClick={() => go(1)}
              className="rounded-full bg-white/10 px-3 py-1.5 text-sm ring-1 ring-white/15 hover:bg-white/15"
              aria-label="Escale suivante"
            >
              →
            </button>
            {play && (
              <span
                key={`${i}`}
                className="pp-escale-bar ml-2 h-0.5 flex-1 rounded-full bg-white/15"
                style={{ ["--d" as string]: `${i < 0 ? 3500 : DUREE}ms` }}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
