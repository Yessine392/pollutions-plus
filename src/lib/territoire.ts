// Vue « Territoire » : ce que le sol, l'agriculture et la géologie laissent autour de nous.
// Aplats par commune (pesticides achetés, anciens sites industriels, radon) et points (baignade, SIS).
// Fichiers construits par scripts/build_territoire.py, chargés seulement quand la vue est ouverte.
import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource } from "maplibre-gl";

export type TerrKey = "pesticides" | "casias" | "radon" | "baignade";

export const TERR: Record<TerrKey, { label: string; short: string; blurb: string; files: TerrFile[] }> = {
  pesticides: {
    label: "Pesticides achetés",
    short: "Pesticides",
    blurb:
      "Kilos de substances actives achetés par les agriculteurs et les professionnels, rapportés à la surface des communes de leur code postal. Le lieu d'achat n'est pas forcément le lieu d'épandage, mais il dessine les grands bassins agricoles.",
    files: ["pesticides"],
  },
  casias: {
    label: "Anciens sites industriels",
    short: "Friches",
    blurb:
      "Garages, usines à gaz, pressings, décharges, dépôts de carburant : l'inventaire historique des activités qui ont pu polluer le sol, compté par commune. Un site recensé n'est pas forcément pollué. En points : les secteurs où l'État impose des précautions avant de construire (SIS).",
    files: ["casias", "sis"],
  },
  radon: {
    label: "Radon",
    short: "Radon",
    blurb:
      "Gaz radioactif naturel qui remonte des sols granitiques et volcaniques et s'accumule dans les maisons mal aérées. Deuxième cause de cancer du poumon après le tabac. Catégorie 3 : mesure du radon recommandée dans les logements.",
    files: ["radon"],
  },
  baignade: {
    label: "Eaux de baignade",
    short: "Baignade",
    blurb:
      "Classement sanitaire de chaque plage, lac et rivière surveillés par les ARS, établi sur les quatre dernières saisons (bactéries d'origine fécale : E. coli et entérocoques).",
    files: ["baignade"],
  },
};
export const terrKeys = Object.keys(TERR) as TerrKey[];

export type TerrFile = "pesticides" | "casias" | "sis" | "radon" | "baignade";
export type PestData = { source: string; annee: number; updated: string; total?: [number, number, number]; columns: string[]; rows: [string, number, number, number, number, number, string[]][] };
export type CasiasData = { source: string; updated: string; total: number; v: Record<string, [number, number, number]> };
export type RadonData = { source: string; updated: string; v: Record<string, 1 | 2 | 3> };
export type PointsData = { source: string; updated: string; columns: string[]; rows: (string | number)[][] };
export type TerrLayers = Partial<{ pesticides: PestData; casias: CasiasData; sis: PointsData; radon: RadonData; baignade: PointsData }>;

// Palette commune aux aplats : nuit → prune → orange → rose → magenta (style sombre et lumineux du site)
const RAMP = ["#1e2a3d", "#4c2a5e", "#8b3a8f", "#d9556b", "#f59e42", "#fde047"];
export const RADON_COLORS: Record<1 | 2 | 3, string> = { 1: "rgba(148,163,184,0.10)", 2: "#c08a3e", 3: "#e8457a" };
export const RADON_LABELS: Record<1 | 2 | 3, string> = { 1: "Faible", 2: "Faible, mais failles ou mines", 3: "Significatif" };
export const BAIGNADE_Q: Record<number, { label: string; color: string }> = {
  4: { label: "Excellente", color: "#38bdf8" },
  3: { label: "Bonne", color: "#34d399" },
  2: { label: "Suffisante", color: "#fbbf24" },
  1: { label: "Insuffisante", color: "#f43f5e" },
  0: { label: "Non classée", color: "#94a3b8" },
};

/** Arrondi lisible d'une borne (2 chiffres significatifs). */
function nice(v: number) {
  if (v <= 0) return 0;
  const p = Math.pow(10, Math.floor(Math.log10(v)) - 1);
  return Math.round(v / p) * p;
}

/** Bornes par quantiles (5 classes), arrondies. */
function quantileBreaks(values: number[]): number[] {
  const s = values.filter((v) => v > 0).sort((a, b) => a - b);
  if (!s.length) return [0];
  const q = (f: number) => s[Math.min(s.length - 1, Math.floor(f * s.length))];
  const b = [0.2, 0.4, 0.6, 0.8, 0.95].map((f) => nice(q(f)));
  return [...new Set(b)].filter((x) => x > 0);
}

export type Classes = { breaks: number[]; colors: string[]; byCode: Map<string, number> };

/** Valeur de chaque commune pour l'aplat en cours (kg/km² ou sites/km²). */
export function communeValues(key: TerrKey, d: TerrLayers): Map<string, number> | null {
  const m = new Map<string, number>();
  if (key === "pesticides") {
    if (!d.pesticides) return null;
    for (const [, kgKm2, , , , , coms] of d.pesticides.rows) for (const c of coms) m.set(c, kgKm2);
  } else if (key === "casias") {
    if (!d.casias) return null;
    for (const [c, [n, , km2]] of Object.entries(d.casias.v)) m.set(c, km2 > 0 ? n / km2 : 0);
  } else if (key === "radon") {
    if (!d.radon) return null;
    for (const [c, v] of Object.entries(d.radon.v)) m.set(c, v);
  } else return null;
  return m;
}

export function classify(key: TerrKey, vals: Map<string, number>): Classes {
  if (key === "radon") return { breaks: [1, 2, 3], colors: [RADON_COLORS[1], RADON_COLORS[2], RADON_COLORS[3]], byCode: vals };
  const breaks = quantileBreaks([...vals.values()]);
  return { breaks, colors: RAMP.slice(0, breaks.length + 1), byCode: vals };
}

function classOf(c: Classes, v: number, key: TerrKey) {
  if (key === "radon") return v - 1;
  let j = 0;
  while (j < c.breaks.length && v > c.breaks[j]) j++;
  return j;
}

// Tuiles communales du site : identifiant numérique (2A004 → 200004), comme comIdNum de PollutionMap
const comIdNum = (code: string) => Number(code.replace("2A", "200").replace("2B", "201"));
const comCode = (id: number) => {
  const s = String(id);
  return s.length === 6 ? (s.startsWith("200") ? "2A" : "2B") + s.slice(3) : s.padStart(5, "0");
};

/** Expressions MapLibre : couleur de chaque commune selon sa classe, par identifiant numérique
 * (tuiles du site) et par code INSEE en propriété (tuiles IGN). */
function fillExprs(key: TerrKey, c: Classes): [unknown, unknown] {
  const groups: string[][] = c.colors.map(() => []);
  for (const [code, v] of c.byCode) groups[classOf(c, v, key)]?.push(code);
  const byId: unknown[] = ["match", ["id"]];
  const byCode: unknown[] = ["match", ["get", "code_insee"]];
  groups.forEach((codes, j) => {
    if (!codes.length) return;
    byId.push(codes.map(comIdNum), c.colors[j]);
    byCode.push(codes, c.colors[j]);
  });
  if (byId.length === 2) return ["rgba(255,255,255,0.03)", "rgba(255,255,255,0.03)"];
  byId.push("rgba(255,255,255,0.03)");
  byCode.push("rgba(255,255,255,0.03)");
  return [byId, byCode];
}

const fmtN = (v: number, d = 0) => v.toLocaleString("fr-FR", { maximumFractionDigits: d });
export const fmtKg = (kg: number) => (kg >= 1000 ? `${fmtN(kg / 1000, kg >= 100000 ? 0 : 1)} t` : `${fmtN(kg)} kg`);
const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);

/** Légende de l'aplat en cours. */
export function legend(key: TerrKey, c: Classes | null): { color: string; label: string }[] {
  if (key === "radon") return ([3, 2, 1] as const).map((k) => ({ color: RADON_COLORS[k], label: `${k} · ${RADON_LABELS[k]}` }));
  if (key === "baignade") return [4, 3, 2, 1, 0].map((q) => ({ color: BAIGNADE_Q[q].color, label: BAIGNADE_Q[q].label }));
  if (!c) return [];
  const unit = key === "pesticides" ? "kg/km²" : "sites/km²";
  const d = key === "pesticides" ? 0 : 2;
  return c.colors
    .map((color, j) => ({
      color,
      label: j === 0 ? `jusqu'à ${fmtN(c.breaks[0], d)} ${unit}` : j === c.breaks.length ? `plus de ${fmtN(c.breaks[j - 1], d)} ${unit}` : `${fmtN(c.breaks[j - 1], d)} à ${fmtN(c.breaks[j], d)} ${unit}`,
    }))
    .reverse();
}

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
    if (st.key === "radon") {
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
    const vals = communeValues(st.key, st.data);
    const [byId, byCode] = vals ? fillExprs(st.key, classify(st.key, vals)) : ["rgba(255,255,255,0.03)", "rgba(255,255,255,0.03)"];
    map.setPaintProperty("tc-fill-fr", "fill-color", byId as maplibregl.ExpressionSpecification);
    map.setPaintProperty("tc-fill", "fill-color", byCode as maplibregl.ExpressionSpecification);
  }
}

export { POINT_LAYERS };
