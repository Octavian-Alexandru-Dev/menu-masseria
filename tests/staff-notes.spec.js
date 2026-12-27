import { test, expect } from "@playwright/test";
import { TEST_WAITER, TEST_ADMIN } from "./test-env";
import { staffLogin } from "./helpers/staffLogin";
import { PHONE, sheet } from "./helpers/phone";
import { deleteTestOrderByTableNumber } from "./firestore-cleanup";
import { addStaffNoteRemotely, deleteStaffNotesByPrefix, findStaffNotes } from "./helpers/staffNotes";
import { activeStaffNotes, expiredStaffNotes, normalizeStaffNote, serviceDay, STAFF_NOTE_MAX } from "../src/core/staffNotes.js";

// Note per la sala (StaffNotes.jsx): messaggi liberi ai colleghi, in cima ai
// Tavoli e dentro ogni comanda. Una nota la vedono TUTTI i dispositivi,
// quindi anche le pagine degli altri test: per questo la spec ha una fase
// propria (tests/stages.js). La cassa è in till-sala.spec.js.
test.describe.configure({ mode: "serial" });

const PREFIX = "Prova nota ";
const opened = [];
test.afterEach(async () => {
  await deleteStaffNotesByPrefix(PREFIX);
  await Promise.all(opened.splice(0).map((n) => deleteTestOrderByTableNumber(n)));
});

test("regole delle note (logica): testo obbligatorio e con un limite, «solo per oggi» fino alle 5 del mattino, la più recente in cima", () => {
  expect(normalizeStaffNote("  ").error).toBeTruthy();
  expect(normalizeStaffNote("x".repeat(STAFF_NOTE_MAX + 1)).error).toMatch(/troppo lunga/);
  expect(normalizeStaffNote(" Finito il tonno ")).toEqual({ value: "Finito il tonno", error: null });
  // Una cena che finisce dopo mezzanotte è ancora lo stesso giorno di servizio (ora di Roma).
  expect(serviceDay(Date.parse("2026-12-31T21:00:00+01:00"))).toBe("2026-12-31");
  expect(serviceDay(Date.parse("2027-01-01T01:30:00+01:00"))).toBe("2026-12-31");
  expect(serviceDay(Date.parse("2027-01-01T05:30:00+01:00"))).toBe("2027-01-01");
  const at = (ms) => ({ toMillis: () => ms });
  const notes = [
    { id: "vecchia", showUntil: null, updatedAt: at(1) },
    { id: "ieri", showUntil: "2026-12-30", updatedAt: at(3) },
    { id: "oggi", showUntil: "2026-12-31", updatedAt: at(2) },
    { id: "inviata-ora", showUntil: null, updatedAt: null },
  ];
  expect(activeStaffNotes(notes, "2026-12-31").map((n) => n.id)).toEqual(["inviata-ora", "oggi", "vecchia"]);
  const now = Date.parse("2027-01-05T12:00:00+01:00");
  expect(expiredStaffNotes(notes, now)).toEqual([]);
  expect(expiredStaffNotes(notes, now + 7 * 24 * 3600_000).map((n) => n.id)).toEqual(["ieri", "oggi"]);
});

test.describe("dal telefono", () => {
  test.use(PHONE);
  const board = (page) => page.getByRole("region", { name: "Note per la sala" });

  async function openTables(page, account = TEST_WAITER) {
    await page.goto("/?area=staff");
    await staffLogin(page, account);
    await expect(page.getByRole("button", { name: /nuovo tavolo/i })).toBeVisible({ timeout: 10_000 });
  }

  test("un cameriere scrive il piatto del giorno: in cima ai Tavoli, visto da un collega e dentro la comanda; poi lo corregge e lo elimina", async ({ page, browser }) => {
    test.setTimeout(60_000);
    const text = `${PREFIX}piatto del giorno: paccheri allo scoglio, 18 €`;
    await openTables(page);
    const add = board(page).getByRole("button", { name: "Lascia una nota ai colleghi" });
    expect((await add.boundingBox()).height).toBeGreaterThanOrEqual(48);
    await add.click();

    const form = sheet(page, "Nuova nota");
    const save = form.getByRole("button", { name: "Salva" });
    await expect(save).toBeDisabled(); // niente note vuote
    await form.getByRole("textbox", { name: "Testo della nota" }).fill(text);
    await expect(form.getByRole("button", { name: "Solo per oggi" })).toHaveAttribute("aria-pressed", "true");
    const saveBox = await save.boundingBox();
    expect(saveBox.height).toBeGreaterThanOrEqual(48);
    expect(saveBox.y).toBeGreaterThan(851 * 0.75);
    await save.click();
    await expect(form).toHaveCount(0);
    const note = board(page).getByRole("button", { name: `Modifica nota: ${text}` });
    await expect(note).toContainText("solo per oggi");
    expect((await findStaffNotes(text))[0].showUntil).toBe(serviceDay());
    // Prima di tutto il resto della schermata.
    expect((await note.boundingBox()).y).toBeLessThan((await page.getByTestId("phone-tables-grid").boundingBox()).y);
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth - globalThis.innerWidth)).toBeLessThanOrEqual(0);

    // Un collega, su un altro telefono, la vede e la corregge.
    const context = await browser.newContext({ ...PHONE, reducedMotion: "reduce" });
    const other = await context.newPage();
    await openTables(other, TEST_ADMIN);
    await board(other).getByRole("button", { name: `Modifica nota: ${text}` }).click();
    const edit = sheet(other, "Modifica nota");
    await edit.getByRole("textbox", { name: "Testo della nota" }).fill(`${text} (ultime 4)`);
    await edit.getByRole("button", { name: "Finché non la tolgo" }).click();
    await edit.getByRole("button", { name: "Salva" }).click();
    await expect(edit).toHaveCount(0);

    // Il primo la ritrova aggiornata da sola, anche mentre prende l'ordinazione.
    await expect(board(page)).toContainText("(ultime 4)");
    await expect(board(page)).toContainText("finché non viene tolta");
    const n = 11600 + Math.floor(Math.random() * 300);
    opened.push(n);
    await page.getByRole("button", { name: /nuovo tavolo/i }).click();
    await page.getByRole("spinbutton", { name: "Numero tavolo" }).fill(String(n));
    await page.getByRole("button", { name: `Apri tavolo ${n}` }).click();
    const strip = page.getByRole("button", { name: /^Note per la sala: / });
    await expect(strip).toBeInViewport();
    await expect(strip).toHaveAttribute("aria-expanded", "false");
    expect((await strip.boundingBox()).height).toBeGreaterThanOrEqual(48);
    await strip.click();
    await expect(strip).toHaveAttribute("aria-expanded", "true");
    await expect(strip).toContainText("paccheri allo scoglio, 18 € (ultime 4)");

    // Eliminata (con conferma): sparisce ovunque.
    await board(other).getByRole("button", { name: /^Modifica nota/ }).click();
    await sheet(other, "Modifica nota").getByRole("button", { name: "Elimina nota" }).click();
    const confirm = other.getByRole("alertdialog", { name: "Eliminare la nota?" });
    await confirm.getByRole("button", { name: "Annulla" }).click();
    await expect(sheet(other, "Modifica nota")).toBeVisible();
    await sheet(other, "Modifica nota").getByRole("button", { name: "Elimina nota" }).click();
    await confirm.getByRole("button", { name: "Elimina" }).click();
    await expect(board(other).getByRole("button", { name: "Lascia una nota ai colleghi" })).toBeVisible();
    await expect(strip).toHaveCount(0);
    await context.close();
  });

  test("una nota di ieri «solo per oggi» non si vede più; tornando indietro senza salvare non resta nulla", async ({ page }) => {
    await addStaffNoteRemotely(`${PREFIX}scaduta`, { showUntil: serviceDay(Date.now() - 24 * 3600_000) });
    await addStaffNoteRemotely(`${PREFIX}valida`);
    await openTables(page);
    await expect(board(page)).toContainText(`${PREFIX}valida`);
    await expect(board(page)).not.toContainText("scaduta");

    await board(page).getByRole("button", { name: "Aggiungi nota" }).click();
    await sheet(page, "Nuova nota").getByRole("textbox", { name: "Testo della nota" }).fill(`${PREFIX}abbandonata`);
    await sheet(page, "Nuova nota").getByRole("button", { name: "Tavoli" }).click();
    await expect(board(page)).toContainText("Note per la sala · 1");
    expect(await findStaffNotes(`${PREFIX}abbandonata`)).toEqual([]);
  });
});
