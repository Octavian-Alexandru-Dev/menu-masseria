import { test, expect } from "./helpers/test.js";
import { TEST_ADMIN } from "./test-env";
import { staffLogin } from "./helpers/staffLogin";
import { PHONE, navTo } from "./helpers/phone";
import { addMenuCategoriesRemotely, removeMenuCategoriesByNamePrefix, getMenu, setMenuFieldsRemotely } from "./helpers/menuDoc";
import { parseDiscounts, quickDiscounts, reservationSlots, slotTimes, DEFAULT_DISCOUNTS, DEFAULT_RESERVATION_SLOTS } from "../src/core/orderingOptions.js";

// Opzioni di ordini e prenotazioni salvate nel menù (src/core/orderingOptions.js).
test.use(PHONE);

const categories = [];
test.afterEach(async () => {
  await Promise.all(categories.splice(0).map((name) => removeMenuCategoriesByNamePrefix(name)));
});

test("sconti e orari: dal menù, con valori predefiniti finché non si impostano", () => {
  expect(quickDiscounts({})).toEqual([10, 20, 50]);
  expect(quickDiscounts({ quickDiscounts: [] })).toEqual([]);
  expect(parseDiscounts("15, 5%; 15")).toEqual([5, 15]);
  expect(parseDiscounts("")).toEqual([]);
  for (const wrong of ["0", "100", "dieci", "10,5.5"]) expect(parseDiscounts(wrong)).toBeNull();
  const slots = reservationSlots({});
  expect([slots.lunch[0], slots.lunch.at(-1), slots.lunch.length]).toEqual(["12:30", "14:30", 9]);
  expect([slots.dinner[0], slots.dinner.at(-1), slots.dinner.length]).toEqual(["20:00", "22:30", 11]);
  expect(slotTimes({ from: "23:30", to: "00:30" }, 30)).toEqual(["23:30", "00:00", "00:30"]);
  expect(reservationSlots({ reservationSlots: { lunch: { from: "", to: "" }, stepMinutes: 30 } }).lunch).toEqual([]);
});

test("il ristoratore cambia sconti e orari dalle impostazioni e la prenotazione propone i suoi", async ({ page }) => {
  try {
    await page.goto("/?area=staff");
    await staffLogin(page, TEST_ADMIN);
    await navTo(page, "Menù");
    await page.getByRole("button", { name: /impostazioni/i }).first().click();
    await page.getByRole("button", { name: /^Ordini e prenotazioni/ }).click();
    const panel = page.getByRole("dialog", { name: "Ordini e prenotazioni" });
    const save = panel.getByRole("button", { name: /^salva$/i });

    await panel.getByRole("textbox", { name: "Sconti rapidi" }).fill("10, 200");
    await save.click();
    await expect(panel.getByText(/numeri interi da 1 a 99/)).toBeVisible();
    await panel.getByRole("textbox", { name: "Sconti rapidi" }).fill("10, 20, 30, 50");
    await panel.getByLabel("Cena: ultimo orario").fill("23:15");
    await expect(panel.getByRole("group", { name: "Cena" })).toContainText("23:15");
    await save.click();
    await expect(panel.getByText("Salvato.")).toBeVisible({ timeout: 10_000 });
    const menu = await getMenu();
    expect(menu.quickDiscounts).toEqual([10, 20, 30, 50]);
    expect(menu.reservationSlots).toEqual({ ...DEFAULT_RESERVATION_SLOTS, dinner: { from: "20:00", to: "23:15" } });

    await page.goto("/prenotazioni");
    await page.getByRole("button", { name: "Nuova prenotazione" }).click();
    await expect(page.getByRole("button", { name: "23:15", exact: true })).toBeVisible({ timeout: 10_000 });
  } finally {
    // I valori di partenza restano contenuti in quelli del test: gli altri test in parallelo non se ne accorgono.
    await setMenuFieldsRemotely({ quickDiscounts: DEFAULT_DISCOUNTS, reservationSlots: DEFAULT_RESERVATION_SLOTS });
  }
});

test("«Ripetibile» si accende per tutta la categoria con un tocco e si cambia sul singolo piatto", async ({ page }) => {
  const stamp = Date.now();
  const cat = { id: `cat-rip-${stamp}`, name: `Ripeti test ${stamp}`, subtitle: "", visible: true, items: ["a", "b"].map((k) => ({ id: `rip-${k}-${stamp}`, name: `Bibita ${k} ${stamp}`, price: "2,00", visible: true, staffOnly: false })) };
  categories.push(cat.name);
  await addMenuCategoriesRemotely([cat]);
  const saved = async () => (await getMenu()).categories.find((c) => c.id === cat.id).items.map((i) => i.repeatable === true);
  await page.goto("/?area=staff");
  await staffLogin(page, TEST_ADMIN);
  await navTo(page, "Menù");
  await page.getByRole("tab", { name: cat.name }).click();
  await page.getByRole("button", { name: "Categoria", exact: true }).click();
  await page.getByRole("button", { name: "Tutti ripetibili" }).click();
  await expect.poll(saved, { timeout: 10_000 }).toEqual([true, true]);
  await page.getByRole("dialog", { name: "Categoria" }).getByRole("button", { name: "Piatti" }).click();

  await page.getByRole("button", { name: `Modifica ${cat.items[1].name}` }).click();
  const dish = page.getByRole("dialog", { name: "Modifica piatto" });
  await expect(dish.getByRole("switch", { name: "Ripetibile" })).toHaveAttribute("aria-checked", "true");
  await dish.getByRole("switch", { name: "Ripetibile" }).click();
  await dish.getByRole("button", { name: /^salva$/i }).click();
  await expect.poll(saved, { timeout: 10_000 }).toEqual([true, false]);
});

test("il tipo si sceglie per la categoria e, dove serve, per il singolo piatto", async ({ page }) => {
  const stamp = Date.now();
  const cat = { id: `cat-tipo-${stamp}`, name: `Tipo test ${stamp}`, subtitle: "", visible: true, items: ["a", "b"].map((k) => ({ id: `tipo-${k}-${stamp}`, name: `Voce ${k} ${stamp}`, price: "2,00", visible: true, staffOnly: false })) };
  categories.push(cat.name);
  await addMenuCategoriesRemotely([cat]);
  const saved = async () => {
    const c = (await getMenu()).categories.find((x) => x.id === cat.id);
    return [c.kind || "", ...c.items.map((i) => i.kind || "")];
  };
  await page.goto("/?area=staff");
  await staffLogin(page, TEST_ADMIN);
  await navTo(page, "Menù");
  await page.getByRole("tab", { name: cat.name }).click();
  await page.getByRole("button", { name: "Categoria", exact: true }).click();
  const panel = page.getByRole("dialog", { name: "Categoria" });
  await expect(panel.getByText(/si intuisce dal nome \(Secondo\)/)).toBeVisible();
  await panel.getByRole("group", { name: "Tipo della categoria" }).getByRole("button", { name: "Bibita" }).click();
  await panel.getByRole("button", { name: /^salva$/i }).click();
  await expect.poll(saved, { timeout: 10_000 }).toEqual(["bibita", "", ""]);
  await panel.getByRole("button", { name: "Piatti" }).click();

  await page.getByRole("button", { name: `Modifica ${cat.items[0].name}` }).click();
  const dish = page.getByRole("dialog", { name: "Modifica piatto" });
  const kinds = dish.getByRole("group", { name: "Tipo del piatto" });
  await expect(kinds.getByRole("button", { name: "Come la categoria (Bibita)" })).toHaveAttribute("aria-pressed", "true");
  await kinds.getByRole("button", { name: "Acqua" }).click();
  await dish.getByRole("button", { name: /^salva$/i }).click();
  await expect.poll(saved, { timeout: 10_000 }).toEqual(["bibita", "acqua", ""]);
});
