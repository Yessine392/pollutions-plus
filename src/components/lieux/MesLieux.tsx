"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CommuneSearch } from "@/components/usages/CommuneSearch";
import { AlertesListe, LieuCarte, type LieuEtat } from "@/components/lieux/LieuPanel";
import {
  MAX_LIEUX,
  activerNotifications,
  alertesUrl,
  deplacer,
  desactiverNotifications,
  essaiPush,
  marquerVues,
  notificationsSupported,
  pushInfo,
  retirer,
  setReglages,
  suivre,
  typesParam,
  useLieux,
  useReglages,
} from "@/lib/lieux";
import type { Types } from "@/lib/alertes-core";

const IDEES: [string, string][] = [
  ["Paris", "75056"],
  ["Lyon", "69123"],
  ["Marseille", "13055"],
  ["Lille", "59350"],
  ["Toulouse", "31555"],
  ["Rouen", "76540"],
];

type Etat = { lieux: LieuEtat[]; airOk: boolean; genere: string };

function useEtat(codes: string[], types: Types) {
  const key = codes.join(",") + "|" + typesParam(types);
  const [state, setState] = useState<{ key: string; data: Etat | null; error: boolean } | null>(null);
  useEffect(() => {
    if (!codes.length) return;
    const ctrl = new AbortController();
    fetch(alertesUrl(codes, types), { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((data: Etat) => {
        setState({ key, data, error: false });
        void marquerVues(data.lieux.flatMap((l) => l.alertes));
      })
      .catch((e) => {
        if (e.name !== "AbortError") setState({ key, data: null, error: true });
      });
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (!codes.length) return { data: null, loading: false, error: false };
  const fresh = state?.key === key;
  return { data: fresh ? state.data : null, loading: !fresh, error: fresh && state.error };
}

function Interrupteur({ on, onChange, label, sub }: { on: boolean; onChange: (v: boolean) => void; label: string; sub?: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-white/[0.03] p-3 ring-1 ring-white/10 hover:bg-white/[0.06]">
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-4 w-4 accent-teal-300" />
      <span>
        <span className="block text-sm font-medium">{label}</span>
        {sub && <span className="block text-xs text-white/50">{sub}</span>}
      </span>
    </label>
  );
}

function Notifications() {
  const r = useReglages();
  const [msg, setMsg] = useState<string | null>(null);
  const [perm, setPerm] = useState<NotificationPermission | "unsupported" | null>(null);
  const [serveur, setServeur] = useState(false);
  useEffect(() => {
    void pushInfo().then((i) => setServeur(i.actif));
  }, []);
  useEffect(() => {
    // lu après le montage : la permission n'existe pas côté serveur
    queueMicrotask(() => setPerm(notificationsSupported() ? Notification.permission : "unsupported"));
  }, []);
  const ios = typeof navigator !== "undefined" && (/iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));
  const standalone = typeof window !== "undefined" && window.matchMedia?.("(display-mode: standalone)").matches;
  const on = r.notif && perm === "granted";

  const toggle = async () => {
    setMsg(null);
    if (on) {
      desactiverNotifications();
      return;
    }
    const p = await activerNotifications();
    setPerm(p);
    if (p === "denied") setMsg("Les notifications sont bloquées pour ce site : autorisez-les dans les réglages du navigateur.");
    if (p === "unsupported")
      setMsg(
        ios && !standalone
          ? "Sur iPhone et iPad, ajoutez d'abord Pollutions+ à l'écran d'accueil (bouton Partager, puis « Sur l'écran d'accueil »), puis ouvrez-le depuis l'icône."
          : "Ce navigateur ne gère pas les notifications. Le flux RSS ci-dessous fonctionne partout.",
      );
  };

  const essayer = async () => {
    setMsg("Envoi de l'essai…");
    const e = await essaiPush();
    setMsg(
      e === "ok"
        ? "Essai envoyé : la notification arrive dans quelques secondes. Sinon, vérifiez que les notifications de ce navigateur sont permises dans les réglages de l'appareil."
        : e === "attendre"
          ? "Un essai vient d'être envoyé : attendez une minute avant le suivant."
          : "L'essai n'est pas parti. Désactivez puis réactivez les notifications.",
    );
  };

  return (
    <div className="rounded-3xl bg-white/[0.03] p-5 ring-1 ring-white/10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Notifications</h2>
          <p className="text-sm text-white/55">
            {on ? (r.push ? "Activées sur cet appareil, même site fermé." : serveur ? "Activées, mais seulement pendant vos visites : ce navigateur n'a pas pu s'abonner. Désactivez puis réactivez pour réessayer." : "Activées sur cet appareil.") : "Recevez une notification quand une alerte apparaît pour l'un de vos lieux."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {on && r.push && (
            <button type="button" onClick={essayer} className="rounded-full bg-white/10 px-4 py-2 text-sm font-medium text-white ring-1 ring-white/15 hover:bg-white/15">
              Envoyer un essai
            </button>
          )}
          <button
            type="button"
            onClick={toggle}
            aria-pressed={on}
            className={`rounded-full px-4 py-2 text-sm font-medium ${on ? "bg-white/10 text-white ring-1 ring-white/15 hover:bg-white/15" : "bg-teal-300 text-slate-950 hover:bg-teal-200"}`}
          >
            {on ? "Désactiver" : "Activer les notifications"}
          </button>
        </div>
      </div>
      {msg && (
        <p role="status" className="mt-3 rounded-xl bg-amber-300/10 px-3 py-2 text-sm text-amber-100">
          {msg}
        </p>
      )}
      <div className="mt-4 grid gap-2 sm:grid-cols-3">
        <Interrupteur on={r.types.eau} onChange={(v) => setReglages({ types: { ...r.types, eau: v } })} label="Eau du robinet" sub="PFAS, nitrates, pesticides au-dessus de la limite" />
        <Interrupteur on={r.types.air} onChange={(v) => setReglages({ types: { ...r.types, air: v } })} label="Pics de pollution de l'air" sub="Niveau mauvais ou pire prévu (indice ATMO)" />
        <Interrupteur on={r.types.pollens} onChange={(v) => setReglages({ types: { ...r.types, pollens: v } })} label="Pollens" sub="Exposition élevée prévue" />
      </div>
      <p className="mt-3 text-xs leading-relaxed text-white/45">
        {serveur ? (
          <>
            Sans compte : une fois activées, Pollutions+ vérifie vos lieux cinq fois par jour, entre 7 h et 22 h, et vous prévient même site fermé.
            Pour cela, le serveur garde l&apos;adresse technique d&apos;abonnement fournie par votre navigateur, les communes et types
            d&apos;alertes choisis et les alertes déjà envoyées, rien d&apos;autre ; tout est effacé quand vous désactivez. Sur iPhone et iPad, installez d&apos;abord le site sur l&apos;écran d&apos;accueil.
          </>
        ) : (
          <>
            Sans compte : vos lieux restent dans ce navigateur et ne sont envoyés nulle part. Le site vérifie les alertes à chaque visite ; sur
            Chrome, Edge ou Android avec l&apos;appli installée, il vérifie aussi en arrière-plan quelques fois par jour. Ailleurs, le flux RSS
            prend le relais.
          </>
        )}
      </p>
    </div>
  );
}

function Rss({ codes, types }: { codes: string[]; types: Types }) {
  const [copied, setCopied] = useState(false);
  const t = typesParam(types);
  const path = `/rss/${codes.join(",")}${t === "eau,air" ? "" : `?t=${t}`}`;
  const copy = async () => {
    await navigator.clipboard?.writeText(new URL(path, window.location.origin).toString());
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <div className="rounded-3xl bg-white/[0.03] p-5 ring-1 ring-white/10">
      <h2 className="text-lg font-semibold">Flux RSS</h2>
      <p className="text-sm text-white/55">
        Pour suivre vos lieux dans un lecteur RSS (Feedly, Inoreader, NetNewsWire…), ou recevoir les alertes par e-mail avec un service gratuit de type
        « RSS vers e-mail ».
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded-xl bg-black/30 px-3 py-2 text-xs text-white/70">{path}</code>
        <button type="button" onClick={copy} className="rounded-full bg-white/10 px-3.5 py-1.5 text-sm ring-1 ring-white/10 hover:bg-white/15" aria-live="polite">
          {copied ? "Lien copié ✓" : "Copier le lien"}
        </button>
        <a href={path} className="rounded-full bg-white/10 px-3.5 py-1.5 text-sm ring-1 ring-white/10 hover:bg-white/15" target="_blank" rel="noreferrer">
          Ouvrir
        </a>
      </div>
    </div>
  );
}

export function MesLieux() {
  const lieux = useLieux();
  const r = useReglages();
  const codes = useMemo(() => lieux.map((l) => l.code), [lieux]);
  const { data, loading, error } = useEtat(codes, r.types);
  const [mounted, setMounted] = useState(false);
  useEffect(() => queueMicrotask(() => setMounted(true)), []);
  const [plein, setPlein] = useState(false);

  const add = (code: string, nom: string) => setPlein(!suivre({ code, nom }));
  const alertes = data?.lieux.flatMap((l) => l.alertes).filter((a) => a.level === "alerte") ?? [];

  if (!mounted) return <div className="h-40" aria-hidden />;

  return (
    <div className="space-y-8">
      <div>
        <CommuneSearch onPick={add} placeholder={lieux.length ? "Ajouter une commune ou une adresse…" : "Votre adresse ou votre commune…"} />
        {plein && (
          <p role="status" className="mt-2 text-sm text-rose-300">
            {MAX_LIEUX} lieux au plus : retirez-en un pour en ajouter un autre.
          </p>
        )}
        {!lieux.length && (
          <div className="mt-4 flex flex-wrap items-center gap-2 text-sm text-white/55">
            Par exemple :
            {IDEES.map(([nom, code]) => (
              <button key={code} type="button" onClick={() => add(code, nom)} className="rounded-full bg-white/5 px-3 py-1 text-white/70 ring-1 ring-white/10 hover:bg-white/10 hover:text-white">
                + {nom}
              </button>
            ))}
          </div>
        )}
      </div>

      {lieux.length > 0 && (
        <>
          {data && alertes.length > 0 && (
            <section aria-label="Alertes en cours" className="rounded-3xl bg-rose-500/[0.06] p-5 ring-1 ring-rose-400/20">
              <h2 className="mb-3 text-lg font-semibold text-rose-100">
                {alertes.length} alerte{alertes.length > 1 ? "s" : ""} en cours
              </h2>
              <AlertesListe alertes={alertes} avecCommune />
            </section>
          )}
          {error && <p className="rounded-2xl bg-rose-500/10 px-4 py-3 text-sm text-rose-200">Impossible de charger les alertes. Réessayez dans un instant.</p>}
          {data && !data.airOk && <p className="text-sm text-amber-200/80">La prévision de l&apos;air ne répond pas pour le moment : seules les alertes de l&apos;eau sont à jour.</p>}

          <div className="space-y-4" aria-busy={loading}>
            {lieux.map((l, i) => {
              const x = data?.lieux.find((d) => d.code === l.code);
              const actions = (
                <div className="flex items-center gap-1">
                  <button type="button" onClick={() => deplacer(l.code, -1)} disabled={i === 0} aria-label={`Monter ${l.nom}`} className="h-8 w-8 rounded-lg text-white/50 hover:bg-white/10 hover:text-white disabled:opacity-25">
                    ↑
                  </button>
                  <button type="button" onClick={() => deplacer(l.code, 1)} disabled={i === lieux.length - 1} aria-label={`Descendre ${l.nom}`} className="h-8 w-8 rounded-lg text-white/50 hover:bg-white/10 hover:text-white disabled:opacity-25">
                    ↓
                  </button>
                  <a href={`/rss/${l.code}`} title={`Flux RSS de ${l.nom}`} className="flex h-8 items-center rounded-lg px-2 text-xs text-white/50 hover:bg-white/10 hover:text-white">
                    RSS
                  </a>
                  <button type="button" onClick={() => retirer(l.code)} className="h-8 rounded-lg px-2 text-xs text-white/50 hover:bg-rose-500/15 hover:text-rose-200">
                    Retirer
                  </button>
                </div>
              );
              if (x) return <LieuCarte key={l.code} x={x} pollens={r.types.pollens} actions={actions} />;
              return (
                <article key={l.code} className="flex items-center justify-between gap-3 rounded-3xl bg-white/[0.03] p-5 ring-1 ring-white/10">
                  <div>
                    <h2 className="pp-display text-[1.75rem] leading-tight">{l.nom || l.code}</h2>
                    <p className="text-sm text-white/45">{loading ? "Chargement…" : data ? "Commune absente des données de l'eau." : ""}</p>
                  </div>
                  {actions}
                </article>
              );
            })}
          </div>

          <div className="grid gap-4">
            <Notifications />
            <Rss codes={codes} types={r.types} />
          </div>
        </>
      )}

      <section className="text-xs leading-relaxed text-white/45">
        <h2 className="mb-1 text-sm font-medium text-white/70">D&apos;où viennent les alertes</h2>
        <p>
          <strong className="text-white/60">Eau du robinet</strong> : contrôle sanitaire des ARS (Hub&apos;Eau), mis à jour chaque mois. Alerte quand la
          dernière analyse dépasse la limite de qualité, vigilance quand la limite a été dépassée dans l&apos;année.{" "}
          <strong className="text-white/60">Air et pollens</strong> : prévision du modèle européen Copernicus CAMS (via Open-Meteo), comparée aux seuils
          de l&apos;indice ATMO. Ce n&apos;est pas une procédure officielle : les épisodes de pollution sont déclenchés par les préfectures, et Atmo
          publie l&apos;indice officiel de votre commune. <Link href="/donnees" className="underline decoration-white/25 hover:text-white">Toutes les sources</Link>
        </p>
      </section>
    </div>
  );
}
