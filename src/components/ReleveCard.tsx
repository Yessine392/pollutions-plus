"use client";
// Fiche d'un point de mesure cliqué sur la carte : ce qu'on y a relevé, face aux limites, avec la source.
import { periodeStation } from "@/lib/outremer";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { type RiverKey, RIVER, fmt, isMg, riverKeys } from "@/lib/pollutants";
import {
  type FichierBaignade,
  type Prelevement,
  type Releve,
  memeEndroit,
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
} from "@/lib/releves";
import { BAIGNADE_Q, CHLORD_CLASSES, ROCCH_CLASSES, ROCCH_NC, type ChlordData, type RocchData, type Steu, type SteuData, type TerrLayers, type Balise, type RadioData, type RadioDirect, RADIO_RAMPE, ligneRadio, radioSol, STEU_ETATS, ligneSteu, steuEtat, chlordClass, isAbsent, rocchClass, rocchRatio, teneurHumide } from "@/lib/territoire";
import { teinteRampe } from "@/lib/volumes";
import type { Site } from "@/lib/vueSite";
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
  trouve,
  terr,
  eaux,
  rivKey,
  onClose,
  onPick,
  onSite,
  onReleve,
}: {
  releve: Releve;
  trouve: Trouve;
  terr: TerrLayers;
  eaux: Tableau | null;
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
  const complet = useFichier<Tableau>(quoi === "nappe" ? "/data/nappes.json" : quoi === "riviere" ? "/data/rivieres.json" : null);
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
            {q !== bain.qualite && <p className="mt-1 text-[11px] leading-snug text-white/50">La carte montre encore le classement précédent ({BAIGNADE_Q[bain.qualite].label.toLowerCase()}).</p>}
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
