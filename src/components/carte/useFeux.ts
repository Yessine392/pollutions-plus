"use client";
// Feux et fumée : chargement (l'année, puis un fichier par mois à la demande), jour affiché, lecture automatique.
import { useEffect, useMemo, useState } from "react";
import { type FeuxData, type MoisFeux, indexJour, jourLePlusEnfume, lireFumee } from "@/lib/feux";

export type FeuxCarte = { data: FeuxData; jour: number; fumee: Uint8Array | null; pm10: Record<string, number> };
const PAS_MS = 850;

export function useFeux(actif: boolean) {
  const [data, setData] = useState<FeuxData | "absent" | null>(null);
  const [mois, setMois] = useState<Record<string, MoisFeux | "absent">>({});
  const [voulu, setVoulu] = useState<string | null>(null); // date choisie ; null : le jour le plus enfumé
  const [lecture, setLecture] = useState(false);
  const ok = data && data !== "absent" ? data : null;

  useEffect(() => {
    if (!actif || data) return;
    let vivant = true;
    fetch("/data/feux.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => vivant && setData((d as FeuxData | null) ?? "absent"))
      .catch(() => vivant && setData("absent"));
    return () => {
      vivant = false;
    };
  }, [actif, data]);

  const jour = useMemo(() => (ok ? (voulu ? indexJour(ok, voulu) : jourLePlusEnfume(ok)) : 0), [ok, voulu]);
  const date = ok?.jours[jour][0] ?? null;
  const cle = date?.slice(0, 7) ?? null;
  // pendant la lecture, le mois suivant se charge d'avance
  const suivant = ok && lecture ? (ok.jours[Math.min(ok.jours.length - 1, jour + 12)][0].slice(0, 7) ?? null) : null;
  useEffect(() => {
    if (!actif) return;
    for (const m of new Set([cle, suivant]))
      if (m && !mois[m])
        fetch(`/data/feux/${m}.json`)
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => setMois((a) => ({ ...a, [m]: (d as MoisFeux | null) ?? "absent" })))
          .catch(() => setMois((a) => ({ ...a, [m]: "absent" })));
  }, [actif, cle, suivant, mois]);

  const lu = cle ? mois[cle] : undefined;
  const dernier = ok ? ok.jours.length - 1 : 0;
  // la lecture attend le mois en cours de chargement, et s'arrête au dernier jour
  const joue = actif && lecture && jour < dernier;
  useEffect(() => {
    if (!joue || !ok || !lu) return;
    const t = setTimeout(() => setVoulu(ok.jours[jour + 1][0]), PAS_MS);
    return () => clearTimeout(t);
  }, [joue, ok, lu, jour]);

  const prete = useMemo<FeuxCarte | null>(() => {
    if (!actif || !ok || !date || !lu) return null;
    const j = lu === "absent" ? undefined : lu.jours[date];
    return { data: ok, jour, fumee: lireFumee(j?.fumee ?? null), pm10: j?.pm10 ?? {} };
  }, [actif, ok, date, lu, jour]);
  // pendant qu'un mois se charge, la carte garde le dernier jour dessiné (au tout début : les feux seuls)
  const [derniere, setDerniere] = useState<FeuxCarte | null>(null);
  if (prete && prete !== derniere) setDerniere(prete);
  const attente = useMemo<FeuxCarte | null>(() => (ok ? { data: ok, jour, fumee: null, pm10: {} } : null), [ok, jour]);
  const carte = actif ? (prete ?? derniere ?? attente) : null;

  return {
    etat: data === "absent" ? ("absent" as const) : ok ? ("ok" as const) : ("attente" as const),
    data: ok,
    jour,
    /** jour affiché ; avant le chargement, celui que demande l'adresse */
    date: date ?? voulu,
    /** le fichier du mois n'a pas pu être lu : ni fumée ni mesures ce jour-là */
    sansMois: lu === "absent",
    carte,
    joue,
    choisir: (d: string | null) => {
      setLecture(false);
      setVoulu(d);
    },
    jouer: () => {
      if (!joue && jour >= dernier && ok) setVoulu(ok.jours[0][0]); // arrivé au bout, on repart du début
      setLecture(!joue);
    },
  };
}
export type Feux = ReturnType<typeof useFeux>;
