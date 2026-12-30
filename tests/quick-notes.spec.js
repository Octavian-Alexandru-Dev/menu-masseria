import { test, expect } from "./helpers/test.js";
import { TEST_ADMIN, TEST_WAITER } from "./test-env";
import { staffLogin } from "./helpers/staffLogin";
import { deleteTestOrderByTableNumber } from "./firestore-cleanup";
import { PHONE } from "./helpers/phone";
import { addMenuCategoriesRemotely, removeMenuCategoriesByNamePrefix } from "./helpers/menuDoc";
import { openPhoneTable } from "./helpers/phoneTable";
import { parseQuickNotes, quickNotesFor, toggleQuickNote } from "../src/quickNotes.js";

// Note rapide nella modifica riga (src/quickNotes.js), dal telefono. Alla
// cassa: tests/till-sala.spec.js.
test.use(PHONE);

const opened = [];
const categories = [];
const freshNumber = () => {
  const n = 11600 + Math.floor(Math.random() * 300);
  opened.push(n);
  return n;
};
test.afterEach(async () => {
  await Promise.all(categories.splice(0).map((name) => removeMenuCategoriesByNamePrefix(name)));
  await Promise.all(opened.splice(0).map((n) => deleteTestOrderByTableNumber(n)));
});

test("note rapide dal menù: prima quelle del piatto, poi quelle della categoria, senza doppioni; con «/» sono alternative", () => {
  const menu = { categories: [
    { id: "s", name: "Secondi", quickNotes: "Senza glutine, Da dividere", items: [
      { id: "tagliata", name: "Tagliata", quickNotes: "Al sangue / Media cottura / Ben cotta, senza glutine" }, { id: "stinco", name: "Stinco" },
    ] },
    { id: "v", name: "Vini", items: [{ id: "greco", name: "Greco" }] },
  ] };
  const labels = (menuItemId) => quickNotesFor({ menuItemId }, menu).map((n) => n.label);
  expect(labels("tagliata")).toEqual(["Al sangue", "Media cottura", "Ben cotta", "senza glutine", "Da dividere"]);
  expect(labels("stinco")).toEqual(["Senza glutine", "Da dividere"]);
  expect(labels("greco")).toEqual([]);
  expect(quickNotesFor({ menuItemId: null, name: "Fuori menù" }, menu)).toEqual([]);
  expect(parseQuickNotes(" , / ,")).toEqual([]);
});

test("un tocco aggiunge, un altro toglie; di un gruppo ne vale una sola e il testo scritto a mano resta", () => {
  const [rare, wellDone, gluten] = parseQuickNotes("Al sangue / Ben cotta, Senza glutine");
  expect(toggleQuickNote("", rare)).toBe("al sangue");
  expect(toggleQuickNote("al sangue, senza aglio", wellDone)).toBe("senza aglio, ben cotta");
  expect(toggleQuickNote("senza aglio, Senza Glutine", gluten)).toBe("senza aglio");
  expect(toggleQuickNote("tavolo in fondo", gluten)).toBe("tavolo in fondo, senza glutine");
});

test("il ristoratore scrive le note rapide in Gestione menù, sul piatto e sulla categoria, e il cameriere le trova nella comanda", async ({ page }) => {
  const stamp = Date.now();
  const cat = { id: `cat-note-${stamp}`, name: `Note test ${stamp}`, subtitle: "", visible: true, items: [{ id: `item-note-${stamp}`, name: `Costata note ${stamp}`, price: "20,00", visible: true, staffOnly: false }] };
  categories.push(cat.name);
  await addMenuCategoriesRemotely([cat]);
  await page.goto("/?area=staff");
  await staffLogin(page, TEST_ADMIN);
  const nav = page.getByRole("navigation", { name: "Sezioni" });
  await nav.getByRole("button", { name: "Menù", exact: true }).click();
  await page.getByRole("tab", { name: cat.name }).click();

  await page.getByRole("button", { name: `Modifica ${cat.items[0].name}` }).click();
  const dish = page.getByRole("dialog", { name: "Modifica piatto" });
  await dish.getByRole("textbox", { name: "Note rapide del piatto" }).fill("Al sangue / Ben cotta");
  await expect(dish.getByRole("group", { name: "Anteprima note rapide" })).toContainText("Ben cotta");
  await dish.getByRole("button", { name: /^salva$/i }).click();
  await expect(dish.getByText("Salvato.")).toBeVisible({ timeout: 10_000 });
  await dish.getByRole("button", { name: "Piatti" }).click();

  await page.getByRole("button", { name: "Categoria", exact: true }).click();
  const panel = page.getByRole("dialog", { name: "Categoria" });
  await panel.getByRole("textbox", { name: "Note rapide della categoria" }).fill("Da dividere");
  await panel.getByRole("button", { name: /^salva$/i }).click();
  await expect(panel.getByText("Salvato.")).toBeVisible({ timeout: 10_000 });
  await panel.getByRole("button", { name: "Piatti" }).click();

  const n = freshNumber();
  await nav.getByRole("button", { name: "Tavoli", exact: true }).click();
  await openPhoneTable(page, n);
  await page.getByRole("button", { name: `Aggiungi ${cat.items[0].name}, € 20,00` }).click();
  await page.getByRole("button", { name: "Apri la comanda del tavolo" }).click();
  await page.getByRole("button", { name: `Modifica ${cat.items[0].name}` }).click();
  await expect(page.getByRole("group", { name: "Note rapide", exact: true }).getByRole("button")).toHaveText(["Al sangue", "Ben cotta", "Da dividere"]);
});

test("dal telefono: le note rapide si toccano, si tolgono e partono con la comanda; su una riga inviata avvisano che non si ristampa", async ({ page }) => {
  const n = freshNumber();
  await page.goto("/cameriere");
  await staffLogin(page, TEST_WAITER);
  await openPhoneTable(page, n);

  await page.getByRole("button", { name: /^aggiungi vino della casa/i }).click();
  await page.getByRole("button", { name: /^aggiungi caprese/i }).click();
  await page.getByRole("button", { name: "Apri la comanda del tavolo" }).click();
  const editor = page.getByRole("dialog", { name: "Modifica riga" });
  const quick = editor.getByRole("group", { name: "Note rapide" });
  const draft = page.getByRole("group", { name: "Da inviare" });

  // Rosso o bianco: scegliere l'uno toglie l'altro.
  await page.getByRole("button", { name: "Modifica Vino della casa" }).click();
  await quick.getByRole("button", { name: "Rosso" }).click();
  await quick.getByRole("button", { name: "Bianco" }).click();
  await expect(quick.getByRole("button", { name: "Rosso" })).toHaveAttribute("aria-pressed", "false");
  await expect(quick.getByRole("button", { name: "Bianco" })).toHaveAttribute("aria-pressed", "true");
  await editor.getByRole("button", { name: /^salva$/i }).click();
  await expect(draft).toContainText("bianco");

  await page.getByRole("button", { name: "Modifica Caprese" }).click();
  await editor.getByRole("textbox", { name: "Nota di Caprese" }).fill("senza basilico");
  const gluten = quick.getByRole("button", { name: "Senza glutine" });
  expect((await gluten.boundingBox()).height).toBeGreaterThanOrEqual(48);
  await gluten.click();
  await quick.getByRole("button", { name: "Da dividere" }).click();
  await quick.getByRole("button", { name: "Da dividere" }).click();
  await expect(editor.getByRole("textbox", { name: "Nota di Caprese" })).toHaveValue("senza basilico, senza glutine");
  expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth - globalThis.innerWidth)).toBeLessThanOrEqual(0);
  await expect(editor.getByText(/avvisa la cucina a voce/i)).toHaveCount(0); // non ancora inviata
  await editor.getByRole("button", { name: /^salva$/i }).click();
  await page.getByRole("button", { name: "Invia comanda (2)" }).click();

  const sent = page.getByRole("group", { name: "Già inviato" });
  await expect(sent).toContainText("senza basilico, senza glutine", { timeout: 15_000 });
  await sent.getByRole("button", { name: /^Modifica Caprese/ }).click();
  await quick.getByRole("button", { name: "Senza lattosio" }).click();
  await expect(editor.getByText(/avvisa la cucina a voce/i)).toBeVisible();
});
