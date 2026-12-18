"use client";

import { useMemo, useState } from "react";
import type { RobData, RobKey, ZoneRob } from "@/lib/formes";
import { WATER_STEPS } from "@/lib/pollutants";
import { Cadre, Tableau, nf } from "./kit";

type Meta = Record<RobKey, { label: string; court: string; unite: string; limite: number; dec: number; quoi: string }>;
const COLS = 25, ROWS = 40, N = COLS * ROWS;
const LIB = ["Non détecté", "Moins de la moitié de la limite", "Entre la moitié et la limite", "Au-dessus de la limite"];

/** Répartit 1 000 cases selon les parts, sans perdre ni inventer de case (plus forts restes). */
function cases(classes: number[], n: number): number[] {
  if (!n) return classes.map(() => 0);
  const brut = classes.map((c) => (c / n) * N);
  const out = brut.map(Math.floor);
  const reste = N - out.reduce((a, b) => a + b, 0);
  brut
    .map((b, i) => [b - Math.floor(b), i])
    .sort((a, b) => b[0] - a[0])
    .slice(0, reste)
    .forEach(([, i]) => out[i]++);
  return out;
}

function Gaufre({ z, meta, actif, setActif }: { z: ZoneRob | undefined; meta: Meta[RobKey]; actif: number | null; setActif: (i: number | null) => void }) {
  const q = useMemo(() => (z ? cases(z.classes, z.n) : [0, 0, 0, 0]), [z]);
  // la pire classe d'abord, en haut : elle se voit même quand elle tient en quelques cases
  const ordre = [3, 2, 1, 0];
  const idx: number[] = [];
  for (const c of ordre) for (let i = 0; i < q[c]; i++) idx.push(c);
  const P = 10, g = 2;
  return (
    <Cadre className="p-4 sm:p-5">
      <h2 className="text-lg font-semibold">{meta.label}</h2>
      <p className="mt-0.5 text-xs text-white/55">
        Limite : {nf(meta.limite, 2)} {meta.unite}
        {z ? ` · ${nf(z.n)} communes analysées` : ""}
      </p>
      {z && z.n > 0 ? (
        <>
          <svg viewBox={`0 0 ${COLS * P} ${ROWS * P}`} className="mt-4 block w-full" role="img" aria-label={`${meta.label} : sur 1 000 communes, ${ordre.map((c) => `${q[c]} ${LIB[c].toLowerCase()}`).join(", ")}`}>
            {idx.map((c, i) => (
              <rect
                key={i}
                x={(i % COLS) * P + g / 2}
                y={Math.floor(i / COLS) * P + g / 2}
                width={P - g}
                height={P - g}
                rx={2}
                fill={WATER_STEPS[c].color}
                opacity={actif == null || actif === c ? 1 : 0.18}
                style={{ transition: "opacity .25s" }}
                onMouseEnter={() => setActif(c)}
                onMouseLeave={() => setActif(null)}
              />
            ))}
          </svg>
          <ul className="mt-4 space-y-1.5 text-xs">
            {ordre.map((c) => (
              <li key={c}>
                <button className="flex w-full items-baseline gap-2 text-left text-white/75 hover:text-white" onMouseEnter={() => setActif(c)} onMouseLeave={() => setActif(null)} onFocus={() => setActif(c)} onBlur={() => setActif(null)}>
                  <span aria-hidden className="inline-block h-2.5 w-2.5 shrink-0 translate-y-px rounded-[3px]" style={{ background: WATER_STEPS[c].color }} />
                  <span className="flex-1">{LIB[c]}</span>
                  <span className="pp-num text-white">{nf((100 * z.classes[c]) / z.n, 1)} %</span>
                  <span className="w-14 text-right pp-num text-white/45">{nf(z.classes[c])}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="mt-6 text-sm text-white/50">Aucune commune analysée sur la période.</p>
      )}
    </Cadre>
  );
}

/** Gaufres : 1 000 cases pour 1 000 communes. Une case sur mille vaut 0,1 % des communes analysées. */
export default function Gaufres({ data, meta }: { data: RobData; meta: Meta }) {
  const [zone, setZone] = useState("FR");
  const [actif, setActif] = useState<number | null>(null);
  const keys = Object.keys(meta) as RobKey[];
  const zones = data.zones[keys[0]].filter((z) => z.code !== "FR").sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
  return (
    <div>
      <label className="mb-4 inline-flex items-center gap-2 text-sm text-white/70">
        Territoire
        <select value={zone} onChange={(e) => setZone(e.target.value)} className="rounded-xl bg-white/[0.06] px-3 py-1.5 text-sm text-white ring-1 ring-white/15 [color-scheme:dark]">
          <option value="FR">France entière</option>
          {zones.map((z) => (
            <option key={z.code} value={z.code}>
              {z.nom}
            </option>
          ))}
        </select>
      </label>
      <div className="grid gap-4 md:grid-cols-3">
        {keys.map((k) => (
          <Gaufre key={k} z={data.zones[k].find((z) => z.code === zone)} meta={meta[k]} actif={actif} setActif={setActif} />
        ))}
      </div>
      <Tableau
        titre="Répartition des communes analysées par classe"
        colonnes={["Territoire et substance", "Communes analysées", ...LIB]}
        lignes={keys.flatMap((k) => data.zones[k].map((z) => [`${z.nom} · ${meta[k].court}`, nf(z.n), ...z.classes.map((c) => (z.n ? `${nf((100 * c) / z.n, 1)} %` : "–"))]))}
      />
    </div>
  );
}
