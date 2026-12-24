"use client";

import { useEffect, useRef, useState } from "react";
import { Titre } from "./Volet";
import type { Station } from "../PollutionMap";
import { CAT, CATS_AUTOUR, RAYONS, distanceTexte, rayonTexte, type CatAutour, type PointAutour } from "@/lib/autour";
import { AIR, type RiverKey, airKeys, fmt } from "@/lib/pollutants";
import type { Releve } from "@/lib/releves";
import type { Site } from "@/lib/vueSite";

export type AutourProps = {
  actif: boolean;
  etat: "charge" | "ok" | "erreur";
  rayon: number;
  onRayon: (km: number) => void;
  /** tout ce qui est dans le rayon, toutes familles confondues */
  points: PointAutour[];
  auDela: { nom: string; cat: CatAutour; d: number } | null;
  masquees: CatAutour[];
  onMasquees: (c: CatAutour[]) => void;
  choisi: string | null;
  onChoisi: (id: string | null) => void;
  onActif: (v: boolean) => void;
  onReleve: (r: Releve, polluant?: RiverKey) => void;
  onSite: (s: Site) => void;
  onReessayer: () => void;
  /** position du téléphone : précision annoncée, en mètres */
  precision?: number;
};

const PAGE = 8;

/** « Autour de chez moi » dans la fiche d'un lieu : rayon, familles, et la liste du plus proche au plus loin. */
export default function Autour({ n, stations, ...a }: AutourProps & { n: string; stations: Station[] }) {
  const [montres, setMontres] = useState(PAGE);
  const liste = useRef<HTMLUListElement>(null);
  const visibles = a.points.filter((p) => !a.masquees.includes(p.cat));
  const rang = a.choisi ? visibles.findIndex((p) => p.id === a.choisi) : -1;
  // un point choisi sur la carte peut être loin dans la liste : on la déroule jusqu'à lui
  const jusque = Math.max(montres, rang + 1);
  useEffect(() => {
    if (a.choisi) liste.current?.querySelector("[data-choisi]")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [a.choisi]);

  if (!a.actif)
    return (
      <button type="button" onClick={() => a.onActif(true)} className="pp-card flex w-full items-center justify-between gap-3 p-3.5 text-left">
        <span>
          <span className="block text-sm text-white/90">Voir ce qui m&apos;entoure</span>
          <span className="mt-0.5 block text-xs text-white/55">Industrie, sols pollués, eaux et air mesurés, dans le rayon de votre choix</span>
        </span>
        <span aria-hidden="true" className="pp-accent-text">◎</span>
      </button>
    );

  const alertes = visibles.filter((p) => p.alerte).length;
  return (
    <section data-testid="autour">
      <Titre n={n} sur="À proximité">
        Dans un rayon de {rayonTexte(a.rayon)}
      </Titre>
      <input
        type="range"
        min={0}
        max={RAYONS.length - 1}
        step={1}
        value={Math.max(0, RAYONS.indexOf(a.rayon))}
        onChange={(e) => a.onRayon(RAYONS[Number(e.target.value)])}
        aria-label="Rayon autour du lieu"
        aria-valuetext={rayonTexte(a.rayon)}
        className="pp-range w-full"
      />
      <div className="mt-1.5 flex justify-between text-[11px] tabular-nums text-white/55" aria-hidden="true">
        {RAYONS.map((r) => (
          <button key={r} type="button" tabIndex={-1} onClick={() => a.onRayon(r)} className={`py-1 ${r === a.rayon ? "text-white" : ""}`}>
            {rayonTexte(r)}
          </button>
        ))}
      </div>

      {a.precision != null && a.precision > 300 && (
        <p className="mt-2 text-xs text-white/65">Votre appareil situe cette position à {distanceTexte(a.precision / 1000)} près. Pour être exact, tapez votre adresse.</p>
      )}

      {a.etat === "charge" && <p className="mt-3 text-sm text-white/55">Recherche autour de ce lieu…</p>}
      {a.etat === "erreur" && (
        <p className="mt-3 text-sm text-white/70">
          Les données des environs n&apos;ont pas pu être chargées.{" "}
          <button type="button" onClick={a.onReessayer} className="underline underline-offset-2">
            Réessayer
          </button>
        </p>
      )}

      {a.etat === "ok" && (
        <>
          <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Familles affichées">
            {CATS_AUTOUR.map((c) => {
              const nb = a.points.filter((p) => p.cat === c).length;
              const on = !a.masquees.includes(c);
              return (
                <button
                  key={c}
                  type="button"
                  disabled={!nb}
                  aria-pressed={on && nb > 0}
                  aria-label={`${CAT[c].label} : ${nb}`}
                  onClick={() => {
                    a.onMasquees(on ? [...a.masquees, c] : a.masquees.filter((x) => x !== c));
                    if (on && a.points.find((p) => p.id === a.choisi)?.cat === c) a.onChoisi(null);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs ring-1 ring-white/15 ${nb ? (on ? "bg-white/10 text-white/90" : "text-white/55 line-through") : "text-white/45"}`}
                >
                  <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ background: CAT[c].couleur, opacity: nb && on ? 1 : 0.35 }} />
                  {CAT[c].label} <span className="tabular-nums">{nb.toLocaleString("fr-FR")}</span>
                </button>
              );
            })}
          </div>
          {alertes > 0 && (
            <p className="mt-2.5 flex items-center gap-1.5 text-xs text-white/65">
              <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full border-2 border-[#d81e45]" />
              {alertes.toLocaleString("fr-FR")} cerclé{alertes > 1 ? "s" : ""} de rouge : Seveso seuil haut, mesure au-dessus du repère, station d&apos;épuration non conforme ou baignade insuffisante.
            </p>
          )}

          {a.points.length === 0 ? (
            <p className="mt-3 text-sm text-white/70">
              Rien de recensé à moins de {rayonTexte(a.rayon)}.
              {a.auDela && (
                <>
                  {" "}
                  Le plus proche est à {distanceTexte(a.auDela.d)} : {a.auDela.nom} ({CAT[a.auDela.cat].un}).
                </>
              )}
            </p>
          ) : (
            <ul ref={liste} className="mt-3 space-y-1.5">
              {visibles.slice(0, jusque).map((p) => (
                <Ligne key={p.id} p={p} ouvert={p.id === a.choisi} station={p.station ? stations.find((s) => s.code === p.station) : undefined} {...a} />
              ))}
            </ul>
          )}
          {visibles.length > jusque && (
            <button type="button" onClick={() => setMontres(jusque + 20)} className="mt-2 w-full rounded-xl bg-white/5 px-3 py-2.5 text-xs text-white/80 ring-1 ring-white/10 hover:bg-white/10">
              Voir la suite ({(visibles.length - jusque).toLocaleString("fr-FR")} de plus)
            </button>
          )}
        </>
      )}
      <p className="mt-3 text-[11px] leading-relaxed text-white/55">
        {a.precision != null
          ? "Votre position n'est ni enregistrée, ni écrite dans l'adresse de la page. Arrondie à une centaine de mètres, elle sert une fois à demander à l'IGN le nom de votre commune. "
          : ""}
        Être proche d&apos;un site ne veut pas dire y être exposé. Sources : Géorisques, OpenStreetMap, Hub&apos;Eau, ministère de la Santé, LCSQA.{" "}
        <button type="button" onClick={() => a.onActif(false)} className="underline underline-offset-2">
          Masquer les environs
        </button>
      </p>
    </section>
  );
}

function Ligne({ p, ouvert, station, onChoisi, onSite, onReleve }: { p: PointAutour; ouvert: boolean; station?: Station } & Pick<AutourProps, "onChoisi" | "onSite" | "onReleve">) {
  const mesures = station ? airKeys(false).flatMap((k) => (station.values[k] ? [`${AIR[k].short} ${fmt(station.values[k]![0], 0)}`] : [])) : [];
  const action = "rounded-full bg-white/10 px-3 py-1.5 text-xs text-white/85 ring-1 ring-white/10 hover:bg-white/15";
  return (
    <li data-choisi={ouvert || undefined} className={`rounded-xl ${ouvert ? "bg-white/10 ring-1 ring-white/20" : "bg-white/5"}`}>
      <button type="button" aria-expanded={ouvert} onClick={() => onChoisi(ouvert ? null : p.id)} className="flex w-full items-start gap-2.5 px-3 py-2 text-left">
        <span aria-hidden="true" className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: CAT[p.cat].couleur, boxShadow: p.alerte ? "0 0 0 2px #d81e45" : undefined }} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2 text-sm">
            <span className={`text-white/90 ${ouvert ? "[overflow-wrap:anywhere]" : "truncate"}`}>{p.nom}</span>
            <span className="shrink-0 text-[11px] tabular-nums text-white/60">{distanceTexte(p.d)}</span>
          </span>
          <span className={`block text-[11px] text-white/60 ${ouvert ? "" : "truncate"}`}>{p.resume}</span>
        </span>
      </button>
      {ouvert && (
        <div className="space-y-1.5 px-3 pb-3 pl-8 text-xs leading-relaxed text-white/75">
          <p className="text-white/60">
            {p.site?.kind === "datacenter" ? "Centre de données" : CAT[p.cat].un.charAt(0).toUpperCase() + CAT[p.cat].un.slice(1)}
            {p.d >= 0.05 && `, ${p.cap}`}
          </p>
          {p.lignes.map((l) => (
            <p key={l}>{l}</p>
          ))}
          {mesures.length > 0 && <p>Dernière heure, en µg/m³ : {mesures.join(", ")}.</p>}
          {(p.site || p.releve) && (
            <p className="flex flex-wrap gap-1.5 pt-1">
              {p.site && (
                <button type="button" className={action} onClick={() => onSite(p.site!)}>
                  Vue satellite
                </button>
              )}
              {p.releve && (
                <button type="button" className={action} onClick={() => onReleve(p.releve!, p.polluant)}>
                  {p.cat === "epuration" || p.cat === "industrie" || p.cat === "radio" ? "Voir sa fiche" : "Tous ses relevés"}
                </button>
              )}
            </p>
          )}
        </div>
      )}
    </li>
  );
}
