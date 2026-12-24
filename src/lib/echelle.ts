import type { IControl, Map as MLMap } from "maplibre-gl";

// Échelle de la carte et niveau de zoom, en bas à droite. La barre vaut pour le centre de la carte
// (en Mercator, un pixel couvre moins de terrain au nord qu'au sud) ; ×1 est la France entière cadrée
// dans la fenêtre, ×2 montre donc tout deux fois plus grand.

const TOUR_M = 40075016.686;
// largeur de la barre ; plus courte sur téléphone (.pp-echelle dans globals.css suit)
const LARGEUR_MAX = 96;
const LARGEUR_TELEPHONE = 80;

export const metresParPixel = (lat: number, zoom: number) => (TOUR_M * Math.cos((lat * Math.PI) / 180)) / (512 * 2 ** zoom);

/** Plus grande distance ronde (1, 2, 3 ou 5 × 10ⁿ) qui tient dans `max` pixels. */
export function barre(mpp: number, max = LARGEUR_MAX): { px: number; texte: string } {
  const place = mpp * max;
  const p = 10 ** Math.floor(Math.log10(place));
  const m = [5, 3, 2, 1].find((k) => k * p <= place)! * p;
  return { px: m / mpp, texte: m >= 1000 ? `${(m / 1000).toLocaleString("fr-FR")} km` : `${m} m` };
}

export function grossissement(zoom: number, reference: number): string {
  const g = 2 ** (zoom - reference);
  return `×${g.toLocaleString("fr-FR", { maximumFractionDigits: g < 9.95 ? 1 : 0 })}`;
}

export class Echelle implements IControl {
  private map: MLMap | null = null;
  private largeur = 0;
  private reference = 0;
  private el = document.createElement("div");
  private trait = document.createElement("span");
  private zoom = document.createElement("span");
  private zoomFrance: () => number;

  /** `zoomFrance` : niveau de zoom qui cadre la France entière dans la fenêtre actuelle */
  constructor(zoomFrance: () => number) {
    this.zoomFrance = zoomFrance;
    this.el.className = "maplibregl-ctrl pp-echelle";
    this.el.title = "Échelle au centre de la carte. Zoom ×1 : la France entière.";
    this.trait.className = "pp-echelle-trait";
    this.zoom.className = "pp-echelle-zoom";
    this.el.append(this.trait, this.zoom);
  }

  onAdd(map: MLMap) {
    this.map = map;
    this.etalonner();
    map.on("move", this.dessiner);
    map.on("resize", this.etalonner);
    return this.el;
  }

  onRemove() {
    this.map?.off("move", this.dessiner);
    this.map?.off("resize", this.etalonner);
    this.map = null;
    this.el.remove();
  }

  // Seule la largeur compte : sur téléphone, le clavier et la barre d'adresse changent la hauteur sans
  // que la carte ait zoomé.
  private etalonner = () => {
    if (this.largeur !== window.innerWidth) {
      this.largeur = window.innerWidth;
      this.reference = this.zoomFrance();
    }
    this.dessiner();
  };

  private dessiner = () => {
    if (!this.map) return;
    const z = this.map.getZoom();
    const { px, texte } = barre(metresParPixel(this.map.getCenter().lat, z), this.largeur < 640 ? LARGEUR_TELEPHONE : LARGEUR_MAX);
    this.trait.style.width = `${px.toFixed(1)}px`;
    if (this.trait.textContent !== texte) this.trait.textContent = texte;
    const g = grossissement(z, this.reference);
    if (this.zoom.textContent !== g) this.zoom.textContent = g;
  };
}
