// Vue satellite d'un site : bâtiments cliquables (BD TOPO de l'IGN), photos des alentours (Wikimedia
// Commons) et webcams proches (Windy, par /api/webcams). Les photos de rue sont dans gev/panoramax.ts,
// l'imagerie datée dans imagerie.ts et gev/hls.ts.

export type SiteKind = "industrie" | "sol" | "sis" | "datacenter" | "lieu";

export type Site = {
  nom: string;
  lat: number;
  lon: number;
  kind: SiteKind;
  /** Commune, activité, polluants : lignes affichées sous le nom */
  details?: string[];
};

export const KIND_LABEL: Record<SiteKind, string> = {
  industrie: "Site industriel déclarant des rejets",
  sol: "Site ou sol pollué",
  sis: "Secteur d'information sur les sols",
  datacenter: "Centre de données",
  lieu: "Lieu choisi sur la carte",
};

/** ?site=lat,lon&sn=nom&sk=industrie : lien partageable vers la vue satellite. */
export function siteToQuery(s: Site, q: URLSearchParams) {
  q.set("site", `${s.lat.toFixed(5)},${s.lon.toFixed(5)}`);
  q.set("sn", s.nom);
  if (s.kind !== "lieu") q.set("sk", s.kind);
}

export function siteFromQuery(q: URLSearchParams): Site | null {
  const m = (q.get("site") ?? "").match(/^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/);
  if (!m) return null;
  const lat = Number(m[1]);
  const lon = Number(m[2]);
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  const sk = q.get("sk");
  const kind: SiteKind = sk === "industrie" || sk === "sol" || sk === "sis" || sk === "datacenter" ? sk : "lieu";
  return { nom: (q.get("sn") ?? "").slice(0, 160) || "Site sur la carte", lat, lon, kind };
}

/** Boîte [ouest, sud, est, nord] de `metres` autour d'un point. */
export function boite(lat: number, lon: number, metres: number): [number, number, number, number] {
  const dLat = metres / 111_320;
  const dLon = metres / (111_320 * Math.max(0.01, Math.cos((lat * Math.PI) / 180)));
  return [lon - dLon, lat - dLat, lon + dLon, lat + dLat];
}

// ── Bâtiments (BD TOPO, IGN) ──────────────────────────────────────────────

export type Batiment = {
  id: string;
  nature: string | null;
  usage: string | null;
  usage2: string | null;
  hauteur: number | null;
  etages: number | null;
  apparition: string | null;
  etat: string | null;
  leger: boolean;
};

const WFS = "https://data.geopf.fr/wfs/ows";

export function batimentsUrl(lat: number, lon: number, metres = 350, max = 600) {
  const [w, s, e, n] = boite(lat, lon, metres);
  const q = new URLSearchParams({
    SERVICE: "WFS",
    VERSION: "2.0.0",
    REQUEST: "GetFeature",
    TYPENAMES: "BDTOPO_V3:batiment",
    OUTPUTFORMAT: "application/json",
    COUNT: String(max),
    // WFS 2.0 en EPSG:4326 : latitude d'abord
    BBOX: `${s.toFixed(6)},${w.toFixed(6)},${n.toFixed(6)},${e.toFixed(6)},urn:ogc:def:crs:EPSG::4326`,
  });
  return `${WFS}?${q}`;
}

const num = (v: unknown) => (v == null || v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : null);
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

export function lireBatiment(p: Record<string, unknown>, id: string): Batiment {
  return {
    id,
    nature: str(p.nature),
    usage: str(p.usage_1),
    usage2: str(p.usage_2),
    hauteur: num(p.hauteur),
    etages: num(p.nombre_d_etages),
    apparition: str(p.date_d_apparition)?.slice(0, 10) ?? null,
    etat: str(p.etat_de_l_objet),
    leger: p.construction_legere === true,
  };
}

/** GeoJSON des bâtiments autour du site, avec un identifiant numérique pour l'état « sélectionné ». */
export async function batimentsAutour(lat: number, lon: number, signal?: AbortSignal): Promise<GeoJSON.FeatureCollection> {
  const r = await fetch(batimentsUrl(lat, lon), { signal });
  if (!r.ok) throw new Error(`BD TOPO ${r.status}`);
  const j = (await r.json()) as GeoJSON.FeatureCollection;
  return {
    type: "FeatureCollection",
    features: (j.features ?? []).map((f, i) => {
      const p = (f.properties ?? {}) as Record<string, unknown>;
      const b = lireBatiment(p, String(p.cleabs ?? i));
      return {
        type: "Feature",
        id: i + 1,
        geometry: f.geometry,
        properties: { ...b, hauteur: b.hauteur ?? 0, indus: /industri|commerc|agricole/i.test(`${b.usage} ${b.nature}`) ? 1 : 0 },
      };
    }),
  };
}

/** Le bâtiment qui contient le point, sinon le plus proche (par son premier anneau). */
export function batimentDuSite(fc: GeoJSON.FeatureCollection, lat: number, lon: number): GeoJSON.Feature | null {
  let best: GeoJSON.Feature | null = null;
  let bestD = Infinity;
  for (const f of fc.features) {
    const polys =
      f.geometry?.type === "Polygon" ? [f.geometry.coordinates] : f.geometry?.type === "MultiPolygon" ? f.geometry.coordinates : [];
    for (const poly of polys) {
      const ring = poly[0] as number[][];
      if (!ring?.length) continue;
      if (dansAnneau(ring, lon, lat)) return f;
      for (const [x, y] of ring) {
        const d = (x - lon) ** 2 * Math.cos((lat * Math.PI) / 180) ** 2 + (y - lat) ** 2;
        if (d < bestD) {
          bestD = d;
          best = f;
        }
      }
    }
  }
  // au-delà de ~80 m, ce n'est plus « le » bâtiment du site
  return bestD < (80 / 111_320) ** 2 ? best : null;
}

export function dansAnneau(ring: number[][], x: number, y: number) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function decrireBatiment(b: Batiment): string[] {
  const out: string[] = [];
  const usage = [b.usage, b.usage2].filter((x) => x && x !== "Indifférencié").join(", ");
  if (usage) out.push(`Usage : ${usage.toLowerCase()}`);
  if (b.nature && b.nature !== "Indifférenciée") out.push(`Type : ${b.nature.toLowerCase()}`);
  if (b.hauteur) out.push(`Hauteur : ${Math.round(b.hauteur)} m${b.etages ? ` · ${b.etages} étage${b.etages > 1 ? "s" : ""}` : ""}`);
  if (b.apparition) out.push(`Apparu sur les relevés IGN en ${b.apparition.slice(0, 4)}`);
  if (b.leger) out.push("Construction légère (hangar, auvent…)");
  if (b.etat && b.etat !== "En service") out.push(`État : ${b.etat.toLowerCase()}`);
  return out;
}

// ── Photos des alentours (Wikimedia Commons) ──────────────────────────────

export type PhotoCommons = {
  id: string;
  titre: string;
  lat: number;
  lon: number;
  miniature: string;
  grande: string;
  lien: string;
  auteur: string | null;
  licence: string | null;
  date: string | null;
};

const stripHtml = (s: unknown) =>
  typeof s === "string"
    ? s
        .replace(/<[^>]*>/g, "")
        .replace(/&amp;/g, "&")
        .replace(/&quot;/g, '"')
        .replace(/&#0?39;/g, "'")
        .replace(/\s+/g, " ")
        .trim() || null
    : null;

export function commonsUrl(lat: number, lon: number, rayon = 1500) {
  const q = new URLSearchParams({
    action: "query",
    generator: "geosearch",
    ggscoord: `${lat.toFixed(5)}|${lon.toFixed(5)}`,
    ggsradius: String(Math.min(10000, rayon)),
    ggsnamespace: "6",
    ggslimit: "30",
    prop: "imageinfo|coordinates",
    iiprop: "url|extmetadata",
    iiurlwidth: "480",
    format: "json",
    origin: "*",
  });
  return `https://commons.wikimedia.org/w/api.php?${q}`;
}

type CommonsPage = {
  pageid: number;
  title: string;
  coordinates?: { lat: number; lon: number }[];
  imageinfo?: { thumburl?: string; url?: string; descriptionurl?: string; extmetadata?: Record<string, { value?: string }> }[];
};

export function lireCommons(json: { query?: { pages?: Record<string, CommonsPage> } }): PhotoCommons[] {
  const out: PhotoCommons[] = [];
  for (const p of Object.values(json?.query?.pages ?? {})) {
    const ii = p.imageinfo?.[0];
    const c = p.coordinates?.[0];
    if (!ii?.thumburl || !ii.url || !c) continue;
    if (!/\.(jpe?g|png|webp)$/i.test(ii.url)) continue;
    const m = ii.extmetadata ?? {};
    out.push({
      id: String(p.pageid),
      titre: p.title.replace(/^File:/, "").replace(/\.[a-z]+$/i, "").replace(/_/g, " "),
      lat: c.lat,
      lon: c.lon,
      miniature: ii.thumburl,
      grande: ii.thumburl.replace(/\/\d+px-/, "/1280px-"),
      lien: ii.descriptionurl ?? ii.url,
      auteur: stripHtml(m.Artist?.value)?.slice(0, 80) ?? null,
      licence: stripHtml(m.LicenseShortName?.value),
      date: stripHtml(m.DateTimeOriginal?.value)?.slice(0, 10) ?? null,
    });
  }
  return out;
}

export async function photosCommons(lat: number, lon: number, signal?: AbortSignal): Promise<PhotoCommons[]> {
  const r = await fetch(commonsUrl(lat, lon), { signal });
  if (!r.ok) return [];
  return lireCommons(await r.json());
}

// ── Webcams (Windy, via /api/webcams) ─────────────────────────────────────

export type Webcam = {
  id: string;
  titre: string;
  lat: number;
  lon: number;
  ville: string | null;
  image: string | null;
  miniature: string | null;
  maj: string | null;
  lien: string;
  timelapse: string | null;
};

export type WebcamsReponse = { cle: boolean; webcams: Webcam[]; erreur?: string };

type WindyCam = {
  webcamId?: number | string;
  title?: string;
  lastUpdatedOn?: string;
  status?: string;
  location?: { latitude?: number; longitude?: number; city?: string };
  images?: { current?: { preview?: string; thumbnail?: string } };
  urls?: { detail?: string };
  player?: { day?: string; month?: string };
};

/** Réponse de l'API Windy Webcams v3 → forme de la vue (les adresses d'images expirent au bout de 10 minutes). */
export function lireWindy(json: { webcams?: WindyCam[] }): Webcam[] {
  const out: Webcam[] = [];
  for (const w of json?.webcams ?? []) {
    const lat = Number(w.location?.latitude);
    const lon = Number(w.location?.longitude);
    if (w.webcamId == null || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    if (w.status && w.status !== "active") continue;
    const id = String(w.webcamId);
    out.push({
      id,
      titre: (w.title ?? "Webcam").slice(0, 120),
      lat,
      lon,
      ville: w.location?.city ?? null,
      image: w.images?.current?.preview ?? null,
      miniature: w.images?.current?.thumbnail ?? null,
      maj: w.lastUpdatedOn ?? null,
      lien: w.urls?.detail ?? `https://www.windy.com/webcams/${id}`,
      timelapse: w.player?.day ?? null,
    });
  }
  return out;
}

/** Carte des webcams de Windy centrée sur le site (sans clé : le lien suffit). */
export const windyCarteUrl = (lat: number, lon: number) => `https://www.windy.com/-Webcams/webcams?${lat.toFixed(3)},${lon.toFixed(3)},12`;
