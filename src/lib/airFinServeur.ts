// Lecture, côté serveur, de la grille fine posée sur la branche « air-fin » (scripts/build_air_fin.py).
import { cacheLife } from "next/cache";
import type { AirFinBrut } from "@/lib/airFin";

const BASE = process.env.AIR_FIN_BASE ?? "https://raw.githubusercontent.com/yessine392/pollutions-plus/air-fin/";

export async function lireAirFin(p: string): Promise<AirFinBrut | null> {
  "use cache";
  cacheLife("hours");
  try {
    const res = await fetch(`${BASE}${p}.json`, { cache: "no-store" });
    return res.ok ? ((await res.json()) as AirFinBrut) : null;
  } catch {
    return null;
  }
}
