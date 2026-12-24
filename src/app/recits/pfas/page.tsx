import type { Metadata } from "next";
import Link from "next/link";
import { CommuneSearch } from "@/components/usages/CommuneSearch";
import { type Bloc, Recit } from "@/components/usages/Recit";
import { ShareBar } from "@/components/usages/ShareBar";
import { SiteNav } from "@/components/usages/SiteNav";
import { CartePill } from "@/components/usages/CartePill";
import { fmt } from "@/lib/pollutants";
import { type Couche, FRANCE } from "@/lib/recit-types";
import { recitPfas } from "@/lib/usages";

export const metadata: Metadata = {
  title: "PFAS : les polluants éternels dans l'eau du robinet en France · Pollutions+",
  description:
    "Un récit en carte : où l'on cherche les PFAS dans l'eau du robinet et les nappes phréatiques, où on les trouve, et les communes qui dépassent la limite de 0,1 µg/L.",
  alternates: { canonical: "/recits/pfas" },
};

const n = (v: number) => v.toLocaleString("fr-FR");

function H({ children }: { children: React.ReactNode }) {
  return <h2 className="pp-display text-[1.9rem] leading-tight sm:text-[2.3rem]">{children}</h2>;
}
function P({ children }: { children: React.ReactNode }) {
  return <p className="mt-3 leading-relaxed text-white/70">{children}</p>;
}
function Big({ children, tone = "text-teal-300" }: { children: React.ReactNode; tone?: string }) {
  return <p className={`text-6xl font-semibold tabular-nums tracking-tight ${tone}`}>{children}</p>;
}

export default async function Page() {
  const d = await recitPfas();
  const w = d.pires[0];
  const pctDet = d.testees ? Math.round((d.detectees / d.testees) * 100) : 0;
  const foyerCam = d.centre ? { center: d.centre, zoom: 8.2 } : FRANCE;

  const couches: Couche[] = [
    { id: "robinet", pts: d.pts, seuils: [0, 0.05, 0.1], couleurs: ["#475569", "#38bdf8", "#fbbf24", "#f43f5e"], fort: 0.1 },
    { id: "nappes", pts: d.nap, seuils: [0, 0.1], couleurs: ["#334155", "#a78bfa", "#f43f5e"], fort: 0.1 },
  ];

  const blocs: Bloc[] = [
    {
      etape: { vue: FRANCE, couches: {} },
      contenu: (
        <>
          <p className="text-[11px] uppercase tracking-[0.2em] text-teal-300/80">Récit · Eau</p>
          <h1 className="mt-2 pp-display text-[2.6rem] leading-[1.05] sm:text-5xl">Les polluants éternels</h1>
          <P>
            Les PFAS sont des milliers de substances chimiques fabriquées pour résister à l&apos;eau, aux graisses et à la chaleur : poêles,
            textiles, emballages, mousses anti-incendie. Leur force est aussi leur défaut : ils ne se dégradent presque pas, et finissent dans
            l&apos;eau que nous buvons.
          </P>
          <P>Depuis janvier 2026, l&apos;eau du robinet ne doit pas dépasser 0,1 µg/L pour la somme de 20 PFAS. Voici ce que montrent les analyses.</P>
          <p className="mt-6 text-sm text-white/40">Faites défiler ↓</p>
        </>
      ),
    },
    {
      etape: { vue: FRANCE, couches: { robinet: null } },
      contenu: (
        <>
          <Big>{n(d.testees)}</Big>
          <H>communes où l&apos;on a cherché des PFAS dans l&apos;eau du robinet en un an</H>
          <P>
            Chaque point est une commune contrôlée par l&apos;Agence régionale de santé ces 12 derniers mois. Les zones vides ne sont pas
            épargnées : on n&apos;y a simplement pas encore mesuré, ou pas publié.
          </P>
        </>
      ),
    },
    {
      etape: { vue: FRANCE, couches: { robinet: 0 } },
      contenu: (
        <>
          <Big tone="text-sky-300">{pctDet} %</Big>
          <H>d&apos;entre elles en ont au moins une trace</H>
          <P>
            {n(d.detectees)} communes sur {n(d.testees)}. En bleu, moins de la moitié de la limite ; en jaune, on s&apos;en approche. Une trace
            n&apos;est pas un danger immédiat, mais ces molécules s&apos;accumulent dans l&apos;organisme au fil des années.
          </P>
        </>
      ),
    },
    {
      etape: { vue: FRANCE, couches: { robinet: 0.1 }, halo: "robinet" },
      contenu: (
        <>
          <Big tone="text-rose-400">{n(d.over)}</Big>
          <H>communes ont dépassé la limite au moins une fois</H>
          <P>Les plus fortes valeurs mesurées sur 12 mois :</P>
          <ol className="mt-3 space-y-1 text-sm">
            {d.pires.slice(0, 6).map((p) => (
              <li key={p.code} className="flex justify-between gap-3">
                <Link href={`/commune/${p.code}`} className="hover:text-teal-300">
                  {p.nom} <span className="text-white/35">{p.code.slice(0, 2)}</span>
                </Link>
                <span className="tabular-nums text-rose-300">{fmt(p.v, 3)} µg/L</span>
              </li>
            ))}
          </ol>
        </>
      ),
    },
    ...(w
      ? [
          {
            etape: { vue: foyerCam, couches: { robinet: 0.1 }, halo: "robinet" },
            contenu: (
              <>
                <H>
                  {w.nom} : {fmt(w.v / 0.1, 0)} fois la limite
                </H>
                <P>
                  La valeur la plus élevée de France ces 12 derniers mois : {fmt(w.v, 3)} µg/L au robinet.
                  {d.foyer > 1 && <> Dans un rayon de 40 km, {d.foyer - 1} autres communes dépassent aussi la limite : ce n&apos;est pas un accident isolé.</>}
                </P>
                <Link href={`/commune/${w.code}`} className="mt-4 inline-block text-sm text-teal-300 hover:text-teal-200">
                  La fiche de {w.nom} →
                </Link>
              </>
            ),
          },
        ]
      : []),
    {
      etape: { vue: FRANCE, couches: { nappes: null } },
      contenu: (
        <>
          <Big tone="text-violet-300">{n(d.napOver)}</Big>
          <H>points de nappe phréatique au-dessus de 0,1 µg/L</H>
          <P>
            Sur {n(d.napN)} points d&apos;eau souterraine analysés en deux ans. Les nappes alimentent l&apos;essentiel de l&apos;eau potable en France :
            ce qui s&apos;y infiltre aujourd&apos;hui coulera au robinet pendant des décennies.
          </P>
        </>
      ),
    },
    {
      etape: { vue: FRANCE, couches: { robinet: 0.1, nappes: null }, halo: "robinet" },
      contenu: (
        <>
          <H>Et les industriels ?</H>
          <P>
            Le registre national des émissions polluantes ne compte que {n(d.indPfas)} site{d.indPfas > 1 ? "s" : ""} déclarant un rejet de PFAS{d.indAnnee ? ` en ${d.indAnnee}` : ""}.
            L&apos;obligation de mesurer et de déclarer ces rejets est récente : l&apos;absence de déclaration ne veut pas dire absence de rejet.
          </P>
          {d.depsOver.length > 0 && (
            <P>
              Les départements qui comptent le plus de communes au-dessus de la limite :{" "}
              {d.depsOver.slice(0, 4).map((x, k) => (
                <span key={x.code}>
                  {k > 0 && ", "}
                  <Link href={`/territoire/dep/${x.code}`} className="text-white hover:text-teal-300">
                    {x.nom}
                  </Link>{" "}
                  ({x.over})
                </span>
              ))}
              .
            </P>
          )}
        </>
      ),
    },
    {
      etape: { vue: FRANCE, couches: { robinet: null } },
      contenu: (
        <>
          <H>Et chez vous ?</H>
          <P>Tapez votre adresse : la fiche de votre commune donne la pire valeur mesurée, la date et le nombre d&apos;analyses.</P>
          <div className="mt-5">
            <CommuneSearch />
          </div>
          <div className="mt-5">
            <ShareBar
              title="PFAS : les polluants éternels dans l'eau du robinet · Pollutions+"
              text={`${n(d.over)} communes françaises au-dessus de la limite PFAS dans l'eau du robinet en un an. La carte, commune par commune :`}
              path="/recits/pfas"
            />
          </div>
          <p className="mt-5 text-xs text-white/40">
            Sources : Hub&apos;Eau, contrôle sanitaire de l&apos;eau potable (ARS) et qualité des nappes (ADES), registre IREP. Données de{" "}
            {n(d.testees)} communes et {n(d.napN)} points d&apos;eau souterraine.{" "}
            <a href="/licences" className="underline decoration-white/20 underline-offset-2 hover:text-white">
              Licences
            </a>
          </p>
        </>
      ),
    },
  ];

  return (
    <main id="contenu" className="min-h-dvh bg-[var(--pp-bg)] text-white">
      <div className="absolute left-0 right-0 top-0 z-20 px-5 pt-6 sm:px-10">
        <SiteNav current="/recits/pfas" />
      </div>
      <Recit blocs={blocs} couches={couches} />
      <CartePill path="/recits/pfas" />
    </main>
  );
}
