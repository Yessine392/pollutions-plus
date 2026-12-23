// Panneau de gauche de la carte : place qu'il occupe, pour cadrer ce qui reste visible.
// L'attribut data-menu est posé sur <main> par App.tsx ; les largeurs CSS suivent (--pp-gauche, globals.css).

/** Vrai quand le panneau de gauche est masqué (bouton du bord, ou plein écran). */
export const panneauMasque = () => !!document.querySelector('main[data-menu="ferme"]');

/** Marge gauche d'un cadrage de la carte : le panneau s'il est ouvert, sinon une simple respiration. */
export const margeGauche = (telephone = 30, ouvert = 420) => (window.innerWidth < 640 ? telephone : panneauMasque() ? 60 : ouvert);
