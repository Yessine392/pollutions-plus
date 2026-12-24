// Décharges et incinérateurs de la vue Industrie (public/data/dechets.json, scripts/build_dechets.py) : lecture,
// couleurs et formes. Une décharge est une butte en couches, une par période de cinq ans, au volume du méthane
// déclaré ; un incinérateur est une cheminée, à la hauteur du CO₂ déclaré la dernière année. Mêmes formes et mêmes
// couleurs dans scripts/rendus/dechets.py.
import type { ExpressionSpecification, GeoJSONSource, Map as MLMap } from "maplibre-gl";
import { encrePapier } from "./pollutants.ts";

type Serie = (number | null)[];
export type DechetsData = {
  source: string;
  url: string;
  updated: string;
  annee: number;
  annees: number[];
  /** les quatre couches d'une butte, de la plus ancienne à la plus récente : [première année, dernière] */
  periodes: [number, number][];
  /** tonnes de méthane par an sous lesquelles un site ne publie pas de quantité */
  seuil_ch4: number;
  /** méthane déclaré par les décharges de métropole, en tonnes, année par année */
  ch4_france: number[];
  /** valeurs invraisemblables retirées : [identifiant, nom, gaz, année, tonnes publiées] */
  ecartees: [string, string, "ch4" | "co2", number, number][];
  columns: string[];
  rows: (string | number | null | Serie | [string, string][])[][];
};
export type SiteDechets = {
  id: string;
  /** d : décharge, i : incinérateur */
  sorte: "d" | "i";
  nom: string;
  commune: string;
  insee: string;
  lon: number;
  lat: number;
  centre_commune: 0 | 1;
  /** tonnes par an ; 0 : sous le seuil de déclaration, null : rien de déclaré */
  ch4: Serie | null;
  co2: Serie | null;
  bio: Serie | null;
  /** autres déclarations du même endroit, additionnées à celle-ci */
  reunis: [string, string][];
};
export const ligneDechets = (d: DechetsData, i: number) => Object.fromEntries(d.columns.map((c, k) => [c, d.rows[i][k]])) as SiteDechets;

export const DECHETS = {
  couches: { papier: ["#35283A", "#86394E", "#DE6A45", "#F9C45C"], sombre: ["#7D5BA6", "#C64A78", "#F07C4C", "#FFD67E"] },
  corps: { papier: "#4A6A7C", sombre: "#9DB9CB" },
};
export const couleursDechets = () => {
  const t = encrePapier() ? "papier" : "sombre";
  return { couches: DECHETS.couches[t], corps: DECHETS.corps[t] };
};

/** Méthane d'une décharge pendant chaque période, en tonnes. */
export const parPeriode = (d: DechetsData, s: SiteDechets) => d.periodes.map(([de, a]) => (s.ch4 ?? []).reduce<number>((t, v, i) => t + (d.annees[i] >= de && d.annees[i] <= a ? (v ?? 0) : 0), 0));
/** Ce que montre l'objet : tout le méthane des quatre périodes, ou le CO₂ de la dernière année (tonnes). */
export const quantite = (d: DechetsData, s: SiteDechets) => (s.sorte === "d" ? parPeriode(d, s).reduce((a, b) => a + b, 0) : (s.co2?.at(-1) ?? 0));

const PLAT = 0.48; // hauteur d'une butte d'une seule couche, en part de son rayon
export type Terrasse = { r: number; bas: number; h: number; periode: number };
/** Couches d'une butte de rayon 1 : rayon² × épaisseur suit la quantité de la période. */
export function terrasses(c: number[]): Terrasse[] {
  const total = c.reduce((a, b) => a + b, 0);
  let bas = 0;
  return c.flatMap((q, periode) => {
    if (q <= 0) return [];
    const r = Math.cbrt(c.slice(periode).reduce((a, b) => a + b, 0) / total);
    const h = (PLAT * q) / total / r ** 2;
    bas += h;
    return [{ r, bas: bas - h, h, periode }];
  });
}
/** Tailles du rendu, en km (scripts/rendus/dechets.py) */
export const rayonButte = (tonnes: number) => Math.max(5.7 * Math.cbrt(tonnes / 1000), 2.2);
export const hauteurCheminee = (tonnes: number) => Math.max(0.2 * (tonnes / 1000), 6.2);
export const RAYON_CHEMINEE = 3.1;
export const INCLINAISON = Math.tan((27 * Math.PI) / 180);

export const tonnes = (v: number) => (v >= 1e6 ? `${(v / 1e6).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} million${v >= 2e6 ? "s" : ""} de tonnes` : `${v.toLocaleString("fr-FR")} tonnes`);
/** Le méthane d'une année, en mots : une quantité, « sous le seuil », ou rien de déclaré. */
export const methaneDe = (d: DechetsData, v: number | null) => (v ? `${tonnes(v)} de méthane` : v === 0 ? `moins de ${d.seuil_ch4} tonnes de méthane` : "pas de méthane déclaré");

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
export function dechetsHtml(d: DechetsData, i: number): string {
  const s = ligneDechets(d, i);
  const ligne = (t: string) => `<div style="opacity:.8;font-size:12px;margin-top:2px">${t}</div>`;
  const faits =
    s.sorte === "d"
      ? [`${tonnes(quantite(d, s))} de méthane déclarées depuis ${d.periodes[0][0]}`, `En ${d.annee} : ${methaneDe(d, s.ch4?.at(-1) ?? null)}`]
      : [`${tonnes(quantite(d, s))} de CO₂ déclarées en ${d.annee}`];
  return `<div style="font-weight:600">${esc(s.nom)}</div>${ligne(`${s.sorte === "d" ? "Décharge" : "Incinérateur"} · ${esc(s.commune)}`)}${faits.map(ligne).join("")}<div style="opacity:.55;font-size:10.5px;margin-top:5px">Cliquer : la fiche du site</div>`;
}

/** Version à plat : un disque par site, dont la surface suit la quantité. */
export function poserDechets(map: MLMap) {
  const { couches, corps } = couleursDechets();
  map.addSource("dechets", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  const rayon = (min: number, k: number) => ["+", min, ["*", k, ["get", "t"]]];
  map.addLayer({
    id: "dechets",
    type: "circle",
    source: "dechets",
    layout: { visibility: "none", "circle-sort-key": ["-", ["get", "t"]] }, // les petits passent devant
    paint: {
      "circle-color": ["match", ["get", "sorte"], "d", couches[2], corps],
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, rayon(1.2, 9), 7, rayon(2.5, 22), 11, rayon(6, 40)] as unknown as ExpressionSpecification,
      "circle-opacity": 0.85,
      "circle-stroke-color": encrePapier() ? "rgba(255,253,248,0.9)" : "rgba(5,8,14,0.85)",
      "circle-stroke-width": 1,
    },
  });
}
export function dechetsGeoJSON(d: DechetsData): GeoJSON.FeatureCollection {
  const sites = d.rows.map((_, i) => ligneDechets(d, i));
  const max = { d: 0, i: 0 };
  for (const s of sites) max[s.sorte] = Math.max(max[s.sorte], quantite(d, s));
  return {
    type: "FeatureCollection",
    features: sites.map((s, i) => ({ type: "Feature", geometry: { type: "Point", coordinates: [s.lon, s.lat] }, properties: { i, sorte: s.sorte, t: Math.sqrt(quantite(d, s) / max[s.sorte]) } })),
  };
}
const poses = new WeakMap<MLMap, DechetsData>();
/** Donne les sites à la carte, une fois par jeu de données. */
export function syncDechets(map: MLMap, d: DechetsData | undefined) {
  if (!d || poses.get(map) === d) return;
  poses.set(map, d);
  (map.getSource("dechets") as GeoJSONSource | undefined)?.setData(dechetsGeoJSON(d));
}
