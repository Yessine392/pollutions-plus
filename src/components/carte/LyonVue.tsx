"use client";

// Lyon rue par rue : une carte à part, ouverte par-dessus celle de la France, où l'on descend entre les immeubles.
// La carte de France reste à plat et s'arrête à l'échelle d'un quartier ; ici la caméra s'incline et tourne.

import * as maplibregl from "maplibre-gl";
import type { Map as MLMap } from "maplibre-gl";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import {
  type Couche,
  COUCHES,
  direNo2,
  type Immeuble,
  jugerBruit,
  jugerNo2,
  legendeLyon,
  lireImmeuble,
  lireVille,
  type LyonInfos,
  NO2_MAX,
  REPERES,
  repereLyon,
  secteurEn,
  type SecteurLyon,
  type StationLyon,
  teinteLyon,
  valeurEn,
  type Ville,
  Viseur,
} from "@/lib/lyon";
import { LyonLayer } from "@/lib/lyonLayer";
import { SourcesDonnees } from "@/components/site/SourcesDonnees";
import { usePiege } from "@/lib/usePiege";

const FOND = { sombre: "#0a0d16", clair: "#ece8df" };
// .glass impose position: relative, hors des couches de Tailwind
const POSE = { position: "absolute" } as const;
type Choix = { quoi: "immeuble"; d: Immeuble } | { quoi: "station"; d: StationLyon } | { quoi: "secteur"; d: SecteurLyon };
type Donnees = { infos: LyonInfos; ville: Ville; viseur: Viseur };
declare global {
  interface Window {
    /** pour les tests et les captures */
    __lyon?: { map: MLMap; couche: LyonLayer };
  }
}

const nombre = (v: number) => v.toLocaleString("fr-FR", { maximumFractionDigits: 1 });
const pct = (v: number) => `${Math.round(v * 100)} %`;
const css = ({ rvb }: { rvb: number[] }) => `rgb(${rvb.join(" ")})`;

/** Noms, stations et parcelles posés sur la ville : du HTML, pour rester nets, lisibles et utilisables au clavier. */
function poserEtiquettes(boite: HTMLElement, couche: LyonLayer, { infos, ville, viseur }: Donnees, onChoix: (c: Choix) => void) {
  type E = { el: HTMLElement; x: number; y: number; z: number; l: number; h: number; vu: (z: number, c: Couche) => boolean; bouton: boolean; texte: () => void };
  const sol = (x: number, y: number) => valeurEn(ville.alt, infos.emprise, x, y) / 10;
  const liste: E[] = [];
  const ajouter = (o: Omit<E, "el" | "l" | "bouton" | "texte"> & { classe: string; l?: number; texte: string; html?: (el: HTMLElement) => void; clic?: () => void }) => {
    const el = document.createElement(o.clic ? "button" : "span");
    el.className = `pp-lyon-mot ${o.classe}`;
    el.hidden = true;
    if (o.clic) {
      (el as HTMLButtonElement).type = "button";
      el.addEventListener("click", o.clic);
    }
    if (o.html) o.html(el);
    else el.textContent = o.texte;
    // les noms de rue n'entrent dans la page qu'une fois utiles : ils sont près de deux mille
    if (o.clic) boite.append(el);
    liste.push({ el, x: o.x, y: o.y, z: o.z, h: o.h, vu: o.vu, l: o.l ?? o.texte.length * 7 + 10, bouton: !!o.clic, texte: () => el.isConnected || boite.append(el) });
  };
  for (const s of infos.stations) {
    const c = s.quoi;
    ajouter({
      classe: "pp-lyon-station",
      texte: s.nom,
      l: 58,
      h: 30,
      x: s.x,
      y: s.y,
      z: sol(s.x, s.y) + 32,
      vu: (_z, k) => k === c,
      clic: () => onChoix({ quoi: "station", d: s }),
      html: (el) => {
        el.setAttribute("aria-label", `Station ${s.nom} : ${nombre(s.mesure)} ${c === "air" ? "microgrammes par mètre cube" : "décibels la nuit"}, mesuré`);
        el.textContent = String(Math.round(s.mesure));
        const u = document.createElement("small");
        u.textContent = c === "air" ? "µg" : "dB";
        el.append(u);
      },
    });
  }
  for (const s of infos.secteurs)
    ajouter({
      classe: "pp-lyon-parcelle",
      texte: s.nom,
      l: 18,
      h: 18,
      x: s.x,
      y: s.y,
      z: sol(s.x, s.y) + 22,
      vu: (_z, k) => k === "sols",
      clic: () => onChoix({ quoi: "secteur", d: s }),
      html: (el) => el.setAttribute("aria-label", `Sol à surveiller : ${s.nom}`),
    });
  for (const [nom, x, y] of infos.quartiers) ajouter({ classe: "pp-lyon-quartier", texte: nom, l: nom.length * 9 + 14, h: 20, x, y, z: sol(x, y) + 45, vu: (z) => z < 15.8 });
  for (const [nom, x, y, rang] of infos.rues) ajouter({ classe: "pp-lyon-rue", texte: nom, h: 15, x, y, z: sol(x, y) + 2, vu: (z) => z >= (rang <= 1 ? 14.8 : rang === 2 ? 15.4 : 16) });

  return (map: MLMap, active: Couche) => {
    const { clientWidth: l, clientHeight: h } = map.getCanvas();
    const z = map.getZoom();
    // rien ne s'écrit sous les panneaux
    const caches = [...(boite.parentElement?.querySelectorAll("[data-cache]") ?? [])].map((c): [number, number, number, number] => {
      const b = c.getBoundingClientRect();
      return [b.left, b.top, b.right, b.bottom];
    });
    const pris = [...caches];
    const camera = couche.volume === 1 ? couche.regard(l / 2, h / 2, viseur.bas)?.[0] : null;
    for (const e of liste) {
      const p = e.vu(z, active) && couche.vague > 0.75 ? couche.projeter(e.x, e.y, e.z) : null;
      // au loin, les noms s'entassent sans plus rien désigner
      let ok = !!p && (e.bouton || p.w < couche.recul * 2.2) && p.x > 10 && p.x < l - 10 && p.y > 10 && p.y < h - 10;
      if (ok && p) {
        const b: [number, number, number, number] = [p.x - e.l / 2, p.y - e.h, p.x + e.l / 2, p.y];
        // un nom laisse sa place ; un bouton ne s'efface que sous un panneau
        if ((e.bouton ? caches : pris).some((q) => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1])) ok = false;
        // compté depuis les toits ordinaires : un nom de rue reste lisible au-dessus de son îlot, pas à travers une tour
        else if (camera && !e.bouton && viseur.masque([e.x, e.y, e.z + 18], camera)) ok = false;
        else pris.push(b);
      }
      if (ok && p) {
        e.texte();
        e.el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -100%)`;
      }
      if (e.el.hidden === ok) e.el.hidden = !ok;
    }
  };
}

function Ligne({ nom, valeur, unite, couleur, children }: { nom: string; valeur: string; unite?: string; couleur?: string; children?: ReactNode }) {
  return (
    <div className="border-t border-white/10 pt-3">
      <p className="flex items-center gap-2 text-xs text-white/65">
        {couleur && <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-white/20" style={{ background: couleur }} />}
        {nom}
      </p>
      <p className="mt-0.5 text-2xl font-semibold leading-tight">
        <span className={unite ? "pp-num" : "text-xl"}>{valeur}</span> {unite && <span className="text-xs font-normal text-white/60">{unite}</span>}
      </p>
      {children && <p className="mt-1 text-xs leading-relaxed text-white/70">{children}</p>}
    </div>
  );
}

function Fiche({ choix, infos, clair, onClose }: { choix: Choix; infos: LyonInfos; clair: boolean; onClose: () => void }) {
  const titreRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => titreRef.current?.focus({ preventScroll: true }), [choix]);
  const teinte = (c: Couche, v: number) => css(teinteLyon(c, v, clair));
  const titre = choix.quoi === "immeuble" ? `Immeuble de ${choix.d.hauteur} m` : choix.d.nom;
  const sur = choix.quoi === "immeuble" ? "Au pied des façades" : choix.quoi === "station" ? (choix.d.quoi === "air" ? "Station de mesure de l'air" : "Micro de mesure du bruit") : "Sol à surveiller";
  return (
    <aside aria-labelledby="pp-lyon-fiche" data-cache style={POSE} className="glass pp-panel pp-fade z-10 flex flex-col overflow-hidden rounded-3xl max-sm:inset-x-2 max-sm:bottom-2 max-sm:max-h-[58%] sm:right-4 sm:top-20 sm:max-h-[calc(100%-7rem)] sm:w-[330px]">
      <header className="flex items-start justify-between gap-3 p-4 pb-3">
        <div className="min-w-0">
          <p className="pp-eyebrow">{sur}</p>
          <h3 id="pp-lyon-fiche" ref={titreRef} tabIndex={-1} className="pp-display mt-1 text-2xl leading-tight outline-none [overflow-wrap:anywhere]">
            {titre}
          </h3>
        </div>
        <button type="button" onClick={onClose} className="-m-1 rounded-full p-2.5 text-white/70 hover:bg-white/10 hover:text-white" aria-label="Fermer la fiche">
          <span aria-hidden="true">✕</span>
        </button>
      </header>
      <div className="space-y-3 overflow-y-auto overscroll-contain p-4 pt-0">
        {choix.quoi === "immeuble" && (
          <>
            <Ligne nom={`Dioxyde d'azote, moyenne ${infos.annee}`} valeur={direNo2(choix.d.no2)} unite="µg/m³" couleur={teinte("air", choix.d.no2)}>
              {choix.d.no2 >= NO2_MAX ? "Tout près d'une bouche de tunnel, le calcul s'emballe : on retient seulement que l'air y est très chargé." : `Au bord le plus exposé, ${jugerNo2(choix.d.no2)}.`}
            </Ligne>
            <Ligne nom={`Bruit des routes la nuit, ${infos.annee_bruit}`} valeur={choix.d.bruit === null ? "Faible" : nombre(Math.round(choix.d.bruit))} unite={choix.d.bruit === null ? undefined : "dB"} couleur={teinte("bruit", choix.d.bruit ?? 40)}>
              {choix.d.bruit === null ? "La carte du bruit ne donne pas de valeur ici : la route s'y entend peu." : `Au bord le plus exposé, ${jugerBruit(choix.d.bruit)}.`}
            </Ligne>
            <Ligne nom="Sol" valeur={choix.d.secteur ? "À surveiller" : "Rien de signalé"} couleur={teinte("sols", choix.d.secteur ? 255 : 0)}>
              {choix.d.secteur ? `L'immeuble est dans le secteur « ${choix.d.secteur.nom} ».` : "Aucun secteur officiel ne couvre cet immeuble. Cela ne prouve pas que le sol est propre."}
            </Ligne>
            <p className="border-t border-white/10 pt-3 text-[11px] leading-relaxed text-white/60">L&apos;air et le bruit viennent de calculs officiels, pas de mesures faites devant cet immeuble. L&apos;air intérieur n&apos;est pas décrit.</p>
          </>
        )}
        {choix.quoi === "station" && (
          <>
            <Ligne nom={choix.d.quoi === "air" ? `Mesuré, moyenne ${choix.d.annee}` : `Mesuré, nuit ordinaire de ${choix.d.annee}`} valeur={nombre(choix.d.mesure)} unite={choix.d.quoi === "air" ? "µg/m³ de NO₂" : "dB"} couleur={teinte(choix.d.quoi, choix.d.mesure)}>
              {choix.d.quoi === "air" ? `C'est ${jugerNo2(choix.d.mesure)}.` : `C'est ${jugerBruit(choix.d.mesure)}. Une nuit sur deux est plus bruyante, sur ${choix.d.nuits} nuits.`}
            </Ligne>
            <Ligne nom="Calculé au même endroit" valeur={nombre(choix.d.modele)} unite={choix.d.quoi === "air" ? "µg/m³" : "dB"} couleur={teinte(choix.d.quoi, choix.d.modele)}>
              {choix.d.quoi === "air" ? "C'est la valeur qui colore la ville à cet endroit." : "C'est la valeur qui colore la ville. Le micro entend tout, le calcul ne compte que les routes : les deux peuvent s'écarter."}
            </Ligne>
          </>
        )}
        {choix.quoi === "secteur" && (
          <>
            <p className="text-sm text-white/80 first-letter:uppercase">{choix.d.adresse}</p>
            <Ligne nom="Surface" valeur={nombre(choix.d.ha)} unite="ha" couleur={teinte("sols", choix.d.sorte === "sis" ? 255 : 128)}>
              {choix.d.sorte === "sis"
                ? "Secteur d'information sur les sols : l'État connaît une pollution ici, et une étude du sol est demandée avant de construire."
                : "Servitude d'utilité publique : la pollution qui reste dans le sol limite ce que l'on peut y faire."}
            </Ligne>
            <a href={choix.d.url} target="_blank" rel="noopener" className="inline-block text-sm text-[rgb(var(--accent))] underline underline-offset-4">
              Lire la fiche officielle sur Géorisques <span aria-hidden="true">↗</span>
            </a>
          </>
        )}
      </div>
    </aside>
  );
}

function Legende({ couche, infos, clair }: { couche: Couche; infos: LyonInfos; clair: boolean }) {
  const { chiffres: c } = infos;
  if (couche === "sols")
    return (
      <>
        <ul className="space-y-1.5 text-xs text-white/75">
          {([[255, "Pollution connue, étude demandée avant de construire"], [128, "Usage du terrain limité par une servitude"]] as const).map(([v, mot]) => (
            <li key={v} className="flex items-center gap-2">
              <span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-sm" style={{ background: css(teinteLyon("sols", v, clair)) }} />
              {mot}
            </li>
          ))}
        </ul>
        <p className="mt-2.5 text-xs leading-relaxed text-white/70 max-sm:hidden">{infos.secteurs.length} terrains sont signalés dans ce cadre. Ailleurs, rien de signalé ne veut pas dire que le sol est propre.</p>
      </>
    );
  const { fond, ou } = legendeLyon(couche, clair);
  const r = REPERES[couche];
  const reperes = Object.entries(r)
    .map(([k, v]) => ({ v, mot: k === "oms" ? "OMS" : k === "europe" ? "Europe 2030" : "limite" }))
    .filter(({ v }) => ou(v) >= 0);
  const [de, a] = couche === "air" ? [13, "45 et plus"] : [40, "75"];
  return (
    <>
      <p className="mb-1.5 text-xs text-white/65">{couche === "air" ? `Dioxyde d'azote, moyenne ${infos.annee}, en µg/m³` : `Bruit des routes la nuit, ${infos.annee_bruit}, en décibels`}</p>
      <div className="relative h-2.5 rounded-full ring-1 ring-white/15" style={{ background: fond }}>
        {reperes.map(({ v }) => (
          <span key={v} className="absolute -bottom-1 -top-1 w-0.5 rounded-full bg-white" style={{ left: `${ou(v)}%` }} />
        ))}
      </div>
      <div className="relative mt-1 flex h-4 justify-between text-[11px] text-white/65">
        <span className="pp-num">{de}</span>
        {reperes.map(({ v, mot }) => (
          <span key={v} className="absolute -translate-x-1/2 whitespace-nowrap text-white/90" style={{ left: `${ou(v)}%` }}>
            <span className="pp-num">{v}</span> {mot}
          </span>
        ))}
        <span className="pp-num">{a}</span>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-white/70 max-sm:hidden">
        {couche === "air"
          ? `Partout dans ce cadre, l'air dépasse le repère de l'OMS (${REPERES.air.oms}) : le point le plus préservé est à ${Math.round(c.no2_min)}. ${pct(c.no2_20)} des logements sont dans un immeuble dont un côté dépasse ${REPERES.air.europe}, la limite européenne de 2030.`
          : `${pct(c.nuit_45)} des logements sont dans un immeuble dont un côté dépasse ${REPERES.bruit.oms} dB, le repère de l'OMS pour la nuit, et ${pct(c.nuit_62)} dépassent la valeur limite française de ${REPERES.bruit.france}.`}
      </p>
    </>
  );
}

export default function LyonVue({ couche, onCouche, plat, onPlat, sombre, onClose }: { couche: Couche; onCouche: (c: Couche) => void; plat: boolean; onPlat: (v: boolean) => void; sombre: boolean; onClose: () => void }) {
  const vueRef = useRef<HTMLDivElement>(null);
  const carteRef = useRef<HTMLDivElement>(null);
  const motsRef = useRef<HTMLDivElement>(null);
  const titreRef = useRef<HTMLHeadingElement>(null);
  const coucheRef = useRef(couche);
  const platRef = useRef(plat);
  const api = useRef<{ map: MLMap; couche: LyonLayer } | null>(null);
  const [donnees, setDonnees] = useState<Donnees | "panne" | null>(null);
  const [sans, setSans] = useState(false);
  const [choix, setChoix] = useState<Choix | null>(null);
  usePiege(vueRef);

  useEffect(() => {
    titreRef.current?.focus({ preventScroll: true });
    const c = new AbortController();
    const lire = async (f: string) => {
      const r = await fetch(f, { signal: c.signal });
      if (!r.ok) throw new Error(`${f} : ${r.status}`);
      return r;
    };
    Promise.all([lire("/data/lyon.json").then((r) => r.json() as Promise<LyonInfos>), lire("/data/lyon/ville.bin").then((r) => r.arrayBuffer())])
      .then(([infos, brut]) => {
        const ville = lireVille(brut, infos);
        setDonnees({ infos, ville, viseur: new Viseur(ville, infos) });
      })
      .catch(() => {
        if (!c.signal.aborted) setDonnees("panne");
      });
    return () => c.abort();
  }, []);

  useEffect(() => {
    if (!donnees || donnees === "panne" || !carteRef.current || !motsRef.current) return;
    const { infos, viseur, ville } = donnees;
    const fond = sombre ? FOND.sombre : FOND.clair;
    const { versLonLat, versLocal } = repereLyon(infos.centre);
    const [o, s, e, n] = infos.emprise;
    const borne = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
    const etroit = carteRef.current.clientWidth < 640;
    const calme = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const arrivee = { center: versLonLat(-250, -80), zoom: (etroit ? 13.6 : 14.35) - (coucheRef.current === "sols" ? 0.9 : 0), pitch: platRef.current ? 0 : 58, bearing: platRef.current ? 0 : 24 };
    let map: MLMap;
    try {
      map = new maplibregl.Map({
        container: carteRef.current,
        style: { version: 8, sources: {}, layers: [{ id: "fond", type: "background", paint: { "background-color": fond } }] },
        ...arrivee,
        ...(calme ? {} : { zoom: arrivee.zoom - 1.3, bearing: arrivee.bearing - 22 }),
        minZoom: 11.5,
        maxZoom: 18,
        maxPitch: 70,
        attributionControl: false,
        renderWorldCopies: false,
        canvasContextAttributes: { antialias: true },
        // le centre de l'écran reste dans la ville, sans forcer le zoom comme le ferait maxBounds
        transformConstrain: (c, zoom) => {
          const [x, y] = versLocal(c.lng, c.lat);
          return { center: new maplibregl.LngLat(...versLonLat(borne(x, o + 300, e - 300), borne(y, s + 300, n - 300))), zoom: borne(zoom, 11.5, 18) };
        },
      });
    } catch {
      queueMicrotask(() => setSans(true));
      return;
    }
    // la ville se cadre dans ce que le panneau laisse libre
    map.setPadding({ left: etroit ? 0 : 340, top: etroit ? 150 : 0, right: 0, bottom: 0 });
    const calque = new LyonLayer(ville, infos, { sombre, fond, couche: coucheRef.current, plat: platRef.current, onFail: () => setSans(true) });
    const boite = motsRef.current;
    const placer = poserEtiquettes(boite, calque, donnees, setChoix);
    calque.onImage = () => placer(map, coucheRef.current);
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "bottom-right");
    map.on("load", () => {
      map.addLayer(calque);
      if (!calme) map.easeTo({ ...arrivee, duration: 3600, easing: (t) => 1 - (1 - t) ** 3 });
    });
    const lire = (x: number, y: number) => {
      const r = calque.regard(x, y, platRef.current ? 0 : viseur.bas);
      const v = r && viseur.viser(r[0], r[1], platRef.current);
      if (!v) return setChoix(null);
      if (v.i >= 0) return setChoix({ quoi: "immeuble", d: lireImmeuble(ville, infos, v.i) });
      const secteur = coucheRef.current === "sols" ? secteurEn(infos, v.x, v.y) : null;
      setChoix(secteur && { quoi: "secteur", d: secteur });
    };
    map.on("click", (ev) => lire(ev.point.x, ev.point.y));
    const toile = map.getCanvas();
    toile.style.cursor = "pointer";
    toile.setAttribute("aria-label", "Carte de Lyon. Flèches pour se déplacer, plus et moins pour zoomer, Entrée pour lire l'immeuble au centre.");
    const onEntree = (ev: KeyboardEvent) => {
      if (ev.key === "Enter") lire(toile.clientWidth / 2, toile.clientHeight / 2);
    };
    toile.addEventListener("keydown", onEntree);
    api.current = { map, couche: calque };
    window.__lyon = api.current;
    return () => {
      api.current = null;
      delete window.__lyon;
      boite.replaceChildren();
      map.remove();
    };
  }, [donnees, sombre]);

  useEffect(() => {
    coucheRef.current = couche;
    api.current?.couche.setCouche(couche);
  }, [couche]);
  useEffect(() => {
    if (platRef.current === plat) return;
    platRef.current = plat;
    const a = api.current;
    if (!a) return;
    a.couche.setPlat(plat);
    a.map.easeTo({ pitch: plat ? 0 : 58, bearing: plat ? 0 : 24, duration: 900 });
  }, [plat]);
  const immeuble = choix?.quoi === "immeuble" ? choix.d.i : -1;
  useEffect(() => api.current?.couche.setChoisi(immeuble), [immeuble]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (choix) setChoix(null);
      else onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [choix, onClose]);

  const infos = donnees && donnees !== "panne" ? donnees.infos : null;
  const accent = useMemo(() => ({ air: sombre ? "255 122 64" : "200 58 26", bruit: sombre ? "79 160 255" : "26 95 192", sols: sombre ? "166 220 44" : "86 116 10" })[couche], [couche, sombre]);
  return (
    <div
      ref={vueRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="pp-lyon-titre"
      data-couche={couche}
      className="pp-lyon pp-fade fixed inset-0 z-40 overflow-hidden text-white"
      style={{ background: sombre ? FOND.sombre : FOND.clair, ["--accent" as string]: accent }}
    >
      <div className="absolute inset-0">
        <div ref={carteRef} className="h-full w-full" />
      </div>
      <div ref={motsRef} className="pointer-events-none absolute inset-0 overflow-hidden" />

      <button type="button" data-cache onClick={onClose} className="glass right-3 top-3 z-10 rounded-full px-4 py-2 text-sm font-medium sm:right-4 sm:top-4" style={POSE}>
        <span aria-hidden="true">✕</span> <span className="max-sm:sr-only">Retour à la France</span>
      </button>

      <section data-cache style={POSE} className="glass pp-panel left-2 top-2 z-10 rounded-3xl p-3.5 max-sm:right-16 sm:left-4 sm:top-4 sm:w-[348px] sm:p-5">
        <p className="pp-eyebrow max-sm:hidden">Une ville de près</p>
        <h2 id="pp-lyon-titre" ref={titreRef} tabIndex={-1} className="pp-display text-xl leading-tight outline-none sm:mt-1 sm:text-[1.9rem]">
          Lyon, rue par rue
        </h2>
        <p className="mt-2 text-xs leading-relaxed text-white/70 max-sm:hidden">
          {couche === "sols" ? "Les terrains où l'État signale une pollution du sol, parmi les immeubles, à la hauteur relevée par l'IGN." : `Chaque immeuble a la hauteur relevée par l'IGN. ${couche === "air" ? "L'air pollué" : "Le bruit"} de la rue éclaire le bas des façades : plus c'est vif, plus on y est exposé.`}
        </p>
        <div role="group" aria-label="Ce que montre la ville" className="pp-seg mt-3 flex p-1">
          {COUCHES.map((c) => (
            <button key={c.id} type="button" data-active={couche === c.id} aria-pressed={couche === c.id} onClick={() => onCouche(c.id)} className="pp-seg-btn flex-auto whitespace-nowrap rounded-xl px-2 py-1.5 text-xs font-medium">
              {c.nom}
            </button>
          ))}
        </div>
        {infos && (
          <div className="mt-3">
            <Legende couche={couche} infos={infos} clair={!sombre} />
          </div>
        )}
        <div role="group" aria-label="Forme de la ville" className="mt-3 flex gap-1.5">
          {([[false, "En 3D"], [true, "À plat"]] as const).map(([v, mot]) => (
            <button
              key={mot}
              type="button"
              onClick={() => onPlat(v)}
              aria-pressed={plat === v}
              className={`flex-1 rounded-full px-2 py-1.5 text-xs ring-1 transition ${plat === v ? "bg-white/15 text-white ring-white/30" : "bg-white/5 text-white/65 ring-white/10"}`}
            >
              {mot}
            </button>
          ))}
        </div>
        <details className="mt-3 text-[11px] leading-relaxed text-white/60">
          <summary className="cursor-pointer">Sources et limites</summary>
          <SourcesDonnees ids={["airLyon", "bruitLyon", "microsLyon", "sis", "bdTopo"]} className="mt-1.5" />
          <p className="mt-1.5">Les couleurs viennent de calculs. Les pastilles rondes sont des mesures. Touchez un immeuble ou une pastille pour lire ses chiffres.</p>
        </details>
      </section>

      {(!donnees || donnees === "panne" || sans) && (
        <p role="status" style={POSE} className="glass left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full px-5 py-2.5 text-sm">
          {sans ? "Cet appareil ne sait pas dessiner cette carte." : donnees === "panne" ? "La carte de Lyon n'est pas disponible pour le moment." : "Lyon se construit…"}
        </p>
      )}
      {choix && infos && <Fiche choix={choix} infos={infos} clair={!sombre} onClose={() => setChoix(null)} />}
    </div>
  );
}
