// « Verdict d'abord » et « Que faire ? » de la fiche commune : à partir des données déjà réunies
// pour la fiche, une liste de constats en langage courant et des gestes concrets, chacun avec le
// bon interlocuteur officiel (mairie, ARS, association de surveillance de l'air, préfecture).
// Fonctions pures, sans accès disque : testées dans tests/que-faire.test.mts.

import type { CommuneSummary } from "./server-data";
import type { CommuneExtra } from "./commune-extra";
import { WATER, RIVER, type WaterKey } from "./pollutants.ts";

export type Ton = "alerte" | "vigilance" | "ok" | "info";
export type Constat = { ton: Ton; titre: string; detail: string; ancre: string };
export type Lien = { label: string; href: string };
export type Geste = { texte: string; lien?: Lien };
export type Bloc = { id: "eau" | "air" | "industrie" | "sols" | "radon" | "chlordecone"; titre: string; ton: Ton; gestes: Geste[] };
export type Contact = { role: string; nom: string; pourquoi: string; href: string };

// ── Annuaires officiels ───────────────────────────────────────────────────

/** Agences régionales de santé : contrôle sanitaire de l'eau, radon, sols pollués. Code région INSEE → sous-domaine. */
const ARS: Record<string, [string, string]> = {
  "11": ["ARS Île-de-France", "iledefrance"],
  "24": ["ARS Centre-Val de Loire", "centre-val-de-loire"],
  "27": ["ARS Bourgogne-Franche-Comté", "bourgogne-franche-comte"],
  "28": ["ARS Normandie", "normandie"],
  "32": ["ARS Hauts-de-France", "hauts-de-france"],
  "44": ["ARS Grand Est", "grand-est"],
  "52": ["ARS Pays de la Loire", "pays-de-la-loire"],
  "53": ["ARS Bretagne", "bretagne"],
  "75": ["ARS Nouvelle-Aquitaine", "nouvelle-aquitaine"],
  "76": ["ARS Occitanie", "occitanie"],
  "84": ["ARS Auvergne-Rhône-Alpes", "auvergne-rhone-alpes"],
  "93": ["ARS Provence-Alpes-Côte d'Azur", "paca"],
  "94": ["ARS Corse", "corse"],
  "01": ["ARS Guadeloupe", "guadeloupe"],
  "02": ["ARS Martinique", "martinique"],
  "03": ["ARS Guyane", "guyane"],
  "04": ["ARS La Réunion", "lareunion"],
  "06": ["ARS Mayotte", "mayotte"],
};

/** Associations agréées de surveillance de la qualité de l'air (une par région, fédération Atmo France). */
const AASQA: Record<string, [string, string]> = {
  "11": ["Airparif", "https://www.airparif.fr"],
  "24": ["Lig'Air", "https://www.ligair.fr"],
  "27": ["Atmo Bourgogne-Franche-Comté", "https://www.atmo-bfc.org"],
  "28": ["Atmo Normandie", "https://www.atmonormandie.fr"],
  "32": ["Atmo Hauts-de-France", "https://www.atmo-hdf.fr"],
  "44": ["Atmo Grand Est", "https://www.atmo-grandest.eu"],
  "52": ["Air Pays de la Loire", "https://www.airpl.org"],
  "53": ["Air Breizh", "https://www.airbreizh.asso.fr"],
  "75": ["Atmo Nouvelle-Aquitaine", "https://www.atmo-nouvelleaquitaine.org"],
  "76": ["Atmo Occitanie", "https://www.atmo-occitanie.org"],
  "84": ["Atmo Auvergne-Rhône-Alpes", "https://www.atmo-auvergnerhonealpes.fr"],
  "93": ["AtmoSud", "https://www.atmosud.org"],
  "94": ["Qualitair Corse", "https://www.qualitaircorse.org"],
  "01": ["Gwad'Air", "https://www.gwadair.fr"],
  "02": ["Madininair", "https://www.madininair.fr"],
  "03": ["Atmo Guyane", "https://www.atmo-guyane.org"],
  "04": ["Atmo Réunion", "https://atmo-reunion.net"],
  "06": ["Hawa Mayotte", "https://www.hawa-mayotte.org"],
};

export const LIENS = {
  eauResultats: "https://sante.gouv.fr/sante-et-environnement/eaux/eau",
  eauInfo: "https://www.service-public.gouv.fr/particuliers/vosdroits/F664",
  mairies: "https://lannuaire.service-public.gouv.fr/navigation/mairie",
  airCarte: "https://www.sante.fr/carte-qualite-air-indice-atmo",
  airEpisode:
    "https://sante.gouv.fr/sante-et-environnement/air-exterieur/qualite-de-l-air-exterieur-10984/article/recommandations-en-cas-d-episode-de-pollution",
  aasqa: "https://www.atmo-france.org/article/laasqa-de-votre-region",
  risques: "https://www.georisques.gouv.fr/mes-risques/connaitre-les-risques-pres-de-chez-moi",
  radon: "https://www.sante.fr/que-faire-en-presence-de-radon-dans-son-logement",
  chlordeconeGuadeloupe: "https://www.guadeloupe.ars.sante.fr/chlordecone-se-proteger-au-quotidien",
} as const;

export const arsUrl = (reg: string) => (ARS[reg] ? `https://www.${ARS[reg][1]}.ars.sante.fr` : null);

/** Site de la préfecture : www.<département>.gouv.fr, sans accents ni apostrophes. Paris : préfecture de police. */
export function prefectureUrl(dep: string, nom: string): string {
  if (dep === "75") return "https://www.prefecturedepolice.interieur.gouv.fr";
  if (dep === "974") return "https://www.reunion.gouv.fr";
  const slug = nom
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `https://www.${slug}.gouv.fr`;
}

// ── Constats et gestes ────────────────────────────────────────────────────

export type QueFaireInput = {
  nom: string;
  s: Pick<CommuneSummary, "eau" | "riviere" | "industrie" | "industrieN" | "seveso" | "sevesoN" | "sols" | "solsN" | "accidentsN"> & Partial<Pick<CommuneSummary, "sise" | "solsLoin">>;
  extra: Pick<CommuneExtra, "radon" | "casias" | "chlordecone" | "pesticides"> | null;
  dep: { code: string; nom: string } | null;
  reg: { code: string; nom: string } | null;
};

const nf = (v: number, d = 0) => v.toLocaleString("fr-FR", { maximumFractionDigits: d });
const km = (d: number) => `${nf(d, d < 10 ? 1 : 0)} km`;
/** « 3 sols pollués » : chaque mot du groupe prend la marque du pluriel. */
const pl = (n: number, mots: string) => `${n} ${mots.split(" ").map((m) => m + (n > 1 ? "s" : "")).join(" ")}`;
/** « à Paris », « au Lamentin », « aux Abymes », « à la Rochelle ». */
export function aCommune(nom: string): string {
  if (/^Le /.test(nom)) return `au ${nom.slice(3)}`;
  if (/^Les /.test(nom)) return `aux ${nom.slice(4)}`;
  if (/^La /.test(nom)) return `à la ${nom.slice(3)}`;
  if (/^L'/.test(nom)) return `à l'${nom.slice(2)}`;
  return `à ${nom}`;
}

/** « ESCHERICHIA COLI /100ML - MF » → « Escherichia coli ». */
export function libelleParametre(s: string) {
  const t = s.split(/ \/| - |\(/)[0].trim().toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Sous ce taux de prélèvements non conformes, l'écart est signalé sans être présenté comme un point à surveiller (1 sur 880 à Paris). */
export const NC_MINEUR = 0.01;

const EAU_NOM: Record<WaterKey, string> = { pfas: "PFAS", no3: "nitrates", pest: "pesticides" };

export function queFaire({ nom, s, extra, dep, reg }: QueFaireInput) {
  const constats: Constat[] = [];
  const blocs: Bloc[] = [];
  const ars = reg && ARS[reg.code] ? { nom: ARS[reg.code][0], href: arsUrl(reg.code)! } : null;
  const aasqa = reg && AASQA[reg.code] ? { nom: AASQA[reg.code][0], href: AASQA[reg.code][1] } : null;
  const arsLien: Lien = ars ? { label: ars.nom, href: ars.href } : { label: "Résultats officiels", href: LIENS.eauResultats };

  // Eau du robinet : la pire analyse des 12 derniers mois, comparée à la limite de qualité.
  const keys = Object.keys(WATER) as WaterKey[];
  const mesures = keys.filter((k) => s.eau[k]);
  const dessus = mesures.filter((k) => s.eau[k]!.max > WATER[k].limit);
  // Conclusions de l'ARS sur tous les paramètres (bactéries, métaux, chaque pesticide…) : les trois mesures
  // ci-dessus peuvent être bonnes alors que l'eau a été déclarée non conforme pour autre chose.
  const sise = s.sise && s.sise.n > 0 ? s.sise : null;
  const nc = sise ? sise.ncBact + sise.ncPc : 0;
  const derog = sise?.derog ?? 0;
  const ncSerieux = !!sise && nc / sise.n >= NC_MINEUR;
  if (dessus.length) {
    for (const k of dessus) {
      const e = s.eau[k]!;
      const w = WATER[k];
      constats.push({
        ton: "alerte",
        titre: `${w.short} au-dessus de la limite dans l'eau du robinet`,
        detail: `Pire analyse sur 12 mois : ${nf(e.max, 3)} ${w.unit}, pour une limite de ${nf(w.limit, 3)} ${w.unit} (${pl(e.n, "analyse")}).`,
        ancre: "eau",
      });
    }
  } else if (nc || derog) {
    // rien à féliciter : le constat officiel est ajouté plus bas
  } else if (mesures.length || sise) {
    const n = mesures.reduce((a, k) => a + s.eau[k]!.n, 0);
    constats.push({
      ton: "ok",
      titre: "L'eau du robinet respecte les limites",
      detail: [
        mesures.length ? `Aucune des ${nf(n)} analyses de ${mesures.map((k) => EAU_NOM[k]).join(", ")} des 12 derniers mois ne dépasse la limite.` : "",
        sise ? `${sise.n > 1 ? `Les ${nf(sise.n)} prélèvements contrôlés par l'ARS sont conformes` : "Le seul prélèvement contrôlé par l'ARS est conforme"}.` : "",
        mesures.length < keys.length ? `Pas d'analyse de ${keys.filter((k) => !s.eau[k]).map((k) => EAU_NOM[k]).join(" ni de ")} publiée au nom de cette commune.` : "",
      ]
        .filter(Boolean)
        .join(" "),
      ancre: "eau",
    });
  } else {
    constats.push({ ton: "info", titre: "Pas d'analyse récente de l'eau du robinet ici", detail: "Aucun résultat publié sur 12 mois pour cette commune dans Hub'Eau.", ancre: "eau" });
  }

  // avec un dépassement déjà signalé, la chimie ne se répète pas : seules les bactéries ajoutent une information
  if (sise && nc && (!dessus.length || sise.ncBact)) {
    const noms = sise.paramsNc.map(([l]) => libelleParametre(l)).join(", ");
    constats.push({
      ton: ncSerieux ? "vigilance" : "info",
      titre: `Eau du robinet : ${pl(nc, "non-conformité")} sur ${pl(sise.n, "prélèvement")}`,
      detail: `Conclusions de l'ARS sur 12 mois : ${[sise.ncBact ? `${nf(sise.ncBact)} en bactéries` : "", sise.ncPc ? `${nf(sise.ncPc)} en chimie` : ""].filter(Boolean).join(", ")}${noms ? ` (${noms})` : ""}. Un réseau d'eau peut servir plusieurs communes.`,
      ancre: "eau",
    });
  } else if (sise && derog && !dessus.length)
    constats.push({
      ton: "vigilance",
      titre: "Eau du robinet distribuée sous dérogation",
      detail: `${pl(derog, "prélèvement")} sur ${nf(sise.n)} au-dessus d'une limite chimique en 12 mois, avec une dérogation accordée le temps de traiter le problème.`,
      ancre: "eau",
    });

  const eauGestes: Geste[] = [];
  if (dessus.includes("no3"))
    eauGestes.push({
      texte:
        "Nitrates au-dessus de 50 mg/L : l'eau est déconseillée aux femmes enceintes et aux nourrissons. Préparez les biberons avec une eau en bouteille portant la mention « convient pour la préparation des aliments des nourrissons ».",
    });
  const surveiller = dessus.length > 0 || ncSerieux || derog > 0;
  if (dessus.includes("pfas") || dessus.includes("pest") || (!dessus.length && surveiller))
    eauGestes.push({
      texte:
        "Un dépassement ne veut pas toujours dire qu'il faut arrêter de boire l'eau : c'est l'ARS qui le décide, selon le niveau et la durée, et la mairie affiche ses consignes. Regardez s'il y a une restriction en cours avant de changer vos habitudes.",
      lien: arsLien,
    });
  eauGestes.push({
    texte: surveiller
      ? "Lisez le dernier bulletin d'analyse de votre réseau : il dit si l'eau est jugée conforme et ce que l'ARS recommande."
      : "Les bulletins d'analyse de votre réseau sont publics, affichés en mairie et joints une fois par an à la facture d'eau.",
    lien: { label: "Résultats commune par commune", href: LIENS.eauResultats },
  });
  eauGestes.push({
    texte: "Une question sur une odeur, une couleur ou un goût inhabituel : appelez d'abord le service des eaux indiqué sur votre facture, ou la mairie.",
    lien: { label: "Trouver sa mairie", href: LIENS.mairies },
  });
  blocs.push({ id: "eau", titre: "Pour l'eau du robinet", ton: dessus.length ? "alerte" : surveiller ? "vigilance" : mesures.length || sise ? "ok" : "info", gestes: eauGestes });

  // Rivière proche : pas de l'eau potable, mais utile pour la baignade, la pêche, l'arrosage.
  if (s.riviere) {
    const r = s.riviere;
    const hauts = (["no3", "gly", "ampa"] as const).filter((k) => (r[k] ?? 0) > RIVER[k].ref);
    if (hauts.length)
      constats.push({
        ton: "vigilance",
        titre: `${r.nom} : ${hauts.map((k) => RIVER[k].short.toLowerCase()).join(", ")} au-dessus du repère`,
        detail: `Station la plus proche à ${km(r.d)}, pire valeur sur 24 mois. Ce n'est pas l'eau du robinet, qui est traitée et contrôlée à part.`,
        ancre: "riviere",
      });
  }

  // Air : il change d'heure en heure, la fiche renvoie vers les alertes en direct.
  constats.push({
    ton: "info",
    titre: "L'air change d'un jour à l'autre",
    detail: "Les pics de pollution et de pollens prévus pour les prochains jours sont plus bas, dans « Alertes ».",
    ancre: "alertes",
  });
  blocs.push({
    id: "air",
    titre: "Pour l'air",
    ton: "info",
    gestes: [
      {
        texte: `Avant une sortie sportive ou avec un enfant, regardez la prévision du jour${aasqa ? ` de ${aasqa.nom}` : ""}, qui surveille l'air de la région.`,
        lien: aasqa ? { label: aasqa.nom, href: aasqa.href } : { label: "Carte de l'indice ATMO", href: LIENS.airCarte },
      },
      {
        texte:
          "Pendant un épisode de pollution : reportez les efforts intenses, évitez les grands axes aux heures de pointe, et en cas d'ozone, les sorties l'après-midi. Personnes fragiles (grossesse, jeunes enfants, plus de 65 ans, asthme, maladie cardiaque) : demandez à votre médecin s'il faut adapter votre traitement.",
        lien: { label: "Recommandations du ministère", href: LIENS.airEpisode },
      },
      { texte: "Aérez votre logement au moins 10 minutes par jour, en évitant les heures de pointe du trafic si vous habitez près d'un grand axe." },
    ],
  });

  // Industrie et risques technologiques.
  const sevHaut = s.seveso.filter((x) => x.seuil === "haut");
  if (sevHaut.length)
    constats.push({
      ton: "vigilance",
      titre: `${pl(s.sevesoN.haut, "site")} Seveso seuil haut à moins de 10 km`,
      detail: `Le plus proche : ${sevHaut[0].nom}, à ${km(Math.min(...sevHaut.map((x) => x.d)))}. Ces sites ont un plan d'urgence et des consignes pour les riverains.`,
      ancre: "seveso",
    });
  else if (s.industrie.length)
    constats.push({
      ton: "info",
      titre: `${pl(s.industrieN, "site industriel")} déclarant des rejets à moins de 10 km`,
      detail: `Le plus proche : ${s.industrie[0].nom}, à ${km(s.industrie[0].d)}. Un site déclarant n'est pas forcément une source de risque pour la commune.`,
      ancre: "industrie",
    });
  if (s.seveso.length || s.industrie.length) {
    const g: Geste[] = [];
    if (s.seveso.length)
      g.push({
        texte:
          "Si la sirène retentit : mettez-vous à l'abri dans un bâtiment, fermez portes et fenêtres, coupez la ventilation, n'allez pas chercher les enfants à l'école (ils y sont protégés) et écoutez la radio. Ne téléphonez qu'en cas d'urgence.",
      });
    g.push({
      texte: "Le document des risques de votre commune (DICRIM) et les plans d'urgence autour des usines sont consultables en mairie et sur Géorisques.",
      lien: { label: "Les risques près de chez moi", href: LIENS.risques },
    });
    g.push({
      texte:
        "Fumées, odeurs ou bruit anormal venant d'une usine : signalez-le à la mairie, qui transmet à l'inspection des installations classées (rattachée à la préfecture). Notez la date, l'heure et le vent.",
      lien: dep ? { label: `Préfecture (${dep.nom})`, href: prefectureUrl(dep.code, dep.nom) } : undefined,
    });
    blocs.push({ id: "industrie", titre: "Face aux industries voisines", ton: sevHaut.length ? "vigilance" : "info", gestes: g });
  }

  // Sols pollués et anciens sites industriels.
  const casias = extra?.casias?.n ?? 0;
  if (s.sols.length)
    constats.push({
      ton: "vigilance",
      titre: `${pl(s.solsN, "sol pollué")} recensé${s.solsN > 1 ? "s" : ""} par l'État à moins de 3 km`,
      detail: `Le plus proche : ${s.sols[0].nom}, à ${km(s.sols[0].d)}. ${/cl[oô]tur/i.test(s.sols[0].statut) ? "Son dossier est clôturé, mais des restrictions d'usage peuvent rester." : /en cours/i.test(s.sols[0].statut) ? "L'État suit encore son dossier." : "L'état de son dossier n'est pas renseigné."}`,
      ancre: "sols",
    });
  const loin = s.solsLoin ?? [];
  if (!s.sols.length && loin.length)
    constats.push({
      ton: "info",
      titre: `${pl(loin.length, "sol pollué")} recensé${loin.length > 1 ? "s" : ""} par l'État dans la commune, loin du centre`,
      detail: `Aucun à moins de 3 km du centre. Le plus proche : ${loin[0].nom}, à ${km(loin[0].d)}.`,
      ancre: "sols",
    });
  const chl = extra?.chlordecone;
  if (s.sols.length || loin.length || casias > 0) {
    blocs.push({
      id: "sols",
      titre: "Pour le jardin et le sol",
      ton: s.sols.length ? "vigilance" : "info",
      gestes: [
        {
          texte:
            "Au potager près d'un ancien site industriel : lavez et épluchez les légumes, lavez-vous les mains après avoir jardiné, et évitez que les jeunes enfants portent la terre à la bouche. Au moindre doute, une analyse de terre lève l'incertitude.",
        },
        {
          texte:
            "Avant d'acheter ou de construire, l'état des risques remis par le vendeur dit si le terrain est en secteur d'information sur les sols (SIS). Vérifiez-le sur Géorisques.",
          lien: { label: "Géorisques", href: LIENS.risques },
        },
        ...(ars ? [{ texte: "Pour une question de santé liée à un sol pollué, l'ARS est l'interlocuteur.", lien: { label: ars.nom, href: ars.href } }] : []),
      ],
    });
  }

  // Chlordécone aux Antilles.
  if (chl) {
    const over = chl.robinet?.over ?? 0;
    constats.push({
      ton: over ? "alerte" : "vigilance",
      titre: over ? "Chlordécone au-dessus de la limite dans l'eau du robinet" : "Commune concernée par la chlordécone",
      detail: chl.robinet
        ? `${pl(chl.robinet.n, "analyse")} de l'eau du robinet depuis ${chl.debut}, ${over ? `${over} au-dessus de ${nf(chl.limite, 2)} µg/L` : "aucune au-dessus de la limite"}. Les sols, les rivières et la pêche restent les principales sources d'exposition.`
        : "Les sols, les rivières et la pêche restent les principales sources d'exposition aux Antilles.",
      ancre: "sol",
    });
    blocs.push({
      id: "chlordecone",
      titre: "Face à la chlordécone",
      ton: over ? "alerte" : "vigilance",
      gestes: [
        {
          texte:
            "Faites analyser gratuitement la terre de votre jardin et les œufs de vos poules avec le programme des jardins familiaux (JAFA) : il dit aussi quoi cultiver selon le résultat.",
          lien: ars ? { label: ars.nom, href: ars.href } : undefined,
        },
        { texte: "Ne mangez pas les poissons ni les crustacés de rivière. En mer, respectez les zones d'interdiction et achetez auprès de pêcheurs professionnels identifiés." },
        { texte: "Les conseils détaillés de l'ARS pour se protéger au quotidien.", lien: { label: "Se protéger au quotidien", href: LIENS.chlordeconeGuadeloupe } },
      ],
    });
  }

  // Radon (potentiel géologique de la commune).
  if (extra?.radon === 3 || extra?.radon === 2) {
    if (extra.radon === 3)
      constats.push({
        ton: "vigilance",
        titre: "Potentiel radon significatif",
        detail: "Ce gaz radioactif naturel sort du sous-sol granitique ou volcanique et peut s'accumuler dans les maisons mal aérées.",
        ancre: "sol",
      });
    blocs.push({
      id: "radon",
      titre: "Contre le radon",
      ton: extra.radon === 3 ? "vigilance" : "info",
      gestes: [
        { texte: "Aérez au moins 10 minutes par jour, hiver comme été, et faites entretenir la ventilation." },
        {
          texte:
            "Mesurez : un détecteur passif posé deux mois en hiver dans la pièce de vie coûte quelques dizaines d'euros. Au-delà de 300 Bq/m³, il faut améliorer la ventilation ou l'étanchéité entre le sol et le logement.",
          lien: { label: "Que faire en présence de radon", href: LIENS.radon },
        },
      ],
    });
  }

  // Tri : alertes d'abord, puis vigilance, bonnes nouvelles, informations.
  const ordre: Record<Ton, number> = { alerte: 0, vigilance: 1, ok: 2, info: 3 };
  constats.sort((a, b) => ordre[a.ton] - ordre[b.ton]);
  blocs.sort((a, b) => ordre[a.ton] - ordre[b.ton]);

  const contacts: Contact[] = [
    { role: "Mairie", nom: `Mairie de ${nom}`, pourquoi: "Bulletins d'analyse de l'eau, consignes locales, risques de la commune", href: LIENS.mairies },
    ...(ars ? [{ role: "Santé", nom: ars.nom, pourquoi: "Contrôle de l'eau potable, radon, sols pollués, chlordécone", href: ars.href }] : []),
    ...(aasqa ? [{ role: "Air", nom: aasqa.nom, pourquoi: "Prévisions et alertes de pollution de l'air dans la région", href: aasqa.href }] : []),
    ...(dep ? [{ role: "État", nom: `Préfecture (${dep.nom})`, pourquoi: "Usines classées, restrictions d'eau, arrêtés de pollution", href: prefectureUrl(dep.code, dep.nom) }] : []),
  ];

  const nAlerte = constats.filter((c) => c.ton === "alerte").length;
  const nVig = constats.filter((c) => c.ton === "vigilance").length;
  const phrase = nAlerte
    ? `${pl(nAlerte, "point")} demande${nAlerte > 1 ? "nt" : ""} votre attention ${aCommune(nom)}${nVig ? `, et ${pl(nVig, "autre")} à surveiller` : ""}.`
    : nVig
      ? `Rien d'urgent ${aCommune(nom)}, mais ${pl(nVig, "point")} à surveiller.`
      : `Rien d'anormal relevé ${aCommune(nom)} dans les données publiques.`;

  return { phrase, ton: (nAlerte ? "alerte" : nVig ? "vigilance" : "ok") as Ton, constats, blocs, contacts };
}
