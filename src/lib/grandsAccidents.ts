// Les grands accidents industriels racontés sur la carte et dans les fiches. Chiffres et récits viennent de la
// fiche ARIA du BARPI ; scripts/build_seveso.py lit le même fichier pour les garder dans accidents.json.
import liste from "../data/grands-accidents.json" with { type: "json" };

export type GrandAccident = {
  aria: number;
  nom: string;
  date: string;
  insee: string;
  commune: string;
  /** Position publiée par une base officielle, quand le site a disparu de la liste Seveso */
  lon?: number;
  lat?: number;
  position?: string;
  bilan: string;
  recit: string;
  suites?: string;
  sources?: { nom: string; url: string }[];
};

export const GRANDS: GrandAccident[] = liste;
const parAria = new Map(GRANDS.map((g) => [g.aria, g]));
export const grandAccident = (aria: unknown) => parAria.get(Number(aria));
