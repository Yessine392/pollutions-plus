// Déchets comptés sur les plages (scripts/build_plages.py) : lecture du fichier, classes de la version à plat, et
// disposition des objets flottants que scripts/rendus/plages.py a dessinés. Ni carte ni React ici.

export type FamilleDechet = "peche" | "fragment" | "mousse" | "emballage" | "bouchon" | "bouteille" | "megot" | "coton" | "verre" | "autre";
export type PlagesData = {
  source: string;
  url: string;
  edition: number;
  /** première et dernière année des relevés gardés */
  annees: [number, number];
  updated: string;
  /** valeur seuil européenne : déchets pour 100 m */
  seuil: number;
  categories: FamilleDechet[];
  columns: string[];
  rows: (string | number | number[] | [string, number][])[][];
};
export type Plage = {
  code: string;
  nom: string;
  commune: string;
  insee: string;
  lat: number;
  lon: number;
  /** déchets pour 100 m : médiane, plus petit et plus grand relevé */
  mediane: number;
  min: number;
  max: number;
  /** part de chaque famille, dans l'ordre de `categories` */
  parts: number[];
  releves: [string, number][];
};
export const lignePlage = (d: PlagesData, i: number) => Object.fromEntries(d.columns.map((c, k) => [c, d.rows[i][k]])) as Plage;
export const plages = (d: PlagesData) => d.rows.map((_, i) => lignePlage(d, i));

/** Couleur principale de chaque objet, la même que dans scripts/rendus/laisse.py. */
export const OBJETS: Record<FamilleDechet, { label: string; court: string; color: string }> = {
  peche: { label: "Cordages, filets et matériel de pêche", court: "pêche", color: "#FF8A18" },
  fragment: { label: "Morceaux de plastique dur", court: "éclats", color: "#2F78F2" },
  mousse: { label: "Polystyrène et mousses", court: "mousse", color: "#DEDBD2" },
  emballage: { label: "Sachets et emballages", court: "sachet", color: "#FFC908" },
  bouchon: { label: "Bouchons et couvercles", court: "bouchon", color: "#E3172F" },
  bouteille: { label: "Bouteilles et flacons", court: "flacon", color: "#7FD43A" },
  megot: { label: "Mégots", court: "mégot", color: "#D98324" },
  coton: { label: "Bâtonnets de coton-tige", court: "coton", color: "#FF4FA3" },
  verre: { label: "Verre et céramique", court: "verre", color: "#0F8F62" },
  autre: { label: "Autres : bois, métal, tissu, papier…", court: "autre", color: "#8A6F63" },
};

/** Version à plat : déchets pour 100 m, médiane des relevés. La première classe respecte la valeur seuil européenne. */
export const PLAGES_CLASSES: { max: number; label: string; color: string }[] = [
  { max: 20, label: "20 ou moins : sous la valeur seuil européenne", color: "#6FC7B0" },
  { max: 100, label: "de 20 à 100 déchets pour 100 m", color: "#7A6238" },
  { max: 250, label: "de 100 à 250", color: "#B27F2F" },
  { max: 500, label: "de 250 à 500", color: "#EE9A33" },
  { max: 1000, label: "de 500 à 1 000", color: "#FF6A48" },
  { max: Infinity, label: "plus de 1 000", color: "#FF3D7F" },
];
const PAPIER = ["#4F9E8B", "#E9CF95", "#E0A24E", "#CF6B30", "#A83638", "#5E1A3C"];
const SOMBRE = PLAGES_CLASSES.map((c) => c.color);
export const encresPlages = (papier: boolean) => PLAGES_CLASSES.forEach((c, i) => (c.color = (papier ? PAPIER : SOMBRE)[i]));
export const plageClass = (mediane: number) => PLAGES_CLASSES.findIndex((c) => mediane <= c.max);

/** Bilan national, pour le panneau et le titre de la carte. */
export function bilanPlages(d: PlagesData) {
  const l = plages(d);
  const tous = l.flatMap((p) => p.releves.map((r) => r[1])).sort((a, b) => a - b);
  const m = tous.length >> 1;
  return {
    plages: l.length,
    releves: tous.length,
    mediane: tous.length % 2 ? tous[m] : (tous[m - 1] + tous[m]) / 2,
    /** plages dont la médiane respecte la valeur seuil */
    sous: l.filter((p) => p.mediane <= d.seuil).length,
  };
}

/** Le rendu (public/data/rendus/plages.json) : chaque objet flottant, du nord au sud. */
export type RenduPlages = {
  part: number;
  objet_km: number;
  familles: FamilleDechet[];
  annees: [number, number];
  /** code, nom, commune, médiane, direction du large (degrés, sens trigonométrique depuis l'est) */
  plages: [string, string, string, number, number][];
  /** plage, famille, tirage, longitude, latitude */
  rows: [number, number, number, number, number][];
};
let lu: Promise<RenduPlages> | null = null;
export function chargerObjets(): Promise<RenduPlages> {
  return (lu ??= fetch("/data/rendus/plages.json")
    .then((r) => (r.ok ? (r.json() as Promise<RenduPlages>) : Promise.reject(new Error(String(r.status)))))
    .catch((e) => {
      lu = null; // nouvel essai au prochain passage sur la vue
      throw e;
    }));
}
/** Planche des objets dessinés : une colonne par famille, une ligne par tirage. */
export const planche = (papier: boolean) => `/data/rendus/objets-plages${papier ? "" : "-sombre"}.webp`;

const KM_DEGRE = 111.2;
/** Contour d'un objet du rendu, en degrés, pour le survol. */
export function contourObjet(lon: number, lat: number, diametreKm: number, cotes = 10): number[] {
  const [ry, rx] = [diametreKm / 2 / KM_DEGRE, diametreKm / 2 / KM_DEGRE / Math.cos((lat * Math.PI) / 180)];
  return Array.from({ length: cotes }, (_, k) => (k * 2 * Math.PI) / cotes).flatMap((a) => [lon + Math.cos(a) * rx, lat + Math.sin(a) * ry]);
}

/**
 * De près, les objets d'une plage se serrent devant elle, en éventail ouvert vers le large.
 * `familles` et `lateral` (place d'un bord à l'autre du radeau) sont ceux de ses objets. Rend, pour chacun, sa place
 * depuis la plage en diamètres d'objet : [x vers l'est, y vers le nord]. Chaque famille y tient un quartier.
 */
export function eventail(familles: number[], lateral: number[], large: number): [number, number][] {
  const n = familles.length;
  const places: { u: number; v: number; d: number; a: number }[] = [];
  const bord = Math.ceil(Math.sqrt(n)) + 3;
  for (let i = 0; i <= bord; i++)
    for (let j = -bord; j <= bord; j++) {
      const [u, v] = [0.95 + i * 0.92, (j + (i % 2) / 2) * 1.06]; // nid d'abeilles, au large de la plage
      places.push({ u, v, d: Math.hypot(u, v), a: Math.atan2(v, u) });
    }
  places.sort((p, q) => p.d - q.d || p.v - q.v);
  const l = places.slice(0, n).sort((p, q) => p.a - q.a);
  const compte = new Map<number, number>();
  for (const f of familles) compte.set(f, (compte.get(f) ?? 0) + 1);
  const ordre = familles.map((_, i) => i).sort((a, b) => compte.get(familles[b])! - compte.get(familles[a])! || familles[a] - familles[b] || a - b);
  // le même bout que sur la carte d'ensemble : les objets se croisent moins en route
  const moitie = Math.max(1, n >> 1);
  const moy = (t: number[]) => t.reduce((s, i) => s + lateral[i], 0) / Math.max(1, t.length);
  if (moy(ordre.slice(0, moitie)) > moy(ordre.slice(moitie))) l.reverse();
  const [c, s] = [Math.cos((large * Math.PI) / 180), Math.sin((large * Math.PI) / 180)];
  const out = new Array<[number, number]>(n);
  ordre.forEach((o, k) => (out[o] = [l[k].u * c - l[k].v * s, l[k].u * s + l[k].v * c]));
  return out;
}
