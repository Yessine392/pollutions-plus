// Vue « Territoire » : ce que le sol, l'agriculture et la géologie laissent autour de nous.
// Aplats par commune (pesticides achetés, anciens sites industriels, radon) et points (baignade, SIS).
// Fichiers construits par scripts/build_territoire.py, chargés seulement quand la vue est ouverte.

export type TerrKey = "pesticides" | "casias" | "radon" | "baignade";

export const TERR: Record<TerrKey, { label: string; short: string; blurb: string; files: TerrFile[] }> = {
  pesticides: {
    label: "Pesticides achetés",
    short: "Pesticides",
    blurb:
      "Kilos de substances actives achetés par les agriculteurs et les professionnels, rapportés à la surface des communes de leur code postal. Le lieu d'achat n'est pas forcément le lieu d'épandage, mais il dessine les grands bassins agricoles.",
    files: ["pesticides"],
  },
  casias: {
    label: "Anciens sites industriels",
    short: "Friches",
    blurb:
      "Garages, usines à gaz, pressings, décharges, dépôts de carburant : l'inventaire historique des activités qui ont pu polluer le sol, compté par commune. Un site recensé n'est pas forcément pollué. En points : les secteurs où l'État impose des précautions avant de construire (SIS).",
    files: ["casias", "sis"],
  },
  radon: {
    label: "Radon",
    short: "Radon",
    blurb:
      "Gaz radioactif naturel qui remonte des sols granitiques et volcaniques et s'accumule dans les maisons mal aérées. Deuxième cause de cancer du poumon après le tabac. Catégorie 3 : mesure du radon recommandée dans les logements.",
    files: ["radon"],
  },
  baignade: {
    label: "Eaux de baignade",
    short: "Baignade",
    blurb:
      "Classement sanitaire de chaque plage, lac et rivière surveillés par les ARS, établi sur les quatre dernières saisons (bactéries d'origine fécale : E. coli et entérocoques).",
    files: ["baignade"],
  },
};
export const terrKeys = Object.keys(TERR) as TerrKey[];

export type TerrFile = "pesticides" | "casias" | "sis" | "radon" | "baignade";
export type PestData = { source: string; annee: number; updated: string; total?: [number, number, number]; columns: string[]; rows: [string, number, number, number, number, number, string[]][] };
export type CasiasData = { source: string; updated: string; total: number; v: Record<string, [number, number, number]> };
export type RadonData = { source: string; updated: string; v: Record<string, 1 | 2 | 3> };
export type PointsData = { source: string; updated: string; columns: string[]; rows: (string | number)[][] };
export type TerrLayers = Partial<{ pesticides: PestData; casias: CasiasData; sis: PointsData; radon: RadonData; baignade: PointsData }>;

// Palette commune aux aplats : nuit → prune → orange → rose → magenta (style sombre et lumineux du site)
const RAMP = ["#1e2a3d", "#4c2a5e", "#8b3a8f", "#d9556b", "#f59e42", "#fde047"];
export const RADON_COLORS: Record<1 | 2 | 3, string> = { 1: "rgba(148,163,184,0.10)", 2: "#c08a3e", 3: "#e8457a" };
export const RADON_LABELS: Record<1 | 2 | 3, string> = { 1: "Faible", 2: "Faible, mais failles ou mines", 3: "Significatif" };
export const BAIGNADE_Q: Record<number, { label: string; color: string }> = {
  4: { label: "Excellente", color: "#38bdf8" },
  3: { label: "Bonne", color: "#34d399" },
  2: { label: "Suffisante", color: "#fbbf24" },
  1: { label: "Insuffisante", color: "#f43f5e" },
  0: { label: "Non classée", color: "#94a3b8" },
};

/** Arrondi lisible d'une borne (2 chiffres significatifs). */
function nice(v: number) {
  if (v <= 0) return 0;
  const p = Math.pow(10, Math.floor(Math.log10(v)) - 1);
  return Math.round(v / p) * p;
}

/** Bornes par quantiles (5 classes), arrondies. */
function quantileBreaks(values: number[]): number[] {
  const s = values.filter((v) => v > 0).sort((a, b) => a - b);
  if (!s.length) return [0];
  const q = (f: number) => s[Math.min(s.length - 1, Math.floor(f * s.length))];
  const b = [0.2, 0.4, 0.6, 0.8, 0.95].map((f) => nice(q(f)));
  return [...new Set(b)].filter((x) => x > 0);
}

export type Classes = { breaks: number[]; colors: string[]; byCode: Map<string, number> };

/** Valeur de chaque commune pour l'aplat en cours (kg/km² ou sites/km²). */
export function communeValues(key: TerrKey, d: TerrLayers): Map<string, number> | null {
  const m = new Map<string, number>();
  if (key === "pesticides") {
    if (!d.pesticides) return null;
    for (const [, kgKm2, , , , , coms] of d.pesticides.rows) for (const c of coms) m.set(c, kgKm2);
  } else if (key === "casias") {
    if (!d.casias) return null;
    for (const [c, [n, , km2]] of Object.entries(d.casias.v)) m.set(c, km2 > 0 ? n / km2 : 0);
  } else if (key === "radon") {
    if (!d.radon) return null;
    for (const [c, v] of Object.entries(d.radon.v)) m.set(c, v);
  } else return null;
  return m;
}

export function classify(key: TerrKey, vals: Map<string, number>): Classes {
  if (key === "radon") return { breaks: [1, 2, 3], colors: [RADON_COLORS[1], RADON_COLORS[2], RADON_COLORS[3]], byCode: vals };
  const breaks = quantileBreaks([...vals.values()]);
  return { breaks, colors: RAMP.slice(0, breaks.length + 1), byCode: vals };
}

function classOf(c: Classes, v: number, key: TerrKey) {
  if (key === "radon") return v - 1;
  let j = 0;
  while (j < c.breaks.length && v > c.breaks[j]) j++;
  return j;
}

// Tuiles communales du site : identifiant numérique (2A004 → 200004), comme comIdNum de PollutionMap
const comIdNum = (code: string) => Number(code.replace("2A", "200").replace("2B", "201"));
export const comCode = (id: number) => {
  const s = String(id);
  return s.length === 6 ? (s.startsWith("200") ? "2A" : "2B") + s.slice(3) : s.padStart(5, "0");
};

/** Expressions MapLibre : couleur de chaque commune selon sa classe, par identifiant numérique
 * (tuiles du site) et par code INSEE en propriété (tuiles IGN). */
export function fillExprs(key: TerrKey, c: Classes): [unknown, unknown] {
  const groups: string[][] = c.colors.map(() => []);
  for (const [code, v] of c.byCode) groups[classOf(c, v, key)]?.push(code);
  const byId: unknown[] = ["match", ["id"]];
  const byCode: unknown[] = ["match", ["get", "code_insee"]];
  groups.forEach((codes, j) => {
    if (!codes.length) return;
    byId.push(codes.map(comIdNum), c.colors[j]);
    byCode.push(codes, c.colors[j]);
  });
  if (byId.length === 2) return ["rgba(255,255,255,0.03)", "rgba(255,255,255,0.03)"];
  byId.push("rgba(255,255,255,0.03)");
  byCode.push("rgba(255,255,255,0.03)");
  return [byId, byCode];
}

export const fmtN = (v: number, d = 0) => v.toLocaleString("fr-FR", { maximumFractionDigits: d });
export const fmtKg = (kg: number) => (kg >= 1000 ? `${fmtN(kg / 1000, kg >= 100000 ? 0 : 1)} t` : `${fmtN(kg)} kg`);
export const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);

/** Légende de l'aplat en cours. */
export function legend(key: TerrKey, c: Classes | null): { color: string; label: string }[] {
  if (key === "radon") return ([3, 2, 1] as const).map((k) => ({ color: RADON_COLORS[k], label: `${k} · ${RADON_LABELS[k]}` }));
  if (key === "baignade") return [4, 3, 2, 1, 0].map((q) => ({ color: BAIGNADE_Q[q].color, label: BAIGNADE_Q[q].label }));
  if (!c) return [];
  const unit = key === "pesticides" ? "kg/km²" : "sites/km²";
  const d = key === "pesticides" ? 0 : 2;
  return c.colors
    .map((color, j) => ({
      color,
      label: j === 0 ? `jusqu'à ${fmtN(c.breaks[0], d)} ${unit}` : j === c.breaks.length ? `plus de ${fmtN(c.breaks[j - 1], d)} ${unit}` : `${fmtN(c.breaks[j - 1], d)} à ${fmtN(c.breaks[j], d)} ${unit}`,
    }))
    .reverse();
}
