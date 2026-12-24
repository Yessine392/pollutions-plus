// Calculs des dessins de la fiche commune (carte des dix kilomètres, éprouvettes, cent communes, billes, blocs de terre).
// Fonctions pures, sans accès disque : testées dans tests/portrait.test.mts. La lecture des fichiers est dans commune-portrait.ts.

export const RAYON_KM = 10;
/** Unités SVG par kilomètre dans la carte des dix kilomètres */
export const U_KM = 20;

export type Projeter = (lon: number, lat: number) => [number, number];
/** Projection locale : kilomètres autour d'un centre, le nord en haut, en unités SVG. */
export function projeteur(lon0: number, lat0: number): Projeter {
  const kx = 111.32 * Math.cos((lat0 * Math.PI) / 180) * U_KM;
  const ky = 110.57 * U_KM;
  return (lon, lat) => [(lon - lon0) * kx, (lat0 - lat) * ky];
}

const p1 = (v: number) => v.toFixed(1);
/** Chemin SVG d'un contour (Polygon ou MultiPolygon). */
export function chemin(g: { type: string; coordinates: unknown }, pr: Projeter): string {
  const polys = (g.type === "MultiPolygon" ? g.coordinates : [g.coordinates]) as [number, number][][][];
  return polys.flatMap((poly) => poly.map((ring) => `M${ring.map(([x, y]) => pr(x, y).map(p1).join(",")).join("L")}Z`)).join("");
}

/** Trait adouci : passe par le milieu de chaque segment, les sommets servent de points de contrôle (le réseau source suit une grille de 500 m). */
export function courbeDouce(pts: [number, number][]): string {
  const t = (p: [number, number]) => p.map(p1).join(",");
  if (pts.length < 3) return `M${pts.map(t).join("L")}`;
  const milieu = (a: [number, number], b: [number, number]): [number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  let d = `M${t(pts[0])}L${t(milieu(pts[0], pts[1]))}`;
  for (let i = 1; i < pts.length - 1; i++) d += `Q${t(pts[i])} ${t(milieu(pts[i], pts[i + 1]))}`;
  return `${d}L${t(pts[pts.length - 1])}`;
}

/** Palier de l'eau du robinet : 0 rien de détecté, 1 sous la moitié de la limite, 2 sous la limite, 3 au-dessus. */
export type Palier = 0 | 1 | 2 | 3;
export function palierEau(ratio: number): Palier {
  return ratio <= 0 ? 0 : ratio <= 0.5 ? 1 : ratio <= 1 ? 2 : 3;
}

/** Hauteur d'une barre, de 0 à 1, pour un rapport valeur / limite. En racine carrée : les petites valeurs restent visibles ; plafonnée à deux fois la limite. */
export const hauteurCent = (ratio: number) => Math.sqrt(Math.min(2, Math.max(0, ratio)) / 2);

export type Cent = {
  /** rapport valeur / limite de cent communes prises à intervalles réguliers, de la moins à la plus chargée */
  barres: number[];
  /** place de la commune parmi elles, de 0 à 99 */
  place: number;
  /** communes sur cent dont la valeur est strictement plus basse, et exactement égale */
  sous: number;
  egal: number;
  /** communes analysées */
  n: number;
};

/** Situe une valeur parmi toutes les communes : `tri` est trié en ordre croissant et contient la valeur. */
export function centCommunes(tri: number[], v: number, limite: number): Cent | null {
  const n = tri.length;
  if (n < 100) return null;
  let a = 0;
  while (a < n && tri[a] < v) a++;
  let b = a;
  while (b < n && tri[b] === v) b++;
  const barres = Array.from({ length: 100 }, (_, i) => tri[Math.floor(((i + 0.5) / 100) * n)] / limite);
  // au milieu de ses ex æquo : ni la meilleure ni la pire d'un groupe à égalité
  const place = Math.min(99, Math.floor(((a + b) / 2 / n) * 100));
  return { barres, place, sous: (a / n) * 100, egal: ((b - a) / n) * 100, n };
}

const nombre = (v: number) => (v > 0 && v < 1 ? "moins d'une" : v > 99 && v < 100 ? "plus de 99" : String(Math.round(v)));
/** Phrase qui situe la commune, sans jugement : « 62 communes sur 100 ont une valeur plus basse ». */
export function phraseCent(c: Cent, ratio: number): string {
  if (ratio <= 0) return `Rien de détecté, comme dans ${nombre(c.egal)} commune${c.egal >= 1.5 ? "s" : ""} sur 100.`;
  if (c.sous < 0.5) return "Parmi les valeurs les plus basses de France.";
  return `${nombre(c.sous).replace(/^./, (l) => l.toUpperCase())} commune${c.sous >= 1.5 ? "s" : ""} sur 100 ${c.sous >= 1.5 ? "ont" : "a"} une valeur plus basse.`;
}

export type AnneeBilles = { annee: number; /** gravité de chaque accident, du moins au plus grave */ g: number[] };
/** Accidents rangés par année, sans trou entre la première et la dernière. */
export function billesParAnnee(acc: { date: string; gravite: number }[]): AnneeBilles[] {
  const par = new Map<number, number[]>();
  for (const a of acc) {
    const y = Number(a.date.slice(0, 4));
    if (!(y > 1000)) continue;
    par.set(y, [...(par.get(y) ?? []), Math.min(4, Math.max(0, a.gravite))]);
  }
  if (!par.size) return [];
  const ans = [...par.keys()];
  const [y0, y1] = [Math.min(...ans), Math.max(...ans)];
  return Array.from({ length: y1 - y0 + 1 }, (_, i) => ({ annee: y0 + i, g: (par.get(y0 + i) ?? []).sort((a, b) => a - b) }));
}

/** Première année dessinée : quelques accidents plus anciens (1794 à Paris) étireraient l'axe sur deux siècles. */
export const DEBUT_BILLES = 1950;
/** `ailleurs` : accidents majeurs sans lien avec un site Seveso actuel ; `avant` : accidents antérieurs à DEBUT_BILLES, non dessinés. */
export type Accidents = { annees: AnneeBilles[]; n: number; ailleurs: number; avant: number };
/** `lien` : colonne « cite » d'accidents.json, 0 ou 1 pour un accident lié à un site Seveso, 2 pour un accident majeur survenu ailleurs. */
export function resumeAccidents(acc: { date: string; gravite: number; lien: number }[]): Accidents {
  const dates = acc.filter((a) => a.date);
  const vus = dates.filter((a) => Number(a.date.slice(0, 4)) >= DEBUT_BILLES);
  return { annees: billesParAnnee(vus), n: vus.length, ailleurs: vus.filter((a) => a.lien === 2).length, avant: dates.length - vus.length };
}
const s = (n: number) => (n > 1 ? "s" : "");
/** Dit d'où viennent les accidents dessinés, sans attribuer aux sites Seveso ceux qui n'en viennent pas. */
export function phraseAccidents({ n, ailleurs, avant }: Accidents): string {
  const nf = (v: number) => v.toLocaleString("fr-FR");
  const lies = n - ailleurs;
  const seveso = `${nf(lies)} accident${s(lies)} lié${s(lies)} aux sites Seveso`;
  const majeurs = `${nf(ailleurs)} accident${s(ailleurs)} majeur${s(ailleurs)}`;
  const quoi = !ailleurs ? seveso : !lies ? `${majeurs} hors des sites Seveso actuels` : `${seveso} et ${majeurs} survenu${s(ailleurs)} ailleurs`;
  return `${quoi}, à moins de 10 km.${avant ? ` ${nf(avant)} autre${s(avant)}, avant ${DEBUT_BILLES}, ${avant > 1 ? "ne sont pas dessinés" : "n'est pas dessiné"}.` : ""}`;
}

/** Conclusions du contrôle sanitaire. `derog` : prélèvements au-dessus d'une limite, distribués sous dérogation ; null si le fichier
 * ne les compte pas encore, et on ne peut alors pas affirmer que tout est conforme. */
export function phraseControle(n: number, nc: number, derog: number | null): string | null {
  const nf = (v: number) => v.toLocaleString("fr-FR");
  if (!n) return null;
  const sur = `sur ${nf(n)} prélèvement${s(n)}`;
  const d = derog ? `${nf(derog)} au-dessus d'une limite, sous dérogation` : "";
  if (nc) return `${nf(nc)} non-conformité${s(nc)}${d ? ` et ${d},` : ""} ${sur}.`;
  if (d) return `${d}, ${sur}.`;
  return derog == null ? null : `aucune non-conformité ${sur}.`;
}

/** Taille d'un bloc de terre, en hectares : ronde, pour que la plus haute colonne tienne en `max` blocs. */
export function tailleBloc(haut: number, max = 8): number {
  for (const u of [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200]) if (haut / u <= max) return u;
  return 500;
}

export type Repere = { id: string; x: number; y: number };
/** Choisit les repères à numéroter : dans l'ordre donné, en écartant ceux dont la pastille en toucherait une autre. */
export function aNumeroter<T extends Repere>(pts: T[], max: number, ecart: number): T[] {
  const pris: T[] = [];
  for (const p of pts) {
    if (pris.length >= max) break;
    if (pris.every((q) => Math.hypot(p.x - q.x, p.y - q.y) >= ecart)) pris.push(p);
  }
  return pris;
}

export type Etiquette = { x: number; y: number; nom: string; n: number };
/** Place les noms des communes sans recouvrement : le premier servi garde sa place. `gene` : zones déjà prises. */
export function placerNoms(noms: { x: number; y: number; nom: string }[], gene: { x: number; y: number; r: number }[], max: number, rayon: number): Etiquette[] {
  const pris: { x0: number; x1: number; y0: number; y1: number }[] = gene.map((g) => ({ x0: g.x - g.r, x1: g.x + g.r, y0: g.y - g.r, y1: g.y + g.r }));
  const out: Etiquette[] = [];
  for (const c of noms) {
    if (out.length >= max) break;
    const l = c.nom.length * 2.7 + 2;
    const b = { x0: c.x - l, x1: c.x + l, y0: c.y - 6, y1: c.y + 6 };
    // le nom entier tient dans le disque
    if (Math.hypot(Math.max(Math.abs(b.x0), Math.abs(b.x1)), Math.abs(c.y) + 5) > rayon) continue;
    if (pris.some((p) => b.x0 < p.x1 && b.x1 > p.x0 && b.y0 < p.y1 && b.y1 > p.y0)) continue;
    pris.push(b);
    out.push({ ...c, n: out.length });
  }
  return out;
}
