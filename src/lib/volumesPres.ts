// Les cartes en volume, de près : ce qu'il faut dessiner quand les rendus calculés d'avance s'effacent
// (zoom 7,6 à 8,4) et jusqu'au zoom le plus fort. Formes et tailles : volumes.ts ; dessin : volumeLayer.ts.
import * as maplibregl from "maplibre-gl";
import type { Map as MLMap } from "maplibre-gl";
import { communeEn } from "./communesTuiles.ts";
import { INCLINAISON, RAYON_CHEMINEE, couleursDechets, hauteurCheminee, ligneDechets, parPeriode, quantite, rayonButte, terrasses, type DechetsData } from "./dechets.ts";
import { mercX, mercY } from "./flowLayer.ts";
import { MEDIC_CLASSES, MEDIC_NC, type MedicData, ligneMedic, medicClass, plaquette } from "./medicaments.ts";
import { GES_SECTEURS, bouquet, mailleGes, rayonBallon, type GesData, type GesDep, type GesEpci } from "./ges.ts";
import { ARTIF_BLOCS, BILLES, NAPPES_CREUX, NAPPES_EAU, bulleObjet, PEST_PAPIER, PEST_SOMBRE, ZOOM_COLONNES, type NappeKey } from "./papier.ts";
import { OBJETS, eventail, planche, type PlagesData, type RenduPlages, lignePlage } from "./plages.ts";
import { type Commune, type Groupe, numero, rassembler, tailleMaison } from "./maison.ts";
import { encrePapier } from "./pollutants.ts";
import { regrouperAlgues } from "./algues.ts";
import { type Repere, kmParUnite, repereEn } from "./repere.ts";
import { type Releve, cleBaignade, ligneBaignade } from "./releves.ts";
import { ALGUES_FACTEUR, ALGUES_MILIEUX, type AlguesData, type AlguesGrille, ligneAlgues, type MinesData, BAIGNADE_Q, CLASSES_MINE, MINERAIS, NIVEAU_KM, NIVEAU_NO2, ROCCH_CLASSES, STEU_ETATS, comCode, ligneSteu, niveauClasse, rocchClass, rocchRatio, type PointsData, type RocchData, type NiveauData, type SteuData, steuEtat, RADIO_RAMPE, ligneRadio, radioSol, type RadioData } from "./territoire.ts";
import { NIVEAUX_SEMIS, PAS_SEMIS, contoursMercator, hasard, semerTitres } from "./mines.ts";
import { type Creux, POIDS, PROFONDEUR, type RejetsEau, type SiteEau, type SitePoids, creuxEn, croissancePoids, ligneEau, rayonPoids, serrer } from "./usines.ts";
import { normeUlve } from "./ulve.ts";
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
export type VuePoints = {
  genre: "points";
  source: object;
  /** les volumes à ce niveau de zoom entier */
  lots(niveau: number): Lot[];
  /** les niveaux se ressemblent-ils ? (sinon la carte se recompose à chaque zoom entier) */
  parNiveau?: boolean;
  /** écart de zoom entre deux niveaux (1 par défaut) */
  pas?: number;
  /** niveau à ce zoom, quand les zooms entiers ne conviennent pas */
  niveau?(zoom: number): number;
  /** dessinée à tous les zooms : aucun rendu calculé d'avance ne la précède */
  toujours?: boolean;
  /** durée de l'apparition des volumes nouveaux à ce niveau, en ms */
  duree?(premier: boolean): number;
  bulle?(cle: unknown): string;
  /** la fiche à ouvrir au clic sur ce volume */
  releve?(cle: unknown): Releve | null;
  /** la commune à ouvrir au clic sur ce volume */
  commune?(cle: unknown): { code: string; nom: string; lon: number; lat: number };
  /** au clic : le site à ouvrir en vue satellite, ou le groupe à séparer en approchant */
  viser?(cle: unknown): Cible | null;
};
export type Cible = { site: { nom: string; lon: number; lat: number; kind: "sol" | "plastique" | "sis"; details: string[] } } | { groupe: [number, number] };
/** Des volumes semés dans des contours : recomposés pour la partie de la carte à l'écran */
type VueSemis = Omit<VuePoints, "genre" | "lots" | "parNiveau"> & {
  genre: "semis";
  /** `ecran` : ouest, nord, est, sud en Mercator, marge comprise */
  semer(niveau: number, ecran: [number, number, number, number]): Lot[];
  niveaux: [number, number];
};
export type VuePres = VueCases | VuePoints | VueSemis;

const opacite = (z: number) => lisse(ZOOM_PRES[0], 8, z);
const TAN30 = Math.tan(Math.PI / 6);
const PASSAGE_MS = 420;

/** Un volume, dans l'ordre des nombres attendus par VolumeLayer. */
export const volume = (x: number, y: number, r: number, h: number, c: Rgb, o: { dx?: number; dy?: number; angle?: number; h0?: number; c0?: Rgb } = {}) => [x, y, o.dx ?? 0, o.dy ?? 0, r, o.angle ?? 0, o.h0 ?? h, h, ...(o.c0 ?? c), ...c];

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
export const taille = (parZoom?: number) => (z: number) => ({ rayon: croissance(z, parZoom), haut: croissance(z, parZoom) });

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

/** Bouquets de ballons : par département de loin, par intercommunalité de près. */
export function vueGes(d: GesData, bulle: (r: GesDep | GesEpci) => string): VuePoints {
  const clair = encrePapier();
  const teintes = GES_SECTEURS.map((s) => rgb(clair ? s.clair : s.sombre));
  const fil = rgb(clair ? "#4B4652" : "#B9C2D4");
  const faits = new Map<number, Lot[]>();
  return {
    genre: "points",
    source: d,
    toujours: true,
    niveau: (z) => (mailleGes(z) === "epci" ? 1 : 0),
    duree: () => 900,
    bulle: (r) => bulle(r as GesDep | GesEpci),
    releve: (r) => ({ quoi: "ges", cle: (r as GesDep)[0] }),
    lots(n) {
      const deja = faits.get(n);
      if (deja) return deja;
      const maille = n ? "epci" : "dep";
      const [fils, ballons]: [number[], number[]] = [[], []];
      const cles: unknown[] = [];
      // du nord au sud : un bouquet passe devant ceux qui sont derrière lui
      for (const r of [...d[maille]].sort((a, b) => b[3] - a[3])) {
        const [, , lon, lat, ex, ey, nombres] = r;
        const [x, y] = [mercX(lon), mercY(lat)];
        for (const b of bouquet(nombres)) {
          // en rayons ; le ballon penche vers son attache
          const [dx, dy] = [2 * (ex + b.x), 2 * (ey + b.y)];
          const angle = Math.atan2(dx, dy) * 0.7;
          ballons.push(...volume(x, y, 1, 1, teintes[b.secteur], { dx, dy, angle, h0: 0 }));
          fils.push(...volume(x, y, 1, 1, fil, { dx: dx - 1.35 * Math.sin(angle), dy: dy - 1.35 * Math.cos(angle), h0: 0 }));
          cles.push(r);
        }
      }
      const echelle = (z: number) => ({ rayon: rayonBallon(d.diametre[maille], z), haut: 1 });
      const lots: Lot[] = [
        { forme: "fil", echelle, donnees: new Float64Array(fils) },
        { forme: "ballon", echelle, donnees: new Float64Array(ballons), cles },
      ];
      faits.set(n, lots);
      return lots;
    },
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

/** Pixels par kilomètre au zoom 8, à la latitude moyenne du pays. */
const PX_KM_8 = (512 * 256) / (40075 * Math.cos((46.5 * Math.PI) / 180));
/** Déchets des plages : les objets du rendu, puis, en approchant, les mêmes serrés devant leur plage. */
export function vuePlages(d: PlagesData, r: RenduPlages): VuePoints {
  const place = new Map(d.rows.map((_, i) => lignePlage(d, i)).map((p) => [p.code, p]));
  const images: { sud: number; d: number[]; cle: number }[] = [];
  const liens: number[] = [];
  const cordage = rgb(encrePapier() ? "#FFFDF6" : "#C9D6E4");
  r.plages.forEach(([code, , , , large], k) => {
    const p = place.get(code);
    if (!p) return;
    const [x, y] = [mercX(p.lon), mercY(p.lat)];
    const objets = r.rows.flatMap((o, i) => (o[0] === k ? [{ i, o, ex: mercX(o[3]) - x, ey: mercY(o[4]) - y }] : []));
    const a = (large * Math.PI) / 180;
    const lateral = objets.map((q) => -q.ex * Math.sin(a) - q.ey * Math.cos(a));
    const rang = eventail(objets.map((q) => q.o[1]), lateral, large);
    let proche = 0;
    objets.forEach((q, j) => {
      const [dx, dy] = rang[j].map((v) => v * 2); // en rayons
      const e: Rgb = [q.ex, q.ey, 0];
      images.push({ sud: q.ey + y, cle: q.i, d: volume(x, y, 1, 0, [0, 0, 0], { dx, dy, angle: q.o[1] + q.o[2] * r.familles.length, c0: e }) });
      if (Math.hypot(q.ex, q.ey) < Math.hypot(objets[proche].ex, objets[proche].ey)) proche = j;
    });
    if (!objets.length) return;
    const q = objets[proche];
    liens.push(...volume(x, y, 0.04, 0, cordage, { dx: rang[proche][0] * 2, dy: rang[proche][1] * 2, c0: [q.ex, q.ey, 0] }));
  });
  images.sort((a, b) => a.sud - b.sud);
  const echelle = (z: number) => {
    const loin = (r.objet_km * PX_KM_8) / 2; // rayon au zoom 8, celui du rendu
    const pres = 23 * Math.max(0.62, Math.min(1, Math.min(window.innerWidth, window.innerHeight) / 800));
    return { rayon: z < 8 ? loin * 2 ** (z - 8) : loin + (pres - loin) * lisse(8, 10.6, z), haut: 0, passage: lisse(8.4, 10.6, z) };
  };
  return {
    genre: "points",
    source: r,
    bulle: (c) => {
      const [p, f] = r.rows[c as number];
      const [, nom, commune, mediane] = r.plages[p];
      return bulleObjet({ nom, commune, mediane, famille: OBJETS[r.familles[f]].label, part: r.part });
    },
    releve: (c) => ({ quoi: "plages", cle: r.plages[r.rows[c as number][0]][0] }),
    lots: () => [
      { forme: "lien", echelle, donnees: new Float64Array(liens) },
      {
        forme: "image",
        echelle,
        planche: { url: planche(encrePapier()), colonnes: r.familles.length, lignes: 6 },
        donnees: new Float64Array(images.flatMap((p) => p.d)),
        cles: images.map((p) => p.cle),
      },
    ],
  };
}

/** Une plaquette de huit gélules par point de mesure, sur sa place exacte ; les points non comparables passent derrière. */
export function vueMedicaments(d: MedicData, bulle: (i: number) => string): VuePoints {
  const teintes = MEDIC_CLASSES.map((c) => rgb(c.color));
  const l = d.rows
    .map((_, i) => {
      const m = ligneMedic(d, i);
      const c = medicClass(m.n8);
      const [a, b, e, f] = plaquette(m);
      const y = mercY(m.lat);
      return { i, y, nc: c === MEDIC_NC, d: volume(mercX(m.lon), y, 1, 1, teintes[c], { angle: f, c0: [a, b, e] }) };
    })
    .sort((a, b) => Number(b.nc) - Number(a.nc) || a.y - b.y);
  return {
    genre: "points",
    source: d,
    bulle: (c) => bulle(c as number),
    releve: (c) => ({ quoi: "medicaments", cle: ligneMedic(d, c as number).code }),
    lots: () => [
      {
        forme: "plaquette",
        // serrées à l'échelle d'une région, lisibles bulle par bulle à celle d'un département
        echelle: (z) => {
          const rayon = 17 + 17 * lisse(ZOOM_PRES[0], 9.4, z) + 34 * lisse(9.4, 13, z);
          return { rayon, haut: rayon * 0.09 };
        },
        donnees: new Float64Array(l.flatMap((p) => p.d)),
        cles: l.map((p) => p.i),
      },
    ],
  };
}

/** Buttes et cheminées, aux tailles du rendu (scripts/rendus/dechets.py) à l'échelle du zoom 7,6, sur leur place exacte. */
export function vueDechets(d: DechetsData, bulle: (i: number) => string): VuePoints {
  const t = couleursDechets();
  const [couches, corps] = [t.couches.map(rgb), rgb(t.corps)];
  const px = pxParKm(ZOOM_PRES[0], kmParUnite(46.5)); // les images ont une seule échelle pour tout le pays
  const sites = d.rows.map((_, i) => ({ i, s: ligneDechets(d, i), q: quantite(d, ligneDechets(d, i)) }));
  const cheminees = sites.filter(({ s }) => s.sorte === "i").sort((a, b) => b.s.lat - a.s.lat);
  const buttes: { i: number; d: number[] }[] = [];
  // les petites buttes passent devant les grandes ; dans chacune, les couches se posent de bas en haut
  for (const { i, s } of sites.filter((x) => x.s.sorte === "d").sort((a, b) => b.q - a.q)) {
    const r = rayonButte(quantite(d, s)) * px;
    for (const c of terrasses(parPeriode(d, s)))
      buttes.push({ i, d: volume(mercX(s.lon), mercY(s.lat), r * c.r, Math.max(1, r * c.h * INCLINAISON), couches[c.periode], { dy: r * c.bas * INCLINAISON, angle: (i * 2.399963) % (2 * Math.PI) }) });
  }
  return {
    genre: "points",
    source: d,
    bulle: (c) => bulle(c as number),
    releve: (c) => ({ quoi: "dechets", cle: ligneDechets(d, c as number).id }),
    lots: () => [
      { forme: "butte", echelle: taille(1.1), donnees: new Float64Array(buttes.flatMap((b) => b.d)), cles: buttes.map((b) => b.i) },
      {
        forme: "cheminee",
        echelle: (z) => ({ rayon: croissance(z, 1.1), haut: croissance(z, 1.1) * tassement(z, 0.7) }),
        donnees: new Float64Array(cheminees.flatMap(({ s, q }) => volume(mercX(s.lon), mercY(s.lat), RAYON_CHEMINEE * 1.25 * px, hauteurCheminee(q) * px * INCLINAISON, corps))),
        cles: cheminees.map((c) => c.i),
      },
    ],
  };
}

/** Planche des usines (scripts/rendus/usines.py) : rayon de chaque objet dans sa case, écart du pied au centre, prise du pointeur. */
const planchePoids = () => ({ url: `/data/rendus/objets-usines${encrePapier() ? "" : "-sombre"}.webp`, colonnes: POIDS.length + 1, lignes: 1 });
const OBJET = { poids: { rayon: 0.66, pied: 0.405, prise: [0.68, -1.14, 0.86] }, vanne: { rayon: 0.85, pied: 0.121, prise: [0.88, -0.68, 1.1] } } satisfies Record<string, { rayon: number; pied: number; prise: [number, number, number] }>;

export type ClePoids = { site: SitePoids; k: number };
/** Un poids par usine et par polluant de l'air. À chaque demi-zoom, ils se resserrent autour de leur vraie place. */
export function vuePoids(sites: SitePoids[], creux: Creux, bulle: (c: ClePoids) => string): VuePoints {
  const l = sites.flatMap((site) => {
    const [x, y] = [mercX(site.lon), mercY(site.lat)];
    return site.t.flatMap((t, k) => (t > 0 ? [{ cle: { site, k }, x, y, r: rayonPoids(t), bas: creuxEn(creux, x, y) * PROFONDEUR }] : []));
  });
  l.sort((a, b) => b.r - a.r);
  const faits = new Map<number, { dx: number; dy: number }[]>();
  // écart de chaque poids à sa place, en pixels au zoom 5,5
  const ecarts = (n: number) => {
    const deja = faits.get(n);
    if (deja) return deja;
    const e = (512 * 2 ** n) / croissancePoids(n);
    const p = serrer(l.map((q) => ({ x: q.x * e, y: q.y * e, r: q.r })));
    const d = p.map((q, i) => ({ dx: q.x - l[i].x * e, dy: l[i].y * e - q.y - l[i].bas }));
    faits.set(n, d);
    return d;
  };
  let avant: { dx: number; dy: number }[] | null = null;
  return {
    genre: "points",
    source: l,
    toujours: true,
    niveau: (z) => Math.max(3, Math.min(14, Math.floor(z * 2) / 2)),
    duree: (premier) => (premier ? 1100 : 380),
    bulle: (c) => bulle(c as ClePoids),
    releve: (c) => ({ quoi: "usine", cle: (c as ClePoids).site.id }),
    lots(n) {
      const d = ecarts(n);
      const de = avant;
      avant = d;
      const e = (512 * 2 ** n) / croissancePoids(n);
      const { rayon, pied, prise } = OBJET.poids;
      // du nord au sud, là où chacun est posé : celui de devant cache le pied de celui de derrière
      const ordre = l.map((q, i) => ({ q, i, sud: q.y * e - d[i].dy })).sort((a, b) => a.sud - b.sud);
      const donnees = new Float64Array(ordre.flatMap(({ q, i }) => volume(q.x, q.y, q.r / rayon, 1, [pied, 0, 0], { ...d[i], angle: q.cle.k + 1, h0: de ? 1 : 0, c0: de ? [de[i].dx, de[i].dy, 0] : [d[i].dx, d[i].dy + 26, 0] })));
      return [{ forme: "objet", echelle: (z) => ({ rayon: croissancePoids(z), haut: 1 }), planche: planchePoids(), prise, donnees, cles: ordre.map((o) => o.q.cle) }];
    },
  };
}

/** Un volant de vanne par usine qui rejette directement dans l'eau, au bout de son tuyau. */
export function vueVannes(d: RejetsEau, bulle: (s: SiteEau) => string): VuePoints {
  const l = d.rows.map((_, i) => ligneEau(d, i)).sort((a, b) => b.lat - a.lat);
  const { rayon, pied, prise } = OBJET.vanne;
  return {
    genre: "points",
    source: d,
    toujours: true,
    duree: () => 900,
    bulle: (s) => bulle(s as SiteEau),
    releve: (s) => ({ quoi: "usine", cle: (s as SiteEau).id }),
    lots: () => [
      {
        forme: "objet",
        echelle: (z) => ({ rayon: 1.22 ** (Math.min(z, 11) - 5.5), haut: 1 }),
        planche: planchePoids(),
        prise,
        donnees: new Float64Array(l.flatMap((s) => volume(mercX(s.lon), mercY(s.lat), (5 + 9 * Math.sqrt(s.t / 6420)) / rayon, 1, [pied, 0, 0], { h0: 0, c0: [0, 0, 0] }))),
        cles: l,
      },
    ],
  };
}

const CUBES = [2, 5, 6]; // plomb (galène), fluorine, sel : des cubes ; les autres minerais, des pointes
/** Longueur (px au zoom 7,6) des cristaux d'une gerbe, par rang de classe : celle du rendu. */
const GERBE = [26, 26, 50, 75];
const VERT = 8;
/** Les anciennes mines : des druses dans le contour des titres, une gerbe par secteur classé, un bouquet par site d'uranium. */
export function vueMines(d: MinesData, bulle: (cle: string) => string): VueSemis {
  const teintes = MINERAIS.map((m) => rgb(m.color));
  const nuance = (k: number, t: number): Rgb => teintes[k].map((v) => (t < 0.5 ? v * (0.72 + 0.56 * t) : v + (1 - v) * (t - 0.5) * 0.5)) as Rgb;
  const contours = contoursMercator(d);

  const fixes = (): Lot[] => {
    const [plaques, clesP, pointes, clesU]: [number[], string[], number[], string[]] = [[], [], [], []];
    for (const [code, , lon, lat, , , genre] of [...d.uranium.rows].sort((a, b) => b[3] - a[3])) {
      const [x, y] = [mercX(lon), mercY(lat)];
      const cle = `u:${code}`;
      if (genre >= 2)
        // stockage de résidus : une rosette de plaques, sous le bouquet
        for (let i = 0; i < 6; i++) {
          const [a, e] = [i * 2.4, i ? 9.5 : 0];
          plaques.push(...volume(x, y, 9 - i * 0.5, 4 + (5 - i) * 0.8, nuance(VERT, 0.25 + 0.5 * hasard(i, code.length, 3)), { dx: e * Math.cos(a), dy: e * 0.8 * Math.sin(a), angle: a }));
          clesP.push(cle);
        }
      for (const [i, a] of [-0.95, 0.9, -0.45, 0.42, 0.02].entries()) {
        const t = hasard(Math.round(lon * 1e4), Math.round(lat * 1e4), i);
        pointes.push(...volume(x, y, 2.6 + t, 11 + 5 * t + (i === 4 ? 4 : 0), nuance(VERT, 0.3 + 0.7 * t), { angle: a + 0.2 * (t - 0.5) }));
        clesU.push(cle);
      }
    }
    const [gerbes, clesG]: [number[], string[]] = [[], []];
    for (const s of [...d.secteurs.rows].sort((a, b) => b[3] - a[3])) {
      const L = GERBE[CLASSES_MINE[s[9]].rang];
      const [x, y] = [mercX(s[2]), mercY(s[3])];
      // du fond vers l'avant : l'éventail, puis les courts cristaux tournés vers nous
      const brins = L > 30 ? [-1.35, 1.3, -0.98, 0.95, -0.62, 0.6, -0.28, 0.3, 0.02, -1.0, 1.05, -0.42, 0.4] : [-1.15, 1.1, -0.6, 0.62, 0.02, -0.9, 0.85, 0.1];
      const avant = L > 30 ? 9 : 5;
      brins.forEach((a, i) => {
        const t = hasard(Math.round(s[2] * 1e4), Math.round(s[3] * 1e4), i);
        const l = L * (i < avant ? 0.74 + 0.3 * Math.cos(a) : 0.5) * (0.88 + 0.24 * t);
        gerbes.push(...volume(x, y, Math.max(3.4, L * (0.085 + 0.035 * t)), l, nuance(s[8], 0.15 + 0.85 * t), { angle: a + 0.12 * (t - 0.5), dx: Math.sin(a) * L * 0.05, dy: i < avant ? 0 : -L * 0.05 }));
        clesG.push(`s:${s[0]}`);
      });
    }
    return [
      { forme: "prisme", faces: 6, echelle: taille(1.12), donnees: new Float64Array(plaques), cles: clesP },
      { forme: "cristal", echelle: taille(1.12), donnees: new Float64Array(pointes), cles: clesU },
      { forme: "cristal", echelle: taille(1.12), donnees: new Float64Array(gerbes), cles: clesG },
    ];
  };
  let dessus: Lot[] | null = null;

  return {
    genre: "semis",
    source: d,
    niveaux: NIVEAUX_SEMIS,
    bulle: (c) => bulle(c as string),
    releve: (c) => ({ quoi: "mines", cle: c as string }),
    semer(n, ecran) {
      // par forme, puis selon l'âge : une pierre déjà là garde sa taille, une nouvelle pousse entre deux niveaux
      const l = [0, 1, 2, 3].map(() => ({ d: [] as number[], cles: [] as string[] }));
      for (const p of semerTitres(contours, n, ecran)) {
        const t = d.titres.rows[p.titre];
        const cube = CUBES.includes(t[2]);
        const lot = l[(p.neuf ? 0 : 2) + (cube ? 0 : 1)];
        for (let i = 0; i < 2; i++) {
          const [a, b, c] = [1, 2, 3].map((k) => hasard(p.i, p.j, k + 7 * i));
          const r = (cube ? 4.6 : 3.9) * (0.75 + 0.6 * a) * (i ? 0.72 : 1);
          const o = i ? { dx: (b - 0.5) * PAS_SEMIS * 0.8, dy: -2 - c * 3 } : {};
          lot.d.push(...volume(p.x, p.y, r, r * (cube ? 0.9 + 0.7 * c : 2.6 + 1.7 * c), nuance(t[2], b), { ...o, angle: cube ? a * Math.PI : (c - 0.5) * 2 }));
          lot.cles.push(`t:${t[0]}`);
        }
      }
      const pousse = (z: number) => croissance(z, 1.16) * lisse(n, n + 0.75, z);
      dessus ??= fixes();
      return [
        ...l.map(({ d: x, cles }, i): Lot => ({ forme: i % 2 ? "cristal" : "prisme", faces: 4, echelle: i < 2 ? (z) => ({ rayon: pousse(z), haut: pousse(z) }) : taille(1.16), donnees: new Float64Array(x), cles })),
        ...dessus,
      ];
    },
  };
}

/** Couleur d'une case d'algues selon sa couverture additionnée sur douze inventaires */
const VERTS = {
  papier: { seuils: [0, 1, 3, 6, 10], couleurs: ["#D3E48A", "#A9D23C", "#5FA11E", "#2C6A1E", "#123A1C"] },
  sombre: { seuils: [0, 1, 3, 6, 10], couleurs: ["#2F6B3A", "#4C9A2A", "#8CD12F", "#D3F04A", "#FFF7A0"] },
};
export type CaseAlgues = { part: number; cote: number };
/** Zoom à partir duquel la grille se lit, et zoom où une case du fichier devient une case de l'écran */
const GRILLE = { debut: 9, plein: 13 };

/** Algues vertes : la feuille de chaque secteur, puis, en approchant, la vraie grille de 25 m en tapis soulevé. */
export function vueAlgues(d: AlguesData, g: AlguesGrille | null, bulle: (i: number) => string, bulleCase: (c: CaseAlgues) => string): VuePoints {
  const pxKm = (lat: number) => pxParKm(8, kmParUnite(lat));
  const feuilles = d.rows
    .map((_, i) => {
      const s = ligneAlgues(d, i);
      const [x, y] = [mercX(s.lon), mercY(s.lat)];
      const r = repereEn(s.lon, s.lat);
      const [a, b] = r.vers(x, y);
      const [u, v] = r.depuis(a + s.large[0], b + s.large[1]);
      const rayon = (Math.sqrt((s.ha / 100) * (ALGUES_FACTEUR / Math.PI)) * pxKm(s.lat)) / normeUlve(i + 1);
      // au zoom 8, exactement la feuille du rendu ; l'écart à l'embouchure reste ensuite le même à l'écran
      return { i, rayon, d: volume(x, y, rayon, 1, rgb(ALGUES_MILIEUX[s.milieu].crete), { dx: (u - x) * 512 * 256, dy: (y - v) * 512 * 256, angle: i + 1 }) };
    })
    .sort((p, q) => q.rayon - p.rayon);
  const lotFeuilles: Lot = {
    forme: "ulve",
    echelle: (z) => ({ rayon: 2 ** (Math.min(z, ZOOM_PRES[1]) - 8) * (1 - 0.3 * lisse(ZOOM_PRES[1], 11, z)), haut: 1 }),
    donnees: new Float64Array(feuilles.flatMap((f) => f.d)),
    cles: feuilles.map((f) => f.i),
  };
  const verts = VERTS[encrePapier() ? "papier" : "sombre"];
  const faits = new Map<number, Lot[]>();
  const grille = (k: number): Lot => {
    const cote = (g!.pas / 1000) * 2 ** k;
    const blocs = regrouperAlgues(g!, k).sort((a, b) => b.y - a.y);
    const l93 = repereEn(-3, 48);
    return {
      forme: "prisme",
      faces: 4,
      echelle: (z) => ({ rayon: 512 * 2 ** z, haut: 1.3 ** Math.max(0, z - GRILLE.plein) }),
      donnees: new Float64Array(
        blocs.flatMap((b) => {
          const [x, y] = l93.depuis(b.x, b.y);
          const [x1, y1] = l93.depuis(b.x + cote, b.y);
          // l'aire du dessus est celle des cases touchées : un carré à moitié vide est deux fois plus petit
          const r = (Math.hypot(x1 - x, y1 - y) * Math.sqrt(b.n / 4 ** k)) / Math.SQRT2;
          return volume(x, y, r, 1.2 + 4 * b.part, teinteRampe(verts, b.part), { angle: Math.atan2(y - y1, x1 - x) });
        }),
      ),
      cles: blocs.map((b): CaseAlgues => ({ part: b.part, cote: g!.pas * 2 ** k })),
    };
  };
  return {
    genre: "points",
    source: g ?? d,
    parNiveau: true,
    bulle: (c) => (typeof c === "number" ? bulle(c) : bulleCase(c as CaseAlgues)),
    releve: (c) => (typeof c === "number" ? { quoi: "algues", cle: ligneAlgues(d, c).code } : null),
    lots(n) {
      if (!g || n < GRILLE.debut) return [lotFeuilles];
      const k = Math.max(0, GRILLE.plein - n);
      const l = faits.get(k) ?? [grille(k), lotFeuilles];
      faits.set(k, l);
      return l;
    },
  };
}

/** Une gerbe par balise de radioactivité : une trace par nSv/h, comme dans le rendu (scripts/rendus/radio.py), sur sa place exacte. */
export function vueRadio(d: RadioData, bulle: (i: number) => string): VuePoints {
  const l = d.rows.map((_, i) => {
    const b = ligneRadio(d, i);
    return { i, b, sol: radioSol(b), x: mercX(b.lon), y: mercY(b.lat) };
  });
  const gerbes = l.filter((p) => p.sol != null).sort((a, b) => a.y - b.y);
  const autres = l.filter((p) => p.sol == null);
  return {
    genre: "points",
    source: d,
    bulle: (c) => bulle(c as number),
    releve: (c) => ({ quoi: "radio", cle: ligneRadio(d, c as number).code }),
    lots: () => [
      {
        forme: "gerbe",
        echelle: taille(1.06),
        donnees: new Float64Array(
          gerbes.flatMap(({ i, b, sol, x, y }) => {
            const ciel = Math.round(b.ciel!);
            return volume(x, y, 27 + 0.6 * sol!, 38 + 0.42 * ciel, teinteRampe(RADIO_RAMPE, sol!), { angle: Math.round(sol!) + 1000 * ciel + ((i * 0.618034) % 0.9) });
          }),
        ),
        cles: gerbes.map((p) => p.i),
      },
      // non comparable : une perle grise, pas une petite gerbe qui se lirait « peu radioactif »
      { forme: "boule", echelle: taille(1.1), donnees: new Float64Array(autres.flatMap((p) => volume(p.x, p.y, 6, 5.4, rgb(RADIO_RAMPE.nc)))), cles: autres.map((p) => p.i) },
    ],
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

type Boite = [number, number, number, number];
const contient = (e: Boite, i: Boite) => i[0] >= e[0] && i[1] >= e[1] && i[2] <= e[2] && i[3] <= e[3];
/** Un quart d'écran de marge : un petit déplacement ne recalcule rien. */
const elargir = ([o, n, e, s]: Boite): Boite => [o - (e - o) * 0.25, n - (s - n) * 0.25, e + (e - o) * 0.25, s + (s - n) * 0.25];

/** Une maison par commune, ou de loin pour la commune la plus peuplée et ses voisines. */
export function vueMaisons(d: NiveauData, bulle: (g: Groupe) => string): VuePoints {
  const [iLon, iLat, iPop, iNiv, iAir, iSev] = ["lon", "lat", "pop", "niveau", "no2", "seveso"].map((c) => d.columns.indexOf(c));
  const nombre = (r: NiveauData["rows"][number], i: number) => r[i] as number;
  const communes: Commune[] = d.rows
    .map((r, i) => ({ i, x: mercX(nombre(r, iLon)), y: mercY(nombre(r, iLat)), pop: nombre(r, iPop), toit: niveauClasse(d, nombre(r, iNiv)), air: (nombre(r, iAir) ?? 0) > NIVEAU_NO2, usine: nombre(r, iSev) < NIVEAU_KM }))
    .sort((a, b) => b.pop - a.pop);
  const [ouest, est] = [mercX(-5), mercX(9.5)];
  const faits = new Map<number, Groupe[]>();
  let avant = new Set<number>();
  return {
    genre: "points",
    source: d,
    parNiveau: true,
    pas: 0.5,
    toujours: true,
    duree: (premier) => (premier ? 1700 : 380),
    bulle: (g) => bulle(g as Groupe),
    commune: (g) => {
      const r = d.rows[(g as Groupe).i];
      return { code: String(r[0]), nom: String(r[1]), lon: nombre(r, iLon), lat: nombre(r, iLat) };
    },
    lots(n) {
      // 17 px entre deux maisons au début du niveau ; de près, chaque commune a la sienne
      const g = faits.get(n) ?? rassembler(communes, 17 / (512 * 2 ** n));
      faits.set(n, g);
      const premier = !avant.size;
      const donnees = new Float64Array(
        g.flatMap((m) => {
          const retard = premier ? Math.max(0, Math.min(1, (m.x - ouest) / (est - ouest))) : 0;
          return volume(m.x, m.y, tailleMaison(m.pop), 1, [numero(m), retard, 0], { h0: avant.has(m.i) ? 1 : 0 });
        }),
      );
      avant = new Set(g.map((m) => m.i));
      return [{ forme: "maison", echelle: (z) => ({ rayon: 1.2 ** (Math.max(z, 5) - 5.5), haut: 1 }), donnees, cles: g }];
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
  private emprise: Boite | null = null;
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
        const html = v && this.vue?.genre !== "cases" && v.cle !== undefined && this.vue?.bulle ? this.vue.bulle(v.cle) : "";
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
    return this.vue !== null && (this.toujours || this.map.getZoom() >= ZOOM_COLONNES);
  }
  private get toujours() {
    return this.vue?.genre === "points" && !!this.vue.toujours;
  }
  /** Commune que représente un volume, s'il en représente une. */
  commune(v: { cle?: unknown } | null) {
    return v?.cle !== undefined && this.vue?.genre === "points" ? (this.vue.commune?.(v.cle) ?? null) : null;
  }
  /** Site ou groupe de sites que représente un volume. */
  viser(v: { cle?: unknown } | null): Cible | null {
    return v?.cle !== undefined && this.vue?.genre === "points" ? (this.vue.viser?.(v.cle) ?? null) : null;
  }
  /** Fiche que montre un volume, s'il en a une. */
  releve(v: { cle?: unknown } | null): Releve | null {
    return v?.cle !== undefined && this.vue && this.vue.genre !== "cases" ? (this.vue.releve?.(v.cle) ?? null) : null;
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

  private ecran(): Boite {
    const b = this.map.getBounds();
    return [mercX(b.getWest()), mercY(b.getNorth()), mercX(b.getEast()), mercY(b.getSouth())];
  }

  private composer() {
    const { vue, map } = this;
    if (!vue) return;
    const z = map.getZoom();
    if (z < ZOOM_PRES[0] - 0.2 && !this.toujours) return;
    if (vue.genre === "points") {
      const pas = vue.pas ?? 1;
      const n = vue.niveau ? vue.niveau(z) : vue.parNiveau ? Math.floor(z / pas) * pas : 0;
      if (n === this.niv) return;
      const premier = this.niv < 0;
      this.niv = n;
      this.couche.setLots(vue.lots(n), vue.toujours ? () => 1 : opacite, vue.duree?.(premier) ?? 0);
      return;
    }
    if (vue.genre === "semis") {
      const n = Math.max(vue.niveaux[0], Math.min(vue.niveaux[1], Math.floor(z)));
      const ecran = this.ecran();
      if (n === this.niv && this.emprise && contient(this.emprise, ecran)) return;
      this.niv = n;
      this.emprise = elargir(ecran);
      this.couche.setLots(vue.semer(n, this.emprise), opacite, 0);
      return;
    }
    const c = map.getCenter();
    const repere = repereEn(c.lng, c.lat);
    const pxKm = pxParKm(z, kmParUnite(c.lat));
    const n = niveau(vue.trame, pxKm);
    const ecran = this.ecran();
    const meme = repere.id === this.repere?.id && n === this.niv;
    if (meme && this.emprise && contient(this.emprise, ecran)) return;
    const change = n !== this.niv && this.niv >= 0 && repere.id === this.repere?.id;
    if (repere.id !== this.repere?.id) this.lus.clear();
    if (change) {
      this.avant = this.niv;
      this.fin = performance.now() + PASSAGE_MS;
    } else if (performance.now() > this.fin) this.avant = -1;
    this.repere = repere;
    this.niv = n;
    const large = elargir(ecran);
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
