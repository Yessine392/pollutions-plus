// Types partagés entre les pages de récit (serveur) et la carte défilante (client).

/** Point : longitude, latitude, valeur. */
export type Pt = [number, number, number];

/**
 * Calque de points. Couleur : `couleurs[i]` si v ≤ `seuils[i]`, sinon la dernière couleur.
 * Les points au-dessus de `fort` sont plus gros, cerclés de blanc, et peuvent recevoir un halo.
 */
export type Couche = { id: string; pts: Pt[]; seuils: number[]; couleurs: string[]; fort: number; taille?: number };

/** Grille satellite (fichier JSON lats/lons/values) dessinée en image, avec ses paliers de couleur. */
export type Grille = { url: string; seuils: number[]; couleurs: string[] };

export type Vue = { center: [number, number]; zoom: number };

/**
 * Une étape du récit : cadrage, calques visibles (id → null pour tous les points, ou un seuil : seuls les points v > seuil),
 * calque dont les points forts reçoivent un halo, grille visible ou non.
 */
export type Etape = { vue: Vue; couches?: Record<string, number | null>; halo?: string; grille?: boolean };

export const FRANCE: Vue = { center: [2.4, 46.6], zoom: 4.9 };
