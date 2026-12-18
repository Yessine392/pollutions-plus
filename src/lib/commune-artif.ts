// Artificialisation des sols dans la fiche commune : consommation d'espaces naturels, agricoles et
// forestiers (Cerema) et sol artificialisé ou imperméabilisé (OCS GE, IGN). Lit le fichier détaillé
// public/data/artif-communes.json côté serveur (scripts/build_artif.py) ; il peut manquer tant que
// la première collecte n'a pas tourné.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { cacheLife } from "next/cache";

type Ocs = [number | null, number | null, number | null, number, number | null]; // millésimes, % 1, % 2, flux net (ha)
type Row = [string, number | null, number | null, number | null, number | null, number | null, number | null, number[] | null, number | null, number | null, Ocs | null, Ocs | null];
type Detail = {
  source: string;
  source_ocs: string;
  updated: string;
  annees: number[];
  france: { ha: number; pct: number | null; surf: number; ocs: number | null; imp: number | null; annuel: number[] };
  dep: Record<string, [number, number, number]>;
  v: Record<string, Row>;
};

let memo: Promise<Detail | null> | null = null;
const load = () =>
  (memo ??= readFile(join(process.cwd(), "public", "data", "artif-communes.json"), "utf8")
    .then((t) => JSON.parse(t) as Detail)
    .catch(() => null));

export type OcsMesure = { m1: number | null; m2: number | null; p1: number | null; p2: number; flux: number | null };
export type CommuneArtif = {
  updated: string;
  periode: [number, number];
  annees: number[];
  ha: number | null;
  pct: number | null;
  annuel: number[] | null;
  parts: { hab: number; act: number; infra: number; autre: number } | null;
  /** Rythme annuel moyen de 2011-2021 (période de référence de la loi) et depuis 2021. */
  rythme: { ref: number; depuis: number; nDepuis: number } | null;
  /** Mètres carrés consommés par habitant gagné (null si la population baisse). */
  m2ParHab: number | null;
  popVar: number | null;
  ocs: OcsMesure | null;
  imp: OcsMesure | null;
  dep: { code: string; pct: number } | null;
  france: { pct: number | null; ocs: number | null; imp: number | null };
};

const ocsOf = (o: Ocs | null): OcsMesure | null => (o ? { m1: o[0], m2: o[1], p1: o[2], p2: o[3], flux: o[4] } : null);

export function artifOf(d: Detail, insee: string): CommuneArtif | null {
  const r = d.v[insee];
  if (!r) return null;
  const [, ha, hab, act, infra, autre, surf, annuel, pop0, pop1, ocs, imp] = r;
  const a = d.annees;
  let rythme: CommuneArtif["rythme"] = null;
  if (annuel && a.includes(2011) && a.includes(2021)) {
    const i21 = a.indexOf(2021);
    const ref = annuel.slice(a.indexOf(2011), i21);
    const dep = annuel.slice(i21);
    if (ref.length && dep.length) rythme = { ref: ref.reduce((s, x) => s + x, 0) / ref.length, depuis: dep.reduce((s, x) => s + x, 0) / dep.length, nDepuis: dep.length };
  }
  const code = insee.startsWith("97") ? insee.slice(0, 3) : insee.slice(0, 2);
  const dp = d.dep[code];
  const popVar = pop0 != null && pop1 != null ? pop1 - pop0 : null;
  // consommation de 2011 à 2022 environ (recensements) rapportée aux habitants gagnés sur la même période
  const ha1122 = annuel && a.includes(2011) && a.includes(2021) ? annuel.slice(a.indexOf(2011), a.indexOf(2021) + 1).reduce((s, x) => s + x, 0) : null;
  return {
    updated: d.updated,
    periode: [a[0], a[a.length - 1] + 1],
    annees: a,
    ha,
    pct: ha != null && surf ? (ha / surf) * 100 : null,
    annuel,
    parts: hab != null ? { hab, act: act ?? 0, infra: infra ?? 0, autre: autre ?? 0 } : null,
    rythme,
    m2ParHab: ha1122 != null && popVar && popVar > 0 ? (ha1122 * 1e4) / popVar : null,
    popVar,
    ocs: ocsOf(ocs),
    imp: ocsOf(imp),
    dep: dp && dp[1] > 0 ? { code, pct: (dp[0] / dp[1]) * 100 } : null,
    france: { pct: d.france.pct, ocs: d.france.ocs, imp: d.france.imp },
  };
}

export async function communeArtif(insee: string): Promise<CommuneArtif | null> {
  "use cache";
  cacheLife("days");
  const d = await load();
  return d ? artifOf(d, insee) : null;
}
