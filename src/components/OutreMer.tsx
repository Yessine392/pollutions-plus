"use client";

// Encarts des territoires d'outre-mer : cinq vignettes (silhouettes tirées des contours IGN) qui
// emmènent la carte en Guadeloupe, Martinique, Guyane, à La Réunion ou à Mayotte, et une vignette
// « Métropole » pour revenir. Les données de ces territoires sont sur la même carte : il suffit d'y aller.
import { useEffect, useRef, useState } from "react";
import type { Map as MLMap } from "maplibre-gl";
import { territoireEn } from "@/lib/outremer";
import { margeGauche, margesTelephone } from "@/lib/panneau";

type Terr = { code: string; nom: string; bbox: [number, number, number, number]; d: string };

const getMap = () => (window as unknown as { __carte?: MLMap }).__carte;

function where(map: MLMap, list: Terr[]): string | null {
  const c = map.getCenter();
  return territoireEn(c.lng, c.lat, list)?.code ?? null;
}

/**
 * `hidden` : une fiche lieu occupe le coin, les vignettes s'effacent.
 * `onIci` : code du territoire au centre de la carte (« fx » : métropole, null : ailleurs).
 * `note` : ce qui distingue la vue en cours sur ce territoire.
 */
export default function OutreMer({ hidden = false, onIci, note = null }: { hidden?: boolean; onIci?: (code: string | null) => void; note?: string | null }) {
  const [list, setList] = useState<Terr[] | null>(null);
  const [here, setHere] = useState<string | null>("fx");
  const [open, setOpen] = useState(false); // téléphone et tablette : vignettes repliées derrière un bouton

  const attente = useRef(0);
  useEffect(() => () => window.clearTimeout(attente.current), []);

  useEffect(() => {
    fetch("/data/geo/outremer.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setList(d as Terr[]))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!list) return;
    let map: MLMap | undefined;
    let timer = 0;
    const update = () => map && setHere(where(map, list));
    const attach = () => {
      map = getMap();
      if (!map) {
        timer = window.setTimeout(attach, 300);
        return;
      }
      map.on("moveend", update);
      update();
    };
    attach();
    return () => {
      window.clearTimeout(timer);
      map?.off("moveend", update);
    };
  }, [list]);

  useEffect(() => onIci?.(here), [here, onIci]);

  if (!list || hidden) return null;
  const go = (t: Terr) => {
    window.clearTimeout(attente.current);
    setOpen(false);
    const map = getMap();
    // les vignettes s'affichent avant que la carte soit chargée : un clic trop tôt attend, il n'est pas perdu
    if (!map) {
      attente.current = window.setTimeout(() => go(t), 200);
      return;
    }
    const wide = window.innerWidth >= 640;
    map.fitBounds(t.bbox, {
      padding: wide ? { top: 70, bottom: 90, left: margeGauche(20, 430), right: 120 } : { ...margesTelephone(), left: 20, right: 60 },
      maxZoom: 10.5,
      duration: 1600,
      essential: true,
    });
  };
  const shown = list.filter((t) => t.code !== here);

  return (
    <nav
      aria-label="Outre-mer"
      className="pointer-events-none absolute bottom-[calc(var(--pp-bas)+10px)] left-2.5 z-10 flex flex-col-reverse items-start gap-1.5 sm:bottom-auto sm:left-auto sm:right-4 sm:items-end sm:top-4 sm:flex-col"
    >
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="glass pointer-events-auto rounded-full px-3.5 py-2 text-[12px] font-medium text-white/85 lg:hidden"
      >
        {here && here !== "fx" ? list.find((t) => t.code === here)?.nom : "Outre-mer"}
      </button>
      <ul className={`${open ? "flex" : "hidden"} pp-fade flex-col-reverse gap-1.5 sm:flex-col [@media(max-height:480px)]:sm:flex-row lg:flex lg:flex-row`}>
        {shown.map((t) => (
          <li key={t.code}>
            <button
              type="button"
              onClick={() => go(t)}
              title={t.code === "fx" ? "Revenir à la métropole" : `Aller en ${t.nom}`}
              aria-label={t.code === "fx" ? "Revenir à la métropole" : `Voir ${t.nom} sur la carte`}
              className="glass group pointer-events-auto flex w-[64px] flex-col items-center rounded-2xl px-1 pb-1 pt-1.5 transition hover:-translate-y-0.5 hover:ring-1 hover:ring-[rgb(var(--accent))]/60 sm:w-[74px]"
            >
              <svg viewBox="0 0 100 100" className="h-9 w-9 sm:h-11 sm:w-11" aria-hidden="true">
                <path
                  d={t.d}
                  fill="rgb(var(--accent) / 0.16)"
                  stroke="rgb(var(--accent))"
                  strokeWidth="2.2"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                  className="transition-[fill] duration-300 group-hover:fill-[rgb(var(--accent)/0.4)]"
                />
              </svg>
              <span className="mt-0.5 w-full truncate text-center text-[9.5px] leading-tight text-white/75 sm:text-[10px]">
                {t.code === "fx" ? "Métropole" : t.nom.replace("La Réunion", "Réunion")}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {note && (
        <p role="status" className="glass pp-fade max-w-[min(300px,calc(100vw-80px))] rounded-2xl px-3.5 py-2.5 text-[12px] leading-snug text-white/80">
          {note}
        </p>
      )}
    </nav>
  );
}
