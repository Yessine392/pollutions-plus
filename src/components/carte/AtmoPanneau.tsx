"use client";
// Panneau de l'indice ATMO : le jour affiché, comment lire une pile, et ce que compte la France ce jour-là.
import { ATMO_CLASSES } from "@/lib/atmo";
import { ATMO_NOM, type AtmoJourCarte, aujourdhuiParis, jourAtmo, polluantsDuJour, teintesAtmo } from "@/lib/atmoCarte";

const nb = (n: number) => n.toLocaleString("fr-FR");

/** Une pile dessinée comme sur la carte : plaque hexagonale, jetons, chapeau. */
function Pile({ plaque, jetons, chapeau, texte }: { plaque: string; jetons: [string, number][]; chapeau?: string; texte: string }) {
  const pieces: [string, number, number][] = [];
  let y = 52;
  for (const [c, h] of [...jetons, ...(chapeau ? [[chapeau, 0.35] as [string, number]] : [])]) {
    pieces.push([c, y - h * 11, y]);
    y -= h * 11;
  }
  return (
    <div className="flex flex-1 flex-col items-center gap-1 text-center">
      <svg viewBox="0 0 40 70" className="h-[70px] w-10" aria-hidden="true">
        <path d="M20 41 36 47v11l-16 6-16-6V47z" transform="translate(0 3)" fill={plaque} style={{ filter: "brightness(.6)" }} />
        <path d="M20 41 36 47v11l-16 6-16-6V47z" fill={plaque} />
        {pieces.map(([c, haut, bas], i) => (
          <g key={i} fill={c}>
            <path d={`M11 ${haut}V${bas}a9 4.5 0 0 0 18 0V${haut}z`} style={{ filter: "brightness(.78)" }} />
            <ellipse cx="20" cy={haut} rx="9" ry="4.5" />
          </g>
        ))}
      </svg>
      <span className="text-[11px] leading-tight text-white/65">{texte}</span>
    </div>
  );
}

export default function AtmoPanneau({
  etat,
  jours,
  jour,
  total,
  onJour,
}: {
  etat: "ok" | "attente" | "absent" | "sans";
  jours: AtmoJourCarte[];
  jour: AtmoJourCarte | null;
  total: number;
  onJour: (date: string) => void;
}) {
  if (etat !== "ok" || !jour)
    return (
      <p className="pp-card pp-fade p-4 text-xs leading-relaxed text-white/65" role="status">
        {etat === "attente"
          ? "Chargement de l'indice officiel…"
          : etat === "sans"
            ? "Cet appareil ne sait pas dessiner cette carte. L'indice officiel de chaque commune reste dans sa fiche : cherchez une adresse."
            : "L'indice officiel du jour n'est pas encore disponible pour toute la France. Celui d'une commune se lit dans sa fiche : cherchez une adresse."}
      </p>
    );
  const t = teintesAtmo();
  const auj = aujourdhuiParis();
  const pol = polluantsDuJour(jour);
  const max = pol[0]?.[1] ?? 1;
  const [bon, moyen, degrade] = ATMO_CLASSES.map((c) => c.color);
  return (
    <div className="space-y-3 pp-card pp-fade p-4" data-testid="atmo-panneau">
      {jours.length > 1 && (
        <div className="flex gap-1.5" role="group" aria-label="Jour affiché">
          {jours.map((j) => (
            <button
              key={j.date}
              onClick={() => onJour(j.date)}
              aria-pressed={j.date === jour.date}
              className={`flex-1 rounded-full px-2 py-1.5 text-xs ring-1 transition ${j.date === jour.date ? "bg-white/15 text-white ring-white/30" : "bg-white/5 text-white/65 ring-white/10"}`}
            >
              {j.date === auj ? "Aujourd'hui" : jourAtmo(j.date).replace(/ \D+$/, "")}
            </button>
          ))}
        </div>
      )}
      {jour.date < auj && (
        <p className="text-xs leading-relaxed text-white/80" role="status">
          L&apos;indice d&apos;aujourd&apos;hui n&apos;est pas encore publié par toutes les régions : voici celui du{" "}
          {jourAtmo(jour.date).toLowerCase()}.
        </p>
      )}
      <p className="text-xs leading-relaxed text-white/70">
        L&apos;indice officiel retient le pire de cinq polluants, et cache les autres. Ici, un jeton s&apos;empile pour chacun de ceux qui ne
        sont plus « bons » : plus la pile est haute, plus l&apos;air est chargé.
      </p>
      <div className="flex gap-1">
        <Pile plaque={bon} jetons={[]} texte="Tout est bon" />
        <Pile plaque={moyen} jetons={[[t.o3, 1]]} texte="Un polluant moyen" />
        <Pile plaque={moyen} jetons={[[t.o3, 1], [t.pm25, 1], [t.no2, 1]]} texte="Trois polluants" />
        <Pile plaque={degrade} jetons={[[t.o3, 2]]} chapeau={degrade} texte="Dégradé : chapeau" />
      </div>
      <div>
        <p className="mb-1.5 pp-eyebrow">Communes où le polluant n&apos;est plus « bon »</p>
        <ul className="space-y-1.5">
          {pol.map(([p, n]) => (
            <li key={p} className="text-xs text-white/75">
              <span className="flex justify-between">
                <span className="first-letter:uppercase">{ATMO_NOM[p]}</span>
                <span className="pp-num">{nb(n)}</span>
              </span>
              <span className="mt-0.5 block h-1.5 rounded-full" style={{ width: `${Math.max(1.5, (100 * n) / max)}%`, background: t[p] }} />
            </li>
          ))}
        </ul>
      </div>
      <div>
        <p className="mb-1.5 pp-eyebrow">Indice des communes</p>
        <ul className="space-y-1">
          {ATMO_CLASSES.map((c, i) =>
            jour.classes[i] ? (
              <li key={c.code} className="flex items-center gap-2 text-xs text-white/75">
                <span className="h-2.5 w-2.5 rounded-full ring-1 ring-white/20" style={{ background: c.color }} />
                <span className="flex-1">{c.label}</span>
                <span className="pp-num">{nb(jour.classes[i])}</span>
              </li>
            ) : null,
          )}
        </ul>
      </div>
      <p className="text-[11px] leading-relaxed text-white/55">
        Un ozone « moyen » est courant : c&apos;est souvent son niveau de fond. Chaque région a son propre modèle, d&apos;où parfois des ruptures
        nettes aux limites. Un hexagone montre sa commune médiane ; l&apos;indice exact d&apos;une commune est dans sa fiche. {nb(jour.communes)}{" "}
        communes sur {nb(total)}. Source : Atmo France et associations agréées (AASQA), ODbL.
      </p>
    </div>
  );
}
