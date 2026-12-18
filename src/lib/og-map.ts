// Silhouette de la France métropolitaine en SVG (contours des départements), pour les images de partage.
import { readFile } from "node:fs/promises";
import { join } from "node:path";

type Geo = { features: { properties: { code: string; nom: string }; geometry: { type: string; coordinates: number[][][] | number[][][][] } }[] };

const BBOX = { lon0: -5.3, lon1: 9.7, lat0: 41.3, lat1: 51.15 };
const K = Math.cos((46.5 * Math.PI) / 180); // correction de latitude : la France n'est pas écrasée

let memo: Promise<{ code: string; d: string }[]> | null = null;

/** Projection simple dans un carré de `size` pixels. */
export function project(lon: number, lat: number, size: number): [number, number] {
  const w = (BBOX.lon1 - BBOX.lon0) * K;
  const h = BBOX.lat1 - BBOX.lat0;
  const s = size / Math.max(w, h);
  const ox = (size - w * s) / 2;
  const oy = (size - h * s) / 2;
  return [ox + (lon - BBOX.lon0) * K * s, oy + (BBOX.lat1 - lat) * s];
}

/** Un chemin SVG par département, dans un carré de 1000 px (à réduire avec viewBox). */
export function departementsPaths(): Promise<{ code: string; d: string }[]> {
  memo ??= readFile(join(process.cwd(), "public", "data", "geo", "departements.geojson"), "utf8")
    .then((t) => {
      const g = JSON.parse(t) as Geo;
      return g.features.map((f) => {
        const polys = (f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates) as number[][][][];
        let d = "";
        for (const poly of polys)
          for (const ring of poly) {
            // un point sur trois suffit à cette taille
            const pts = ring.filter((_, i) => i % 3 === 0 || i === ring.length - 1).map(([lon, lat]) => project(lon, lat, 1000));
            d += `M${pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join("L")}Z`;
          }
        return { code: f.properties.code, d };
      });
    })
    .catch(() => []);
  return memo;
}
