// La saison des pollens en fleurs : lecture de public/data/pollens.json (scripts/build_pollens.py).
// Une fleur par point, un pétale par semaine : sa longueur est le niveau, sa couleur le pollen dominant.
import { AIR, fmt, hexRgb, paletteCvd, type AirKey } from "./pollutants.ts";

export type PollensBrut = {
  annee: number;
  debut: string;
  semaines: number;
  especes: AirKey[];
  seuils: number[];
  bas: number;
  haut: number;
  /** lon, lat, rang (0 : visible du plus loin, 1 : à l'échelle du pays, 2 : d'une région) */
  points: [number, number, number][];
  /** octets en base 64, point × pollen × semaine ; niveaux : 255 = pas encore lu */
  niveaux: string;
  jours: string;
};
export type Pollens = Omit<PollensBrut, "niveaux" | "jours"> & { niveaux: Uint8Array; jours: Uint8Array };
export const MANQUE = 255;

const octets = (b: string) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
export function lirePollens(d: PollensBrut): Pollens | null {
  const niveaux = octets(d.niveaux);
  const jours = octets(d.jours);
  const n = d.points.length * d.especes.length * d.semaines;
  return niveaux.length === n && jours.length === n ? { ...d, niveaux, jours } : null;
}

const TEINTES: Record<string, [string, string]> = {
  alder_pollen: ["#C77B45", "#A65A1E"],
  birch_pollen: ["#B5DA66", "#009E73"],
  grass_pollen: ["#F6C33C", "#F0E442"],
  olive_pollen: ["#5FB3A3", "#8FB8C9"],
  mugwort_pollen: ["#9C8AE0", "#3B6FC4"],
  ragweed_pollen: ["#E8407A", "#CC3F9B"],
};
export const teintePollen = (k: AirKey) => TEINTES[k][paletteCvd() ? 1 : 0];

/** Octet → multiple du seuil « élevé » (0 : moins d'un vingtième). */
export const niveauDe = (d: Pick<Pollens, "bas" | "haut">, o: number) => (o === 0 || o === MANQUE ? 0 : d.bas * (d.haut / d.bas) ** ((o - 1) / 253));
/** Longueur du pétale, 0 à 1 : 0,3 au vingtième du seuil, 0,75 au seuil, 1 à cinq fois le seuil et plus. */
export const longueur = (r: number) => (r < 0.05 ? 0 : 0.3 + 0.7 * Math.min(1, Math.max(0, Math.log10(r / 0.05) / 2)));

export type Petale = { espece: number; ratio: number; jours: number };
/** Pollen le plus fort de la semaine par rapport à son seuil, ou celui demandé. null : semaine sans pollen ou pas lue. */
export function petale(d: Pollens, p: number, s: number, espece: number | null = null): Petale | null {
  let m: Petale | null = null;
  for (let e = 0; e < d.especes.length; e++) {
    if (espece !== null && e !== espece) continue;
    const i = (p * d.especes.length + e) * d.semaines + s;
    const ratio = niveauDe(d, d.niveaux[i]);
    if (ratio > 0 && (!m || ratio > m.ratio)) m = { espece: e, ratio, jours: d.jours[i] };
  }
  return m;
}
export const pointLu = (d: Pollens, p: number) => d.niveaux[p * d.especes.length * d.semaines] !== MANQUE;

const JOUR = 864e5;
/** Premier jour d'une semaine de la saison, ou `jours` plus tard. */
export function dateSemaine(d: Pick<Pollens, "debut">, s: number, jours = 0) {
  return new Date(Date.parse(`${d.debut}T12:00:00Z`) + (s * 7 + jours) * JOUR).toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "UTC" });
}
/** Dernière semaine lue, en nombre de semaines. */
export function semainesLues(d: Pollens) {
  let n = 0;
  for (let p = 0; p < d.points.length; p++)
    if (pointLu(d, p)) while (n < d.semaines && d.niveaux[p * d.especes.length * d.semaines + n] !== MANQUE) n++;
  return n;
}

export type Saison = { espece: AirKey; jours: number; pic: number; semaine: number }[];
/** Saison d'un point : par pollen, jours au niveau élevé, plus haut niveau et sa semaine ; du plus gênant au moins gênant. */
export function saisonDe(d: Pollens, p: number): Saison {
  return d.especes
    .map((espece, e) => {
      let [jours, pic, semaine] = [0, 0, 0];
      for (let s = 0; s < d.semaines; s++) {
        const i = (p * d.especes.length + e) * d.semaines + s;
        const r = niveauDe(d, d.niveaux[i]);
        jours += d.jours[i];
        if (r > pic) [pic, semaine] = [r, s];
      }
      return { espece, jours, pic, semaine };
    })
    .filter((x) => x.pic > 0)
    .sort((a, b) => b.jours - a.jours || b.pic - a.pic);
}

/** Bilan du pays, sur les points de la maille large : médiane des jours élevés par point, et le point le plus touché. */
export function bilanPollens(d: Pollens, espece: AirKey | null) {
  const e = espece ? d.especes.indexOf(espece) : -1;
  const l: { p: number; jours: number }[] = [];
  d.points.forEach((pt, p) => {
    if (pt[2] === 2 || !pointLu(d, p)) return;
    let jours = 0;
    for (let s = 0; s < d.semaines; s++) {
      // tous pollens : une journée compte une fois, donc le pollen le plus présent de la semaine, pas la somme
      let m = 0;
      for (let q = 0; q < d.especes.length; q++) if (e < 0 || q === e) m = Math.max(m, d.jours[(p * d.especes.length + q) * d.semaines + s]);
      jours += m;
    }
    l.push({ p, jours });
  });
  l.sort((a, b) => a.jours - b.jours);
  return l.length ? { mediane: l[l.length >> 1].jours, max: l[l.length - 1], touches: l.filter((x) => x.jours > 0).length / l.length } : null;
}

export function htmlSurvol(d: Pollens, p: number, s: number | null, espece: number | null) {
  const x = s === null ? null : petale(d, p, s, espece);
  if (s === null) return "Une fleur, une saison de pollens";
  if (!x) return `Semaine du ${dateSemaine(d, s)} : presque pas de pollen`;
  const nom = AIR[d.especes[x.espece]].short.toLowerCase();
  return `<span style="display:inline-block;width:8px;height:8px;border-radius:9999px;background:${teintePollen(d.especes[x.espece])};margin-right:6px"></span>Semaine du ${dateSemaine(d, s)} : ${nom}, ${fmt(x.ratio, 1)} fois le seuil`;
}

/** Fiche d'une fleur : la saison du lieu, pollen par pollen. */
export function htmlSaison(d: Pollens, p: number) {
  const l = saisonDe(d, p);
  const lignes = l
    .map(
      (x) =>
        `<li style="display:flex;gap:8px;align-items:baseline;padding:3px 0"><span style="flex:none;width:9px;height:9px;border-radius:9999px;background:${teintePollen(x.espece)}"></span><span style="flex:1"><b>${AIR[x.espece].short}</b><br><span style="opacity:.65">au plus haut la semaine du ${dateSemaine(d, x.semaine)}, ${fmt(x.pic, 1)} fois le seuil</span></span><span style="white-space:nowrap">${x.jours} j</span></li>`,
    )
    .join("");
  return `<div style="min-width:230px"><b>Pollens, saison ${d.annee}</b><p style="opacity:.65;margin:2px 0 6px">Jours au niveau élevé, modèle CAMS</p><ul style="margin:0;padding:0;list-style:none">${lignes || "<li>Aucun pollen notable</li>"}</ul></div>`;
}

/** Pétales prêts pour la carte graphique : 4 octets par semaine (longueur, teinte, jours, longueur du fantôme et sa teinte). */
export function texturePetales(d: Pollens, espece: number | null) {
  const n = d.points.length;
  const t = new Uint8Array(n * d.semaines * 4);
  for (let p = 0; p < n; p++)
    for (let s = 0; s < d.semaines; s++) {
      const dom = petale(d, p, s);
      if (!dom) continue;
      const x = espece === null ? dom : petale(d, p, s, espece);
      const i = (p * d.semaines + s) * 4;
      t[i] = x ? Math.round(longueur(x.ratio) * 255) : 0;
      t[i + 1] = x ? x.espece : dom.espece;
      t[i + 2] = x ? x.jours : 0;
      t[i + 3] = espece === null ? 0 : Math.round(longueur(dom.ratio) * 255);
    }
  return t;
}
export const teintesRgb = (d: Pollens) => d.especes.map((k) => hexRgb(teintePollen(k)).map((x) => x / 255));
