"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { normalizeCommune } from "@/lib/pollutants";

type Hit = { label: string; code: string; ctx: string; nom: string };

/**
 * Recherche d'adresse ou de commune (Géoplateforme IGN). Au choix, envoie vers `href(code)` :
 * la fiche de la commune, ou la comparaison avec une commune ajoutée.
 */
export function CommuneSearch({
  target = "commune",
  current = [],
  placeholder = "Votre adresse ou votre commune…",
  autoFocus = false,
  onPick,
}: {
  target?: "commune" | "comparer";
  current?: string[];
  placeholder?: string;
  autoFocus?: boolean;
  /** Au lieu de naviguer, rend la commune choisie (code INSEE et nom). */
  onPick?: (code: string, nom: string) => void;
}) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [active, setActive] = useState(0);
  const [locating, setLocating] = useState(false);
  const id = useId();

  useEffect(() => {
    const t = q.trim();
    if (t.length < 3) return;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      fetch(`https://data.geopf.fr/geocodage/search?q=${encodeURIComponent(t)}&autocomplete=1&limit=7`, { signal: ctrl.signal })
        .then((r) => r.json())
        .then((j) => {
          const seen = new Set<string>();
          const out: Hit[] = [];
          for (const f of j.features ?? []) {
            const p = f.properties ?? {};
            if (!p.citycode) continue;
            const key = `${p.label}`;
            if (seen.has(key)) continue;
            seen.add(key);
            out.push({
              label: p.label,
              code: normalizeCommune(String(p.citycode)),
              ctx: p.type === "municipality" ? p.context : p.city,
              nom: String(p.type === "municipality" ? p.name ?? p.city ?? p.label : p.city ?? p.label).replace(/ \d+e Arrondissement$/, ""),
            });
          }
          setHits(out);
          setActive(0);
        })
        .catch(() => {});
    }, 200);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [q]);

  const go = (code: string, nom = "") => {
    setHits([]);
    if (onPick) {
      setQ("");
      onPick(code, nom);
      return;
    }
    if (target === "comparer") {
      const list = [...current.filter((c) => c !== code), code].slice(-4);
      router.push(`/comparer?c=${list.join(",")}`);
    } else router.push(`/commune/${code}`);
  };

  const locate = () => {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const r = await fetch(
            `https://data.geopf.fr/geocodage/reverse?lon=${pos.coords.longitude}&lat=${pos.coords.latitude}&limit=1`,
          ).then((x) => x.json());
          const p = r.features?.[0]?.properties;
          if (p?.citycode) go(normalizeCommune(String(p.citycode)), String(p.city ?? ""));
        } finally {
          setLocating(false);
        }
      },
      () => setLocating(false),
      { timeout: 10000 },
    );
  };

  const open = hits.length > 0 && q.trim().length >= 3;
  return (
    <div className="relative">
      <input
        value={q}
        autoFocus={autoFocus}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (!open) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(hits.length - 1, a + 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(0, a - 1));
          } else if (e.key === "Enter") {
            e.preventDefault();
            go(hits[active].code, hits[active].nom);
          } else if (e.key === "Escape") setHits([]);
        }}
        placeholder={placeholder}
        role="combobox"
        aria-expanded={open}
        aria-controls={id}
        aria-autocomplete="list"
        aria-label={placeholder}
        className="w-full rounded-2xl border border-white/10 bg-white/5 py-4 pl-5 pr-14 text-base text-white placeholder-white/40 outline-none transition focus:border-teal-300/60 focus:bg-white/10"
      />
      <button
        type="button"
        onClick={locate}
        title="Ma position"
        aria-label="Utiliser ma position"
        className="absolute right-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-xl text-white/60 hover:bg-white/10 hover:text-teal-300"
      >
        <svg viewBox="0 0 24 24" className={`h-5 w-5 ${locating ? "animate-pulse text-teal-300" : ""}`} fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="3" />
          <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
          <circle cx="12" cy="12" r="7" />
        </svg>
      </button>
      {open && (
        <ul id={id} role="listbox" className="absolute left-0 right-0 top-full z-30 mt-2 overflow-hidden rounded-2xl bg-[var(--pp-bg-2)] ring-1 ring-white/10 shadow-2xl">
          {hits.map((h, i) => (
            <li key={h.label} role="option" aria-selected={i === active}>
              <button
                type="button"
                onMouseEnter={() => setActive(i)}
                onClick={() => go(h.code, h.nom)}
                className={`w-full px-5 py-3 text-left text-sm ${i === active ? "bg-white/10 text-white" : "text-white/80"}`}
              >
                {h.label}
                {h.ctx && <span className="ml-2 text-xs text-white/40">{h.ctx}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
