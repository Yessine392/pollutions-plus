// Fond vectoriel de CARTO, commun à toutes les cartes du site. CARTO demande une clé gratuite par projet
// (carto.com/basemaps/apikey) : elle se pose dans Vercel sous NEXT_PUBLIC_CARTO_KEY. Sans clé, le style
// vectoriel se charge encore, mais hors des conditions d'usage de septembre 2026.
const CLE = process.env.NEXT_PUBLIC_CARTO_KEY;
export const STYLE_CARTO = `https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json${CLE ? `?key=${encodeURIComponent(CLE)}` : ""}`;
