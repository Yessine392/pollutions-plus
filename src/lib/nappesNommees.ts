// Les nappes par leur nom, de près : une étendue d'eau par nappe entre deux berges, dans ses contours officiels
// (Sandre). Elles prennent la suite du rendu masses-* (scripts/rendus/masses.py) et gardent son épaisseur : la berge
// a un dessus éclairé, un flanc à l'ombre et porte une ombre sur l'eau. De loin, l'aplat, invisible, ne sert
// qu'au survol et au clic, et les noms se posent sur l'image. Ici aussi : où se trouve la nappe et ce qu'elle porte.
import type { ExpressionSpecification, FilterSpecification, GeoJSONSource, Map as MLMap } from "maplibre-gl";
import { NAPPES_CREUX, NAPPES_EAU, NAPPES_SOL, type NappeKey } from "./papier.ts";
import { encrePapier } from "./pollutants.ts";
import { ZOOM_PRES } from "./volumes.ts";

/** Pour un polluant : médiane des points de la nappe (null sous trois points), nombre de points, points au-dessus du repère en moyenne */
export type Bilan = [mediane: number | null, points: number, audessus: number];
export type Masse = [nom: string, lon: number, lat: number, rayonKm: number, bilans: Record<string, Bilan>];
/** public/data/carte/masses.json (scripts/build_carte.mjs) */
export type Masses = { source: string; updated: string | null; debut?: string; v: Record<string, Masse> };
/** Sous ce nombre de points, pas de couleur : la même règle que dans le rendu */
export const MINI_POINTS = 3;

/** Rang du palier d'une valeur, de 0 (la plus pâle) à 9. */
export const palier = (k: NappeKey, v: number) => NAPPES_CREUX.seuils[k].filter((s) => v >= s).length;
export const teinteEau = (k: NappeKey, v: number | null | undefined) => (v == null ? NAPPES_SOL[encrePapier() ? "papier" : "sombre"] : NAPPES_EAU[encrePapier() ? "papier" : "sombre"][palier(k, v)]);

/** Nom court pour une étiquette : sans la précision entre parenthèses, coupé au dernier mot entier. */
export function nomCourt(nom: string, max = 44): string {
  const n = nom.replace(/\s*\([^)]*\)/g, "").replace(/ (?:du|des|de la|de l['’]|dans les?) bassins? versants?.*$/i, "").trim();
  if (n.length <= max) return n;
  return `${n.slice(0, max + 1).replace(/[\s,'’-]+\S*$/, "").replace(/ (?:de|du|des|la|le|les|et|en|à|au|aux|sur|entre|dans)$/i, "")}…`;
}

const zoom = (...p: number[]) => ["interpolate", ["exponential", 1.4], ["zoom"], ...p] as unknown as ExpressionSpecification;
const PRES = ["interpolate", ["linear"], ["zoom"], ZOOM_PRES[0], 0, 8, 1] as unknown as ExpressionSpecification;
export const COUCHES_MASSES = ["masses-eau", "masses-rides", "masses-ombre", "masses-flanc", "masses-berge", "masses-lisiere", "masses-vise", "masses-noms"];

/** Pose les couches, une seule fois, au premier besoin. */
function poser(map: MLMap, before: string) {
  const noms = map.getStyle().layers.find((l) => l.type === "symbol" && map.getLayoutProperty(l.id, "text-font"));
  const police = noms ? (map.getLayoutProperty(noms.id, "text-font") as string[]) : ["Open Sans Regular"];
  const papier = encrePapier();
  map.addSource("masses", { type: "vector", tiles: [`${window.location.origin}/data/geo/nappes/{z}/{x}/{y}.pbf`], minzoom: 4, maxzoom: 9, promoteId: "code" });
  map.addSource("masses-noms", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  const commun = { source: "masses", "source-layer": "nappe", layout: { visibility: "none" as const, "line-join": "round" as const } };
  map.addLayer({ id: "masses-eau", type: "fill", source: "masses", "source-layer": "nappe", layout: { visibility: "none" }, paint: { "fill-opacity": PRES, "fill-antialias": false } }, before);
  const trait = (id: string, couleur: string, largeur: ExpressionSpecification, decalage: [number, number], flou = 0) =>
    map.addLayer(
      {
        id,
        type: "line",
        ...commun,
        minzoom: ZOOM_PRES[0],
        paint: { "line-color": couleur, "line-width": largeur, "line-blur": flou, "line-translate": decalage, "line-translate-anchor": "viewport", "line-opacity": PRES },
      },
      before,
    );
  // la lumière vient du nord-ouest : l'ombre tombe sur l'eau au sud-est, le flanc visible est celui du sud
  // rides de l'eau, comme dans le rendu : un motif, pas une donnée
  if (!map.hasImage("rides")) map.addImage("rides", rides(), { pixelRatio: 2 });
  map.addLayer({ id: "masses-rides", type: "fill", source: "masses", "source-layer": "nappe", minzoom: ZOOM_PRES[0], layout: { visibility: "none" }, paint: { "fill-pattern": "rides", "fill-opacity": PRES } }, before);
  trait("masses-ombre", papier ? "rgba(58,34,20,0.34)" : "rgba(0,0,0,0.6)", zoom(8, 4.5, 12, 22), [3.5, 5], 5);
  trait("masses-flanc", papier ? "#B9A988" : "#1A2235", zoom(8, 2, 12, 10), [0, 2.6]);
  trait("masses-berge", papier ? "#F6F2E8" : "#53648A", zoom(8, 1.9, 12, 9.5), [0, 0]);
  trait("masses-lisiere", papier ? "#FFFFFF" : "#8FA4CF", zoom(8, 0.4, 12, 1.6), [-0.5, -0.9]);
  map.addLayer(
    {
      id: "masses-vise",
      type: "line",
      ...commun,
      filter: ["==", ["get", "code"], ""],
      paint: { "line-color": papier ? "#2a1220" : "#ffffff", "line-width": zoom(5, 1.6, 12, 3.4) },
    },
    before,
  );
  map.addLayer(
    {
      id: "masses-noms",
      type: "symbol",
      source: "masses-noms",
      // une nappe est nommée quand son nom tient à peu près dans son étendue
      filter: [">=", ["*", ["get", "r"], ["^", 2, ["zoom"]]], 640] as unknown as ExpressionSpecification,
      layout: {
        visibility: "none",
        "text-field": ["format", ["get", "nom"], {}, "\n", {}, ["get", "valeur"], { "font-scale": 0.92 }],
        "text-font": police,
        "text-size": zoom(5, 10.5, 8, 12.5, 12, 15),
        "text-max-width": 9,
        "text-padding": 6,
        "symbol-sort-key": ["-", 0, ["get", "r"]],
      },
      // encre claire sur une eau chargée, foncée sur une eau pâle
      paint: {
        "text-color": papier ? ["case", ["get", "chargee"], "#ffffff", "#24131c"] : "#ffffff",
        "text-halo-color": papier ? ["case", ["get", "chargee"], "rgba(52,12,24,0.75)", "rgba(255,252,244,0.8)"] : "rgba(6,9,18,0.8)",
        "text-halo-width": 1.4,
        "text-halo-blur": 0.6,
      },
    },
  );
}

/** Rides : une somme d'ondes entières sur le carreau, donc sans raccord visible. */
function rides(): { width: number; height: number; data: Uint8ClampedArray } {
  const n = 256;
  const data = new Uint8ClampedArray(n * n * 4);
  const t = (2 * Math.PI) / n;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const tord = 1.6 * Math.sin(t * (2 * x + 3 * y)) + 1.1 * Math.sin(t * (5 * y - 3 * x) + 1.7);
      const v = 0.5 * Math.sin(t * (4 * x + 13 * y) + tord) + 0.3 * Math.sin(t * (17 * y - 6 * x) + 1.4 * tord) + 0.2 * Math.sin(t * (9 * x + 21 * y) - tord);
      const crete = Math.max(0, v) ** 3;
      data.set(v > 0 ? [255, 255, 255, crete * 46] : [30, 8, 16, Math.abs(v) * 20], (y * n + x) * 4);
    }
  return { width: n, height: n, data };
}

/** Montre les nappes nommées pour un polluant, ou rien. */
export function syncMasses(map: MLMap, d: Masses | null, k: NappeKey | null, before: string, unite: string) {
  const on = !!d && !!k;
  if (on && !map.getSource("masses")) poser(map, before);
  for (const id of COUCHES_MASSES) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
  if (!d || !k || !map.getSource("masses")) return;
  // une couleur par palier : les codes d'un même palier vont ensemble
  const groupes = new Map<string, string[]>();
  for (const [code, m] of Object.entries(d.v)) {
    const v = m[4][k]?.[0];
    if (v == null) continue;
    const c = teinteEau(k, v);
    groupes.set(c, [...(groupes.get(c) ?? []), code]);
  }
  // une nappe sans couleur est du sol nu : ni rides ni berge, comme dans le rendu
  const enEau = ["in", ["get", "code"], ["literal", [...groupes.values()].flat()]] as unknown as FilterSpecification;
  for (const id of ["masses-rides", "masses-ombre", "masses-flanc", "masses-berge", "masses-lisiere"]) map.setFilter(id, enEau);
  const sol = teinteEau(k, null);
  map.setPaintProperty("masses-eau", "fill-color", groupes.size ? (["match", ["get", "code"], ...[...groupes].flatMap(([c, l]) => [l, c]), sol] as unknown as ExpressionSpecification) : sol);
  (map.getSource("masses-noms") as GeoJSONSource).setData({
    type: "FeatureCollection",
    features: Object.entries(d.v).flatMap(([code, [nom, lon, lat, r, b]]) => {
      const v = b[k]?.[0];
      return v == null ? [] : [{ type: "Feature" as const, geometry: { type: "Point" as const, coordinates: [lon, lat] }, properties: { code, nom: nomCourt(nom), r, chargee: palier(k, v) >= 5, valeur: v ? `${v.toLocaleString("fr-FR", { maximumFractionDigits: k === "nno3" ? 0 : 3 })} ${unite}` : "non quantifié" } }];
    }),
  });
}

/** Cerne une nappe, ou aucune. */
export function cernerMasse(map: MLMap, code: string | null) {
  if (map.getLayer("masses-vise")) map.setFilter("masses-vise", ["==", ["get", "code"], code ?? ""]);
}
