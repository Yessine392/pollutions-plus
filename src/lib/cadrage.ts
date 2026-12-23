// Changer de thème recharge la carte : on y revient au même endroit et au même zoom.

import type { Map as MLMap } from "maplibre-gl";

const KEY = "pp-cadrage";
type Cadrage = { center: [number, number]; zoom: number };

export function garderCadrage() {
  const map = (window as unknown as { __carte?: MLMap }).__carte;
  if (!map) return;
  const c = map.getCenter();
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ center: [c.lng, c.lat], zoom: map.getZoom() } satisfies Cadrage));
  } catch {
    /* navigation privée */
  }
}

/** Ne sert qu'une fois : une visite suivante repart du cadrage habituel. */
export function reprendreCadrage(): Cadrage | null {
  try {
    const v = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    return v ? (JSON.parse(v) as Cadrage) : null;
  } catch {
    return null;
  }
}
