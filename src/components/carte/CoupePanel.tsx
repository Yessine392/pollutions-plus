"use client";

import { useId, useState } from "react";
import type { Profil } from "@/lib/coupe";

// Profil en coupe, sous la carte : la courbe des valeurs le long de la ligne tracée, posée comme le
// relief d'un terrain (aire en dégradé, crête lumineuse), le seuil en pointillés, A et B aux deux bouts.
// Le survol déplace un point sur la ligne de la carte (onSurvol) et lit la valeur exacte.

const W = 1000;
const H = 150;
const PAD = { l: 8, r: 8, t: 16, b: 22 };

export default function CoupePanel({
  profil,
  onFermer,
  onRetracer,
  onSurvol,
  bas = false,
}: {
  profil: Profil;
  onFermer: () => void;
  onRetracer: () => void;
  onSurvol: (t: number | null) => void;
  /** une frise occupe déjà le bas de l'écran : le profil se pose au-dessus */
  bas?: boolean;
}) {
  const gid = useId().replace(/:/g, "");
  const [survol, setSurvol] = useState<number | null>(null);
  const vals = [...(profil.courbe ?? []).filter((v): v is number => v != null), ...(profil.points ?? []).map((p) => p.v)];
  const max = Math.max(1e-9, ...vals, (profil.seuil?.v ?? 0) * 1.15);
  const x = (t: number) => PAD.l + t * (W - PAD.l - PAD.r);
  const y = (v: number) => H - PAD.b - (Math.min(v, max) / max) * (H - PAD.t - PAD.b);
  const base = H - PAD.b;

  // courbe continue : segments sans trou (null = hors données)
  const segs: string[] = [];
  const aires: string[] = [];
  if (profil.courbe) {
    const n = profil.courbe.length;
    let cur: [number, number][] = [];
    const flush = () => {
      if (cur.length > 1) {
        const l = cur.map(([px, py]) => `${px.toFixed(1)},${py.toFixed(1)}`).join(" L");
        segs.push(`M${l}`);
        aires.push(`M${cur[0][0].toFixed(1)},${base} L${l} L${cur[cur.length - 1][0].toFixed(1)},${base} Z`);
      }
      cur = [];
    };
    profil.courbe.forEach((v, i) => {
      if (v == null) flush();
      else cur.push([x(i / (n - 1)), y(v)]);
    });
    flush();
  }

  // valeur lue au survol
  let lu: { t: number; v: number | null; nom?: string } | null = null;
  if (survol != null) {
    if (profil.courbe) {
      const n = profil.courbe.length;
      const i = Math.round(survol * (n - 1));
      lu = { t: i / (n - 1), v: profil.courbe[i] ?? null };
    } else if (profil.points?.length) {
      const p = profil.points.reduce((a, b) => (Math.abs(b.t - survol) < Math.abs(a.t - survol) ? b : a));
      lu = { t: p.t, v: p.v, nom: p.nom };
    }
  }
  // le point le plus haut, nommé (comme les annotations de la carte)
  const pic = profil.points?.length ? profil.points.reduce((a, b) => (b.v > a.v ? b : a)) : null;
  const picCourbe =
    profil.courbe && profil.courbe.some((v) => v != null)
      ? profil.courbe.reduce<{ i: number; v: number }>((m, v, i) => (v != null && v > m.v ? { i, v } : m), { i: 0, v: -Infinity })
      : null;

  const survoler = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const t = Math.max(0, Math.min(1, ((e.clientX - r.left) / r.width * W - PAD.l) / (W - PAD.l - PAD.r)));
    setSurvol(t);
    onSurvol(t);
  };

  return (
    <section
      aria-label="Profil en coupe"
      className={`pp-coupe pp-rise pointer-events-auto w-full max-w-3xl rounded-[22px] px-4 pb-3 pt-3 sm:px-5 ${bas ? "" : ""}`}
    >
      <header className="mb-1 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="pp-eyebrow">Profil en coupe · {Math.round(profil.km).toLocaleString("fr-FR")} km</p>
          <h2 className="pp-display truncate text-[19px] leading-tight text-white">{profil.titre}</h2>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button type="button" onClick={onRetracer} className="pp-cartouche-btn">
            Retracer
          </button>
          <button type="button" onClick={onFermer} aria-label="Fermer le profil" className="rounded-full p-2 text-white/60 hover:bg-white/10 hover:text-white">
            <span aria-hidden="true">✕</span>
          </button>
        </div>
      </header>
      <div className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          className="h-[132px] w-full touch-none"
          onPointerMove={survoler}
          onPointerDown={survoler}
          onPointerLeave={() => {
            setSurvol(null);
            onSurvol(null);
          }}
          role="img"
          aria-label={`Profil de ${profil.titre} sur ${Math.round(profil.km)} km`}
        >
          <defs>
            <linearGradient id={`ca${gid}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="rgb(var(--accent))" stopOpacity="0.55" />
              <stop offset="1" stopColor="rgb(var(--accent))" stopOpacity="0.02" />
            </linearGradient>
          </defs>
          {/* sol */}
          <line x1={PAD.l} x2={W - PAD.r} y1={base} y2={base} stroke="color-mix(in srgb, var(--color-white) 25%, transparent)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          {aires.map((d, i) => (
            <path key={`a${i}`} d={d} fill={`url(#ca${gid})`} />
          ))}
          {segs.map((d, i) => (
            <path key={`s${i}`} d={d} fill="none" stroke="rgb(var(--accent))" strokeWidth="1.8" vectorEffect="non-scaling-stroke" className="pp-coupe-crete" />
          ))}
          {profil.points?.map((p, i) =>
            profil.forme === "aiguilles" ? (
              <line key={i} x1={x(p.t)} x2={x(p.t)} y1={base} y2={y(p.v)} stroke="rgb(var(--accent))" strokeWidth="2" strokeOpacity={0.4 + 0.6 * (1 - p.d / (profil.couloirKm ?? 8))} vectorEffect="non-scaling-stroke" className="pp-coupe-crete" />
            ) : (
              <circle key={i} cx={x(p.t)} cy={y(p.v)} r="3" fill={profil.seuil && p.v > profil.seuil.v ? "#ff5a6e" : "rgba(226,232,245,0.8)"} fillOpacity={0.5 + 0.5 * (1 - p.d / (profil.couloirKm ?? 8))} />
            ),
          )}
          {profil.seuil && (
            <line x1={PAD.l} x2={W - PAD.r} y1={y(profil.seuil.v)} y2={y(profil.seuil.v)} stroke="color-mix(in srgb, var(--color-white) 55%, transparent)" strokeDasharray="4 4" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          )}
          {lu && <line x1={x(lu.t)} x2={x(lu.t)} y1={PAD.t - 6} y2={base} stroke="color-mix(in srgb, var(--color-white) 80%, transparent)" strokeWidth="1" vectorEffect="non-scaling-stroke" />}
        </svg>
        {/* textes en HTML (le SVG est étiré) */}
        {profil.seuil && (
          <span className="pp-mono pointer-events-none absolute right-1 text-[10px] text-white/60" style={{ top: `${(y(profil.seuil.v) / H) * 100}%`, transform: "translateY(-115%)" }}>
            {profil.seuil.label}
          </span>
        )}
        {!lu && (pic || picCourbe) && (
          <span
            className="pp-annot-txt pointer-events-none absolute !bg-none text-[11px]"
            style={{
              left: `${(x(pic ? pic.t : picCourbe!.i / ((profil.courbe?.length ?? 2) - 1)) / W) * 100}%`,
              top: `${(y(pic ? pic.v : picCourbe!.v) / H) * 100}%`,
              transform: "translate(0, -100%)",
            }}
          >
            {pic && <span className="pp-annot-nom !text-[9.5px]">{pic.nom}</span>}
            <span className="pp-annot-val !text-[16px]">{profil.format(pic ? pic.v : picCourbe!.v)}</span>
          </span>
        )}
        {lu && (
          <span
            className="pp-mono pointer-events-none absolute top-0 whitespace-nowrap rounded-full bg-black/60 px-2 py-0.5 text-[10.5px] text-white"
            style={{ left: `${(x(lu.t) / W) * 100}%`, transform: `translateX(${lu.t > 0.75 ? "-100%" : lu.t < 0.25 ? "0" : "-50%"})` }}
          >
            {lu.v == null ? "pas de donnée" : profil.format(lu.v)}
            {lu.nom ? ` · ${lu.nom}` : ""} · {Math.round(lu.t * profil.km)} km
          </span>
        )}
        <div className="pp-mono flex justify-between text-[10px] uppercase tracking-[0.14em] text-white/50">
          <span>
            <b className="text-white">A</b> · 0 km
          </span>
          <span>{profil.points ? `${profil.points.length} mesure${profil.points.length > 1 ? "s" : ""} à moins de ${profil.couloirKm ?? 8} km de la ligne` : "champ continu le long de la ligne"}</span>
          <span>
            {Math.round(profil.km)} km · <b className="text-white">B</b>
          </span>
        </div>
      </div>
    </section>
  );
}
