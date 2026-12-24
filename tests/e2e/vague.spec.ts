import { expect, test, type Page } from "@playwright/test";
import { open } from "./helpers";

// Apparition des cartes en vague : à l'ouverture, puis à chaque changement de carte ; jamais si le système demande le calme.
type Vague = { etat: string; jouees: number; photos: unknown[] };
const vague = (page: Page) =>
  page.evaluate(() => {
    const v = (window.__carte?.getLayer("vague") as { implementation?: { vague: Vague } } | undefined)?.implementation?.vague;
    return v ? { etat: v.etat, jouees: v.jouees, photos: v.photos.filter(Boolean).length } : null;
  });
const jouees = async (page: Page) => (await vague(page))?.jouees ?? 0;

test("la vague passe à l'ouverture puis à chaque changement de carte, et ne laisse rien derrière elle", async ({ page }) => {
  const errors = await open(page, "/?vue=territoire&p=pesticides");
  await expect.poll(() => jouees(page), { timeout: 30_000 }).toBe(1);
  await page.getByRole("button", { name: "Radon", exact: true }).click();
  await expect.poll(() => jouees(page), { timeout: 30_000 }).toBe(2);
  await expect.poll(async () => (await vague(page))?.etat).toBe("repos");
  expect((await vague(page))?.photos).toBe(0);
  expect(errors).toEqual([]);
});

test("un changement au milieu d'une vague en relance une, sans blocage", async ({ page }) => {
  const errors = await open(page, "/?vue=territoire&p=pesticides");
  await expect.poll(async () => (await vague(page))?.etat, { timeout: 30_000, intervals: [30] }).toBe("vague");
  await page.getByRole("button", { name: "Radon", exact: true }).click();
  await page.getByRole("button", { name: "Baignade", exact: true }).click();
  await expect.poll(async () => (await vague(page))?.etat, { timeout: 30_000 }).toBe("repos");
  await expect.poll(() => page.evaluate(() => window.__carte!.getLayoutProperty("rendu-baignade", "visibility"))).toBe("visible");
  expect(errors).toEqual([]);
});

test("mouvement réduit : la carte change sans vague", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, "/?vue=territoire&p=pesticides");
  await expect.poll(async () => (await vague(page))?.etat).toBe("repos");
  await page.getByRole("button", { name: "Radon", exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__carte!.getLayoutProperty("rendu-radon", "visibility"))).toBe("visible");
  expect(await vague(page)).toEqual({ etat: "repos", jouees: 0, photos: 0 });
});
