"use client";

// Vue Industrie : sites du plastique (par activité), accidents qui citent un plastique, chiffres ADEME.
import { PLAST_CATS, PLAST_COLOR, PLAST_FEU, PLAST_ACC, PLAST_ADEME, PLAST_LABEL, PLAST_PUCE, resumePlastAccidents, type PlastCat, type PlastiqueData } from "@/lib/plastique";
import { encre } from "@/lib/theme";

type Props = {
  data: PlastiqueData | { absent: true } | null;
  show: boolean;
  showAccidents: boolean;
  cats: PlastCat[];
  onShow: () => void;
  onAccidents: () => void;
  onCat: (c: PlastCat) => void;
};

const fr = (n: number) => n.toLocaleString("fr-FR");

export default function PlastiqueToggles({ data, show, showAccidents, cats, onShow, onAccidents, onCat }: Props) {
  if (!data) return null;
  if ("absent" in data)
    return (
      <p className="rounded-2xl bg-white/5 px-3 py-2.5 text-xs text-white/60 ring-1 ring-white/10">
        Plastique : nouvelle couche, les données arrivent à la première collecte.
      </p>
    );
  const parCat = data.categories ?? {};
  const acc = data.accidents?.rows?.length ? data.accidents : null;
  const r = acc ? resumePlastAccidents(acc) : null;
  return (
    <div className="space-y-2" data-testid="plastique-toggles">
      <div className={`rounded-2xl px-3 py-2.5 text-xs ring-1 transition ${show ? "bg-pink-950/30 ring-pink-400/25" : "bg-white/5 ring-white/10"}`}>
        <button onClick={onShow} aria-pressed={show} className="pp-toggle flex w-full items-center gap-3 text-left">
          <span
            className="h-3 w-3 shrink-0 rounded-[3px] border border-pink-50/80"
            style={{ background: show ? PLAST_COLOR.production : "rgba(255,255,255,.2)", boxShadow: show ? `0 0 8px ${PLAST_COLOR.production}` : undefined }}
          />
          <span className="flex-1 text-white/75">
            <strong className="text-white">{fr(data.rows.length)}</strong> sites du plastique en activité : production, transformation,
            tri des déchets, stockage. <span className="text-white/45">Installations classées (Géorisques).</span>
          </span>
          <span className="text-white/40">{show ? "masquer" : "afficher"}</span>
        </button>
        {show && (
          <div className="mt-2 flex flex-wrap gap-1.5 pl-6">
            {PLAST_CATS.map((c) => {
              const on = cats.includes(c);
              return (
                <button
                  key={c}
                  onClick={() => onCat(c)}
                  aria-pressed={on}
                  title={PLAST_LABEL[c]}
                  className="pp-chip flex items-center gap-1.5 rounded-full px-2 py-1 text-[10.5px] ring-1 ring-white/10"
                  data-active={on}
                  style={{ opacity: on ? 1 : 0.5 }}
                >
                  <span className="h-2 w-2 rounded-full" style={{ background: PLAST_COLOR[c] }} />
                  {PLAST_PUCE[c]}
                  <span className="pp-num text-white/45">{fr(parCat[c] ?? 0)}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
      {acc && r && (
        <button
          onClick={onAccidents}
          aria-pressed={showAccidents}
          className={`pp-toggle flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-xs ring-1 transition ${
            showAccidents ? "bg-orange-950/30 ring-orange-400/25" : "bg-white/5 ring-white/10"
          }`}
        >
          <span
            className="h-3 w-3 shrink-0 rounded-full"
            style={{ background: showAccidents ? PLAST_FEU : "rgba(255,255,255,.2)", boxShadow: showAccidents ? `0 0 8px ${PLAST_FEU}` : undefined }}
          />
          <span className="flex-1 text-white/75">
            <strong className="text-white">{fr(r.n)}</strong> accidents avec du plastique depuis {r.premier}, dont{" "}
            <strong style={{ color: encre(PLAST_FEU) }}>{fr(r.feux)} incendies</strong> ({fr(r.recents)} depuis {r.depuis}).{" "}
            <span className="text-white/45">
              Base ARIA du BARPI. <span style={{ color: encre(PLAST_ACC) }}>●</span> autres accidents.
            </span>
          </span>
          <span className="text-white/40">{showAccidents ? "masquer" : "afficher"}</span>
        </button>
      )}
      {(show || showAccidents) && (
        <div className="grid gap-2 sm:grid-cols-2" data-testid="plastique-ademe">
          {PLAST_ADEME.map((a, i) => (
            <a
              key={a.valeur}
              href={a.url}
              target="_blank"
              rel="noopener"
              className={`pp-card block rounded-2xl ${i === 0 ? "sm:col-span-2" : ""} bg-white/[.04] px-3 py-2.5 text-[11px] leading-snug text-white/60 ring-1 ring-white/10 transition hover:ring-pink-300/30`}
            >
              <span className="pp-num block text-lg text-pink-200">{a.valeur}</span>
              {a.texte} <span className="text-white/40">{a.source}.</span>
            </a>
          ))}
        </div>
      )}
      {show && (
        <p className="text-[11px] leading-relaxed text-white/40">
          Une rubrique dit ce qu&apos;un site a le droit de faire, pas ce qu&apos;il rejette : la fuite de granulés et de microplastiques
          n&apos;est mesurée par aucun réseau national. Le tri des déchets (rubrique 2714) mêle papiers, plastiques et bois.
        </p>
      )}
    </div>
  );
}
