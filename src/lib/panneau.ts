// Panneau de gauche de la carte : place qu'il occupe, pour cadrer ce qui reste visible.
// L'attribut data-menu est posé sur <main> par App.tsx ; les largeurs CSS suivent (--pp-gauche, globals.css).

/** Vrai quand le panneau de gauche est masqué (bouton du bord, ou plein écran). */
export const panneauMasque = () => !!document.querySelector('main[data-menu="ferme"]');

/** Marge gauche d'un cadrage de la carte : le panneau s'il est ouvert, sinon une simple respiration. */
export const margeGauche = (telephone = 30, ouvert = 420) => (window.innerWidth < 640 ? telephone : panneauMasque() ? 60 : ouvert);

/** Marge gauche pour cadrer la France entière : après le panneau, le cartouche (Cartouche.tsx) ne doit pas couvrir l'ouest du pays. */
export function margePays(menuFerme: boolean) {
  const w = window.innerWidth;
  const panneau = menuFerme ? 28 : 400;
  if (w < 1024) return panneau; // cartouche réduit, en bas
  return panneau + (w >= 1536 ? 380 : w >= 1280 ? 310 : 215);
}

/**
 * Téléphone : place prise en haut par la barre de recherche et en bas par le volet des réglages (ouvert ou
 * non) et la frise, plafonnée pour toujours laisser de quoi cadrer.
 */
export function margesTelephone(): { top: number; bottom: number } {
  const h = window.innerHeight;
  if (panneauMasque()) return { top: 60, bottom: 90 };
  const haut = (sel: string) => {
    const r = document.querySelector(sel)?.getBoundingClientRect();
    return r && r.height ? h - r.top : 0;
  };
  const bas = Math.max(haut(".pp-dock"), haut(".pp-frise"), 150);
  return { top: 72, bottom: Math.min(bas + 10, h * 0.7) };
}
