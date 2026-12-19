// Vue satellite d'un site : bâtiments cliquables (BD TOPO de l'IGN), photos des alentours (Wikimedia
// Commons) et webcams proches (Windy, par /api/webcams). Les photos de rue sont dans gev/panoramax.ts,
// l'imagerie datée dans imagerie.ts et gev/hls.ts.

export type SiteKind = "industrie" | "seveso" | "plastique" | "sol" | "sis" | "datacenter" | "lieu";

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
  seveso: "Établissement Seveso (risque d'accident majeur)",
  plastique: "Site du plastique (installation classée)",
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
  const kind: SiteKind = sk === "industrie" || sk === "seveso" || sk === "plastique" || sk === "sol" || sk === "sis" || sk === "datacenter" ? sk : "lieu";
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

export type Bbox = [number, number, number, number];

/** Bâtiments d'une boîte [ouest, sud, est, nord] (WFS 2.0 en EPSG:4326 : latitude d'abord). */
export function batimentsUrl(bbox: Bbox, max = 2500) {
  const [w, s, e, n] = bbox;
  const q = new URLSearchParams({
    SERVICE: "WFS",
    VERSION: "2.0.0",
    REQUEST: "GetFeature",
    TYPENAMES: "BDTOPO_V3:batiment",
    OUTPUTFORMAT: "application/json",
    COUNT: String(max),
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

export const estIndustriel = (b: Pick<Batiment, "usage" | "usage2" | "nature">) => /industri|commerc|agricole/i.test(`${b.usage} ${b.usage2} ${b.nature}`);

/**
 * Registre des bâtiments déjà chargés : un identifiant numérique stable par bâtiment (cleabs), pour
 * l'état « sélectionné » de MapLibre, et une seule copie quand deux boîtes se recouvrent.
 */
export class Batiments {
  private ids = new Map<string, number>();
  private features: GeoJSON.Feature[] = [];
  /** Boîtes déjà demandées, pour ne pas recharger une zone vue */
  private boites: Bbox[] = [];
  private max: number;
  constructor(max = 12000) {
    this.max = max;
  }

  dejaCharge(b: Bbox) {
    return this.boites.some((x) => x[0] <= b[0] && x[1] <= b[1] && x[2] >= b[2] && x[3] >= b[3]);
  }

  ajouter(fc: GeoJSON.FeatureCollection, bbox?: Bbox): number {
    if (bbox) this.boites.push(bbox);
    let n = 0;
    for (const f of fc.features ?? []) {
      const p = (f.properties ?? {}) as Record<string, unknown>;
      const cle = String(p.cleabs ?? `${JSON.stringify(f.geometry).slice(0, 80)}`);
      if (this.ids.has(cle) || !f.geometry) continue;
      const id = this.ids.size + 1;
      this.ids.set(cle, id);
      const b = lireBatiment(p, cle);
      this.features.push({ type: "Feature", id, geometry: f.geometry, properties: { ...b, hauteur: b.hauteur ?? 0, indus: estIndustriel(b) ? 1 : 0 } });
      n++;
    }
    if (this.features.length > this.max) this.features = this.features.slice(-this.max);
    return n;
  }

  get collection(): GeoJSON.FeatureCollection {
    return { type: "FeatureCollection", features: this.features };
  }
}

export async function batimentsDans(bbox: Bbox, signal?: AbortSignal): Promise<GeoJSON.FeatureCollection> {
  const r = await fetch(batimentsUrl(bbox), { signal });
  if (!r.ok) throw new Error(`BD TOPO ${r.status}`);
  return (await r.json()) as GeoJSON.FeatureCollection;
}

function anneaux(g: GeoJSON.Geometry | null | undefined): number[][][] {
  if (!g) return [];
  if (g.type === "Polygon") return [g.coordinates[0] as number[][]];
  if (g.type === "MultiPolygon") return g.coordinates.map((p) => p[0] as number[][]);
  return [];
}

/** Distance approximative en mètres d'un point au contour d'un polygone (0 dedans). */
export function distanceAuPolygone(g: GeoJSON.Geometry | null | undefined, lat: number, lon: number): number {
  const k = Math.cos((lat * Math.PI) / 180);
  let best = Infinity;
  for (const ring of anneaux(g)) {
    if (dansAnneau(ring, lon, lat)) return 0;
    for (let i = 0; i < ring.length - 1; i++) {
      const [x1, y1] = ring[i];
      const [x2, y2] = ring[i + 1];
      const ax = (lon - x1) * k, ay = lat - y1, bx = (x2 - x1) * k, by = y2 - y1;
      const t = Math.max(0, Math.min(1, (ax * bx + ay * by) / (bx * bx + by * by || 1)));
      const d = Math.hypot(ax - t * bx, ay - t * by);
      if (d < best) best = d;
    }
  }
  return best * 111_320;
}

/**
 * Le bâtiment du site : celui qui contient le point, ou un bâtiment industriel, agricole ou commercial
 * à moins de 50 m. Jamais une maison voisine : le point déclaré est souvent une adresse postale.
 */
export function batimentDuSite(fc: GeoJSON.FeatureCollection, lat: number, lon: number): GeoJSON.Feature | null {
  let best: GeoJSON.Feature | null = null;
  let bestD = 50;
  for (const f of fc.features) {
    const d = distanceAuPolygone(f.geometry, lat, lon);
    if (d === 0) return f;
    const p = (f.properties ?? {}) as Record<string, unknown>;
    const indus = p.indus === 1 || estIndustriel({ usage: str(p.usage_1 ?? p.usage), usage2: str(p.usage_2 ?? p.usage2), nature: str(p.nature) });
    if (indus && d < bestD) {
      bestD = d;
      best = f;
    }
  }
  return best;
}

// ── Emprises des usines et zones d'activité (BD TOPO, IGN) ────────────────

export type Zone = { id: string; nature: string; detail: string | null; nom: string | null; ha: number; d: number; bbox: Bbox };

/** Usines, zones industrielles, dépôts, carrières, déchèteries… d'une boîte (filtre CQL sur la catégorie). */
export function zonesUrl(bbox: Bbox) {
  const [w, s, e, n] = bbox;
  const q = new URLSearchParams({
    SERVICE: "WFS",
    VERSION: "2.0.0",
    REQUEST: "GetFeature",
    TYPENAMES: "BDTOPO_V3:zone_d_activite_ou_d_interet",
    OUTPUTFORMAT: "application/json",
    COUNT: "400",
    CQL_FILTER: `categorie='Industriel et commercial' AND BBOX(geometrie,${w.toFixed(5)},${s.toFixed(5)},${e.toFixed(5)},${n.toFixed(5)},'EPSG:4326')`,
  });
  return `${WFS}?${q}`;
}

function aire(g: GeoJSON.Geometry | null | undefined, lat: number) {
  const k = Math.cos((lat * Math.PI) / 180) * 111_320 * 111_320;
  let a = 0;
  for (const ring of anneaux(g)) {
    let s = 0;
    for (let i = 0; i < ring.length - 1; i++) s += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
    a += Math.abs(s) / 2;
  }
  return (a * k) / 10_000;
}

function bboxDe(g: GeoJSON.Geometry | null | undefined): Bbox {
  const b: Bbox = [Infinity, Infinity, -Infinity, -Infinity];
  for (const ring of anneaux(g))
    for (const [x, y] of ring) {
      b[0] = Math.min(b[0], x);
      b[1] = Math.min(b[1], y);
      b[2] = Math.max(b[2], x);
      b[3] = Math.max(b[3], y);
    }
  return b;
}

/** GeoJSON des zones, chacune avec sa surface, sa distance au site et sa boîte. */
export function lireZones(fc: GeoJSON.FeatureCollection, lat: number, lon: number): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: (fc.features ?? [])
      .filter((f) => f.geometry && /Polygon/.test(f.geometry.type))
      .map((f, i) => {
        const p = (f.properties ?? {}) as Record<string, unknown>;
        const z: Zone = {
          id: String(p.cleabs ?? i),
          nature: str(p.nature) ?? "Zone d'activité",
          detail: str(p.nature_detaillee),
          nom: str(p.nom_commercial) ?? str(p.toponyme),
          ha: Math.round(aire(f.geometry, lat) * 10) / 10,
          d: Math.round(distanceAuPolygone(f.geometry, lat, lon)),
          bbox: bboxDe(f.geometry),
        };
        return { type: "Feature", id: i + 1, geometry: f.geometry, properties: { ...z, bbox: JSON.stringify(z.bbox) } } as GeoJSON.Feature;
      }),
  };
}

export function zoneProps(f: GeoJSON.Feature): Zone {
  const p = f.properties as Record<string, unknown>;
  return {
    id: String(p.id),
    nature: String(p.nature),
    detail: str(p.detail),
    nom: str(p.nom),
    ha: Number(p.ha),
    d: Number(p.d),
    bbox: typeof p.bbox === "string" ? (JSON.parse(p.bbox) as Bbox) : (p.bbox as Bbox),
  };
}

const MOTS_VIDES = new Set(["port", "zone", "parc", "france", "sa", "sas", "sasu", "sarl", "snc", "site", "usine", "societe", "société", "groupe", "de", "des", "du", "la", "le", "les", "et", "d", "l", "production", "industrie", "industries", "industriel"]);
const mots = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((m) => m.length > 2 && !MOTS_VIDES.has(m));

/**
 * L'emprise du site : l'usine qui contient le point, sinon une zone à moins de 6 km dont le nom reprend
 * celui de l'exploitant (« ArcelorMittal », « Total »…). Null si rien ne permet de trancher.
 */
/**
 * Le nom d'une zone reprend-il celui de l'exploitant ? Mots collés ou non (« Arcelor Mittal » et
 * « Arcelormittal »), sans les mots vides ni le nom de la commune (« Dunkerque » est partout).
 */
export function memeExploitant(zone: string, exploitant: string, commune?: string | null): boolean {
  const horsCommune = new Set(commune ? mots(commune) : []);
  const a = mots(zone).filter((m) => !horsCommune.has(m));
  const b = mots(exploitant).filter((m) => !horsCommune.has(m));
  if (!a.length || !b.length) return false;
  const ja = a.join("");
  const jb = b.join("");
  return b.some((m) => m.length >= 4 && ja.includes(m)) || a.some((m) => m.length >= 4 && jb.includes(m));
}

export function zoneDuSite(zones: Zone[], nom: string, commune?: string | null): Zone | null {
  const dedans = zones.filter((z) => z.d === 0).sort((a, b) => a.ha - b.ha);
  // une usine qui contient le point passe avant la grande zone industrielle qui l'entoure
  const usine = dedans.find((z) => /usine|industriel|dépôt|carri/i.test(`${z.nature} ${z.detail}`) && z.nature !== "Zone industrielle");
  if (usine) return usine;
  {
    const parNom = zones
      .filter((z) => z.nom && z.d < 6000 && memeExploitant(z.nom, nom, commune))
      .sort((a, b) => b.ha - a.ha);
    const z = parNom[0];
    if (z) {
      // l'IGN ne nomme parfois qu'un petit objet (« Arcelor Mittal », 0 ha) dans la zone portuaire ou
      // industrielle qui porte l'usine : on prend alors la plus petite zone qui le contient
      if (z.ha >= 5) return z;
      const cx = (z.bbox[0] + z.bbox[2]) / 2;
      const cy = (z.bbox[1] + z.bbox[3]) / 2;
      const autour = zones
        .filter((y) => y.id !== z.id && y.ha > z.ha && y.bbox[0] <= cx && y.bbox[2] >= cx && y.bbox[1] <= cy && y.bbox[3] >= cy)
        .sort((a, b) => a.ha - b.ha)[0];
      return autour ? { ...autour, nom: `${z.nom} · ${autour.nom ?? autour.nature}` } : z;
    }
  }
  return dedans[0] ?? null;
}

export async function zonesAutour(lat: number, lon: number, signal?: AbortSignal): Promise<GeoJSON.FeatureCollection> {
  const r = await fetch(zonesUrl(boite(lat, lon, 6000)), { signal });
  if (!r.ok) throw new Error(`BD TOPO ${r.status}`);
  return lireZones((await r.json()) as GeoJSON.FeatureCollection, lat, lon);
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
