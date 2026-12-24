// Azote qui retombe sur les bois : lecture de public/data/azote.json (scripts/build_azote.py), regroupements et couleurs.
// La carte est une écorce couverte de lichens : la surface d'un lichen suit la dose d'azote, un disque vaut 1 kg par
// hectare. C'est un symbole, pas un relevé de lichens. Séparé du dessin (lichenLayer.ts) pour se tester sans navigateur.
import { encrePapier, hexRgb, paletteCvd } from "./pollutants.ts";

export type AzoteDep = { code: string; nom: string; /** km² de feuillus */ bois: number; nh: number; no: number };
export type Station = { nom: string; lat: number; lon: number; mesure: number; calcule: number };
export type Azote = {
  source: string;
  url: string;
  updated: string;
  rapport: number;
  annee: number;
  /** km² de bois de feuillus et mixtes en métropole */
  bois: number;
  /** charge critique des forêts de feuillus : les dégâts commencent quelque part entre les deux, en kg/ha/an */
  seuils: [number, number];
  /** part (%) des bois au-dessus de chaque seuil, la dernière année puis la première */
  dessus: [number, number];
  dessusDebut: [number, number];
  /** dose moyenne reçue par les feuillus, les résineux, les plans d'eau, les pelouses et landes */
  milieux: [number, number, number, number];
  debut: number;
  /** kg/ha sur les feuillus, une valeur par an depuis `debut` : azote de l'ammoniac, des oxydes d'azote, soufre */
  serie: { nh: number[]; no: number[]; so: number[] };
  stations: { annee: number; lieux: Station[] };
  /** du plus au moins chargé */
  departements: AzoteDep[];
  /** neuf nombres par maille, voir build_azote.py */
  mailles: number[];
};

/** Une dose, en un lieu. `cle` : « g0,c,r » pour un groupe de mailles, « m,i,j » pour une maille. */
export type Lichen = { cle: string; lon: number; lat: number; km2: number; nh: number; no: number; resineux: number; eau: number; pelouse: number; dep: number };
export const dose = (l: { nh: number; no: number }) => l.nh + l.no;
export const partAmmoniac = (l: { nh: number; no: number }) => l.nh / Math.max(1e-9, l.nh + l.no);

const [I0, J0, PAR] = [-60, 410, 9];
const KM2_MAILLE = 82; // surface d'une maille de 0,1° au milieu du pays
const BOIS_MIN = 0.01; // sous 1 % de feuillus, pas de lichen

/** Largeur d'une case en mailles : 8 (60 km) au niveau 0, puis de moitié en moitié. Une case est deux fois plus large que haute, en quinconce. */
export const largeur = (niveau: number) => 8 / 2 ** niveau;
const GROUPES = 3; // niveaux 0 à 2 : plusieurs mailles par case ; au-delà, la maille elle-même
export const NIVEAU_MAX = 10;
const decale = (r: number) => (((r % 2) + 2) % 2) / 2;
const caseDe = (niveau: number, x: number, y: number): [number, number] => {
  const w = largeur(niveau);
  const r = Math.floor((y - J0) / (w / 2));
  return [Math.floor((x - I0) / w - decale(r)), r];
};

export type Lichens = { groupes: Lichen[][]; mailles: Map<string, Lichen>; parCle: Map<string, Lichen> };
export function lichens(d: Pick<Azote, "mailles">): Lichens {
  const m = d.mailles;
  const mailles = new Map<string, Lichen>();
  for (let n = 0; n < m.length; n += PAR) {
    if (m[n + 2] / 10 < BOIS_MIN * KM2_MAILLE) continue;
    const cle = `m,${m[n]},${m[n + 1]}`;
    mailles.set(cle, { cle, lon: (m[n] + 0.5) / 10, lat: (m[n + 1] + 0.5) / 10, km2: m[n + 2] / 10, nh: m[n + 3] / 10, no: m[n + 4] / 10, resineux: m[n + 5] / 10, eau: m[n + 6] / 10, pelouse: m[n + 7] / 10, dep: m[n + 8] });
  }
  const parCle = new Map(mailles);
  const groupes = Array.from({ length: GROUPES }, (_, niveau) => {
    const cases = new Map<string, number[]>();
    for (let n = 0; n < m.length; n += PAR) {
      const k = `g${niveau},${caseDe(niveau, m[n] + 0.5, m[n + 1] + 0.5).join()}`;
      const l = cases.get(k);
      if (l) l.push(n);
      else cases.set(k, [n]);
    }
    const out: Lichen[] = [];
    for (const [cle, ns] of cases) {
      const km2 = ns.reduce((s, n) => s + m[n + 2], 0) / 10;
      if (km2 < BOIS_MIN * KM2_MAILLE * (largeur(niveau) ** 2 / 2)) continue;
      // chaque maille compte selon ses bois
      const moy = (k: number) => ns.reduce((s, n) => s + m[n + k] * m[n + 2], 0) / (km2 * 10) / 10;
      const deps = new Map<number, number>();
      for (const n of ns) deps.set(m[n + 8], (deps.get(m[n + 8]) ?? 0) + m[n + 2]);
      // au milieu de ses mailles : sur la côte, le lichen reste à terre
      const centre = (k: 0 | 1) => (ns.reduce((s, n) => s + m[n + k], 0) / ns.length + 0.5) / 10;
      const l: Lichen = { cle, lon: centre(0), lat: centre(1), km2, nh: moy(3), no: moy(4), resineux: moy(5), eau: moy(6), pelouse: moy(7), dep: [...deps].sort((a, b) => b[1] - a[1])[0][0] };
      out.push(l);
      parCle.set(cle, l);
    }
    return out;
  });
  return { groupes, mailles, parCle };
}

/** Les lichens d'un niveau dans une emprise (ouest, sud, est, nord), avec leur place ; de près, plusieurs par maille, à la même dose. */
export function aDessiner(b: Lichens, niveau: number, zone: readonly [number, number, number, number]): { l: Lichen; lon: number; lat: number }[] {
  const [o, s, e, n] = zone;
  if (niveau < GROUPES) return b.groupes[niveau].filter((l) => l.lon >= o && l.lon <= e && l.lat >= s && l.lat <= n).map((l) => ({ l, lon: l.lon, lat: l.lat }));
  const w = largeur(niveau);
  const h = w / 2;
  const out: { l: Lichen; lon: number; lat: number }[] = [];
  for (let r = Math.max(0, Math.floor((s * 10 - J0) / h)); r <= Math.min(110 / h, (n * 10 - J0) / h); r++) {
    const y = J0 + (r + 0.5) * h;
    for (let c = Math.max(0, Math.floor((o * 10 - I0) / w) - 1); c <= Math.min(160 / w, (e * 10 - I0) / w); c++) {
      const x = I0 + (c + 0.5 + decale(r)) * w;
      const l = b.mailles.get(`m,${Math.floor(x)},${Math.floor(y)}`);
      if (l) out.push({ l, lon: x / 10, lat: y / 10 });
    }
  }
  return out;
}

/** Niveau dont la case fait au moins cette largeur à l'écran : serré de loin, puis assez grand pour compter les disques. */
export function niveauPour(zoom: number): number {
  const px = (0.1 / 360) * 512 * 2 ** zoom; // une maille
  const min = 21 + 75 * Math.max(0, Math.min(1, (zoom - 6) / 3.5));
  return Math.max(0, Math.min(NIVEAU_MAX, Math.floor(Math.log2((8 * px) / min))));
}
/** Rayon d'un lichen en largeurs de case : la surface est proportionnelle à la dose. */
export const RAYON = 0.089;
export const rayon = (kg: number) => RAYON * Math.sqrt(Math.max(0, kg));
/** Nombre de disques : un par kg, et ceux des oxydes d'azote parmi eux. */
export const disques = (l: { nh: number; no: number }) => {
  const n = Math.max(1, Math.round(dose(l)));
  return { n, no: Math.round(n * (1 - partAmmoniac(l))) };
};
/** Place du k-ième disque sur n, en rayons du lichen. */
export const placeDisque = (k: number, n: number, tour: number): [number, number] => {
  const r = n > 1 ? 0.76 * Math.sqrt((k + 0.5) / n) : 0;
  const a = tour + k * 2.39996;
  return [r * Math.cos(a), r * Math.sin(a)];
};

type Rvb = [number, number, number];
const TEINTES = {
  clair: { classes: ["#a3b5a4", "#cdb92e", "#dd7d1c"], nh: "#96281a", no: "#1c2a3c" },
  sombre: { classes: ["#8fa695", "#cbb93a", "#e2832a"], nh: "#a32c1c", no: "#16202e" },
  // daltonisme : du bleu pâle au brun par le jaune, disques clairs et noirs
  cvdClair: { classes: ["#a9bfd4", "#e0c94a", "#9c5418"], nh: "#fff1cf", no: "#101a28" },
  cvdSombre: { classes: ["#8fabc6", "#dcc64c", "#a65d20"], nh: "#fff1cf", no: "#0c141f" },
};
const palette = (clair: boolean, cvd: boolean) => TEINTES[cvd ? (clair ? "cvdClair" : "cvdSombre") : clair ? "clair" : "sombre"];
const unite = (h: string) => hexRgb(h).map((v) => v / 255) as Rvb;
/** 0 : sous la charge critique ; 1 : dans la fourchette ; 2 : au-dessus. */
export const classe = (kg: number, seuils: readonly [number, number] = [10, 15]) => (kg < seuils[0] ? 0 : kg < seuils[1] ? 1 : 2);
export const teinteClasse = (c: number, clair = encrePapier(), cvd = paletteCvd()): Rvb => unite(palette(clair, cvd).classes[c]);
export const teinteDisque = (q: "nh" | "no", clair = encrePapier(), cvd = paletteCvd()): Rvb => unite(palette(clair, cvd)[q]);
export const cssRvb = (c: Rvb) => `rgb(${c.map((v) => Math.round(v * 255)).join()})`;

export const VERDICTS = ["sous la dose à risque", "dans la zone où les dégâts peuvent commencer", "au-dessus de la dose à risque"] as const;
export const kg = (v: number) => (v < 9.95 ? v.toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : Math.round(v).toLocaleString("fr-FR"));
export const pct = (v: number) => `${Math.round(v * 100)} %`;
export const lireLichen = (l: Lichen) => `${kg(dose(l))} kg d'azote par hectare, dont ${pct(partAmmoniac(l))} venus de l'ammoniac`;

/** Évolution entre les trois premières et les trois dernières années : un an sec ou pluvieux ne doit pas décider. */
export function evolution(v: number[]): number {
  const moy = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
  return moy(v.slice(-3)) / moy(v.slice(0, 3)) - 1;
}
/** Acidité potentielle (équivalents par hectare) : une charge par azote, deux par soufre. */
export const acidite = (s: Azote["serie"]) => s.nh.map((v, k) => ((v + s.no[k]) / 14 + s.so[k] / 16) * 1000);

/** Le lichen le plus chargé de chacun des premiers départements, pour les libellés de la carte. */
export const sommetsAzote = (d: Azote, b: Lichens, n: number) =>
  d.departements.slice(0, n).flatMap((dep, k) => {
    const l = b.groupes[1].filter((x) => x.dep === k).sort((x, y) => dose(y) - dose(x))[0];
    return l ? [{ dep, l }] : [];
  });
