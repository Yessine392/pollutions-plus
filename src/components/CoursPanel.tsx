"use client";
// Choisir un cours d'eau du réseau détaillé : recherche par nom, fiche du cours d'eau choisi (longueur,
// débit, stations, moyenne du paramètre affiché), confluence et principaux affluents, bassin entier.
import { useId, useMemo, useState } from "react";
import type { ReseauCarte } from "@/lib/rivers";
import { coursDuReseau, coursRecherche, nomCours } from "@/lib/cours";
import { RIVER, type RiverKey, fmt, isMg } from "@/lib/pollutants";

export type CoursSel = { id: number; bassin: boolean };

const sansAccent = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export default function CoursPanel({
  reseau,
  rivKey,
  sel,
  onSel,
}: {
  reseau: ReseauCarte;
  rivKey: RiverKey;
  sel: CoursSel | null;
  onSel: (s: CoursSel | null) => void;
}) {
  const { cours, affluents } = coursDuReseau(reseau);
  const liste = useMemo(() => coursRecherche(coursDuReseau(reseau).cours), [reseau]);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const id = useId();
  const sugg = useMemo(() => {
    const t = sansAccent(q.trim());
    if (!t) return [];
    // on cherche dans le nom seul, pas dans la précision entre parenthèses (« vers Loire »)
    const nom = (c: { label: string }) => sansAccent(c.label.split(" (")[0]);
    const debut = liste.filter((c) => nom(c).startsWith(t));
    const dedans = liste.filter((c) => !nom(c).startsWith(t) && nom(c).includes(t));
    return [...debut, ...dedans].slice(0, 8);
  }, [q, liste]);
  if (!cours.length) return null;
  const choisir = (cid: number) => {
    onSel({ id: cid, bassin: sel?.bassin ?? false });
    setQ("");
    setOpen(false);
  };
  const c = sel ? cours[sel.id] : null;
  const m = c?.mesures[rivKey] ?? null;
  const r = RIVER[rivKey];
  const aff = c ? (affluents[c.id] ?? []).filter((a) => cours[a].nom).slice(0, 8) : [];

  return (
    <div className="mt-3 border-t border-white/10 pt-3">
      <div className="relative">
        <input
          id={id}
          type="search"
          autoComplete="off"
          role="combobox"
          aria-label="Chercher un cours d'eau"
          aria-expanded={open && sugg.length > 0}
          aria-controls={`${id}-list`}
          placeholder="Chercher une rivière, un fleuve…"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && sugg[0]) choisir(sugg[0].id);
            if (e.key === "Escape") setOpen(false);
          }}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          className="w-full rounded-xl bg-white/5 px-3 py-2 text-xs text-white/85 ring-1 ring-white/10 placeholder:text-white/35 focus:outline-none focus:ring-[rgb(var(--accent))]/60"
        />
        {open && sugg.length > 0 && (
          <ul id={`${id}-list`} role="listbox" className="glass absolute inset-x-0 top-full z-20 mt-1 max-h-56 overflow-auto rounded-xl p-1 text-xs">
            {sugg.map((s) => (
              <li key={s.id} role="option" aria-selected={false}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choisir(s.id)}
                  className="w-full truncate rounded-lg px-2 py-1.5 text-left text-white/80 hover:bg-white/10"
                >
                  {s.label}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {!c && <p className="mt-2 text-[11px] text-white/45">Ou cliquez sur un cours d&apos;eau de la carte pour le suivre de sa source à sa confluence.</p>}
      {c && sel && (
        <div className="pp-fade mt-3" data-testid="cours-fiche">
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <div className="pp-display truncate text-xl leading-tight text-white">{nomCours(cours, c.id)}</div>
              <div className="mt-0.5 text-[11px] text-white/50">
                {c.km} km{c.debit > 0 ? ` · débit moyen ${fmt(c.debit, c.debit < 10 ? 1 : 0)} m³/s` : ""} ·{" "}
                {c.aval >= 0 ? (
                  <>
                    se jette dans{" "}
                    <button type="button" className="underline decoration-white/30 underline-offset-2 hover:text-white" onClick={() => choisir(c.aval)}>
                      {nomCours(cours, c.aval)}
                    </button>
                  </>
                ) : (
                  "rejoint la mer ou quitte la France"
                )}
              </div>
            </div>
            <button type="button" aria-label="Fermer" onClick={() => onSel(null)} className="rounded-lg px-1.5 text-white/45 hover:bg-white/10 hover:text-white">
              ×
            </button>
          </div>
          <div className="mt-2 rounded-xl bg-white/5 px-3 py-2 text-xs ring-1 ring-white/10">
            {m && m[0] > 0 ? (
              <>
                <span className="text-white/60">{r.short} : </span>
                <span className="pp-num pp-accent-text">
                  {fmt(m[1], isMg(rivKey) ? 1 : 3)} {r.unit}
                </span>
                <span className="text-white/50">
                  {" "}
                  en moyenne sur {m[0]} station{m[0] > 1 ? "s" : ""}
                </span>
                {m[2] > 0 && (
                  <div className="mt-0.5 text-[11px] text-rose-300/90">
                    {m[2]} station{m[2] > 1 ? "s" : ""} au-dessus du repère ({fmt(r.ref, isMg(rivKey) ? 0 : 1)} {r.unit})
                  </div>
                )}
              </>
            ) : (
              <span className="text-white/50">Aucune station de mesure de {r.short} sur ce cours d&apos;eau.</span>
            )}
          </div>
          <label className="mt-2 flex cursor-pointer items-center gap-2 text-xs text-white/70">
            <input type="checkbox" checked={sel.bassin} onChange={(e) => onSel({ id: sel.id, bassin: e.target.checked })} className="accent-[rgb(var(--accent))]" />
            Montrer aussi tous ses affluents (le bassin)
          </label>
          {aff.length > 0 && (
            <div className="mt-2">
              <div className="pp-eyebrow text-[10px] text-white/40">Principaux affluents</div>
              <div className="mt-1 flex flex-wrap gap-1">
                {aff.map((a) => (
                  <button key={a} type="button" className="pp-chip text-[11px]" onClick={() => choisir(a)}>
                    {cours[a].nom}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
