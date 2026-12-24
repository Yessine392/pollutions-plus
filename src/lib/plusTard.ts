// Un travail lourd qui ne se voit qu'en s'approchant : fait dès que la carte atteint ce zoom, ou avant, pendant
// qu'elle est au repos, un seul à la fois. L'ouverture d'une vue n'attend ainsi que ce qu'elle montre.
import type { Map as MLMap } from "maplibre-gl";

type Tache = { zoom: number; faire: () => void };
const files = new WeakMap<MLMap, Map<string, Tache>>();

/** `cle` : une nouvelle demande remplace la précédente si elle attend encore. */
export function plusTard(map: MLMap, cle: string, zoom: number, faire: () => void) {
  let file = files.get(map);
  if (!file) {
    const f = (file = new Map<string, Tache>());
    files.set(map, f);
    map.on("zoom", () => {
      for (const [k, t] of f) if (map.getZoom() >= t.zoom) prendre(f, k, t);
    });
    let prevu = false;
    map.on("idle", () => {
      if (prevu || !f.size) return;
      prevu = true;
      const suite = () => {
        prevu = false;
        const un = f.entries().next().value;
        // la carte a bougé entre-temps : le prochain repos reprendra
        if (un && !map.isMoving()) prendre(f, ...un);
        if (f.size) map.triggerRepaint();
      };
      if (window.requestIdleCallback) window.requestIdleCallback(suite, { timeout: 2000 });
      else setTimeout(suite, 200);
    });
  }
  file.delete(cle);
  if (map.getZoom() >= zoom) return faire();
  file.set(cle, { zoom, faire });
  map.triggerRepaint();
}
function prendre(f: Map<string, Tache>, cle: string, t: Tache) {
  f.delete(cle);
  t.faire();
}
