import type { Page } from "@playwright/test";
import { deflateSync } from "node:zlib";
import { mockExternal } from "./fixtures.mjs";

// Services de la vue satellite simulés : tuiles IGN (années 1950-1965, 2008, 2018 couvertes), Wayback,
// Sentinel-2, CMR, BD TOPO, Panoramax, Commons.
/** PNG 256×256 d'une seule couleur, avec une bande plus claire : de quoi distinguer deux dates à l'œil. */
export function tuile([r, g, b]: [number, number, number]) {
  const w = 256;
  const raw = Buffer.alloc((w * 3 + 1) * w);
  for (let y = 0; y < w; y++) {
    raw[y * (w * 3 + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const o = y * (w * 3 + 1) + 1 + x * 3;
      const k = (x + y) % 64 < 8 ? 1.4 : 1;
      raw[o] = Math.min(255, r * k);
      raw[o + 1] = Math.min(255, g * k);
      raw[o + 2] = Math.min(255, b * k);
    }
  }
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const x of buf) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(w, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

const RECENT = tuile([70, 96, 84]);
const ANCIEN = tuile([150, 140, 120]);
export const LAT = 43.4125;
export const LON = -0.6261;
const carre = (x: number, y: number, d: number) => [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]];

/** Ouvre la page : services de la carte simulés, puis ceux de la vue satellite (les routes récentes passent avant). */
export async function openSite(page: Page, path: string) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  if (process.env.SITE_DEBUG) page.on("console", (m) => console.log("console:", m.type(), m.text().slice(0, 300)));
  await mockExternal(page);
  await mockSite(page);
  await page.addInitScript(() => localStorage.setItem("pp-intro-vu", "1"));
  await page.goto(path);
  return errors;
}

export async function mockSite(page: Page) {
  // années IGN couvertes : 1950-1965, 2008, 2018 ; les autres répondent 404 comme la Géoplateforme
  await page.route(/data\.geopf\.fr\/wmts/, (r) => {
    const layer = new URL(r.request().url()).searchParams.get("LAYER") ?? "";
    if (layer === "ORTHOIMAGERY.ORTHOPHOTOS") return r.fulfill({ body: RECENT, contentType: "image/png" });
    if (/1950-1965|2008|2018/.test(layer)) return r.fulfill({ body: ANCIEN, contentType: "image/png" });
    return r.fulfill({ status: 404, body: "<ExceptionReport/>", contentType: "text/xml" });
  });
  await page.route(/config\.maptiles\.arcgis\.com/, (r) => r.fulfill({ json: { "10": { itemTitle: "World Imagery (Wayback 2015-02-20)" }, "20": { itemTitle: "World Imagery (Wayback 2020-02-20)" } } }));
  await page.route(/arcgis(online)?\.com\/.*tile/, (r) => r.fulfill({ body: RECENT, contentType: "image/png" }));
  await page.route(/tiles\.maps\.eox\.at|gibs\.earthdata\.nasa\.gov/, (r) => r.fulfill({ body: RECENT, contentType: "image/png" }));
  await page.route(/cmr\.earthdata\.nasa\.gov/, (r) =>
    r.fulfill({
      json: { items: [{ umm: { TemporalExtent: { RangeDateTime: { BeginningDateTime: "2026-12-15T10:50:00Z" } }, AdditionalAttributes: [{ Name: "CLOUD_COVERAGE", Values: ["5"] }] } }] },
    }),
  );
  await page.route(/data\.geopf\.fr\/wfs/, (r) =>
    /zone_d_activite/.test(r.request().url())
      ? r.fulfill({
          json: {
            type: "FeatureCollection",
            features: [
              { type: "Feature", properties: { cleabs: "Z1", categorie: "Industriel et commercial", nature: "Usine", toponyme: "Usine de Lacq" }, geometry: { type: "Polygon", coordinates: carre(LON - 0.0008, LAT - 0.0006, 0.0016) } },
              { type: "Feature", properties: { cleabs: "Z2", categorie: "Industriel et commercial", nature: "Zone industrielle", toponyme: "Zone industrielle voisine" }, geometry: { type: "Polygon", coordinates: carre(LON + 0.004, LAT, 0.003) } },
            ],
          },
        })
      : r.fulfill({
      json: {
        type: "FeatureCollection",
        features: [
          { type: "Feature", properties: { cleabs: "B1", usage_1: "Industriel", nature: "Industriel, agricole ou commercial", hauteur: 22, date_d_apparition: "1961-01-01" }, geometry: { type: "Polygon", coordinates: carre(LON - 0.0004, LAT - 0.0003, 0.0008) } },
          { type: "Feature", properties: { cleabs: "B2", usage_1: "Résidentiel", hauteur: 7 }, geometry: { type: "Polygon", coordinates: carre(LON + 0.0012, LAT + 0.0008, 0.0002) } },
        ],
      },
    }),
  );
  await page.route(/api\.panoramax\.xyz\/api\/search/, (r) =>
    r.fulfill({
      json: {
        features: [
          {
            id: "p1",
            geometry: { coordinates: [LON, LAT - 0.0012] },
            properties: { datetime: "2025-01-08T16:38:37+00:00", "view:azimuth": 0, license: "etalab-2.0" },
            providers: [{ name: "IGN", roles: ["producer"] }],
            assets: { thumb: { href: "https://panoramax.test/p1-thumb.jpg" }, sd: { href: "https://panoramax.test/p1-sd.jpg" } },
          },
        ],
      },
    }),
  );
  await page.route(/panoramax\.test/, (r) => r.fulfill({ body: ANCIEN, contentType: "image/png" }));
  await page.route(/commons\.wikimedia\.org/, (r) => r.fulfill({ json: { query: { pages: {} } } }));
}

