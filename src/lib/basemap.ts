import type { Map as MLMap } from "maplibre-gl";

// Harmonise le fond CARTO Dark Matter avec le système de design :
// terres encre bleutée, mer plus profonde, frontières et libellés adoucis.
// Purement cosmétique : ne touche à aucune couche de données.
export function tuneBasemap(map: MLMap) {
  const layers = map.getStyle().layers ?? [];
  const set = (id: string, prop: string, value: string | number) => {
    try {
      map.setPaintProperty(id, prop as Parameters<MLMap["setPaintProperty"]>[1], value as never);
    } catch {
      /* propriété absente dans cette version du style */
    }
  };
  const layout = (id: string, prop: string, value: string | number) => {
    try {
      map.setLayoutProperty(id, prop as Parameters<MLMap["setLayoutProperty"]>[1], value as never);
    } catch {
      /* propriété absente */
    }
  };
  for (const l of layers) {
    const id = l.id;
    if (l.type === "background") set(id, "background-color", "#0a0f1c");
    else if (l.type === "fill" && /^water/i.test(id)) set(id, "fill-color", "#050811");
    else if (l.type === "fill" && /landcover|landuse|park/i.test(id)) set(id, "fill-opacity", 0.35);
    else if (l.type === "fill" && /building/i.test(id)) set(id, "fill-color", "#121a2c");
    else if (l.type === "line" && /waterway/i.test(id)) set(id, "line-color", "#0e1a30");
    else if (l.type === "line" && /boundary.*(country|_2)/i.test(id)) {
      set(id, "line-color", "rgba(148,163,184,0.45)");
    } else if (l.type === "line" && /boundary/i.test(id)) set(id, "line-color", "rgba(148,163,184,0.22)");
    else if (l.type === "line" && /road|highway|tunnel|bridge|rail/i.test(id)) set(id, "line-opacity", 0.55);
    else if (l.type === "symbol") {
      const pays = /country|state/i.test(id);
      set(id, "text-color", pays ? "rgba(203,213,225,0.5)" : "rgba(203,213,225,0.72)");
      set(id, "text-halo-color", "rgba(5,8,17,0.9)");
      set(id, "text-halo-width", 1.2);
      // typographie de cartographe : pays et régions en capitales très espacées, villes légèrement aérées
      if (pays) {
        layout(id, "text-transform", "uppercase");
        layout(id, "text-letter-spacing", 0.32);
      } else if (/place|city|town|village/i.test(id)) layout(id, "text-letter-spacing", 0.06);
    }
  }
}
