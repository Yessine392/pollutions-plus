import { expect, type Page } from "@playwright/test";
// fixtures.mjs : module JavaScript partagé avec le banc de mesure (scripts/mesure_vues.mjs)
import { mockExternal } from "./fixtures.mjs";

type Carte = {
  loaded(): boolean;
  getLayer(id: string): unknown;
  getLayoutProperty(id: string, p: string): unknown;
  getPitch(): number;
  project(ll: [number, number]): { x: number; y: number };
  getCanvas(): HTMLCanvasElement;
  getSource(id: string): unknown;
  queryRenderedFeatures(o: { layers: string[] }): unknown[];
};
declare global {
  interface Window {
    __carte?: Carte;
  }
}

/** Ouvre une page du site avec les services externes simulés ; relève les erreurs JavaScript. */
export async function open(page: Page, path: string) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await mockExternal(page);
  await page.addInitScript(() => localStorage.setItem("pp-intro-vu", "1"));
  await page.goto(path);
  return errors;
}

/** Attend qu'au moins un objet d'une des couches soit dessiné sur la carte. */
export async function expectDrawn(page: Page, layers: string[]) {
  await expect
    .poll(
      () =>
        page.evaluate((ls) => {
          const m = window.__carte;
          if (!m || !ls.every((l) => m.getLayer(l))) return -1;
          return m.queryRenderedFeatures({ layers: ls }).length;
        }, layers),
      { message: `objets dessinés dans ${layers.join(", ")}`, timeout: 30_000 },
    )
    .toBeGreaterThan(0);
}

/** Attend qu'un rendu en volume (image) soit montré, tuiles comprises : l'aplat communal qu'il recouvre n'est pas dessiné. */
export async function expectRendu(page: Page, id: string) {
  await expect
    .poll(() => page.evaluate((l) => (window.__carte?.getLayer(l) ? window.__carte.getLayoutProperty(l, "visibility") : null), `rendu-${id}`), { timeout: 30_000 })
    .toBe("visible");
  await expect
    .poll(() => page.evaluate((i) => performance.getEntriesByType("resource").some((e) => e.name.includes(`/data/rendus/${i}/`) && (e as PerformanceResourceTiming).responseStatus === 200), id), { timeout: 30_000 })
    .toBe(true);
}
