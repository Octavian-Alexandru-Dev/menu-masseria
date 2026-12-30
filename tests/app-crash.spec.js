import { test, expect } from "./helpers/test.js";
import { TEST_WAITER } from "./test-env";
import { staffLogin } from "./helpers/staffLogin";
import { PHONE } from "./helpers/phone";

// Le schermate si scaricano quando servono (lazyScreen.js): se la rete salta
// proprio in quel momento, l'app non deve restare una pagina bianca.
test.use(PHONE);

test("una schermata che non si scarica per un attimo di rete: l'app riparte da sola", async ({ page }) => {
  let failures = 0;
  await page.route(/assets\/PhoneApp-.*\.js/, (route) => (failures++ === 0 ? route.abort("connectionfailed") : route.continue()));
  await page.goto("/cameriere");
  await staffLogin(page, TEST_WAITER);
  await expect(page.getByRole("button", { name: "Nuovo tavolo" })).toBeVisible({ timeout: 15_000 });
  expect(failures).toBeGreaterThan(1);
});

test("se la rete non torna si legge cosa fare, e «Ricarica» riporta all'app", async ({ page }) => {
  const chunk = /assets\/PhoneApp-.*\.js/;
  await page.route(chunk, (route) => route.abort("connectionfailed"));
  await page.goto("/cameriere");
  await staffLogin(page, TEST_WAITER);
  await expect(page.getByRole("alert")).toContainText("non si è caricata", { timeout: 20_000 });
  const reload = page.getByRole("button", { name: "Ricarica" });
  expect((await reload.boundingBox()).height).toBeGreaterThanOrEqual(48);
  await page.unroute(chunk);
  await reload.click();
  await expect(page.getByRole("button", { name: "Nuovo tavolo" })).toBeVisible({ timeout: 15_000 });
});
