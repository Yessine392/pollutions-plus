import type { Map as MLMap, RasterDEMTileSource } from "maplibre-gl";

// Altitudes pour l'ombrage de près et le relief en 3D.
// Mapterhorn assemble le LiDAR HD de l'IGN (un point d'altitude tous les mètres environ de près) ; si le
// service ne répond pas, on revient aux tuiles Terrarium d'AWS (SRTM, 30 m), même encodage.
const LIDAR = "https://tiles.mapterhorn.com/{z}/{x}/{y}.webp";
const SECOURS = "https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png";
const ATTR_SECOURS =
  'Relief : <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noreferrer">Terrain Tiles</a> (Copernicus EU-DEM, NOAA ETOPO1, USGS SRTM)';
const ATTR = 'Relief : <a href="https://mapterhorn.com/attribution/" target="_blank" rel="noreferrer">Mapterhorn</a>, dont LiDAR HD et RGE ALTI © IGN (Licence Ouverte 2.0)';

let etat: "inconnu" | "lidar" | "secours" = "inconnu";
const poses = new WeakMap<MLMap, Set<string>>();

/** Adresse des tuiles d'altitude en service (512 px chez Mapterhorn, 256 px au secours), encodage Terrarium. */
export const tuileDem = (z: number, x: number, y: number) =>
  (etat === "secours" ? SECOURS : LIDAR).replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(y));

/** Ajoute une source d'altitude ; la première sonde le service et bascule toutes les sources s'il est absent. */
export function ajouterDem(map: MLMap, id: string) {
  const ids = poses.get(map) ?? new Set<string>();
  poses.set(map, ids.add(id));
  map.addSource(id, { type: "raster-dem", tiles: [etat === "secours" ? SECOURS : LIDAR], tileSize: 512, maxzoom: 14, encoding: "terrarium", attribution: etat === "secours" ? ATTR_SECOURS : ATTR });
  if (etat !== "inconnu") return;
  etat = "lidar";
  fetch(LIDAR.replace("{z}", "6").replace("{x}", "33").replace("{y}", "22"))
    .then((r) => {
      if (!r.ok) throw new Error(String(r.status));
    })
    .catch(() => {
      etat = "secours";
      for (const s of ids) {
        const src = map.getSource(s) as RasterDEMTileSource | undefined;
        if (!src) continue;
        src.attribution = ATTR_SECOURS; // avant setTiles, qui prévient la mention des sources
        src.setTiles([SECOURS]);
      }
    });
}
