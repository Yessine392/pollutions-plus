// Quatre des « cinq formes » vues de près : rivets de la tôle rouillée, gouttes d'encre du buvard, trous du carton,
// briques du plastique. Ce qu'il faut dessiner quand les rendus de scripts/rendus s'effacent, aux mêmes tailles et sur
// les mêmes grilles, puis de plus en plus fin. Dessin : briqueTrouEncre.ts. La cinquième, le tissage : tissuLayer.ts.
import { HAUT_BRIQUE } from "./briqueTrouEncre.ts";
import { BRIQUES, ENCRES, LUEURS, ORDRE_BRIQUES, lueur } from "./cinqTeintes.ts";
import { mercX, mercY } from "./flowLayer.ts";
import { PLAST_CATS, type PlastCat, type PlastiqueData } from "./plastique.ts";
import { encrePapier } from "./pollutants.ts";
import { type Repere, kmParUnite, repereEn } from "./repere.ts";
import type { LumData, PointsData } from "./territoire.ts";
import type { Lot } from "./volumeLayer.ts";
import { type Cible, type VuePoints, volume } from "./volumesPres.ts";
import { ZOOM_PRES, caseEn, croissance, grouper, lisse, pxParKm, rgb, type Trame } from "./volumes.ts";

type Lieu = { i: number; x: number; y: number; lon: number; lat: number };
export type Case<T> = { x: number; y: number; /** centre de la case, en Mercator */ centre: [number, number]; /** demi-côté, en Mercator */ demi: number; membres: T[] };

/** Réunit des lieux par case d'une grille en km (Lambert 93 en métropole), du nord au sud ; `x`, `y` : leur milieu. */
export function parCases<T extends Lieu>(lieux: T[], trame: Pick<Trame, "forme" | "largeur">, decalee = false): Case<T>[] {
  const t: Trame = { ...trame, angle: 0, mini: 0 };
  const par = new Map<string, { r: Repere; i: number; j: number; l: T[] }>();
  for (const p of lieux) {
    const r = repereEn(p.lon, p.lat);
    const [a, b] = r.vers(p.x, p.y);
    let [i, j] = caseEn(t, 0, a, b);
    if (decalee) {
      // rangées en quinconce de scripts/rendus/buvard.py
      j = Math.round(b / (t.largeur * 0.866));
      i = Math.round((a - (j % 2 ? t.largeur / 2 : 0)) / t.largeur);
    }
    const cle = `${r.id}/${i}/${j}`;
    const c = par.get(cle);
    if (c) c.l.push(p);
    else par.set(cle, { r, i, j, l: [p] });
  }
  return [...par.values()]
    .map(({ r, i, j, l }) => {
      const centre = r.depuis((i + 0.5) * t.largeur, (j + 0.5) * t.largeur);
      const [x1, y1] = r.depuis((i + 1) * t.largeur, (j + 0.5) * t.largeur);
      const moyenne = (k: "x" | "y") => l.reduce((s, p) => s + p[k], 0) / l.length;
      return { x: moyenne("x"), y: moyenne("y"), centre, demi: Math.hypot(x1 - centre[0], y1 - centre[1]), membres: l };
    })
    .sort((p, q) => p.y - q.y);
}
const lonLat = (x: number, y: number): [number, number] => [x * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI];
/** Pixels par km au passage de relais, à la latitude moyenne du pays : les rendus n'ont qu'une échelle */
const PX_KM = pxParKm(ZOOM_PRES[0], kmParUnite(46.5));

type Ligne = (string | number | null | string[])[];
const lire = (columns: string[], r: Ligne) => <T,>(c: string) => r[columns.indexOf(c)] as T;

/** Rivets de la tôle : les secteurs d'information sur les sols, à tous les zooms. Leur cercle, dessous, garde la bulle et le clic. */
export function vueRivets(d: PointsData): VuePoints {
  const teinte = rgb(encrePapier() ? "#4C5964" : "#AEBBD0");
  const l = d.rows.map((r, i) => ({ i, x: mercX(lire(d.columns, r)<number>("lon")), y: mercY(lire(d.columns, r)<number>("lat")) })).sort((a, b) => a.y - b.y);
  return {
    genre: "points",
    source: d,
    toujours: true,
    lots: () => [
      {
        forme: "boule",
        echelle: (z) => {
          const rayon = 0.9 + 0.7 * lisse(5, 7.6, z) + 6.4 * lisse(7.6, 13, z);
          return { rayon, haut: rayon };
        },
        donnees: new Float64Array(l.flatMap((p) => volume(p.x, p.y, 1, 0.55, teinte))),
      },
    ],
  };
}

// Buvard : une goutte par grappe de sites, puis par site ---------------------------------------------------------------
export type SolsCarte = { columns: string[]; rows: Ligne[] };
type Sol = Lieu & { nom: string; commune: string; statut: string; pols: number[] };
/** Une goutte : combien de sites, et combien citent chaque famille de polluants. */
export type Goutte = { sites: number[]; parts: number[]; lieu: [number, number]; exact: boolean };
export const lireSols = (d: SolsCarte): Sol[] =>
  d.rows.map((r, i) => {
    const v = lire(d.columns, r);
    const [lon, lat] = [v<number>("lon"), v<number>("lat")];
    const p = v<string[]>("polluants");
    return { i, lon, lat, x: mercX(lon), y: mercY(lat), nom: v<string>("nom"), commune: v<string>("commune"), statut: v<string>("statut"), pols: ENCRES.map((e) => (p.includes(e.famille) ? 1 : 0)) };
  });
/** Écart entre deux gouttes, km, et rayon d'une mention, km (scripts/rendus/buvard.py) */
export const BUVARD = { maille: 30, rayon: 2.25, chacun: 5 };
export function vueBuvard(d: SolsCarte, bulle: (g: Goutte) => string): VuePoints {
  const sols = lireSols(d);
  const nommes = sols.filter((s) => s.pols.some(Boolean));
  const muets = sols.filter((s) => !s.pols.some(Boolean));
  const faits = new Map<number, Lot[]>();
  return {
    genre: "points",
    source: d,
    parNiveau: true,
    // une goutte se partage en quatre à chaque doublement de l'échelle, à partir du passage de relais
    niveau: (z) => Math.max(0, Math.min(BUVARD.chacun, Math.floor(z - ZOOM_PRES[0]))),
    bulle: (g) => bulle(g as Goutte),
    viser: (g) => {
      const { sites, lieu, exact } = g as Goutte;
      if (sites.length > 1 && !exact) return { groupe: lieu };
      const s = sols[sites[0]];
      return { site: { nom: s.nom || "Site pollué", lon: s.lon, lat: s.lat, kind: "sol", details: [s.commune, `instruction ${s.statut.toLowerCase()}`] } };
    },
    lots(n) {
      const deja = faits.get(n);
      if (deja) return deja;
      const chacun = n >= BUVARD.chacun;
      // de tout près, les sites déclarés au même endroit restent dans la même goutte
      const cases = chacun ? grouper(nommes, 1e-9) : parCases(nommes, { forme: "carre", largeur: BUVARD.maille / 2 ** n }, true);
      const gouttes = cases
        .map((c) => {
          const parts = ENCRES.map((_, k) => c.membres.reduce((s, m) => s + m.pols[k], 0));
          const total = parts.reduce((s, v) => s + v, 0);
          let cumul = 0;
          const lim = parts.slice(0, 6).map((v) => (cumul += v) / total);
          const cle: Goutte = { sites: c.membres.map((m) => m.i), parts, lieu: lonLat(c.x, c.y), exact: chacun };
          return { r: BUVARD.rayon * PX_KM * Math.sqrt(total), cle, x: c.x, y: c.y, lim };
        })
        .sort((a, b) => b.r - a.r); // les petites gouttes par-dessus : elles gardent leurs anneaux
      const eau = n >= 1 ? grouper(muets, 22 / (512 * 2 ** (ZOOM_PRES[0] + n))) : [];
      const graine = (i: number) => 0.05 + ((i * 0.618034) % 0.95);
      // à l'approche, la goutte grossit doucement ; l'encre, elle, s'étale d'autant moins que les sites se séparent
      const echelle = (z: number) => ({ rayon: croissance(z, chacun ? 1.09 : 1.03) * (n === 0 ? 1 : 0.9), haut: 1 });
      const lots: Lot[] = [
        {
          forme: "encre",
          echelle,
          donnees: new Float64Array(eau.flatMap((g) => volume(g.x, g.y, 7 + 2 * Math.sqrt(g.membres.length), 1, [0, 0, 0], { angle: -graine(g.membres[0].i) }))),
          cles: eau.map((g): Goutte => ({ sites: g.membres.map((m) => m.i), parts: ENCRES.map(() => 0), lieu: lonLat(g.x, g.y), exact: chacun })),
        },
        {
          forme: "encre",
          echelle,
          donnees: new Float64Array(gouttes.flatMap((g) => volume(g.x, g.y, g.r, 1, g.lim.slice(3) as [number, number, number], { angle: graine(g.cle.sites[0]), c0: g.lim.slice(0, 3) as [number, number, number] }))),
          cles: gouttes.map((g) => g.cle),
        },
      ];
      faits.set(n, lots);
      return lots;
    },
  };
}

// Carton percé : un trou par commune -----------------------------------------------------------------------------------
/** Ce que rendus/carton.json donne pour une commune : place (millièmes de degré), lumière d'avant (centièmes), écart du trou */
export type CartonRendu = { km: number; v: Record<string, [number, number, number, number?, number?]> };
const TROP_SOMBRE = 5;
/** Rayon du cache, en rayons du trou : sa surface est la part de lumière disparue. */
export const cache = (avant: number, reste: number) => (avant > reste ? Math.sqrt((avant - reste) / avant) : 0);
const ZOOM_TROU = 8.4;
export function vueCarton(d: LumData, r: CartonRendu): VuePoints {
  const teintes = Object.fromEntries(Object.entries(LUEURS).map(([k, l]) => [k, rgb(l[encrePapier() ? "papier" : "sombre"])])) as Record<keyof typeof LUEURS, [number, number, number]>;
  const px = r.km * pxParKm(ZOOM_TROU, kmParUnite(46.5));
  const l = Object.entries(r.v)
    .flatMap(([code, [lon, lat, avant, dlon = 0, dlat = 0]]) => {
      const v = d.v[code];
      if (!v || v[0] == null) return [];
      const [x, y] = [mercX(lon / 1e3), mercY(lat / 1e3)];
      const noire = v[2] === TROP_SOMBRE;
      const fort = Math.max(avant / 100, v[0], 0.02);
      const rayon = noire ? 1.5 : px * Math.sqrt(fort);
      const e: [number, number, number] = [mercX(lon / 1e3 + dlon / 1e4) - x, mercY(lat / 1e3 + dlat / 1e4) - y, 0];
      return [{ code, rayon, d: volume(x, y, rayon, 1, teintes[lueur(v[2])], { angle: noire ? -1 : cache(avant / 100, v[0]), c0: e }) }];
    })
    .sort((a, b) => b.rayon - a.rayon);
  return {
    genre: "points",
    source: d,
    lots: () => [
      {
        forme: "trou",
        // jusqu'au passage de relais, l'échelle du rendu ; ensuite les trous grossissent moins vite que les communes
        echelle: (z) => ({ rayon: z < ZOOM_TROU ? 2 ** (z - ZOOM_TROU) : 1.24 ** (z - ZOOM_TROU), haut: 1, passage: lisse(8.4, 11.5, z) }),
        donnees: new Float64Array(l.flatMap((p) => p.d)),
        cles: l.map((p) => p.code),
      },
    ],
  };
}
/** Trou du rendu sous un point : la commune qu'il représente a pu s'écarter de sa place. */
export function trouLoin(r: CartonRendu, d: LumData, lon: number, lat: number): { code: string; lon: number; lat: number } | null {
  const k = Math.cos((lat * Math.PI) / 180) * 111.32;
  let mieux: ReturnType<typeof trouLoin> = null;
  let bord = 0;
  for (const code in r.v) {
    const [a, b, avant, dlon = 0, dlat = 0] = r.v[code];
    const [dx, dy] = [(a / 1e3 + dlon / 1e4 - lon) * k, (b / 1e3 + dlat / 1e4 - lat) * 111.32];
    if (Math.abs(dx) > 12 || Math.abs(dy) > 12) continue;
    const e = Math.hypot(dx, dy) - r.km * Math.sqrt(Math.max(avant / 100, d.v[code]?.[0] ?? 0));
    if (e < bord) [mieux, bord] = [{ code, lon: a / 1e3, lat: b / 1e3 }, e];
  }
  return mieux;
}

// Briques : une par site du plastique, une noire par accident ----------------------------------------------------------
/** Côté d'une brique dans le rendu, km (scripts/rendus/briques.py), et niveau où chaque pile rejoint l'adresse exacte */
export const PILE = { km: 8, exact: 5 };
export type Brique = { site: number; accident: boolean; pile: number; lieu: [number, number] };
export function vueBriques(d: PlastiqueData, bulle: (b: Brique) => string, cats: readonly PlastCat[] = PLAST_CATS): VuePoints {
  const theme = encrePapier() ? "papier" : "sombre";
  const teinte = Object.fromEntries(Object.entries(BRIQUES).map(([k, b]) => [k, rgb(b[theme])]));
  const sites = d.rows.map((r, i) => {
    const v = lire(d.columns, r as Ligne);
    const [lon, lat] = [v<number>("lon"), v<number>("lat")];
    return { i, lon, lat, x: mercX(lon), y: mercY(lat), cat: v<PlastCat>("cat"), accidents: v<number>("accidents") || 0, nom: v<string>("nom"), commune: v<string>("commune") };
  }).filter((s) => cats.includes(s.cat));
  const faits = new Map<number, Lot[]>();
  return {
    genre: "points",
    source: sites,
    parNiveau: true,
    niveau: (z) => Math.max(0, Math.min(PILE.exact, Math.floor(z - ZOOM_PRES[0]))),
    bulle: (b) => bulle(b as Brique),
    viser: (b): Cible => {
      const s = sites.find((x) => x.i === (b as Brique).site)!;
      return { site: { nom: s.nom || "Site", lon: s.lon, lat: s.lat, kind: "plastique", details: [s.commune] } };
    },
    lots(n) {
      const deja = faits.get(n);
      if (deja) return deja;
      const exact = n >= PILE.exact;
      const donnees: number[] = [];
      const cles: Brique[] = [];
      const cote = PILE.km / 2 ** n;
      const piles = exact ? grouper(sites, 1e-9).map((g) => ({ ...g, centre: [g.x, g.y] as [number, number], demi: 0 })) : parCases(sites, { forme: "carre", largeur: cote });
      for (const p of piles) {
        const tri = [...p.membres].sort((a, b) => ORDRE_BRIQUES.indexOf(a.cat) - ORDRE_BRIQUES.indexOf(b.cat) || a.i - b.i);
        const briques = [...tri.map((s) => ({ s, accident: false })), ...tri.flatMap((s) => Array.from({ length: s.accidents }, () => ({ s, accident: true })))];
        const rayon = exact ? 1 : p.demi * 0.96;
        briques.forEach(({ s, accident }, k) => {
          donnees.push(...volume(...p.centre, rayon, rayon * HAUT_BRIQUE, teinte[accident ? "accident" : s.cat], { dy: k * rayon * HAUT_BRIQUE, angle: k ? 0 : briques.length }));
          cles.push({ site: s.i, accident, pile: tri.length, lieu: lonLat(...p.centre) });
        });
      }
      const echelle = (z: number) => {
        const u = exact ? 14 * croissance(Math.min(z, 16), 1.07) : 512 * 2 ** z;
        return { rayon: u, haut: u };
      };
      const lots: Lot[] = [{ forme: "brique", echelle, donnees: new Float64Array(donnees), cles }];
      faits.set(n, lots);
      return lots;
    },
  };
}
