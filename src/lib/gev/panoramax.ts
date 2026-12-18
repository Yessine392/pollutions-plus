// Photos au sol autour d'un site (Panoramax, le géocommun français des photos de rue : IGN, OSM France,
// collectivités). Repris de God's Eye View : src/layers/streetLevel/providers/panoramax/policy.js
// (`normalizeItem`, `licenseLabel`, `panoramaxTimeMs`, `isEquirectangular`, `creatorOf`, `instanceOf`,
// `panoramaxPictureUrl`) et source.js (`nearestItems` : deux recherches côte à côte, par position puis par
// boîte, réunies et classées par distance).

export const PANORAMAX_API = "https://api.panoramax.xyz/api";
const PANORAMAX_VIEWER = "https://api.panoramax.xyz/";

const LICENSE_LABELS: Record<string, string> = {
  "CC-BY-SA-4.0": "CC BY-SA 4.0",
  "CC-BY-4.0": "CC BY 4.0",
  "CC0-1.0": "CC0",
  "etalab-2.0": "Licence Ouverte 2.0",
};

export function licenseLabel(license: unknown): string | null {
  if (typeof license !== "string" || !license.trim()) return null;
  const id = license.trim();
  if (id === "proprietary" || id === "other") return null;
  return LICENSE_LABELS[id] || id.slice(0, 40);
}

export function panoramaxPictureUrl(id: string) {
  return id ? `${PANORAMAX_VIEWER}#${new URLSearchParams({ pic: id, focus: "pic" })}` : PANORAMAX_VIEWER;
}

/** Date d'une prise de vue (« 2023-12-12T07:54:47+00:00 » ou « 2023-12-12 07:56:37+00 »), en ms, ou null. */
export function panoramaxTimeMs(value: unknown): number | null {
  if (typeof value !== "string" || !value) return null;
  const iso = /\d[T ]\d/.test(value)
    ? value
        .replace(" ", "T")
        .replace(/([+-]\d{2})$/, "$1:00")
        .replace(/\.(\d{3})\d+/, ".$1")
    : value;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) && ms > Date.UTC(1990, 0, 1) ? ms : null;
}

const looksLikeEmail = (name: string) => /[^\s@]@[^\s@]+\.[^\s@]/.test(name);

function publicHttpsUrl(href: unknown): string | null {
  if (typeof href !== "string") return null;
  try {
    const u = new URL(href);
    return u.protocol === "https:" ? u.href : null;
  } catch {
    return null;
  }
}

type StacItem = {
  id?: string | number;
  collection?: string;
  geometry?: { coordinates?: unknown[] };
  properties?: Record<string, unknown>;
  assets?: Record<string, { href?: string }>;
  providers?: { name?: string; roles?: string[] }[];
  links?: { rel?: string; href?: string }[];
};

export type PhotoSol = {
  id: string;
  lon: number;
  lat: number;
  /** Direction de prise de vue, en degrés depuis le nord, ou null */
  cap: number | null;
  pano: boolean;
  date: number | null;
  auteur: string | null;
  instance: string | null;
  licence: string | null;
  urls: { thumb: string | null; sd: string | null; hd: string | null };
  lien: string;
};

function creatorOf(item: StacItem): string | null {
  const props = item.properties || {};
  const names = [
    props["geovisio:producer"],
    ...(Array.isArray(item.providers) ? item.providers.filter((p) => p?.roles?.includes?.("producer")).map((p) => p.name) : []),
  ];
  const credited: string[] = [];
  const seen = new Set<string>();
  for (const value of names) {
    if (typeof value !== "string") continue;
    const name = value.trim().slice(0, 80);
    if (!name || looksLikeEmail(value)) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    credited.push(name);
  }
  return credited.length ? credited.join(", ").slice(0, 120) : null;
}

function instanceOf(item: StacItem): string | null {
  const href = item?.links?.find?.((l) => l?.rel === "via")?.href;
  try {
    const url = new URL(String(href));
    return url.protocol === "https:" ? url.hostname.slice(0, 80) : null;
  } catch {
    return null;
  }
}

export function isEquirectangular(item: StacItem) {
  const props = item?.properties || {};
  const o = props["pers:interior_orientation"] as { field_of_view?: number } | undefined;
  if (Number(o?.field_of_view) >= 360) return true;
  return props["pers:projection"] === "equirectangular";
}

/** Un item STAC dans la forme qu'utilise la vue, ou null sans identifiant ni position. */
export function normalizeItem(item: StacItem): PhotoSol | null {
  if (!item || item.id == null) return null;
  const [lon, lat] = Array.isArray(item.geometry?.coordinates)
    ? item.geometry!.coordinates!.map((v) => (typeof v === "number" ? v : NaN))
    : [NaN, NaN];
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  const props = item.properties || {};
  const assets = item.assets || {};
  const az = props["view:azimuth"] === "" || props["view:azimuth"] == null ? NaN : Number(props["view:azimuth"]);
  const id = String(item.id);
  return {
    id,
    lon,
    lat,
    cap: Number.isFinite(az) ? ((az % 360) + 360) % 360 : null,
    pano: isEquirectangular(item),
    date: panoramaxTimeMs(props.datetime),
    auteur: creatorOf(item),
    instance: instanceOf(item),
    licence: licenseLabel(props.license),
    urls: { thumb: publicHttpsUrl(assets.thumb?.href), sd: publicHttpsUrl(assets.sd?.href), hd: publicHttpsUrl(assets.hd?.href) },
    lien: panoramaxPictureUrl(id),
  };
}

export function distanceM(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const R = 6371008.8;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

/** Cap (degrés depuis le nord) pour regarder de `a` vers `b`. */
export function capVers(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const f1 = (a.lat * Math.PI) / 180;
  const f2 = (b.lat * Math.PI) / 180;
  const dl = ((b.lon - a.lon) * Math.PI) / 180;
  const y = Math.sin(dl) * Math.cos(f2);
  const x = Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/** Écart d'angle entre deux caps, de 0 à 180. */
export const ecartCap = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

/**
 * Classe les photos : les plus proches d'abord, et à distance égale celles qui regardent le site.
 * Une photo à 360° regarde toujours le site.
 */
export function classerPhotos(photos: PhotoSol[], site: { lat: number; lon: number }): (PhotoSol & { d: number; versSite: boolean })[] {
  return photos
    .map((p) => {
      const d = distanceM(p, site);
      const versSite = p.pano || (p.cap != null && ecartCap(p.cap, capVers(p, site)) <= 60);
      return { ...p, d, versSite };
    })
    .sort((a, b) => a.d * (a.versSite ? 1 : 1.8) - b.d * (b.versSite ? 1 : 1.8));
}

/** Les photos à moins de `rayon` mètres : recherche par position (celles qui regardent le point) et par boîte. */
export async function photosAutour(lat: number, lon: number, rayon = 400, signal?: AbortSignal): Promise<PhotoSol[]> {
  const metres = Math.min(1000, Math.max(1, Math.round(rayon)));
  const dLat = metres / 111_320;
  const dLon = metres / (111_320 * Math.max(0.01, Math.cos((lat * Math.PI) / 180)));
  const box = [lon - dLon, lat - dLat, lon + dLon, lat + dLat].map((v) => v.toFixed(7));
  const run = async (params: Record<string, string>) => {
    const r = await fetch(`${PANORAMAX_API}/search?${new URLSearchParams(params)}`, { signal });
    if (!r.ok) throw new Error(`Panoramax ${r.status}`);
    const j = (await r.json()) as { features?: StacItem[] };
    return j.features ?? [];
  };
  const settled = await Promise.allSettled([
    run({ place_position: `${lon.toFixed(7)},${lat.toFixed(7)}`, place_distance: `0-${metres}`, place_fov_tolerance: "60", limit: "40" }),
    run({ bbox: box.join(","), limit: "100" }),
  ]);
  if (signal?.aborted) throw signal.reason;
  const found = settled.filter((s) => s.status === "fulfilled").flatMap((s) => (s as PromiseFulfilledResult<StacItem[]>).value);
  if (!found.length && settled.every((s) => s.status === "rejected")) throw (settled[0] as PromiseRejectedResult).reason;
  const byId = new Map<string, PhotoSol>();
  for (const it of found) {
    const p = normalizeItem(it);
    if (p && !byId.has(p.id)) byId.set(p.id, p);
  }
  return [...byId.values()];
}

/** Ne garde qu'une photo par tranche de `pas` mètres le long d'une même rue (les séquences prennent une photo tous les 3 m). */
export function espacer<T extends { lat: number; lon: number }>(photos: T[], pas = 25, max = 24): T[] {
  const out: T[] = [];
  for (const p of photos) {
    if (out.length >= max) break;
    if (out.every((q) => distanceM(p, q) >= pas)) out.push(p);
  }
  return out;
}
