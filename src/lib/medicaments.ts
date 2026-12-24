// Médicaments dans les rivières (scripts/build_medicaments.py) : huit molécules cherchées dans tous les grands bassins.
// La carte compte combien on en trouve dans un prélèvement ; `scripts/rendus/medicaments.py` a les mêmes paliers et teintes.
import { distKm } from "./coupe.ts";

export type MedicData = {
  source: string;
  updated: string;
  debut: string;
  fin: string;
  /** code Sandre, nom, usage, seuil commun (µg/L) */
  molecules: [string, string, string, number][];
  /** diclofénac face à la future norme européenne, en moyenne annuelle, la dernière année bien publiée */
  norme: { code: string; max: number; texte: string; annee: number; points: number; depassent: number };
  columns: string[];
  rows: unknown[][];
};
export type Medic = {
  code: string;
  nom: string;
  lon: number;
  lat: number;
  /** nombre moyen de molécules trouvées dans un prélèvement ; null si le point ne se compare pas aux autres */
  n8: number | null;
  /** somme des huit concentrations moyennes, µg/L */
  total: number | null;
  /** % des prélèvements où chaque molécule est trouvée ; -1 : analyses trop peu sensibles ; null : cherchée moins de trois fois */
  parts: (number | null)[];
  conc: (number | null)[];
  mesures: number[];
  date: string;
  /** diclofénac : dernière année d'au moins quatre mesures, et sa moyenne */
  diclofenac_an: [number, number] | null;
};
export const ligneMedic = (d: MedicData, i: number) => Object.fromEntries(d.columns.map((c, k) => [c, d.rows[i][k]])) as Medic;

/** Six paliers du nombre de molécules, puis « non comparable ». */
export const MEDIC_CLASSES: { min: number; label: string; color: string }[] = [
  { min: 0, label: "moins de 0,5 médicament par prélèvement", color: "#A9E8DF" },
  { min: 0.5, label: "0,5 à 1 médicament", color: "#4FCBEF" },
  { min: 1, label: "1 à 2", color: "#3796F5" },
  { min: 2, label: "2 à 3", color: "#6A78FF" },
  { min: 3, label: "3 à 4", color: "#A65CF5" },
  { min: 4, label: "4 et plus sur 8", color: "#FF3FA8" },
  { min: NaN, label: "analyses trop peu sensibles ou incomplètes", color: "#7E889C" },
];
export const MEDIC_NC = 6;
export const medicClass = (n8: number | null) => (n8 == null ? MEDIC_NC : [4, 3, 2, 1, 0.5].filter((m) => n8 >= m).length);
export function encresMedic(papier: boolean) {
  (papier
    ? ["#A6DAD8", "#5FBFDB", "#2C8AD2", "#2A50BE", "#5E27A8", "#B0147F", "#C9C5BB"]
    : ["#A9E8DF", "#4FCBEF", "#3796F5", "#6A78FF", "#A65CF5", "#FF3FA8", "#7E889C"]
  ).forEach((c, i) => (MEDIC_CLASSES[i].color = c));
}
export const paliersMedic = () => MEDIC_CLASSES.map((c, i) => ({ couleur: c.color, mot: i === MEDIC_NC ? "impré\u00adcis" : "", seuil: i && i < MEDIC_NC ? c.min.toLocaleString("fr-FR") : "" }));

/** Une bulle de la plaquette, sur 6 bits : 0 vide, 1 à 61 taille de la gélule, 62 pas cherchée, 63 opaque. */
export const BULLE = { vide: 0, lisse: 62, opaque: 63 } as const;
const PLEIN = 0.3; // µg/L de la plus grosse gélule ; son volume suit la quantité, d'où la racine cubique
export function bulle(part: number | null, conc: number | null) {
  if (part == null) return BULLE.lisse;
  if (part < 0) return BULLE.opaque;
  if (!conc) return BULLE.vide;
  return Math.round(61 * Math.cbrt(Math.min(PLEIN, Math.max(0.005, conc)) / PLEIN));
}
/** Les huit bulles en quatre nombres, deux par nombre (lus par la plaquette de volumeLayer.ts). */
export function plaquette(m: Pick<Medic, "parts" | "conc">): [number, number, number, number] {
  const b = m.parts.map((p, i) => bulle(p, m.conc[i]));
  return [0, 2, 4, 6].map((i) => b[i] * 64 + b[i + 1]) as [number, number, number, number];
}
export const fmtMedic = (v: number) => `${v.toLocaleString("fr-FR", { maximumSignificantDigits: 2 })} µg/L`;
/** Autres points de mesure à moins de 20 km, du plus proche au plus loin. */
export function medicVoisins(d: MedicData, m: Medic, n = 4): { m: Medic; km: number }[] {
  return d.rows
    .map((_, i) => ligneMedic(d, i))
    .filter((v) => v.code !== m.code && Math.abs(v.lat - m.lat) < 0.2)
    .map((v) => ({ m: v, km: distKm([m.lon, m.lat], [v.lon, v.lat]) }))
    .filter((v) => v.km < 20)
    .sort((a, b) => a.km - b.km)
    .slice(0, n);
}
/** « Metformine et paracétamol » : les molécules les plus souvent trouvées à ce point. */
export function plusTrouvees(d: MedicData, m: Medic, n = 3): string[] {
  return m.parts
    .map((p, i) => ({ p: p ?? -1, nom: d.molecules[i][1] }))
    .filter((x) => x.p > 0)
    .sort((a, b) => b.p - a.p)
    .slice(0, n)
    .map((x) => x.nom.toLowerCase());
}
