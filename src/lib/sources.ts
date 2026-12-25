// Sources des données et licences : une seule liste, lue par l'API, les cartes intégrables, la page /licences et les exports.
// Chaque réponse de l'API et chaque intégration rappelle les sources qu'elle utilise et leurs conditions de réutilisation.

export type LicenceId = "lo2" | "lo1" | "odbl" | "cc-by-4" | "copernicus" | "copernicus-terres" | "carto" | "hydrosheds" | "barpi" | "assainissement" | "ccomptes" | "terrain" | "domaine-public" | "non-precisee";

export const LICENCES: Record<LicenceId, { nom: string; url: string; obligations: string }> = {
  lo2: {
    nom: "Licence Ouverte 2.0 (Etalab)",
    url: "https://www.etalab.gouv.fr/licence-ouverte-open-licence/",
    obligations: "Réutilisation libre, y compris commerciale, à condition de citer la source et la date de dernière mise à jour.",
  },
  lo1: {
    nom: "Licence Ouverte (Etalab, première version)",
    url: "https://www.etalab.gouv.fr/wp-content/uploads/2014/05/Licence_Ouverte.pdf",
    obligations: "Réutilisation libre, y compris commerciale, à condition de citer le producteur et la date de dernière mise à jour.",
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
    obligations: "Accès libre et gratuit. Mentionner « Contient des données Copernicus Sentinel modifiées » et l'année des images.",
  },
  "copernicus-terres": {
    nom: "Données du service Terres de Copernicus (règlement UE 1159/2013)",
    url: "https://land.copernicus.eu/en/data-policy",
    obligations: "Accès libre et gratuit. Citer la source, signaler les données adaptées ou modifiées, ne pas laisser croire à une caution de l'Union européenne.",
  },
  hydrosheds: {
    nom: "Licence HydroSHEDS",
    url: "https://www.hydrosheds.org/products/hydrorivers",
    obligations:
      "Usage libre, commercial ou non, dans un produit dérivé ; les fichiers d'origine ne peuvent pas être redistribués seuls. Citer Lehner, B., Grill G. (2013), Hydrological Processes, 27(15): 2171–2186, et reprendre la mention HydroSHEDS : Pollutions+ incorporates data from the HydroSHEDS version 1 database which is © World Wildlife Fund, Inc. (2006-2022) and has been used herein under license. WWF has not evaluated the data as altered and incorporated within Pollutions+, and therefore gives no warranty regarding its accuracy, completeness, currency or suitability for any particular purpose. Portions of the HydroSHEDS v1 database incorporate data which are the intellectual property rights of © USGS (2006-2008), NASA (2000-2005), ESRI (1992-1998), CIAT (2004-2006), UNEP-WCMC (1993), WWF (2004), Commonwealth of Australia (2007), and Her Royal Majesty and the British Crown and are used under license. The HydroSHEDS v1 database and more information are available at https://www.hydrosheds.org.",
  },
  terrain: {
    nom: "Mentions des Terrain Tiles",
    url: "https://github.com/tilezen/joerd/blob/master/docs/attribution.md",
    obligations:
      "Usage libre en citant les producteurs : EU-DEM (données et informations Copernicus financées par l'Union européenne), ETOPO1 (NOAA), SRTM et GMTED2010 (USGS), Environment Agency 2015, offene Daten Österreichs, Kartverket.",
  },
  "domaine-public": {
    nom: "Domaine public",
    url: "https://www.naturalearthdata.com/about/terms-of-use/",
    obligations: "Aucune condition. La mention de Natural Earth est appréciée, pas obligatoire.",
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
  ccomptes: {
    nom: "Conditions de reproduction de la Cour des comptes",
    url: "https://www.ccomptes.fr/fr/mentions-legales",
    obligations: "Reproduction autorisée en citant www.ccomptes.fr, le titre et la date du document, sans en altérer les chiffres ni le sens.",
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
  | "ges"
  | "metaux"
  | "steu"
  | "navires"
  | "plages"
  | "dechets"
  | "camino"
  | "ddie"
  | "mimausa"
  | "niveauVie"
  | "airCommunes"
  | "algues"
  | "alguesGrille"
  | "radio"
  | "atmo"
  | "ammoniac"
<<<<<<< HEAD
  | "azote"
  | "azoteStations"
  | "corine"
=======
  | "airLyon"
  | "bruitLyon"
  | "microsLyon"
  | "bdTopo"
>>>>>>> origin/main
  | "satpm"
  | "aee_stations"
  | "eurostat"
  | "naturalearth"
  | "pesticidesAir"
  | "feux"
  | "fumee"
  | "contours"
  | "reseau"
  | "fond"
  | "relief"
  | "reliefPres"
  | "zonesNitrates"
  | "contoursNappes"
  | "codesPostaux"
  | "traceFleuves";

export type Source = { titre: string; producteur: string; url: string; licence: LicenceId; mention: string; court?: { mention: string; url: string } };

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
    mention: "Copernicus CAMS, via Open-Meteo (CC BY 4.0)",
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
    licence: "lo1",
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
    licence: "lo1",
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
    titre: "Cartes de bruit stratégiques 2022 (routes et voies ferrées)",
    producteur: "Cerema et Université Gustave Eiffel ; DRIEAT Île-de-France pour la Métropole du Grand Paris (directive 2002/49/CE)",
    url: "https://www.data.gouv.fr/datasets/cartes-de-bruit-strategiques-des-reseaux-routiers-et-ferroviaires-non-concedes-directive-europeenne-2002-49-ce",
    licence: "lo2",
    mention: "Cerema et DRIEAT Île-de-France, cartes de bruit 2022",
  },
  rocch: {
    titre: "Contaminants chimiques dans les coquillages (réseau ROCCH)",
    producteur: "Ifremer, réseau d'observation de la contamination chimique du littoral (SEANOE)",
    url: "https://www.seanoe.org/data/00680/79255/",
    licence: "cc-by-4",
    mention: "Ifremer, ROCCH (SEANOE)",
  },
  plages: {
    titre: "Déchets comptés sur les plages",
    producteur: "EMODnet Chemistry ; relevés du Cedre et de ses partenaires",
    url: "https://emodnet.ec.europa.eu/geonetwork/srv/api/records/15ae0162-f5bd-402a-96a4-fcdf92682817",
    licence: "cc-by-4",
    mention: "EMODnet Chemistry, Commission européenne (DG MARE)",
  },
  ges: {
    titre: "Émissions de gaz à effet de serre par territoire et par secteur (inventaire territorialisé 2021)",
    producteur: "Citepa pour le ministère de la Transition écologique (Ecolab)",
    url: "https://www.data.gouv.fr/datasets/6931f06c3a3cc103dae27465",
    licence: "lo2",
    mention: "Citepa et Ecolab, inventaire territorialisé 2021",
  },
  metaux: {
    titre: "Métaux mesurés dans les sols (réseau RMQS, campagne 2000-2009)",
    producteur: "Gis Sol, INRAE Info&Sols (réseau de mesures de la qualité des sols)",
    url: "https://geodata.inrae.fr/geonetwork/srv/api/records/26f6c739-8601-5849-94b5-f5fb06cb79ed",
    licence: "lo2",
    mention: "Gis Sol, RMQS, INRAE Info&Sols",
  },
  steu: {
    titre: "Stations d'épuration : conformité des rejets, de l'équipement et de la collecte",
    producteur: "Ministère chargé de l'écologie, portail national de l'assainissement collectif",
    url: "https://assainissement.developpement-durable.gouv.fr/pages/data/basededonneesteu.php",
    licence: "assainissement",
    mention: "Ministère chargé de l'écologie, assainissement collectif",
  },
  navires: {
    titre: "Pollution de l'air par les navires, estimée par maille de 0,1°",
    producteur: "EMEP/CEIP, inventaire européen des émissions ; limites en mer : Flanders Marine Institute, Marine Regions",
    url: "https://www.ceip.at/the-emep-grid/gridded-emissions",
    licence: "cc-by-4",
    mention: "EMEP/CEIP ; limites en mer : Marine Regions",
  },
  dechets: {
    titre: "Décharges et incinérateurs : méthane et CO₂ déclarés",
    producteur: "Géorisques, registre des émissions polluantes (IREP, ministère de la Transition écologique)",
    url: "https://www.georisques.gouv.fr/risques/registre-des-emissions-polluantes",
    licence: "lo2",
    mention: "Géorisques, registre des émissions polluantes",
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
  niveauVie: {
    titre: "Niveau de vie médian par commune (Filosofi) et grille de densité",
    producteur: "Insee",
    url: "https://www.insee.fr/fr/metadonnees/source/serie/s1172",
    licence: "lo2",
    mention: "Insee, Filosofi",
  },
  airCommunes: {
    titre: "Concentration de fond du dioxyde d'azote par commune",
    producteur: "Ineris, via l'Ecolab (ministère de la Transition écologique)",
    url: "https://www.data.gouv.fr/datasets/concentration-de-polluants-dans-lair",
    licence: "lo2",
    mention: "Ineris, air par commune",
  },
  algues: {
    titre: "Algues vertes en Bretagne : surfaces échouées et nitrates des rivières, par secteur",
    producteur: "Cour des comptes, « La lutte contre la prolifération des algues vertes en Bretagne » (juillet 2026), d'après le CEVA, la DREAL Bretagne et l'agence de l'eau Loire-Bretagne",
    url: "https://www.ccomptes.fr/fr/publications/la-lutte-contre-la-proliferation-des-algues-vertes-en-bretagne",
    licence: "ccomptes",
    mention: "Cour des comptes, juillet 2026 (www.ccomptes.fr)",
  },
  alguesGrille: {
    titre: "Zones de putréfaction d'algues vertes en Bretagne, douze inventaires de 2008 à 2022",
    producteur: "DREAL Bretagne",
    url: "https://www.data.gouv.fr/datasets/69b203005b213eaf43a4f8bf",
    licence: "lo2",
    mention: "DREAL Bretagne",
  },
  radio: {
    titre: "Radioactivité gamma ambiante mesurée par les balises Téléray",
    producteur: "Autorité de sûreté nucléaire et de radioprotection (ASNR)",
    url: "https://www.data.gouv.fr/datasets/6a68a0403419b8952afd95bc",
    licence: "lo2",
    mention: "ASNR, Téléray",
  },
  atmo: {
    titre: "Indice ATMO officiel de la qualité de l'air par commune",
    producteur: "Atmo France et les associations régionales agréées de surveillance de la qualité de l'air (AASQA)",
    url: "https://www.data.gouv.fr/datasets/indice-de-la-qualite-de-lair-quotidien-par-commune-indice-atmo",
    licence: "odbl",
    mention: "Atmo France et AASQA, indice ATMO",
  },
  satpm: {
    titre: "Particules fines en Europe, moyenne annuelle à 1 km (SatPM V6.GL.03)",
    producteur: "Atmospheric Composition Analysis Group, Washington University in St. Louis",
    url: "https://www.satpm.org/v6-gl-03",
    licence: "cc-by-4",
    mention: "SatPM V6.GL.03 (Shen et al., 2024, université Washington à Saint-Louis)",
  },
  aee_stations: {
    titre: "Mesures validées des stations européennes de qualité de l'air",
    producteur: "Agence européenne pour l'environnement, d'après les déclarations des pays",
    url: "https://eeadmz1-downloads-webapp.azurewebsites.net/",
    licence: "cc-by-4",
    mention: "Agence européenne pour l'environnement, stations de mesure",
  },
  eurostat: {
    titre: "Eaux de baignade d'excellente qualité (sdg_14_40) et population",
    producteur: "Eurostat, d'après l'Agence européenne pour l'environnement",
    url: "https://ec.europa.eu/eurostat/databrowser/view/sdg_14_40/default/table",
    licence: "cc-by-4",
    mention: "Eurostat, eaux de baignade et population",
  },
  naturalearth: {
    titre: "Contours des pays et villes d'Europe",
    producteur: "Natural Earth",
    url: "https://www.naturalearthdata.com/",
    licence: "domaine-public",
    mention: "Natural Earth",
  },
  ammoniac: {
    titre: "Émissions d'ammoniac de l'agriculture, sur la grille EMEP",
    producteur: "EMEP/CEIP, d'après l'inventaire officiel de la France (Citepa)",
    url: "https://www.ceip.at/the-emep-grid/gridded-emissions/nh3",
    licence: "cc-by-4",
    mention: "EMEP/CEIP, émissions d'ammoniac",
  },
<<<<<<< HEAD
  azote: {
    titre: "Dépôts d'azote et de soufre calculés par le modèle EMEP MSC-W",
    producteur: "Institut météorologique norvégien (MET Norway), programme EMEP",
    url: "https://www.emep.int/mscw/mscw_moddata.html",
    licence: "cc-by-4",
    mention: "MET Norway, modèle EMEP",
  },
  azoteStations: {
    titre: "Azote mesuré dans la pluie, stations françaises EMEP/MERA (base EBAS)",
    producteur: "NILU (base EBAS), réseau EMEP/MERA",
    url: "https://ebas.nilu.no",
    licence: "cc-by-4",
    mention: "EBAS (NILU), pluies EMEP/MERA",
  },
  corine: {
    titre: "Occupation du sol CORINE Land Cover 2018",
    producteur: "Agence européenne pour l'environnement, programme Copernicus",
    url: "https://land.copernicus.eu/en/products/corine-land-cover/clc2018",
    licence: "copernicus-terres",
    mention: "CORINE Land Cover 2018",
=======
  airLyon: {
    titre: "Dioxyde d'azote à Lyon, carte annuelle au pas de 10 m",
    producteur: "Atmo Auvergne-Rhône-Alpes",
    url: "https://www.data.gouv.fr/datasets/cartes-annuelles-2025",
    licence: "odbl",
    mention: "Atmo Auvergne-Rhône-Alpes, cartes annuelles",
  },
  bruitLyon: {
    titre: "Bruit routier de nuit à Lyon, carte stratégique au pas de 10 m",
    producteur: "Métropole de Lyon",
    url: "https://www.data.gouv.fr/datasets/bruit-routier-2022-ln-de-la-metropole-de-lyon",
    licence: "lo2",
    mention: "Métropole de Lyon, cartes de bruit 2022",
  },
  microsLyon: {
    titre: "Bruit mesuré à Lyon par l'observatoire acoustique",
    producteur: "Acoucité et Métropole de Lyon",
    url: "https://data.grandlyon.com/",
    licence: "lo2",
    mention: "Acoucité, observatoire du bruit",
  },
  bdTopo: {
    titre: "Immeubles, rues, ponts et relief (BD TOPO, RGE ALTI, Base Adresse Nationale)",
    producteur: "IGN et partenaires de la Base Adresse Nationale",
    url: "https://geoservices.ign.fr/bdtopo",
    licence: "lo2",
    mention: "IGN, BD TOPO et RGE ALTI",
>>>>>>> origin/main
  },
  pesticidesAir: {
    titre: "Pesticides mesurés dans l'air ambiant (base PhytAtmo)",
    producteur: "Atmo France et les associations régionales agréées de surveillance de la qualité de l'air (AASQA)",
    url: "https://www.data.gouv.fr/datasets/base-de-donnee-de-surveillance-de-pesticides-dans-l-air-par-les-aasqa-a-partir-de-2002",
    licence: "odbl",
    mention: "Atmo France et associations agréées de surveillance de la qualité de l'air, PhytAtmo",
  },
  feux: {
    titre: "Surfaces brûlées de plus de 100 hectares, vues par satellite",
    producteur: "Commission européenne, système européen d'information sur les feux de forêt (EFFIS, Copernicus)",
    url: "https://forest-fire.emergency.copernicus.eu/",
    licence: "cc-by-4",
    mention: "EFFIS, Copernicus",
  },
  fumee: {
    titre: "Particules PM10 des feux, modèle CAMS Europe (donnée expérimentale, non validée)",
    producteur: "Service Copernicus de surveillance de l'atmosphère (CAMS), fichiers convertis par Open-Meteo",
    url: "https://open-meteo.com/en/docs/air-quality-api",
    licence: "cc-by-4",
    mention: "CAMS, Copernicus, via Open-Meteo",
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
    // sur la carte, la page liée donne tous les producteurs
    court: { mention: "relief Terrain Tiles", url: "https://github.com/tilezen/joerd/blob/master/docs/attribution.md" },
  },
  reliefPres: {
    titre: "Relief de près et en 3D (LiDAR HD, RGE ALTI)",
    producteur: "IGN, assemblé par Mapterhorn",
    url: "https://mapterhorn.com/attribution/",
    licence: "lo2",
    mention: "Relief de près : IGN, Mapterhorn",
  },
  zonesNitrates: {
    titre: "Zones vulnérables aux nitrates",
    producteur: "Sandre, système d'information sur l'eau (DREAL, OFB)",
    url: "https://www.data.gouv.fr/datasets/zones-vulnerables-metropole",
    licence: "lo2",
    mention: "Sandre, zones vulnérables aux nitrates",
  },
  contoursNappes: {
    titre: "Contours et noms des nappes",
    producteur: "Sandre, masses d'eau souterraine (rapportage 2022)",
    url: "https://services.sandre.eaufrance.fr/telechargement/geo/MDO/MasseDEau/vrap_2022",
    licence: "lo2",
    mention: "Sandre, masses d'eau souterraine",
  },
  codesPostaux: {
    titre: "Base officielle des codes postaux",
    producteur: "La Poste",
    url: "https://www.data.gouv.fr/datasets/base-officielle-des-codes-postaux",
    licence: "lo2",
    mention: "La Poste, codes postaux",
  },
  traceFleuves: {
    titre: "Tracé simplifié des grands cours d'eau",
    producteur: "Natural Earth",
    url: "https://www.naturalearthdata.com/",
    licence: "domaine-public",
    mention: "Natural Earth",
  },
  fond: {
    titre: "Fond de carte",
    producteur: "CARTO, d'après OpenStreetMap",
    url: "https://carto.com/attributions",
    licence: "carto",
    mention: "© CARTO, © les contributeurs d'OpenStreetMap",
  },
};

/** Sources de l'indice : l'eau du robinet et les stations de l'air le notent, le reste donne le contexte. */
const INDICE_SOURCES: SourceId[] = ["eau", "stations", "rivieres", "industrie", "seveso", "sols", "sis", "radon"];

/** Ce que renvoie l'API pour une commune, et ce que montre la fiche à intégrer. */
export const COMMUNE_SOURCES: SourceId[] = [...INDICE_SOURCES, "datacenters"];

/** Export CSV et JSON : la fiche complète, avec le plastique et les accidents ARIA. */
export const SOURCES_EXPORT: SourceId[] = [...COMMUNE_SOURCES, "plastique", "accidents"];

/** Page d'une commune : tout ce qu'elle affiche. */
export const PAGE_COMMUNE_SOURCES: SourceId[] = [
  ...SOURCES_EXPORT,
  "sise",
  "nappes",
  "atmo",
  "air",
  "casias",
  "pesticides",
  "codesPostaux",
  "zonesNitrates",
  "artif",
  "ocsge",
];

/** Page d'un département ou d'une région, et réponse de l'API. */
export const TERRITOIRE_SOURCES: SourceId[] = ["eau", "rivieres", "nappes", "industrie", "sols", "datacenters"];

/** Classements : l'indice moyen, les dépassements, les sites et les sols. */
export const CLASSEMENTS_SOURCES: SourceId[] = ["eau", "stations", "industrie", "sols"];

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
          odbl: "Une partie de ces données est sous licence ODbL (OpenStreetMap, indice ATMO, air de Lyon) : si vous rediffusez une base qui les contient, elle doit rester sous ODbL et citer sa source.",
        }
      : {}),
  };
}

/** Noms des licences d'un groupe de sources, sans doublon, pour les pieds de page et les exports. */
export function nomsLicences(ids: SourceId[]): string {
  return [...new Set(ids.map((id) => LICENCES[SOURCES[id].licence].nom))].join(", ");
}

/** Crédits d'une carte : chaque mention mène à sa source (Open-Meteo et OpenStreetMap demandent un lien à côté de la donnée). */
export function creditsHtml(ids: SourceId[]): string {
  const vus = new Map<string, string>();
  for (const id of ids) {
    const { mention, url } = SOURCES[id].court ?? SOURCES[id];
    if (!vus.has(mention)) vus.set(mention, url);
  }
  return `Données : ${[...vus].map(([m, u]) => `<a href="${u}" target="_blank" rel="noopener">${m}</a>`).join(" ; ")}`;
}

/** Mention courte à afficher sous un graphique, une carte ou un tableau. */
export function attribution(ids: SourceId[]): string {
  return `Pollutions+ d'après ${[...new Set(ids.map((id) => SOURCES[id].mention))].join(" ; ")}`;
}
