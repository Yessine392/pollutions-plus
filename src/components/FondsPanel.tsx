"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  FONDS,
  FOND_PAR_ID,
  GROUPES,
  TEINTES,
  epoquesSatellite,
  vignetteUrl,
  type Fond,
  type FondId,
  type FondState,
  type Habillage,
} from "@/lib/fonds";

/**
 * Choix du fond de carte, inspiré de Rando + et Carto Routes : un bouton-vignette posé au-dessus du zoom
 * (comme « Calques » dans Google Maps), trois fonds rapides qui se déplient au survol, et un volet complet :
 * tous les fonds en vignettes réelles, la date de l'image satellite, l'habillage (relief, 3D, courbes,
 * cours d'eau, limites, noms) et la teinte du fond.
 */
const RAPIDES: FondId[] = ["papier", "sombre", "satellite"];

const HAB: { k: keyof Habillage; label: string; info: string; icon: string }[] = [
  { k: "france", label: "France détachée", info: "Le reste du monde s'efface, la France se pose en relief", icon: "M7 4l6 1 5 4-1 6-4 5-6-1-3-5 1-6z" },
  { k: "ombrage", label: "Ombrage du relief", info: "Montagnes et vallées en clair-obscur", icon: "M3 18l6-9 4 6 3-4 5 7z" },
  { k: "relief3d", label: "Relief en 3D", info: "Incliner la carte : clic droit ou deux doigts", icon: "M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5" },
  { k: "courbes", label: "Courbes de niveau", info: "IGN, à partir de l'échelle d'une vallée", icon: "M4 16c3-4 6 2 9-2s5-1 7-3M4 11c3-4 6 2 9-2s5-1 7-3" },
  { k: "hydro", label: "Cours d'eau IGN", info: "Rivières, ruisseaux, canaux et plans d'eau (BD TOPO)", icon: "M3 15c3-3 5 3 9 0s6 3 9 0M3 9c3-3 5 3 9 0s6 3 9 0" },
  { k: "limites", label: "Limites", info: "Régions, départements, puis communes en zoomant (IGN Admin Express)", icon: "M4 5h7v6H4zM13 5h7v14h-7zM4 13h7v6H4z" },
  { k: "libelles", label: "Noms des lieux", info: "Villes, mers, pays", icon: "M5 6h14M12 6v13M8 19h8" },
];

function Vignette({ f, className = "" }: { f: Fond; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={vignetteUrl(f)}
      alt=""
      loading="lazy"
      decoding="async"
      draggable={false}
      className={`h-full w-full object-cover ${className}`}
      style={f.vignette.filtre ? { filter: f.vignette.filtre } : undefined}
    />
  );
}

export default function FondsPanel({ value, onChange }: { value: FondState; onChange: (v: FondState) => void }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const titreId = useId();
  const f = FOND_PAR_ID[value.fond] ?? FOND_PAR_ID.papier;
  const raster = !!f.tiles;
  const set = (p: Partial<FondState>) => onChange({ ...value, ...p });
  const setHab = (k: keyof Habillage) => onChange({ ...value, hab: { ...value.hab, [k]: !value.hab[k] } });

  useEffect(() => {
    if (!open) return;
    sheet.current?.querySelector<HTMLElement>("[data-actif='true']")?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        btn.current?.focus();
      }
    };
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!sheet.current?.contains(t) && !btn.current?.contains(t)) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  return (
    <>
      <div className="group/fonds flex items-end gap-2">
        {/* fonds rapides : se déplient au survol (ordinateur) */}
        <div className="pointer-events-none hidden translate-x-3 items-end gap-1.5 opacity-0 transition duration-300 [transition-timing-function:var(--pp-ease)] group-hover/fonds:pointer-events-auto group-hover/fonds:translate-x-0 group-hover/fonds:opacity-100 group-focus-within/fonds:pointer-events-auto group-focus-within/fonds:translate-x-0 group-focus-within/fonds:opacity-100 sm:flex">
          {RAPIDES.filter((id) => id !== value.fond).map((id) => {
            const r = FOND_PAR_ID[id];
            return (
              <button
                key={id}
                type="button"
                onClick={() => set({ fond: id })}
                title={r.info}
                className="pp-fond-mini relative h-12 w-12 overflow-hidden rounded-xl ring-1 ring-white/25 transition hover:-translate-y-0.5 hover:ring-white/70"
              >
                <Vignette f={r} />
                <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent px-1 pb-0.5 pt-2 text-center text-[9.5px] font-medium leading-tight text-white">{r.label}</span>
              </button>
            );
          })}
        </div>
        <button
          ref={btn}
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-haspopup="dialog"
          aria-expanded={open}
          title="Fonds de carte et relief"
          className="pp-fond-btn relative h-14 w-14 overflow-hidden rounded-2xl ring-2 ring-white/30 transition hover:ring-white/80 sm:h-16 sm:w-16"
          data-open={open}
        >
          <Vignette f={f} />
          <span className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1 bg-gradient-to-t from-black/90 via-black/60 to-transparent pb-1 pt-3 text-[10.5px] font-semibold text-white">
            <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5" />
            </svg>
            Fonds
          </span>
        </button>
      </div>

      {open &&
        createPortal(
          <div
            ref={sheet}
            role="dialog"
            aria-modal="false"
            aria-labelledby={titreId}
            className="glass pp-panel pp-rise pointer-events-auto !fixed bottom-2 left-2 right-2 z-40 flex max-h-[62dvh] flex-col overflow-hidden rounded-3xl !bg-[color-mix(in_srgb,var(--pp-bg-2)_96%,transparent)] sm:bottom-5 sm:left-auto sm:right-[6.5rem] sm:max-h-[calc(100dvh-2.5rem)] sm:w-[372px]"
          >
            <div className="flex items-center justify-between px-5 pb-2 pt-4">
              <p id={titreId} className="text-base font-semibold tracking-tight">
                Fond de carte
              </p>
              <button onClick={() => setOpen(false)} className="-m-1 rounded-full p-2 text-white/65 hover:bg-white/10 hover:text-white" aria-label="Fermer">
                <span aria-hidden="true">✕</span>
              </button>
            </div>
            <div className="flex flex-col gap-4 overflow-y-auto overscroll-contain px-5 pb-5">
              {GROUPES.map((g) => (
                <section key={g} aria-label={g}>
                  <p className="pp-eyebrow mb-2">{g}</p>
                  <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label={g}>
                    {FONDS.filter((x) => x.groupe === g).map((x) => {
                      const on = x.id === value.fond;
                      return (
                        <button
                          key={x.id}
                          type="button"
                          role="radio"
                          aria-checked={on}
                          data-actif={on}
                          title={x.info}
                          onClick={() => set({ fond: x.id })}
                          className="group/v flex flex-col items-center gap-1 text-center"
                        >
                          <span
                            className={`pp-fond-vignette relative block aspect-square w-full overflow-hidden rounded-xl ring-1 transition ${
                              on ? "ring-2 ring-[rgb(var(--accent))] shadow-[0_0_22px_-6px_rgb(var(--accent))]" : "ring-white/12 group-hover/v:ring-white/45"
                            }`}
                          >
                            <Vignette f={x} className="transition duration-500 group-hover/v:scale-110" />
                            {on && (
                              <span className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-[rgb(var(--accent))] text-[10px] font-bold text-[#06101a]" aria-hidden="true">
                                ✓
                              </span>
                            )}
                          </span>
                          <span className={`text-[11px] leading-tight ${on ? "font-medium text-[rgb(var(--accent))]" : "text-white/70"}`}>{x.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              ))}

              <p className="-mt-1 rounded-xl bg-white/[0.04] px-3 py-2 text-[11.5px] leading-snug text-white/65 ring-1 ring-white/[0.06]">
                <span className="font-medium text-white/85">{f.label} : </span>
                {f.info}
                {f.minzoom ? " Visible en zoomant à l'échelle d'un département." : ""}
                {f.id === "nuit" ? " Image peu détaillée : idéale à l'échelle de la France." : ""}
              </p>

              {f.id === "satellite" && (
                <section aria-label="Date de l'image">
                  <p className="pp-eyebrow mb-2">Date de l&apos;image</p>
                  <div className="flex flex-wrap gap-1.5">
                    {epoquesSatellite().map((e) => (
                      <button
                        key={e.id}
                        type="button"
                        data-active={value.epoque === e.id}
                        onClick={() => set({ epoque: e.id })}
                        title={`${e.quand} · ${e.resolution}`}
                        className="pp-chip !px-2.5 !py-1 !text-[11.5px]"
                      >
                        {e.label}
                      </button>
                    ))}
                  </div>
                  <p className="mt-1.5 text-[10.5px] text-white/45">Sentinel-2 : une image sans nuages par an (10 m). IGN : photos aériennes (20 cm), dont les plus anciennes depuis 1950.</p>
                </section>
              )}

              <section aria-label="Sur la carte">
                <p className="pp-eyebrow mb-2">Sur la carte</p>
                <div className="grid grid-cols-2 gap-1.5">
                  {HAB.map((h) => {
                    const on = value.hab[h.k];
                    return (
                      <button
                        key={h.k}
                        type="button"
                        role="switch"
                        aria-checked={on}
                        onClick={() => setHab(h.k)}
                        title={h.info}
                        className={`pp-toggle flex items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[11.5px] ring-1 ${
                          on ? "bg-[rgb(var(--accent)/0.12)] text-white ring-[rgb(var(--accent)/0.55)]" : "bg-white/[0.03] text-white/70 ring-white/10"
                        }`}
                      >
                        <svg viewBox="0 0 24 24" className={`h-4 w-4 shrink-0 ${on ? "text-[rgb(var(--accent))]" : "text-white/45"}`} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d={h.icon} />
                        </svg>
                        <span className="leading-tight">{h.label}</span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {raster && (
                <section aria-label="Teinte du fond">
                  <p className="pp-eyebrow mb-2">Teinte du fond</p>
                  <div className="flex flex-wrap gap-1.5">
                    {TEINTES.map((t) => (
                      <button key={t.id} type="button" data-active={value.teinte === t.id} onClick={() => set({ teinte: t.id })} className="pp-chip !px-2.5 !py-1 !text-[11.5px]">
                        {t.label}
                      </button>
                    ))}
                  </div>
                  <label className="mt-3 flex items-center gap-3 text-[11.5px] text-white/65">
                    <span className="shrink-0">Intensité</span>
                    <input
                      type="range"
                      min={30}
                      max={100}
                      step={5}
                      value={Math.round(value.opacite * 100)}
                      onChange={(e) => set({ opacite: Number(e.target.value) / 100 })}
                      className="pp-range w-full accent-[rgb(var(--accent))]"
                      aria-label="Intensité du fond"
                    />
                    <span className="pp-num w-12 shrink-0 whitespace-nowrap text-right text-white/80">{Math.round(value.opacite * 100)} %</span>
                  </label>
                  <p className="mt-1 text-[10.5px] text-white/45">Estomper le fond fait ressortir les données de pollution.</p>
                </section>
              )}
            </div>
          </div>,
          document.getElementById("contenu") ?? document.body,
        )}
    </>
  );
}
