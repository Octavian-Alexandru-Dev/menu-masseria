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

test("una schermata che si rompe riparte da sola", async ({ page }) => {
  await page.goto("/cameriere");
  await staffLogin(page, TEST_WAITER);
  const newTable = page.getByRole("button", { name: "Nuovo tavolo" });
  await expect(newTable).toBeVisible({ timeout: 15_000 });
  // Al prossimo tocco il disegno della pagina fallisce, come per un errore nel codice.
  await page.evaluate(() => {
    globalThis.primaDellaRottura = true;
    const real = Array.prototype.map;
    globalThis.addEventListener("click", () => { Array.prototype.map = function () { throw new Error("Rottura di prova"); }; setTimeout(() => { Array.prototype.map = real; }, 50); }, { capture: true, once: true });
  });
  await page.getByRole("banner").getByRole("button", { name: "Profilo" }).click();
  await expect.poll(() => page.evaluate(() => globalThis.primaDellaRottura).catch(() => true), { timeout: 15_000 }).toBeUndefined();
  await expect(newTable).toBeVisible({ timeout: 15_000 });
});
