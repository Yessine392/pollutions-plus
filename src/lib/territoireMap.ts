// Couches MapLibre de la vue Territoire. Séparé de territoire.ts pour que la bibliothèque de carte
// (plus de 1 Mo) ne fasse pas partie du JavaScript chargé avant l'affichage de la page.
import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource } from "maplibre-gl";
import { BAIGNADE_Q, BIV_COLORS, type Biv, type PestData, type PointsData, RADON_LABELS, type TerrKey, type TerrLayers, bivExprs, bivariate, classify, comCode, communeValues, esc, fillExprs, fmtKg, fmtN, isBiv } from "./territoire";

const FILL_LAYERS = ["tc-fill-fr", "tc-fill", "tc-line"];
const POINT_LAYERS = ["baignade-glow", "baignade", "sis"];

/** Ajoute les couches (masquées) ; à appeler une fois le style chargé. Les sources vectorielles
 * « communes-fr » (tuiles statiques du site, jusqu'au zoom 8) et « communes » (tuiles IGN) existent déjà. */
export function addTerritoireLayers(map: maplibregl.Map, beforeId: string | undefined, pointsBefore: string | undefined) {
  map.addLayer(
    {
      id: "tc-fill-fr",
      type: "fill",
      source: "communes-fr",
      "source-layer": "commune",
      layout: { visibility: "none" },
      maxzoom: 9,
      paint: { "fill-color": "rgba(255,255,255,0.03)", "fill-opacity": 0.85, "fill-antialias": false },
    },
    beforeId,
  );
  map.addLayer(
    {
      id: "tc-fill",
      type: "fill",
      source: "communes",
      "source-layer": "commune",
      layout: { visibility: "none" },
      minzoom: 9,
      paint: { "fill-color": "rgba(255,255,255,0.03)", "fill-opacity": 0.85 },
    },
    beforeId,
  );
  map.addLayer(
    {
      id: "tc-line",
      type: "line",
      source: "communes",
      "source-layer": "commune",
      layout: { visibility: "none" },
      minzoom: 9,
      paint: { "line-color": "rgba(10,14,22,0.7)", "line-width": ["interpolate", ["linear"], ["zoom"], 9, 0.4, 11, 0.9] },
    },
    beforeId,
  );
  const empty: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };
  map.addSource("baignade", { type: "geojson", data: empty });
  map.addSource("sis", { type: "geojson", data: empty });
  const qColor = ["match", ["get", "q"], ...[4, 3, 2, 1].flatMap((q) => [q, BAIGNADE_Q[q].color]), BAIGNADE_Q[0].color] as unknown as maplibregl.ExpressionSpecification;
  map.addLayer(
    {
      id: "baignade-glow",
      type: "circle",
      source: "baignade",
      layout: { visibility: "none" },
      paint: {
        "circle-color": qColor,
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, ["case", ["<=", ["get", "q"], 2], 9, 4], 10, ["case", ["<=", ["get", "q"], 2], 22, 12]],
        "circle-blur": 1,
        "circle-opacity": ["case", ["<=", ["get", "q"], 2], 0.55, 0.25],
      },
    },
    pointsBefore,
  );
  map.addLayer(
    {
      id: "baignade",
      type: "circle",
      source: "baignade",
      layout: { visibility: "none", "circle-sort-key": ["-", 5, ["get", "q"]] },
      paint: {
        "circle-color": qColor,
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 2.2, 10, 6],
        "circle-stroke-color": "rgba(5,8,14,0.8)",
        "circle-stroke-width": 0.6,
      },
    },
    pointsBefore,
  );
  map.addLayer(
    {
      id: "sis",
      type: "circle",
      source: "sis",
      layout: { visibility: "none" },
      paint: {
        "circle-color": "#fde68a",
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 1.6, 10, 5],
        "circle-stroke-color": "#7c2d12",
        "circle-stroke-width": 0.8,
        "circle-opacity": 0.9,
      },
    },
    pointsBefore,
  );
}

type State = { active: boolean; key: TerrKey; data: TerrLayers };

/** Bulles au survol. `get` lit l'état courant (la carte garde ses écouteurs pour toute sa vie). */
export function bindTerritoirePopups(map: maplibregl.Map, get: () => State) {
  const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: "pp-popup", offset: 12 });
  let pestIdx: { src: PestData; idx: Map<string, PestData["rows"][number]> } | null = null;
  let bivCache: { src: TerrLayers; key: TerrKey; b: Biv | null } | null = null;
  const show = (e: maplibregl.MapMouseEvent, html: string) => {
    map.getCanvas().style.cursor = "pointer";
    popup.setLngLat(e.lngLat).setHTML(html).addTo(map);
  };
  const line = (s: string) => `<div style="opacity:.8;font-size:12px;margin-top:2px">${s}</div>`;
  map.on("mousemove", ["tc-fill-fr", "tc-fill"], (e) => {
    const f = e.features?.[0];
    const p = f?.properties;
    const st = get();
    if (!f || !p || !st.active) return;
    const code = p.code_insee ? String(p.code_insee) : comCode(Number(f.id));
    const nom = p.nom_officiel ? `<div style="font-weight:600">${esc(String(p.nom_officiel))}</div>` : "";
    if (isBiv(st.key)) {
      if (bivCache?.src !== st.data || bivCache.key !== st.key) bivCache = { src: st.data, key: st.key, b: bivariate(st.key, st.data) };
      const b = bivCache.b;
      if (!b) return;
      const xv = b.x.get(code);
      const yv = b.y.get(code);
      const c = b.cls.get(code);
      const tiers = ["dans le tiers le moins chargé", "dans le tiers du milieu", "dans le tiers le plus chargé"];
      const eauTxt = ["moins d'un quart de la limite", "entre un quart de la limite et la limite", "au-dessus de la limite"];
      show(
        e,
        nom +
          line(`${b.xLabel} : ${xv == null ? "pas de donnée" : `<b>${fmtN(xv, b.key === "x-pfas" ? 2 : 0)}</b> ${b.xUnit}` + (c ? ` (${tiers[c[0]]})` : "")}`) +
          line(`${b.yLabel} : ${yv == null ? "pas d'analyse sur un an" : `<b>${fmtN(yv, 3)}</b> ${b.yUnit} au pire` + (c ? `, ${eauTxt[c[1]]}` : "")}`) +
          (c ? `<div style="margin-top:6px;height:6px;border-radius:3px;background:${BIV_COLORS[c[1]][c[0]]}"></div>` : ""),
      );
    } else if (st.key === "radon") {
      const v = st.data.radon?.v[code];
      show(e, nom + line(v ? `Potentiel radon : catégorie ${v} (${RADON_LABELS[v].toLowerCase()})` : "Potentiel radon non renseigné"));
    } else if (st.key === "casias") {
      const v = st.data.casias?.v[code];
      show(
        e,
        nom +
          line(
            v
              ? `${fmtN(v[0])} ancien${v[0] > 1 ? "s" : ""} site${v[0] > 1 ? "s" : ""} industriel${v[0] > 1 ? "s" : ""} recensé${v[0] > 1 ? "s" : ""}` +
                  ` · ${fmtN(v[2] > 0 ? v[0] / v[2] : 0, 2)} par km²`
              : "Aucun ancien site industriel recensé",
          ),
      );
    } else if (st.key === "pesticides") {
      const d = st.data.pesticides;
      if (!d) return;
      if (pestIdx?.src !== d) {
        const idx = new Map<string, PestData["rows"][number]>();
        for (const r of d.rows) for (const c of r[6]) idx.set(c, r);
        pestIdx = { src: d, idx };
      }
      const r = pestIdx.idx.get(code);
      show(
        e,
        nom +
          (r
            ? line(`Code postal ${esc(r[0].replace(/\+/g, ", "))} (${r[6].length} commune${r[6].length > 1 ? "s" : ""}) : <b>${fmtKg(r[2])}</b> de substances achetées en ${d.annee}`) +
              line(`soit ${fmtN(r[1])} kg/km²` + (r[3] ? ` · dont ${fmtKg(r[3])} cancérogènes, mutagènes ou reprotoxiques` : "") + (r[4] ? ` · glyphosate ${fmtKg(r[4])}` : ""))
            : line("Pas d'achat déclaré (ou secret statistique)")),
      );
    }
  });
  map.on("mouseleave", ["tc-fill-fr", "tc-fill"], () => {
    map.getCanvas().style.cursor = "";
    popup.remove();
  });
  map.on("mousemove", "baignade", (e) => {
    const p = e.features?.[0]?.properties;
    if (!p) return;
    const q = BAIGNADE_Q[Number(p.q)] ?? BAIGNADE_Q[0];
    show(
      e,
      `<div style="font-weight:600">${esc(String(p.nom))}</div>` +
        line(`${esc(String(p.commune))} · ${p.eau === "mer" ? "eau de mer" : "eau douce"}`) +
        line(`Qualité : <b style="color:${q.color}">${q.label}</b>`),
    );
  });
  map.on("mousemove", "sis", (e) => {
    const p = e.features?.[0]?.properties;
    if (!p) return;
    show(e, `<div style="font-weight:600">${esc(String(p.nom))}</div>` + line(`${esc(String(p.commune))} · secteur d'information sur les sols : étude de sol obligatoire avant de construire`));
  });
  for (const l of ["baignade", "sis"])
    map.on("mouseleave", l, () => {
      map.getCanvas().style.cursor = "";
      popup.remove();
    });
}

function pointsGeoJSON(d: PointsData | undefined, props: (r: (string | number)[]) => Record<string, string | number>): GeoJSON.FeatureCollection {
  if (!d) return { type: "FeatureCollection", features: [] };
  const iLon = d.columns.indexOf("lon");
  const iLat = d.columns.indexOf("lat");
  return {
    type: "FeatureCollection",
    features: d.rows.map((r) => ({ type: "Feature", geometry: { type: "Point", coordinates: [r[iLon] as number, r[iLat] as number] }, properties: props(r) })),
  };
}

const done = new WeakMap<maplibregl.Map, Set<object>>();

/** Met la carte à jour pour l'état courant. Retourne les classes de l'aplat (pour la légende). */
export function syncTerritoire(map: maplibregl.Map, st: State): void {
  const fills = st.active && st.key !== "baignade";
  for (const l of FILL_LAYERS) map.setLayoutProperty(l, "visibility", fills ? "visible" : "none");
  map.setLayoutProperty("baignade", "visibility", st.active && st.key === "baignade" ? "visible" : "none");
  map.setLayoutProperty("baignade-glow", "visibility", st.active && st.key === "baignade" ? "visible" : "none");
  map.setLayoutProperty("sis", "visibility", st.active && st.key === "casias" ? "visible" : "none");
  if (!st.active) return;
  const seen = done.get(map) ?? new Set<object>();
  done.set(map, seen);
  const b = st.data.baignade;
  if (b && !seen.has(b)) {
    seen.add(b);
    const c = b.columns;
    (map.getSource("baignade") as GeoJSONSource | undefined)?.setData(
      pointsGeoJSON(b, (r) => ({ nom: r[c.indexOf("nom")], commune: r[c.indexOf("commune")], eau: r[c.indexOf("eau")], q: r[c.indexOf("qualite")] })),
    );
  }
  const s = st.data.sis;
  if (s && !seen.has(s)) {
    seen.add(s);
    const c = s.columns;
    (map.getSource("sis") as GeoJSONSource | undefined)?.setData(pointsGeoJSON(s, (r) => ({ nom: r[c.indexOf("nom")], commune: r[c.indexOf("commune")] })));
  }
  if (fills) {
    let byId: unknown = "rgba(255,255,255,0.03)";
    let byCode: unknown = byId;
    if (isBiv(st.key)) {
      const b = bivariate(st.key, st.data);
      if (b) [byId, byCode] = bivExprs(b);
    } else {
      const vals = communeValues(st.key, st.data);
      if (vals) [byId, byCode] = fillExprs(st.key, classify(st.key, vals));
    }
    map.setPaintProperty("tc-fill-fr", "fill-color", byId as maplibregl.ExpressionSpecification);
    map.setPaintProperty("tc-fill", "fill-color", byCode as maplibregl.ExpressionSpecification);
  }
}

export { POINT_LAYERS };
