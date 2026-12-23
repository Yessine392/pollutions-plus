// « Quelle commune contient ce point ? » lu dans les tuiles vectorielles du site (geo/communes, zoom 8, contours
// à une trentaine de mètres près). Les colonnes dessinées de près prennent leur valeur ici, sans passer par la
// carte : MapLibre ne rend ses entités que pour ce qu'il a déjà dessiné à l'écran.

export const Z_TUILES = 8;
const CASES = 32; // la tuile est quadrillée pour ne tester que les communes voisines

type Commune = { id: number; anneaux: Int32Array[]; boite: [number, number, number, number] };
export type TuileCommunes = { etendue: number; cases: Commune[][] };

/** Lecture minimale du format Mapbox Vector Tile : la couche « commune », identifiants et contours. */
export function lireTuile(b: Uint8Array): TuileCommunes {
  let p = 0;
  const varint = () => {
    let [v, m] = [0, 1];
    for (;;) {
      // tuile coupée en route : sans cet arrêt, la lecture tournerait sans fin et figerait la page
      if (p >= b.length) throw new Error("tuile incomplète");
      const o = b[p++];
      v += (o & 127) * m;
      if (o < 128) return v;
      m *= 128;
    }
  };
  /** Parcourt les champs d'un message ; `lire` avance `p` ou renvoie false pour passer. */
  const champs = (fin: number, lire: (n: number, type: number, fin: number) => boolean) => {
    while (p < fin) {
      const c = varint();
      const type = c & 7;
      const long = type === 2 ? varint() : 0;
      const f = p + long;
      const lu = lire(c >> 3, type, f);
      if (type === 2) p = f;
      else if (!lu) {
        if (type === 0) varint();
        else p += type === 1 ? 8 : 4;
      }
    }
  };
  const communes: Commune[] = [];
  let etendue = 4096;
  const entite = (fin: number) => {
    let id = 0;
    const anneaux: Int32Array[] = [];
    champs(fin, (n, type, f) => {
      if (n === 1 && type === 0) {
        id = varint();
        return true;
      }
      if (n !== 4) return false;
      let [x, y] = [0, 0];
      let a: number[] = [];
      const zz = () => {
        const v = varint();
        return v % 2 ? -(v + 1) / 2 : v / 2;
      };
      while (p < f) {
        const c = varint();
        const op = c & 7;
        if (op === 7) {
          if (a.length > 5) anneaux.push(Int32Array.from(a));
          a = [];
          continue;
        }
        for (let k = c >> 3; k > 0; k--) {
          x += zz();
          y += zz();
          a.push(x, y);
        }
      }
      return true;
    });
    if (!id || !anneaux.length) return;
    const boite: Commune["boite"] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const a of anneaux)
      for (let i = 0; i < a.length; i += 2) {
        boite[0] = Math.min(boite[0], a[i]);
        boite[1] = Math.min(boite[1], a[i + 1]);
        boite[2] = Math.max(boite[2], a[i]);
        boite[3] = Math.max(boite[3], a[i + 1]);
      }
    communes.push({ id, anneaux, boite });
  };
  champs(b.length, (n, _t, fin) => {
    if (n !== 3) return false;
    champs(fin, (k, type, f) => {
      if (k === 5 && type === 0) {
        etendue = varint();
        return true;
      }
      if (k === 2) entite(f);
      return false;
    });
    return true;
  });
  const cases: Commune[][] = Array.from({ length: CASES * CASES }, () => []);
  const borne = (v: number) => Math.max(0, Math.min(CASES - 1, Math.floor((v / etendue) * CASES)));
  for (const c of communes)
    for (let j = borne(c.boite[1]); j <= borne(c.boite[3]); j++) for (let i = borne(c.boite[0]); i <= borne(c.boite[2]); i++) cases[j * CASES + i].push(c);
  return { etendue, cases };
}

/** Identifiant de la commune en ce point de la tuile (0 à 1), 0 en mer ou à l'étranger. */
export function communeDans(t: TuileCommunes, u: number, v: number): number {
  const [x, y] = [u * t.etendue, v * t.etendue];
  const l = t.cases[Math.min(CASES - 1, Math.floor(v * CASES)) * CASES + Math.min(CASES - 1, Math.floor(u * CASES))];
  for (const c of l) {
    const [o, n, e, s] = c.boite;
    if (x < o || x > e || y < n || y > s) continue;
    let dedans = false;
    for (const a of c.anneaux)
      for (let i = 0, j = a.length - 2; i < a.length; j = i, i += 2) {
        if (a[i + 1] > y !== a[j + 1] > y && x < ((a[j] - a[i]) * (y - a[i + 1])) / (a[j + 1] - a[i + 1]) + a[i]) dedans = !dedans;
      }
    if (dedans) return c.id;
  }
  return 0;
}

const tuiles = new Map<number, TuileCommunes | null | "attente">();
const COTE = 2 ** Z_TUILES;

async function charger(x: number, y: number): Promise<TuileCommunes | null> {
  const r = await fetch(`/data/geo/communes/${Z_TUILES}/${x}/${y}.pbf`);
  if (r.status === 404) return null; // pleine mer : la tuile n'existe pas
  if (!r.ok) throw new Error(String(r.status));
  let b = new Uint8Array(await r.arrayBuffer());
  // le serveur annonce d'ordinaire la compression et le navigateur l'a déjà défaite
  if (b[0] === 0x1f && b[1] === 0x8b) b = new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
  return lireTuile(b);
}

/** Commune en ce point Mercator ; undefined tant que sa tuile n'est pas lue (`arrivee` prévient alors). */
export function communeEn(mx: number, my: number, arrivee: () => void): number | undefined {
  const [fx, fy] = [mx * COTE, my * COTE];
  const [x, y] = [Math.floor(fx), Math.floor(fy)];
  if (!(x >= 0 && y >= 0 && x < COTE && y < COTE)) return 0;
  const cle = y * COTE + x;
  const t = tuiles.get(cle);
  if (t === undefined) {
    tuiles.set(cle, "attente");
    charger(x, y)
      .then((d) => {
        tuiles.set(cle, d);
        arrivee();
      })
      .catch(() => {
        // réseau coupé : nouvel essai au prochain mouvement, pas en boucle
        setTimeout(() => tuiles.delete(cle), 4000);
      });
    return undefined;
  }
  if (t === "attente") return undefined;
  return t ? communeDans(t, fx - x, fy - y) : 0;
}
