"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { CopyCode } from "@/components/diffusion/CopyCode";
import { EMBED_THEMES, SITE_URL, carteQuery, iframeCode, type EmbedTheme } from "@/lib/embed";

type Commune = { code: string; nom: string; departement: string; lon: number; lat: number };
type Cadrage = "france" | "dep" | "commune";

const pill = (on: boolean) =>
  `rounded-full px-3.5 py-1.5 text-sm ring-1 transition ${on ? "bg-teal-300 font-medium text-slate-950 ring-teal-300" : "bg-white/5 text-white/75 ring-white/10 hover:bg-white/10"}`;

/** Générateur de code d'intégration : on choisit, on voit l'aperçu, on copie. */
export function Generateur({ initialType = "fiche", initialCode }: { initialType?: "fiche" | "carte"; initialCode?: string }) {
  const [type, setType] = useState<"fiche" | "carte">(initialType);
  const [commune, setCommune] = useState<Commune | null>(null);
  const [theme, setTheme] = useState<EmbedTheme>("pfas");
  const [cadrage, setCadrage] = useState<Cadrage>("france");
  const [titre, setTitre] = useState("");
  const [legende, setLegende] = useState(true);
  const [sans, setSans] = useState<string[]>([]);
  const [auto, setAuto] = useState(true);

  // ?c=69123 : commune choisie d'avance (bouton « Intégrer » des fiches)
  useEffect(() => {
    if (initialCode && /^(\d{5}|2[AB]\d{3})$/.test(initialCode))
      fetch(`/api/v1/communes?q=${initialCode}&limit=1`)
        .then((r) => r.json())
        .then((j) => j.communes?.[0] && setCommune(j.communes[0]))
        .catch(() => {});
  }, [initialCode]);

  const { src, hauteur, nom } = useMemo(() => {
    if (type === "fiche") {
      if (!commune) return { src: null, hauteur: 520, nom: "" };
      const q = sans.length ? `?sans=${sans.join(",")}` : "";
      return { src: `${SITE_URL}/integrer/commune/${commune.code}${q}`, hauteur: 540 - sans.length * 90, nom: `Pollution à ${commune.nom}` };
    }
    const z = cadrage === "france" || !commune ? 4.6 : cadrage === "dep" ? 7.6 : 10.5;
    const q = carteQuery({
      theme,
      lat: cadrage === "france" || !commune ? 46.6 : commune.lat,
      lon: cadrage === "france" || !commune ? 2.4 : commune.lon,
      z,
      insee: commune && cadrage !== "france" ? commune.code : undefined,
      titre: titre.trim() || undefined,
      legende,
    });
    return { src: `${SITE_URL}/integrer/carte?${q}`, hauteur: 520, nom: titre.trim() || EMBED_THEMES[theme].titre };
  }, [type, commune, theme, cadrage, titre, legende, sans]);

  const id = `pollutions-plus-${type}${commune ? `-${commune.code}` : ""}`;
  const code = src ? iframeCode({ src, titre: `${nom} · Pollutions+`, hauteur, id, auto: auto && type === "fiche" }) : "";
  // l'aperçu charge la page du site courant (utile en local comme en ligne)
  const preview = src ? src.replace(SITE_URL, "") : null;

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="space-y-6">
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-white/80">1. Que voulez-vous intégrer ?</legend>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={pill(type === "fiche")} aria-pressed={type === "fiche"} onClick={() => setType("fiche")}>
              La fiche d&apos;une commune
            </button>
            <button type="button" className={pill(type === "carte")} aria-pressed={type === "carte"} onClick={() => setType("carte")}>
              Une carte
            </button>
          </div>
        </fieldset>

        <fieldset>
          <legend className="mb-2 text-sm font-medium text-white/80">
            2. {type === "fiche" ? "Quelle commune ?" : "Centrer sur une commune (facultatif)"}
          </legend>
          <PickCommune value={commune} onChange={setCommune} />
        </fieldset>

        {type === "carte" ? (
          <>
            <fieldset>
              <legend className="mb-2 text-sm font-medium text-white/80">3. Quelle donnée ?</legend>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(EMBED_THEMES) as EmbedTheme[]).map((k) => (
                  <button key={k} type="button" className={pill(theme === k)} aria-pressed={theme === k} onClick={() => setTheme(k)}>
                    {EMBED_THEMES[k].titre.replace(" dans l'eau du robinet", " au robinet").replace("Les industriels qui déclarent des rejets", "Rejets industriels")}
                  </button>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="mb-2 text-sm font-medium text-white/80">4. Cadrage</legend>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ["france", "France entière"],
                    ["dep", "Autour de la commune (département)"],
                    ["commune", "Zoom sur la commune"],
                  ] as [Cadrage, string][]
                ).map(([k, l]) => (
                  <button
                    key={k}
                    type="button"
                    disabled={k !== "france" && !commune}
                    className={`${pill(cadrage === k)} disabled:cursor-not-allowed disabled:opacity-40`}
                    aria-pressed={cadrage === k}
                    onClick={() => setCadrage(k)}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </fieldset>
            <div className="space-y-3">
              <label className="block text-sm">
                <span className="text-white/80">Titre affiché sur la carte (facultatif)</span>
                <input
                  value={titre}
                  maxLength={90}
                  onChange={(e) => setTitre(e.target.value)}
                  placeholder={EMBED_THEMES[theme].titre}
                  className="mt-1.5 w-full rounded-xl bg-white/5 px-3 py-2 text-white ring-1 ring-white/10 placeholder:text-white/35 focus:ring-teal-300/60"
                />
              </label>
              <label className="flex items-center gap-2 text-sm text-white/75">
                <input type="checkbox" checked={legende} onChange={(e) => setLegende(e.target.checked)} className="accent-teal-300" /> Afficher la légende
              </label>
            </div>
          </>
        ) : (
          <fieldset>
            <legend className="mb-2 text-sm font-medium text-white/80">3. Ce qui apparaît</legend>
            <div className="space-y-1.5 text-sm text-white/75">
              {(
                [
                  ["indice", "L'indice Pollutions+ et ses notes d'eau et d'air"],
                  ["eau", "L'eau du robinet (PFAS, nitrates, pesticides)"],
                  ["autour", "Les industriels et les sols pollués autour"],
                ] as const
              ).map(([k, l]) => (
                <label key={k} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    className="accent-teal-300"
                    checked={!sans.includes(k)}
                    onChange={(e) => setSans((s) => (e.target.checked ? s.filter((x) => x !== k) : [...s, k]))}
                  />
                  {l}
                </label>
              ))}
              <label className="flex items-center gap-2 pt-2">
                <input type="checkbox" className="accent-teal-300" checked={auto} onChange={(e) => setAuto(e.target.checked)} />
                Ajuster la hauteur automatiquement (ajoute une ligne de script)
              </label>
            </div>
          </fieldset>
        )}

        <div>
          <h3 className="mb-2 text-sm font-medium text-white/80">Le code à coller dans votre page</h3>
          {src ? (
            <>
              <CopyCode code={code} label="Copier le code" />
              <p className="mt-2 text-xs text-white/50">
                Fonctionne dans WordPress (bloc « HTML personnalisé »), Webflow, Squarespace, Ghost, Wix (« Intégrer du code ») et tout CMS
                qui accepte un iframe. Les données se mettent à jour toutes seules chaque mois.
              </p>
              <p className="mt-2 text-xs text-white/50">
                Lien direct :{" "}
                <a href={src} target="_blank" rel="noreferrer" className="break-all text-teal-300/90 underline decoration-teal-300/30">
                  {src}
                </a>
              </p>
            </>
          ) : (
            <p className="rounded-2xl bg-white/5 p-4 text-sm text-white/55 ring-1 ring-white/10">Choisissez une commune pour obtenir le code.</p>
          )}
        </div>
      </div>

      <div>
        <h3 className="mb-2 text-sm font-medium text-white/80">Aperçu</h3>
        <div className="rounded-[20px] bg-[repeating-linear-gradient(45deg,rgba(255,255,255,.02)_0_10px,transparent_10px_20px)] p-3 ring-1 ring-white/10">
          {preview ? (
            <iframe
              key={preview}
              src={preview}
              title={`Aperçu : ${nom}`}
              className="w-full rounded-2xl"
              style={{ height: hauteur, border: 0 }}
              loading="lazy"
            />
          ) : (
            <div className="flex items-center justify-center rounded-2xl text-sm text-white/50" style={{ height: 420 }}>
              L&apos;aperçu apparaîtra ici
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function PickCommune({ value, onChange }: { value: Commune | null; onChange: (c: Commune | null) => void }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Commune[]>([]);
  const id = useId();
  useEffect(() => {
    const t = q.trim();
    if (t.length < 2) return;
    const ctrl = new AbortController();
    const timer = setTimeout(
      () =>
        fetch(`/api/v1/communes?q=${encodeURIComponent(t)}&limit=8`, { signal: ctrl.signal })
          .then((r) => r.json())
          .then((j) => setHits(j.communes ?? []))
          .catch(() => {}),
      150,
    );
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [q]);
  if (value)
    return (
      <div className="flex items-center gap-3 rounded-xl bg-white/5 px-3 py-2 ring-1 ring-white/10">
        <span className="font-medium">{value.nom}</span>
        <span className="text-xs text-white/50">
          {value.departement} · {value.code}
        </span>
        <button type="button" onClick={() => onChange(null)} className="ml-auto text-sm text-white/60 hover:text-white">
          Changer
        </button>
      </div>
    );
  return (
    <div className="relative">
      <label htmlFor={id} className="sr-only">
        Nom de la commune
      </label>
      <input
        id={id}
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          if (e.target.value.trim().length < 2) setHits([]);
        }}
        placeholder="Nom de la commune ou code INSEE…"
        autoComplete="off"
        className="w-full rounded-xl bg-white/5 px-3 py-2 text-white ring-1 ring-white/10 placeholder:text-white/35 focus:ring-teal-300/60"
      />
      {hits.length > 0 && (
        <ul className="absolute z-10 mt-1 w-full overflow-hidden rounded-xl bg-[var(--pp-bg-2)] ring-1 ring-white/15">
          {hits.map((h) => (
            <li key={h.code}>
              <button
                type="button"
                onClick={() => {
                  onChange(h);
                  setQ("");
                  setHits([]);
                }}
                className="flex w-full items-baseline gap-2 px-3 py-2 text-left text-sm hover:bg-white/10"
              >
                {h.nom} <span className="text-xs text-white/50">{h.departement}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
