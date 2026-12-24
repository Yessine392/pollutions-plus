// Indice Pollutions+ (version 2) : une note par commune, calculée à partir des données publiques déjà présentes dans public/data.
// Chaque note compare une mesure à un seuil absolu (limite de qualité de l'eau, paliers OMS et valeurs limites européennes
// pour l'air). La note globale est celle du domaine le plus défavorable : un bon résultat ailleurs ne compense pas un dépassement.
// Les sources de danger (industrie, sols, radon, rivières) sont des repères de contexte, hors de la note.
// La méthode est publiée sur /methode/indice.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { cacheLife } from "next/cache";
import { communes } from "@/lib/communes";
import { RIVER, WATER, type WaterKey } from "@/lib/pollutants";
import {
  AIR_SEUILS,
  DOMAIN_KEYS,
  INDICE_VERSION,
  airPalier,
  eauPalier,
  niveauNonConforme,
  niveauScore,
  scoreGrade,
  type ContexteKey,
  type Contexte,
  type DomainKey,
  type Indice,
  type Note,
  type Parametre,
} from "@/lib/indice-shared";
export * from "@/lib/indice-shared";

type Table = { columns: string[]; rows: (string | number | null | unknown[])[][]; [k: string]: unknown };

const memo = new Map<string, Promise<unknown>>();
export function loadData<T = Table>(name: string): Promise<T | null> {
  if (!memo.has(name)) {
    memo.set(
      name,
      readFile(join(process.cwd(), "public", "data", `${name}.json`), "utf8")
        .then((t) => JSON.parse(t) as T)
        .catch(() => null),
    );
  }
  return memo.get(name) as Promise<T | null>;
}

export function depOf(code: string) {
  return code.startsWith("97") ? code.slice(0, 3) : code.slice(0, 2);
}

const fr = (v: number, d = 2) => v.toLocaleString("fr-FR", { maximumFractionDigits: d });

// ---------------------------------------------------------------------------
// Voisinage

// Grille de 0,1° pour les recherches de voisinage
class Grid<T> {
  cells = new Map<string, { lon: number; lat: number; v: T }[]>();
  add(lon: number, lat: number, v: T) {
    const k = `${Math.floor(lon * 10)}:${Math.floor(lat * 10)}`;
    let c = this.cells.get(k);
    if (!c) this.cells.set(k, (c = []));
    c.push({ lon, lat, v });
  }
  near(lon: number, lat: number, km: number) {
    const out: { d: number; v: T }[] = [];
    const rLat = Math.ceil(km / 11.1);
    const rLon = Math.ceil(km / (11.1 * Math.max(0.2, Math.cos((lat * Math.PI) / 180))));
    const x0 = Math.floor(lon * 10);
    const y0 = Math.floor(lat * 10);
    for (let dx = -rLon; dx <= rLon; dx++)
      for (let dy = -rLat; dy <= rLat; dy++) {
        const c = this.cells.get(`${x0 + dx}:${y0 + dy}`);
        if (!c) continue;
        for (const p of c) {
          const d = haversine(lat, lon, p.lat, p.lon);
          if (d <= km) out.push({ d, v: p.v });
        }
      }
    return out;
  }
}
function haversine(lat1: number, lon1: number, lat2: number, lon2: number) {
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(x));
}

// ---------------------------------------------------------------------------
// Air : stations de fond et moyennes annuelles

type AirKey = keyof typeof AIR_SEUILS;
type AirTend = { annees_completes: number[]; brut: Record<string, Record<string, Record<string, [number, number]>>> };
type StationAir = { code: string; nom: string; commune: string; rural: boolean; v: number; annee: string };

// Avant que stations.json ne porte l'influence de chaque station (colonne « influence », Dataset D du LCSQA),
// on écarte les stations de trafic d'après leur nom. Imparfait, d'où la colonne ajoutée à build_stations.py.
const NOM_TRAFIC = /\b(auto|a\d{1,3}|rn ?\d+|n\d{1,3}|bd|boulevard|p[ée]riph|rocade|trafic|traffic|route|autoroute|tunnel|pont|porte|quai|rue|avenue|av\.?|place|carrefour)\b/i;
export const HEURES_MIN = 6570; // 75 % des heures de l'année, règle européenne de validité d'une moyenne annuelle

async function stationsAir(): Promise<Record<AirKey, Grid<StationAir>> | null> {
  const [st, tend] = await Promise.all([loadData("stations"), loadData<AirTend>("tendances/air")]);
  if (!st || !tend) return null;
  const c = st.columns;
  const iInf = c.indexOf("influence");
  const years = [...tend.annees_completes].sort((a, b) => b - a).map(String);
  const recent = (years[0] ? Number(years[0]) : 0) - 1; // au plus deux ans d'âge
  const grids = { no2: new Grid<StationAir>(), pm25: new Grid<StationAir>(), pm10: new Grid<StationAir>() };
  for (const r of st.rows) {
    const code = r[0] as string;
    const nom = String(r[1]);
    const zone = String(r[3]);
    if (iInf >= 0 ? r[iInf] !== "background" : NOM_TRAFIC.test(nom)) continue;
    const pols = tend.brut[code];
    if (!pols) continue;
    for (const k of Object.keys(grids) as AirKey[]) {
      for (const y of years) {
        if (Number(y) < recent) break;
        const a = pols[k]?.[y];
        if (a && a[0] >= HEURES_MIN) {
          grids[k].add(r[4] as number, r[5] as number, { code, nom, commune: String(r[2]), rural: zone.startsWith("rural"), v: a[1] / a[0], annee: y });
          break;
        }
      }
    }
  }
  return grids;
}

// ---------------------------------------------------------------------------

type Built = { list: Indice[]; byCode: Map<string, Indice> };
let built: Promise<Built> | null = null;

/** Calcule l'indice de toutes les communes (une fois par processus serveur, environ une seconde). */
export function allIndices(): Promise<Built> {
  built ??= build();
  return built;
}

const RADON: Record<1 | 2 | 3, string> = {
  1: "Potentiel faible",
  2: "Potentiel faible, facteurs géologiques aggravants",
  3: "Potentiel significatif",
};

async function build(): Promise<Built> {
  const [eau, ind, sols, riv, radon, seveso, sis, sise, air, com] = await Promise.all([
    loadData("eau"),
    loadData("industrie"),
    loadData("sols"),
    loadData("rivieres"),
    loadData<{ v: Record<string, 1 | 2 | 3> }>("radon"),
    loadData("seveso"),
    loadData("sis"),
    loadData("sise"),
    stationsAir(),
    communes(),
  ]);
  if (!eau) return { list: [], byCode: new Map() };
  const c = eau.columns;
  const col = (k: string) => c.indexOf(k);

  const gInd = new Grid<number>();
  if (ind) {
    const ic = ind.columns;
    const iLon = ic.indexOf("lon");
    const iLat = ic.indexOf("lat");
    ind.rows.forEach((r, i) => gInd.add(r[iLon] as number, r[iLat] as number, i));
  }
  const gSev = new Grid<string>();
  if (seveso) {
    const sc = seveso.columns;
    for (const r of seveso.rows) if (r[sc.indexOf("seuil")] === "haut") gSev.add(r[sc.indexOf("lon")] as number, r[sc.indexOf("lat")] as number, String(r[0]));
  }
  const sisParCommune = new Map<string, number>();
  if (sis) {
    const ii = sis.columns.indexOf("insee");
    for (const r of sis.rows) {
      const code = com.anciens[String(r[ii])] ?? String(r[ii]);
      sisParCommune.set(code, (sisParCommune.get(code) ?? 0) + 1);
    }
  }
  // Communes fusionnées, arrondissements de Paris, Lyon et Marseille : le potentiel radon le plus élevé est retenu
  const radonMax = new Map<string, 1 | 2 | 3>();
  for (const [k, v] of Object.entries(radon?.v ?? {})) {
    const code = com.anciens[k] ?? k;
    if (v > (radonMax.get(code) ?? 0)) radonMax.set(code, v);
  }
  const gSols = new Grid<string>();
  if (sols) for (const r of sols.rows) gSols.add(r[4] as number, r[5] as number, String(r[1] || r[0]));
  const gRiv = new Grid<number>();
  const rc = riv?.columns ?? [];
  if (riv) riv.rows.forEach((r, i) => gRiv.add(r[2] as number, r[3] as number, i));

  const controle = new Map<string, { n: number; nc: number }>();
  if (sise) {
    const at = (r: unknown[], k: string) => (r[sise.columns.indexOf(k)] as number) || 0;
    for (const r of sise.rows) controle.set(String(r[0]), { n: at(r, "n"), nc: at(r, "nc_bact") + at(r, "nc_pc") });
  }

  const list: Indice[] = [];
  for (const row of eau.rows) {
    const code = row[0] as string;
    const nom = row[1] as string;
    const lon = row[2] as number;
    const lat = row[3] as number;

    // Eau du robinet : chaque paramètre analysé, la note est celle du plus défavorable
    const pEau: Parametre[] = [];
    for (const k of Object.keys(WATER) as WaterKey[]) {
      if (!row[col(`${k}_n`)]) continue;
      const max = (row[col(`${k}_max`)] as number) ?? 0;
      const last = (row[col(`${k}_last`)] as number) ?? 0;
      const p = eauPalier(max, last, WATER[k].limit);
      pEau.push({
        cle: k,
        label: WATER[k].short,
        valeur: max,
        unite: WATER[k].unit,
        ...p,
        seuil: WATER[k].limit,
        source: `${row[col(`${k}_n`)]} analyse${(row[col(`${k}_n`)] as number) > 1 ? "s" : ""}, dernière le ${row[col(`${k}_date`)]}${p.grade === "D" || p.grade === "E" ? ` (${fr(last, 3)} ${WATER[k].unit})` : ""}`,
      });
    }
    let eauNote: Note = pEau.length ? noteDe(pEau, (w) =>
      w.valeur > 0
        ? `${w.label} : ${fr(w.valeur, 3)} ${w.unite} au plus sur 12 mois, ${fr((w.valeur / w.seuil) * 100, 0)} % de la limite${w.grade === "E" ? ", toujours au-dessus à la dernière analyse" : w.grade === "D" ? ", conforme à la dernière analyse" : ""}`
        : "Rien de détecté sur 12 mois") : null;

    // Conclusions de l'ARS sur tous les paramètres : une eau souvent non conforme n'a pas mieux que D, même si ces trois mesures sont bonnes
    const ars = controle.get(code);
    const plancher = ars ? niveauNonConforme(ars.nc, ars.n) : null;
    if (eauNote && ars && plancher != null && plancher > eauNote.niveau)
      eauNote = {
        ...eauNote,
        grade: "D",
        niveau: plancher,
        detail: `${ars.nc} non-conformité${ars.nc > 1 ? "s" : ""} sur ${fr(ars.n)} prélèvement${ars.n > 1 ? "s" : ""} en 12 mois selon l'ARS (${fr((ars.nc / ars.n) * 100, 0)} %)`,
      };

    // Air : station de fond la plus proche par polluant
    const pAir: (Parametre & { lieu: string })[] = [];
    if (air)
      for (const k of Object.keys(AIR_SEUILS) as AirKey[]) {
        const best = air[k]
          .near(lon, lat, 25)
          .filter((s) => s.d <= (s.v.rural ? 25 : 10))
          .sort((a, b) => a.d - b.d)[0];
        if (!best) continue;
        const s = best.v;
        pAir.push({
          cle: k,
          label: AIR_SEUILS[k].label,
          valeur: Math.round(s.v * 10) / 10,
          unite: "µg/m³",
          ...airPalier(k, s.v),
          seuil: AIR_SEUILS[k].bounds[3],
          source: `Station ${s.nom} (${s.commune || "?"}, ${best.d < 1 ? "moins d'1" : fr(best.d, 0)} km), moyenne ${s.annee}`,
          lieu: `${s.annee}, station ${s.nom} à ${best.d < 1 ? "moins d'1" : fr(best.d, 0)} km`,
        });
      }
    const airNote: Note = pAir.length ? noteDe(pAir, (w) => `${w.label} : ${fr(w.valeur, 1)} µg/m³ en moyenne annuelle (${w.lieu})`) : null;

    const notes: Record<DomainKey, Note> = { eau: eauNote, air: airNote };
    const mesures = DOMAIN_KEYS.filter((k) => notes[k]);
    if (!mesures.length) continue; // rien de mesuré : pas d'indice plutôt qu'une note inventée
    const determinant = mesures.reduce((a, b) => (notes[b]!.niveau > notes[a]!.niveau ? b : a));
    // paramètres de l'eau sans analyse publiée pour la commune : ne rien en dire ferait passer un A pour une eau sans PFAS
    const nonAnalyses = eauNote ? (Object.keys(WATER) as WaterKey[]).filter((k) => !pEau.some((p) => p.cle === k)) : [];
    const score = niveauScore(notes[determinant]!.niveau);

    // Repères de contexte
    const nInd = gInd.near(lon, lat, 10).length;
    const nSev = new Set(gSev.near(lon, lat, 5).map((x) => x.v)).size;
    const nSols = new Set(gSols.near(lon, lat, 3).map((x) => x.v)).size;
    const nSis = sisParCommune.get(code) ?? 0;
    const rd = radonMax.get(code);
    let rivCtx: Contexte = null;
    if (riv) {
      const near = gRiv.near(lon, lat, 15).sort((a, b) => a.d - b.d)[0];
      if (near) {
        const r = riv.rows[near.v];
        let w: { k: "no3" | "gly" | "ampa"; r: number; v: number } | null = null;
        for (const k of ["no3", "gly", "ampa"] as const) {
          const v = r[rc.indexOf(`${k}_max`)] as number | null;
          if (v == null) continue;
          const x = v / RIVER[k].ref;
          if (!w || x > w.r) w = { k, r: x, v };
        }
        if (w)
          rivCtx = {
            statut: w.r > 1 ? `Au-dessus du repère (${RIVER[w.k].short})` : "Sous les repères",
            detail: `${String(r[1]).slice(0, 40)} (${fr(near.d, 0)} km) · ${RIVER[w.k].short} ${fr(w.v, w.k === "no3" ? 0 : 3)} ${RIVER[w.k].unit} au plus, ${fr(w.r * 100, 0)} % du repère`,
            vigilance: w.r > 1,
          };
      }
    }
    const contexte: Record<ContexteKey, Contexte> = {
      radon: rd ? { statut: RADON[rd], detail: `Catégorie ${rd} sur 3 (IRSN)${rd === 3 ? " : une mesure dans le logement est recommandée" : ""}`, vigilance: rd === 3 } : null,
      riviere: rivCtx,
      industrie: {
        statut: nInd === 0 ? "Aucun site déclarant à 10 km" : `${nInd} site${nInd > 1 ? "s" : ""} déclarant${nInd > 1 ? "s" : ""} à 10 km`,
        detail: nSev ? `Dont ${nSev} site${nSev > 1 ? "s" : ""} Seveso seuil haut à moins de 5 km` : "Aucun site Seveso seuil haut à moins de 5 km",
        vigilance: nSev > 0,
      },
      sols: {
        statut: nSols === 0 ? "Aucun site pollué recensé à 3 km" : `${nSols} site${nSols > 1 ? "s" : ""} pollué${nSols > 1 ? "s" : ""} à 3 km`,
        detail: nSis ? `${nSis} secteur${nSis > 1 ? "s" : ""} d'information sur les sols dans la commune` : "Aucun secteur d'information sur les sols dans la commune",
        vigilance: nSis > 0,
      },
    };

    list.push({
      version: INDICE_VERSION,
      code,
      nom,
      dep: depOf(code),
      lon,
      lat,
      notes,
      contexte,
      score,
      grade: scoreGrade(score),
      complet: mesures.length === DOMAIN_KEYS.length && !nonAnalyses.length,
      nonAnalyses,
      mesures,
      manquants: DOMAIN_KEYS.filter((k) => !notes[k]),
      determinant,
      rang: 0,
      nInd,
      nSols,
    });
  }
  const sorted = list.map((x) => x.score).sort((a, b) => a - b);
  for (const x of list) x.rang = rankWorseThan(sorted, x.score);
  return { list, byCode: new Map(list.map((x) => [x.code, x])) };
}

function noteDe<P extends Parametre>(ps: P[], detail: (worst: P) => string): NonNullable<Note> {
  const w = ps.reduce((a, b) => (b.niveau > a.niveau ? b : a));
  return { grade: w.grade, niveau: w.niveau, detail: detail(w), parametres: ps };
}

// Part des communes dont le score est strictement meilleur (plus élevé)
function rankWorseThan(sorted: number[], s: number) {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (sorted[m] <= s) lo = m + 1;
    else hi = m;
  }
  return (sorted.length - lo) / sorted.length;
}

export async function indiceCommune(code: string): Promise<Indice | null> {
  "use cache";
  cacheLife("days");
  const { byCode } = await allIndices();
  return byCode.get(code) ?? null;
}
