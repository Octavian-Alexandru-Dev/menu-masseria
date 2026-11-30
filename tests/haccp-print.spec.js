import { test, expect } from "@playwright/test";
import { TEST_ADMIN } from "./test-env";
import { staffLogin } from "./helpers/staffLogin";
import { PHONE, navTo, sheet } from "./helpers/phone";
import { getHaccpPrint, resetHaccpPrintRemotely, haccpPrintJobs, deleteHaccpPrintJobs } from "./helpers/printJobs";
import {
  nextPrintAt, autoPrintDue, normalizeHaccpPrint, describePrintAt, HACCP_PRINT_DEFAULTS, dayKey,
} from "../src/haccpPrintTimes.js";
import { buildHaccpStatusTicket, encodeText, RECEIPT_COLUMNS } from "../src/escpos.js";
import { buildStatusReport, buildStatusReceipt } from "../src/haccp/statusReport.js";

// Scontrino dello stato dei registri HACCP alla cassa (docs/stampa-scontrini.md
// §2.2): quando stampa (haccpPrint.js), cosa manda alla stampante (escpos.js,
// righe dalla copia di statusReport.js dell'HACCP) e le impostazioni dal
// telefono. La stampa vera dalla cassa è in till-sala.spec.js.
const at = (d, h, m = 0) => new Date(2026, 10, d, h, m); // novembre 2026; 30 = lunedì
const dec = (d, h, m = 0) => new Date(2026, 11, d, h, m);

test.describe("Quando stampa (logica)", () => {
  test("di base alle 11:30 tutti i giorni tranne il lunedì", () => {
    expect(HACCP_PRINT_DEFAULTS).toEqual({ enabled: true, days: [2, 3, 4, 5, 6, 0], time: "11:30" });
    expect(nextPrintAt(HACCP_PRINT_DEFAULTS, at(30, 10))).toEqual(dec(1, 11, 30)); // lunedì → martedì
    expect(nextPrintAt(HACCP_PRINT_DEFAULTS, dec(1, 11, 0))).toEqual(dec(1, 11, 30));
    expect(nextPrintAt(HACCP_PRINT_DEFAULTS, dec(1, 12, 0))).toEqual(dec(2, 11, 30));
    expect(nextPrintAt(HACCP_PRINT_DEFAULTS, at(29, 12, 0))).toEqual(dec(1, 11, 30)); // domenica dopo l'ora → salta il lunedì
    expect(describePrintAt(dec(1, 11, 30))).toBe("martedì 1 dicembre alle 11:30");
  });

  test("stampa dall'ora scelta in poi (cassa accesa più tardi), mai il lunedì né da spenta", () => {
    expect(autoPrintDue(HACCP_PRINT_DEFAULTS, at(30, 12))).toBe(false); // lunedì
    expect(autoPrintDue(HACCP_PRINT_DEFAULTS, dec(1, 11, 29))).toBe(false);
    expect(autoPrintDue(HACCP_PRINT_DEFAULTS, dec(1, 11, 30))).toBe(true);
    expect(autoPrintDue(HACCP_PRINT_DEFAULTS, dec(1, 20, 0))).toBe(true);
    expect(autoPrintDue({ ...HACCP_PRINT_DEFAULTS, enabled: false }, dec(1, 12))).toBe(false);
    expect(nextPrintAt({ ...HACCP_PRINT_DEFAULTS, enabled: false }, dec(1, 10))).toBeNull();
    expect(nextPrintAt({ ...HACCP_PRINT_DEFAULTS, days: [] }, dec(1, 10))).toBeNull();
    expect(dayKey(dec(1, 23, 59))).toBe("2026-12-01");
  });

  test("valori salvati non validi tornano a quelli di base", () => {
    expect(normalizeHaccpPrint(null)).toEqual({ enabled: true, days: [2, 3, 4, 5, 6, 0], time: "11:30" });
    expect(normalizeHaccpPrint({ enabled: true, days: [1, 9, "x", 3], time: "25:99" })).toEqual({ enabled: true, days: [1, 3], time: "11:30" });
  });
});

test.describe("Scontrino ESC/POS", () => {
  // Un piano minimo tutto compilato: mucca felice.
  const controls = [{ id: "t", title: "Temperature frigo", register: "temperature", frequency: { type: "giornaliera", moments: ["apertura"] } }];
  const now = dec(1, 11, 30);
  const tempLogs = [];
  for (let d = new Date(2026, 9, 1); d < new Date(2026, 11, 1); d.setDate(d.getDate() + 1)) {
    tempLogs.push({ equipmentId: "e1", slot: "ore-10", value: 3, recordedAt: new Date(d.getFullYear(), d.getMonth(), d.getDate(), 10, 5) });
  }
  const lines = buildStatusReceipt(
    buildStatusReport({ controls, equipment: [{ id: "e1", active: true }], tempLogs, now }),
    { establishment: "Masseria di prova", appUrl: "haccp.example.it" },
  );
  const fakeCow = { bits: new Uint8Array(40 * 8).fill(0xff), bytesPerRow: 40, height: 8 };
  const latin = (bytes) => String.fromCharCode(...bytes);
  const has = (bytes, seq) => latin(bytes).includes(String.fromCharCode(...seq));

  test("righe a 42 colonne, mucca come immagine, titolo grande, fascia in negativo, taglio", () => {
    for (const l of lines.filter((x) => !x.cow)) expect(encodeText(l.text).length).toBeLessThanOrEqual(l.double ? RECEIPT_COLUMNS / 2 : RECEIPT_COLUMNS);
    const bytes = buildHaccpStatusTicket(lines, { cow: fakeCow });
    expect(Array.from(bytes.slice(0, 5))).toEqual([0x1b, 0x40, 0x1b, 0x74, 19]); // reset + CP858
    expect(has(bytes, [0x1d, 0x76, 0x30, 0x00])).toBe(true); // mucca: raster GS v 0
    expect(has(bytes, [0x1d, 0x21, 0x11])).toBe(true); // titolo a doppia altezza e larghezza
    expect(has(bytes, [0x1d, 0x42, 0x01])).toBe(true); // "TUTTO COMPILATO: 30 GIORNI SU 30" in negativo
    expect(Array.from(bytes.slice(-4))).toEqual([0x1d, 0x56, 0x42, 0x00]); // taglio parziale
    const text = latin(bytes);
    for (const s of ["MASSERIA DI PROVA", "Stato dei registri HACCP", "TUTTO COMPILATO", "ULTIMI 30 GIORNI", "haccp.example.it", "DOCUMENTO INTERNO"]) {
      expect(text).toContain(s);
    }
    // "Non conformità": la "à" in CP858, non in latin1.
    expect(has(bytes, encodeText("conformità"))).toBe(true);
  });

  test("senza la mucca (conversione fallita) lo scontrino esce lo stesso", () => {
    const bytes = buildHaccpStatusTicket(lines, { cow: null });
    expect(has(bytes, [0x1d, 0x76, 0x30, 0x00])).toBe(false);
    expect(latin(bytes)).toContain("TUTTO COMPILATO");
  });
});

test.describe("Impostazioni dal telefono", () => {
  test.use(PHONE);
  test.describe.configure({ mode: "serial" }); // stesso documento config/haccpPrint

  async function openPanel(page, { login = true } = {}) {
    await page.goto("/?area=staff");
    if (login) await staffLogin(page, TEST_ADMIN);
    await navTo(page, "Menù");
    await page.getByRole("button", { name: "Impostazioni", exact: true }).click();
    await sheet(page, "Impostazioni del menù").getByRole("button", { name: /^Stampa stato HACCP/ }).click();
    const panel = sheet(page, "Stampa stato HACCP");
    await expect(panel.getByRole("switch", { name: "Stampa automatica" })).toBeVisible({ timeout: 10_000 });
    return panel;
  }

  test("giorni e ora con i tasti, si salva solo con «Salva» e resta; prossima stampa scritta", async ({ page }) => {
    await resetHaccpPrintRemotely(); // nell'emulatore parte spenta
    try {
      const panel = await openPanel(page);
      await expect(panel.getByTestId("haccp-next-print")).toHaveText("Nessuna stampa automatica.");
      await expect(panel.getByRole("button", { name: "Salva" })).toBeDisabled();
      const days = panel.getByRole("group", { name: "Giorni" });
      await expect(days.getByRole("button", { name: "lunedì" })).toHaveAttribute("aria-pressed", "false");
      await expect(days.getByRole("button", { name: "martedì" })).toHaveAttribute("aria-pressed", "true");
      await expect(panel.getByLabel("Ora", { exact: true })).toHaveText("11");
      await expect(panel.getByRole("group", { name: "Minuti" }).getByRole("button", { name: ":30" })).toHaveAttribute("aria-pressed", "true");

      await panel.getByRole("switch", { name: "Stampa automatica" }).click();
      await days.getByRole("button", { name: "domenica" }).click();
      await panel.getByRole("button", { name: "Aumenta ora" }).click();
      await panel.getByRole("group", { name: "Minuti" }).getByRole("button", { name: ":00" }).click();
      await expect(panel.getByTestId("haccp-next-print")).toContainText("le modifiche valgono dopo «Salva»");

      const save = panel.getByRole("button", { name: "Salva" });
      expect((await save.boundingBox()).height).toBeGreaterThanOrEqual(48);
      await save.click();
      await expect(panel.getByRole("status").filter({ hasText: "Salvato." })).toBeVisible();
      await expect.poll(getHaccpPrint).toEqual({ enabled: true, days: [2, 3, 4, 5, 6], time: "12:00" });
      await expect(panel.getByTestId("haccp-next-print")).toHaveText(/^Prossima stampa: (martedì|mercoledì|giovedì|venerdì|sabato) \d+ \w+ alle 12:00$/);
      const overflow = await page.evaluate(() => globalThis.document.documentElement.scrollWidth - globalThis.document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);

      // Persistenza: ricaricando (sessione ancora aperta), i valori sono quelli salvati.
      const again = await openPanel(page, { login: false });
      await expect(again.getByLabel("Ora", { exact: true })).toHaveText("12");
      await expect(again.getByRole("group", { name: "Giorni" }).getByRole("button", { name: "domenica" })).toHaveAttribute("aria-pressed", "false");
      await expect(again.getByRole("switch", { name: "Stampa automatica" })).toHaveAttribute("aria-checked", "true");
    } finally {
      await resetHaccpPrintRemotely();
    }
  });

  test("«Stampa ora» dal telefono manda la richiesta alla cassa", async ({ page }) => {
    try {
      const panel = await openPanel(page);
      await panel.getByRole("button", { name: "Stampa ora" }).click();
      await expect(panel.getByRole("status", { name: "Stato stampa HACCP" })).toHaveText(/Inviato alla cassa|La cassa non ha ancora preso la stampa/);
      await expect.poll(async () => (await haccpPrintJobs()).filter((j) => !j.auto).length).toBeGreaterThan(0);
    } finally {
      await deleteHaccpPrintJobs();
    }
  });
});
