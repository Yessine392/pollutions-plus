// Données dérivées pour les usages grand public : frise dans le temps, classements, récit PFAS.
import { cacheLife } from "next/cache";
import { RIVER, WATER, type WaterKey } from "@/lib/pollutants";
import { allIndices, loadData, scoreGrade, type Grade } from "@/lib/indice";

type Mois = {
  months: string[];
  fr: { fr: Record<string, [number, number, number | null][]> };
  dep: Record<string, Record<string, [number, number, number | null][]>>;
};

export type Serie = { months: string[]; dep: (number | null)[]; fr: (number | null)[]; depOver: number[]; depN: number[] };

/** Évolution mois par mois dans les rivières du département (moyenne et nombre d'analyses au-dessus du repère), et la moyenne nationale. */
export async function frise(dep: string, key: "no3" | "gly" | "ampa"): Promise<Serie | null> {
  "use cache";
  cacheLife("days");
  const m = await loadData<Mois>("rivieres_mois");
  const d = m?.dep[dep]?.[key];
  if (!m || !d) return null;
  const f = m.fr.fr[key] ?? [];
  return {
    months: m.months,
    dep: d.map((x) => (x[0] > 0 ? x[2] : null)),
    fr: f.map((x) => (x[0] > 0 ? x[2] : null)),
    depOver: d.map((x) => x[1]),
    depN: d.map((x) => x[0]),
  };
}

type Terr = {
  nom: string;
  reg?: string;
  eau: Record<WaterKey, [number, number, number]>;
  riv: Record<string, [number, number, number]>;
  ind: Record<string, number>;
  sols: number;
};

export type DepRank = {
  code: string;
  nom: string;
  score: number;
  grade: Grade;
  communes: number;
  pfas: [number, number];
  no3: [number, number];
  pest: [number, number];
  gly: [number, number];
  ind: number;
  co2: number;
  sols: number;
};

export async function classements() {
  "use cache";
  cacheLife("days");
  const [{ list }, terr] = await Promise.all([allIndices(), loadData<{ dep: Record<string, Terr> }>("territoires")]);
  const byDep = new Map<string, number[]>();
  for (const x of list) {
    let a = byDep.get(x.dep);
    if (!a) byDep.set(x.dep, (a = []));
    a.push(x.score);
  }
  const deps: DepRank[] = [];
  for (const [code, t] of Object.entries(terr?.dep ?? {})) {
    const s = byDep.get(code) ?? [];
    const score = s.length ? Math.round(s.reduce((a, b) => a + b, 0) / s.length) : 0;
    deps.push({
      code,
      nom: t.nom,
      score,
      grade: scoreGrade(score),
      communes: s.length,
      pfas: [t.eau.pfas[1], t.eau.pfas[0]],
      no3: [t.eau.no3[1], t.eau.no3[0]],
      pest: [t.eau.pest[1], t.eau.pest[0]],
      gly: [t.riv.gly?.[2] ?? 0, t.riv.gly?.[0] ?? 0],
      ind: t.ind.n ?? 0,
      co2: t.ind.co2 ?? 0,
      sols: t.sols,
    });
  }
  // Des centaines de communes partagent le score 0 : sans départage, la liste serait simplement alphabétique.
  // On les range par ampleur du dépassement (pire valeur rapportée à la limite) dans le domaine qui fait la note.
  const depassement = (x: (typeof list)[number]) =>
    (x.notes[x.determinant]?.parametres ?? []).reduce((m, p) => (p.valeur / p.seuil > m.fois ? { label: p.label, fois: p.valeur / p.seuil } : m), { label: "", fois: 0 });
  const plancher = list.reduce((m, x) => Math.min(m, x.score), 100);
  const auPlancher = list.filter((x) => x.score === plancher).length;
  const pires = list
    .map((x) => ({ code: x.code, nom: x.nom, dep: x.dep, grade: x.grade, score: x.score, pire: depassement(x) }))
    .sort((a, b) => a.score - b.score || b.pire.fois - a.pire.fois || a.nom.localeCompare(b.nom))
    .slice(0, 30);
  const eau = await loadData("eau");
  const top = (k: WaterKey) => {
    if (!eau) return { items: [], total: 0 };
    const c = eau.columns;
    const iMax = c.indexOf(`${k}_max`);
    const over = eau.rows.filter((r) => ((r[iMax] as number) ?? 0) > WATER[k].limit);
    const items = over
      .sort((a, b) => (b[iMax] as number) - (a[iMax] as number))
      .slice(0, 30)
      .map((r) => ({ code: r[0] as string, nom: r[1] as string, v: r[iMax] as number }));
    return { items, total: over.length };
  };
  // la collecte couvre 12 mois jusqu'au jour du relevé, mais les dernières analyses publiées sont plus anciennes
  const iDates = eau ? (Object.keys(WATER) as WaterKey[]).map((k) => eau.columns.indexOf(`${k}_date`)) : [];
  const derniere = eau ? eau.rows.reduce<string>((m, r) => iDates.reduce((d, i) => (typeof r[i] === "string" && r[i] > d ? (r[i] as string) : d), m), "") : "";
  const total = list.length;
  const repartition = (["A", "B", "C", "D", "E"] as Grade[]).map((g) => list.filter((x) => x.grade === g).length);
  return { deps, pires, auPlancher, plancher, derniere: derniere || null, pfas: top("pfas"), no3: top("no3"), pest: top("pest"), total, repartition };
}

/** Chiffres et points du récit PFAS, tous tirés des fichiers de données. */
export async function recitPfas() {
  "use cache";
  cacheLife("days");
  const [eau, nappes, ind, terr] = await Promise.all([
    loadData("eau"),
    loadData("nappes"),
    loadData("industrie"),
    loadData<{ dep: Record<string, Terr> }>("territoires"),
  ]);
  const pts: [number, number, number][] = []; // lon, lat, valeur (µg/L)
  let testees = 0;
  let detectees = 0;
  let over = 0;
  const pires: { code: string; nom: string; v: number; lon: number; lat: number }[] = [];
  if (eau) {
    const c = eau.columns;
    const iN = c.indexOf("pfas_n");
    const iMax = c.indexOf("pfas_max");
    for (const r of eau.rows) {
      if (!r[iN]) continue;
      testees++;
      const v = (r[iMax] as number) ?? 0;
      if (v > 0) detectees++;
      if (v > WATER.pfas.limit) {
        over++;
        pires.push({ code: r[0] as string, nom: r[1] as string, v, lon: r[2] as number, lat: r[3] as number });
      }
      pts.push([r[2] as number, r[3] as number, Math.round(v * 1000) / 1000]);
    }
  }
  pires.sort((a, b) => b.v - a.v);
  const nap: [number, number, number][] = [];
  let napOver = 0;
  if (nappes) {
    const c = nappes.columns;
    const iMax = c.indexOf("npfas_max");
    for (const r of nappes.rows) {
      const v = r[iMax] as number | null;
      if (v == null) continue;
      if (v > RIVER.npfas.ref) napOver++;
      nap.push([r[2] as number, r[3] as number, Math.round(v * 1000) / 1000]);
    }
  }
  // Un site compte aussi quand le PFOS figure dans ses principaux rejets : quelques grammes, que d'anciennes
  // collectes arrondissaient à 0 kg dans la colonne « pfas ».
  const [iPfas, iTop] = ind ? [ind.columns.indexOf("pfas"), ind.columns.indexOf("top")] : [-1, -1];
  const indPfas = (ind?.rows ?? []).filter(
    (r) => ((r[iPfas] as number) ?? 0) > 0 || ((r[iTop] as unknown as [string, string, number][] | null) ?? []).some(([, nom]) => /perfluorooct/i.test(nom)),
  ).length;
  const depsOver = Object.entries(terr?.dep ?? {})
    .map(([code, t]) => ({ code, nom: t.nom, over: t.eau.pfas[1], n: t.eau.pfas[0] }))
    .filter((d) => d.over > 0)
    .sort((a, b) => b.over - a.over);
  // Foyer principal : la commune la plus touchée et les communes au-dessus de la limite dans un rayon de 40 km
  const w = pires[0];
  const foyer = w
    ? pires.filter((p) => Math.hypot((p.lon - w.lon) * Math.cos((w.lat * Math.PI) / 180), p.lat - w.lat) * 111 <= 40)
    : [];
  const centre = foyer.length
    ? ([foyer.reduce((a, p) => a + p.lon, 0) / foyer.length, foyer.reduce((a, p) => a + p.lat, 0) / foyer.length] as [number, number])
    : null;
  return { pts, nap, testees, detectees, over, napOver, napN: nap.length, pires: pires.slice(0, 12), indPfas, indAnnee: (ind as { annee?: number } | null)?.annee ?? null, depsOver, centre, foyer: foyer.length };
}

