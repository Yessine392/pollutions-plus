// Liste complète des communes et correspondance des anciens codes INSEE (communes.json, scripts/build_communes.py).
// Les fichiers de mesures ne listent que les communes analysées : une commune absente n'est ni propre ni inexistante.
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export type Communes = { v: Record<string, [string, number, number]>; anciens: Record<string, string> };

let memo: Promise<Communes> | null = null;
export function communes(): Promise<Communes> {
  memo ??= readFile(join(process.cwd(), "public", "data", "communes.json"), "utf8")
    .then((t) => JSON.parse(t) as Communes)
    .catch(() => ({ v: {}, anciens: {} }));
  return memo;
}

/** Code de la commune actuelle pour un code fusionné ou un arrondissement ; null si le code est déjà actuel ou inconnu. */
export async function codeActuel(insee: string): Promise<string | null> {
  return (await communes()).anciens[insee] ?? null;
}

/** Anciens codes rattachés à une commune actuelle, elle comprise. */
export async function codesDe(insee: string): Promise<string[]> {
  const { anciens } = await communes();
  return [insee, ...Object.keys(anciens).filter((k) => anciens[k] === insee)];
}
