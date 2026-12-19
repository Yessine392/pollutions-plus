// Tests de la vue satellite d'un site (imagerie datée, photos au sol, bâtiments, webcams) : npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  anneesIgn,
  eoxAnnees,
  ESRI_ACTUELLE,
  frise,
  IGN_ACTUELLE,
  IGN_HISTORIQUES,
  ignAnnee,
  paireParDefaut,
  sansDoublons,
  tileOf,
  tileUrl,
  waybackParAnnee,
} from "../src/lib/imagerie.ts";
import { gibsTemplate, hlsEpoque, joursClairs, parseCmrUmm } from "../src/lib/gev/hls.ts";
import { capVers, classerPhotos, ecartCap, espacer, licenseLabel, normalizeItem, panoramaxTimeMs } from "../src/lib/gev/panoramax.ts";
import { clampUnit, splitKey, splitValueText } from "../src/lib/gev/split.ts";
import { batimentDuSite, Batiments, batimentsUrl, boite, decrireBatiment, distanceAuPolygone, lireBatiment, lireCommons, lireWindy, lireZones, memeExploitant, siteFromQuery, siteToQuery, zoneDuSite, zoneProps, zonesUrl } from "../src/lib/vueSite.ts";

test("tuile Web Mercator : Lacq au zoom 16 (tuile lue sur la Géoplateforme le 2026-12-18)", () => {
  const t = tileOf(43.4125, -0.6261, 16);
  assert.deepEqual(t, { x: 32654, y: 23978, z: 16 });
  assert.equal(tileUrl("a/{z}/{x}/{y}", t), "a/16/32654/23978");
  assert.ok(IGN_ACTUELLE.tiles.includes("TILEMATRIX={z}&TILEROW={y}&TILECOL={x}"));
});

test("IGN : couches historiques en PNG style BDORTHOHISTORIQUE, couches annuelles en JPEG", () => {
  assert.equal(IGN_HISTORIQUES.length, 3);
  for (const e of IGN_HISTORIQUES) assert.ok(e.tiles.includes("STYLE=BDORTHOHISTORIQUE") && e.tiles.includes("image%2Fpng"));
  const y = ignAnnee(2018);
  assert.ok(y.tiles.includes("LAYER=ORTHOIMAGERY.ORTHOPHOTOS2018&STYLE=normal"));
  assert.equal(y.maxzoom, 19);
  assert.equal(ignAnnee(2008).maxzoom, 18);
});

test("années IGN : seules celles dont la tuile existe sont gardées", async () => {
  const couvertes = new Set(["1950-1965", "2003", "2008", "2012", "2015", "2018", "2021", "2024"]);
  const sonde = async (url: string) => {
    const m = url.match(/ORTHOPHOTOS\.?(\d{4}(?:-\d{4})?)/);
    return m && couvertes.has(m[1]) ? new Blob([new Uint8Array(2000)], { type: "image/jpeg" }) : null;
  };
  const l = await anneesIgn(43.4125, -0.6261, sonde);
  assert.deepEqual(
    l.map((e) => e.label),
    ["1950-65", "2003", "2008", "2012", "2015", "2018", "2021", "2024"],
  );
});

test("Wayback : la dernière version de chaque année, triée", () => {
  const v = waybackParAnnee({
    "10": { itemTitle: "World Imagery (Wayback 2014-02-20)" },
    "20": { itemTitle: "World Imagery (Wayback 2014-12-03)" },
    "30": { itemTitle: "World Imagery (Wayback 2016-06-01)" },
    "x": { itemTitle: "World Imagery (Wayback 2017-01-01)" },
    "40": { itemTitle: "sans date" },
  });
  assert.deepEqual(v, [
    { annee: 2014, release: 20, date: "2014-12-03" },
    { annee: 2016, release: 30, date: "2016-06-01" },
  ]);
});

test("sans doublons : une époque par changement d'image, les absentes écartées", () => {
  const r = sansDoublons(["a", "a", null, "b", "b", "a"], (x) => x);
  assert.deepEqual(r, ["a", "b", "a"]);
});

test("frise : triée dans le temps, sans doublon ; avant/après par défaut = plus ancienne image fine contre IGN récent", () => {
  const f = frise([IGN_ACTUELLE, ESRI_ACTUELLE], eoxAnnees(2020, 2021), [ignAnnee(2015), IGN_HISTORIQUES[0]], [ignAnnee(2015)]);
  assert.deepEqual(
    f.map((e) => e.id),
    ["ign-1950-1965", "ign-2015", "s2-2020", "s2-2021", "esri", "ign"],
  );
  const [a, b] = paireParDefaut(f)!;
  assert.equal(a.id, "ign-1950-1965");
  assert.equal(b.id, "ign");
  assert.equal(paireParDefaut([IGN_ACTUELLE]), null);
});

test("HLS : réponse CMR lue, un jour clair par date, le moins nuageux", () => {
  const json = {
    items: [
      { umm: { TemporalExtent: { RangeDateTime: { BeginningDateTime: "2026-12-15T10:50:00Z" } }, AdditionalAttributes: [{ Name: "CLOUD_COVERAGE", Values: ["16"] }] } },
      { umm: { TemporalExtent: { RangeDateTime: { BeginningDateTime: "2026-12-15T10:51:00Z" } }, AdditionalAttributes: [{ Name: "CLOUD_COVERAGE", Values: ["4"] }] } },
      { umm: { TemporalExtent: { RangeDateTime: { BeginningDateTime: "2026-12-13T10:50:00Z" } }, AdditionalAttributes: [{ Name: "CLOUD_COVERAGE", Values: ["68"] }] } },
      { umm: { TemporalExtent: { RangeDateTime: { BeginningDateTime: "pas une date" } } } },
      { umm: { TemporalExtent: { RangeDateTime: { BeginningDateTime: "2026-11-27T10:50:00Z" } } } },
    ],
  };
  const g = parseCmrUmm(json, "S30");
  assert.equal(g.length, 4);
  const c = joursClairs(g);
  assert.deepEqual(c, [{ jour: "2026-12-15", nuages: 4, produit: "S30" }]);
  const e = hlsEpoque(c[0]);
  assert.equal(e.tiles, gibsTemplate("S30", "2026-12-15"));
  assert.ok(e.tiles.includes("/HLS_S30_Nadir_BRDF_Adjusted_Reflectance/default/2026-12-15/GoogleMapsCompatible_Level12/{z}/{y}/{x}.png"));
  assert.ok(e.t > 2026.9 && e.t < 2027);
});

test("Panoramax : item STAC normalisé (licence, cap, 360°, auteur sans courriel)", () => {
  const p = normalizeItem({
    id: "abc",
    geometry: { coordinates: [-0.626, 43.41] },
    properties: { datetime: "2025-01-08T16:38:37+00:00", "view:azimuth": 370, license: "etalab-2.0", "geovisio:producer": "x@y.fr", "pers:interior_orientation": { field_of_view: 360 } },
    providers: [{ name: "sogefi sig", roles: ["producer"] }],
    assets: { thumb: { href: "https://s/thumb.jpg" }, sd: { href: "http://insecure/sd.jpg" } },
  })!;
  assert.equal(p.cap, 10);
  assert.equal(p.pano, true);
  assert.equal(p.licence, "Licence Ouverte 2.0");
  assert.equal(p.auteur, "sogefi sig");
  assert.equal(p.urls.thumb, "https://s/thumb.jpg");
  assert.equal(p.urls.sd, null);
  assert.ok(p.lien.includes("pic=abc"));
  assert.equal(normalizeItem({ id: "z", geometry: { coordinates: [null, 1] } }), null);
  assert.equal(licenseLabel("proprietary"), null);
  assert.equal(panoramaxTimeMs("2023-12-12 07:56:37+00"), Date.UTC(2023, 11, 12, 7, 56, 37));
});

test("photos au sol : celles qui regardent le site d'abord, espacées le long des rues", () => {
  const site = { lat: 45, lon: 5 };
  const base = { pano: false, date: null, auteur: null, instance: null, licence: null, urls: { thumb: null, sd: null, hd: null }, lien: "" };
  const sud = { ...base, id: "s", lat: 44.9995, lon: 5, cap: 0 }; // 55 m au sud, regarde le nord
  const dos = { ...base, id: "d", lat: 45.0004, lon: 5, cap: 0 }; // 44 m au nord, tourne le dos
  const r = classerPhotos([dos, sud], site);
  assert.deepEqual(r.map((x) => x.id), ["s", "d"]);
  assert.equal(r[0].versSite, true);
  assert.ok(Math.abs(capVers({ lat: 45, lon: 5 }, { lat: 46, lon: 5 })) < 1e-9);
  assert.equal(ecartCap(350, 10), 20);
  const proches = [sud, { ...sud, id: "s2", lat: 44.99951 }, dos];
  assert.deepEqual(espacer(proches, 20).map((x) => x.id), ["s", "d"]);
});

test("séparateur avant/après : flèches, Maj, Origine, Fin", () => {
  assert.equal(splitKey(0.5, "ArrowRight"), 0.51);
  assert.equal(splitKey(0.5, "ArrowLeft", true), 0.45);
  assert.equal(splitKey(0.99, "ArrowRight", true), 1);
  assert.equal(splitKey(0.3, "Home"), 0);
  assert.equal(splitKey(0.3, "End"), 1);
  assert.equal(splitKey(0.3, "Enter"), null);
  assert.equal(clampUnit("x"), 0);
  assert.equal(splitValueText(0.25, "1950-65", "IGN récent"), "1950-65 sur 25 % de la largeur, IGN récent sur 75 %");
});

test("lien partageable de la vue satellite", () => {
  const q = new URLSearchParams();
  siteToQuery({ nom: "Usine Total Lacq", lat: 43.41251, lon: -0.62612, kind: "industrie" }, q);
  assert.equal(q.get("site"), "43.41251,-0.62612");
  const s = siteFromQuery(q)!;
  assert.equal(s.kind, "industrie");
  assert.equal(s.nom, "Usine Total Lacq");
  assert.equal(siteFromQuery(new URLSearchParams("site=999,2")), null);
  assert.equal(siteFromQuery(new URLSearchParams("site=45,2&sk=autre"))!.kind, "lieu");
});

test("bâtiments BD TOPO : requête WFS lat d'abord, jamais une maison voisine comme bâtiment du site", () => {
  const u = new URL(batimentsUrl(boite(43.4125, -0.6261, 100)));
  assert.equal(u.searchParams.get("TYPENAMES"), "BDTOPO_V3:batiment");
  const bbox = u.searchParams.get("BBOX")!.split(",");
  assert.ok(Number(bbox[0]) > 43 && Number(bbox[1]) < 0);
  const carre = (x: number, y: number, d: number) => [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]];
  const maison = { usage_1: "Résidentiel" };
  const atelier = { usage_1: "Industriel" };
  const fc: GeoJSON.FeatureCollection = {
    type: "FeatureCollection",
    features: [
      { type: "Feature", id: 1, properties: maison, geometry: { type: "Polygon", coordinates: carre(5, 45, 0.0002) } },
      { type: "Feature", id: 2, properties: atelier, geometry: { type: "MultiPolygon", coordinates: [carre(5.001, 45, 0.0002)] } },
    ],
  };
  assert.equal(batimentDuSite(fc, 45.0001, 5.0001)!.id, 1); // dedans : même une maison
  assert.equal(batimentDuSite(fc, 45.0001, 5.00035), null); // maison à 11 m : pas d'office
  assert.equal(batimentDuSite(fc, 45.0001, 5.00085)!.id, 2); // atelier à 8 m
  assert.equal(batimentDuSite(fc, 45.01, 5.01), null);
  assert.ok(Math.abs(distanceAuPolygone(fc.features[0].geometry, 45.0001, 5.0003) - 0.0001 * 111_320 * Math.cos((45 * Math.PI) / 180)) < 0.5);
  const b = lireBatiment({ usage_1: "Industriel", nature: "Industriel, agricole ou commercial", hauteur: 18.4, nombre_d_etages: 2, date_d_apparition: "1987-01-01", etat_de_l_objet: "En service" }, "x");
  assert.deepEqual(decrireBatiment(b), ["Usage : industriel", "Type : industriel, agricole ou commercial", "Hauteur : 18 m · 2 étages", "Apparu sur les relevés IGN en 1987"]);
});

test("registre des bâtiments : identifiants stables, pas de doublon entre deux boîtes", () => {
  const reg = new Batiments();
  const f = (cleabs: string, x: number) => ({ type: "Feature" as const, properties: { cleabs, usage_1: "Industriel" }, geometry: { type: "Point" as const, coordinates: [x, 45] } });
  assert.equal(reg.ajouter({ type: "FeatureCollection", features: [f("A", 5), f("B", 5.1)] }, [4.9, 44.9, 5.2, 45.1]), 2);
  assert.equal(reg.ajouter({ type: "FeatureCollection", features: [f("B", 5.1), f("C", 5.3)] }), 1);
  assert.deepEqual(reg.collection.features.map((x) => x.id), [1, 2, 3]);
  assert.equal(reg.collection.features[0].properties!.indus, 1);
  assert.equal(reg.dejaCharge([5, 45, 5.1, 45.05]), true);
  assert.equal(reg.dejaCharge([5, 45, 5.3, 45.05]), false);
});

test("emprise du site : l'usine qui contient le point, sinon une zone au nom de l'exploitant (cas ArcelorMittal Dunkerque)", () => {
  const u = new URL(zonesUrl([2.3, 51, 2.4, 51.05]));
  assert.match(u.searchParams.get("CQL_FILTER")!, /^categorie='Industriel et commercial' AND BBOX\(geometrie,2\.30000,51\.00000,2\.40000,51\.05000,'EPSG:4326'\)$/);
  const carre = (x: number, y: number, d: number) => [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]];
  const zone = (props: Record<string, string>, x: number, y: number, d: number) => ({ type: "Feature" as const, properties: props, geometry: { type: "Polygon" as const, coordinates: carre(x, y, d) } });
  const brut: GeoJSON.FeatureCollection = {
    type: "FeatureCollection",
    features: [
      zone({ cleabs: "ZI", nature: "Zone industrielle", toponyme: "Zone Industrielle de Petite Synthe" }, 2.33, 51.01, 0.02),
      zone({ cleabs: "MK", nature: "Usine", toponyme: "Minakem" }, 2.344, 51.009, 0.002),
      zone({ cleabs: "AM", nature: "Usine", toponyme: "ArcelorMittal Dunkerque" }, 2.29, 51.0, 0.03),
    ],
  };
  // le point déclaré tombe dans la zone industrielle, hors de toute usine : on prend l'usine au nom de l'exploitant
  const zs = lireZones(brut, 51.01638, 2.3358).features.map(zoneProps);
  assert.equal(zs[0].d, 0);
  assert.ok(zs[2].ha > 500 && zs[2].d > 1000);
  assert.equal(zoneDuSite(zs, "Arcelormittal France")!.id, "AM");
  // un autre exploitant sans zone à son nom : la zone qui contient le point
  assert.equal(zoneDuSite(zs, "Société Inconnue")!.id, "ZI");
  // point dans l'usine Minakem : l'usine, pas la zone industrielle autour
  const zs2 = lireZones(brut, 51.0098, 2.3448).features.map(zoneProps);
  assert.equal(zoneDuSite(zs2, "Minakem Dunkerque Production")!.id, "MK");
  assert.equal(zoneDuSite(lireZones(brut, 45, 5).features.map(zoneProps), "Rien"), null);
  // cas réel (BD TOPO, 2026-12-19) : « Arcelor Mittal » n'est qu'un objet de 0 ha dans « Port 3000-4000 »
  const port: GeoJSON.FeatureCollection = {
    type: "FeatureCollection",
    features: [
      zone({ cleabs: "P", nature: "Zone industrielle", toponyme: "Port 3000-4000" }, 2.26, 51.02, 0.05),
      zone({ cleabs: "A", nature: "Divers industriel", toponyme: "Arcelor Mittal" }, 2.297, 51.042, 0.0003),
    ],
  };
  const zp = zoneDuSite(lireZones(port, 51.01638, 2.3358).features.map(zoneProps), "Arcelormittal France Dunkerque", "Dunkerque");
  assert.equal(memeExploitant("Port de Dunkerque", "Arcelormittal France Dunkerque", "Dunkerque"), false);
  assert.equal(memeExploitant("Total Raffinerie", "TotalEnergies", null), true);
  assert.equal(memeExploitant("Carrefour Market", "Lafarge Ciments", null), false);
  assert.equal(memeExploitant("TotalEnergies Raffinerie de Donges", "Total Energies Raffinage France", "Donges"), true);
  assert.equal(zp!.id, "P");
  assert.equal(zp!.nom, "Arcelor Mittal · Port 3000-4000");
});

test("photos Commons et webcams Windy : formes lues, entrées incomplètes écartées", () => {
  const c = lireCommons({
    query: {
      pages: {
        "1": {
          pageid: 1,
          title: "File:Usine_de_Lacq.jpg",
          coordinates: [{ lat: 43.4, lon: -0.6 }],
          imageinfo: [{ thumburl: "https://u/thumb/a/480px-Usine.jpg", url: "https://u/a/Usine.jpg", descriptionurl: "https://c/File:Usine", extmetadata: { Artist: { value: '<a href="x">Jean</a>' }, LicenseShortName: { value: "CC BY-SA 4.0" } } }],
        },
        "2": { pageid: 2, title: "File:Carte.svg", coordinates: [{ lat: 1, lon: 1 }], imageinfo: [{ thumburl: "https://u/t.png", url: "https://u/Carte.svg" }] },
        "3": { pageid: 3, title: "File:Sans coordonnées.jpg", imageinfo: [{ thumburl: "https://u/t.jpg", url: "https://u/x.jpg" }] },
      },
    },
  });
  assert.equal(c.length, 1);
  assert.equal(c[0].titre, "Usine de Lacq");
  assert.equal(c[0].auteur, "Jean");
  assert.equal(c[0].grande, "https://u/thumb/a/1280px-Usine.jpg");
  const w = lireWindy({
    webcams: [
      { webcamId: 12, title: "Pau", status: "active", location: { latitude: 43.3, longitude: -0.37, city: "Pau" }, images: { current: { preview: "p", thumbnail: "t" } }, urls: { detail: "https://windy/12" } },
      { webcamId: 13, title: "Hors service", status: "inactive", location: { latitude: 43, longitude: 0 } },
      { title: "Sans id", location: { latitude: 43, longitude: 0 } },
    ],
  });
  assert.equal(w.length, 1);
  assert.deepEqual([w[0].id, w[0].image, w[0].lien], ["12", "p", "https://windy/12"]);
});
