import { expect, test } from "@playwright/test";
import { expectDrawn, open } from "./helpers";

test("téléphone : la carte d'abord, puis les détails", async ({ page }) => {
  const errors = await open(page, "/?vue=eau&echelle=points");
  await expectDrawn(page, ["eau-dots"]);
  await expect(page.getByRole("tab", { name: "Robinet", exact: true })).toHaveAttribute("aria-selected", "true");
  expect(errors).toEqual([]);
});
