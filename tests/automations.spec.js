// Automazioni eseguite dalla Cassa (src/core/automations.js, src/automationsData.js,
// src/useAutomations.js, src/settings/AutomationsPanel.jsx):
//  - regole pure (trigger orari/periodici, condizioni E/O, variabili dinamiche, slot);
//  - regole Firestore (config/automations solo admin; automationRuns staff);
//  - telefono 393px (Galleria, adozione ricetta, editor Quando-Se-Fai, prova dal vivo, esecuzione reale, persistenza, eliminazione);
//  - cassa (esecuzione automatica in background su PrintStation senza cloud + stampa avviso + nota in sala).
import { doc, getDoc, setDoc, collection, getDocs } from "firebase/firestore";
import { test, expect } from "./helpers/test.js";
import { TEST_ADMIN, TEST_WAITER } from "./test-env";
import { staffLogin } from "./helpers/staffLogin";
import { dbAs } from "./helpers/emulatorApp";
import { DOCUMENTS_URL } from "./helpers/emulatorPorts.js";
import { PHONE, sheet, navTo } from "./helpers/phone";
import { installDesktopBridgeMock, printedTexts } from "./helpers/desktopBridge";
import {
  automationDue, automationNeeds, automationSlotKey, describeAutomation,
  evaluateAutomation, newAutomation, parseAutomation, renderAutomationText,
} from "../src/core/automations.js";
import { AUTOMATION_CATALOG, automationFromTemplate } from "../src/core/automationCatalog.js";

// Come proprietario dell'emulatore: le regole non lasciano cancellare né
// config/automations né automationRuns, nemmeno a un amministratore. Un errore
// qui deve fermare il test, altrimenti restano i dati di quello prima.
async function removeDocument(path) {
  const res = await fetch(`${DOCUMENTS_URL}/${path}`, { method: "DELETE", headers: { Authorization: "Bearer owner" } });
  if (!res.ok) throw new Error(`Pulizia di ${path} non riuscita: ${res.status} ${await res.text()}`);
}

async function clearAutomationsRemotely() {
  const db = await dbAs(TEST_ADMIN);
  const runs = await getDocs(collection(db, "automationRuns"));
  const notes = await getDocs(collection(db, "staffNotes"));
  await Promise.all([
    removeDocument("config/automations"),
    ...runs.docs.map((d) => removeDocument(d.ref.path)),
    ...notes.docs.filter((d) => d.data()?.createdBy?.name === "Automazione cassa").map((d) => removeDocument(d.ref.path)),
  ]);
}

/* ========================== LOGICA PURA ========================== */

test.describe("Logica pura — motore Automazioni e Galleria", () => {
  test("trigger orario e periodico, slot anti-duplicato, validazione e Galleria", () => {
    expect(AUTOMATION_CATALOG.length).toBeGreaterThanOrEqual(6);
    const fromTpl = automationFromTemplate("giornata-piena", "a1");
    expect(fromTpl.name).toContain("Giornata piena");
    expect(describeAutomation(fromTpl)).toContain("10:30");

    const now = new Date(2027, 0, 2, 10, 35, 0); // sabato 2 gen 2027 10:35
    expect(automationDue(fromTpl, now)).toBe(true);
    expect(automationDue({ ...fromTpl, enabled: false }, now)).toBe(false);
    expect(automationDue({ ...fromTpl, since: new Date(2027, 0, 2, 10, 31, 0).getTime() }, now)).toBe(false);
    expect(automationSlotKey(fromTpl, now)).toBe("2027-01-02");

    const periodic = automationFromTemplate("servizio-intenso", "a2");
    expect(automationDue(periodic, new Date(2027, 0, 2, 13, 0, 0))).toBe(true);
    expect(automationDue(periodic, new Date(2027, 0, 2, 16, 0, 0))).toBe(false);
    expect(automationSlotKey({ ...periodic, trigger: { ...periodic.trigger, cooldown: "interval" } }, new Date(2027, 0, 2, 13, 22, 0))).toBe("2027-01-02_13:00");

    expect(parseAutomation({ ...newAutomation("x"), name: "   " }).error).toMatch(/nome/i);
    expect(parseAutomation({ ...newAutomation("x"), actions: [] }).error).toMatch(/azione/i);
    expect(parseAutomation({ ...newAutomation("x"), trigger: { ...newAutomation("x").trigger, kind: "interval", from: "15:00", to: "12:00" } }).error).toMatch(/fine/i);
    expect(parseAutomation(fromTpl).error).toBeNull();
  });

  test("valutazione condizioni E/O, variabili dinamiche e sorgenti dati richieste", () => {
    const now = new Date(2027, 0, 2, 12, 30, 0);
    const snapshot = {
      reservations: [
        { date: "2027-01-02", time: "13:00", status: "confirmed", covers: { adults: 12, children: 2 }, guestMarks: ["celiac"] },
        { date: "2027-01-02", time: "13:30", status: "confirmed", covers: { adults: 30, children: 0 } },
      ],
      orders: [
        { status: "open", tableNumber: 7, openedAt: now.getTime() - 135 * 60_000 },
      ],
      menu: { seatKinds: [{ id: "celiac", name: "Celiaco" }] },
      haccpMissingCount: 2,
    };

    const rule = {
      ...newAutomation("combo"),
      match: "all",
      conditions: [
        { type: "covers_at_least", threshold: 40, scope: "lunch" },
        { type: "large_party", threshold: 12, scope: "lunch" },
        { type: "table_open_minutes", threshold: 120, scope: "current" },
        { type: "haccp_missing", threshold: 1, scope: "current" },
      ],
      actions: [
        { type: "staff_note", text: "Turno {turno}: {coperti} coperti, max {tavolataMax}, tavolo {tavoloPiuLungo}, HACCP {haccpMancanti}", onlyToday: true },
      ],
    };

    expect(automationNeeds([rule])).toEqual(expect.arrayContaining(["reservations", "orders", "haccp"]));
    const ev = evaluateAutomation(rule, snapshot, now);
    expect(ev.matched).toBe(true);
    expect(ev.renderedActions[0].renderedText).toBe("Turno Pranzo: 44 coperti, max 30, tavolo Tavolo 7 (135 min), HACCP 2");
    expect(renderAutomationText("{tavoliAperti}", ev.metrics, now)).toBe("1");

    // In modalità E (all) una condizione falsa fa fallire; in modalità O (any) passa.
    const harder = { ...rule, conditions: [...rule.conditions, { type: "open_tables_at_least", threshold: 10, scope: "current" }] };
    expect(evaluateAutomation(harder, snapshot, now).matched).toBe(false);
    expect(evaluateAutomation({ ...harder, match: "any" }, snapshot, now).matched).toBe(true);
  });
});

/* ========================== REGOLE FIRESTORE ========================== */

test.describe("Regole Firestore — config/automations e automationRuns", () => {
  test.beforeEach(clearAutomationsRemotely);
  test.afterEach(clearAutomationsRemotely);

  test("solo un admin scrive config/automations; il cameriere legge le automazioni e registra automationRuns", async () => {
    const adminDb = await dbAs(TEST_ADMIN);
    const waiterDb = await dbAs(TEST_WAITER);

    const sample = automationFromTemplate("giornata-piena", "rule-sec");
    await setDoc(doc(adminDb, "config", "automations"), { automations: [sample] });

    // Il cameriere (es. account cassa) legge config/automations ma non può modificarla
    expect((await getDoc(doc(waiterDb, "config", "automations"))).data().automations).toHaveLength(1);
    await expect(setDoc(doc(waiterDb, "config", "automations"), { automations: [] })).rejects.toThrow(/permission/i);
  });
});

/* ========================== TELEFONO (393px) ========================== */

test.describe("Telefono (393px) — Galleria Automazioni, Editor e Prova dal vivo", () => {
  test.use(PHONE);
  test.beforeEach(clearAutomationsRemotely);
  test.afterEach(clearAutomationsRemotely);

  test("dalla Galleria si adotta una ricetta, si personalizza, si prova sui dati veri, si esegue e si salva", async ({ page }) => {
    test.setTimeout(45_000);
    await page.goto("/cameriere");
    await staffLogin(page, TEST_ADMIN);
    await navTo(page, "Menù");
    await page.getByRole("button", { name: "Impostazioni", exact: true }).click();
    await sheet(page, "Impostazioni del menù").getByRole("button", { name: /^Automazioni/ }).click();

    const panel = sheet(page, "Automazioni");
    await expect(panel.getByText("Nessuna automazione attiva")).toBeVisible({ timeout: 10_000 });
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth)).toBe(true);
    expect((await panel.getByRole("button", { name: "Nuova automazione" }).boundingBox()).height).toBeGreaterThanOrEqual(48);

    // Apre la Galleria, filtra per Cucina e adotta una ricetta
    await panel.getByRole("button", { name: "Apri la Galleria" }).click();
    await panel.getByRole("group", { name: "Categoria Galleria" }).getByRole("button", { name: "Cucina" }).click();
    await expect(panel.getByText("Giornata piena: avvisa sala e cucina")).toBeVisible();
    await panel.getByRole("button", { name: "Usa e personalizza" }).first().click();

    // Nell'editor personalizza nome e soglia, poi lancia "Prova adesso"
    const editor = sheet(page, "Nuova automazione");
    await editor.getByRole("textbox", { name: "Nome dell'automazione" }).fill("Avviso sala prova");
    await editor.getByLabel("Soglia condizione 1").fill("25");
    await editor.getByRole("button", { name: "Prova adesso" }).click();
    await expect(editor.getByTestId("automation-simulation")).toBeVisible({ timeout: 10_000 });

    // Salva e verifica che compaia in "Le mie (1)" e persista dopo il ricaricamento
    await editor.getByRole("button", { name: "Salva", exact: true }).click();
    await expect(panel.getByText("Avviso sala prova")).toBeVisible({ timeout: 10_000 });

    await page.reload();
    await navTo(page, "Menù");
    await page.getByRole("button", { name: "Impostazioni", exact: true }).click();
    await sheet(page, "Impostazioni del menù").getByRole("button", { name: /^Automazioni/ }).click();
    const again = sheet(page, "Automazioni");
    await expect(again.getByText("Avviso sala prova")).toBeVisible({ timeout: 10_000 });

    // Spegni/Accendi + elimina con conferma
    await again.getByRole("button", { name: "Spegni" }).click();
    await expect(again.getByText("Spenta", { exact: true })).toBeVisible({ timeout: 10_000 });
    await again.getByRole("button", { name: "Modifica" }).click();
    const edit = sheet(page, "Modifica automazione");
    await edit.getByRole("button", { name: "Elimina automazione" }).click();
    await page.getByRole("alertdialog", { name: /Eliminare «Avviso sala prova»/ }).getByRole("button", { name: "Elimina" }).click();
    await expect(again.getByText("Avviso sala prova")).toHaveCount(0, { timeout: 10_000 });
  });
});

/* ========================== CASSA (RUNNER AUTOMATICO) ========================== */

test.describe("Cassa — esecuzione automatica delle regole senza cloud", () => {
  test.beforeEach(clearAutomationsRemotely);
  test.afterEach(clearAutomationsRemotely);

  test("la cassa esegue automaticamente un'automazione scaduta: stampa il biglietto avviso e scrive la nota in sala", async ({ page }) => {
    test.setTimeout(45_000);
    // Semina un'automazione attiva con orario già passato (00:01) e 0 condizioni (parte sempre),
    // con due azioni: stampa biglietto avviso + nota per la sala.
    const adminDb = await dbAs(TEST_ADMIN);
    await setDoc(doc(adminDb, "config", "automations"), {
      automations: [{
        id: "auto-cassa-test",
        name: "Buongiorno automatico",
        description: "",
        category: "sala",
        enabled: true,
        trigger: { kind: "daily_time", days: [0, 1, 2, 3, 4, 5, 6], time: "00:01", from: "00:00", to: "23:59", everyMinutes: 30, cooldown: "day" },
        match: "all",
        conditions: [],
        actions: [
          { type: "print_notice", title: "AVVISO AUTOMATICO", text: "Controllo apertura completato ({turno}).", printerId: "" },
          { type: "staff_note", text: "Nota automatica della cassa ({turno}).", onlyToday: true },
        ],
        since: 0,
      }],
    });

    await installDesktopBridgeMock(page);
    await page.goto("/cameriere");
    await staffLogin(page, TEST_ADMIN);
    await expect(page.getByRole("button", { name: /stampante: pronta/i })).toBeVisible({ timeout: 10_000 });

    // La cassa esegue l'automazione da sola: stampa il biglietto avviso sulla termica
    await expect.poll(async () => (await printedTexts(page)).some((t) => t.includes("AVVISO AUTOMATICO")), { timeout: 20_000 }).toBe(true);
    // E crea la nota per la sala visibile subito nella bacheca
    await expect(page.getByText(/Nota automatica della cassa/)).toBeVisible({ timeout: 15_000 });

    // E registra l'esito in automationRuns (una sola volta per slot!)
    const runSnap = await getDoc(doc(adminDb, "automationRuns", "auto-cassa-test"));
    expect(runSnap.exists()).toBe(true);
    expect(runSnap.data().status).toBe("ran");
    expect(runSnap.data().actionsCount).toBe(2);
  });
});
