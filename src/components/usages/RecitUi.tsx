import Link from "next/link";
import type { ReactNode } from "react";
import { SiteNav } from "./SiteNav";
import { CartePill } from "./CartePill";
import { CARTE_DE } from "@/lib/parcours";

/** Petits éléments communs aux récits défilants. */
export function Eyebrow({ children, tone = "text-teal-300/80" }: { children: ReactNode; tone?: string }) {
  return <p className={`text-[11px] uppercase tracking-[0.2em] ${tone}`}>{children}</p>;
}
export function Titre({ children }: { children: ReactNode }) {
  return <h1 className="mt-2 pp-display text-[2.6rem] leading-[1.05] sm:text-5xl">{children}</h1>;
}
export function H({ children }: { children: ReactNode }) {
  return <h2 className="pp-display text-[1.9rem] leading-tight sm:text-[2.3rem]">{children}</h2>;
}
export function P({ children }: { children: ReactNode }) {
  return <p className="mt-3 leading-relaxed text-white/70">{children}</p>;
}
export function Big({ children, tone = "text-teal-300" }: { children: ReactNode; tone?: string }) {
  return <p className={`text-6xl font-semibold tabular-nums tracking-tight ${tone}`}>{children}</p>;
}
export function Defiler() {
  return <p className="mt-6 text-sm text-white/40">Faites défiler ↓</p>;
}

/** Encadré « Que signifie ce chiffre ? », renvoie vers la page d'explications santé. */
export function Sens({ ancre, children }: { ancre: string; children: ReactNode }) {
  return (
    <div className="mt-4 rounded-2xl bg-white/[0.04] p-4 text-sm ring-1 ring-white/10">
      <p className="font-medium text-white/90">Que signifie ce chiffre ?</p>
      <div className="mt-1 leading-relaxed text-white/65">{children}</div>
      <Link href={`/comprendre#${ancre}`} className="mt-2 inline-block text-white/80 underline decoration-white/30 underline-offset-4 hover:text-white">
        Les repères santé →
      </Link>
    </div>
  );
}

/** Une barre par année, la première et la dernière chiffrées. `repere` : ligne pointillée et son libellé. */
export function Barres({ annees, valeurs, couleur, texte, titre, repere }: { annees: number[]; valeurs: number[]; couleur: (annee: number) => string; texte: (v: number) => string; titre: string; repere?: { v: number; label: string } }) {
  const max = Math.max(...valeurs, repere?.v ?? 0);
  const [L, H, haut] = [300, 92, 14];
  const pas = L / valeurs.length;
  const y = (v: number) => haut + H * (1 - v / max);
  const fin = valeurs.length - 1;
  return (
    <figure className="mt-4">
      <figcaption className="text-xs text-white/50">{titre}</figcaption>
      <svg viewBox={`0 0 ${L} ${haut + H + 14}`} className="mt-2 w-full" role="img" aria-label={`${titre} : ${annees.map((a, i) => `${a}, ${texte(valeurs[i])}`).join(" ; ")}`}>
        {valeurs.map((v, i) => (
          <g key={annees[i]}>
            <rect x={i * pas + 2} y={y(v)} width={pas - 4} height={H * (v / max)} rx={2} fill={couleur(annees[i])} />
            <text x={(i + 0.5) * pas} y={haut + H + 11} fontSize={8.5} textAnchor="middle" fill="rgba(255,255,255,.45)">
              {String(annees[i]).slice(2)}
            </text>
          </g>
        ))}
        {[0, fin].map((i) => (
          <text key={i} x={i ? L - 2 : 2} y={y(Math.max(valeurs[i], valeurs[i ? fin - 1 : 0])) - 4} fontSize={10} fontWeight={600} textAnchor={i ? "end" : "start"} fill="#fff">
            {texte(valeurs[i])}
          </text>
        ))}
        {repere && (
          <line x1={0} x2={L} y1={y(repere.v)} y2={y(repere.v)} stroke="#fff" strokeWidth={1.2} strokeDasharray="4 3" />
        )}
      </svg>
      {repere && (
        <p className="mt-1 flex items-center gap-2 text-xs text-white/60">
          <span className="w-5 border-t border-dashed border-white" aria-hidden />
          {repere.label}
        </p>
      )}
    </figure>
  );
}

/** Légende de couleurs. */
export function Legende({ items }: { items: [string, string][] }) {
  return (
    <ul className="mt-4 space-y-1 text-xs text-white/60">
      {items.map(([c, l]) => (
        <li key={l} className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: c }} />
          {l}
        </li>
      ))}
    </ul>
  );
}

export function Sources({ children }: { children: ReactNode }) {
  return (
    <p className="mt-5 text-xs leading-relaxed text-white/40">
      {children}{" "}
      <Link href="/licences" className="underline decoration-white/20 underline-offset-2 hover:text-white">
        Licences
      </Link>
    </p>
  );
}

/** Enveloppe de page : navigation au-dessus du récit. */
export function RecitPage({ path, children }: { path: string; children: ReactNode }) {
  return (
    <main id="contenu" className="min-h-dvh bg-[var(--pp-bg)] text-white">
      <div className="absolute left-0 right-0 top-0 z-20 px-5 pt-6 sm:px-10">
        <SiteNav current={path} />
      </div>
      {children}
      <CartePill path={path} />
    </main>
  );
}

/** Lien vers les autres récits en fin de page. */
export function Suite({ sauf }: { sauf: string }) {
  return (
    <p className="mt-5 text-sm text-white/55">
      {CARTE_DE[sauf] && (
        <>
          <Link href={CARTE_DE[sauf].href} className="font-medium text-white hover:text-teal-200">
            Explorer sur la carte
          </Link>
          {" · "}
        </>
      )}
      <Link href="/recits" className="text-white/80 hover:text-white">
        Tous les récits
      </Link>
      {sauf !== "/comprendre" && (
        <>
          {" · "}
          <Link href="/comprendre" className="text-white/80 hover:text-white">
            Comprendre les chiffres
          </Link>
        </>
      )}
    </p>
  );
}
