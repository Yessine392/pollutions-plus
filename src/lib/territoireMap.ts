// Couches MapLibre de la vue Territoire. Séparé de territoire.ts pour que la bibliothèque de carte
// (plus de 1 Mo) ne fasse pas partie du JavaScript chargé avant l'affichage de la page.
import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource } from "maplibre-gl";
import { ARTIF_RAMP, EVOL_RAMP, FOOT_HA, isArtif, isLum, LUM_RAMP, PRATIQUE, BAIGNADE_Q, BIV_COLORS, CHLORD_CLASSES, ZV_COLOR, chlordClass, isAbsent, type Biv, type PestData, type PointsData, RADON_LABELS, type TerrKey, type TerrLayers, bivExprs, bivariate, classify, comCode, communeValues, esc, fillExprs, fmtKg, fmtN, isBiv } from "./territoire";

const FILL_LAYERS = ["tc-fill-fr", "tc-fill", "tc-line"];
const POINT_LAYERS = ["baignade-glow", "baignade", "sis", "chlord-glow", "chlord"];
const POINT_KEYS: TerrKey[] = ["baignade", "nitrates", "chlordecone"]; // couches sans aplat communal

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

  // Zones vulnérables aux nitrates : voile vert acide et liseré, sous les libellés
  map.addSource("nitrates_zv", { type: "geojson", data: empty, tolerance: 0.6 });
  map.addLayer(
    {
      id: "zv-fill",
      type: "fill",
      source: "nitrates_zv",
      layout: { visibility: "none" },
      paint: { "fill-color": ZV_COLOR, "fill-opacity": ["interpolate", ["linear"], ["zoom"], 4, 0.3, 10, 0.18], "fill-antialias": false },
    },
    beforeId,
  );
  map.addLayer(
    {
      id: "zv-line",
      type: "line",
      source: "nitrates_zv",
      layout: { visibility: "none" },
      paint: { "line-color": ZV_COLOR, "line-opacity": 0.75, "line-width": ["interpolate", ["linear"], ["zoom"], 4, 0.3, 10, 1.2] },
    },
    beforeId,
  );

  // Chlordécone : un point par rivière (plein) ou captage d'eau souterraine (cerclé de blanc)
  map.addSource("chlord", { type: "geojson", data: empty });
  const cColor = ["match", ["get", "c"], ...CHLORD_CLASSES.flatMap((k, i) => [i, k.color]), CHLORD_CLASSES[0].color] as unknown as maplibregl.ExpressionSpecification;
  map.addLayer(
    {
      id: "chlord-glow",
      type: "circle",
      source: "chlord",
      layout: { visibility: "none" },
      filter: [">=", ["get", "c"], 2],
      paint: {
        "circle-color": cColor,
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 6, ["*", 4, ["get", "c"]], 12, ["*", 11, ["get", "c"]]],
        "circle-blur": 1,
        "circle-opacity": 0.5,
      },
    },
    pointsBefore,
  );
  map.addLayer(
    {
      id: "chlord",
      type: "circle",
      source: "chlord",
      layout: { visibility: "none", "circle-sort-key": ["get", "c"] },
      paint: {
        "circle-color": cColor,
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 6, ["+", 2, ["*", 0.7, ["get", "c"]]], 12, ["+", 5, ["*", 1.6, ["get", "c"]]]],
        "circle-stroke-color": ["case", ["==", ["get", "m"], "nap"], "rgba(255,255,255,0.9)", "rgba(5,8,14,0.85)"],
        "circle-stroke-width": ["case", ["==", ["get", "m"], "nap"], 1.4, 0.6],
      },
    },
    pointsBefore,
  );
}

const fmtUg = (v: number) => `${v.toLocaleString("fr-FR", { maximumFractionDigits: v < 0.1 ? 3 : v < 10 ? 2 : 1 })} µg/L`;

/** Mini-histogramme SVG du maximum annuel (bulle de survol). */
function yearBars(years: string[], vals: (number | null)[], lim: number) {
  const top = Math.max(lim * 2, ...vals.map((v) => v ?? 0));
  const w = 14;
  const h = 34;
  const bars = vals
    .map((v, i) => {
      if (v == null) return `<rect x="${i * w + 3}" y="${h - 1}" width="${w - 6}" height="1" fill="rgba(255,255,255,.25)"/>`;
      const bh = Math.max(1.5, (Math.sqrt(v) / Math.sqrt(top)) * (h - 2));
      const col = CHLORD_CLASSES[chlordClass(v, v > 0 ? 1 : 0)].color;
      return `<rect x="${i * w + 3}" y="${h - bh}" width="${w - 6}" height="${bh}" rx="1.5" fill="${col}"/>`;
    })
    .join("");
  const ly = h - (Math.sqrt(lim) / Math.sqrt(top)) * (h - 2);
  const labels = years.map((y, i) => `<text x="${i * w + w / 2}" y="${h + 9}" font-size="7" text-anchor="middle" fill="rgba(255,255,255,.5)">${y.slice(2)}</text>`).join("");
  return `<svg width="${years.length * w}" height="${h + 11}" style="display:block;margin-top:6px">${bars}<line x1="0" x2="${years.length * w}" y1="${ly}" y2="${ly}" stroke="rgba(255,255,255,.55)" stroke-dasharray="2 2"/>${labels}</svg>`;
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
    } else if (isArtif(st.key)) {
      const a = st.data.artif;
      if (!a || isAbsent(a)) return;
      const r = a.v[code];
      if (!r) return show(e, nom + line("Pas de mesure pour cette commune"));
      const [ha, pct, ocs, imp] = r;
      const pc = (v: number | null, d = 1) => (v == null ? "–" : `${fmtN(v, d)} %`);
      const bar = (v: number | null, col: string) =>
        v == null ? "" : `<div style="height:4px;border-radius:2px;background:rgba(255,255,255,.08);margin-top:3px"><div style="height:4px;border-radius:2px;width:${Math.min(100, v)}%;background:${col}"></div></div>`;
      const hi = (k: string) => (st.key === k ? "font-weight:600;opacity:1" : "opacity:.8");
      show(
        e,
        `<div style="font-size:10px;letter-spacing:.12em;text-transform:uppercase;color:${ARTIF_RAMP[3]}">Artificialisation des sols</div>` +
          nom +
          `<div style="font-size:12px;margin-top:4px;${hi("artif")}">${ha == null ? "Consommation non mesurée" : `<b>${fmtN(ha, ha < 10 ? 1 : 0)} ha</b> consommés de ${a.periode[0]} à ${a.periode[1]}${ha >= 1 ? ` (${fmtN(ha / FOOT_HA)} terrains de foot)` : ""} · ${pc(pct, 2)} de la commune`}</div>` +
          `<div style="font-size:12px;margin-top:4px;${hi("artif-ocs")}">Sol artificialisé : <b>${pc(ocs)}</b></div>` +
          bar(ocs, ARTIF_RAMP[3]) +
          `<div style="font-size:12px;margin-top:4px;${hi("artif-imp")}">Sol imperméabilisé : <b>${pc(imp)}</b></div>` +
          bar(imp, ARTIF_RAMP[5]),
      );
    } else if (isLum(st.key)) {
      const l = st.data.lumiere;
      if (!l || isAbsent(l)) return;
      const r = l.v[code];
      if (!r) return show(e, nom + line("Pas de mesure pour cette commune"));
      const [rad, ev, p] = r;
      const pr = PRATIQUE[p];
      const a1 = l.annees[l.annees.length - 1];
      const hi = (k: string) => (st.key === k ? "font-weight:600;opacity:1" : "opacity:.8");
      show(
        e,
        `<div style="font-size:10px;letter-spacing:.12em;text-transform:uppercase;color:${LUM_RAMP[5]}">Pollution lumineuse</div>` +
          nom +
          `<div style="font-size:12px;margin-top:4px;${hi("lumiere")}">${rad == null ? "Lumière non mesurée" : `Lumière vers le ciel en ${a1} : <b>${fmtN(rad, rad < 10 ? 2 : 1)}</b> nW/cm²/sr`}</div>` +
          `<div style="font-size:12px;margin-top:4px;${hi("lumiere-evol")}">${ev == null ? "Évolution non calculable (ciel trop sombre)" : `Depuis ${l.annees[0]} : <b style="color:${ev <= -10 ? EVOL_RAMP[1] : ev >= 10 ? EVOL_RAMP[4] : "inherit"}">${ev > 0 ? "+" : ""}${fmtN(ev, 0)} %</b>`}</div>` +
          (pr ? `<div style="font-size:12px;margin-top:4px;${hi("lumiere-ext")}"><span style="display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:5px;background:${pr.color}"></span>${pr.label}</div>` : ""),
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
  map.on("mousemove", "chlord", (e) => {
    const p = e.features?.[0]?.properties;
    const d = get().data.chlordecone;
    if (!p || !d || isAbsent(d)) return;
    const r = d.rows[Number(p.i)];
    if (!r) return;
    const [, nom, milieu, , , max, moy, n, nq, over, date, dernier, annuel] = r;
    const c = CHLORD_CLASSES[chlordClass(max, nq)];
    show(
      e,
      `<div style="font-size:10px;letter-spacing:.12em;text-transform:uppercase;color:${c.color}">${milieu === "nap" ? "Eau souterraine" : "Rivière"} · chlordécone</div>` +
        `<div style="font-weight:600">${esc(nom)}</div>` +
        (nq
          ? line(`Maximum <b style="color:${c.color}">${fmtUg(max)}</b>${max > d.limite ? `, soit ${fmtN(max / d.limite, max / d.limite < 10 ? 1 : 0)} fois la limite au robinet` : ""}`) +
            line(`Moyenne ${fmtUg(moy)} · quantifiée dans ${fmtN(nq)} analyse${nq > 1 ? "s" : ""} sur ${fmtN(n)}${over ? ` · ${fmtN(over)} au-dessus de 0,1 µg/L` : ""}`)
          : line(`Jamais quantifiée en ${fmtN(n)} analyse${n > 1 ? "s" : ""}`)) +
        line(`Dernière analyse : ${date.split("-").reverse().join("/")}${dernier != null && nq ? ` (${dernier > 0 ? fmtUg(dernier) : "non quantifiée"})` : ""}`) +
        yearBars(d.annees, annuel, d.limite) +
        `<div style="opacity:.5;font-size:10px">maximum par année · pointillés : 0,1 µg/L</div>`,
    );
  });
  map.on("mousemove", "zv-fill", (e) => {
    const p = e.features?.[0]?.properties;
    if (!p || !get().active || get().key !== "nitrates") return;
    show(
      e,
      `<div style="font-size:10px;letter-spacing:.12em;text-transform:uppercase;color:${ZV_COLOR}">Zone vulnérable aux nitrates</div>` +
        `<div style="font-weight:600">Bassin ${esc(String(p.bassin))}</div>` +
        line("Programme d'action obligatoire pour limiter les fuites d'azote agricole") +
        (p.maj ? line(`Délimitation mise à jour le ${String(p.maj).split("-").reverse().join("/")}`) : ""),
    );
  });
  for (const l of ["baignade", "sis", "chlord", "zv-fill"])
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
  const fills = st.active && !POINT_KEYS.includes(st.key);
  for (const l of FILL_LAYERS) map.setLayoutProperty(l, "visibility", fills ? "visible" : "none");
  map.setLayoutProperty("baignade", "visibility", st.active && st.key === "baignade" ? "visible" : "none");
  map.setLayoutProperty("baignade-glow", "visibility", st.active && st.key === "baignade" ? "visible" : "none");
  map.setLayoutProperty("sis", "visibility", st.active && st.key === "casias" ? "visible" : "none");
  for (const l of ["zv-fill", "zv-line"]) map.setLayoutProperty(l, "visibility", st.active && st.key === "nitrates" ? "visible" : "none");
  for (const l of ["chlord", "chlord-glow"]) map.setLayoutProperty(l, "visibility", st.active && st.key === "chlordecone" ? "visible" : "none");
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
  const zv = st.data.nitrates_zv;
  if (zv && !isAbsent(zv) && !seen.has(zv)) {
    seen.add(zv);
    (map.getSource("nitrates_zv") as GeoJSONSource | undefined)?.setData(zv);
  }
  const ch = st.data.chlordecone;
  if (ch && !isAbsent(ch) && !seen.has(ch)) {
    seen.add(ch);
    (map.getSource("chlord") as GeoJSONSource | undefined)?.setData({
      type: "FeatureCollection",
      features: ch.rows.map((r, i) => ({ type: "Feature", geometry: { type: "Point", coordinates: [r[3], r[4]] }, properties: { i, m: r[2], c: chlordClass(r[5], r[8]) } })),
    });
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
