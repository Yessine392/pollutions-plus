import type { Map as MLMap, Marker } from "maplibre-gl";

// Place les libellés des valeurs extrêmes sans qu'ils se recouvrent, ni eux ni le cartouche, le panneau,
// les encarts d'outre-mer ou la frise. Chaque libellé essaie quatre côtés (au-dessus à droite, puis à
// gauche, puis dessous) ; s'il n'y a de place nulle part, il ne reste que son point lumineux.

export type Boite = { x0: number; y0: number; x1: number; y1: number };
export type Cote = "d" | "g" | "db" | "gb";
const COTES: Cote[] = ["d", "g", "db", "gb"];
const MARGE = 6;

const croise = (a: Boite, b: Boite) => a.x0 < b.x1 + MARGE && a.x1 > b.x0 - MARGE && a.y0 < b.y1 + MARGE && a.y1 > b.y0 - MARGE;

const boite = (x: number, y: number, w: number, h: number, c: Cote): Boite => {
  const x0 = c.startsWith("g") ? x - w + 3 : x - 3;
  const y0 = c.endsWith("b") ? y - 3 : y - h + 3;
  return { x0, y0, x1: x0 + w, y1: y0 + h };
};

/** Un côté par libellé, dans l'ordre d'importance ; null : aucune place. */
export function choisirCotes(libelles: { x: number; y: number; w: number; h: number }[], cadre: Boite, obstacles: Boite[]): (Cote | null)[] {
  const pris = [...obstacles];
  const points = libelles.map((l) => ({ x0: l.x - 3, y0: l.y - 3, x1: l.x + 3, y1: l.y + 3 }));
  return libelles.map((l, i) => {
    for (const c of COTES) {
      const b = boite(l.x, l.y, l.w, l.h, c);
      if (b.x0 < cadre.x0 || b.x1 > cadre.x1 || b.y0 < cadre.y0 || b.y1 > cadre.y1) continue;
      if (pris.some((p) => croise(b, p)) || points.some((p, j) => j !== i && croise(b, p))) continue;
      pris.push(b);
      return c;
    }
    return null;
  });
}

const OBSTACLES = "aside.pp-cartouche, .pp-panel, .pp-frise, nav[aria-label='Outre-mer'] li, .maplibregl-ctrl-bottom-right";

export function placerAnnots(map: MLMap, marqueurs: Marker[], visible: boolean) {
  if (!visible) {
    for (const m of marqueurs) m.getElement().dataset.pos = "off";
    return;
  }
  const c = map.getContainer().getBoundingClientRect();
  const obstacles: Boite[] = [];
  for (const el of document.querySelectorAll(OBSTACLES)) {
    const r = el.getBoundingClientRect();
    if (r.width && r.height) obstacles.push({ x0: r.left - c.left, y0: r.top - c.top, x1: r.right - c.left, y1: r.bottom - c.top });
  }
  const libelles = marqueurs.map((m) => {
    const p = map.project(m.getLngLat());
    const corps = m.getElement().firstElementChild as HTMLElement;
    return { x: p.x, y: p.y, w: corps.offsetWidth, h: corps.offsetHeight };
  });
  const cotes = choisirCotes(libelles, { x0: 8, y0: 8, x1: c.width - 8, y1: c.height - 8 }, obstacles);
  marqueurs.forEach((m, i) => (m.getElement().dataset.pos = cotes[i] ?? "point"));
}
