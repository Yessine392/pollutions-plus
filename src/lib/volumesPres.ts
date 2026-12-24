// Les cartes en volume, de près : ce qu'il faut dessiner quand les rendus calculés d'avance s'effacent
// (zoom 7,6 à 8,4) et jusqu'au zoom le plus fort. Formes et tailles : volumes.ts ; dessin : volumeLayer.ts.
import * as maplibregl from "maplibre-gl";
import type { Map as MLMap } from "maplibre-gl";
import { communeEn } from "./communesTuiles.ts";
import { mercX, mercY } from "./flowLayer.ts";
import { ARTIF_BLOCS, BILLES, NAPPES_CREUX, NAPPES_EAU, PEST_PAPIER, PEST_SOMBRE, ZOOM_COLONNES, type NappeKey } from "./papier.ts";
import { encrePapier } from "./pollutants.ts";
import { type Repere, kmParUnite, repereEn } from "./repere.ts";
import { type Releve, cleBaignade, ligneBaignade } from "./releves.ts";
import { BAIGNADE_Q, ROCCH_CLASSES, STEU_ETATS, comCode, ligneSteu, rocchClass, rocchRatio, type PointsData, type RocchData, type SteuData, steuEtat } from "./territoire.ts";
import { type Lot, type VolumeLayer } from "./volumeLayer.ts";
import { TRAMES, ZOOM_PRES, anneaux, blocs, caseEn, casesDans, centreCase, croissance, empiler, empriseKm, grouper, hautPesticides, lisse, niveau, pxParKm, rgb, sondes, tassement, teinteRampe, type Trame } from "./volumes.ts";

type Rgb = [number, number, number];
type Valeur = { terre: boolean; v: number | null };
type VueCases = {
  genre: "cases";
  /** change quand les données ou la couche changent */
  source: object;
  trame: Trame;
  valeurs: Map<string, number>;
  /** hauteur (unités de `haut`) et couleur d'une case */
  dresser(v: number | null, i: number, j: number): { h: number; c: Rgb };
  /** pixels par unité de hauteur, à ce zoom */
  haut(zoom: number, pxKm: number): number;
  etages: boolean;
  jeu: number;
};
type VuePoints = {
  genre: "points";
  source: object;
  /** les volumes à ce niveau de zoom entier */
  lots(niveau: number): Lot[];
  /** les niveaux se ressemblent-ils ? (sinon la carte se recompose à chaque zoom entier) */
  parNiveau?: boolean;
  bulle?(cle: unknown): string;
  /** la fiche à ouvrir au clic sur ce volume */
  releve?(cle: unknown): Releve;
};
export type VuePres = VueCases | VuePoints;

const opacite = (z: number) => lisse(ZOOM_PRES[0], 8, z);
const TAN30 = Math.tan(Math.PI / 6);
const PASSAGE_MS = 420;

/** Un volume, dans l'ordre des nombres attendus par VolumeLayer. */
const volume = (x: number, y: number, r: number, h: number, c: Rgb, o: { dx?: number; dy?: number; angle?: number; h0?: number; c0?: Rgb } = {}) => [x, y, o.dx ?? 0, o.dy ?? 0, r, o.angle ?? 0, o.h0 ?? h, h, ...(o.c0 ?? c), ...c];

export function vuePesticides(valeurs: Map<string, number>): VueCases {
  const clair = encrePapier();
  const rampe = clair ? PEST_PAPIER : PEST_SOMBRE;
  const vide = rgb(clair ? "#D8D4CC" : "#232A36");
  return {
    genre: "cases",
    source: valeurs,
    trame: TRAMES.pesticides,
    valeurs,
    dresser: (v) => ({ h: hautPesticides(v ?? 0), c: v == null ? vide : teinteRampe(rampe, v) }),
    haut: (z, pxKm) => pxKm * TAN30 * tassement(z, 0.95),
    etages: false,
    jeu: 0.975,
  };
}
export function vueArtif(valeurs: Map<string, number>): VueCases {
  const rampe = { seuils: ARTIF_BLOCS.seuils, couleurs: ARTIF_BLOCS[encrePapier() ? "papier" : "sombre"] };
  return {
    genre: "cases",
    source: valeurs,
    trame: TRAMES.artif,
    valeurs,
    dresser: (v, i, j) => ({ h: blocs(v ?? 0, i, j), c: teinteRampe(rampe, v ?? 0) }),
    haut: (z, pxKm) => 6 * pxKm * TAN30 * tassement(z, 0.7),
    etages: true,
    jeu: 0.9,
  };
}

const points = (l: { x: number; y: number; d: number[] }[]) => new Float64Array(l.sort((a, b) => a.y - b.y).flatMap((p) => p.d));
const taille = (parZoom?: number) => (z: number) => ({ rayon: croissance(z, parZoom), haut: croissance(z, parZoom) });

export function vueBaignade(d: PointsData, bulle: (i: number) => string): VuePoints {
  const [iLon, iLat, iQ] = ["lon", "lat", "qualite"].map((k) => d.columns.indexOf(k));
  const rayon = [8.4, 14, 11.6, 9.8, 9.8]; // les moins bonnes, plus grosses, comme dans le rendu
  const l = d.rows.map((r, i) => {
    const q = Number(r[iQ]);
    const [x, y] = [mercX(r[iLon] as number), mercY(r[iLat] as number)];
    return { i, x, y, d: volume(x, y, rayon[q] ?? 9, (rayon[q] ?? 9) * 0.9, rgb(q ? BAIGNADE_Q[q].color : "#F4F1EA")) };
  });
  return {
    genre: "points",
    source: d,
    bulle: (c) => bulle(c as number),
    releve: (c) => {
      const { insee, nom } = ligneBaignade(d, c as number);
      return { quoi: "baignade", cle: cleBaignade(insee, nom) };
    },
    lots: () => [{ forme: "boule", echelle: taille(), donnees: points(l), cles: l.map((p) => p.i) }],
  };
}

export function vueLittoral(d: RocchData, bulle: (i: number) => string): VuePoints {
  const l = d.rows.map((r, i) => ({ i, x: mercX(r[2]), y: mercY(r[3]), part: rocchRatio(d, r[6]) })).sort((a, b) => a.y - b.y);
  const mesures = l.filter((p) => p.part != null);
  return {
    genre: "points",
    source: d,
    bulle: (c) => bulle(c as number),
    releve: (c) => ({ quoi: "littoral", cle: d.rows[c as number][0] }),
    lots: () => [
      {
        // sans maximum comparable : une perle grise, pas une éprouvette vide qui se lirait « rien trouvé »
        forme: "boule",
        echelle: taille(1.1),
        donnees: new Float64Array(l.filter((p) => p.part == null).flatMap((p) => volume(p.x, p.y, 5.5, 5, rgb("#8a94a3")))),
        cles: l.filter((p) => p.part == null).map((p) => p.i),
      },
      {
        forme: "tube",
        // la hauteur du verre est la même partout : c'est le maximum autorisé
        echelle: (z) => ({ rayon: 27 - 6 * lisse(ZOOM_PRES[0], 9.5, z), haut: 235 - 75 * lisse(ZOOM_PRES[0], 9.5, z) }),
        donnees: new Float64Array(mesures.flatMap((p) => volume(p.x, p.y, 1, 1, rgb(ROCCH_CLASSES[rocchClass(p.part)].color), { angle: Math.min(1, p.part!) }))),
        cles: mesures.map((p) => p.i),
      },
    ],
  };
}

/** Un bassin par station : même rayon que dans le rendu au zoom 7,6 (scripts/rendus/steu.py), sur sa place exacte. */
export function vueSteu(d: SteuData, bulle: (i: number) => string): VuePoints {
  const teintes = STEU_ETATS.map((e) => rgb(e.color));
  const l = d.rows
    .map((_, i) => {
      const s = ligneSteu(d, i);
      const [x, y] = [mercX(s.lon), mercY(s.lat)];
      const r = Math.max(6.6, 0.6 * Math.cbrt(s.charge ?? s.capacite));
      // la passerelle d'un décanteur tourne : son angle n'est pas une donnée, il évite seulement un motif répété
      return { i, r, d: volume(x, y, r, 1.5 + r * 0.12, teintes[steuEtat(s)], { angle: (i * 2.399963) % (2 * Math.PI) }) };
    })
    .sort((a, b) => b.r - a.r); // les petits bassins passent devant les grands
  return {
    genre: "points",
    source: d,
    bulle: (c) => bulle(c as number),
    releve: (c) => ({ quoi: "steu", cle: ligneSteu(d, c as number).code }),
    lots: () => [{ forme: "bassin", echelle: taille(1.1), donnees: new Float64Array(l.flatMap((p) => p.d)), cles: l.map((p) => p.i) }],
  };
}

type Tableau = { columns: string[]; rows: (string | number | null)[][] };
export function vueNappes(d: Tableau, k: NappeKey, repere: number, bulle: (ligne: Tableau["rows"][number]) => string): VuePoints {
  const c = d.columns;
  const [iLon, iLat, iMax, iN] = ["lon", "lat", `${k}_max`, `${k}_n`].map((x) => c.indexOf(x));
  const teintes = NAPPES_CREUX[encrePapier() ? "papier" : "sombre"].slice(1).map(rgb);
  const seuils = NAPPES_CREUX.seuils[k];
  const l = d.rows
    .filter((r) => r[iN])
    .map((r) => {
      const v = (r[iMax] as number) ?? 0;
      const [x, y] = [mercX(r[iLon] as number), mercY(r[iLat] as number)];
      const trop = v > repere;
      const rayon = trop ? Math.min(16, 7 * (v / repere) ** 0.5) : 4.6;
      const palier = seuils.filter((s) => v > s).length;
      return { r, x, y, trop, d: volume(x, y, rayon, rayon * 0.9, trop ? rgb(NAPPES_CREUX.perle) : palier ? teintes[palier - 1] : rgb("#FFFFFF")) };
    });
  return {
    genre: "points",
    source: l,
    bulle: (r) => bulle(r as Tableau["rows"][number]),
    releve: (r) => ({ quoi: "nappe", cle: String((r as Tableau["rows"][number])[0]) }),
    lots: () =>
      [false, true].map((trop) => {
        const lot = l.filter((p) => p.trop === trop);
        const donnees = points(lot); // trie le lot du nord au sud : les clés suivent
        return { forme: "boule" as const, echelle: taille(1.14), donnees, cles: lot.map((p) => p.r) };
      }),
  };
}

/** Un puits de près ; un groupe de points se montre par sa médiane, et sa fiche est celle de son point médian. */
export type Puits = { nom: string; mediane: number; n: number; au_dessus: number; code: string };
type PointNappe = { x: number; y: number; r: Tableau["rows"][number]; moy: number };
const pointsMoyens = (d: Tableau, k: NappeKey): PointNappe[] => {
  const [iLon, iLat, iMoy, iN] = ["lon", "lat", `${k}_moy`, `${k}_n`].map((x) => d.columns.indexOf(x));
  return d.rows.flatMap((r) => (r[iN] && r[iMoy] != null ? [{ x: mercX(r[iLon] as number), y: mercY(r[iLat] as number), r, moy: r[iMoy] as number }] : []));
};
const teinteMoyenne = (k: NappeKey) => {
  const [teintes, seuils] = [NAPPES_EAU[encrePapier() ? "papier" : "sombre"].map(rgb), NAPPES_CREUX.seuils[k]];
  return (v: number) => teintes[seuils.filter((s) => v >= s).length];
};
/** À partir de ce zoom, chaque point de mesure a son propre puits, même quand plusieurs partagent la même place. */
export const ZOOM_CHACUN = 11;

export function vuePuits(d: Tableau, k: NappeKey, repere: number, bulle: (p: Puits) => string): VuePoints {
  const l = pointsMoyens(d, k);
  const iMax = d.columns.indexOf(`${k}_max`);
  const teinte = teinteMoyenne(k);
  const faits = new Map<number, Lot[]>();
  return {
    genre: "points",
    source: l,
    parNiveau: true,
    bulle: (p) => bulle(p as Puits),
    releve: (p) => ({ quoi: "nappe", cle: (p as Puits).code }),
    lots(n) {
      const deja = faits.get(n);
      if (deja) return deja;
      const donnees: number[] = [];
      const cles: Puits[] = [];
      const poser = (x: number, y: number, m: PointNappe[], [dx, dy] = [0, 0]) => {
        const tri = [...m].sort((a, b) => a.moy - b.moy);
        const [bas, haut] = [tri[(tri.length - 1) >> 1], tri[tri.length >> 1]];
        const mediane = (bas.moy + haut.moy) / 2;
        // la part remplie passe par l'angle ; la hauteur, la même partout, est la profondeur d'un puits vide
        donnees.push(...volume(x, y, 1, 1, teinte(mediane), { dx, dy, angle: mediane / repere }));
        cles.push({ nom: String(bas.r[1]).split(" · ")[0], mediane, n: m.length, au_dessus: m.filter((p) => Number(p.r[iMax] ?? 0) > repere).length, code: String(bas.r[0]) });
      };
      // au passage de relais, l'écart entre deux puits est celui du rendu
      for (const g of grouper(l, (n < 8 ? 42 : 58) / (512 * 2 ** n))) {
        if (n < ZOOM_CHACUN) poser(g.x, g.y, g.membres);
        else {
          const places = anneaux(g.membres.length, 2.6).sort((a, b) => b[1] - a[1]);
          g.membres.forEach((m, i) => poser(g.x, g.y, [m], places[i]));
        }
      }
      const lots: Lot[] = [{ forme: "puits", echelle: (z) => ({ rayon: 20.5 * croissance(z, 1.07), haut: 20.5 * croissance(z, 1.07) * 1.14 }), donnees: new Float64Array(donnees), cles }];
      faits.set(n, lots);
      return lots;
    },
  };
}

/** Points de mesure posés sur les nappes nommées : ils ont la couleur qu'aurait l'eau s'ils étaient seuls. */
export function vueMasses(d: Tableau, k: NappeKey, repere: number, bulle: (ligne: Tableau["rows"][number]) => string): VuePoints {
  const teinte = teinteMoyenne(k);
  const l = pointsMoyens(d, k).map((p) => ({ ...p, d: volume(p.x, p.y, p.moy > repere ? 8 : 5.4, p.moy > repere ? 7.2 : 4.9, teinte(p.moy)) }));
  // absents au passage de relais, comme sur l'image, puis ils sortent de l'eau
  const echelle = (z: number) => {
    const t = lisse(8, 9, z);
    const e = t < 0.3 ? 0 : t * croissance(z, 1.12); // plus petites, elles ne seraient que des grains
    return { rayon: e, haut: e };
  };
  return {
    genre: "points",
    source: l,
    bulle: (r) => bulle(r as Tableau["rows"][number]),
    releve: (r) => ({ quoi: "nappe", cle: String((r as Tableau["rows"][number])[0]) }),
    lots: () => {
      const donnees = points(l); // trie du nord au sud : les clés suivent
      return [{ forme: "boule", echelle, donnees, cles: l.map((p) => p.r) }];
    },
  };
}

export function vueBilles(accidents: GeoJSON.FeatureCollection, bulle: (p: Record<string, string | number>) => string): VuePoints {
  const lieux = new Map<string, { x: number; y: number; acc: Record<string, string | number>[] }>();
  for (const f of accidents.features) {
    const p = f.properties as Record<string, string | number>;
    // le lieu publié, sans la spirale qui sépare les points de la carte ordinaire
    const [lon, lat] = [Number(p.lon), Number(p.lat)];
    const cle = `${lon},${lat}`;
    const l = lieux.get(cle);
    if (l) l.acc.push(p);
    else lieux.set(cle, { x: mercX(lon), y: mercY(lat), acc: [p] });
  }
  const teintes = BILLES[encrePapier() ? "papier" : "sombre"].map(rgb);
  const faits = new Map<number, Lot[]>();
  return {
    genre: "points",
    source: accidents,
    parNiveau: true,
    bulle: (p) => bulle(p as Record<string, string | number>),
    lots(n) {
      const deja = faits.get(n);
      if (deja) return deja;
      const d: number[] = [];
      const cles: unknown[] = [];
      for (const g of grouper([...lieux.values()], 46 / (512 * 2 ** n))) {
        const acc = g.membres.flatMap((m) => m.acc);
        for (const b of empiler(acc.map((a) => Number(a.gravite)))) {
          d.push(...volume(g.x, g.y, b.r, b.z, teintes[Number(acc[b.k].gravite)], { dx: b.dx, dy: b.dy }));
          cles.push(acc[b.k]);
        }
      }
      const lots: Lot[] = [{ forme: "boule", echelle: taille(1.09), donnees: new Float64Array(d), cles }];
      faits.set(n, lots);
      return lots;
    },
  };
}

export class VolumesPres {
  private readonly map: MLMap;
  private readonly couche: VolumeLayer;
  private vue: VuePres | null = null;
  private lus = new Map<string, Valeur>();
  private niv = -1;
  private avant = -1; // niveau d'où viennent les colonnes pendant une transition
  private fin = 0;
  private emprise: [number, number, number, number] | null = null;
  private repere: Repere | null = null;
  private demande = 0;
  private popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: "pp-popup", offset: 14, maxWidth: "320px" });
  private survol = false;

  constructor(map: MLMap, couche: VolumeLayer) {
    this.map = map;
    this.couche = couche;
    map.on("move", this.demander);
    map.on("resize", this.demander);
    let image = 0;
    let point: maplibregl.Point | null = null;
    const quitter = () => {
      this.couche.viser(null);
      if (!this.survol) return;
      this.survol = false;
      this.popup.remove();
      map.getCanvas().style.cursor = "";
    };
    map.on("mousemove", (e) => {
      if (!this.vue) return;
      point = e.point;
      image ||= requestAnimationFrame(() => {
        image = 0;
        const v = point && !map.isMoving() ? this.sous(point) : null;
        this.couche.viser(v);
        const html = v && this.vue?.genre === "points" && v.cle !== undefined && this.vue.bulle ? this.vue.bulle(v.cle) : "";
        if (!html || !point) return quitterBulle();
        this.survol = true;
        map.getCanvas().style.cursor = "pointer";
        this.popup.setLngLat(map.unproject(point)).setHTML(html).addTo(map);
      });
    });
    const quitterBulle = () => {
      if (this.survol) {
        this.survol = false;
        this.popup.remove();
        map.getCanvas().style.cursor = "";
      }
    };
    map.on("mouseout", quitter);
    map.on("movestart", quitter);
  }

  /** Change ce qui est dessiné de près ; null : rien. */
  montrer(v: VuePres | null) {
    if (v?.source === this.vue?.source && v?.genre === this.vue?.genre) return;
    this.vue = v;
    this.lus.clear();
    this.niv = this.avant = -1;
    this.emprise = null;
    this.popup.remove();
    this.survol = false;
    this.couche.setLots([], opacite);
    this.demander();
  }
  get actif() {
    return this.vue !== null && this.map.getZoom() >= ZOOM_COLONNES;
  }
  /** Fiche que montre un volume, s'il en a une. */
  releve(v: { cle?: unknown } | null): Releve | null {
    return v?.cle !== undefined && this.vue?.genre === "points" ? (this.vue.releve?.(v.cle) ?? null) : null;
  }
  /** Volume sous un point de l'écran, avec l'endroit de la carte où il est posé. */
  sous(p: { x: number; y: number }) {
    return this.actif ? this.couche.toucher(p.x, p.y) : null;
  }

  private demander = () => {
    if (!this.vue || this.demande) return;
    this.demande = requestAnimationFrame(() => {
      this.demande = 0;
      this.composer();
    });
  };

  private composer() {
    const { vue, map } = this;
    if (!vue) return;
    const z = map.getZoom();
    if (z < ZOOM_PRES[0] - 0.2) return;
    if (vue.genre === "points") {
      const n = vue.parNiveau ? Math.floor(z) : 0;
      if (n === this.niv) return;
      this.niv = n;
      this.couche.setLots(vue.lots(n), opacite, 0);
      return;
    }
    const c = map.getCenter();
    const repere = repereEn(c.lng, c.lat);
    const pxKm = pxParKm(z, kmParUnite(c.lat));
    const n = niveau(vue.trame, pxKm);
    const b = map.getBounds();
    const ecran: [number, number, number, number] = [mercX(b.getWest()), mercY(b.getNorth()), mercX(b.getEast()), mercY(b.getSouth())];
    const meme = repere.id === this.repere?.id && n === this.niv;
    const e = this.emprise;
    if (meme && e && ecran[0] >= e[0] && ecran[1] >= e[1] && ecran[2] <= e[2] && ecran[3] <= e[3]) return;
    const change = n !== this.niv && this.niv >= 0 && repere.id === this.repere?.id;
    if (repere.id !== this.repere?.id) this.lus.clear();
    if (change) {
      this.avant = this.niv;
      this.fin = performance.now() + PASSAGE_MS;
    } else if (performance.now() > this.fin) this.avant = -1;
    this.repere = repere;
    this.niv = n;
    // un quart d'écran de marge : un petit déplacement ne recalcule rien
    const [mx, my] = [(ecran[2] - ecran[0]) * 0.25, (ecran[3] - ecran[1]) * 0.25];
    const large: typeof ecran = [ecran[0] - mx, ecran[1] - my, ecran[2] + mx, ecran[3] + my];
    if (this.lus.size > 60_000) this.lus.clear();
    const { donnees, complet } = this.dresser(vue, repere, n, empriseKm(repere, large, vue.trame.largeur / 2 ** n, 130 / pxKm));
    // des tuiles de communes manquent encore : elles rappelleront
    this.emprise = complet ? large : null;
    const lat = c.lat;
    this.couche.setLots(
      [
        {
          forme: "prisme",
          faces: vue.trame.forme === "hexa" ? 6 : 4,
          donnees,
          echelle: (zoom) => {
            const haut = vue.haut(zoom, pxParKm(Math.min(zoom, ZOOM_PRES[1]), kmParUnite(lat)));
            return { rayon: 512 * 2 ** zoom, haut, etage: vue.etages ? haut : 0 };
          },
        },
      ],
      opacite,
      change ? PASSAGE_MS : undefined,
    );
  }

  private lire(vue: VueCases, r: Repere, n: number, i: number, j: number): Valeur | null {
    const cle = `${n}/${i}/${j}`;
    const deja = this.lus.get(cle);
    if (deja) return deja;
    const [x, y] = centreCase(vue.trame, n, i, j);
    let [terre, vus, somme, nb] = [0, 0, 0, 0];
    let attend = false;
    for (const [a, b] of sondes(vue.trame, n, x, y)) {
      const id = communeEn(...r.depuis(a, b), this.arrivee);
      vus++;
      if (id === undefined) attend = true;
      else if (id) {
        terre++;
        const v = vue.valeurs.get(comCode(id));
        if (v != null) {
          somme += v;
          nb++;
        }
      }
    }
    if (attend) return null;
    const v = { terre: terre / vus >= 0.45, v: nb ? somme / nb : null };
    this.lus.set(cle, v);
    return v;
  }
  private arrivee = () => {
    this.emprise = null;
    this.demander();
  };

  private dresser(vue: VueCases, r: Repere, n: number, emprise: [number, number, number, number]) {
    const d: number[] = [];
    let complet = true;
    const { trame } = vue;
    const rayon = (trame.largeur / 2 ** n / (trame.forme === "hexa" ? Math.sqrt(3) : Math.SQRT2)) * (vue.jeu - 0.012 * n);
    for (const c of casesDans(trame, n, emprise)) {
      const l = this.lire(vue, r, n, c.i, c.j);
      if (!l) complet = false;
      if (!l?.terre) continue;
      const ici = vue.dresser(l.v, c.i, c.j);
      let de = ici;
      if (this.avant >= 0) {
        // la colonne part de celle qui occupait sa place au niveau précédent
        const [i, j] = caseEn(trame, this.avant, c.x, c.y);
        const p = this.lus.get(`${this.avant}/${i}/${j}`);
        if (p?.terre) de = vue.dresser(p.v, i, j);
      }
      if (ici.h <= 0 && de.h <= 0) continue;
      const [x, y] = r.depuis(c.x, c.y);
      const [x1, y1] = r.depuis(c.x + 1, c.y);
      d.push(...volume(x, y, rayon * Math.hypot(x1 - x, y1 - y), ici.h, ici.c, { angle: trame.angle + Math.atan2(y - y1, x1 - x), h0: de.h, c0: de.c }));
    }
    return { donnees: new Float64Array(d), complet };
  }
}

/** Longitude et latitude du pied d'un volume. */
export const piedSurCarte = (map: MLMap, pied: { x: number; y: number }) => map.unproject([pied.x, pied.y]);
