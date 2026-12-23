// Indice ATMO officiel (arrêté du 10 juillet 2020) : publié chaque jour par les associations régionales
// agréées de surveillance de la qualité de l'air (AASQA), par commune, pour aujourd'hui et demain.
// C'est l'indice des panneaux et des bulletins préfectoraux ; il complète la prévision européenne CAMS
// de la carte (même source d'émissions, mais modèles régionaux plus fins et expertise des prévisionnistes).

/** Ressource CSV « Indice de la qualité de l'air quotidien par commune » (Atmo France, ODbL). */
export const ATMO_RESOURCE = "d2b9e8e6-8b0b-4bb6-9851-b4fa2efc8201";

export type AtmoJour = {
  date: string;
  code: number;
  libelle: string;
  couleur: string;
  sous: Record<"no2" | "o3" | "pm10" | "pm25" | "so2", number>;
  source: string;
};

/** Classes de l'indice (0 : absent, 7 : événement exceptionnel) et couleurs officielles. */
export const ATMO_CLASSES: { code: number; label: string; color: string }[] = [
  { code: 1, label: "Bon", color: "#50f0e6" },
  { code: 2, label: "Moyen", color: "#50ccaa" },
  { code: 3, label: "Dégradé", color: "#f0e641" },
  { code: 4, label: "Mauvais", color: "#ff5050" },
  { code: 5, label: "Très mauvais", color: "#960032" },
  { code: 6, label: "Extrêmement mauvais", color: "#872181" },
];

export const ATMO_SOUS: Record<keyof AtmoJour["sous"], string> = { no2: "NO₂", o3: "O₃", pm10: "PM10", pm25: "PM2,5", so2: "SO₂" };

/** Polluant(s) responsable(s) de l'indice du jour : ceux qui atteignent la classe de l'indice. */
export function responsables(j: AtmoJour): string[] {
  return (Object.keys(j.sous) as (keyof AtmoJour["sous"])[]).filter((k) => j.sous[k] > 0 && j.sous[k] === j.code).map((k) => ATMO_SOUS[k]);
}

export function atmoClasse(code: number) {
  return ATMO_CLASSES.find((c) => c.code === code) ?? null;
}
