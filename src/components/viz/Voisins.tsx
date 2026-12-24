"use client";

import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { clavierCarte } from "@/lib/clavierCarte";
import { FiltresLayer } from "@/lib/filtresLayer";
import { creditsHtml } from "@/lib/sources";
import { THEME_DEFAUT, lireTheme, suivreTheme } from "@/lib/theme";
import { type Filtre, type Niveau, type Tamis, type Voisins as Donnees, OMS, PALIERS, SEUILS_ZOOM, UE_2030, comptes, cssDepot, deplier, emprise, filtreSous, part, villeProche } from "@/lib/voisins";
import { Codage, Tableau, nf } from "./kit";

maplibregl.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");

const TERRES = {
  papier: { mer: "#c9d3d2", nous: "#ede6d8", loin: "#d8dad3", trait: "#aab4b2" },
  sombre: { mer: "#0b131c", nous: "#27303b", loin: "#151e28", trait: "#070d14" },
};
const TOUT: [number, number, number, number] = [-10.2, 35.9, 18.8, 58.9];
const TELEPHONE: [number, number, number, number] = [-5.4, 41.2, 13.2, 51.8];
const LARGE = { 30: "60", 15: "30", 7.5: "15", 3.75: "7,5" } as Record<number, string>;
const un = (v: number) => v.toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const lieuDe = (d: Donnees, f: Filtre) => {
  const v = villeProche(d.villes, f);
  return v ? (v.km < f.r ? `Autour de ${v.nom}` : `À ${nf(Math.round(v.km / 5) * 5 || 5)} km de ${v.nom}`) : "Loin des grandes villes";
};

/** Un filtre dessiné en CSS, pour la légende et la rangée des pays. */
function Pastille({ v, taille, france = false }: { v: number; taille: number; france?: boolean }) {
  return (
    <span aria-hidden className="pp-filtre" data-france={france || undefined} style={{ width: taille, height: taille }}>
      <i style={{ background: cssDepot(v) }} />
    </span>
  );
}

export default function Voisins({ d }: { d: Donnees }) {
  const boite = useRef<HTMLDivElement>(null);
  const carte = useRef<maplibregl.Map | null>(null);
  const couche = useRef<FiltresLayer | null>(null);
  const tamis = useRef<Tamis[]>([]);
  const theme = useSyncExternalStore(suivreTheme, lireTheme, () => THEME_DEFAUT);
  const themeRef = useRef(theme);
  const [plat, setPlat] = useState(false);
  const [choisi, setChoisi] = useState<Filtre | null>(null);
  const [echec, setEchec] = useState(false);
  const base = useMemo(() => d.niveaux.map(deplier), [d]);

  useEffect(() => {
    if (!boite.current) return;
    const c = TERRES[themeRef.current];
    const etroit = boite.current.clientWidth < 640;
    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: boite.current,
        style: {
          version: 8,
          sources: { terres: { type: "geojson", data: "/data/geo/voisins.json" } },
          layers: [
            { id: "mer", type: "background", paint: { "background-color": c.mer } },
            { id: "terres", type: "fill", source: "terres", paint: { "fill-color": ["case", ["==", ["get", "nous"], 1], c.nous, c.loin] } },
            { id: "frontieres", type: "line", source: "terres", paint: { "line-color": c.trait, "line-width": 0.8 } },
          ],
        },
        bounds: etroit ? TELEPHONE : TOUT,
        fitBoundsOptions: { padding: etroit ? 6 : { top: 14, right: 14, bottom: 48, left: 14 } },
        minZoom: 2.6,
        maxZoom: 9.5,
        maxBounds: [-32, 26, 42, 67],
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        cooperativeGestures: true,
        attributionControl: { compact: true, customAttribution: creditsHtml(["satpm", "naturalearth"]) },
        locale: {
          "Map.Title": "Carte des particules fines en France et chez ses voisins",
          "NavigationControl.ZoomIn": "Zoomer",
          "NavigationControl.ZoomOut": "Dézoomer",
          "AttributionControl.ToggleAttribution": "Afficher les sources",
          "CooperativeGesturesHandler.WindowsHelpText": "Ctrl + molette pour zoomer",
          "CooperativeGesturesHandler.MacHelpText": "⌘ + molette pour zoomer",
          "CooperativeGesturesHandler.MobileHelpText": "Deux doigts pour déplacer la carte",
        },
      });
    } catch {
      queueMicrotask(() => setEchec(true));
      return;
    }
    map.touchZoomRotate.disableRotation();
    map.keyboard.disableRotation();
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    carte.current = map;
    (window as unknown as { __carte?: maplibregl.Map }).__carte = map;
    const f = new FiltresLayer(themeRef.current === "sombre", () => setEchec(true));
    couche.current = f;
    tamis.current = base;
    f.setTamis(base);

    const bulle = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: "pp-popup", maxWidth: "260px", offset: 14 });
    let texte = "";
    // le filtre dessiné à ce zoom, sous un point de la carte
    const sous = (p: maplibregl.LngLat) => {
      const t = tamis.current[Math.max(0, f.rang)];
      return t ? filtreSous(t, p.lng, p.lat) : null;
    };
    const fermer = () => {
      bulle.remove();
      texte = "";
      map.getCanvas().style.cursor = "";
    };
    map.on("mousemove", (e) => {
      const x = sous(e.lngLat);
      if (!x) return fermer();
      const el = document.createElement("div");
      const titre = document.createElement("strong");
      titre.textContent = lieuDe(d, x);
      const corps = document.createElement("div");
      corps.textContent = `${d.pays[x.pays].nom} · ${un(x.v)} µg/m³ en ${d.annee}`;
      el.append(titre, corps);
      texte = `${titre.textContent}\n${corps.textContent}`;
      bulle.setLngLat([x.lon, x.lat]).setDOMContent(el).addTo(map);
      map.getCanvas().style.cursor = "pointer";
    });
    map.on("mouseout", fermer);
    map.on("click", (e) => setChoisi(sous(e.lngLat)));

    // noms des villes, dès que les filtres laissent la place : les plus grandes d'abord
    let noms: maplibregl.Marker[] = [];
    const nommer = () => {
      for (const m of noms) m.remove();
      noms = [];
      const z = map.getZoom();
      if (z < 5) return;
      const { clientWidth: w, clientHeight: h } = map.getContainer();
      const pris: { x: number; y: number }[] = [];
      for (const [nom, lon, lat] of d.villes) {
        const p = map.project([lon, lat]);
        if (p.x < 30 || p.y < 20 || p.x > w - 30 || p.y > h - 20 || pris.some((q) => Math.abs(q.x - p.x) < 130 && Math.abs(q.y - p.y) < 46)) continue;
        pris.push(p);
        const el = document.createElement("span");
        el.className = "pp-ville-filtre";
        el.textContent = nom;
        el.setAttribute("aria-hidden", "true");
        noms.push(new maplibregl.Marker({ element: el }).setLngLat([lon, lat]).addTo(map));
        if (pris.length > 22) break;
      }
    };
    map.on("moveend", nommer);

    // les filtres de 15 et 7,5 km ne se chargent qu'en approchant
    let demande = false;
    const affiner = () => {
      if (demande || map.getZoom() < SEUILS_ZOOM[2] - 0.7) return;
      demande = true;
      fetch("/data/voisins-fin.json")
        .then((r) => (r.ok ? r.json() : null))
        .then((x: { niveaux: Niveau[] } | null) => {
          if (!x || carte.current !== map) return;
          tamis.current = [...base, ...x.niveaux.map(deplier)];
          f.setTamis(tamis.current);
        })
        .catch(() => (demande = false));
    };
    map.on("zoom", affiner);

    let retirer: (() => void) | undefined;
    map.on("load", () => {
      map.addLayer(f);
      retirer = clavierCarte(
        map,
        () => texte,
        (a, b) => (tamis.current[f.rang]?.filtres ?? []).filter((x) => {
          const p = map.project([x.lon, x.lat]);
          return p.x >= a.x && p.x <= b.x && p.y >= a.y && p.y <= b.y;
        }).map((x) => [x.lon, x.lat]),
      );
      nommer();
    });
    return () => {
      retirer?.();
      carte.current = couche.current = null;
      map.remove();
    };
  }, [base, d]);

  useEffect(() => {
    themeRef.current = theme;
    const map = carte.current;
    couche.current?.setSombre(theme === "sombre");
    if (!map) return;
    const c = TERRES[theme];
    const poser = () => {
      map.setPaintProperty("mer", "background-color", c.mer);
      map.setPaintProperty("terres", "fill-color", ["case", ["==", ["get", "nous"], 1], c.nous, c.loin]);
      map.setPaintProperty("frontieres", "line-color", c.trait);
    };
    if (map.isStyleLoaded()) poser();
    else map.once("load", poser);
  }, [theme]);
  useEffect(() => couche.current?.setPlat(plat), [plat]);
  useEffect(() => couche.current?.setChoix(choisi), [choisi]);

  const aller = (rang: number | null) => {
    setChoisi(null);
    const calme = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    carte.current?.fitBounds(rang === null ? TOUT : emprise(base[0], rang), { padding: 24, duration: calme ? 0 : 1100, maxZoom: 7 });
    boite.current?.scrollIntoView({ block: "nearest", behavior: calme ? "auto" : "smooth" });
  };

  const france = d.pays[0];
  const rangs = d.pays.map((p, i) => ({ ...p, i, ...comptes(base[0], i, UE_2030) })).sort((a, b) => a.moy - b.moy);
  const dernier = rangs[rangs.length - 1];
  const autres = rangs.filter((p) => p !== dernier);
  const ecartMax = Math.max(...autres.map((p) => Math.abs(p.moy - france.moy)));
  const tousAuDessus = base[0].filtres.every((f) => f.v > OMS);
  const bains = [...d.pays].filter((p) => p.mer || p.lac).sort((a, b) => (part(b.mer) ?? part(b.lac) ?? 0) - (part(a.mer) ?? part(a.lac) ?? 0));

  return (
    <div>
      <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
        <div className="relative overflow-hidden rounded-3xl ring-1 ring-white/10">
          {echec ? (
            <p className="p-8 text-sm text-white/70">Ce navigateur ne sait pas dessiner la carte. Tous les chiffres des pays sont plus bas.</p>
          ) : (
            <div ref={boite} data-testid="carte-voisins" className="h-[min(78vh,760px)] min-h-[420px] w-full" />
          )}
        </div>
        <aside aria-live="polite" className="flex flex-col gap-4">
          <Codage options={[{ key: "volume", label: "En volume" }, { key: "plat", label: "À plat" }]} value={plat ? "plat" : "volume"} onChange={(k) => setPlat(k === "plat")} />
          {choisi ? (
            <Fiche d={d} f={choisi} fermer={() => setChoisi(null)} />
          ) : (
            <div className="rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10">
              <p className="pp-eyebrow">En France, {d.annee}</p>
              <p className="pp-display mt-1 text-4xl">
                {un(france.moy)} <span className="text-base text-white/60">µg/m³</span>
              </p>
              <p className="mt-2 text-sm text-white/65">en moyenne, là où les gens vivent. Cliquez sur un filtre pour lire le sien ; en zoomant, il se divise.</p>
            </div>
          )}
          <div>
            <p className="text-xs font-medium text-white/75">Particules fines (PM2,5), en µg/m³</p>
            <ul className="mt-2 flex justify-between">
              {PALIERS.map(([v]) => (
                <li key={v} className="flex flex-col items-center gap-1 text-xs text-white/70">
                  <Pastille v={v} taille={40} />
                  <span className="pp-num">{nf(v, 1)}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs leading-relaxed text-white/60">
              5 : valeur guide de l&apos;OMS. 10 : limite de l&apos;Union européenne à partir de 2030.{tousAuDessus ? " À 60 km, tous les filtres sont au-dessus de 5." : ""}
            </p>
          </div>
        </aside>
      </div>

      <section className="mt-10" aria-labelledby="titre-peloton">
        <h2 id="titre-peloton" className="pp-display text-3xl">
          La France est dans le peloton, l&apos;{dernier.nom} loin derrière
        </h2>
        <ul className="mt-5 grid grid-cols-4 gap-x-2 gap-y-5 lg:grid-cols-8">
          {rangs.map((p) => (
            <li key={p.id}>
              <button onClick={() => aller(p.i)} title="Voir sur la carte" className="flex w-full flex-col items-center gap-1 rounded-2xl py-2 hover:bg-white/[0.05]">
                <Pastille v={p.moy} taille={64} france={p.i === 0} />
                <span className={`mt-1 text-xs ${p.i === 0 ? "font-semibold" : "text-white/75"}`}>{p.nom}</span>
                <span className="pp-display text-2xl leading-none">{un(p.moy)}<span className="sr-only"> µg/m³</span></span>
                <span className="text-[11px] text-white/60">{p.med === null ? "stations : –" : `stations : ${un(p.med)}`}</span>
              </button>
            </li>
          ))}
        </ul>
        <p className="mt-4 max-w-3xl text-sm leading-relaxed text-white/65">
          En grand, la moyenne pondérée par la population ; dessous, la médiane des stations de mesure. {dernier.nom} mise à part, l&apos;écart avec la France ({un(ecartMax)} au plus)
          est trop faible pour un classement : d&apos;une version du calcul à l&apos;autre, un pays bouge de {un(d.ecart[0])} à {un(d.ecart[1])}. En {dernier.nom}, {dernier.audessus} filtres sur {dernier.total} dépassent 10.{" "}
          <button onClick={() => aller(null)} className="underline underline-offset-2">
            Revoir tous les pays
          </button>
        </p>
      </section>

      <section className="mt-10" aria-labelledby="titre-plage">
        <h2 id="titre-plage" className="pp-display text-3xl">
          Pour la baignade, elle est en retard
        </h2>
        <p className="mt-2 text-sm text-white/65">Part des eaux de baignade classées « excellentes » en {d.baignade}</p>
        <div className="mt-4 grid max-w-3xl grid-cols-[6.5rem_1fr_1fr] items-center gap-x-4 gap-y-2 text-sm">
          <span />
          <b className="font-medium">En mer</b>
          <b className="font-medium">Lacs et rivières</b>
          {bains.map((p) => (
            <Bain key={p.id} nom={p.nom} france={p.id === "FR"} mer={part(p.mer)} lac={part(p.lac)} />
          ))}
        </div>
        <p className="mt-4 max-w-3xl text-sm leading-relaxed text-white/65">
          Les seuils de bactéries fécales sont les mêmes partout et Eurostat juge ces chiffres comparables, mais chaque pays choisit les eaux qu&apos;il déclare. Eurostat ne publie rien pour le Royaume-Uni.
        </p>
      </section>

      <section className="mt-10 max-w-3xl text-sm leading-relaxed text-white/65" aria-labelledby="titre-methode">
        <h2 id="titre-methode" className="pp-display text-2xl text-white">
          Ce qui diffère d&apos;un pays à l&apos;autre
        </h2>
        <ul className="mt-3 list-disc space-y-2 pl-5">
          <li>La carte vient d&apos;un même calcul pour tous les pays (satellites, modèle de l&apos;air et stations). C&apos;est une estimation, pas une mesure, et les teintes sont renforcées pour se lire.</li>
          <li>
            Les réseaux de stations n&apos;ont pas la même densité : par million d&apos;habitants, {d.pays.filter((p) => p.densite !== null && ["FR", "DE", "IT", "BE"].includes(p.id)).map((p) => `${un(p.densite!)} points de mesure en ${p.nom}`).join(", ")}.
          </li>
          <li>Ils n&apos;ont pas le même rythme : une valeur par heure en France, une par jour pour {nf(100 * (d.pays.find((p) => p.id === "IT")?.jour ?? 0))} % des points italiens.</li>
          <li>Les nitrates des nappes ne figurent pas ici : Eurostat estime que leur comparaison entre pays est limitée.</li>
        </ul>
      </section>

      <Tableau
        titre="La France et ses voisins : particules fines et baignade"
        colonnes={["Pays", "Moyenne (µg/m³)", "Médiane des stations", "Points de mesure", "Filtres au-dessus de 10", "Excellentes en mer", "Excellentes, lacs et rivières"]}
        lignes={rangs.map((p) => [p.nom, un(p.moy), p.med === null ? "–" : un(p.med), p.stations || "–", `${p.audessus} sur ${p.total}`, p.mer ? `${nf(p.mer[0])} sur ${nf(p.mer[1])}` : "–", p.lac ? `${nf(p.lac[0])} sur ${nf(p.lac[1])}` : "–"])}
      />
    </div>
  );
}

function Bain({ nom, france, mer, lac }: { nom: string; france: boolean; mer: number | null; lac: number | null }) {
  const barre = (v: number | null) =>
    v === null ? (
      <span className="text-xs text-white/55">pas de plage en mer</span>
    ) : (
      <span className="flex items-center gap-2">
        <i aria-hidden className="pp-bain shrink-0" data-france={france || undefined} style={{ width: `calc((100% - 3.5rem) * ${v / 100})` }} />
        <span className={`pp-num whitespace-nowrap ${france ? "font-semibold" : ""}`}>{nf(v)} %</span>
      </span>
    );
  return (
    <>
      <span className={france ? "font-semibold" : "text-white/75"}>{nom}</span>
      {barre(mer)}
      {barre(lac)}
    </>
  );
}

function Fiche({ d, f, fermer }: { d: Donnees; f: Filtre; fermer: () => void }) {
  const p = d.pays[f.pays];
  return (
    <section data-testid="fiche-filtre" className="rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10" aria-label={`${lieuDe(d, f)}, ${p.nom}`}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="pp-eyebrow">{p.nom}</p>
          <h2 className="pp-display mt-1 text-xl leading-tight">{lieuDe(d, f)}</h2>
        </div>
        <button onClick={fermer} aria-label="Fermer la fiche" className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/5 ring-1 ring-white/10 hover:bg-white/10">
          ×
        </button>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <Pastille v={f.v} taille={56} france={f.pays === 0} />
        <p className="pp-display text-3xl">
          {un(f.v)} <span className="text-sm text-white/60">µg/m³</span>
        </p>
      </div>
      <p className="mt-3 text-sm leading-relaxed text-white/70">
        {f.v > OMS ? `${un(f.v / OMS)} fois la valeur guide de l'OMS` : "Sous la valeur guide de l'OMS"}
        {f.v > UE_2030 ? ", et au-dessus de la limite européenne de 2030." : "."}
        <br />
        Moyenne {f.pays === 0 ? "de la France" : `du pays : ${un(p.moy)} ; de la France`} : {un(d.pays[0].moy)}.
      </p>
      <p className="mt-2 text-xs text-white/55">Estimation moyenne de {d.annee} sur un filtre de {LARGE[f.r]} km.</p>
    </section>
  );
}
