// Les deux feuilles A4 de la fiche commune. La première se suffit à elle-même (verdict, carte, eau du robinet) ;
// la seconde situe la commune, montre l'évolution et rappelle quoi faire. Les textes longs sont coupés : la place est comptée.
import type { CommuneArtif } from "@/lib/commune-artif";
import type { CommuneExtra } from "@/lib/commune-extra";
import type { CarteDix, Place } from "@/lib/commune-portrait";
import { couverture, DOMAINS, GRADE_COLORS, type Indice } from "@/lib/indice-shared";
import { WATER, type WaterKey, fmt } from "@/lib/pollutants";
import { phraseAccidents, phraseCent, phraseControle, type Accidents } from "@/lib/portrait";
import { qrChemin } from "@/lib/qr";
import type { queFaire, Ton } from "@/lib/que-faire";
import type { communeContext, CommuneSise, CommuneSummary } from "@/lib/server-data";
import type { CommuneTendances } from "@/lib/tendances";
import { BlocsArtif, blocArtif } from "@/components/commune/ArtifSection";
import { Billes, LegendeBilles } from "@/components/commune/dessins/Billes";
import { CentCommunes } from "@/components/commune/dessins/CentCommunes";
import { CarteDixKm, LegendeDix } from "@/components/commune/dessins/DixKm";
import { Eprouvette } from "@/components/commune/dessins/Eprouvette";
import { MiniCourbe } from "@/components/commune/dessins/MiniCourbe";
import { SITE } from "@/components/Seo";
import f from "./feuille.module.css";

export type FeuilleProps = {
  s: CommuneSummary;
  ctx: Awaited<ReturnType<typeof communeContext>>;
  x: Indice | null;
  extra: CommuneExtra;
  artif: CommuneArtif | null;
  dix: CarteDix;
  places: Place[];
  billes: Accidents;
  sise: CommuneSise | null;
  derog: number | null;
  tend: CommuneTendances | null;
  maj: string | null;
  qf: ReturnType<typeof queFaire>;
};

const TON: Record<Ton, string> = { alerte: "var(--pp-palier-3)", vigilance: "var(--pp-palier-2)", ok: "#1b8a6b", info: "#8d8490" };
const jour = (d: string) => new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
const nf = (v: number, d = 0) => v.toLocaleString("fr-FR", { maximumFractionDigits: d });
const court = (u: string) => u.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
const hote = (u: string) => new URL(u).hostname.replace(/^www\./, "");
const RADON = { 1: "faible (catégorie 1 sur 3)", 2: "faible, avec failles ou mines (catégorie 2 sur 3)", 3: "significatif (catégorie 3 sur 3)" } as const;

function Bandeau({ droite }: { droite: string }) {
  return (
    <div className={f.bandeau}>
      <span className={f.marque}>
        Pollutions<span style={{ color: "#0f6f66" }}>+</span>
      </span>
      <span>{droite}</span>
    </div>
  );
}

type Courbe = { titre: string; sous: string; annees: number[]; v: (number | null)[]; couleur: string; unite: string; dec: number; repere?: number; repereNom?: string };

/** Jusqu'à trois courbes, des plus proches du corps aux plus lointaines, avec au moins trois années mesurées. */
function courbes(t: CommuneTendances | null): Courbe[] {
  if (!t) return [];
  const eau = (k: WaterKey) => t.eau.find((e) => e.key === k);
  const c: Courbe[] = [];
  const no3 = eau("no3");
  if (no3) c.push({ titre: "Nitrates au robinet", sous: "moyenne de chaque année", annees: no3.annees, v: no3.moy, couleur: "rgb(var(--pp-eau))", unite: "mg/L", dec: 1, repere: 50, repereNom: "limite 50" });
  const pest = eau("pest");
  if (pest) c.push({ titre: "Pesticides au robinet", sous: "pire analyse de chaque année", annees: pest.annees, v: pest.max, couleur: "rgb(var(--pp-eau))", unite: "µg/L", dec: 3, repere: 0.5, repereNom: "limite 0,5" });
  const air = t.air?.series.find((x) => x.key === "pm25") ?? t.air?.series.find((x) => x.key === "no2");
  if (air && t.air)
    c.push({
      titre: air.key === "pm25" ? "Particules fines PM2,5" : "Dioxyde d'azote",
      sous: `station ${t.air.nom}, à ${nf(t.air.d, 1)} km`,
      annees: t.air.annees,
      v: air.v,
      couleur: "rgb(var(--pp-air))",
      unite: "µg/m³",
      dec: 1,
      repere: air.key === "pm25" ? 5 : 10,
      repereNom: air.key === "pm25" ? "OMS 5" : "OMS 10",
    });
  if (t.nappe) c.push({ titre: "Nitrates dans la nappe", sous: `point d'eau à ${nf(t.nappe.d, 1)} km, moyenne`, annees: t.nappe.annees, v: t.nappe.moy, couleur: "rgb(var(--pp-nappes))", unite: "mg/L", dec: 1, repere: 50, repereNom: "limite 50" });
  const riv = t.riviere.find((r) => r.key === "no3");
  if (riv) c.push({ titre: "Nitrates dans la rivière", sous: `station à ${nf(riv.d, 1)} km, moyenne`, annees: riv.annees, v: riv.moy, couleur: "rgb(var(--pp-rivieres))", unite: "mg/L", dec: 1, repere: 50, repereNom: "repère 50" });
  return c.filter((x) => x.v.filter((v) => v != null).length >= 3).slice(0, 3);
}

export function Feuille({ s, ctx, x, extra, artif, dix, places, billes, sise, derog, tend, maj, qf }: FeuilleProps) {
  const url = `${SITE}/commune/${s.code}`;
  const qr = qrChemin(url);
  const lieu = [ctx.dep?.nom, ctx.reg?.nom].filter((v, i, a) => v && a.indexOf(v) === i).join(", ");
  const controle = sise && phraseControle(sise.n, sise.ncBact + sise.ncPc, derog);
  const lignes = courbes(tend);
  const nature = artif?.annuel && artif.ha != null && artif.ha >= 0.5 ? artif : null;
  // l'air dépend du jour : sur le papier, il n'a pas sa place parmi les constats
  const constats = qf.constats.filter((c) => c.ancre !== "alertes").slice(0, 5);
  const gestes = [...qf.blocs.filter((b) => b.ton === "alerte"), ...qf.blocs.filter((b) => b.ton !== "alerte")].slice(0, 4);
  const mesures = (Object.keys(WATER) as WaterKey[]).map((k) => ({ k, w: WATER[k], e: s.eau[k], ars: s.eau[k] ? 0 : (sise?.depasse[k] ?? 0) }));

  return (
    <>
      <section className={f.feuille} data-theme="papier" data-testid="feuille-1" aria-label="Première page">
        <Bandeau droite={`Fiche commune${maj ? `, données au ${jour(maj)}` : ""}`} />
        <header className="mt-[5mm] flex items-start justify-between gap-[6mm]">
          <div className="min-w-0">
            <p className="text-[9pt]" style={{ color: "rgb(42 26 40 / 0.7)" }}>
              {lieu}
              {lieu ? ", " : ""}code INSEE {s.code}
            </p>
            <h1 className={`${f.titre} mt-[1mm]`} style={{ fontSize: s.nom.length > 24 ? "24pt" : s.nom.length > 15 ? "30pt" : "38pt" }}>
              {s.nom}
            </h1>
            <p className="mt-[3mm] max-w-[122mm] text-[13pt] leading-[1.25]" style={{ fontFamily: "var(--font-serif), Georgia, serif", color: qf.ton === "alerte" ? "var(--pp-palier-3)" : undefined }}>
              {qf.phrase}
            </p>
          </div>
          {x && (
            <div className="flex w-[56mm] shrink-0 flex-col items-end text-right">
              <div className="flex items-center gap-[3mm]">
                <p className={f.titre} style={{ fontSize: "20pt" }}>
                  {x.score}
                  <span className="text-[10pt] font-normal"> / 100</span>
                </p>
                <span
                  className="flex h-[17mm] w-[17mm] items-center justify-center rounded-[4mm] text-[30pt] font-bold leading-none text-[#1b1220]"
                  style={{ background: GRADE_COLORS[x.grade], outline: x.complet ? undefined : "1.2pt dashed #2a1a28", outlineOffset: "1mm" }}
                >
                  {x.grade}
                </span>
              </div>
              <p className={`${f.note} mt-[2.4mm]`}>
                Indice Pollutions+, de A à E. {DOMAINS[x.determinant].paliers[x.grade]} ({DOMAINS[x.determinant].label.toLowerCase()}). {couverture(x)}.
              </p>
            </div>
          )}
        </header>

        <div className="mt-[5mm] grid grid-cols-[114mm_1fr] items-center gap-[5mm]">
          <CarteDixKm c={dix} insee={s.code} nom={s.nom} className="w-full" />
          <div className="min-w-0">
            <h2 className={f.h2}>Dix kilomètres autour</h2>
            <p className={`${f.note} mb-[2.5mm] mt-[1mm]`}>Une présence n&apos;est pas une exposition.</p>
            <LegendeDix c={dix} serre />
          </div>
        </div>

        <div className="mt-[4mm] grid grid-cols-[1fr_1fr] gap-[8mm] border-t border-[#2a1a2833] pt-[4mm]">
          <div>
            <h2 className={f.h2}>L&apos;eau du robinet</h2>
            <div className="mt-[2mm] grid grid-cols-3 gap-[2mm]">
              {mesures.map(({ k, w, e, ars }) => (
                <div key={k} className="min-w-0">
                  <Eprouvette
                    id={`p-${k}`}
                    ratio={e ? e.max / w.limit : null}
                    dernier={e ? e.last / w.limit : null}
                    depasse={ars > 0}
                    className="h-[46mm]"
                    label={`${w.short} : ${e ? `${fmt(e.max, 3)} ${w.unit}, limite ${fmt(w.limit, 3)} ${w.unit}` : ars ? "limite dépassée selon l'ARS, valeur non publiée pour la commune" : "pas de mesure dans la commune sur 12 mois"}`}
                  />
                  <p className="mt-[1mm] font-semibold">{w.short}</p>
                  <p style={{ color: ars || (e && e.max > w.limit) ? "var(--pp-palier-3)" : undefined }}>{ars ? "limite dépassée" : !e ? "pas mesuré ici" : e.max > 0 ? `${fmt(e.max, 3)} ${w.unit}` : "non détecté"}</p>
                </div>
              ))}
            </div>
            <p className={`${f.note} mt-[1.5mm]`}>
              Pire analyse sur 12 mois ; triangle : la dernière.
              {controle && ` Contrôle sanitaire complet\u00a0: ${controle}`}
            </p>
          </div>
          <div>
            <h2 className={f.h2}>À retenir</h2>
            <ul className="mt-[2mm] space-y-[2mm]">
              {constats.map((c, i) => (
                <li key={i} className="flex gap-[2.4mm]">
                  <span aria-hidden="true" className="mt-[1.3mm] h-[2.4mm] w-[2.4mm] shrink-0 rounded-full" style={{ background: TON[c.ton] }} />
                  <span className="min-w-0">
                    <span className="block font-semibold leading-[1.25]">{c.titre}</span>
                    <span className={`${f.note} ${f.deuxLignes}`}>{c.detail}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <footer className={f.pied}>
          <p className={`${f.note} max-w-[142mm]`}>
            Sources : Hub&apos;Eau et SISE-Eaux (contrôle sanitaire des ARS), Géorisques (Seveso, registre des rejets, sites pollués), HydroRIVERS. Données publiques, sans valeur
            réglementaire : les consignes de la mairie et de l&apos;ARS font foi. © Pollutions+, tous droits réservés.
          </p>
          <div className="flex shrink-0 items-center gap-[2mm]">
            <p className={`${f.note} text-right`}>
              La fiche complète
              <br />
              et à jour en ligne
            </p>
            <svg viewBox={`0 0 ${qr.taille} ${qr.taille}`} className="h-[19mm] w-[19mm]" role="img" aria-label={`Code QR vers ${url}`} shapeRendering="crispEdges">
              <rect width={qr.taille} height={qr.taille} fill="#fff" />
              <path d={qr.d} fill="#000" />
            </svg>
          </div>
        </footer>
      </section>

      <section className={f.feuille} data-theme="papier" data-testid="feuille-2" aria-label="Seconde page">
        <Bandeau droite={`${s.nom}, page 2`} />
        <div className="flex flex-1 flex-col justify-between gap-[3.5mm] pt-[4.5mm]">
          {places.length > 0 && (
            <div>
              <h2 className={f.h2}>Et ailleurs en France ?</h2>
              <p className={`${f.note} mb-[2mm] mt-[0.8mm]`}>Cent communes, de la moins à la plus chargée en polluants dans l&apos;eau du robinet. Le trait marque {s.nom}. Hauteurs en racine carrée.</p>
              <div className="space-y-[1mm]">
                {places.map((p) => (
                  <div key={p.cle} className="grid grid-cols-[38mm_1fr] items-center gap-[3mm]">
                    <p className="leading-[1.3]">
                      <strong className="block text-[10pt]">{WATER[p.cle].short}</strong>
                      {phraseCent(p.cent, p.ratio)}
                    </p>
                    <CentCommunes p={p} nom={s.nom} className="w-full" />
                  </div>
                ))}
              </div>
            </div>
          )}

          {lignes.length > 0 && (
            <div>
              <h2 className={f.h2}>Comment ça évolue</h2>
              <div className="mt-[2mm] grid grid-cols-3 gap-[6mm]">
                {lignes.map((c) => (
                  <div key={c.titre} className="min-w-0">
                    <p className="font-semibold leading-[1.25]">{c.titre}</p>
                    <p className={`${f.note} truncate`}>{c.sous}</p>
                    <MiniCourbe
                      annees={c.annees}
                      v={c.v}
                      couleur={c.couleur}
                      unite={c.unite}
                      dec={c.dec}
                      repere={c.repere}
                      repereNom={c.repereNom}
                      partielle={tend?.partielle}
                      label={`${c.titre} à ${s.nom}, année par année`}
                      className="mt-[1mm] w-full"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {(nature || billes.n > 1 || extra.radon != null) && (
            <div className="grid grid-cols-2 items-start gap-[8mm]">
              {nature && (
                <div>
                  <h2 className={f.h2}>Terres consommées</h2>
                  <p className={`${f.note} mb-[1mm] mt-[0.8mm]`}>
                    {nf(nature.ha!, nature.ha! < 10 ? 1 : 0)} ha de champs, prairies et forêts depuis {nature.periode[0]}. Un bloc vaut {blocArtif(nature)}.
                  </p>
                  <BlocsArtif a={nature} className="max-h-[36mm] w-full" />
                </div>
              )}
              {billes.n > 1 ? (
                <div>
                  <h2 className={f.h2}>Un accident, une bille</h2>
                  <p className={`${f.note} mb-[1mm] mt-[0.8mm]`}>{phraseAccidents(billes)}</p>
                  <Billes a={billes.annees} className="max-h-[29mm] w-full" h={210} />
                  <div className="mt-[1mm] text-[7.4pt]">
                    <LegendeBilles a={billes.annees} />
                  </div>
                </div>
              ) : (
                extra.radon != null && (
                  <div>
                    <h2 className={f.h2}>Sous la commune</h2>
                    <ul className="mt-[2mm] space-y-[1.5mm]">
                      <li>
                        <strong>Radon.</strong> Potentiel {RADON[extra.radon]}.
                      </li>
                      {extra.casias && (
                        <li>
                          <strong>Anciens sites industriels.</strong> {nf(extra.casias.n)} recensé{extra.casias.n > 1 ? "s" : ""} dans la commune.
                        </li>
                      )}
                      {extra.zv != null && (
                        <li>
                          <strong>Nitrates agricoles.</strong> {extra.zv ? "Centre de la commune classé en zone vulnérable." : "Hors zone vulnérable."}
                        </li>
                      )}
                      {extra.pesticides && (
                        <li>
                          <strong>Pesticides achetés.</strong> {nf(extra.pesticides.kgKm2)} kg par km² dans le code postal en {extra.pesticides.annee}.
                        </li>
                      )}
                    </ul>
                  </div>
                )
              )}
            </div>
          )}

          <div className="border-t border-[#2a1a2833] pt-[4mm]">
            <h2 className={f.h2}>Que faire ?</h2>
            <div className="mt-[2mm] grid grid-cols-2 gap-x-[8mm] gap-y-[2.5mm]">
              {gestes.map((b) => (
                <div key={b.id}>
                  <p className="font-semibold">{b.titre}</p>
                  <p className="text-[8.3pt] leading-[1.38]">{b.gestes[0].texte}</p>
                </div>
              ))}
            </div>
            <ul className="mt-[3mm] grid grid-cols-2 gap-x-[8mm] gap-y-[1mm] text-[8.3pt]">
              {qf.contacts.map((c) => (
                <li key={c.role} className="truncate">
                  <strong>{c.nom}</strong> <span style={{ color: "rgb(42 26 40 / 0.7)" }}>{hote(c.href)}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <footer className={f.pied}>
          <p className={f.note}>
            Sources : Hub&apos;Eau, LCSQA, Cerema (consommation d&apos;espaces), base ARIA du BARPI, IRSN, CASIAS, Sandre, BNV-D. Conseils repris du ministère de la Santé, des ARS et des
            préfectures. Fiche en ligne : {court(url)}
          </p>
        </footer>
      </section>
    </>
  );
}
