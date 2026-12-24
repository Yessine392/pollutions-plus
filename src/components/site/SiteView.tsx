"use client";

// Vue satellite d'un site (usine, sol pollué, data center ou tout point de la carte) :
// image aérienne haute définition, frise de dates (IGN 1950 → aujourd'hui, archives Esri, Sentinel-2),
// avant / après au séparateur, bâtiments cliquables, photos au sol (Panoramax, Commons) et webcams autour.
// Inspiré de l'inspecteur de God's Eye View (images récentes, avant/après, Street Level, caméras) et de la
// mini-carte satellite à chronologie de l'app « Carto Routes ».

import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource, Map as MLMap } from "maplibre-gl";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  anneesIgn,
  anneesWayback,
  eoxAnnees,
  ESRI_ACTUELLE,
  type Epoque,
  frise,
  IGN_ACTUELLE,
  paireParDefaut,
} from "@/lib/imagerie";
import { imagesRecentes } from "@/lib/gev/hls";
import { classerPhotos, espacer, photosAutour, type PhotoSol } from "@/lib/gev/panoramax";
import { splitKey, splitPointer, splitValueText } from "@/lib/gev/split";
import {
  type Batiment,
  type Bbox,
  batimentDuSite,
  Batiments,
  batimentsDans,
  boite,
  decrireBatiment,
  KIND_LABEL,
  type PhotoCommons,
  photosCommons,
  type Site,
  type Webcam,
  type WebcamsReponse,
  windyCarteUrl,
  type Zone,
  zoneDuSite,
  zoneProps,
  zonesAutour,
} from "@/lib/vueSite";
import { usePiege } from "@/lib/usePiege";

const STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {},
  layers: [{ id: "fond", type: "background", paint: { "background-color": "#0b0f19" } }],
};

const KIND_COLOR: Record<Epoque["kind"], string> = {
  "ign-hist": "#d6c7a1",
  ign: "#5eead4",
  wayback: "#93c5fd",
  esri: "#93c5fd",
  s2: "#86efac",
  hls: "#fda4af",
};
const KIND_NOM: Record<Epoque["kind"], string> = {
  "ign-hist": "IGN historique",
  ign: "IGN, 20 à 50 cm",
  wayback: "Esri (fond mondial et archives)",
  esri: "Esri actuel",
  s2: "Sentinel-2 annuel, 10 m",
  hls: "Sentinel-2 / Landsat récents, 30 m",
};

function setImagery(map: MLMap, e: Epoque, before?: string) {
  if (map.getLayer("img")) map.removeLayer("img");
  if (map.getSource("img")) map.removeSource("img");
  map.addSource("img", { type: "raster", tiles: [e.tiles], tileSize: 256, maxzoom: e.maxzoom, attribution: e.attribution });
  map.addLayer({ id: "img", type: "raster", source: "img", paint: { "raster-fade-duration": 180 } }, before && map.getLayer(before) ? before : undefined);
}

const nomZone = (z: Zone) => [z.nom, z.nom && z.nature !== "Usine" ? z.nature.toLowerCase() : z.nom ? null : (z.detail ?? z.nature)].filter(Boolean).join(" · ");

/** Usines et zones d'activité (BD TOPO) : voile léger et pointillés ; l'emprise du site en trait plein. */
function addZones(map: MLMap, interactif: boolean) {
  map.addSource("zones", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  if (interactif)
    map.addLayer({ id: "zones-fill", type: "fill", source: "zones", paint: { "fill-color": "#fbbf24", "fill-opacity": 0.05 } });
  map.addLayer({
    id: "zones-line",
    type: "line",
    source: "zones",
    paint: { "line-color": "#fcd34d", "line-width": 1.4, "line-opacity": 0.75, "line-dasharray": [3, 2] },
  });
  map.addLayer({
    id: "zones-site",
    type: "line",
    source: "zones",
    filter: ["==", ["get", "id"], ""],
    paint: { "line-color": "#fbbf24", "line-width": 3.5, "line-blur": 0.4 },
  });
}

/** Petit cône de 18 m dans la direction de la photo (repris de l'idée des cônes de séquence de God's Eye View). */
function cone(p: PhotoSol): GeoJSON.Feature {
  const cap = p.cap ?? 0;
  const m = 18;
  const pt = (ang: number) => {
    const a = ((cap + ang) * Math.PI) / 180;
    return [p.lon + (m * Math.sin(a)) / (111_320 * Math.cos((p.lat * Math.PI) / 180)), p.lat + (m * Math.cos(a)) / 111_320];
  };
  return {
    type: "Feature",
    properties: { id: p.id, pano: p.pano ? 1 : 0 },
    geometry: p.pano || p.cap == null ? { type: "Point", coordinates: [p.lon, p.lat] } : { type: "Polygon", coordinates: [[[p.lon, p.lat], pt(-28), pt(0), pt(28), [p.lon, p.lat]]] },
  };
}

// bouton clair et compact (pp-btn, hors couche Tailwind, imposerait ses marges)
const BTN = "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-white/95 font-medium text-slate-900 shadow-lg ring-1 ring-black/10 transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[rgb(var(--accent))]";

type Onglet = "batiment" | "sol" | "cameras";
type Visuel = { src: string; titre: string; credit: string; lien: string; lienTexte: string };

function visuelPhoto(p: PhotoSol): Visuel | null {
  const src = p.urls.sd ?? p.urls.hd ?? p.urls.thumb;
  if (!src) return null;
  return {
    src,
    titre: `Photo au sol${p.date ? ` du ${new Date(p.date).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}` : ""}`,
    credit: ["Panoramax", p.auteur ?? p.instance, p.licence].filter(Boolean).join(" · "),
    lien: p.lien,
    lienTexte: p.pano ? "Ouvrir la vue à 360° dans Panoramax" : "Ouvrir dans Panoramax (photos voisines)",
  };
}

function visuelCam(w: Webcam): Visuel | null {
  if (!w.image) return null;
  return { src: w.image, titre: w.titre, credit: "Webcams provided by windy.com", lien: w.timelapse ?? w.lien, lienTexte: "Voir la webcam et son accéléré sur Windy" };
}

export default function SiteView({ site, onClose }: { site: Site; onClose: () => void }) {
  const cadreRef = useRef<HTMLDivElement>(null);
  const aRef = useRef<HTMLDivElement>(null);
  const bRef = useRef<HTMLDivElement>(null);
  const mapA = useRef<MLMap | null>(null);
  const mapB = useRef<MLMap | null>(null);
  const vueRef = useRef<HTMLDivElement>(null);
  const visuelRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [pret, setPret] = useState(false);

  const [epoques, setEpoques] = useState<Epoque[]>(() => frise([IGN_ACTUELLE, ESRI_ACTUELLE], eoxAnnees()));
  const [chargement, setChargement] = useState({ ign: true, wb: true, hls: true });
  const [apres, setApres] = useState<Epoque>(IGN_ACTUELLE);
  const [avantChoisi, setAvant] = useState<Epoque | null>(null);
  const [compare, setCompare] = useState(false);
  const [cote, setCote] = useState<"avant" | "apres">("apres");
  const [split, setSplit] = useState(0.5);

  const [onglet, setOnglet] = useState<Onglet>("batiment");
  const [batiment, setBatiment] = useState<Batiment | null>(null);
  const [nbBat, setNbBat] = useState<number | null>(null);
  // usines et zones d'activité de la BD TOPO : l'emprise du site et ses voisines
  const [zones, setZones] = useState<Zone[] | null>(null);
  const [zoneSite, setZoneSite] = useState<Zone | null>(null);
  const [zoneSel, setZoneSel] = useState<Zone | null>(null);
  const api = useRef<{ chargerBat: (b: Bbox) => void; montrerZone: (z: Zone) => void; zoneDuSite: (z: Zone | null) => void } | null>(null);
  const [photos, setPhotos] = useState<(PhotoSol & { d: number; versSite: boolean })[] | null>(null);
  const [commons, setCommons] = useState<PhotoCommons[] | null>(null);
  const [cams, setCams] = useState<WebcamsReponse | null>(null);
  const [visuel, setVisuel] = useState<Visuel | null>(null);
  usePiege(vueRef);
  usePiege(visuelRef, !!visuel);
  // tant qu'aucune date « avant » n'est choisie : la plus ancienne image fine, une fois les années IGN connues
  const avant = avantChoisi ?? (chargement.ign ? null : (paireParDefaut(epoques)?.[0] ?? null));
  const [copie, setCopie] = useState(false);
  const [volet, setVolet] = useState(true);

  // ── cartes ──
  useEffect(() => {
    if (!aRef.current || !bRef.current) return;
    const common = {
      style: STYLE,
      center: [site.lon, site.lat] as [number, number],
      zoom: 17,
      maxZoom: 20,
      minZoom: 11,
      attributionControl: false as const,
      pitchWithRotate: false,
    };
    const a = new maplibregl.Map({ container: aRef.current, ...common });
    const b = new maplibregl.Map({ container: bRef.current, ...common, interactive: false });
    a.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-right");
    a.addControl(new maplibregl.NavigationControl({ showCompass: true, visualizePitch: false }), "top-right");
    mapA.current = a;
    mapB.current = b;
    const sync = () => b.jumpTo({ center: a.getCenter(), zoom: a.getZoom(), bearing: a.getBearing(), pitch: a.getPitch() });
    a.on("move", sync);

    a.on("load", () => {
      setImagery(a, IGN_ACTUELLE);
      addZones(a, true);
      a.addSource("bat", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      a.addLayer({
        id: "bat-fill",
        type: "fill",
        source: "bat",
        paint: {
          "fill-color": ["case", ["boolean", ["feature-state", "sel"], false], "rgba(251,146,60,0.28)", "rgba(255,255,255,0.001)"],
        },
      });
      a.addLayer({
        id: "bat-line",
        type: "line",
        source: "bat",
        paint: {
          "line-color": ["case", ["boolean", ["feature-state", "sel"], false], "#fb923c", ["==", ["get", "indus"], 1], "rgba(253,186,116,0.55)", "rgba(255,255,255,0.28)"],
          "line-width": ["case", ["boolean", ["feature-state", "sel"], false], 3, 0.8],
          "line-blur": ["case", ["boolean", ["feature-state", "sel"], false], 0.5, 0],
        },
      });
      a.addSource("photos", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      a.addLayer({
        id: "photos-cone",
        type: "fill",
        source: "photos",
        filter: ["==", ["geometry-type"], "Polygon"],
        paint: { "fill-color": "#38bdf8", "fill-opacity": 0.45, "fill-outline-color": "#e0f2fe" },
      });
      a.addLayer({
        id: "photos-pt",
        type: "circle",
        source: "photos",
        filter: ["==", ["geometry-type"], "Point"],
        paint: { "circle-color": "#38bdf8", "circle-radius": 5, "circle-stroke-color": "#e0f2fe", "circle-stroke-width": 1.5 },
      });
      a.addSource("cams", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      a.addLayer({
        id: "cams",
        type: "circle",
        source: "cams",
        paint: { "circle-color": "#f472b6", "circle-radius": 6, "circle-stroke-color": "#fff", "circle-stroke-width": 1.5 },
      });
      // le site lui-même
      const el = document.createElement("div");
      el.className = "pp-site-pin";
      new maplibregl.Marker({ element: el }).setLngLat([site.lon, site.lat]).addTo(a);
      setPret(true);
    });
    b.on("load", () => {
      sync();
      addZones(b, false);
      // contours et repère aussi sur l'image « avant » : on suit le même bâtiment d'une date à l'autre
      b.addSource("bat", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      b.addLayer({
        id: "bat-line",
        type: "line",
        source: "bat",
        paint: {
          "line-color": ["case", ["boolean", ["feature-state", "sel"], false], "#fb923c", ["==", ["get", "indus"], 1], "rgba(253,186,116,0.5)", "rgba(255,255,255,0.25)"],
          "line-width": ["case", ["boolean", ["feature-state", "sel"], false], 3, 0.8],
        },
      });
      const el = document.createElement("div");
      el.className = "pp-site-pin";
      new maplibregl.Marker({ element: el }).setLngLat([site.lon, site.lat]).addTo(b);
    });

    let selId: number | null = null;
    const etat = (id: number, sel: boolean) => {
      for (const m of [a, b]) if (m.getSource("bat")) m.setFeatureState({ source: "bat", id }, { sel });
    };
    const select = (f: GeoJSON.Feature | null | undefined) => {
      if (selId != null) etat(selId, false);
      selId = f?.id != null ? Number(f.id) : null;
      if (selId != null) etat(selId, true);
      setBatiment(f ? (f.properties as unknown as Batiment) : null);
    };

    // Bâtiments : chargés autour du site, puis partout où l'on se déplace (zoom 15 et plus)
    const reg = new Batiments();
    let enCours = 0;
    let auto = false;
    const chargerBat = (bbox: Bbox) => {
      if (reg.dejaCharge(bbox) || enCours > 2) return;
      enCours++;
      batimentsDans(bbox)
        .then((fc) => {
          reg.ajouter(fc, bbox);
          const data = reg.collection;
          for (const m of [a, b]) (m.getSource("bat") as GeoJSONSource | undefined)?.setData(data);
          setNbBat(data.features.length);
          if (!auto) {
            const f = batimentDuSite(data, site.lat, site.lon);
            if (f) {
              auto = true;
              select(f);
            }
          }
        })
        .catch(() => setNbBat((n) => n ?? 0))
        .finally(() => enCours--);
    };
    const vue = (): Bbox => {
      const bb = a.getBounds();
      return [bb.getWest(), bb.getSouth(), bb.getEast(), bb.getNorth()];
    };
    let t: ReturnType<typeof setTimeout> | undefined;
    a.on("moveend", () => {
      clearTimeout(t);
      t = setTimeout(() => {
        if (a.getZoom() >= 15) chargerBat(vue());
      }, 350);
    });
    const montrerZone = (z: Zone) => {
      a.fitBounds([[z.bbox[0], z.bbox[1]], [z.bbox[2], z.bbox[3]]], { padding: { top: 90, bottom: 150, left: 40, right: 40 }, maxZoom: 17.5, duration: 900 });
    };
    const marquerZone = (z: Zone | null) => {
      for (const m of [a, b]) if (m.getLayer("zones-site")) m.setFilter("zones-site", ["==", ["get", "id"], z?.id ?? ""]);
    };
    api.current = { chargerBat, montrerZone, zoneDuSite: marquerZone };

    a.on("click", (e) => {
      const ph = a.queryRenderedFeatures(e.point, { layers: ["photos-cone", "photos-pt", "cams"].filter((l) => a.getLayer(l)) })[0];
      if (ph) {
        window.dispatchEvent(new CustomEvent("pp-site-media", { detail: { layer: ph.layer.id, id: ph.properties?.id } }));
        return;
      }
      const f = a.queryRenderedFeatures(e.point, { layers: a.getLayer("bat-fill") ? ["bat-fill"] : [] })[0];
      select(f ?? null);
      const z = a.queryRenderedFeatures(e.point, { layers: a.getLayer("zones-fill") ? ["zones-fill"] : [] })[0];
      setZoneSel(z ? zoneProps(z) : null);
      if (f || z) setOnglet("batiment");
    });
    a.on("mousemove", (e) => {
      const hit = a.queryRenderedFeatures(e.point, { layers: ["bat-fill", "zones-fill", "photos-cone", "photos-pt", "cams"].filter((l) => a.getLayer(l)) }).length;
      a.getCanvas().style.cursor = hit ? "pointer" : "";
    });
    return () => {
      clearTimeout(t);
      api.current = null;
      a.remove();
      b.remove();
      mapA.current = null;
      mapB.current = null;
    };
  }, [site.lat, site.lon, site.nom]);

  // ── image affichée ──
  useEffect(() => {
    const a = mapA.current;
    if (!pret || !a) return;
    setImagery(a, apres, "zones-fill");
  }, [apres, pret]);
  useEffect(() => {
    const b = mapB.current;
    if (!b || !avant || !compare) return;
    const go = () => setImagery(b, avant, "zones-line");
    if (b.isStyleLoaded()) go();
    else b.once("load", go);
  }, [avant, compare]);

  // ── dates disponibles ──
  useEffect(() => {
    const ctrl = new AbortController();
    const add = (l: Epoque[]) => setEpoques((prev) => frise(prev, l));
    anneesIgn(site.lat, site.lon, undefined, ctrl.signal)
      .then(add)
      .catch(() => {})
      .finally(() => !ctrl.signal.aborted && setChargement((c) => ({ ...c, ign: false })));
    anneesWayback(site.lat, site.lon, undefined, ctrl.signal)
      .then(add)
      .catch(() => {})
      .finally(() => !ctrl.signal.aborted && setChargement((c) => ({ ...c, wb: false })));
    imagesRecentes(site.lat, site.lon, 8, ctrl.signal)
      .then(add)
      .catch(() => {})
      .finally(() => !ctrl.signal.aborted && setChargement((c) => ({ ...c, hls: false })));
    return () => ctrl.abort();
  }, [site.lat, site.lon]);

  // ── bâtiments, photos, webcams ──
  useEffect(() => {
    if (!pret) return;
    const ctrl = new AbortController();
    const a = mapA.current!;
    api.current?.chargerBat(boite(site.lat, site.lon, 350));
    zonesAutour(site.lat, site.lon, ctrl.signal)
      .then((fc) => {
        for (const m of [a, mapB.current]) {
          const go = () => (m?.getSource("zones") as GeoJSONSource | undefined)?.setData(fc);
          if (m?.getSource("zones")) go();
          else m?.once("load", go);
        }
        const zs = fc.features.map(zoneProps).sort((x, y) => x.d - y.d);
        setZones(zs);
        const z = zoneDuSite(zs, site.nom, site.details?.[0]);
        setZoneSite(z);
        api.current?.zoneDuSite(z);
        if (z) {
          // l'emprise entière à l'écran, et ses bâtiments s'il n'est pas trop grand
          const larg = (z.bbox[2] - z.bbox[0]) * 111_320 * Math.cos((site.lat * Math.PI) / 180);
          const haut = (z.bbox[3] - z.bbox[1]) * 111_320;
          if (larg > 250 || haut > 250) api.current?.montrerZone(z);
          if (larg < 2500 && haut < 2500) api.current?.chargerBat(z.bbox);
        }
      })
      .catch(() => setZones([]));
    photosAutour(site.lat, site.lon, 400, ctrl.signal)
      .then((l) => {
        const list = espacer(classerPhotos(l, site), 20, 30);
        setPhotos(list);
        (a.getSource("photos") as GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features: list.map(cone) });
      })
      .catch(() => setPhotos([]));
    photosCommons(site.lat, site.lon, ctrl.signal)
      .then(setCommons)
      .catch(() => setCommons([]));
    fetch(`/api/webcams?lat=${site.lat.toFixed(4)}&lon=${site.lon.toFixed(4)}&r=20`, { signal: ctrl.signal })
      .then((r) => r.json() as Promise<WebcamsReponse>)
      .then((c) => {
        setCams(c);
        (a.getSource("cams") as GeoJSONSource | undefined)?.setData({
          type: "FeatureCollection",
          features: c.webcams.map((w) => ({ type: "Feature", properties: { id: w.id }, geometry: { type: "Point", coordinates: [w.lon, w.lat] } })),
        });
      })
      .catch(() => setCams({ cle: false, webcams: [] }));
    return () => ctrl.abort();
  }, [pret, site]);

  const ouvrirPhoto = (p: PhotoSol) => {
    const v = visuelPhoto(p);
    if (v) setVisuel(v);
  };
  const ouvrirCam = (w: Webcam) => {
    const v = visuelCam(w);
    if (v) setVisuel(v);
    else window.open(w.lien, "_blank", "noopener");
  };

  // clic sur un cône de photo ou une webcam dans la carte
  useEffect(() => {
    const h = (e: Event) => {
      const { layer, id } = (e as CustomEvent).detail as { layer: string; id: string };
      if (layer === "cams") {
        const w = cams?.webcams.find((x) => x.id === String(id));
        const v = w && visuelCam(w);
        if (v) setVisuel(v);
        else if (w) window.open(w.lien, "_blank", "noopener");
        setOnglet("cameras");
      } else {
        const p = photos?.find((x) => x.id === String(id));
        const v = p && visuelPhoto(p);
        if (v) setVisuel(v);
        setOnglet("sol");
      }
    };
    window.addEventListener("pp-site-media", h);
    return () => window.removeEventListener("pp-site-media", h);
  }, [cams, photos]);

  // Échap ferme l'image ouverte, puis la vue
  // le titre prend le focus à l'ouverture seulement (onClose change à chaque rendu de la carte)
  useEffect(() => {
    titleRef.current?.focus();
  }, []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (visuel) setVisuel(null);
      else onClose();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [visuel, onClose]);

  useEffect(() => {
    // la carte B suit la taille du cadre (le volet latéral change la largeur)
    const t = setTimeout(() => {
      mapA.current?.resize();
      mapB.current?.resize();
    }, 320);
    return () => clearTimeout(t);
  }, [volet, compare]);

  const choisir = (e: Epoque) => {
    if (compare && cote === "avant") setAvant(e);
    else setApres(e);
  };
  const activerCompare = () => {
    if (!compare && !avant) {
      const p = paireParDefaut(epoques);
      if (p) setAvant(p[0]);
    }
    setCompare((c) => !c);
    setCote("avant");
  };

  // la poignée est posée dans le cadre des cartes : sa boîte sert de référence
  const pointer = useMemo(() => splitPointer((el) => el?.parentElement?.getBoundingClientRect(), setSplit), []);
  const enCours = chargement.ign || chargement.wb || chargement.hls;
  const actif = compare && cote === "avant" ? avant : apres;

  const partager = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopie(true);
      setTimeout(() => setCopie(false), 1800);
    } catch {}
  };

  const nbIgn = epoques.filter((e) => e.kind === "ign" || e.kind === "ign-hist").length - 1;

  return (
    <div
      ref={vueRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="pp-site-title"
      className="pp-fade fixed inset-0 z-40 flex bg-[#070a12] text-white"
      style={{ ["--accent" as string]: "251 146 60" }}
    >
      <div className="relative min-w-0 flex-1">
        {/* cartes : A interactive (après), B par-dessus, coupée par le séparateur (avant) */}
        <div ref={cadreRef} className="absolute inset-0">
          {/* MapLibre pose position: relative sur son conteneur : la carte va dans une boîte positionnée */}
          <div className="absolute inset-0">
            <div ref={aRef} className="h-full w-full" />
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{ clipPath: `inset(0 ${(1 - split) * 100}% 0 0)`, visibility: compare && avant ? "visible" : "hidden" }}
          >
            <div ref={bRef} className="h-full w-full" />
          </div>
          {compare && avant && (
            <>
              <div className="pointer-events-none absolute inset-y-0 w-px bg-white/90 shadow-[0_0_12px_rgba(0,0,0,.6)]" style={{ left: `${split * 100}%` }} />
              <button
                type="button"
                role="slider"
                aria-label="Séparateur avant / après"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(split * 100)}
                aria-valuetext={splitValueText(split, avant.label, apres.label)}
                className="absolute top-1/2 z-10 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 touch-none items-center justify-center rounded-full bg-white text-slate-900 shadow-xl ring-4 ring-black/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[rgb(var(--accent))]"
                style={{ left: `${split * 100}%` }}
                {...pointer}
                onKeyDown={(e) => {
                  const v = splitKey(split, e.key, e.shiftKey);
                  if (v != null) {
                    e.preventDefault();
                    setSplit(v);
                  }
                }}
              >
                <span aria-hidden="true" className="text-sm font-semibold">
                  ‹›
                </span>
              </button>
              <span className="pointer-events-none absolute left-3 top-24 rounded-full bg-black/60 px-3 py-1 text-xs font-medium backdrop-blur sm:top-28">
                Avant · {avant.label}
              </span>
              <span className="pointer-events-none absolute right-14 top-24 rounded-full bg-black/60 px-3 py-1 text-xs font-medium backdrop-blur sm:top-28">
                Après · {apres.label}
              </span>
            </>
          )}
        </div>

        {/* en-tête */}
        <header className="pointer-events-none absolute inset-x-0 top-0 flex items-start gap-3 bg-gradient-to-b from-black/70 to-transparent p-3 pr-14 sm:p-4 sm:pr-16">
          <button type="button" onClick={onClose} className={`${BTN} pointer-events-auto shrink-0 px-3 py-1.5 text-sm`}>
            <span aria-hidden="true">←</span> Carte
          </button>
          <div className="min-w-0">
            <p className="pp-eyebrow">{KIND_LABEL[site.kind]}</p>
            <h2 id="pp-site-title" ref={titleRef} tabIndex={-1} className="pp-display truncate text-2xl leading-tight outline-none sm:text-3xl">
              {site.nom}
            </h2>
            {site.details && site.details.length > 0 && <p className="truncate text-xs text-white/65">{site.details.join(" · ")}</p>}
          </div>
        </header>

        {/* frise des dates */}
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/55 to-transparent px-3 pb-3 pt-10 sm:px-4">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <button type="button" className="pp-chip" data-active={compare} aria-pressed={compare} onClick={activerCompare}>
              Avant / après
            </button>
            {compare && (
              <div className="pp-seg flex rounded-xl p-0.5 text-xs" role="group" aria-label="Date à choisir">
                {(["avant", "apres"] as const).map((c) => (
                  <button key={c} type="button" className="pp-seg-btn rounded-lg px-3 py-1" data-active={cote === c} aria-pressed={cote === c} onClick={() => setCote(c)}>
                    {c === "avant" ? `Avant : ${avant?.label ?? "…"}` : `Après : ${apres.label}`}
                  </button>
                ))}
              </div>
            )}
            <p className="min-w-0 flex-1 truncate text-[11px] text-white/60">
              {actif ? `${actif.quand} · pixel de ${actif.resolution}` : ""}
              {enCours ? " · recherche des dates disponibles…" : nbIgn > 0 ? ` · ${nbIgn} prise${nbIgn > 1 ? "s" : ""} de vue IGN à cet endroit` : ""}
            </p>
            <button type="button" className={`${BTN} px-3 py-1 text-xs`} onClick={partager}>
              {copie ? "Lien copié" : "Partager"}
            </button>
          </div>
          <div className="flex gap-1 overflow-x-auto pb-1 [scrollbar-width:thin]" role="listbox" aria-label="Dates d'image disponibles">
            {epoques.map((e) => {
              const on = actif?.id === e.id;
              const autre = compare && (cote === "avant" ? apres.id === e.id : avant?.id === e.id);
              return (
                <button
                  key={e.id}
                  type="button"
                  role="option"
                  aria-selected={on}
                  title={`${KIND_NOM[e.kind]} · ${e.quand}`}
                  onClick={() => choisir(e)}
                  className={`relative shrink-0 whitespace-nowrap rounded-lg px-2.5 pb-1.5 pt-2 text-xs tabular-nums ring-1 transition ${
                    on ? "bg-white font-medium text-slate-900 ring-white" : autre ? "bg-white/15 text-white ring-white/40" : "bg-black/45 text-white/80 ring-white/10 hover:bg-white/10"
                  }`}
                >
                  <span aria-hidden="true" className="absolute inset-x-2 top-0.5 h-[2px] rounded-full" style={{ background: KIND_COLOR[e.kind] }} />
                  {e.label}
                </button>
              );
            })}
          </div>
          <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-white/50 max-sm:hidden" aria-label="Sources">
            {(Object.keys(KIND_NOM) as Epoque["kind"][])
              .filter((k) => k !== "esri" && epoques.some((e) => e.kind === k))
              .map((k) => (
                <li key={k} className="flex items-center gap-1">
                  <span aria-hidden="true" className="h-[2px] w-3 rounded-full" style={{ background: KIND_COLOR[k] }} />
                  {KIND_NOM[k]}
                </li>
              ))}
          </ul>
        </div>

        <div className="absolute right-3 top-[7.5rem] z-10 sm:hidden">
          <button type="button" onClick={() => setVolet((v) => !v)} aria-expanded={volet} className={`${BTN} px-3 py-1.5 text-xs`}>
            {volet ? "Masquer le détail" : "Bâtiment, photos, caméras"}
          </button>
        </div>
      </div>

      {/* volet : bâtiment, au sol, caméras */}
      {volet && (
        <aside className="glass pp-panel pp-slide-right flex w-full flex-col overflow-hidden max-sm:absolute! max-sm:inset-x-2 max-sm:bottom-[9.5rem] max-sm:z-20 max-sm:max-h-[34dvh] max-sm:w-auto! max-sm:rounded-3xl max-sm:[background:rgba(10,13,22,0.96)]! sm:w-[360px] sm:shrink-0 sm:border-l sm:border-white/10">
          <div className="pp-seg m-3 flex rounded-xl p-0.5 text-xs" role="tablist">
            {(
              [
                ["batiment", "Site"],
                ["sol", `Au sol${photos?.length ? ` · ${photos.length}` : ""}`],
                ["cameras", `Caméras${cams?.webcams.length ? ` · ${cams.webcams.length}` : ""}`],
              ] as [Onglet, string][]
            ).map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={onglet === k} data-active={onglet === k} className="pp-seg-btn flex-1 rounded-lg px-2 py-1.5 font-medium" onClick={() => setOnglet(k)}>
                {l}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 text-sm">
            {onglet === "batiment" && (
              <section aria-label="Le site et ses bâtiments">
                {zones === null ? (
                  <p className="mb-3 text-white/60">Recherche de l&apos;emprise du site…</p>
                ) : zoneSite ? (
                  <button type="button" onClick={() => api.current?.montrerZone(zoneSite)} className="pp-card mb-3 block w-full rounded-2xl p-4 text-left hover:ring-1 hover:ring-amber-300/50">
                    <p className="pp-eyebrow">Emprise du site</p>
                    <p className="mt-1 text-white/90">{nomZone(zoneSite)}</p>
                    <p className="text-[11px] text-white/55">{zoneSite.ha} ha · trait jaune plein sur l&apos;image · BD TOPO, IGN</p>
                  </button>
                ) : (
                  <div className="mb-3 rounded-2xl bg-amber-300/10 p-4 text-[12.5px] text-amber-50/90 ring-1 ring-amber-300/25">
                    <p>
                      Le point déclaré par l&apos;exploitant ne tombe dans aucune usine recensée par l&apos;IGN : le registre des rejets donne souvent
                      l&apos;adresse du siège ou de l&apos;entrée, pas l&apos;emprise de l&apos;usine.
                    </p>
                    {zones.length > 0 && <p className="mt-2 text-amber-50/70">Usines et zones d&apos;activité autour (pointillés jaunes) :</p>}
                    <ul className="mt-1 space-y-1">
                      {zones
                        .filter((z) => z.ha >= 1)
                        .slice(0, 6)
                        .map((z) => (
                          <li key={z.id}>
                            <button
                              type="button"
                              onClick={() => {
                                setZoneSel(z);
                                api.current?.montrerZone(z);
                              }}
                              className="w-full rounded-lg px-2 py-1 text-left hover:bg-white/10"
                            >
                              <span className="text-white/90">{nomZone(z)}</span>
                              <span className="text-white/50">
                                {" "}
                                · {z.ha} ha · {z.d < 1000 ? `${z.d} m` : `${(z.d / 1000).toFixed(1).replace(".", ",")} km`}
                              </span>
                            </button>
                          </li>
                        ))}
                    </ul>
                  </div>
                )}
                {zoneSel && zoneSel.id !== zoneSite?.id && (
                  <div className="pp-card mb-3 rounded-2xl p-4">
                    <p className="pp-eyebrow">Zone sélectionnée</p>
                    <p className="mt-1 text-white/90">{nomZone(zoneSel)}</p>
                    <p className="text-[11px] text-white/55">
                      {zoneSel.ha} ha · à {zoneSel.d < 1000 ? `${zoneSel.d} m` : `${(zoneSel.d / 1000).toFixed(1).replace(".", ",")} km`} du point déclaré
                    </p>
                  </div>
                )}
                {batiment ? (
                  <div className="pp-card rounded-2xl p-4">
                    <p className="pp-eyebrow">Bâtiment sélectionné</p>
                    <ul className="mt-2 space-y-1 text-white/85">
                      {decrireBatiment(batiment).map((l) => (
                        <li key={l}>{l}</li>
                      ))}
                      {decrireBatiment(batiment).length === 0 && <li className="text-white/60">Pas de description dans la BD TOPO.</li>}
                    </ul>
                  </div>
                ) : (
                  <p className="text-white/65">
                    {nbBat === null ? "Chargement des bâtiments…" : nbBat === 0 ? "Aucun bâtiment recensé par l'IGN ici." : "Cliquez un bâtiment sur l'image pour voir son usage, sa hauteur et depuis quand il figure sur les relevés de l'IGN."}
                  </p>
                )}
                {nbBat ? (
                  <p className="mt-3 text-[11px] text-white/45">
                    {nbBat} bâtiments chargés (ils se chargent aussi quand vous vous déplacez, à partir du zoom 15), contours orange pour les bâtiments industriels, agricoles
                    ou commerciaux. Source : BD TOPO, IGN.
                  </p>
                ) : null}
                <div className="mt-4 space-y-2 text-[12px] text-white/70">
                  <p className="font-medium text-white/85">Lire l&apos;évolution du site</p>
                  <p>
                    Activez « Avant / après » puis faites glisser le séparateur : à gauche une date ancienne, à droite une récente. Les photos IGN remontent jusqu&apos;aux
                    années 1950 ; les images Sentinel-2 récentes (30 m) montrent les grands changements des dernières semaines.
                  </p>
                </div>
              </section>
            )}

            {onglet === "sol" && (
              <section aria-label="Photos au sol">
                {photos === null ? (
                  <p className="text-white/60">Recherche des photos de rue…</p>
                ) : photos.length === 0 ? (
                  <p className="text-white/65">Aucune photo de rue Panoramax à moins de 400 m.</p>
                ) : (
                  <>
                    <p className="mb-2 text-[12px] text-white/65">Photos de rue à moins de 400 m (cônes bleus sur l&apos;image), celles tournées vers le site en premier.</p>
                    <ul className="grid grid-cols-2 gap-2">
                      {photos.slice(0, 16).map((p) => (
                        <li key={p.id}>
                          <button type="button" onClick={() => ouvrirPhoto(p)} className="group block w-full overflow-hidden rounded-xl bg-white/5 text-left ring-1 ring-white/10 hover:ring-white/40">
                            {p.urls.thumb && (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={p.urls.thumb} alt="" loading="lazy" className="aspect-[4/3] w-full object-cover transition group-hover:scale-105" />
                            )}
                            <span className="block px-2 py-1 text-[10px] text-white/60">
                              {Math.round(p.d)} m{p.pano ? " · 360°" : p.versSite ? " · vers le site" : ""}
                              {p.date ? ` · ${new Date(p.date).getFullYear()}` : ""}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                    <p className="mt-2 text-[10px] text-white/40">Photos © contributeurs Panoramax, licence par photo.</p>
                  </>
                )}
                {commons && commons.length > 0 && (
                  <>
                    <h3 className="mb-2 mt-5 text-[12px] font-medium text-white/80">Photos des environs (Wikimedia Commons)</h3>
                    <ul className="grid grid-cols-3 gap-1.5">
                      {commons.slice(0, 12).map((c) => (
                        <li key={c.id}>
                          <button
                            type="button"
                            title={c.titre}
                            onClick={() =>
                              setVisuel({
                                src: c.grande,
                                titre: c.titre,
                                credit: ["Wikimedia Commons", c.auteur, c.licence].filter(Boolean).join(" · "),
                                lien: c.lien,
                                lienTexte: "Voir la fiche de la photo",
                              })
                            }
                            className="block w-full overflow-hidden rounded-lg ring-1 ring-white/10 hover:ring-white/40"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={c.miniature} alt={c.titre} loading="lazy" className="aspect-square w-full object-cover" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                <a
                  className="mt-4 inline-block text-[12px] text-[rgb(var(--accent))] underline-offset-2 hover:underline"
                  href={`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${site.lat.toFixed(6)},${site.lon.toFixed(6)}`}
                  target="_blank"
                  rel="noopener"
                >
                  Ouvrir Google Street View à cet endroit ↗
                </a>
              </section>
            )}

            {onglet === "cameras" && (
              <section aria-label="Webcams alentour">
                {cams === null ? (
                  <p className="text-white/60">Recherche des webcams…</p>
                ) : !cams.cle ? (
                  <p className="text-white/65">
                    Les webcams publiques passent par l&apos;API Windy, qui demande une clé gratuite non configurée sur ce site.{" "}
                    <a className="text-[rgb(var(--accent))] underline" href={windyCarteUrl(site.lat, site.lon)} target="_blank" rel="noopener">
                      Voir les webcams autour sur Windy ↗
                    </a>
                  </p>
                ) : cams.webcams.length === 0 ? (
                  <p className="text-white/65">Aucune webcam publique à moins de 20 km.</p>
                ) : (
                  <ul className="space-y-2">
                    {cams.webcams.map((w) => (
                      <li key={w.id}>
                        <button type="button" onClick={() => ouvrirCam(w)} className="flex w-full gap-3 rounded-xl bg-white/5 p-2 text-left ring-1 ring-white/10 hover:ring-white/40">
                          {w.miniature && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={w.miniature} alt="" className="h-14 w-20 shrink-0 rounded-lg object-cover" />
                          )}
                          <span className="min-w-0">
                            <span className="block truncate text-[13px] text-white/90">{w.titre}</span>
                            <span className="block text-[11px] text-white/50">
                              {w.ville ?? ""}
                              {w.maj ? ` · image du ${new Date(w.maj).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : ""}
                            </span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {cams?.cle && (
                  <p className="mt-3 text-right text-[11px] text-white/55">
                    Webcams provided by{" "}
                    <a href="https://www.windy.com/" target="_blank" rel="noopener" className="underline">
                      windy.com
                    </a>{" "}
                    —{" "}
                    <a href="https://www.windy.com/webcams/add" target="_blank" rel="noopener" className="underline">
                      add a webcam
                    </a>
                  </p>
                )}
              </section>
            )}
          </div>
        </aside>
      )}

      {visuel && (
        <div ref={visuelRef} role="dialog" aria-modal="true" aria-label={visuel.titre} className="pp-fade fixed inset-0 z-50 flex flex-col bg-black/92 p-3 sm:p-6" onClick={() => setVisuel(null)}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{visuel.titre}</p>
              <p className="truncate text-[11px] text-white/60">{visuel.credit}</p>
            </div>
            <button type="button" autoFocus className={`${BTN} shrink-0 px-3 py-1 text-sm`} onClick={() => setVisuel(null)}>
              Fermer
            </button>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center py-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={visuel.src} alt={visuel.titre} className="max-h-full max-w-full rounded-xl object-contain shadow-2xl" onClick={(e) => e.stopPropagation()} />
          </div>
          <a href={visuel.lien} target="_blank" rel="noopener" onClick={(e) => e.stopPropagation()} className="self-center text-sm text-[rgb(var(--accent))] underline">
            {visuel.lienTexte} ↗
          </a>
        </div>
      )}
    </div>
  );
}
