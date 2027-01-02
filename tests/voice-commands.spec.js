import { test, expect } from "./helpers/test.js";
import { TEST_ADMIN, TEST_WAITER } from "./test-env";
import { deleteTestOrderByTableNumber } from "./firestore-cleanup";
import { staffLogin } from "./helpers/staffLogin";
import { freshTableNumber } from "./helpers/tableNumber";
import { openPhoneTable } from "./helpers/phoneTable";
import { PHONE, navTo } from "./helpers/phone";
import { pickSettingSheet } from "./helpers/openSetting";
import { installSpeechMock, removeSpeech, say, talkButton, voiceCard } from "./helpers/speech";
import { deletePrintJobsByTableLabel } from "./helpers/printJobs";
import { orderableDishes } from "../src/core/dishSearch.js";
import { numberWord, parseVoiceCommand, spokenLinesText } from "../src/core/voiceCommands.js";
import { withDishes, withoutDishes } from "../src/orderDrafts.js";

// Comandi a voce in sala (src/core/voiceCommands.js, src/VoiceCommand.jsx): solo
// telefono e tablet. Il riconoscimento della voce del browser è simulato.
test.describe("Dalla frase all'azione (logica)", () => {
  const names = ["Margherita", "Quattro Stagioni", "4 Formaggi", "Coca Cola", "Acqua naturale", "Acqua frizzante", "Penne pomodoro e basilico", "Bistecca alla griglia", "Birra media", "Tiramisù"];
  const dishes = orderableDishes({ categories: [{ id: "c", name: "Tutto", items: names.map((name, i) => ({ id: `i${i}`, name, price: "5,00" })) }] });
  const openOrders = [{ id: "o5", tableNumber: 5 }];
  const parse = (text, more) => parseVoiceCommand(text, { dishes, openOrders, ...more });

  test("quantità, note, nomi con numeri, plurali e piccoli errori del riconoscimento", () => {
    for (const [said, expected] of [
      ["due margherite senza cipolla e una coca cola", "2 Margherita (senza cipolla), 1 Coca Cola"],
      ["tre quattro stagioni e due quattro formaggi", "3 Quattro Stagioni, 2 4 Formaggi"],
      ["aggiungi due penne pomodoro e basilico e un'acqua frizzante", "2 Penne pomodoro e basilico, 1 Acqua frizzante"],
      ["due birre medie e tre bistecche al sangue", "2 Birra media, 3 Bistecca alla griglia (al sangue)"],
      ["due margerite", "2 Margherita"],
      ["ventuno coca cola", "21 Coca Cola"],
      ["una margherita con poco sale, due tiramisù", "1 Margherita (con poco sale), 2 Tiramisù"],
    ]) {
      const c = parse(said);
      expect(c, said).toMatchObject({ type: "dishes", unclear: [] });
      expect(spokenLinesText(c.lines), said).toBe(expected);
    }
    expect([numberWord("ventotto"), numberWord("trentadue"), numberWord("12"), numberWord("pizza")]).toEqual([28, 32, 12, null]);
  });

  test("due piatti simili: chiede quale; un piatto che non c'è lo dice, senza inventare", () => {
    const water = parse("due acque");
    expect(water.lines).toEqual([]);
    expect(water.unclear[0]).toMatchObject({ quantity: 2 });
    expect(water.unclear[0].choices.map((c) => c.item.name)).toEqual(["Acqua naturale", "Acqua frizzante"]);
    const unicorn = parse("una margherita e un unicorno");
    expect(spokenLinesText(unicorn.lines)).toBe("1 Margherita");
    expect(unicorn.unclear).toMatchObject([{ choices: [] }]);
    expect(parse("che tempo fa domani").type).toBe("unknown");
    expect(parse("").type).toBe("unknown");
  });

  test("tavoli, sezioni, invio e conto", () => {
    expect(parse("una quattro stagioni al tavolo cinque")).toMatchObject({ type: "dishes", orderId: "o5", tableNumber: 5 });
    expect(parse("due margherite al tavolo 7")).toMatchObject({ type: "dishes", orderId: null, tableNumber: 7 });
    expect(parse("apri il tavolo cinque")).toEqual({ type: "open", orderId: "o5" });
    expect(parse("nuovo tavolo 12 per quattro")).toEqual({ type: "new", tableNumber: 12, adults: 4 });
    expect(parse("vai alle prenotazioni")).toEqual({ type: "section", key: "reservations" });
    expect(parse("invia la comanda").type).toBe("send");
    expect(parse("il conto").type).toBe("receipt");
    expect(parse("annulla").type).toBe("undo");
  });

  test("più piatti insieme nella bozza: sulla riga uguale se c'è, e «Annulla» li toglie", () => {
    let n = 0;
    const newId = () => `l${++n}`;
    const line = (i, quantity, notes = "") => ({ ...dishes[i], quantity, notes });
    const one = withDishes([], [line(0, 2), line(0, 1, "senza cipolla")], { newId, costs: { i0: "2,00" } });
    expect(one).toMatchObject([{ menuItemId: "i0", quantity: 2, cost: "2,00", categoryName: "Tutto" }, { quantity: 1, notes: "senza cipolla" }]);
    const two = withDishes(one, [line(0, 1)], { newId });
    expect(two.map((l) => l.quantity)).toEqual([3, 1]);
    expect(withoutDishes(two, [line(0, 3), line(0, 1, "senza cipolla")])).toEqual([]);
    // Una riga offerta non cresce: il prossimo si paga.
    expect(withDishes([{ ...one[0], originalPrice: "5,00", price: "0,00", priceNote: "Offerto" }], [line(0, 1)], { newId })).toHaveLength(2);
  });
});

test.describe("Sul telefono", () => {
  test.use(PHONE);
  const tables = [];
  test.afterEach(async () => {
    for (const n of tables.splice(0)) { await deleteTestOrderByTableNumber(n); await deletePrintJobsByTableLabel(`Tavolo ${n}`); }
  });
  const newNumber = () => { const n = freshTableNumber(); tables.push(n); return n; };
  async function login(page, account = TEST_WAITER) {
    await page.goto("/?area=staff");
    await staffLogin(page, account);
    await expect(page.getByRole("button", { name: "Nuovo tavolo" })).toBeVisible({ timeout: 10_000 });
  }

  test("dentro la comanda: i piatti detti entrano, si annullano, e l'invio vuole un tocco", async ({ page }) => {
    await installSpeechMock(page);
    await login(page);
    await openPhoneTable(page, newNumber());
    const box = await talkButton(page).boundingBox();
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(48);
    expect(await page.evaluate(() => globalThis.__speechStarts || 0)).toBe(0); // non ascolta mai da solo

    await say(page, "due orecchiette senza aglio e una bruschetta");
    await expect(voiceCard(page)).toContainText("Aggiunto: 2 Orecchiette (senza aglio), 1 Bruschetta");
    await voiceCard(page).getByRole("button", { name: "Annulla" }).click();
    await say(page, "invia la comanda");
    await expect(voiceCard(page)).toContainText("Non c'è niente da inviare");

    await say(page, "tre bruschette");
    await expect(voiceCard(page)).toContainText("Aggiunto: 3 Bruschetta");
    await say(page, "manda in cucina");
    await expect(voiceCard(page)).toContainText("3 piatti da inviare");
    await voiceCard(page).getByRole("button", { name: "Invia comanda" }).click();
    await page.getByRole("button", { name: "Apri la comanda del tavolo" }).click();
    const ticket = page.getByRole("dialog", { name: "Comanda del tavolo" });
    await expect(ticket).toContainText("Bruschetta");
    await expect(ticket).toContainText(/Inviat/i);
    await expect(ticket).not.toContainText("Orecchiette");
  });

  test("dall'elenco: «al tavolo N» apre quel tavolo con i piatti già dentro; senza tavolo chiede quale; tavolo chiuso: propone di aprirlo", async ({ page }) => {
    await installSpeechMock(page);
    await login(page);
    const n = newNumber();
    await openPhoneTable(page, n);
    await page.getByRole("button", { name: "Tavoli" }).first().click();

    await say(page, `due caprese al tavolo ${n}`);
    await expect(page.getByText(`Tavolo ${n}`, { exact: true })).toBeVisible();
    await expect(voiceCard(page)).toContainText("Aggiunto: 2 Caprese");
    await page.getByRole("button", { name: "Tavoli" }).first().click();

    await say(page, "un tiramisù");
    await voiceCard(page).getByRole("group", { name: "A quale tavolo?" }).getByRole("button", { name: `Tavolo ${n}`, exact: true }).click();
    await expect(voiceCard(page)).toContainText("Aggiunto: 1 Tiramisù");
    await page.getByRole("button", { name: "Tavoli" }).first().click();

    const other = newNumber();
    await say(page, `una caprese al tavolo ${other}`);
    await expect(voiceCard(page)).toContainText(`Il tavolo ${other} non è aperto`);
    await voiceCard(page).getByRole("button", { name: `Apri il tavolo ${other}` }).click();
    await page.getByRole("button", { name: `Apri tavolo ${other}` }).click();
    await expect(voiceCard(page)).toContainText("Aggiunto: 1 Caprese");

    const overflow = await page.evaluate(() => globalThis.document.documentElement.scrollWidth - globalThis.document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("in dubbio si sceglie con un tocco; una frase non capita lo dice; le sezioni si aprono; il microfono bloccato si spiega", async ({ page }) => {
    await installSpeechMock(page);
    await login(page);
    await say(page, "ehm");
    await expect(voiceCard(page)).toContainText("Non ho capito «ehm»");
    await say(page, "statistiche"); // un cameriere non le ha
    await expect(voiceCard(page)).toContainText("Il tuo accesso non ha quella sezione");
    await say(page, "storico");
    await expect(page.getByRole("heading", { name: "Storico" })).toBeVisible();
    await navTo(page, "Tavoli");

    await talkButton(page).dispatchEvent("pointerdown", { pointerId: 1, button: 0 });
    await expect(page.getByText("Ti ascolto…")).toBeVisible();
    await page.evaluate(() => globalThis.__speechError("not-allowed"));
    await expect(voiceCard(page)).toContainText("Il microfono è bloccato");
  });

  test("una richiesta complessa va da sola all'assistente con il tavolo aperto; se non risponde resta scritta", async ({ page }) => {
    await installSpeechMock(page);
    await login(page);
    const n = newNumber();
    await openPhoneTable(page, n);
    await say(page, "due caprese");
    await expect(voiceCard(page)).toContainText("Aggiunto: 2 Caprese");

    await say(page, "sposta i Rossi alle ventuno e aggiungi due persone");
    await expect(voiceCard(page)).toContainText("serve l'assistente, che ora non risponde");
    await expect(voiceCard(page)).toContainText("sposta i Rossi alle ventuno");

    await page.evaluate(() => { globalThis.Assistente = { mounted: () => true, isOpen: () => false, ask: (r) => { globalThis.__asked = r; return true; }, open() {}, close() {}, update() {}, unmount() {} }; });
    await voiceCard(page).getByRole("button", { name: "Riprova" }).click();
    await expect(voiceCard(page)).toContainText("Ci pensa l'assistente");
    expect(await page.evaluate(() => globalThis.__asked)).toMatchObject({ testo: "sposta i Rossi alle ventuno e aggiungi due persone", contesto: { schermata: "Comanda", tavolo: n, righe: ["2 Caprese"] } });
  });

  test("senza riconoscimento della voce, o spento dalle impostazioni, il pulsante non c'è", async ({ page, context }) => {
    await removeSpeech(page);
    await login(page);
    await expect(talkButton(page)).toHaveCount(0);

    // L'interruttore: si vede e si spegne senza salvare (il menù è di tutti i test in parallelo).
    const admin = await context.browser().newPage(PHONE);
    await admin.goto("/?area=staff");
    await staffLogin(admin, TEST_ADMIN);
    await navTo(admin, "Menù");
    await admin.getByRole("button", { name: "Impostazioni", exact: true }).click();
    const toggle = (await pickSettingSheet(admin, "Ordini e prenotazioni")).getByRole("switch", { name: "Comandi a voce" });
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await admin.close();
  });
});
