// Haut de la fiche commune : le verdict d'abord (indice, phrase de synthèse, constats en clair),
// puis « Que faire ? » avec les gestes et les interlocuteurs officiels.
import type { Indice } from "@/lib/indice-shared";
import type { Bloc, Constat, Contact, Ton } from "@/lib/que-faire";
import { ScoreCard } from "@/components/usages/ScoreCard";

const TON: Record<Ton, { dot: string; ring: string; txt: string; label: string }> = {
  alerte: { dot: "bg-rose-400", ring: "bg-rose-500/10 ring-rose-400/25", txt: "text-rose-200", label: "À regarder en priorité" },
  vigilance: { dot: "bg-amber-300", ring: "bg-amber-400/[0.07] ring-amber-300/20", txt: "text-amber-100", label: "À surveiller" },
  ok: { dot: "bg-teal-300", ring: "bg-teal-400/[0.06] ring-teal-300/15", txt: "text-teal-100", label: "Bonne nouvelle" },
  info: { dot: "bg-white/40", ring: "bg-white/[0.03] ring-white/10", txt: "text-white/85", label: "Bon à savoir" },
};

function Constats({ items }: { items: Constat[] }) {
  return (
    <ul className="space-y-2" data-testid="verdict-constats">
      {items.map((c, i) => (
        <li key={i}>
          <a href={`#${c.ancre}`} className={`group block rounded-2xl px-4 py-3 ring-1 transition hover:brightness-125 ${TON[c.ton].ring}`}>
            <span className="flex items-start gap-3">
              <span className={`mt-[7px] h-2.5 w-2.5 shrink-0 rounded-full ${TON[c.ton].dot}`} aria-hidden="true" />
              <span className="min-w-0">
                <span className="sr-only">{TON[c.ton].label} : </span>
                <span className={`block text-[0.95rem] font-medium leading-snug ${TON[c.ton].txt}`}>{c.titre}</span>
                <span className="mt-0.5 block text-xs leading-relaxed text-white/55">{c.detail}</span>
              </span>
              <span className="ml-auto self-center text-white/30 group-hover:text-white/70" aria-hidden="true">
                ↓
              </span>
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}

export function Verdict({ nom, phrase, ton, constats, x }: { nom: string; phrase: string; ton: Ton; constats: Constat[]; x: Indice | null }) {
  return (
    <section className="mb-10" aria-labelledby="verdict" data-testid="commune-verdict">
      <p className="pp-tile-label text-white/45">Le verdict</p>
      <h2 id="verdict" className={`mt-1 text-2xl font-semibold leading-snug sm:text-[1.7rem] ${TON[ton].txt}`}>
        {phrase}
      </h2>
      <div className={`mt-5 grid gap-4 ${x ? "lg:grid-cols-[340px_1fr]" : ""}`}>
        {x && <ScoreCard x={x} compact />}
        <div>
          <Constats items={constats} />
          <p className="mt-2 text-xs text-white/40">
            Chaque point renvoie au détail plus bas. Ce qui est dit ici ne s&apos;appuie que sur les mesures publiques réunies pour {nom}.
          </p>
        </div>
      </div>
    </section>
  );
}

export function QueFaire({ blocs, contacts }: { blocs: Bloc[]; contacts: Contact[] }) {
  return (
    <section className="mb-10" aria-labelledby="que-faire" data-testid="commune-que-faire">
      <h2 id="que-faire" className="scroll-mt-6 text-xl font-semibold">
        Que faire ?
      </h2>
      <p className="mb-4 mt-1 text-sm text-white/55">Des gestes simples, et à qui s&apos;adresser selon le sujet.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {blocs.map((b) => (
          <div key={b.id} className={`rounded-3xl p-4 ring-1 ${TON[b.ton].ring}`} data-bloc={b.id}>
            <h3 className={`flex items-center gap-2 text-sm font-semibold ${TON[b.ton].txt}`}>
              <span className={`h-2 w-2 rounded-full ${TON[b.ton].dot}`} aria-hidden="true" />
              {b.titre}
            </h3>
            <ul className="mt-2 space-y-2.5">
              {b.gestes.map((g, i) => (
                <li key={i} className="text-sm leading-relaxed text-white/75">
                  {g.texte}
                  {g.lien && (
                    <>
                      {" "}
                      <a href={g.lien.href} target="_blank" rel="noreferrer" className="whitespace-nowrap text-teal-300 hover:text-teal-200">
                        {g.lien.label} <span aria-hidden="true">↗</span>
                      </a>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <h3 className="mb-2 mt-6 text-sm font-medium text-white/80">À qui s&apos;adresser</h3>
      <ul className="grid gap-2 sm:grid-cols-2" data-testid="commune-contacts">
        {contacts.map((c) => (
          <li key={c.role}>
            <a
              href={c.href}
              target="_blank"
              rel="noreferrer"
              className="flex h-full items-start gap-3 rounded-2xl bg-white/5 px-4 py-3 ring-1 ring-white/10 hover:bg-white/10"
            >
              <span className="pp-tile-label w-14 shrink-0 pt-0.5 text-white/40">{c.role}</span>
              <span className="min-w-0">
                <span className="block text-sm font-medium text-white">
                  {c.nom} <span className="text-teal-300" aria-hidden="true">↗</span>
                </span>
                <span className="block text-xs leading-snug text-white/50">{c.pourquoi}</span>
              </span>
            </a>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-white/40">
        Ces conseils reprennent ceux du ministère de la Santé, des ARS et des préfectures. Ils ne remplacent pas les consignes officielles en cours
        dans votre commune.
      </p>
    </section>
  );
}
