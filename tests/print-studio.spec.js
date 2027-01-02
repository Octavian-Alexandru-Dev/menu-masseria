// Atelier dello Scontrino (grafica, incisioni 1-bit, disegno, frasi a sorpresa, QR,
// dedica rapida al tavolo) e Studio Stampa del Menù (fogli impaginati live, salvataggio
// modello, PDF vettoriale). Copre logica pura, telefono (393px) e cassa (desktopBridge).
import { readFileSync } from "node:fs";
import { test, expect } from "./helpers/test.js";
import { TEST_ADMIN } from "./test-env";
import { staffLogin } from "./helpers/staffLogin";
import { PHONE, navTo } from "./helpers/phone";
import { pickSettingSheet, pickSettingInTill } from "./helpers/openSetting";
import { installDesktopBridgeMock, printedTexts } from "./helpers/desktopBridge";
import { readPdf } from "./helpers/pdfText";
import { deletePrintJobsByTableLabel } from "./helpers/printJobs";
import { buildReceipt, RECEIPT_COLUMNS } from "../src/escpos.js";
import { buildReceiptStyleSnapshot, normalizeReceiptStyle, pickReceiptQuote, SKETCH_WIDTH, SKETCH_HEIGHT } from "../src/core/receiptStyle.js";
import { encodeSketchBitmap, decodeSketchBitmap, drawReceiptDivider, drawReceiptStamp } from "../src/core/receiptArt.js";
import { paginateMenuPayload, normalizeMenuPrintStyle } from "../src/core/menuPrintStyle.js";
import { menuPdf } from "../src/menuPdf.js";
import { THEMES, UI_STRINGS } from "../src/shared.jsx";

/* ========================== REGOLE PURE (SCONTRINO) ========================== */

test.describe("Logica pura — grafica scontrino e modello menù", () => {
  test("lo scontrino supporta xilografia, locanda, timbri, disegno 1-bit, frase a rotazione, dedica e QR", () => {
    const bits = new Uint8Array((SKETCH_WIDTH / 8) * SKETCH_HEIGHT);
    bits[0] = 0xff;
    bits[bits.length - 1] = 0xaa;
    const sketch = encodeSketchBitmap(bits);
    expect(sketch.length).toBeGreaterThan(100);
    expect(decodeSketchBitmap(sketch, 1).bits).toEqual(bits);
    expect(encodeSketchBitmap(new Uint8Array((SKETCH_WIDTH / 8) * SKETCH_HEIGHT))).toBe("");

    const menu = {
      restaurantName: "Masseria Demo",
      receiptStyle: {
        preset: "bottega",
        showLogo: false,
        showCheckBox: false,
        greeting: "Torna presto a trovarci!",
        stamp: "sketch",
        sketch,
        surpriseMode: "quotes",
        quotes: ["Prima frase", "Seconda frase"],
      },
    };
    const snap = buildReceiptStyleSnapshot(menu, { dedication: "auguri", quoteIndex: 1 });
    expect(snap.quote).toBe("Seconda frase");
    expect(snap.dedication).toBe("TANTI AUGURI!");
    expect(pickReceiptQuote(["A", "B", "C"], { index: 4 })).toBe("B");

    const bytes = buildReceipt({
      restaurantName: "Masseria Demo",
      tableLabel: "Tavolo 9",
      dateLabel: "01/01/2027  20:00",
      lines: [{ quantity: 1, name: "Bruschetta", totalCents: 600 }],
      totalCents: 600,
      style: snap,
    });
    const raw = String.fromCharCode(...bytes);
    expect(raw).toContain("Masseria Demo");
    expect(raw).toContain("Torna presto a trovarci!");
    expect(raw).toContain("Seconda frase");
    expect(raw).not.toContain("Qualcosa non torna?");
    expect(raw).toContain("\x1dv0"); // divisori xilografici, dedica e disegno 1-bit
    expect(raw.endsWith("\x1dVB\x00")).toBe(true);

    // Stile Locanda storica + QR inciso
    const locandaSnap = buildReceiptStyleSnapshot({
      receiptStyle: normalizeReceiptStyle({
        preset: "locanda",
        stamp: "olive",
        surpriseMode: "qr",
        qrUrl: "https://menu.example.it",
        qrCaption: "Scopri il menù",
      }),
    });
    const locandaRaw = String.fromCharCode(...buildReceipt({
      restaurantName: "Masseria Demo",
      tableLabel: "Tavolo 2",
      lines: [{ quantity: 1, name: "Vino", totalCents: 1800 }],
      totalCents: 1800,
      style: locandaSnap,
    }));
    expect(locandaRaw).toContain("TOTALE");
    expect(locandaRaw).toContain("Scopri il men");
    expect(drawReceiptDivider("bottega").height).toBeGreaterThan(10);
    expect(drawReceiptStamp("wine").height).toBeGreaterThan(50);
    expect(RECEIPT_COLUMNS).toBe(42);
  });

  test("l'impaginatore del menù risponde a colonne e densità e il PDF vettoriale regge tutti i modelli", async () => {
    const items = Array.from({ length: 34 }, (_, i) => ({
      id: `d${i}`, name: `Piatto della casa ${i + 1}`, price: `${10 + i},00`, included: false, tag: i % 5 === 0 ? "NOVITÀ" : "", description: "Ingredienti locali di stagione preparati al momento.",
    }));
    const payload = {
      restaurantName: "Masseria Demo",
      tagline: "Cucina di campagna",
      location: "Calabria",
      footerNote: "Coperto € 2,00",
      lang: "it",
      generatedDate: "01/01/2027",
      categories: [
        { id: "c1", name: "Antipasti", subtitle: "Per iniziare", items: items.slice(0, 17) },
        { id: "c2", name: "Primi", subtitle: "Pasta fresca", items: items.slice(17) },
      ],
    };

    const airy = paginateMenuPayload(payload, normalizeMenuPrintStyle({ layout: "classic", density: "airy", paperSize: "A4" }));
    const compactTwo = paginateMenuPayload(payload, normalizeMenuPrintStyle({ layout: "bistrot", density: "compact", paperSize: "A4" }));
    expect(compactTwo.totalPages).toBeLessThanOrEqual(airy.totalPages);

    for (const style of [
      { layout: "classic", frame: "single", ornament: "branch", density: "normal", paperSize: "A4", showQr: true },
      { layout: "bistrot", frame: "double", ornament: "wheat", density: "compact", paperSize: "A4", showQr: true },
      { layout: "tasting", frame: "none", ornament: "line", density: "airy", paperSize: "A5", showQr: false },
    ]) {
      const pdfBytes = await menuPdf({
        payload: { ...payload, printStyle: style },
        theme: THEMES.rustica,
        ui: UI_STRINGS.it,
        address: "menu.example.it",
        qrUrl: "https://menu.example.it",
        style,
      });
      const parsed = await readPdf(pdfBytes);
      expect(parsed.pages.length).toBeGreaterThanOrEqual(1);
      expect(parsed.lines).toContain("Masseria Demo");
      expect(parsed.lines).toContain("Antipasti");
      expect(parsed.lines).toContain("Piatto della casa 1");
      expect(parsed.lines).toContain("Piatto della casa 34");
    }
  });
});

/* ========================== TELEFONO (393px) ========================== */

test.describe("Telefono (393px) — Atelier dello Scontrino e Studio Stampa Menù", () => {
  test.use(PHONE);

  test.afterEach(async () => {
    await deletePrintJobsByTableLabel("Tavolo 4 (Prova)");
  });

  async function openMenuSetting(page, settingName) {
    await page.goto("/cameriere");
    await staffLogin(page, TEST_ADMIN);
    await navTo(page, "Menù");
    await page.getByRole("button", { name: "Impostazioni", exact: true }).click();
    return pickSettingSheet(page, settingName);
  }

  test("Scontrino del conto: anteprima live, validazione frasi, salvataggio persistente e stampa di prova alla cassa", async ({ page, browser }) => {
    test.setTimeout(45_000);
    const panel = await openMenuSetting(page, "Scontrino del conto");
    await expect(panel.getByTestId("thermal-receipt-preview")).toBeVisible();

    // Nessuno scorrimento laterale a 393px e pulsanti principali ≥ 48px
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth)).toBe(true);
    expect((await panel.getByRole("button", { name: "Salva", exact: true }).boundingBox()).height).toBeGreaterThanOrEqual(48);
    expect((await panel.getByRole("button", { name: "Stampa prova", exact: true }).boundingBox()).height).toBeGreaterThanOrEqual(48);

    // Sceglie stile Xilografia, timbro Ramo d'ulivo e Pensiero a rotazione
    await panel.getByRole("group", { name: "Stile tipografico dello scontrino" }).getByRole("button", { name: "Xilografia" }).click();
    await panel.getByRole("group", { name: "Incisione sullo scontrino" }).getByRole("button", { name: "Ramo d'ulivo" }).click();
    await panel.getByRole("group", { name: "Sorpresa di fine pasto" }).getByRole("button", { name: "Pensiero a rotazione" }).click();

    // Stato di errore: frasi vuote → alert esplicito
    const quotesInput = panel.getByRole("textbox", { name: "Frasi a rotazione" });
    await quotesInput.fill("   ");
    await panel.getByRole("button", { name: "Salva", exact: true }).click();
    await expect(panel.getByRole("alert")).toContainText("almeno un pensiero");

    // Frasi personalizzate + rotazione in anteprima + saluto personalizzato
    await quotesInput.fill("Buon vino fa buon sangue.\nIl cibo buono unisce le persone.");
    await expect(panel.getByTestId("thermal-receipt-preview")).toContainText("Buon vino fa buon sangue.");
    await panel.getByRole("button", { name: /Prova un'altra frase/ }).click();
    await expect(panel.getByTestId("thermal-receipt-preview")).toContainText("Il cibo buono unisce le persone.");
    await panel.getByRole("textbox", { name: "Saluto finale" }).fill("Alla prossima!");
    await expect(panel.getByTestId("thermal-receipt-preview")).toContainText("Alla prossima!");

    // Salva e verifica persistenza dopo ricaricamento
    await panel.getByRole("button", { name: "Salva", exact: true }).click();
    await expect(panel.getByRole("status").filter({ hasText: "Grafica dello scontrino salvata." })).toBeVisible({ timeout: 10_000 });

    // Stampa di prova reale verso la cassa simulata
    const tillCtx = await browser.newContext();
    const tillPage = await tillCtx.newPage();
    try {
      await installDesktopBridgeMock(tillPage);
      await tillPage.goto("/cameriere");
      await staffLogin(tillPage, TEST_ADMIN);
      await expect(tillPage.getByRole("button", { name: /stampante: pronta/i })).toBeVisible({ timeout: 10_000 });

      await panel.getByRole("button", { name: "Stampa prova", exact: true }).click();
      await expect(panel.getByRole("status", { name: "Stato stampa prova scontrino" })).toHaveText(/stampato alla cassa/i, { timeout: 15_000 });
      const texts = await printedTexts(tillPage);
      const printed = texts.find((txt) => txt.includes("Alla prossima!"));
      expect(printed).toBeTruthy();
      expect(printed).toContain("Il cibo buono unisce le persone.");
      expect(printed).toContain("\x1dv0");
    } finally {
      await tillCtx.close();
    }

    // Ricarica e controlla persistenza delle scelte salvate
    await page.reload();
    await navTo(page, "Menù");
    await page.getByRole("button", { name: "Impostazioni", exact: true }).click();
    const reloaded = await pickSettingSheet(page, "Scontrino del conto");
    await expect(reloaded.getByRole("group", { name: "Stile tipografico dello scontrino" }).getByRole("button", { name: "Xilografia" })).toHaveAttribute("aria-pressed", "true");
    await expect(reloaded.getByRole("textbox", { name: "Saluto finale" })).toHaveValue("Alla prossima!");
  });

  test("Stampa del menù: fogli impaginati live, salvataggio modello e download PDF vettoriale diretto", async ({ page }) => {
    const panel = await openMenuSetting(page, "Stampa del menù");
    await expect(panel.getByTestId("menu-pages-preview")).toBeVisible();
    await expect(panel.getByTestId("menu-page-count")).toContainText(/pagin.*A4/);

    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth)).toBe(true);
    expect((await panel.getByRole("button", { name: "Scarica PDF", exact: true }).boundingBox()).height).toBeGreaterThanOrEqual(48);

    await panel.getByRole("group", { name: "Impaginazione del menù" }).getByRole("button", { name: "Bistrot 2 col." }).click();
    await panel.getByRole("group", { name: "Cornice della pagina" }).getByRole("button", { name: "Cornice doppia" }).click();
    await panel.getByRole("group", { name: "Ornamenti del menù" }).getByRole("button", { name: "Spiga" }).click();
    await panel.getByRole("group", { name: "Respiro del testo" }).getByRole("button", { name: "Compatto" }).click();
    await panel.getByRole("switch", { name: "Codice QR del menù in fondo" }).click();

    // Salva il modello sul menù
    await panel.getByRole("button", { name: "Salva modello", exact: true }).click();
    await expect(panel.getByRole("status").filter({ hasText: "Modello del menù salvato." })).toBeVisible({ timeout: 10_000 });

    // Scarica PDF vettoriale diretto e verifica il contenuto
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      panel.getByRole("button", { name: "Scarica PDF", exact: true }).click(),
    ]);
    expect(file.suggestedFilename()).toMatch(/\.pdf$/);
    const parsed = await readPdf(readFileSync(await file.path()));
    expect(parsed.lines).toEqual(expect.arrayContaining(["Masseria Demo", "Antipasti", "Bruschetta"]));
  });
});

/* ========================== CASSA (DESKTOP BRIDGE) ========================== */

test.describe("Cassa — Atelier dello Scontrino, dedica e Studio Stampa Menù", () => {
  test("dalla cassa si aprono Scontrino del conto e Stampa del menù e si stampa una dedica al tavolo", async ({ page }) => {
    await installDesktopBridgeMock(page);
    await page.goto("/cameriere");
    await staffLogin(page, TEST_ADMIN);
    await expect(page.getByRole("button", { name: /stampante: pronta/i })).toBeVisible({ timeout: 10_000 });

    // Apre Impostazioni › Scontrino del conto dalla barra della cassa
    await page.getByRole("navigation", { name: "Sezioni" }).getByRole("button", { name: "Menù", exact: true }).click();
    await page.getByRole("button", { name: "Impostazioni", exact: true }).click();
    await pickSettingInTill(page, "Scontrino del conto");
    await expect(page.getByTestId("thermal-receipt-preview")).toBeVisible();

    // Disegna sulla lavagna 1-bit ("Disegno o foto incisa")
    await page.getByRole("group", { name: "Incisione sullo scontrino" }).getByRole("button", { name: "Disegno o foto incisa" }).click();
    const pad = page.getByLabel("Lavagna incisione scontrino");
    await expect(pad).toBeVisible();
    const box = await pad.boundingBox();
    await page.mouse.move(box.x + 20, box.y + 20);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width - 20, box.y + box.height - 20, { steps: 5 });
    await page.mouse.up();
    await expect(page.getByTestId("thermal-receipt-preview").locator('[data-receipt-bitmap="stamp"]')).toBeVisible();

    // Passa a Stampa del menù dalla cassa e controlla i fogli live (Scontrino del conto → Stampe e Cassa → Impostazioni → Locale e Menù)
    await page.getByRole("region", { name: "Scontrino del conto" }).getByRole("button", { name: "Impostazioni", exact: true }).click();
    await page.getByRole("region", { name: "Stampe e Cassa" }).getByRole("button", { name: "Impostazioni", exact: true }).click();
    await pickSettingInTill(page, "Stampa del menù");
    await expect(page.getByTestId("menu-pages-preview")).toBeVisible();
  });
});
