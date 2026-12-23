"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { encrePapier } from "@/lib/pollutants";
import { margeGauche } from "@/lib/panneau";
import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource, Map as MLMap, MapLayerMouseEvent } from "maplibre-gl";
import {
  ACCENT,
  COUCHE_DEP,
  type DepTendances,
  type Echelle,
  type France,
  MILIEUX,
  type PointAnime,
  REGIONS,
  type Zone,
  CHAMP_OK,
  CHAMP_RAYON,
  type SerieChamp,
  type TempsFichier,
  anneesDe,
  champA,
  decoderTemps,
  echelleChamp,
  comIdNum,
  degradeCss,
  depsOf,
  echelleDeps,
  echellePoints,
  expressionCouleur,
  fmtVal,
  isDep,
  lireParams,
  pointsDep,
  regionOf,
  valeurA,
  variation,
} from "@/lib/animation";
import Mosaique, { type DepGeo } from "./Mosaique";
import { FieldLayer } from "@/lib/fieldLayer";

const getMap = () => (window as unknown as { __carte?: MLMap }).__carte;
const PARAMS = ["anim", "zone", "pol", "focus", "de", "a"];
const VITESSES: [string, number][] = [
  ["Lent", 0.45],
  ["Normal", 0.9],
  ["Rapide", 1.8],
];
const MAX_POL = 6;

// Couches propres au mode animation, posées au-dessus de tout le reste et retirées à la fermeture
const LAYERS = ["anim-champ", "anim-dim", "anim-dep-fill", "anim-dep-line", "anim-com-fill", "anim-zone-line", "anim-pts-c"];
const SOURCES = ["anim-dim", "anim-dep", "anim-pts"];

function ensureLayers(map: MLMap) {
  if (!map.isStyleLoaded() && !map.getStyle()) return false;
  if (!map.getSource("anim-dim")) {
    map.addSource("anim-dim", {
      type: "geojson",
      data: {
        type: "Feature",
        properties: {},
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [-180, -85],
              [180, -85],
              [180, 85],
              [-180, 85],
              [-180, -85],
            ],
          ],
        },
      },
    });
  }
  if (!map.getLayer("anim-dim")) map.addLayer({ id: "anim-dim", type: "fill", source: "anim-dim", paint: { "fill-color": encrePapier() ? "#ece8df" : "#060912", "fill-opacity": 0.74 } });
  if (!map.getSource("anim-dep")) map.addSource("anim-dep", { type: "geojson", data: "/data/geo/departements.geojson", promoteId: "code" });
  if (!map.getLayer("anim-dep-fill"))
    map.addLayer({
      id: "anim-dep-fill",
      type: "fill",
      source: "anim-dep",
      paint: {
        "fill-color": ["case", ["boolean", ["feature-state", "on"], false], expressionCouleur(), encrePapier() ? "rgba(90,70,60,0.08)" : "rgba(255,255,255,0.035)"] as never,
        "fill-opacity": ["case", ["boolean", ["feature-state", "hors"], false], 0.25, ["boolean", ["feature-state", "hover"], false], 1, 0.9] as never,
      },
    });
  if (!map.getLayer("anim-dep-line"))
    map.addLayer({ id: "anim-dep-line", type: "line", source: "anim-dep", paint: { "line-color": encrePapier() ? "rgba(255,253,248,0.95)" : "rgba(6,9,18,0.85)", "line-width": ["interpolate", ["linear"], ["zoom"], 4, 0.4, 8, 1.2] as never } });
  // Robinet par commune : les tuiles communales déjà servies à la carte, coloriées par état
  if (map.getSource("communes-fr") && !map.getLayer("anim-com-fill"))
    map.addLayer({
      id: "anim-com-fill",
      type: "fill",
      source: "communes-fr",
      "source-layer": "commune",
      paint: {
        "fill-color": [
          "case",
          ["boolean", ["feature-state", "aon"], false],
          ["interpolate", ["linear"], ["coalesce", ["feature-state", "at"], 0], ...expressionCouleur().slice(3)],
          "rgba(0,0,0,0)",
        ] as never,
        "fill-opacity": ["case", ["boolean", ["feature-state", "aon"], false], 0.88, 0] as never,
        "fill-outline-color": encrePapier() ? "rgba(255,253,248,0.5)" : "rgba(6,9,18,0.5)",
      },
    });
  if (!map.getLayer("anim-zone-line"))
    map.addLayer({
      id: "anim-zone-line",
      type: "line",
      source: "anim-dep",
      filter: ["in", ["get", "code"], ["literal", []]],
      paint: { "line-color": encrePapier() ? "#2a1a28" : "rgba(255,255,255,0.85)", "line-width": 1.6 },
    });
  if (!map.getSource("anim-pts")) map.addSource("anim-pts", { type: "geojson", data: { type: "FeatureCollection", features: [] }, promoteId: "id" });
  if (!map.getLayer("anim-pts-c"))
    map.addLayer({
      id: "anim-pts-c",
      type: "circle",
      source: "anim-pts",
      paint: {
        "circle-radius": [
          "interpolate",
          ["linear"],
          ["zoom"],
          6,
          ["case", ["==", ["get", "kind"], "industrie"], ["coalesce", ["feature-state", "r"], 3], 4],
          10,
          ["case", ["==", ["get", "kind"], "industrie"], ["*", 1.5, ["coalesce", ["feature-state", "r"], 3]], 7],
        ] as never,
        "circle-color": expressionCouleur() as never,
        "circle-opacity": ["case", ["boolean", ["feature-state", "on"], false], 0.95, 0] as never,
        "circle-stroke-color": ["get", "accent"] as never,
        "circle-stroke-width": ["case", ["boolean", ["feature-state", "on"], false], 1.6, 1] as never,
        "circle-stroke-opacity": ["case", ["boolean", ["feature-state", "on"], false], 0.95, 0.3] as never,
      },
    });
  return true;
}

function removeLayers(map: MLMap) {
  try {
    for (const l of [...LAYERS].reverse()) if (map.getLayer(l)) map.removeLayer(l);
    for (const s of SOURCES) if (map.getSource(s)) map.removeSource(s);
    if (map.getSource("communes-fr")) map.removeFeatureState({ source: "communes-fr", sourceLayer: "commune" });
  } catch {}
}

function bbox(features: DepGeo[], codes: string[] | null): [number, number, number, number] | null {
  let b: [number, number, number, number] | null = null;
  for (const f of features) {
    if (codes ? !codes.includes(f.code) : f.code.startsWith("97")) continue;
    for (const ring of f.rings)
      for (const [x, y] of ring) {
        if (!b) b = [x, y, x, y];
        else {
          b[0] = Math.min(b[0], x);
          b[1] = Math.min(b[1], y);
          b[2] = Math.max(b[2], x);
          b[3] = Math.max(b[3], y);
        }
      }
  }
  return b;
}

function Sparkline({ annees, vals, de, a, y, accent }: { annees: number[]; vals: (number | null)[]; de: number; a: number; y: number; accent: string }) {
  const W = 132;
  const H = 30;
  const span = Math.max(1, a - de);
  const pts = annees.map((an, i) => [an, vals[i]] as const).filter(([an, v]) => an >= de && an <= a && v != null) as [number, number][];
  if (!pts.length) return <svg width={W} height={H} aria-hidden="true" />;
  const lo = Math.min(...pts.map((p) => p[1]));
  const hi = Math.max(...pts.map((p) => p[1]));
  const sx = (an: number) => 2 + ((an - de) / span) * (W - 4);
  const sy = (v: number) => H - 3 - (hi > lo ? ((v - lo) / (hi - lo)) * (H - 6) : (H - 6) / 2);
  // des segments séparés quand une année manque
  const segs: string[] = [];
  let cur = "";
  let prev: number | null = null;
  for (const [an, v] of pts) {
    cur += `${prev != null && an === prev + 1 ? "L" : cur ? " M" : "M"}${sx(an).toFixed(1)},${sy(v).toFixed(1)}`;
    prev = an;
  }
  segs.push(cur);
  const vy = valeurA(annees, vals, y);
  return (
    <svg width={W} height={H} aria-hidden="true" className="shrink-0 overflow-visible">
      <path d={segs.join("")} fill="none" stroke={accent} strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round" opacity={0.9} />
      <line x1={sx(y)} x2={sx(y)} y1={0} y2={H} stroke="color-mix(in srgb, var(--color-white) 35%, transparent)" strokeWidth={1} />
      {vy != null && <circle cx={sx(y)} cy={sy(vy)} r={3} fill="#fff" stroke={accent} strokeWidth={1.5} />}
    </svg>
  );
}

export default function Animation({ suggestion, depInitial, onClose }: { suggestion: string; depInitial?: string | null; onClose: () => void }) {
  const [fr, setFr] = useState<France | null>(null);
  const [geo, setGeo] = useState<DepGeo[] | null>(null);
  const [zone, setZone] = useState<Zone>(depInitial ? `d${depInitial}` : "FR");
  const [keys, setKeys] = useState<string[]>([suggestion]);
  const [focus, setFocus] = useState(suggestion);
  const [de, setDe] = useState<number | null>(null);
  const [a, setA] = useState<number | null>(null);
  const [y, setY] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [vitesse, setVitesse] = useState(1);
  const [boucle, setBoucle] = useState(true);
  // mouvement réduit demandé par le système : un saut par année plutôt qu'un fondu
  const [doux, setDoux] = useState(() => typeof window === "undefined" || !window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [mosaique, setMosaique] = useState(false);
  // rendu : champ continu (toutes les mesures de France, lissées) ou aplats par département / points
  const [champ, setChamp] = useState(true);
  const [champPanne, setChampPanne] = useState(false); // WebGL2 sans textures flottantes : pas de champ
  const [temps, setTemps] = useState<Record<string, { annees: number[]; series: SerieChamp[] } | "absent">>({});
  const fieldRef = useRef<FieldLayer | null>(null);
  const [depData, setDepData] = useState<Record<string, DepTendances | "absent">>({});
  const [replie, setReplie] = useState(() => typeof window !== "undefined" && window.innerWidth < 640);
  const yRef = useRef(0);
  const ready = useRef(false);

  // Données : séries nationales (≈ 260 Ko) et contours des départements (≈ 300 Ko), déjà en cache le plus souvent
  useEffect(() => {
    fetch("/data/tendances/france.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: France | null) => {
        if (!d) return;
        const p = lireParams(new URLSearchParams(window.location.search), d);
        if (p.zone) setZone(p.zone);
        if (p.keys) {
          setKeys(p.keys.slice(0, MAX_POL));
          setFocus(p.focus ?? p.keys[0]);
        }
        if (p.de) setDe(p.de);
        if (p.a) setA(p.a);
        setFr(d);
      })
      .catch(() => {});
    fetch("/data/geo/departements.geojson")
      .then((r) => (r.ok ? r.json() : null))
      .then((g: { features: { properties: { code: string; nom: string }; geometry: { type: string; coordinates: number[][][] | number[][][][] } }[] } | null) => {
        if (!g) return;
        setGeo(
          g.features.map((f) => ({
            code: f.properties.code,
            nom: f.properties.nom,
            rings: (f.geometry.type === "Polygon" ? [f.geometry.coordinates as number[][][]] : (f.geometry.coordinates as number[][][][])).map((p) => p[0] as [number, number][]),
          })),
        );
      })
      .catch(() => {});
  }, []);

  const dep = isDep(zone) ? zone.slice(1) : null;
  useEffect(() => {
    if (!dep || depData[dep]) return;
    fetch(`/data/tendances/dep/${dep}.json`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: DepTendances | null) => setDepData((prev) => ({ ...prev, [dep]: d ?? "absent" })))
      .catch(() => setDepData((prev) => ({ ...prev, [dep]: "absent" })));
  }, [dep, depData]);
  const depT = dep && depData[dep] && depData[dep] !== "absent" ? (depData[dep] as DepTendances) : null;

  // Période : années communes aux indicateurs choisis, sans l'année en cours (incomplète) par défaut
  const toutes = useMemo(() => (fr ? anneesDe(fr, keys) : []), [fr, keys]);
  const bornes = useMemo(() => {
    if (!fr || !toutes.length) return null;
    const partielle = fr.annee_partielle;
    const debuts = keys.map((k) => fr.indicateurs[k]?.annees[0]).filter((x): x is number => x != null);
    const fins = keys.map((k) => fr.indicateurs[k]?.annees.at(-1)).filter((x): x is number => x != null);
    let d0 = Math.max(...debuts);
    let f0 = Math.min(...fins);
    if (partielle && f0 === partielle && f0 - 1 > d0) f0 -= 1;
    if (f0 - d0 < 2) {
      d0 = toutes[0];
      f0 = toutes.at(-1)! === partielle && toutes.length > 2 ? partielle - 1 : toutes.at(-1)!;
    }
    return { d0, f0, min: toutes[0], max: toutes.at(-1)! };
  }, [fr, keys, toutes]);
  const deEff = bornes ? Math.max(bornes.min, Math.min(de ?? bornes.d0, bornes.max - 1)) : 0;
  const aEff = bornes ? Math.min(bornes.max, Math.max(a ?? bornes.f0, deEff + 1)) : 0;

  // L'année affichée reste dans la période choisie
  useEffect(() => {
    if (!bornes) return;
    const cur = yRef.current;
    if (cur < deEff || cur > aEff || !ready.current) {
      yRef.current = ready.current ? deEff : aEff;
      ready.current = true;
      setY(yRef.current);
    }
  }, [bornes, deEff, aEff]);

  // ── Ce que la carte doit dessiner ─────────────────────────────────────────
  const echelles = useMemo(() => {
    const out: Record<string, Echelle> = {};
    if (fr) for (const k of keys) if (fr.indicateurs[k]) out[k] = echelleDeps(fr.indicateurs[k]);
    return out;
  }, [fr, keys]);
  const points = useMemo<PointAnime[]>(() => (depT ? pointsDep(depT, keys) : []), [depT, keys]);
  const echPts = useMemo(() => {
    const out: Record<string, Echelle> = {};
    for (const k of keys) out[k] = echellePoints(k, points);
    return out;
  }, [keys, points]);
  // Au département : une seule couche de communes (le robinet choisi pour la carte, sinon le premier)
  const comKey = useMemo(() => {
    const rob = keys.filter((k) => COUCHE_DEP[k]?.kind === "communes");
    return rob.includes(focus) ? focus : (rob[0] ?? null);
  }, [keys, focus]);
  const ptsMax = useMemo(() => {
    const m: Record<string, number> = {};
    for (const p of points) if (COUCHE_DEP[p.ind]?.kind === "industrie") for (const v of p.vals) if (v != null) m[p.ind] = Math.max(m[p.ind] ?? 0, v);
    return m;
  }, [points]);

  const champDispo = CHAMP_OK.includes(focus) && !champPanne;
  const champOn = champ && champDispo;
  const tempsFocus = temps[focus] && temps[focus] !== "absent" ? (temps[focus] as { annees: number[]; series: SerieChamp[] }) : null;
  useEffect(() => {
    if (!champOn || temps[focus]) return;
    fetch(`/data/carte/temps/${focus}.json`)
      .then((r) => (r.ok ? r.json() : null))
      .then((f: TempsFichier | null) => setTemps((prev) => ({ ...prev, [focus]: f ? { annees: f.annees, series: decoderTemps(f) } : "absent" })))
      .catch(() => setTemps((prev) => ({ ...prev, [focus]: "absent" })));
  }, [champOn, focus, temps]);
  const echChamp = useMemo(() => (fr?.indicateurs[focus] ? echelleChamp(fr.indicateurs[focus].milieu) : null), [fr, focus]);

  const draw = useRef<(y: number) => void>(() => {});
  useLayoutEffect(() => {
    draw.current = (yy: number) => {
      const map = getMap();
      if (!map || !fr || !map.getSource("anim-dep")) return;
      const deps = depsOf(zone);
      const ind = fr.indicateurs[focus];
      const ech = echelles[focus];
      const enChamp = champOn && !!tempsFocus && !!echChamp;
      const f = fieldRef.current;
      if (f) {
        f.setVisible(enChamp);
        if (enChamp) f.setData(champA(tempsFocus!.series, tempsFocus!.annees, yy), echChamp!, CHAMP_RAYON[ind?.milieu ?? "robinet"] ?? 6);
      }
      if (geo)
        for (const f of geo) {
          const hors = deps ? !deps.includes(f.code) : false;
          let t: number | null = null;
          if (!dep && !enChamp && ind && ech && !hors) t = ech.t(valeurA(ind.annees, ind.zones[`d${f.code}`] ?? [], yy));
          map.setFeatureState({ source: "anim-dep", id: f.code }, { t, on: t != null, hors });
        }
      if (!dep) return;
      for (const p of points) {
        const v = valeurA(p.annees, p.vals, yy);
        const t = echPts[p.ind]?.t(v) ?? null;
        if (p.insee) {
          if (p.ind !== comKey || !map.getSource("communes-fr")) continue;
          // en champ, la pollution choisie est déjà dessinée par le champ
          const montre = t != null && !(enChamp && p.ind === focus);
          map.setFeatureState({ source: "communes-fr", sourceLayer: "commune", id: comIdNum(p.insee) }, { at: t, aon: montre });
        } else {
          const r = COUCHE_DEP[p.ind]?.kind === "industrie" && v != null ? 3 + 15 * Math.sqrt(v / (ptsMax[p.ind] || 1)) : 3;
          map.setFeatureState({ source: "anim-pts", id: p.id }, { t, on: t != null && !(enChamp && p.ind === focus), r });
        }
      }
    };
  });

  // Couches posées à l'ouverture, retirées à la fermeture ; reposées si le fond de carte change
  const [mapOk, setMapOk] = useState(0);
  useEffect(() => {
    let map = getMap();
    let stop = false;
    const tryAdd = () => {
      map = getMap();
      if (!map || stop) return;
      if (!map.getLayer("anim-dim") || !map.getLayer("anim-pts-c") || !map.getLayer("anim-champ")) {
        try {
          if (ensureLayers(map)) {
            if (!map.getLayer("anim-champ")) {
              fieldRef.current = new FieldLayer("anim-champ", 6, 6, () => setChampPanne(true));
              map.addLayer(fieldRef.current, "anim-dep-line");
            }
            setMapOk((n) => n + 1);
          }
        } catch {
          /* style pas encore prêt : on retente au prochain événement */
        }
      }
    };
    const id = setInterval(() => {
      map = getMap();
      if (map) {
        clearInterval(id);
        tryAdd();
        map.on("styledata", tryAdd);
        map.on("load", tryAdd);
      }
    }, 150);
    return () => {
      stop = true;
      clearInterval(id);
      const m = getMap();
      if (m) {
        m.off("styledata", tryAdd);
        m.off("load", tryAdd);
        removeLayers(m);
      }
    };
  }, []);

  // Points du département : un GeoJSON par passage (les couleurs, elles, changent par état)
  useEffect(() => {
    const map = getMap();
    const src = map?.getSource("anim-pts") as GeoJSONSource | undefined;
    if (!map || !src) return;
    src.setData({
      type: "FeatureCollection",
      features: points
        .filter((p) => p.lon != null && p.lat != null)
        .map((p) => ({
          type: "Feature" as const,
          id: p.id,
          properties: { id: p.id, ind: p.ind, nom: p.nom, kind: COUCHE_DEP[p.ind]?.kind ?? "", accent: ACCENT[fr?.indicateurs[p.ind]?.milieu ?? "air"] },
          geometry: { type: "Point" as const, coordinates: [p.lon!, p.lat!] },
        })),
    });
    if (map.getSource("communes-fr")) map.removeFeatureState({ source: "communes-fr", sourceLayer: "commune" });
    map.setFilter("anim-zone-line", ["in", ["get", "code"], ["literal", depsOf(zone) ?? []]]);
    if (map.getLayer("anim-dep-fill"))
      map.setPaintProperty("anim-dep-fill", "fill-opacity", dep ? 0 : ["case", ["boolean", ["feature-state", "hors"], false], 0.25, ["boolean", ["feature-state", "hover"], false], 1, 0.9]);
    draw.current(yRef.current);
  }, [points, zone, dep, mapOk, fr, comKey]);

  // Redessin quand l'année, l'indicateur ou le territoire changent (hors lecture : la boucle s'en charge)
  useEffect(() => {
    if (!playing) draw.current(y);
  }, [y, focus, zone, echelles, echPts, geo, mapOk, playing, comKey, champOn, tempsFocus, echChamp]);

  // Cadrage sur le territoire
  useEffect(() => {
    const map = getMap();
    if (!map || !geo) return;
    const b = bbox(geo, depsOf(zone));
    if (!b) return;
    const large = window.innerWidth >= 640;
    map.fitBounds(
      [
        [b[0], b[1]],
        [b[2], b[3]],
      ],
      { padding: { top: large ? 50 : 200, bottom: large ? 150 : 180, left: margeGauche(24), right: large ? 60 : 24 }, duration: 1100, maxZoom: 9.5 },
    );
  }, [zone, geo, mapOk]);

  // ── Lecture ──────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    let lastUi = 0;
    let pause = 0;
    const speed = VITESSES[vitesse][1];
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (pause > 0) {
        pause -= dt;
        if (pause <= 0) yRef.current = deEff;
      } else {
        let ny = yRef.current + dt * speed;
        if (ny >= aEff) {
          ny = aEff;
          if (boucle) pause = 1.4;
          else {
            yRef.current = ny;
            draw.current(ny);
            setY(ny);
            setPlaying(false);
            return;
          }
        }
        yRef.current = ny;
      }
      const shown = doux ? yRef.current : Math.floor(yRef.current + 1e-6);
      draw.current(shown);
      if (now - lastUi > 70) {
        lastUi = now;
        setY(yRef.current);
      }
      raf = requestAnimationFrame(tick);
    };
    if (yRef.current >= aEff) yRef.current = deEff;
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, vitesse, boucle, doux, deEff, aEff]);

  const anneeAff = Math.round(y);
  const yDraw = doux ? y : Math.floor(y + 1e-6);

  // ── Survol : nom et valeur de l'année affichée ────────────────────────────
  const hoverRef = useRef({ fr, focus, zone, points, anneeAff, comKey });
  useLayoutEffect(() => {
    hoverRef.current = { fr, focus, zone, points, anneeAff, comKey };
  });
  useEffect(() => {
    const map = getMap();
    if (!map || !map.getLayer("anim-pts-c")) return;
    const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: "pp-popup", offset: 10 });
    let hovered: string | number | null = null;
    const html = (titre: string, ligne: string) => {
      const el = document.createElement("div");
      const b = document.createElement("strong");
      b.textContent = titre;
      const p = document.createElement("div");
      p.textContent = ligne;
      p.style.opacity = "0.8";
      el.append(b, p);
      return el;
    };
    const onDep = (e: MapLayerMouseEvent) => {
      const h = hoverRef.current;
      const f = e.features?.[0];
      if (!f || !h.fr || isDep(h.zone)) return;
      const code = String(f.properties?.code);
      const deps = depsOf(h.zone);
      if (deps && !deps.includes(code)) return popup.remove();
      if (hovered != null && hovered !== code) map.setFeatureState({ source: "anim-dep", id: hovered }, { hover: false });
      hovered = code;
      map.setFeatureState({ source: "anim-dep", id: code }, { hover: true });
      const ind = h.fr.indicateurs[h.focus];
      const v = ind ? ind.zones[`d${code}`]?.[ind.annees.indexOf(h.anneeAff)] : null;
      popup
        .setLngLat(e.lngLat)
        .setDOMContent(html(String(f.properties?.nom ?? code), `${ind?.court ?? ""} en ${h.anneeAff} : ${ind && ind.annees.includes(h.anneeAff) ? fmtVal(v, ind) : "pas encore mesuré"}`))
        .addTo(map);
    };
    const offDep = () => {
      if (hovered != null) map.setFeatureState({ source: "anim-dep", id: hovered }, { hover: false });
      hovered = null;
      popup.remove();
    };
    const onPt = (e: MapLayerMouseEvent) => {
      const h = hoverRef.current;
      const f = e.features?.[0];
      if (!f || !h.fr) return;
      const p = h.points.find((x) => x.id === Number(f.properties?.id));
      const ind = p && h.fr.indicateurs[p.ind];
      if (!p || !ind) return;
      const i = p.annees.indexOf(h.anneeAff);
      map.getCanvas().style.cursor = "default";
      popup
        .setLngLat(e.lngLat)
        .setDOMContent(html(p.nom, `${ind.court} en ${h.anneeAff} : ${i < 0 || p.vals[i] == null ? "pas de mesure" : fmtVal(p.vals[i], ind, true)}`))
        .addTo(map);
    };
    const onCom = (e: MapLayerMouseEvent) => {
      const h = hoverRef.current;
      const f = e.features?.[0];
      if (!f || !h.fr || !h.comKey || !isDep(h.zone) || map.queryRenderedFeatures(e.point, { layers: ["anim-pts-c"] }).length) return;
      const st = map.getFeatureState({ source: "communes-fr", sourceLayer: "commune", id: f.id as number });
      if (!st?.aon) return popup.remove();
      const n = Number(f.id);
      const insee = n >= 200000 ? (n >= 201000 ? "2B" : "2A") + String(n % 1000).padStart(3, "0") : String(n).padStart(5, "0");
      const p = h.points.find((x) => x.insee === insee && x.ind === h.comKey);
      const ind = h.fr.indicateurs[h.comKey];
      const i = p ? p.annees.indexOf(h.anneeAff) : -1;
      popup
        .setLngLat(e.lngLat)
        .setDOMContent(
          html(
            String(f.properties?.nom ?? insee),
            `${ind.court}, ${COUCHE_DEP[h.comKey].libelle.replace(" par commune", "")} ${h.anneeAff} : ${p && i >= 0 && p.vals[i] != null ? fmtVal(p.vals[i], ind) : "pas de mesure"}`,
          ),
        )
        .addTo(map);
    };
    map.on("mousemove", "anim-dep-fill", onDep);
    map.on("mouseleave", "anim-dep-fill", offDep);
    map.on("mousemove", "anim-pts-c", onPt);
    map.on("mouseleave", "anim-pts-c", () => popup.remove());
    if (map.getLayer("anim-com-fill")) {
      map.on("mousemove", "anim-com-fill", onCom);
      map.on("mouseleave", "anim-com-fill", () => popup.remove());
    }
    return () => {
      map.off("mousemove", "anim-dep-fill", onDep);
      map.off("mouseleave", "anim-dep-fill", offDep);
      map.off("mousemove", "anim-pts-c", onPt);
      map.off("mousemove", "anim-com-fill", onCom);
      popup.remove();
    };
  }, [mapOk]);

  // ── Lien partageable ─────────────────────────────────────────────────────
  useEffect(() => {
    if (!fr) return;
    const q = new URLSearchParams(window.location.search);
    q.set("anim", "1");
    q.set("zone", zone);
    q.set("pol", keys.join(","));
    if (keys.length > 1) q.set("focus", focus);
    else q.delete("focus");
    if (de != null) q.set("de", String(deEff));
    else q.delete("de");
    if (a != null) q.set("a", String(aEff));
    else q.delete("a");
    window.history.replaceState(null, "", `?${q}`);
  }, [fr, zone, keys, focus, de, a, deEff, aEff]);
  const fermer = useCallback(() => {
    const q = new URLSearchParams(window.location.search);
    for (const p of PARAMS) q.delete(p);
    window.history.replaceState(null, "", `?${q}`);
    onClose();
  }, [onClose]);

  // Barre d'espace : lecture / pause (hors champs de saisie)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key === "Escape" && mosaique) setMosaique(false);
      if (e.key !== " " || (t && /INPUT|SELECT|TEXTAREA|BUTTON/.test(t.tagName))) return;
      e.preventDefault();
      setPlaying((p) => !p);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mosaique]);

  const toggle = (k: string) => {
    setPlaying(false);
    if (keys.includes(k)) {
      if (keys.length === 1) return;
      const next = keys.filter((x) => x !== k);
      setKeys(next);
      if (focus === k) setFocus(next[0]);
    } else {
      setKeys([...keys.slice(-(MAX_POL - 1)), k]);
      setFocus(k);
    }
  };

  const zoneNom = zone === "FR" ? "France" : zone.startsWith("r") ? (REGIONS[zone.slice(1)] ?? zone) : (fr?.noms[zone] ?? zone);
  const indFocus = fr?.indicateurs[focus];
  const echFocus = dep ? echPts[focus] : echelles[focus];
  const annees = bornes ? Array.from({ length: bornes.max - bornes.min + 1 }, (_, i) => bornes.min + i) : [];
  const partielle = fr?.annee_partielle ?? null;
  const notes = keys.map((k) => fr?.indicateurs[k]).filter((i) => i?.note && i.annees[0] <= aEff);
  const depVide = dep && depData[dep] === "absent";
  const depsTri = useMemo(() => (fr ? Object.entries(fr.noms).filter(([z]) => z.startsWith("d") && z !== "d99" && !["d975", "d977", "d978"].includes(z)) : []), [fr]);
  const sousTerr = dep ? `d${dep}` : null;

  return (
    <>
      {/* Panneau de réglages */}
      <section
        aria-label="Animer dans le temps"
        className="pp-volet glass pp-panel pp-rise pointer-events-auto left-3 right-3 top-3 z-20 flex max-h-[46dvh] flex-col gap-4 max-sm:absolute! max-sm:top-[max(0.625rem,env(safe-area-inset-top))]! max-sm:gap-2.5 sm:absolute overflow-y-auto overscroll-contain rounded-3xl p-4 sm:bottom-auto sm:left-5 sm:right-auto sm:top-5 sm:max-h-[calc(100dvh-10rem)] sm:w-[360px] sm:p-5"
        data-mode={indFocus?.milieu === "robinet" ? "eau" : indFocus?.milieu === "nappes" ? "rivieres" : indFocus?.milieu}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="pp-eyebrow max-sm:hidden">Mode animation</p>
            <h2 className="mt-0.5 text-[17px] leading-tight sm:text-xl font-semibold tracking-tight">Les pollutions, année après année</h2>
          </div>
          <div className="flex items-center gap-1">
            <button onClick={() => setReplie((r) => !r)} className="rounded-full bg-white/10 px-3 py-1.5 text-xs text-white/80 sm:hidden" aria-expanded={!replie}>
              {replie ? "Réglages" : "Réduire"}
            </button>
            <button onClick={fermer} className="-m-1 rounded-full p-2.5 text-white/70 hover:bg-white/10 hover:text-white" aria-label="Quitter le mode animation">
              <span aria-hidden="true">✕</span>
            </button>
          </div>
        </div>

        <div className={replie ? "hidden sm:contents" : "contents"}>
          <label className="block">
            <span className="pp-eyebrow">Territoire</span>
            <select
              value={zone}
              onChange={(e) => {
                setPlaying(false);
                setZone(e.target.value);
              }}
              className="mt-1.5 w-full rounded-xl bg-white/5 px-3 py-2 text-sm ring-1 ring-white/10 focus:outline-none focus:ring-2 focus:ring-white/40 [&>*]:bg-[var(--pp-bg-2)]"
            >
              <option value="FR">France entière (par département)</option>
              <optgroup label="Une région (ses départements)">
                {Object.entries(REGIONS).map(([c, n]) => (
                  <option key={c} value={`r${c}`}>
                    {n}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Un département (communes, stations, usines)">
                {depsTri.map(([z, n]) => (
                  <option key={z} value={z}>
                    {z.slice(1)} · {n}
                  </option>
                ))}
              </optgroup>
            </select>
            {zone.startsWith("r") && <span className="mt-1 block text-[11px] text-white/45">Choisissez un département pour voir chaque commune, station et usine.</span>}
            {dep && regionOf(dep) && REGIONS[regionOf(dep)!] && (
              <button onClick={() => setZone(`r${regionOf(dep)}`)} className="mt-1 text-[11px] text-white/55 underline decoration-white/25 hover:text-white">
                Voir toute la région {REGIONS[regionOf(dep)!]}
              </button>
            )}
          </label>
        </div>

        {/* Séries du territoire : chaque pollution choisie, sa courbe et sa valeur l'année affichée */}
        {fr && (
          <div>
            <div className="flex items-baseline justify-between">
              <p className="pp-eyebrow">{zoneNom}</p>
              {keys.length > 1 && !dep && (
                <button onClick={() => setMosaique(true)} className="text-[11px] text-white/60 underline decoration-white/25 hover:text-white">
                  Voir côte à côte
                </button>
              )}
            </div>
            {keys.length > 1 && (
              <p className="mt-0.5 text-[11px] text-white/40">
                {dep ? "Toutes s'affichent ensemble ; touchez une ligne pour colorer les communes." : "Touchez une ligne pour colorer la carte avec elle."}
              </p>
            )}
            <ul className="mt-1.5 space-y-1">
              {keys.map((k) => {
                const ind = fr.indicateurs[k];
                if (!ind) return null;
                const s = ind.zones[sousTerr ?? zone] ?? [];
                const i = ind.annees.indexOf(anneeAff);
                const varr = variation(ind.annees, s, Math.max(deEff, ind.annees[0]), Math.min(anneeAff, ind.annees.at(-1)!));
                const accent = ACCENT[ind.milieu];
                const active = k === focus;
                return (
                  <li key={k}>
                    <button
                      onClick={() => setFocus(k)}
                      aria-pressed={active}
                      className={`flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition ${active ? "bg-white/10 ring-1 ring-white/20" : "hover:bg-white/5"}`}
                      title={active ? "Colore la carte" : "Colorer la carte avec cette pollution"}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5 text-xs text-white/80">
                          <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: accent }} />
                          <span className="truncate">{ind.court}</span>
                        </span>
                        <span className="pp-num mt-0.5 block text-sm">
                          {i >= 0 ? fmtVal(s[i], ind) : <span className="text-white/40">pas mesuré en {anneeAff}</span>}
                          {varr != null && anneeAff > deEff && i >= 0 && (
                            <span className={`ml-1.5 text-[11px] ${varr > 0.5 ? "text-rose-300" : varr < -0.5 ? "text-emerald-300" : "text-white/45"}`}>
                              {varr > 0 ? "+" : ""}
                              {varr.toLocaleString("fr-FR", { maximumFractionDigits: Math.abs(varr) < 10 ? 1 : 0 })} % depuis {Math.max(deEff, ind.annees[0])}
                            </span>
                          )}
                        </span>
                      </span>
                      <Sparkline annees={ind.annees} vals={s} de={deEff} a={aEff} y={yDraw} accent={accent} />
                    </button>
                  </li>
                );
              })}
            </ul>
            {dep && (
              <p className="mt-2 text-[11px] leading-relaxed text-white/45">
                {depVide
                  ? "Pas de séries détaillées pour ce territoire."
                  : !depT
                    ? "Chargement des communes et des stations…"
                    : `${points.filter((p) => !p.insee).length.toLocaleString("fr-FR")} stations et sites, ${points.filter((p) => p.insee && p.ind === comKey).length.toLocaleString("fr-FR")} communes. Contour de couleur : la famille de pollution. Remplissage : la valeur de l'année.`}
              </p>
            )}
            {champOn && tempsFocus && (
              <p className={`mt-2 text-[11px] leading-relaxed text-white/45 ${replie ? "max-sm:hidden" : ""}`}>
                Champ lissé entre {tempsFocus.series.length.toLocaleString("fr-FR")} points de mesure de France, rapportés au repère. Un point mesuré seulement certaines années est comblé entre deux
                mesures (jusqu&apos;à 4 ans d&apos;écart) ; ailleurs, le champ s&apos;efface là où personne ne mesure.
              </p>
            )}
            {notes.map((ind) => (
              <p key={ind!.label} className="mt-2 text-[11px] leading-relaxed text-amber-100/60">
                <span className="text-amber-200/80">À lire avec prudence · </span>
                {ind!.note}
              </p>
            ))}
          </div>
        )}
        <div className={replie ? "hidden sm:contents" : "contents"}>
          <fieldset>
            <legend className="pp-eyebrow">Pollutions à animer · jusqu&apos;à {MAX_POL} ensemble</legend>
            <div className="mt-2 space-y-2.5">
              {MILIEUX.map((m) => (
                <div key={m.key}>
                  <p className="mb-1 flex items-center gap-1.5 text-[11px] text-white/50">
                    <span className="h-1.5 w-1.5 rounded-full" style={{ background: m.accent }} />
                    {m.titre}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {m.indicateurs
                      .filter((k) => fr?.indicateurs[k])
                      .map((k) => {
                        const ind = fr!.indicateurs[k];
                        const on = keys.includes(k);
                        return (
                          <button
                            key={k}
                            onClick={() => toggle(k)}
                            aria-pressed={on}
                            title={`${ind.label} · ${ind.annees[0]} à ${ind.annees.at(-1)}`}
                            className={`rounded-full px-2.5 py-1 text-xs ring-1 transition ${on ? "text-white" : "bg-white/[0.03] text-white/60 ring-white/10 hover:bg-white/10 hover:text-white"}`}
                            style={on ? { background: `${m.accent}33`, boxShadow: `inset 0 0 0 1px ${m.accent}` } : undefined}
                          >
                            {ind.court.replace(/ \((robinet|rivières|nappes|air|industrie)\)/, "")}
                            <span className="ml-1 text-[10px] text-white/40">{String(ind.annees[0]).slice(2)}→</span>
                          </button>
                        );
                      })}
                  </div>
                </div>
              ))}
            </div>
          </fieldset>

          {bornes && (
            <div>
              <p className="pp-eyebrow">Période</p>
              <div className="mt-1.5 flex items-center gap-2 text-sm">
                <label className="flex-1">
                  <span className="sr-only">Année de début</span>
                  <select
                    value={deEff}
                    onChange={(e) => {
                      setPlaying(false);
                      setDe(+e.target.value);
                    }}
                    className="w-full rounded-xl bg-white/5 px-3 py-2 ring-1 ring-white/10 [&>*]:bg-[var(--pp-bg-2)]"
                  >
                    {annees.slice(0, -1).map((an) => (
                      <option key={an} value={an}>
                        Début : {an}
                      </option>
                    ))}
                  </select>
                </label>
                <span className="text-white/40" aria-hidden="true">
                  →
                </span>
                <label className="flex-1">
                  <span className="sr-only">Année de fin</span>
                  <select
                    value={aEff}
                    onChange={(e) => {
                      setPlaying(false);
                      setA(+e.target.value);
                    }}
                    className="w-full rounded-xl bg-white/5 px-3 py-2 ring-1 ring-white/10 [&>*]:bg-[var(--pp-bg-2)]"
                  >
                    {annees
                      .filter((an) => an > deEff)
                      .map((an) => (
                        <option key={an} value={an}>
                          Fin : {an}
                          {an === partielle ? " (en cours)" : ""}
                        </option>
                      ))}
                  </select>
                </label>
              </div>
              {aEff === partielle && <p className="mt-1 text-[11px] text-amber-200/70">{partielle} n&apos;est pas terminée : ses chiffres portent sur une partie de l&apos;année.</p>}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="pp-eyebrow">Vitesse</span>
            <div className="pp-seg flex gap-0.5 rounded-xl p-0.5">
              {VITESSES.map(([l], i) => (
                <button key={l} onClick={() => setVitesse(i)} data-active={vitesse === i} aria-pressed={vitesse === i} className="pp-seg-btn rounded-lg px-2 py-1">
                  {l}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-1 text-white/65">
              <input type="checkbox" checked={boucle} onChange={(e) => setBoucle(e.target.checked)} className="accent-white" /> En boucle
            </label>
            <label className="flex items-center gap-1 text-white/65" title="Fondu entre deux années ; décoché : un saut par année">
              <input type="checkbox" checked={doux} onChange={(e) => setDoux(e.target.checked)} className="accent-white" /> Fondu
            </label>
          </div>
        </div>

        {!fr && <p className="text-sm text-white/55">Chargement des séries…</p>}
      </section>

      {/* Frise : lecture, année, curseur, légende */}
      {fr && bornes && (
        <div className={`pointer-events-none absolute inset-x-0 bottom-0 flex justify-center p-3 sm:p-5 sm:pl-[var(--pp-gauche)] ${mosaique ? "fixed z-50" : "z-20 xl:pr-[190px]"}`}>
          <div className="glass pp-rise pointer-events-auto w-full max-w-3xl rounded-2xl px-4 py-3">
            <div className="flex items-center gap-4">
              <button
                onClick={() => {
                  if (!playing && yRef.current >= aEff) {
                    yRef.current = deEff;
                    setY(deEff);
                  }
                  setPlaying((p) => !p);
                }}
                className="pp-play flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-base transition hover:scale-105"
                aria-label={playing ? "Pause" : `Lire de ${deEff} à ${aEff}`}
              >
                <span aria-hidden="true">{playing ? "❚❚" : "▶"}</span>
              </button>
              <p className="pp-num w-[4.5ch] shrink-0 text-3xl font-semibold tabular-nums tracking-tight sm:text-4xl" aria-live={playing ? "off" : "polite"}>
                {anneeAff}
              </p>
              <div className="min-w-0 flex-1">
                <input
                  type="range"
                  min={deEff}
                  max={aEff}
                  step={doux ? 0.01 : 1}
                  value={y}
                  aria-label="Année affichée"
                  aria-valuetext={String(anneeAff)}
                  onChange={(e) => {
                    setPlaying(false);
                    yRef.current = +e.target.value;
                    setY(+e.target.value);
                  }}
                  className="pp-range w-full"
                />
                <div className="relative mt-0.5 h-3 text-[10px] text-white/40">
                  {Array.from({ length: aEff - deEff + 1 }, (_, i) => deEff + i)
                    .filter((an, i, arr) => arr.length <= 12 || an % 5 === 0 || i === 0 || i === arr.length - 1)
                    .map((an) => (
                      <span key={an} className="absolute -translate-x-1/2" style={{ left: `${((an - deEff) / (aEff - deEff)) * 100}%` }}>
                        {an}
                      </span>
                    ))}
                </div>
              </div>
            </div>
            {indFocus && (
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <div className="pp-seg flex shrink-0 gap-0.5 rounded-xl p-0.5 text-[11px]" role="group" aria-label="Rendu de la carte">
                  <button
                    onClick={() => setChamp(true)}
                    disabled={!champDispo}
                    aria-pressed={champOn}
                    data-active={champOn}
                    title={
                      champDispo
                        ? "Champ continu lissé entre toutes les mesures de France"
                        : champPanne
                          ? "Votre navigateur ne sait pas dessiner le champ"
                          : "Pas de mesures par point pour cette pollution : choisissez l'eau ou l'air"
                    }
                    className="pp-seg-btn rounded-lg px-2.5 py-1 disabled:opacity-35"
                  >
                    Champ
                  </button>
                  <button onClick={() => setChamp(false)} aria-pressed={!champOn} data-active={!champOn} className="pp-seg-btn rounded-lg px-2.5 py-1">
                    {dep ? "Points" : "Départements"}
                  </button>
                </div>
                {champOn && echChamp ? (
                  <div className="flex min-w-[220px] flex-1 items-center max-sm:basis-full max-sm:flex-wrap max-sm:pb-3 gap-2 text-[10px] text-white/50">
                    <span className="truncate text-white/70 max-sm:basis-full sm:max-w-[40%]">
                      {indFocus.court} · {COUCHE_DEP[focus]?.libelle.replace(/ par .*/, "") ?? ""}
                      {!tempsFocus && " · chargement…"}
                    </span>
                    <span className="relative h-1.5 flex-1 rounded-full" style={{ background: echChamp.css }}>
                      {echChamp.labels.map((l, i) => (
                        <span key={l} className="absolute top-2 -translate-x-1/2 whitespace-nowrap" style={{ left: `${(i + 1) * 20}%` }}>
                          {l}
                        </span>
                      ))}
                    </span>
                    <span className="pp-num whitespace-nowrap">repère {fmtVal(COUCHE_DEP[focus] && "repere" in COUCHE_DEP[focus] ? COUCHE_DEP[focus].repere : null, indFocus)}</span>
                  </div>
                ) : echFocus ? (
                  <div className="flex min-w-[220px] flex-1 items-center max-sm:basis-full gap-3 text-[10px] text-white/50">
                    <span className="max-w-[45%] truncate text-white/70">
                      {indFocus.court}
                      {dep ? ` · ${COUCHE_DEP[focus]?.libelle ?? ""}` : " · par département"}
                    </span>
                    <span className="pp-num">{fmtVal(echFocus.lo, indFocus, dep != null && indFocus.milieu === "industrie")}</span>
                    <span className="relative h-1.5 flex-1 rounded-full" style={{ background: degradeCss() }}>
                      {echFocus.repere != null && echFocus.repere > echFocus.lo && echFocus.repere < echFocus.hi && (
                        <span
                          className="absolute -top-1 h-3.5 w-0.5 rounded bg-white"
                          title={`Repère : ${fmtVal(echFocus.repere, indFocus)}`}
                          style={{ left: `${(echFocus.t(echFocus.repere) ?? 0) * 100}%` }}
                        />
                      )}
                    </span>
                    <span className="pp-num">
                      {fmtVal(echFocus.hi, indFocus, dep != null && indFocus.milieu === "industrie")}
                      {echFocus.log ? " (log)" : ""}
                    </span>
                  </div>
                ) : null}
              </div>
            )}
          </div>
        </div>
      )}

      {mosaique && fr && geo && <Mosaique fr={fr} geo={geo} keys={keys} zone={zone} y={yDraw} annee={anneeAff} echelles={echelles} onClose={() => setMosaique(false)} />}
    </>
  );
}
