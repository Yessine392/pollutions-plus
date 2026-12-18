"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Site, SiteKey } from "@/lib/formes";
import { Bulle, CAT, Cadre, ENCRE2, FOND, GRILLE, Legende, Puces, Tableau, masse, nf, useLargeur } from "./kit";

type Props = { sites: Site[]; secteurs: string[]; keys: readonly SiteKey[]; labels: Record<SiteKey, { label: string; court: string }>; annee: number };
type Pt = { s: Site; v: number; x: number; y: number };
const V0 = 6; // première colonne des valeurs dans un site

/** Essaim : chaque site est un point posé à sa valeur, sur une échelle où chaque graduation vaut
 * dix fois la précédente. Les points s'empilent au lieu de se recouvrir : la forme du nuage est la
 * répartition elle-même. */
export default function Essaim({ sites, secteurs, keys, labels, annee }: Props) {
  const [key, setKey] = useState<SiteKey>(keys[0]);
  const [seul, setSeul] = useState<number | null>(null);
  const [hover, setHover] = useState<Pt | null>(null);
  const [ref, largeur] = useLargeur<HTMLDivElement>();
  const canvas = useRef<HTMLCanvasElement>(null);
  const iv = V0 + keys.indexOf(key);
  const H = largeur < 620 ? 520 : 480;
  const mg = { l: 18, r: 18, t: 34, b: 44 };

  const { pts, d0, d1, r, total, moitie } = useMemo(() => {
    const list = sites.filter((s) => (s[iv] as number) > 0).sort((a, b) => (a[iv] as number) - (b[iv] as number));
    const vals = list.map((s) => s[iv] as number);
    const d0 = Math.floor(Math.log10(vals[0] ?? 1)), d1 = Math.ceil(Math.log10(vals[vals.length - 1] ?? 10) + 1e-9);
    const X = (v: number) => mg.l + ((Math.log10(v) - d0) / Math.max(1, d1 - d0)) * (largeur - mg.l - mg.r);
    const mid = mg.t + (H - mg.t - mg.b) / 2;
    const demi = (H - mg.t - mg.b) / 2 - 4;
    let best: Pt[] = [];
    let rr = 4.5;
    // on réduit le rayon jusqu'à ce que l'essaim tienne dans la hauteur
    for (; rr >= 1.6; rr -= 0.3) {
      const placed: Pt[] = [];
      let ok = true;
      const D = (2 * rr + 0.8) ** 2;
      let debut = 0;
      for (const s of list) {
        const x = X(s[iv] as number);
        while (debut < placed.length && placed[debut].x < x - 2 * rr - 1) debut++;
        let y = 0;
        for (let k = 0; ; k++) {
          y = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (rr * 0.9);
          let libre = true;
          for (let j = debut; j < placed.length; j++) {
            const p = placed[j];
            if ((p.x - x) ** 2 + (p.y - mid - y) ** 2 < D) { libre = false; break; }
          }
          if (libre) break;
        }
        if (Math.abs(y) > demi) { ok = false; break; }
        placed.push({ s, v: s[iv] as number, x, y: mid + y });
      }
      best = placed;
      if (ok) break;
    }
    const total = vals.reduce((a, b) => a + b, 0);
    let cum = 0, moitie = 0;
    for (let i = vals.length - 1; i >= 0 && cum < total / 2; i--) { cum += vals[i]; moitie++; }
    return { pts: best, d0, d1, r: Math.max(1.6, rr), total, moitie };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sites, iv, largeur, H]);

  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = largeur * dpr;
    cv.height = H * dpr;
    const g = cv.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, largeur, H);
    g.font = "11px ui-monospace, monospace";
    g.textAlign = "center";
    for (let d = d0; d <= d1; d++) {
      const x = mg.l + ((d - d0) / Math.max(1, d1 - d0)) * (largeur - mg.l - mg.r);
      g.strokeStyle = GRILLE;
      g.beginPath();
      g.moveTo(x, mg.t);
      g.lineTo(x, H - mg.b + 6);
      g.stroke();
      g.fillStyle = ENCRE2;
      g.textAlign = d === d0 ? "left" : d === d1 ? "right" : "center";
      g.fillText(masse(10 ** d), x, H - mg.b + 22);
    }
    for (const pass of [0, 1])
      for (const p of pts) {
        const on = seul == null || p.s[2] === seul;
        if ((pass === 1) !== on) continue;
        g.beginPath();
        g.arc(p.x, p.y, r, 0, 6.2832);
        g.fillStyle = on ? CAT[p.s[2]] : "rgba(255,255,255,.1)";
        g.fill();
        if (on && r > 2.4) {
          g.lineWidth = 1;
          g.strokeStyle = FOND;
          g.stroke();
        }
      }
    // les trois plus gros sites sont nommés
    g.textAlign = "right";
    g.font = "12px system-ui, sans-serif";
    const vus = pts.filter((p) => seul == null || p.s[2] === seul).slice(-3).reverse();
    vus.forEach((p, i) => {
      const ty = mg.t + 4 + i * 16;
      g.fillStyle = "rgba(255,255,255,.9)";
      g.fillText(`${p.s[0]} · ${masse(p.v)}`, largeur - mg.r - 2, ty);
      if (i === 0) {
        g.strokeStyle = "rgba(255,255,255,.35)";
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(p.x, p.y - r - 2);
        g.lineTo(p.x, ty + 5 + (vus.length - 1) * 16);
        g.stroke();
      }
    });
    if (hover) {
      g.beginPath();
      g.arc(hover.x, hover.y, r + 3, 0, 6.2832);
      g.strokeStyle = "#fff";
      g.lineWidth = 2;
      g.stroke();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pts, seul, hover, largeur, H, r, d0, d1]);

  const viser = (e: React.PointerEvent) => {
    const b = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - b.left, y = e.clientY - b.top;
    let best: Pt | null = null, bd = 16 ** 2;
    for (const p of pts) {
      if (seul != null && p.s[2] !== seul) continue;
      const d = (p.x - x) ** 2 + (p.y - y) ** 2;
      if (d < bd) { bd = d; best = p; }
    }
    setHover(best);
  };
  const parSecteur = secteurs.map((_, i) => pts.filter((p) => p.s[2] === i).reduce((a, p) => a + p.v, 0));
  const top = [...pts].reverse().slice(0, 30);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Puces label="Polluant" options={keys.map((k) => ({ key: k, label: labels[k].court }))} value={key} onChange={(k) => { setKey(k); setHover(null); }} />
        <p className="text-sm text-white/70">
          <b className="pp-num text-white">{nf(pts.length)}</b> sites déclarants · <b className="pp-num text-white">{masse(total)}</b> en {annee} · la moitié vient de <b className="pp-num text-white">{nf(moitie)}</b> site{moitie > 1 ? "s" : ""}
        </p>
      </div>
      <Cadre>
        <div ref={ref} className="relative">
          <canvas
            ref={canvas}
            style={{ width: largeur, height: H, cursor: hover ? "pointer" : "default", touchAction: "pan-y" }}
            role="img"
            aria-label={`${labels[key].label} : ${pts.length} sites industriels rangés selon la quantité déclarée, de ${masse(10 ** d0)} à ${masse(10 ** d1)}`}
            onPointerMove={viser}
            onPointerDown={viser}
            onPointerLeave={() => setHover(null)}
            onClick={() => hover && window.open(`/?vue=industrie&p=${key}&lat=${hover.s[5]}&lon=${hover.s[4]}`, "_self")}
          />
          {hover && (
            <Bulle x={hover.x} y={hover.y} largeur={largeur}>
              <div className="font-semibold text-white">{hover.s[0]}</div>
              <div>{hover.s[1]}</div>
              <div>
                <b className="pp-num text-white">{masse(hover.v)}</b> de {labels[key].court} · {nf((100 * hover.v) / total, hover.v / total > 0.01 ? 1 : 2)} % du total
              </div>
              <div className="flex items-center gap-1.5">
                <span aria-hidden className="inline-block h-2 w-2 rounded-sm" style={{ background: CAT[hover.s[2]] }} />
                {secteurs[hover.s[2]]}
              </div>
              <div className="text-white/45">{hover.s[3]}</div>
            </Bulle>
          )}
        </div>
      </Cadre>
      <div className="mt-4">
        <Legende
          items={secteurs
            .map((s, i) => ({ couleur: CAT[i], label: `${s} · ${masse(parSecteur[i])}`, estompe: seul != null && seul !== i, onClick: () => setSeul(seul === i ? null : i), v: parSecteur[i] }))
            .filter((x) => x.v > 0)}
        />
      </div>
      <p className="mt-3 max-w-3xl text-xs leading-relaxed text-white/50">
        Un point par site ayant déclaré ce polluant au registre des émissions polluantes en {annee}. L&apos;axe est logarithmique : chaque graduation vaut dix fois la précédente, sans quoi les petits sites seraient tous écrasés à gauche. Seuls les sites au-dessus du seuil de déclaration figurent au registre. Touchez un point pour le site, un secteur pour l&apos;isoler.
      </p>
      <Tableau titre={`Les 30 premiers sites pour ${labels[key].label}`} colonnes={["Site", "Commune", "Secteur", "Quantité déclarée"]} lignes={top.map((p) => [p.s[0], p.s[1], secteurs[p.s[2]], masse(p.v)])} />
    </div>
  );
}
