// L'ozone en vitrail : le pays en carreaux de verre teinté sertis de plomb. Environ 630 carreaux pour la France,
// 4 000 pour une région (scripts/build_vitrail.py), puis un par commune. La lumière traverse le verre et se pose
// en couleurs à côté, vers le sud-est. Couches ordinaires de MapLibre : nettes à tout zoom.
import type { ExpressionSpecification, GeoJSONSource, Map as MLMap, MapSourceDataEvent } from "maplibre-gl";
import { couleurVerre } from "./airFormes.ts";
import { sampleGridSmooth, type AirGrid } from "./grid.ts";
import { encrePapier } from "./pollutants.ts";

/** Zooms où un découpage laisse la place au suivant */
const PASSAGES = [6.7, 8.3];
const FONDU = 0.35;
const SOURCES = ["vitrail-0", "vitrail-1", "communes-fr"];
const VIDE = { type: "FeatureCollection", features: [] } as GeoJSON.FeatureCollection;
type Carreau = { id: string | number; lon: number; lat: number };
export type Heure = { grille: AirGrid; t: number };

const teinte = (repli: string): ExpressionSpecification => ["to-color", ["coalesce", ["feature-state", "vitre"], repli]];

/** Nuance du verre soufflé : deux carreaux de même valeur ne sont pas tout à fait identiques. */
export function nuance([r, g, b]: [number, number, number], id: string | number) {
  const h = (Math.imul(Number(id) || String(id).length * 7919, 2654435761) >>> 0) / 2 ** 32;
  const k = 1 + (h - 0.5) * 0.13;
  return `rgb(${[r, g, b].map((x) => Math.min(255, Math.round(x * k))).join(",")})`;
}

export class Vitrail {
  private map: MLMap;
  private carreaux: Carreau[][] = [[], []];
  private communes = new Map<string | number, Carreau>();
  private charge = [false, false];
  private heure: Heure | null = null;
  private peints = ["", ""];
  private visible = false;
  private jeton = 0;
  private ids: string[] = [];

  constructor(map: MLMap, avant: string | undefined) {
    this.map = map;
    const papier = encrePapier();
    const plomb = papier ? "#2E2B33" : "#08080C";
    for (const n of [0, 1]) map.addSource(SOURCES[n], { type: "geojson", data: VIDE, tolerance: 0, buffer: 32 });
    SOURCES.forEach((source, n) => {
      const debut = n ? PASSAGES[n - 1] : 0;
      const fin = PASSAGES[n];
      const base = { source, ...(n === 2 ? { "source-layer": "commune" } : {}), ...(n ? { minzoom: debut } : {}), ...(fin ? { maxzoom: fin + FONDU } : {}), layout: { visibility: "none" as const } };
      // le découpage suivant se pose sur le précédent, qui ne s'éteint qu'une fois couvert
      const op = (v: number): ExpressionSpecification | number => (n ? ["interpolate", ["linear"], ["zoom"], debut, 0, debut + FONDU, v] : v);
      const large = (a: number, b: number): ExpressionSpecification => ["interpolate", ["exponential", 1.5], ["zoom"], debut || 4.5, a, fin ?? 13, b];
      const biais = (s: number): ExpressionSpecification => ["interpolate", ["linear"], ["zoom"], 5, ["literal", [1.1 * s, 1.3 * s]], 8, ["literal", [1.7 * s, 2 * s]], 13, ["literal", [5 * s, 6 * s]]];
      const poser = (id: string, reste: object) => {
        this.ids.push(`${id}-${n}`);
        map.addLayer({ id: `${id}-${n}`, ...base, ...reste } as Parameters<MLMap["addLayer"]>[0], avant);
      };
      // lumière colorée tombée à côté du verre, en trois voiles de plus en plus pâles
      if (n < 2)
        for (const [i, d] of [16, 11, 6].entries())
          poser(`vitrail-lumiere${i}`, { type: "fill", paint: { "fill-color": teinte("rgba(0,0,0,0)"), "fill-opacity": op(papier ? 0.2 : 0.16), "fill-translate": [d * 0.8, d], "fill-antialias": false } });
      poser("vitrail-verre", { type: "fill", paint: { "fill-color": teinte(papier ? "#DCE6E6" : "#1C2A30"), "fill-opacity": op(papier ? 1 : 0.94), "fill-antialias": false } });
      // chaque carreau est bombé : assombri vers le plomb, clair côté lumière (nord-ouest), sombre à l'opposé
      poser("vitrail-bombe", { type: "line", paint: { "line-color": "#0b1622", "line-width": large(5, 22), "line-blur": large(5, 20), "line-opacity": op(papier ? 0.13 : 0.4) } });
      poser("vitrail-clair", { type: "line", paint: { "line-color": "#fff", "line-width": large(0.9, n === 2 ? 11 : 4), "line-blur": large(0.7, n === 2 ? 10 : 3.4), "line-translate": biais(1), "line-opacity": op(papier ? 0.42 : 0.24) } });
      poser("vitrail-ombre", { type: "line", paint: { "line-color": "#1b0f1e", "line-width": large(0.9, n === 2 ? 12 : 4), "line-blur": large(0.7, n === 2 ? 11 : 3.4), "line-translate": biais(-1), "line-opacity": op(0.3) } });
      poser("vitrail-plomb", { type: "line", layout: { ...base.layout, "line-join": "round" }, paint: { "line-color": plomb, "line-width": large(n ? 0.9 : 1, n === 2 ? 3.6 : 2.2), "line-opacity": op(1) } });
      poser("vitrail-reflet", { type: "line", paint: { "line-color": "#fff", "line-width": large(0.35, 0.9), "line-translate": [-0.45, -0.55], "line-opacity": op(papier ? 0.42 : 0.3) } });
    });
    map.on("moveend", this.suivre);
    map.on("sourcedata", this.arrivee);
  }

  private suivre = () => this.peindre();
  private arrivee = (e: MapSourceDataEvent) => {
    if (e.sourceId === "communes-fr" && e.tile && this.visible) this.peindre();
  };

  montrer(oui: boolean) {
    if (oui === this.visible) return;
    this.visible = oui;
    for (const id of this.ids) if (this.map.getLayer(id)) this.map.setLayoutProperty(id, "visibility", oui ? "visible" : "none");
    if (oui) this.peindre();
  }

  setHeure(h: Heure | null) {
    this.heure = h;
    this.peindre();
  }

  private async lire(n: number) {
    if (this.charge[n]) return;
    this.charge[n] = true;
    try {
      const r = await fetch(`/data/geo/vitrail-${n}.json`);
      if (!r.ok) throw new Error(String(r.status));
      const d = (await r.json()) as GeoJSON.FeatureCollection<GeoJSON.Polygon, { x: number; y: number }>;
      const s = this.map.getSource(SOURCES[n]) as GeoJSONSource | undefined;
      if (!s) return;
      this.carreaux[n] = d.features.map((f) => ({ id: f.id!, lon: f.properties.x, lat: f.properties.y }));
      this.peindre();
      s.setData(d);
    } catch {
      this.charge[n] = false; // réseau coupé : nouvel essai au prochain mouvement
    }
  }

  private peindre() {
    if (!this.visible || this.jeton) return;
    // plusieurs demandes dans la même image n'en font qu'une
    this.jeton = requestAnimationFrame(() => {
      this.jeton = 0;
      const h = this.heure;
      if (!this.visible || !this.map.getSource(SOURCES[0])) return;
      const z = this.map.getZoom();
      const cle = h ? `${h.grille.generatedAt}|${h.t}` : "";
      for (const n of [0, 1]) {
        const utile = n === 0 ? z < PASSAGES[0] + FONDU : z > PASSAGES[0] - 0.4 && z < PASSAGES[1] + FONDU;
        if (!utile) continue;
        if (!this.charge[n]) void this.lire(n);
        if (!h || !this.carreaux[n].length || this.peints[n] === cle) continue;
        this.peints[n] = cle;
        for (const c of this.carreaux[n]) this.teindre(SOURCES[n], c, h);
      }
      if (h && z >= PASSAGES[1]) {
        const vus = new Set<string | number>();
        for (const f of this.map.querySourceFeatures(SOURCES[2], { sourceLayer: "commune" })) {
          if (f.id === undefined || vus.has(f.id)) continue;
          vus.add(f.id);
          let c = this.communes.get(f.id);
          if (!c) {
            const [lon, lat] = milieu(f.geometry);
            c = { id: f.id, lon, lat };
            this.communes.set(f.id, c);
          }
          this.teindre(SOURCES[2], c, h);
        }
      }
    });
  }

  private teindre(source: string, c: Carreau, h: Heure) {
    const v = sampleGridSmooth(h.grille, "ozone", h.t, c.lat, c.lon);
    this.map.setFeatureState(
      { source, id: c.id, ...(source === "communes-fr" ? { sourceLayer: "commune" } : {}) },
      { vitre: v === null ? null : nuance(couleurVerre(v), c.id) },
    );
  }

  detruire() {
    cancelAnimationFrame(this.jeton);
    this.map.off("moveend", this.suivre);
    this.map.off("sourcedata", this.arrivee);
  }
}

/** Milieu de l'emprise d'un contour : bien assez précis pour une valeur qui varie sur 10 km. */
export function milieu(g: GeoJSON.Geometry): [number, number] {
  let [o, s, e, n] = [Infinity, Infinity, -Infinity, -Infinity];
  const lire = (c: unknown): void => {
    if (!Array.isArray(c)) return;
    if (typeof c[0] === "number") {
      const [x, y] = c as number[];
      [o, s, e, n] = [Math.min(o, x), Math.min(s, y), Math.max(e, x), Math.max(n, y)];
    } else c.forEach(lire);
  };
  if ("coordinates" in g) lire(g.coordinates);
  return [(o + e) / 2, (s + n) / 2];
}
