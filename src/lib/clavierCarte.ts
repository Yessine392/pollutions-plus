// La carte au clavier et au lecteur d'écran.
//
// Tout ce que la carte raconte passe par le pointeur : infobulle au survol, fiche au clic. Au clavier, un
// viseur joue ce rôle : il se cale sur le point de données le plus proche du milieu de la carte visible, y fait
// passer un pointeur simulé (l'infobulle s'ouvre comme à la souris) et lit son texte dans une zone annoncée.
// Entrée clique à cet endroit. Aucune couche n'a donc besoin d'un code propre au clavier.

import type { Map as MLMap } from "maplibre-gl";
import { margesTelephone } from "./panneau.ts";

/** Couches de points que le viseur accroche ; les autres (communes, bassins…) se lisent sous le viseur. */
const POINTS = ["stations", "eau-dots", "riv-dots", "puits", "seveso", "accidents", "industrie", "plastique", "plast-acc", "sols", "sis", "datacenters", "baignade", "steu", "plages", "radio", "medic", "dechets", "usines", "mines-points", "algues", "rocch", "chlord", "billes", "feux-disques", "feux-mesures"];
/** Distance (px) à laquelle le viseur se cale tout seul sur un point */
const ACCROCHE = 70;

export const AIDE_CLAVIER = "Flèches pour se déplacer, + et − pour zoomer, N et P pour passer d'un point à l'autre, Entrée pour ouvrir la fiche.";

export type Pt = { x: number; y: number };

/** Texte d'une infobulle, d'un seul tenant : les retours à la ligne deviennent des pauses, le clic devient Entrée. */
export const phraseBulle = (t: string) =>
  t
    .split(/\n+/)
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join(". ")
    .replace(/([.:!?…])\. /g, "$1 ")
    .replace(/cliquer :/gi, "Entrée :")
    .replace(/cliquez pour/gi, "Entrée pour");

/** Points du plus proche au plus lointain de `c`, sans les doublons superposés (moins de 3 px). */
export function parDistance(pts: Pt[], c: Pt): Pt[] {
  const vus = new Set<string>();
  return pts
    .filter((p) => {
      const k = `${Math.round(p.x / 3)},${Math.round(p.y / 3)}`;
      return !vus.has(k) && !!vus.add(k);
    })
    .sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y));
}

/**
 * Branche le clavier sur la carte. `lire` rend le texte affiché sous le pointeur, s'il y en a un ; `dessines`,
 * la place (lon, lat) des données qui ne sont dans aucune couche de points : volumes, gouttes, cours d'eau.
 * Renvoie de quoi tout retirer.
 */
export function clavierCarte(map: MLMap, lire: () => string, dessines: (a: Pt, b: Pt) => [number, number][]): () => void {
  const boite = map.getContainer();
  const toile = map.getCanvas();
  // « application » : les lecteurs d'écran laissent passer les flèches et les lettres jusqu'à la carte
  toile.setAttribute("role", "application");
  toile.setAttribute("aria-roledescription", "carte interactive");

  const viseur = document.createElement("div");
  viseur.className = "pp-viseur";
  viseur.hidden = true;
  viseur.setAttribute("aria-hidden", "true");
  const aide = document.createElement("div");
  aide.className = "pp-viseur-aide";
  aide.hidden = true;
  aide.setAttribute("aria-hidden", "true"); // déjà dans le nom de la carte
  aide.innerHTML = "<span><kbd>←↑↓→</kbd> déplacer</span><span><kbd>+</kbd><kbd>−</kbd> zoomer</span><span><kbd>N</kbd><kbd>P</kbd> point suivant, précédent</span><span><kbd>Entrée</kbd> ouvrir</span>";
  const annonce = document.createElement("div");
  annonce.className = "sr-only";
  annonce.setAttribute("role", "status");
  boite.append(viseur, aide, annonce);

  let actif = false;
  let vise: Pt = { x: 0, y: 0 };
  let minuteur: ReturnType<typeof setTimeout> | undefined;
  let image = 0;
  /** points visités par N et P, du plus proche du centre au plus lointain ; oubliés dès que la carte bouge */
  let tournee: { pts: Pt[]; i: number } | null = null;

  /** Rectangle de la carte que ni le panneau, ni la fiche, ni le volet du téléphone ne couvrent. */
  const libre = () => {
    const r = toile.getBoundingClientRect();
    if (window.innerWidth < 640) {
      const m = margesTelephone();
      return { x0: 12, x1: r.width - 12, y0: m.top, y1: r.height - m.bottom };
    }
    const app = boite.closest(".pp-app");
    const gauche = app ? parseFloat(getComputedStyle(app).getPropertyValue("--pp-gauche")) || 0 : 0;
    const fiche = document.querySelector("aside[aria-labelledby=pp-place-title]")?.getBoundingClientRect();
    return { x0: gauche, x1: fiche ? Math.max(gauche + 80, fiche.left - r.left) : r.width, y0: 0, y1: r.height };
  };
  /** Milieu de ce qui se voit, à droite du cartouche : c'est là que le pays se cadre (margePays, panneau.ts). */
  const centre = (): Pt => {
    const l = libre();
    const cartouche = document.querySelector("aside.pp-cartouche")?.getBoundingClientRect();
    const x0 = cartouche?.width ? Math.min(l.x1 - 80, cartouche.right - toile.getBoundingClientRect().left) : l.x0;
    return { x: (x0 + l.x1) / 2, y: (l.y0 + l.y1) / 2 };
  };

  const points = (a: Pt, b: Pt): Pt[] => {
    const layers = POINTS.filter((l) => map.getLayer(l) && map.getLayoutProperty(l, "visibility") !== "none");
    const deCouches = !layers.length
      ? []
      : map
          .queryRenderedFeatures([[a.x, a.y], [b.x, b.y]], { layers })
          .filter((f) => f.geometry.type === "Point")
          .map((f) => (f.geometry as GeoJSON.Point).coordinates as [number, number]);
    return [...deCouches, ...dessines(a, b)].map((l) => map.project(l)).filter((p) => p.x >= a.x && p.x <= b.x && p.y >= a.y && p.y <= b.y);
  };

  const souris = (type: string, p: Pt) => {
    const r = toile.getBoundingClientRect();
    toile.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window, clientX: r.left + p.x, clientY: r.top + p.y }));
  };

  const oublier = () => {
    cancelAnimationFrame(image);
    clearTimeout(minuteur);
  };
  const poser = (p: Pt) => {
    vise = p;
    viseur.style.transform = `translate(${p.x}px, ${p.y}px)`;
    souris("mousemove", p);
    oublier();
    // l'infobulle s'ouvre à l'image suivante, parfois tardive ; la pause évite de lire chaque étape d'un long déplacement
    image = requestAnimationFrame(() => {
      image = requestAnimationFrame(() => {
        minuteur = setTimeout(() => {
          annonce.textContent = phraseBulle(lire()) || "Aucune mesure sous le viseur.";
        }, 180);
      });
    });
  };

  const viser = () => {
    if (!actif || map.isMoving()) return;
    tournee = null;
    const c = centre();
    const l = libre();
    // le rappel des touches se pose en bas, au-dessus de la frise des heures ou de la coupe s'il y en a une
    const cadre = toile.getBoundingClientRect();
    const bas = [...document.querySelectorAll(".pp-frise, .pp-coupe")].map((e) => cadre.bottom - e.getBoundingClientRect().top);
    aide.style.left = `${(l.x0 + l.x1) / 2}px`;
    aide.style.bottom = `${Math.max(12, cadre.height - l.y1, ...bas) + 12}px`;
    const p = parDistance(points({ x: c.x - ACCROCHE, y: c.y - ACCROCHE }, { x: c.x + ACCROCHE, y: c.y + ACCROCHE }), c)[0];
    poser(p && p.x > l.x0 && p.x < l.x1 && Math.hypot(p.x - c.x, p.y - c.y) <= ACCROCHE ? p : c);
  };

  const passer = (pas: 1 | -1) => {
    if (!tournee) {
      const l = libre();
      const pts = parDistance(points({ x: l.x0, y: l.y0 }, { x: l.x1, y: l.y1 }), centre()).filter((p) => p.x > l.x0 + 8 && p.x < l.x1 - 8 && p.y > l.y0 + 8 && p.y < l.y1 - 8);
      const i = pts.findIndex((p) => Math.hypot(p.x - vise.x, p.y - vise.y) < 4);
      tournee = { pts, i: i < 0 && pas < 0 ? 0 : i };
    }
    const { pts } = tournee;
    if (!pts.length) {
      annonce.textContent = "Aucun point de mesure dans cette vue.";
      return;
    }
    tournee.i = (tournee.i + pas + pts.length) % pts.length;
    poser(pts[tournee.i]);
  };

  const activer = () => {
    if (actif) return;
    actif = true;
    viseur.hidden = aide.hidden = false;
    viser();
  };
  const quitter = () => {
    if (!actif) return;
    actif = false;
    tournee = null;
    oublier();
    viseur.hidden = aide.hidden = true;
    annonce.textContent = "";
    souris("mouseout", vise);
  };

  const touche = (e: KeyboardEvent) => {
    if (e.target !== toile || e.ctrlKey || e.metaKey || e.altKey) return;
    const zoom = e.key === "+" || e.key === "=" ? 1 : e.key === "-" || e.key === "−" ? -1 : 0;
    const point = /^n$/i.test(e.key) ? 1 : /^p$/i.test(e.key) ? -1 : 0;
    const ouvrir = e.key === "Enter" || e.key === " ";
    if (!zoom && !point && !ouvrir && !e.key.startsWith("Arrow")) return;
    const dejaActif = actif;
    activer();
    if (e.key.startsWith("Arrow")) return; // MapLibre déplace la carte, « moveend » vise de nouveau
    e.preventDefault();
    e.stopPropagation();
    // on zoome sur ce qu'on vise, pas sur le milieu de la fenêtre que le panneau couvre en partie
    if (zoom) map.easeTo({ zoom: Math.round(map.getZoom()) + zoom, around: map.unproject([vise.x, vise.y]), duration: 300 });
    else if (point) passer(point as 1 | -1);
    else if (dejaActif && !map.isMoving() && !e.repeat) {
      // les trois temps d'un vrai clic : MapLibre écarte un clic loin du dernier appui
      souris("mousedown", vise);
      souris("mouseup", vise);
      souris("click", vise);
    }
  };
  const focus = () => toile.matches(":focus-visible") && activer();
  // la vraie souris reprend la main ; les événements simulés plus haut ne comptent pas
  const vraieSouris = (e: Event) => e.isTrusted && quitter();
  // Le rappel des touches s'affiche sous une souris posée là : le navigateur annonce qu'elle sort de la carte, ce
  // qui effacerait l'infobulle du viseur avant sa lecture.
  const sortie = (e: Event) => actif && e.isTrusted && e.stopPropagation();

  boite.addEventListener("keydown", touche, true);
  boite.addEventListener("pointermove", vraieSouris);
  boite.addEventListener("pointerdown", vraieSouris);
  boite.addEventListener("mouseout", sortie, true);
  toile.addEventListener("focus", focus);
  toile.addEventListener("blur", quitter);
  map.on("moveend", viser);
  return () => {
    oublier();
    boite.removeEventListener("keydown", touche, true);
    boite.removeEventListener("pointermove", vraieSouris);
    boite.removeEventListener("pointerdown", vraieSouris);
    boite.removeEventListener("mouseout", sortie, true);
    toile.removeEventListener("focus", focus);
    toile.removeEventListener("blur", quitter);
    map.off("moveend", viser);
    for (const el of [viseur, aide, annonce]) el.remove();
  };
}
