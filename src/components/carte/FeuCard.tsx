"use client";
// Fiche d'un feu cliqué sur la carte : ce qui a brûlé, et l'air autour ce jour-là, calculé puis mesuré.
import { type Feu, fumeeEn, hectares, jourLong } from "@/lib/feux";
import { FOOT_HA } from "@/lib/territoire";
import type { FeuxCarte } from "./useFeux";
import Volet, { Titre } from "./Volet";

const km = (a: { lon: number; lat: number }, lon: number, lat: number) => Math.hypot((lon - a.lon) * 111.32 * Math.cos((a.lat * Math.PI) / 180), (lat - a.lat) * 110.57);

export default function FeuCard({ feu, carte, onClose }: { feu: Feu; carte: FeuxCarte | null; onClose: () => void }) {
  const sols: [string, number, string][] = [
    ["Bois et broussailles", feu.bois, "#2a2220"],
    ["Landes et pâtures naturelles", feu.landes, "#dcb987"],
    ["Terres agricoles", feu.agri, "#a9b26b"],
  ];
  const calcul = carte?.fumee ? fumeeEn(carte.data.grille, carte.fumee, feu.lon, feu.lat) : null;
  const proches = (carte?.data.stations ?? [])
    .filter((s) => carte!.pm10[s[0]] != null)
    .map((s) => ({ nom: s[1], d: km(feu, s[2], s[3]), v: carte!.pm10[s[0]] }))
    .sort((a, b) => a.d - b.d)
    .slice(0, 3);
  return (
    <Volet surtitre={`Feu du ${jourLong(feu.date)}`} titre={feu.commune} entete={<p className="mt-1 text-xs text-white/60">{feu.dep}</p>} onClose={onClose}>
      <section>
        <Titre n="01" sur="Surface vue par satellite">
          {hectares(feu.ha)} brûlés
        </Titre>
        <p className="text-sm text-white/75">Soit environ {(Math.round(feu.ha / FOOT_HA / 10) * 10).toLocaleString("fr-FR")} terrains de football.</p>
        <ul className="mt-3 space-y-2 text-sm">
          {sols
            .filter((s) => s[1] > 0)
            .map(([nom, part, c]) => (
              <li key={nom}>
                <div className="flex justify-between gap-2">
                  <span className="text-white/90">{nom}</span>
                  <span className="pp-num text-white/80">{part} %</span>
                </div>
                <div className="mt-1 h-1.5 rounded-full bg-white/10" aria-hidden="true">
                  <div className="h-full rounded-full ring-1 ring-white/25" style={{ width: `${part}%`, background: c }} />
                </div>
              </li>
            ))}
        </ul>
      </section>
      {carte && (
        <section>
          <Titre n="02" sur={`L'air le ${jourLong(carte.data.jours[carte.jour][0])}`}>
            Calculé et mesuré
          </Titre>
          <p className="text-sm text-white/80">
            {calcul == null ? "Pas de fumée calculée ce jour-là." : `Fumée calculée sur place : ${calcul < 1 ? "moins de 1" : Math.round(calcul).toLocaleString("fr-FR")} µg/m³.`}
          </p>
          {proches.length > 0 && (
            <>
              <p className="mt-3 text-xs text-white/60">Particules PM10 mesurées aux stations les plus proches :</p>
              <ul className="mt-1 space-y-1 text-sm">
                {proches.map((s) => (
                  <li key={s.nom} className="flex justify-between gap-2">
                    <span className="truncate text-white/90">
                      {s.nom} <span className="text-white/45">à {Math.round(s.d)} km</span>
                    </span>
                    <span className="pp-num shrink-0 text-white/80">{s.v} µg/m³</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
      <p className="text-[11px] leading-relaxed text-white/50">
        Surface et sols : EFFIS, Copernicus (CC BY 4.0). Le bilan des préfectures, fait au sol, peut différer. La date est celle du départ vu par satellite. Fumée : CAMS, Copernicus. Mesures : LCSQA et AASQA.
      </p>
    </Volet>
  );
}
