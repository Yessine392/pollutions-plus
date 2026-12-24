"use client";

// Vue Industrie : interrupteurs des sites Seveso et des accidents liés, avec leur légende.
import { encre } from "@/lib/theme";
import { GRANDS } from "@/lib/grandsAccidents";
import { ACC_RAMP, GRAVITE, SEVESO_BAS, SEVESO_HAUT, ficheAria, resumeAccidents, type Table } from "@/lib/seveso";

type Absent = { absent: true };
type Props = {
  seveso: (Table & { haut?: number; bas?: number }) | Absent | null;
  accidents: Table | Absent | null;
  showSeveso: boolean;
  showAccidents: boolean;
  /** Accidents en billes empilées (null : l'échelle choisie ne s'y prête pas) */
  billes: boolean | null;
  onBilles: () => void;
  onSeveso: () => void;
  onAccidents: () => void;
  /** Grand accident ouvert dans la liste (n° ARIA) */
  grand: number | null;
  onGrand: (aria: number | null) => void;
};

const fr = (n: number) => n.toLocaleString("fr-FR");

export default function SevesoToggles({ seveso, accidents, showSeveso, showAccidents, billes, onBilles, onSeveso, onAccidents, grand, onGrand }: Props) {
  if (!seveso && !accidents) return null;
  if ((seveso && "absent" in seveso) || (accidents && "absent" in accidents))
    return (
      <p className="rounded-2xl bg-white/5 px-3 py-2.5 text-xs text-white/60 ring-1 ring-white/10">
        Sites et accidents Seveso : nouvelle couche, les données arrivent à la première collecte.
      </p>
    );
  const sv = seveso as (Table & { haut?: number; bas?: number }) | null;
  const ac = accidents as Table | null;
  const r = ac ? resumeAccidents(ac) : null;
  return (
    <div className="space-y-2" data-testid="seveso-toggles">
      {sv && (
        <button
          onClick={onSeveso}
          aria-pressed={showSeveso}
          className={`pp-toggle flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-xs ring-1 transition ${
            showSeveso ? "bg-red-950/40 ring-red-400/30" : "bg-white/5 ring-white/10"
          }`}
        >
          <span className="relative flex h-3 w-3 shrink-0 items-center justify-center">
            <span
              className="h-3 w-3 rounded-full border border-orange-50/90"
              style={{ background: showSeveso ? SEVESO_HAUT : "rgba(255,255,255,.2)", boxShadow: showSeveso ? `0 0 8px ${SEVESO_HAUT}` : undefined }}
            />
          </span>
          <span className="flex-1 text-white/75">
            <strong className="text-white">{fr(sv.rows.length)}</strong> établissements Seveso :{" "}
            <span style={{ color: encre(SEVESO_HAUT) }}>{fr(sv.haut ?? 0)} seuil haut</span>,{" "}
            <span style={{ color: encre(SEVESO_BAS) }}>{fr(sv.bas ?? 0)} seuil bas</span>.{" "}
            <span className="text-white/45">Risque d&apos;accident majeur (Géorisques).</span>
          </span>
          <span className="text-white/40">{showSeveso ? "masquer" : "afficher"}</span>
        </button>
      )}
      {ac && r && (
        <button
          onClick={onAccidents}
          aria-pressed={showAccidents}
          className={`pp-toggle flex w-full flex-col gap-2 rounded-2xl px-3 py-2.5 text-left text-xs ring-1 transition ${
            showAccidents ? "bg-fuchsia-950/30 ring-fuchsia-400/25" : "bg-white/5 ring-white/10"
          }`}
        >
          <span className="flex w-full items-center gap-3">
            <span
              className="h-3 w-3 shrink-0 rounded-full"
              style={{ background: showAccidents ? ACC_RAMP[2] : "rgba(255,255,255,.2)", boxShadow: showAccidents ? `0 0 8px ${ACC_RAMP[2]}` : undefined }}
            />
            <span className="flex-1 text-white/75">
              <strong className="text-white">{fr(r.n - r.majeurs)}</strong> accidents liés à un site Seveso{r.majeurs ? "" : ` depuis ${r.premier}`}
              {r.majeurs > 0 && (
                <>
                  {" "}
                  et <strong className="text-white">{fr(r.majeurs)}</strong> {r.majeurs > 1 ? "accidents majeurs survenus" : "accident majeur survenu"} ailleurs, depuis {r.premier}
                </>
              )}
              , dont <strong className="text-white">{fr(r.graves)}</strong> aux conséquences graves.{" "}
              <span className="text-white/45">Base ARIA du BARPI.</span>
            </span>
            <span className="text-white/40">{showAccidents ? "masquer" : "afficher"}</span>
          </span>
          {showAccidents && (
            <span className="flex w-full items-center gap-2 pl-6 text-[10.5px] text-white/50">
              <span>gravité</span>
              <span className="flex flex-1 overflow-hidden rounded-full">
                {ACC_RAMP.map((c, i) => (
                  <span key={c} title={GRAVITE[i]} className="h-1.5 flex-1" style={{ background: c }} />
                ))}
              </span>
              <span>très grave</span>
            </span>
          )}
        </button>
      )}
      {ac && showAccidents && <Grands accidents={ac} grand={grand} onGrand={onGrand} />}
      {ac && billes !== null && (
        <button
          onClick={onBilles}
          aria-pressed={billes}
          data-testid="billes-toggle"
          className={`pp-toggle flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-xs ring-1 transition ${
            billes ? "bg-amber-500/10 ring-amber-300/30" : "bg-white/5 ring-white/10"
          }`}
        >
          <span aria-hidden="true" className="relative h-4 w-4 shrink-0" style={{ opacity: billes ? 1 : 0.55 }}>
            {[["0", "8px", "#F7CB2D"], ["8px", "8px", "#F0861F"], ["4px", "1px", "#D92B26"]].map(([left, top, c]) => (
              <span key={c} className="absolute h-2 w-2 rounded-full" style={{ left, top, background: `radial-gradient(circle at 35% 30%, #fff9, #fff0 45%), ${c}` }} />
            ))}
          </span>
          <span className="flex-1 text-white/75">
            Billes : un accident, une bille, empilées là où ils se répètent.{" "}
            <span className="text-white/45">Remplace les disques, à toutes les échelles.</span>
          </span>
          <span className="text-white/40">{billes ? "masquer" : "afficher"}</span>
        </button>
      )}
      {ac && showAccidents && (
        <p className="text-[11px] leading-relaxed text-white/40">
          ARIA situe les accidents à la commune : chacun est rattaché au site Seveso de même activité de sa commune (ou cité dans
          son résumé), puis disposé en fleur autour de lui. S&apos;y ajoutent les accidents industriels aux conséquences très graves
          survenus hors de ces sites, par exemple dans une usine depuis fermée. Les plus anciens sont plus pâles. Cliquer un accident ouvre sa fiche
          officielle. Données BARPI, réutilisation non commerciale.
        </p>
      )}
    </div>
  );
}

/** Le récit s'ouvre sous sa ligne, souvent hors du panneau : il vient à l'écran. */
const montrer = (e: HTMLElement | null) => e?.scrollIntoView({ block: "nearest" });

/** Les accidents les plus marquants : un clic y mène la carte et ouvre leur récit, sources à l'appui. */
function Grands({ accidents, grand, onGrand }: { accidents: Table; grand: number | null; onGrand: (aria: number | null) => void }) {
  const [iAria, iG, iFiche, iSite] = ["aria", "gravite", "fiche", "aiot"].map((c) => accidents.columns.indexOf(c));
  const lignes = new Map(accidents.rows.map((r) => [r[iAria], r]));
  const liste = GRANDS.filter((g) => lignes.has(g.aria));
  if (!liste.length) return null;
  return (
    <details className="group rounded-2xl bg-white/5 px-3 py-2.5 text-xs ring-1 ring-white/10" data-testid="grands-accidents">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-white/75 [&::-webkit-details-marker]:hidden">
        <span>
          <strong className="text-white">{liste.length} grands accidents</strong> racontés, de {liste[liste.length - 1].date.slice(0, 4)} à {liste[0].date.slice(0, 4)}
        </span>
        <span className="text-white/40 group-open:hidden">ouvrir</span>
        <span className="hidden text-white/40 group-open:inline">fermer</span>
      </summary>
      <ul className="mt-2 space-y-0.5">
        {liste.map((g) => {
          const l = lignes.get(g.aria)!;
          const ouvert = grand === g.aria;
          return (
            <li key={g.aria}>
              <button
                onClick={() => onGrand(ouvert ? null : g.aria)}
                aria-expanded={ouvert}
                className={`flex w-full items-baseline gap-2.5 rounded-xl px-2 py-1.5 text-left transition hover:bg-white/10 ${ouvert ? "bg-white/10" : ""}`}
              >
                <span className="w-8 shrink-0 tabular-nums text-white/50">{g.date.slice(0, 4)}</span>
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: ACC_RAMP[Math.min(4, Number(l[iG]) || 0)] }} />
                <span className="flex-1 text-white/85">{g.nom}</span>
              </button>
              {ouvert && (
                <div ref={montrer} className="space-y-1.5 px-2 pb-2.5 pt-1 leading-relaxed text-white/70" data-testid="grand-accident">
                  <p className="text-white/50">
                    {new Date(`${g.date}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}, {g.commune}
                  </p>
                  <p className="font-medium text-white">{g.bilan[0].toUpperCase() + g.bilan.slice(1)}</p>
                  <p>{g.recit}</p>
                  {g.suites && <p>{g.suites}</p>}
                  <p className="text-[11px] text-white/50">
                    Sources :{" "}
                    <a href={ficheAria(g.aria, l[iFiche])} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-white">
                      BARPI, fiche ARIA n° {g.aria}
                    </a>
                    {(g.sources ?? []).map((s) => (
                      <span key={s.url}>
                        {" ; "}
                        <a href={s.url} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-white">
                          {s.nom}
                        </a>
                      </span>
                    ))}
                    . {g.position ? `Position : ${g.position}.` : l[iSite] ? "" : "Placé dans la commune, faute d'adresse publiée."}
                  </p>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </details>
  );
}
