// Ammoniac de l'agriculture : lecture de public/data/ammoniac.json (scripts/build_ammoniac.py), mailles et couleurs.
// La carte est une bâche cousue en carreaux que le gaz gonfle : la hauteur suit les tonnes par km², la couleur
// la part qui sort des bâtiments d'élevage. Séparé du dessin (bacheLayer.ts) pour se tester sans navigateur.
import { encrePapier, paletteCvd } from "./pollutants.ts";

export type AmmoniacDep = { code: string; nom: string; km2: number; bat: number; champs: number };
export type Ammoniac = {
  source: string;
  url: string;
  updated: string;
  annee: number;
  /** tonnes en métropole : bâtiments et fosses, puis engrais, épandage et pâture */
  bat: number;
  champs: number;
  km2: number;
  /** du plus au moins chargé par km² */
  departements: AmmoniacDep[];
  /** colonne, ligne (dixièmes de degré), km² de terre, kg des bâtiments, kg des champs, rang du département */
  mailles: number[];
};

/** Un carreau de la bâche. `cle` : « l,i,j », l = largeur en mailles (3 de loin, 1 de près). */
export type Carreau = { cle: string; i: number; j: number; l: 1 | 3; km2: number; bat: number; champs: number; dep: number; dens: number; part: number };
const HAUT = { 1: 1, 3: 2 } as const; // 0,3° sur 0,2° : à peu près carré sous nos latitudes, 22 km
const [I0, J0] = [-60, 410];
/** Sous 8 km² de terre (un dixième de maille), le rapport aux km² ne veut rien dire : on prend celui du grand carreau. */
const TERRE_MIN = 8;

const faire = (l: 1 | 3, i: number, j: number, km2: number, bat: number, champs: number, dep: number): Carreau => {
  const t = bat + champs;
  return { cle: `${l},${i},${j}`, i, j, l, km2, bat, champs, dep, dens: t / 1000 / Math.max(km2, 0.1), part: t ? bat / t : 0 };
};
const parent = (i: number, j: number) => [I0 + Math.floor((i - I0) / 3) * 3, J0 + Math.floor((j - J0) / 2) * 2] as const;

export type Bache = { grands: Map<string, Carreau>; petits: Map<string, Carreau> };
export function carreaux(d: Pick<Ammoniac, "mailles">): Bache {
  const sommes = new Map<string, { s: [number, number, number, number, number]; terres: Map<number, number> }>();
  const m = d.mailles;
  for (let n = 0; n < m.length; n += 6) {
    const [i, j] = parent(m[n], m[n + 1]);
    const g = sommes.get(`3,${i},${j}`) ?? { s: [i, j, 0, 0, 0], terres: new Map() };
    for (const k of [2, 3, 4]) g.s[k] += m[n + k];
    g.terres.set(m[n + 5], (g.terres.get(m[n + 5]) ?? 0) + m[n + 2]);
    sommes.set(`3,${i},${j}`, g);
  }
  // le département d'un grand carreau : celui qui y a le plus de terre
  const grands = new Map([...sommes].map(([k, { s, terres }]) => [k, faire(3, ...s, [...terres].sort((a, b) => b[1] - a[1])[0][0])]));
  const petits = new Map<string, Carreau>();
  for (let n = 0; n < m.length; n += 6) {
    const c = faire(1, m[n], m[n + 1], m[n + 2], m[n + 3], m[n + 4], m[n + 5]);
    const g = grands.get(`3,${parent(c.i, c.j).join()}`)!;
    if (c.km2 < TERRE_MIN) Object.assign(c, { dens: g.dens, part: g.part });
    petits.set(c.cle, c);
  }
  return { grands, petits };
}
export const carreauEn = (b: Bache, l: 1 | 3, lon: number, lat: number): Carreau | null => {
  const [i, j] = [Math.floor(lon * 10), Math.floor(lat * 10)];
  return (l === 3 ? b.grands.get(`3,${parent(i, j).join()}`) : b.petits.get(`1,${i},${j}`)) ?? null;
};
export const carreauDe = (b: Bache, cle: string): Carreau | null => b.grands.get(cle) ?? b.petits.get(cle) ?? null;
/** ouest, sud, est, nord */
export const emprise = (c: Pick<Carreau, "i" | "j" | "l">): [number, number, number, number] => [c.i / 10, c.j / 10, (c.i + c.l) / 10, (c.j + HAUT[c.l]) / 10];
export const centreCarreau = (c: Carreau): [number, number] => {
  const [o, s, e, n] = emprise(c);
  return [(o + e) / 2, (s + n) / 2];
};

/** Profil d'un carreau gonflé, cousu sur ses quatre bords : 0 à la couture, 1 au milieu (u, v de -1 à 1). */
export const bosse = (u: number, v: number) => (Math.max(0, 1 - Math.abs(u) ** 2.6) * Math.max(0, 1 - Math.abs(v) ** 2.6)) ** 0.62;

type Rvb = [number, number, number];
const TEINTES = {
  clair: { vide: "#efe7d3", champs: "#e9ae1e", mixte: "#e2602f", bat: "#b3176a" },
  // sur fond noir, la bâche dégonflée est sombre et c'est le gaz qui l'éclaire
  sombre: { vide: "#2b2f3e", champs: "#f2bd35", mixte: "#f0703a", bat: "#d8308a" },
  // daltonisme : de l'orange au bleu, par un gris rosé
  cvdClair: { vide: "#efe9dc", champs: "#e69f00", mixte: "#a99aa8", bat: "#0b4f86" },
  cvdSombre: { vide: "#2b2f3e", champs: "#f0b429", mixte: "#b9a9ba", bat: "#3f8fd0" },
};
const lin = (h: string) => [1, 3, 5].map((k) => { const c = parseInt(h.slice(k, k + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }) as Rvb;
const srgb = (c: Rvb) => c.map((v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)) as Rvb;
const meler = (a: Rvb, b: Rvb, t: number) => a.map((v, k) => v + (b[k] - v) * t) as Rvb;
/** Couleur d'un carreau (0 à 1) : la part des bâtiments (de 8 à 50 %) choisit la teinte, la quantité la rend vive. */
export function teinteAmmoniac(dens: number, part: number, clair = encrePapier(), cvd = paletteCvd()): Rvb {
  const t = TEINTES[cvd ? (clair ? "cvdClair" : "cvdSombre") : clair ? "clair" : "sombre"];
  const p = Math.max(0, Math.min(1, (part - 0.08) / 0.42));
  const vif = p < 0.5 ? meler(lin(t.champs), lin(t.mixte), p * 2) : meler(lin(t.mixte), lin(t.bat), p * 2 - 1);
  return srgb(meler(lin(t.vide), vif, dens > 0 ? Math.min(1, 0.1 + 0.9 * (dens / 3) ** 0.65) : 0));
}
export const css = (c: Rvb) => `rgb(${c.map((v) => Math.round(v * 255)).join()})`;

export const DENSITES = [0.5, 1.5, 3.5]; // lignes de la légende, t/km²
export const PARTS = [0.1, 0.3, 0.5];
const nb = (v: number, d: number) => v.toLocaleString("fr-FR", { minimumFractionDigits: d, maximumFractionDigits: d });
/** Tonnes par km² : deux décimales sous 0,1, une au-delà. */
export const parKm2 = (v: number) => (v > 0 && v < 0.005 ? "moins de 0,01" : nb(v, v < 0.095 ? 2 : 1));
export const tonnes = (kg: number) => (kg < 1000 ? `${Math.round(kg).toLocaleString("fr-FR")} kg` : `${Math.round(kg / 1000).toLocaleString("fr-FR")} t`);
export const densDep = (d: Pick<AmmoniacDep, "bat" | "champs" | "km2">) => (d.bat + d.champs) / d.km2;
export const partBat = (d: { bat: number; champs: number }) => d.bat / Math.max(1e-9, d.bat + d.champs);
export const pct = (v: number) => `${Math.round(v * 100)} %`;

/** Le carreau le plus chargé de chacun des premiers départements, pour les libellés de la carte. */
export const sommets = (d: Ammoniac, b: Bache, n: number) =>
  d.departements.slice(0, n).flatMap((dep, k) => {
    const c = [...b.grands.values()].filter((x) => x.dep === k).sort((x, y) => y.dens - x.dens)[0];
    return c ? [{ dep, c }] : [];
  });

/** Texte de survol : « 3,5 t par km², dont 55 % des bâtiments d'élevage ». */
export const lireCarreau = (c: Carreau) => (c.dens < 0.005 ? "Presque pas d'ammoniac agricole" : `${parKm2(c.dens)} t par km², dont ${pct(c.part)} des bâtiments d'élevage`);
