"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { HistPol, Serie } from "@/lib/historique-shared";
import { JourParJour } from "./JourParJour";

type ZoneFile = { debut: string } & Partial<Record<HistPol, { med: (number | null)[]; n: number[] }>>;
type Station = [string, string, string, string | null, string, Partial<Record<HistPol, number>>];
type Series = Partial<Record<HistPol, Serie>>;

const fromZone = (z: ZoneFile | null): Series => {
  const out: Series = {};
  if (!z) return out;
  for (const [k, v] of Object.entries(z)) if (v && typeof v === "object" && "med" in v) out[k as HistPol] = { debut: z.debut, v: v.med };
  return out;
};
const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const TYPE: Record<string, string> = { urban: "urbaine", suburban: "périurbaine", rural: "rurale", "rural-nearcity": "rurale proche d'une ville", "rural-regional": "rurale régionale", "rural-remote": "rurale isolée" };

/** Choisir la France, un département ou une station, et voir son année jour par jour. */
export function Explorateur({ france, stations }: { france: ZoneFile | null; stations: Station[] }) {
  const fr = useMemo(() => fromZone(france), [france]);
  const deps = useMemo(() => [...new Set(stations.map((s) => s[3]).filter((d): d is string => !!d))].sort(), [stations]);
  const sp = useSearchParams();
  // lien direct : /historique?station=FR04143 ou ?dep=69
  const [init] = useState(() => {
    const st = stations.find((x) => x[0] === (sp.get("station") ?? "").toUpperCase()) ?? null;
    const d = (sp.get("dep") ?? "").toUpperCase();
    return st ? { mode: "station" as const, st, d: "" } : deps.includes(d) ? { mode: "dep" as const, st: null, d } : { mode: "fr" as const, st: null, d: "" };
  });
  const [mode, setMode] = useState<"fr" | "dep" | "station">(init.mode);
  const [dep, setDep] = useState<string>(init.d);
  const [q, setQ] = useState("");
  const [station, setStation] = useState<Station | null>(init.st);
  const [loaded, setLoaded] = useState<{ url: string; series: Series | null }>({ url: "", series: null });

  const url = mode === "dep" && dep ? `/api/historique?zone=${dep}` : mode === "station" && station ? `/api/historique?station=${station[0]}` : null;
  useEffect(() => {
    if (!url) return;
    let off = false;
    fetch(url)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((j) => {
        if (off) return;
        setLoaded({ url, series: url.includes("zone=") ? fromZone(j) : j });
        history.replaceState(null, "", `?${url.split("?")[1].replace("zone=", "dep=")}#explorer`);
      })
      .catch(() => !off && setLoaded({ url, series: null }));
    return () => {
      off = true;
    };
  }, [url]);
  const series = url && loaded.url === url ? loaded.series : null;
  const err = url && loaded.url === url && !loaded.series ? "Ces mesures ne sont pas encore archivées." : null;

  const hits = useMemo(() => {
    const f = fold(q.trim());
    if (f.length < 2) return [];
    return stations.filter((s) => fold(`${s[1]} ${s[2]} ${s[0]}`).includes(f)).slice(0, 8);
  }, [q, stations]);

  const shown = mode === "fr" ? fr : series;
  const titre = mode === "fr" ? "France : médiane des stations" : mode === "dep" ? `Département ${dep} : médiane des stations` : station ? `${station[1]} (${station[2]})` : "";

  return (
    <div className="rounded-3xl bg-white/[0.035] p-4 ring-1 ring-white/10 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="pp-seg inline-flex gap-0.5 p-1" role="tablist" aria-label="Échelle">
          {(
            [
              ["fr", "France"],
              ["dep", "Département"],
              ["station", "Station"],
            ] as const
          ).map(([m, l]) => (
            <button key={m} role="tab" aria-selected={mode === m} data-active={mode === m} onClick={() => setMode(m)} className="pp-seg-btn rounded-xl px-3 py-1.5 text-sm">
              {l}
            </button>
          ))}
        </div>
        {mode === "dep" && (
          <select
            value={dep}
            onChange={(e) => setDep(e.target.value)}
            className="rounded-xl bg-white/10 px-3 py-2 text-sm text-white ring-1 ring-white/10"
            aria-label="Département"
          >
            <option value="">Choisir…</option>
            {deps.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        )}
        {mode === "station" && (
          <div className="relative min-w-[16rem] flex-1">
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Ville ou nom de station (ex. Lyon, Marseille)"
              className="w-full rounded-xl bg-white/10 px-3 py-2 text-sm text-white ring-1 ring-white/10 placeholder:text-white/35"
              aria-label="Rechercher une station"
            />
            {hits.length > 0 && (
              <ul className="glass absolute left-0 right-0 top-full z-20 mt-1 rounded-2xl p-1 text-sm">
                {hits.map((s) => (
                  <li key={s[0]}>
                    <button
                      className="block w-full rounded-xl px-3 py-1.5 text-left hover:bg-white/10"
                      onClick={() => {
                        setStation(s);
                        setQ("");
                      }}
                    >
                      {s[1]} <span className="text-white/45">· {s[2]} · {TYPE[s[4]] ?? s[4]}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
      {titre && <h3 className="mb-3 text-lg font-medium">{titre}</h3>}
      {err ? (
        <p className="text-sm text-white/50">{err}</p>
      ) : shown ? (
        <JourParJour series={shown} compare={mode === "fr" ? null : fr} label={titre} />
      ) : (
        <p className="text-sm text-white/50">{url ? "Chargement…" : mode === "station" ? "Cherchez une station de mesure." : "Choisissez un département."}</p>
      )}
    </div>
  );
}
