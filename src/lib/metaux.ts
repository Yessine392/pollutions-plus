// Les métaux mesurés dans les sols (scripts/build_metaux.py) : lecture du fichier, grille de 16 km et
// taille des coulées. Sans carte ni WebGL : partagé par le dessin en direct, la version à plat et la fiche.
import { mercX, mercY } from "./flowLayer.ts";
import type { MetalKey, MetauxData } from "./territoire.ts";

export type MetalId = "cu" | "pb" | "cd" | "hg" | "as" | "zn" | "ni" | "cr";
/** `ref` : teneur (mg/kg) d'une coulée de 7,5 km de rayon ; chaque métal a sa propre échelle de taille. */
export type Metal = { id: MetalId; nom: string; ref: number; vif: string; terne: string; reperes: number[] };
export const METAUX: Record<MetalKey, Metal> = {
  metaux: { id: "cu", nom: "Cuivre", ref: 100, vif: "#FF9048", terne: "#8E4526", reperes: [15, 50, 100, 200, 500] },
  "metaux-pb": { id: "pb", nom: "Plomb", ref: 100, vif: "#A9B4C4", terne: "#434C5B", reperes: [30, 60, 120, 250, 600] },
  "metaux-cd": { id: "cd", nom: "Cadmium", ref: 2, vif: "#F2D65C", terne: "#75601C", reperes: [0.2, 0.5, 1, 2, 5] },
  "metaux-hg": { id: "hg", nom: "Mercure", ref: 0.25, vif: "#E6EBF2", terne: "#6B7380", reperes: [0.05, 0.1, 0.25, 0.5, 1.5] },
  "metaux-as": { id: "as", nom: "Arsenic", ref: 90, vif: "#A8CFA6", terne: "#465F48", reperes: [12, 30, 60, 120, 400] },
  "metaux-zn": { id: "zn", nom: "Zinc", ref: 300, vif: "#9CC8EA", terne: "#3D5A74", reperes: [65, 150, 300, 600, 1200] },
  "metaux-ni": { id: "ni", nom: "Nickel", ref: 110, vif: "#EBD3AE", terne: "#7D6A4E", reperes: [20, 50, 100, 300, 1500] },
  "metaux-cr": { id: "cr", nom: "Chrome", ref: 200, vif: "#B4ECEA", terne: "#3E6E70", reperes: [50, 100, 200, 600, 3000] },
};

/** « de cuivre », « d'arsenic ». */
export const deMetal = (m: Metal) => (m.id === "as" ? "d'arsenic" : `de ${m.nom.toLowerCase()}`);

/** Rayon de la coulée, en km : sa surface est proportionnelle à la teneur. */
export const rayonKm = (v: number, m: Metal) => 7.5 * Math.sqrt(v / m.ref);
/** De loin, une coulée garde sa taille sur le terrain ; plus près, elle grossit moins vite que la carte. */
export const ZOOM_PLEIN = 8;
export const GROSSIT = 1.22;
/** Pixels par km des coulées. Mesuré à 46,5° nord et gardé partout : deux teneurs égales ont la même taille. */
export function pxParKm(z: number): number {
  return ((512 * 2 ** Math.min(z, ZOOM_PLEIN)) / (40075.017 * Math.cos((46.5 * Math.PI) / 180))) * GROSSIT ** Math.max(0, z - ZOOM_PLEIN);
}

export type Mesure = { surf: number | null; seuil: number | null; prof: number | null };
export function mesureMetal(d: MetauxData, r: MetauxData["rows"][number], id: MetalId): Mesure {
  const i = d.columns.indexOf(`${id}_surf`);
  return { surf: r[i] as number | null, seuil: r[i + 1] as number | null, prof: r[i + 2] as number | null };
}
/** Au-dessus de la borne haute habituelle de la région ; faux aussi quand cette borne n'est pas publiée. */
export const depasse = (m: Mesure) => m.surf != null && m.seuil != null && m.surf > m.seuil;

/** Une coulée : ligne du fichier, place (Mercator 0 à 1), maille, rayon en km, au-dessus de l'ordinaire. */
export type Coulee = { ligne: number; x: number; y: number; col: number; lig: number; r: number; fort: boolean };
/** Coulées d'un métal, des plus petites aux plus grandes. */
export function coulees(d: MetauxData, k: MetalKey): Coulee[] {
  const m = METAUX[k];
  return d.rows
    .flatMap((r, ligne) => {
      const v = mesureMetal(d, r, m.id);
      return v.surf == null ? [] : [{ ligne, x: mercX(r[2] as number), y: mercY(r[3] as number), col: r[4] as number, lig: r[5] as number, r: rayonKm(v.surf, m), fort: depasse(v) }];
    })
    .sort((a, b) => a.r - b.r);
}

/** La coulée sous un point (Mercator), à `marge` pixels près ; là où deux se touchent, celle dont le cœur est le plus proche. */
export function couleeSous(l: Coulee[], x: number, y: number, zoom: number, marge = 5): Coulee | null {
  const monde = 512 * 2 ** zoom;
  const k = pxParKm(zoom);
  let mieux: Coulee | null = null;
  let note = 1;
  for (const c of l) {
    const n = (Math.hypot(c.x - x, c.y - y) * monde) / (c.r * k + marge);
    if (n < note) [mieux, note] = [c, n];
  }
  return mieux;
}

export type BilanMetal = { n: number; compares: number; forts: number; mediane: number; tete: { ligne: number; nom: string; surf: number; seuil: number | null }[] };
/** Chiffres nationaux d'un métal : prélèvements, dépassements, médiane et teneurs les plus fortes. */
export function bilanMetal(d: MetauxData, id: MetalId): BilanMetal {
  const l = d.rows.flatMap((r, ligne) => {
    const m = mesureMetal(d, r, id);
    return m.surf == null ? [] : [{ ligne, nom: String(r[1]), surf: m.surf, seuil: m.seuil }];
  });
  l.sort((a, b) => b.surf - a.surf);
  const compares = l.filter((x) => x.seuil != null);
  const mi = l.length >> 1;
  return {
    n: l.length,
    compares: compares.length,
    forts: compares.filter((x) => x.surf > x.seuil!).length,
    mediane: !l.length ? 0 : l.length % 2 ? l[mi].surf : (l[mi - 1].surf + l[mi].surf) / 2,
    tete: l.slice(0, 6),
  };
}

/** Teneur lisible : 0,042 · 1,6 · 14 · 518. */
export const fmtTeneur = (v: number) => v.toLocaleString("fr-FR", v < 100 ? { maximumSignificantDigits: 2 } : { maximumFractionDigits: 0 });

/** Place d'un point dans la grille RMQS, en mailles de 16 km (entiers : centres de maille). La grille est posée
 * en Lambert II étendu ; même calcul que lambert2e() dans scripts/build_metaux.py. */
export function grille(lon: number, lat: number): [number, number] {
  const rad = Math.PI / 180;
  let [a, e2] = [6378137, 0.0066943799901413165];
  const n = a / Math.sqrt(1 - e2 * Math.sin(lat * rad) ** 2);
  const X = n * Math.cos(lat * rad) * Math.cos(lon * rad) + 168;
  const Y = n * Math.cos(lat * rad) * Math.sin(lon * rad) + 60;
  const Z = n * (1 - e2) * Math.sin(lat * rad) - 320;
  [a, e2] = [6378249.2, 1 - (6356515 / 6378249.2) ** 2];
  const p = Math.hypot(X, Y);
  let y = Math.atan2(Z, p * (1 - e2));
  for (let i = 0; i < 4; i++) y = Math.atan2(Z + (e2 * a * Math.sin(y)) / Math.sqrt(1 - e2 * Math.sin(y) ** 2), p);
  const e = Math.sqrt(e2);
  const iso = Math.log(Math.tan(Math.PI / 4 + y / 2) * ((1 - e * Math.sin(y)) / (1 + e * Math.sin(y))) ** (e / 2));
  const r = 11745793.39 * Math.exp(-0.7289686274 * iso);
  const g = 0.7289686274 * (Math.atan2(Y, X) - 2.33722917 * rad);
  return [(600000 + r * Math.sin(g) - 7000) / 16000, (8199695.768 - r * Math.cos(g) - 12000) / 16000];
}
