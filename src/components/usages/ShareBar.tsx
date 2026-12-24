"use client";

import { useState } from "react";

/** Partage (lien, réseaux, e-mail) et export (CSV, JSON, impression en PDF). */
export function ShareBar({
  title,
  text,
  path,
  csv,
  json,
  embed,
  imprimer,
}: {
  title: string;
  text: string;
  path: string;
  csv?: string;
  json?: string;
  embed?: string;
  /** page dessinée pour le papier ; sans elle, le bouton imprime la page affichée */
  imprimer?: string;
}) {
  const [copied, setCopied] = useState(false);
  const url = () => (typeof window === "undefined" ? path : new URL(path, window.location.origin).toString());
  const share = async () => {
    const u = url();
    if (navigator.share) {
      try {
        await navigator.share({ title, text, url: u });
        return;
      } catch {
        /* annulé : on retombe sur la copie */
      }
    }
    await navigator.clipboard?.writeText(u);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  const copy = async () => {
    await navigator.clipboard?.writeText(url());
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  const enc = encodeURIComponent;
  const btn = "rounded-full bg-white/8 px-3.5 py-1.5 text-sm text-white/80 ring-1 ring-white/10 hover:bg-white/15 hover:text-white";
  return (
    <div className="flex flex-wrap items-center gap-2 print:hidden">
      <button type="button" onClick={share} className="rounded-full bg-teal-300 px-4 py-1.5 text-sm font-medium text-slate-950 hover:bg-teal-200">
        Partager
      </button>
      <button type="button" onClick={copy} className={btn} aria-live="polite">
        {copied ? "Lien copié ✓" : "Copier le lien"}
      </button>
      <a
        className={btn}
        target="_blank"
        rel="noreferrer"
        onClick={(e) => (e.currentTarget.href = `https://wa.me/?text=${enc(`${text} ${url()}`)}`)}
        href={`https://wa.me/?text=${enc(text)}`}
      >
        WhatsApp
      </a>
      <a
        className={btn}
        target="_blank"
        rel="noreferrer"
        onClick={(e) => (e.currentTarget.href = `https://bsky.app/intent/compose?text=${enc(`${text} ${url()}`)}`)}
        href={`https://bsky.app/intent/compose?text=${enc(text)}`}
      >
        Bluesky
      </a>
      <a
        className={btn}
        onClick={(e) => (e.currentTarget.href = `mailto:?subject=${enc(title)}&body=${enc(`${text}\n\n${url()}`)}`)}
        href={`mailto:?subject=${enc(title)}`}
      >
        E-mail
      </a>
      {csv && (
        <a className={btn} href={csv} download>
          CSV
        </a>
      )}
      {json && (
        <a className={btn} href={json} download>
          JSON
        </a>
      )}
      {embed && (
        <a className={btn} href={embed}>
          Intégrer sur un site
        </a>
      )}
      {imprimer ? (
        <a className={btn} href={imprimer}>
          PDF / imprimer
        </a>
      ) : (
        <button type="button" onClick={() => window.print()} className={btn}>
          PDF / imprimer
        </button>
      )}
    </div>
  );
}
