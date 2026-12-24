import { expect, type Page } from "@playwright/test";
// fixtures.mjs : module JavaScript partagé avec le banc de mesure (scripts/mesure_vues.mjs)
import { airGrid, mockExternal } from "./fixtures.mjs";

type Carte = {
  loaded(): boolean;
  getLayer(id: string): { minzoom?: number } | undefined;
  getLayoutProperty(id: string, p: string): unknown;
  getPaintProperty(id: string, p: string): unknown;
  getPitch(): number;
  getZoom(): number;
  isMoving(): boolean;
  jumpTo(o: { center: [number, number]; zoom: number }): void;
  project(ll: [number, number]): { x: number; y: number };
  getCanvas(): HTMLCanvasElement;
  getSource(id: string): unknown;
  getLayersOrder(): string[];
  queryRenderedFeatures(o: { layers: string[] }): unknown[];
};
declare global {
  interface Window {
    __carte?: Carte;
  }
}

/** Ouvre une page du site avec les services externes simulés ; relève les erreurs JavaScript. */
/**
 * `air` : sert un champ d'air lisible. Par défaut la réponse simulée est en gzip, que le navigateur ne
 * décompresse pas quand elle est interceptée : la carte se dessine alors sans champ d'air ni vent.
 */
export async function open(page: Page, path: string, { air = false } = {}) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await mockExternal(page);
  if (air) await page.route(/\/api\/air$/, (r) => r.fulfill({ json: airGrid() }));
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
