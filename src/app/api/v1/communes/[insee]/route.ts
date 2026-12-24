import type { NextRequest } from "next/server";
import { tropVite } from "@/lib/debit";
import { apiError, apiJson, isInsee, preflight } from "@/lib/api";
import { CONTEXTE_KEYS, CONTEXTES, DOMAIN_KEYS, DOMAINS, indiceCommune } from "@/lib/indice";
import { RIVER, WATER, type WaterKey } from "@/lib/pollutants";
import { codeActuel } from "@/lib/communes";
import { communeContext, communeSummary } from "@/lib/server-data";
import { COMMUNE_SOURCES } from "@/lib/sources";

const r3 = (v: number) => Math.round(v * 1000) / 1000;

// Fiche d'une commune : /api/v1/communes/69123
export async function GET(req: NextRequest, ctx: RouteContext<"/api/v1/communes/[insee]">) {
  const stop = tropVite(req);
  if (stop) return stop;
  const demande = (await ctx.params).insee.toUpperCase();
  if (!isInsee(demande)) return apiError(400, "Code INSEE invalide (5 caractères, par exemple 69123 ou 2A004).");
  const insee = (await codeActuel(demande)) ?? demande;
  const [s, x, c] = await Promise.all([communeSummary(insee), indiceCommune(insee), communeContext(insee)]);
  if (!s) return apiError(404, `Aucune commune ${insee} dans les données.`, "/api/v1/communes?q=nom");
  const sise = s.sise;
  const eau = Object.fromEntries(
    (Object.keys(WATER) as WaterKey[]).map((k) => {
      const e = s.eau[k];
      const w = WATER[k];
      return [
        k,
        e
          ? {
              libelle: w.label,
              unite: w.unit,
              limite: w.limit,
              max_12_mois: e.max,
              derniere_valeur: e.last,
              derniere_date: e.date,
              analyses: e.n,
              depasse_limite: e.max > w.limit,
            }
          : null,
      ];
    }),
  );
  return apiJson(
    {
      code: s.code,
      nom: s.nom,
      lon: s.lon,
      lat: s.lat,
      departement: c.dep,
      region: c.reg,
      fiche: `https://pollutions-plus.vercel.app/commune/${s.code}`,
      integration: `https://pollutions-plus.vercel.app/integrer/commune/${s.code}`,
      image: `https://pollutions-plus.vercel.app/commune/${s.code}/opengraph-image`,
      indice: x
        ? {
            version: x.version,
            score: x.score,
            note: x.grade,
            complet: x.complet,
            domaines_mesures: x.mesures,
            domaines_manquants: x.manquants,
            eau_non_analyses: x.nonAnalyses,
            domaine_determinant: x.determinant,
            plus_expose_que: Math.round(x.rang * 1000) / 1000,
            methode: "https://pollutions-plus.vercel.app/methode/indice",
            notes: Object.fromEntries(
              DOMAIN_KEYS.map((k) => {
                const n = x.notes[k];
                return [
                  k,
                  n
                    ? {
                        libelle: DOMAINS[k].label,
                        note: n.grade,
                        detail: n.detail,
                        parametres: n.parametres.map((p) => ({ cle: p.cle, libelle: p.label, valeur: p.valeur, unite: p.unite, note: p.grade, seuil: p.seuil, source: p.source })),
                      }
                    : null,
                ];
              }),
            ),
            contexte: Object.fromEntries(CONTEXTE_KEYS.map((k) => [k, x.contexte[k] ? { libelle: CONTEXTES[k].label, ...x.contexte[k] } : null])),
          }
        : null,
      eau_du_robinet: eau,
      controle_sanitaire: sise
        ? {
            periode: sise.period,
            prelevements: sise.n,
            non_conformes_bacteriologie: sise.ncBact,
            non_conformes_physico_chimie: sise.ncPc,
            sous_derogation: sise.derog,
            derniere_non_conformite: sise.derniereNc,
            parametres_en_depassement: sise.paramsNc.map(([libelle, n]) => ({ libelle, depassements: n })),
            tfa: sise.tfa
              ? { libelle: "Acide trifluoroacétique (TFA)", unite: "µg/L", repere_indicatif: sise.tfaRepere, max_12_mois: sise.tfa.max, derniere_valeur: sise.tfa.last, derniere_date: sise.tfa.date, analyses: sise.tfa.n }
              : null,
          }
        : null,
      riviere_proche: s.riviere
        ? {
            station: s.riviere.nom,
            distance_km: r3(s.riviere.d),
            max_24_mois: Object.fromEntries(
              (["no3", "gly", "ampa"] as const).map((k) => [k, { libelle: RIVER[k].label, unite: RIVER[k].unit, repere: RIVER[k].ref, valeur: s.riviere![k] }]),
            ),
          }
        : null,
      industrie_10_km: s.industrie.map((i) => ({
        nom: i.nom,
        activite: i.activite,
        distance_km: r3(i.d),
        co2_kg_an: i.co2,
        principaux_rejets: i.top.map(([milieu, polluant, kg]) => ({ milieu, polluant, kg_an: kg })),
      })),
      sols_pollues_3_km: s.sols.map((so) => ({ nom: so.nom, statut: so.statut, distance_km: r3(so.d), polluants: so.polluants })),
      data_centers_10_km: s.datacenters,
    },
    COMMUNE_SOURCES,
    { pretty: req.nextUrl.searchParams.has("pretty") },
  );
}

export const OPTIONS = preflight;
