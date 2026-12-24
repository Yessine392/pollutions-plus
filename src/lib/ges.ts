// Gaz à effet de serre « en ballons » : un bouquet par territoire, un ballon par lot de tonnes, une couleur par
// activité. Ici le fichier (scripts/build_ges.py), les couleurs et la place de chaque ballon, sans carte ni React ;
// le dessin est dans volumeLayer.ts.

/** [code, nom, lon, lat, écart du bouquet à son attache (diamètres, x à l'est et y au nord), ballons et tonnes par secteur] */
type Base = [string, string, number, number, number, number, number[], number[]];
export type GesDep = Base;
/** … puis surface (km²) et codes des communes */
export type GesEpci = [...Base, number, string];
export type GesData = {
  source: string;
  url: string;
  updated: string;
  annee: number;
  secteurs: string[];
  /** tonnes par ballon, et diamètre d'un ballon en part de la largeur du monde */
  ballon: { dep: number; epci: number };
  diametre: { dep: number; epci: number };
  /** tonnes par secteur en métropole, et total outre-mer */
  metropole: number[];
  outremer: number;
  dep: GesDep[];
  epci: GesEpci[];
};

/** Dans l'ordre du fichier. Sur fond noir, l'énergie passe du bleu nuit au gris clair pour rester visible. */
export const GES_SECTEURS = [
  { mot: "transports", clair: "#E8402F", sombre: "#FF5A48" },
  { mot: "industrie", clair: "#5A3FA8", sombre: "#8C6FF0" },
  { mot: "bâtiments", clair: "#FFBE1F", sombre: "#FFC933" },
  { mot: "agriculture", clair: "#3E9E5B", sombre: "#4CBF72" },
  { mot: "déchets", clair: "#8A6A55", sombre: "#B08A70" },
  { mot: "énergie", clair: "#1F2F4A", sombre: "#D5DEEE" },
] as const;

export const somme = (l: number[]) => l.reduce((a, b) => a + b, 0);
/** 22 406 400 t → « 22,4 millions de tonnes » */
export function fmtTonnes(t: number): string {
  if (t >= 9.95e5) {
    const m = Number((t / 1e6).toFixed(t < 1e8 ? 1 : 0));
    return `${m.toLocaleString("fr-FR")} million${m >= 2 ? "s" : ""} de tonnes`;
  }
  return `${(Math.round(t / 1000) * 1000).toLocaleString("fr-FR")} tonnes`;
}

/** De loin un bouquet par département, de près un par intercommunalité : l'inventaire ne vaut pas plus finement. */
export const ZOOM_EPCI = 7.2;
export const mailleGes = (zoom: number): "dep" | "epci" => (zoom >= ZOOM_EPCI ? "epci" : "dep");
/** Zoom à partir duquel les ballons ne grossissent presque plus : les bouquets s'écartent les uns des autres. */
const ZOOM_PLEIN = 8.6;
/** Rayon d'un ballon, en pixels. */
export function rayonBallon(diametre: number, zoom: number): number {
  return diametre * 256 * 2 ** Math.min(zoom, ZOOM_PLEIN) * 1.15 ** Math.max(0, zoom - ZOOM_PLEIN);
}

const PAS = 0.93; // les ballons se touchent un peu
const C = PAS * Math.sqrt(Math.sqrt(3) / 2 / Math.PI);
export type Ballon = { x: number; y: number; secteur: number };
/** Place des ballons d'un bouquet autour de son centre, en diamètres (y vers le nord). Les couleurs tournent dans le
 * sens des aiguilles d'une montre depuis midi, comme les parts d'un camembert ; ceux du centre se dessinent devant. */
export function bouquet(nombres: number[]): Ballon[] {
  const n = somme(nombres);
  const places: [number, number][] = [];
  const cercle = (r: number, depart: number) => {
    for (let k = 0; k < n; k++) places.push([r * Math.cos(depart + (k * 2 * Math.PI) / n), r * Math.sin(depart + (k * 2 * Math.PI) / n)]);
  };
  if (n === 1) places.push([0, 0]);
  else if (n === 2) cercle(PAS / 2, 0.25);
  else if (n === 3) cercle(PAS / Math.sqrt(3), 0.5);
  else if (n === 4) cercle(PAS / Math.SQRT2, 0.4);
  else for (let k = 0; k < n; k++) places.push([C * Math.sqrt(k + 0.5) * Math.cos(k * 2.39996), C * Math.sqrt(k + 0.5) * Math.sin(k * 2.39996)]);
  const horaire = ([x, y]: [number, number]) => (Math.PI / 2 - Math.atan2(y, x) + 4 * Math.PI) % (2 * Math.PI);
  places.sort((a, b) => horaire(a) - horaire(b));
  const secteurs = nombres.flatMap((k, s) => Array<number>(k).fill(s));
  return places.map(([x, y], k) => ({ x, y, secteur: secteurs[k] })).sort((a, b) => Math.hypot(b.x, b.y) - Math.hypot(a.x, a.y));
}

/** Le territoire que désigne une fiche : code du département, ou numéro à neuf chiffres de l'intercommunalité. */
export function territoireGes(d: GesData, code: string): GesDep | GesEpci | null {
  return (code.length === 9 ? d.epci : d.dep).find((r) => r[0] === code) ?? null;
}
const index = new WeakMap<GesData, Map<string, GesEpci>>();
/** L'intercommunalité de chaque commune. */
export function epciParCommune(d: GesData): Map<string, GesEpci> {
  let m = index.get(d);
  if (!m) {
    m = new Map();
    for (const r of d.epci) for (const c of r[9].split(" ")) m.set(c, r);
    index.set(d, m);
  }
  return m;
}
/** Rang d'un territoire parmi les siens, du plus émetteur au moins émetteur. */
export function rangGes(d: GesData, r: GesDep | GesEpci): { rang: number; sur: number } {
  const liste: (GesDep | GesEpci)[] = r[0].length === 9 ? d.epci : d.dep;
  const t = somme(r[7]);
  return { rang: 1 + liste.filter((l) => somme(l[7]) > t).length, sur: liste.length };
}
/** Tonnes par secteur, France entière. */
export const totauxGes = (d: GesData) => d.secteurs.map((_, s) => somme(d.dep.map((r) => r[7][s])));
/** Secteurs d'un territoire, du plus émetteur au moins émetteur. */
export function partsGes(r: GesDep | GesEpci): { secteur: number; tonnes: number; part: number }[] {
  const total = somme(r[7]) || 1;
  return r[7].map((tonnes, secteur) => ({ secteur, tonnes, part: tonnes / total })).sort((a, b) => b.tonnes - a.tonnes);
}
