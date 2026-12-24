// Bloc de la fiche commune : ce que l'ARS conclut vraiment sur l'eau du robinet (contrôle sanitaire
// complet, base SISE-Eaux) et le TFA. Lit sise.json côté serveur ; rien n'est affiché tant que la
// première collecte (data-sise.yml) n'a pas tourné.
import { communeSise } from "@/lib/server-data";
import { fmt } from "@/lib/pollutants";
import { libelleParametre as lib } from "@/lib/que-faire";

const jour = (d: string) => new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

export async function SiseSection({ insee }: { insee: string }) {
  const s = await communeSise(insee);
  if (!s || (s.n === 0 && !s.tfa)) return null;
  const nc = s.ncBact + s.ncPc;
  const reserve = nc > 0 || s.derog > 0;
  const tfaOver = !!s.tfa && s.tfa.max > s.tfaRepere;
  return (
    <div className="mt-4 grid gap-3 sm:grid-cols-2" data-testid="commune-sise">
      {s.n > 0 && (
        <div className={`rounded-2xl p-4 ring-1 ${reserve ? "bg-amber-400/10 ring-amber-300/20" : "bg-emerald-400/10 ring-emerald-300/20"}`}>
          <p className="pp-tile-label text-white/45">Conformité, verdict de l&apos;ARS</p>
          <p className={`pp-tile-num mt-1 text-[1.9rem] leading-tight ${reserve ? "text-amber-200" : "text-emerald-200"}`}>
            {nc ? `${nc} non-conformité${nc > 1 ? "s" : ""}` : s.derog ? "Sous dérogation" : "100 % conforme"}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-white/60">
            Sur {s.n.toLocaleString("fr-FR")} prélèvement{s.n > 1 ? "s" : ""} en 12 mois
            {nc > 0 && (
              <>
                {" "}
                : {s.ncBact > 0 && `${s.ncBact} en bactéries`}
                {s.ncBact > 0 && s.ncPc > 0 && ", "}
                {s.ncPc > 0 && `${s.ncPc} en chimie`}
                {s.derniereNc && `, la dernière le ${jour(s.derniereNc)}`}
              </>
            )}
            .
            {s.derog > 0 &&
              ` ${s.derog} prélèvement${s.derog > 1 ? "s" : ""} au-dessus d'une limite chimique, distribué${s.derog > 1 ? "s" : ""} avec une dérogation.`}
            {s.paramsNc.length > 0 && <> Paramètres en dépassement : {s.paramsNc.map(([l, n]) => `${lib(l)} (${n})`).join(", ")}.</>}
          </p>
        </div>
      )}
      {s.tfa && (
        <div className={`rounded-2xl p-4 ring-1 ${tfaOver ? "bg-rose-500/10 ring-rose-400/25" : "bg-white/5 ring-white/10"}`}>
          <p className="pp-tile-label text-white/45">TFA, le plus petit des PFAS</p>
          <p className={`pp-tile-num mt-1 text-[1.9rem] leading-tight ${tfaOver ? "text-rose-300" : "text-white"}`}>
            {s.tfa.max > 0 ? `${fmt(s.tfa.max, 2)} µg/L` : "non quantifié"}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-white/60">
            Pire valeur sur {s.tfa.n} analyse{s.tfa.n > 1 ? "s" : ""}, la dernière le {jour(s.tfa.date)}. Aucune limite légale en France
            (recherche obligatoire à partir de 2027). Repère néerlandais : {fmt(s.tfaRepere, 1)} µg/L ; valeur sanitaire indicative retenue par
            le ministère de la Santé : 60 µg/L.
          </p>
        </div>
      )}
      <p className="text-xs text-white/40 sm:col-span-2">
        Conclusions des prélèvements du contrôle sanitaire,{" "}
        <a href={s.url} className="underline decoration-white/20 hover:text-white/70">
          base SISE-Eaux du ministère de la Santé
        </a>{" "}
        (du {jour(s.period.from)} au {jour(s.period.to)}). Une non-conformité n&apos;est pas toujours une interdiction de boire : l&apos;ARS
        précise les consignes sur l&apos;affichage en mairie.
      </p>
    </div>
  );
}
