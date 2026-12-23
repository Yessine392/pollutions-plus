"use client";

// Encarts des territoires d'outre-mer : cinq vignettes (silhouettes tirées des contours IGN) qui
// emmènent la carte en Guadeloupe, Martinique, Guyane, à La Réunion ou à Mayotte, et une vignette
// « Métropole » pour revenir. Les données de ces territoires sont sur la même carte : il suffit d'y aller.
import { useEffect, useState } from "react";
import type { Map as MLMap } from "maplibre-gl";
import { margeGauche } from "@/lib/panneau";

type Terr = { code: string; nom: string; bbox: [number, number, number, number]; d: string };

const getMap = () => (window as unknown as { __carte?: MLMap }).__carte;

function where(map: MLMap, list: Terr[]): string | null {
  const c = map.getCenter();
  for (const t of list) {
    const [x0, y0, x1, y1] = t.bbox;
    const m = t.code === "fx" ? 0 : 1.2; // marge : un territoire reste « actif » quand on le parcourt
    if (c.lng >= x0 - m && c.lng <= x1 + m && c.lat >= y0 - m && c.lat <= y1 + m) return t.code;
  }
  return null;
}

/** `hidden` : une fiche lieu occupe le coin, les vignettes s'effacent. */
export default function OutreMer({ hidden = false }: { hidden?: boolean }) {
  const [list, setList] = useState<Terr[] | null>(null);
  const [here, setHere] = useState<string | null>("fx");
  const [open, setOpen] = useState(false); // sur téléphone : vignettes repliées derrière un bouton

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

  if (!list || hidden) return null;
  const go = (t: Terr) => {
    const map = getMap();
    if (!map) return;
    const wide = window.innerWidth >= 640;
    map.fitBounds(t.bbox, {
      padding: wide ? { top: 70, bottom: 90, left: margeGauche(20, 430), right: 120 } : { top: 140, bottom: 220, left: 20, right: 70 },
      maxZoom: 10.5,
      duration: 1600,
      essential: true,
    });
    setOpen(false);
  };
  const shown = list.filter((t) => t.code !== here);

  return (
    <nav
      aria-label="Outre-mer"
      className="pointer-events-none absolute bottom-[13.75rem] right-2 z-10 flex flex-col-reverse items-end gap-1.5 sm:bottom-auto sm:right-4 sm:top-4 sm:flex-col"
    >
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="glass pointer-events-auto rounded-full px-3 py-1.5 text-[11px] font-medium text-white/80 sm:hidden"
      >
        {here && here !== "fx" ? list.find((t) => t.code === here)?.nom : "Outre-mer"}
      </button>
      <ul className={`${open ? "flex" : "hidden"} pp-fade flex-col-reverse gap-1.5 sm:flex sm:flex-row`}>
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
    </nav>
  );
}
