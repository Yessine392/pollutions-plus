"use client";

import { useMemo, useState } from "react";
import type { Site, SiteKey } from "@/lib/formes";
import { Bulle, CAT, Cadre, FOND, Legende, Puces, Tableau, masse, nf, useLargeur } from "./kit";

type Props = { sites: Site[]; secteurs: string[]; keys: readonly SiteKey[]; labels: Record<SiteKey, { label: string; court: string }>; annee: number };
type Rect = { x: number; y: number; w: number; h: number };
const V0 = 6;

/** Découpage « au carré » : remplit le rectangle bande après bande en gardant les cases les plus carrées possible. */
function carres<T extends { v: number }>(items: T[], box: Rect): (T & Rect)[] {
  const out: (T & Rect)[] = [];
  const total = items.reduce((a, b) => a + b.v, 0);
  if (!(total > 0) || box.w <= 0 || box.h <= 0) return out;
  let { x, y, w, h } = box;
  const k = (box.w * box.h) / total;
  let reste = [...items];
  const pire = (row: T[], cote: number) => {
    const s = row.reduce((a, b) => a + b.v * k, 0);
    let mx = 0;
    for (const r of row) {
      const a = r.v * k;
      mx = Math.max(mx, (cote * cote * a) / (s * s), (s * s) / (cote * cote * a));
    }
    return mx;
  };
  while (reste.length) {
    const cote = Math.min(w, h);
    const row = [reste[0]];
    let i = 1;
    while (i < reste.length && pire([...row, reste[i]], cote) <= pire(row, cote)) row.push(reste[i++]);
    reste = reste.slice(row.length);
    const s = row.reduce((a, b) => a + b.v * k, 0);
    const ep = s / cote;
    let o = 0;
    for (const r of row) {
      const l = (r.v * k) / ep;
      out.push(w >= h ? { ...r, x, y: y + o, w: ep, h: l } : { ...r, x: x + o, y, w: l, h: ep });
      o += l;
    }
    if (w >= h) { x += ep; w -= ep; } else { y += ep; h -= ep; }
  }
  return out;
}

/** Mosaïque : la surface de chaque case est la quantité déclarée. Les secteurs forment les grands
 * blocs, les sites les cases. On voit d'un coup qui pèse combien dans le total. */
export default function Mosaique({ sites, secteurs, keys, labels, annee }: Props) {
  const [key, setKey] = useState<SiteKey>(keys[0]);
  const [hover, setHover] = useState<{ id: string; nom: string; lieu: string; v: number; sec: number; x: number; y: number; n?: number } | null>(null);
  const [ref, largeur] = useLargeur<HTMLDivElement>();
  const iv = V0 + keys.indexOf(key);
  const H = largeur < 620 ? 640 : 600;

  const { blocs, total } = useMemo(() => {
    const total = sites.reduce((a, s) => a + ((s[iv] as number) || 0), 0);
    const groupes = secteurs
      .map((nom, i) => {
        const list = sites.filter((s) => s[2] === i && (s[iv] as number) > 0).sort((a, b) => (b[iv] as number) - (a[iv] as number));
        return { nom, i, v: list.reduce((a, s) => a + (s[iv] as number), 0), list };
      })
      .filter((g) => g.v > 0)
      .sort((a, b) => b.v - a.v);
    const blocs = carres(groupes, { x: 0, y: 0, w: largeur, h: H }).map((b) => {
      // les sites trop petits pour une case lisible sont réunis en une seule
      const seuil = total * 0.0018;
      const gros = b.list.filter((s) => (s[iv] as number) >= seuil);
      const petits = b.list.filter((s) => (s[iv] as number) < seuil);
      const items: { v: number; s?: Site; n?: number }[] = gros.map((s) => ({ v: s[iv] as number, s }));
      if (petits.length) items.push({ v: petits.reduce((a, s) => a + (s[iv] as number), 0), n: petits.length });
      const tete = b.w > 90 && b.h > 60 ? 20 : 0;
      return { ...b, tete, cases: carres(items, { x: b.x + 1.5, y: b.y + tete + 1.5, w: b.w - 3, h: b.h - tete - 3 }) };
    });
    return { blocs, total };
  }, [sites, secteurs, iv, largeur, H]);

  const court = (t: string, w: number, taille: number) => {
    const n = Math.floor((w - 10) / (taille * 0.5));
    return n < 4 ? "" : t.length <= n ? t : t.slice(0, n - 1).trimEnd() + "…";
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Puces label="Polluant" options={keys.map((k) => ({ key: k, label: labels[k].court }))} value={key} onChange={(k) => { setKey(k); setHover(null); }} />
        <p className="text-sm text-white/70">
          Total déclaré en {annee} : <b className="pp-num text-white">{masse(total)}</b>
        </p>
      </div>
      <Cadre>
        <div ref={ref} className="relative" onMouseLeave={() => setHover(null)}>
          <svg width={largeur} height={H} viewBox={`0 0 ${largeur} ${H}`} className="block" role="img" aria-label={`${labels[key].label} : part de chaque secteur et de chaque site dans le total déclaré`}>
            {blocs.map((b) => (
              <g key={b.i}>
                {b.tete > 0 && (
                  <text x={b.x + 7} y={b.y + 15} fontSize={11.5} fontWeight={600} fill="rgba(255,255,255,.9)">
                    {court(`${b.nom} · ${nf((100 * b.v) / total, 0)} %`, b.w, 11.5)}
                  </text>
                )}
                {b.cases.map((c, j) => {
                  const w = Math.max(0, c.w - 2), h = Math.max(0, c.h - 2);
                  const nom = c.s ? c.s[0] : `${c.n} autres sites`;
                  const id = `${b.i}-${j}`;
                  const on = hover?.id === id;
                  const t1 = h > 30 && w > 46 ? court(nom, w, 11.5) : "";
                  return (
                    <g
                      key={j}
                      onMouseEnter={() => setHover({ id, nom, lieu: c.s ? c.s[1] : "", v: c.v, sec: b.i, x: c.x + c.w / 2, y: c.y + c.h / 2, n: c.n })}
                      onClick={() => setHover({ id, nom, lieu: c.s ? c.s[1] : "", v: c.v, sec: b.i, x: c.x + c.w / 2, y: c.y + c.h / 2, n: c.n })}
                    >
                      <rect x={c.x + 1} y={c.y + 1} width={w} height={h} rx={Math.min(5, w / 3, h / 3)} fill={CAT[b.i]} fillOpacity={c.s ? (on ? 0.95 : 0.62) : on ? 0.5 : 0.28} stroke={on ? "#fff" : FOND} strokeWidth={on ? 1.5 : 0} />
                      {t1 && (
                        <text x={c.x + 7} y={c.y + 17} fontSize={11.5} fill="#fff" className="pointer-events-none select-none">
                          {t1}
                        </text>
                      )}
                      {t1 && h > 46 && (
                        <text x={c.x + 7} y={c.y + 32} fontSize={11} fill="rgba(255,255,255,.75)" className="pp-num pointer-events-none select-none">
                          {masse(c.v)}
                        </text>
                      )}
                    </g>
                  );
                })}
              </g>
            ))}
          </svg>
          {hover && (
            <Bulle x={hover.x} y={hover.y} largeur={largeur}>
              <div className="font-semibold text-white">{hover.nom}</div>
              {hover.lieu && <div>{hover.lieu}</div>}
              <div>
                <b className="pp-num text-white">{masse(hover.v)}</b> · {nf((100 * hover.v) / total, 1)} % du total
              </div>
              <div className="flex items-center gap-1.5">
                <span aria-hidden className="inline-block h-2 w-2 rounded-sm" style={{ background: CAT[hover.sec] }} />
                {secteurs[hover.sec]}
              </div>
              {hover.n && <div className="text-white/45">Sites trop petits pour avoir chacun leur case.</div>}
            </Bulle>
          )}
        </div>
      </Cadre>
      <div className="mt-4">
        <Legende items={blocs.map((b) => ({ couleur: CAT[b.i], label: `${b.nom} · ${masse(b.v)} · ${nf((100 * b.v) / total, 1)} %` }))} />
      </div>
      <p className="mt-3 max-w-3xl text-xs leading-relaxed text-white/50">
        La surface d&apos;une case est proportionnelle à la quantité de {labels[key].court} déclarée par le site au registre des émissions polluantes en {annee}. Les cases pâles réunissent les sites trop petits pour être dessinés un par un. Les secteurs regroupent les activités réglementaires déclarées par chaque site.
      </p>
      <Tableau titre={`${labels[key].label} par secteur`} colonnes={["Secteur", "Sites", "Quantité déclarée", "Part"]} lignes={blocs.map((b) => [b.nom, nf(b.list.length), masse(b.v), `${nf((100 * b.v) / total, 1)} %`])} />
    </div>
  );
}
