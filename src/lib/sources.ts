// Sources des données et licences : une seule liste, lue par l'API, les cartes intégrables, la page /licences et les exports.
// Chaque réponse de l'API et chaque intégration rappelle les sources qu'elle utilise et leurs conditions de réutilisation.

export type LicenceId = "lo2" | "odbl" | "cc-by-4" | "copernicus" | "carto" | "hydrosheds" | "barpi" | "assainissement" | "terrain" | "non-precisee";

export const LICENCES: Record<LicenceId, { nom: string; url: string; obligations: string }> = {
  lo2: {
    nom: "Licence Ouverte 2.0 (Etalab)",
    url: "https://www.etalab.gouv.fr/licence-ouverte-open-licence/",
    obligations: "Réutilisation libre, y compris commerciale, à condition de citer la source et la date de dernière mise à jour.",
  },
  odbl: {
    nom: "Open Database License (ODbL 1.0)",
    url: "https://opendatacommons.org/licenses/odbl/1-0/",
    obligations:
      "Citer la source (« © les contributeurs d'OpenStreetMap », « Atmo France et AASQA »). Une base de données dérivée qui est rediffusée doit l'être sous la même licence ODbL (partage à l'identique).",
  },
  "cc-by-4": {
    nom: "Creative Commons Attribution 4.0",
    url: "https://creativecommons.org/licenses/by/4.0/deed.fr",
    obligations: "Réutilisation libre à condition de citer l'auteur et d'indiquer les modifications.",
  },
  copernicus: {
    nom: "Licence des données Copernicus (règlement UE 1159/2013)",
    url: "https://sentinels.copernicus.eu/documents/247904/690755/Sentinel_Data_Legal_Notice",
    obligations: "Accès libre et gratuit. Mentionner « Contient des données Copernicus Sentinel modifiées [année] ».",
  },
  hydrosheds: {
    nom: "Licence HydroSHEDS",
    url: "https://www.hydrosheds.org/products/hydrorivers",
    obligations:
      "Usage libre, commercial ou non, à condition de citer : Lehner, B., Grill G. (2013). Global river hydrography and network routing. Hydrological Processes, 27(15): 2171–2186.",
  },
  terrain: {
    nom: "Mentions des Terrain Tiles",
    url: "https://github.com/tilezen/joerd/blob/master/docs/attribution.md",
    obligations:
      "Usage libre en citant les producteurs : EU-DEM (données et informations Copernicus financées par l'Union européenne), ETOPO1 (NOAA), SRTM et GMTED2010 (USGS), Environment Agency 2015, offene Daten Österreichs, Kartverket.",
  },
  barpi: {
    nom: "Conditions de réutilisation de la base ARIA (BARPI)",
    url: "https://www.data.gouv.fr/datasets/mise-a-disposition-de-lintegralite-de-la-base-aria-analyse-recherche-et-information-sur-les-accidents-du-barpi",
    obligations: "Réutilisation autorisée pour des usages non commerciaux seulement, en citant le BARPI comme source.",
  },
  assainissement: {
    nom: "Conditions du portail national de l'assainissement collectif",
    url: "https://assainissement.developpement-durable.gouv.fr/pages/data/basededonneesteu.php",
    obligations: "Réutilisation libre à condition de citer la source et la date des données.",
  },
  "non-precisee": {
    nom: "Document public, licence non précisée",
    url: "https://www.ecologie.gouv.fr/gestion-lapres-mine",
    obligations: "Tableau publié par le ministère sans licence indiquée : citer la source et la date.",
  },
  carto: {
    nom: "Conditions d'usage CARTO et OpenStreetMap",
    url: "https://carto.com/attributions",
    obligations: "Fond de carte : afficher « © CARTO, © les contributeurs d'OpenStreetMap » sur la carte.",
  },
};

export type SourceId =
  | "eau"
  | "rivieres"
  | "nappes"
  | "industrie"
  | "sols"
  | "stations"
  | "no2_sat"
  | "air"
  | "datacenters"
  | "parcs"
  | "pesticides"
  | "casias"
  | "sis"
  | "radon"
  | "baignade"
  | "baignadeReleves"
  | "artif"
  | "ocsge"
  | "lumiere"
  | "seveso"
  | "accidents"
  | "plastique"
  | "sise"
  | "bruit"
  | "rocch"
  | "steu"
  | "camino"
  | "ddie"
  | "mimausa"
  | "atmo"
  | "contours"
  | "reseau"
  | "fond"
  | "relief";

export type Source = { titre: string; producteur: string; url: string; licence: LicenceId; mention: string };

export const SOURCES: Record<SourceId, Source> = {
  eau: {
    titre: "Qualité de l'eau du robinet",
    producteur: "Ministère de la Santé et ARS, via Hub'Eau (OFB, BRGM)",
    url: "https://hubeau.eaufrance.fr/page/api-qualite-eau-potable",
    licence: "lo2",
    mention: "Hub'Eau, contrôle sanitaire des eaux (ARS)",
  },
  rivieres: {
    titre: "Qualité des cours d'eau",
    producteur: "Agences de l'eau et OFB, via Hub'Eau",
    url: "https://hubeau.eaufrance.fr/page/api-qualite-cours-deau",
    licence: "lo2",
    mention: "Hub'Eau, qualité des cours d'eau",
  },
  nappes: {
    titre: "Qualité des nappes",
    producteur: "ADES (BRGM, agences de l'eau, ARS), via Hub'Eau",
    url: "https://hubeau.eaufrance.fr/page/api-qualite-nappes",
    licence: "lo2",
    mention: "Hub'Eau, qualité des nappes (ADES)",
  },
  industrie: {
    titre: "Registre des émissions polluantes (IREP)",
    producteur: "Ministère de la Transition écologique, Géorisques",
    url: "https://www.georisques.gouv.fr/donnees/bases-de-donnees/installations-industrielles-rejetant-des-polluants",
    licence: "lo2",
    mention: "Géorisques, registre IREP",
  },
  sols: {
    titre: "Sites et sols pollués (ex-BASOL)",
    producteur: "Ministère de la Transition écologique, Géorisques",
    url: "https://www.data.gouv.fr/datasets/information-de-ladministration-concernant-une-pollution-suspectee-ou-averee-ex-basol",
    licence: "lo2",
    mention: "Géorisques, sites et sols pollués",
  },
  stations: {
    titre: "Mesures des stations de l'air",
    producteur: "LCSQA et AASQA",
    url: "https://www.data.gouv.fr/datasets/5b98b648634f415309d52a50",
    licence: "lo2",
    mention: "LCSQA / AASQA",
  },
  no2_sat: {
    titre: "NO₂ vu du satellite",
    producteur: "Copernicus Sentinel-5P TROPOMI (ESA, Commission européenne)",
    url: "https://registry.opendata.aws/sentinel5p/",
    licence: "copernicus",
    mention: "Contient des données Copernicus Sentinel modifiées",
  },
  air: {
    titre: "Prévisions de l'air et pollens",
    producteur: "Copernicus CAMS, via Open-Meteo",
    url: "https://open-meteo.com/en/docs/air-quality-api",
    licence: "cc-by-4",
    mention: "Copernicus CAMS, Open-Meteo (CC BY 4.0)",
  },
  datacenters: {
    titre: "Data centers",
    producteur: "Contributeurs d'OpenStreetMap",
    url: "https://www.openstreetmap.org/copyright",
    licence: "odbl",
    mention: "© les contributeurs d'OpenStreetMap",
  },
  parcs: {
    titre: "Parcs nationaux et régionaux",
    producteur: "Contributeurs d'OpenStreetMap",
    url: "https://www.openstreetmap.org/copyright",
    licence: "odbl",
    mention: "© les contributeurs d'OpenStreetMap",
  },
  pesticides: {
    titre: "Achats de pesticides par code postal",
    producteur: "OFB, BNV-D traçabilité",
    url: "https://www.data.gouv.fr/datasets/achats-de-pesticides-par-code-postal-1",
    licence: "lo2",
    mention: "OFB, BNV-D",
  },
  casias: {
    titre: "Anciens sites industriels (CASIAS)",
    producteur: "BRGM, Géorisques",
    url: "https://www.data.gouv.fr/datasets/carte-des-anciens-sites-industriels-et-activites-de-services-casias",
    licence: "lo2",
    mention: "BRGM, CASIAS",
  },
  sis: {
    titre: "Secteurs d'information sur les sols",
    producteur: "Géorisques",
    url: "https://www.georisques.gouv.fr/",
    licence: "lo2",
    mention: "Géorisques, SIS",
  },
  radon: {
    titre: "Potentiel radon des communes",
    producteur: "IRSN (ASNR)",
    url: "https://www.data.gouv.fr/datasets/connaitre-le-potentiel-radon-de-ma-commune",
    licence: "lo2",
    mention: "IRSN (ASNR)",
  },
  baignade: {
    titre: "Qualité des eaux de baignade",
    producteur: "Ministère de la Santé (ARS)",
    url: "https://www.data.gouv.fr/datasets/qualite-des-sites-de-baignade-1",
    licence: "lo2",
    mention: "Ministère de la Santé, eaux de baignade",
  },
  baignadeReleves: {
    titre: "Saison balnéaire : prélèvements, classements et interdictions de chaque site",
    producteur: "Ministère de la Santé (ARS)",
    url: "https://www.data.gouv.fr/datasets/donnees-de-rapportage-de-la-saison-balneaire-1",
    licence: "lo2",
    mention: "Ministère de la Santé, contrôle sanitaire des baignades",
  },
  artif: {
    titre: "Consommation d'espaces naturels, agricoles et forestiers",
    producteur: "Cerema (fichiers fonciers), Portail national de l'artificialisation",
    url: "https://www.data.gouv.fr/datasets/consommation-despaces-naturels-agricoles-et-forestiers-du-1er-janvier-2011-au-1er-janvier-2025",
    licence: "lo2",
    mention: "Cerema, consommation d'espaces",
  },
  ocsge: {
    titre: "Artificialisation et imperméabilisation des sols (OCS GE)",
    producteur: "IGN, agrégé par commune par Mon Diagnostic Artificialisation",
    url: "https://www.data.gouv.fr/datasets/artificialisation-des-sols-donnees-par-region-departement-scot-commune-et-epci",
    licence: "lo2",
    mention: "IGN OCS GE, Mon Diagnostic Artificialisation",
  },
  lumiere: {
    titre: "Cartographie nationale des pratiques d'éclairage nocturne",
    producteur: "Cerema, d'après les images nocturnes VIIRS (NASA, NOAA)",
    url: "https://www.data.gouv.fr/datasets/683ef7d1be0f78757411a7fd",
    licence: "lo2",
    mention: "Cerema, pratiques d'éclairage nocturne",
  },
  seveso: {
    titre: "Établissements Seveso",
    producteur: "Géorisques, installations classées (ministère de la Transition écologique)",
    url: "https://www.georisques.gouv.fr/risques/installations/donnees",
    licence: "lo2",
    mention: "Géorisques, installations classées",
  },
  accidents: {
    titre: "Accidents industriels (base ARIA)",
    producteur: "BARPI, Bureau d'analyse des risques et pollutions industriels (DGPR)",
    url: "https://www.aria.developpement-durable.gouv.fr/",
    licence: "barpi",
    mention: "BARPI, base ARIA",
  },
  plastique: {
    titre: "Sites du plastique (installations classées)",
    producteur: "Géorisques, installations classées (ministère de la Transition écologique) ; chiffres nationaux ADEME",
    url: "https://www.georisques.gouv.fr/risques/installations/donnees",
    licence: "lo2",
    mention: "Géorisques, installations classées ; ADEME",
  },
  sise: {
    titre: "Contrôle sanitaire complet de l'eau distribuée (SISE-Eaux)",
    producteur: "Ministère de la Santé et ARS, base SISE-Eaux, fichiers annuels commune par commune",
    url: "https://www.data.gouv.fr/datasets/resultats-du-controle-sanitaire-de-leau-distribuee-commune-par-commune",
    licence: "lo2",
    mention: "Ministère de la Santé, SISE-Eaux",
  },
  bruit: {
    titre: "Cartes de bruit stratégiques (routes, voies ferrées, aéroports, industrie)",
    producteur: "Agence européenne pour l'environnement, d'après les cartes rapportées par la France (directive 2002/49/CE)",
    url: "https://noise.discomap.eea.europa.eu/arcgis/rest/services/noiseStoryMap",
    licence: "cc-by-4",
    mention: "© Agence européenne pour l'environnement (AEE), cartes de bruit",
  },
  rocch: {
    titre: "Contaminants chimiques dans les coquillages (réseau ROCCH)",
    producteur: "Ifremer, réseau d'observation de la contamination chimique du littoral (SEANOE)",
    url: "https://www.seanoe.org/data/00680/79255/",
    licence: "cc-by-4",
    mention: "Ifremer, ROCCH (SEANOE)",
  },
  steu: {
    titre: "Stations d'épuration : conformité des rejets, de l'équipement et de la collecte",
    producteur: "Ministère chargé de l'écologie, portail national de l'assainissement collectif",
    url: "https://assainissement.developpement-durable.gouv.fr/pages/data/basededonneesteu.php",
    licence: "assainissement",
    mention: "Ministère chargé de l'écologie, assainissement collectif",
  },
  camino: {
    titre: "Titres miniers expirés : contours, minerais et dates",
    producteur: "Camino, cadastre minier numérique (ministères chargés des mines)",
    url: "https://camino.beta.gouv.fr",
    licence: "lo2",
    mention: "Camino, cadastre minier",
  },
  ddie: {
    titre: "Déchets miniers : secteurs classés selon le risque possible (état 2024)",
    producteur: "Ministère chargé de l'écologie, inventaire de la directive 2006/21/CE établi par Geoderis",
    url: "https://www.ecologie.gouv.fr/gestion-lapres-mine",
    licence: "non-precisee",
    mention: "Ministère chargé de l'écologie, inventaire des déchets miniers 2024",
  },
  mimausa: {
    titre: "Anciens sites miniers d'uranium",
    producteur: "Autorité de sûreté nucléaire et de radioprotection (ASNR), base MIMAUSA",
    url: "https://mimausabdd.asnr.fr",
    licence: "lo2",
    mention: "ASNR, MIMAUSA",
  },
  atmo: {
    titre: "Indice ATMO officiel de la qualité de l'air par commune",
    producteur: "Atmo France et les associations régionales agréées de surveillance de la qualité de l'air (AASQA)",
    url: "https://www.data.gouv.fr/datasets/indice-de-la-qualite-de-lair-quotidien-par-commune-indice-atmo",
    licence: "odbl",
    mention: "Atmo France et AASQA, indice ATMO",
  },
  contours: {
    titre: "Contours des communes",
    producteur: "IGN Admin Express, via france-geojson (Grégoire David)",
    url: "https://github.com/gregoiredavid/france-geojson",
    licence: "lo2",
    mention: "© IGN Admin Express",
  },
  reseau: {
    titre: "Réseau hydrographique (rivières qui s'écoulent)",
    producteur: "HydroRIVERS v1.0, HydroSHEDS (WWF, Université McGill)",
    url: "https://www.hydrosheds.org/products/hydrorivers",
    licence: "hydrosheds",
    mention: "HydroRIVERS (Lehner & Grill 2013)",
  },
  relief: {
    titre: "Relief et fonds marins",
    producteur: "Mapzen Terrain Tiles (AWS Open Data)",
    url: "https://registry.opendata.aws/terrain-tiles/",
    licence: "terrain",
    mention: "Relief : Terrain Tiles (Copernicus EU-DEM, NOAA ETOPO1, USGS SRTM)",
  },
  fond: {
    titre: "Fond de carte",
    producteur: "CARTO, d'après OpenStreetMap",
    url: "https://carto.com/attributions",
    licence: "carto",
    mention: "© CARTO, © les contributeurs d'OpenStreetMap",
  },
};

/** Sources utilisées par la fiche d'une commune et par son indice. */
export const COMMUNE_SOURCES: SourceId[] = ["eau", "sise", "rivieres", "industrie", "sols", "no2_sat", "datacenters", "atmo"];

/** Bloc « sources et licences » joint à chaque réponse de l'API. */
export function credits(ids: SourceId[]) {
  const uniq = [...new Set(ids)];
  const licences = [...new Set(uniq.map((id) => SOURCES[id].licence))];
  return {
    attribution: attribution(uniq),
    sources: uniq.map((id) => ({ id, ...SOURCES[id], licence: LICENCES[SOURCES[id].licence].nom, licence_url: LICENCES[SOURCES[id].licence].url })),
    licences: licences.map((l) => ({ id: l, ...LICENCES[l] })),
    ...(licences.includes("odbl")
      ? {
          odbl: "Une partie de ces données est sous licence ODbL (OpenStreetMap, indice ATMO) : si vous rediffusez une base qui les contient, elle doit rester sous ODbL et citer sa source.",
        }
      : {}),
  };
}

/** Mention courte à afficher sous un graphique, une carte ou un tableau. */
export function attribution(ids: SourceId[]): string {
  return `Pollutions+ d'après ${[...new Set(ids.map((id) => SOURCES[id].mention))].join(" ; ")}`;
}
