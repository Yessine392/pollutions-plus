import Link from "next/link";
import { SOURCES, nomsLicences, type SourceId } from "@/lib/sources";

/** Pied de page : les sources des chiffres affichés, chacune avec son lien, et leurs licences. */
export function SourcesDonnees({ ids, className = "" }: { ids: SourceId[]; className?: string }) {
  const parMention = new Map(ids.map((id) => [SOURCES[id].mention, SOURCES[id].url]));
  return (
    <p data-testid="sources-donnees" className={`text-xs leading-relaxed text-white/45 ${className}`}>
      Sources :{" "}
      {[...parMention].map(([mention, url], i) => (
        <span key={mention}>
          {i > 0 && " ; "}
          <a href={url} target="_blank" rel="noreferrer" className="underline decoration-white/20 underline-offset-2 hover:text-white">
            {mention}
          </a>
        </span>
      ))}
      . Licences : {nomsLicences(ids)}.{" "}
      <Link href="/licences" className="underline decoration-white/20 underline-offset-2 hover:text-white">
        Conditions de réutilisation
      </Link>
    </p>
  );
}
