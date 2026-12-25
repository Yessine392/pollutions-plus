import type { ReactNode } from "react";
import { VUE_LABEL, SECTIONS } from "@/lib/parcours";
import { AIR, EAU, INDUS, RIVER } from "@/lib/pollutants";
import type { Suivi } from "@/lib/suivi";
import { duree, nomSource, regrouper, type Ligne } from "@/lib/suivi-core";
import { TERR } from "@/lib/territoire";
import { Evolution } from "./Evolution";
import s from "./suivi.module.css";

const nf = new Intl.NumberFormat("fr-FR");
const pct = (n: number, total: number) => {
  const p = total ? (n / total) * 100 : 0;
  return p > 0 && p < 1 ? "< 1 %" : `${Math.round(p)} %`;
};

const PAGES: Record<string, string> = {
  "/": "Carte (accueil)",
  "/integrer/carte": "Carte intégrée sur un autre site",
  "/licences": "Licences",
  "/recits/pfas": "Récit : PFAS",
  "/recits/nitrates": "Récit : nitrates",
  "/recits/pesticides": "Récit : pesticides",
  "/recits/niveau-de-vie": "Récit : niveau de vie",
  "/recits/friches": "Récit : friches",
  "/recits/air-no2": "Récit : NO₂ des villes",
  "/recits/nuit": "Récit : lumière la nuit",
  "/recits/sols": "Récit : sols consommés",
  "/methode/indice": "Méthode de l'indice",
  ...Object.fromEntries(SECTIONS.flatMap((x) => x.liens.map((l) => [l.href, l.label]))),
};
function nomPage(p: string, communes: Record<string, string>): string {
  if (PAGES[p]) return PAGES[p];
  const c = /^\/(integrer\/)?commune\/([0-9AB]{5})$/.exec(p);
  if (c) return `${communes[c[2]] ?? c[2]} (${c[1] ? "fiche intégrée sur un autre site" : "fiche commune"})`;
  const v = /^\/visualisations\/([a-z]+)$/.exec(p);
  return v ? `Visualisation : ${v[1]}` : p;
}

const COUCHES: Record<string, Record<string, { short: string }>> = { air: AIR, eau: EAU, rivieres: RIVER, nappes: RIVER, industrie: INDUS, territoire: TERR };
function nomCarte(vue: string, couche: string): string {
  const v = VUE_LABEL[vue] ?? vue;
  if (couche === "atmo") return `${v} · Indice ATMO`;
  if (couche === "azote") return `${v} · Azote déposé sur les bois`;
  if (couche === "ammoniac") return `${v} · Ammoniac agricole`;
  if (couche === "lyon") return "Lyon rue par rue";
  if (couche === "feux") return `${v} · Feux et fumée`;
  if (couche === "tous") return `${v} · Vue d'ensemble`;
  return `${v} · ${COUCHES[vue]?.[couche]?.short ?? couche}`;
}

const REGIONS: Record<string, string> = {
  ARA: "Auvergne-Rhône-Alpes",
  BFC: "Bourgogne-Franche-Comté",
  BRE: "Bretagne",
  CVL: "Centre-Val de Loire",
  COR: "Corse",
  "20R": "Corse",
  GES: "Grand Est",
  HDF: "Hauts-de-France",
  IDF: "Île-de-France",
  NOR: "Normandie",
  NAQ: "Nouvelle-Aquitaine",
  OCC: "Occitanie",
  PDL: "Pays de la Loire",
  PAC: "Provence-Alpes-Côte d'Azur",
};
const nomsPays = new Intl.DisplayNames("fr", { type: "region" });
const nomPays = (c: string) => {
  try {
    return c ? (nomsPays.of(c) ?? c) : "Inconnu";
  } catch {
    return c;
  }
};
const ECRANS: Record<string, string> = { mobile: "Téléphone", tablette: "Tablette", ordinateur: "Ordinateur" };

function Bloc({ titre, note, children, large }: { titre: string; note?: string; children: ReactNode; large?: boolean }) {
  return (
    <section className={`pp-card min-w-0 p-4 sm:p-5 ${large ? "lg:col-span-2" : ""}`}>
      <h2 className="text-lg">{titre}</h2>
      {note && <p className="mt-0.5 text-xs text-white/60">{note}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Rangees({ lignes, max, total }: { lignes: Ligne[]; max: number; total: number }) {
  return (
    <ul className="space-y-1">
      {lignes.map((l) => (
        <li key={l.nom} className="relative flex items-baseline gap-3 px-2 py-1.5 text-sm">
          <span aria-hidden="true" className={`absolute inset-y-0 left-0 rounded-r ${s.liste}`} style={{ width: `calc((100% - 7rem) * ${l.n / max})` }} />
          <span className="relative min-w-0 flex-1 truncate text-white/90" title={l.nom}>
            {l.nom}
          </span>
          <span className="pp-num relative text-white">{nf.format(l.n)}</span>
          <span className="pp-num relative w-11 text-right text-xs text-white/60">{pct(l.n, total)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Barres rangées ; au-delà de `visibles`, le reste se déplie. */
function Liste({ lignes, visibles = 8 }: { lignes: Ligne[]; visibles?: number }) {
  if (!lignes.length) return <p className="text-sm text-white/60">Rien sur cette période.</p>;
  const total = lignes.reduce((a, l) => a + l.n, 0);
  const max = lignes[0].n;
  const reste = lignes.slice(visibles);
  return (
    <>
      <Rangees lignes={lignes.slice(0, visibles)} max={max} total={total} />
      {reste.length > 0 && (
        <details className="mt-2">
          <summary className="cursor-pointer px-2 text-sm text-white/65 hover:text-white">Voir la suite ({reste.length})</summary>
          <div className="mt-1">
            <Rangees lignes={reste} max={max} total={total} />
          </div>
        </details>
      )}
    </>
  );
}

const JOURS = ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."];
function Heures({ heures }: { heures: Suivi["heures"] }) {
  const n = new Map(heures.map((x) => [`${x.j}-${x.h}`, x.n]));
  const max = Math.max(1, ...heures.map((x) => x.n));
  const H = Array.from({ length: 24 }, (_, h) => h);
  return (
    <div className="overflow-x-auto">
      <div className="grid min-w-[34rem] grid-cols-[2.6rem_repeat(24,minmax(0,1fr))] gap-0.5 text-[11px] text-white/60" role="table" aria-label="Visites par jour de la semaine et par heure">
        <div role="row" className="contents">
          <span role="columnheader" aria-label="Jour" />
          {H.map((h) => (
            <span key={h} role="columnheader" aria-label={`${h} h`} className="whitespace-nowrap">
              {h % 3 === 0 ? `${h} h` : ""}
            </span>
          ))}
        </div>
        {JOURS.map((j, i) => (
          <div key={j} role="row" className="contents">
            <span role="rowheader" className="self-center">
              {j}
            </span>
            {H.map((h) => {
              const v = n.get(`${i + 1}-${h}`) ?? 0;
              const texte = `${j} ${h} h : ${nf.format(v)} visite${v > 1 ? "s" : ""}`;
              return (
                <span
                  key={h}
                  role="cell"
                  aria-label={texte}
                  title={texte}
                  className={`h-6 rounded-[3px] ${v ? s.case : "bg-white/[0.04]"}`}
                  style={v ? ({ "--p": `${Math.round(15 + (v / max) * 85)}%` } as React.CSSProperties) : undefined}
                />
              );
            })}
          </div>
        ))}
      </div>
      <p className="mt-2 flex items-center gap-1.5 text-xs text-white/60">
        1 visite
        {[15, 40, 65, 100].map((p) => (
          <span key={p} className={`inline-block h-3 w-5 rounded-[2px] ${s.case}`} style={{ "--p": `${p}%` } as React.CSSProperties} />
        ))}
        {nf.format(max)}
      </p>
    </div>
  );
}

export function TableauSuivi({ s: d, jours, communes }: { s: Suivi; jours: number; communes: Record<string, string> }) {
  const t = d.total;
  const page = (c: string) => nomPage(c, communes);
  const cartes = regrouper(
    d.cartes.map((c) => ({ cle: `${c.vue}|${c.couche}`, n: c.n })),
    (c) => nomCarte(...(c.split("|") as [string, string])),
  );
  const details = [
    { label: "Temps passé (médiane)", v: t.secondes ? duree(t.secondes) : "–", note: "la moitié des visites dure plus longtemps" },
    { label: "Pages par visite", v: t.visites ? (t.pages / t.visites).toLocaleString("fr-FR", { maximumFractionDigits: 1 }) : "–", note: "la carte compte pour une page" },
    { label: "Visites très courtes", v: t.visites ? pct(t.courtes, t.visites) : "–", note: "une seule page, moins de 10 secondes" },
    { label: "En ce moment", v: nf.format(d.actuels), note: "visiteurs des 30 dernières minutes" },
  ];
  return (
    <div className={`${s.racine} mt-5 space-y-6 pb-16`}>
      {!d.depuis && <p className="pp-card p-4 text-sm text-white/75">Aucune visite enregistrée pour l&apos;instant. Les chiffres apparaîtront dès la première.</p>}
      <Evolution points={d.points} pas={d.pas} total={t} avant={d.avant} />
      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-y border-white/10 py-4 lg:grid-cols-4">
        {details.map((x) => (
          <div key={x.label}>
            <dt className="text-sm text-white/65">{x.label}</dt>
            <dd className="mt-0.5 text-xl font-semibold">{x.v}</dd>
            <dd className="text-xs text-white/60">{x.note}</dd>
          </div>
        ))}
      </dl>
      <div className="grid gap-4 lg:grid-cols-2">
        <Bloc titre="Pages les plus vues">
          <Liste lignes={regrouper(d.pages, page)} />
        </Bloc>
        <Bloc titre="Cartes regardées" note="Une carte compte quand elle reste affichée au moins deux secondes.">
          <Liste lignes={cartes} />
        </Bloc>
        <Bloc titre="D'où viennent les visites" note="Pour suivre un lien partagé, ajoutez ?utm_source=nom à la fin de l'adresse.">
          <Liste lignes={regrouper(d.sources, nomSource)} />
        </Bloc>
        <Bloc titre="Première page de la visite">
          <Liste lignes={regrouper(d.entrees, page)} />
        </Bloc>
        <Bloc titre="Appareils">
          <Liste lignes={regrouper(d.ecrans, (c) => ECRANS[c] ?? c)} />
        </Bloc>
        <Bloc titre="Pays">
          <Liste lignes={regrouper(d.pays, nomPays)} visibles={5} />
        </Bloc>
        <Bloc titre="Navigateurs">
          <Liste lignes={regrouper(d.navigateurs, (c) => c)} visibles={5} />
        </Bloc>
        <Bloc titre="Régions" note="Visites depuis la France métropolitaine, d'après la connexion internet.">
          <Liste lignes={regrouper(d.regions.filter((r) => r.cle), (c) => REGIONS[c] ?? c)} visibles={5} />
        </Bloc>
        <Bloc titre="Systèmes">
          <Liste lignes={regrouper(d.systemes, (c) => c)} visibles={5} />
        </Bloc>
        <Bloc titre="Erreurs techniques" note="Pannes vues par les visiteurs ou par le serveur.">
          {d.erreurs.length ? (
            <ul className="space-y-2 text-sm">
              {d.erreurs.map((e) => (
                <li key={e.message} className="flex gap-3">
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-white/90">{e.message}</span>
                    <span className="block truncate text-xs text-white/60">{page(e.page)}</span>
                  </span>
                  <span className="pp-num">{nf.format(e.n)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-white/60">Aucune sur cette période.</p>
          )}
        </Bloc>
        {jours >= 7 && (
          <Bloc titre="Jours et heures des visites" note="Heure de Paris." large>
            <Heures heures={d.heures} />
          </Bloc>
        )}
      </div>
      <p className="max-w-3xl text-sm leading-relaxed text-white/65">
        Un visiteur est reconnu pendant une journée seulement : s&apos;il revient le lendemain, il compte une nouvelle fois. Ne sont pas comptés les
        robots connus, les navigateurs qui demandent à ne pas être suivis, ni les appareils connectés à ce tableau de bord. Les chiffres réels sont donc un
        peu plus élevés.
        {d.depuis && ` Mesure commencée le ${new Date(`${d.depuis}T12:00:00Z`).toLocaleDateString("fr-FR", { dateStyle: "long" })}.`}
      </p>
    </div>
  );
}
