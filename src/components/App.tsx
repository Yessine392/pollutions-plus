"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useSwipe } from "@/lib/useSwipe";
import { type AirGrid, expandZeros, sampleGridSmooth, serieVille } from "@/lib/grid";
import { dureeGuide, expositionGuide, libelleDureeGuide } from "@/lib/guideOms";
import { trancheHoraire } from "@/lib/mesures";
import { VILLES } from "@/lib/villes";
import { type AirFinBrut, aGrilleFine, fondreAirFin } from "@/lib/airFin";
import { bornesForme, couleurForme, formeDe } from "@/lib/airFormes";
import { type Pollens, type PollensBrut, bilanPollens, dateSemaine, lirePollens, semainesLues, teintePollen } from "@/lib/pollens";
import { type ZoneAir, calerHeures, noteOutremer, periodeEnRetard, stationsIci, zoneAirDe } from "@/lib/outremer";
import {
  fmt,
  AIR,
  AIR_COLORS,
  airColor,
  type AirKey,
  INDUS,
  type IndusKey,
  RIVER,
  SAT_BANDS,
  type SatData,
  satAt,
  satColor,
  airKeys,
  airUnit,
  type Milieu,
  isMg,
  riverKeys,
  bassinStats,
  type RiverKey,
  EAU,
  WATER_STEPS,
  type WaterKey,
  type EauKey,
  eauKeys,
  waterLimitLabel,
  waterLa,
  waterDe,
  waterAu,
  fmtMass,
  applyPalette,
  hexRgb,
  type Palette,
  PALETTE_KEY,
  storedPalette,
  waterGradientCss,
} from "@/lib/pollutants";
import { encreStation, versStation } from "@/lib/rejets";
import Intro, { LogoMark } from "./Intro";
import PlaceCard from "./PlaceCard";
import { type CatAutour, RAYON_DEFAUT, autourDe, lireAutour, rayonDepuisParam } from "@/lib/autour";
import ReleveCard from "./ReleveCard";
import { type Releve, lectureCommune, releveDepuisParam, releveVersParam, trouver } from "@/lib/releves";
import { type Site, siteFromQuery, siteToQuery } from "@/lib/vueSite";
import MapMenu from "./MapMenu";
import { ecrireFond, themeDuFond, type FondState } from "@/lib/fonds";
import { choisirTheme, lireFondAccorde, lireTheme, poserTheme, suivreTheme, type Theme } from "@/lib/theme";
import { garderCadrage } from "@/lib/cadrage";
import ThemeToggle from "./theme/ThemeToggle";
import { CARTE_KEY, suites } from "@/lib/parcours";
import { compterCarte } from "@/lib/audience";
import TerritoirePanel from "./TerritoirePanel";
import { total } from "@/lib/navires";
import OutreMer from "./OutreMer";
import PanneauBoutons from "./carte/PanneauBoutons";
import { OBJETS, bilanPlages } from "@/lib/plages";
import { somme, totauxGes, ZOOM_EPCI } from "@/lib/ges";
import { bilanEvolution, cssEcart, milieuEvolution, periodes } from "@/lib/evolution";
import { METAUX, bilanMetal, deMetal, fmtTeneur } from "@/lib/metaux";
import { bivariate, isMetal, isEvolution, ALGUES_FACTEUR, ALGUES_MILIEUX, BAIGNADE_Q, bruitClasses, BRUIT_TUILES, isBruit, isBruitNuit, STEU_ETATS, steuEtat, ligneSteu, RADIO_RAMPE, ligneRadio, radioSol, NEW_FILES, isVolume, paliersAPlat, ROCCH_CLASSES, TERR, encresTerritoire, isAbsent, isLum, rocchRatio, type TerrLayers, type TerrFile, type TerrKey, partsNiveau } from "@/lib/territoire";
import { paliersMedic } from "@/lib/medicaments";
import type { EauData, FormeSites, IndusData, Mode, Parc, Place, RubansData, Scale, Station, TerrVals } from "./PollutionMap";
import type { ReseauCarte } from "@/lib/rivers";
import { TROIS, bilan, encreGouttes, pire, teinte, type Bilan, type RobinetData } from "@/lib/gouttes";
import LegendeGouttes from "./carte/LegendeGouttes";
import AmmoniacPanneau from "./carte/AmmoniacPanneau";
import AzotePanneau from "./carte/AzotePanneau";
import AtmoPanneau from "./carte/AtmoPanneau";
import { type Couche, coucheDepuisParam } from "@/lib/lyon";
import { type Ammoniac, carreaux, centreCarreau, css as teinteCss, parKm2, partBat, pct, sommets, teinteAmmoniac, PARTS } from "@/lib/ammoniac";
import { type Azote, cssRvb, dose, kg as kgHa, lichens, partAmmoniac, sommetsAzote, teinteClasse } from "@/lib/azote";
import MoulinsPanneau from "./carte/MoulinsPanneau";
import { FAMILLES_AIR, MOIS_LONGS, ng, pic, teintesMoulins, type PesticidesAir } from "@/lib/moulins";
import FeuCard from "./carte/FeuCard";
import FeuxPanneau from "./carte/FeuxPanneau";
import { useFeux } from "./carte/useFeux";
import { PALIERS_PM10, hectares, jourCourt, jourLong, moisCourt } from "@/lib/feux";
import { ATMO_NOM, ATMO_PILE, dominante, jourAtmo, joursAMontrer, maillesDuJour, nomClasse, polluantsDuJour, teintesAtmo, type AtmoCarte as AtmoCarteData } from "@/lib/atmoCarte";
import { ATMO_SOUS } from "@/lib/atmo";
import { dateAria, dateTerritoire, periodeAnalyses } from "@/lib/fraicheur";
import CoursPanel, { type CoursSel } from "./CoursPanel";
import { coursParNom } from "@/lib/cours";
import CalquesPanel from "./CalquesPanel";
import Frise from "./carte/Frise";
import VignettesIndustrie from "@/components/carte/VignettesIndustrie";
import { moitie } from "@/lib/moitie";
import { MINI_POINTS, type Masses } from "@/lib/nappesNommees";
import { ARTIF_BLOCS, BILLES, NAPPES_CREUX, NAPPES_EAU, NAPPES_SOL, PEST_PAPIER, PEST_SOMBRE, RADON_SOCLE, RIVIERE_SOMBRE, SAT_NIVEAUX, couleursSat, type NappeKey } from "@/lib/papier";
import Cartouche, { type CartoucheData } from "./carte/Cartouche";
import { type Annot, type Candidat, court, extremes } from "@/lib/annotations";
import { type LngLat, type Profil, dansLeCouloir, distKm, echantillons } from "@/lib/coupe";
import CoupePanel from "./carte/CoupePanel";
import { resumeAccidents } from "@/lib/seveso";
import SevesoToggles from "./SevesoToggles";
import DechetsToggle from "./DechetsToggle";
import UsinesToggles from "./UsinesToggles";
import { POIDS, VANNES, type Usines, resumePoids, sitesPoids, teintesVannes, usinesDepuisParam } from "@/lib/usines";
import FormeSitesToggle from "./FormeSitesToggle";
import { BRIQUES, ENCRES, FILS, LUEURS, ORDRE_BRIQUES, ROUILLES } from "@/lib/cinqTeintes";
import PlastiqueToggles from "./PlastiqueToggles";
import { couleursDechets } from "@/lib/dechets";
import { PLAST_CATS, PLAST_COLOR, type PlastCat, type PlastiqueData } from "@/lib/plastique";
import { type Calque, calqueMode, calquesActifs, calquesFromParam, calquesToParam, cleValide } from "@/lib/calques";
import { usePiege } from "@/lib/usePiege";

const PollutionMap = dynamic(() => import("./PollutionMap"), { ssr: false });
const SiteView = dynamic(() => import("./site/SiteView"), { ssr: false });
const LyonVue = dynamic(() => import("./carte/LyonVue"), { ssr: false });
const Animation = dynamic(() => import("./animation/Animation"), { ssr: false });

const PLAT_KEY = "pp-a-plat";

type Suggestion = { label: string; lat: number; lon: number; citycode: string; adresse: boolean };

function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

type Terr = {
  nom: string;
  grid?: [number, number];
  pts: [number, number][];
  eau: Record<WaterKey, [number, number, number]>;
  riv: Record<RiverKey, [number, number, number]>;
  ind: Record<IndusKey | "n", number>;
  sols: number;
  dc: number;
};
type MoisCell = [number, number, number | null]; // analyses, dépassements, moyenne
type MoisData = {
  months: string[];
  fr: { fr: Record<RiverKey, MoisCell[]> };
  dep: Record<string, Partial<Record<RiverKey, MoisCell[]>>>;
  bassin: Record<string, Partial<Record<RiverKey, MoisCell[]>>>;
};
const MOIS_FR = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const moisLabel = (m: string) => `${MOIS_FR[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}`;

type TerrData = { dep: Record<string, Terr>; reg: Record<string, Terr> };

// Dégradé commun aux aplats par territoire : mêmes teintes que le champ d'air
function ramp(t: number): string {
  const x = Math.max(0, Math.min(1, t)) * (AIR_COLORS.length - 1);
  const i = Math.min(AIR_COLORS.length - 2, Math.floor(x));
  const f = x - i;
  const c = [0, 1, 2].map((k) => Math.round(AIR_COLORS[i][k] + (AIR_COLORS[i + 1][k] - AIR_COLORS[i][k]) * f));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

// Dégradé de l'eau (robinet, rivières) : bleu nuit, bleu vif, ambre, rose, comme la maille et les rubans
function rampWater(t: number): string {
  const stops: [number, number[]][] = [
    [0, [44, 62, 84]],
    [0.31, hexRgb(WATER_STEPS[1].color)],
    [0.62, hexRgb(WATER_STEPS[2].color)],
    [1, hexRgb(WATER_STEPS[3].color)],
  ];
  const x = Math.max(0, Math.min(1, t));
  for (let i = 1; i < stops.length; i++) {
    if (x <= stops[i][0]) {
      const f = (x - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]);
      return `rgb(${[0, 1, 2].map((k) => Math.round(stops[i - 1][1][k] + (stops[i][1][k] - stops[i - 1][1][k]) * f)).join(",")})`;
    }
  }
  return `rgb(${hexRgb(WATER_STEPS[3].color).join(",")})`;
}

// Les 30 plus grandes villes : sert au classement en direct de la vue Air

export function Search({ onPick, id = "pp-search", autoFocus = false, invite = "Votre adresse, votre commune…", aide = false }: { onPick: (p: Place) => void; id?: string; autoFocus?: boolean; invite?: string; /** arrivée par « Autour de chez moi » : dit quoi faire */ aide?: boolean }) {
  const [locating, setLocating] = useState(false);
  const [echec, setEchec] = useState<string | null>(null);
  const locate = () => {
    setEchec(null);
    if (!navigator.geolocation) return setEchec("Cet appareil ne donne pas sa position. Tapez votre adresse.");
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        onPick({ label: "Autour de moi", lat: pos.coords.latitude, lon: pos.coords.longitude, appareil: { precision: Math.round(pos.coords.accuracy) } });
      },
      (e) => {
        setLocating(false);
        setEchec(e.code === e.PERMISSION_DENIED ? "Position refusée par le navigateur. Tapez votre adresse." : "Position introuvable. Tapez votre adresse.");
      },
      { enableHighAccuracy: false, timeout: 10000 },
    );
  };
  const [q, setQ] = useState("");
  const [items, setItems] = useState<Suggestion[]>([]);
  const [active, setActive] = useState(-1);
  const dq = useDebounced(q, 220);
  const open = items.length > 0 && q.trim().length >= 3;
  const pick = (s: Suggestion) => {
    onPick(s);
    setItems([]);
    setActive(-1);
    setQ(s.label);
  };

  useEffect(() => {
    if (dq.trim().length < 3) return;
    const ctrl = new AbortController();
    fetch(`https://data.geopf.fr/geocodage/search?q=${encodeURIComponent(dq)}&autocomplete=1&limit=6`, {
      signal: ctrl.signal,
    })
      .then((r) => r.json())
      .then((j) =>
        setItems(
          (j.features ?? []).map((f: { properties: Record<string, string>; geometry: { coordinates: number[] } }) => ({
            label: f.properties.label,
            citycode: f.properties.citycode,
            adresse: f.properties.type !== "municipality",
            lon: f.geometry.coordinates[0],
            lat: f.geometry.coordinates[1],
          })),
        ),
      )
      .catch(() => {});
    return () => ctrl.abort();
  }, [dq]);

  return (
    <div className="relative">
      <button
        onClick={locate}
        title="Autour de moi"
        aria-label="Me localiser"
        className="absolute right-1.5 top-1/2 z-10 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-xl text-white/60 transition hover:bg-white/10 hover:text-[rgb(var(--accent))]"
      >
        <svg viewBox="0 0 24 24" className={`h-4 w-4 ${locating ? "animate-pulse pp-accent-text" : ""}`} fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="3" />
          <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
          <circle cx="12" cy="12" r="7" />
        </svg>
      </button>
      <input
        id={id}
        type="search"
        autoFocus={autoFocus}
        enterKeyHint="search"
        autoComplete="off"
        role="combobox"
        aria-label="Chercher une adresse ou une commune"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-activedescendant={open && active >= 0 ? `${id}-sugg-${active}` : undefined}
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setEchec(null);
          setActive(-1);
        }}
        onKeyDown={(e) => {
          if (!open) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => (a + 1) % items.length);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => (a <= 0 ? items.length - 1 : a - 1));
          } else if (e.key === "Enter") {
            e.preventDefault();
            pick(items[Math.max(0, active)]);
          } else if (e.key === "Escape") {
            setItems([]);
            setActive(-1);
          }
        }}
        placeholder={invite}
        className="w-full appearance-none rounded-2xl border border-white/10 bg-white/5 py-3 pl-4 pr-12 text-base text-white placeholder-white/55 outline-none sm:text-sm [&::-webkit-search-cancel-button]:hidden transition focus:border-[rgb(var(--accent)/0.6)] focus:bg-white/10 focus:shadow-[0_0_0_4px_rgb(var(--accent)/0.12)]"
      />
      {open && (
        <ul id={`${id}-list`} role="listbox" aria-label="Suggestions" className="glass pp-fade absolute left-0 right-0 top-full z-20 mt-2 overflow-hidden rounded-2xl">
          {items.map((s, i) => (
            <li
              key={`${s.label}-${s.lat}`}
              id={`${id}-sugg-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(s)}
              className={`cursor-pointer px-4 py-3 text-left text-sm text-white/85 hover:bg-white/10 ${i === active ? "bg-white/10" : ""}`}
            >
              {s.label}
            </li>
          ))}
        </ul>
      )}
      {!open && (echec || (aide && !q)) && (
        <p role="status" className="glass pp-fade absolute! left-0 right-0 top-full z-20 mt-2 rounded-2xl px-4 py-3 text-sm leading-snug text-white/85">
          {echec ?? "Tapez votre adresse, ou touchez la cible pour partir de votre position. Elle n'est pas enregistrée."}
        </p>
      )}
    </div>
  );
}

/** Onglets au clavier : les flèches, Début et Fin passent d'un onglet à l'autre, Entrée le choisit. */
function flechesOnglets(e: React.KeyboardEvent<HTMLElement>) {
  const onglets = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')];
  const i = onglets.indexOf(document.activeElement as HTMLElement);
  const n = onglets.length;
  const j = e.key === "ArrowRight" ? (i + 1) % n : e.key === "ArrowLeft" ? (i - 1 + n) % n : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : -1;
  if (i < 0 || j < 0) return;
  e.preventDefault();
  onglets[j].focus();
}

function Pill({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      data-active={active}
      aria-pressed={active}
      className="pp-chip"
    >
      {children}
    </button>
  );
}

function formatHour(iso: string) {
  const d = new Date(iso);
  return d.toLocaleString("fr-FR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit" }).replace(":00", " h");
}

/** Panneau masqué : retenu le temps de l'onglet (changer de fond recharge la page) */
const MENU_KEY = "pp-menu-ferme";

/** Panneau du robinet quand nitrates, pesticides et PFAS sont montrés ensemble. */
function EauEnsemble({ b, onPick }: { b: Bilan | null; onPick: (p: Place) => void }) {
  if (!b) return <p className="text-xs text-white/50">Chargement de la carte nationale…</p>;
  const nb = (n: number) => n.toLocaleString("fr-FR");
  const encre = encreGouttes();
  const pastille = (k: EauKey, r: number) => <span className="pp-goutte h-3 w-3 shrink-0" style={{ ["--goutte" as string]: `rgb(${teinte(k, r, encre).join(",")})` }} />;
  return (
    <>
      <div className="pp-kpi">
        <p className="pp-accent-text">{nb(b.over)}</p>
        <p className="text-xs leading-relaxed text-white/70">
          communes où l&apos;eau du robinet a dépassé au moins une fois une limite en 12 mois, sur {nb(b.n)} communes analysées.
        </p>
      </div>
      <ul className="space-y-1.5">
        {b.par.map((p) => (
          <li key={p.k} className="flex items-center gap-2 text-xs text-white/65">
            {pastille(p.k, 2.5)}
            <span className="flex-1 text-white/80">{EAU[p.k].short}</span>
            <span className="pp-num">
              {nb(p.over)} <span className="text-white/50">sur {nb(p.n)} analysées</span>
            </span>
          </li>
        ))}
      </ul>
      <div>
        <p className="mb-1 pp-eyebrow">Les plus loin au-dessus</p>
        <ol className="space-y-0.5">
          {b.top.slice(0, 5).map((t) => (
            <li key={t.code}>
              <button onClick={() => onPick({ label: t.nom, lat: t.lat, lon: t.lon, citycode: t.code })} className="flex w-full items-center gap-2 pp-row rounded-lg px-2 py-1 text-left text-xs">
                {pastille(t.k, t.ratio)}
                <span className="flex-1 truncate text-white/80">{t.nom}</span>
                <span className="pp-num pp-accent-text">
                  ×{fmt(t.ratio, 1)}
                  <span className="text-white/50"> · {EAU[t.k].short}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      </div>
      <p className="text-xs leading-relaxed text-white/55">
        Le total des pesticides et les PFAS ne sont publiés que pour un tiers des communes environ : une goutte pâle peut vouloir dire que
        seuls les nitrates y ont été analysés. Touchez-la pour le savoir.
      </p>
    </>
  );
}

// Pictogrammes des vues (barre du bas sur téléphone)
const VUE_ICONE = {
  air: "M3 8h10a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h7a2.5 2.5 0 1 1-2.5 2.5",
  eau: "M12 3c3.5 4.2 6 7.6 6 10.5a6 6 0 0 1-12 0C6 10.6 8.5 7.2 12 3Z",
  rivieres: "M3 7c3 0 3-2 6-2s3 2 6 2 3-2 6-2M3 13c3 0 3-2 6-2s3 2 6 2 3-2 6-2M3 19c3 0 3-2 6-2s3 2 6 2 3-2 6-2",
  nappes: "M3 5h18M3 10c3 0 3 2 6 2s3-2 6-2 3 2 6 2M12 15v5M9 18l3 3 3-3",
  industrie: "M3 21V11l6 4V11l6 4V7l6-3v17H3Z",
  territoire: "M9 4 3 6.5v13.5L9 17.5l6 2.5 6-2.5V4l-6 2.5L9 4ZM9 4v13.5M15 6.5V20",
} as const;

/** Nappes : la carte est un bloc entier, qui cacherait une couche posée sur tout le pays */
const surBloc = (s: Scale | null) => s === "masses" || s === "puits" || s === "creux";

export default function App() {
  const [mode, setMode] = useState<Mode>("air");
  // Téléphone : la carte d'abord, les réglages tiennent dans un volet du bas replié. Sans effet sur ordinateur.
  const [panelOpen, setPanelOpen] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  const dockRef = useRef<HTMLDivElement>(null);
  // Panneau de gauche masqué, et plein écran (qui le masque aussi, puis le remet comme avant)
  const [menuFerme, setMenuFerme] = useState(false);
  const [pleinEcran, setPleinEcran] = useState(false);
  const avantPlein = useRef<boolean | null>(null); // état du panneau à l'entrée ; null hors plein écran
  const basculerMenu = () => {
    const ferme = !menuFerme;
    setMenuFerme(ferme);
    if (avantPlein.current !== null) return;
    try {
      if (ferme) sessionStorage.setItem(MENU_KEY, "1");
      else sessionStorage.removeItem(MENU_KEY);
    } catch {}
  };
  const quitterPlein = useCallback(() => {
    if (avantPlein.current === null) return;
    setMenuFerme(avantPlein.current);
    avantPlein.current = null;
    setPleinEcran(false);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }, []);
  const basculerPlein = () => {
    if (pleinEcran) return quitterPlein();
    avantPlein.current = menuFerme;
    setMenuFerme(true);
    setPleinEcran(true);
    // toute la page, pour que les volets et menus rendus dans <body> restent visibles ; sans l'API
    // (iPhone) ou si elle est refusée, la carte occupe déjà toute la fenêtre
    document.documentElement.requestFullscreen?.().catch(() => {});
  };
  useEffect(() => {
    // Échap et F11 sortent du plein écran sans passer par nos boutons
    const change = () => !document.fullscreenElement && quitterPlein();
    document.addEventListener("fullscreenchange", change);
    return () => document.removeEventListener("fullscreenchange", change);
  }, [quitterPlein]);
  const [indusKey, setIndusKey] = useState<IndusKey>("co2");
  const [indus, setIndus] = useState<IndusData | null>(null);
  const [rivKey, setRivKey] = useState<RiverKey>("no3");
  // Fichier complet des rivières (tous polluants) : seulement pour la fiche lieu.
  // La carte lit un fichier allégé par polluant (public/data/carte, scripts/build_carte.mjs).
  const [riv, setRiv] = useState<EauData | null>(null);
  const [byKey, setByKey] = useState<Record<string, EauData>>({});
  const [milieu, setMilieu] = useState<Milieu>("riv"); // la vue « rivieres » sert aussi aux nappes
  const [sols, setSols] = useState<EauData | null>(null);
  const [showSols, setShowSols] = useState(true);
  const [dc, setDc] = useState<EauData | null>(null);
  const [showDc, setShowDc] = useState(true);
  // Seveso : sites (Géorisques) et accidents liés (ARIA). { absent } tant que la première collecte n'a pas tourné
  const [seveso, setSeveso] = useState<(EauData & { haut?: number; bas?: number }) | { absent: true } | null>(null);
  const [showSeveso, setShowSeveso] = useState(true);
  const [accidents, setAccidents] = useState<EauData | { absent: true } | null>(null);
  const [showAccidents, setShowAccidents] = useState(true);
  const [billesSel, setBillesSel] = useState(false);
  const [dechetsSel, setDechetsSel] = useState(false);
  const [usinesSel, setUsinesSel] = useState<Usines | null>(null);
  const [formeSel, setFormeSel] = useState<FormeSites | null>(null);
  // Plastique : sites du plastique (Géorisques) et accidents qui citent un plastique (ARIA), masqués au départ
  const [plastique, setPlastique] = useState<PlastiqueData | { absent: true } | null>(null);
  const [showPlast, setShowPlast] = useState(false);
  const [showPlastAcc, setShowPlastAcc] = useState(false);
  const [plastCats, setPlastCats] = useState<PlastCat[]>(PLAST_CATS);
  const [showWind, setShowWind] = useState(true);
  const [showPlumes, setShowPlumes] = useState(true);
  const [showSpikes, setShowSpikes] = useState(false);
  // null : le rendu par défaut de la vue (gouttes pour le robinet, champ continu pour les nappes, rivières qui
  // s'écoulent pour les cours d'eau, points ailleurs)
  const [scaleSel, setScale] = useState<Scale | null>(null);
  const [terr, setTerr] = useState<TerrData | null>(null);
  const [rubans, setRubans] = useState<RubansData | null>(null);
  const [reseau, setReseau] = useState<ReseauCarte | null>(null);
  const [coursSel, setCoursSel] = useState<CoursSel | null>(null);
  const [parcs, setParcs] = useState<Parc[] | null>(null);
  const [showParcs, setShowParcs] = useState(false);
  const [sat, setSat] = useState<SatData | null>(null);
  const [showSat, setShowSat] = useState(false);
  // indice ATMO officiel, en jetons empilés sur toute la France
  const [showAtmo, setShowAtmo] = useState(false);
  const [atmo, setAtmo] = useState<AtmoCarteData | "absent" | null>(null);
  const [atmoDate, setAtmoDate] = useState<string | null>(null);
  const [sansAtmo, setSansAtmo] = useState(false); // la carte graphique ne sait pas dessiner les jetons
  // ammoniac de l'agriculture, en bâche gonflée
  const [showNh3, setShowNh3] = useState(false);
  const [nh3Data, setNh3Data] = useState<Ammoniac | "absent" | null>(null);
  const [sansNh3, setSansNh3] = useState(false);
  // azote qui retombe sur les bois, en lichens
  const [showAzote, setShowAzote] = useState(false);
  const [azoteData, setAzoteData] = useState<Azote | "absent" | null>(null);
  const [sansAzote, setSansAzote] = useState(false);
  // pesticides mesurés dans l'air : un moulin par lieu
  const [showMoulins, setShowMoulins] = useState(false);
  const [pestAir, setPestAir] = useState<PesticidesAir | "absent" | null>(null);
  const [sansMoulins, setSansMoulins] = useState(false);
  const [terrKey, setTerrKey] = useState<TerrKey>("pesticides");
  // cartes du territoire : en volume, ou dans leur version à plat (choix gardé d'une visite à l'autre)
  const [aPlat, setAPlatState] = useState(false);
  const setAPlat = (v: boolean) => {
    setAPlatState(v);
    try {
      if (v) localStorage.setItem(PLAT_KEY, "1");
      else localStorage.removeItem(PLAT_KEY);
    } catch {}
  };
  const [terrData, setTerrData] = useState<TerrLayers>({});
  const [mois, setMois] = useState<MoisData | null>(null);
  // Couches superposées à la vue principale (air, robinet, industrie… en même temps)
  const [calquesSel, setCalques] = useState<Calque[]>([]);
  const principale: Calque = mode === "rivieres" ? (milieu === "nap" ? "nappes" : "rivieres") : mode;
  const calques = calquesActifs(calquesSel, principale);
  const calquesModes = calques.map(calqueMode);
  const vueOn = (m: Mode) => mode === m || calquesModes.includes(m);
  const airOn = vueOn("air");
  const eauOn = vueOn("eau");
  const indusOn = vueOn("industrie");
  const terrOn = vueOn("territoire");
  // nappes ou cours d'eau, en vue principale ou en couche
  const rivMilieu: Milieu | null = mode === "rivieres" ? milieu : calques.includes("nappes") ? "nap" : calques.includes("rivieres") ? "riv" : null;
  const [moisIdx, setMoisIdx] = useState<number | null>(null); // null : bilan des 24 mois
  const [moisPlay, setMoisPlay] = useState(false);
  // la maille n'a pas de sens pour l'air (champ déjà continu), les rubans n'existent que pour les rivières
  const champOk = mode === "eau" || (mode === "rivieres" && milieu === "nap");
  // nappes creusées : un bloc opaque, qui cacherait une couche posée sur tout le pays
  const creuxOk = mode === "rivieres" && milieu === "nap" && !calques.some((c) => c === "air" || c === "territoire");
  const [sansGouttes, setSansGouttes] = useState(false); // la carte graphique ne sait pas les dessiner
  const [sansMetal, setSansMetal] = useState(false);
  const [sansSequins, setSansSequins] = useState(false);
  const gouttesOk = mode === "eau" && !sansGouttes;
  const defaultScale: Scale = gouttesOk ? "gouttes" : creuxOk ? "masses" : champOk ? "champ" : mode === "rivieres" ? "rubans" : "points";
  const wanted = scaleSel ?? defaultScale;
  const scale: Scale =
    mode === "territoire"
      ? "points"
      : !gouttesOk && wanted === "gouttes"
      ? defaultScale
      : (mode === "air" && wanted === "hex") ||
          ((mode !== "rivieres" || milieu === "nap") && (wanted === "rubans" || wanted === "bassins")) ||
          (mode !== "eau" && wanted === "communes") ||
          (!champOk && (wanted === "champ" || surBloc(wanted)))
        ? "points"
        : surBloc(wanted) && !creuxOk
          ? "champ"
          : wanted;
  const [airKey, setAirKey] = useState<AirKey>("nitrogen_dioxide");
  const [waterKey, setWaterKey] = useState<EauKey>("pfas");
  const [airGrid, setAirGrid] = useState<AirGrid | null>(null);
  const [airFin, setAirFin] = useState<Partial<Record<AirKey, AirFinBrut>>>({});
  const [pollens, setPollens] = useState<Pollens | null>(null);
  // fleurs : tous les pollens ensemble, ou un seul mis en avant
  const [pollensTous, setPollensTous] = useState(true);
  // outre-mer : la carte et la fiche lisent la grille du territoire, la frise et les classements celle de métropole
  const [ici, setIci] = useState<string | null>("fx");
  const [airZones, setAirZones] = useState<Partial<Record<ZoneAir, AirGrid>>>({});
  const [airError, setAirError] = useState(false);
  const eau = byKey[`eau-${waterKey}`] ?? null;
  const [masses, setMasses] = useState<Masses | null>(null);
  const [robinet, setRobinet] = useState<RobinetData | null>(null);
  // en gouttes, nitrates, pesticides et PFAS se lisent ensemble, sauf si l'on en choisit un
  const [trois, setTrois] = useState(true);
  const ensemble = scale === "gouttes" && trois;
  const rivData = ((rivMilieu ?? milieu) === "nap" ? byKey[`nappes-${rivKey}`] : (riv ?? byKey[`rivieres-${rivKey}`])) ?? null;
  const calquesParam = calques.length ? calquesToParam(calques, { airKey, waterKey, rivKey, indusKey, terrKey }) : "";
  const [timeSel, setTimeSel] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [place, setPlace] = useState<Place | null>(null);
  // point de mesure cliqué sur la carte (eau de baignade, coquillages, nappe…) : sa fiche remplace celle du lieu
  /** carte en ballons : bouquets par intercommunalité (de près) ou par département */
  const [gesPres, setGesPres] = useState(false);
  const [releve, setReleve] = useState<Releve | null>(null);
  // grand accident choisi dans la liste de la vue Industrie (n° ARIA) : la carte y vole, son récit s'ouvre
  const [grand, setGrand] = useState<number | null>(null);
  // « Autour de chez moi » : le lieu choisi, un rayon, et tout ce qu'il contient (src/lib/autour.ts)
  const [autourOn, setAutourOn] = useState(false);
  const [aideAutour, setAideAutour] = useState(false);
  const [rayon, setRayon] = useState(RAYON_DEFAUT);
  const [catsMasquees, setCatsMasquees] = useState<CatAutour[]>([]);
  const [autourChoisi, setAutourChoisi] = useState<string | null>(null);
  const [essaiAutour, setEssaiAutour] = useState(0);
  const [casesAutour, setCasesAutour] = useState<{ place: Place; cases: Awaited<ReturnType<typeof lireAutour>> | null } | null>(null);
  // des environs, on peut ouvrir la fiche d'un relevé : la refermer ramène aux environs
  const retourAutour = useRef<Place | null>(null);
  // vue satellite d'un site (usine, sol pollué…) ouverte par-dessus la carte
  const [site, setSite] = useState<Site | null>(null);
  // Lyon rue par rue, ouverte par-dessus la carte de France
  const [lyon, setLyon] = useState<Couche | null>(null);
  const [about, setAbout] = useState(false);
  // mode « Animer dans le temps » : séries annuelles rejouées sur la carte (src/components/animation)
  const [anim, setAnim] = useState(false);
  // aplats par territoire en relief 3D (bouton du cartouche)
  const [relief, setRelief] = useState(false);
  // Profil en coupe : deux clics posent A et B ; `trace` vrai tant qu'on attend un clic
  const [coupe, setCoupe] = useState<{ pts: LngLat[]; trace: boolean } | null>(null);
  const [coupeSurvol, setCoupeSurvol] = useState<number | null>(null);
  // fond de carte, teinte et habillage : gardés d'une visite à l'autre (le relief 3D, lui, repart à plat)
  // (lu au premier rendu : seule la carte, rendue dans le navigateur, s'en sert)
  const [fond, setFondState] = useState<FondState>(lireFondAccorde);
  // le premier rendu (serveur) est en papier ; le choix enregistré décide avant l'affichage de la carte
  const [theme, setTheme] = useState<Theme>("papier");
  const setFond = useCallback(
    (f: FondState) => {
      ecrireFond(f);
      // un fond de nuit appelle le thème foncé, le papier le thème clair
      const t = themeDuFond(f.fond);
      if (t && t !== theme) choisirTheme(t);
      else setFondState(f);
    },
    [theme],
  );
  // clair ↔ foncé : la carte construit ses couches et ses encres une fois, on recharge pour tout repeindre
  useEffect(
    () =>
      suivreTheme(() => {
        garderCadrage();
        window.location.reload();
      }),
    [],
  );
  // Palette adaptée au daltonisme : appliquée avant le chargement de la carte
  const [palette, setPaletteState] = useState<Palette>("std");
  /** passe à 1 quand les encres du thème sont posées : les légendes déjà calculées se refont */
  const [encres, setEncres] = useState(0);
  useLayoutEffect(() => {
    const p = storedPalette();
    const t = lireTheme();
    applyPalette(p, t === "papier");
    encresTerritoire(t === "papier");
    // un seul rendu de plus, au montage, pour repeindre les légendes déjà affichées
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPaletteState(p);
    setTheme(t);
    setEncres(1);
    return () => {
      // les graphiques des autres pages sont dessinés sur des planches foncées
      applyPalette(p);
      encresTerritoire(false);
    };
  }, []);
  // la lumière la nuit et la vue satellite d'un site se lisent dans le noir, même en thème papier
  // (sauf le carton percé des extinctions, qui a son visage de jour)
  const nuit = mode === "territoire" && isLum(terrKey) && !(terrKey === "lumiere-ext" && !aPlat && !fond.hab.relief3d && !calques.includes("air"));
  const themeVu: Theme = nuit || site ? "sombre" : theme;
  useLayoutEffect(() => {
    poserTheme(themeVu);
  }, [themeVu]);
  const setPalette = (p: Palette) => {
    try {
      localStorage.setItem(PALETTE_KEY, p);
    } catch {}
    // la carte construit ses couches une fois : on recharge pour tout repeindre
    window.location.reload();
  };
  // Boîte « Sources et méthode » : focus à l'ouverture, Échap pour fermer, retour du focus au bouton
  const aboutRef = useRef<HTMLDivElement>(null);
  usePiege(aboutRef, about);
  useEffect(() => {
    if (!about) return;
    aboutRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setAbout(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [about]);
  // Échap désélectionne le cours d'eau choisi (la fiche d'un lieu a son propre Échap)
  const coursChoisi = !!coursSel && !place && !releve && !site;
  useEffect(() => {
    if (!coursChoisi) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && !e.defaultPrevented && !document.querySelector("[aria-modal='true']") && setCoursSel(null);
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [coursChoisi]);
  const panelSwipe = useSwipe({
    onUp: () => setPanelOpen(true),
    onDown: () => setPanelOpen(false),
    onTap: () => setPanelOpen((o) => !o),
  });
  // Téléphone : ce qui flotte au-dessus du volet du bas (frise, boutons de la carte) suit sa hauteur repliée
  useEffect(() => {
    const el = dockRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      if (el.offsetHeight) mainRef.current?.style.setProperty("--pp-dock", `calc(${el.offsetHeight}px + env(safe-area-inset-bottom))`);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // L'adresse n'est réécrite qu'après la lecture du lien partagé (sinon, en double montage, elle serait perdue)
  const urlReady = useRef(false);
  const [intro, setIntro] = useState(false);
  const [stations, setStations] = useState<Station[]>([]);
  const [stationsUpdated, setStationsUpdated] = useState<string | null>(null);

  // Champ d'air et stations : tout de suite dans la vue Air (ou pour une fiche lieu) ; ailleurs, après
  // les données de la vue ouverte, pour ne pas leur disputer la bande passante (le champ pèse ~0,5 Mo).
  const airAsked = useRef(false);
  useEffect(() => {
    if (airAsked.current) return;
    const vue = new URLSearchParams(window.location.search).get("vue") ?? "";
    const autre = ["eau", "rivieres", "nappes", "industrie", "territoire"].includes(vue); // lien vers une autre vue
    const now = !!place || (mode === "air" && (urlReady.current || !autre)) || (urlReady.current && airOn);
    const ask = () => {
      if (airAsked.current) return;
      airAsked.current = true;
      fetch("/api/air")
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((g: AirGrid) => setAirGrid(expandZeros(g)))
        .catch(() => setAirError(true));
      Promise.all([
        fetch("/data/stations.json").then((r) => (r.ok ? r.json() : null)),
        fetch("/api/stations").then((r) => (r.ok ? r.json() : null)),
      ])
        .then(([meta, live]) => {
          if (!meta?.rows || !live?.values) return;
          const list: Station[] = [];
          for (const [code, nom, commune, zone, lon, lat] of meta.rows as [string, string, string, string, number, number][]) {
            const values = live.values[code];
            if (values) list.push({ code, nom, commune, zone, lon, lat, values });
          }
          setStations(list);
          setStationsUpdated(live.updated);
        })
        .catch(() => {});
    };
    if (now) return ask();
    if (!urlReady.current) return; // la vue du lien partagé n'est pas encore appliquée
    const t = setTimeout(ask, 2500);
    return () => clearTimeout(t);
  }, [mode, place, airOn]);

  // Couche nappes ou cours d'eau posée sur une autre vue : le polluant doit être du bon milieu
  const accorderEaux = (m: Mode, sel: Calque[]) => {
    if (m === "rivieres") return;
    const mi: Milieu | null = sel.includes("nappes") ? "nap" : sel.includes("rivieres") ? "riv" : null;
    if (!mi) return;
    setMilieu(mi);
    if ((RIVER[rivKey].milieu ?? "riv") !== mi) setRivKey(riverKeys(mi)[0]);
  };
  const poserCalques = (sel: Calque[]) => {
    setCalques(sel);
    accorderEaux(mode, sel);
  };

  // Fichiers nationaux : chargés seulement quand la vue (ou une fiche lieu) en a besoin
  const loaded = useRef(new Set<string>());
  useEffect(() => {
    const need: [string, (d: never) => void][] = [];
    const light = (f: string) => need.push([`carte/${f}`, ((d: EauData) => setByKey((prev) => ({ ...prev, [f]: d }))) as (d: never) => void]);
    if (eauOn && !ensemble) light(`eau-${waterKey}`);
    if (scale === "gouttes") need.push(["carte/robinet", setRobinet as (d: never) => void]);
    if (scale === "masses") need.push(["carte/masses", setMasses as (d: never) => void]);
    if (place) need.push(["rivieres", setRiv as (d: never) => void]);
    else if (rivMilieu === "riv" && !riv && !RIVER[rivKey].milieu) light(`rivieres-${rivKey}`);
    if (rivMilieu === "nap" && RIVER[rivKey].milieu === "nap") light(`nappes-${rivKey}`);
    if (indusOn || place) {
      need.push(["industrie", setIndus as (d: never) => void]);
      need.push(["carte/sols-carte", setSols as (d: never) => void]);
      need.push(["datacenters", setDc as (d: never) => void]);
    }
    if (indusOn) {
      need.push(["seveso", setSeveso as (d: never) => void]);
      need.push(["accidents", setAccidents as (d: never) => void]);
      need.push(["plastique", setPlastique as (d: never) => void]);
    }
    if (indusOn && dechetsSel) need.push(["terr:dechets", ((d: unknown) => setTerrData((prev) => ({ ...prev, dechets: d as TerrLayers["dechets"] }))) as (d: never) => void]);
    if (indusOn && usinesSel) need.push(["terr:rejets_eau", ((d: unknown) => setTerrData((prev) => ({ ...prev, rejets_eau: d as TerrLayers["rejets_eau"] }))) as (d: never) => void]);
    // Vue Territoire : un fichier par couche, à la demande
    if (terrOn)
      for (const f of TERR[terrKey].files as TerrFile[])
        // « terr: » : le fichier de l'eau sert aussi à la vue Robinet, avec son propre état
        need.push([`terr:${f}`, ((d: unknown) => setTerrData((prev) => ({ ...prev, [f]: d }))) as (d: never) => void]);
    for (const [name, set] of need) {
      if (loaded.current.has(name)) continue;
      loaded.current.add(name);
      fetch(`/data/${name.replace("terr:", "")}.json`)
        // couche récente pas encore collectée : le panneau l'explique au lieu de « Chargement… »
        .then((r) => (r.ok ? r.json() : r.status === 404 && [...NEW_FILES, "seveso", "accidents", "plastique"].includes(name.replace("terr:", "")) ? { absent: true } : null))
        .then((d) => d && set(d as never))
        .catch(() => {});
    }
  }, [place, terrKey, waterKey, rivKey, riv, eauOn, rivMilieu, indusOn, dechetsSel, usinesSel, terrOn, ensemble, scale]);

  // Survol d'un onglet : ses fichiers partent tout de suite (cache HTTP d'une heure), le clic les trouve prêts
  const prefetched = useRef(new Set<string>());
  const prefetchView = (m: Mode | "nappes") => {
    const files =
      m === "eau"
        ? [trois ? "carte/robinet" : `carte/eau-${waterKey}`]
        : m === "rivieres"
          ? [`carte/rivieres-${RIVER[rivKey].milieu ? riverKeys("riv")[0] : rivKey}`, "rivieres_mois"]
          : m === "nappes"
            ? [`carte/nappes-${RIVER[rivKey].milieu === "nap" ? rivKey : riverKeys("nap")[0]}`, "rivieres_mois"]
            : m === "industrie"
              ? ["industrie", "carte/sols-carte", "datacenters", "seveso", "accidents", "plastique"]
              : m === "territoire"
                ? TERR[terrKey].files
                : [];
    for (const f of files) {
      if (loaded.current.has(f) || prefetched.current.has(f)) continue;
      prefetched.current.add(f);
      fetch(`/data/${f}.json`, { priority: "low" }).catch(() => {});
    }
  };

  useEffect(() => {
    if (scale === "points" || scale === "champ" || surBloc(scale) || scale === "hex" || scale === "rubans" || scale === "bassins" || scale === "communes" || scale === "gouttes" || loaded.current.has("territoires")) return;
    loaded.current.add("territoires");
    fetch("/data/territoires.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setTerr(d as TerrData))
      .catch(() => {});
  }, [scale]);

  useEffect(() => {
    if (scale !== "rubans" || loaded.current.has("rubans")) return;
    loaded.current.add("rubans");
    fetch("/data/rubans.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setRubans(d as RubansData))
      .catch(() => {});
  }, [scale]);
  // les algues vertes montrent, de près, les rivières qui les nourrissent
  const avecReseau = scale === "rubans" || (terrOn && terrKey === "algues");
  useEffect(() => {
    if (!avecReseau || loaded.current.has("reseau")) return;
    loaded.current.add("reseau");
    // réseau détaillé (HydroRIVERS) : publié par la collecte data-reseau.yml ; absent, les rubans suffisent
    fetch("/data/carte/reseau.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setReseau(d as ReseauCarte))
      .catch(() => {});
  }, [avecReseau]);

  useEffect(() => {
    if (!showParcs || loaded.current.has("parcs")) return;
    loaded.current.add("parcs");
    fetch("/data/parcs.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setParcs((d as { parcs: Parc[] }).parcs))
      .catch(() => {});
  }, [showParcs]);
  useEffect(() => {
    if (!showSat || loaded.current.has("no2_sat")) return;
    loaded.current.add("no2_sat");
    fetch("/data/no2_sat.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setSat(d as SatData))
      .catch(() => {});
  }, [showSat]);
  const zoneAir = zoneAirDe(ici);
  const zoneLieu = zoneAirDe(place?.citycode?.slice(0, 3));
  useEffect(() => {
    if (!airGrid) return;
    for (const z of new Set([zoneAir, zoneLieu])) {
      if (!z || loaded.current.has(`air-${z}`)) continue;
      loaded.current.add(`air-${z}`);
      fetch(`/api/air?zone=${z}`)
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((g: AirGrid) => {
          const cale = calerHeures(expandZeros(g), airGrid.times);
          if (cale) setAirZones((a) => ({ ...a, [z]: cale }));
        })
        .catch(() => loaded.current.delete(`air-${z}`)); // nouvel essai au prochain passage
    }
  }, [airGrid, zoneAir, zoneLieu]);
  // Grille fine (10 km) du polluant affiché ; à défaut, la grille large
  const airOnFin = airOn && aGrilleFine(airKey);
  useEffect(() => {
    if (!airOnFin || !airGrid || loaded.current.has(`fin-${airKey}`)) return;
    loaded.current.add(`fin-${airKey}`);
    fetch(`/api/air/fin?p=${airKey}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: AirFinBrut | null) => d && setAirFin((f) => ({ ...f, [airKey]: d })))
      .catch(() => loaded.current.delete(`fin-${airKey}`));
  }, [airOnFin, airGrid, airKey]);
  const airVue = useMemo(() => {
    const d = airFin[airKey];
    return (airGrid && d && fondreAirFin(airGrid, d, airKey)) || airGrid;
  }, [airGrid, airFin, airKey]);
  const airCarte = (zoneAir && airZones[zoneAir]) || airVue;
  // Saison des pollens, un pétale par semaine
  const pollenOn = mode === "air" && !!AIR[airKey].pollen;
  useEffect(() => {
    if (!pollenOn || loaded.current.has("pollens")) return;
    loaded.current.add("pollens");
    fetch("/data/pollens.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: PollensBrut | null) => setPollens(d ? lirePollens(d) : null))
      .catch(() => loaded.current.delete("pollens"));
  }, [pollenOn]);
  const satLocal = zoneAir ? sat?.outremer?.[zoneAir] : undefined;
  const satCarte = useMemo(() => (sat && satLocal ? { ...sat, ...satLocal } : sat), [sat, satLocal]);
  useEffect(() => {
    if (!showAtmo || loaded.current.has("atmo")) return;
    loaded.current.add("atmo");
    fetch("/data/atmo.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setAtmo((d as AtmoCarteData | null) ?? "absent"))
      .catch(() => setAtmo("absent"));
  }, [showAtmo]);
  const atmoJours = useMemo(() => (atmo && atmo !== "absent" ? joursAMontrer(atmo) : []), [atmo]);
  const atmoJour = atmoJours.find((j) => j.date === atmoDate) ?? atmoJours[0] ?? null;
  const atmoVu = showAtmo && !sansAtmo && mode === "air" && scale === "points" ? atmoJour : null;
  const atmoCarte = useMemo(() => (atmoVu && atmo && atmo !== "absent" ? { mailles: maillesDuJour(atmo, atmoVu), pas: atmo.pas } : null), [atmo, atmoVu]);
  useEffect(() => {
    if (!showNh3 || loaded.current.has("ammoniac")) return;
    loaded.current.add("ammoniac");
    fetch("/data/ammoniac.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setNh3Data((d as Ammoniac | null) ?? "absent"))
      .catch(() => setNh3Data("absent"));
  }, [showNh3]);
  const nh3 = useMemo(() => (nh3Data && nh3Data !== "absent" ? { d: nh3Data, bache: carreaux(nh3Data) } : null), [nh3Data]);
  const nh3Vu = showNh3 && !sansNh3 && mode === "air" && scale === "points" ? nh3 : null;
  useEffect(() => {
    if (!showAzote || loaded.current.has("azote")) return;
    loaded.current.add("azote");
    fetch("/data/azote.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setAzoteData((d as Azote | null) ?? "absent"))
      .catch(() => setAzoteData("absent"));
  }, [showAzote]);
  const azote = useMemo(() => (azoteData && azoteData !== "absent" ? { d: azoteData, lichens: lichens(azoteData) } : null), [azoteData]);
  const azVu = showAzote && !sansAzote && mode === "air" && scale === "points" ? azote : null;
  useEffect(() => {
    if (!showMoulins || loaded.current.has("pesticides-air")) return;
    loaded.current.add("pesticides-air");
    fetch("/data/pesticides-air.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setPestAir((d as PesticidesAir | null) ?? "absent"))
      .catch(() => setPestAir("absent"));
  }, [showMoulins]);
  const pestLu = pestAir && pestAir !== "absent" ? pestAir : null;
  const moulinsVus = showMoulins && !sansMoulins && mode === "air" && scale === "points" ? pestLu : null;
  const moulinsCarte = useMemo(() => (moulinsVus ? { lieux: moulinsVus.lieux, aPlat } : null), [moulinsVus, aPlat]);
  // feux de l'année et leur fumée, jour par jour
  const [showFeux, setShowFeux] = useState(false);
  const [sansFeux, setSansFeux] = useState(false); // la carte graphique ne sait pas les dessiner
  const feux = useFeux(showFeux && mode === "air");
  const feuxVu = showFeux && !sansFeux && mode === "air" && scale === "points" ? feux.carte : null;
  // choisir un polluant ramène à la carte de ses concentrations
  const choisirAir = (k: AirKey) => {
    setAirKey(k);
    setPollensTous(false);
    setShowAtmo(false);
    setShowNh3(false);
    setShowAzote(false);
    setShowMoulins(false);
    setShowFeux(false);
  };
  const satTop = useMemo(
    () =>
      sat && showSat
        ? VILLES.map(([nom, lat, lon]) => ({ nom, lat, lon, v: satAt(sat, lat, lon) ?? -1 }))
            .filter((c) => c.v >= 0)
            .sort((a, b) => b.v - a.v)
            .slice(0, 5)
        : [],
    [sat, showSat],
  );
  useEffect(() => {
    if (mode !== "rivieres" || loaded.current.has("rivieres_mois")) return;
    loaded.current.add("rivieres_mois");
    fetch("/data/rivieres_mois.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setMois(d as MoisData))
      .catch(() => {});
  }, [mode]);
  // lecture des 24 mois, un mois toutes les 700 ms
  useEffect(() => {
    if (!moisPlay || !mois) return;
    const id = setInterval(() => setMoisIdx((i) => ((i ?? -1) + 1) % mois.months.length), 700);
    return () => clearInterval(id);
  }, [moisPlay, mois]);

  // Index de l'heure actuelle dans la série
  const nowIdx = useMemo(() => {
    if (!airGrid) return 0;
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    const key = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:00`;
    const i = airGrid.times.indexOf(key);
    return i >= 0 ? i : Math.floor(airGrid.times.length / 3);
  }, [airGrid]);

  const timeIdx = timeSel ?? nowIdx;

  // Animation : une heure toutes les 280 ms
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => {
    if (!playing || !airGrid) return;
    timer.current = setInterval(() => setTimeSel((t) => ((t ?? nowIdx) + 1) % airGrid.times.length), 280);
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, [playing, airGrid, nowIdx]);

  const solsClos = useMemo(() => {
    const i = sols?.columns.indexOf("statut") ?? -1;
    return i < 0 ? 0 : (sols?.rows ?? []).filter((r) => (r[i] as unknown as string) === "Clôturée").length;
  }, [sols]);

  const waterStats = useMemo(() => {
    if (!eau?.rows.length) return null;
    const c = eau.columns;
    const iMax = c.indexOf(`${waterKey}_max`);
    const iN = c.indexOf(`${waterKey}_n`);
    let tested = 0;
    let over = 0;
    const worst: (string | number | null)[][] = [];
    for (const r of eau.rows) {
      if (!r[iN]) continue;
      tested++;
      if (((r[iMax] as number) ?? 0) > EAU[waterKey].limit) {
        over++;
        worst.push(r);
      }
    }
    worst.sort((a, b) => (b[iMax] as number) - (a[iMax] as number));
    const top = worst.slice(0, 5).map((r) => ({
      code: r[0] as string,
      nom: r[1] as string,
      lon: r[2] as number,
      lat: r[3] as number,
      v: r[iMax] as number,
    }));
    return { tested, over, top };
  }, [eau, waterKey]);
  const ensembleStats = useMemo(() => (ensemble && robinet ? bilan(robinet.rows) : null), [ensemble, robinet]);

  const indusStats = useMemo(() => {
    if (!indus) return null;
    const c = indus.columns;
    const i = c.indexOf(indusKey);
    const list = indus.rows.filter((r) => ((r[i] as number) || 0) > 0);
    list.sort((a, b) => (b[i] as number) - (a[i] as number));
    const total = list.reduce((s, r) => s + (r[i] as number), 0);
    const top = list.slice(0, 5).map((r) => ({
      nom: r[c.indexOf("nom")] as string,
      commune: r[c.indexOf("commune")] as string,
      lon: r[c.indexOf("lon")] as number,
      lat: r[c.indexOf("lat")] as number,
      v: r[i] as number,
    }));
    const top10 = list.slice(0, 10).reduce((s, r) => s + (r[i] as number), 0);
    const station = list.reduce((s, r) => s + versStation(c, r, indusKey), 0);
    return { n: list.length, total, station, top, share10: total ? top10 / total : 0, moitie: moitie(list.map((r) => r[i] as number)) };
  }, [indus, indusKey]);
  // un pollen hors saison : tout le champ est à zéro sur toute la période
  const pollenVide = useMemo(
    () => !!AIR[airKey].pollen && !!airGrid && !(airGrid.values[airKey] ?? []).some((frame) => frame.some((v) => v > 0)),
    [airGrid, airKey],
  );
  const airTop = useMemo(() => {
    if (!airVue || pollenVide) return [];
    // expo : moyenne sur 24 h (8 h pour l'ozone) à partir de l'heure choisie, seule comparable au guide de l'OMS ;
    // un seuil de pollen se lit sur le maximum du jour, l'heure affichée suffit
    return VILLES.map(([nom, lat, lon], i) => {
      const serie = serieVille(airVue, airKey, i, lat, lon);
      const v = serie[timeIdx] ?? 0;
      return { nom, lat, lon, v, expo: AIR[airKey].pollen ? v : expositionGuide(serie, timeIdx, airKey) };
    })
      .sort((a, b) => b.v - a.v)
      .slice(0, 5);
  }, [airVue, airKey, timeIdx, pollenVide]);
  // Frise de l'air : moyenne des 30 grandes villes à chaque heure (la courbe sous le curseur)
  const airSerie = useMemo(() => {
    if (!airVue || pollenVide) return [];
    const series = VILLES.map(([, lat, lon], i) => serieVille(airVue, airKey, i, lat, lon));
    return airVue.times.map((_, t) => {
      let sum = 0;
      let n = 0;
      for (const serie of series) {
        const v = serie[t];
        if (v != null) {
          sum += v;
          n++;
        }
      }
      return n ? sum / n : 0;
    });
  }, [airVue, airKey, pollenVide]);
  // Frise des 24 mois : moyenne des départements assez mesurés, mois par mois
  const moisSerie = useMemo(() => {
    if (!mois) return [];
    return mois.months.map((_, i) => {
      let sum = 0;
      let n = 0;
      for (const d of Object.values(mois.dep)) {
        const c = d[rivKey]?.[i];
        if (c && c[0] >= 3 && c[2] != null) {
          sum += c[2];
          n++;
        }
      }
      return n ? sum / n : 0;
    });
  }, [mois, rivKey]);
  // le mois par mois se lit sur les départements (carte ou tuiles)
  const moisOn = mode === "rivieres" && milieu === "riv" && moisIdx != null && !!mois && (scale === "dep" || scale === "tiles");
  // Valeur de chaque département ou région pour la vue en cours
  const terrList = useMemo(() => {
    if (scale === "points" || scale === "gouttes" || scale === "champ" || surBloc(scale) || scale === "hex" || scale === "rubans" || scale === "bassins" || scale === "communes" || !terr) return null;
    const zones = Object.entries(terr[scale === "reg" ? "reg" : "dep"]);
    const indMax = Math.max(1, ...zones.map(([, z]) => z.ind[indusKey] || 0));
    return zones.map(([code, z]) => {
      let v = 0; // valeur servant au classement
      let t = 0; // position dans le dégradé, 0 à 1
      let text = "pas de donnée";
      let short = "–";
      let has = false;
      if (mode === "air") {
        if (airVue && z.pts.length) {
          const vals = z.pts.map(([lon, lat]) => sampleGridSmooth(airVue, airKey, timeIdx, lat, lon)).filter((x): x is number => x != null);
          if (vals.length) {
            v = vals.reduce((a, b) => a + b, 0) / vals.length;
            t = Math.min(1, v / (AIR[airKey].who * 2)); // hauteur du relief : deux fois le repère au sommet
            has = true;
            short = `${Math.round(v)} ${airUnit(airKey)}`;
            text = `${AIR[airKey].short} : ${Math.round(v)} ${airUnit(airKey)} en moyenne sur le territoire`;
          }
        }
      } else if (mode === "eau") {
        const [n, over, max] = (z.eau as Partial<Record<EauKey, [number, number, number]>>)[waterKey] ?? [0, 0, 0]; // TFA : pas d'agrégat par territoire
        if (n) {
          v = over / n;
          t = Math.sqrt(Math.min(1, v / 0.2));
          has = n >= 5; // trop peu de communes testées : pas de pourcentage, aplat grisé
          short = `${over} sur ${n}`;
          text = `${over} commune${over > 1 ? "s" : ""} sur ${n} testées au-dessus ${waterDe(waterKey)} · maximum ${fmt(max, 2)} ${EAU[waterKey].unit}`;
        }
      } else if (mode === "rivieres" && moisOn && mois) {
        // un mois précis : moyenne des analyses du mois dans le département, rapportée au repère
        const cell = mois.dep[code]?.[rivKey]?.[moisIdx!];
        if (cell && cell[0] >= 3 && cell[2] != null) {
          v = cell[2] / RIVER[rivKey].ref;
          t = Math.sqrt(Math.min(1, v / 1.2));
          has = true;
          short = `${fmt(cell[2], isMg(rivKey) ? 0 : 2)} ${RIVER[rivKey].unit}`;
          text = `${moisLabel(mois.months[moisIdx!])} : moyenne ${fmt(cell[2], isMg(rivKey) ? 1 : 3)} ${RIVER[rivKey].unit} sur ${cell[0]} analyses, ${cell[1]} au-dessus du repère`;
        } else text = `${moisLabel(mois.months[moisIdx!])} : trop peu d'analyses`;
      } else if (mode === "rivieres") {
        const [n, found, over] = z.riv[rivKey] ?? [0, 0, 0];
        if (n) {
          v = over / n;
          t = Math.sqrt(Math.min(1, v / 0.6));
          has = n >= 5; // trop peu de stations : pas de pourcentage, aplat grisé
          short = `${Math.round(v * 100)} %`;
          text = `${over} station${over > 1 ? "s" : ""} sur ${n} au-dessus du repère · détection dans ${found}`;
        }
      } else {
        v = z.ind[indusKey] || 0;
        t = Math.sqrt(v / indMax);
        has = v > 0;
        short = fmtMass(v);
        text = v > 0 ? `${fmtMass(v)} de ${INDUS[indusKey].short} déclarés · ${z.ind.n} sites industriels suivis` : "aucun rejet déclaré";
      }
      let color = !has ? (theme === "papier" ? "rgba(90,70,60,0.10)" : "rgba(255,255,255,0.04)") : mode === "eau" || mode === "rivieres" ? rampWater(t) : ramp(t);
      if (mode === "air" && has) {
        const [r, g, b] = airColor(airKey, v);
        color = `rgb(${r},${g},${b})`;
      }
      return { code, nom: z.nom, v, t: has ? t : 0, has, color, text, short, grid: z.grid };
    });
  }, [scale, terr, mode, airVue, airKey, timeIdx, waterKey, rivKey, indusKey, mois, moisIdx, moisOn, theme]);
  const terrVals = useMemo<TerrVals | null>(
    () => terrList && Object.fromEntries(terrList.map((z) => [z.code, { color: z.color, text: z.text, nom: z.nom, h: z.t }])),
    [terrList],
  );
  const terrTop = useMemo(
    () => (terrList ? terrList.filter((z) => z.has && z.v > 0).sort((a, b) => b.v - a.v).slice(0, 8) : []),
    [terrList],
  );

  // Grille de tuiles, vue Air : la courbe d'hier à J+3 de chaque département (moyenne du modèle)
  const tileSeries = useMemo(() => {
    if (scale !== "tiles" || mode !== "air" || !terr || !airVue) return null;
    const out: Record<string, number[]> = {};
    for (const [code, z] of Object.entries(terr.dep)) {
      out[code] = airVue.times.map((_, t) => {
        let sum = 0;
        let n = 0;
        for (const [lon, lat] of z.pts.slice(0, 6)) {
          const v = sampleGridSmooth(airVue, airKey, t, lat, lon);
          if (v != null) {
            sum += v;
            n++;
          }
        }
        return n ? sum / n : 0;
      });
    }
    return out;
  }, [scale, mode, terr, airVue, airKey]);
  const tileMax = useMemo(() => (tileSeries ? Math.max(1, ...Object.values(tileSeries).flat()) : 1), [tileSeries]);

  const rivStats = useMemo(() => {
    if (!rivData?.rows.length) return null;
    const riv = rivData;
    const c = riv.columns;
    const [iMax, iN, iNq] = ["max", "n", "nq"].map((x) => c.indexOf(`${rivKey}_${x}`));
    let tested = 0;
    let over = 0;
    let found = 0;
    for (const r of riv.rows) {
      if (!r[iN]) continue;
      tested++;
      if (((r[iNq] as number) || 0) > 0) found++;
      if (((r[iMax] as number) ?? 0) > RIVER[rivKey].ref) over++;
    }
    const top = riv.rows
      .filter((r) => ((r[iMax] as number) ?? 0) > RIVER[rivKey].ref)
      .sort((a, b) => (b[iMax] as number) - (a[iMax] as number))
      .slice(0, 5)
      .map((r) => ({ code: r[0] as string, nom: r[1] as string, lon: r[2] as number, lat: r[3] as number, v: r[iMax] as number }));
    return { tested, over, found, top };
  }, [rivData, rivKey]);
  const indusAvail = useMemo(() => {
    if (!indus) return Object.keys(INDUS) as IndusKey[];
    return (Object.keys(INDUS) as IndusKey[]).filter((k) => {
      const i = indus.columns.indexOf(k);
      return i >= 0 && indus.rows.some((r) => ((r[i] as number) || 0) > 0);
    });
  }, [indus]);

  // Billes : un accident, une bille (rendu en option de la vue Industrie, métropole seulement)
  const lesAccidents = accidents && "rows" in accidents ? accidents : null;
  const billes = billesSel && mode === "industrie" && scale === "points" && !calques.length && !anim && !fond.hab.relief3d && !!lesAccidents;
  // Décharges et incinérateurs : une carte à part entière, qui remplace les autres sites de la vue
  const dechets = dechetsSel && mode === "industrie" && scale === "points" && !calques.length && !anim;
  // Sols pollués en gouttes d'encre, sites du plastique en briques : même principe
  const solsLus = sols && "rows" in sols ? sols : null;
  const plastLu = plastique && "rows" in plastique ? plastique : null;
  const formeSites = mode === "industrie" && scale === "points" && !calques.length && !anim && !dechets && !billes && (formeSel === "buvard" ? solsLus : plastLu) ? formeSel : null;
  const inventaire = formeSites === "buvard" ? solsLus?.updated : plastLu?.updated;
  const choisirForme = (v: FormeSites | null) => {
    if (v) {
      setBillesSel(false);
      choisirDechets(false);
      choisirUsines(null);
    }
    setFormeSel(v);
  };
  const choisirDechets = (v: boolean) => {
    if (v) {
      setBillesSel(false);
      setFormeSel(null);
      choisirUsines(null);
    } else if (releve?.quoi === "dechets") setReleve(null);
    setDechetsSel(v);
  };
  // Vannes ou poids des usines : chacune une carte à part entière, elle aussi
  const usines = mode === "industrie" && scale === "points" && !calques.length && !anim && !dechets && !billes && !formeSites ? usinesSel : null;
  function choisirUsines(u: Usines | null) {
    if (u) {
      setBillesSel(false);
      setDechetsSel(false);
      setFormeSel(null);
    }
    if (releve?.quoi === "usine" || (u && releve?.quoi === "dechets")) setReleve(null);
    setUsinesSel(u);
  }
  const usinesPesees = useMemo(() => (usines === "poids" && indus ? resumePoids(sitesPoids(indus)) : null), [usines, indus]);
  // Annotations sur la carte (façon mapped.earth) : les quatre valeurs les plus fortes de la vue,
  // nommées à leur place. Seulement sur les rendus à l'échelle du point (pas les aplats).
  const annots = useMemo<Annot[] | null>(() => {
    if (place || releve || anim || site || coupe || billes || dechets || usines || formeSites) return null;
    const ponctuel = scale === "points" || scale === "gouttes" || scale === "champ" || scale === "puits" || scale === "creux" || scale === "rubans"; // les nappes nommées portent déjà leurs noms
    if (!ponctuel) return null;
    const cands: Candidat[] = [];
    if (mode === "industrie" && indus) {
      const c = indus.columns;
      const [i, iLon, iLat, iNom, iCom] = [indusKey, "lon", "lat", "nom", "commune"].map((k) => c.indexOf(k));
      for (const r of indus.rows) {
        const v = (r[i] as number) || 0;
        if (v > 0)
          cands.push({ lon: r[iLon] as number, lat: r[iLat] as number, v, nom: court(String(r[iCom] || r[iNom])), valeur: fmtMass(v), note: court(String(r[iNom]), 30) });
      }
    } else if (ensemble) {
      for (const t of ensembleStats?.top ?? [])
        cands.push({ lon: t.lon, lat: t.lat, v: t.ratio, nom: court(t.nom), valeur: `${fmt(t.ratio, t.ratio < 10 ? 1 : 0)} × la limite`, note: `${EAU[t.k].short} : ${fmt(t.v, t.v < 1 ? 3 : 1)} ${EAU[t.k].unit}` });
    } else if (mode === "eau" && eau) {
      const c = eau.columns;
      const w = EAU[waterKey];
      const [iMax, iN] = [`${waterKey}_max`, `${waterKey}_n`].map((k) => c.indexOf(k));
      for (const r of eau.rows) {
        const max = (r[iMax] as number) || 0;
        if ((r[iN] as number) > 0 && max > w.limit)
          cands.push({ lon: r[2] as number, lat: r[3] as number, v: max, nom: court(String(r[1])), valeur: `${fmt(max, max < 1 ? 3 : 1)} ${w.unit}`, note: `${fmt(max / w.limit, 1)} × ${waterLa(waterKey)}` });
      }
    } else if (mode === "rivieres" && rivData) {
      const c = rivData.columns;
      const k = RIVER[rivKey];
      const [iMax, iN] = [`${rivKey}_max`, `${rivKey}_n`].map((x) => c.indexOf(x));
      for (const r of rivData.rows) {
        const max = (r[iMax] as number) || 0;
        if ((r[iN] as number) > 0 && max > k.ref)
          cands.push({ lon: r[2] as number, lat: r[3] as number, v: max, nom: court(String(r[1])), valeur: `${fmt(max, isMg(rivKey) ? 0 : 2)} ${k.unit}`, note: `${fmt(max / k.ref, 1)} × le repère` });
      }
    } else if (atmoVu) {
      for (const l of atmoVu.lieux)
        cands.push({ lon: l.lon, lat: l.lat, v: l.classe * 1e5 + l.communes, nom: l.nom, valeur: `${l.communes} commune${l.communes > 1 ? "s" : ""}`, note: `« ${nomClasse(l.classe)} »${l.polluant ? ` : ${ATMO_NOM[l.polluant]}` : ""}` });
    } else if (nh3Vu) {
      for (const { dep, c } of sommets(nh3Vu.d, nh3Vu.bache, 12)) {
        const [lon, lat] = centreCarreau(c);
        cands.push({ lon, lat, v: c.dens, nom: dep.nom, valeur: `${parKm2(c.dens)} t/km²`, note: `dont ${pct(c.part)} des bâtiments d'élevage` });
      }
    } else if (azVu) {
      for (const { dep, l } of sommetsAzote(azVu.d, azVu.lichens, 12)) cands.push({ lon: l.lon, lat: l.lat, v: dose(l), nom: dep.nom, valeur: `${kgHa(dose(l))} kg/ha`, note: `dont ${pct(partAmmoniac(l))} venus de l'ammoniac` });
    } else if (moulinsVus) {
      for (const l of moulinsVus.lieux) {
        const p = pic(l);
        if (p) cands.push({ lon: l.lon, lat: l.lat, v: p.total, nom: l.nom, valeur: ng(p.total), note: `en ${MOIS_LONGS[p.mois]}${l.annees.length === 1 ? ` ${l.annees[0]}` : ""}` });
      }
    } else if (feuxVu) {
      const date = feuxVu.data.jours[feuxVu.jour][0];
      for (const f of feuxVu.data.feux) if (f.date <= date) cands.push({ lon: f.lon, lat: f.lat, v: f.ha, nom: court(f.commune), valeur: hectares(f.ha), note: `feu du ${jourCourt(f.date)}` });
    } else if (mode === "air" && showSat) {
      for (const c of satTop) cands.push({ lon: c.lon, lat: c.lat, v: c.v, nom: c.nom, valeur: `${fmt(c.v, 0)} µmol/m²`, note: "moyenne de 30 jours" });
    } else if (mode === "air" && stations.length) {
      for (const st of stations) {
        const m = st.values[airKey];
        if (m && m[0] > 0) cands.push({ lon: st.lon, lat: st.lat, v: m[0], nom: court(st.commune || st.nom), valeur: `${fmt(m[0], 0)} µg/m³`, note: `${trancheHoraire(m[1])}, non validée` });
      }
    }
    return cands.length ? extremes(cands, 4) : null;
  }, [place, releve, anim, site, coupe, billes, dechets, usines, formeSites, scale, mode, indus, indusKey, ensemble, ensembleStats, eau, waterKey, rivData, rivKey, stations, airKey, showSat, satTop, atmoVu, nh3Vu, azVu, moulinsVus, feuxVu]);

  // Profil le long de la coupe : champ d'air échantillonné, ou mesures ponctuelles dans un couloir de 8 km
  const profil = useMemo<Profil | null>(() => {
    if (!coupe || coupe.pts.length < 2) return null;
    const [a, b] = coupe.pts;
    const km = distKm(a, b);
    if (mode === "air" && airVue) {
      const ak = AIR[airKey];
      const courbe = echantillons(a, b).map(([lon, lat]) => sampleGridSmooth(airVue, airKey, timeIdx, lat, lon));
      return { km, courbe, seuil: { v: ak.who, label: ak.pollen ? `exposition élevée ${ak.who} grains/m³` : `guide OMS ${ak.who} µg/m³ (${libelleDureeGuide(airKey)})` }, unite: airUnit(airKey), titre: `${ak.label}, ${formatHour(airVue.times[timeIdx])}`, format: (v) => `${fmt(v, 0)} ${airUnit(airKey)}` };
    }
    if (ensemble && robinet) {
      const points = dansLeCouloir(a, b, robinet.rows, (r) => {
        const m = pire(r, TROIS);
        return m && { lon: r[2] as number, lat: r[3] as number, v: m.ratio, nom: `${r[1]}, ${EAU[m.k].short}` };
      });
      return { km, points, seuil: { v: 1, label: "limite de qualité" }, unite: "× la limite", titre: "Eau du robinet : le polluant le plus proche de sa limite", format: (v) => `${fmt(v, 2)} × la limite` };
    }
    if (mode === "eau" && eau) {
      const c = eau.columns;
      const w = EAU[waterKey];
      const [iMax, iN] = [`${waterKey}_max`, `${waterKey}_n`].map((k) => c.indexOf(k));
      const points = dansLeCouloir(a, b, eau.rows, (r) => ((r[iN] as number) > 0 ? { lon: r[2] as number, lat: r[3] as number, v: (r[iMax] as number) || 0, nom: String(r[1]) } : null));
      return { km, points, seuil: { v: w.limit, label: `${waterLimitLabel(waterKey)} ${fmt(w.limit, w.limit < 1 ? 2 : 1)} ${w.unit}` }, unite: w.unit, titre: `${w.label} au robinet, pire valeur par commune`, format: (v) => `${fmt(v, v < 1 ? 3 : 1)} ${w.unit}` };
    }
    if (mode === "rivieres" && rivData) {
      const c = rivData.columns;
      const k = RIVER[rivKey];
      const [iMax, iN] = [`${rivKey}_max`, `${rivKey}_n`].map((x) => c.indexOf(x));
      const points = dansLeCouloir(a, b, rivData.rows, (r) => ((r[iN] as number) > 0 ? { lon: r[2] as number, lat: r[3] as number, v: (r[iMax] as number) || 0, nom: String(r[1]) } : null));
      return { km, points, seuil: { v: k.ref, label: `repère ${fmt(k.ref, isMg(rivKey) ? 0 : 2)} ${k.unit}` }, unite: k.unit, titre: `${k.label}, pire valeur par station sur 24 mois`, format: (v) => `${fmt(v, isMg(rivKey) ? 0 : 2)} ${k.unit}` };
    }
    if (mode === "industrie" && indus) {
      const c = indus.columns;
      const [i, iLon, iLat, iNom] = [indusKey, "lon", "lat", "nom"].map((x) => c.indexOf(x));
      const points = dansLeCouloir(a, b, indus.rows, (r) => ((r[i] as number) > 0 ? { lon: r[iLon] as number, lat: r[iLat] as number, v: r[i] as number, nom: String(r[iNom]) } : null), 10);
      return { km, points, unite: "", titre: `Rejets de ${INDUS[indusKey].short} déclarés, site par site`, forme: "aiguilles", couloirKm: 10, format: (v) => fmtMass(v) };
    }
    return null;
  }, [coupe, mode, airVue, airKey, timeIdx, ensemble, robinet, eau, waterKey, rivData, rivKey, indus, indusKey]);
  const coupeOk = !billes && !dechets && !usines && !formeSites && (mode === "air" || mode === "eau" || mode === "rivieres" || mode === "industrie");
  // Hors des vues qui savent faire une coupe, on la referme (ajustement pendant le rendu).
  if ((!coupeOk || atmoVu || nh3Vu || azVu || moulinsVus || feuxVu || (mode === "air" && !!AIR[airKey].pollen && !aPlat)) && coupe) setCoupe(null);
  useEffect(() => {
    if (!coupe?.trace) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && setCoupe(null);
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [coupe?.trace]);

  // Cartouche éditorial posé sur la carte (titre, codage, chiffre clé, légende), façon mapped.earth
  // les rendus (colonnes, nuit) ne sont dessinés que sur les deux fonds du site
  const surFondDuSite = fond.fond === "papier" || fond.fond === "sombre";
  // le filet des navires se dessine en direct, sur n'importe quel fond
  const volumeOk = ((mode === "territoire" && (isVolume(terrKey) || (isMetal(terrKey) && !sansMetal) || (isEvolution(terrKey) && !sansSequins))) || dechets || !!usines || !!formeSites) && !fond.hab.relief3d && ((mode === "territoire" && terrKey === "navires") || (surFondDuSite && !calques.includes("air")));
  const enVolume = volumeOk && !aPlat;
  // Air : chaque polluant a sa forme (vitrail, brume, fleurs) ; « à plat » : la carte en feuilles, commune à tous
  const formeOk = mode === "air" && scale === "points" && !showSat && !atmoVu && !nh3Vu && !azVu && !moulinsVus && !feuxVu && surFondDuSite && !fond.hab.relief3d && !calques.length && !zoneAir ? formeDe(airKey) : null;
  const formePrete = formeOk === "fleurs" ? !!pollens : !!formeOk;
  const forme = formePrete && !aPlat ? formeOk : null;
  const platOk = volumeOk || formePrete || !!nh3Vu || !!azVu || !!moulinsVus || (showFeux && mode === "air");
  const pollenSel = pollensTous ? null : airKey;
  // barre de couleurs du panneau : celle de la forme affichée, repère à sa place
  const barreAir = (() => {
    if (!forme || forme === "fleurs") return { couleurs: AIR_COLORS, bornes: AIR[airKey].bands, repere: 0.5 };
    const bornes = bornesForme(airKey);
    return { couleurs: bornes.map((v) => couleurForme(airKey, v)), bornes, repere: bornes.indexOf(AIR[airKey].who) / (bornes.length - 1) };
  })();
  const saison = useMemo(() => (forme === "fleurs" && pollens ? { ...bilanPollens(pollens, pollenSel), lues: semainesLues(pollens) } : null), [forme, pollens, pollenSel]);
  const cartouche = useMemo<CartoucheData>(() => {
    void encres;
    const a = AIR[airKey];
    const w = EAU[waterKey];
    const nap = mode === "rivieres" && milieu === "nap";
    const VUE: Record<string, string> = { air: "Air", eau: "Eau du robinet", rivieres: "Rivières", nappes: "Nappes", industrie: "Industrie", territoire: "Territoire" };
    const ECH: Record<Scale, string> = {
      masses: "nappe par nappe",
      puits: "en puits",
      creux: "relief creusé",
      gouttes: "en gouttes",
      champ: "champ continu",
      points: "détail",
      communes: "par commune",
      hex: "maille",
      rubans: "rubans",
      bassins: "bassins versants",
      dep: "par département",
      reg: "par région",
      tiles: "tuiles",
    };
    const vue = VUE[nap ? "nappes" : mode];
    const aplat = scale === "dep" || scale === "reg" ? (scale === "dep" ? "département" : "région") : null;
    const enRelief = relief && (aplat || scale === "hex" || scale === "bassins");
    const hauteur = enRelief ? " La hauteur redit la même valeur." : "";
    const surtitre = mode === "territoire" ? `${vue} · ${TERR[terrKey].short}` : `${vue} · ${ECH[scale]}${enRelief ? " en relief" : ""}`;
    const fin = " Rien d'autre n'est codé.";
    let titre = "";
    let ligne = "";
    let codage = "";
    let chiffre: CartoucheData["chiffre"] = null;
    let legende: CartoucheData["legende"] = null;
    let parts: CartoucheData["parts"] = null;
    let gouttes: CartoucheData["gouttes"] = null;
    let ballon: number | undefined;
    let maisons: CartoucheData["maisons"] = null;
    if (atmoVu) {
      const { classe, part } = dominante(atmoVu);
      const pol = polluantsDuJour(atmoVu);
      const teintes = teintesAtmo();
      const n = (x: number) => x.toLocaleString("fr-FR");
      titre = `L'air est « ${nomClasse(classe).toLowerCase()} »`;
      ligne = `Indice ATMO officiel · ${jourAtmo(atmoVu.date)}`;
      codage = `Chaque hexagone de 12 km porte la couleur officielle de l'indice de sa commune médiane ; un jeton s'y empile pour chaque polluant qui n'est plus « bon ».${fin}`;
      chiffre = {
        valeur: `${Math.round(part)} %`,
        unite: `des communes en « ${nomClasse(classe).toLowerCase()} »`,
        contexte: pol[0] ? `${ATMO_NOM[pol[0][0]]} d'abord : au-delà de « bon » dans ${n(pol[0][1])} communes sur ${n(atmoVu.communes)}.` : "tous les polluants y sont « bons ».",
      };
      if (pol.length)
        legende = {
          stops: [],
          gauche: "",
          droite: "",
          paliers: ATMO_PILE.filter((p) => atmoVu.polluants[p]).map((p) => ({ couleur: teintes[p], mot: ATMO_SOUS[p] === "O₃" ? "ozone" : ATMO_SOUS[p], seuil: "" })),
        };
    } else if (nh3Vu) {
      const { d } = nh3Vu;
      titre = aPlat ? "D'où s'échappe l'ammoniac" : "L'air qui gonfle";
      ligne = `Ammoniac de l'agriculture · ${d.annee}`;
      codage = `${aPlat ? "Plus un carreau est vif, plus il s'en échappe" : "La bâche gonfle là où il s'en échappe le plus"} d'ammoniac par km². La couleur dit d'où il vient : des champs, ou des bâtiments d'élevage et des fosses.${fin}`;
      chiffre = {
        valeur: (Math.round((d.bat + d.champs) / 1000) * 1000).toLocaleString("fr-FR"),
        unite: "tonnes dans l'année",
        contexte: `dont ${pct(partBat(d))} des bâtiments d'élevage et des fosses ; le reste vient des engrais, des épandages et des pâtures.`,
      };
      legende = { stops: PARTS.map((p) => teinteCss(teinteAmmoniac(3.5, p))), gauche: "surtout des champs", droite: "moitié des bâtiments" };
    } else if (azVu) {
      const { d } = azVu;
      titre = "Ce qui retombe sur les bois";
      ligne = `Azote déposé sur les bois de feuillus · ${d.annee}`;
      codage = `Plus ${aPlat ? "un disque" : "un lichen"} est grand, plus il est retombé d'azote par hectare. C'est un symbole, pas un relevé de lichens, et un calcul, pas une mesure.${fin}`;
      chiffre = {
        valeur: `${d.dessus[0]}\u00a0%`,
        unite: `des bois au-dessus de ${d.seuils[0]} kg/ha`,
        contexte: `C'est la dose où ils peuvent commencer à s'abîmer. Ils étaient ${d.dessusDebut[0]} % en ${d.debut}.`,
      };
      legende = { stops: [], gauche: "", droite: "", paliers: [`moins de ${d.seuils[0]} kg`, `${d.seuils[0]} à ${d.seuils[1]}`, `${d.seuils[1]} et plus`].map((mot, k) => ({ couleur: cssRvb(teinteClasse(k)), mot, seuil: "" })) };
    } else if (moulinsVus) {
      const teintes = teintesMoulins();
      const auMoins = moulinsVus.lieux.filter((l) => {
        const p = pic(l);
        return p && (p.mois === 9 || p.mois === 10);
      }).length;
      titre = "Ce que le vent emporte";
      ligne = `Pesticides mesurés dans l'air · ${moulinsVus.annees[0]} à ${moulinsVus.annees[1]}`;
      codage = aPlat
        ? `Chaque disque est un lieu de mesure : sa surface suit la concentration moyenne, sa couleur la famille la plus présente.${fin}`
        : `Un moulin par lieu de mesure, une pale par mois, janvier en haut ; de près, une pale par semaine. La surface d'une pale suit la concentration, ses bandes les familles.${fin}`;
      chiffre = {
        valeur: `${auMoins}\u00a0sur\u00a0${moulinsVus.lieux.length}`,
        unite: "lieux ont leur pic en octobre ou novembre",
        contexte: `${moulinsVus.tete[0]} en tête : ${moulinsVus.tete[1]} % de tout ce qui est mesuré.`,
      };
      legende = { stops: [], gauche: "", droite: "", paliers: FAMILLES_AIR.map((f, i) => ({ couleur: teintes[i], mot: f, seuil: "" })) };
    } else if (feuxVu) {
      const [date, , mesurees, depassements] = feuxVu.data.jours[feuxVu.jour];
      const passes = feuxVu.data.feux.filter((f) => f.date <= date);
      titre = "Un feu, une allumette";
      ligne = `Feux et fumée · ${jourLong(date)}`;
      codage = `${aPlat ? "Un disque" : "Une allumette"} par feu de plus de ${feuxVu.data.seuil_ha} hectares. La fumée est calculée par un modèle, les points sont mesurés. Tête rougeoyante : feu parti depuis moins d'une semaine.${fin}`;
      if (aPlat) codage = codage.replace("Tête rougeoyante", "Cercle orange");
      chiffre = {
        valeur: hectares(passes.reduce((s, f) => s + f.ha, 0)),
        unite: `brûlés depuis le ${jourCourt(feuxVu.data.jours[0][0])}`,
        contexte: `${passes.length} feux de plus de ${feuxVu.data.seuil_ha} hectares.${mesurees ? ` Ce jour-là, ${depassements} station${depassements > 1 ? "s" : ""} sur ${mesurees} au-dessus de ${feuxVu.data.limite} µg/m³ de PM10.` : ""}`,
      };
      legende = { stops: [], gauche: "", droite: "", paliers: PALIERS_PM10.map((p) => ({ couleur: p.couleur, mot: p.mot, seuil: "" })) };
    } else if (mode === "air" && showSat && sat) {
      // moyenne d'un mois vue de l'espace : ni l'heure, ni la prévision, ni les stations n'ont leur place ici
      const jour = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
      titre = "Le NO₂ vu du ciel";
      ligne = `Satellite Sentinel-5P · ${jour(sat.debut)} au ${jour(sat.fin)}`;
      codage = `Chaque feuille empilée marque un niveau de plus de dioxyde d'azote dans la colonne d'air, en moyenne sur ${sat.jours} jours.${fin}`;
      if (satTop[0])
        chiffre = { valeur: fmt(satTop[0].v, 0), unite: `µmol/m² au-dessus de ${satTop[0].nom}`, contexte: "la grande ville la plus chargée sur la période." };
      legende = {
        stops: couleursSat(),
        gauche: String(SAT_NIVEAUX[0]),
        droite: `${SAT_NIVEAUX[SAT_NIVEAUX.length - 1]} µmol/m²`,
      };
    } else if (forme === "fleurs" && pollens) {
      const nom = pollenSel ? a.short.toLowerCase() : null;
      titre = nom ? a.label : "La France en fleurs";
      ligne = `Pollens · 1er février au ${dateSemaine(pollens, saison?.lues ?? pollens.semaines, -1)} ${pollens.annee} · modèle CAMS`;
      codage = `Chaque pétale est une semaine, dans le sens des aiguilles d'une montre à partir de février en haut. Sa longueur dit le plus haut niveau atteint, ${nom ? "les autres pollens restent en filigrane" : "sa couleur le pollen dominant"} ; de près, un grain par jour au niveau élevé.${fin}`;
      if (saison?.max)
        chiffre = nom
          ? {
              valeur: `${saison.max.jours} jour${saison.max.jours > 1 ? "s" : ""}`,
              unite: "au niveau élevé, là où il y en a eu le plus",
              contexte: `${saison.touches ? Math.max(1, Math.round(saison.touches! * 100)) : 0} % du pays en a connu au moins un.`,
            }
          : {
              valeur: `${saison.mediane} jours`,
              unite: "avec un pollen au niveau élevé",
              contexte: `ou plus dans la moitié du pays ; jusqu'à ${saison.max.jours} jours au point le plus touché.`,
            };
      legende = {
        stops: [],
        gauche: "",
        droite: "",
        paliers: (pollenSel ? [pollenSel] : pollens.especes.filter((k) => k !== "olive_pollen")).map((k) => ({ couleur: teintePollen(k), mot: AIR[k].short.toLowerCase(), seuil: "" })),
      };
    } else if (mode === "air") {
      titre = a.label;
      ligne = airGrid ? `Modèle CAMS · ${formatHour(airGrid.times[timeIdx])}` : "Prévision du modèle européen CAMS";
      codage = aplat
        ? `Chaque ${aplat} prend la couleur de la concentration moyenne prévue sur son sol.${hauteur}${fin}`
        : forme === "vitrail"
          ? `Chaque carreau de verre prend la couleur de l'ozone prévu à cette heure ; de près, un carreau par commune. Les points cerclés de blanc sont les mesures des stations officielles.${fin}`
          : forme === "brume"
            ? `Plus la brume est épaisse et rousse, plus il y a de particules. La quantité vient du modèle ; sa place dans les vallées suit le relief, elle n'est pas mesurée.`
            : `La couleur est la concentration prévue heure par heure, en ${airUnit(airKey)} ; les points cerclés de blanc sont les mesures des stations officielles.${fin}`;
      if (airTop[0])
        chiffre = {
          valeur: String(Math.round(airTop[0].v)),
          unite: airUnit(airKey),
          contexte: `à ${airTop[0].nom}, la grande ville la plus exposée à cette heure${(airTop[0].expo ?? 0) >= a.who ? `${a.pollen ? "," : ` ; en ${libelleDureeGuide(airKey)},`} ${fmt(airTop[0].expo! / a.who, 1)} fois le repère${a.pollen ? "" : " OMS"}` : ""}.`,
        };
      const hi = a.bands[a.bands.length - 1];
      legende = {
        stops: AIR_COLORS.map((c) => `rgb(${c.join(",")})`),
        gauche: `${a.bands[0]}`,
        droite: `${hi} ${airUnit(airKey)}`,
        repere: Math.min(1, a.who / hi),
        // paliers nommés, comme l'échelle UV de mapped.earth (faible → extrême) : six marches, de ¼ du repère à 8 fois
        paliers: a.bands.slice(0, -1).map((b, i) => ({
          couleur: `rgb(${[0, 1, 2].map((k) => Math.round((AIR_COLORS[i][k] + AIR_COLORS[i + 1][k]) / 2)).join(",")})`,
          // pas les mots de l'indice ATMO (« bon », « dégradé »…) : ses seuils officiels sont différents
          mot: ["très faible", "faible", "modéré", "élevé", "très élevé", "extrême"][i],
          seuil: i === 0 ? "" : fmt(b, b < 10 ? 1 : 0),
        })),
        actif: airTop[0] ? (() => {
          const j = a.bands.findIndex((b, i) => i > 0 && airTop[0].v <= b);
          return j < 0 ? a.bands.length - 2 : j - 1;
        })() : undefined,
      };
      if (forme) {
        // couleurs propres à la forme : une barre continue, avec le repère de l'OMS à sa place
        const niv = bornesForme(airKey);
        const max = niv[niv.length - 1];
        legende = {
          stops: niv.map((v) => `rgb(${couleurForme(airKey, v).join(",")}) ${Math.round((v / max) * 100)}%`),
          gauche: "0",
          droite: `${max} ${airUnit(airKey)}`,
          repere: a.who / max,
        };
      }
    } else if (ensemble) {
      titre = "Chaque goutte compte";
      ligne = "Nitrates, pesticides et PFAS · 12 mois";
      codage = `Une grosse goutte est une commune où une limite a été dépassée au moins une fois ; une petite, la commune médiane des environs. La teinte dit le polluant le plus proche de sa limite, la taille à quel point.${fin}`;
      if (ensembleStats) {
        const mesurees = (k: EauKey) => ensembleStats.par.find((p) => p.k === k)!.n;
        chiffre = {
          valeur: ensembleStats.over.toLocaleString("fr-FR"),
          unite: "communes au-dessus d'une limite au moins une fois",
          contexte: `sur ${ensembleStats.n.toLocaleString("fr-FR")} contrôlées. Le total des pesticides n'est publié que pour ${mesurees("pest").toLocaleString("fr-FR")} communes, les PFAS pour ${mesurees("pfas").toLocaleString("fr-FR")}.`,
        };
      }
      gouttes = TROIS;
    } else if (mode === "eau") {
      titre = `${w.short === "Pesticides" ? "Les pesticides" : w.short === "Nitrates" ? "Les nitrates" : w.short} dans l'eau du robinet`;
      ligne = "Contrôle sanitaire · chaque commune";
      codage = aplat
        ? `Chaque ${aplat} prend la couleur de sa part de communes au-dessus ${waterDe(waterKey)}.${hauteur}${fin}`
        : scale === "gouttes"
          ? `Une grosse goutte est une commune où ${waterLa(waterKey)} a été dépassé${w.repere ? "" : "e"} au moins une fois ; une petite, la commune médiane des environs. La teinte et la taille disent le niveau rapporté ${waterAu(waterKey)}.${fin}`
        : scale === "champ"
          ? `La couleur est le dernier niveau mesuré rapporté ${waterAu(waterKey)}, diffusé autour de chaque commune.${fin}`
          : `Chaque point est une commune, coloré par son dernier niveau rapporté ${waterAu(waterKey)} ; un halo signale un dépassement.${fin}`;
      if (waterStats)
        chiffre = {
          valeur: waterStats.over.toLocaleString("fr-FR"),
          unite: `${waterStats.over > 1 ? "communes" : "commune"} au-dessus ${waterDe(waterKey)}`,
          contexte: `sur ${waterStats.tested.toLocaleString("fr-FR")} communes ${w.repere ? "où le TFA a été analysé" : "contrôlées"} · ${waterLimitLabel(waterKey)} ${fmt(w.limit, 2)} ${w.unit}.`,
        };
      if (scale === "gouttes") gouttes = [waterKey];
      else legende = {
        stops: [WATER_STEPS[0].color, WATER_STEPS[1].color, WATER_STEPS[2].color, WATER_STEPS[3].color],
        gauche: "non détecté",
        droite: `au-dessus ${waterDe(waterKey)}`,
        paliers: [
          { couleur: WATER_STEPS[0].color, mot: "absent", seuil: "" },
          { couleur: WATER_STEPS[1].color, mot: "faible", seuil: "0" },
          { couleur: WATER_STEPS[2].color, mot: "proche", seuil: "½" },
          { couleur: WATER_STEPS[3].color, mot: "au-dessus", seuil: waterLimitLabel(waterKey) },
        ],
      };
    } else if (mode === "rivieres") {
      const r = RIVER[rivKey];
      const infime = theme === "papier" ? "#1f4fa0" : `rgb(${RIVIERE_SOMBRE[0][1].join(",")})`;
      titre = `${r.short} dans ${nap ? "les nappes" : "les rivières"}`;
      ligne = `${nap ? "Chaque captage" : "Chaque point de mesure"} · 24 derniers mois`;
      codage = aplat
        ? `Chaque ${aplat} prend la couleur de sa part de points au-dessus du repère.${hauteur}${fin}`
        : scale === "rubans"
          ? `Chaque cours d'eau s'écoule en ruban lumineux ; sa couleur est le niveau mesuré le long du tronçon.${fin}`
          : scale === "creux"
            ? `Plus le sol est creusé et sombre, plus la moyenne sur 24 mois est haute ; chaque perle est un point dont le maximum dépasse le repère.${fin}`
          : scale === "champ"
            ? `La couleur est le niveau maximal mesuré, diffusé autour de chaque captage.${fin}`
          : scale === "masses"
            ? `Chaque étendue d'eau est une nappe, dans ses contours officiels ; sa couleur est la médiane de ses points de mesure.${fin}`
          : scale === "puits"
            ? `Chaque puits se remplit à la hauteur mesurée dans la nappe ; plein, il atteint le repère, et au-delà il déborde.${fin}`
            : `Chaque point est une station, colorée par le niveau maximal mesuré sur 24 mois.${fin}`;
      if (rivStats)
        chiffre = {
          valeur: rivStats.over.toLocaleString("fr-FR"),
          unite: rivStats.over > 1 ? "points au-dessus du repère" : "point au-dessus du repère",
          contexte: `sur ${rivStats.tested.toLocaleString("fr-FR")} mesurés · repère : ${r.refLabel}.`,
        };
      legende = {
        stops: [infime, WATER_STEPS[1].color, WATER_STEPS[2].color, WATER_STEPS[3].color],
        gauche: "faible",
        droite: "au-dessus du repère",
        paliers: [
          { couleur: infime, mot: "infime", seuil: "" },
          { couleur: WATER_STEPS[1].color, mot: "modéré", seuil: "" },
          { couleur: WATER_STEPS[2].color, mot: "proche", seuil: "½" },
          { couleur: WATER_STEPS[3].color, mot: "au-dessus", seuil: "repère" },
        ],
      };
      if (scale === "masses" || scale === "puits") {
        const c = NAPPES_EAU[theme];
        const s = NAPPES_CREUX.seuils[rivKey as NappeKey];
        legende = {
          stops: [...c],
          gauche: "faible",
          droite: "au-dessus du repère",
          paliers: [
            { couleur: c[1], mot: "faible", seuil: "" },
            { couleur: c[4], mot: "modéré", seuil: fmt(s[3], 3) },
            { couleur: c[7], mot: "élevé", seuil: fmt(s[6], 3) },
            { couleur: c[9], mot: "au-dessus", seuil: fmt(s[8], 3) },
          ],
        };
      }
      if (scale === "creux") {
        const c = NAPPES_CREUX[theme];
        const s = NAPPES_CREUX.seuils[rivKey as NappeKey];
        legende = {
          stops: [...c],
          gauche: "faible",
          droite: "au-dessus du repère",
          paliers: [
            { couleur: c[1], mot: "faible", seuil: "" },
            { couleur: c[4], mot: "modéré", seuil: fmt(s[3], 3) },
            { couleur: c[6], mot: "élevé", seuil: fmt(s[5], 3) },
            { couleur: c[8], mot: "très élevé", seuil: fmt(s[7], 3) },
          ],
        };
      }
      // Relecture des 24 mois : le chiffre devient un compteur qui s'additionne mois après mois (« 414 480 éclairs »)
      if (moisOn && mois) {
        const cells = mois.fr.fr[rivKey] ?? [];
        const i0 = moisIdx ?? 0;
        let an = 0;
        let dep = 0;
        for (let i = 0; i <= i0 && i < cells.length; i++) {
          an += cells[i]?.[0] ?? 0;
          dep += cells[i]?.[1] ?? 0;
        }
        const ce = cells[i0]?.[1] ?? 0;
        ligne = `Relecture mois par mois · ${moisLabel(mois.months[i0])}`;
        chiffre = {
          valeur: dep.toLocaleString("fr-FR"),
          compteur: dep,
          unite: dep > 1 ? "dépassements cumulés" : "dépassement cumulé",
          contexte: `sur ${an.toLocaleString("fr-FR")} analyses depuis ${moisLabel(mois.months[0])} · ${ce > 0 ? `+${ce.toLocaleString("fr-FR")}` : "aucun"} en ${moisLabel(mois.months[i0])}.`,
        };
      }
    } else if (mode === "industrie" && billes && lesAccidents) {
      const iLat = lesAccidents.columns.indexOf("lat");
      const r = resumeAccidents({ columns: lesAccidents.columns, rows: lesAccidents.rows.filter((a) => (a[iLat] as number) > 41) });
      titre = "Un accident, une bille";
      ligne = `Sites Seveso · accidents depuis ${r.premier}`;
      codage = `Chaque bille est un accident, empilée au plus près du lieu ; sa couleur et sa taille disent la gravité. Les jetons bleus sont les sites Seveso.${fin}`;
      chiffre = {
        valeur: r.n.toLocaleString("fr-FR"),
        unite: "accidents en métropole",
        contexte: `dont ${r.graves.toLocaleString("fr-FR")} aux conséquences graves. Les années récentes sont bien mieux recensées.`,
      };
      legende = {
        stops: [],
        gauche: "",
        droite: "",
        paliers: BILLES[theme === "papier" ? "papier" : "sombre"].map((couleur, i) => ({ couleur, mot: ["sans suite", "limité", "sérieux", "grave", "très grave"][i], seuil: "" })),
      };
    } else if (dechets) {
      const d = terrData.dechets;
      const { couches, corps } = couleursDechets();
      titre = "Enterrer ou brûler nos déchets";
      ligne = `Décharges et incinérateurs · rejets déclarés${d ? ` jusqu'en ${d.annee}` : ""}`;
      codage = enVolume
        ? `Chaque butte est une décharge : une couche par période, au volume du méthane déclaré. Chaque cheminée est un incinérateur, haute selon son CO₂. Les sites trop serrés sont écartés de loin ; en approchant, chacun revient à sa place.${fin}`
        : `Un disque par site. Sa surface suit le méthane déclaré depuis vingt ans pour une décharge, le CO₂ de la dernière année pour un incinérateur : les deux échelles ne se comparent pas.${fin}`;
      if (d) {
        const depart = d.ch4_france.indexOf(Math.max(...d.ch4_france));
        const [v0, v1] = [d.ch4_france[depart], d.ch4_france[d.ch4_france.length - 1]];
        chiffre = {
          valeur: `−${Math.round((1 - v1 / v0) * 100)} %`,
          unite: `de méthane déclaré depuis ${d.annees[depart]}`,
          contexte: `par les décharges de métropole : ${v1.toLocaleString("fr-FR")} tonnes en ${d.annee}. Sous ${d.seuil_ch4} tonnes par an, un site ne publie pas de quantité.`,
        };
        const four = { couleur: corps, mot: "inciné\u00adrateur", seuil: "" };
        legende = {
          stops: [],
          gauche: "",
          droite: "",
          paliers: enVolume ? [...d.periodes.map(([de, a], i) => ({ couleur: couches[i], mot: `${de} à ${a}`, seuil: "" })), four] : [{ couleur: couches[2], mot: "décharge", seuil: "" }, four],
        };
      }
    } else if (usines === "vannes") {
      const d = terrData.rejets_eau;
      titre = "Ce que les usines versent à la rivière";
      ligne = `Rejets directs dans l'eau${d ? ` · ${d.annee}` : ""}`;
      codage = `${enVolume ? "Chaque volant rouge est une usine" : "Chaque point rouge est une usine"} ; le tuyau suit la rivière jusqu'à la mer. Sa section dit les tonnes additionnées depuis l'amont, sa couleur ce qu'elles ajoutent à chaque litre, au débit moyen. En route, la rivière en dégrade une partie, qui n'est pas retirée.${fin}`;
      if (d) {
        chiffre = {
          valeur: `${d.total_t.toLocaleString("fr-FR")} t`,
          unite: "de matières polluantes (DCO)",
          contexte: `par ${d.rows.length} usines, dont ${Math.round((d.papier[1] / d.total_t) * 100)} % par ${d.papier[0]} papeteries et cartonneries. Sous ${d.seuil_t} tonnes par an, un rejet n'est pas chiffré. Les usines raccordées à une station d'épuration n'y sont pas.`,
        };
        legende = { stops: [], gauche: "", droite: "", paliers: teintesVannes().map((couleur, i) => ({ couleur, mot: i ? "" : "mg/L ajoutés", seuil: i ? VANNES.seuils[i - 1].toLocaleString("fr-FR") : "" })) };
      }
    } else if (usines === "poids") {
      titre = "Le poids des usines dans l'air";
      ligne = `Rejets déclarés dans l'air${indus ? ` · ${indus.annee}` : ""}`;
      codage = enVolume
        ? `Chaque poids est un polluant rejeté par une usine ; son volume suit les tonnes déclarées. Les poids trop serrés s'écartent un peu ; en approchant, chacun revient à sa place.${fin}`
        : `Un disque par usine ; sa surface suit les tonnes déclarées, sa couleur est celle du polluant le plus lourd.${fin}`;
      if (usinesPesees)
        chiffre = {
          valeur: `${(Math.round(usinesPesees.total / 100) * 100).toLocaleString("fr-FR")} t`,
          unite: "de cinq polluants",
          contexte: `par ${usinesPesees.n} usines ; ${usinesPesees.moitie} d'entre elles en rejettent la moitié. Sans poids ne veut pas dire sans rejet : chaque polluant a son seuil de déclaration. À masse égale, leurs effets diffèrent.`,
        };
      legende = { stops: [], gauche: "", droite: "", paliers: POIDS.map((p) => ({ couleur: p.couleur, mot: p.mot, seuil: "" })) };
    } else if (formeSites === "buvard" && solsLus) {
      const iPol = solsLus.columns.indexOf("polluants");
      const listes = solsLus.rows.map((r) => r[iPol] as unknown as string[]).filter((l) => ENCRES.some((e) => l.includes(e.famille)));
      const cites = ENCRES.map((e) => listes.filter((l) => l.includes(e.famille)).length);
      const nom = theme === "papier" ? "papier" : "sombre";
      titre = "Ce que la terre a bu";
      ligne = "Sites et sols pollués · polluants nommés";
      codage = enVolume
        ? `Une goutte d'encre par groupe de sites ; en approchant, elle se sépare jusqu'à un site par goutte. Chaque anneau est une famille de polluants, sa surface dit combien de sites la citent. Gouttes d'eau grises, de près : aucun polluant nommé.${fin}`
        : `Un point par site pollué ou potentiellement pollué, plus terne quand son instruction est close.${fin}`;
      chiffre = {
        valeur: `${Math.round((100 * cites[0]) / listes.length)}\u00a0%`,
        unite: "des sites citent des métaux",
        contexte: `sur ${listes.length.toLocaleString("fr-FR")} sites au polluant nommé. Les hydrocarbures suivent : ${Math.round((100 * cites[6]) / listes.length)} %.`,
      };
      legende = { stops: [], gauche: "", droite: "", paliers: enVolume ? ENCRES.map((e) => ({ couleur: e[nom], mot: e.mot, seuil: "" })) : [{ couleur: "#e0a96d", mot: "en cours", seuil: "" }, { couleur: "#8b6b4a", mot: "clôturée", seuil: "" }] };
    } else if (formeSites === "briques" && plastLu) {
      const iAcc = plastLu.columns.indexOf("accidents");
      const accidentes = plastLu.rows.filter((r) => Number(r[iAcc]) > 0);
      const nom = theme === "papier" ? "papier" : "sombre";
      titre = "Le plastique, brique par brique";
      ligne = "Sites autorisés · production, usage et tri";
      codage = enVolume
        ? `Une brique par site du plastique, empilées par carré de 8 km de côté ; en approchant, les piles se partagent jusqu'à l'adresse de chaque site. Les ${theme === "papier" ? "noires" : "blanches"} comptent les accidents rattachés à ces sites.${fin}`
        : `Un point par site du plastique, un autre par accident où un plastique est cité.${fin}`;
      chiffre = {
        valeur: plastLu.rows.length.toLocaleString("fr-FR"),
        unite: "sites du plastique",
        contexte: `dont ${accidentes.length.toLocaleString("fr-FR")} ont connu au moins un accident recensé, ${accidentes.reduce((s, r) => s + Number(r[iAcc]), 0).toLocaleString("fr-FR")} en tout.`,
      };
      legende = {
        stops: [],
        gauche: "",
        droite: "",
        paliers: enVolume ? [...ORDRE_BRIQUES, "accident" as const].map((c) => ({ couleur: BRIQUES[c][nom], mot: BRIQUES[c].mot, seuil: "" })) : PLAST_CATS.map((c) => ({ couleur: PLAST_COLOR[c], mot: BRIQUES[c].mot, seuil: "" })),
      };
    } else if (mode === "industrie") {
      titre = `Rejets de ${INDUS[indusKey].short} de l'industrie`;
      ligne = "Registre national IREP · chaque site déclaré";
      codage = aplat
        ? `Chaque ${aplat} prend la couleur de la masse totale déclarée sur son sol.${hauteur}${fin}`
        : `Chaque point est un site ; sa taille suit la masse rejetée dans l'année.${fin}`;
      if (indusStats)
        parts = {
          valeurs: indusStats.moitie.parts,
          texte: `${indusStats.moitie.parts.length > 1 ? `${indusStats.moitie.parts.length} sites rejettent` : "Un seul site rejette"} ${Math.round(indusStats.moitie.part * 100)} % du total.`,
        };
      if (indusStats)
        chiffre = {
          valeur: fmtMass(indusStats.total),
          unite: `de ${INDUS[indusKey].short} déclarés`,
          contexte: `par ${indusStats.n.toLocaleString("fr-FR")} sites · les 10 premiers en rejettent ${Math.round(indusStats.share10 * 100)} %.`,
        };
    } else {
      titre = TERR[terrKey].label;
      ligne = terrKey === "niveau" ? "Insee, Ineris, Géorisques" : isBruit(terrKey) ? (isBruitNuit(terrKey) ? "Moyenne de 22 h à 6 h" : "Moyenne sur 24 heures") : terrKey === "littoral" ? "Ce que la mer dépose dans les coquillages" : terrKey === "plages" ? "Ce que l'on ramasse sur 100 m" : terrKey === "steu" ? "Ce que l'épuration rend aux rivières" : terrKey === "navires" ? "L'air au-dessus de la mer" : terrKey === "medicaments" ? "Résidus de médicaments · rivières" : terrKey === "mines" ? "Ce que l'extraction a pu laisser" : terrKey === "algues" ? "Ce que les rivières nourrissent en mer" : terrKey === "radio" ? "Le rayonnement de chaque lieu" : isLum(terrKey) ? "Satellite VIIRS · cœur de nuit" : "Ce que le sol garde en mémoire";
      codage = TERR[terrKey].blurb;
      const pest = terrData.pesticides;
      const lum = terrData.lumiere;
      const artif = terrData.artif;
      if (!enVolume && isVolume(terrKey)) {
        const p = paliersAPlat(terrKey, terrData);
        if (p) legende = { stops: [], gauche: "", droite: "", paliers: p };
      }
      if (terrKey === "pesticides" && pest && !isAbsent(pest)) {
        const pal = theme === "papier" ? PEST_PAPIER : PEST_SOMBRE;
        titre = enVolume ? "Des montagnes de pesticides" : "Où l'on achète les pesticides";
        ligne = `Achats ${pest.annee} · kg par km²`;
        if (enVolume) codage = `Chaque colonne couvre 45 km² ; sa hauteur et sa couleur suivent les kilos de pesticides achetés par km². En approchant, elle se partage en colonnes plus fines, à la valeur de leur commune.${fin}`;
        const rows = [...pest.rows].sort((p, q) => q[1] - p[1]);
        const surface = rows.reduce((s, r) => s + r[5], 0);
        // Les groupes à plusieurs codes postaux reprennent des kilos déjà comptés seuls : la part du dixième se
        // calcule sur la somme des mêmes lignes, pas sur le total national.
        const lignes = rows.reduce((s, r) => s + r[2], 0);
        const kg = pest.total?.[0] ?? lignes;
        let [km2, cumul] = [0, 0];
        for (const r of rows) {
          if (km2 > surface / 10) break;
          km2 += r[5];
          cumul += r[2];
        }
        chiffre = {
          valeur: `${Math.round(kg / 1e6)} 000 t`,
          unite: "de substances actives achetées",
          contexte: `dont ${Math.round((cumul / lignes) * 100)} % sur le dixième du territoire le plus chargé.`,
        };
        if (enVolume)
          legende = {
            stops: pal.couleurs,
            gauche: "",
            droite: "",
            paliers: pal.couleurs.map((couleur, i) => ({ couleur, mot: "", seuil: i ? pal.seuils[i].toLocaleString("fr-FR") : "" })),
          };
      } else if (terrKey === "ges" && terrData.ges && !isAbsent(terrData.ges)) {
        const g = terrData.ges;
        const totaux = totauxGes(g);
        titre = !enVolume ? "Ce que la France envoie dans l'air" : gesPres ? "Un ballon, cinquante mille tonnes" : "Un ballon, un demi-million de tonnes";
        ligne = `${!enVolume ? "Estimation" : gesPres ? "Par intercommunalité · estimation" : "Par département · estimation"} ${g.annee}${enVolume ? "" : " · t par km²"}`;
        if (enVolume) {
          codage = `Un bouquet par département : chaque ballon vaut ${g.ballon.dep.toLocaleString("fr-FR")} tonnes de gaz à effet de serre en un an, sa couleur dit l'activité. En approchant, un bouquet par intercommunalité, à ${g.ballon.epci.toLocaleString("fr-FR")} tonnes le ballon.${fin}`;
          ballon = gesPres ? g.ballon.epci : g.ballon.dep;
        }
        chiffre = {
          valeur: `${Math.round(somme(totaux) / 1e6)} Mt`,
          unite: `en ${g.annee}, outre-mer compris`,
          contexte: `dont ${Math.round((100 * totaux[0]) / somme(totaux))} % pour les transports. C'est une estimation, pas une mesure ; Mayotte manque dans les données publiées.`,
        };
      } else if (terrKey === "artif" && artif && !isAbsent(artif)) {
        // métropole seule, comme le dessin ; Paris : 105,4 km²
        const ha = Object.entries(artif.v).reduce((s, [c, r]) => s + (c.startsWith("97") ? 0 : (r[0] ?? 0)), 0);
        const [d0, d1] = artif.periode;
        const { hab, act, infra, autre } = artif.france.parts;
        titre = "Des villes posées sur les champs";
        ligne = `Sols consommés ${d0}-${d1 - 1} · % du sol`;
        if (enVolume) {
          codage = `Chaque bloc représente 10 hectares de champs, de prairies ou de forêts consommés depuis ${d0}, empilés par carré de 5 km. Leur couleur dit la part du sol consommée à 15 km à la ronde, celle du terrain la part déjà artificialisée. En approchant, carrés et blocs se partagent en quatre et prennent la valeur de leur commune.${fin}`;
          const couleurs = theme === "papier" ? ARTIF_BLOCS.papier : ARTIF_BLOCS.sombre;
          legende = {
            stops: couleurs,
            gauche: "",
            droite: "",
            paliers: couleurs.map((couleur, i) => ({ couleur, mot: "", seuil: i ? ARTIF_BLOCS.seuils[i].toLocaleString("fr-FR") : "" })),
          };
        }
        chiffre = {
          valeur: `${(Math.floor(ha / 1e4) * 10).toLocaleString("fr-FR")} 000 ha`,
          unite: `consommés, soit ${Math.floor(ha / 10540)} fois Paris`,
          contexte: `en métropole depuis ${d0}, dont ${Math.round((100 * hab) / (hab + act + infra + autre))} % pour des logements.`,
        };
      } else if (isMetal(terrKey)) {
        const m = METAUX[terrKey];
        const d = terrData.metaux;
        titre = enVolume ? "Le métal dans la terre" : `${m.nom} dans les sols`;
        ligne = `${m.nom} · un prélèvement tous les 16 km`;
        codage = `Chaque ${enVolume ? "plaque de terre" : "cercle"} est un prélèvement fait entre 2000 et 2009, de la surface à 30 cm. Plus ${enVolume ? "la coulée est large" : "il est large"}, plus la terre contient ${deMetal(m)}. ${enVolume ? "Brillant" : "Clair"} : plus que d'ordinaire dans la région. La roche seule peut l'expliquer : ce n'est pas toujours une pollution.${fin}`;
        legende = { stops: [], gauche: "", droite: "", paliers: [{ couleur: m.vif, mot: "au-dessus de l'ordinaire", seuil: "" }, { couleur: m.terne, mot: "ordinaire", seuil: "" }] };
        if (d && !isAbsent(d)) {
          const b = bilanMetal(d, m.id);
          chiffre = {
            valeur: b.forts.toLocaleString("fr-FR"),
            unite: "prélèvements au-dessus de l'ordinaire",
            contexte: `sur ${b.compares.toLocaleString("fr-FR")} comparés à leur région. La moitié des sols contiennent moins de ${fmtTeneur(b.mediane)} mg/kg ; le maximum relevé est ${fmtTeneur(b.tete[0].surf)}.`,
          };
        }
      } else if (isEvolution(terrKey)) {
        const d = terrData["carte/evolution"];
        const nap = terrKey === "evolution-nap";
        titre = "Côté pile, côté face";
        codage = enVolume
          ? `La France cousue de sequins, un tous les 10 km. Couché vers le bas et bleu-vert : les nitrates ont baissé. Couché vers le haut et rouge : ils ont monté. Debout et doré : presque rien n'a bougé. Tissu nu : pas assez de points suivis. En approchant, chaque point de mesure a son sequin.${fin}`
          : `Un disque par point de mesure suivi depuis 2000. Bleu-vert : les nitrates ont baissé. Rouge : ils ont monté. Doré : presque rien n'a bougé.${fin}`;
        const couleur = (v: number) => cssEcart(v, theme !== "papier");
        legende = { stops: [], gauche: "", droite: "", paliers: [{ couleur: couleur(-10), mot: "en baisse", seuil: "" }, { couleur: couleur(0), mot: "stable", seuil: "" }, { couleur: couleur(10), mot: "en hausse", seuil: "" }] };
        ligne = "Nitrates";
        if (d && !isAbsent(d)) {
          const b = bilanEvolution(d[milieuEvolution(terrKey)]);
          ligne = `Nitrates · ${periodes(d)}`;
          chiffre = {
            valeur: `${Math.round((100 * b.baisse) / b.n)} %`,
            unite: `des points suivis ${nap ? "dans les nappes" : "en rivière"} ont baissé`,
            contexte: `et ${Math.round((100 * b.hausse) / b.n)} % ont monté, sur ${b.n.toLocaleString("fr-FR")}. Les autres ont changé de moins de 2 mg par litre.`,
          };
        }
      } else if (terrKey === "radon" && terrData.radon) {
        const classes = Object.values(terrData.radon.v);
        const n3 = classes.filter((c) => c === 3).length;
        titre = "Le sol qui rayonne";
        ligne = "Potentiel radon · classement officiel";
        if (enVolume) {
          codage = `Le sol se soulève là où la roche peut dégager du radon : trois hauteurs, une par classe officielle, sous le vrai relief amplifié. C'est un potentiel, pas une mesure dans les logements.${fin}`;
          const mots = ["faible", "faible, mais failles", "significatif"];
          legende = { stops: [], gauche: "", droite: "", paliers: RADON_SOCLE[theme === "papier" ? "papier" : "sombre"].map((couleur, i) => ({ couleur, mot: mots[i], seuil: "" })) };
        }
        chiffre = {
          valeur: n3.toLocaleString("fr-FR"),
          unite: "communes en potentiel significatif",
          contexte: `soit ${Math.round((100 * n3) / classes.length)} % des communes, surtout en Bretagne, dans le Massif central, les Vosges et en Corse.`,
        };
      } else if (terrKey === "baignade" && terrData.baignade) {
        const iQ = terrData.baignade.columns.indexOf("qualite");
        const compte = [0, 0, 0, 0, 0];
        for (const r of terrData.baignade.rows) compte[Number(r[iQ])]++;
        titre = enVolume ? "Un collier de perles" : "Où l'on se baigne";
        ligne = `Eaux de baignade · ${terrData.baignade.classement ? `classement ${terrData.baignade.classement}` : "dernier classement publié"}`;
        if (enVolume) {
          codage = `Une perle par lieu de baignade contrôlé ; sa couleur est sa qualité, et les moins bonnes sont plus grosses. Les perles sont écartées pour rester visibles : en approchant, chaque site revient à sa place exacte.${fin}`;
          legende = {
            stops: [],
            gauche: "",
            droite: "",
            paliers: [4, 3, 2, 1, 0].map((q) => ({ couleur: q ? BAIGNADE_Q[q].color : "#F4F1EA", mot: ["à classer", "insuf\u00adfisante", "suffisante", "bonne", "excellente"][q], seuil: "" })),
          };
        }
        chiffre = {
          valeur: compte[1].toLocaleString("fr-FR"),
          unite: "sites de qualité insuffisante",
          contexte: `sur ${terrData.baignade.rows.length.toLocaleString("fr-FR")} contrôlés, outre-mer compris ; ${compte[4].toLocaleString("fr-FR")} sont excellents.`,
        };
      } else if (terrKey === "littoral" && terrData.rocch && !isAbsent(terrData.rocch)) {
        const d = terrData.rocch;
        const points = d.rows.map((r) => ({ nom: r[1], part: rocchRatio(d, r[6]) })).filter((p) => p.part != null) as { nom: string; part: number }[];
        const haut = points.reduce((a, b) => (b.part > a.part ? b : a), points[0]);
        const over = points.filter((p) => p.part > 1).length;
        titre = enVolume ? "Le littoral en éprouvettes" : "Ce que filtrent les coquillages";
        ligne = `Cadmium et plomb · coquillages ${d.annees[0]}-${d.annees[d.annees.length - 1]}`;
        if (enVolume) {
          codage = `Le haut du verre est le maximum autorisé pour la vente, le niveau est la mesure : cadmium ou plomb, le plus proche de son maximum. Le mercure est laissé de côté, son unité publiée étant ambiguë.${fin}`;
          legende = {
            stops: [],
            gauche: "",
            droite: "",
            paliers: ROCCH_CLASSES.slice(0, over ? 6 : 5).map((k, i) => ({ couleur: k.color, mot: "", seuil: i ? `${Math.round(ROCCH_CLASSES[i - 1].max * 100)}\u00a0%` : "" })),
          };
        }
        if (haut)
          chiffre = {
            valeur: over ? over.toLocaleString("fr-FR") : `${Math.round(haut.part * 100)}\u00a0%`,
            unite: over ? "points au-dessus du maximum" : "du maximum, au point le plus chargé",
            contexte: over ? `sur ${points.length} comparables.` : `${haut.nom} ; aucun dépassement sur ${points.length} points comparables.`,
          };
      } else if (terrKey === "plages" && terrData.plages) {
        const d = terrData.plages;
        const b = bilanPlages(d);
        titre = enVolume ? "Ce que la mer nous rend" : "Les déchets des plages";
        ligne = `Relevés du Cedre et partenaires · ${d.annees[0]}-${d.annees[1]}`;
        if (enVolume) {
          codage = `Devant chaque plage flotte ce qu'on y trouve : un objet vaut ${d.seuil} déchets pour 100 m, soit la valeur seuil européenne. Une plage en bon état n'en aurait qu'un. Les objets sont écartés vers le large pour rester visibles ; un cordage les relie à leur plage.${fin}`;
          legende = { stops: [], gauche: "", droite: "", paliers: d.categories.filter((c) => c !== "coton" && c !== "megot" && c !== "autre").map((c) => ({ couleur: OBJETS[c].color, mot: OBJETS[c].court, seuil: "" })) };
        }
        chiffre = {
          valeur: Math.round(b.mediane).toLocaleString("fr-FR"),
          unite: "déchets pour 100 m de plage",
          contexte: `relevé médian de ${b.plages} plages suivies en métropole ; ${b.sous ? b.sous : "aucune"} sous la valeur seuil de ${d.seuil}.`,
        };
      } else if (terrKey === "steu" && terrData.steu) {
        const d = terrData.steu;
        const etats = d.rows.map((_, i) => steuEtat(ligneSteu(d, i)));
        const non = etats.filter((e) => e === 1 || e === 2).length;
        titre = enVolume ? "Que rejettent nos stations d'épuration ?" : "L'eau rendue aux rivières";
        ligne = `Conformité des rejets · ${d.annee}`;
        if (enVolume) {
          codage = `Un bassin par station de 2 000 équivalents-habitants et plus ; son volume suit la pollution reçue, son eau l'avis de l'État. « Non conforme » peut aussi vouloir dire suivi incomplet. Les bassins sont écartés pour rester visibles : en approchant, chacun revient à sa place exacte.${fin}`;
          legende = { stops: [], gauche: "", droite: "", paliers: STEU_ETATS.map((e) => ({ couleur: e.color, mot: e.mot, seuil: "" })) };
        }
        chiffre = {
          valeur: non.toLocaleString("fr-FR"),
          unite: `stations non conformes en ${d.annee}`,
          contexte: `sur ${d.rows.length.toLocaleString("fr-FR")}, outre-mer compris ; ${etats.filter((e) => e === 2).length.toLocaleString("fr-FR")} l'étaient déjà l'année d'avant.`,
        };
      } else if (terrKey === "navires" && terrData.navires) {
        const d = terrData.navires;
        titre = enVolume ? "Le filet des navires" : "L'air au-dessus de la mer";
        ligne = `NOx · tonnes par km² · estimation ${d.annee}`;
        if (enVolume) {
          codage = `Plus une corde est épaisse et sombre, plus les navires qui passent là rejettent d'oxydes d'azote. La ligne à flotteurs suit la limite des eaux françaises. En approchant, le filet se resserre jusqu'aux mailles de l'inventaire. La place des routes est celle de ${d.annee_routes}.${fin}`;
          if (theme !== "papier") codage = codage.replace("épaisse et sombre", "épaisse et claire");
          legende = { stops: [], gauche: "", droite: "", paliers: paliersAPlat("navires", terrData)! };
        }
        chiffre = {
          valeur: `${(Math.round(total(d, "nox") / 1000) * 1000).toLocaleString("fr-FR")} t`,
          unite: `d'oxydes d'azote en ${d.annee}`,
          contexte: "dans les eaux de métropole : une estimation, pas une mesure.",
        };
      } else if (terrKey === "medicaments" && terrData.medicaments) {
        const d = terrData.medicaments;
        const [iN, iP] = ["n8", "parts"].map((c) => d.columns.indexOf(c));
        const l = d.rows.filter((r) => r[iN] != null);
        const avec = l.filter((r) => (r[iP] as number[]).some((p) => p > 0)).length;
        titre = enVolume ? "Ce que nos rivières avalent" : "Des médicaments dans les rivières";
        ligne = "Huit médicaments cherchés partout";
        if (enVolume) {
          codage = `Chaque bulle couvre 34 × 25 km. La couleur de la gélule dit combien des huit médicaments on trouve par prélèvement, sa taille leur quantité. Bulle vide : le plus souvent rien. Bulle opaque : analyses trop peu sensibles pour comparer. En approchant, chaque point de mesure a sa plaquette, une bulle par médicament.${fin}`;
          legende = { stops: [], gauche: "", droite: "", paliers: paliersMedic() };
        }
        chiffre = {
          valeur: `${Math.round((100 * avec) / l.length)}\u00a0%`,
          unite: "des points de mesure ont au moins un médicament",
          contexte: `sur ${l.length.toLocaleString("fr-FR")} comparables ; huit cherchés, du diabète à la douleur.`,
        };
      } else if (terrKey === "mines" && terrData.mines) {
        const d = terrData.mines;
        const graves = d.secteurs.rows.filter((s) => s[9] === "D" || s[9] === "E");
        titre = enVolume ? "Ce que la mine a laissé" : "Les anciennes mines";
        ligne = `Titres expirés, déchets classés · état ${d.secteurs.etat}`;
        if (enVolume) {
          codage = `La roche s'ouvre dans le contour de chaque titre minier expiré, remplie des cristaux de son minerai. Les grandes gerbes sont les secteurs de déchets miniers classés par l'État, plus longues quand le risque possible est plus élevé ; le vert acide, les anciens sites d'uranium. Un risque possible n'est pas une pollution mesurée.${fin}`;
          legende = { stops: [], gauche: "", droite: "", paliers: paliersAPlat("mines", terrData)! };
        }
        chiffre = {
          valeur: String(graves.length),
          unite: "secteurs de déchets miniers à risque potentiel élevé",
          contexte: `sur ${d.secteurs.rows.length} classés ; l'état des milieux a été étudié sur place dans ${graves.filter((s) => s[11]).length}. Autour, ${d.titres.rows.length.toLocaleString("fr-FR")} titres miniers expirés couvrent ${d.part.toLocaleString("fr-FR")} % du pays.`,
        };
      } else if (terrKey === "niveau" && terrData.niveau_vie) {
        const d = terrData.niveau_vie;
        const p = partsNiveau(d);
        const pc = (v: number) => Math.round(v * 100);
        titre = "Qui vit à côté des usines ?";
        ligne = "Niveau de vie, air et sites Seveso";
        if (enVolume) {
          codage = `Une maison par commune ; de loin, une maison réunit la plus peuplée et ses voisines. Le toit dit le niveau de vie, le sol gris un air au-dessus du repère de l'OMS, la cheminée un site Seveso à moins de 5 km de la mairie.${fin}`;
          maisons = { bornes: d.bornes, clair: theme === "papier" };
        } else codage = "Niveau de vie médian de chaque commune, en cinq groupes qui comptent chacun un cinquième des habitants. Survolez une commune pour son air et ses sites Seveso.";
        chiffre = {
          valeur: `${pc(p[0].usine)}\u00a0%`,
          unite: "des plus modestes près d'un site Seveso",
          contexte: `contre ${pc(p[4].usine)} % des plus aisés. À la campagne, l'écart s'inverse. Un lien ne dit pas la cause.`,
        };
      } else if (terrKey === "algues" && terrData.algues) {
        const { serie, rows, periode } = terrData.algues;
        const n = serie.annees.length - 1;
        titre = "Où s'échouent les algues vertes ?";
        ligne = `Bretagne · moyenne ${periode[0]}-${periode[1]}`;
        if (enVolume) {
          codage = `Une feuille d'ulve par secteur suivi, reliée à son embouchure : son aire est ${ALGUES_FACTEUR} fois la surface échouée. Le long des rivières, la couleur suit les nitrates, du bleu au rouge. Plages et vasières ne sont pas mesurées de la même façon.${fin}`;
          legende = { stops: [], gauche: "", droite: "", paliers: Object.values(ALGUES_MILIEUX).map((m) => ({ couleur: m.color, mot: m.mot, seuil: "" })) };
        }
        chiffre = {
          valeur: Math.round(serie.vasieres[n]).toLocaleString("fr-FR"),
          unite: `hectares d'algues dans les vasières en ${serie.annees[n]}`,
          contexte: `au plus fort de l'année, et ${Math.round(serie.plages[n]).toLocaleString("fr-FR")} ha en moyenne sur les plages. ${rows.length} secteurs sont chiffrés un par un.`,
        };
      } else if (terrKey === "radio" && terrData.radio) {
        const d = terrData.radio;
        const l = d.rows.map((_, i) => ligneRadio(d, i));
        const comparables = l.filter((b) => radioSol(b) != null).sort((a, b) => a.med! - b.med!);
        titre = "La radioactivité de tous les jours";
        ligne = "Balises du réseau d'alerte Téléray";
        codage = enVolume
          ? `Une gerbe par balise, une trace par nanosievert par heure : bleue si elle tombe du ciel (part estimée), chaude si elle vient surtout du sol. C'est le niveau habituel, presque partout naturel, pas une pollution. Les perles grises ne se comparent pas aux autres. Les gerbes sont écartées : en approchant, chacune revient à sa place.${fin}`
          : `Un disque par balise ; sa couleur dit ce qui vient surtout du sol, une fois retirée la part estimée du ciel. C'est le niveau habituel, presque partout naturel, pas une pollution. Les disques gris ne se comparent pas aux autres.${fin}`;
        if (enVolume) legende = { stops: [], gauche: "", droite: "", paliers: [{ couleur: RADIO_RAMPE.ciel, mot: "ciel", seuil: "" }, ...paliersAPlat("radio", terrData)!] };
        if (comparables.length)
          chiffre = {
            valeur: String(Math.round(comparables[Math.floor(comparables.length / 2)].med!)),
            unite: "nSv/h, la balise du milieu",
            contexte: `de ${Math.round(comparables[0].med!)} à ${Math.round(comparables[comparables.length - 1].med!)} selon les lieux, sur ${comparables.length} balises comparables, outre-mer compris.`,
          };
      } else if (terrKey === "nitrates" && terrData.nitrates_zv && !isAbsent(terrData.nitrates_zv)) {
        const { km2 } = terrData.nitrates_zv;
        titre = "La terre sous surveillance";
        ligne = "Zones vulnérables aux nitrates · délimitation en vigueur";
        if (enVolume) {
          codage = `Le plateau couleur de blé réunit les zones où l'épandage d'engrais est encadré. C'est un classement, pas une mesure de nitrates ; les sillons sont un motif, pas des parcelles.${fin}`;
          legende = {
            stops: [],
            gauche: "",
            droite: "",
            paliers: [
              { couleur: theme === "papier" ? "#C9A24C" : "#A67F3A", mot: "zone vulnérable", seuil: "" },
              { couleur: theme === "papier" ? "#F0ECE2" : "#46536F", mot: "hors zone", seuil: "" },
            ],
          };
        }
        chiffre = {
          valeur: `${(Math.round(km2 / 1000) * 1000).toLocaleString("fr-FR")} km²`,
          unite: "classés vulnérables",
          contexte: `soit environ ${Math.round((km2 / 543940) * 100)} % de la métropole.`,
        };
      } else if (terrKey === "casias" && terrData.casias) {
        const { total, v } = terrData.casias;
        const l = Object.values(v).filter(([n, , km2]) => n > 0 && km2 > 0).sort((a, b) => b[0] / b[2] - a[0] / a[2]);
        const surface = Object.values(v).reduce((s, r) => s + (r[2] || 0), 0);
        const tous = l.reduce((s, r) => s + r[0], 0);
        let [n, km2] = [0, 0];
        for (const r of l) {
          if (n >= tous / 2) break;
          n += r[0];
          km2 += r[2];
        }
        titre = enVolume ? "La rouille du passé" : "Les anciens sites industriels";
        ligne = "Inventaire CASIAS · sites recensés";
        if (enVolume) {
          codage = `La tôle rouille là où l'industrie s'est installée : plus une commune compte d'anciens sites au km², plus la rouille la couvre. La forme des taches est un dessin. Chaque rivet est un secteur où une étude de sol est obligatoire avant de construire. Ancien site ne veut pas dire sol pollué.${fin}`;
          const c = ROUILLES[theme === "papier" ? "papier" : "sombre"];
          legende = { stops: [], gauche: "", droite: "", paliers: c.map((couleur, i) => ({ couleur, mot: "", seuil: i ? ["0,1", "0,5", "2", "6", "20"][i - 1] : "" })) };
        }
        chiffre = {
          valeur: `${((100 * km2) / surface).toLocaleString("fr-FR", { maximumFractionDigits: 1 })}\u00a0%`,
          unite: "du territoire porte la moitié des sites",
          contexte: `sur ${total.toLocaleString("fr-FR")} anciens sites industriels et de services recensés.`,
        };
      } else if (terrKey === "x-pest" && enVolume) {
        const b = bivariate("x-pest", terrData);
        titre = "Ce que l'on verse, ce que l'on boit";
        ligne = "Pesticides achetés × pesticides au robinet";
        codage = `Une étoffe : les fils verticaux sont les pesticides achetés, les fils horizontaux ceux retrouvés au robinet. Plus un fil est épais et vif, plus la mesure est forte ; pas de fil horizontal, pas d'analyse. En approchant, l'étoffe se resserre. L'eau peut venir d'ailleurs : un lien visible n'est pas une preuve.${fin}`;
        if (b) {
          const part = (x: number) => (100 * b.counts[2][x]) / b.counts.reduce((s, l) => s + l[x], 0);
          chiffre = {
            valeur: `${part(2).toLocaleString("fr-FR", { maximumFractionDigits: 0 })}\u00a0%`,
            unite: "au-dessus de la limite là où l'on achète le plus",
            contexte: `au moins une fois en un an, contre ${part(0).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} % des communes là où l'on achète le moins.`,
          };
        }
        const f = FILS[theme === "papier" ? "papier" : "sombre"];
        legende = {
          stops: [],
          gauche: "",
          droite: "",
          paliers: [
            { couleur: f.chaine[1], mot: "peu d'achats", seuil: "" },
            { couleur: f.chaine[3], mot: "beaucoup", seuil: "" },
            { couleur: f.trame[1], mot: "peu au robinet", seuil: "" },
            { couleur: f.trame[3], mot: "à la limite", seuil: "" },
          ],
        };
      } else if (terrKey === "lumiere-ext" && enVolume && lum && !isAbsent(lum)) {
        const { pratiques } = lum.france;
        titre = "Éteindre, trou par trou";
        ligne = `Éclairage public · ${lum.annees[0]}-${lum.annees[lum.annees.length - 1]}`;
        codage = `Un trou par commune, grand comme sa lumière d'il y a dix ans ; un cache bouche la part disparue depuis. La couleur dit ce qu'elle a fait de ses rues. De loin, les trous trop serrés s'écartent ; en approchant, chacun revient à sa place.${fin}`;
        chiffre = {
          valeur: (pratiques.E ?? 0).toLocaleString("fr-FR"),
          unite: "communes éteignent leurs rues en cœur de nuit",
          contexte: `${(pratiques.A ?? 0).toLocaleString("fr-FR")} ont éteint, puis rallumé.`,
        };
        legende = { stops: [], gauche: "", droite: "", paliers: Object.values(LUEURS).map((l) => ({ couleur: l[theme === "papier" ? "papier" : "sombre"], mot: l.mot, seuil: "" })) };
      } else if (isBruit(terrKey) && terrData.bruit && !isAbsent(terrData.bruit)) {
        const c = bruitClasses(terrKey);
        const km2 = terrData.bruit.km2[BRUIT_TUILES[terrKey]];
        chiffre = {
          valeur: Math.round(km2[c[0].cle]).toLocaleString("fr-FR"),
          unite: "km² exposés",
          contexte: `à ${c[0].cle} dB ou plus ${isBruitNuit(terrKey) ? "la nuit" : "en moyenne sur 24 heures"}, dont ${Math.round(km2[c[2].cle]).toLocaleString("fr-FR")} km² à ${c[2].cle} dB ou plus.`,
        };
        legende = {
          stops: [],
          gauche: "",
          droite: "",
          paliers: c.map((x, i) => ({ couleur: x.color, mot: "", seuil: i ? `${x.cle} dB` : "" })),
        };
      } else if (terrKey === "lumiere" && lum && !isAbsent(lum)) {
        const { pratiques } = lum.france;
        const evol = lum.france.evol ?? 0;
        titre = "La nuit revient";
        ligne = `Lumière vers le ciel · ${lum.annees[0]}-${lum.annees[lum.annees.length - 1]}`;
        if (surFondDuSite) codage = `En or, la lumière qui reste ; en bleu, celle qui s'est éteinte depuis ${lum.annees[0]}.${fin}`;
        chiffre = {
          valeur: `${evol > 0 ? "+" : "−"}${Math.abs(evol)}\u00a0%`,
          unite: `de lumière depuis ${lum.annees[0]}`,
          contexte: `${(pratiques.E ?? 0).toLocaleString("fr-FR")} communes éteignent leurs rues en cœur de nuit.`,
        };
        if (surFondDuSite)
          legende = {
            stops: [],
            gauche: "",
            droite: "",
            paliers: [
              { couleur: "#F6C65C", mot: "allumé", seuil: "" },
              { couleur: "#4C7BD9", mot: "éteint depuis", seuil: "" },
            ],
          };
      }
    }
    // de quand datent les données, quand la ligne ne le dit pas déjà
    const date =
      mode === "eau"
        ? periodeAnalyses(ensemble ? robinet : eau, waterKey)
        : mode === "rivieres"
          ? moisOn && mois
            ? null
            : periodeAnalyses(rivData, rivKey)
          : mode === "industrie"
            ? billes && lesAccidents
              ? dateAria(lesAccidents)
              : formeSites && inventaire
                ? `Inventaire relevé le ${new Date(inventaire).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Paris" })}`
              : indus && `Déclarations ${indus.annee}`
            : mode === "territoire"
              ? dateTerritoire(terrKey, terrData)
              : null;
    return {
      date,
      surtitre: atmoVu ? "Air · indice officiel" : nh3Vu ? "Air · émissions agricoles" : azVu ? "Air · retombées" : moulinsVus ? "Air · pesticides" : feuxVu ? "Air · feux de forêt" : surtitre,
      titre,
      ligne,
      codage,
      chiffre,
      legende,
      gouttes,
      ballon,
      maisons,
      parts,
      aide: aplat ? "glisser : déplacer · clic droit : incliner · clic : la fiche" : "glisser : déplacer · molette : zoomer · clic : la fiche du lieu",
    };
  }, [mode, milieu, scale, relief, ensemble, ensembleStats, waterKey, airGrid, timeIdx, airKey, airTop, waterStats, rivKey, rivStats, indusKey, indusStats, terrKey, terrData, surFondDuSite, enVolume, formeSites, solsLus, plastLu, inventaire, gesPres, showSat, sat, satTop, atmoVu, nh3Vu, azVu, moulinsVus, feuxVu, aPlat, forme, pollens, pollenSel, saison, moisOn, mois, moisIdx, encres, theme, billes, dechets, usines, usinesPesees, lesAccidents, robinet, eau, rivData, indus]);

  const terrVue = mode === "territoire" || calques.includes("territoire");
  const releveTrouve = useMemo(() => {
    if (!releve) return null;
    // une fiche ne vaut que sur la carte qui montre son point
    const nap = RIVER[rivKey].milieu === "nap";
    const visible = releve.quoi === "ammoniac" ? !!nh3Vu : releve.quoi === "azote" ? !!azVu : releve.quoi === "pesticides-air" ? !!moulinsVus : releve.quoi === "nappe" || releve.quoi === "masse" ? rivMilieu === "nap" && nap : releve.quoi === "riviere" ? rivMilieu === "riv" && !nap : releve.quoi === "dechets" ? dechets : releve.quoi === "usine" ? !!usines : terrVue && (terrKey === releve.quoi || (releve.quoi === "metaux" && isMetal(terrKey)) || (releve.quoi === "evolution" && isEvolution(terrKey)));
    const vu = visible ? trouver(releve, { terr: terrData, eaux: rivData, masses, air: moulinsVus, nh3: nh3Vu, azote: azVu, indus }) : null;
    const evol = terrData["carte/evolution"];
    // rivières et nappes partagent leur fichier, pas leur carte
    return vu && releve.quoi === "evolution" && evol && !isAbsent(evol) && vu.ligne < evol.rivieres.length !== (terrKey === "evolution") ? null : vu;
  }, [releve, nh3Vu, azVu, moulinsVus, terrVue, terrKey, terrData, rivMilieu, rivKey, rivData, dechets, usines, indus, masses]);
  const feuOuvert = feuxVu && releve?.quoi === "feu" ? (feuxVu.data.feux.find((f) => String(f.id) === releve.cle) ?? null) : null;
  const releveFeu = !!feuOuvert;
  const feuxDate = feux.date;
  const fiche = !!place || !!releveTrouve || releveFeu;
  // la fiche d'un point suit ses seules coordonnées : des données qui finissent de charger ne relancent pas le vol
  const { lon: lonReleve, lat: latReleve } = releveTrouve ?? feuOuvert ?? {};
  const nappeEntiere = releve?.quoi === "masse"; // une nappe s'étend loin : le vol ne plonge pas sur le point cliqué
  // un bouquet de département n'existe que de loin : on ne s'en approche pas au point de le perdre
  const zoomMin = releveTrouve?.zoomMin;
  const zoomReleve = releve?.quoi === "ges" && releve.cle.length !== 9 ? ZOOM_EPCI - 0.4 : undefined;
  const lieuGrand = useMemo(() => {
    if (grand == null || mode !== "industrie" || !showAccidents || !accidents || !("rows" in accidents)) return null;
    const [a, lon, lat] = ["aria", "lon", "lat"].map((c) => accidents.columns.indexOf(c));
    const r = accidents.rows.find((x) => x[a] === grand);
    return r ? { lon: r[lon] as number, lat: r[lat] as number } : null;
  }, [grand, mode, showAccidents, accidents]);
  const repere = useMemo(() => place ?? (lonReleve == null || latReleve == null ? lieuGrand : { lon: lonReleve, lat: latReleve, zoom: zoomReleve, zoomMin: nappeEntiere ? 7.2 : zoomMin }), [place, lonReleve, latReleve, zoomReleve, zoomMin, nappeEntiere, lieuGrand]);
  const lecture = useCallback((insee: string, lieu: { lon: number; lat: number }) => (terrVue ? lectureCommune(terrKey, terrData, insee, lieu) : null), [terrVue, terrKey, terrData]);
  const fermerReleve = useCallback(() => {
    setReleve(null);
    if (!retourAutour.current) return;
    setPlace(retourAutour.current);
    setAutourOn(true);
    retourAutour.current = null;
  }, [setPlace, setReleve, setAutourOn]);
  const fermerPlace = useCallback(() => {
    setPlace(null);
    setAutourOn(false);
    setAutourChoisi(null);
  }, [setPlace, setAutourOn, setAutourChoisi]);
  useEffect(() => {
    if (!autourOn || !place) return;
    let vivant = true;
    lireAutour(place.lat, place.lon)
      .then((cases) => vivant && setCasesAutour({ place, cases }))
      .catch(() => vivant && setCasesAutour({ place, cases: null }));
    return () => {
      vivant = false;
    };
  }, [autourOn, place, essaiAutour]);
  const environs = useMemo(() => {
    if (!autourOn || !place) return null;
    const lu = casesAutour?.place === place ? casesAutour : null;
    return { etat: !lu ? ("charge" as const) : lu.cases ? ("ok" as const) : ("erreur" as const), ...autourDe(place, rayon, lu?.cases ?? []) };
  }, [autourOn, place, rayon, casesAutour]);
  const autourCarte = useMemo(
    () => (environs && place ? { lat: place.lat, lon: place.lon, rayon, choisi: autourChoisi, points: environs.points.filter((p) => !catsMasquees.includes(p.cat)) } : null),
    [environs, place, rayon, autourChoisi, catsMasquees],
  );
  const ouvrirReleve = (r: Releve, polluant?: RiverKey) => {
    if (r.quoi === "feu") return; // les feux ne sont pas dans « Autour de chez moi »
    retourAutour.current = place;
    // la fiche d'un relevé s'ouvre sur la carte qui montre son point
    if (r.quoi === "riviere" || r.quoi === "nappe" || r.quoi === "masse") {
      setMode("rivieres");
      setMilieu(r.quoi === "riviere" ? "riv" : "nap");
      if (polluant) setRivKey(polluant);
    } else if (r.quoi === "pesticides-air") {
      setMode("air");
      setScale("points");
      setShowAtmo(false);
      setShowSat(false);
      setShowFeux(false);
      setShowNh3(false);
      setShowAzote(false);
      setShowMoulins(true);
    } else if (r.quoi === "dechets") {
      setMode("industrie");
      setScale(null);
      setCalques([]);
      setBillesSel(false);
      setUsinesSel(null);
      setFormeSel(null);
      setDechetsSel(true);
    } else if (r.quoi === "usine") {
      setMode("industrie");
      setScale(null);
      setCalques([]);
      setBillesSel(false);
      setDechetsSel(false);
      setFormeSel(null);
      setUsinesSel((u) => u ?? "poids");
    } else if (r.quoi !== "ammoniac" && r.quoi !== "azote") {
      setMode("territoire");
      setTerrKey(r.quoi);
    }
    setPlace(null);
    setAutourOn(false);
    setReleve(r);
  };
  const onReleve = useCallback((r: Releve) => {
    setPlace(null);
    setGrand(null);
    setAutourOn(false);
    retourAutour.current = null;
    // un second clic sur le même point referme sa fiche
    setReleve((avant) => (avant && releveVersParam(avant) === releveVersParam(r) ? null : r));
    if (window.innerWidth < 640) setPanelOpen(false);
  }, [setPlace, setReleve, setAutourOn, setGrand]);
  const onPick = useCallback((p: Place) => {
    setReleve(null);
    setGrand(null);
    setPlace(p);
    retourAutour.current = null;
    setAutourChoisi(null);
    setAideAutour(false);
    if (p.adresse || p.appareil) setAutourOn(true);
    // sur mobile, on replie le panneau pour laisser la place à la fiche
    if (window.innerWidth < 640) setPanelOpen(false);
  }, [setPlace, setReleve, setAutourOn, setAutourChoisi, setAideAutour, setGrand]);

  // Lien partageable : ?lat=…&lon=…&lieu=…&vue=eau&p=pfas
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const lat = parseFloat(q.get("lat") ?? "");
    const lon = parseFloat(q.get("lon") ?? "");
    const vue = q.get("vue");
    const p = q.get("p");
    const t = setTimeout(() => {
      urlReady.current = true;
      if (vue === "eau" || vue === "air" || vue === "industrie" || vue === "rivieres" || vue === "territoire") setMode(vue);
      // anciens liens : ni les avions ni les industries n'ont de données ouvertes pour tout le pays
      if ((p === "bruit-ind" || p === "bruit-air") && vue === "territoire") setTerrKey("bruit");
      if (p && p in TERR && vue === "territoire") setTerrKey(p as TerrKey);
      if (vue === "nappes") {
        setMode("rivieres");
        setMilieu("nap");
        setRivKey(p && p in RIVER && RIVER[p as RiverKey].milieu === "nap" ? (p as RiverKey) : "nno3");
      }
      if (q.get("parcs") === "1") setShowParcs(true);
      try {
        setAPlatState(q.get("plat") === "1" || !!localStorage.getItem(PLAT_KEY));
      } catch {}
      if (q.get("atmo") === "1") setShowAtmo(true);
      else if (q.get("nh3") === "1") setShowNh3(true);
      else if (q.get("azote") === "1") setShowAzote(true);
      else if (q.get("moulins") === "1") setShowMoulins(true);
      else if (q.get("feux") === "1") {
        setShowFeux(true);
        const jour = q.get("jour");
        if (jour && /^\d{4}-\d\d-\d\d$/.test(jour)) feux.choisir(jour);
      } else if (q.get("sat") === "1") setShowSat(true);
      if (q.get("anim") === "1") setAnim(true);
      const ech = q.get("echelle");
      if (ech === "dep" || ech === "reg" || ech === "hex" || ech === "tiles" || ech === "rubans" || ech === "bassins" || ech === "communes" || ech === "champ" || ech === "creux" || ech === "puits" || ech === "masses" || ech === "gouttes" || ech === "points") setScale(ech);
      if (p && p in RIVER && vue === "rivieres" && !RIVER[p as RiverKey].milieu) setRivKey(p as RiverKey);
      if (p && p in INDUS && vue === "industrie") setIndusKey(p as IndusKey);
      if (p && p in AIR) {
        setAirKey(p as AirKey);
        setPollensTous(false);
      }
      if (p === "pollens" && vue === "air") setAirKey("grass_pollen");
      if (p && p in EAU && vue === "eau") {
        setWaterKey(p as EauKey);
        setTrois(false);
      }
      // couches superposées : c=eau:pfas,industrie:nox (le polluant de la vue principale l'emporte)
      const cs = calquesFromParam(q.get("c"));
      if (cs.length) {
        const vueEaux = vue === "rivieres" || vue === "nappes";
        for (const [c, k] of cs) {
          if (c === vue || (vueEaux && (c === "rivieres" || c === "nappes"))) continue;
          const ok = cleValide(c, k);
          if (c === "air" && ok) setAirKey(k as AirKey);
          if (c === "eau" && ok) setWaterKey(k as EauKey);
          if (c === "industrie" && ok) setIndusKey(k as IndusKey);
          if (c === "territoire" && ok) setTerrKey(k as TerrKey);
          if (c === "rivieres" || c === "nappes") {
            setMilieu(c === "nappes" ? "nap" : "riv");
            setRivKey(ok ? (k as RiverKey) : riverKeys(c === "nappes" ? "nap" : "riv")[0]);
          }
        }
        setCalques(cs.map(([c]) => c));
      }
      // mouvement réduit demandé par le système : pas de particules ni de panaches animés
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        setShowWind(false);
        setShowPlumes(false);
      }
      try {
        // téléphone couché : le panneau prendrait presque toute la hauteur et la moitié de la largeur
        if (window.innerWidth >= 640 && (sessionStorage.getItem(MENU_KEY) || window.innerHeight < 480)) setMenuFerme(true);
      } catch {}
      if (Number.isFinite(lat) && Number.isFinite(lon))
        setPlace({ label: q.get("lieu") ?? "Lieu partagé", lat, lon, citycode: q.get("insee") ?? undefined });
      const r = rayonDepuisParam(q.get("r"));
      if (r) {
        setRayon(r);
        setAutourOn(true);
      }
      setAideAutour(q.get("autour") === "1");
      const fiche = releveDepuisParam(q.get("releve"));
      setReleve(fiche);
      if (vue === "industrie" && (q.get("dechets") === "1" || fiche?.quoi === "dechets")) setDechetsSel(true);
      else if (vue === "industrie") setUsinesSel(usinesDepuisParam(q.get("usines")) ?? (fiche?.quoi === "usine" ? "poids" : null));
      const fs = q.get("sites");
      if (vue === "industrie" && (fs === "buvard" || fs === "briques")) setFormeSel(fs);
      const sq = siteFromQuery(q);
      if (sq) setSite(sq);
      setLyon(coucheDepuisParam(q.get("lyon")));
    }, 0);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!urlReady.current) return;
    const q = new URLSearchParams();
    q.set("vue", mode === "rivieres" && milieu === "nap" ? "nappes" : mode);
    q.set("p", mode === "air" ? (pollenOn && pollensTous ? "pollens" : airKey) : ensemble ? "tous" : mode === "eau" ? waterKey : mode === "rivieres" ? rivKey : mode === "territoire" ? terrKey : indusKey);
    if (scale !== defaultScale) q.set("echelle", scale);
    if (showParcs) q.set("parcs", "1");
    if ((platOk || lyon) && aPlat) q.set("plat", "1");
    if (lyon) q.set("lyon", lyon);
    if (dechets) q.set("dechets", "1");
    if (usines) q.set("usines", usines);
    if (formeSites) q.set("sites", formeSites);
    if (showSat && mode === "air") q.set("sat", "1");
    if (showAtmo && mode === "air") q.set("atmo", "1");
    if (showNh3 && mode === "air") q.set("nh3", "1");
    if (showAzote && mode === "air") q.set("azote", "1");
    if (showMoulins && mode === "air") q.set("moulins", "1");
    if (showFeux && mode === "air") {
      q.set("feux", "1");
      if (feuxDate) q.set("jour", feuxDate);
    }
    // la position de l'appareil ne s'écrit nulle part : ni dans l'adresse de la page, ni dans le retour à la carte
    if (place && !place.appareil) {
      if (autourOn) q.set("r", String(rayon));
      q.set("lat", place.lat.toFixed(5));
      q.set("lon", place.lon.toFixed(5));
      q.set("lieu", place.label);
      if (place.citycode) q.set("insee", place.citycode);
    }
    if ((releveTrouve || releveFeu) && releve) q.set("releve", releveVersParam(releve));
    if (calquesParam) q.set("c", calquesParam);
    if (site) siteToQuery(site, q);
    // le mode animation écrit ses propres réglages dans l'adresse : on les garde
    if (anim) {
      const cur = new URLSearchParams(window.location.search);
      for (const k of ["anim", "zone", "pol", "focus", "de", "a"]) {
        const v = cur.get(k);
        if (v) q.set(k, v);
      }
    }
    window.history.replaceState(null, "", `?${q}`);
<<<<<<< HEAD
    compterCarte(q.get("vue") ?? "", showAtmo && mode === "air" ? "atmo" : showNh3 && mode === "air" ? "ammoniac" : showAzote && mode === "air" ? "azote" : showMoulins && mode === "air" ? "pesticides-air" : showFeux && mode === "air" ? "feux" : (q.get("p") ?? ""));
=======
    compterCarte(q.get("vue") ?? "", lyon ? "lyon" : showAtmo && mode === "air" ? "atmo" : showNh3 && mode === "air" ? "ammoniac" : showMoulins && mode === "air" ? "pesticides-air" : showFeux && mode === "air" ? "feux" : (q.get("p") ?? ""));
>>>>>>> origin/main
    // les autres pages proposent « Retour à la carte » vers cette vue exacte
    try {
      sessionStorage.setItem(CARTE_KEY, JSON.stringify({ q: q.toString(), vue: q.get("vue"), lieu: place?.appareil ? undefined : place?.label }));
    } catch {}
<<<<<<< HEAD
  }, [mode, airKey, waterKey, ensemble, indusKey, rivKey, terrKey, place, autourOn, rayon, site, scale, defaultScale, showParcs, showSat, showAtmo, showNh3, showAzote, showMoulins, showFeux, feuxDate, calquesParam, anim, platOk, aPlat, dechets, usines, formeSites, pollenOn, pollensTous, releve, releveTrouve, releveFeu]);
=======
  }, [mode, airKey, waterKey, ensemble, indusKey, rivKey, terrKey, place, autourOn, rayon, site, scale, defaultScale, showParcs, showSat, showAtmo, showNh3, showMoulins, showFeux, feuxDate, calquesParam, anim, platOk, aPlat, dechets, usines, formeSites, pollenOn, pollensTous, releve, releveTrouve, releveFeu, lyon]);
>>>>>>> origin/main
  const a = AIR[airKey];
  const w = EAU[waterKey];
  const vueUrl = mode === "rivieres" && milieu === "nap" ? "nappes" : mode;
  const pUrl = mode === "air" ? airKey : mode === "eau" ? waterKey : mode === "rivieres" ? rivKey : mode === "territoire" ? terrKey : indusKey;

  const friseOuverte = !anim && (moisOn ? !!mois : !!feuxVu || (mode === "air" && !!airGrid && !showSat && !atmoVu && !nh3Vu && !azVu && !moulinsVus && forme !== "fleurs"));
  const friseVue = friseOuverte && !fiche;

  return (
    <main
      id="contenu"
      ref={mainRef}
      data-mode={mode === "rivieres" && milieu === "nap" ? "nappes" : mode}
      // avant la lecture du choix, <html> porte déjà le bon thème (script de l'en-tête)
      data-theme={encres ? themeVu : undefined}
      data-nuit={nuit || undefined}
      data-creux={surBloc(scale) || undefined}
      data-menu={menuFerme ? "ferme" : undefined}
      data-atmo={atmoVu || nh3Vu || azVu || feuxVu ? "" : undefined}
      data-moulins={moulinsVus ? "" : undefined}
      data-anim={anim ? "" : undefined}
      data-frise={friseVue ? "" : undefined}
      data-frise-lieu={friseOuverte && fiche ? "" : undefined}
      data-lieu={fiche ? "" : undefined}
      data-tuiles={scale === "tiles" ? "" : undefined}
      className="pp-app relative h-dvh w-full overflow-hidden bg-[var(--pp-bg)] text-white"
    >
      <PollutionMap
        mode={mode}
        airKey={airKey}
        airGrid={airCarte}
        zoneAir={zoneAir}
        timeIdx={timeIdx}
        waterKey={waterKey}
        eau={eau}
        robinet={robinet}
        ensemble={ensemble}
        onSansGouttes={() => setSansGouttes(true)}
        onSansMetal={() => setSansMetal(true)}
        onSansSequins={() => setSansSequins(true)}
        place={place}
        onPick={onPick}
        onUnpick={() => {
          fermerPlace();
          setReleve(null);
          setGrand(null);
          retourAutour.current = null;
        }}
        autour={autourCarte}
        onAutour={setAutourChoisi}
        onReleve={onReleve}
        onGesPres={setGesPres}
        repere={repere}
        masses={masses}
        menuFerme={menuFerme}
        pleinEcran={pleinEcran}
        onPleinEcran={basculerPlein}
        onSite={setSite}
        stations={stations}
        indus={indus}
        indusKey={indusKey}
        riv={rivData}
        rivKey={rivKey}
        sols={sols}
        showSols={showSols}
        dc={dc}
        showDc={showDc}
        seveso={seveso && "rows" in seveso ? seveso : null}
        showSeveso={showSeveso}
        accidents={accidents && "rows" in accidents ? accidents : null}
        showAccidents={showAccidents}
        billes={billes}
        dechets={dechets}
        usines={usines}
        formeSites={formeSites}
        plastique={plastique && "rows" in plastique ? plastique : null}
        showPlast={showPlast}
        showPlastAcc={showPlastAcc}
        plastCats={plastCats}
        showWind={showWind}
        vagues={showWind || showPlumes}
        showPlumes={showPlumes && !showSpikes && !billes && !dechets && !usines && !formeSites}
        showSpikes={showSpikes && !billes && !dechets && !usines && !formeSites}
        scale={scale}
        rubans={rubans}
        reseau={reseau}
        coursSel={scale === "rubans" && mode === "rivieres" ? coursSel : null}
        onCours={(id) => setCoursSel((s) => (id === null || s?.id === id ? null : { id, bassin: s?.bassin ?? false }))}
        parcs={parcs}
        showParcs={showParcs}
        sat={satCarte}
        showSat={showSat}
        atmo={atmoCarte}
        onAtmoFail={() => setSansAtmo(true)}
        onLyon={mode === "air" && scale === "points" && !anim ? () => setLyon("air") : undefined}
        nh3={nh3Vu?.bache ?? null}
        onNh3Fail={() => setSansNh3(true)}
        azote={azVu?.lichens ?? null}
        onAzoteFail={() => setSansAzote(true)}
        moulins={moulinsCarte}
        onMoulinsFail={() => setSansMoulins(true)}
        feux={feuxVu}
        feuxPlat={aPlat}
        onFeuxFail={() => setSansFeux(true)}
        terrKey={terrKey}
        terrData={terrData}
        aPlat={aPlat || (sansMetal && isMetal(terrKey)) || (sansSequins && isEvolution(terrKey))}
        forme={forme}
        pollens={pollens}
        pollenSel={pollenSel}
        terrVals={terrVals}
        calques={calquesModes}
        fond={fond}
        onFond={setFond}
        relief={relief}
        annots={annots}
        coupe={coupe && coupe.pts.length ? { pts: coupe.pts, survol: coupeSurvol } : null}
      />
      <OutreMer
        hidden={fiche}
        onIci={setIci}
        note={
          ici && !anim && !site
            ? noteOutremer(ici, { mode, terrKey, airKey, pollen: !!AIR[airKey].pollen, sat: showSat, satMax: satLocal ? Math.max(...satLocal.values) : null, airLocal: !!zoneAir && !!airZones[zoneAir], atmo: !!atmoVu, nh3: !!nh3Vu, azote: !!azVu, moulins: moulinsVus ? moulinsVus.lieux : null, feux: !!feuxVu, rubans: scale === "rubans", stations: stationsIci(rivData, ici, rivKey), retard: periodeEnRetard(rivData?.periodes?.[ici]) })
            : null
        }
      />
      {!fiche && !anim && !site && scale !== "tiles" && (
        <Cartouche
          data={cartouche}
          panneauFerme={menuFerme}
          frise={(mode === "air" && !!airGrid && !showSat && !atmoVu && !nh3Vu && !azVu && !moulinsVus && forme !== "fleurs") || !!feuxVu || moisOn}
          relief={scale === "dep" || scale === "reg" || scale === "hex" || scale === "bassins" ? { on: relief, onToggle: () => setRelief((r) => !r) } : null}
          aPlat={platOk ? { on: aPlat, onToggle: () => setAPlat(!aPlat) } : null}
          coupe={coupeOk && !atmoVu && !nh3Vu && !azVu && !moulinsVus && !feuxVu && forme !== "fleurs" ? { on: !!coupe, onToggle: () => setCoupe((c) => (c ? null : { pts: [], trace: true })) } : null}
        />
      )}
      {mode === "industrie" && scale === "points" && indus && !anim && !fiche && !site && !coupe && !moisOn && !billes && !dechets && !usines && !formeSites && <VignettesIndustrie data={indus} actif={indusKey} onChoix={setIndusKey} />}
      {coupe?.trace && (
        <div
          className="pp-coupe-trace absolute inset-0 z-[2] cursor-crosshair"
          onClick={(e) => {
            const map = (window as unknown as { __carte?: import("maplibre-gl").Map }).__carte;
            if (!map) return;
            const r = map.getCanvas().getBoundingClientRect();
            const ll = map.unproject([e.clientX - r.left, e.clientY - r.top]);
            setCoupe((c) => {
              const pts = [...(c?.pts ?? []), [ll.lng, ll.lat] as LngLat];
              return { pts, trace: pts.length < 2 };
            });
          }}
        >
          <p className="pp-mono pointer-events-none absolute left-1/2 top-24 -translate-x-1/2 rounded-full bg-black/70 px-4 py-2 text-[11px] uppercase tracking-[0.14em] text-white ring-1 ring-white/15 lg:top-6">
            {(coupe.pts.length ?? 0) === 0 ? "Cliquez le point de départ A" : "Cliquez le point d'arrivée B"} · Échap pour annuler
          </p>
        </div>
      )}
      {profil && !fiche && !anim && !site && (
        <div className={`pointer-events-none absolute inset-x-0 z-[3] flex justify-center p-3 sm:pl-[var(--pp-gauche)] sm:pr-5 lg:pr-[190px] max-sm:bottom-[var(--pp-bas)] ${(mode === "air" && airGrid) || moisOn ? "sm:bottom-[132px]" : "sm:bottom-2"}`}>
          <CoupePanel
            profil={profil}
            onFermer={() => {
              setCoupe(null);
              setCoupeSurvol(null);
            }}
            onRetracer={() => setCoupe({ pts: [], trace: true })}
            onSurvol={setCoupeSurvol}
          />
        </div>
      )}
      {anim && (
        <Animation
          suggestion={mode === "air" ? "air_no2" : mode === "eau" ? (waterKey === "pfas" ? "robinet_pfas_part" : waterKey === "pest" ? "robinet_pest_part" : "robinet_no3") : mode === "rivieres" ? (milieu === "nap" ? "nap_no3" : "riv_no3") : mode === "industrie" ? "ind_co2" : "riv_no3"}
          depInitial={place?.citycode ? (place.citycode.startsWith("97") ? place.citycode.slice(0, 3) : place.citycode.slice(0, 2)) : null}
          onClose={() => setAnim(false)}
        />
      )}
      {site && <SiteView key={`${site.lat},${site.lon}`} site={site} onClose={() => setSite(null)} />}
      {lyon && <LyonVue couche={lyon} onCouche={setLyon} plat={aPlat} onPlat={setAPlat} sombre={theme === "sombre"} onClose={() => setLyon(null)} />}
      {scale === "tiles" && terrList && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center pp-fade bg-[color-mix(in_srgb,var(--pp-bg)_85%,transparent)] p-3 backdrop-blur-sm max-sm:pb-[calc(var(--pp-bas)+3.25rem)] max-sm:pt-[72px] sm:pl-[var(--pp-gauche)] sm:pb-24">
          <div
            className="pointer-events-auto grid aspect-square max-h-full w-full max-w-[min(100%,820px)] gap-[3px] sm:gap-1.5"
            style={{ gridTemplateColumns: "repeat(12, minmax(0, 1fr))", gridTemplateRows: "repeat(12, minmax(0, 1fr))" }}
          >
            {terrList
              .filter((z) => z.grid)
              .map((z) => {
                const serie = tileSeries?.[z.code];
                return (
                  <a
                    key={z.code}
                    href={`/territoire/dep/${z.code}`}
                    title={`${z.nom} : ${z.text}`}
                    className="group relative overflow-hidden rounded-md ring-1 ring-white/10 transition hover:z-10 hover:scale-[1.35] hover:ring-white/70 sm:rounded-lg"
                    style={{
                      gridColumn: z.grid![0] + 1,
                      gridRow: z.grid![1] + 1,
                      background: z.has ? `color-mix(in srgb, ${z.color} ${theme === "papier" ? 100 : 62}%, var(--pp-bg))` : "color-mix(in srgb, var(--color-white) 4%, transparent)",
                      boxShadow: z.has ? `0 0 14px -4px ${z.color}` : undefined,
                    }}
                  >
                    {serie && (
                      <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-[55%] w-full">
                        <polyline
                          fill="none"
                          stroke="color-mix(in srgb, var(--color-white) 85%, transparent)"
                          strokeWidth="2.5"
                          vectorEffect="non-scaling-stroke"
                          points={serie.map((v, i) => `${(i / (serie.length - 1)) * 100},${38 - (v / tileMax) * 34}`).join(" ")}
                        />
                        <line
                          x1={(timeIdx / (serie.length - 1)) * 100}
                          x2={(timeIdx / (serie.length - 1)) * 100}
                          y1="0"
                          y2="40"
                          stroke="color-mix(in srgb, var(--color-white) 50%, transparent)"
                          strokeWidth="1"
                          vectorEffect="non-scaling-stroke"
                        />
                      </svg>
                    )}
                    <span className="absolute left-1 top-0.5 text-[9px] font-semibold text-white/90 sm:text-[11px]">{z.code}</span>
                    {!serie && z.has && (
                      <span className="absolute inset-x-0 bottom-0.5 hidden truncate px-0.5 text-center text-[9px] tabular-nums text-white/85 md:block">
                        {z.short}
                      </span>
                    )}
                  </a>
                );
              })}
          </div>
        </div>
      )}

      {/* Téléphone : une seule barre en haut (accueil, recherche, menu) */}
      <div hidden={anim} className="pp-volet pp-barre pointer-events-none absolute inset-x-0 top-0 z-[23] flex items-center gap-2 px-2.5 sm:hidden">
        <button onClick={() => setIntro(true)} aria-label="Pollutions+, accueil" className="glass pointer-events-auto flex h-12 w-12 shrink-0 items-center justify-center rounded-full">
          <LogoMark className="h-7 w-7" />
        </button>
        <div className="pp-barre-champ glass pointer-events-auto min-w-0 flex-1 !rounded-full">
          <Search id="pp-search-tel" onPick={onPick} invite="Adresse, commune…" aide={aideAutour} />
        </div>
        <MapMenu rond />
      </div>

      {/* Panneau principal : à gauche sur ordinateur, volet du bas sur téléphone */}
      <div className="pointer-events-none absolute inset-0 flex flex-col gap-3 p-3 sm:flex-row sm:p-5">
        <section
          aria-label="Réglages de la carte"
          hidden={anim}
          data-ouvert={panelOpen}
          className={`pp-volet pp-dock glass pp-panel pp-rise pointer-events-auto flex w-full shrink-0 flex-col gap-4 overflow-y-auto overscroll-contain sm:rounded-3xl ${fiche ? "max-sm:hidden" : ""} sm:max-h-[calc(100dvh-2.5rem)] sm:w-[360px] sm:gap-5 sm:self-start sm:p-5 ${panelSwipe.dragging ? "" : "transition-transform duration-200"}`}
          style={panelSwipe.dragging ? { transform: `translateY(${panelOpen ? Math.max(0, panelSwipe.dy) : Math.max(-24, Math.min(12, panelSwipe.dy * 0.4))}px)` } : undefined}
        >
          <div className="max-sm:hidden">
            <div className="flex items-center justify-between">
              <h1>
                <button onClick={() => setIntro(true)} className="flex items-center gap-2 text-2xl font-semibold tracking-tight" title="Accueil">
                  <LogoMark className="h-6 w-6" />
                  <span className="pp-display text-[24px] leading-none max-[389px]:text-[20px] sm:text-[27px]">
                    Pollutions<span className="pp-accent-text">+</span>
                  </span>
                </button>
              </h1>
              <div className="flex items-center gap-1.5 sm:gap-2.5">
                <ThemeToggle />
                <MapMenu />
              </div>
            </div>
            <p className="mt-2 font-[family-name:var(--font-serif)] text-[15px] italic leading-snug text-white/65">
              Ce que vous respirez. Ce que vous buvez. Les données publiques existent : on vous les montre, sans filtre.{" "}
              <button onClick={() => setAbout(true)} className="font-sans text-xs not-italic text-white/65 underline decoration-white/30 underline-offset-4 hover:text-white" aria-haspopup="dialog">
                Sources
              </button>
            </p>
          </div>

          <div className="max-sm:hidden">
            <Search onPick={onPick} aide={aideAutour} />
          </div>

          <button
            onClick={() => {
              setPlace(null);
              setAnim(true);
            }}
            className="group -mt-1 hidden items-center gap-3 rounded-2xl sm:flex bg-white/[0.04] px-3 py-2.5 text-left ring-1 ring-white/10 transition hover:bg-white/[0.08]"
          >
            <span className="pp-play flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs transition group-hover:scale-105" aria-hidden="true">
              ▶
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-medium">Animer dans le temps</span>
              <span className="block text-[11px] text-white/50">Rejouer plusieurs pollutions année par année, de 2000 à aujourd&apos;hui</span>
            </span>
          </button>

          <div ref={dockRef} className="pp-dock-tete">
          {/* Téléphone : ce que montre la carte, sa légende, et l'accès aux réglages */}
          <div className="flex items-center gap-2 sm:hidden">
            <button
              type="button"
              {...panelSwipe.handlers}
              onClick={(e) => e.detail === 0 && setPanelOpen((o) => !o)}
              aria-expanded={panelOpen}
              aria-controls="pp-panel-details"
              className="min-w-0 flex-1 touch-none pb-1.5 pt-5 text-left"
            >
              <span aria-hidden="true" className="absolute left-1/2 top-2 h-1 w-10 -translate-x-1/2 rounded-full bg-white/30" />
              <span className="pp-display block truncate text-[17px] leading-tight text-white">{cartouche.titre}</span>
              <span className="mt-0.5 block h-4 truncate text-[12px] leading-4 text-white/65">
                {cartouche.chiffre && (
                  <>
                    <strong className="pp-accent-text font-semibold tabular-nums">{cartouche.chiffre.compteur != null ? cartouche.chiffre.compteur.toLocaleString("fr-FR") : cartouche.chiffre.valeur}</strong> {cartouche.chiffre.unite}
                  </>
                )}
              </span>
              <span className="sr-only"> {panelOpen ? "Replier les réglages" : "Déplier les réglages"}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPlace(null);
                setAnim(true);
              }}
              aria-label="Animer dans le temps"
              className="mt-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-white/90 ring-1 ring-white/10"
            >
              {/* une horloge qui remonte : distincte du bouton lecture de la frise */}
              <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4 12a8 8 0 1 0 2.6-5.9L4 8.5M4 4v4.5h4.5M12 8v4.2l2.8 1.8" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => setPanelOpen((o) => !o)}
              aria-expanded={panelOpen}
              aria-controls="pp-panel-details"
              className="mt-2 flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-3.5 text-[13px] font-medium text-white/90 ring-1 ring-white/10"
            >
              {panelOpen ? (
                "Fermer"
              ) : (
                <>
                  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                    <path d="M4 8h9M19 8h1M4 16h1M11 16h9" />
                    <circle cx="16" cy="8" r="2.6" />
                    <circle cx="8" cy="16" r="2.6" />
                  </svg>
                  Réglages
                </>
              )}
            </button>
          </div>
          <p className="mb-1.5 truncate text-[10px] text-white/60 sm:hidden">{cartouche.date ?? cartouche.ligne}</p>
          {cartouche.legende && (
            <div className="mb-1 flex items-center gap-2 text-[10px] text-white/60 sm:hidden">
              <span className="max-w-[30%] truncate">{cartouche.legende.paliers?.[0].mot ?? cartouche.legende.gauche}</span>
              <span className="flex h-1.5 flex-1 gap-px overflow-hidden rounded-full" style={cartouche.legende.paliers ? undefined : { background: `linear-gradient(90deg, ${cartouche.legende.stops.join(",")})` }}>
                {cartouche.legende.paliers?.map((p, i) => (
                  <span key={i} className="flex-1" style={{ background: p.couleur }} />
                ))}
              </span>
              <span className="max-w-[30%] truncate">{cartouche.legende.paliers?.at(-1)?.mot ?? cartouche.legende.droite}</span>
            </div>
          )}
          <div className="pp-seg pp-vues grid grid-cols-6 gap-1 p-1" role="tablist" aria-label="Vue" onKeyDown={flechesOnglets}>
            {(["air", "eau", "rivieres", "nappes", "industrie", "territoire"] as const).map((m) => {
              const active = m === "nappes" ? mode === "rivieres" && milieu === "nap" : m === "rivieres" ? mode === m && milieu === "riv" : mode === m;
              return (
                <button
                  key={m}
                  onPointerEnter={() => prefetchView(m)}
                  onFocus={() => prefetchView(m)}
                  onClick={() => {
                    // un rendu choisi (gouttes, champ, détail, rubans) vaut pour une vue ; les découpages
                    // (communes, départements, régions…) suivent d'une vue à l'autre
                    if (scaleSel === "points" || scaleSel === "gouttes" || scaleSel === "champ" || surBloc(scaleSel) || scaleSel === "rubans") setScale(null);
                    if (m === "nappes" || m === "rivieres") {
                      const mi: Milieu = m === "nappes" ? "nap" : "riv";
                      setMode("rivieres");
                      setMilieu(mi);
                      if ((RIVER[rivKey].milieu ?? "riv") !== mi) setRivKey(riverKeys(mi)[0]);
                    } else {
                      setMode(m);
                      accorderEaux(m, calquesSel);
                    }
                  }}
                  role="tab"
                  aria-selected={active}
                  data-active={active}
                  className="pp-seg-btn pp-mode-btn rounded-xl pb-2 pt-2.5 text-[12px] font-medium"
                >
                  <span className="pp-mode-dot max-sm:!hidden" />
                  <svg viewBox="0 0 24 24" className="mx-auto mb-0.5 h-[21px] w-[21px] sm:hidden" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d={VUE_ICONE[m]} />
                  </svg>
                  {m === "air" ? "Air" : m === "eau" ? "Robinet" : m === "rivieres" ? "Rivières" : m === "nappes" ? "Nappes" : m === "territoire" ? "Territoire" : "Industrie"}
                </button>
              );
            })}
          </div>
          </div>

          <CalquesPanel
            principale={principale}
            sel={calquesSel}
            actifs={calques}
            onChange={poserCalques}
            keys={{ airKey, waterKey, rivKey, indusKey, terrKey }}
            onKey={(c, k) => {
              if (c === "air") setAirKey(k as AirKey);
              else if (c === "eau") setWaterKey(k as EauKey);
              else if (c === "industrie") setIndusKey(k as IndusKey);
              else if (c === "territoire") setTerrKey(k as TerrKey);
              else setRivKey(k as RiverKey);
            }}
            onPrefetch={prefetchView}
            open={panelOpen}
          />

          <nav className={`-mt-1 max-sm:order-3 ${panelOpen ? "" : "hidden sm:block"}`} aria-label="Aller plus loin">
            <p className="pp-eyebrow">Aller plus loin</p>
            <ul className="mt-1.5 flex flex-wrap gap-1.5 text-xs">
              {suites(vueUrl, pUrl).map((l) => (
                <li key={l.href}>
                  <a href={l.href} className="inline-block rounded-full bg-white/5 px-2.5 py-1 text-white/70 ring-1 ring-white/10 hover:bg-white/10 hover:text-white">
                    {l.label} <span aria-hidden="true">→</span>
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <div id="pp-panel-details" className={panelOpen ? "contents" : "hidden sm:contents"}>
          {/* Téléphone : le polluant d'abord, l'échelle et son mode d'emploi ensuite */}
          <div className="flex flex-col gap-4 empty:hidden max-sm:order-1 sm:contents">
          <div className={`flex items-center gap-2 text-[11px] ${mode === "territoire" ? "hidden" : ""}`}>
            <span className="pp-eyebrow">Échelle</span>
            <div className="pp-seg flex flex-1 flex-wrap gap-1 rounded-xl p-0.5">
              {(
                [
                  ["masses", "Nappes"],
                  ["puits", "Puits"],
                  ["creux", "Creusée"],
                  ["gouttes", "Gouttes"],
                  ["champ", "Champ"],
                  ["points", "Détail"],
                  ["communes", "Communes"],
                  ["hex", "Maille"],
                  ["rubans", "Rubans"],
                  ["bassins", "Bassins"],
                  ["dep", "Départements"],
                  ["reg", "Régions"],
                  ["tiles", "Tuiles"],
                ] as const
              )
                .filter(([k]) => (!surBloc(k) || creuxOk) && (k !== "gouttes" || gouttesOk) && (k !== "champ" || champOk) && (k !== "hex" || mode !== "air") && ((k !== "rubans" && k !== "bassins") || (mode === "rivieres" && milieu === "riv")) && (k !== "communes" || mode === "eau"))
                .map(([k, label]) => (
                <button
                  key={k}
                  onClick={() => setScale(k)}
                  data-active={scale === k}
                  aria-pressed={scale === k}
                  className="pp-seg-btn flex-1 rounded-lg px-1 py-1.5 font-medium"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {scale === "hex" && mode !== "air" && (
            <div className="pp-card pp-fade p-3">
              <p className="text-xs leading-relaxed text-white/65">
                {mode === "industrie"
                  ? `Chaque hexagone additionne les rejets de ${INDUS[indusKey].short} déclarés par les sites qu'il contient.`
                  : mode === "eau"
                    ? `Chaque hexagone fait la moyenne des pires valeurs de ses communes pour ${EAU[waterKey].short}. Contour rose : au moins une commune dépasse la limite. Contour seul : rien n'est mesuré.`
                    : `Chaque hexagone fait la moyenne de ses stations pour ${RIVER[rivKey].short}. Contour rose : au moins une station a dépassé le repère.`}{" "}
                La maille se resserre quand on zoome.
              </p>
              {mode !== "industrie" && (
                <div className="mt-2">
                  <div className="h-1.5 rounded-full" style={{ background: waterGradientCss() }} />
                  <div className="mt-1 flex justify-between text-[10px] text-white/40">
                    <span>0</span>
                    <span>moitié</span>
                    <span>{mode === "eau" ? "limite" : "repère"}</span>
                    <span>au-delà</span>
                  </div>
                </div>
              )}
            </div>
          )}
          {(scale === "masses" || scale === "puits") && (
            <div className="pp-card pp-fade p-3">
              <p className="text-xs leading-relaxed text-white/65">
                {scale === "masses"
                  ? `Une étendue d'eau par nappe, dans ses contours officiels : la première que l'on rencontre sous le sol. Sa couleur est la médiane de ses points de mesure (${RIVER[rivKey].short}, moyenne sur 24 mois). Sol nu : moins de ${MINI_POINTS} points. Cliquez une nappe pour sa fiche et celles qu'elle recouvre.`
                  : `Chaque puits se remplit à la hauteur de ce qu'on mesure dans la nappe (${RIVER[rivKey].short}, moyenne sur 24 mois). Plein à ras bord, il est au repère, ${fmt(RIVER[rivKey].ref, 2)} ${RIVER[rivKey].unit} ; au-delà, il déborde. De loin, un puits réunit les points de mesure sur 17 km et montre leur médiane. Approchez : chaque point finit par avoir le sien.`}
              </p>
              <div className="mt-2 flex" role="img" aria-label={`Paliers en ${RIVER[rivKey].unit} : ${NAPPES_CREUX.seuils[rivKey as NappeKey].map((s) => fmt(s, 3)).join(", ")}`}>
                {NAPPES_EAU[theme].map((c, i) => (
                  <div key={c} className="min-w-0 flex-1">
                    <div className="h-3" style={{ background: c }} />
                    <div className="mt-1 text-center text-[9px] tabular-nums text-white/50">{i ? fmt(NAPPES_CREUX.seuils[rivKey as NappeKey][i - 1], 3).replace(/^0,/, ",") : "0"}</div>
                  </div>
                ))}
              </div>
              {scale === "masses" && (
                <p className="mt-2 flex items-start gap-2 text-[11px] leading-snug text-white/55">
                  <span className="mt-0.5 h-2.5 w-2.5 shrink-0 rounded-sm ring-1 ring-white/20" style={{ background: NAPPES_SOL[theme] }} />
                  <span>Pas assez de mesures. En zoomant, chaque point de mesure sort de l&apos;eau en petite boule, à sa propre couleur.</span>
                </p>
              )}
            </div>
          )}
          {scale === "creux" && (
            <div className="pp-card pp-fade p-3">
              <p className="text-xs leading-relaxed text-white/65">
                La France est creusée à la mesure de ses nappes : plus la cavité est profonde, plus l&apos;eau souterraine est chargée en moyenne
                ({RIVER[rivKey].short}, 24 mois). Entre les points de mesure, la profondeur est une estimation lissée ; en gris, aucun point à moins de
                32 km.
              </p>
              <div className="mt-2 flex items-start" role="img" aria-label={`Paliers en ${RIVER[rivKey].unit} : ${NAPPES_CREUX.seuils[rivKey as NappeKey].map((s) => fmt(s, 3)).join(", ")}`}>
                {NAPPES_CREUX[theme].map((c, i) => (
                  <div key={c} className="min-w-0 flex-1">
                    <div style={{ background: c, marginTop: i * 2, height: 26 - i * 2 }} />
                    <div className="mt-1 text-center text-[9px] tabular-nums text-white/50">{i ? fmt(NAPPES_CREUX.seuils[rivKey as NappeKey][i - 1], 3).replace(/^0,/, ",") : "0"}</div>
                  </div>
                ))}
              </div>
              <p className="mt-2 flex items-start gap-2 text-[11px] leading-snug text-white/55">
                <span className="mt-0.5 h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-black/20" style={{ background: NAPPES_CREUX.perle }} />
                <span>
                  Point dont le maximum dépasse le repère ({fmt(RIVER[rivKey].ref, 2)} {RIVER[rivKey].unit}). Paliers en {RIVER[rivKey].unit}. En zoomant, chaque point
                  de mesure apparaît en petite perle, colorée par son maximum.
                </span>
              </p>
            </div>
          )}
          {scale === "gouttes" && (
            <div className="pp-card pp-fade p-3">
              <LegendeGouttes cles={ensemble ? TROIS : [waterKey]} className="w-full" />
              <p className="mt-2 text-xs leading-relaxed text-white/65">
                De loin, une grosse goutte est une commune où {ensemble ? "une limite" : waterLa(waterKey)} a été dépassé{!ensemble && EAU[waterKey].repere ? "" : "e"} au
                moins une fois en 12 mois, écartée de 8 km au plus pour ne pas cacher ses voisines. Une petite goutte résume les autres
                communes sur une dizaine de kilomètres par leur valeur médiane. Approchez : chaque commune analysée a sa goutte, à sa place.
              </p>
            </div>
          )}
          {scale === "champ" && (
            <div className="pp-card pp-fade p-3">
              <p className="text-xs leading-relaxed text-white/65">
                {mode === "eau"
                  ? `Une nappe continue tirée des ${eau ? eau.rows.length.toLocaleString("fr-FR") : ""} communes analysées pour ${EAU[waterKey].short} : chaque commune pèse sur ses voisines dans un rayon de quelques kilomètres.`
                  : `Une nappe continue tirée des points de mesure des eaux souterraines pour ${RIVER[rivKey].short} : chaque point pèse sur ses voisins dans un rayon d'une dizaine de kilomètres.`}{" "}
                La couleur est une estimation lissée, un peu plus sensible aux valeurs hautes ; le trait clair suit la limite. Là où rien n&apos;est
                mesuré, la nappe s&apos;efface. Les dépassements gardent leur point lumineux, et les mesures exactes reviennent en zoomant.
              </p>
              <div className="mt-2">
                <div className="h-1.5 rounded-full" style={{ background: waterGradientCss() }} />
                <div className="mt-1 flex justify-between text-[10px] text-white/40">
                  <span>non détecté</span>
                  <span>moitié</span>
                  <span>{mode === "eau" ? "limite" : "repère"}</span>
                  <span>au-delà</span>
                </div>
              </div>
            </div>
          )}
          {scale === "rubans" && (
            <div className="pp-card pp-fade p-3">
              <p className="text-xs leading-relaxed text-white/65">
                {reseau
                  ? `${reseau.troncons.length.toLocaleString("fr-FR")} tronçons de rivière, de la source vers la mer : l'eau s'écoule dans le sens du courant, le trait s'élargit avec le débit. Couleur : la moyenne de ${RIVER[rivKey].short} à la station la plus proche le long du cours d'eau (jusqu'à ${reseau.portee_km} km) ; en gris, aucune station assez proche.`
                  : `Les grands cours d'eau, colorés par la moyenne de ${RIVER[rivKey].short} aux stations qui les jalonnent. Entre deux stations la couleur est une estimation ; en gris, aucun point de mesure à moins de 15 km. La lumière descend le courant, de la source vers la mer.`}
              </p>
              {reseau?.cours && <CoursPanel reseau={reseau} rivKey={rivKey} sel={coursSel} onSel={setCoursSel} />}
              {!rubans && !reseau && <p className="mt-2 text-xs text-white/50">Chargement des cours d&apos;eau…</p>}
              {rubans && !coursSel && (
                <ol className="mt-2 space-y-0.5">
                  {rubans.fleuves
                    .filter((f) => f[rivKey].n >= 3 && f[rivKey].moy != null)
                    .sort((a, b) => (b[rivKey].moy ?? 0) - (a[rivKey].moy ?? 0))
                    .slice(0, 8)
                    .map((f, i) => (
                      <li
                        key={f.nom}
                        className={`flex items-baseline gap-2 rounded-lg px-1 py-0.5 text-xs ${reseau?.cours ? "cursor-pointer hover:bg-white/5" : ""}`}
                        title={`${f[rivKey].n} stations sur ${f.km} km, ${f[rivKey].over} au-dessus du repère`}
                        onClick={() => {
                          const id = reseau ? coursParNom(reseau, f.nom) : -1;
                          if (id >= 0) setCoursSel({ id, bassin: false });
                        }}
                      >
                        <span className="w-3 tabular-nums text-white/35">{i + 1}</span>
                        <span className="flex-1 truncate text-white/80">{f.nom}</span>
                        {f[rivKey].over > 0 && <span className="text-[10px] text-rose-300/90">{f[rivKey].over} dépassements</span>}
                        <span className="pp-num pp-accent-text">
                          {fmt(f[rivKey].moy ?? 0, isMg(rivKey) ? 1 : 3)} {RIVER[rivKey].unit}
                        </span>
                      </li>
                    ))}
                </ol>
              )}
            </div>
          )}
          <button
            onClick={() => setShowParcs((v) => !v)}
            className={`pp-toggle flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left text-xs ring-1 transition ${
              showParcs ? "bg-emerald-500/10 ring-emerald-300/30" : "bg-white/5 ring-white/10"
            }`}
          >
            <span className={`h-3 w-3 shrink-0 rounded-full ${showParcs ? "bg-emerald-300 shadow-[0_0_8px_#6ee7b7]" : "bg-white/20"}`} />
            <span className="flex-1 text-white/75">
              Parcs nationaux et régionaux{parcs ? ` : ${parcs.length} contours, survolez-les pour leur bilan` : ""}
            </span>
            <span className="text-white/40">{showParcs ? "masquer" : "afficher"}</span>
          </button>
          {scale === "communes" && (
            <div className="pp-card pp-fade p-3">
              <p className="text-xs leading-relaxed text-white/65">
                Chaque commune prend la couleur de sa pire analyse de {EAU[waterKey].short} sur 12 mois, rapportée à la limite. Aucune
                extrapolation : les communes sans analyse restent sombres.
              </p>
              <div className="mt-2">
                <div className="h-1.5 rounded-full" style={{ background: waterGradientCss() }} />
                <div className="mt-1 flex justify-between text-[10px] text-white/40">
                  <span>0</span>
                  <span>moitié</span>
                  <span>limite</span>
                  <span>au-delà</span>
                </div>
              </div>
            </div>
          )}
          {scale === "bassins" && rivData && milieu === "riv" && (
            <div className="pp-card pp-fade p-3">
              <p className="text-xs leading-relaxed text-white/65">
                Les six grands bassins hydrographiques, dessinés par leurs propres stations de mesure. La couleur donne la part des
                stations où {RIVER[rivKey].short} a dépassé le repère en 24 mois.
              </p>
              <ol className="mt-2 space-y-0.5">
                {bassinStats(rivData, rivKey).map((b, i) => (
                  <li key={b.code} className="flex items-baseline gap-2 px-1 py-0.5 text-xs" title={`${b.over} stations sur ${b.n}`}>
                    <span className="w-3 tabular-nums text-white/35">{i + 1}</span>
                    <span className="flex-1 truncate text-white/80">{b.nom}</span>
                    <span className="text-[10px] text-white/40">
                      moy. {fmt(b.moy, isMg(rivKey) ? 1 : 3)} {RIVER[rivKey].unit}
                    </span>
                    <span className="pp-num pp-accent-text">{Math.round((b.over / b.n) * 100)} %</span>
                  </li>
                ))}
              </ol>
            </div>
          )}
          {scale === "tiles" && (
            <p className="rounded-2xl bg-white/5 p-3 text-xs leading-relaxed text-white/65 ring-1 ring-white/10">
              Chaque département devient une tuile de même taille, rangée à peu près à sa place : on compare sans que les grands
              territoires écrasent les petits.{mode === "air" ? " La courbe va d'hier à dans trois jours, le trait marque l'heure choisie." : ""}
            </p>
          )}
          {(scale === "dep" || scale === "reg") && (
            <div className="pp-card pp-fade p-3">
              <p className="text-xs leading-relaxed text-white/65">
                {mode === "air"
                  ? `Moyenne du modèle sur chaque ${scale === "dep" ? "département" : "région"}, à l'heure choisie.`
                  : mode === "eau"
                    ? `Part des communes testées où ${EAU[waterKey].short} a dépassé la limite.`
                    : mode === "rivieres" && moisOn
                      ? `Moyenne des analyses de ${RIVER[rivKey].short} du mois choisi dans chaque département. En sombre : moins de trois analyses ce mois-là.`
                      : mode === "rivieres"
                        ? `Part des stations où ${RIVER[rivKey].short} a dépassé le repère en 24 mois.`
                      : `Rejets de ${INDUS[indusKey].short} déclarés par les sites industriels.`}
              </p>
              {!terr && <p className="mt-2 text-xs text-white/50">Chargement des territoires…</p>}
              {terrTop.length > 0 && (
                <ol className="mt-2 space-y-0.5">
                  {terrTop.map((z, i) => (
                    <li key={z.code}>
                      <a
                        href={`/territoire/${scale === "reg" ? "reg" : "dep"}/${z.code}`}
                        title={`${z.text}. Ouvrir la fiche.`}
                        className="flex items-center gap-2 rounded-lg px-1 py-0.5 text-xs hover:bg-white/5"
                      >
                        <span className="w-3 tabular-nums text-white/35">{i + 1}</span>
                        <span className="h-2 w-2 rounded-full" style={{ background: z.color, boxShadow: `0 0 8px ${z.color}` }} />
                        <span className="flex-1 truncate text-white/80">{z.nom}</span>
                        <span className="pp-num text-white/90">{z.short}</span>
                      </a>
                    </li>
                  ))}
                </ol>
              )}
              {terr && terrTop.length === 0 && mode !== "air" && (
                <p className="mt-2 text-xs text-white/50">Aucun dépassement relevé à cette échelle.</p>
              )}
            </div>
          )}
          </div>
          {mode === "territoire" ? (
            <TerritoirePanel terrKey={terrKey} setTerrKey={setTerrKey} data={terrData} onPick={onPick} onReleve={onReleve} volume={volumeOk ? { on: enVolume, set: (v) => setAPlat(!v) } : null} gesPres={gesPres} />
          ) : mode === "air" ? (
            <div className="pp-stagger space-y-3">
              <button
                onClick={() => {
                  setShowAtmo(!showAtmo);
                  setShowNh3(false);
                  setShowAzote(false);
                  setShowSat(false);
                  setShowMoulins(false);
                  setShowFeux(false);
                  if (!showAtmo && scale !== "points") setScale("points");
                }}
                aria-pressed={showAtmo}
                className={`pp-toggle flex w-full items-center gap-3 rounded-2xl px-4 py-2.5 text-left text-xs ring-1 transition ${
                  showAtmo ? "bg-teal-500/10 ring-teal-300/40" : "bg-white/5 ring-white/10"
                }`}
              >
                <span className={`h-3 w-3 shrink-0 rounded-full ${showAtmo ? "bg-[#50ccaa] shadow-[0_0_8px_#50ccaa]" : "bg-white/20"}`} />
                <span className="flex-1 text-white/80">Indice ATMO officiel, polluant par polluant</span>
                <span className="text-white/40">{showAtmo ? "masquer" : "afficher"}</span>
              </button>
              {showAtmo && (
                <AtmoPanneau etat={sansAtmo ? "sans" : atmo === "absent" ? "absent" : atmo ? "ok" : "attente"} jours={atmoJours} jour={atmoJour} total={atmo && atmo !== "absent" ? atmo.total : 0} onJour={setAtmoDate} />
              )}
              <button
                onClick={() => {
                  setShowNh3(!showNh3);
                  setShowAzote(false);
                  setShowAtmo(false);
                  setShowSat(false);
                  setShowMoulins(false);
                  setShowFeux(false);
                  if (!showNh3 && !showAzote && scale !== "points") setScale("points");
                }}
                aria-pressed={showNh3}
                className={`pp-toggle flex w-full items-center gap-3 rounded-2xl px-4 py-2.5 text-left text-xs ring-1 transition ${
                  showNh3 ? "bg-amber-500/10 ring-amber-300/40" : "bg-white/5 ring-white/10"
                }`}
              >
                <span className={`h-3 w-3 shrink-0 rounded-full ${showNh3 ? "bg-[#e2602f] shadow-[0_0_8px_#e2602f]" : "bg-white/20"}`} />
                <span className="flex-1 text-white/80">Ammoniac des élevages et des champs</span>
                <span className="text-white/40">{showNh3 ? "masquer" : "afficher"}</span>
              </button>
              {showNh3 && <AmmoniacPanneau etat={sansNh3 ? "sans" : nh3Data === "absent" ? "absent" : nh3 ? "ok" : "attente"} d={nh3?.d ?? null} plat={aPlat} onPlat={setAPlat} />}
              <button
                onClick={() => {
                  setShowAzote(!showAzote);
                  setShowNh3(false);
                  setShowAtmo(false);
                  setShowSat(false);
                  setShowMoulins(false);
                  setShowFeux(false);
                  if (!showAzote && scale !== "points") setScale("points");
                }}
                aria-pressed={showAzote}
                className={`pp-toggle flex w-full items-center gap-3 rounded-2xl px-4 py-2.5 text-left text-xs ring-1 transition ${
                  showAzote ? "bg-amber-500/10 ring-amber-300/40" : "bg-white/5 ring-white/10"
                }`}
              >
                <span className={`h-3 w-3 shrink-0 rounded-full ${showAzote ? "bg-[#dd7d1c] shadow-[0_0_8px_#dd7d1c]" : "bg-white/20"}`} />
                <span className="flex-1 text-white/80">Azote qui retombe sur les bois</span>
                <span className="text-white/40">{showAzote ? "masquer" : "afficher"}</span>
              </button>
              {showAzote && <AzotePanneau etat={sansAzote ? "sans" : azoteData === "absent" ? "absent" : azote ? "ok" : "attente"} d={azote?.d ?? null} plat={aPlat} onPlat={setAPlat} />}
              <button
                onClick={() => {
                  setShowMoulins(!showMoulins);
                  setShowNh3(false);
                  setShowAzote(false);
                  setShowSat(false);
                  setShowAtmo(false);
                  setShowFeux(false);
                  if (!showMoulins && scale !== "points") setScale("points");
                }}
                aria-pressed={showMoulins}
                className={`pp-toggle flex w-full items-center gap-3 rounded-2xl px-4 py-2.5 text-left text-xs ring-1 transition ${
                  showMoulins ? "bg-teal-500/10 ring-teal-300/40" : "bg-white/5 ring-white/10"
                }`}
              >
                <span className={`h-3 w-3 shrink-0 rounded-full ${showMoulins ? "bg-[#1f9c84] shadow-[0_0_8px_#1f9c84]" : "bg-white/20"}`} />
                <span className="flex-1 text-white/80">Pesticides dans l&apos;air, mois par mois</span>
                <span className="text-white/40">{showMoulins ? "masquer" : "afficher"}</span>
              </button>
              {showMoulins && (
                <MoulinsPanneau etat={sansMoulins ? "sans" : pestAir === "absent" ? "absent" : pestLu ? "ok" : "attente"} data={pestLu} onReleve={onReleve} aPlat={aPlat} setAPlat={setAPlat} />
              )}
              <button
                onClick={() => {
                  setShowFeux(!showFeux);
                  setShowNh3(false);
                  setShowAzote(false);
                  setShowAtmo(false);
                  setShowMoulins(false);
                  setShowSat(false);
                  if (!showFeux && scale !== "points") setScale("points");
                }}
                aria-pressed={showFeux}
                className={`pp-toggle flex w-full items-center gap-3 rounded-2xl px-4 py-2.5 text-left text-xs ring-1 transition ${
                  showFeux ? "bg-orange-500/10 ring-orange-300/40" : "bg-white/5 ring-white/10"
                }`}
              >
                <span className={`h-3 w-3 shrink-0 rounded-full ${showFeux ? "bg-[#e8481c] shadow-[0_0_8px_#e8481c]" : "bg-white/20"}`} />
                <span className="flex-1 text-white/80">Feux de forêt et leur fumée, jour par jour</span>
                <span className="text-white/40">{showFeux ? "masquer" : "afficher"}</span>
              </button>
              {showFeux && <FeuxPanneau feux={feux} sans={sansFeux} plat={aPlat} onPlat={setAPlat} onFeu={(f) => onReleve({ quoi: "feu", cle: String(f.id) })} />}
              <button
                onClick={() => setLyon("air")}
                aria-haspopup="dialog"
                className="pp-toggle flex w-full items-center gap-3 rounded-2xl bg-white/5 px-4 py-2.5 text-left text-xs ring-1 ring-white/10 transition"
              >
                <span className="h-3 w-3 shrink-0 rounded-full bg-[#d8361f]" />
                <span className="flex-1 text-white/80">Lyon rue par rue, immeuble par immeuble</span>
                <span className="text-white/40">ouvrir</span>
              </button>
              <div className="flex flex-wrap gap-1.5">
                {airKeys(false).map((k) => (
                  <Pill key={k} active={airKey === k && !showAtmo && !showNh3 && !showAzote && !showFeux && !showMoulins} onClick={() => choisirAir(k)}>
                    {AIR[k].short}
                  </Pill>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="pp-eyebrow">Pollens</span>
                <Pill
                  active={pollenOn && pollensTous && !showAtmo && !showNh3 && !showAzote && !showFeux && !showMoulins && !aPlat}
                  onClick={() => {
                    if (!pollenOn) setAirKey("grass_pollen");
                    setPollensTous(true);
                    setShowNh3(false);
                    setShowAzote(false);
                    setShowAtmo(false);
                    setShowMoulins(false);
                    setShowFeux(false);
                    setShowSat(false);
                    setAPlat(false);
                    if (scale !== "points") setScale("points");
                  }}
                >
                  Tous
                </Pill>
                {airKeys(true).map((k) => (
                  <Pill key={k} active={airKey === k && !(pollensTous && forme === "fleurs") && !showAtmo && !showNh3 && !showAzote && !showFeux && !showMoulins} onClick={() => choisirAir(k)}>
                    {AIR[k].short}
                  </Pill>
                ))}
              </div>
              <button
                onClick={() => {
                  setShowSat(!showSat);
                  setShowNh3(false);
                  setShowAzote(false);
                  setShowAtmo(false);
                  setShowMoulins(false);
                  setShowFeux(false);
                  if (!showSat && scale !== "points") setScale("points");
                }}
                className={`pp-toggle flex w-full items-center gap-3 rounded-2xl px-4 py-2.5 text-left text-xs ring-1 transition ${
                  showSat ? "bg-fuchsia-500/10 ring-fuchsia-300/30" : "bg-white/5 ring-white/10"
                }`}
              >
                <span className={`h-3 w-3 shrink-0 rounded-full ${showSat ? "bg-fuchsia-300 shadow-[0_0_8px_#f0abfc]" : "bg-white/20"}`} />
                <span className="flex-1 text-white/80">NO₂ vu du satellite{sat && showSat ? ` : moyenne de ${sat.jours} jours` : ""}</span>
                <span className="text-white/40">{showSat ? "masquer" : "afficher"}</span>
              </button>
              {showSat && (
                <div className="space-y-2 pp-card pp-fade p-4">
                  {!sat ? (
                    <p className="text-xs text-white/50">Chargement de la mesure satellite…</p>
                  ) : (
                    <>
                      <p className="text-xs leading-relaxed text-white/65">
                        Ce que le satellite Sentinel-5P a réellement mesuré du {new Date(sat.debut).toLocaleDateString("fr-FR", { day: "numeric", month: "long" })} au{" "}
                        {new Date(sat.fin).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}, par ciel dégagé : la
                        quantité de NO₂ dans toute la colonne d&apos;air, par mailles d&apos;environ 4 km. Ce n&apos;est pas un modèle, et ce
                        n&apos;est pas non plus la concentration respirée au sol.
                      </p>
                      <div
                        className="h-2 rounded-full"
                        style={{ background: `linear-gradient(to right, ${SAT_BANDS.map((b) => `rgb(${satColor(b).join(",")})`).join(", ")})` }}
                      />
                      <div className="flex justify-between text-[10px] tabular-nums text-white/45">
                        {SAT_BANDS.map((b) => (
                          <span key={b}>{b}</span>
                        ))}
                      </div>
                      <p className="text-[10px] text-white/40">µmol/m² de NO₂ troposphérique</p>
                      {satTop.length > 0 && (
                        <ol className="space-y-0.5 pt-1">
                          {satTop.map((t, i) => (
                            <li key={t.nom}>
                              <button
                                onClick={() => onPick({ label: t.nom, lat: t.lat, lon: t.lon })}
                                className="flex w-full items-center gap-2 pp-row rounded-lg px-2 py-1 text-left text-xs"
                              >
                                <span className="w-3 tabular-nums text-white/35">{i + 1}</span>
                                <span className="h-2 w-2 rounded-full" style={{ background: `rgb(${satColor(t.v).join(",")})` }} />
                                <span className="flex-1 truncate text-white/80">{t.nom}</span>
                                <span className="pp-num text-white/90">{t.v} µmol/m²</span>
                              </button>
                            </li>
                          ))}
                        </ol>
                      )}
                    </>
                  )}
                </div>
              )}
              {!feuxVu && !moulinsVus && !nh3Vu && !azVu && (
              <>
              {forme === "fleurs" && pollens && (
                <div className="space-y-2">
                  <p className="text-sm font-medium">{pollensTous ? "Une saison de pollens, une fleur par lieu" : a.label}</p>
                  <p className="text-xs leading-relaxed text-white/55">
                    Un pétale par semaine, de février (en haut) à octobre, dans le sens des aiguilles d&apos;une montre. Plus il est long,
                    plus le pollen a dépassé le seuil « élevé » de l&apos;indice d&apos;Atmo France. Touchez une fleur pour lire sa saison.
                  </p>
                  <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-white/65">
                    {pollens.especes.map((k) => (
                      <li key={k} className="flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-full" style={{ background: teintePollen(k) }} />
                        {AIR[k].short} <span className="text-white/40">{AIR[k].who}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="text-[10px] text-white/40">seuils en grains/m³ d&apos;air · la prévision des trois prochains jours reste sur la carte « à plat »</p>
                </div>
              )}
              {!forme && AIR[airKey].pollen && airGrid && pollenVide && (
                <p className="rounded-xl bg-white/5 px-3 py-2 text-xs leading-relaxed text-white/60">
                  Hors saison : le modèle ne prévoit aucun pollen de ce type sur la France d&apos;ici trois jours. La carte se
                  remplira d&apos;elle-même au retour de la saison.
                </p>
              )}
              {forme !== "fleurs" && (
              <>
              <div>
                <p className="text-sm font-medium">{a.label}</p>
                <p className="mt-1 text-xs leading-relaxed text-white/55">{a.blurb}</p>
              </div>
              <div>
                <div className="relative">
                  <div
                    className="h-2 rounded-full"
                    style={{
                      background: `linear-gradient(90deg, ${barreAir.couleurs.map((c) => `rgb(${c.join(",")})`).join(",")})`,
                    }}
                  />
                  <div className="absolute -top-1 h-4 w-0.5 -translate-x-1/2 rounded bg-white shadow-[0_0_6px_white]" style={{ left: `${barreAir.repere * 100}%` }} />
                </div>
                <div className="mt-1 flex justify-between text-[10px] tabular-nums text-white/45">
                  {barreAir.bornes.map((b) => (
                    <span key={b}>{b}</span>
                  ))}
                </div>
                <p className="mt-1 text-[11px] text-white/40">{airUnit(airKey)} · repère : {a.pollen ? a.whoLabel.replace("Exposition", "exposition") : a.whoLabel.toLowerCase()}</p>
              </div>
              </>
              )}
              {stations.length > 0 && forme !== "fleurs" && (
                <p className="flex items-center gap-2 text-[11px] text-white/55">
                  <span className="inline-block h-2.5 w-2.5 rounded-full border border-white/90 bg-teal-400" />
                  {stations.filter((s) => s.values[airKey]).length} stations officielles · dernières mesures{" "}
                  {stationsUpdated ? `${trancheHoraire(stationsUpdated)}, heure de Paris` : "–"}
                </p>
              )}
              {airGrid?.wind && (!forme || forme === "brume") && (
                <button
                  onClick={() => setShowWind((v) => !v)}
                  className={`pp-toggle flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left text-xs ring-1 transition ${
                    showWind ? "bg-white/10 ring-white/20" : "bg-white/5 ring-white/10"
                  }`}
                >
                  <svg viewBox="0 0 24 24" className="h-4 w-4 text-white/80" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M3 8h10a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h7a2.5 2.5 0 1 1-2.5 2.5" />
                  </svg>
                  <span className="flex-1 text-white/75">Vent : les particules montrent où part la pollution</span>
                  <span className="text-white/40">{showWind ? "masquer" : "afficher"}</span>
                </button>
              )}
              {airTop.length > 0 && forme !== "fleurs" && (
                <div>
                  <p className="mb-1 pp-eyebrow">
                    Grandes villes les plus exposées · {timeIdx === nowIdx ? "maintenant" : formatHour(airGrid!.times[timeIdx])}
                  </p>
                  <ol className="space-y-0.5">
                    {airTop.map((t, i) => {
                      const [r, g, b] = forme ? couleurForme(airKey, t.v) : airColor(airKey, t.v);
                      const x = (t.expo ?? 0) / AIR[airKey].who;
                      return (
                        <li key={t.nom}>
                          <button
                            onClick={() => onPick({ label: t.nom, lat: t.lat, lon: t.lon })}
                            className="flex w-full items-center gap-2 pp-row rounded-lg px-2 py-1 text-left text-xs"
                          >
                            <span className="w-3 tabular-nums text-white/35">{i + 1}</span>
                            <span className="h-2 w-2 rounded-full" style={{ background: `rgb(${r},${g},${b})`, boxShadow: `0 0 8px rgb(${r},${g},${b})` }} />
                            <span className="flex-1 truncate text-white/80">{t.nom}</span>
                            {x >= 1 && (
                              <span className="text-[10px] text-white/40" title={a.pollen ? undefined : `${libelleDureeGuide(airKey)} à partir de l'heure affichée : ${fmt(t.expo, 0)} µg/m³`}>
                                {fmt(x, 1)} × le repère{a.pollen ? "" : ` OMS (${dureeGuide(airKey)} h)`}
                              </span>
                            )}
                            <span className="pp-num text-white/90">{Math.round(t.v)} {airUnit(airKey)}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              )}
              <p className="text-[10px] text-white/40">
                Modèle Copernicus CAMS, lu par{" "}
                <a href="https://open-meteo.com/" target="_blank" rel="noreferrer" className="underline underline-offset-2">
                  Open-Meteo
                </a>{" "}
                (CC BY 4.0)
              </p>
              {airError && <p className="text-xs text-rose-300">Prévisions momentanément indisponibles.</p>}
              </>
              )}
            </div>
          ) : mode === "rivieres" ? (
            <div className="pp-stagger space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {riverKeys(milieu).map((k) => (
                  <Pill key={k} active={rivKey === k} onClick={() => setRivKey(k)}>
                    {RIVER[k].short}
                  </Pill>
                ))}
              </div>
              {rivStats && (
                <div className="pp-kpi">
                  <p className="pp-accent-text">
                    {Math.round((rivStats.found / Math.max(1, rivStats.tested)) * 100)} %
                  </p>
                  <p className="text-xs leading-relaxed text-white/70">
                    des {rivStats.tested.toLocaleString("fr-FR")} points de mesure ont détecté {isMg(rivKey) ? "des nitrates" : "la molécule"} en 24
                    mois ; {rivStats.over.toLocaleString("fr-FR")} ont dépassé {fmt(RIVER[rivKey].ref, 2)} {RIVER[rivKey].unit}.
                  </p>
                </div>
              )}
              {rivStats && rivStats.top.length > 0 && (
                <div>
                  <p className="mb-1 pp-eyebrow">Les pires valeurs</p>
                  <ol className="space-y-0.5">
                    {rivStats.top.map((t, i) => (
                      <li key={t.code}>
                        <button
                          onClick={() => onPick({ label: t.nom, lat: t.lat, lon: t.lon })}
                          className="flex w-full items-baseline gap-2 pp-row rounded-lg px-2 py-1 text-left text-xs"
                        >
                          <span className="w-3 tabular-nums text-white/35">{i + 1}</span>
                          <span className="flex-1 truncate text-white/80">{t.nom}</span>
                          <span className="pp-num pp-accent-text">
                            {fmt(t.v, isMg(rivKey) ? 0 : 2)} {RIVER[rivKey].unit}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
              {mois?.fr.fr[rivKey] && (
                <div className="pp-card pp-fade p-3">
                  <p className="mb-2 pp-eyebrow">{mois.months.length} mois publiés, France entière</p>
                  {(() => {
                    const serie = mois.fr.fr[rivKey];
                    const max = Math.max(1e-9, ...serie.map((c) => c[2] ?? 0));
                    return (
                      <div className="flex h-16 items-end gap-[2px]">
                        {serie.map((c, i) => (
                          <button
                            key={mois.months[i]}
                            onClick={() => {
                              setMoisPlay(false);
                              setMoisIdx(moisIdx === i ? null : i);
                              if (scale !== "dep" && scale !== "tiles") setScale("dep");
                            }}
                            title={`${moisLabel(mois.months[i])} : moyenne ${c[2] == null ? "–" : fmt(c[2], isMg(rivKey) ? 1 : 3)} ${RIVER[rivKey].unit} sur ${c[0].toLocaleString("fr-FR")} analyses, ${c[1].toLocaleString("fr-FR")} au-dessus du repère`}
                            className={`flex-1 rounded-t transition ${moisIdx === i ? "bg-white" : "bg-sky-400/70 hover:bg-sky-300"}`}
                            style={{ height: `${Math.max(3, ((c[2] ?? 0) / max) * 100)}%` }}
                          />
                        ))}
                      </div>
                    );
                  })()}
                  <div className="mt-1 flex justify-between text-[10px] text-white/40">
                    <span>{moisLabel(mois.months[0])}</span>
                    <span>moyenne mensuelle des analyses</span>
                    <span>{moisLabel(mois.months[mois.months.length - 1])}</span>
                  </div>
                  <button
                    onClick={() => {
                      if (scale !== "dep" && scale !== "tiles") setScale("dep");
                      if (moisPlay) setMoisPlay(false);
                      else {
                        setMoisIdx((i) => i ?? 0);
                        setMoisPlay(true);
                      }
                    }}
                    className="mt-2 w-full rounded-xl bg-white/10 py-1.5 text-xs font-medium text-white/85 ring-1 ring-white/15 hover:bg-white/15"
                  >
                    {moisPlay ? "❚❚ Pause" : `▶ Rejouer les ${mois.months.length} mois sur la carte`}
                  </button>
                </div>
              )}
              {!rivData && <p className="text-xs text-white/50">Chargement des points de mesure…</p>}
              <div>
                <p className="text-sm font-medium">{RIVER[rivKey].label}</p>
                <p className="mt-1 text-xs leading-relaxed text-white/55">{RIVER[rivKey].blurb}</p>
              </div>
              <ul className="space-y-1.5">
                {[
                  [WATER_STEPS[0].color, "Non quantifié"],
                  [WATER_STEPS[1].color, "Moins de la moitié du repère"],
                  [WATER_STEPS[2].color, "Proche du repère"],
                  [WATER_STEPS[3].color, "Au-dessus du repère"],
                ].map(([c, l]) => (
                  <li key={l} className="flex items-center gap-2 text-xs text-white/65">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: c, boxShadow: `0 0 8px ${c}` }} />
                    {l}
                  </li>
                ))}
              </ul>
              <p className="text-[11px] text-white/40">Repère : {RIVER[rivKey].refLabel}. Pire valeur sur 24 mois par {milieu === "nap" ? "point de mesure (forage, source ou captage)" : "station"}.</p>
            </div>
          ) : mode === "industrie" ? (
            <div className="pp-stagger space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {indusAvail.map((k) => (
                  <Pill
                    key={k}
                    active={!dechets && !usines && !formeSites && indusKey === k}
                    onClick={() => {
                      // choisir un polluant ramène à la carte de tous les sites
                      if (dechetsSel) choisirDechets(false);
                      if (usinesSel) choisirUsines(null);
                      setFormeSel(null);
                      setIndusKey(k);
                    }}
                  >
                    {INDUS[k].short}
                  </Pill>
                ))}
              </div>
              {indusStats && indusStats.n > 0 && (
                <div className="pp-kpi">
                  <p className="pp-accent-text">{fmtMass(indusStats.total)}</p>
                  <p className="text-xs leading-relaxed text-white/70">
                    de {INDUS[indusKey].short} déclarés en {indus?.annee} par {indusStats.n.toLocaleString("fr-FR")} sites.
                    {indusStats.n > 20 &&
                      ` Les 10 plus gros en rejettent ${Math.round(indusStats.share10 * 100)} %.`}
                  </p>
                  {indusStats.station > 0 && (
                    <p data-testid="indus-station" className="mt-1.5 text-xs leading-relaxed text-white/70">
                      <span aria-hidden className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full border-2 align-[-1px]" style={{ borderColor: encreStation(themeVu === "papier") }} />
                      Dont {fmtMass(indusStats.station)} envoyés à une station d&apos;épuration, pas directement à la rivière.{scale === "points" && " Contour bleu : c'est le cas de plus de la moitié du rejet."}
                    </p>
                  )}
                </div>
              )}
              <div>
                <p className="text-sm font-medium">{INDUS[indusKey].label}</p>
                <p className="mt-1 text-xs leading-relaxed text-white/55">{INDUS[indusKey].blurb}</p>
              </div>
              {indusStats && indusStats.top.length > 0 && (
                <ol className="space-y-1">
                  {indusStats.top.map((t, i) => (
                    <li key={`${t.nom}-${i}`}>
                      <button
                        onClick={() => onPick({ label: `${t.nom}, ${t.commune}`, lat: t.lat, lon: t.lon })}
                        className="flex w-full items-baseline gap-2 pp-row rounded-lg px-2 py-1 text-left text-xs"
                      >
                        <span className="w-3 text-white/35 tabular-nums">{i + 1}</span>
                        <span className="flex-1 truncate text-white/80">
                          {t.nom} <span className="text-white/40">· {t.commune}</span>
                        </span>
                        <span className="pp-num pp-accent-text">{fmtMass(t.v)}</span>
                      </button>
                    </li>
                  ))}
                </ol>
              )}
              {!indus && <p className="text-xs text-white/50">Chargement des sites industriels…</p>}
              {scale === "points" && indus && (
                <button
                  onClick={() => setShowSpikes((v) => !v)}
                  aria-pressed={showSpikes}
                  className={`pp-toggle flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left text-xs ring-1 transition ${
                    showSpikes ? "bg-rose-500/10 ring-rose-300/25" : "bg-white/5 ring-white/10"
                  }`}
                >
                  <span className={`h-3 w-1 shrink-0 rounded-full ${showSpikes ? "bg-rose-300 shadow-[0_0_8px_#fda4af]" : "bg-white/20"}`} />
                  <span className="flex-1 text-white/75">
                    Aiguilles : la hauteur de chaque trait suit les rejets déclarés du site.{" "}
                    <span className="text-white/45">Remplace les panaches.</span>
                  </span>
                  <span className="text-white/40">{showSpikes ? "masquer" : "afficher"}</span>
                </button>
              )}
              {scale === "points" && !showSpikes && indusKey !== "metaux" && indusKey !== "pfas" && airGrid?.wind && (
                <button
                  onClick={() => setShowPlumes((v) => !v)}
                  className={`pp-toggle flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left text-xs ring-1 transition ${
                    showPlumes ? "bg-orange-500/10 ring-orange-300/25" : "bg-white/5 ring-white/10"
                  }`}
                >
                  <span className={`h-3 w-3 shrink-0 rounded-full ${showPlumes ? "bg-orange-300 shadow-[0_0_8px_#fdba74]" : "bg-white/20"}`} />
                  <span className="flex-1 text-white/75">
                    Panaches : les 150 plus gros émetteurs soufflent dans le sens du vent du moment.{" "}
                    <span className="text-white/45">Illustration, pas un calcul de dispersion.</span>
                  </span>
                  <span className="text-white/40">{showPlumes ? "masquer" : "afficher"}</span>
                </button>
              )}
              {scale === "points" && <UsinesToggles actif={usines} onChoix={choisirUsines} />}
              {scale === "points" && <DechetsToggle on={dechetsSel} onToggle={() => choisirDechets(!dechetsSel)} />}
              {scale === "points" && solsLus && <FormeSitesToggle forme="buvard" on={formeSel === "buvard"} onToggle={() => choisirForme(formeSel === "buvard" ? null : "buvard")} />}
              {scale === "points" && plastLu && <FormeSitesToggle forme="briques" on={formeSel === "briques"} onToggle={() => choisirForme(formeSel === "briques" ? null : "briques")} />}
              <SevesoToggles
                seveso={seveso}
                accidents={accidents}
                showSeveso={showSeveso}
                showAccidents={showAccidents}
                billes={scale === "points" ? billesSel : null}
                onBilles={() => {
                  // les billes sont dessinées à plat : elles ne se drapent pas sur un terrain en 3D
                  if (!billesSel && fond.hab.relief3d) setFond({ ...fond, hab: { ...fond.hab, relief3d: false } });
                  if (!billesSel) {
                    choisirDechets(false);
                    choisirUsines(null);
                  }
                  setFormeSel(null);
                  setBillesSel((v) => !v);
                }}
                onSeveso={() => setShowSeveso((v) => !v)}
                onAccidents={() => setShowAccidents((v) => !v)}
                grand={grand}
                onGrand={(aria) => {
                  fermerPlace();
                  setReleve(null);
                  setGrand(aria);
                }}
              />
              <PlastiqueToggles
                data={plastique}
                show={showPlast}
                showAccidents={showPlastAcc}
                cats={plastCats}
                onShow={() => {
                  // afficher le plastique met les couches Seveso en retrait (réactivables) pour qu'il ressorte
                  if (!showPlast) {
                    setShowSeveso(false);
                    setShowAccidents(false);
                  }
                  setShowPlast((v) => !v);
                }}
                onAccidents={() => setShowPlastAcc((v) => !v)}
                onCat={(c) => setPlastCats((cs) => (cs.includes(c) ? (cs.length > 1 ? cs.filter((x) => x !== c) : cs) : PLAST_CATS.filter((x) => x === c || cs.includes(x))))}
              />
              {dc && (
                <button
                  onClick={() => setShowDc((v) => !v)}
                  className={`pp-toggle flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-xs ring-1 transition ${
                    showDc ? "bg-violet-900/25 ring-violet-400/30" : "bg-white/5 ring-white/10"
                  }`}
                >
                  <span
                    className={`h-3 w-3 shrink-0 rounded-full border border-violet-900 ${showDc ? "bg-violet-300 shadow-[0_0_8px_#a78bfa]" : "bg-white/20"}`}
                  />
                  <span className="flex-1 text-white/75">
                    <strong className="text-white">{dc.rows.length.toLocaleString("fr-FR")}</strong> data centers recensés
                    (OpenStreetMap). Électricité et eau : bientôt.
                  </span>
                  <span className="text-white/40">{showDc ? "masquer" : "afficher"}</span>
                </button>
              )}
              {sols && (
                <button
                  onClick={() => setShowSols((v) => !v)}
                  className={`pp-toggle flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-xs ring-1 transition ${
                    showSols ? "bg-amber-900/25 ring-amber-500/30" : "bg-white/5 ring-white/10"
                  }`}
                >
                  <span
                    className={`h-3 w-3 shrink-0 rounded-full border border-black/60 ${showSols ? "bg-[#e0a96d]" : "bg-white/20"}`}
                  />
                  <span className="flex-1 text-white/75">
                    <strong className="text-white">{sols.rows.length.toLocaleString("fr-FR")}</strong> sites et sols pollués connus de
                    l&apos;État (ex-BASOL), dont {solsClos.toLocaleString("fr-FR")} à l&apos;instruction clôturée
                  </span>
                  <span className="text-white/40">{showSols ? "masquer" : "afficher"}</span>
                </button>
              )}
              <p className="text-[11px] text-white/40">
                Surface des disques proportionnelle aux quantités annuelles déclarées. Seuls les gros sites ont l&apos;obligation de
                déclarer. Un cercle en pointillés signale une position approximative : la bulle du site dit pourquoi.
              </p>
            </div>
          ) : (
            <div className="pp-stagger space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {scale === "gouttes" && (
                  <Pill active={ensemble} onClick={() => setTrois(true)}>
                    Les trois
                  </Pill>
                )}
                {eauKeys.map((k) => (
                  <Pill
                    key={k}
                    active={!ensemble && waterKey === k}
                    onClick={() => {
                      setWaterKey(k);
                      setTrois(false);
                    }}
                  >
                    {EAU[k].short}
                  </Pill>
                ))}
              </div>
              {ensemble ? (
                <EauEnsemble b={ensembleStats} onPick={onPick} />
              ) : (
              <>
              {waterStats && (
                <div className="pp-kpi">
                  <p className="pp-accent-text">
                    {waterStats.over.toLocaleString("fr-FR")}
                  </p>
                  <p className="text-xs leading-relaxed text-white/70">
                    communes où l&apos;eau du robinet a dépassé {waterLa(waterKey)} {w.short} au moins une fois en 12 mois, sur{" "}
                    {waterStats.tested.toLocaleString("fr-FR")} communes analysées.
                  </p>
                </div>
              )}
              {waterStats && waterStats.top.length > 0 && (
                <div>
                  <p className="mb-1 pp-eyebrow">Les pires valeurs</p>
                  <ol className="space-y-0.5">
                    {waterStats.top.map((t, i) => (
                      <li key={t.code}>
                        <button
                          onClick={() => onPick({ label: t.nom, lat: t.lat, lon: t.lon, citycode: t.code })}
                          className="flex w-full items-baseline gap-2 pp-row rounded-lg px-2 py-1 text-left text-xs"
                        >
                          <span className="w-3 tabular-nums text-white/35">{i + 1}</span>
                          <span className="flex-1 truncate text-white/80">{t.nom}</span>
                          <span className="pp-num pp-accent-text">
                            {fmt(t.v, 3)} {w.unit}
                            <span className="text-white/35"> · ×{fmt(t.v / w.limit, 1)}</span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
              {!eau?.rows.length && (
                <p className="text-xs text-white/50">
                  {(eau as { absent?: boolean } | null)?.absent
                    ? "Les analyses de TFA arrivent avec la prochaine collecte mensuelle du contrôle sanitaire."
                    : "Chargement de la carte nationale…"}
                </p>
              )}
              <div>
                <p className="text-sm font-medium">{w.label}</p>
                <p className="mt-1 text-xs leading-relaxed text-white/55">{w.blurb}</p>
                {w.repere && <p className="mt-1.5 text-[11px] leading-relaxed text-amber-200/70">{w.repere}</p>}
              </div>
              {scale !== "gouttes" && <ul className="space-y-1.5">
                {WATER_STEPS.map((s) => (
                  <li key={s.label} className="flex items-center gap-2 text-xs text-white/65">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color, boxShadow: `0 0 8px ${s.color}` }} />
                    {w.repere ? s.label.replace("de la limite", "du repère").replace("la limite", "le repère") : s.label}
                  </li>
                ))}
              </ul>}
              </>
              )}
              <p className="text-[11px] text-white/40">Pire valeur mesurée sur 12 mois, par commune.</p>
            </div>
          )}
          <a
            href="/territoires"
            className="flex max-sm:order-3 items-center justify-between rounded-2xl bg-white/5 px-4 py-3 text-sm text-white/80 ring-1 ring-white/10 transition hover:bg-white/10 hover:text-white"
          >
            <span>Régions, départements, communes : toutes les fiches</span>
            <span aria-hidden="true">→</span>
          </a>
          </div>
          <button
            type="button"
            onClick={() => setAbout(true)}
            aria-haspopup="dialog"
            className={`order-4 items-center justify-between rounded-2xl bg-white/5 px-4 py-3 text-left text-sm text-white/80 ring-1 ring-white/10 sm:hidden ${panelOpen ? "flex" : "hidden"}`}
          >
            Sources, méthode et affichage <span aria-hidden="true">→</span>
          </button>
        </section>

        <div className="flex-1" />

        {!place && feuOuvert && (
          <div className="pointer-events-none flex max-h-[60dvh] sm:max-h-full sm:items-start">
            <FeuCard key={feuOuvert.id} feu={feuOuvert} carte={feuxVu} onClose={fermerReleve} />
          </div>
        )}
        {!place && releve && releveTrouve && (
          <div className="pointer-events-none flex max-h-[60dvh] sm:max-h-full sm:items-start">
            <ReleveCard key={releveVersParam(releve)} releve={releve} terrKey={terrKey} trouve={releveTrouve} terr={terrData} eaux={rivData} indus={indus} masses={masses} air={moulinsVus} nh3={nh3Vu} azote={azVu} rivKey={rivKey} onClose={fermerReleve} onPick={onPick} onSite={setSite} onReleve={setReleve} />
          </div>
        )}
        {place && (
          <div className="pointer-events-none flex max-h-[60dvh] sm:max-h-full sm:items-start">
            <PlaceCard
              key={`${place.lat},${place.lon}`}
              stations={stations}
              indus={indus}
              riv={riv}
              sols={sols}
              dc={dc}
              place={place}
              airGrid={(zoneLieu && airZones[zoneLieu]) || airGrid}
              nowIdx={nowIdx}
              onClose={fermerPlace}
              onSite={setSite}
              lecture={lecture}
              autour={{
                actif: autourOn,
                etat: environs?.etat ?? "charge",
                rayon,
                onRayon: setRayon,
                points: environs?.points ?? [],
                auDela: environs?.auDela ?? null,
                masquees: catsMasquees,
                onMasquees: setCatsMasquees,
                choisi: autourChoisi,
                onChoisi: setAutourChoisi,
                onActif: setAutourOn,
                onReleve: ouvrirReleve,
                onSite: setSite,
                onReessayer: () => {
                  setCasesAutour(null);
                  setEssaiAutour((n) => n + 1);
                },
                precision: place.appareil?.precision,
              }}
            />
          </div>
        )}
      </div>

      <PanneauBoutons ferme={menuFerme} onBascule={basculerMenu} pleinEcran={pleinEcran} onPleinEcran={basculerPlein} />

      {/* Frise temporelle (air) */}
      {moisOn && mois && !anim && (
        <div
          className={`pointer-events-none absolute inset-x-0 bottom-0 justify-center px-2.5 max-sm:bottom-[calc(var(--pp-dock)+8px)] sm:p-5 sm:pl-[var(--pp-gauche)] ${fiche ? "hidden xl:flex xl:pr-[420px]" : "flex xl:pr-[190px]"}`}
        >
          <Frise
            serie={moisSerie}
            idx={moisIdx ?? 0}
            onIdx={(i) => {
              setMoisPlay(false);
              setMoisIdx(i);
            }}
            playing={moisPlay}
            onPlay={() => setMoisPlay((p) => !p)}
            date={moisLabel(mois.months[moisIdx ?? 0])}
            etat={`${RIVER[rivKey].short} · par département`}
            valeur={
              moisSerie[moisIdx ?? 0]
                ? `${fmt(moisSerie[moisIdx ?? 0], isMg(rivKey) ? 1 : 3)} ${RIVER[rivKey].unit} · moyenne des départements`
                : "trop peu d'analyses ce mois-ci"
            }
            reperes={mois.months
              .map((m, i) => [i / Math.max(1, mois.months.length - 1), m] as const)
              .filter(([, m]) => m.endsWith("-01") || m.endsWith("-07"))
              .map(([p, m]) => [p, moisLabel(m)] as [number, string])}
            label="Mois affiché"
            valueText={moisLabel(mois.months[moisIdx ?? 0])}
            cadran={(() => {
              const m = mois.months[moisIdx ?? 0];
              return { pos: (+m.slice(5, 7) - 1) / 12, graduations: ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"], haut: MOIS_FR[+m.slice(5, 7) - 1], bas: m.slice(0, 4) };
            })()}
            action={
              <button
                onClick={() => {
                  setMoisPlay(false);
                  setMoisIdx(null);
                }}
                className="mt-1 text-[10px] text-white/55 underline decoration-white/30 hover:text-white"
              >
                revenir au bilan 24 mois
              </button>
            }
          />
        </div>
      )}

      {mode === "air" && airGrid && !anim && !showSat && !atmoVu && !nh3Vu && !azVu && !moulinsVus && !feuxVu && forme !== "fleurs" && (
        <div
          className={`pointer-events-none absolute inset-x-0 bottom-0 justify-center px-2.5 max-sm:bottom-[calc(var(--pp-dock)+8px)] sm:p-5 sm:pl-[var(--pp-gauche)] ${fiche ? "hidden xl:flex xl:pr-[420px]" : "flex xl:pr-[190px]"}`}
        >
          <Frise
            serie={airSerie}
            idx={timeIdx}
            onIdx={(i) => {
              setPlaying(false);
              setTimeSel(i);
            }}
            playing={playing}
            onPlay={() => setPlaying((p) => !p)}
            date={formatHour(airGrid.times[timeIdx])}
            etat={timeIdx < nowIdx ? "modèle, passé" : timeIdx === nowIdx ? "maintenant" : "prévision"}
            valeur={`${Math.round(airSerie[timeIdx] ?? 0)} ${airUnit(airKey)} · moyenne des grandes villes`}
            reperes={[
              [0, "hier"],
              [nowIdx / Math.max(1, airGrid.times.length - 1), "maintenant"],
              [1, "dans 3 jours"],
            ]}
            label="Heure affichée"
            valueText={formatHour(airGrid.times[timeIdx])}
            cadran={(() => {
              const d = new Date(airGrid.times[timeIdx]);
              return {
                pos: (d.getHours() + d.getMinutes() / 60) / 24,
                graduations: ["0 h", "6 h", "12 h", "18 h"],
                haut: `${d.getHours()} h`,
                bas: d.toLocaleDateString("fr-FR", { weekday: "short", day: "numeric" }),
              };
            })()}
          />
        </div>
      )}

      {feuxVu && feux.data && !anim && (
        <div
          className={`pointer-events-none absolute inset-x-0 bottom-0 justify-center px-2.5 max-sm:bottom-[calc(var(--pp-dock)+8px)] sm:p-5 sm:pl-[var(--pp-gauche)] ${fiche ? "hidden xl:flex xl:pr-[420px]" : "flex xl:pr-[190px]"}`}
        >
          <Frise
            serie={feux.data.jours.map((j) => j[1] ?? 0)}
            idx={feux.jour}
            onIdx={(i) => feux.choisir(feux.data!.jours[i][0])}
            playing={feux.joue}
            onPlay={feux.jouer}
            date={jourLong(feux.data.jours[feux.jour][0])}
            etat="fumée calculée, France"
            valeur={feux.data.jours[feux.jour][1] == null ? "pas de calcul ce jour-là" : `${fmt(feux.data.jours[feux.jour][1]!, 1)} µg/m³ de fumée en moyenne`}
            reperes={[0, 0.25, 0.5, 0.75, 1].map((p) => [p, moisCourt(feux.data!.jours[Math.round(p * (feux.data!.jours.length - 1))][0], p === 0 || p === 1)])}
            label="Jour affiché"
            valueText={jourLong(feux.data.jours[feux.jour][0])}
          />
        </div>
      )}

      {about && (
        <div className="pp-fade absolute inset-0 z-30 flex items-center justify-center bg-[color-mix(in_srgb,var(--pp-bg)_70%,transparent)] p-4 backdrop-blur-sm" onClick={() => setAbout(false)}>
          <div
            ref={aboutRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="pp-about-title"
            tabIndex={-1}
            className="glass pp-panel pp-rise max-h-[85dvh] max-w-lg overflow-y-auto overscroll-contain rounded-3xl p-6 text-sm leading-relaxed text-white/80 outline-none"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-start justify-between gap-3">
              <h2 id="pp-about-title" className="pp-display text-3xl text-white">
                Sources et méthode
              </h2>
              <button
                onClick={() => setAbout(false)}
                className="-m-1.5 rounded-full p-2.5 text-white/70 hover:bg-white/10 hover:text-white"
                aria-label="Fermer"
              >
                <span aria-hidden="true">✕</span>
              </button>
            </div>
            <fieldset className="mb-4 rounded-2xl bg-white/5 p-3 ring-1 ring-white/10">
              <legend className="sr-only">Affichage</legend>
              <p className="mb-2 text-[11px] uppercase tracking-[0.15em] text-white/60">Affichage</p>
              <label className="flex cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 accent-[rgb(var(--accent))]"
                  checked={palette === "cvd"}
                  onChange={(e) => setPalette(e.target.checked ? "cvd" : "std")}
                />
                <span>
                  <span className="text-white">Couleurs adaptées au daltonisme</span>
                  <span className="block text-xs text-white/60">
                    Dégradés lisibles sans distinguer le rouge du vert (palette « plasma » et couleurs Okabe-Ito). La page se recharge.
                  </span>
                </span>
              </label>
              <label className="mt-3 flex cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 accent-[rgb(var(--accent))]"
                  checked={!showWind && !showPlumes}
                  onChange={(e) => {
                    setShowWind(!e.target.checked);
                    setShowPlumes(!e.target.checked);
                  }}
                />
                <span>
                  <span className="text-white">Couper les animations</span>
                  <span className="block text-xs text-white/60">Particules de vent, panaches industriels et apparition des cartes en vague.</span>
                </span>
              </label>
            </fieldset>
            <p className="mb-3">
              <strong className="text-white">Air.</strong> Prévisions horaires du service européen Copernicus (CAMS Europe), récupérées via l&apos;API ouverte Open-Meteo.
              Pour l&apos;ozone, les particules et le NO₂, la carte, les grandes villes et les fiches lisent la même grille, un point tous les
              10 km environ ; pour les pollens, la carte relie des points espacés de 50 à 80 km. Les couleurs vont du quart à huit fois la valeur guide de l&apos;OMS (2021), qui porte sur 24 h
              (8 h pour l&apos;ozone). C&apos;est un modèle : il lisse les pics locaux (rues, abords d&apos;usines). Les stations donnent des
              mesures officielles non encore validées ; une station muette depuis plus de 6 heures n&apos;est pas affichée.
            </p>
            <p className="mb-3">
              <strong className="text-white">Eau du robinet.</strong> Résultats du contrôle sanitaire réglementaire des ARS (base SISE-Eaux),
              via l&apos;API Hub&apos;Eau « Qualité de l&apos;eau potable ». Sur la carte : pire valeur mesurée sur 12 mois dans chaque
              commune. Une commune peut être desservie par plusieurs réseaux : un dépassement ne concerne pas forcément tous les foyers.
              {eau?.updated && ` Dernière mise à jour : ${new Date(eau.updated).toLocaleDateString("fr-FR")}.`}
            </p>
            <p className="mb-3">
              <strong className="text-white">Stations de mesure.</strong> Concentrations horaires mesurées par les associations agréées
              (AASQA), diffusées en temps réel par le LCSQA (données non encore validées).
            </p>
            <p className="mb-3">
              <strong className="text-white">Data centers.</strong> Centres de données recensés dans OpenStreetMap (© contributeurs
              OpenStreetMap, ODbL). Le recensement est incomplet ; pour une carte européenne détaillée avec électricité et eau
              estimées, voir{" "}
              <a className="underline" href="https://datacenterbombs.org/fr/" target="_blank" rel="noreferrer">
                Data Center Bombs
              </a>{" "}
              (Data for Good, Hubblo, Investigate Europe).
            </p>
            <p className="mb-3">
              <strong className="text-white">Sols pollués.</strong> Sites pollués ou potentiellement pollués appelant une action des
              pouvoirs publics (ex-BASOL), service WFS de Géorisques. Clair : instruction en cours ; foncé : instruction clôturée
              (la pollution peut rester en place, avec des restrictions d&apos;usage).
            </p>
            <p className="mb-3">
              <strong className="text-white">Rivières.</strong> Analyses des réseaux de surveillance des cours d&apos;eau (agences de
              l&apos;eau, OFB) via l&apos;API Hub&apos;Eau « Qualité des cours d&apos;eau ». Les données arrivent avec plusieurs mois de
              décalage. Une valeur « non quantifiée » est sous le seuil de mesure du laboratoire.
            </p>
            <p className="mb-3">
              <strong className="text-white">NO₂ vu du satellite.</strong> Colonne troposphérique de NO₂ mesurée par l&apos;instrument
              TROPOMI du satellite européen Sentinel-5P (Copernicus), moyenne des trente derniers jours disponibles, mesures de
              qualité d&apos;au moins 75 % seulement (ciel dégagé). Fichiers convertis par MEEO et diffusés sur le registre de
              données ouvertes d&apos;AWS.
            </p>
            <p className="mb-3">
              <strong className="text-white">Feux et fumée.</strong> Surfaces brûlées de plus de 100 hectares cartographiées par satellite (EFFIS,
              Copernicus) sur les douze derniers mois ; elles comptent aussi les brûlages de landes et de pâtures, et peuvent différer du bilan
              des préfectures. Fumée : particules PM10 des feux au ras du sol, calculées par le modèle européen CAMS (Copernicus), via Open-Meteo ;
              Copernicus précise que cette donnée est expérimentale et non validée. Points : PM10 de toutes origines mesurées par les stations
              (LCSQA et AASQA), en moyenne sur le jour.
            </p>
            <p className="mb-3">
              <strong className="text-white">Pollens.</strong> Prévisions de concentration de six pollens par le modèle européen CAMS
              (Copernicus), via Open-Meteo. Le repère est le seuil d&apos;exposition élevée retenu par Atmo France pour son indice
              pollen (2025). Hors saison, le modèle est à zéro.
            </p>
            <p className="mb-3">
              <strong className="text-white">Nappes phréatiques.</strong> Analyses des eaux souterraines de la banque ADES (BRGM,
              agences de l&apos;eau, ARS) via l&apos;API Hub&apos;Eau « Qualité des nappes », sur 24 mois : nitrates, atrazine déséthyl et somme
              de 20 PFAS. Contours des nappes : masses d&apos;eau souterraine du rapportage 2022 (Sandre, Licence Ouverte). Un point de mesure est un forage, une source ou un captage ; ce n&apos;est pas l&apos;eau distribuée au robinet.
            </p>
            <p className="mb-3">
              <strong className="text-white">Industrie.</strong> Registre français des émissions polluantes (IREP, Géorisques) : quantités
              annuelles déclarées par les exploitants des principales installations classées, au-dessus de seuils réglementaires.
              {indus && ` Déclarations ${indus.annee}.`} Un rejet déclaré n&apos;est pas une infraction : c&apos;est une donnée de
              transparence.
            </p>
            <p className="mb-3">
              <strong className="text-white">Territoire.</strong> Pesticides : achats de substances actives déclarés par les
              distributeurs à la banque nationale des ventes (BNV-D, OFB), par code postal de l&apos;acheteur, dernière année publiée ;
              rapportés à la surface des communes du code postal (base officielle des codes postaux de La Poste). Le lieu
              d&apos;achat n&apos;est pas forcément celui de l&apos;épandage et les codes postaux de moins de six exploitations sont
              masqués. Anciens sites industriels : carte CASIAS (ex-BASIAS, BRGM) et secteurs d&apos;information sur les sols, WFS
              Géorisques. Radon : potentiel radon des communes (IRSN, 2019, découpage communal de l&apos;époque). Baignade : dernier
              classement des sites surveillés par les ARS (ministère de la Santé), via data.gouv.fr. Artificialisation : consommation
              d&apos;espaces naturels, agricoles et forestiers mesurée chaque année par le Cerema à partir des fichiers fonciers (Portail
              national de l&apos;artificialisation), et part du sol artificialisé ou imperméabilisé selon l&apos;OCS GE de l&apos;IGN, agrégée
              par commune par Mon Diagnostic Artificialisation. Stations d&apos;épuration : avis annuel de l&apos;État sur les stations de
              2 000 équivalents-habitants et plus (portail national de l&apos;assainissement collectif). Une station sans avis n&apos;est
              jamais comptée comme conforme. Navires : émissions dans l&apos;air estimées par l&apos;inventaire européen EMEP/CEIP, par
              maille de 0,1 degré, dans les eaux françaises de métropole (limites : Marine Regions). La place des routes date de 2019.
              Déchets des plages : comptages de la surveillance officielle (Cedre et partenaires) sur 100 m,
              publiés par EMODnet Chemistry ; un échantillon d&apos;une soixantaine de plages de métropole.
              Médicaments dans les rivières : huit molécules cherchées dans tous les grands bassins (Hub&apos;Eau),
              comptées comme trouvées à partir du même seuil partout ; les analyses trop peu sensibles sont écartées, jamais lues comme des zéros.
              Anciennes mines : titres miniers expirés du cadastre minier Camino, secteurs de déchets
              miniers classés par l&apos;État (inventaire de la directive 2006/21/CE, état 2024, placé à quelques kilomètres près) et
              sites d&apos;uranium de la base MIMAUSA de l&apos;ASNR. Ce classement dit un risque possible, pas une pollution mesurée.
              Niveau de vie : médiane de chaque commune (Insee, Filosofi), rapprochée du NO₂ de fond
              (Ineris) et de la distance entre la mairie et le site Seveso le plus proche. Les cinq groupes comptent chacun un
              cinquième des habitants ; une commune mêle des habitants modestes et aisés, et un lien ne prouve pas une cause. Algues vertes : surfaces échouées et nitrates des rivières bretonnes, rapport de la Cour
              des comptes de juillet 2026 (mesures du CEVA, de la DREAL et de l&apos;agence de l&apos;eau) ; de près, grille de 25 mètres
              des algues en putréfaction, DREAL Bretagne.
            </p>
            <p className="mb-3">
              <strong className="text-white">Agrégats et rendus.</strong> Aucune valeur n&apos;est inventée. Les vues Communes, Maille,
              Bassins, Départements, Régions et Tuiles sont des moyennes ou des parts de dépassement calculées sur les mesures, et
              un territoire avec trop peu de mesures reste gris. Les rubans de rivière relient les stations d&apos;un même cours
              d&apos;eau : entre deux stations la couleur est interpolée, et le tracé est simplifié (HydroRIVERS, © WWF ; Natural Earth
              pour les grands fleuves).
              Les panaches industriels suivent le vent réel mais ne sont pas un modèle de dispersion. Contours : IGN Admin Express
              (communes), france-geojson d&apos;après l&apos;IGN (départements, régions), OpenStreetMap (parcs nationaux et régionaux,
              recensement incomplet).
            </p>
            <p className="mb-3">
              <strong className="text-white">PFAS.</strong> Paramètre « somme de 20 PFAS », limite de 0,1 µg/L applicable depuis janvier 2026
              (directive européenne 2020/2184).
            </p>
            <p className="mb-3">
              <a href="/donnees" className="text-teal-300 underline decoration-teal-300/40 hover:decoration-teal-300">
                État des données
              </a>{" "}
              : date de dernière mise à jour de chaque source, contrôles appliqués et éléments écartés.
            </p>
            <p className="text-white/50">
              Données publiques françaises sous Licence Ouverte, air prévu sous CC BY 4.0 (Copernicus CAMS, Open-Meteo), OpenStreetMap et
              indice ATMO sous ODbL, accidents de la base ARIA (BARPI) réservés aux usages non commerciaux. Fond de carte © CARTO, © les
              contributeurs d&apos;OpenStreetMap. Adresses : Géoplateforme IGN.{" "}
              <a href="/licences" className="underline underline-offset-2 hover:text-white">
                Toutes les sources et licences
              </a>
            </p>
          </div>
        </div>
      )}

      <Intro
        open={intro}
        onOpenChange={setIntro}
        search={(done) => (
          <Search
            id="pp-intro-search"
            onPick={(p) => {
              onPick(p);
              done();
            }}
          />
        )}
        onChoose={(m) => {
          setMode(m);
          if (m === "rivieres") {
            setMilieu("riv");
            if ((RIVER[rivKey].milieu ?? "riv") !== "riv") setRivKey(riverKeys("riv")[0]);
          }
        }}
      />
    </main>
  );
}
