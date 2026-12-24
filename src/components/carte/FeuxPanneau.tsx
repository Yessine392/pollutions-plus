"use client";
// Panneau des feux : comment lire la carte, ce qui est calculé et ce qui est mesuré, les plus grands feux.
import { type Feu, PALIERS_PM10, hectares, jourCourt, jourLong } from "@/lib/feux";
import type { Feux } from "./useFeux";

const nb = (n: number, d = 0) => n.toLocaleString("fr-FR", { maximumFractionDigits: d });

/** Une allumette dessinée comme sur la carte. */
function Allumette({ h, noir, rouge, texte }: { h: number; noir: number; rouge?: boolean; texte: string }) {
  const l = Math.max(2.4, h * 0.09);
  const bas = 66;
  return (
    <div className="flex flex-1 flex-col items-center gap-1 text-center">
      <svg viewBox="0 0 30 70" className="h-[70px] w-[30px]" aria-hidden="true">
        <rect x={15 - l / 2} y={bas - h} width={l} height={h} fill="#dcb987" />
        <rect x={15 - l / 2} y={bas - h} width={l} height={h * noir} fill="#1d1816" />
        <ellipse cx="15" cy={bas - h} rx={l * 0.95} ry={l * 1.45} fill={rouge ? "#e8481c" : "#1d1816"} />
        <rect x={15 - l / 2} y={bas - h} width={l} height={h * noir} fill="none" stroke="rgba(255,255,255,.28)" strokeWidth=".5" />
      </svg>
      <span className="text-[11px] leading-tight text-white/65">{texte}</span>
    </div>
  );
}

export default function FeuxPanneau({ feux, sans, plat, onPlat, onFeu }: { feux: Feux; sans: boolean; plat: boolean; onPlat: (v: boolean) => void; onFeu: (f: Feu) => void }) {
  const { data: d, date, jour } = feux;
  if (sans || !d || !date)
    return (
      <p className="pp-card pp-fade p-4 text-xs leading-relaxed text-white/65" role="status">
        {sans ? "Cet appareil ne sait pas dessiner cette carte." : feux.etat === "attente" ? "Chargement des feux…" : "Les données des feux ne sont pas disponibles pour le moment."}
      </p>
    );
  const [, fumee, stations, depassements] = d.jours[jour];
  const passes = d.feux.filter((f) => f.date <= date);
  return (
    <div className="space-y-3 pp-card pp-fade p-4" data-testid="feux-panneau">
      <div className="pp-seg flex gap-1 rounded-xl p-0.5 text-[11px]" role="group" aria-label="Représentation de la carte">
        {([false, true] as const).map((v) => (
          <button key={String(v)} onClick={() => onPlat(v)} data-active={plat === v} aria-pressed={plat === v} className="pp-seg-btn flex-1 rounded-lg px-1.5 py-1.5">
            {v ? "À plat" : "En volume"}
          </button>
        ))}
      </div>
      {!plat && (
        <div className="flex gap-1">
          <Allumette h={20} noir={0.95} texte="Petit feu" />
          <Allumette h={54} noir={0.95} texte="Grand feu, en forêt" />
          <Allumette h={54} noir={0.15} texte="Landes et pâtures" />
          <Allumette h={54} noir={0.95} rouge texte="Parti depuis moins d'une semaine" />
        </div>
      )}
      <p className="text-xs leading-relaxed text-white/70">
        {plat
          ? `Un disque par feu de plus de ${d.seuil_ha} hectares : sa surface suit celle qui a brûlé, son cercle est orange la première semaine. En zoomant, la tache noire est le vrai contour du feu.`
          : `Un feu de plus de ${d.seuil_ha} hectares, une allumette : sa surface suit celle qui a brûlé. En zoomant, elle laisse place à une allumette pour 100 hectares, dans le vrai contour du feu.`}
      </p>
      <div>
        <p className="mb-1 pp-eyebrow">La fumée, calculée</p>
        <p className="text-xs leading-relaxed text-white/70">
          {fumee == null
            ? "Pas de calcul disponible ce jour-là."
            : "Plus elle est opaque, plus il y a de particules des feux au ras du sol, selon le modèle européen Copernicus. Il peut se tromper d'un jour ou de lieu : cette donnée n'est pas validée."}
          {!plat && fumee != null && " L'épaisseur et les volutes sont dessinées."}
        </p>
      </div>
      <div>
        <p className="mb-1 pp-eyebrow">Les points, mesurés</p>
        <p className="text-xs leading-relaxed text-white/70">
          {stations
            ? `Particules PM10 de toutes origines dans ${nb(stations)} stations, en moyenne sur le jour. ${depassements ? `${nb(depassements)} ${depassements > 1 ? "dépassent" : "dépasse"}` : "Aucune ne dépasse"} ${d.limite} µg/m³, la limite européenne pour un jour.`
            : "Aucune mesure publiée ce jour-là."}
        </p>
        <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
          {PALIERS_PM10.map((p) => (
            <li key={p.mot} className="flex items-center gap-1.5 text-[11px] text-white/65">
              <span className="h-2.5 w-2.5 rounded-full ring-1 ring-black/50" style={{ background: p.couleur }} />
              {p.mot}
            </li>
          ))}
        </ul>
      </div>
      {passes.length > 0 && (
        <div>
          <p className="mb-1 pp-eyebrow">Les plus grands feux depuis le {jourCourt(d.jours[0][0])}</p>
          <ol className="space-y-0.5">
            {passes.slice(0, 5).map((f) => (
              <li key={f.id}>
                <button onClick={() => onFeu(f)} className="flex w-full items-baseline gap-2 pp-row rounded-lg px-2 py-1 text-left text-xs">
                  <span className="flex-1 truncate text-white/80">
                    {f.commune} <span className="text-white/45">{jourCourt(f.date)}</span>
                  </span>
                  <span className="pp-num text-white/90">{hectares(f.ha)}</span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}
      <p className="text-[11px] leading-relaxed text-white/55">
        Du {jourLong(d.jours[0][0])} au {jourLong(d.updated)}, en métropole. Sources : EFFIS et CAMS (Copernicus, CC BY 4.0), fumée lue via{" "}
        <a href="https://open-meteo.com/" target="_blank" rel="noreferrer" className="underline decoration-white/25 underline-offset-2">
          Open-Meteo
        </a>{" "}
        ; mesures LCSQA et AASQA (Licence Ouverte 2.0).
      </p>
    </div>
  );
}
