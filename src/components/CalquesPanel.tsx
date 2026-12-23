"use client";

// Superposer d'autres pollutions à la vue principale : une puce par vue, puis, pour chaque couche
// posée, le polluant affiché et un bouton pour la retirer.
import { CALQUES, CALQUE_NOM, CALQUE_RENDU, type Calque, type CalqueKeys, basculer, calqueKey, calqueOptions } from "@/lib/calques";

type Props = {
  principale: Calque;
  sel: Calque[];
  actifs: Calque[];
  onChange: (c: Calque[]) => void;
  keys: CalqueKeys;
  onKey: (c: Calque, k: string) => void;
  onPrefetch?: (c: Calque) => void;
  open: boolean;
};

export default function CalquesPanel({ principale, sel, actifs, onChange, keys, onKey, onPrefetch, open }: Props) {
  const eaux = principale === "rivieres" || principale === "nappes";
  const proposes = CALQUES.filter((c) => c !== principale && !(eaux && (c === "rivieres" || c === "nappes")));
  return (
    <section className={`pp-calques -mt-1 max-sm:order-2 ${open ? "" : "hidden sm:block"}`} aria-labelledby="pp-calques-titre">
      <div className="flex items-baseline justify-between gap-2">
        <p id="pp-calques-titre" className="pp-eyebrow">
          Superposer
        </p>
        {actifs.length > 1 ? (
          <button type="button" onClick={() => onChange(sel.filter((c) => !actifs.includes(c)))} className="text-[11px] text-white/50 hover:text-white">
            Tout retirer
          </button>
        ) : actifs.length === 0 ? (
          <span className="text-[11px] text-white/45">plusieurs pollutions sur la même carte</span>
        ) : null}
      </div>
      <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label="Couches à superposer">
        {proposes.map((c) => {
          const on = actifs.includes(c);
          return (
            <button
              key={c}
              type="button"
              data-calque={c}
              data-active={on}
              aria-pressed={on}
              onPointerEnter={() => onPrefetch?.(c)}
              onFocus={() => onPrefetch?.(c)}
              onClick={() => onChange(basculer(sel, c))}
              className="pp-chip pp-calque-chip !px-2.5 !py-1 text-[11.5px]"
            >
              <span className="pp-calque-dot" aria-hidden="true" />
              {on ? "" : "+ "}
              {CALQUE_NOM[c]}
            </button>
          );
        })}
      </div>
      {actifs.length > 0 && (
        <ul className="mt-2 space-y-1.5">
          {actifs.map((c) => (
            <li key={c} data-calque={c} className="pp-calque-row flex items-center gap-2 rounded-xl px-2.5 py-1.5 text-xs">
              <span className="pp-calque-dot shrink-0" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="font-medium text-white/90">{CALQUE_NOM[c]}</span>
                <span className="block truncate text-[10.5px] text-white/45">{CALQUE_RENDU[c]}</span>
              </span>
              <select
                value={calqueKey(c, keys)}
                onChange={(e) => onKey(c, e.target.value)}
                aria-label={`Polluant de la couche ${CALQUE_NOM[c]}`}
                className="max-w-[9.5rem] rounded-lg bg-white/5 px-1.5 py-1 text-[11.5px] text-white/85 ring-1 ring-white/10 focus:outline-none focus:ring-white/40"
              >
                {calqueOptions(c).map(([k, label]) => (
                  <option key={k} value={k} className="bg-[var(--pp-bg-2)]">
                    {label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => onChange(sel.filter((x) => x !== c))}
                aria-label={`Retirer la couche ${CALQUE_NOM[c]}`}
                className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-white/50 hover:bg-white/10 hover:text-white"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
