// Données des dessins de la fiche commune, lues côté serveur dans public/data : tout ce qui se trouve à dix kilomètres
// (communes, rivières, sites), la place de la commune parmi les autres et ses accidents année par année.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { cacheLife } from "next/cache";
import { loadData } from "@/lib/indice";
import { WATER, type WaterKey } from "@/lib/pollutants";
import { km } from "@/lib/server-data";
import {
  RAYON_KM,
  U_KM,
  aNumeroter,
  centCommunes,
  chemin,
  courbeDouce,
  palierEau,
  placerNoms,
  projeteur,
  resumeAccidents,
  type Accidents,
  type Cent,
  type Etiquette,
  type Palier,
} from "@/lib/portrait";

type Contours = { features: { properties: { code_insee: string }; geometry: { type: string; coordinates: unknown } }[] }; // quelques communes n'ont pas de contour (geometry: null)
type Reseau = { troncons: [number, number, number, number, number[]][] };
type Boite = [number, number, number, number];

let contoursMemo: Promise<{ code: string; g: Contours["features"][number]["geometry"]; b: Boite }[]> | null = null;
/** Contours des communes avec leur boîte, pour ne regarder que les voisines. */
function contours() {
  contoursMemo ??= readFile(join(process.cwd(), "public", "data", "geo", "communes.geojson"), "utf8")
    .then((t) =>
      (JSON.parse(t) as Contours).features.filter((f) => f.geometry).map((f) => {
        const b: Boite = [Infinity, Infinity, -Infinity, -Infinity];
        const voir = (c: unknown) => {
          const a = c as unknown[];
          if (typeof a[0] !== "number") return a.forEach(voir);
          const [x, y] = a as number[];
          b[0] = Math.min(b[0], x);
          b[1] = Math.min(b[1], y);
          b[2] = Math.max(b[2], x);
          b[3] = Math.max(b[3], y);
        };
        voir(f.geometry.coordinates);
        return { code: f.properties.code_insee, g: f.geometry, b };
      }),
    )
    .catch(() => []);
  return contoursMemo;
}

let triMemo: Promise<Record<WaterKey, number[]> | null> | null = null;
/** Pire valeur de chaque commune analysée, triée, pour chaque paramètre. */
function valeursTriees() {
  triMemo ??= loadData("eau").then((eau) => {
    if (!eau) return null;
    const c = eau.columns;
    const de = (k: WaterKey) =>
      eau.rows
        .filter((r) => r[c.indexOf(`${k}_n`)])
        .map((r) => (r[c.indexOf(`${k}_max`)] as number) ?? 0)
        .sort((a, b) => a - b);
    return { pfas: de("pfas"), no3: de("no3"), pest: de("pest") };
  });
  return triMemo;
}

export type SiteProche = { id: string; x: number; y: number; d: number; nom: string; sorte: "haut" | "bas" | "industrie" | "sol" };
export type CarteDix = {
  communes: { code: string; d: string; palier: Palier | null }[];
  rivieres: { d: string; w: number }[];
  /** des plus discrets aux plus importants, dans l'ordre du dessin */
  sites: SiteProche[];
  numeros: (SiteProche & { n: number })[];
  noms: Etiquette[];
  compte: Record<SiteProche["sorte"], number>;
};

const R = RAYON_KM * U_KM;

export async function carteDix(insee: string, lon: number, lat: number): Promise<CarteDix> {
  "use cache";
  cacheLife("days");
  const [geo, eau, ind, sev, sols, reseau] = await Promise.all([
    contours(),
    loadData("eau"),
    loadData("industrie"),
    loadData("seveso"),
    loadData("sols"),
    loadData<Reseau>("geo/reseau"),
  ]);
  const pr = projeteur(lon, lat);
  const dLat = RAYON_KM / 110.57;
  const dLon = RAYON_KM / (111.32 * Math.cos((lat * Math.PI) / 180));
  const boite: Boite = [lon - dLon, lat - dLat, lon + dLon, lat + dLat];
  const touche = (b: Boite) => b[0] <= boite[2] && b[2] >= boite[0] && b[1] <= boite[3] && b[3] >= boite[1];

  // la pire des trois mesures du robinet, rapportée à sa limite
  const ec = eau?.columns ?? [];
  const robinet = new Map<string, { nom: string; palier: Palier | null; x: number; y: number }>();
  for (const r of eau?.rows ?? []) {
    const [x, y] = pr(r[2] as number, r[3] as number);
    if (Math.abs(x) > R * 4 || Math.abs(y) > R * 4) continue;
    let pire: number | null = null;
    for (const k of Object.keys(WATER) as WaterKey[])
      if (r[ec.indexOf(`${k}_n`)]) pire = Math.max(pire ?? 0, ((r[ec.indexOf(`${k}_max`)] as number) ?? 0) / WATER[k].limit);
    robinet.set(r[0] as string, { nom: r[1] as string, palier: pire == null ? null : palierEau(pire), x, y });
  }
  const communes = geo.filter((c) => touche(c.b)).map((c) => ({ code: c.code, d: chemin(c.g, pr), palier: robinet.get(c.code)?.palier ?? null }));

  const rivieres: CarteDix["rivieres"] = [];
  for (const [, , , debit, t] of reseau?.troncons ?? []) {
    let [x, y] = [t[0], t[1]];
    const pts: [number, number][] = [[x / 1e4, y / 1e4]];
    for (let i = 2; i < t.length; i += 2) {
      x += t[i];
      y += t[i + 1];
      pts.push([x / 1e4, y / 1e4]);
    }
    if (!pts.some(([a, b]) => a >= boite[0] && a <= boite[2] && b >= boite[1] && b <= boite[3])) continue;
    rivieres.push({ d: courbeDouce(pts.map(([a, b]) => pr(a, b))), w: Math.round(Math.min(5.5, 1.1 + Math.sqrt(debit) * 0.17) * 10) / 10 });
  }

  const sites: SiteProche[] = [];
  const ajouter = (sorte: SiteProche["sorte"], id: string, nom: string, x0: number, y0: number, rayon: number) => {
    const [x, y] = pr(x0, y0);
    const d = km({ lon, lat }, { lon: x0, lat: y0 });
    if (d < rayon) sites.push({ id, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, d, nom, sorte });
  };
  // les sols sont comptés à 3 km, comme dans le reste de la fiche ; un même site peut avoir plusieurs parcelles
  const vus = new Set<string>();
  const parcelles = (sols?.rows ?? [])
    .filter((r) => Math.abs((r[5] as number) - lat) < 0.04)
    .map((r) => ({ id: String(r[0]), nom: (r[1] as string) || "Site sans nom", x: r[4] as number, y: r[5] as number, d: km({ lon, lat }, { lon: r[4] as number, lat: r[5] as number }) }))
    .sort((a, b) => a.d - b.d);
  for (const p of parcelles) {
    if (vus.has(p.nom)) continue;
    vus.add(p.nom);
    ajouter("sol", p.id, p.nom, p.x, p.y, 3);
  }
  if (ind) {
    const i = (k: string) => ind.columns.indexOf(k);
    for (const r of ind.rows) ajouter("industrie", String(r[i("id")]), r[i("nom")] as string, r[i("lon")] as number, r[i("lat")] as number, RAYON_KM);
  }
  if (sev) {
    const i = (k: string) => sev.columns.indexOf(k);
    for (const r of sev.rows)
      ajouter(r[i("seuil")] === "haut" ? "haut" : "bas", String(r[i("aiot")]), (r[i("nom")] as string) || "Établissement", r[i("lon")] as number, r[i("lat")] as number, RAYON_KM);
  }
  const rang = { sol: 0, industrie: 1, bas: 2, haut: 3 };
  sites.sort((a, b) => rang[a.sorte] - rang[b.sorte] || b.d - a.d);
  const compte = { haut: 0, bas: 0, industrie: 0, sol: 0 };
  for (const s of sites) compte[s.sorte]++;
  // numérotés : les Seveso d'abord, puis les industriels, du plus proche au plus lointain
  const ordre = [...sites].filter((s) => s.sorte !== "sol").sort((a, b) => rang[b.sorte] - rang[a.sorte] || a.d - b.d);
  const numeros = aNumeroter(ordre, 6, 19)
    .sort((a, b) => a.d - b.d)
    .map((s, i) => ({ ...s, n: i + 1 }));

  const candidats = communes
    .filter((c) => c.code !== insee && robinet.has(c.code))
    .map((c) => ({ nom: robinet.get(c.code)!.nom, x: robinet.get(c.code)!.x, y: robinet.get(c.code)!.y }))
    .sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y));
  const noms = placerNoms(candidats, [{ x: 0, y: -3 * U_KM - 5, r: 9 }, { x: 0, y: -5 * U_KM - 5, r: 9 }, { x: 0, y: 0, r: Math.min(60, (robinet.get(insee)?.nom.length ?? 8) * 3.6) }, ...numeros.map((s) => ({ x: s.x, y: s.y, r: 9 }))], 9, R - 4);

  return { communes, rivieres, sites, numeros, noms, compte };
}

export type Place = { cle: WaterKey; cent: Cent; ratio: number };
/** La commune parmi toutes celles analysées, pour les trois paramètres du robinet. */
export async function placesCommune(insee: string): Promise<Place[]> {
  "use cache";
  cacheLife("days");
  const [eau, tri] = await Promise.all([loadData("eau"), valeursTriees()]);
  const r = eau?.rows.find((x) => x[0] === insee);
  if (!eau || !tri || !r) return [];
  return (Object.keys(WATER) as WaterKey[]).flatMap((cle) => {
    if (!r[eau.columns.indexOf(`${cle}_n`)]) return [];
    const v = (r[eau.columns.indexOf(`${cle}_max`)] as number) ?? 0;
    const cent = centCommunes(tri[cle], v, WATER[cle].limit);
    return cent ? [{ cle, cent, ratio: v / WATER[cle].limit }] : [];
  });
}

/** Prélèvements distribués sous dérogation, au-dessus d'une limite chimique ; null si sise.json n'a pas (encore) cette colonne. */
export async function derogations(insee: string): Promise<number | null> {
  "use cache";
  cacheLife("days");
  const d = await loadData("sise");
  const i = d?.columns.indexOf("derog") ?? -1;
  const r = d?.rows.find((x) => x[0] === insee);
  return i < 0 || !r ? null : ((r[i] as number) ?? 0);
}

/** Les accidents d'accidents.json à moins de dix kilomètres, année par année. */
export async function accidentsParAnnee(lon: number, lat: number): Promise<Accidents> {
  "use cache";
  cacheLife("days");
  const acc = await loadData("accidents");
  if (!acc) return resumeAccidents([]);
  const i = (k: string) => acc.columns.indexOf(k);
  return resumeAccidents(
    acc.rows
      .filter((r) => km({ lon, lat }, { lon: r[i("lon")] as number, lat: r[i("lat")] as number }) < RAYON_KM)
      .map((r) => ({ date: String(r[i("date")]), gravite: (r[i("gravite")] as number) || 0, lien: Number(r[i("cite")]) || 0 })),
  );
}
