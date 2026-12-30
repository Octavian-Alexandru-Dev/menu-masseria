import { test, expect } from "./helpers/test.js";
import { TEST_WAITER } from "./test-env";
import { staffLogin } from "./helpers/staffLogin";
import { openPhoneTable } from "./helpers/phoneTable";
import { deleteTestOrderByTableNumber } from "./firestore-cleanup";
import { PHONE } from "./helpers/phone";
import { repeatableDishes, isSameOrder } from "../src/repeatOrder.js";

// "Ripeti" (src/repeatOrder.js) dal telefono. Alla cassa: tests/till-sala.spec.js.
test.use(PHONE);

const opened = [];
test.afterEach(async () => {
  await Promise.all(opened.splice(0).map((n) => deleteTestOrderByTableNumber(n)));
});
async function openTable(page) {
  const n = 12000 + Math.floor(Math.random() * 500);
  opened.push(n);
  await page.goto("/cameriere");
  await staffLogin(page, TEST_WAITER);
  await openPhoneTable(page, n);
}

test("Ripeti: solo i piatti segnati «Ripetibile» e ancora ordinabili, dall'ultima, una volta per nota", () => {
  const menu = { categories: [
    { id: "p", name: "Primi", items: [{ id: "pasta", name: "Penne" }] },
    { id: "b", name: "Bibite e Birre", items: [{ id: "birra", name: "Birra media", repeatable: true }, { id: "acqua", name: "Acqua", repeatable: true }, { id: "finita", name: "Chinotto", repeatable: true, visible: false }] },
  ] };
  const sent = [
    { menuItemId: "acqua", notes: "frizzante" }, { menuItemId: "birra", notes: "" }, { menuItemId: "pasta", notes: "" },
    { menuItemId: "finita", notes: "" }, { menuItemId: "eliminata", notes: "" }, { menuItemId: null, name: "Vino portato" },
    { menuItemId: "acqua", notes: "Frizzante" }, { menuItemId: "acqua", notes: "naturale" },
  ];
  expect(repeatableDishes(sent, menu).map((d) => `${d.item.id} ${d.notes}`.trim())).toEqual(["acqua naturale", "acqua Frizzante", "birra"]);
  expect(repeatableDishes([], menu)).toEqual([]);
  // Un "Offerto" non passa al successivo.
  expect(isSameOrder({ menuItemId: "birra", notes: "", priceNote: "Offerto" }, "birra")).toBe(false);
});

test("una bevanda inviata si ripete con un tocco, con la sua nota e a prezzo pieno; un piatto dalla sua riga", async ({ page }) => {
  await openTable(page);
  const again = page.getByRole("region", { name: "Ripeti" });
  const ticketButton = page.getByRole("button", { name: "Apri la comanda del tavolo" });
  const editor = page.getByRole("dialog", { name: "Modifica riga" });
  const draft = page.getByRole("group", { name: "Da inviare" });
  await expect(again).toHaveCount(0); // niente di inviato, niente da ripetere

  await page.getByRole("button", { name: /^aggiungi vino della casa/i }).click();
  await page.getByRole("button", { name: /^aggiungi caprese/i }).click();
  await ticketButton.click();
  await page.getByRole("button", { name: "Modifica Vino della casa" }).click();
  await editor.getByRole("button", { name: "Rosso" }).click();
  await editor.getByRole("button", { name: "Offerto" }).click();
  await editor.getByRole("button", { name: /^salva$/i }).click();
  await page.getByRole("button", { name: "Invia comanda (2)" }).click();
  const sent = page.getByRole("group", { name: "Già inviato" });
  await expect(sent).toContainText("Offerto", { timeout: 15_000 });
  await page.getByRole("dialog", { name: "Comanda del tavolo" }).getByRole("button", { name: "Piatti" }).click();

  const wine = again.getByRole("button", { name: "Ripeti Vino della casa, rosso" });
  await expect(again.getByRole("button")).toHaveCount(1); // la Caprese non è segnata «Ripetibile»
  const box = await wine.boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(48);
  await wine.click();
  await wine.click();
  await expect(wine).toContainText("+2");
  const minus = again.getByRole("button", { name: "Togli uno da Ripeti: Vino della casa, rosso" });
  expect((await minus.boundingBox()).width).toBeGreaterThanOrEqual(48);
  await minus.click();
  await expect(ticketButton).toContainText("1 da inviare · € 12,00"); // prezzo pieno, non offerto
  expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth - globalThis.innerWidth)).toBeLessThanOrEqual(0);

  // La Caprese si ripete dalla sua riga già inviata.
  await ticketButton.click();
  await sent.getByRole("button", { name: /^Modifica Caprese/ }).click();
  await editor.getByRole("button", { name: "Ripeti Caprese" }).click();
  await expect(draft).toContainText("Caprese");
  await expect(draft).toContainText("rosso");
  await page.getByRole("button", { name: "Invia comanda (2)" }).click();
  await expect(sent.getByRole("button", { name: /^Modifica Vino della casa/ })).toHaveCount(2, { timeout: 15_000 });
});

test("dopo un piatto «Offerto» non ancora inviato, il successivo si paga", async ({ page }) => {
  await openTable(page);
  const add = page.getByRole("button", { name: /^aggiungi caprese/i });
  await add.click();
  await page.getByRole("button", { name: "Apri la comanda del tavolo" }).click();
  await page.getByRole("button", { name: "Modifica Caprese" }).click();
  await page.getByRole("button", { name: "Offerto" }).click();
  await page.getByRole("button", { name: /^salva$/i }).click();
  await page.getByRole("dialog", { name: "Comanda del tavolo" }).getByRole("button", { name: "Piatti" }).click();
  await add.click();
  await expect(page.getByRole("button", { name: "Apri la comanda del tavolo" })).toContainText("2 da inviare · € 7,00");
});
