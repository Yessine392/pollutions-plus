"use client";

// Vue Industrie : interrupteur de la carte des décharges et des incinérateurs.
import { couleursDechets } from "@/lib/dechets";

export default function DechetsToggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  const { couches, corps } = couleursDechets();
  return (
    <button
      onClick={onToggle}
      aria-pressed={on}
      data-testid="dechets-toggle"
      className={`pp-toggle flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-xs ring-1 transition ${on ? "bg-amber-500/10 ring-amber-300/30" : "bg-white/5 ring-white/10"}`}
    >
      <svg aria-hidden="true" viewBox="0 0 16 16" className="h-4 w-4 shrink-0" style={{ opacity: on ? 1 : 0.55 }}>
        {[[0, 11, 11], [1, 8, 9], [2.2, 5, 6.6], [3.4, 2, 4.2]].map(([x, y, l], i) => (
          <rect key={x} x={x} y={y + 2} width={l} height="3" rx="1" fill={couches[i]} />
        ))}
        <path d="M12.6 16 13 3h2l.6 13z" fill={corps} />
      </svg>
      <span className="flex-1 text-white/75">
        Déchets : décharges et incinérateurs, avec le méthane et le CO₂ qu&apos;ils déclarent.{" "}
        <span className="text-white/45">Remplace les autres sites. Cliquer un site ouvre sa fiche.</span>
      </span>
      <span className="text-white/40">{on ? "masquer" : "afficher"}</span>
    </button>
  );
}
