"use client";
// Fiche d'un point de mesure cliqué sur la carte : ce qu'on y a relevé, face aux limites, avec la source.
import UsineFiche from "./UsineFiche";
import type { Registre } from "@/lib/usines";
import { periodeStation } from "@/lib/outremer";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { fmtTonnes, GES_SECTEURS, partsGes, rangGes, somme, territoireGes, type GesData, type GesDep, type GesEpci } from "@/lib/ges";
import { type RiverKey, RIVER, encrePapier, fmt, isMg, riverKeys } from "@/lib/pollutants";
import {
  type FichierBaignade,
  type Prelevement,
  type Releve,
  lireCleMasse,
  memeEndroit,
  nappesDessous,
  pointsMasse,
  type SiteBaignade,
  type Tableau,
  type Trouve,
  LIMITES_BAIGNADE,
  MOMENTS,
  espece,
  familleRocch,
  fichierBaignade,
  germes,
  jour,
  ligneBaignade,
  mesureEau,
  pageBaignade,
  qualifier,
  titresEn,
} from "@/lib/releves";
import { MINI_POINTS, teinteEau, type Masses } from "@/lib/nappesNommees";
import type { NappeKey } from "@/lib/papier";
import type { Ammoniac, Bache } from "@/lib/ammoniac";
import AmmoniacFiche from "./carte/AmmoniacFiche";
import type { Azote, Lichens } from "@/lib/azote";
import AzoteFiche from "./carte/AzoteFiche";
import { type NaviresData, densite, densiteFr, rang, teinteNavires, tonnesFr, total, tropBas } from "@/lib/navires";
import { MEDIC_CLASSES, type Medic, type MedicData, fmtMedic, ligneMedic, medicClass, medicVoisins } from "@/lib/medicaments";
import { cssEcart, ecart, type EvolutionData, fmtEcart, ligneEvolution, type LigneEvolution, motEcart, nomPoint } from "@/lib/evolution";
import { METAUX, bilanMetal, depasse, fmtTeneur, mesureMetal } from "@/lib/metaux";
import { METAUX_KEYS, isMetal, type MetalKey, type MetauxData, type TerrKey, ALGUES_MILIEUX, FOOT_HA, type Algues, ligneAlgues, BAIGNADE_Q, CHLORD_CLASSES, ROCCH_CLASSES, ROCCH_NC, type ChlordData, type RocchData, type Steu, type SteuData, type MinesData, type TerrLayers, CLASSES_MINE, MINERAIS, type Balise, type RadioData, type RadioDirect, RADIO_RAMPE, ligneRadio, radioSol, STEU_ETATS, ligneSteu, steuEtat, chlordClass, isAbsent, rocchClass, rocchRatio, teneurHumide } from "@/lib/territoire";
import { OBJETS, PLAGES_CLASSES, type Plage, type PlagesData, lignePlage, plageClass } from "@/lib/plages";
import { teinteRampe } from "@/lib/volumes";
import type { Site } from "@/lib/vueSite";
import type { PesticidesAir } from "@/lib/moulins";
import FicheMoulin from "./carte/FicheMoulin";
import { type DechetsData, type SiteDechets, couleursDechets, ligneDechets, methaneDe, parPeriode, tonnes } from "@/lib/dechets";
import Volet, { Titre } from "./carte/Volet";
import type { Place } from "./PollutionMap";

const lus = new Map<string, Promise<unknown>>();
/** Fichier de détail, demandé au premier clic seulement ; une erreur de réseau se retente au clic suivant. */
function useFichier<T>(url: string | null): T | null | "erreur" {
  const [etat, setEtat] = useState<{ url: string | null; d: T | null | "erreur" }>({ url: null, d: null });
  useEffect(() => {
    if (!url) return;
    let vivant = true;
    const p = lus.get(url) ?? fetch(url).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))));
    lus.set(url, p);
    p.then(
      (d) => vivant && setEtat({ url, d: d as T }),
      () => {
        lus.delete(url);
        if (vivant) setEtat({ url, d: "erreur" });
      },
    );
    return () => {
      vivant = false;
    };
  }, [url]);
  return etat.url === url ? etat.d : null;
}

/** « PLAGE D'EN HAUT » → « Plage d'en Haut » : les noms du ministère sont en capitales. */
const nomPropre = (t: string) => (t === t.toUpperCase() ? t.toLowerCase().replace(/(^|[\s'’(-])(\p{L})(?=\p{L}{2})/gu, (_, a, b) => a + b.toUpperCase()).replace(/^./, (c) => c.toUpperCase()) : t);
const lien = "underline decoration-white/25 underline-offset-2 hover:text-white";
const bouton = "inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1 text-xs text-white/85 ring-1 ring-white/10 hover:bg-white/15";

function Etat({ couleur, children }: { couleur: string; children: ReactNode }) {
  return (
    <p className="mt-3 flex items-center gap-2 text-sm text-white/90">
      <span className="h-3 w-3 shrink-0 rounded-full ring-1 ring-black/20" style={{ background: couleur }} aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

/** Barre d'une mesure, avec ses limites en traits ; position 0 à 1 déjà calculée. */
function Jauge({ part, couleur, reperes }: { part: number; couleur: string; reperes: number[] }) {
  return (
    <div className="relative mt-1.5 h-1.5 w-full rounded-full bg-white/10" aria-hidden="true">
      <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.min(100, Math.max(1.5, part * 100))}%`, background: couleur }} />
      {reperes.map((r) => (
        <span key={r} className="absolute inset-y-[-3px] w-px bg-white/60" style={{ left: `${r * 100}%` }} />
      ))}
    </div>
  );
}

const TEINTES = () => [BAIGNADE_Q[3].color, BAIGNADE_Q[2].color, BAIGNADE_Q[1].color]; // bon, moyen, mauvais
const VERDICT = ["bon", "moyen", "mauvais"];
/** Échelle logarithmique : de 10 germes à dix fois la limite haute, sinon un pic écrase tout le reste. */
const echelle = (v: number, haut: number) => Math.max(0, Math.log10(Math.max(10, Math.abs(v)) / 10)) / Math.log10(haut);

function Baignade({ s, saisons }: { s: SiteBaignade; saisons: number[] }) {
  const { eau } = s;
  const [an, setAn] = useState(() => [...saisons].reverse().find((a) => s.p[a]?.length) ?? saisons[saisons.length - 1]);
  const lim = LIMITES_BAIGNADE[eau];
  const teintes = TEINTES();
  const l = s.p[an] ?? [];
  const recente = [...saisons].reverse().find((a) => s.p[a]?.length);
  const dernier: Prelevement | undefined = recente ? s.p[recente][s.p[recente].length - 1] : undefined;
  const mauvais = l.filter((p) => qualifier(eau, p[1], p[2]) === 2).length;
  const derniere = saisons[saisons.length - 1];
  return (
    <>
      {dernier && recente && (
        <section>
          <Titre n="01" sur={`Dernier prélèvement publié · ${jour(dernier[0])}`}>
            Un résultat {VERDICT[qualifier(eau, dernier[1], dernier[2])]}
          </Titre>
          <ul className="space-y-3 text-sm">
            {(
              [
                ["Escherichia coli", dernier[2], lim.esch],
                ["Entérocoques intestinaux", dernier[1], lim.ent],
              ] as const
            ).map(([nom, v, [a, b]]) => (
              <li key={nom}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-white/90">{nom}</span>
                  <span className="pp-num text-white/80">
                    {germes(v, recente)} <span className="text-white/45">pour 100 mL</span>
                  </span>
                </div>
                <Jauge part={echelle(v, b)} couleur={teintes[v > b ? 2 : v > a ? 1 : 0]} reperes={[echelle(a, b), echelle(b, b)]} />
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] leading-relaxed text-white/45">
            Traits : passage de bon à moyen, puis de moyen à mauvais ({lim.esch.join(" et ")} pour E. coli, {lim.ent.join(" et ")} pour les entérocoques en {eau === "mer" ? "eau de mer" : "eau douce"}).
          </p>
        </section>
      )}
      <section>
        <Titre n={dernier ? "02" : "01"} sur="Saison par saison">
          {l.length ? `${l.length} prélèvement${l.length > 1 ? "s" : ""} en ${an}, ${mauvais ? `${mauvais} mauvais` : "aucun mauvais"}` : `Aucun prélèvement publié en ${an}`}
        </Titre>
        <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${saisons.length}, minmax(0, 1fr))` }} role="group" aria-label="Saison">
          {saisons.map((a) => {
            const q = BAIGNADE_Q[s.q[a] ?? 0];
            return (
              <button
                key={a}
                type="button"
                onClick={() => setAn(a)}
                aria-pressed={a === an}
                className={`rounded-xl px-1.5 py-2 text-left ring-1 ${a === an ? "bg-white/10 ring-white/30" : "bg-white/5 ring-white/10 hover:bg-white/10"}`}
              >
                <span className="pp-num block text-xs text-white/85">{a}</span>
                <span className="mt-1 flex items-center gap-1 text-[10px] leading-tight text-white/65">
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: q.color }} aria-hidden="true" />
                  <span className="min-w-0 hyphens-auto [overflow-wrap:anywhere]">{q.label}</span>
                </span>
              </button>
            );
          })}
        </div>
        {l.length > 0 && (
          <table className="mt-3 w-full text-xs">
            <thead>
              <tr className="text-left text-[10px] text-white/45">
                <th className="pb-1 font-normal">Date</th>
                <th className="pb-1 text-right font-normal">E. coli</th>
                <th className="pb-1 text-right font-normal">Entérocoques</th>
                <th className="pb-1 text-right font-normal">Résultat</th>
              </tr>
            </thead>
            <tbody>
              {[...l].reverse().map((p, i) => {
                const v = qualifier(eau, p[1], p[2]);
                return (
                  <tr key={i} className="border-t border-white/5 align-top text-white/75">
                    <td className="py-1.5">
                      {jour(p[0]).slice(0, 5)}
                      {p[3] > 0 && <span className="block text-[10px] leading-tight text-white/45">{MOMENTS[p[3]]}</span>}
                    </td>
                    <td className="pp-num py-1.5 text-right">{germes(p[2], an)}</td>
                    <td className="pp-num py-1.5 text-right">{germes(p[1], an)}</td>
                    <td className="whitespace-nowrap py-1.5 text-right">
                      <span className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ background: teintes[v] }} aria-hidden="true" />
                      {VERDICT[v]}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <p className="mt-2 text-[11px] leading-relaxed text-white/45">
          Germes pour 100 mL d&apos;eau. Le classement d&apos;une saison (la pastille) se calcule sur les quatre dernières.
        </p>
      </section>
      {s.e.length > 0 && (
        <section>
          <Titre n={dernier ? "03" : "02"} sur={`Interdictions · saison ${derniere}`}>
            Baignade interdite {s.e.length > 1 ? `${s.e.length} fois` : "une fois"}
          </Titre>
          <ul className="space-y-1 text-xs text-white/70">
            {s.e.map(([type, a, b], i) => (
              <li key={i}>
                {b && b !== a ? `Du ${jour(a)} au ${jour(b)}` : `Le ${jour(a)}`} <span className="text-white/45">· {type.replace(/^Interdiction /i, "raison ")}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function Littoral({ d, i }: { d: RocchData; i: number }) {
  const mes = d.rows[i][6];
  const nf = (v: number) => v.toLocaleString("fr-FR", { maximumSignificantDigits: 3 });
  const familles = useMemo(() => {
    const m = new Map<string, [string, (typeof mes)[string]][]>();
    for (const [k, x] of Object.entries(mes)) {
      const f = k in d.seuils ? null : familleRocch(k);
      if (f) m.set(f, [...(m.get(f) ?? []), [k, x]]);
    }
    return [...m];
  }, [mes, d.seuils]);
  return (
    <>
      <section>
        <Titre n="01" sur="Métaux réglementés">
          Face au maximum autorisé pour la vente
        </Titre>
        <ul className="space-y-3 text-sm">
          {Object.entries(d.seuils)
            .filter(([k]) => mes[k])
            .map(([k, s]) => {
              const [v, u, sous, date] = mes[k];
              const frais = sous ? null : teneurHumide(mes, k);
              const part = frais == null ? null : frais / s.max;
              return (
                <li key={k}>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-white/90">{s.libelle}</span>
                    <span className="pp-num text-white/80">{part != null ? `${Math.round(part * 100)} % du maximum` : `${sous ? "< " : ""}${nf(v)} ${u}`}</span>
                  </div>
                  {part != null && <Jauge part={part / 1.25} couleur={ROCCH_CLASSES[rocchClass(part)].color} reperes={[0.8]} />}
                  <p className="mt-1 text-[11px] text-white/45">
                    {part != null
                      ? `${nf(frais!)} mg par kilo de chair fraîche, pour ${nf(s.max)} autorisés · mesuré le ${jour(date)}`
                      : `${sous ? "Sous la limite de détection" : "Non comparable : l'unité publiée ne dit pas s'il s'agit de chair fraîche ou séchée"} · mesuré le ${jour(date)}`}
                  </p>
                </li>
              );
            })}
        </ul>
      </section>
      {familles.length > 0 && (
        <section>
          <Titre n="02" sur="Aussi mesurés">
            {familles.reduce((n, [, l]) => n + l.length, 0)} autres contaminants
          </Titre>
          <div className="space-y-1.5">
            {familles.map(([f, l]) => (
              <details key={f} className="pp-card px-3 py-2 text-xs">
                <summary className="cursor-pointer text-white/85">
                  {f} <span className="text-white/45">· {l.filter(([, x]) => !x[2]).length} quantifiés sur {l.length}</span>
                </summary>
                <ul className="mt-2 space-y-1">
                  {l.map(([k, [v, u, sous, , nom]]) => (
                    <li key={k} className="flex justify-between gap-3 text-white/65">
                      <span className="min-w-0">{nom}</span>
                      <span className="pp-num shrink-0">
                        {sous ? "< " : ""}
                        {nf(v)} <span className="text-white/40">{u.replace(", p.h.", "").replace(/([a-zµ]+)\.([a-z]+)-1/, "$1/$2")}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-white/45">Teneurs dans la chair fraîche. « &lt; » : moins que ce que le laboratoire sait mesurer.</p>
        </section>
      )}
    </>
  );
}

function Eaux({ d, r, cles, actif, enCours }: { d: Tableau; r: Tableau["rows"][number]; cles: RiverKey[]; actif: RiverKey; enCours: boolean }) {
  const l = [actif, ...cles.filter((k) => k !== actif)].map((k) => ({ k, m: mesureEau(d, r, k) }));
  const chiffre = (k: RiverKey, v: number) => `${fmt(v, isMg(k) ? 1 : 3)} ${RIVER[k].unit}`;
  return (
    <section>
      <Titre n="01" sur={periodeStation(d, String(r[0]), +r[d.columns.indexOf("lon")]!, +r[d.columns.indexOf("lat")]!) ?? `Analyses depuis ${d.debut ? jour(d.debut).slice(3) : "24 mois"}`}>
        La pire valeur, face au repère
      </Titre>
      <ul className="space-y-4 text-sm">
        {l.map(({ k, m }) => (
          <li key={k}>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-white/90">{RIVER[k].short}</span>
              <span className="pp-num text-white/80">{m ? (m.nq ? chiffre(k, m.max) : "non quantifié") : enCours ? "…" : "pas d'analyse"}</span>
            </div>
            {m && (
              <>
                <Jauge part={m.max / RIVER[k].ref / 2} couleur={m.max > RIVER[k].ref ? BAIGNADE_Q[1].color : m.max > RIVER[k].ref / 2 ? BAIGNADE_Q[2].color : BAIGNADE_Q[3].color} reperes={[0.5]} />
                <p className="mt-1 text-[11px] leading-relaxed text-white/45">
                  {m.nq > 0 && m.moy != null ? `Moyenne ${chiffre(k, m.moy)} · ` : ""}
                  retrouvé dans {m.nq} analyse{m.nq > 1 ? "s" : ""} sur {m.n}
                  {m.date ? ` · dernière le ${jour(m.date)}` : ""}. Repère : {RIVER[k].refLabel}.
                </p>
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Une nappe entière : ses points de mesure rangés sur une même échelle, puis ce qui se trouve dessous. */
function Nappe({ masses, code, lon, lat, complet, actif, onReleve }: { masses: Masses; code: string; /** null : aucun endroit cliqué */ lon: number | null; lat: number; complet: Tableau | null | "erreur"; actif: NappeKey; onReleve: (r: Releve) => void }) {
  const bilans = masses.v[code][4];
  const k = RIVER[actif];
  const chiffre = (c: RiverKey, v: number) => (v ? `${fmt(v, isMg(c) ? 1 : 3)} ${RIVER[c].unit}` : "non quantifié");
  const dessous = useFichier<GeoJSON.FeatureCollection>(lon != null ? "/data/geo/nappes-dessous.json" : null);
  const sous = useMemo(() => (lon != null && dessous && dessous !== "erreur" ? nappesDessous(dessous, lon, lat).filter((n) => n.code !== code) : []), [dessous, lon, lat, code]);
  const pts = useMemo(() => (complet && complet !== "erreur" ? pointsMasse(complet, code, actif) : []), [complet, code, actif]);
  const haut = Math.max(k.ref * 1.5, pts[0]?.moy ?? 0);
  return (
    <>
      <section>
        <Titre n="01" sur={`${k.short} · moyenne de chaque point`}>
          {pts.length ? `${pts.length} point${pts.length > 1 ? "s" : ""} de mesure` : complet === null ? "Lecture des points…" : "Aucun point de mesure"}
        </Titre>
        {pts.length > 0 && (
          <>
            <div className="relative h-9" role="img" aria-label={`De ${chiffre(actif, pts[pts.length - 1].moy)} à ${chiffre(actif, pts[0].moy)}, repère ${k.refLabel}`}>
              <span className="absolute inset-x-0 top-1/2 border-t border-white/15" />
              <span className="absolute inset-y-0 border-l border-dashed border-white/60" style={{ left: `${(k.ref / haut) * 97}%` }} />
              {pts.map((p) => (
                <span key={p.cle} className="absolute top-1/2 h-3 w-3 -translate-y-1/2 rounded-full ring-1 ring-black/30" style={{ left: `${(p.moy / haut) * 97}%`, background: teinteEau(actif, p.moy) }} />
              ))}
            </div>
            <p className="mt-1 text-[11px] text-white/45">Pointillés : le repère, {k.refLabel}. De 0 à {chiffre(actif, haut)}.</p>
            <ol className="mt-3 space-y-1 text-sm">
              {pts.slice(0, 5).map((p) => (
                <li key={p.cle}>
                  <button type="button" onClick={() => onReleve({ quoi: "nappe", cle: p.cle })} className="flex w-full items-baseline justify-between gap-3 rounded-lg px-1 py-1 text-left hover:bg-white/10">
                    <span className="min-w-0 truncate text-white/85">{nomPropre(p.nom)}</span>
                    <span className="pp-num shrink-0 text-white/75">{chiffre(actif, p.moy)}</span>
                  </button>
                </li>
              ))}
            </ol>
            {pts.length > 5 && <p className="mt-1 text-[11px] text-white/45">Les cinq points les plus chargés. Cliquer : la fiche du point.</p>}
          </>
        )}
      </section>
      <section>
        <Titre n="02" sur="Les autres polluants suivis">
          Médiane de la nappe
        </Titre>
        <ul className="space-y-1.5 text-sm">
          {riverKeys("nap")
            .filter((c) => c !== actif)
            .map((c) => {
              const [m, n] = bilans[c] ?? [null, 0];
              return (
                <li key={c} className="flex items-baseline justify-between gap-3">
                  <span className="text-white/85">{RIVER[c].short}</span>
                  <span className="pp-num text-white/75">{m != null ? chiffre(c, m) : n ? "pas assez de points" : "pas d'analyse"}</span>
                </li>
              );
            })}
        </ul>
      </section>
      {sous.length > 0 && (
        <section>
          <Titre n="03" sur="À l'endroit cliqué">
            {sous.length > 1 ? `${sous.length} nappes plus profondes` : "Une nappe plus profonde"}
          </Titre>
          <ol className="space-y-1.5 text-xs leading-relaxed text-white/70">
            {sous.map((n) => (
              <li key={`${n.code}${n.horizon}`} className="border-l-2 border-white/20 pl-2">
                {n.nom}
              </li>
            ))}
          </ol>
          <p className="mt-2 text-[11px] text-white/45">La carte montre la première nappe sous le sol ; celles-ci sont dessous, dans l&apos;ordre.</p>
        </section>
      )}
    </>
  );
}

function Chlordecone({ d, i }: { d: ChlordData; i: number }) {
  const [, , , , , max, moy, n, nq, over, date, dernier, annuel] = d.rows[i];
  const ug = (v: number) => `${v.toLocaleString("fr-FR", { maximumFractionDigits: v < 0.1 ? 3 : 2 })} µg/L`;
  const haut = Math.max(d.limite * 2, ...annuel.map((v) => v ?? 0));
  return (
    <section>
      <Titre n="01" sur={`Analyses depuis ${d.debut.slice(0, 4)}`}>
        {nq ? `Jusqu'à ${ug(max)}` : "Jamais quantifiée"}
      </Titre>
      <div className="relative flex h-24 items-end gap-1.5" role="img" aria-label={`Maximum par année : ${d.annees.map((a, k) => `${a}, ${annuel[k] == null ? "pas d'analyse" : ug(annuel[k])}`).join(" ; ")}`}>
        <span className="absolute inset-x-0 border-t border-dashed border-white/40" style={{ bottom: `${Math.sqrt(d.limite / haut) * 100}%` }} />
        {annuel.map((v, k) => (
          <span key={d.annees[k]} title={`${d.annees[k]} : ${v == null ? "pas d'analyse" : ug(v)}`} className="flex-1 rounded-t" style={{ height: v == null ? 1 : `${Math.max(2, Math.sqrt(v / haut) * 100)}%`, background: v == null ? "rgba(128,128,128,.4)" : CHLORD_CLASSES[chlordClass(v, v > 0 ? 1 : 0)].color }} />
        ))}
      </div>
      <div className="mt-1 flex gap-1.5 text-center text-[10px] text-white/45">
        {d.annees.map((a) => (
          <span key={a} className="flex-1">
            {a}
          </span>
        ))}
      </div>
      <ul className="mt-3 space-y-1 text-xs leading-relaxed text-white/70">
        <li>
          Quantifiée dans {nq} analyse{nq > 1 ? "s" : ""} sur {n}
          {over ? `, dont ${over} au-dessus de ${ug(d.limite)}, la limite de l'eau du robinet` : ""}.
        </li>
        {nq > 0 && <li>Moyenne : {ug(moy)}.</li>}
        <li>
          Dernière analyse le {jour(date)}
          {dernier != null ? ` : ${dernier > 0 ? ug(dernier) : "non quantifiée"}` : ""}.
        </li>
      </ul>
      <p className="mt-2 text-[11px] text-white/45">Barres : maximum de l&apos;année. Pointillés : {ug(d.limite)}. Hauteurs resserrées pour garder les petites valeurs visibles.</p>
    </section>
  );
}

/** Un point par passage, en échelle logarithmique : une arrivée massive écraserait tous les autres. */
function Passages({ d, p }: { d: PlagesData; p: Plage }) {
  const [L, H, bas, g] = [300, 120, 104, 36];
  const [t0, t1] = [Date.UTC(d.annees[0], 0, 1), Date.UTC(d.annees[1] + 1, 0, 1)];
  const haut = Math.max(1000, 10 ** Math.ceil(Math.log10(Math.max(1, p.max))));
  const x = (j: string) => g + ((Date.parse(j) - t0) / (t1 - t0)) * (L - g - 6);
  const y = (v: number) => bas - (Math.log10(Math.max(1, v)) / Math.log10(haut)) * (bas - 10);
  const reperes = [10, 100, 1000, 10000, 100000].filter((v) => v <= haut);
  return (
    <svg viewBox={`0 0 ${L} ${H}`} className="w-full text-white" role="img" aria-label={`${p.releves.length} relevés, de ${fmt(p.min)} à ${fmt(p.max)} déchets pour 100 m ; valeur seuil ${d.seuil}`}>
      {reperes.map((v) => (
        <g key={v}>
          <line x1={g} x2={L - 6} y1={y(v)} y2={y(v)} stroke="currentColor" strokeOpacity={0.12} />
          <text x={g - 4} y={y(v) + 3} textAnchor="end" fontSize={8} fill="currentColor" fillOpacity={0.5}>
            {fmt(v)}
          </text>
        </g>
      ))}
      <line x1={g} x2={L - 6} y1={y(d.seuil)} y2={y(d.seuil)} stroke={PLAGES_CLASSES[0].color} strokeDasharray="4 3" strokeWidth={1.2} />
      {p.releves.map(([j, v]) => (
        <g key={j}>
          <line x1={x(j)} x2={x(j)} y1={y(d.seuil)} y2={y(v)} stroke={PLAGES_CLASSES[plageClass(v)].color} strokeOpacity={0.55} strokeWidth={1.4} />
          <circle cx={x(j)} cy={y(v)} r={3.6} fill={PLAGES_CLASSES[plageClass(v)].color}>
            <title>{`${jour(j)} : ${fmt(Math.round(v))} déchets pour 100 m`}</title>
          </circle>
        </g>
      ))}
      {Array.from({ length: d.annees[1] - d.annees[0] + 1 }, (_, k) => d.annees[0] + k).map((an) => (
        <text key={an} x={x(`${an}-07-01`)} y={H - 4} textAnchor="middle" fontSize={8} fill="currentColor" fillOpacity={0.55}>
          {an}
        </text>
      ))}
    </svg>
  );
}

function DechetsPlage({ d, p }: { d: PlagesData; p: Plage }) {
  const familles = d.categories.map((c, k) => ({ c, part: p.parts[k] })).sort((a, b) => b.part - a.part);
  const n = Math.round(p.mediane / d.seuil);
  const sous = p.releves.filter((r) => r[1] <= d.seuil).length;
  return (
    <>
      <section>
        <Titre n="01" sur={`Relevé médian, ${d.annees[0]} à ${d.annees[1]}`}>
          {fmt(Math.round(p.mediane))} déchets pour 100 m{n > 1 ? `, ${n} fois la valeur seuil` : ""}
        </Titre>
        <p className="text-xs leading-relaxed text-white/70">
          L&apos;Union européenne juge un littoral en bon état à {d.seuil} déchets ou moins pour 100 m.{" "}
          {sous ? `Ici, ${sous} relevé${sous > 1 ? "s" : ""} sur ${p.releves.length} y ${sous > 1 ? "sont" : "est"}.` : `Aucun des ${p.releves.length} relevés n'y est.`}
        </p>
      </section>
      <section>
        <Titre n="02" sur="Relevé par relevé">
          De {fmt(Math.round(p.min))} à {fmt(Math.round(p.max))} déchets
        </Titre>
        <Passages d={d} p={p} />
        <p className="mt-1 text-[11px] leading-relaxed text-white/45">Un point par passage ; le tireté est la valeur seuil. Chaque ligne du quadrillage vaut dix fois la précédente : un pic y paraît plus petit qu&apos;il n&apos;est.</p>
      </section>
      <section>
        <Titre n="03" sur="Ce qu'on y trouve">
          Surtout : {OBJETS[familles[0].c].label.charAt(0).toLowerCase() + OBJETS[familles[0].c].label.slice(1)}
        </Titre>
        <ul className="space-y-2 text-xs">
          {familles
            .filter((f) => f.part >= 0.005)
            .map(({ c, part }) => (
              <li key={c}>
                <div className="flex justify-between gap-3 text-white/80">
                  <span>{OBJETS[c].label}</span>
                  <span className="pp-num text-white/90">{Math.round(part * 100)} %</span>
                </div>
                <Jauge part={part} couleur={OBJETS[c].color} reperes={[]} />
              </li>
            ))}
        </ul>
      </section>
    </>
  );
}

function Emissions({ d, r }: { d: GesData; r: GesDep | GesEpci }) {
  const parts = partsGes(r);
  const max = parts[0].tonnes || 1;
  const clair = encrePapier();
  return (
    <section>
      <Titre n="01" sur={`Estimation ${d.annee} · équivalent CO₂`}>
        D&apos;abord : {GES_SECTEURS[parts[0].secteur].mot}
      </Titre>
      <ul className="space-y-3 text-sm">
        {parts.map(({ secteur, tonnes, part }) => (
          <li key={secteur}>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-white/90 first-letter:uppercase">{GES_SECTEURS[secteur].mot}</span>
              <span className="pp-num text-white/80">
                {fmtTonnes(tonnes)} <span className="text-white/45">· {Math.round(part * 100)} %</span>
              </span>
            </div>
            <Jauge part={tonnes / max} couleur={GES_SECTEURS[secteur][clair ? "clair" : "sombre"]} reperes={[]} />
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[11px] leading-relaxed text-white/45">
        Ce n&apos;est pas une mesure : le total national est réparti selon les routes, les emplois, les cheptels ou les logements ; seuls les grands sites industriels entrent avec leurs émissions
        déclarées. Bâtiments : logements et bureaux. L&apos;électricité est comptée là où on la consomme, et ce que les forêts absorbent n&apos;est pas déduit.
      </p>
    </section>
  );
}

function MetauxDuSol({ d, i, actif }: { d: MetauxData; i: number; actif: MetalKey }) {
  const medianes = useMemo(() => new Map(METAUX_KEYS.map((k) => [k, bilanMetal(d, METAUX[k].id).mediane])), [d]);
  return (
    <section>
      <Titre n="01" sur="Terre prélevée de 0 à 30 cm">
        Huit métaux, face à la région
      </Titre>
      <ul className="space-y-4 text-sm">
        {[actif, ...METAUX_KEYS.filter((k) => k !== actif)].map((k) => {
          const v = mesureMetal(d, d.rows[i], METAUX[k].id);
          const fort = depasse(v);
          return (
            <li key={k}>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-white/90">{METAUX[k].nom}</span>
                <span className="pp-num text-white/80">{v.surf == null ? "pas de mesure" : `${fmtTeneur(v.surf)} mg/kg`}</span>
              </div>
              {v.surf != null && (
                <>
                  {v.seuil != null && <Jauge part={v.surf / v.seuil / 2} couleur={fort ? BAIGNADE_Q[2].color : "#8b93a1"} reperes={[0.5]} />}
                  <p className="mt-1 text-[11px] leading-relaxed text-white/45">
                    {v.seuil == null ? "Pas de repère publié pour cette région" : `${fort ? "Au-dessus de" : "Dans"} l'ordinaire de la région (jusqu'à ${fmtTeneur(v.seuil)})`} · médiane du pays {fmtTeneur(medianes.get(k)!)}
                    {v.prof != null && ` · de 30 à 50 cm : ${fmtTeneur(v.prof)}`}
                  </p>
                </>
              )}
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-[11px] leading-relaxed text-white/45">Trait : limite haute habituelle, calculée sur les prélèvements situés à moins de 50 km. Ce n&apos;est pas une norme sanitaire.</p>
    </section>
  );
}

const AVIS = (v: 0 | 1 | null) => (v == null ? { mot: "sans avis", color: STEU_ETATS[3].color } : v ? { mot: "conforme", color: STEU_ETATS[0].color } : { mot: "non conforme", color: STEU_ETATS[1].color });
/** Le portail remplit parfois le bassin versant avec le nom d'une agence de l'eau : il ne dit alors rien du rejet. */
const AGENCE = /^(adour|artois|loire-bretagne|rhin-meuse|rhone-med|rmc$|seine-normandie)/i;

function LigneAvis({ nom, v }: { nom: string; v: 0 | 1 | null }) {
  return (
    <li className="flex items-baseline justify-between gap-3">
      <span className="min-w-0 text-white/80">{nom}</span>
      <span className="flex shrink-0 items-center gap-1.5 text-white/90">
        <span className="h-2 w-2 rounded-full ring-1 ring-black/20" style={{ background: AVIS(v).color }} aria-hidden="true" />
        {AVIS(v).mot}
      </span>
    </li>
  );
}

function Station({ d, s }: { d: SteuData; s: Steu }) {
  const ecartee = d.charges_ecartees.some(([c]) => c === s.code);
  const part = s.charge ? s.charge / s.capacite : null;
  const details = ([["Matière organique (DBO5)", s.dbo], ["Matière organique (DCO)", s.dco], ["Azote", s.azote], ["Phosphore", s.phosphore]] as const).filter(([, v]) => v != null);
  return (
    <>
      <section>
        <Titre n="01" sur={`Avis de l'État en ${d.annee}`}>
          L&apos;eau rejetée, l&apos;équipement, les égouts
        </Titre>
        <ul className="space-y-1.5 text-sm">
          <LigneAvis nom={`Rejets en ${d.annee}`} v={s.perf} />
          <LigneAvis nom={`Rejets en ${d.annee - 1}`} v={s.perf_avant} />
          <LigneAvis nom="Équipement de traitement" v={s.equip} />
          <LigneAvis nom="Collecte des eaux usées" v={s.collecte} />
        </ul>
        {details.length > 0 && (
          <>
            <p className="mb-1 mt-3 text-[11px] text-white/45">Rejets de {d.annee}, polluant par polluant</p>
            <ul className="space-y-1.5 text-xs">
              {details.map(([nom, v]) => (
                <LigneAvis key={nom} nom={nom} v={v} />
              ))}
            </ul>
          </>
        )}
        {s.cause && <p className="mt-3 text-xs leading-relaxed text-white/70">Motif publié : {s.cause.charAt(0).toLowerCase() + s.cause.slice(1)}.</p>}
        {s.perf === 0 && (
          <p className="mt-2 text-[11px] leading-relaxed text-white/45">
            « Non conforme » ne veut pas toujours dire que l&apos;eau rejetée était trop chargée : un suivi incomplet compte aussi.
            {!s.cause && " Ici, aucun motif n'est publié."}
          </p>
        )}
      </section>
      <section>
        <Titre n="02" sur="Ce qu'elle reçoit">
          {s.charge ? `Jusqu'à la pollution de ${fmt(s.charge)} habitants` : "Pollution reçue non publiée"}
        </Titre>
        {part != null && <Jauge part={part / 1.5} couleur={STEU_ETATS[part > 1 ? 1 : 0].color} reperes={[1 / 1.5]} />}
        <p className="mt-2 text-[11px] leading-relaxed text-white/45">
          {part != null
            ? `Soit ${Math.round(part * 100)} % de sa taille (${fmt(s.capacite)} équivalents-habitants, le trait), à la charge la plus forte de l'année. Les usines raccordées comptent dans ce total.`
            : `Taille : ${fmt(s.capacite)} équivalents-habitants.${ecartee ? " La valeur publiée dépasse dix fois cette taille : nous l'avons écartée comme une erreur." : ""}`}
        </p>
      </section>
      {(s.milieu || s.rejet) && (
        <section>
          <Titre n="03" sur="Où va l'eau traitée">
            {s.milieu || "Milieu non précisé"}
          </Titre>
          <p className="text-xs leading-relaxed text-white/70">
            {s.cours && !AGENCE.test(s.cours) ? `Bassin versant indiqué : ${s.cours}. ` : ""}
            {s.rejet && (
              <>
                Point de rejet déclaré : <span className="pp-num select-all">{s.rejet.map((v) => v.toFixed(4)).join(", ")}</span>.
              </>
            )}
          </p>
        </section>
      )}
    </>
  );
}

/** Nitrates d'un point, année par année ; en traits épais, les médianes des cinq premières et des cinq dernières années. */
function SerieNitrates({ d, r }: { d: EvolutionData; r: LigneEvolution }) {
  const [L, H, bas] = [300, 130, 16];
  const serie = r[7];
  const max = Math.max(...serie.map((v) => v ?? 0));
  const haut = Math.max(max * 1.15, 10);
  const x = (i: number) => 22 + (i / (d.annees.length - 1)) * (L - 30);
  const y = (v: number) => H - bas - (v / haut) * (H - bas - 8);
  const c = cssEcart(ecart(r), !encrePapier());
  const pas = [5, 10, 20, 50, 100].find((p) => haut / p < 5) ?? 200;
  const reperes = Array.from({ length: Math.floor(haut / pas) + 1 }, (_, i) => i * pas);
  // une année sans mesure coupe la courbe
  const traces = serie.reduce<string[][]>((l, v, i) => {
    if (v == null) l.push([]);
    else l[l.length - 1].push(`${x(i)},${y(v)}`);
    return l;
  }, [[]]);
  return (
    <svg viewBox={`0 0 ${L} ${H}`} className="mt-1 w-full" role="img" aria-label={`${fmt(r[5], 1)} mg par litre sur ${d.avant.join("-")}, ${fmt(r[6], 1)} sur ${d.apres.join("-")}`}>
      {reperes.map((v) => (
        <g key={v}>
          <line x1={22} x2={L - 4} y1={y(v)} y2={y(v)} stroke="currentColor" strokeOpacity={v === 50 ? 0.55 : v ? 0.1 : 0.25} strokeDasharray={v === 50 ? "4 3" : undefined} />
          <text x={18} y={y(v) + 3} fontSize={9} textAnchor="end" fill="currentColor" fillOpacity={0.5}>
            {v}
          </text>
        </g>
      ))}
      {traces.map((t, i) => t.length > 1 && <polyline key={i} points={t.join(" ")} fill="none" stroke="currentColor" strokeOpacity={0.45} strokeWidth={1.4} strokeLinejoin="round" />)}
      {serie.map((v, i) => v != null && <circle key={i} cx={x(i)} cy={y(v)} r={1.8} fill="currentColor" fillOpacity={0.6} />)}
      {([[d.avant, r[5]], [d.apres, r[6]]] as const).map(([[a, b], v]) => (
        <line key={a} x1={x(d.annees.indexOf(a)) - 3} x2={x(d.annees.indexOf(b)) + 3} y1={y(v)} y2={y(v)} stroke={c} strokeWidth={4} strokeLinecap="round" />
      ))}
      {d.annees.map((a, i) =>
        i === 0 || a % 10 === 0 || i === d.annees.length - 1 ? (
          <text key={a} x={x(i)} y={H - 3} fontSize={9} textAnchor={i === d.annees.length - 1 ? "end" : "middle"} fill="currentColor" fillOpacity={0.5}>
            {a}
          </text>
        ) : null,
      )}
    </svg>
  );
}

/** Tonnes rejetées dans une mer, année par année : deux courbes sur la même échelle. */
function SerieMer({ d, mer }: { d: NaviresData; mer: number }) {
  const [L, H, bas] = [300, 96, 14];
  const lignes = [
    { nom: "azote", v: d.serie.nox[mer], c: "#E88A2A" },
    { nom: "soufre", v: d.serie.sox[mer], c: "#5AA7B0" },
  ];
  const haut = Math.max(...lignes.flatMap((l) => l.v)) * 1.12;
  const x = (i: number) => 4 + (i / (d.annees.length - 1)) * (L - 62);
  const y = (v: number) => H - bas - (v / haut) * (H - bas - 6);
  return (
    <svg viewBox={`0 0 ${L} ${H}`} className="mt-1 w-full" role="img" aria-label={lignes.map((l) => `${l.nom} : ${fmt(l.v[0])} t en ${d.annees[0]}, ${fmt(l.v[l.v.length - 1])} t en ${d.annee}`).join(" ; ")}>
      <line x1={4} x2={x(d.annees.length - 1)} y1={H - bas} y2={H - bas} stroke="currentColor" strokeOpacity={0.2} />
      {lignes.map((l) => (
        <g key={l.nom}>
          <polyline points={l.v.map((v, i) => `${x(i)},${y(v)}`).join(" ")} fill="none" stroke={l.c} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          <circle cx={x(l.v.length - 1)} cy={y(l.v[l.v.length - 1])} r={2.6} fill={l.c} />
          <text x={x(l.v.length - 1) + 7} y={y(l.v[l.v.length - 1]) + 3} fontSize={10} fill="currentColor" fillOpacity={0.8}>
            {l.nom}
          </text>
        </g>
      ))}
      {d.annees.map((a, i) =>
        i === 0 || a === 2020 || i === d.annees.length - 1 ? (
          <text key={a} x={x(i)} y={H - 3} fontSize={9} textAnchor={i === 0 ? "start" : "middle"} fill="currentColor" fillOpacity={0.5}>
            {a}
          </text>
        ) : null,
      )}
    </svg>
  );
}

function Maille({ d, i }: { d: NaviresData; i: number }) {
  const r = d.rows[i];
  const v = densite(r);
  const p = rang(d, i);
  const mer = d.mers[r[3]];
  const n = d.annees.length - 1;
  const soufre = d.serie.sox[r[3]];
  return (
    <>
      <section>
        <Titre n="01" sur={`Oxydes d'azote, estimation ${d.annee}`}>
          {tonnesFr(r[4])} dans cette maille
        </Titre>
        <Jauge part={p} couleur={`rgb(${teinteNavires(v, encrePapier()).map(Math.round).join(",")})`} reperes={[0.5]} />
        <p className="mt-2 text-[11px] leading-relaxed text-white/45">
          Plus que {Math.min(99, Math.floor(p * 100))}&nbsp;% des mailles françaises (le trait : celle du milieu). Une maille mesure environ 8 km sur 11
          {r[2] < 0.99 ? `, dont ${Math.round(r[2] * 100)}\u00a0% dans les eaux françaises` : ""}.
        </p>
        {tropBas(r) && <p className="mt-2 text-xs leading-relaxed text-white/70">Autour de Marseille, l&apos;inventaire paraît trop bas : il compte environ six fois moins qu&apos;à Fos, pour une présence de navires voisine.</p>}
      </section>
      <section>
        <Titre n="02" sur="Dans les mêmes fumées">
          Soufre et particules fines
        </Titre>
        <ul className="space-y-1.5 text-sm">
          {([["Oxydes de soufre", r[5]], ["Particules fines PM2,5", r[6]]] as const).map(([nom, t]) => (
            <li key={nom} className="flex items-baseline justify-between gap-3">
              <span className="text-white/80">{nom}</span>
              <span className="pp-num text-white/90">{tonnesFr(t)}</span>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <Titre n="03" sur={`${mer}, eaux françaises, ${d.annees[0]} à ${d.annee}`}>
          Moins de soufre, {d.serie.nox[r[3]][n] < d.serie.nox[r[3]][0] * 0.8 ? "moins d'azote" : "presque autant d'azote"}
        </Titre>
        <SerieMer d={d} mer={r[3]} />
        <p className="mt-1 text-[11px] leading-relaxed text-white/45">
          Soufre : {fmt(soufre[d.annees.indexOf(2019)])} t en 2019, {fmt(soufre[n])} t en {d.annee}. Depuis 2020, les navires doivent brûler un carburant bien
          moins soufré. Cette mer reçoit {Math.round((d.serie.nox[r[3]][n] / total(d, "nox")) * 100)}&nbsp;% de l&apos;azote des navires dans nos eaux.
        </p>
      </section>
    </>
  );
}

function Medicaments({ d, m, onReleve }: { d: MedicData; m: Medic; onReleve: (r: Releve) => void }) {
  const couleur = MEDIC_CLASSES[medicClass(m.n8)].color;
  const flous = m.parts.filter((p) => p === -1).length;
  const [annee, moyenne] = m.diclofenac_an ?? [];
  const proches = useMemo(() => medicVoisins(d, m), [d, m]);
  const { norme } = d;
  return (
    <>
      <section>
        <Titre n="01" sur={`Prélèvements depuis ${d.debut.slice(0, 4)}`}>
          Médicament par médicament
        </Titre>
        <ul className="space-y-3 text-sm">
          {d.molecules.map(([code, nom, usage], i) => {
            const [part, conc, n] = [m.parts[i], m.conc[i], m.mesures[i]];
            const compare = part != null && part >= 0;
            return (
              <li key={code}>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 text-white/90">
                    {nom} <span className="text-xs text-white/45">{usage}</span>
                  </span>
                  <span className={compare ? "pp-num shrink-0 text-white/80" : "shrink-0 text-xs text-white/55"}>{compare ? `${part}\u00a0%` : part == null ? (n ? "trop peu cherché" : "pas cherché") : "analyse trop peu sensible"}</span>
                </div>
                {compare && <Jauge part={part / 100} couleur={part ? couleur : "transparent"} reperes={[]} />}
                {compare && (
                  <p className="mt-1 text-[11px] text-white/45">
                    {conc ? `${fmtMedic(conc)} en moyenne, ` : ""}
                    {n} prélèvement{n > 1 ? "s" : ""}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
        <p className="mt-3 text-[11px] leading-relaxed text-white/45">
          Barre : part des prélèvements où le médicament est trouvé, à partir de 0,02 µg/L (0,05 pour le paracétamol). Dans la moyenne, un médicament non mesurable compte pour zéro.
          {flous > 0 && " « Analyse trop peu sensible » : le laboratoire ne voit pas les petites quantités, ce n'est donc pas la preuve d'une eau propre."}
        </p>
      </section>
      {annee != null && moyenne != null && (
        <section>
          <Titre n="02" sur={`Diclofénac · moyenne de ${annee}`}>
            {moyenne > norme.max ? "Au-dessus" : "En dessous"} de la future norme européenne
          </Titre>
          <Jauge part={moyenne / (norme.max * 2)} couleur={moyenne > norme.max ? MEDIC_CLASSES[5].color : couleur} reperes={[0.5]} />
          <p className="mt-2 text-[11px] leading-relaxed text-white/45">
            {fmtMedic(moyenne)}, pour une norme de {norme.max.toLocaleString("fr-FR")} µg/L en moyenne annuelle (le trait, {norme.texte}). Elle protège la vie de la rivière et s&apos;appliquera à
            partir de décembre 2027, pour un bon état visé en 2039.
          </p>
        </section>
      )}
      {proches.length > 0 && (
        <section>
          <Titre n={annee != null ? "03" : "02"} sur="À moins de 20 km">
            Les points de mesure voisins
          </Titre>
          <ul className="space-y-1">
            {proches.map((v) => (
              <li key={v.m.code}>
                <button type="button" className="flex w-full items-baseline gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-white/5" onClick={() => onReleve({ quoi: "medicaments", cle: v.m.code })}>
                  <span className="h-2 w-2 shrink-0 rounded-full ring-1 ring-black/20" style={{ background: MEDIC_CLASSES[medicClass(v.m.n8)].color }} aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate text-white/85">{nomPropre(v.m.nom)}</span>
                  <span className="pp-num shrink-0 text-xs text-white/50">
                    {v.m.n8 == null ? "non comparable" : `${v.m.n8.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} sur 8`} · {Math.max(1, Math.round(v.km))} km
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

/** Barres par année ; une année sous le seuil garde un trait, une année sans déclaration reste vide. */
function Annees({ annees, barres, legende }: { annees: number[]; barres: { v: number | null; parts: { v: number; couleur: string }[] }[]; legende: (i: number) => string }) {
  const haut = Math.max(...barres.map((b) => b.v ?? 0), 1);
  return (
    <>
      <div className="flex h-24 items-end gap-[2px]" role="img" aria-label={annees.map((_, i) => legende(i)).join(" ; ")}>
        {barres.map((b, i) => (
          <span key={annees[i]} title={legende(i)} className="flex h-full flex-1 flex-col justify-end">
            {b.v ? (
              b.parts.map((p, k) => <span key={k} className={k ? "" : "rounded-t-[2px]"} style={{ height: `${(p.v / haut) * 100}%`, background: p.couleur }} />)
            ) : (
              <span style={{ height: b.v === 0 ? 2 : 0, background: "rgba(128,128,128,.6)" }} />
            )}
          </span>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-white/45">
        <span>{annees[0]}</span>
        <span>{annees[annees.length - 1]}</span>
      </div>
    </>
  );
}

function Pastille({ couleur }: { couleur: string }) {
  return <span className="mr-2 inline-block h-2 w-2 rounded-full ring-1 ring-black/20" style={{ background: couleur }} aria-hidden="true" />;
}

function Decharge({ d, s }: { d: DechetsData; s: SiteDechets }) {
  const { couches } = couleursDechets();
  const ch4 = s.ch4 ?? [];
  const periode = (a: number) => d.periodes.findIndex(([de, fin]) => a >= de && a <= fin);
  const sommes = parPeriode(d, s);
  return (
    <>
      <section>
        <Titre n="01" sur="Couche par couche">
          {tonnes(sommes.reduce((a, b) => a + b, 0))} de méthane depuis {d.periodes[0][0]}
        </Titre>
        <ul className="space-y-1.5 text-sm">
          {d.periodes
            .map(([de, a], i) => (
              <li key={de} className="flex items-baseline justify-between gap-3">
                <span className="text-white/80">
                  <Pastille couleur={couches[i]} />
                  {de} à {a}
                </span>
                <span className="pp-num text-white/90">{sommes[i] ? tonnes(sommes[i]) : "aucune quantité publiée"}</span>
              </li>
            ))
            .reverse()}
        </ul>
        <p className="mt-2 text-[11px] leading-relaxed text-white/45">Le volume de chaque couche de la butte suit ces quantités.</p>
      </section>
      <section>
        <Titre n="02" sur="Année par année">
          {ch4.some((v) => v) ? `Jusqu'à ${tonnes(Math.max(...ch4.map((v) => v ?? 0)))} en ${d.annees[ch4.indexOf(Math.max(...ch4.map((v) => v ?? 0)))]}` : "Aucune quantité publiée"}
        </Titre>
        <Annees annees={d.annees} barres={ch4.map((v, i) => ({ v, parts: [{ v: v ?? 0, couleur: couches[periode(d.annees[i])] ?? "rgba(128,128,128,.6)" }] }))} legende={(i) => `${d.annees[i]} : ${methaneDe(d, ch4[i])}`} />
        <p className="mt-2 text-[11px] leading-relaxed text-white/45">
          Trait gris : moins de {d.seuil_ch4} tonnes dans l&apos;année, la quantité n&apos;est alors pas publiée. Vide : rien de déclaré. Barres grises : avant {d.periodes[0][0]}, hors de la butte. Le méthane vient des déchets qui fermentent, parfois longtemps après leur enfouissement ; à masse égale, il réchauffe
          environ 28 fois plus que le CO₂ sur cent ans.
        </p>
      </section>
    </>
  );
}

function Incinerateur({ d, s }: { d: DechetsData; s: SiteDechets }) {
  const { couches, corps } = couleursDechets();
  const [co2, bio] = [s.co2 ?? [], s.bio ?? []];
  const [v, b] = [co2[co2.length - 1] ?? 0, bio[bio.length - 1] ?? null];
  return (
    <section>
      <Titre n="01" sur="Année par année">
        {tonnes(v)} de CO₂ en {d.annee}
      </Titre>
      <Annees
        annees={d.annees}
        barres={co2.map((t, i) => ({ v: t, parts: [{ v: Math.max(0, (t ?? 0) - (bio[i] ?? 0)), couleur: corps }, { v: Math.min(t ?? 0, bio[i] ?? 0), couleur: couches[3] }] }))}
        legende={(i) => `${d.annees[i]} : ${co2[i] ? `${tonnes(co2[i])} de CO₂${bio[i] ? `, dont ${Math.round((bio[i] / co2[i]) * 100)} % de biomasse` : ""}` : "pas de quantité publiée"}`}
      />
      <ul className="mt-3 space-y-1 text-xs text-white/75">
        <li>
          <Pastille couleur={corps} />
          Plastiques et autres matières fossiles{b != null && v ? ` : ${Math.round((1 - b / v) * 100)} %` : ""}
        </li>
        <li>
          <Pastille couleur={couches[3]} />
          Biomasse (restes alimentaires, papier, bois){b != null && v ? ` : ${Math.round((b / v) * 100)} %` : " : part non publiée"}
        </li>
      </ul>
      <p className="mt-2 text-[11px] leading-relaxed text-white/45">La hauteur de la cheminée suit le CO₂ total de {d.annee}. Les parts sont celles que l&apos;exploitant déclare.</p>
    </section>
  );
}

const listeFr = (l: string[]) => (l.length < 2 ? (l[0] ?? "") : `${l.slice(0, -1).join(", ")} et ${l.at(-1)}`);
const TYPES_TITRE = ["Concession", "Permis d'exploitation", "Autorisation d'exploitation"];

/** Les titres expirés à cet endroit : une ligne par mine, cliquable. */
function TitresIci({ d, n, lon, lat, sauf, onReleve }: { d: MinesData; n: string; lon: number; lat: number; sauf?: number; onReleve: (r: Releve) => void }) {
  const l = useMemo(() => titresEn(d, lon, lat).filter((i) => i !== sauf), [d, lon, lat, sauf]);
  if (!l.length) return null;
  return (
    <section>
      <Titre n={n} sur="Au même endroit">
        {l.length > 1 ? `${l.length} ${sauf == null ? "" : "autres "}titres miniers expirés` : `Un ${sauf == null ? "" : "autre "}titre minier expiré`}
      </Titre>
      <ul className="space-y-1.5 text-sm">
        {l.slice(0, 6).map((i) => {
          const t = d.titres.rows[i];
          return (
            <li key={t[0]} className="flex items-baseline gap-2">
              <span className="h-2 w-2 shrink-0 rounded-[2px] ring-1 ring-black/20" style={{ background: MINERAIS[t[2]].color }} aria-hidden="true" />
              <button type="button" className={`${lien} min-w-0 truncate text-left text-white/90`} onClick={() => onReleve({ quoi: "mines", cle: `t:${t[0]}` })}>
                {t[1]}
              </button>
              <span className="ml-auto shrink-0 text-xs text-white/50">
                {t[4]} – {t[5]}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Secteur({ d, i }: { d: MinesData; i: number }) {
  const s = d.secteurs.rows[i];
  const { rang } = CLASSES_MINE[s[9]];
  return (
    <>
      <section>
        <Titre n="01" sur={`Classement de l'État · ${d.secteurs.etat}`}>
          Classe {s[9]} : {CLASSES_MINE[s[9]].label}
        </Titre>
        <div className="flex gap-1" aria-hidden="true">
          {(["C-", "C+", "D", "E"] as const).map((c, k) => (
            <span key={c} className="flex-1 text-center text-[11px] text-white/60">
              <span className={`mb-1 block h-1.5 rounded-full ${k <= rang ? "" : "bg-white/10"}`} style={k <= rang ? { background: MINERAIS[s[8]].color } : undefined} />
              {c}
            </span>
          ))}
        </div>
        <p className="mt-3 text-xs leading-relaxed text-white/70">
          C&apos;est un risque possible pour la population et l&apos;environnement, estimé dépôt par dépôt sur dossier et sur visite. Ce n&apos;est pas une pollution mesurée. Le secteur prend la classe de son pire dépôt.
        </p>
      </section>
      <section>
        <Titre n="02" sur="Où en est-on ?">
          {s[11] ? "Les milieux ont été étudiés sur place" : "Suivi du secteur"}
        </Titre>
        <p className="text-sm leading-relaxed text-white/80">{s[12]}.</p>
        {s[0] === "la-croix-de-pallieres" && (
          <p className="mt-2 text-xs leading-relaxed text-white/70">
            Ici, des mesures existent aussi chez les habitants : dans l&apos;étude de Santé publique France (juillet 2018) autour de cette mine et de celle de Carnoulès, près d&apos;un quart des volontaires avaient plus d&apos;arsenic que la population générale.
          </p>
        )}
      </section>
    </>
  );
}

function TitreMinier({ d, i }: { d: MinesData; i: number }) {
  const t = d.titres.rows[i];
  const communes = t[7];
  return (
    <section>
      <Titre n="01" sur={TYPES_TITRE[t[9]]}>
        {t[4] ? `De ${t[4]} à ${t[5]}` : `Jusqu'en ${t[5]}`}
      </Titre>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
        <dt className="text-white/50">Minerais</dt>
        <dd className="text-white/90">{listeFr(t[3].map((k) => d.substances[k]))}</dd>
        <dt className="text-white/50">Surface</dt>
        <dd className="text-white/90">{t[6].toLocaleString("fr-FR", { maximumFractionDigits: t[6] < 10 ? 1 : 0 })} km²</dd>
        <dt className="text-white/50">Communes</dt>
        <dd className="text-white/90">
          {communes.length > 8 ? `${communes.slice(0, 8).join(", ")} et ${communes.length - 8} autres` : listeFr(communes)}
        </dd>
      </dl>
      <p className="mt-3 text-xs leading-relaxed text-white/70">
        Ce titre donnait le droit d&apos;exploiter dans ce contour. Il ne prouve ni que l&apos;on y a creusé, ni que le sol est pollué, et sa date de fin est administrative : l&apos;extraction a pu cesser bien avant.
      </p>
    </section>
  );
}

/** Nitrates : sous 10 à 20 mg/L selon les sites, les échouages reculent durablement (Cour des comptes, 2026, p. 70) */
const NITRATES_ULVES = [10, 20];

function Echouage({ s }: { s: Algues }) {
  const annees = ([[2010, s.no3_2010], [2015, s.no3_2015], [2020, s.no3_2020], [2024, s.no3_2024]] as const).map(([an, v]) => ({ an, v }));
  const haut = Math.max(60, ...annees.map((a) => a.v));
  const baisse = Math.round((1 - s.no3_2024 / s.no3_2010) * 100);
  const mg = (v: number) => `${v.toLocaleString("fr-FR")} mg/L`;
  return (
    <>
      <section>
        <Titre n="01" sur="Ce qui s'échoue">
          {s.ha.toLocaleString("fr-FR")} hectares d&apos;ulves
        </Titre>
        <p className="text-sm leading-relaxed text-white/80">
          Soit environ {fmt(Math.round(s.ha / FOOT_HA))} terrains de football. {s.milieu === "plage" ? "C'est la moyenne de trois survols par an" : "C'est la surface maximale de l'année, en moyenne"} de {s.depuis} à 2024.
        </p>
      </section>
      <section>
        <Titre n="02" sur="Ce qui les nourrit">
          {mg(s.no3_2024)} de nitrates en 2024
        </Titre>
        <ul className="space-y-1.5 text-xs">
          {annees.map(({ an, v }) => (
            <li key={an} className="flex items-center gap-2">
              <span className="pp-num w-8 shrink-0 text-white/55">{an}</span>
              <span className="relative h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-white/10">
                <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${(100 * v) / haut}%`, background: ALGUES_MILIEUX[s.milieu].color }} />
                <span className="absolute inset-y-0 bg-white/35" style={{ left: `${(100 * NITRATES_ULVES[0]) / haut}%`, width: `${(100 * (NITRATES_ULVES[1] - NITRATES_ULVES[0])) / haut}%` }} aria-hidden="true" />
              </span>
              <span className="pp-num w-16 shrink-0 text-right text-white/90">{mg(v)}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-[11px] leading-relaxed text-white/45">
          {baisse > 0 ? `${baisse} % de moins qu'en 2010. ` : ""}Bande claire : de {NITRATES_ULVES[0]} à {NITRATES_ULVES[1]} mg/L selon les sites, le niveau sous lequel les études prévoient un recul durable des échouages. La taille de la baie, les
          courants et la lumière comptent aussi : deux secteurs aux mêmes nitrates n&apos;ont pas les mêmes algues.
        </p>
      </section>
      <section>
        <Titre n="03" sur="Sur place">
          Ne pas marcher sur les tas d&apos;algues
        </Titre>
        <p className="text-xs leading-relaxed text-white/70">
          En pourrissant sous leur croûte sèche, elles dégagent de l&apos;hydrogène sulfuré, un gaz à l&apos;odeur d&apos;œuf pourri, toxique à forte dose.{" "}
          <a className={lien} href="https://www.bretagne.ars.sante.fr/algues-vertes" target="_blank" rel="noreferrer">
            Conseils de l&apos;ARS Bretagne
          </a>
        </p>
      </section>
    </>
  );
}

const JOURS = ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."];
const teinteRadio = (sol: number | null) => (sol == null ? RADIO_RAMPE.nc : `rgb(${teinteRampe(RADIO_RAMPE, sol).map((v) => Math.round(v * 255)).join(" ")})`);
const nSv = (v: number) => `${Math.round(v)} nSv/h`;
const heure = (iso: string) => new Date(iso).toLocaleString("fr-FR", { timeZone: "Europe/Paris", weekday: "long", hour: "2-digit", minute: "2-digit" });

/** La semaine d'une balise, une médiane toutes les trois heures ; un trou dans la courbe est un trou dans les mesures. */
function Semaine({ d, b }: { d: RadioData; b: Balise }) {
  const l = b.serie.filter((v) => v != null);
  const [bas, haut] = [Math.min(...l) - 5, Math.max(...l) + 5];
  const y = (v: number) => 60 - ((v - bas) / (haut - bas)) * 60;
  const pas = 280 / b.serie.length;
  let trait = "";
  b.serie.forEach((v, i) => {
    if (v != null) trait += `${i && b.serie[i - 1] != null ? "L" : "M"}${((i + 0.5) * pas).toFixed(1)} ${y(v).toFixed(1)}h.01`;
  });
  return (
    <>
      <svg viewBox="0 0 280 60" className="h-20 w-full overflow-visible" preserveAspectRatio="none" role="img" aria-label={`Du ${jour(d.debut)} au ${jour(d.fin)}, médianes par tranche de ${d.pas_h} heures : de ${nSv(Math.min(...l))} à ${nSv(Math.max(...l))}`}>
        {JOURS.map((j, i) => i > 0 && <line key={j} x1={i * 40} x2={i * 40} y1="0" y2="60" className="stroke-white/10" vectorEffect="non-scaling-stroke" />)}
        <line x1="0" x2="280" y1={y(b.med!)} y2={y(b.med!)} strokeDasharray="4 4" className="stroke-white/45" vectorEffect="non-scaling-stroke" />
        <path d={trait} fill="none" stroke={teinteRadio(radioSol(b))} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="mt-1 grid grid-cols-7 text-center text-[10px] text-white/45" aria-hidden="true">
        {JOURS.map((j) => (
          <span key={j}>{j}</span>
        ))}
      </div>
    </>
  );
}

function Radioactivite({ d, b, direct }: { d: RadioData; b: Balise; direct: RadioDirect | null | "erreur" }) {
  const sol = radioSol(b);
  const m = direct && direct !== "erreur" ? direct.mesures : [];
  const jourValide = m.filter((x) => x[2]).map((x) => x[1]);
  return (
    <>
      <section>
        <Titre n="01" sur="Dernière mesure, en direct">
          {m.length ? nSv(m[0][1]) : direct === null ? "Lecture…" : "Indisponible pour le moment"}
        </Titre>
        <p className="text-xs leading-relaxed text-white/70">
          {m.length > 0 ? (
            <>
              Relevée {heure(m[0][0])}
              {m[0][2] ? "" : ", pas encore validée par l'ASNR"}.{jourValide.length > 0 && ` Sur 24 heures : de ${Math.round(Math.min(...jourValide))} à ${nSv(Math.max(...jourValide))}.`}
            </>
          ) : (
            direct !== null && "L'ASNR n'a pas renvoyé de mesure récente pour cette balise."
          )}
        </p>
      </section>
      <section>
        <Titre n="02" sur={`Semaine du ${jour(d.debut)} au ${jour(d.fin)}`}>
          {b.med != null ? `De ${Math.round(b.min!)} à ${nSv(b.max!)}` : "Trop peu de mesures valides"}
        </Titre>
        {b.med != null ? (
          <>
            <Semaine d={d} b={b} />
            <p className="mt-2 text-[11px] leading-relaxed text-white/45">
              Courbe : médianes de {d.pas_h} heures, sur une échelle resserrée ; pointillés : le niveau habituel. La pluie fait monter la mesure quelques heures, car elle ramène au sol les descendants du radon : un pic isolé n&apos;est pas un rejet.
            </p>
          </>
        ) : (
          <p className="text-xs leading-relaxed text-white/70">
            {b.valides} mesure{b.valides > 1 ? "s" : ""} validée{b.valides > 1 ? "s" : ""} sur {fmt(b.n)} : nous n&apos;en tirons pas de niveau habituel.
          </p>
        )}
      </section>
      {b.med != null && (
        <section>
          <Titre n="03" sur="D'où vient ce rayonnement">
            {sol == null ? "Une balise à part" : "Le ciel et le sol"}
          </Titre>
          {sol != null ? (
            <>
              <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
                <span style={{ width: `${(b.ciel! / b.med) * 100}%`, background: RADIO_RAMPE.ciel }} />
                <span className="flex-1" style={{ background: teinteRadio(sol) }} />
              </div>
              <ul className="mt-2 space-y-1 text-xs text-white/80">
                <li className="flex justify-between gap-3">
                  <span>Rayons cosmiques, à {fmt(b.alt!)} m d&apos;altitude</span>
                  <span className="pp-num shrink-0">≈ {nSv(b.ciel!)}</span>
                </li>
                <li className="flex justify-between gap-3">
                  <span>Le reste, surtout les roches et le sol</span>
                  <span className="pp-num shrink-0">≈ {nSv(sol)}</span>
                </li>
              </ul>
              <p className="mt-2 text-[11px] leading-relaxed text-white/45">Partage estimé par nous à partir de l&apos;altitude : la balise mesure le total. Le granite et les roches volcaniques sont naturellement plus radioactifs que le calcaire.</p>
            </>
          ) : (
            <p className="text-xs leading-relaxed text-white/70">
              {b.alt == null
                ? "L'altitude de cette balise manque dans les données de l'IGN : nous n'estimons donc pas la part du ciel, et ne la comparons pas aux autres."
                : Number(b.code) >= 6000
                ? "Cette balise appartient à une autre série, qui lit nettement plus bas que ses voisines. Sans doute ne capte-t-elle pas les rayons cosmiques ; son type n'est pas publié. Nous ne la comparons donc pas aux autres."
                : "Cette balise lit moins que les seuls rayons cosmiques attendus à cette altitude. Nous ne la comparons donc pas aux autres."}
            </p>
          )}
        </section>
      )}
    </>
  );
}

export default function ReleveCard({
  releve,
  terrKey,
  trouve,
  terr,
  eaux,
  indus,
  masses,
  nh3,
  azote,
  air,
  rivKey,
  onClose,
  onPick,
  onSite,
  onReleve,
}: {
  releve: Releve;
  /** couche du territoire affichée : le métal choisi passe en tête de sa fiche */
  terrKey: TerrKey;
  trouve: Trouve;
  terr: TerrLayers;
  eaux: Tableau | null;
  indus: Registre | null;
  masses: Masses | null;
  nh3: { d: Ammoniac; bache: Bache } | null;
  azote: { d: Azote; lichens: Lichens } | null;
  air?: PesticidesAir | null;
  rivKey: RiverKey;
  onClose: () => void;
  onPick: (p: Place) => void;
  onSite: (s: Site) => void;
  /** ouvre la fiche d'un autre point publié au même endroit */
  onReleve: (r: Releve) => void;
}) {
  const { quoi, cle } = releve;
  const { nom, lon, lat, ligne } = trouve;
  const bain = quoi === "baignade" && terr.baignade ? ligneBaignade(terr.baignade, ligne) : null;
  const detail = useFichier<FichierBaignade>(bain ? fichierBaignade(cle) : null);
  // la carte ne charge que le polluant affiché : la fiche demande le fichier complet du milieu
  const complet = useFichier<Tableau>(quoi === "nappe" || quoi === "masse" ? "/data/nappes.json" : quoi === "riviere" ? "/data/rivieres.json" : null);
  const radioDirect = useFichier<RadioDirect>(quoi === "radio" ? `/api/radioactivite/${cle}` : null);
  const boutons = (commune: Place) => (
    <div className="mt-3 flex flex-wrap gap-1.5">
      <button type="button" className={bouton} onClick={() => onPick(commune)}>
        Voir la commune <span aria-hidden="true">→</span>
      </button>
      <button type="button" className={bouton} onClick={() => onSite({ nom: nomPropre(nom), lat, lon, kind: "lieu" })}>
        <span aria-hidden="true">◎</span> Vue satellite
      </button>
    </div>
  );
  const ici: Place = { label: "Point sur la carte", lat, lon };

  if (quoi === "usine" && indus) return <UsineFiche d={indus} i={ligne} eau={terr.rejets_eau ?? null} nom={nomPropre(nom)} boutons={boutons(ici)} onClose={onClose} />;

  if (quoi === "ammoniac" && nh3) return <AmmoniacFiche d={nh3.d} bache={nh3.bache} cle={cle} boutons={boutons(ici)} onClose={onClose} />;
  if (quoi === "azote" && azote) return <AzoteFiche d={azote.d} lichens={azote.lichens} cle={cle} boutons={boutons(ici)} onClose={onClose} />;
  if (quoi === "pesticides-air" && air) {
    const l = air.lieux[ligne];
    return <FicheMoulin l={l} source={air.source} onClose={onClose} boutons={boutons({ label: l.nom, lat, lon, citycode: l.insee ?? undefined })} />;
  }

  if (bain) {
    const f = detail && detail !== "erreur" ? detail : null;
    const s = f?.sites[cle];
    const derniere = f?.saisons[f.saisons.length - 1];
    const q = s && derniere != null && s.q[derniere] != null ? s.q[derniere] : bain.qualite;
    return (
      <Volet
        surtitre={`Eau de baignade · ${bain.eau === "mer" ? "mer" : "eau douce"}`}
        titre={nomPropre(nom)}
        onClose={onClose}
        entete={
          <>
            <p className="mt-1 text-sm text-white/60">{bain.commune}</p>
            <Etat couleur={BAIGNADE_Q[q].color}>
              {q ? (
                <>
                  Qualité <strong>{BAIGNADE_Q[q].label.toLowerCase()}</strong>
                </>
              ) : (
                "Pas encore classée"
              )}
              {s && derniere ? `, classement ${derniere}` : ""}
            </Etat>
            {boutons({ label: bain.commune, lat, lon, citycode: bain.insee })}
          </>
        }
      >
        {s && f ? <Baignade key={cle} s={s} saisons={f.saisons} /> : <p className="text-sm text-white/55">{detail === null ? "Lecture des prélèvements…" : "Les prélèvements de ce site ne sont pas disponibles."}</p>}
        <p className="border-t border-white/10 pt-3 text-[11px] leading-relaxed text-white/45">
          {s?.id && derniere && (
            <>
              <a className={lien} href={pageBaignade(s.id, derniere)} target="_blank" rel="noreferrer">
                Page officielle de ce site
              </a>
              , avec la saison en cours.{" "}
            </>
          )}
          Source : ministère de la Santé, contrôle sanitaire des ARS, via{" "}
          <a className={lien} href="https://www.data.gouv.fr/datasets/donnees-de-rapportage-de-la-saison-balneaire-1" target="_blank" rel="noreferrer">
            data.gouv.fr
          </a>
          .
        </p>
      </Volet>
    );
  }

  if (quoi === "ges" && terr.ges && !isAbsent(terr.ges)) {
    const d = terr.ges;
    const r = territoireGes(d, cle);
    if (!r) return null;
    const dep = cle.length !== 9;
    const { rang, sur } = rangGes(d, r);
    return (
      <Volet
        surtitre={`Gaz à effet de serre · ${dep ? (cle === "75" ? "quatre départements" : "département") : "intercommunalité"}`}
        titre={nom}
        onClose={onClose}
        entete={
          <>
            <p className="mt-2 text-lg text-white">{fmtTonnes(somme(r[7]))}</p>
            <p className="mt-0.5 text-sm text-white/60">
              {rang === 1 ? "1er" : `${rang}e`} rang sur {sur.toLocaleString("fr-FR")} {dep ? "départements ou groupes" : "intercommunalités"}, du plus au moins émetteur
              {dep ? "" : `. Soit ${Math.round(somme(r[7]) / (r as GesEpci)[8]).toLocaleString("fr-FR")} tonnes par km²`}
            </p>
            {dep && cle !== "75" && (
              <a className={`${bouton} mt-3`} href={`/territoire/dep/${cle}`}>
                Voir le département <span aria-hidden="true">→</span>
              </a>
            )}
          </>
        }
      >
        <Emissions d={d} r={r} />
        <p className="border-t border-white/10 pt-3 text-[11px] leading-relaxed text-white/45">
          Source :{" "}
          <a className={lien} href={d.url} target="_blank" rel="noreferrer">
            {d.source}
          </a>
          .
        </p>
      </Volet>
    );
  }

  if (quoi === "littoral" && terr.rocch && !isAbsent(terr.rocch)) {
    const d = terr.rocch;
    const [, , , , esp, date, mes] = d.rows[ligne];
    const part = rocchRatio(d, mes);
    const c = rocchClass(part);
    return (
      <Volet
        surtitre="Coquillages du littoral"
        titre={nom}
        onClose={onClose}
        entete={
          <>
            <p className="mt-1 text-sm text-white/60">
              {espece(esp)} <span className="italic text-white/40">({esp})</span>, prélevées le {jour(date)}
            </p>
            <Etat couleur={c < 0 ? ROCCH_NC : ROCCH_CLASSES[c].color}>{part == null ? "Cadmium et plomb non comparables" : `${Math.round(part * 100)} % du maximum autorisé, au plus haut`}</Etat>
            {boutons(ici)}
          </>
        }
      >
        <Littoral d={d} i={ligne} />
        <p className="border-t border-white/10 pt-3 text-[11px] leading-relaxed text-white/45">
          Source :{" "}
          <a className={lien} href={d.url} target="_blank" rel="noreferrer">
            Ifremer, réseau ROCCH
          </a>
          , point {cle}. Dernière mesure publiée de chaque contaminant.
        </p>
      </Volet>
    );
  }

  if (quoi === "plages" && terr.plages) {
    const d = terr.plages;
    const p = lignePlage(d, ligne);
    return (
      <Volet
        surtitre="Déchets des plages"
        titre={nom}
        onClose={onClose}
        entete={
          <>
            <p className="mt-1 text-sm text-white/60">{p.commune}</p>
            <Etat couleur={PLAGES_CLASSES[plageClass(p.mediane)].color}>
              <strong>{fmt(Math.round(p.mediane))}</strong> déchets pour 100 m, valeur seuil {d.seuil}
            </Etat>
            {boutons({ label: p.commune, lat, lon, citycode: p.insee })}
          </>
        }
      >
        <DechetsPlage key={cle} d={d} p={p} />
        <p className="border-t border-white/10 pt-3 text-[11px] leading-relaxed text-white/45">
          Déchets de plus de 2,5 cm, ramassés et comptés sur les mêmes 100 m à chaque passage. Source :{" "}
          <a className={lien} href={d.url} target="_blank" rel="noreferrer">
            EMODnet Chemistry
          </a>
          , relevés du Cedre et de ses partenaires, plage {cle}. Licence CC BY 4.0. Ressource produite dans le cadre d&apos;EMODnet Chemistry, avec le soutien de la DG MARE de la Commission européenne.
        </p>
      </Volet>
    );
  }

  const evolution = terr["carte/evolution"];
  if (quoi === "evolution" && evolution && !isAbsent(evolution)) {
    const d = evolution;
    const { r, milieu } = ligneEvolution(d, ligne);
    const nap = milieu === "nappes";
    const e = ecart(r);
    return (
      <Volet
        surtitre={nap ? "Nitrates dans une nappe" : "Nitrates dans une rivière"}
        titre={nomPoint(r)}
        onClose={onClose}
        entete={
          <>
            <p className="mt-1 text-sm text-white/60">Suivi depuis {d.avant[0]}, département {r[2]}</p>
            <Etat couleur={cssEcart(e, !encrePapier())}>
              <strong>{fmtEcart(e)} mg par litre</strong> en vingt ans, {motEcart(e)}
            </Etat>
          </>
        }
      >
        <section>
          <Titre n="01" sur={`${d.avant.join("-")}, puis ${d.apres.join("-")}`}>
            De {fmt(r[5], 1)} à {fmt(r[6], 1)} mg par litre
          </Titre>
          <SerieNitrates d={d} r={r} />
          <p className="mt-1 text-[11px] leading-relaxed text-white/45">
            Milligrammes de nitrates par litre, moyenne de chaque année. Les deux traits épais sont les médianes comparées. La limite de l&apos;eau potable est de 50 mg par litre.
          </p>
        </section>
        <p className="text-xs leading-relaxed text-white/60">
          {nap
            ? "L'eau met souvent des années à atteindre une nappe : la courbe peut suivre avec retard ce qui change en surface."
            : "Une année très sèche ou très pluvieuse fait varier la mesure : c'est pourquoi la carte compare des périodes de cinq ans, et non deux années."}
        </p>
        <p className="border-t border-white/10 pt-3 text-[11px] leading-relaxed text-white/45">
          Source :{" "}
          <a className={lien} href={nap ? "https://hubeau.eaufrance.fr/page/api-qualite-nappes" : "https://hubeau.eaufrance.fr/page/api-qualite-cours-deau"} target="_blank" rel="noreferrer">
            {nap ? "Hub'Eau, base ADES" : "Hub'Eau, base Naïades"}
          </a>
          , point {cle}.
        </p>
      </Volet>
    );
  }

  if (quoi === "metaux" && terr.metaux && !isAbsent(terr.metaux)) {
    const d = terr.metaux;
    const actif = isMetal(terrKey) ? terrKey : "metaux";
    const m = METAUX[actif];
    const v = mesureMetal(d, d.rows[ligne], m.id);
    const x = v.surf != null && v.seuil ? v.surf / v.seuil : null;
    return (
      <Volet
        surtitre="Prélèvement de sol"
        titre={`Secteur de ${nom}`}
        onClose={onClose}
        entete={
          <>
            <p className="mt-1 text-sm text-white/60">
              Entre {d.campagne[0]} et {d.campagne[1]}, une parcelle dans un carré de 16 km
            </p>
            <Etat couleur={depasse(v) ? m.vif : m.terne}>
              {v.surf == null ? `${m.nom} non mesuré` : x == null ? `${m.nom} : pas de repère pour cette région` : x >= 1.5 ? `${m.nom} : ${fmt(x, x < 10 ? 1 : 0)} fois la limite haute habituelle de la région` : `${m.nom} : ${x > 1 ? "un peu au-dessus de" : "dans"} l'ordinaire de la région`}
            </Etat>
          </>
        }
      >
        <MetauxDuSol d={d} i={ligne} actif={actif} />
        <p className="text-xs leading-relaxed text-white/60">
          L&apos;emplacement exact n&apos;est pas publié : le point est le centre du carré. La valeur vaut pour la parcelle prélevée, pas pour les communes autour. Une forte teneur peut venir de la roche, de l&apos;agriculture, d&apos;une mine ou d&apos;une usine ; la mesure seule ne le dit pas.
        </p>
        <p className="border-t border-white/10 pt-3 text-[11px] leading-relaxed text-white/45">
          Source :{" "}
          <a className={lien} href={d.url} target="_blank" rel="noreferrer">
            Gis Sol, réseau RMQS, INRAE
          </a>
          , prélèvement {cle}.
        </p>
      </Volet>
    );
  }

  if (quoi === "steu" && terr.steu) {
    const d = terr.steu;
    const s = ligneSteu(d, ligne);
    const e = STEU_ETATS[steuEtat(s)];
    return (
      <Volet
        surtitre="Station d'épuration"
        titre={nomPropre(nom)}
        onClose={onClose}
        entete={
          <>
            <p className="mt-1 text-sm text-white/60">{s.commune}</p>
            <Etat couleur={e.color}>
              Rejets en {d.annee} : <strong>{e.label}</strong>
            </Etat>
            {boutons({ label: s.commune, lat, lon, citycode: s.insee })}
          </>
        }
      >
        <Station d={d} s={s} />
        <p className="border-t border-white/10 pt-3 text-[11px] leading-relaxed text-white/45">
          Source :{" "}
          <a className={lien} href={d.url} target="_blank" rel="noreferrer">
            portail national de l&apos;assainissement collectif
          </a>
          , ministère chargé de l&apos;écologie, station {cle}.
        </p>
      </Volet>
    );
  }

  if (quoi === "navires" && terr.navires) {
    const d = terr.navires;
    const v = densite(d.rows[ligne]);
    return (
      <Volet
        surtitre={`Pollution des navires · ${d.mers[d.rows[ligne][3]]}`}
        titre={nom}
        onClose={onClose}
        entete={
          <Etat couleur={`rgb(${teinteNavires(v, encrePapier()).map(Math.round).join(",")})`}>
            Oxydes d&apos;azote : <strong>{densiteFr(v)}</strong> en {d.annee}
          </Etat>
        }
      >
        <Maille d={d} i={ligne} />
        <p className="border-t border-white/10 pt-3 text-[11px] leading-relaxed text-white/45">
          Une estimation à partir du trafic et des carburants, pas une mesure. La place des routes est celle de {d.annee_routes}. Source :{" "}
          <a className={lien} href={d.url} target="_blank" rel="noreferrer">
            inventaire européen EMEP/CEIP
          </a>
          .
        </p>
      </Volet>
    );
  }

  if (quoi === "medicaments" && terr.medicaments) {
    const d = terr.medicaments;
    const m = ligneMedic(d, ligne);
    return (
      <Volet
        surtitre="Médicaments dans la rivière"
        titre={nomPropre(nom)}
        onClose={onClose}
        entete={
          <>
            <Etat couleur={MEDIC_CLASSES[medicClass(m.n8)].color}>
              {m.n8 == null ? (
                "Analyses trop peu sensibles ou incomplètes pour comparer ce point aux autres"
              ) : (
                <>
                  <strong>{m.n8.toLocaleString("fr-FR", { maximumFractionDigits: 1 })}</strong> médicament{m.n8 >= 2 ? "s" : ""} sur 8 en moyenne par prélèvement
                </>
              )}
            </Etat>
            {boutons(ici)}
          </>
        }
      >
        <Medicaments d={d} m={m} onReleve={onReleve} />
        <p className="border-t border-white/10 pt-3 text-[11px] leading-relaxed text-white/45">
          Dernier prélèvement : {jour(m.date)}. Source : Hub&apos;Eau, qualité des cours d&apos;eau. Toutes les analyses de ce point sont sur{" "}
          <a className={lien} href="https://naiades.eaufrance.fr/" target="_blank" rel="noreferrer">
            Naïades
          </a>{" "}
          avec son code : <span className="pp-num select-all">{cle}</span>
        </p>
      </Volet>
    );
  }

  if (quoi === "dechets" && terr.dechets) {
    const d = terr.dechets;
    const s = ligneDechets(d, ligne);
    const { couches, corps } = couleursDechets();
    const retirees = d.ecartees.filter(([id]) => id === s.id || s.reunis.some(([r]) => r === id));
    return (
      <Volet
        surtitre={s.sorte === "d" ? "Décharge" : "Incinérateur de déchets"}
        titre={nomPropre(nom)}
        onClose={onClose}
        entete={
          <>
            <p className="mt-1 text-sm text-white/60">{nomPropre(s.commune)}</p>
            <Etat couleur={s.sorte === "d" ? couches[2] : corps}>
              En {d.annee} : <strong>{s.sorte === "d" ? methaneDe(d, s.ch4?.at(-1) ?? null) : `${tonnes(s.co2?.at(-1) ?? 0)} de CO₂`}</strong>
            </Etat>
            {boutons({ label: nomPropre(s.commune), lat, lon, citycode: s.insee })}
          </>
        }
      >
        {s.sorte === "d" ? <Decharge d={d} s={s} /> : <Incinerateur d={d} s={s} />}
        <p className="border-t border-white/10 pt-3 text-[11px] leading-relaxed text-white/45">
          Source :{" "}
          <a className={lien} href={`https://www.georisques.gouv.fr/risques/installations/donnees/details/${s.id}`} target="_blank" rel="noreferrer">
            Géorisques, installation {s.id}
          </a>
          , rejets déclarés par l&apos;exploitant au registre national. Les tonnages de déchets reçus n&apos;y sont pas lisibles pour l&apos;instant.
          {s.reunis.length > 0 && ` Additionne ${s.reunis.length + 1} déclarations du même endroit : ${[nom, ...s.reunis.map(([, n]) => n)].map(nomPropre).join(", ")}.`}
          {retirees.map(([, , gaz, a, t]) => ` Valeur de ${a} écartée, sans rapport avec les autres années : ${tonnes(t)} de ${gaz === "ch4" ? "méthane" : "CO₂"}.`).join("")}
          {s.centre_commune === 1 && " Position approximative : le centre de la commune."}
        </p>
      </Volet>
    );
  }

  if (quoi === "mines" && terr.mines) {
    const d = terr.mines;
    const s = cle[0] === "s" ? d.secteurs.rows[ligne] : null;
    const u = cle[0] === "u" ? d.uranium.rows[ligne] : null;
    const t = cle[0] === "t" ? d.titres.rows[ligne] : null;
    const k = s ? s[8] : u ? 8 : t![2];
    const source = s
      ? { url: "https://www.ecologie.gouv.fr/gestion-lapres-mine", nom: "inventaire des déchets miniers", suite: `, ministère chargé de l'écologie, état ${d.secteurs.etat}. Il est publié sans coordonnées : le repère est posé sur ${s[13] === "titre" ? "le titre minier" : "la commune"} du même nom, à quelques kilomètres près.` }
      : u
        ? { url: "https://mimausabdd.asnr.fr", nom: "base MIMAUSA", suite: `, ASNR, site ${u[0]}, relevée le ${jour(d.uranium.releve)}.` }
        : { url: `https://camino.beta.gouv.fr/titres/${t![0]}`, nom: "cadastre minier Camino", suite: `, relevé le ${jour(d.updated)}.` };
    return (
      <Volet
        surtitre={s ? "Déchets miniers" : u ? "Ancien site d'uranium" : "Titre minier expiré"}
        titre={nomPropre(nom)}
        onClose={onClose}
        entete={
          <>
            <p className="mt-1 text-sm text-white/60">{s ? `Vers ${s[4]} (${s[6]})` : u ? u[4] : listeFr(t![8])}</p>
            <Etat couleur={MINERAIS[k].color}>{s ? s[7] : u ? d.uranium.types[u[6]].replace(/^./, (c) => c.toUpperCase()) : MINERAIS[k].label.replace(/^./, (c) => c.toUpperCase())}</Etat>
            {boutons(s && s[5] ? { label: s[4], lat, lon, citycode: s[5] } : u ? { label: u[4], lat, lon, citycode: u[5] } : ici)}
          </>
        }
      >
        {s && <Secteur d={d} i={ligne} />}
        {u && (
          <section>
            <Titre n="01" sur="Ce que dit la base de l'ASNR">
              {u[6] >= 2 ? "Des résidus de traitement y sont stockés" : u[6] === 1 ? "Des eaux y sont traitées" : "Un site d'extraction ou d'exploration"}
            </Titre>
            <p className="text-xs leading-relaxed text-white/70">
              {u[6] >= 2 ? "Ces résidus, restés après l'extraction de l'uranium du minerai, gardent une radioactivité durable. " : ""}
              La base recense les sites, elle ne donne pas ici de mesure de radioactivité.
            </p>
          </section>
        )}
        {t && <TitreMinier d={d} i={ligne} />}
        <TitresIci d={d} n={s ? "03" : "02"} lon={lon} lat={lat} sauf={t ? ligne : undefined} onReleve={onReleve} />
        <p className="border-t border-white/10 pt-3 text-[11px] leading-relaxed text-white/45">
          Source :{" "}
          <a className={lien} href={source.url} target="_blank" rel="noreferrer">
            {source.nom}
          </a>
          {source.suite}
        </p>
      </Volet>
    );
  }

  if (quoi === "algues" && terr.algues) {
    const d = terr.algues;
    const s = ligneAlgues(d, ligne);
    return (
      <Volet
        surtitre={`Algues vertes · ${s.milieu === "plage" ? "plages" : "vasières"}`}
        titre={nom}
        onClose={onClose}
        entete={
          <>
            <Etat couleur={ALGUES_MILIEUX[s.milieu].color}>{ALGUES_MILIEUX[s.milieu].label}</Etat>
            {boutons(ici)}
          </>
        }
      >
        <Echouage s={s} />
        <p className="border-t border-white/10 pt-3 text-[11px] leading-relaxed text-white/45">
          Source :{" "}
          <a className={lien} href={d.url} target="_blank" rel="noreferrer">
            Cour des comptes, La lutte contre la prolifération des algues vertes en Bretagne
          </a>
          , juillet 2026, d&apos;après le CEVA, la DREAL Bretagne et l&apos;agence de l&apos;eau. Le point est posé à l&apos;embouchure : un repère, pas une mesure.
        </p>
      </Volet>
    );
  }

  if (quoi === "radio" && terr.radio) {
    const d = terr.radio;
    const b = ligneRadio(d, ligne);
    return (
      <Volet
        surtitre="Balise de radioactivité"
        titre={nomPropre(nom)}
        onClose={onClose}
        entete={
          <>
            <p className="mt-1 text-sm text-white/60">{b.commune}</p>
            <Etat couleur={teinteRadio(radioSol(b))}>
              {b.med != null ? (
                <>
                  Niveau habituel : <strong>{nSv(b.med)}</strong>
                </>
              ) : (
                "Pas de niveau habituel cette semaine"
              )}
            </Etat>
            {boutons({ label: b.commune, lat, lon, citycode: b.insee })}
          </>
        }
      >
        <Radioactivite d={d} b={b} direct={radioDirect} />
        <p className="border-t border-white/10 pt-3 text-[11px] leading-relaxed text-white/45">
          Source :{" "}
          <a className={lien} href={d.url} target="_blank" rel="noreferrer">
            ASNR, réseau Téléray
          </a>
          , balise {cle}. Un nanosievert par heure (nSv/h) mesure la dose reçue en une heure à cet endroit.
        </p>
      </Volet>
    );
  }

  if (quoi === "chlordecone" && terr.chlordecone && !isAbsent(terr.chlordecone)) {
    const d = terr.chlordecone;
    const r = d.rows[ligne];
    return (
      <Volet
        surtitre={`Chlordécone · ${r[2] === "nap" ? "eau souterraine" : "rivière"}`}
        titre={nomPropre(nom)}
        onClose={onClose}
        entete={
          <>
            <Etat couleur={CHLORD_CLASSES[chlordClass(r[5], r[8])].color}>{r[5] > d.limite ? `${fmt(r[5] / d.limite, r[5] / d.limite < 10 ? 1 : 0)} fois la limite de l'eau du robinet, au pire` : "Toujours sous la limite de l'eau du robinet"}</Etat>
            {boutons(ici)}
          </>
        }
      >
        <Chlordecone d={d} i={ligne} />
        <p className="border-t border-white/10 pt-3 text-[11px] leading-relaxed text-white/45">Source : {d.source}. Point {cle}.</p>
      </Volet>
    );
  }

  if (quoi === "masse" && masses) {
    const { code, lon: x } = lireCleMasse(cle);
    const k = rivKey as NappeKey;
    const [mediane, n, auDessus] = masses.v[code][4][k] ?? [null, 0, 0];
    return (
      <Volet
        surtitre="Nappe d'eau souterraine"
        titre={nom}
        onClose={onClose}
        entete={
          <>
            <Etat couleur={teinteEau(k, mediane)}>
              {mediane == null ? (
                `Moins de ${MINI_POINTS} points de mesure : pas de médiane`
              ) : (
                <>
                  Médiane : <strong>{mediane ? `${fmt(mediane, isMg(rivKey) ? 1 : 3)} ${RIVER[rivKey].unit}` : "non quantifié"}</strong>
                  {auDessus ? `, ${auDessus} point${auDessus > 1 ? "s" : ""} sur ${n} au-dessus du repère` : ", aucun point au-dessus du repère"}
                </>
              )}
            </Etat>
            {boutons(ici)}
          </>
        }
      >
        <Nappe key={cle} masses={masses} code={code} lon={x == null ? null : lon} lat={lat} complet={complet} actif={k} onReleve={onReleve} />
        <p className="border-t border-white/10 pt-3 text-[11px] leading-relaxed text-white/45">
          Contours : {masses.source}, code <span className="pp-num select-all text-white/70">{code}</span>. Mesures : Hub&apos;Eau (ADES), 24 derniers mois. Un point est rattaché à la nappe qu&apos;il capte, qui peut être plus profonde que celle du dessus.
        </p>
      </Volet>
    );
  }

  if ((quoi === "nappe" || quoi === "riviere") && eaux) {
    const tout = complet && complet !== "erreur" ? complet : null;
    const r = tout?.rows.find((l) => l[0] === cle);
    const nappe = quoi === "nappe";
    const groupe = memeEndroit(eaux, ligne, rivKey);
    const k = RIVER[rivKey];
    return (
      <Volet
        surtitre={nappe ? "Point d'eau souterraine" : "Station de rivière"}
        titre={nomPropre(nom)}
        onClose={onClose}
        entete={
          <>
            {boutons(ici)}
            {groupe.length > 1 && (
              <label className="mt-3 block text-[11px] text-white/55">
                {groupe.length} points publiés à cet endroit
                <select
                  value={cle}
                  onChange={(e) => onReleve({ quoi, cle: e.target.value })}
                  className="mt-1 block w-full truncate rounded-xl border border-white/15 bg-transparent px-3 py-2 text-xs text-white [&>option]:text-black"
                >
                  {groupe.map((g) => (
                    <option key={g.cle} value={g.cle}>
                      {g.cle} · {g.max == null ? "pas d'analyse" : g.max > 0 ? `${fmt(g.max, 3)} ${k.unit}` : "non quantifié"}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </>
        }
      >
        <Eaux d={r ? tout! : eaux} r={r ?? eaux.rows[ligne]} cles={riverKeys(nappe ? "nap" : "riv")} actif={rivKey} enCours={complet === null} />
        <p className="border-t border-white/10 pt-3 text-[11px] leading-relaxed text-white/45">
          Source : {eaux.source}. Toutes les analyses de ce point se retrouvent sur{" "}
          <a className={lien} href={nappe ? "https://ades.eaufrance.fr/" : "https://naiades.eaufrance.fr/"} target="_blank" rel="noreferrer">
            {nappe ? "ADES" : "Naïades"}
          </a>{" "}
          avec son code : <span data-testid="code-point" className="pp-num select-all text-white/70">{cle}</span>.
        </p>
      </Volet>
    );
  }
  return null;
}
