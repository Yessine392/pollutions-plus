// Fichiers allégés pour la carte, dérivés des fichiers nationaux de public/data à chaque build
// (npm run build les régénère : ils suivent donc toujours les collectes quotidiennes).
//
// - eau|rivieres|nappes-<polluant>.json : mêmes colonnes que le fichier complet, réduites à un
//   polluant (sans dernière valeur ni date), et seulement les lignes qui ont au moins une analyse. La carte n'affiche qu'un
//   polluant à la fois : PFAS du robinet passe de 3,3 Mo à 0,6 Mo (850 → 210 Ko compressés).
// - sols-carte.json : sites pollués sans le texte descriptif (colonne « extrait », 60 % du poids),
//   et sols-extraits.json { code: extrait }, lu seulement au premier survol d'un site.
// - robinet.json : une ligne par commune, pire valeur de chaque polluant du robinet côte à côte (rendu en
//   gouttes d'eau, qui les montre ensemble) ; null : pas analysé.
// - creux-<polluant>.json : la profondeur des nappes creusées (moyenne locale des points de mesure, même calcul que
//   scripts/rendus/nappes.py) sur une grille de 3,3 km, dessinée en direct quand on approche.
// - masses.json : les nappes par leur nom (geo/nappes-noms.json), avec pour chaque polluant la médiane de leurs points de
//   mesure, leur nombre et combien dépassent le repère en moyenne ; même règle que scripts/rendus/masses.py.
// - autour/<x>_<y>.json : ce qui se trouve à proximité d'une adresse, par cases d'un demi-degré (scripts/autour.mjs).
// - plateaux-radon.json : contour des ensembles de communes en potentiel radon 2 et 3, pour leur falaise vue de près.
// - reseau.json : le réseau hydrographique détaillé (geo/reseau.json, HydroRIVERS) avec, pour chaque
//   tronçon et chaque paramètre suivi en rivière, la moyenne de la station la plus proche le long du
//   cours d'eau, à défaut du réseau (jusqu'à PORTEE_KM en amont ou en aval), rapportée au repère, et la distance à cette station.
//
// Usage : node scripts/build_carte.mjs [dossier public/data]
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { casesAutour } from "./autour.mjs";

const root = process.argv[2] ?? join(import.meta.dirname, "..", "public", "data");
const out = join(root, "carte");
mkdirSync(out, { recursive: true });

const read = (f) => JSON.parse(readFileSync(join(root, f), "utf8"));
const write = (f, d) => {
  const s = JSON.stringify(d);
  writeFileSync(join(out, f), s);
  return s.length;
};
const BASE = ["code", "nom", "lon", "lat"];
const DROP = ["last", "date"];
/** Prélèvement le plus récent d'une colonne de dates (AAAA-MM-JJ), ou null. */
const plusRecent = (rows, i) => (i < 0 ? null : rows.reduce((m, r) => (typeof r[i] === "string" && r[i] > m ? r[i] : m), "").slice(0, 10) || null);
const round = (v, d) => (typeof v === "number" ? Math.round(v * 10 ** d) / 10 ** d : v);

export function splitByKey(d) {
  const c = d.columns;
  const keys = c.filter((x) => x.endsWith("_n")).map((x) => x.slice(0, -2));
  const base = BASE.map((b) => c.indexOf(b));
  if (base.some((i) => i < 0)) throw new Error(`colonnes de base absentes : ${c.join(",")}`);
  const res = {};
  for (const k of keys) {
    // dernière valeur et date de prélèvement : utiles à la fiche lieu (fichier complet), pas à la carte
    const idx = c.map((x, i) => (x.startsWith(`${k}_`) && !DROP.some((s) => x === `${k}_${s}`) ? i : -1)).filter((i) => i >= 0);
    const iN = c.indexOf(`${k}_n`);
    const cols = [...base, ...idx];
    const { columns: _c, rows: _r, ...meta } = d;
    res[k] = {
      ...meta,
      derniere: plusRecent(d.rows, c.indexOf(`${k}_date`)),
      columns: cols.map((i) => c[i]),
      // coordonnées à 4 décimales (une dizaine de mètres) : invisible à l'échelle de la carte
      rows: d.rows.filter((r) => r[iN]).map((r) => cols.map((i, j) => (j === 2 || j === 3 ? round(r[i], 4) : r[i]))),
    };
  }
  return res;
}

export function splitSols(d) {
  const iEx = d.columns.indexOf("extrait");
  if (iEx < 0) return { carte: d, extraits: {} };
  const { rows, columns, ...meta } = d;
  const extraits = {};
  for (const r of rows) if (r[iEx]) extraits[r[0]] = r[iEx];
  return { carte: { ...meta, columns: columns.filter((_, i) => i !== iEx), rows: rows.map((r) => r.filter((_, i) => i !== iEx)) }, extraits };
}

/** Les polluants du robinet côte à côte ; le TFA vient du contrôle sanitaire complet (sise.json). */
export function robinet(eau, sise) {
  const lire = (d, cles) => {
    const c = d.columns;
    const [base, max, n] = [BASE.map((b) => c.indexOf(b)), cles.map((k) => c.indexOf(`${k}_max`)), cles.map((k) => c.indexOf(`${k}_n`))];
    return d.rows.map((r) => [base.map((i, j) => (j > 1 ? round(r[i], 4) : r[i])), cles.map((_, j) => (r[n[j]] ? (r[max[j]] ?? 0) : null))]);
  };
  const lignes = new Map(lire(eau, ["no3", "pest", "pfas"]).map(([b, v]) => [b[0], [...b, ...v, null]]));
  for (const [b, [tfa]] of sise ? lire(sise, ["tfa"]) : []) {
    if (tfa === null) continue;
    const l = lignes.get(b[0]);
    if (l) l[7] = tfa;
    else lignes.set(b[0], [...b, null, null, null, tfa]);
  }
  const rows = [...lignes.values()].filter((r) => typeof r[2] === "number" && typeof r[3] === "number" && r.slice(4).some((v) => v !== null));
  const derniere = ["no3", "pest", "pfas"].map((k) => plusRecent(eau.rows, eau.columns.indexOf(`${k}_date`)) ?? "").sort().at(-1) || null;
  return { updated: eau.updated, period: eau.period, derniere, source: eau.source, columns: [...BASE, "no3", "pest", "pfas", "tfa"], rows };
}

const RIV_KEYS = ["no3", "gly", "ampa"];
const RIV_REFS = { no3: 50, gly: 0.1, ampa: 0.1 };
const PORTEE_KM = 25; // au-delà, un tronçon n'a pas de valeur (gris)
const ACCROCHE_KM = 1.5; // distance maximale d'une station au tracé

/** Décode un tracé en différences (entiers au 1/10 000 de degré) en [lon, lat]. */
export function decodeTrace(flat) {
  const pts = [];
  let x = 0;
  let y = 0;
  for (let i = 0; i < flat.length; i += 2) {
    x += flat[i];
    y += flat[i + 1];
    pts.push([x / 1e4, y / 1e4]);
  }
  return pts;
}

const kmBetween = (a, b) => {
  const k = Math.cos(((a[1] + b[1]) / 2) * (Math.PI / 180));
  return Math.hypot((a[0] - b[0]) * 111.32 * k, (a[1] - b[1]) * 110.57);
};

/** Accents mal décodés à la source (« Lã©Ourã© », « Ã  » pour « à »). */
const reparer = (t) => t.replace(/[Ãã]([\u0080-\u00bf])/g, (_, c) => String.fromCharCode(c.charCodeAt(0) + 0x40)).replace(/ Ã(?= )/g, " à");

/** Nom de cours d'eau tiré du libellé d'une station Hub'Eau (« La Loire à Orléans 2 » → « Loire »). */
export function nomStation(label) {
  if (typeof label !== "string") return null;
  let t = reparer(label)
    .replace(/\s+/g, " ")
    .trim()
    .split(/ (?:À|A|Au Niveau De|Au Niveau Du|Au Lieu-Dit|Au|Aux|En Amont De|En Amont Du|En Aval De|En Aval Du|Amont|Aval|Sur La Commune De|Sur|Entre|Près De|Pres De|Dans|Prise|Station|Pont) |\(| - | – |,/i)[0]
    .trim();
  t = t.replace(/^(?:(?:Le|La|Les|L)\s+|L['’]\s*)/i, "").replace(/ (?:Canalis[ée]e?|Amont|Aval|Rive (?:Droite|Gauche))$/i, "").replace(/^(?:Rau|Rui|Rss|R)\.? /i, "Ruisseau ");
  if (t.length < 2 || /^(?:Prise|Puits|Forage|Source|Captage|Retenue|Lac|Barrage|Station|Canal Edf)\b/i.test(t) || /\d/.test(t)) return null;
  // petits mots en minuscules sauf en tête
  return t
    .split(" ")
    .map((w, i) => (i > 0 && /^(?:de|du|des|d'.*|la|le|les|l'.*|et|en|sur|au|aux)$/i.test(w) ? w.toLowerCase().replace(/^(d'|l')(.)/, (_, a, b) => a + b.toUpperCase()) : w))
    .join(" ");
}
// formes accentuées des grands cours d'eau (les libellés de stations les écrivent souvent sans accents)
const ACCENTS = ["Rhône", "Saône", "Isère", "Ariège", "Hérault", "Vézère", "Sèvre Niortaise", "Sèvre Nantaise", "Aisne", "Corrèze", "Lèze", "Gère", "Drôme", "Thérain", "Orne", "Bièvre", "Vègre", "Sèvre", "Hière", "Arrêt-Darré", "Baïse", "Gélise", "Hyères", "Ève", "Têt", "Allière", "Brèche", "Méouge", "Odet", "Élorn", "Liane"];
const cle = (nom) => nom.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z]+/g, " ").trim();

// fossés, plans d'eau et cours d'eau sans nom à la source : jamais le cours d'eau du réseau s'il a un autre nom
const INCONNU = "?";
const SANS_NOM = /toponyme inconnu|^\*|^(?:le |la |l')?(?:foss[ée] |cours d'eau num|lac |[ée]tang |base )/i;
/** Le nom réduit à ce qui distingue un cours d'eau d'un autre (« La Vieille Loire » et « Loire » → « loire »). */
const nomCompare = (label) => {
  const nom = nomStation(label);
  if (typeof label === "string" && SANS_NOM.test(label)) return INCONNU;
  if (!nom) return "";
  const net = cle(nom)
    .replace(/ sur .*/, "")
    .replace(/\b(?:ruisseau|rau|ru|riviere|fleuve|bras|vieux|vieille|ancien|ancienne|canalisee?|rive|droite|gauche|le|la|les|l|de|du|des|d)\b/g, " ")
    .replace(/ +/g, " ")
    .trim();
  return net || (/^ruisseau\b/i.test(nom) ? INCONNU : "");
};
/** Une lettre de plus, de moins ou changée (« Thouet » et « Touet »). */
const uneLettre = (a, b) => {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
};
/** Deux libellés désignent-ils le même cours d'eau ? Un canal n'est jamais la rivière qu'il longe. */
export function memeCours(a, b) {
  if (!a || !b || a === INCONNU || b === INCONNU) return false;
  if (a === b) return true;
  const [ma, mb] = [a.split(" "), b.split(" ")];
  if (ma.includes("canal") !== mb.includes("canal")) return false;
  if (ma.every((m) => mb.includes(m)) || mb.every((m) => ma.includes(m))) return true;
  return Math.min(a.length, b.length) >= 6 && uneLettre(a, b);
}

/**
 * Découpe le réseau en cours d'eau : en remontant depuis chaque embouchure, le tronçon amont au plus
 * fort débit continue le même cours d'eau, les autres en commencent un nouveau (leur « aval » est le
 * cours qu'ils rejoignent). Le nom vient du vote des stations accrochées au cours d'eau.
 */
export function coursEau(tr, index, len, rows, accroche, iNom) {
  const n = tr.length;
  const amont = Array.from({ length: n }, () => []);
  const aval = tr.map((t) => index.get(t[1]) ?? -1);
  aval.forEach((j, i) => j >= 0 && amont[j].push(i));
  // noms lus sur les stations accrochées à chaque tronçon
  const nomsIci = Array.from({ length: n }, () => null);
  const formes = new Map(); // clé → (forme → poids)
  rows.forEach((r, s) => {
    const bi = accroche[s];
    if (bi < 0) return;
    const nom = nomStation(r[iNom]);
    if (!nom) return;
    const k = cle(nom);
    (nomsIci[bi] ??= []).push(k);
    const f = formes.get(k) ?? new Map();
    f.set(nom, (f.get(nom) ?? 0) + 1 + (/[^\x00-\x7f]/.test(nom) ? 0.5 : 0));
    formes.set(k, f);
  });
  // ce nom est-il porté par une station dans les VOISIN_KM en amont de j ?
  const VOISIN_KM = 80;
  const nomEnAmont = (j, k) => {
    const file = [[j, 0]];
    while (file.length) {
      const [i, d] = file.pop();
      if (nomsIci[i]?.includes(k)) return true;
      const nd = d + len[i];
      if (nd < VOISIN_KM) for (const u of amont[i]) file.push([u, nd]);
    }
    return false;
  };
  const coursDe = new Int32Array(n).fill(-1);
  const cours = [];
  const pile = [];
  for (let i = 0; i < n; i++) if (aval[i] < 0) pile.push([i, -1]);
  while (pile.length) {
    const [start, versCours] = pile.pop();
    const ci = cours.length;
    const c = { nom: null, aval: versCours, km: 0, debit: 0, n: 0 };
    cours.push(c);
    const votes = new Map();
    let cle0 = null; // nom suivi en remontant
    let i = start;
    while (i >= 0) {
      coursDe[i] = ci;
      c.km += len[i];
      c.debit = Math.max(c.debit, tr[i][3]);
      for (const k of nomsIci[i] ?? []) {
        votes.set(k, (votes.get(k) ?? 0) + 1);
        c.n++;
        if (!cle0 || votes.get(k) > votes.get(cle0)) cle0 = k;
      }
      const up = amont[i];
      let main = -1;
      // à une confluence, on suit d'abord la branche qui porte le même nom, sinon la plus forte
      if (cle0 && up.length > 1) {
        const memes = up.filter((j) => nomEnAmont(j, cle0));
        if (memes.length === 1) main = memes[0];
      }
      if (main < 0) for (const j of up) if (main < 0 || tr[j][3] > tr[main][3] || (tr[j][3] === tr[main][3] && tr[j][2] > tr[main][2])) main = j;
      for (const j of up) if (j !== main) pile.push([j, ci]);
      i = main;
    }
    let best = null;
    for (const [k, nb] of votes) if (!best || nb > best[1]) best = [k, nb];
    // un nom porté par une seule station sur un long cours peut être celui d'un affluent voisin
    if (best && (best[1] >= 2 || c.n <= 2)) c.nom = ACCENTS.find((a) => cle(a) === best[0]) ?? [...formes.get(best[0])].sort((a, b) => b[1] - a[1])[0][0];
    c.km = Math.round(c.km);
    c.debit = Math.round(c.debit * 10) / 10;
  }
  return { cours, coursDe: Array.from(coursDe) };
}

/**
 * Rattache chaque station à un tronçon en vérifiant le nom du cours d'eau. Le réseau ne porte pas de noms et ignore
 * les bassins de moins de 50 km² : le tronçon le plus proche d'un ruisseau est souvent le fleuve où il se jette.
 *
 * `proches[s]` : [tronçon, distance en km] des cours d'eau à portée de la station, le premier est le choix par la
 * distance. Le nom d'un cours, à un endroit donné, est celui que portent le plus de stations à moins de FENETRE_KM ;
 * un cours peut changer de nom en route (le plus porté à moins de PRES_KM, ou sur tout le cours, compte aussi).
 * Une station va, dans l'ordre : au cours à portée qui porte son nom ; au plus proche si rien ne le contredit (dont les
 * prises d'eau, sans nom de cours) ; à un cours voisin sans nom connu, sauf un ruisseau ou un canal, que le réseau n'a
 * sans doute pas ; sinon nulle part (-1).
 */
export function rattacherParNom(tr, len, coursDe, proches, libelles) {
  const noms = libelles.map(nomCompare);
  const FENETRE_KM = 60;
  const PRES_KM = 15;
  const VOISIN_KM = 0.7; // le tracé est précis à 500 m environ
  // position de chaque tronçon le long de son cours, en km depuis l'embouchure
  const pos = tr.map((t, i) => t[2] + len[i] / 2);
  const parCours = new Map();
  proches.forEach((l, s) => {
    if (!l.length || !noms[s] || noms[s] === INCONNU) return;
    const c = coursDe[l[0][0]];
    if (!parCours.has(c)) parCours.set(c, []);
    parCours.get(c).push({ s, nom: noms[s], i: l[0][0], x: pos[l[0][0]] });
  });
  // noms portés autour d'un tronçon par les autres stations, du plus au moins fréquent : [nom, endroits, stations]
  // (trois stations d'un même ruisseau au même confluent ne comptent qu'une fois)
  const nomsLocaux = (i, sauf, rayon) => {
    const groupes = [];
    for (const o of parCours.get(coursDe[i]) ?? []) {
      if (o.s === sauf || Math.abs(o.x - pos[i]) > rayon) continue;
      const g = groupes.find((g) => memeCours(g[0], o.nom));
      if (g) {
        g[1].add(o.i);
        g[2]++;
      } else groupes.push([o.nom, new Set([o.i]), 1]);
    }
    return groupes.map(([n, e, nb]) => [n, e.size, nb]).sort((a, b) => b[1] - a[1]);
  };
  const enTete = (groupes, nom, min = 1) => groupes.some((g) => g[1] >= Math.max(min, groupes[0][1]) && memeCours(g[0], nom));
  return proches.map((l, s) => {
    if (!l.length) return -1;
    const nom = noms[s];
    if (!nom) return l[0][0];
    const locaux = l.map(([i]) => nomsLocaux(i, s, FENETRE_KM));
    const meme = l.find(([i], k) => enTete(locaux[k], nom) || enTete(nomsLocaux(i, s, PRES_KM), nom, 2) || enTete(nomsLocaux(i, s, Infinity), nom, 2));
    if (meme) return meme[0];
    // une seule station d'un autre nom ne suffit pas à contredire, sauf sur un cours d'eau important
    const contredit = (k) => {
      const nb = locaux[k][0]?.[2] ?? 0;
      return nb >= 2 || (nb === 1 && tr[l[k][0]][3] > 5);
    };
    if (!contredit(0)) return l[0][0];
    if (nom === INCONNU || /^(?:le |la |l')?(?:ruisseau|rau|ru|rui|rss|r|canal)\b/i.test(libelles[s])) return -1;
    const k = l.findIndex(([, d], k) => k > 0 && d <= VOISIN_KM && !locaux[k].length);
    return k > 0 ? l[k][0] : -1;
  });
}

/** Le réseau coloré par les stations de rivière : voir l'en-tête. */
export function reseauCarte(reseau, riv) {
  const tr = reseau.troncons;
  const n = tr.length;
  const pts = tr.map((t) => decodeTrace(t[4]));
  const len = pts.map((p) => p.slice(1).reduce((s, q, i) => s + kmBetween(p[i], q), 0));
  const index = new Map(tr.map((t, i) => [t[0], i]));
  // voisins dans le réseau : aval et amont, avec la distance entre les milieux des tronçons
  const voisins = Array.from({ length: n }, () => []);
  tr.forEach((t, i) => {
    const j = index.get(t[1]);
    if (j === undefined) return;
    const d = (len[i] + len[j]) / 2;
    voisins[i].push([j, d]);
    voisins[j].push([i, d]);
  });
  // index spatial des sommets (cases de 0,05°)
  const cell = (x, y) => `${Math.floor(x / 0.05)},${Math.floor(y / 0.05)}`;
  const grid = new Map();
  pts.forEach((p, i) => {
    for (const q of p) {
      const c = cell(q[0], q[1]);
      if (!grid.has(c)) grid.set(c, new Set());
      grid.get(c).add(i);
    }
  });
  const segDist = (p, a, b) => {
    const k = Math.cos(p[1] * (Math.PI / 180));
    const ax = (a[0] - p[0]) * 111.32 * k, ay = (a[1] - p[1]) * 110.57;
    const bx = (b[0] - p[0]) * 111.32 * k, by = (b[1] - p[1]) * 110.57;
    const dx = bx - ax, dy = by - ay;
    const L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0;
    return Math.hypot(ax + t * dx, ay + t * dy);
  };
  const c = riv.columns;
  const cols = { lon: c.indexOf("lon"), lat: c.indexOf("lat"), nom: c.indexOf("nom") };
  // cours d'eau à portée de chaque station : le tronçon le plus proche, puis ceux des autres cours par distance
  const portee = riv.rows.map((r) => {
    const p = [r[cols.lon], r[cols.lat]];
    if (typeof p[0] !== "number" || typeof p[1] !== "number") return [];
    const vus = new Map();
    let best = ACCROCHE_KM;
    let bi = -1;
    const cx = Math.floor(p[0] / 0.05), cy = Math.floor(p[1] / 0.05);
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (const i of grid.get(`${cx + dx},${cy + dy}`) ?? []) {
          const q = pts[i];
          for (let s = 0; s < q.length - 1; s++) {
            const d = segDist(p, q[s], q[s + 1]);
            if (d < Math.min(ACCROCHE_KM, vus.get(i) ?? Infinity)) vus.set(i, d);
            // à distance presque égale, le plus gros cours d'eau l'emporte (stations sur les confluences)
            if (d < best - 0.2 || (d < best + 0.2 && bi >= 0 && tr[i][3] > tr[bi][3] && d < ACCROCHE_KM)) {
              best = Math.min(best, d);
              bi = i;
            }
          }
        }
    if (bi < 0) return [];
    return [[bi, vus.get(bi)], ...[...vus].filter(([i]) => i !== bi).sort((a, b) => a[1] - b[1])];
  });
  // le découpage en cours d'eau suit les noms des stations, et le tri des stations suit le découpage : deux passages
  const decouper = (accroche) => coursEau(tr, index, len, riv.rows, accroche, cols.nom);
  const libelles = riv.rows.map((r) => r[cols.nom]);
  let accroche = portee.map((l) => l[0]?.[0] ?? -1);
  for (let passage = 0; passage < 2; passage++) {
    const { coursDe } = decouper(accroche);
    const proches = portee.map((l) => l.filter(([i], k) => l.findIndex(([j]) => coursDe[j] === coursDe[i]) === k));
    accroche = rattacherParNom(tr, len, coursDe, proches, libelles);
  }
  const { cours, coursDe } = decouper(accroche);
  const out = tr.map((t, i) => [t[4], t[2], t[3], Math.round(len[i] * 10) / 10, coursDe[i]]);
  for (const k of RIV_KEYS) {
    const iMoy = c.indexOf(`${k}_moy`);
    const iN = c.indexOf(`${k}_n`);
    const sum = new Float64Array(n);
    const cnt = new Uint16Array(n);
    const parCours = new Map();
    if (iMoy >= 0 && iN >= 0)
      riv.rows.forEach((r, s) => {
        const bi = accroche[s];
        if (bi < 0 || !r[iN] || typeof r[iMoy] !== "number") return;
        sum[bi] += r[iMoy] / RIV_REFS[k];
        cnt[bi]++;
        const ci = coursDe[bi];
        const a = parCours.get(ci) ?? [0, 0, 0];
        a[0]++;
        a[1] += r[iMoy];
        if (r[iMoy] > RIV_REFS[k]) a[2]++;
        parCours.set(ci, a);
      });
    for (const [ci, [nb, tot, over]] of parCours) cours[ci][k] = [nb, Math.round((tot / nb) * 1000) / 1000, over];
    // propagation le long du réseau : la station la plus proche (Dijkstra multi-sources, tas simple), d'abord sans
    // quitter le cours d'eau, puis d'un cours à l'autre pour ce qui reste. Un affluent ne colore jamais un cours
    // d'eau au débit plus de deux fois supérieur : il n'y pèse presque rien.
    const dist = new Float64Array(n).fill(Infinity);
    const val = new Float64Array(n).fill(-1);
    const heap = [];
    const push = (d, i) => {
      heap.push([d, i]);
      let j = heap.length - 1;
      while (j > 0) {
        const p = (j - 1) >> 1;
        if (heap[p][0] <= heap[j][0]) break;
        [heap[p], heap[j]] = [heap[j], heap[p]];
        j = p;
      }
    };
    const pop = () => {
      const top = heap[0];
      const last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        let j = 0;
        for (;;) {
          const l = 2 * j + 1, r = l + 1;
          let m = j;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === j) break;
          [heap[m], heap[j]] = [heap[j], heap[m]];
          j = m;
        }
      }
      return top;
    };
    for (let i = 0; i < n; i++)
      if (cnt[i]) {
        dist[i] = 0;
        val[i] = sum[i] / cnt[i];
        push(0, i);
      }
    const debitSource = new Float64Array(n); // débit du tronçon qui porte la mesure
    for (let i = 0; i < n; i++) if (cnt[i]) debitSource[i] = tr[i][3];
    const etendre = (permis) => {
      while (heap.length) {
        const [d, i] = pop();
        if (d > dist[i]) continue;
        for (const [j, w] of voisins[i]) {
          const nd = d + w;
          if (nd <= PORTEE_KM && nd < dist[j] && permis(i, j)) {
            dist[j] = nd;
            val[j] = val[i];
            debitSource[j] = debitSource[i];
            push(nd, j);
          }
        }
      }
    };
    etendre((i, j) => coursDe[i] === coursDe[j]);
    const propre = Uint8Array.from(val, (v) => (v >= 0 ? 1 : 0));
    for (let i = 0; i < n; i++) if (propre[i]) push(dist[i], i);
    etendre((i, j) => !propre[j] && tr[j][3] <= 2 * debitSource[i]);
    for (let i = 0; i < n; i++) out[i].push(val[i] < 0 ? -1 : Math.round(val[i] * 1000) / 1000, dist[i] === Infinity ? -1 : Math.round(dist[i]));
  }
  return {
    source: reseau.source,
    url: reseau.url,
    refs: RIV_REFS,
    portee_km: PORTEE_KM,
    colonnes: ["trace", "dist_km", "debit_m3s", "long_km", "cours", ...RIV_KEYS.flatMap((k) => [k, `${k}_km`])],
    troncons: out,
    colonnes_cours: ["nom", "aval", "km", "debit_m3s", "stations", ...RIV_KEYS],
    // pour chaque paramètre : [stations, moyenne, stations au-dessus du repère] ou null
    cours: cours.map((c) => [c.nom, c.aval, c.km, c.debit, c.n, ...RIV_KEYS.map((k) => c[k] ?? null)]),
  };
}

const PREMIER_PALIER = { nno3: 4, ades: 0.002, npfas: 0.002 }; // premier seuil de NAPPES_CREUX (src/lib/papier.ts)
const LOIN_KM = 32; // au-delà, aucun point de mesure assez proche : surface intacte
/**
 * Champ des nappes : moyenne pondérée des 60 points les plus proches, en premiers paliers, à pas régulier en
 * Mercator. Entiers sur 16 bits en base64 : 0 = pas de mesure proche, sinon 1 + valeur / max × 65534.
 */
export function champNappes(d, cle, premier, nx = 360) {
  const [iLon, iLat, iMoy] = ["lon", "lat", `${cle}_moy`].map((k) => d.columns.indexOf(k));
  const emprise = [-5.4, 41.2, 9.8, 51.3];
  const mx = (l) => (l + 180) / 360;
  const my = (l) => 0.5 - Math.log(Math.tan(Math.PI / 4 + (l * Math.PI) / 360)) / (2 * Math.PI);
  const [x0, y0, x1, y1] = [mx(emprise[0]), my(emprise[3]), mx(emprise[2]), my(emprise[1])];
  const ny = Math.round((nx * (y1 - y0)) / (x1 - x0));
  const CASE = 20; // km
  // distances en km de la latitude moyenne, corrigées ensuite de l'échelle locale
  const K = 40075.017 * Math.cos((46.5 * Math.PI) / 180);
  const casier = new Map();
  for (const r of d.rows) {
    if (r[iMoy] == null || r[iLon] == null || r[iLon] < -6 || r[iLon] > 10 || r[iLat] < 41) continue;
    const p = [mx(r[iLon]) * K, my(r[iLat]) * K, r[iMoy]];
    const c = `${Math.floor(p[0] / CASE)},${Math.floor(p[1] / CASE)}`;
    casier.has(c) ? casier.get(c).push(p) : casier.set(c, [p]);
  }
  const v = new Float64Array(nx * ny).fill(-1);
  for (let j = 0; j < ny; j++) {
    const y = y0 + ((y1 - y0) * j) / (ny - 1);
    const e = Math.cos(Math.atan(Math.sinh((0.5 - y) * 2 * Math.PI))) / Math.cos((46.5 * Math.PI) / 180);
    for (let i = 0; i < nx; i++) {
      const [px, py] = [(x0 + ((x1 - x0) * i) / (nx - 1)) * K, y * K];
      const [ci, cj] = [Math.floor(px / CASE), Math.floor(py / CASE)];
      const l = [];
      // on élargit la recherche tant que les 60 plus proches ne sont pas sûrs, sans dépasser 100 km (poids négligeable)
      for (let a = 0; a <= 5; a++) {
        for (let dj = -a; dj <= a; dj++)
          for (let di = -a; di <= a; di += Math.abs(dj) === a ? 1 : 2 * a || 1)
            for (const p of casier.get(`${ci + di},${cj + dj}`) ?? []) l.push([Math.hypot(p[0] - px, p[1] - py) * e, p[2]]);
        if (l.length >= 60) {
          l.sort((p, q) => p[0] - q[0]);
          if (l[59][0] <= a * CASE * e) break;
        }
        if (a === 2 && !l.length) break;
      }
      if (!l.length) continue;
      l.sort((p, q) => p[0] - q[0]);
      const loin = l[0][0];
      if (loin > LOIN_KM) continue;
      const s = Math.max(7, Math.min(28, (l[12] ?? [28])[0]));
      let [sv, sp] = [0, 1e-30];
      for (const [dist, val] of l.slice(0, 60)) {
        const w = Math.exp(-0.5 * (dist / s) ** 2);
        sv += w * val;
        sp += w;
      }
      v[j * nx + i] = (sv / sp / premier) * Math.max(0, Math.min(1, (LOIN_KM - loin) / 16 + 0.5));
    }
  }
  const max = v.reduce((a, b) => Math.max(a, b), 1e-9);
  const q = Uint16Array.from(v, (x) => (x < 0 ? 0 : 1 + Math.round((x / max) * 65534)));
  return { nx, ny, emprise, max: round(max, 5), v: Buffer.from(q.buffer).toString("base64") };
}

const REPERES_NAPPES = { nno3: 50, ades: 0.1, npfas: 0.1 };
const MINI_POINTS = 3; // en dessous, la nappe n'a pas de médiane (ni de couleur)
/** Bilan de chaque nappe : { code: [nom, lon, lat, rayon_km, { polluant: [médiane, points, au-dessus du repère] }] }. */
export function bilanNappes(d, noms) {
  const iM = d.columns.indexOf("masses");
  if (iM < 0) throw new Error("colonne masses absente");
  const v = Object.fromEntries(Object.entries(noms.v).map(([code, l]) => [code, [...l, {}]]));
  for (const [k, repere] of Object.entries(REPERES_NAPPES)) {
    const iMoy = d.columns.indexOf(`${k}_moy`);
    const valeurs = new Map();
    for (const r of d.rows) if (r[iMoy] != null) for (const code of String(r[iM] ?? "").split(" ")) if (v[code]) valeurs.has(code) ? valeurs.get(code).push(r[iMoy]) : valeurs.set(code, [r[iMoy]]);
    for (const [code, l] of valeurs) {
      l.sort((a, b) => a - b);
      const m = (l[(l.length - 1) >> 1] + l[l.length >> 1]) / 2;
      v[code][4][k] = [l.length < MINI_POINTS ? null : round(m, 4), l.length, l.filter((x) => x > repere).length];
    }
  }
  return { source: noms.source, updated: d.updated, debut: d.debut, v };
}

/**
 * Réunit des communes voisines : une limite partagée est parcourue deux fois, en sens opposés, et disparaît.
 * Rend des polygones GeoJSON (un contour, puis ses trous).
 */
export function reunir(polygones) {
  const cle = (p) => `${p[0]},${p[1]}`;
  const aire = (r) => r.reduce((s, p, i) => s + (i ? r[i - 1][0] * p[1] - p[0] * r[i - 1][1] : 0), 0) / 2;
  const suites = new Map(); // sommet → sommets suivants
  for (const poly of polygones)
    poly.forEach((anneau, k) => {
      const sens = aire(anneau) > 0 === (k === 0) ? anneau : [...anneau].reverse(); // contour direct, trous inverses
      for (let i = 1; i < sens.length; i++) {
        const [a, b] = [cle(sens[i - 1]), cle(sens[i])];
        if (a === b) continue;
        const retour = suites.get(b);
        const j = retour ? retour.findIndex((p) => cle(p) === a) : -1;
        if (j >= 0) retour.splice(j, 1);
        else if (suites.has(a)) suites.get(a).push(sens[i]);
        else suites.set(a, [sens[i]]);
      }
    });
  const contours = [];
  const trous = [];
  for (const [de, l] of suites)
    while (l.length) {
      const r = [de.split(",").map(Number)];
      let ici = de;
      for (;;) {
        const n = suites.get(ici)?.pop();
        if (!n) break;
        r.push(n);
        ici = cle(n);
        if (ici === de) break;
      }
      if (ici !== de || r.length < 4) continue;
      (aire(r) > 0 ? contours : trous).push(r);
    }
  const boite = (r) => r.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [Infinity, Infinity, -Infinity, -Infinity]);
  const dedans = (r, [x, y]) => {
    let d = false;
    for (let i = 1; i < r.length; i++) if (r[i][1] > y !== r[i - 1][1] > y && x < ((r[i - 1][0] - r[i][0]) * (y - r[i][1])) / (r[i - 1][1] - r[i][1]) + r[i][0]) d = !d;
    return d;
  };
  const out = contours.map((r) => ({ b: boite(r), a: aire(r), p: [r] })).sort((a, b) => a.a - b.a); // le plus petit qui contient le trou
  for (const t of trous) {
    const m = [(t[0][0] + t[1][0]) / 2, (t[0][1] + t[1][1]) / 2];
    const b = boite(t);
    out.find((o) => o.b[0] <= b[0] && o.b[1] <= b[1] && o.b[2] >= b[2] && o.b[3] >= b[3] && o.a > -aire(t) && dedans(o.p[0], m))?.p.push(t);
  }
  return out.map((o) => o.p);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const sizes = [];
  for (const f of ["eau", "rivieres", "nappes"]) {
    try {
      for (const [k, d] of Object.entries(splitByKey(read(`${f}.json`)))) sizes.push([`${f}-${k}.json`, write(`${f}-${k}.json`, d)]);
    } catch (e) {
      console.warn(`${f}.json ignoré : ${e.message}`);
    }
  }
  // TFA du robinet : tiré du contrôle sanitaire complet (sise.json, scripts/build_sise.py). Tant que la
  // première collecte n'a pas tourné, un fichier vide marqué « absent » évite une erreur de chargement.
  try {
    const d = existsSync(join(root, "sise.json")) ? splitByKey(read("sise.json")).tfa : null;
    const tfa = d ?? { absent: true, source: "", columns: [...BASE, "tfa_max", "tfa_n"], rows: [] };
    delete tfa.france;
    sizes.push(["eau-tfa.json", write("eau-tfa.json", tfa)]);
  } catch (e) {
    console.warn(`sise.json ignoré : ${e.message}`);
  }
  try {
    sizes.push(["robinet.json", write("robinet.json", robinet(read("eau.json"), existsSync(join(root, "sise.json")) ? read("sise.json") : null))]);
  } catch (e) {
    console.warn(`robinet.json ignoré : ${e.message}`);
  }
  try {
    const { carte, extraits } = splitSols(read("sols.json"));
    sizes.push(["sols-carte.json", write("sols-carte.json", carte)]);
    sizes.push(["sols-extraits.json", write("sols-extraits.json", extraits)]);
  } catch (e) {
    console.warn(`sols.json ignoré : ${e.message}`);
  }
  try {
    if (existsSync(join(root, "geo", "reseau.json"))) sizes.push(["reseau.json", write("reseau.json", reseauCarte(read("geo/reseau.json"), read("rivieres.json")))]);
  } catch (e) {
    console.warn(`réseau hydrographique ignoré : ${e.message}`);
  }
  try {
    const { v } = read("radon.json");
    const communes = read("geo/communes.geojson").features;
    const de = (min) => communes.filter((f) => f.geometry && v[f.properties.code_insee] >= min).flatMap((f) => (f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates));
    const features = [2, 3].flatMap((c) => reunir(de(c)).map((coordinates) => ({ type: "Feature", properties: { c }, geometry: { type: "Polygon", coordinates } })));
    sizes.push(["plateaux-radon.json", write("plateaux-radon.json", { type: "FeatureCollection", features })]);
  } catch (e) {
    console.warn(`plateaux du radon ignorés : ${e.message}`);
  }
  try {
    const nappes = read("nappes.json");
    for (const [k, premier] of Object.entries(PREMIER_PALIER)) sizes.push([`creux-${k}.json`, write(`creux-${k}.json`, champNappes(nappes, k, premier))]);
  } catch (e) {
    console.warn(`nappes creusées ignorées : ${e.message}`);
  }
  try {
    sizes.push(["masses.json", write("masses.json", bilanNappes(read("nappes.json"), read("geo/nappes-noms.json")))]);
  } catch (e) {
    console.warn(`nappes nommées ignorées : ${e.message}`);
  }
  try {
    // une source absente ou illisible laisse les autres en place
    const lire = (f) => {
      try {
        return read(`${f}.json`);
      } catch {
        return null;
      }
    };
    const cases = casesAutour(Object.fromEntries(["seveso", "industrie", "plastique", "datacenters", "sols", "sis", "rivieres", "nappes", "steu", "dechets", "radio", "baignade", "stations"].map((f) => [f, lire(f)])));
    rmSync(join(out, "autour"), { recursive: true, force: true });
    mkdirSync(join(out, "autour"), { recursive: true });
    const total = Object.entries(cases).reduce((n, [c, d]) => n + write(join("autour", `${c}.json`), d), 0);
    sizes.push([`autour (${Object.keys(cases).length} cases)`, total]);
  } catch (e) {
    console.warn(`proximité ignorée : ${e.message}`);
  }
  console.log(sizes.map(([f, s]) => `${f} ${Math.round(s / 1024)} Ko`).join(" · "));
}
