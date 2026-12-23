"use client";

import { encreGouttes, rayonKm, teinte } from "@/lib/gouttes";
import { EAU, fmt, waterLimitLabel, type EauKey } from "@/lib/pollutants";

// Légende de la carte en gouttes : une ligne par polluant, du plus ordinaire à dix fois la limite, avec les
// tailles et les teintes de la carte.
const RATIOS = [
  [0, "0"],
  [0.5, "½"],
  [1.001, "limite"],
  [2.5, "×2,5"],
  [10, "×10"],
] as const;

export default function LegendeGouttes({ cles, className = "" }: { cles: readonly EauKey[]; className?: string }) {
  const encre = encreGouttes();
  const repere = cles.length === 1 && EAU[cles[0]].repere;
  return (
    <table className={`pp-gouttes ${className}`}>
      <caption className="sr-only">Couleur et taille des gouttes selon le niveau rapporté à la limite</caption>
      <thead>
        <tr>
          <th scope="col">
            <span className="sr-only">Polluant</span>
          </th>
          {RATIOS.map(([r, mot]) => (
            <th key={r} scope="col">
              {mot === "limite" && repere ? "repère" : mot}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {cles.map((k) => (
          <tr key={k}>
            <th scope="row">
              {EAU[k].short}
              <small>
                {waterLimitLabel(k)} {fmt(EAU[k].limit, 2)} {EAU[k].unit}
              </small>
            </th>
            {RATIOS.map(([r]) => {
              const d = Math.round(rayonKm(r) * 2.7);
              return (
                <td key={r}>
                  <span className="pp-goutte" style={{ width: d, height: d, ["--goutte" as string]: `rgb(${teinte(k, r, encre).join(",")})` }} />
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
