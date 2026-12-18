// Intégrations (iframe) : thèmes de carte, paramètres et code HTML à copier. Partagé entre le serveur et le générateur.
import type { WaterKey } from "@/lib/pollutants";

export const SITE_URL = "https://pollutions-plus.vercel.app";

export type EmbedTheme = WaterKey | "industrie";
export const EMBED_THEMES: Record<EmbedTheme, { titre: string; sous: string; vue: string }> = {
  pfas: { titre: "PFAS dans l'eau du robinet", sous: "Pire analyse sur 12 mois par commune, limite 0,1 µg/L", vue: "/?vue=eau&p=pfas&echelle=communes" },
  no3: { titre: "Nitrates dans l'eau du robinet", sous: "Pire analyse sur 12 mois par commune, limite 50 mg/L", vue: "/?vue=eau&p=no3&echelle=communes" },
  pest: { titre: "Pesticides dans l'eau du robinet", sous: "Pire analyse sur 12 mois par commune, limite 0,5 µg/L", vue: "/?vue=eau&p=pest&echelle=communes" },
  industrie: { titre: "Les industriels qui déclarent des rejets", sous: "Registre IREP : taille selon le CO₂ rejeté chaque année", vue: "/?vue=industrie" },
};
export const isTheme = (t: unknown): t is EmbedTheme => typeof t === "string" && t in EMBED_THEMES;

export type CarteParams = { theme: EmbedTheme; lat: number; lon: number; z: number; insee?: string; titre?: string; legende: boolean };

export function parseCarte(sp: Record<string, string | string[] | undefined>): CarteParams {
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const num = (k: string, d: number, lo: number, hi: number) => {
    const v = Number(one(k));
    return Number.isFinite(v) && one(k) !== undefined ? Math.min(hi, Math.max(lo, v)) : d;
  };
  const insee = one("insee");
  return {
    theme: isTheme(one("theme")) ? (one("theme") as EmbedTheme) : "pfas",
    lat: num("lat", 46.6, 41, 52),
    lon: num("lon", 2.4, -6, 10),
    z: num("z", 4.6, 3, 12),
    insee: insee && /^(\d{5}|2[AB]\d{3})$/.test(insee) ? insee : undefined,
    titre: one("titre")?.slice(0, 90),
    legende: one("legende") !== "0",
  };
}

export function carteQuery(p: CarteParams) {
  const q = new URLSearchParams({ theme: p.theme, lat: p.lat.toFixed(4), lon: p.lon.toFixed(4), z: p.z.toFixed(1) });
  if (p.insee) q.set("insee", p.insee);
  if (p.titre) q.set("titre", p.titre);
  if (!p.legende) q.set("legende", "0");
  return q.toString();
}

/** Lien vers la carte complète, à la même vue. */
export function carteLien(p: CarteParams) {
  const v = EMBED_THEMES[p.theme].vue;
  // la carte du site pose un repère sur lat/lon : seulement quand une commune est désignée
  return p.insee ? `${SITE_URL}/commune/${p.insee}?utm_source=integration` : `${SITE_URL}${v}&utm_source=integration`;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** Code HTML à coller : un iframe responsive, et en option le script qui ajuste sa hauteur. */
export function iframeCode({ src, titre, hauteur, id, auto }: { src: string; titre: string; hauteur: number; id: string; auto: boolean }) {
  const iframe = `<iframe id="${id}" src="${esc(src)}" title="${esc(titre)}" width="100%" height="${hauteur}" style="border:0;border-radius:16px;max-width:100%" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="fullscreen"></iframe>`;
  if (!auto) return iframe;
  return `${iframe}
<script>addEventListener("message",function(e){var d=e.data;if(e.origin==="${SITE_URL}"&&d&&d.type==="pollutions-plus:hauteur"){var f=document.getElementById(d.id);if(f)f.style.height=d.hauteur+"px"}})</script>`;
}
