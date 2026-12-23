import type { ExpressionSpecification, Map as MLMap } from "maplibre-gl";
import { ajouterDem } from "./dem.ts";
import type { Profil } from "./fonds.ts";

// Socle en relief. Deux images calculées par scripts/build_socle.py encadrent les données :
//   « socle »   dessous : fonds marins, filets d'eau le long des côtes, relief discret des pays voisins ;
//   « ombrage » dessus : le relief de la France en noir et blanc transparents. Un aplat, un champ ou une
//               commune prend ainsi le modelé des Alpes ou du Massif central au lieu d'être une surface plate.
// En zoomant, elles laissent la place au fond vectoriel et à un ombrage calculé sur l'altitude réelle.

type Emprise = [number, number, number, number]; // ouest, sud, est, nord (mêmes valeurs que le script)
export const SOCLE: Emprise = [-24, 33, 28, 60];
export const OMBRAGE: Emprise = [-5.6, 41, 10, 51.5];

const coins = ([o, s, e, n]: Emprise): [[number, number], [number, number], [number, number], [number, number]] => [
  [o, n],
  [e, n],
  [e, s],
  [o, s],
];
const zoom = (...p: number[]) => ["interpolate", ["linear"], ["zoom"], ...p] as unknown as ExpressionSpecification;

/** Sous les données : à appeler avant d'ajouter la première couche de données. */
export function poserSocle(map: MLMap, before: string | undefined) {
  map.addSource("socle", { type: "image", url: "/data/geo/socle.webp", coordinates: coins(SOCLE) });
  map.addLayer({ id: "socle", type: "raster", source: "socle", maxzoom: 9, paint: { "raster-opacity": zoom(7.2, 1, 8.8, 0), "raster-fade-duration": 300 } }, before);
}

/** Par-dessus les aplats et les champs : à appeler après la dernière d'entre elles. */
export function poserOmbrage(map: MLMap, before: string | undefined) {
  map.addSource("ombrage", { type: "image", url: "/data/geo/ombrage.webp", coordinates: coins(OMBRAGE) });
  map.addLayer({ id: "ombrage", type: "raster", source: "ombrage", maxzoom: 9.5, paint: { "raster-opacity": zoom(6, 1, 8, 0.6, 9.3, 0), "raster-fade-duration": 300 } }, before);
  ajouterDem(map, "ombrage-dem");
  map.addLayer(
    {
      id: "ombrage-fin",
      type: "hillshade",
      source: "ombrage-dem",
      minzoom: 8,
      paint: {
        "hillshade-exaggeration": zoom(8, 0, 9.3, 0.34, 13, 0.22),
        "hillshade-shadow-color": "rgba(0,0,0,0.85)",
        "hillshade-highlight-color": "rgba(255,255,255,0.22)",
        "hillshade-accent-color": "rgba(0,0,0,0.3)",
      },
    },
    before,
  );
}

/**
 * Accorde le socle au fond choisi : le dessous n'a de sens que sur le fond sombre du site, l'ombrage
 * sert aussi le fond clair ; une image (satellite, cartes anciennes) porte déjà son propre relief.
 */
export function syncSocle(map: MLMap, o: { image: boolean; profil: Profil; muet?: boolean; muetFin?: boolean; papier?: boolean; ombrageManuel: boolean; relief3d: boolean }) {
  const vis = (id: string, on: boolean) => {
    if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
  };
  vis("socle", !o.image && o.profil === "sombre");
  const ombre = !o.image && !o.ombrageManuel && !o.relief3d;
  vis("ombrage", ombre && !o.muet);
  // sur le papier, le fond porte déjà le relief : l'ombrage ne fait que le rappeler à travers les aplats
  if (map.getLayer("ombrage")) map.setPaintProperty("ombrage", "raster-opacity", o.papier ? zoom(6, 0.6, 8, 0.4, 9.3, 0) : zoom(6, 1, 8, 0.6, 9.3, 0));
  // un rendu calculé porte son ombre de loin, mais il s'efface vers le zoom 8,4 : de près, le relief fin prend la suite
  vis("ombrage-fin", ombre && !o.muetFin);
}

/** La vue est-elle sur l'emprise du socle ? Outre-mer, l'eau du fond vectoriel reste visible à tout zoom. */
export const surSocle = (lon: number, lat: number) => lon > SOCLE[0] && lon < SOCLE[2] && lat > SOCLE[1] && lat < SOCLE[3];
export const EAU_SOUS_SOCLE = zoom(7.2, 0, 8.6, 1);
