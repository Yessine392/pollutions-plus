"use client";

import { type Releve, cleBaignade } from "@/lib/releves";
import { margePays, margesTelephone, panneauMasque } from "@/lib/panneau";
import { useEffect, useMemo } from "react";
import type { Map as MLMap } from "maplibre-gl";
import Link from "next/link";
import LegendeMaisons from "./carte/LegendeMaisons";
import type { Place } from "./PollutionMap";
import { encrePapier } from "@/lib/pollutants";
import { total } from "@/lib/navires";
import { OBJETS, PLAGES_CLASSES, bilanPlages, plageClass, plages } from "@/lib/plages";
import { teinteRampe } from "@/lib/volumes";
import { GES_SECTEURS, partsGes, somme, totauxGes } from "@/lib/ges";
import LegendeBallons from "./carte/LegendeBallons";
import { bilanEvolution, cssEcart, ecart, fmtEcart, inclinaison, milieuEvolution, nomPoint } from "@/lib/evolution";
import { METAUX, bilanMetal, deMetal, fmtTeneur, pxParKm, rayonKm } from "@/lib/metaux";
import { EVOLUTION_KEYS, isEvolution, METAUX_KEYS, isMetal, type MetalKey, type BruitKey, BRUIT_OMS, isBruit, isBruitNuit, rocchClass, rocchRatio, ROCCH_CLASSES, ANTILLES, ALGUES_MILIEUX, BRETAGNE, ligneAlgues, ARTIF_KEYS, ARTIF_RAMP, LUM_KEYS, LUM_RAMP, isLum, BAIGNADE_Q, BIV_COLORS, BIV_KEYS, FOOT_HA, TERR, type ArtifData, type TerrLayers, type TerrKey, bivariate, chlordClass, CHLORD_CLASSES, CLASSES_MINE, MINERAIS, STEU_ETATS, ligneSteu, steuEtat, RADIO_RAMPE, ligneRadio, radioSol, classify, communeValues, fmtKg, isAbsent, isArtif, isBiv, legend, terrKeys, NIVEAU_COULEURS, NIVEAU_KM, NIVEAU_MOTS, type NiveauData, niveauBornes, partsNiveau } from "@/lib/territoire";
import { MEDIC_CLASSES, fmtMedic, ligneMedic, medicClass } from "@/lib/medicaments";

const fmt = (v: number) => v.toLocaleString("fr-FR");

/** Panneau de la vue Territoire : choix de la couche, chiffre clé, légende, palmarès et sources. */
export default function TerritoirePanel({
  terrKey,
  setTerrKey,
  data,
  onPick,
  onReleve,
  volume,
  gesPres,
}: {
  terrKey: TerrKey;
  setTerrKey: (k: TerrKey) => void;
  data: TerrLayers;
  onPick: (p: Place) => void;
  onReleve: (r: Releve) => void;
  /** Choix entre la carte en volume et sa version à plat ; null quand la couche n'en a qu'une */
  volume: { on: boolean; set: (v: boolean) => void } | null;
  /** carte en ballons : bouquets par intercommunalité plutôt que par département */
  gesPres: boolean;
}) {
  const t = TERR[terrKey];
  const absent = t.files.some((f) => isAbsent(data[f]));
  const ready = t.files.every((f) => data[f]);

  // Chlordécone aux Antilles, algues vertes en Bretagne : la carte s'y rend si elle regarde ailleurs ou de trop loin
  useEffect(() => {
    const zone = terrKey === "chlordecone" ? ANTILLES : terrKey === "algues" ? BRETAGNE : null;
    if (!zone) return;
    let timer = 0;
    let tries = 0;
    const fly = () => {
      const map = (window as unknown as { __carte?: MLMap }).__carte;
      if (!map || !map.isStyleLoaded()) {
        if (tries++ < 40) timer = window.setTimeout(fly, 250); // carte pas encore prête (lien direct)
        return;
      }
      const c = map.getCenter();
      const [o, s, e, n] = zone;
      const dedans = c.lng > o - 1 && c.lng < e + 1 && c.lat > s - 1 && c.lat < n + 1;
      if (dedans && (zone === ANTILLES || map.getZoom() > 6.4)) return;
      const wide = window.innerWidth >= 640;
      map.fitBounds(zone, { padding: wide ? { top: zone === BRETAGNE ? 170 : 60, bottom: 60, left: Math.max(430, margePays(panneauMasque()) + 10), right: 40 } : { ...margesTelephone(), left: 20, right: 20 }, duration: 1800, essential: true, ...(zone === BRETAGNE && { maxZoom: 7.5 }) });
    };
    fly();
    return () => window.clearTimeout(timer);
  }, [terrKey]);
  const biv = useMemo(() => (isBiv(terrKey) ? bivariate(terrKey, data) : null), [terrKey, data]);
  const classes = useMemo(() => {
    const v = communeValues(terrKey, data);
    return v ? classify(terrKey, v, data) : null;
  }, [terrKey, data]);

  // Chiffre clé et palmarès de la couche en cours
  const stat = useMemo(() => {
    if (terrKey === "pesticides" && data.pesticides) {
      const rows = data.pesticides.rows;
      // les groupes de grandes villes recouvrent des codes postaux : le total vient du fichier
      const [kg, cmr, gly] = data.pesticides.total ?? [2, 3, 4].map((i) => rows.reduce((s, r) => s + (r[i] as number), 0));
      return {
        big: fmtKg(kg),
        text: `de substances actives achetées en ${data.pesticides.annee}, dont ${fmtKg(cmr)} classées cancérogènes, mutagènes ou toxiques pour la reproduction et ${fmtKg(gly)} de glyphosate.`,
        topTitle: "Codes postaux les plus chargés (kg/km²)",
        top: [...rows]
          .filter((r) => r[5] >= 20)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 5)
          .map((r) => ({ key: r[0], label: `${r[0].replace(/\+/g, ", ")} (${r[6].length} commune${r[6].length > 1 ? "s" : ""})`, value: `${fmt(Math.round(r[1]))} kg/km²` })),
      };
    }
    if (terrKey === "ges" && data.ges && !isAbsent(data.ges)) {
      const d = data.ges;
      const totaux = totauxGes(d);
      const part = (s: number) => Math.round((100 * totaux[s]) / somme(totaux));
      return {
        big: `${Math.round(somme(totaux) / 1e6)} Mt`,
        text: `de gaz à effet de serre émis en ${d.annee}, outre-mer compris sauf Mayotte, absente des données publiées : ${totaux
          .map((_, s) => s)
          .sort((a, b) => totaux[b] - totaux[a])
          .map((s) => `${GES_SECTEURS[s].mot} ${part(s)} %`)
          .join(", ")}.`,
        topTitle: "Intercommunalités qui émettent le plus",
        top: [...d.epci]
          .sort((a, b) => somme(b[7]) - somme(a[7]))
          .slice(0, 6)
          .map((r) => ({ key: r[0], label: r[1], value: `${(somme(r[7]) / 1e6).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} Mt, ${GES_SECTEURS[partsGes(r)[0].secteur].mot}`, releve: { quoi: "ges", cle: r[0] } as Releve })),
      };
    }
    if (terrKey === "casias" && data.casias) {
      const v = Object.values(data.casias.v);
      return {
        big: fmt(data.casias.total),
        text: `anciens sites industriels et activités de service recensés dans ${fmt(v.length)} communes.${data.sis ? ` Et ${fmt(data.sis.total ?? data.sis.rows.length)} secteurs d'information sur les sols (points jaunes), où une étude de sol est obligatoire avant de construire.` : ""}`,
        topTitle: "Communes qui en comptent le plus",
        top: [] as { key: string; label: string; value: string }[],
      };
    }
    if (isArtif(terrKey) && data.artif && !isAbsent(data.artif)) {
      const a = data.artif;
      const f = a.france;
      const [d0, d1] = a.periode;
      const days = (Date.UTC(d1, 0, 1) - Date.UTC(d0, 0, 1)) / 864e5;
      const pc = (x: number) => Math.round((x / Math.max(1, f.parts.hab + f.parts.act + f.parts.infra + f.parts.autre)) * 100);
      const m = a.millesimes_ocs;
      const top = f.top.map(([code, nom, ha]) => ({ key: code, label: nom, value: `${fmt(ha)} ha`, href: `/commune/${code}` }));
      if (terrKey === "artif")
        return {
          big: `${fmt(Math.round(f.ha / 100) * 100)} ha`,
          text: `de champs, prairies et forêts consommés en France du 1er janvier ${d0} au 1er janvier ${d1}, soit ${fmt(Math.round(f.ha / days / FOOT_HA))} terrains de football chaque jour. ${pc(f.parts.hab)} % pour le logement, ${pc(f.parts.act)} % pour l'activité économique, ${pc(f.parts.infra)} % pour les routes et le rail.`,
          topTitle: `Communes qui ont le plus consommé depuis ${d0}`,
          top,
          annuel: f.annuel,
          d0,
        };
      const v = terrKey === "artif-ocs" ? f.ocs : f.imp;
      return {
        big: v != null ? `${v.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %` : "–",
        text:
          terrKey === "artif-ocs"
            ? `du territoire est artificialisé selon l'occupation du sol à grande échelle de l'IGN${m ? ` (photos aériennes de ${m[0]} à ${m[1]} selon les départements)` : ""}, en moyenne pondérée par la surface des communes.`
            : `du territoire est imperméabilisé (bâti, bitume, béton)${m ? `, photos aériennes de ${m[0]} à ${m[1]} selon les départements` : ""}. Le reste du sol artificialisé, ce sont surtout des jardins, pelouses et terrains tassés.`,
        topTitle: "",
        top: [] as { key: string; label: string; value: string }[],
      };
    }
    if (isLum(terrKey) && data.lumiere && !isAbsent(data.lumiere)) {
      const l = data.lumiere;
      const f = l.france;
      const a0 = l.annees[0];
      const a1 = l.annees[l.annees.length - 1];
      const nE = f.pratiques.E ?? 0;
      const nR = f.pratiques.R ?? 0;
      const nA = f.pratiques.A ?? 0;
      const top = f.top_extinction.map(([code, nom, pop, d]) => ({
        key: code,
        label: d ? `${nom} (depuis ${d.slice(0, 4)})` : nom,
        value: `${fmt(Math.round(pop / 1000))} k hab.`,
        href: `/commune/${code}`,
      }));
      const lumYears = { lumiere: f.lumiere, a0 };
      if (terrKey === "lumiere-ext")
        return {
          big: fmt(nE),
          text: `communes éteignent tout leur éclairage public en cœur de nuit, et ${fmt(nR)} l'ont réduit ou rénové. ${fmt(Math.round(f.pop_extinction / 1e5) / 10)} millions d'habitants vivent dans une commune qui éteint totalement.${nA > 0 ? ` ${fmt(nA)} communes ont rallumé après avoir éteint.` : ""} Changements détectés par satellite chaque mois depuis ${a0}.`,
          topTitle: "Grandes villes qui éteignent la nuit",
          top,
          lumYears,
        };
      return {
        big: f.evol != null ? `${f.evol > 0 ? "+" : ""}${fmt(Math.round(f.evol))} %` : "–",
        text: `de lumière envoyée vers le ciel par les communes françaises entre ${a0} et ${a1}, d'après le satellite VIIRS. Les extinctions nocturnes et le passage aux LED ont fait reculer le halo, mais il reste visible depuis presque tout le territoire.`,
        topTitle: "",
        top: [] as { key: string; label: string; value: string }[],
        lumYears,
      };
    }
    if (terrKey === "radon" && data.radon) {
      const v = Object.values(data.radon.v);
      const n3 = v.filter((x) => x === 3).length;
      return {
        big: fmt(n3),
        text: `communes à potentiel radon significatif (catégorie 3) sur ${fmt(v.length)}. Bretagne, Massif central, Vosges et Corse en tête.`,
        topTitle: "",
        top: [],
      };
    }
    if (terrKey === "nitrates" && data.nitrates_zv && !isAbsent(data.nitrates_zv)) {
      const km2 = data.nitrates_zv.km2;
      return {
        big: `${fmt(Math.round(km2 / 1000) * 1000)} km²`,
        text: `classés en zones vulnérables aux nitrates, soit environ ${Math.round((km2 / 543940) * 100)} % de la métropole : presque toutes les grandes plaines agricoles.`,
        topTitle: "",
        top: [] as { key: string; label: string; value: string }[],
      };
    }
    if (terrKey === "chlordecone" && data.chlordecone && !isAbsent(data.chlordecone)) {
      const d = data.chlordecone;
      const rows = d.rows;
      const over = rows.filter((r) => r[5] > d.limite);
      const rob = Object.values(d.robinet);
      const robN = rob.reduce((s, r) => s + r[3], 0);
      const robOver = rob.reduce((s, r) => s + r[5], 0);
      const fmtV = (v: number) => v.toLocaleString("fr-FR", { maximumFractionDigits: v < 10 ? 2 : 1 });
      return {
        big: fmt(over.length),
        text:
          `rivières et captages d'eau souterraine où la chlordécone a dépassé 0,1 µg/L depuis ${d.debut.slice(0, 4)}, sur ${fmt(rows.length)} suivis en Guadeloupe et en Martinique.` +
          (robN ? ` Au robinet, filtré au charbon actif : ${fmt(robN)} analyses, ${robOver ? `${fmt(robOver)} au-dessus de la limite` : "aucune au-dessus de la limite"}.` : ""),
        topTitle: "Les plus contaminés (maximum mesuré)",
        top: [...rows]
          .sort((a, b) => b[5] - a[5])
          .slice(0, 6)
          .map((r) => ({
            key: r[0],
            label: r[1],
            value: `${fmtV(r[5])} µg/L`,
            color: CHLORD_CLASSES[chlordClass(r[5], r[8])].color,
            releve: { quoi: "chlordecone", cle: r[0] } as Releve,
          })),
      };
    }
    if (isMetal(terrKey) && data.metaux && !isAbsent(data.metaux)) {
      const d = data.metaux;
      const m = METAUX[terrKey];
      const b = bilanMetal(d, m.id);
      return {
        big: fmt(b.forts),
        text: `prélèvements contiennent plus ${deMetal(m)} que d'ordinaire dans leur région, sur ${fmt(b.compares)} comparés. La moitié des sols du pays en contiennent moins de ${fmtTeneur(b.mediane)} mg/kg.`,
        topTitle: "Les teneurs les plus fortes",
        top: b.tete.map((r) => ({ key: String(d.rows[r.ligne][0]), label: `Secteur de ${r.nom}`, value: `${fmtTeneur(r.surf)} mg/kg`, releve: { quoi: "metaux", cle: String(d.rows[r.ligne][0]) } as Releve })),
      };
    }
    const evolution = data["carte/evolution"];
    if (isEvolution(terrKey) && evolution && !isAbsent(evolution)) {
      const l = evolution[milieuEvolution(terrKey)];
      const b = bilanEvolution(l);
      const tri = [...l].sort((a, b) => ecart(a) - ecart(b));
      return {
        big: fmt(b.n),
        text: `points suivis depuis ${evolution.avant[0]} : ${fmt(b.baisse)} en baisse, ${fmt(b.hausse)} en hausse, ${fmt(b.n - b.baisse - b.hausse)} à peu près stables. En moyenne, on est passé de ${b.avant.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} à ${b.apres.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} mg par litre.`,
        topTitle: "Les plus fortes baisses, puis hausses",
        top: [...tri.slice(0, 4), ...tri.slice(-4).reverse()].map((r) => ({ key: r[0], label: nomPoint(r).endsWith(`(${r[2]})`) ? nomPoint(r) : `${nomPoint(r)} (${r[2]})`, value: `${fmtEcart(ecart(r), 0)} mg/L`, color: cssEcart(ecart(r), !encrePapier()), releve: { quoi: "evolution", cle: r[0] } as Releve })),
      };
    }
    if (terrKey === "littoral" && data.rocch && !isAbsent(data.rocch)) {
      const d = data.rocch;
      const scored = d.rows.map((r) => ({ r, ratio: rocchRatio(d, r[6]) }));
      const over = scored.filter((x) => (x.ratio ?? 0) > 1);
      const nf = (v: number) => v.toLocaleString("fr-FR", { maximumFractionDigits: 0 });
      return {
        big: fmt(over.length),
        text: `points du littoral où le cadmium ou le plomb des coquillages dépasse le maximum autorisé pour la vente, sur ${fmt(scored.filter((x) => x.ratio != null).length)} comparables parmi les ${fmt(d.rows.length)} suivis par l'Ifremer (dernière mesure de chaque point, ${d.annees[0]} à ${d.annees[d.annees.length - 1]}).`,
        topTitle: "Les plus chargés en métaux",
        top: scored
          .filter((x) => x.ratio != null)
          .sort((a, b) => (b.ratio ?? 0) - (a.ratio ?? 0))
          .slice(0, 6)
          .map(({ r, ratio }) => ({
            key: r[0],
            label: r[1],
            value: `${nf((ratio ?? 0) * 100)} % du max.`,
            color: ROCCH_CLASSES[Math.max(0, rocchClass(ratio))].color,
            releve: { quoi: "littoral", cle: r[0] } as Releve,
          })),
      };
    }
    if (terrKey === "plages" && data.plages) {
      const d = data.plages;
      const b = bilanPlages(d);
      return {
        big: fmt(b.mediane),
        text: `déchets pour 100 m de plage : c'est le relevé médian, sur ${fmt(b.releves)} comptages faits de ${d.annees[0]} à ${d.annees[1]} sur ${b.plages} plages. ${b.sous ? `${fmt(b.sous)} ${b.sous > 1 ? "respectent" : "respecte"}` : "Aucune ne respecte"} la valeur seuil européenne de ${d.seuil}.`,
        topTitle: "Là où l'on en ramasse le plus",
        top: plages(d)
          .sort((x, y) => y.mediane - x.mediane)
          .slice(0, 6)
          .map((p) => ({ key: p.code, label: `${p.nom}, ${p.commune}`, value: fmt(Math.round(p.mediane)), color: PLAGES_CLASSES[plageClass(p.mediane)].color, releve: { quoi: "plages", cle: p.code } as Releve })),
      };
    }
    if (terrKey === "niveau" && data.niveau_vie) {
      const d = data.niveau_vie;
      const [p, ville, campagne] = [partsNiveau(d), partsNiveau(d, (l) => !!l.ville), partsNiveau(d, (l) => !l.ville)];
      const pc = (v: number) => `${Math.round(v * 100)} %`;
      return {
        big: `${pc(p[0].usine)} contre ${pc(p[4].usine)}`,
        text: `des habitants vivent dans une commune dont la mairie est à moins de ${NIVEAU_KM} km d'un site Seveso : d'abord le groupe le plus modeste, puis le plus aisé. En ville, l'écart est de ${pc(ville[0].usine)} contre ${pc(ville[4].usine)} ; à la campagne, il s'inverse (${pc(campagne[0].usine)} contre ${pc(campagne[4].usine)}).`,
        topTitle: "",
        top: [],
      };
    }
    if (terrKey === "steu" && data.steu) {
      const d = data.steu;
      const l = d.rows.map((_, i) => ligneSteu(d, i)).map((s) => ({ s, e: steuEtat(s) }));
      const non = l.filter((x) => x.e === 1 || x.e === 2);
      return {
        big: fmt(non.length),
        text: `stations jugées non conformes en ${d.annee} sur ${fmt(l.length)}, dont ${fmt(l.filter((x) => x.e === 2).length)} qui l'étaient déjà en ${d.annee - 1}. ${fmt(l.filter((x) => x.e === 3).length)} n'ont pas reçu d'avis.`,
        topTitle: "Les plus grosses, non conformes deux ans de suite",
        top: l
          .filter((x) => x.e === 2)
          .sort((a, b) => (b.s.charge ?? 0) - (a.s.charge ?? 0))
          .slice(0, 6)
          .map(({ s }) => ({ key: s.code, label: s.commune, value: `${fmt(s.charge ?? 0)} EH`, color: STEU_ETATS[2].color, releve: { quoi: "steu", cle: s.code } as Releve })),
      };
    }
    if (terrKey === "navires" && data.navires) {
      const d = data.navires;
      const mers = d.mers.map((nom, m) => ({ nom, t: d.serie.nox[m][d.annees.length - 1] }));
      const tous = total(d, "nox");
      return {
        big: `${fmt(Math.round(tous / 1000) * 1000)} t`,
        text: `d'oxydes d'azote rejetées par les navires dans les eaux françaises de métropole en ${d.annee}, selon l'inventaire européen. Le soufre, lui, est passé de ${fmt(Math.round(total(d, "sox", 2019) / 1000) * 1000)} t en 2019 à ${fmt(Math.round(total(d, "sox", 2020) / 1000) * 1000)} t en 2020, quand un carburant moins soufré est devenu obligatoire dans le monde entier.`,
        topTitle: "Oxydes d'azote par mer",
        top: mers.sort((a, b) => b.t - a.t).map(({ nom, t }) => ({ key: nom, label: nom, value: `${Math.round((t / tous) * 100)} %` })),
      };
    }
    if (terrKey === "medicaments" && data.medicaments) {
      const d = data.medicaments;
      const l = d.rows.map((_, i) => ligneMedic(d, i));
      const ok = l.filter((m) => m.n8 != null);
      const { norme } = d;
      return {
        big: `${fmt(norme.depassent)} sur ${fmt(norme.points)}`,
        text: `points de mesure dépassaient en ${norme.annee} la future norme européenne du diclofénac, un anti-inflammatoire. ${fmt(ok.length)} points se comparent entre eux ; ${fmt(l.length - ok.length)} autres ont des analyses trop peu sensibles ou incomplètes.`,
        topTitle: "Le plus de médicaments par prélèvement",
        top: ok
          .sort((a, b) => b.n8! - a.n8! || b.total! - a.total!)
          .slice(0, 6)
          .map((m) => ({ key: m.code, label: m.nom, value: `${m.n8!.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} · ${fmtMedic(m.total!)}`, color: MEDIC_CLASSES[medicClass(m.n8)].color, releve: { quoi: "medicaments", cle: m.code } as Releve })),
      };
    }
    if (terrKey === "mines" && data.mines) {
      const { titres, secteurs, uranium, part } = data.mines;
      const graves = secteurs.rows.filter((s) => CLASSES_MINE[s[9]].rang >= 2);
      return {
        big: fmt(graves.length),
        text: `secteurs de déchets miniers au risque potentiel élevé ou très élevé, sur ${secteurs.rows.length} publiés. Dans ${graves.filter((s) => s[11]).length} d'entre eux, l'état des milieux a été étudié sur place. S'y ajoutent ${fmt(uranium.rows.length)} anciens sites d'uranium et ${fmt(titres.rows.length)} titres miniers expirés, sur ${part.toLocaleString("fr-FR")} % du pays.`,
        topTitle: "Risque potentiel très élevé (classe E)",
        top: secteurs.rows
          .filter((s) => s[9] === "E")
          .sort((a, b) => a[1].localeCompare(b[1], "fr"))
          .map((s) => ({ key: s[0], label: s[1], value: `${s[7].toLowerCase()} · ${s[6]}`, color: MINERAIS[s[8]].color, releve: { quoi: "mines", cle: `s:${s[0]}` } as Releve })),
      };
    }
    if (terrKey === "algues" && data.algues) {
      const d = data.algues;
      const { annees, plages, vasieres } = d.serie;
      const n = annees.length - 1;
      return {
        big: `${fmt(Math.round(vasieres[n]))} ha`,
        text: `d'algues vertes dans les vasières bretonnes au plus fort de ${annees[n]}, et ${fmt(Math.round(plages[n]))} ha en moyenne sur les plages. En ${annees[0]} : ${fmt(Math.round(vasieres[0]))} et ${fmt(Math.round(plages[0]))} ha.`,
        topTitle: "Les plus grandes surfaces, en moyenne",
        top: d.rows
          .map((_, i) => ligneAlgues(d, i))
          .sort((a, b) => b.ha - a.ha)
          .slice(0, 6)
          .map((s) => ({ key: s.code, label: s.nom, value: `${fmt(s.ha)} ha`, color: ALGUES_MILIEUX[s.milieu].color, releve: { quoi: "algues", cle: s.code } as Releve })),
      };
    }
    if (terrKey === "radio" && data.radio) {
      const d = data.radio;
      const l = d.rows.map((_, i) => ligneRadio(d, i));
      const comparables = l.filter((b) => radioSol(b) != null).sort((a, b) => b.med! - a.med!);
      if (!comparables.length) return null;
      return {
        big: `${fmt(Math.round(comparables[Math.floor(comparables.length / 2)].med!))} nSv/h`,
        text: `niveau habituel de la balise du milieu, sur ${fmt(comparables.length)} comparables. ${fmt(l.length - comparables.length)} autres sont en gris : trop peu de mesures valides, altitude inconnue, ou des sondes qui lisent plus bas que les autres.`,
        topTitle: "Les niveaux naturels les plus hauts",
        top: comparables.slice(0, 6).map((b) => ({
          key: b.code,
          label: b.commune,
          value: `${fmt(Math.round(b.med!))} nSv/h`,
          color: `rgb(${teinteRampe(RADIO_RAMPE, radioSol(b)!).map((v) => Math.round(v * 255)).join(" ")})`,
          releve: { quoi: "radio", cle: b.code } as Releve,
        })),
      };
    }
    if (terrKey === "baignade" && data.baignade) {
      const c = data.baignade.columns;
      const iQ = c.indexOf("qualite");
      const rows = data.baignade.rows;
      const bad = rows.filter((r) => r[iQ] === 1);
      const iN = c.indexOf("nom");
      const iCom = c.indexOf("commune");
      const iLon = c.indexOf("lon");
      return {
        big: fmt(bad.length),
        text: `sites de baignade classés en qualité insuffisante${data.baignade.classement ? ` en ${data.baignade.classement}` : ""}, sur ${fmt(rows.length)} surveillés. ${fmt(rows.filter((r) => r[iQ] === 4).length)} sont excellents.`,
        topTitle: "Quelques sites insuffisants",
        top: bad.slice(0, 6).map((r) => ({
          key: `${r[iN]}${r[iLon]}`,
          label: `${String(r[iN]).toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (m) => m.toUpperCase())}`,
          value: String(r[iCom]),
          releve: { quoi: "baignade", cle: cleBaignade(String(r[c.indexOf("insee")]), String(r[iN])) } as Releve,
        })),
      };
    }
    return null;
  }, [terrKey, data]);

  const leg = legend(terrKey, classes);
  const ballons = terrKey === "ges" && volume?.on && data.ges && !isAbsent(data.ges) ? data.ges.ballon[gesPres ? "epci" : "dep"] : 0;
  const sources = t.files
    .flatMap((f) => {
      const d = data[f];
      if (!d || isAbsent(d)) return [];
      return f === "artif" ? [(d as ArtifData).source, (d as ArtifData).source_ocs] : [d.source];
    })
    .filter(Boolean) as string[];

  return (
    <div className="pp-stagger space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {terrKeys
          .filter((k) => !isBiv(k) && (!isArtif(k) || k === "artif") && (!isLum(k) || k === "lumiere") && (!isBruit(k) || k === "bruit") && (!isMetal(k) || k === "metaux") && (!isEvolution(k) || k === "evolution"))
          .map((k) => {
            const grp = isArtif(k) ? isArtif : isLum(k) ? isLum : isBruit(k) ? isBruit : isMetal(k) ? isMetal : isEvolution(k) ? isEvolution : null;
            const on = grp ? grp(terrKey) : terrKey === k;
            return (
              <button key={k} onClick={() => !(grp && on) && setTerrKey(k)} data-active={on} aria-pressed={on} className="pp-chip">
                {isArtif(k) ? "Artificialisation" : isLum(k) ? "Lumière la nuit" : isBruit(k) ? "Bruit" : isMetal(k) ? "Métaux des sols" : isEvolution(k) ? "Nitrates depuis 2000" : TERR[k].short}
              </button>
            );
          })}
        <button onClick={() => !isBiv(terrKey) && setTerrKey("x-pest")} data-active={isBiv(terrKey)} aria-pressed={isBiv(terrKey)} className="pp-chip">
          Croiser
        </button>
      </div>
      {isBiv(terrKey) && (
        <div className="pp-seg flex gap-1 rounded-xl p-0.5" role="group" aria-label="Mesures croisées">
          {BIV_KEYS.map((k) => (
            <button key={k} onClick={() => setTerrKey(k)} data-active={terrKey === k} aria-pressed={terrKey === k} className="pp-seg-btn flex-1 rounded-lg px-1.5 py-1.5 text-[11px]">
              {TERR[k].short}
            </button>
          ))}
        </div>
      )}
      {isArtif(terrKey) && (
        <div className="pp-seg flex gap-1 rounded-xl p-0.5" role="group" aria-label="Mesure de l'artificialisation">
          {ARTIF_KEYS.map((k) => (
            <button key={k} onClick={() => setTerrKey(k)} data-active={terrKey === k} aria-pressed={terrKey === k} className="pp-seg-btn flex-1 rounded-lg px-1.5 py-1.5 text-[11px]">
              {TERR[k].short}
            </button>
          ))}
        </div>
      )}
      {isLum(terrKey) && (
        <div className="pp-seg flex gap-1 rounded-xl p-0.5" role="group" aria-label="Mesure de la pollution lumineuse">
          {LUM_KEYS.map((k) => (
            <button key={k} onClick={() => setTerrKey(k)} data-active={terrKey === k} aria-pressed={terrKey === k} className="pp-seg-btn flex-1 rounded-lg px-1.5 py-1.5 text-[11px]">
              {TERR[k].short}
            </button>
          ))}
        </div>
      )}
      {isBruit(terrKey) && (
        <div className="space-y-1.5">
          <div className="pp-seg flex gap-1 rounded-xl p-0.5" role="group" aria-label="Source de bruit">
            {(["bruit", "bruit-rail"] as const).map((k) => {
              const on = terrKey.replace("-nuit", "") === k;
              // la période choisie reste en passant des routes aux trains
              const cible = isBruitNuit(terrKey) ? (`${k}-nuit` as BruitKey) : k;
              return (
                <button key={k} onClick={() => !on && setTerrKey(cible)} data-active={on} aria-pressed={on} className="pp-seg-btn flex-1 rounded-lg px-1.5 py-1.5 text-[11px]">
                  {TERR[k].short}
                </button>
              );
            })}
          </div>
          <div className="pp-seg flex gap-1 rounded-xl p-0.5" role="group" aria-label="Période">
            {[false, true].map((nuit) => {
              const on = isBruitNuit(terrKey) === nuit;
              const base = terrKey.replace("-nuit", "") as "bruit" | "bruit-rail";
              return (
                <button key={String(nuit)} onClick={() => setTerrKey(nuit ? `${base}-nuit` : base)} data-active={on} aria-pressed={on} className="pp-seg-btn flex-1 rounded-lg px-1.5 py-1.5 text-[11px]">
                  {nuit ? "La nuit" : "Sur 24 heures"}
                </button>
              );
            })}
          </div>
        </div>
      )}
      {isMetal(terrKey) && (
        <div className="pp-seg grid grid-cols-4 gap-1 rounded-xl p-0.5" role="group" aria-label="Métal">
          {METAUX_KEYS.map((k) => (
            <button key={k} onClick={() => setTerrKey(k)} data-active={terrKey === k} aria-pressed={terrKey === k} className="pp-seg-btn rounded-lg px-1.5 py-1.5 text-[11px]">
              {TERR[k].short}
            </button>
          ))}
        </div>
      )}
      {isEvolution(terrKey) && (
        <div className="pp-seg flex gap-1 rounded-xl p-0.5" role="group" aria-label="Milieu">
          {EVOLUTION_KEYS.map((k) => (
            <button key={k} onClick={() => setTerrKey(k)} data-active={terrKey === k} aria-pressed={terrKey === k} className="pp-seg-btn flex-1 rounded-lg px-1.5 py-1.5 text-[11px]">
              {TERR[k].short}
            </button>
          ))}
        </div>
      )}
      {volume && (
        <div className="flex items-center gap-2 text-[11px]">
          <span className="pp-eyebrow">Carte</span>
          <div className="pp-seg flex flex-1 gap-1 rounded-xl p-0.5" role="group" aria-label="Représentation de la carte">
            {([true, false] as const).map((v) => (
              <button key={String(v)} onClick={() => volume.set(v)} data-active={volume.on === v} aria-pressed={volume.on === v} className="pp-seg-btn flex-1 rounded-lg px-1.5 py-1.5">
                {v ? "En volume" : "À plat"}
              </button>
            ))}
          </div>
        </div>
      )}
      <p className="text-xs leading-relaxed text-white/65">{t.blurb}</p>
      {isMetal(terrKey) && <MetauxLegende k={terrKey} />}
      {isEvolution(terrKey) && <SequinsLegende volume={!!volume?.on} />}
      {absent ? (
        <p className="text-xs leading-relaxed text-white/50">
          Nouvelle couche : les données arrivent avec la prochaine collecte automatique (le 12 du mois, ou dès la mise en ligne).
        </p>
      ) : (
        !ready && <p className="text-xs text-white/45">Chargement des données…</p>
      )}
      {biv && <BivLegend biv={biv} />}
      {stat && (
        <div className="pp-kpi">
          <p className="pp-accent-text">{stat.big}</p>
          <p className="text-xs leading-relaxed text-white/70">{stat.text}</p>
          {"annuel" in stat && stat.annuel && <ArtifYears annuel={stat.annuel} d0={stat.d0} />}
          {"lumYears" in stat && stat.lumYears && <LumYears {...stat.lumYears} />}
        </div>
      )}
      {ballons > 0 && <LegendeBallons tonnes={ballons} />}
      {terrKey === "niveau" && volume?.on && data.niveau_vie && <LegendeMaisons clair={encrePapier()} />}
      {terrKey === "niveau" && data.niveau_vie && <NiveauBarres d={data.niveau_vie} />}
      {isBruit(terrKey) && !absent && <BruitNote k={terrKey} />}
      {ballons === 0 && leg.length > 0 && (
        <ul className="space-y-1">
          {leg.map((l) => (
            <li key={l.label} className="flex items-center gap-2 text-[11px] text-white/65">
              <span className="h-2.5 w-5 shrink-0 rounded-sm ring-1 ring-white/10" style={{ background: l.color }} />
              {l.label}
            </li>
          ))}
          {terrKey === "casias" && data.sis && (
            <li className="flex items-center gap-2 text-[11px] text-white/65">
              <span className="ml-1.5 h-2.5 w-2.5 shrink-0 rounded-full border border-orange-900 bg-amber-200" />
              <span className="ml-1.5">secteur d&apos;information sur les sols (cerclé de pointillés : position approximative)</span>
            </li>
          )}
        </ul>
      )}
      {stat && stat.top.length > 0 && (
        <div>
          <p className="mb-1 pp-eyebrow">{stat.topTitle}</p>
          <ol className="space-y-0.5">
            {stat.top.map((r) => {
              const pl = (r as { place?: Place }).place;
              const fiche = (r as { releve?: Releve }).releve;
              const href = (r as { href?: string }).href;
              if (href)
                return (
                  <li key={r.key}>
                    <a href={href} className="flex w-full items-baseline gap-2 pp-row rounded-lg px-2 py-1 text-left text-xs">
                      <span className="flex-1 truncate text-white/80">{r.label}</span>
                      <span className="pp-num text-white/55">{r.value}</span>
                    </a>
                  </li>
                );
              return (
                <li key={r.key}>
                  <button
                    disabled={!pl && !fiche}
                    onClick={() => (fiche ? onReleve(fiche) : pl && onPick(pl))}
                    className="flex w-full items-baseline gap-2 pp-row rounded-lg px-2 py-1 text-left text-xs"
                  >
                    <span className="flex-1 truncate text-white/80">{r.label}</span>
                    <span className="pp-num text-white/55" style={(r as { color?: string }).color ? { color: (r as { color?: string }).color } : undefined}>
                      {r.value}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      )}
      {isArtif(terrKey) && (
        <p className="text-[11px] leading-relaxed text-white/40">
          Survolez une commune pour ses trois mesures. Sa fiche détaille chaque année, la destination des sols consommés et son rythme
          depuis 2021 face à l&apos;objectif de la loi. Pour aller plus loin :{" "}
          <a className="underline decoration-white/20 hover:text-white/70" href="https://mondiagartif.beta.gouv.fr/" target="_blank" rel="noreferrer">
            Mon Diagnostic Artificialisation
          </a>{" "}
          et le{" "}
          <a className="underline decoration-white/20 hover:text-white/70" href="https://artificialisation.developpement-durable.gouv.fr/cartographie-artificialisation" target="_blank" rel="noreferrer">
            portail de l&apos;artificialisation
          </a>
          .
        </p>
      )}
      {isLum(terrKey) && (
        <p className="text-[11px] leading-relaxed text-white/40">
          Survolez une commune pour sa lumière, son évolution et sa pratique d&apos;éclairage. Pour voir la France de nuit en image, choisissez le fond
          « Lumières la nuit » dans le bouton Fonds. Données :{" "}
          <a className="underline decoration-white/20 hover:text-white/70" href="https://www.data.gouv.fr/datasets/683ef7d1be0f78757411a7fd" target="_blank" rel="noreferrer">
            cartographie nationale des pratiques d&apos;éclairage nocturne
          </a>{" "}
          (Cerema).
        </p>
      )}
      {terrKey === "baignade" && (
        <p className="text-[11px] text-white/40">
          Points agrandis : qualité {BAIGNADE_Q[2].label.toLowerCase()} ou {BAIGNADE_Q[1].label.toLowerCase()}. Cliquez sur un point pour tous ses prélèvements.
        </p>
      )}
      {terrKey === "ges" && (
        <p className="text-[11px] leading-relaxed text-white/40">
          Cliquez sur un bouquet pour sa fiche. L&apos;inventaire vaut à l&apos;échelle de l&apos;intercommunalité, pas de la commune. Les forêts, qui absorbent du CO₂, ne sont pas
          comptées ; les transports comprennent une part des trajets internationaux. Paris et les trois départements voisins forment un seul bouquet, et une intercommunalité sous 25 000 tonnes n&apos;a pas de ballon. Données :{" "}
          <a className="underline decoration-white/20 hover:text-white/70" href="https://www.data.gouv.fr/datasets/6931f06c3a3cc103dae27465" target="_blank" rel="noreferrer">
            inventaire territorialisé du Citepa
          </a>
          , publié par le ministère de la Transition écologique.
        </p>
      )}
      {terrKey === "littoral" && (
        <p className="text-[11px] leading-relaxed text-white/40">
          Cliquez sur un point pour ses métaux et le nombre d&apos;autres contaminants mesurés (PCB, HAP, dioxines, PFAS). Les mesures
          faites au poids sec sont ramenées au poids frais avec la matière sèche du même point. Le mercure n&apos;entre pas dans la
          comparaison : son unité publiée ne dit pas de quel poids il s&apos;agit. Le maximum autorisé
          s&apos;applique aux coquillages vendus : un dépassement déclenche le déclassement ou la fermeture de la zone de production, pas
          forcément un risque pour un repas isolé. Données :{" "}
          <a className="underline decoration-white/20 hover:text-white/70" href="https://www.seanoe.org/data/00680/79255/" target="_blank" rel="noreferrer">
            Ifremer, réseau ROCCH
          </a>
          .
        </p>
      )}
      {terrKey === "navires" && data.navires && (
        <p className="text-[11px] leading-relaxed text-white/40">
          Cliquez en mer pour le détail d&apos;une maille de 8 km sur 11. Ce sont des calculs à partir du trafic et des carburants, pas des
          mesures. La place des routes est celle de {data.navires.annee_routes} : depuis, seuls les totaux par mer changent. Autour de Marseille,
          l&apos;inventaire paraît trop bas, et aucun chiffre n&apos;est donné par port. Les rejets dans l&apos;eau ne sont pas
          comptés, ni la navigation nationale. Données :{" "}
          <a className="underline decoration-white/20 hover:text-white/70" href={data.navires.url} target="_blank" rel="noreferrer">
            inventaire EMEP/CEIP
          </a>
          , limites en mer :{" "}
          <a className="underline decoration-white/20 hover:text-white/70" href="https://www.marineregions.org/" target="_blank" rel="noreferrer">
            Marine Regions
          </a>
          .
        </p>
      )}
      {terrKey === "plages" && data.plages && (
        <div className="space-y-2">
          <p className="text-[11px] text-white/50">Ce que l&apos;on trouve, en moyenne sur ces plages</p>
          <ul className="space-y-1 text-xs">
            {data.plages.categories
              .map((c, k) => ({ c, part: plages(data.plages!).reduce((s, p) => s + p.parts[k], 0) / data.plages!.rows.length }))
              .sort((a, b) => b.part - a.part)
              .map(({ c, part }) => (
                <li key={c} className="flex items-center gap-2 text-white/75">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-black/25" style={{ background: OBJETS[c].color }} aria-hidden="true" />
                  <span className="min-w-0 flex-1">{OBJETS[c].label}</span>
                  <span className="pp-num text-white/90">{(part * 100).toLocaleString("fr-FR", { maximumFractionDigits: 0 })} %</span>
                </li>
              ))}
          </ul>
          <p className="text-[11px] leading-relaxed text-white/40">
            Cliquez sur une plage pour voir ses relevés un par un. Ces plages sont un échantillon suivi avec la même méthode, pas la liste de
            toutes les plages sales, et l&apos;outre-mer n&apos;y figure pas. Données :{" "}
            <a className="underline decoration-white/20 hover:text-white/70" href={data.plages.url} target="_blank" rel="noreferrer">
              EMODnet Chemistry
            </a>
            , relevés du Cedre et de ses partenaires.
          </p>
        </div>
      )}
      {isEvolution(terrKey) && (
        <p className="text-[11px] leading-relaxed text-white/40">
          Cliquez sur un sequin pour la courbe année par année. Un point compte s&apos;il est mesuré au moins quatre années sur cinq au début, autant à la
          fin, et 80 % des années en tout{terrKey === "evolution" ? ", avec six analyses par an au moins" : ""}. L&apos;écart sépare les médianes de ces deux périodes. De loin, un sequin fait la moyenne
          des points à moins de 25 km : il ne dit rien d&apos;une rivière ou d&apos;un puits en particulier.
        </p>
      )}
      {isMetal(terrKey) && (
        <p className="text-[11px] leading-relaxed text-white/40">
          Cliquez sur une coulée pour tous les métaux du prélèvement. Chaque valeur vient d&apos;une seule parcelle de 400 m², placée au centre de sa
          maille de 16 km sans dire où elle se trouve : elle ne dit rien d&apos;une adresse ou d&apos;un jardin. L&apos;ordinaire de la région est calculé par
          INRAE sur les prélèvements situés à moins de 50 km. Une forte teneur peut venir de la roche seule.
        </p>
      )}
      {terrKey === "steu" && data.steu && (
        <p className="text-[11px] leading-relaxed text-white/40">
          Cliquez sur une station pour le détail de l&apos;avis et l&apos;endroit de son rejet. Un équivalent-habitant (EH) est la pollution
          produite par une personne en un jour : les usines raccordées comptent aussi. Les {fmt(data.steu.petites)} stations plus petites
          ne sont pas dessinées : le portail de l&apos;État dit leurs données bien moins fiables. Données :{" "}
          <a className="underline decoration-white/20 hover:text-white/70" href={data.steu.url} target="_blank" rel="noreferrer">
            portail national de l&apos;assainissement collectif
          </a>
          .
        </p>
      )}
      {terrKey === "medicaments" && data.medicaments && (
        <p className="text-[11px] leading-relaxed text-white/40">
          Cliquez sur un point pour le détail des huit médicaments : {data.medicaments.molecules.map(([, nom, usage]) => `${nom.toLowerCase()} (${usage})`).join(", ")}. Ce sont les seuls cherchés dans tous
          les grands bassins : d&apos;autres circulent aussi. Un médicament est compté à partir du même seuil partout. Données :{" "}
          <a className="underline decoration-white/20 hover:text-white/70" href="https://hubeau.eaufrance.fr/page/api-qualite-cours-deau" target="_blank" rel="noreferrer">
            Hub&apos;Eau, qualité des cours d&apos;eau
          </a>
          .
        </p>
      )}
      {terrKey === "mines" && data.mines && (
        <p className="text-[11px] leading-relaxed text-white/40">
          Cliquez sur un cristal pour sa fiche. L&apos;État publie son classement sans coordonnées : chaque secteur est posé sur le titre minier
          ou la commune du même nom, à quelques kilomètres près. Les bassins de charbon n&apos;ont pas reçu de classe. Données :{" "}
          <a className="underline decoration-white/20 hover:text-white/70" href="https://camino.beta.gouv.fr" target="_blank" rel="noreferrer">
            Camino
          </a>
          ,{" "}
          <a className="underline decoration-white/20 hover:text-white/70" href="https://www.ecologie.gouv.fr/gestion-lapres-mine" target="_blank" rel="noreferrer">
            ministère chargé de l&apos;écologie
          </a>{" "}
          (état {data.mines.secteurs.etat}) et{" "}
          <a className="underline decoration-white/20 hover:text-white/70" href="https://mimausabdd.asnr.fr" target="_blank" rel="noreferrer">
            ASNR, MIMAUSA
          </a>
          .
        </p>
      )}
      {terrKey === "niveau" && data.niveau_vie && (
        <p className="text-[11px] leading-relaxed text-white/40">
          Le niveau de vie est la médiane de toute la commune : ses quartiers peuvent être très différents. Chaque groupe compte un
          cinquième des habitants de métropole ; {fmt(Math.round(data.niveau_vie.sans_niveau / 1000))} 000 personnes vivent dans une commune
          trop petite pour être publiée. Pour l&apos;air, les plus modestes et les plus aisés sont les plus exposés, parce qu&apos;ils
          vivent plus souvent en ville.{" "}
          <Link className="underline decoration-white/20 hover:text-white/70" href="/recits/niveau-de-vie">
            Lire le récit
          </Link>
        </p>
      )}
      {terrKey === "algues" && data.algues && (
        <p className="text-[11px] leading-relaxed text-white/40">
          Cliquez sur une feuille pour sa surface et les nitrates de ses rivières. Elle est posée au large pour rester lisible : l&apos;attache
          montre l&apos;embouchure. Les plages sont comptées en moyenne de trois survols par an, les vasières à leur maximum de l&apos;année :
          les deux ne se comparent pas directement. Données :{" "}
          <a className="underline decoration-white/20 hover:text-white/70" href={data.algues.url} target="_blank" rel="noreferrer">
            Cour des comptes, juillet 2026
          </a>{" "}
          et, de près,{" "}
          <a className="underline decoration-white/20 hover:text-white/70" href={data.algues_grille?.url ?? "https://geobretagne.fr"} target="_blank" rel="noreferrer">
            DREAL Bretagne
          </a>
          .
        </p>
      )}
      {terrKey === "radio" && data.radio && (
        <p className="text-[11px] leading-relaxed text-white/40">
          Cliquez sur une balise pour sa dernière mesure en direct et sa semaine. Le niveau monte avec l&apos;altitude et sur les roches
          granitiques ou volcaniques. Les balises se serrent autour des sites nucléaires parce que le réseau est fait pour donner
          l&apos;alerte, pas parce que le niveau y est plus haut. La part du ciel est notre estimation, d&apos;après l&apos;altitude. Le radon des
          logements, lui, a sa propre carte. Données :{" "}
          <a className="underline decoration-white/20 hover:text-white/70" href={data.radio.url} target="_blank" rel="noreferrer">
            ASNR, réseau Téléray
          </a>
          , Licence Ouverte 2.0.
        </p>
      )}
      {terrKey === "chlordecone" && (
        <p className="text-[11px] leading-relaxed text-white/40">
          Points cerclés de blanc : eaux souterraines. Cliquez sur un point pour l&apos;évolution année par année. Les sols contaminés eux-mêmes ne sont pas encore publiés en données ouvertes à l&apos;échelle des deux îles.
        </p>
      )}
      {sources.length > 0 && (
        <p className="text-[11px] leading-relaxed text-white/40">
          Sources : {sources.join(" · ")}.
        </p>
      )}
    </div>
  );
}

/** Part des habitants de chaque groupe près d'un site Seveso, et dans un air au-dessus du repère de l'OMS. */
function NiveauBarres({ d }: { d: NiveauData }) {
  const p = partsNiveau(d);
  return (
    <div className="space-y-2">
      {(["usine", "air"] as const).map((k) => (
        <div key={k}>
          <p className="mb-1 text-[11px] text-white/65">{k === "usine" ? `À moins de ${NIVEAU_KM} km d'un site Seveso` : "NO₂ au-dessus du repère de l'OMS"}</p>
          <div className="grid grid-cols-5 gap-1">
            {p.map((g, i) => (
              <div key={i} title={`Groupe ${NIVEAU_MOTS[i]} : ${niveauBornes(d, i)}`}>
                <div className="flex h-9 items-end">
                  <div className="w-full rounded-t-[3px]" style={{ height: `${g[k] * 100}%`, background: NIVEAU_COULEURS[i] }} />
                </div>
                <p className="pp-num mt-0.5 text-center text-[11px] text-white/75">{Math.round(g[k] * 100)} %</p>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Taille des coulées pour quelques teneurs repères, et sens des deux teintes. */
function MetauxLegende({ k }: { k: MetalKey }) {
  const m = METAUX[k];
  // tailles de la carte au zoom 6,4 : le pays en grand sur un ordinateur
  const r = m.reperes.map((v) => rayonKm(v, m) * pxParKm(6.4));
  const haut = Math.max(...r) * 2;
  return (
    <div className="text-[11px] text-white/65">
      <ul className="flex items-end justify-between gap-1" aria-label={`Taille selon la teneur en ${m.nom.toLowerCase()}, en milligrammes par kilo de terre`}>
        {m.reperes.map((v, i) => (
          <li key={v} className="flex flex-1 flex-col items-center gap-1">
            <span className="flex items-center" style={{ height: haut }}>
              <span className="rounded-full ring-1 ring-black/15" style={{ width: r[i] * 2, height: r[i] * 2, background: `radial-gradient(circle at 35% 30%, ${m.vif}, ${m.terne} 75%)` }} />
            </span>
            <span className="pp-num">{v.toLocaleString("fr-FR")}</span>
          </li>
        ))}
      </ul>
      <p className="mt-1 text-white/45">Milligrammes par kilo de terre. L&apos;échelle change d&apos;un métal à l&apos;autre.</p>
      <ul className="mt-2 space-y-1">
        {(
          [
            [m.vif, "plus que l'ordinaire de la région"],
            [m.terne, "dans l'ordinaire, ou sans repère publié"],
          ] as const
        ).map(([c, t]) => (
          <li key={t} className="flex items-center gap-2">
            <span className="h-2.5 w-5 shrink-0 rounded-sm ring-1 ring-white/20" style={{ background: c }} />
            {t}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Le même sequin, de la plus forte baisse à la plus forte hausse : couché vers le bas, debout, couché vers le haut. */
function SequinsLegende({ volume }: { volume: boolean }) {
  const pas = [-10, -5, -2, 0, 2, 5, 10];
  const R = 11;
  const sombre = !encrePapier();
  return (
    <div className="text-[11px] text-white/65">
      <svg viewBox="0 0 280 58" className="w-full" role="img" aria-label="Bleu-vert : les nitrates ont baissé ; doré : stables ; rouge : ils ont monté">
        {pas.map((v, i) => {
          const a = volume ? inclinaison(v) : Math.PI / 2;
          const ry = Math.max(1.6, Math.abs(Math.sin(a)) * R);
          return (
            <g key={v} transform={`translate(${20 + i * 40} 24)`}>
              {volume && <circle r={1.2} fill="currentColor" fillOpacity={0.5} />}
              <ellipse cy={volume ? -Math.sin(a) * R * 0.86 : 0} rx={R} ry={ry} fill={cssEcart(v, sombre)} stroke="currentColor" strokeOpacity={0.25} strokeWidth={0.6} />
              <text y={32} fontSize={10} textAnchor="middle" fill="currentColor">
                {fmtEcart(v)}
              </text>
            </g>
          );
        })}
      </svg>
      <p className="mt-1 text-white/45">Écart en milligrammes de nitrates par litre d&apos;eau ; un sequin est à plat dès 10. La limite de l&apos;eau potable est de 50 mg par litre.</p>
    </div>
  );
}

/** Hectares consommés chaque année en France : barres fines, la dernière année en clair. */
function ArtifYears({ annuel, d0 }: { annuel: number[]; d0?: number }) {
  const top = Math.max(...annuel, 1);
  const W = 15;
  const H = 46;
  const peak = annuel.indexOf(top);
  const last = annuel.length - 1;
  return (
    <figure className="mt-2">
      <svg viewBox={`0 0 ${annuel.length * W} ${H + 11}`} className="w-full" role="img" aria-label="Hectares consommés chaque année en France">
        {annuel.map((v, i) => {
          const h = Math.max(1.5, (v / top) * (H - 10));
          return (
            <g key={i}>
              <title>{`${(d0 ?? 0) + i} : ${fmt(v)} ha`}</title>
              <rect x={i * W + 2.5} y={H - h} width={W - 5} height={h} rx={2} fill={ARTIF_RAMP[i === last ? 5 : i >= 10 ? 4 : 3]} opacity={i === last ? 1 : 0.75} />
              {(i === peak || i === last) && (
                <text x={i * W + W / 2} y={H - h - 3} fontSize={7} textAnchor="middle" fill="color-mix(in srgb, var(--color-white) 75%, transparent)">
                  {fmt(Math.round(v / 1000))}k
                </text>
              )}
              {(i % 3 === 0 || i === last) && (
                <text x={i * W + W / 2} y={H + 9} fontSize={7} textAnchor="middle" fill="color-mix(in srgb, var(--color-white) 45%, transparent)">
                  {String((d0 ?? 0) + i).slice(2)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <figcaption className="text-[10px] text-white/40">Hectares consommés chaque année (milliers). Depuis 2021, la loi impose de diviser le rythme par deux.</figcaption>
    </figure>
  );
}

/** Lumière totale envoyée vers le ciel chaque année, en France (somme des communes), en ligne qui descend. */
function LumYears({ lumiere, a0 }: { lumiere: number[]; a0: number }) {
  const top = Math.max(...lumiere, 1);
  const W = 15;
  const H = 46;
  const last = lumiere.length - 1;
  return (
    <figure className="mt-2">
      <svg viewBox={`0 0 ${lumiere.length * W} ${H + 11}`} className="w-full" role="img" aria-label="Lumière envoyée vers le ciel chaque année en France">
        {lumiere.map((v, i) => {
          const h = Math.max(1.5, (v / top) * (H - 10));
          const pct = Math.round((v / lumiere[0] - 1) * 100);
          return (
            <g key={i}>
              <title>{`${a0 + i} : ${i === 0 ? "référence" : `${pct > 0 ? "+" : ""}${pct} % par rapport à ${a0}`}`}</title>
              <rect x={i * W + 2.5} y={H - h} width={W - 5} height={h} rx={2} fill={LUM_RAMP[i === last ? 6 : 5]} opacity={i === last ? 1 : 0.35 + (0.4 * i) / last} />
              {i === last && (
                <text x={i * W + W / 2} y={H - h - 3} fontSize={7} textAnchor="middle" fill="color-mix(in srgb, var(--color-white) 75%, transparent)">
                  {pct > 0 ? "+" : ""}
                  {pct} %
                </text>
              )}
              {(i % 3 === 0 || i === last) && (
                <text x={i * W + W / 2} y={H + 9} fontSize={7} textAnchor="middle" fill="color-mix(in srgb, var(--color-white) 45%, transparent)">
                  {String(a0 + i).slice(2)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <figcaption className="text-[10px] text-white/40">Lumière totale émise vers le ciel chaque année (satellite VIIRS, moyenne des mois mesurés).</figcaption>
    </figure>
  );
}

const fmtD = (v: number, d: number) => v.toLocaleString("fr-FR", { maximumFractionDigits: d });

/** Légende carrée de la carte bivariée : 3 × 3 cases, avec le nombre de communes dans chaque case. */
function BivLegend({ biv }: { biv: NonNullable<ReturnType<typeof bivariate>> }) {
  const d = biv.key === "x-pfas" ? 2 : 0;
  const total = biv.counts.flat().reduce((a, b) => a + b, 0);
  const lim = (f: number) => fmtD(biv.yLimit * f, 3);
  const both = biv.counts[2][2] + biv.counts[1][2] + biv.counts[2][1];
  return (
    <div className="pp-card flex items-center gap-4 p-3">
      <div className="shrink-0">
        <div className="flex items-stretch gap-1.5">
          <span className="text-[9px] tracking-wide text-cyan-300/80 [writing-mode:vertical-rl] rotate-180">Robinet →</span>
          <div className="grid grid-cols-3 gap-[3px]">
            {[2, 1, 0].map((cy) =>
              [0, 1, 2].map((cx) => (
                <div
                  key={`${cx}${cy}`}
                  title={`${fmt(biv.counts[cy][cx])} communes`}
                  className="flex h-8 w-8 items-center justify-center rounded-[4px] pp-num text-[9px]"
                  style={{
                    background: BIV_COLORS[cy][cx],
                    color: (encrePapier() ? cx + cy < 2 : cx + cy >= 3 || cy === 2) ? "rgba(10,14,22,.8)" : "rgba(255,255,255,.75)",
                    boxShadow: cx + cy === 4 ? `0 0 16px ${BIV_COLORS[2][2]}99` : undefined,
                  }}
                >
                  {biv.counts[cy][cx] ? fmt(biv.counts[cy][cx]) : ""}
                </div>
              )),
            )}
          </div>
        </div>
        <p className="mt-1 pl-4 text-[9px] tracking-wide text-pink-300/80">{biv.xLabel.split(" ")[0]} →</p>
      </div>
      <div className="space-y-1 text-[11px] leading-snug text-white/60">
        <p>
          <span className="text-pink-300/90">{biv.xLabel}</span> en tiers : moins de {fmtD(biv.xBreaks[0], d)}, puis jusqu&apos;à{" "}
          {fmtD(biv.xBreaks[1], d)}, puis au-delà ({biv.xUnit}).
        </p>
        <p>
          <span className="text-cyan-300/90">{biv.yLabel}</span>, pire résultat sur un an : moins de {lim(0.25)}, jusqu&apos;à {lim(1)}, puis au-dessus de la limite ({biv.yUnit}).
        </p>
        <p className="text-white/75">
          <span className="pp-num">{fmt(both)}</span> communes sur <span className="pp-num">{fmt(total)}</span> cumulent les deux (cases claires, en haut à droite).
        </p>
      </div>
    </div>
  );
}

/** Ce que montre, et ne montre pas, la carte de bruit choisie. */
function BruitNote({ k }: { k: BruitKey }) {
  return (
    <p className="text-[11px] leading-relaxed text-white/45" data-testid="bruit-note">
      Repère de l&apos;OMS : {BRUIT_OMS[k]} dB. La carte ne commence qu&apos;à {isBruitNuit(k) ? 50 : 55} dB et ne couvre que les grands axes. Il manque
      la plupart des autoroutes à péage, les avions et les industries : sans couleur ne veut pas dire silencieux. De loin, les
      bandes sont élargies pour rester visibles ; leur vraie largeur apparaît en zoomant.
    </p>
  );
}
