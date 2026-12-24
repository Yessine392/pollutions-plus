// Imagerie aérienne et satellite d'un site, à plusieurs dates (vue satellite d'une usine, d'un sol pollué…).
//
// Sources, toutes sans clé et lisibles depuis le navigateur (CORS vérifié le 2026-12-18) :
// - IGN Géoplateforme (data.geopf.fr/wmts) : orthophotos 20 cm, la plus récente, une couche par année de
//   prise de vue (2000 à 2024, chaque département est photographié tous les 3 ans environ, une année sans
//   prise de vue répond 404 sur la tuile) et trois couches historiques (1950-1965, 1965-1980, 1980-1995).
// - Esri World Imagery et ses archives Wayback (une version par mise à jour du fond, depuis 2014).
// - Sentinel-2 cloudless d'EOX : une mosaïque annuelle sans nuages, 10 m (2017 à 2025).
// - Sentinel-2 et Landsat récents (HLS de la NASA, 30 m, tous les 2 à 3 jours) : voir gev/hls.ts.
// L'idée d'une frise de dates IGN + Wayback + Sentinel-2 vient de l'app « Carto Routes » de Yessine.

export type EpoqueKind = "ign" | "ign-hist" | "wayback" | "esri" | "s2" | "hls";

export type Epoque = {
  id: string;
  /** Libellé court de la frise : « 2018 », « 1950-65 », « 15 déc. » */
  label: string;
  /** Pour trier et pour l'avant/après : année (décimale pour les dates précises) */
  t: number;
  kind: EpoqueKind;
  /** Gabarit de tuiles {z}/{x}/{y} pour MapLibre */
  tiles: string;
  maxzoom: number;
  /** Taille d'un pixel au sol, en clair */
  resolution: string;
  attribution: string;
  /** Précision de la date affichée sous l'image */
  quand: string;
};

const GEOPF = "https://data.geopf.fr/wmts";

export function ignTiles(layer: string, format: "jpeg" | "png" = "jpeg", style = "normal") {
  return `${GEOPF}?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${layer}&STYLE=${style}&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=image%2F${format}`;
}

export const ESRI_TILES = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
export const WAYBACK_CONFIG = "https://s3-us-west-2.amazonaws.com/config.maptiles.arcgis.com/waybackconfig.json";
export const waybackTiles = (release: number) =>
  `https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/${release}/{z}/{y}/{x}`;
export const eoxTiles = (year: number) => `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-${year}_3857/default/g/{z}/{y}/{x}.jpg`;

const IGN_ATTR = '<a href="https://geoservices.ign.fr/" target="_blank" rel="noopener">© IGN</a> orthophotographies';
export const ESRI_ATTR = "Imagerie : Esri, Vantor, Earthstar Geographics, and the GIS User Community";
// Texte demandé par EOX, année par année : https://cloudless.eox.at/license-non-commercial
const eoxAttr = (y: number) =>
  `<a href="https://cloudless.eox.at" target="_blank" rel="noopener">EOxCloudless</a> by EOX IT Services GmbH (Contains modified Copernicus Sentinel data ${y === 2018 ? "2017 & 2018" : y}), <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/deed.fr" target="_blank" rel="noopener">CC BY-NC-SA 4.0</a>`;

/** Orthophoto IGN la plus récente du département : toujours présente en métropole et outre-mer. */
export const IGN_ACTUELLE: Epoque = {
  id: "ign",
  label: "IGN récent",
  t: 9999,
  kind: "ign",
  tiles: ignTiles("ORTHOIMAGERY.ORTHOPHOTOS"),
  maxzoom: 19,
  resolution: "20 cm",
  attribution: IGN_ATTR,
  quand: "dernière prise de vue du département",
};

export const ESRI_ACTUELLE: Epoque = {
  id: "esri",
  label: "Esri",
  t: 9998,
  kind: "esri",
  tiles: ESRI_TILES,
  maxzoom: 19,
  resolution: "30 à 50 cm",
  attribution: ESRI_ATTR,
  quand: "fond mondial actuel",
};

/** Couches historiques de l'IGN (photos anciennes en noir et blanc puis couleur), en PNG. */
export const IGN_HISTORIQUES: Epoque[] = [
  ["1950-1965", "1950-65", 1957],
  ["1965-1980", "1965-80", 1972],
  ["1980-1995", "1980-95", 1987],
].map(([periode, label, t]) => ({
  id: `ign-${periode}`,
  label: label as string,
  t: t as number,
  kind: "ign-hist" as const,
  tiles: ignTiles(`ORTHOIMAGERY.ORTHOPHOTOS.${periode}`, "png", "BDORTHOHISTORIQUE"),
  maxzoom: 18,
  resolution: "≈ 50 cm",
  attribution: `${IGN_ATTR} historiques`,
  quand: `prise de vue entre ${(periode as string).replace("-", " et ")}`,
}));

export const IGN_PREMIERE_ANNEE = 2000;
export const IGN_DERNIERE_ANNEE = 2024;

/** Une couche IGN par année de prise de vue : il faut sonder la tuile pour savoir si le site a été photographié. */
export function ignAnnee(annee: number): Epoque {
  return {
    id: `ign-${annee}`,
    label: String(annee),
    t: annee + 0.5,
    kind: "ign",
    tiles: ignTiles(`ORTHOIMAGERY.ORTHOPHOTOS${annee}`),
    maxzoom: annee >= 2016 ? 19 : 18,
    resolution: annee >= 2016 ? "20 cm" : annee >= 2006 ? "50 cm" : "50 cm à 1 m",
    attribution: IGN_ATTR,
    quand: `prise de vue IGN ${annee}`,
  };
}

/** Mosaïques annuelles Sentinel-2 sans nuages (EOX), de 2017 à 2025. */
export function eoxAnnees(depuis = 2017, jusqua = 2025): Epoque[] {
  const out: Epoque[] = [];
  for (let y = depuis; y <= jusqua; y++)
    out.push({
      id: `s2-${y}`,
      label: `S2 ${y}`,
      t: y + 0.5,
      kind: "s2",
      tiles: eoxTiles(y),
      maxzoom: 15,
      resolution: "10 m",
      attribution: eoxAttr(y),
      quand: `mosaïque Sentinel-2 ${y} sans nuages`,
    });
  return out;
}

/** Tuile Web Mercator (x, y) qui contient un point. */
export function tileOf(lat: number, lon: number, z: number) {
  const n = 2 ** z;
  const x = Math.floor(((lon + 180) / 360) * n);
  const r = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
  return { x: Math.min(n - 1, Math.max(0, x)), y: Math.min(n - 1, Math.max(0, y)), z };
}

export function tileUrl(template: string, t: { x: number; y: number; z: number }) {
  return template.replace("{z}", String(t.z)).replace("{x}", String(t.x)).replace("{y}", String(t.y));
}

type WaybackConfig = Record<string, { itemTitle?: string }>;

/**
 * Versions Wayback : la dernière de chaque année. Le titre porte la date de publication du fond
 * (« World Imagery (Wayback 2014-02-20) »), pas la date de prise de vue, qui varie d'un lieu à l'autre.
 */
export function waybackParAnnee(cfg: WaybackConfig): { release: number; date: string; annee: number }[] {
  const parAnnee = new Map<number, { release: number; date: string }>();
  for (const [num, v] of Object.entries(cfg)) {
    const m = (v?.itemTitle ?? "").match(/(\d{4})-(\d{2})-(\d{2})/);
    const release = Number(num);
    if (!m || !Number.isFinite(release)) continue;
    const annee = Number(m[1]);
    const prev = parAnnee.get(annee);
    if (!prev || m[0] > prev.date) parAnnee.set(annee, { release, date: m[0] });
  }
  return [...parAnnee.entries()].map(([annee, v]) => ({ annee, ...v })).sort((a, b) => a.annee - b.annee);
}

export function waybackEpoque(w: { release: number; date: string; annee: number }): Epoque {
  return {
    id: `wb-${w.release}`,
    label: `Esri ${w.annee}`,
    t: w.annee + 0.4,
    kind: "wayback",
    tiles: waybackTiles(w.release),
    maxzoom: 19,
    resolution: "30 à 60 cm",
    attribution: `${ESRI_ATTR}, archives Wayback`,
    quand: `fond Esri publié le ${new Date(w.date).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}`,
  };
}

/** Empreinte légère d'une image pour repérer deux versions identiques (Wayback ne change pas partout à chaque version). */
export async function empreinte(b: Blob): Promise<string> {
  const buf = await b.arrayBuffer();
  if (globalThis.crypto?.subtle) {
    const h = await crypto.subtle.digest("SHA-1", buf);
    return [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, "0")).join("");
  }
  return `${buf.byteLength}`;
}

/** Garde la première de chaque suite d'empreintes identiques (une époque par changement d'image). */
export function sansDoublons<T>(items: T[], cle: (x: T) => string | null): T[] {
  const out: T[] = [];
  let prev: string | null = null;
  for (const it of items) {
    const k = cle(it);
    if (k == null) continue;
    if (k !== prev) out.push(it);
    prev = k;
  }
  return out;
}

/** Exécute des tâches avec au plus `n` en parallèle (les serveurs de tuiles limitent les rafales). */
export async function parLots<T, R>(items: T[], n: number, f: (x: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await f(items[k], k);
      }
    }),
  );
  return out;
}

export type Sonde = (url: string, signal?: AbortSignal) => Promise<Blob | null>;

/** Lit une tuile : null si le serveur n'a pas d'image à cet endroit (404, XML d'erreur, image vide). */
export const sondeFetch: Sonde = async (url, signal) => {
  try {
    const r = await fetch(url, { signal });
    if (!r.ok) return null;
    const b = await r.blob();
    if (!b.type.startsWith("image/") || b.size < 600) return null;
    return b;
  } catch (e) {
    if ((e as Error)?.name === "AbortError") throw e;
    return null;
  }
};

/** Années IGN où le site a été photographié (sonde une tuile au zoom 15 par année). */
export async function anneesIgn(lat: number, lon: number, sonde: Sonde = sondeFetch, signal?: AbortSignal): Promise<Epoque[]> {
  const t = tileOf(lat, lon, 15);
  const annees: Epoque[] = [];
  for (let y = IGN_PREMIERE_ANNEE; y <= IGN_DERNIERE_ANNEE; y++) annees.push(ignAnnee(y));
  const candidats = [...IGN_HISTORIQUES, ...annees];
  const ok = await parLots(candidats, 6, async (e) => !!(await sonde(tileUrl(e.tiles, t), signal)));
  return candidats.filter((_, i) => ok[i]);
}

/** Versions Wayback où l'image du site a réellement changé (une tuile au zoom 17 comparée d'une année à l'autre). */
export async function anneesWayback(lat: number, lon: number, sonde: Sonde = sondeFetch, signal?: AbortSignal): Promise<Epoque[]> {
  const r = await fetch(WAYBACK_CONFIG, { signal });
  if (!r.ok) return [];
  const versions = waybackParAnnee((await r.json()) as WaybackConfig);
  const t = tileOf(lat, lon, 17);
  const prints = await parLots(versions, 6, async (v) => {
    const b = await sonde(tileUrl(waybackTiles(v.release), t), signal);
    return b ? empreinte(b) : null;
  });
  return sansDoublons(
    versions.map((v, i) => ({ v, k: prints[i] })),
    (x) => x.k,
  ).map((x) => waybackEpoque(x.v));
}

/** La frise complète, de la plus ancienne à la plus récente. */
export function frise(...listes: Epoque[][]): Epoque[] {
  const vus = new Set<string>();
  return listes
    .flat()
    .filter((e) => (vus.has(e.id) ? false : (vus.add(e.id), true)))
    .sort((a, b) => a.t - b.t);
}

/** Paire « avant / après » par défaut : la plus ancienne image fine (IGN) contre la plus récente. */
export function paireParDefaut(epoques: Epoque[]): [Epoque, Epoque] | null {
  if (epoques.length < 2) return null;
  const fines = epoques.filter((e) => e.kind === "ign" || e.kind === "ign-hist" || e.kind === "wayback");
  const avant = fines[0] ?? epoques[0];
  const apres = epoques.find((e) => e.id === "ign") ?? epoques[epoques.length - 1];
  return avant.id === apres.id ? [epoques[0], epoques[epoques.length - 1]] : [avant, apres];
}
