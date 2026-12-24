// De quand datent les données affichées : une ligne courte pour chaque carte, tirée des fichiers eux-mêmes.
// On donne la date de la mesure ou du millésime, jamais seulement celle de la collecte : un fichier relu hier
// peut porter des analyses vieilles de plusieurs mois. À défaut (inventaires tenus au fil de l'eau), « relevé le… ».
import type { TerrFile, TerrKey } from "./territoire.ts";

type Fichier = {
  absent?: boolean;
  source?: string;
  updated?: string | null;
  debut?: string;
  derniere?: string | null;
  period?: { from: string; to: string };
  annee?: number;
  annee_routes?: number;
  annees_air?: [number, number];
  annees?: (string | number)[];
  publie?: string;
  campagne?: [number, number];
  millesimes_ocs?: [number, number] | null;
  columns?: string[];
  rows?: readonly (readonly unknown[])[];
};

const jourDe = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00`);
/** « oct. 2026 » */
export const moisCourt = (iso: string) => jourDe(iso).toLocaleDateString("fr-FR", { month: "short", year: "numeric" });
/** « 9 juil. 2026 » */
export const jourCourt = (iso: string) => jourDe(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });

const connus = new WeakMap<object, Map<string, string | null>>();
/** Date la plus récente du fichier : colonnes « <cle>_date », ou toutes les colonnes de dates sans clé. */
export function derniereMesure(d: Fichier, cle?: string): string | null {
  if (d.derniere !== undefined) return d.derniere;
  if (!d.columns || !d.rows) return null;
  const memo = connus.get(d) ?? new Map<string, string | null>();
  connus.set(d, memo);
  const k = cle ?? "";
  if (!memo.has(k)) {
    const idx = d.columns.flatMap((c, i) => ((cle ? c === `${cle}_date` : c === "date" || c === "derniere" || c.endsWith("_date")) ? [i] : []));
    let max = "";
    for (const r of d.rows) for (const i of idx) if (typeof r[i] === "string" && (r[i] as string) > max) max = r[i] as string;
    memo.set(k, max.slice(0, 10) || null);
  }
  return memo.get(k)!;
}

const releve = (quoi: string, d: Fichier) => (d.updated ? `${quoi} relevé le ${jourCourt(d.updated)}` : null);

/** « Analyses de déc. 2025 à oct. 2026 » : la fin est la dernière analyse publiée, pas le jour de la collecte. */
export function periodeAnalyses(d: Fichier | null | undefined, cle?: string): string | null {
  if (!d || d.absent) return null;
  const fin = derniereMesure(d, cle);
  const debut = d.period?.from ?? d.debut;
  if (!fin) return releve("Fichier", d);
  return debut ? `Analyses de ${moisCourt(debut)} à ${moisCourt(fin)}` : `Dernière analyse : ${moisCourt(fin)}`;
}

/** Base ARIA : l'export porte sa date dans son nom (« … dans son intégralité au 21/10/2026 »). */
export function dateAria(d: Fichier | null | undefined): string | null {
  const m = d?.source?.match(/au (\d{2})\/(\d{2})\/(\d{4})/);
  return m ? `Base ARIA au ${jourCourt(`${m[3]}-${m[2]}-${m[1]}`)}` : null;
}

/** Vue Territoire. null : la date est déjà dans la ligne du cartouche. */
export function dateTerritoire(k: TerrKey, donnees: Partial<Record<TerrFile, unknown>>): string | null {
  const f = (n: TerrFile) => {
    const d = donnees[n] as Fichier | undefined;
    return d && !d.absent ? d : null;
  };
  if (k.startsWith("bruit")) return f("bruit") && "Cartes de 2022";
  if (k === "niveau") {
    const d = f("niveau_vie");
    return d?.annees_air ? `Revenus ${d.annee}, air ${d.annees_air[0]}-${d.annees_air[1]}` : null;
  }
  if (k.startsWith("metaux")) {
    const c = f("metaux")?.campagne;
    return c ? `Prélèvements ${c[0]}-${c[1]}` : null;
  }
  if (k === "casias") return f("casias") && releve("Inventaire", f("casias")!);
  if (k === "radon") return f("radon") && "Classement publié en 2019";
  if (k === "baignade") return f("baignade")?.publie ? `Publié le ${jourCourt(f("baignade")!.publie!)}` : null;
  if (k === "nitrates") return f("nitrates_zv") && releve("Zonage", f("nitrates_zv")!);
  if (k === "radio") return f("radio")?.debut ? `Semaine du ${jourCourt(f("radio")!.debut!)}` : null;
  if (k === "medicaments") return periodeAnalyses(f("medicaments"));
  if (k === "mines") return f("mines") && releve("Cadastre minier", f("mines")!);
  if (k === "chlordecone") return periodeAnalyses(f("chlordecone"));
  if (k === "artif-ocs" || k === "artif-imp") {
    const m = f("artif")?.millesimes_ocs;
    return m ? `Photos aériennes ${m[0]}-${m[1]}` : null;
  }
  if (k === "navires") return f("navires")?.annee_routes ? `Place des routes : ${f("navires")!.annee_routes}` : null;
  if (k === "lumiere-evol" || k === "lumiere-ext") {
    const a = f("lumiere")?.annees;
    return a?.length ? `Images ${a[0]}-${a[a.length - 1]}` : null;
  }
  if (k === "x-pest" || k === "x-no3" || k === "x-pfas") {
    const fin = f("eau") && derniereMesure(f("eau")!, k.slice(2));
    const an = f("pesticides")?.annee;
    return [an && `Achats ${an}`, fin && `eau analysée jusqu'en ${moisCourt(fin)}`].filter(Boolean).join(" · ") || null;
  }
  return null;
}
