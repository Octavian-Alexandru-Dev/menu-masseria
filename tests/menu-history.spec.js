// Storico del menù (core/menuHistory.js, menuHistoryData.js, settings/MenuHistory.jsx):
// regole pure, accessi, e dal vivo su telefono e cassa. Ogni file parte dai dati
// di base, quindi lo storico all'inizio è vuoto.
import { doc, getDoc, setDoc, deleteDoc } from "firebase/firestore";
import { test, expect } from "./helpers/test.js";
import { TEST_ADMIN } from "./test-env";
import { installDesktopBridgeMock } from "./helpers/desktopBridge";
import { adminDb, waiterDb } from "./helpers/emulatorApp";
import { getMenu, setMenuFieldsRemotely, updateMenuItemRemotely } from "./helpers/menuDoc";
import { categoryLabelFor, pickSettingInTill, pickSettingSheet } from "./helpers/openSetting";
import { PHONE, navTo, sheet } from "./helpers/phone";
import { staffLogin } from "./helpers/staffLogin";
import { MAX_VERSIONS, compareMenus, describeChanges, historyEntries, same, versionTime, versionToKeep } from "../src/core/menuHistory.js";

const MINUTE = 60_000;
const DENIED = { code: "permission-denied" }; // il testo cambia tra letture e scritture
const menuWith = (...items) => ({ restaurantName: "Prova", categories: [{ id: "c", name: "Primi", items }] });
const dish = (id, price = "10,00", more = {}) => ({ id, name: `Piatto ${id}`, price, ...more });
const historyDoc = async (id) => (await getDoc(doc(await adminDb(), "menuHistory", id))).data();
const setHistory = async (id, data) => setDoc(doc(await adminDb(), "menuHistory", id), data);

/** Una versione già conservata, come se fosse di un altro momento. */
async function seedVersion(menu, { minutesAgo, slot = "v00" }) {
  const at = Date.now() - minutesAgo * MINUTE;
  await setHistory(slot, { json: JSON.stringify(menu), at });
  await setHistory("index", { entries: [{ slot, at, reason: "edit", dishes: 1 }] });
}

test.describe("regole", () => {
  const keep = (index, now, more = {}) => versionToKeep({ index, current: menuWith(dish("a")), next: menuWith(dish("a", "12,00")), reason: "edit", now, ...more });

  test("le modifiche vicine fanno una versione sola; un ripristino si conserva sempre", () => {
    const first = keep(undefined, 100 * MINUTE);
    expect(first.entry).toEqual({ slot: "v00", at: 100 * MINUTE, reason: "edit", dishes: 1 });
    expect(keep(first, 109 * MINUTE)).toBeNull();
    expect(keep(first, 109 * MINUTE, { reason: "restore" }).entry.slot).toBe("v01");
    expect(keep(first, 110 * MINUTE).entries.map((e) => e.slot)).toEqual(["v01", "v00"]);
    // Una versione salvata da un dispositivo con l'ora avanti non ferma lo storico.
    expect(keep({ entries: [{ ...first.entry, at: 900 * MINUTE }] }, 200 * MINUTE)).not.toBeNull();
  });

  test("niente versione se il menù non c'era o non cambia", () => {
    expect(keep(undefined, 0, { current: null })).toBeNull();
    expect(keep(undefined, 0, { next: menuWith(dish("a")) })).toBeNull();
    expect(same({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1 })).toBe(true);
    expect(same({ a: undefined }, { b: 1 })).toBe(false);
  });

  test("restano le ultime 30: la nuova prende il posto della più vecchia", () => {
    let index;
    for (let i = 0; i < MAX_VERSIONS + 5; i += 1) index = { entries: keep(index, i * 20 * MINUTE).entries };
    const entries = historyEntries(index);
    expect(entries).toHaveLength(30);
    expect(new Set(entries.map((e) => e.slot)).size).toBe(30);
    expect(entries[0]).toMatchObject({ at: 34 * 20 * MINUTE, slot: "v04" });
    expect(entries.at(-1).at).toBe(5 * 20 * MINUTE);
    expect(historyEntries({ entries: [null, { slot: "altro", at: 1 }, { slot: "v01" }] })).toEqual([]);
  });

  test("le differenze si leggono in parole", () => {
    const version = menuWith(dish("a"), dish("b"), dish("c", "5,00", { description: "prima" }));
    const now = { ...menuWith(dish("a", "12,00"), dish("c", "5,00", { description: "dopo" }), dish("d")), tagline: "nuova" };
    expect(describeChanges(compareMenus(version, now))).toEqual([
      "Tornano: Piatto b", "Spariscono: Piatto d", "Prezzi: Piatto a da 12,00 a 10,00", "Testi e opzioni: Piatto c",
      "Cambiano anche categorie, traduzioni o impostazioni",
    ]);
    expect(describeChanges(compareMenus(version, version))).toEqual([]);
    const onlyDish = compareMenus(menuWith(dish("a")), menuWith(dish("a"), dish("d")));
    expect(onlyDish).toMatchObject({ gone: ["Piatto d"], other: false });
  });

  test("quando: oggi, ieri, poi il giorno", () => {
    const now = new Date(2027, 0, 2, 12, 0);
    expect(versionTime(new Date(2027, 0, 2, 9, 5).getTime(), now)).toBe("Oggi, 09:05");
    expect(versionTime(new Date(2027, 0, 1, 23, 59).getTime(), now)).toBe("Ieri, 23:59");
    expect(versionTime(new Date(2026, 11, 30, 18, 5).getTime(), now)).toBe("mercoledì 30 dicembre, 18:05");
  });
});

test("lo storico lo vede e lo scrive solo chi cambia il menù, in 30 posti, e nessuno lo cancella", async () => {
  const waiter = await waiterDb();
  const admin = await adminDb();
  const version = { json: "{}", at: 1 };
  await expect(getDoc(doc(waiter, "menuHistory", "index"))).rejects.toMatchObject(DENIED);
  await expect(setDoc(doc(waiter, "menuHistory", "v00"), version)).rejects.toMatchObject(DENIED);
  await setDoc(doc(admin, "menuHistory", "v29"), version);
  await expect(setDoc(doc(admin, "menuHistory", "v30"), version)).rejects.toMatchObject(DENIED);
  await expect(setDoc(doc(admin, "menuHistory", "v28"), { ...version, altro: 1 })).rejects.toMatchObject(DENIED);
  await expect(setDoc(doc(admin, "menuHistory", "index"), { entries: Array(31).fill(version) })).rejects.toMatchObject(DENIED);
  await expect(deleteDoc(doc(admin, "menuHistory", "v29"))).rejects.toMatchObject(DENIED);
});

test.describe("telefono (393px)", () => {
  test.use(PHONE);

  test("una modifica lascia la versione di prima; si guarda cosa cambia e ci si torna", async ({ page }) => {
    await setHistory("index", { entries: [] });
    const original = await getMenu();
    try {
      await page.goto("/?area=staff");
      await staffLogin(page, TEST_ADMIN);
      await navTo(page, "Menù");
      await page.getByRole("button", { name: "Impostazioni", exact: true }).click();
      const backTo = async (panel, category) => {
        await panel.getByRole("button", { name: "Impostazioni", exact: true }).click();
        await sheet(page, category).getByRole("button", { name: "Impostazioni", exact: true }).click();
      };

      // Ancora niente, poi una modifica vera dall'app.
      const panel = await pickSettingSheet(page, "Backup");
      const versions = panel.getByRole("region", { name: "Versioni precedenti" });
      await expect(versions.getByText("Ancora nessuna")).toBeVisible();
      await backTo(panel, categoryLabelFor("Backup"));
      const coperto = await pickSettingSheet(page, "Coperto e ricerca");
      await coperto.getByRole("button", { name: "Cambia coperto adulti" }).click();
      for (const d of ["3", "5", "0"]) await coperto.getByRole("button", { name: `Cifra ${d}` }).click();
      await coperto.getByRole("button", { name: "Usa € 3,50" }).click();
      await coperto.getByRole("button", { name: "Salva" }).click();
      await expect(coperto.getByText("Salvato.")).toBeVisible({ timeout: 10_000 });
      expect((await getMenu()).coperto.adults).toBe("3,50");
      // Nel frattempo un prezzo cambia da un altro dispositivo.
      await updateMenuItemRemotely("item-bruschetta", { price: "99,00" });

      await backTo(coperto, categoryLabelFor("Coperto e ricerca"));
      await pickSettingSheet(page, "Backup");
      const row = versions.getByRole("button", { name: /^Oggi, .*Prima delle modifiche/ });
      await expect(row).toHaveCount(1);
      expect((await row.boundingBox()).height).toBeGreaterThanOrEqual(48);
      await row.click();
      await expect(versions.getByText(/^Prezzi: .* da 99,00 a /)).toBeVisible({ timeout: 10_000 });
      await expect(versions.getByText("Cambiano anche categorie, traduzioni o impostazioni")).toBeVisible();
      expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth)).toBe(true);

      // Annulla non tocca niente; la conferma riporta il menù com'era.
      await versions.getByRole("button", { name: "Torna a questa versione" }).click();
      const confirm = page.getByRole("alertdialog", { name: "Tornare a questa versione?" });
      await confirm.getByRole("button", { name: "Annulla" }).click();
      expect((await getMenu()).coperto.adults).toBe("3,50");
      await versions.getByRole("button", { name: "Torna a questa versione" }).click();
      await confirm.getByRole("button", { name: "Ripristina" }).click();
      await expect(versions.getByText("Menù ripristinato.")).toBeVisible({ timeout: 10_000 });
      expect(await getMenu()).toEqual(original);

      // Anche il menù appena sostituito resta nello storico.
      await expect(versions.getByRole("button", { name: /Prima di un ripristino/ })).toHaveCount(1);
      const [last] = (await historyDoc("index")).entries;
      expect(JSON.parse((await historyDoc(last.slot)).json).coperto.adults).toBe("3,50");
    } finally {
      await setMenuFieldsRemotely(original);
    }
  });

  test("una versione sostituita nel frattempo si dice, non si ripristina", async ({ page }) => {
    await seedVersion(menuWith(dish("a")), { minutesAgo: 30 });
    await setHistory("v00", { json: "{}", at: 1 });
    await page.goto("/?area=staff");
    await staffLogin(page, TEST_ADMIN);
    await navTo(page, "Menù");
    await page.getByRole("button", { name: "Impostazioni", exact: true }).click();
    const versions = (await pickSettingSheet(page, "Backup")).getByRole("region", { name: "Versioni precedenti" });
    await versions.getByRole("button", { name: /Prima delle modifiche/ }).click();
    await expect(versions.getByRole("alert")).toHaveText(/Questa versione non c'è più/);
    await expect(versions.getByRole("button", { name: "Torna a questa versione" })).toHaveCount(0);
  });
});

test("alla cassa le versioni stanno in Backup, nella barra laterale", async ({ page }) => {
  await seedVersion(menuWith(dish("a", "7,00")), { minutesAgo: 30 });
  await installDesktopBridgeMock(page);
  await page.goto("/cameriere");
  await staffLogin(page, TEST_ADMIN);
  await page.getByRole("button", { name: /^menù$/i }).click();
  await page.getByRole("button", { name: "Impostazioni", exact: true }).click();
  await pickSettingInTill(page, "Backup");
  const versions = page.getByRole("region", { name: "Versioni precedenti" });
  await versions.getByRole("button", { name: /Prima delle modifiche/ }).click();
  await expect(versions.getByText("Tornano: Piatto a")).toBeVisible({ timeout: 10_000 });
  await expect(versions.getByRole("button", { name: "Torna a questa versione" })).toBeVisible();
});
