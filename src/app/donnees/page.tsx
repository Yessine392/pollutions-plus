import { SiteNav } from "@/components/usages/SiteNav";
import type { Metadata } from "next";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { cacheLife } from "next/cache";
import { DataAge, LiveStations } from "@/components/DataAge";
import { derniereMesure } from "@/lib/fraicheur";

export const metadata: Metadata = {
  title: "État des données : sources, fraîcheur et contrôles · Pollutions+",
  description:
    "D'où viennent les données de Pollutions+, quand elles ont été mises à jour pour la dernière fois et comment elles sont contrôlées avant publication.",
  alternates: { canonical: "/donnees" },
};

type Jeu = {
  file: string;
  titre: string;
  quoi: string;
  source: string;
  url: string;
  licence: string;
  rythme: string;
  maxDays: number;
};

// Un fichier est « en retard » au-delà de maxDays : même seuil que scripts/check_data.py
const JEUX: Jeu[] = [
  {
    file: "eau",
    titre: "Eau du robinet",
    quoi: "PFAS, nitrates et pesticides, pire valeur sur 12 mois par commune",
    source: "Hub'Eau, qualité de l'eau potable (contrôle sanitaire des ARS)",
    url: "https://hubeau.eaufrance.fr/page/api-qualite-eau-potable",
    licence: "Licence Ouverte 2.0",
    rythme: "chaque mois, le 5",
    maxDays: 45,
  },
  {
    file: "tendances/france",
    titre: "Tendances de long terme",
    quoi: "moyennes annuelles par département : eau du robinet, rivières, nappes, air et rejets industriels ; les séries de chaque point servent aussi à la carte des nitrates depuis 2000",
    source: "Hub'Eau, LCSQA et IREP (Géorisques)",
    url: "https://hubeau.eaufrance.fr/",
    licence: "Licence Ouverte 2.0",
    rythme: "chaque mois, le 8",
    maxDays: 45,
  },
  {
    file: "rivieres",
    titre: "Rivières",
    quoi: "nitrates, glyphosate et AMPA par station, sur 24 mois (les derniers mois publiés quand une agence ou un territoire ne publie plus ou presque plus)",
    source: "Hub'Eau, qualité des cours d'eau (agences de l'eau, OFB)",
    url: "https://hubeau.eaufrance.fr/page/api-qualite-cours-deau",
    licence: "Licence Ouverte 2.0",
    rythme: "chaque mois, le 7",
    maxDays: 45,
  },
  {
    file: "nappes",
    titre: "Nappes phréatiques",
    quoi: "nitrates, atrazine déséthyl et PFAS des eaux souterraines, sur 24 mois ; contours officiels des nappes (Sandre, 2022)",
    source: "Hub'Eau, qualité des nappes (ADES : BRGM, agences de l'eau, ARS) ; Sandre, masses d'eau souterraine",
    url: "https://hubeau.eaufrance.fr/page/api-qualite-nappes",
    licence: "Licence Ouverte 2.0",
    rythme: "chaque mois, le 9",
    maxDays: 45,
  },
  {
    file: "industrie",
    titre: "Rejets industriels",
    quoi: "émissions annuelles déclarées dans l'air et l'eau ; une déclaration 50 fois au-dessus des autres années du même site est écartée",
    source: "Registre des émissions polluantes (IREP, Géorisques)",
    url: "https://www.georisques.gouv.fr/donnees/bases-de-donnees/installations-industrielles-rejetant-des-polluants",
    licence: "Licence Ouverte 2.0",
    rythme: "chaque mois, le 6 (déclarations annuelles)",
    maxDays: 45,
  },
  {
    file: "sols",
    titre: "Sols pollués",
    quoi: "sites où une pollution est connue ou suspectée par l'État (ex-BASOL), instruction en cours ou clôturée",
    source: "Géorisques, service WFS",
    url: "https://www.data.gouv.fr/datasets/information-de-ladministration-concernant-une-pollution-suspectee-ou-averee-ex-basol",
    licence: "Licence Ouverte 2.0",
    rythme: "chaque mois, le 6",
    maxDays: 45,
  },
  {
    file: "stations",
    titre: "Stations de mesure de l'air",
    quoi: "liste et position des stations des AASQA",
    source: "LCSQA, métadonnées des stations",
    url: "https://www.data.gouv.fr/datasets/5b98b648634f415309d52a50",
    licence: "Licence Ouverte 2.0",
    rythme: "chaque mois, le 5",
    maxDays: 45,
  },
  {
    file: "voisins",
    titre: "La France et ses voisins",
    quoi: "particules fines de l'année, estimées de la même façon en France et chez sept voisins, stations européennes et eaux de baignade",
    source: "SatPM (université Washington à Saint-Louis), Agence européenne pour l'environnement, Eurostat",
    url: "https://www.satpm.org/v6-gl-03",
    licence: "CC BY 4.0",
    rythme: "chaque mois, le 21 (un millésime par an)",
    maxDays: 45,
  },
  {
    file: "ammoniac",
    titre: "Ammoniac de l'agriculture",
    quoi: "estimation des tonnes émises par les bâtiments d'élevage et par les champs, par mailles de 0,1° (environ 80 km²), en métropole",
    source: "EMEP/CEIP, d'après l'inventaire officiel de la France",
    url: "https://www.ceip.at/the-emep-grid/gridded-emissions/nh3",
    licence: "CC BY 4.0",
    rythme: "chaque mois, le 18 (un millésime par an)",
    maxDays: 45,
  },
  {
<<<<<<< HEAD
    file: "azote",
    titre: "Azote qui retombe sur les bois",
    quoi: "calcul des kilos d'azote déposés par hectare sur les feuillus, les résineux, les plans d'eau et les pelouses, par mailles de 0,1°, en métropole, et évolution depuis 1990 ; comparaison à neuf stations de pluie",
    source: "MET Norway (modèle EMEP MSC-W), EBAS (NILU), CORINE Land Cover 2018 (Copernicus)",
    url: "https://www.emep.int/mscw/mscw_moddata.html",
    licence: "CC BY 4.0 ; Copernicus",
    rythme: "chaque mois, le 24 (un millésime par an)",
    maxDays: 45,
=======
    file: "lyon",
    titre: "Lyon rue par rue",
    quoi: "air et bruit de nuit calculés tous les 10 m, stations, sols signalés, relief et hauteur de 50 815 immeubles",
    source: "Atmo Auvergne-Rhône-Alpes, Métropole de Lyon, Acoucité, Géorisques, IGN",
    url: "https://www.data.gouv.fr/datasets/cartes-annuelles-2025",
    licence: "ODbL (air), Licence Ouverte 2.0 (le reste)",
    rythme: "une fois par an, à la main",
    maxDays: 400,
>>>>>>> origin/main
  },
  {
    file: "atmo",
    titre: "Indice ATMO officiel",
    quoi: "indice de chaque commune et classe de cinq polluants, résumés par mailles de 12 km",
    source: "Atmo France et associations agréées de surveillance de la qualité de l'air",
    url: "https://www.data.gouv.fr/datasets/indice-de-la-qualite-de-lair-quotidien-par-commune-indice-atmo",
    licence: "ODbL",
    rythme: "chaque jour",
    maxDays: 2,
  },
  {
    file: "pesticides-air",
    titre: "Pesticides mesurés dans l'air",
    quoi: "72 substances cherchées presque partout, moyenne par mois et par semaine, lieu par lieu",
    source: "Atmo France et associations agréées de surveillance de la qualité de l'air (PhytAtmo)",
    url: "https://www.data.gouv.fr/datasets/base-de-donnee-de-surveillance-de-pesticides-dans-l-air-par-les-aasqa-a-partir-de-2002",
    licence: "ODbL",
    rythme: "chaque mois, le 18 (la base évolue une fois par an)",
    maxDays: 45,
  },
  {
    file: "feux",
    titre: "Feux de forêt et leur fumée",
    quoi: "feux de plus de 100 hectares sur douze mois, fumée calculée et particules PM10 mesurées, jour par jour",
    source: "EFFIS et CAMS (Copernicus), Open-Meteo, LCSQA et AASQA",
    url: "https://forest-fire.emergency.copernicus.eu/",
    licence: "CC BY 4.0 et Licence Ouverte 2.0",
    rythme: "chaque jour",
    maxDays: 4,
  },
  {
    file: "no2_sat",
    titre: "NO₂ vu du satellite",
    quoi: "colonne troposphérique moyenne sur 30 jours",
    source: "Copernicus Sentinel-5P TROPOMI (MEEO, AWS Open Data)",
    url: "https://registry.opendata.aws/sentinel5p/",
    licence: "Données Copernicus, libres",
    rythme: "chaque lundi",
    maxDays: 14,
  },
  {
    file: "datacenters",
    titre: "Data centers",
    quoi: "centres de données recensés (recensement incomplet)",
    source: "OpenStreetMap",
    url: "https://www.openstreetmap.org/",
    licence: "ODbL",
    rythme: "chaque mois, le 6",
    maxDays: 45,
  },
  {
    file: "pesticides",
    titre: "Pesticides achetés",
    quoi: "substances actives achetées par code postal de l'acheteur, dernière année publiée",
    source: "OFB, BNV-D traçabilité ; La Poste, base officielle des codes postaux",
    url: "https://www.data.gouv.fr/datasets/achats-de-pesticides-par-code-postal-1",
    licence: "Licence Ouverte 2.0",
    rythme: "chaque mois, le 10 (données annuelles)",
    maxDays: 45,
  },
  {
    file: "casias",
    titre: "Anciens sites industriels",
    quoi: "activités ayant pu polluer le sol (CASIAS, ex-BASIAS), comptées par commune",
    source: "Géorisques, service WFS (BRGM)",
    url: "https://www.data.gouv.fr/datasets/carte-des-anciens-sites-industriels-et-activites-de-services-casias",
    licence: "Licence Ouverte 2.0",
    rythme: "chaque mois, le 10",
    maxDays: 45,
  },
  {
    file: "sis",
    titre: "Secteurs d'information sur les sols",
    quoi: "terrains où une étude de sol est imposée avant de construire",
    source: "Géorisques, service WFS",
    url: "https://www.georisques.gouv.fr/",
    licence: "Licence Ouverte 2.0",
    rythme: "chaque mois, le 10",
    maxDays: 45,
  },
  {
    file: "radon",
    titre: "Potentiel radon",
    quoi: "catégorie de potentiel radon de chaque commune (1 à 3)",
    source: "IRSN (ASNR), via data.gouv.fr",
    url: "https://www.data.gouv.fr/datasets/connaitre-le-potentiel-radon-de-ma-commune",
    licence: "Licence Ouverte",
    rythme: "chaque mois, le 10 (cartographie de 2019)",
    maxDays: 45,
  },
  {
    file: "baignade",
    titre: "Eaux de baignade",
    quoi: "dernier classement sanitaire des sites de baignade surveillés, et chaque prélèvement de leurs quatre dernières saisons",
    source: "Ministère de la Santé (ARS), via data.gouv.fr",
    url: "https://www.data.gouv.fr/datasets/donnees-de-rapportage-de-la-saison-balneaire-1",
    licence: "Licence Ouverte",
    rythme: "chaque mois, le 10 (classement annuel)",
    maxDays: 45,
  },
  {
    file: "chlordecone",
    titre: "Chlordécone aux Antilles",
    quoi: "chlordécone mesurée dans les rivières, les nappes et l'eau du robinet de Guadeloupe et de Martinique",
    source: "Hub'Eau (offices de l'eau, BRGM, ARS)",
    url: "https://hubeau.eaufrance.fr/",
    licence: "Licence Ouverte 2.0",
    rythme: "chaque mois, le 12",
    maxDays: 45,
  },
  {
    file: "nitrates_zv",
    titre: "Zones vulnérables aux nitrates",
    quoi: "délimitation en vigueur des zones vulnérables aux nitrates d'origine agricole (métropole)",
    source: "Sandre, service WFS « zrpe »",
    url: "https://www.data.gouv.fr/datasets/597b455288ee383d2110a729",
    licence: "Licence Ouverte 2.0",
    rythme: "chaque mois, le 12",
    maxDays: 45,
  },
  {
    file: "artif",
    titre: "Artificialisation des sols",
    quoi: "sols naturels, agricoles et forestiers consommés chaque année depuis 2011, part du sol artificialisé et imperméabilisé, par commune",
    source: "Cerema (fichiers fonciers) et IGN OCS GE via Mon Diagnostic Artificialisation, sur data.gouv.fr",
    url: "https://artificialisation.developpement-durable.gouv.fr/",
    licence: "Licence Ouverte 2.0",
    rythme: "chaque mois, le 14 (millésimes annuels)",
    maxDays: 45,
  },
  {
    file: "lumiere",
    titre: "Pollution lumineuse",
    quoi: "lumière envoyée vers le ciel chaque année depuis 2014, son évolution et les extinctions de l'éclairage public, par commune",
    source: "Cerema, cartographie nationale des pratiques d'éclairage nocturne (satellite VIIRS), sur data.gouv.fr",
    url: "https://www.data.gouv.fr/datasets/683ef7d1be0f78757411a7fd",
    licence: "Licence Ouverte 2.0",
    rythme: "chaque mois, le 16 (mise à jour annuelle de la source)",
    maxDays: 45,
  },
  {
    file: "sise",
    titre: "Contrôle sanitaire complet de l'eau du robinet",
    quoi: "conformité de chaque prélèvement sur 12 mois (bactéries, chimie), paramètres en dépassement et acide trifluoroacétique (TFA), par commune",
    source: "Ministère de la Santé, base SISE-Eaux des ARS, fichiers annuels commune par commune sur data.gouv.fr",
    url: "https://www.data.gouv.fr/datasets/resultats-du-controle-sanitaire-de-leau-distribuee-commune-par-commune",
    licence: "Licence Ouverte 2.0",
    rythme: "chaque mois, le 12",
    maxDays: 45,
  },
  {
    file: "rocch",
    titre: "Contaminants des coquillages du littoral",
    quoi: "plomb, mercure, cadmium, PCB, HAP, dioxines et PFAS mesurés dans les moules et les huîtres, dernière mesure de chaque point du réseau",
    source: "Ifremer, réseau ROCCH, jeu de données SEANOE 10.17882/79255",
    url: "https://www.seanoe.org/data/00680/79255/",
    licence: "CC BY 4.0",
    rythme: "chaque mois, le 14 (un fichier par année)",
    maxDays: 45,
  },
  {
    file: "plages",
    titre: "Déchets des plages",
    quoi: "déchets de plus de 2,5 cm comptés sur 100 m de plage, relevé par relevé, avec leur composition : une soixantaine de plages de métropole, trois dernières années publiées. Produit dans le cadre d'EMODnet Chemistry, avec le soutien de la DG MARE",
    source: "EMODnet Chemistry ; relevés du Cedre et de ses partenaires",
    url: "https://emodnet.ec.europa.eu/geonetwork/srv/api/records/15ae0162-f5bd-402a-96a4-fcdf92682817",
    licence: "CC BY 4.0",
    rythme: "chaque mois, le 18 (une édition par an)",
    maxDays: 45,
  },
  {
    file: "ges",
    titre: "Gaz à effet de serre par territoire",
    quoi: "émissions estimées de 2021, en équivalent CO₂, par département et par intercommunalité : transports, industrie, bâtiments, agriculture, déchets, énergie",
    source: "Inventaire territorialisé du Citepa pour le ministère de la Transition écologique (Ecolab), édition 2023",
    url: "https://www.data.gouv.fr/datasets/6931f06c3a3cc103dae27465",
    licence: "Licence Ouverte 2.0",
    rythme: "à chaque nouvelle édition de l'inventaire",
    maxDays: 900,
  },
  {
    file: "metaux",
    titre: "Métaux mesurés dans les sols",
    quoi: "cuivre, plomb, cadmium, mercure, arsenic, zinc, nickel et chrome dans la terre, un prélèvement tous les 16 km en métropole entre 2000 et 2009, avec la borne haute habituelle de chaque région",
    source: "Gis Sol, réseau de mesures de la qualité des sols (RMQS), INRAE Info&Sols (DOI 10.15454/QSXKGA et 10.15454/UEZXBY)",
    url: "https://geodata.inrae.fr/geonetwork/srv/api/records/26f6c739-8601-5849-94b5-f5fb06cb79ed",
    licence: "Licence Ouverte 2.0",
    rythme: "deux fois par an, en janvier et en juillet (une seule campagne publiée)",
    maxDays: 250,
  },
  {
    file: "steu",
    titre: "Stations d'épuration",
    quoi: "avis annuel de l'État sur les rejets, l'équipement et la collecte des stations de 2 000 équivalents-habitants et plus, avec la pollution reçue et le point de rejet",
    source: "Ministère chargé de l'écologie, portail national de l'assainissement collectif",
    url: "https://assainissement.developpement-durable.gouv.fr/pages/data/basededonneesteu.php",
    licence: "Réutilisation libre, source et date à citer",
    rythme: "chaque mois, le 16 (un millésime par an)",
    maxDays: 45,
  },
  {
    file: "navires",
    titre: "Pollution de l'air par les navires",
    quoi: "oxydes d'azote, oxydes de soufre et particules fines rejetés par les navires dans les eaux françaises de métropole, estimés par maille de 0,1 degré ; la place des routes est celle de 2019",
    source: "EMEP/CEIP, inventaire européen spatialisé ; limites en mer : Marine Regions",
    url: "https://www.ceip.at/the-emep-grid/gridded-emissions",
    licence: "CC BY 4.0",
    rythme: "chaque année, le 10 juillet",
    maxDays: 400,
  },
  {
    file: "medicaments",
    titre: "Médicaments dans les rivières",
    quoi: "huit médicaments cherchés dans tous les grands bassins (metformine, paracétamol, oxazépam, carbamazépine, diclofénac, sulfaméthoxazole, ibuprofène, kétoprofène) : part des prélèvements où on les trouve et concentration moyenne, depuis trois ans",
    source: "Hub'Eau, qualité des cours d'eau (agences de l'eau, OFB)",
    url: "https://hubeau.eaufrance.fr/page/api-qualite-cours-deau",
    licence: "Licence Ouverte 2.0",
    rythme: "chaque mois, le 18",
    maxDays: 45,
  },
  {
    file: "rejets_eau",
    titre: "Rejets d'usines directement dans l'eau",
    quoi: "demande chimique en oxygène (DCO) déclarée par les usines qui rejettent directement en rivière ou en mer, à partir de 150 tonnes par an, et cumul le long des cours d'eau",
    source: "Géorisques, registre des émissions polluantes (IREP) ; tracé et débit moyen : HydroRIVERS",
    url: "https://www.georisques.gouv.fr/risques/registre-des-emissions-polluantes",
    licence: "Licence Ouverte 2.0 (registre) ; licence HydroSHEDS (tracé et débit)",
    rythme: "chaque mois, le 6 (déclarations annuelles)",
    maxDays: 45,
  },
  {
    file: "dechets",
    titre: "Décharges et incinérateurs",
    quoi: "méthane déclaré par les décharges et CO₂ déclaré par les incinérateurs, site par site et année par année depuis 2003",
    source: "Géorisques, registre des émissions polluantes (IREP)",
    url: "https://www.georisques.gouv.fr/risques/registre-des-emissions-polluantes",
    licence: "Licence Ouverte 2.0",
    rythme: "chaque mois, le 18 (déclarations annuelles)",
    maxDays: 45,
  },
  {
    file: "mines",
    titre: "Anciennes mines",
    quoi: "2 912 titres miniers expirés de métropole, 45 secteurs de déchets miniers classés par l'État et 254 anciens sites d'uranium",
    source: "Camino (cadastre minier) ; ministère chargé de l'écologie ; ASNR, base MIMAUSA",
    url: "https://camino.beta.gouv.fr",
    licence: "Licence Ouverte 2.0 (titres, uranium) ; licence non précisée pour le classement des déchets",
    rythme: "chaque mois, le 18, pour les titres ; le classement (état 2024) et l'uranium sont relevés à la main",
    maxDays: 45,
  },
  {
    file: "niveau_vie",
    titre: "Niveau de vie et pollution",
    quoi: "niveau de vie médian de chaque commune de métropole, NO₂ de fond sur trois ans et distance de la mairie au site Seveso le plus proche",
    source: "Insee (Filosofi), Ineris et Ecolab, Géorisques",
    url: "https://www.insee.fr/fr/metadonnees/source/serie/s1172",
    licence: "Licence Ouverte 2.0",
    rythme: "chaque trimestre (un millésime par an)",
    maxDays: 130,
  },
  {
    file: "algues",
    titre: "Algues vertes en Bretagne, par secteur",
    quoi: "surface échouée moyenne de 2008 à 2024 dans huit baies et onze vasières, et nitrates de leurs rivières en 2010, 2015, 2020 et 2024",
    source: "Cour des comptes, « La lutte contre la prolifération des algues vertes en Bretagne », juillet 2026",
    url: "https://www.ccomptes.fr/fr/publications/la-lutte-contre-la-proliferation-des-algues-vertes-en-bretagne",
    licence: "Reproduction autorisée, source, titre et date à citer",
    rythme: "vérifié chaque mois, le 17 (rapport de 2026)",
    maxDays: 45,
  },
  {
    file: "algues_grille",
    titre: "Algues vertes en putréfaction, grille de 25 mètres",
    quoi: "part de chaque case couverte lors de douze inventaires d'été, de 2008 à 2022 ; les traces infimes sont retirées",
    source: "DREAL Bretagne, GéoBretagne",
    url: "https://www.data.gouv.fr/datasets/69b203005b213eaf43a4f8bf",
    licence: "Licence Ouverte 2.0",
    rythme: "vérifié chaque mois, le 17",
    maxDays: 45,
  },
  {
    file: "radio",
    titre: "Radioactivité mesurée",
    quoi: "rayonnement gamma de l'air ambiant aux balises du réseau d'alerte Téléray : niveau habituel, extrêmes et déroulé de la dernière semaine publiée",
    source: "ASNR, réseau Téléray, via data.gouv.fr",
    url: "https://www.data.gouv.fr/datasets/6a68a0403419b8952afd95bc",
    licence: "Licence Ouverte 2.0",
    rythme: "chaque semaine, le mardi ; dernière mesure en direct dans la fiche d'une balise",
    maxDays: 14,
  },
  {
    file: "seveso",
    titre: "Établissements Seveso",
    quoi: "sites à risque d'accident majeur, seuil haut et seuil bas, avec leur position et leur état",
    source: "Géorisques, API des installations classées",
    url: "https://www.georisques.gouv.fr/risques/installations/donnees",
    licence: "Licence Ouverte 2.0",
    rythme: "chaque mois, le 7",
    maxDays: 45,
  },
  {
    file: "plastique",
    titre: "Sites et accidents du plastique",
    quoi: "installations classées qui produisent, transforment, trient ou stockent des plastiques (rubriques 2660, 2661, 2662, 2663, 2714, 3410-h), et accidents ARIA qui citent un plastique ou touchent une usine de plastiques",
    source: "Géorisques, API des installations classées ; BARPI, base ARIA ; chiffres nationaux de l'ADEME",
    url: "https://www.georisques.gouv.fr/risques/installations/donnees",
    licence: "Licence Ouverte 2.0 (sites) ; usage non commercial, citer le BARPI (accidents)",
    rythme: "chaque mois, le 8",
    maxDays: 45,
  },
  {
    file: "accidents",
    titre: "Accidents industriels",
    quoi: "accidents d'installations classées en France rattachés à un site Seveso (cité dans le résumé, ou même commune et même activité), et accidents industriels aux conséquences très graves survenus ailleurs, comme AZF",
    source: "BARPI, base ARIA (export intégral sur data.gouv.fr)",
    url: "https://www.aria.developpement-durable.gouv.fr/",
    licence: "Usage non commercial, citer le BARPI",
    rythme: "chaque mois, le 7 (la base est republiée tous les deux mois environ)",
    maxDays: 45,
  },
  {
    file: "parcs",
    titre: "Parcs nationaux et régionaux",
    quoi: "contours et bilan des mesures à l'intérieur",
    source: "OpenStreetMap",
    url: "https://www.openstreetmap.org/",
    licence: "ODbL",
    rythme: "chaque mois, le 8",
    maxDays: 45,
  },
];

type Etat = Jeu & { updated: string | null; lignes: number | null; ecartes: number; derniere: string | null; periode: string | null };

async function etats(): Promise<Etat[]> {
  "use cache";
  cacheLife("days");
  return Promise.all(
    JEUX.map(async (j) => {
      try {
        const d = JSON.parse(await readFile(join(process.cwd(), "public", "data", `${j.file}.json`), "utf8"));
        const lignes = Array.isArray(d.rows) ? d.rows.length : Array.isArray(d.parcs) ? d.parcs.length : d.v ? Object.keys(d.v).length : null;
        let periode: string | null = null;
        if (d.period?.from) periode = `${d.period.from} → ${d.period.to}`;
        else if (d.debut && d.fin) periode = `${d.debut} → ${d.fin}`;
        else if (d.debut) periode = `depuis le ${d.debut}`;
        else if (d.annee) periode = j.file === "pesticides" ? `achats ${d.annee}` : `déclarations ${d.annee}`;
        else if (j.file === "radon") periode = "classement publié en 2019";
        else if (d.publie) periode = `classement publié le ${jour(d.publie)}`;
        else if (Array.isArray(d.periode)) periode = `${d.periode[0]} → ${d.periode[1] - 1}`;
        else if (Array.isArray(d.annees)) periode = `${d.annees[0]} → ${d.annees.at(-1)}`;
        else if (j.file === "tendances/france") periode = `jusqu'en ${d.annee_partielle ?? "–"} (dernière année incomplète)`;
        else if (Array.isArray(d.jours)) periode = d.jours.map((x: { date: string }) => jour(x.date)).join(", ");
        return {
          ...j,
          updated: typeof d.updated === "string" ? d.updated : null,
          lignes,
          ecartes: d.controle?.hors_territoire ?? 0,
          derniere: derniereMesure(d) ?? (typeof d.fin === "string" ? d.fin : null),
          periode,
        };
      } catch {
        return { ...j, updated: null, lignes: null, ecartes: 0, derniere: null, periode: null };
      }
    }),
  );
}

const jour = (s: string | null) => (s ? new Date(s.slice(0, 10)).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }) : "–");

export default async function Page() {
  const list = await etats();
  return (
    <main id="contenu" className="mx-auto min-h-full max-w-4xl px-5 py-10 text-white/80 sm:py-14">
      <SiteNav current="/donnees" />
      <p className="text-[11px] uppercase tracking-[0.2em] text-teal-300/80">Transparence</p>
      <h1 className="mt-1 pp-display text-[2.6rem] leading-[1.05] text-white sm:text-5xl">État des données</h1>
      <p className="mt-4 max-w-2xl text-white/60">
        Chaque carte de Pollutions+ vient d&apos;un jeu de données public, récupéré automatiquement puis contrôlé avant d&apos;être publié.
        Voici pour chacun sa source, sa dernière mise à jour et ce que le contrôle a écarté.
      </p>

      <section className="mt-8 rounded-3xl bg-white/5 p-5 ring-1 ring-white/10">
        <h2 className="text-sm font-semibold text-white">En direct</h2>
        <ul className="mt-3 space-y-2 text-sm">
          <li>
            <strong className="text-white">Stations de mesure de l&apos;air</strong> (LCSQA, données horaires non validées) : <LiveStations />
          </li>
          <li>
            <strong className="text-white">Prévisions de l&apos;air et pollens</strong> (Copernicus CAMS via Open-Meteo) : recalculées au plus
            toutes les 3 heures.
          </li>
        </ul>
      </section>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        {list.map((j) => (
          <article key={j.file} className="rounded-3xl bg-white/5 p-5 ring-1 ring-white/10">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-lg font-semibold text-white">{j.titre}</h2>
              <DataAge iso={j.updated} maxDays={j.maxDays} />
            </div>
            <p className="mt-1 text-sm text-white/60">{j.quoi}</p>
            <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
              <dt className="text-white/45">Collecté le</dt>
              <dd className="tabular-nums">{jour(j.updated)}</dd>
              {j.derniere && (
                <>
                  <dt className="text-white/45">Dernière mesure</dt>
                  <dd className="tabular-nums">{jour(j.derniere)}</dd>
                </>
              )}
              {j.periode && (
                <>
                  <dt className="text-white/45">Période</dt>
                  <dd className="tabular-nums">{j.periode}</dd>
                </>
              )}
              {j.lignes != null && (
                <>
                  <dt className="text-white/45">Éléments</dt>
                  <dd className="tabular-nums">{j.lignes.toLocaleString("fr-FR")}</dd>
                </>
              )}
              <dt className="text-white/45">Rythme</dt>
              <dd>{j.rythme}</dd>
              <dt className="text-white/45">Source</dt>
              <dd>
                <a href={j.url} target="_blank" rel="noreferrer" className="underline decoration-white/30 hover:decoration-white">
                  {j.source}
                </a>{" "}
                <span className="text-white/45">({j.licence})</span>
              </dd>
            </dl>
            {j.ecartes > 0 && (
              <p className="mt-3 text-xs text-amber-200/80">
                {j.ecartes.toLocaleString("fr-FR")} éléments écartés au dernier contrôle : leur position publiée par la source tombe hors de
                France.
              </p>
            )}
          </article>
        ))}
      </div>

      <section className="mt-10 max-w-2xl space-y-3 text-sm leading-relaxed text-white/65">
        <h2 className="text-lg font-semibold text-white">Comment les données sont contrôlées</h2>
        <p>
          À chaque collecte, un contrôle automatique vérifie la structure des fichiers, leur volume (une collecte qui ramène beaucoup moins
          de mesures que la précédente est bloquée), les positions, les dates (ni dans le futur, ni hors période) et les valeurs (jamais
          négatives ni physiquement impossibles). Si le contrôle échoue, rien n&apos;est publié et la version précédente reste en ligne.
        </p>
        <p>
          Les valeurs exceptionnelles, par exemple des nitrates au-dessus de 150 mg/L dans une rivière, ne sont pas retirées : elles sont
          parfois réelles (pollution ponctuelle) et parfois des erreurs de saisie. Elles sont signalées pour vérification mais restent
          affichées telles que publiées par la source. Aucune valeur n&apos;est corrigée ni inventée.
        </p>
        <p>
          La position des usines, des sols pollués et des eaux de baignade est comparée au contour de la commune déclarée et, pour les
          usines, à un second registre officiel. Un point mal placé n&apos;est déplacé que si un registre officiel ou l&apos;adresse déclarée
          donne mieux. Quand rien ne permet de trancher, un cercle en pointillés entoure le point de près et sa bulle dit pourquoi la
          position est approximative.
        </p>
        <p>
          Chaque jour, une veille automatique vérifie que les collectes mensuelles ont bien tourné et que les flux en direct répondent. En
          cas de problème, un signalement est ouvert sur{" "}
          <a
            href="https://github.com/yessine392/pollutions-plus/issues"
            target="_blank"
            rel="noreferrer"
            className="underline decoration-white/30 hover:decoration-white"
          >
            le dépôt public du projet
          </a>
          .
        </p>
      </section>

      <section id="mesure-audience" className="mt-10 max-w-2xl space-y-3 text-sm leading-relaxed text-white/65">
        <h2 className="text-lg font-semibold text-white">Mesure d&apos;audience et erreurs, sans cookie</h2>
        <p>
          Pour savoir quelles pages et quelles cartes servent, et repérer les pannes, le site mesure sa fréquentation lui-même, sans
          service publicitaire, sans cookie et sans rien stocker sur votre appareil. Pour chaque visite sont gardés : la date et
          l&apos;heure, la durée, la page d&apos;arrivée, le nombre de pages et de cartes vues, le site d&apos;où vous venez (son nom de
          domaine ou le nom de campagne du lien), le pays, la région en France métropolitaine, le type d&apos;appareil, le navigateur et le système.
        </p>
        <p>
          Pour ne pas compter deux fois la même personne dans une journée, votre adresse IP et le type de votre navigateur sont
          transformés en une empreinte avec un secret tiré au hasard chaque jour. L&apos;adresse IP n&apos;est jamais enregistrée. Le secret
          est effacé à la première visite du lendemain : l&apos;empreinte ne permet alors plus de remonter à une adresse, ni de relier vos visites d&apos;un
          jour à l&apos;autre. Les erreurs sont regroupées par message, sans lien avec une personne. Les données sont hébergées
          en Europe (Francfort) et les visites sont effacées au bout de 400 jours.
        </p>
        <p>
          Si votre navigateur demande de ne pas être suivi (Do Not Track ou Global Privacy Control), aucune visite n&apos;est comptée.
        </p>
      </section>
    </main>
  );
}
