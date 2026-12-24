"use client";
// Panneau de l'azote déposé : comment lire un lichen (taille, couleur, disques), les départements en tête, l'évolution, la vérification par les mesures.
import { type Azote, RAYON, acidite, classe, cssRvb, disques, dose, evolution, kg, partAmmoniac, pct, placeDisque, teinteClasse, teinteDisque } from "@/lib/azote";

/** Un lichen vu de face : sa surface suit la dose, un disque par kilo. */
export function LichenDessin({ nh, no, plat, cote = 72 }: { nh: number; no: number; plat: boolean; cote?: number }) {
  const l = { nh, no };
  const r = Math.min(35, (Math.sqrt(dose(l)) * RAYON * 35) / (RAYON * Math.sqrt(24)));
  const fond = cssRvb(teinteClasse(classe(dose(l))));
  const { n, no: nNo } = disques(l);
  const lobes = Array.from({ length: 48 }, (_, k) => {
    const a = (k / 48) * 2 * Math.PI;
    const q = r * (plat ? 1 : 0.92 + 0.08 * Math.sin(k * 2.7) + 0.05 * Math.sin(k * 5.1 + 1));
    return `${(36 + q * Math.cos(a)).toFixed(1)} ${(36 + q * Math.sin(a)).toFixed(1)}`;
  });
  return (
    <svg viewBox="0 0 72 72" width={cote} height={cote} aria-hidden="true">
      {!plat && <path d={`M${lobes.join("L")}Z`} transform="translate(1.5 2)" fill="#000" opacity=".35" />}
      <path d={`M${lobes.join("L")}Z`} fill={fond} />
      {Array.from({ length: n }, (_, k) => {
        const [x, y] = placeDisque(k, n, 0.6);
        return <circle key={k} cx={(36 + x * r).toFixed(1)} cy={(36 + y * r).toFixed(1)} r="2.3" fill={cssRvb(teinteDisque(k < nNo ? "no" : "nh"))} />;
      })}
    </svg>
  );
}

const variation = (v: number) => `${v < 0 ? "−" : "+"}${Math.round(Math.abs(v) * 100)} %`;

export default function AzotePanneau({ etat, d, plat, onPlat }: { etat: "ok" | "attente" | "absent" | "sans"; d: Azote | null; plat: boolean; onPlat: (v: boolean) => void }) {
  if (etat !== "ok" || !d)
    return (
      <p className="pp-card pp-fade p-4 text-xs leading-relaxed text-white/65" role="status">
        {etat === "attente" ? "Chargement des dépôts d'azote…" : etat === "sans" ? "Cet appareil ne sait pas dessiner cette carte." : "La carte de l'azote déposé n'est pas disponible pour le moment."}
      </p>
    );
  const tete = d.departements.slice(0, 8);
  const max = dose(tete[0]);
  const { lieux } = d.stations;
  const moy = (k: "mesure" | "calcule") => lieux.reduce((s, x) => s + x[k], 0) / lieux.length;
  const [feuillus, resineux, eau, pelouses] = d.milieux;
  return (
    <div className="space-y-3 pp-card pp-fade p-4" data-testid="azote-panneau">
      <div className="flex gap-1.5" role="group" aria-label="Forme de la carte">
        {([[false, "En volume"], [true, "À plat"]] as const).map(([v, mot]) => (
          <button
            key={mot}
            onClick={() => onPlat(v)}
            aria-pressed={plat === v}
            className={`flex-1 rounded-full px-2 py-1.5 text-xs ring-1 transition ${plat === v ? "bg-white/15 text-white ring-white/30" : "bg-white/5 text-white/65 ring-white/10"}`}
          >
            {mot}
          </button>
        ))}
      </div>
      <p className="text-xs leading-relaxed text-white/70">
        L&apos;azote des élevages, des engrais, des voitures et des usines finit par retomber, avec la pluie ou à sec. Il nourrit trop les forêts : les sols
        s&apos;acidifient, des plantes rares disparaissent.{" "}
        {plat ? "Plus un disque est grand, plus il en retombe." : "Ici, il fait pousser des lichens : plus ils sont grands, plus il en retombe."}
      </p>
      <ul className="grid grid-cols-3 gap-1 text-center text-[11px] leading-tight text-white/65">
        {([[4.5, 2.5], [8, 4], [15, 6]] as const).map(([nh, no], k) => (
          <li key={nh}>
            <span className="flex justify-center">
              <LichenDessin nh={nh} no={no} plat={plat} />
            </span>
            <span className="pp-num text-white/85">{nh + no} kg</span>
            <br />
            {k === 0 ? `moins de ${d.seuils[0]} : dose à risque non atteinte` : k === 1 ? `${d.seuils[0]} à ${d.seuils[1]} : les dégâts peuvent commencer` : `${d.seuils[1]} et plus : au-dessus de la dose à risque`}
          </li>
        ))}
      </ul>
      <p className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-white/60">
        <span>Un point : 1 kg par hectare et par an.</span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full ring-1 ring-white/30" style={{ background: cssRvb(teinteDisque("nh")) }} /> venu de l&apos;ammoniac (élevages, engrais)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full ring-1 ring-white/30" style={{ background: cssRvb(teinteDisque("no")) }} /> venu des oxydes d&apos;azote (moteurs, chauffage, usines)
        </span>
      </p>
      <div>
        <p className="mb-1.5 pp-eyebrow">Départements où il en retombe le plus, en kg par hectare</p>
        <ul className="space-y-1.5">
          {tete.map((x) => (
            <li key={x.code} className="text-xs text-white/75">
              <span className="flex justify-between">
                <span>{x.nom}</span>
                <span className="pp-num">{kg(dose(x))}</span>
              </span>
              <span className="mt-0.5 flex h-1.5 overflow-hidden rounded-full" style={{ width: `${(100 * dose(x)) / max}%` }} title={`${pct(partAmmoniac(x))} venus de l'ammoniac`}>
                <span style={{ width: `${partAmmoniac(x) * 100}%`, background: cssRvb(teinteDisque("nh")) }} />
                <span className="flex-1" style={{ background: cssRvb(teinteDisque("no")) }} />
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <p className="mb-1.5 pp-eyebrow">Depuis {d.debut}, sur les bois de feuillus</p>
        <ul className="space-y-1 text-xs text-white/75">
          {([["Azote de l'ammoniac", evolution(d.serie.nh)], ["Azote des oxydes d'azote", evolution(d.serie.no)], ["Acidité, soufre compris", evolution(acidite(d.serie))]] as const).map(([mot, v]) => (
            <li key={mot} className="flex justify-between">
              <span>{mot}</span>
              <span className="pp-num">{variation(v)}</span>
            </li>
          ))}
        </ul>
        <p className="mt-1.5 text-[11px] leading-relaxed text-white/55">Moyennes des trois premières et des trois dernières années.</p>
      </div>
      <p className="text-xs leading-relaxed text-white/70">
        Tous les milieux n&apos;en reçoivent pas autant : {kg(feuillus)} kg sur les feuillus, {kg(resineux)} sur les résineux, {kg(eau)} sur les lacs et étangs, {kg(pelouses)} sur les
        pelouses et landes. Les lacs pauvres en nutriments souffrent dès 2 à 10 kg.
      </p>
      <p className="text-[11px] leading-relaxed text-white/55">
        C&apos;est un calcul, pas une mesure : le modèle européen EMEP. Dans la pluie de {lieux.length} stations françaises, il donne {kg(moy("calcule"))} kg pour{" "}
        {kg(moy("mesure"))} mesurés en {d.stations.annee} ; en haute montagne, il est trop bas. Le dépôt à sec n&apos;y est pas mesuré. Une maille du modèle fait environ 8 km sur 11 : de près, plusieurs lichens
        voisins répètent la même valeur. Les lichens sont un symbole, pas un
        relevé. Doses à risque : charges critiques européennes de 2022, {d.seuils[0]} à {d.seuils[1]} kg pour les feuillus. Sources : MET Norway (EMEP), {d.annee}, et EBAS (NILU), CC BY 4.0 ; bois :
        CORINE Land Cover 2018.
      </p>
    </div>
  );
}
