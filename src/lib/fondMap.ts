import type { Map as MLMap, LayerSpecification } from "maplibre-gl";
import { ajouterDem } from "./dem.ts";
import { tuneBasemap } from "./basemap";
import { NUIT, PAPIER } from "./papier";
import { EAU_SOUS_SOCLE, surSocle, syncSocle } from "./socle";
import {
  COURBES_TILES,
  FOND_PAR_ID,
  HYDRO_TILES,
  epoquesSatellite,
  paintFond,
  type Fond,
  type FondState,
  type Profil,
} from "./fonds";

// Applique un fond et son habillage sur la carte principale, sans jamais changer de style.
// Les couches du style CARTO sont relevées une fois (snapshotBase) : ce sont elles qu'on masque ou
// recolore, jamais les couches de données ajoutées ensuite.

type Base = {
  ids: string[];
  types: Record<string, string>;
  /** valeurs d'origine des propriétés que la version claire modifie */
  orig: Record<string, Record<string, unknown>>;
  water: string | undefined;
  firstSymbol: string | undefined;
  maxZoom: number;
  appliedPalette?: "sombre" | "clair" | "papier";
};

const bases = new WeakMap<MLMap, Base>();

const PROPS: Record<string, string[]> = {
  background: ["background-color"],
  fill: ["fill-color", "fill-opacity"],
  line: ["line-color", "line-opacity"],
  symbol: ["text-color", "text-halo-color", "text-halo-width"],
};

/** À appeler à « style.load », avant d'ajouter les couches de données */
export function snapshotBase(map: MLMap) {
  const layers = map.getStyle().layers ?? [];
  const orig: Base["orig"] = {};
  const types: Base["types"] = {};
  for (const l of layers) {
    types[l.id] = l.type;
    const o: Record<string, unknown> = {};
    for (const p of PROPS[l.type] ?? []) {
      try {
        o[p] = map.getPaintProperty(l.id, p as never);
      } catch {
        /* rien */
      }
    }
    orig[l.id] = o;
  }
  bases.set(map, {
    ids: layers.map((l) => l.id),
    types,
    orig,
    water: layers.find((l) => /water/i.test(l.id) && l.type === "fill")?.id,
    firstSymbol: layers.find((l) => l.type === "symbol")?.id,
    maxZoom: map.getMaxZoom(),
  });
}

const set = (map: MLMap, id: string, prop: string, v: unknown) => {
  try {
    map.setPaintProperty(id, prop as never, v as never);
  } catch {
    /* propriété absente */
  }
};
const vis = (map: MLMap, id: string, on: boolean) => {
  if (!map.getLayer(id)) return;
  const v = on ? "visible" : "none";
  if (map.getLayoutProperty(id, "visibility") !== v) map.setLayoutProperty(id, "visibility", v);
};

/** Version claire du fond vectoriel CARTO (gris très clair, routes blanches, eau bleu pâle) */
function paletteClaire(map: MLMap, b: Base) {
  for (const id of b.ids) {
    const t = b.types[id];
    if (t === "background") set(map, id, "background-color", "#eef1f5");
    else if (t === "fill") {
      if (/^water/i.test(id)) set(map, id, "fill-color", "#cddcea");
      else if (/park|landcover/i.test(id)) {
        set(map, id, "fill-color", "#dfe9dc");
        set(map, id, "fill-opacity", 0.7);
      } else if (/residential/i.test(id)) set(map, id, "fill-color", "rgba(148,163,184,0.12)");
      else if (/landuse/i.test(id)) {
        set(map, id, "fill-color", "#e6eae4");
        set(map, id, "fill-opacity", 0.6);
      } else if (/building/i.test(id)) set(map, id, "fill-color", /top/.test(id) ? "#e4e7ec" : "#d8dce3");
      else if (/aeroway/i.test(id)) set(map, id, "fill-color", "#e2e6eb");
    } else if (t === "line") {
      if (/waterway/i.test(id)) set(map, id, "line-color", "#a9c6de");
      else if (/boundary_country/i.test(id)) set(map, id, "line-color", "rgba(71,85,105,0.55)");
      else if (/boundary/i.test(id)) set(map, id, "line-color", "rgba(100,116,139,0.35)");
      else if (/rail/i.test(id)) set(map, id, "line-color", "#c3c9d2");
      else if (/case/i.test(id)) set(map, id, "line-color", "#d3d8df");
      else if (/aeroway/i.test(id)) set(map, id, "line-color", "#dde2e8");
      else if (/road|tunnel|bridge|highway/i.test(id)) {
        set(map, id, "line-color", /mot|trunk/.test(id) ? "#fbe7c6" : "#ffffff");
        set(map, id, "line-opacity", 0.95);
      }
    } else if (t === "symbol") libellesClairs(map, id);
  }
}

/** Version papier : terre crème, eau grège bleutée, routes en filets, noms à l'encre brune */
function palettePapier(map: MLMap, b: Base) {
  for (const id of b.ids) {
    const t = b.types[id];
    if (t === "fill") {
      if (/^water/i.test(id)) set(map, id, "fill-color", "#d3dcdc");
      else if (/park|landcover/i.test(id)) {
        set(map, id, "fill-color", "#e6e7d3");
        set(map, id, "fill-opacity", 0.75);
      } else if (/residential/i.test(id)) set(map, id, "fill-color", "rgba(150,130,110,0.10)");
      else if (/landuse/i.test(id)) {
        set(map, id, "fill-color", "#efeadc");
        set(map, id, "fill-opacity", 0.6);
      } else if (/building/i.test(id)) set(map, id, "fill-color", /top/.test(id) ? "#e9e2d4" : "#d9d0c0");
      else if (/aeroway/i.test(id)) set(map, id, "fill-color", "#e6dfd2");
    } else if (t === "line") {
      if (/waterway/i.test(id)) set(map, id, "line-color", "#a9bfc6");
      else if (/boundary_country/i.test(id)) set(map, id, "line-color", "rgba(70,55,60,0.4)");
      else if (/boundary/i.test(id)) set(map, id, "line-color", "rgba(90,75,70,0.22)");
      else if (/rail/i.test(id)) set(map, id, "line-color", "#cfc6b8");
      else if (/case/i.test(id)) set(map, id, "line-color", "#ddd4c4");
      else if (/road|tunnel|bridge|highway|aeroway/i.test(id)) {
        set(map, id, "line-color", /mot|trunk/.test(id) ? "#f3dfb8" : "#ffffff");
        set(map, id, "line-opacity", 0.9);
      }
    }
  }
}

function libellesPapier(map: MLMap, id: string) {
  set(map, id, "text-color", /country|state/i.test(id) ? "rgba(74,58,64,0.5)" : /water/i.test(id) ? "#6d8891" : "rgba(42,30,38,0.86)");
  set(map, id, "text-halo-color", "rgba(250,246,238,0.95)"); // presque plein : les aplats foncés passent dessous
  set(map, id, "text-halo-width", 1.7);
}

function libellesClairs(map: MLMap, id: string) {
  set(map, id, "text-color", /country|state/i.test(id) ? "rgba(51,65,85,0.6)" : /water/i.test(id) ? "#4b7aa1" : "#334155");
  set(map, id, "text-halo-color", "rgba(255,255,255,0.92)");
  set(map, id, "text-halo-width", 1.3);
}
function libellesSombres(map: MLMap, id: string) {
  set(map, id, "text-color", /country|state/i.test(id) ? "rgba(226,232,240,0.7)" : "rgba(241,245,249,0.92)");
  set(map, id, "text-halo-color", "rgba(5,8,17,0.92)");
  set(map, id, "text-halo-width", 1.4);
}

function restaurer(map: MLMap, b: Base) {
  for (const id of b.ids) for (const [p, v] of Object.entries(b.orig[id] ?? {})) if (v !== undefined) set(map, id, p, v);
}

/** Tuiles du fond choisi (le satellite dépend de la date) */
export function tilesDuFond(f: Fond, epoque: string): { tiles: string[]; maxzoom: number; attribution?: string } {
  if (f.id === "satellite") {
    const e = epoquesSatellite().find((x) => x.id === epoque) ?? epoquesSatellite()[0];
    return { tiles: [e.tiles], maxzoom: e.maxzoom, attribution: e.attribution };
  }
  return { tiles: f.tiles ?? [], maxzoom: f.maxzoom ?? 19, attribution: f.attribution };
}

let rasterKey = "";
// de loin, le fond uni prolonge les tuiles de papier ; de près, il devient la terre
const PAPIER_PRES = ["interpolate", ["linear"], ["zoom"], 7.8, PAPIER, 9.2, "#f3eee3"];

/** Première couche au-dessus du fond uni (le fond image se glisse dessous, sous toutes les données) */
function premiereCouche(map: MLMap) {
  return (map.getStyle().layers ?? []).find((l) => l.type !== "background" && l.id !== "fond")?.id;
}

function poserRaster(map: MLMap, id: string, tiles: string[], opts: { minzoom?: number; maxzoom?: number; attribution?: string; before?: string; paint?: Record<string, unknown> }) {
  const key = tiles.join("|");
  const src = map.getSource(id) as { _ppKey?: string } | undefined;
  if (src && src._ppKey !== key) {
    if (map.getLayer(id)) map.removeLayer(id);
    map.removeSource(id);
  }
  if (!map.getSource(id)) {
    map.addSource(id, { type: "raster", tiles, tileSize: 256, minzoom: opts.minzoom ?? 0, maxzoom: opts.maxzoom ?? 19, attribution: opts.attribution });
    (map.getSource(id) as unknown as { _ppKey: string })._ppKey = key;
  }
  if (!map.getLayer(id)) {
    const layer = { id, type: "raster", source: id, paint: { "raster-fade-duration": 200, ...(opts.paint ?? {}) } } as LayerSpecification;
    map.addLayer(layer, opts.before && map.getLayer(opts.before) ? opts.before : undefined);
  } else for (const [k, v] of Object.entries(opts.paint ?? {})) set(map, id, k, v);
}
function retirer(map: MLMap, id: string) {
  if (map.getLayer(id)) map.removeLayer(id);
  if (map.getSource(id)) map.removeSource(id);
}

export type FondContexte = {
  /** Vue Air : l'eau du fond masque le champ de pollution au large */
  masqueMer: boolean;
  /** Centre de la carte : outre-mer, le socle en relief n'existe pas */
  centre: { lng: number; lat: number };
  /** Thème papier, couches de la lumière la nuit : la feuille passe au noir */
  nuit: boolean;
  /** Une image ou des strates portent déjà leur modelé : pas d'ombrage par-dessus */
  sansOmbrage: boolean;
  /** le relief fin de près, coupé seulement quand les données le recouvrent en entier */
  sansOmbrageFin: boolean;
};

export function appliquerFond(map: MLMap, s: FondState, ctx: FondContexte) {
  const b = bases.get(map);
  if (!b) return;
  const f = FOND_PAR_ID[s.fond] ?? FOND_PAR_ID.papier;
  const raster = !!f.tiles;
  const papier = f.id === "papier";
  const nuit = papier && ctx.nuit;
  const profil: Profil = nuit ? "sombre" : f.profil;

  // 1. Le fond vectoriel : palette sombre (d'origine, retouchée) ou claire
  const pal = f.id === "clair" ? "clair" : papier && !nuit ? "papier" : "sombre";
  if (b.appliedPalette !== pal) {
    restaurer(map, b);
    if (pal === "clair") paletteClaire(map, b);
    else if (pal === "papier") palettePapier(map, b);
    else tuneBasemap(map);
    b.appliedPalette = pal;
  }

  // 2. Le fond image, tout en dessous
  if (raster) {
    const t = tilesDuFond(f, s.epoque);
    const k = `${f.id}|${t.tiles[0]}`;
    if (k !== rasterKey && map.getLayer("fond")) retirer(map, "fond");
    rasterKey = k;
    poserRaster(map, "fond", t.tiles, { minzoom: f.minzoom, maxzoom: t.maxzoom, attribution: t.attribution, before: premiereCouche(map), paint: paintFond(f, s.teinte, s.opacite) });
  } else {
    retirer(map, "fond");
    rasterKey = "";
  }

  // 3. Couches du style CARTO : ce que le fond image remplace disparaît
  for (const id of b.ids) {
    const t = b.types[id];
    if (t === "background") {
      set(map, id, "background-color", nuit ? NUIT : pal === "papier" ? (surSocle(ctx.centre.lng, ctx.centre.lat) ? PAPIER_PRES : "#f3eee3") : pal === "clair" ? "#eef1f5" : profil === "clair" && raster ? "#e9ecef" : "#0a0f1c");
      continue;
    }
    if (t === "symbol") {
      vis(map, id, s.hab.libelles && !f.sesLibelles);
      if (raster) {
        if (profil === "clair") libellesClairs(map, id);
        else libellesSombres(map, id);
      } else if (pal === "papier") libellesPapier(map, id);
      else if (pal === "clair") libellesClairs(map, id);
      else {
        for (const [p, v] of Object.entries(b.orig[id] ?? {})) if (v !== undefined) set(map, id, p, v);
        tuneSymbol(map, id);
      }
      continue;
    }
    if (!raster) {
      vis(map, id, true);
      // fond sombre : de loin, la mer du socle (fonds marins, filets d'eau) remplace l'aplat du fond vectoriel
      if (t === "fill" && /^water/i.test(id)) set(map, id, "fill-opacity", pal !== "clair" && surSocle(ctx.centre.lng, ctx.centre.lat) ? EAU_SOUS_SOCLE : (b.orig[id]?.["fill-opacity"] ?? 1));
      continue;
    }
    if (id === b.water) {
      // vue Air : l'eau masque le champ au large, à l'échelle de la France seulement ; de près, elle
      // s'efface pour laisser voir les lacs et les fleuves de l'image
      vis(map, id, ctx.masqueMer);
      set(map, id, "fill-color", profil === "clair" ? "#c9dcea" : "#050811");
      set(map, id, "fill-opacity", ["interpolate", ["linear"], ["zoom"], 7, 1, 9, 0]);
      continue;
    }
    // sur une image sans frontières (satellite, nuit), on garde les frontières nationales et régionales
    const garder = profil === "image" && /boundary_(country|state)/i.test(id);
    vis(map, id, garder);
  }

  // 4. Habillage
  const h = s.hab;
  syncSocle(map, { image: raster, profil: papier ? "clair" : profil, muet: papier && ctx.sansOmbrage, muetFin: papier && ctx.sansOmbrageFin, papier, ombrageManuel: h.ombrage, relief3d: h.relief3d });
  if (h.ombrage || h.relief3d) {
    if (!map.getSource("dem-ombrage"))
      ajouterDem(map, "dem-ombrage");
  }
  if (h.ombrage) {
    const paint =
      profil === "clair"
        ? { "hillshade-exaggeration": 0.4, "hillshade-shadow-color": "#3b4656", "hillshade-highlight-color": "#ffffff", "hillshade-accent-color": "#3b4656" }
        : profil === "image"
          ? { "hillshade-exaggeration": 0.3, "hillshade-shadow-color": "#000000", "hillshade-highlight-color": "rgba(255,255,255,0.15)", "hillshade-accent-color": "#000000" }
          : { "hillshade-exaggeration": 0.55, "hillshade-shadow-color": "#000000", "hillshade-highlight-color": "rgba(148,180,255,0.16)", "hillshade-accent-color": "#02040a" };
    if (!map.getLayer("hab-ombrage")) map.addLayer({ id: "hab-ombrage", type: "hillshade", source: "dem-ombrage", paint } as LayerSpecification, b.water);
    else for (const [k, v] of Object.entries(paint)) set(map, "hab-ombrage", k, v);
  } else if (map.getLayer("hab-ombrage")) map.removeLayer("hab-ombrage");

  const lignesClaires = profil !== "clair"; // sur fond sombre, on éclaircit les tuiles IGN
  const inv = lignesClaires ? { "raster-brightness-min": 0.85, "raster-brightness-max": 0.1, "raster-hue-rotate": 180 } : {};
  if (h.courbes) poserRaster(map, "hab-courbes", [COURBES_TILES], { minzoom: 11, maxzoom: 18, attribution: "© IGN courbes de niveau", before: b.water, paint: { "raster-opacity": lignesClaires ? 0.55 : 0.8, ...inv } });
  else retirer(map, "hab-courbes");
  if (h.hydro) poserRaster(map, "hab-hydro", [HYDRO_TILES], { minzoom: 6, maxzoom: 18, attribution: "© IGN BD TOPO hydrographie", before: b.firstSymbol, paint: { "raster-opacity": profil === "clair" ? 0.85 : 0.6 } });
  else retirer(map, "hab-hydro");
  limites(map, h.limites, profil, b.firstSymbol);

  // 5. Zoom : les images et plans détaillés permettent d'aller plus près
  const zMax = raster ? Math.max(b.maxZoom, Math.min(18, tilesDuFond(f, s.epoque).maxzoom + 1)) : b.maxZoom;
  if (map.getMaxZoom() !== zMax) map.setMaxZoom(zMax);
}

/**
 * Limites administratives, dessinées par le site (plus nettes que les tuiles IGN, qui portent aussi les
 * noms des intercommunalités) : régions et départements, puis communes en zoomant.
 */
function limites(map: MLMap, on: boolean, profil: Profil, before: string | undefined) {
  const ids = ["hab-lim-com-fr", "hab-lim-com", "hab-lim-dep", "hab-lim-reg"];
  if (!on) {
    for (const id of ids) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", "none");
    return;
  }
  const c = profil === "clair" ? "51,65,85" : "226,232,240";
  for (const [id, url] of [
    ["hab-dep", "/data/geo/departements.geojson"],
    ["hab-reg", "/data/geo/regions.geojson"],
  ] as const)
    if (!map.getSource(id)) map.addSource(id, { type: "geojson", data: url });
  const ajout = (id: string, spec: Omit<LayerSpecification, "id">) => {
    if (!map.getLayer(id)) map.addLayer({ id, ...spec } as LayerSpecification, before && map.getLayer(before) ? before : undefined);
    map.setLayoutProperty(id, "visibility", "visible");
  };
  if (map.getSource("communes-fr"))
    ajout("hab-lim-com-fr", { type: "line", source: "communes-fr", "source-layer": "commune", minzoom: 7.5, maxzoom: 9, paint: { "line-color": `rgba(${c},0.28)`, "line-width": 0.4 } } as never);
  if (map.getSource("communes"))
    ajout("hab-lim-com", { type: "line", source: "communes", "source-layer": "commune", minzoom: 9, paint: { "line-color": `rgba(${c},0.35)`, "line-width": ["interpolate", ["linear"], ["zoom"], 9, 0.5, 13, 1.2] } } as never);
  ajout("hab-lim-dep", { type: "line", source: "hab-dep", minzoom: 5, paint: { "line-color": `rgba(${c},0.5)`, "line-width": ["interpolate", ["linear"], ["zoom"], 5, 0.6, 10, 1.6], "line-dasharray": [3, 2] } } as never);
  ajout("hab-lim-reg", { type: "line", source: "hab-reg", paint: { "line-color": `rgba(${c},0.7)`, "line-width": ["interpolate", ["linear"], ["zoom"], 4, 0.9, 10, 2.4] } } as never);
  for (const id of ids)
    if (map.getLayer(id)) {
      const a = id === "hab-lim-reg" ? 0.7 : id === "hab-lim-dep" ? 0.5 : id === "hab-lim-com" ? 0.35 : 0.28;
      map.setPaintProperty(id, "line-color", `rgba(${c},${a})`);
    }
}

function tuneSymbol(map: MLMap, id: string) {
  set(map, id, "text-color", /country|state/i.test(id) ? "rgba(203,213,225,0.55)" : "rgba(203,213,225,0.72)");
  set(map, id, "text-halo-color", "rgba(5,8,17,0.9)");
  set(map, id, "text-halo-width", 1.2);
}

/** Relief 3D : terrain, ciel, carte inclinable. Renvoie true si l'état a changé. */
export function relief3d(map: MLMap, on: boolean, profil: Profil) {
  const actif = !!map.getTerrain();
  if (on === actif) return false;
  if (on) {
    if (!map.getSource("dem-terrain"))
      ajouterDem(map, "dem-terrain");
    map.setMaxPitch(80);
    map.dragRotate.enable();
    map.touchZoomRotate.enableRotation();
    map.keyboard.enableRotation();
    map.touchPitch.enable();
    map.setTerrain({ source: "dem-terrain", exaggeration: 1.6 });
    try {
      map.setSky(
        profil === "clair"
          ? { "sky-color": "#bcd3ea", "horizon-color": "#eef2f7", "fog-color": "#e6ebf1", "sky-horizon-blend": 0.6, "horizon-fog-blend": 0.6, "fog-ground-blend": 0.3 }
          : { "sky-color": "#0b1424", "horizon-color": "#26384d", "fog-color": "#0e1622", "sky-horizon-blend": 0.6, "horizon-fog-blend": 0.7, "fog-ground-blend": 0.35 },
      );
    } catch {
      /* ancienne version */
    }
    map.easeTo({ pitch: 62, bearing: map.getBearing() || -15, zoom: Math.max(map.getZoom(), 7.5), duration: 1400 });
  } else {
    map.setTerrain(null);
    map.easeTo({ pitch: 0, bearing: 0, duration: 800 });
    map.once("moveend", () => {
      if (map.getTerrain()) return;
      map.setMaxPitch(0);
      map.dragRotate.disable();
      map.touchZoomRotate.disableRotation();
      map.keyboard.disableRotation();
    });
  }
  return true;
}
