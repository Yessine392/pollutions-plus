// Deux cartes de la vue Industrie, à partir du registre IREP. « Poids » : pour chaque usine, un poids de balance par
// polluant rejeté dans l'air, au volume des tonnes déclarées, posé sur un tapis qui s'enfonce. « Vannes » : les
// usines qui rejettent directement dans l'eau, et le tuyau que suivent leurs rejets jusqu'à la mer
// (scripts/build_rejets_eau.py). Volumes : volumesPres.ts ; tapis : feutreLayer.ts ; images : scripts/rendus/usines.py.
import type { ExpressionSpecification, GeoJSONSource, Map as MLMap } from "maplibre-gl";
import { mercX, mercY } from "./flowLayer.ts";
import { encrePapier } from "./pollutants.ts";

export type Usines = "vannes" | "poids";
export const usinesDepuisParam = (p: string | null): Usines | null => (p === "vannes" || p === "poids" ? p : null);
type Rejet = [milieu: string, polluant: string, kg: number];
export type Registre = { annee: number; columns: string[]; rows: (string | number | null | Rejet[])[][] };

/** Les cinq polluants pesés, dans l'ordre de la planche d'images ; `seuil` : tonnes par an sous lesquelles rien n'est publié. */
export const POIDS = [
  { cle: "so2", mot: "soufre", nom: "Oxydes de soufre", couleur: "#F2B632", seuil: 150 },
  { cle: "nox", mot: "azote", nom: "Oxydes d'azote", couleur: "#D8683C", seuil: 100 },
  { cle: "cov", mot: "solvants", nom: "Solvants et autres composés volatils", couleur: "#B4C2CD", seuil: 30 },
  { cle: "nh3", mot: "ammoniac", nom: "Ammoniac", couleur: "#4FA08A", seuil: 10 },
  { cle: "pm10", mot: "particules", nom: "Particules (PM10)", couleur: "#5B5B6B", seuil: 50 },
] as const;

/** Élevages, décharges et stations d'épuration urbaines figurent au registre, mais ce ne sont pas des usines. */
export function estUsine(activite: string): boolean {
  const a = activite.toLowerCase();
  return !(a.includes("eaux urbaines") || a.includes("collecte et traitement des eaux us") || a.includes("élevage") || a.includes("emplacements pour") || (a.includes("volaille") && a.includes("emplacements")) || a.startsWith("décharges"));
}

export type SitePoids = { id: string; nom: string; commune: string; lon: number; lat: number; /** tonnes par an, dans l'ordre de POIDS */ t: number[]; total: number };
export function sitesPoids(d: Registre): SitePoids[] {
  const c = Object.fromEntries(d.columns.map((k, i) => [k, i]));
  return d.rows.flatMap((r) => {
    const [lon, lat] = [Number(r[c.lon]), Number(r[c.lat])];
    if (r[c.lon] == null || lon < -6 || lon > 10 || lat < 41 || !estUsine(String(r[c.activite] ?? ""))) return [];
    const t = POIDS.map((p) => Number(r[c[p.cle]] ?? 0) / 1000);
    const total = t.reduce((a, b) => a + b, 0);
    return total > 0 ? [{ id: String(r[c.id]), nom: String(r[c.nom]), commune: String(r[c.commune] ?? ""), lon, lat, t, total }] : [];
  });
}
/** Total des cinq polluants, et nombre d'usines qui en rejettent la moitié à elles seules. */
export function resumePoids(sites: SitePoids[]) {
  const total = sites.reduce((s, u) => s + u.total, 0);
  let [reste, moitie] = [total / 2, 0];
  for (const u of [...sites].sort((a, b) => b.total - a.total)) {
    if (reste <= 0) break;
    reste -= u.total;
    moitie++;
  }
  return { n: sites.length, total, moitie };
}

/** Rayon d'un poids au zoom 5,5, en pixels : son volume suit les tonnes. */
export const rayonPoids = (t: number) => Math.max(1.6, 15.5 * Math.cbrt(t / 4810));
/** Taille des poids selon le zoom : ils grossissent moins vite que la carte, et se séparent donc en approchant. */
export const croissancePoids = (z: number) => 1.28 ** (Math.min(z, 10.5) - 5.5);

export type Pose = { x: number; y: number; r: number };
/** Écarte des disques qui se chevauchent, en les gardant au plus près de leur place. Mêmes places à chaque appel. */
export function serrer(l: Pose[], tours = 70): Pose[] {
  // plusieurs poids au même endroit : une amorce en spirale leur donne chacun un côté où partir
  const p = l.map((q, i) => ({ x: q.x + 0.4 * Math.cos(i * 2.399963), y: q.y + 0.4 * Math.sin(i * 2.399963), r: q.r }));
  const max = l.reduce((m, q) => Math.max(m, q.r), 0);
  const ordre = p.map((_, i) => i);
  for (let n = 0; n < tours; n++) {
    if (n < tours * 0.75)
      p.forEach((q, i) => {
        q.x += (l[i].x - q.x) * 0.06;
        q.y += (l[i].y - q.y) * 0.06;
      });
    ordre.sort((a, b) => p[a].x - p[b].x);
    let touche = false;
    for (let a = 0; a < ordre.length; a++) {
      const u = p[ordre[a]];
      for (let b = a + 1; b < ordre.length; b++) {
        const v = p[ordre[b]];
        const dx = v.x - u.x;
        if (dx > u.r + max) break;
        const dy = v.y - u.y;
        const d = Math.hypot(dx, dy) || 1e-3;
        const trop = u.r + v.r - d;
        if (trop <= 0.05) continue;
        touche = true;
        // le plus lourd bouge le moins
        const part = v.r ** 2 / (u.r ** 2 + v.r ** 2);
        const [ex, ey] = [(dx / d) * trop, (dy / d) * trop];
        u.x -= ex * part;
        u.y -= ey * part;
        v.x += ex * (1 - part);
        v.y += ey * (1 - part);
      }
    }
    if (!touche && n >= tours * 0.75) break;
  }
  return p;
}

/** Creux du tapis sous les poids, de 0 à 1, sur une grille en Mercator. */
export type Creux = { n: number; rect: [number, number, number, number]; v: Float32Array };
const KM = 1 / (40075 * Math.cos((46.5 * Math.PI) / 180)); // un kilomètre au milieu du pays, en Mercator
export function creuser(sites: SitePoids[], rect: Creux["rect"], n = 128): Creux {
  const v = new Float32Array(n * n);
  const [x0, y0, x1, y1] = rect;
  const [px, py] = [(x1 - x0) / (n - 1), (y1 - y0) / (n - 1)];
  const portee = 130 * KM;
  for (const s of sites) {
    const [x, y] = [mercX(s.lon), mercY(s.lat)];
    const [i0, i1] = [Math.max(0, Math.ceil((x - portee - x0) / px)), Math.min(n - 1, Math.floor((x + portee - x0) / px))];
    const [j0, j1] = [Math.max(0, Math.ceil((y - portee - y0) / py)), Math.min(n - 1, Math.floor((y + portee - y0) / py))];
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const d2 = ((x0 + i * px - x) ** 2 + (y0 + j * py - y) ** 2) / KM ** 2;
        v[j * n + i] += (s.total / 2) * (Math.exp(-d2 / (2 * 42 ** 2)) + Math.exp(-d2 / (2 * 20 ** 2)));
      }
  }
  return { n, rect, v: v.map((t) => 1 - Math.exp(-t / 2600)) };
}
export function creuxEn(c: Creux, x: number, y: number): number {
  const [x0, y0, x1, y1] = c.rect;
  const [u, w] = [((x - x0) / (x1 - x0)) * (c.n - 1), ((y - y0) / (y1 - y0)) * (c.n - 1)];
  const [i, j] = [Math.floor(u), Math.floor(w)];
  if (i < 0 || j < 0 || i >= c.n - 1 || j >= c.n - 1) return 0;
  const [a, b] = [u - i, w - j];
  const g = (k: number, l: number) => c.v[(j + l) * c.n + i + k];
  return (g(0, 0) * (1 - a) + g(1, 0) * a) * (1 - b) + (g(0, 1) * (1 - a) + g(1, 1) * a) * b;
}
/** Profondeur du plus grand creux, en pixels au zoom 5,5 */
export const PROFONDEUR = 17;

export type RejetsEau = {
  source: string;
  annee: number;
  seuil_t: number;
  total_t: number;
  /** papeteries et cartonneries : nombre, tonnes */
  papier: [number, number];
  columns: string[];
  rows: (string | number | null)[][];
  /** morceaux de tuyau : 0 lissé pour la vue d'ensemble ou 1 au plus près de la rivière, tonnes cumulées, mg/L ajoutés (null en mer), tracé lon, lat à la suite */
  tuyaux: [niveau: 0 | 1, t: number, mgl: number | null, trace: number[]][];
  updated: string;
};
export type SiteEau = {
  id: string;
  nom: string;
  commune: string;
  activite: string;
  lon: number;
  lat: number;
  /** tonnes de DCO par an, seule puis avec tout l'amont */
  t: number;
  cumul: number;
  riviere: string;
  mer: 0 | 1;
  /** mg/L que ce site ajoute au débit moyen ; null : en mer, ou cours d'eau trop petit pour le chiffrer */
  mgl: number | null;
};
export const ligneEau = (d: RejetsEau, i: number) => Object.fromEntries(d.columns.map((c, k) => [c, d.rows[i][k]])) as SiteEau;

export const VANNES = {
  seuils: [0.03, 0.1, 0.3, 1, 3],
  mots: ["moins de 0,03", "0,03 à 0,1", "0,1 à 0,3", "0,3 à 1", "1 à 3", "plus de 3"],
  // du plus dilué au plus concentré : vers le noir sur le papier, vers la lumière sur le fond sombre
  papier: ["#F6D98B", "#EFB23F", "#D97F22", "#A34A1B", "#5E2417", "#241012"],
  sombre: ["#5E5640", "#8A6E35", "#BF8A2E", "#EBA63A", "#FFCB6B", "#FFF0C2"],
  mer: { papier: "#8C8478", sombre: "#8792A3" },
  volant: "#C8262B",
};
export const teintesVannes = () => (encrePapier() ? VANNES.papier : VANNES.sombre);
export const teinteMer = () => VANNES.mer[encrePapier() ? "papier" : "sombre"];
export const teinteAjout = (mgl: number | null) => (mgl == null ? teinteMer() : teintesVannes()[VANNES.seuils.filter((s) => mgl >= s).length]);

const nb = (v: number, n = 0) => v.toLocaleString("fr-FR", { maximumFractionDigits: n });
/** Tonnes, avec une décimale sous 10. */
export const tonnesUsine = (t: number) => `${nb(t, t < 10 ? 1 : 0)} t`;
/** Milligrammes par litre ; au-delà de 6, le débit d'un petit cours d'eau est trop incertain pour en dire plus. */
export const ajoutLisible = (mgl: number) => (mgl > 6 ? "plus de 6 mg/L" : `${mgl < 0.01 ? "moins de 0,01" : nb(mgl, mgl < 0.1 ? 2 : 1)} mg/L`);

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const bas = (s: string) => `<div style="opacity:.6;font-size:11px;margin-top:3px">${s}</div>`;
const tete = (nom: string, commune: string) => `<strong>${esc(nom)}</strong><br/><span style="opacity:.7">${esc(commune)}</span>`;
export function poidsHtml(s: SitePoids, k: number | null, annee: number): string {
  const l = POIDS.map((p, i) => ({ p, i, t: s.t[i] }))
    .filter((x) => x.t > 0)
    .sort((a, b) => Number(b.i === k) - Number(a.i === k) || b.t - a.t);
  return (
    tete(s.nom, s.commune) +
    l.map(({ p, i, t }) => `<div style="font-size:12px${i === k || k == null ? "" : ";opacity:.7"}"><span style="display:inline-block;width:8px;height:8px;border-radius:9999px;background:${p.couleur};margin-right:6px"></span>${p.nom} : <strong>${tonnesUsine(t)}</strong></div>`).join("") +
    bas(`Rejeté dans l'air en ${annee}. Cliquer : la fiche`)
  );
}
export const vanneHtml = (s: SiteEau, annee: number) =>
  `${tete(s.nom, s.commune)}<br/><strong>${tonnesUsine(s.t)}</strong> de matières polluantes (DCO) versées ${s.mer ? "en mer" : "dans l'eau"} en ${annee}${s.riviere ? `<br/><span style="opacity:.75">Vers : ${esc(s.riviere)}</span>` : ""}${bas("Cliquer : la fiche")}`;
export const tuyauHtml = (t: number, mgl: number | null) =>
  mgl == null
    ? `<strong>${tonnesUsine(t)}</strong> par an, directement en mer`
    : `<strong>${tonnesUsine(t)}</strong> par an, versées en amont et additionnées<br/><span style="opacity:.75">soit ${ajoutLisible(mgl)} de plus, au débit moyen</span>`;

/** Sites en disques, pour la version aplatie, le clic et le clavier. */
export function usinesGeoJSON(vue: Usines, sites: SitePoids[], eau: RejetsEau | null): GeoJSON.FeatureCollection {
  const l =
    vue === "poids"
      ? sites.map((s, i) => ({ i, id: s.id, lon: s.lon, lat: s.lat, t: Math.sqrt(s.total / 7000), c: POIDS[s.t.indexOf(Math.max(...s.t))].couleur }))
      : (eau?.rows ?? []).map((_, i) => {
          const s = ligneEau(eau!, i);
          return { i, id: s.id, lon: s.lon, lat: s.lat, t: Math.sqrt(s.t / 14000), c: VANNES.volant };
        });
  return { type: "FeatureCollection", features: l.map(({ lon, lat, ...properties }) => ({ type: "Feature", geometry: { type: "Point", coordinates: [lon, lat] }, properties })) };
}
/** Largeur d'un tuyau au zoom 5,5, en pixels : sa section suit les tonnes. */
export const largeurTuyau = (t: number) => Math.max(1.8, 15 * Math.sqrt(t / 6420));
const melange = (a: string, b: string, k: number) => `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, "0")).join("")}`;
export function tuyauxGeoJSON(d: RejetsEau): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: d.tuyaux.map(([n, t, mgl, trace]) => {
      const c = teinteAjout(mgl);
      const coordinates: [number, number][] = [];
      for (let i = 0; i < trace.length; i += 2) coordinates.push([trace[i], trace[i + 1]]);
      return { type: "Feature", geometry: { type: "LineString", coordinates }, properties: { n, t, mgl: mgl ?? -1, w: largeurTuyau(t), c, bord: melange(c, "#000000", 0.42), clair: melange(c, "#ffffff", 0.28), eclat: melange(c, "#ffffff", 0.7) } };
    }),
  };
}

/** Le tuyau, du dessous vers le dessus : ombre, bord sombre, corps, jour, reflet ; à plat, le corps seul. */
const TUBE = [
  { id: "tuyaux-ombre", part: 1.05, couleur: null, dx: 2.5 },
  { id: "tuyaux-bord", part: 1, couleur: "bord", dx: 0 },
  { id: "tuyaux", part: 0.82, couleur: "c", dx: 0 },
  { id: "tuyaux-clair", part: 0.44, couleur: "clair", dx: -0.5 },
  { id: "tuyaux-eclat", part: 0.13, couleur: "eclat", dx: -0.8 },
] as const;
export function poserUsines(map: MLMap, avant?: string) {
  const vide = { type: "FeatureCollection", features: [] } as GeoJSON.FeatureCollection;
  map.addSource("tuyaux", { type: "geojson", data: vide, tolerance: 0.2 });
  map.addSource("usines", { type: "geojson", data: vide });
  const papier = encrePapier();
  for (const { id, part, couleur, dx } of TUBE) {
    const l = (k: number) => ["*", k * part, ["get", "w"]];
    map.addLayer(
      {
        id,
        type: "line",
        source: "tuyaux",
        filter: ["==", ["get", "n"], ["step", ["zoom"], 0, 8, 1]] as unknown as ExpressionSpecification,
        layout: { visibility: "none", "line-cap": "round", "line-join": "round", "line-sort-key": ["get", "t"] },
        paint: {
          "line-color": couleur ? ["get", couleur] : papier ? "#4a3a2c" : "#000000",
          "line-width": ["interpolate", ["linear"], ["zoom"], 4, l(0.72), 5.5, l(1), 8, l(1.5), 11, l(2), 16, l(2.8)] as unknown as ExpressionSpecification,
          "line-translate": [dx, dx * 1.2],
          "line-translate-anchor": "viewport",
          ...(couleur ? {} : { "line-blur": 4, "line-opacity": papier ? 0.34 : 0.55 }),
        },
      },
      avant,
    );
  }
  const rayon = (min: number, k: number) => ["+", min, ["*", k, ["get", "t"]]];
  map.addLayer({
    id: "usines",
    type: "circle",
    source: "usines",
    layout: { visibility: "none", "circle-sort-key": ["-", ["get", "t"]] }, // les petits passent devant
    paint: {
      "circle-color": ["get", "c"],
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, rayon(1.4, 11), 7, rayon(3, 24), 11, rayon(6, 40)] as unknown as ExpressionSpecification,
      "circle-opacity": 0.9,
      "circle-stroke-color": papier ? "rgba(255,253,248,0.9)" : "rgba(5,8,14,0.85)",
      "circle-stroke-width": 1,
    },
  });
}
const poses = new WeakMap<MLMap, { sites?: object; vue?: Usines | null; eau?: object }>();
/** Montre les disques et les tuyaux de la carte demandée ; `volume` : les tuyaux prennent leur relief. */
export function syncUsines(map: MLMap, vue: Usines | null, sites: SitePoids[], eau: RejetsEau | null, volume: boolean) {
  map.setLayoutProperty("usines", "visibility", vue ? "visible" : "none");
  for (const { id } of TUBE) map.setLayoutProperty(id, "visibility", vue === "vannes" && (volume || id === "tuyaux") ? "visible" : "none");
  if (!vue) return;
  const p = poses.get(map) ?? {};
  poses.set(map, p);
  const donnee = vue === "poids" ? sites : (eau ?? undefined);
  if (donnee && (p.sites !== donnee || p.vue !== vue)) {
    p.sites = donnee;
    p.vue = vue;
    (map.getSource("usines") as GeoJSONSource).setData(usinesGeoJSON(vue, sites, eau));
  }
  if (vue === "vannes" && eau && p.eau !== eau) {
    p.eau = eau;
    (map.getSource("tuyaux") as GeoJSONSource).setData(tuyauxGeoJSON(eau));
  }
}
