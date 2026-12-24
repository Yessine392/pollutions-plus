// L'eau du robinet en gouttes : disposition (calculée ici, sans navigateur) et teintes.
//
// De loin, deux sortes de gouttes :
//   - petites, une par maille de MAILLE_KM : la commune médiane, hors dépassements (l'ordinaire du coin) ;
//   - grosses, une par commune où une limite a été dépassée au moins une fois en 12 mois.
// De près, chaque commune a sa goutte. La teinte dit le polluant le plus proche de sa limite, la taille et
// l'intensité disent à quel point il s'en approche ou la dépasse.
import { EAU, encrePapier, paletteCvd, waterLa, fmt, type EauKey } from "./pollutants.ts";

export type RobinetData = { period?: { from: string; to: string }; columns: string[]; rows: (string | number | null)[][] };

export const TROIS = ["no3", "pest", "pfas"] as const satisfies readonly EauKey[];
const COL: Record<EauKey, number> = { no3: 4, pest: 5, pfas: 6, tfa: 7 };
export const valeurDe = (r: RobinetData["rows"][number], k: EauKey) => r[COL[k]] as number | null;

export const MAILLE_KM = 10.5;
/** Une grosse goutte s'écarte au plus de cette distance pour laisser voir ses voisines */
export const ECART_KM = 8;
/** Une goutte ne quitte pas les terres : jamais à plus de cette distance d'une commune */
const TERRE_KM = 5;

type Rgb = [number, number, number];
const SEUILS = [0, 0.25, 0.5, 1, 2.5, 10];
const hex = (h: string): Rgb => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
const TEINTES: Record<"clair" | "sombre" | "cvd", Record<EauKey, string[]>> = {
  clair: {
    no3: ["#bfe2f2", "#d9e9df", "#ffdf9c", "#ffb232", "#f28a00", "#c95a00"],
    pest: ["#bfe2f2", "#e3dfec", "#fbb9cf", "#f0588c", "#d01257", "#8e0540"],
    pfas: ["#bfe2f2", "#d5dff6", "#c3b8f7", "#8e72f0", "#5b34d0", "#3a189c"],
    tfa: ["#bfe2f2", "#cfe6e6", "#a4dccb", "#3fb99b", "#0b8a72", "#045747"],
  },
  // sur fond noir, le bout de l'échelle reste vif : trop foncé, il se perdrait dans le relief
  sombre: {
    no3: ["#a9d4ea", "#cfdccf", "#ffdb8f", "#ffb232", "#ff9412", "#f07000"],
    pest: ["#a9d4ea", "#d5cfe2", "#fbb0ca", "#f65f94", "#ea2a6d", "#c40f56"],
    pfas: ["#a9d4ea", "#c5d0f0", "#c3b8f7", "#9a80f7", "#7a55f2", "#6236ea"],
    tfa: ["#a9d4ea", "#bfdcda", "#a4dccb", "#4fcaac", "#1eae90", "#0f9478"],
  },
  // daltonisme : jaune, vermillon et bleu (Okabe-Ito), qui varient aussi en clarté
  cvd: {
    no3: ["#d3dde1", "#e4e2cf", "#f3ea9c", "#f0e442", "#dcc800", "#bfa700"],
    pest: ["#d3dde1", "#e6d8d0", "#f0bb98", "#e58440", "#d55e00", "#9c3f00"],
    pfas: ["#d3dde1", "#c4d8e6", "#97c6e4", "#4aa0d8", "#0072b2", "#00507e"],
    tfa: ["#d3dde1", "#cbe0d8", "#97d3bd", "#3bb48d", "#009e73", "#006f51"],
  },
};
export type Encre = keyof typeof TEINTES;
export const encreGouttes = (): Encre => (paletteCvd() ? "cvd" : encrePapier() ? "clair" : "sombre");

/** Rapport à la limite → couleur, en continu entre les paliers. */
export function teinte(k: EauKey, ratio: number, encre: Encre): Rgb {
  const c = TEINTES[encre][k];
  let i = 0;
  while (i < SEUILS.length - 2 && ratio > SEUILS[i + 1]) i++;
  const t = Math.max(0, Math.min(1, (ratio - SEUILS[i]) / (SEUILS[i + 1] - SEUILS[i])));
  const [a, b] = [hex(c[i]), hex(c[i + 1])];
  return a.map((v, j) => Math.round(v + (b[j] - v) * t)) as Rgb;
}

const courbe = (x: number, xs: number[], ys: number[]) => {
  if (x <= xs[0]) return ys[0];
  for (let i = 1; i < xs.length; i++) if (x <= xs[i]) return ys[i - 1] + ((ys[i] - ys[i - 1]) * (x - xs[i - 1])) / (xs[i] - xs[i - 1]);
  return ys[ys.length - 1];
};
/** Rayon d'une goutte en km ; au-delà de la limite il suit le logarithme (de 1 à 40 fois). */
export const rayonKm = (ratio: number) => (ratio <= 1 ? courbe(ratio, [0, 0.25, 0.5, 1], [2.4, 2.7, 3.5, 4.1]) : courbe(Math.log2(ratio), [0, 1, 2.3, 3.3, 5.4], [3.7, 4.5, 5.6, 6.8, 11]));

/** Polluant le plus proche de sa limite (ou le plus au-delà) parmi ceux demandés ; null si aucun n'est analysé. */
export function pire(r: RobinetData["rows"][number], cles: readonly EauKey[]): { k: EauKey; ratio: number } | null {
  let m: { k: EauKey; ratio: number } | null = null;
  for (const k of cles) {
    const v = valeurDe(r, k);
    if (v === null || v === undefined) continue;
    const ratio = v / EAU[k].limit;
    if (!m || ratio > m.ratio) m = { k, ratio };
  }
  return m;
}

export type Goutte = {
  /** « maille » : petite goutte de loin ; « commune » : visible de près ; « depasse » : à toutes les échelles */
  sorte: "maille" | "commune" | "depasse";
  /** place de loin et place exacte (Mercator, 0 à 1) */
  loin: [number, number];
  pres: [number, number];
  /** rayon de loin et de près, en unités Mercator (0 : absente à cette échelle) */
  rLoin: number;
  rPres: number;
  k: EauKey;
  ratio: number;
  /** ligne du fichier : la commune, ou la commune médiane de la maille */
  ligne: number;
  /** communes résumées par une petite goutte */
  n: number;
};

const mercX = (lon: number) => (lon + 180) / 360;
const mercY = (lat: number) => (1 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / Math.PI) / 2;
/** De près, les gouttes sont plus petites : les communes sont à 4 km l'une de l'autre en moyenne */
const PRES = 0.36;

/** Une grille de cases pour retrouver les voisins sans tout parcourir. */
function casier(pts: [number, number][], pas: number) {
  const m = new Map<number, number[]>();
  const cle = (a: number, b: number) => a * 1e6 + b; // les km Mercator restent sous 40 000
  pts.forEach(([x, y], i) => {
    const c = cle(Math.floor(x / pas), Math.floor(y / pas));
    const l = m.get(c);
    if (l) l.push(i);
    else m.set(c, [i]);
  });
  return (x: number, y: number, f: (i: number) => void) => {
    const [a, b] = [Math.floor(x / pas), Math.floor(y / pas)];
    for (let i = a - 1; i <= a + 1; i++) for (let j = b - 1; j <= b + 1; j++) m.get(cle(i, j))?.forEach(f);
  };
}

/** Écarte les grosses gouttes qui se couvrent, sans les éloigner de plus de ECART_KM ni les pousser en mer. */
export function ecarter(places: [number, number][], rayons: number[], aTerre: (x: number, y: number) => boolean, tours = 45): [number, number][] {
  const p = places.map(([x, y]) => [x, y] as [number, number]);
  // chacune reste à ECART_KM de chez elle : les couples qui peuvent se toucher sont connus d'avance
  const couples: [number, number, number][] = [];
  const voisins = casier(places, 2 * Math.max(1, ...rayons) + 2 * ECART_KM);
  for (let i = 0; i < p.length; i++)
    voisins(places[i][0], places[i][1], (j) => {
      const contact = (rayons[i] + rayons[j]) * 0.98;
      if (j > i && Math.hypot(places[i][0] - places[j][0], places[i][1] - places[j][1]) < contact + 2 * ECART_KM) couples.push([i, j, contact]);
    });
  for (let t = 0; t < tours; t++) {
    const d = p.map(() => [0, 0]);
    let bouge = false;
    for (const [i, j, contact] of couples) {
      let dx = p[i][0] - p[j][0];
      let dy = p[i][1] - p[j][1];
      const l2 = dx * dx + dy * dy;
      if (l2 >= (contact - 0.02) ** 2) continue;
      let l = Math.sqrt(l2);
      const trop = contact - l;
      // deux communes au même endroit : une direction arbitraire mais stable
      if (l < 1e-6) [dx, dy, l] = [Math.cos(i), Math.sin(i), 1];
      const part = rayons[j] ** 2 / (rayons[i] ** 2 + rayons[j] ** 2);
      const f = (trop * 0.5) / l;
      d[i][0] += dx * f * part;
      d[i][1] += dy * f * part;
      d[j][0] -= dx * f * (1 - part);
      d[j][1] -= dy * f * (1 - part);
      bouge = true;
    }
    if (!bouge) break;
    for (let i = 0; i < p.length; i++) {
      if (!d[i][0] && !d[i][1]) continue;
      const [vx, vy] = [p[i][0] + d[i][0] - places[i][0], p[i][1] + d[i][1] - places[i][1]];
      const k = Math.min(1, ECART_KM / Math.max(1e-9, Math.hypot(vx, vy)));
      const [x, y] = [places[i][0] + vx * k, places[i][1] + vy * k];
      if (aTerre(x, y)) p[i] = [x, y];
    }
  }
  return p;
}

/** Toutes les gouttes de la carte, dans l'ordre du dessin (les plus fortes en dernier, donc dessus). */
export function disposer(rows: RobinetData["rows"], cles: readonly EauKey[]): Goutte[] {
  // la métropole et chaque département d'outre-mer ont leur propre échelle Mercator → km
  const zones = new Map<string, number[]>();
  rows.forEach((r, i) => {
    const z = String(r[0]).startsWith("97") ? String(r[0]).slice(0, 3) : "fr";
    const l = zones.get(z);
    if (l) l.push(i);
    else zones.set(z, [i]);
  });
  const mailles: Goutte[] = [];
  const communes: Goutte[] = [];
  const depasse: Goutte[] = [];
  for (const [z, lignes] of zones) {
    const lat = z === "fr" ? 46.5 : lignes.reduce((s, i) => s + (rows[i][3] as number), 0) / lignes.length;
    const km = 40075.017 * Math.cos((lat * Math.PI) / 180); // une unité Mercator, en km
    const xy = (i: number): [number, number] => [mercX(rows[i][2] as number) * km, mercY(rows[i][3] as number) * km];
    const merc = ([x, y]: [number, number]): [number, number] => [x / km, y / km];
    const tous = lignes.map(xy);
    const terre = casier(tous, TERRE_KM);
    const aTerre = (x: number, y: number) => {
      let ok = false;
      terre(x, y, (i) => {
        ok ||= Math.hypot(tous[i][0] - x, tous[i][1] - y) < TERRE_KM;
      });
      return ok;
    };
    const cases = new Map<string, { i: number; p: [number, number]; k: EauKey; ratio: number }[]>();
    const forts: { i: number; p: [number, number]; k: EauKey; ratio: number }[] = [];
    const s = MAILLE_KM / Math.sqrt(3);
    lignes.forEach((i, j) => {
      const m = pire(rows[i], cles);
      if (!m) return;
      const e = { i, p: tous[j], ...m };
      if (m.ratio > 1) {
        forts.push(e);
        return;
      }
      communes.push({ sorte: "commune", loin: merc(e.p), pres: merc(e.p), rLoin: 0, rPres: (rayonKm(m.ratio) * PRES) / km, k: m.k, ratio: m.ratio, ligne: i, n: 1 });
      // hexagone le plus proche (pointe en haut), en coordonnées cubiques
      const [q, r] = [((Math.sqrt(3) / 3) * e.p[0] - e.p[1] / 3) / s, ((2 / 3) * e.p[1]) / s];
      let [rq, rr] = [Math.round(q), Math.round(r)];
      const rt = Math.round(-q - r);
      const [dq, dr, dt] = [Math.abs(rq - q), Math.abs(rr - r), Math.abs(rt + q + r)];
      if (dq > dr && dq > dt) rq = -rr - rt;
      else if (dr > dt) rr = -rq - rt;
      const c = `${rq},${rr}`;
      const l = cases.get(c);
      if (l) l.push(e);
      else cases.set(c, [e]);
    });
    forts.sort((a, b) => a.ratio - b.ratio);
    const rayons = forts.map((f) => rayonKm(f.ratio));
    const loin = ecarter(forts.map((f) => f.p), rayons, aTerre);
    forts.forEach((f, j) => depasse.push({ sorte: "depasse", loin: merc(loin[j]), pres: merc(f.p), rLoin: rayons[j] / km, rPres: (rayons[j] * (PRES + 0.08)) / km, k: f.k, ratio: f.ratio, ligne: f.i, n: 1 }));
    // une petite goutte laisse sa place aux grosses qui la couvriraient
    const gros = casier(loin, 2 * Math.max(5, ...rayons));
    for (const [c, l] of cases) {
      l.sort((a, b) => a.ratio - b.ratio);
      const m = l[l.length >> 1];
      const [q, r] = c.split(",").map(Number);
      let p: [number, number] = [s * Math.sqrt(3) * (q + r / 2), s * 1.5 * r];
      if (!aTerre(p[0], p[1])) p = [l.reduce((t, e) => t + e.p[0], 0) / l.length, l.reduce((t, e) => t + e.p[1], 0) / l.length];
      const rk = rayonKm(m.ratio);
      let couvert = false;
      gros(p[0], p[1], (j) => {
        couvert ||= Math.hypot(loin[j][0] - p[0], loin[j][1] - p[1]) < rayons[j] + rk - 0.6;
      });
      if (!couvert) mailles.push({ sorte: "maille", loin: merc(p), pres: merc(p), rLoin: rk / km, rPres: 0, k: m.k, ratio: m.ratio, ligne: m.i, n: l.length });
    }
  }
  depasse.sort((a, b) => a.ratio - b.ratio);
  return [...mailles, ...communes, ...depasse];
}

export type Bilan = {
  /** communes avec au moins une analyse, et celles qui ont dépassé au moins une limite */
  n: number;
  over: number;
  par: { k: EauKey; n: number; over: number }[];
  top: { code: string; nom: string; lon: number; lat: number; k: EauKey; v: number; ratio: number }[];
};
export function bilan(rows: RobinetData["rows"], cles: readonly EauKey[] = TROIS): Bilan {
  const par = cles.map((k) => ({ k, n: 0, over: 0 }));
  const forts: Bilan["top"] = [];
  let n = 0;
  for (const r of rows) {
    const m = pire(r, cles);
    if (!m) continue;
    n++;
    for (const p of par) {
      const v = valeurDe(r, p.k);
      if (v === null) continue;
      p.n++;
      if (v > EAU[p.k].limit) p.over++;
    }
    if (m.ratio > 1) forts.push({ code: r[0] as string, nom: r[1] as string, lon: r[2] as number, lat: r[3] as number, k: m.k, v: valeurDe(r, m.k)!, ratio: m.ratio });
  }
  forts.sort((a, b) => b.ratio - a.ratio);
  return { n, over: forts.length, par, top: forts };
}

const echappe = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);
/** Infobulle d'une goutte : chaque polluant de la commune, rapporté à sa limite. */
export function goutteHTML(g: Goutte, r: RobinetData["rows"][number], cles: readonly EauKey[], encre: Encre): string {
  const lignes = cles.map((k) => {
    const w = EAU[k];
    const v = valeurDe(r, k);
    const x = v === null ? null : v / w.limit;
    const pastille = `<span style="display:inline-block;width:9px;height:9px;border-radius:9px;margin-right:7px;background:${x === null ? "transparent;box-shadow:inset 0 0 0 1px currentColor;opacity:.4" : `rgb(${teinte(k, x, encre).join(",")})`}"></span>`;
    const texte =
      x === null
        ? `<span style="opacity:.72">${w.short} : non mesuré</span>`
        : `${w.short} : ${v === 0 ? "non détecté" : `${fmt(v!, k === "no3" ? 1 : 3)} ${w.unit}`}${x > 1 ? ` <strong>${fmt(x, 1)} × ${waterLa(k)}</strong>` : ""}`;
    return `<div style="font-size:12px;margin-top:3px">${pastille}${texte}</div>`;
  });
  const titre = g.sorte === "maille" && g.n > 1 ? `Autour de ${echappe(String(r[1]))}` : echappe(String(r[1]));
  const note =
    g.sorte === "maille" && g.n > 1
      ? `Commune médiane de ${g.n} communes voisines, hors dépassements. Approchez pour les voir une à une.`
      : "Pire analyse des 12 derniers mois";
  return `<div>${titre}</div>${lignes.join("")}<div style="opacity:.72;font-size:11px;margin-top:5px;max-width:230px">${note}</div>`;
}
