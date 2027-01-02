import { test, expect } from "./helpers/test.js";
import { CONTROL, MENU_NAMES, NOT_ON_MENU, OPEN_TABLES, PHRASES } from "./fixtures/voicePhrases.js";
import menu from "../menu.json" with { type: "json" };
import { orderableDishes } from "../src/core/dishSearch.js";
import { parseDishes, spokenLinesText, understand } from "../src/core/voiceCommands.js";
import { closestNames, soundIndex } from "../src/core/soundMatch.js";
import { dictate, readResults } from "../src/common/dictation.js";
import { assistantCard, otherRequestCard, whereInOrder } from "../src/waiter/voiceCards.js";
import { AndroidSpeech } from "../src/common/androidWeb.js";

// Quanto si capisce della voce (soundMatch.js, voiceCommands.js) e come si
// ascolta (common/dictation.js). Nessun browser. Conteggio: scripts/misura-voce.js.
const dishes = MENU_NAMES.map((name, i) => ({ item: { id: `i${i}`, name }, category: { id: "c", name: "Tutto" } }));
const context = { dishes, openOrders: OPEN_TABLES };
const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });

function outcome(c) {
  if (c.type !== "dishes") return c.type;
  if (c.lines.length === 0 && c.unclear.some((u) => u.choices.length)) return "chiede";
  return spokenLinesText(c.lines) + (c.unclear.length ? ` + dubbi: ${c.unclear.map((u) => u.text).join(" / ")}` : "");
}

test.describe("Capire la frase", () => {
  for (const p of [...PHRASES, ...CONTROL]) {
    const heard = p.repeated?.at(-1) || p.heard || p.said;
    test(`«${heard}»`, () => {
      const { command } = understand([heard, ...(p.others || [])], context);
      expect(outcome(command)).toBe(p.expect);
      if (p.table) expect(command.orderId).toBe(p.table);
    });
  }

  test("un piatto che non c'è non diventa mai un altro senza dirlo", () => {
    for (const name of NOT_ON_MENU) {
      const c = parseDishes(`due ${name}`, dishes);
      if (c.lines.length) expect(c.unclear.length, name).toBeGreaterThan(0);
    }
  });

  test("pezzi di nomi diversi detti di seguito: si chiede, non si aggiungono tre piatti", () => {
    const c = parseDishes("due vino bianco della casa", dishes);
    expect(c.lines).toEqual([]);
    expect(c.unclear).toMatchObject([{ text: "vino bianco della casa", quantity: 2 }]);
    expect(c.unclear[0].choices.map((x) => x.item.name)).toEqual(["Vino rosso della casa", "Greco di Bianco"]);
    expect(spokenLinesText(parseDishes("una bistecca e una tagliata", dishes).lines)).toBe("1 Bistecca alla griglia, 1 Tagliata di manzo");
  });

  test("due nomi che suonano uguali: nessuno dei due è sicuro", () => {
    const index = soundIndex(["Verdura mista", "Verdure miste", "Diavola", "Vino rosso"]);
    expect(closestNames("verdure mista", index)).toMatchObject({ sure: null, maybe: [0, 1] });
    expect(closestNames("vino bianco", index).sure).toBeNull();
    expect(closestNames("diabola", index).sure).toBe(2);
    expect(closestNames("tre", index).maybe).toEqual([]);
  });

  test("le quantità non si scelgono tra le ipotesi: a parità vale la prima", () => {
    expect(outcome(understand(["sei margherite", "tre margherite"], context).command)).toBe("6 Margherita");
  });

  test("una richiesta diversa resta intera anche se un'altra ipotesi sembra una comanda", () => {
    expect(understand(["togli due margherite", "voglio due margherite"], context)).toEqual({ heard: "togli due margherite", command: { type: "assistant" } });
  });

  test("menù vero: nessun piatto e nessuna nota rapida viene scambiato per una richiesta all'assistente", () => {
    const real = { dishes: orderableDishes(menu), openOrders: OPEN_TABLES };
    const passed = (said) => understand([said], real).command.type === "assistant";
    expect(real.dishes.length).toBeGreaterThan(20);
    expect(real.dishes.map((d) => `una ${d.item.name}`).filter(passed)).toEqual([]);
    const notes = new Set(menu.categories.flatMap((c) => [c, ...c.items]).flatMap((x) => String(x.quickNotes || "").split(",")).map((n) => n.trim()).filter(Boolean));
    expect(notes.size).toBeGreaterThan(3);
    expect([...notes].map((n) => `una costata di angus ${n}`).filter(passed)).toEqual([]);
    expect(passed("due costate di angus al tavolo cinque")).toBe(false);
  });

  test("menù vero: «no sale» dopo qualunque piatto è la sua nota, non si perde e non diventa un altro piatto", () => {
    const real = orderableDishes(menu);
    for (const note of ["no sale", "no pomodoro", "senza sale", "niente cipolla", "allergico alle noci"]) {
      const wrong = real.filter((d) => {
        const plain = parseDishes(`una ${d.item.name}`, real), noted = parseDishes(`una ${d.item.name} ${note}`, real);
        return plain.lines.length === 1 && !plain.lines[0].notes && !plain.unclear.length && spokenLinesText(noted.lines) !== `1 ${plain.lines[0].item.name} (${note})`;
      });
      expect(wrong.map((d) => d.item.name), note).toEqual([]);
    }
  });

  test("note di tutti i giorni restano note; prezzi, costi e conto da dividere restano dell'assistente", () => {
    const say = (said) => outcome(understand([said], context).command);
    expect(say("due margherite senza prezzemolo")).toBe("2 Margherita (senza prezzemolo)");
    expect(say("una margherita da dividere e due diavole")).toBe("1 Margherita (da dividere), 2 Diavola");
    for (const said of ["quanto costa la margherita", "cambia il prezzo della margherita", "dividi il conto del tavolo cinque", "la margherita costa otto euro"]) expect(say(said), said).toBe("assistant");
  });
});

test.describe("Passare la frase all'assistente", () => {
  const order = { tableNumber: 5, tableName: "Rossi" };
  const where = whereInOrder(order, [{ name: "Margherita", quantity: 2, notes: "senza cipolla" }]);

  test("parte da sola, con le altre ipotesi, il tavolo e i piatti non inviati", () => {
    const asked = [];
    const assistant = { ask: (r) => { asked.push(r); return true; }, open: () => {} };
    const card = otherRequestCard({ type: "assistant" }, "sposta i Rossi alle 21", ["sposta i rossi alle 20"], where, assistant, dishes);
    expect(card).toMatchObject({ tone: "ok", text: "Ci pensa l'assistente: «sposta i Rossi alle 21»" });
    expect(asked).toEqual([{ testo: "sposta i Rossi alle 21", alternative: ["sposta i rossi alle 20"], contesto: { schermata: "Comanda", tavolo: 5, righe: ["2 Margherita"] } }]);
  });

  test("se l'assistente non risponde la frase resta scritta e si riprova senza ridirla", () => {
    let there = false;
    const card = assistantCard("prenota Bianchi domani", [], where, { ask: () => there, open: () => {} });
    expect(card).toMatchObject({ tone: "error" });
    expect(card.text).toContain("prenota Bianchi domani");
    there = true;
    expect(card.actions[0].onClick()).toMatchObject({ tone: "ok" });
  });

  test("salute delle persone e telefoni non partono, nemmeno con un tocco o da un'altra ipotesi; gli allergeni di un piatto sì", () => {
    const asked = [];
    const assistant = { ask: (r) => { asked.push(r); return true; }, open: () => {} };
    for (const [said, others] of [
      ["prenota Bianchi domani alle 21, è allergico alle noci", []], ["aggiungi che le signore sono allergiche al latte", []], ["segna che una bambina è celiaca", []],
      ["cambia il telefono dei Rossi in 333 123 4567", []], ["prenota Bianchi, allegri che alle uova", ["prenota Bianchi, allergico alle uova"]],
    ]) {
      const card = otherRequestCard({ type: "assistant" }, said, others, where, assistant, dishes);
      expect(card, said).toMatchObject({ tone: "error" });
      expect(card.text).toContain(said);
      expect(card.actions, said).toBeUndefined();
    }
    otherRequestCard({ type: "unknown" }, "intolleranza lattosio", [], where, assistant, dishes).actions[0].onClick();
    expect(asked).toEqual([]);
    for (const said of ["che allergeni ha la caprese", "quali piatti sono senza glutine", "sposta i Rossi alle 21 e 30 del 14/08/2027"]) otherRequestCard({ type: "assistant" }, said, [], where, assistant, dishes);
    expect(asked).toHaveLength(3);
  });

  test("poche parole non capite: si passa solo con un tocco", () => {
    const asked = [];
    const card = otherRequestCard({ type: "unknown" }, "ehm", [], where, { ask: (r) => asked.push(r) > 0, open: () => {} }, dishes);
    expect(card.text).toContain("Non ho capito «ehm»");
    expect(asked).toEqual([]);
    card.actions[0].onClick();
    expect(asked).toHaveLength(1);
  });
});

test.describe("Ascoltare", () => {
  const result = (texts, isFinal = true, confidence = undefined) => Object.assign(texts.map((transcript) => ({ transcript, confidence })), { isFinal });
  // Un riconoscimento finto: si guida a mano.
  function fakeApi() {
    const made = [];
    class Api { constructor() { made.push(this); } start() { this.started = true; } stop() { this.stopped = true; } abort() { this.aborted = true; } }
    return { Api, made, hear: (...r) => made.at(-1).onresult({ results: r }), end: () => made.at(-1).onend() };
  }

  test("Chrome su Android ripete la frase: vale l'ultima; altrove i pezzi si uniscono", () => {
    const repeated = [result(["due"]), result(["due margherite"]), result(["due margherite e una birra"])];
    expect(readResults(repeated, { repeats: true }).text).toBe("due margherite e una birra");
    expect(readResults([result(["una margherita"], true, 0), result(["una margarita"], true, 0.9)], { repeats: true }).text).toBe("una margarita");
    expect(readResults([result(["due margherite"]), result(["due margherite"])]).text).toBe("due margherite due margherite");
    expect(readResults([result(["due di avola", "due diavola"]), result(["e una birra"])])).toMatchObject({ text: "due di avola e una birra", alternatives: ["due diavola e una birra"] });
  });

  test("tenendo premuto, una pausa non fa perdere il resto della frase", () => {
    const m = fakeApi();
    let end = null;
    const d = dictate({ Api: m.Api, onEnd: (r) => { end = r; } });
    m.hear(result(["due margherite"]));
    m.end(); // il telefono si è fermato da solo
    expect(end).toBeNull();
    expect(m.made).toHaveLength(2);
    m.hear(result(["e una birra", "e una bira"]));
    d.finish();
    m.end();
    expect(end).toEqual({ text: "due margherite e una birra", alternatives: ["due margherite e una bira"], error: "" });
  });

  test("dopo un tocco si ferma da sola a frase finita e non riparte", async () => {
    const m = fakeApi();
    let end = null;
    dictate({ Api: m.Api, alone: true, onEnd: (r) => { end = r; } });
    m.hear(result(["due margherite"]));
    await wait(900);
    expect(m.made[0].stopped).toBeUndefined();
    await wait(500);
    expect(m.made[0].stopped).toBe(true);
    m.end();
    expect(end.text).toBe("due margherite");
    expect(m.made).toHaveLength(1);
  });

  test("microfono bloccato: non insiste; annullato: non dice niente", () => {
    const m = fakeApi();
    let end = null;
    dictate({ Api: m.Api, onEnd: (r) => { end = r; } });
    m.made[0].onerror({ error: "not-allowed" });
    m.end();
    expect(end).toEqual({ text: "", alternatives: [], error: "not-allowed" });
    expect(m.made).toHaveLength(1);
    end = null;
    dictate({ Api: m.Api, onEnd: (r) => { end = r; } }).cancel();
    expect(m.made.at(-1).aborted).toBe(true);
    m.end();
    expect(end).toBeNull();
  });

  test("app Android, tenendo premuto: dopo una pausa si riprende una volta sola e niente resta acceso; app nascosta: non riparte", () => {
    // Il ponte vero (androidApp.js) con un telefono finto.
    const told = [];
    let receive = null;
    globalThis.window = { mdpAndroid: { addEventListener: (_, cb) => { receive = cb; }, postMessage: (m) => told.push(JSON.parse(m).type) } };
    const phone = (m) => receive({ data: JSON.stringify(m) });
    try {
      let end = null;
      const d = dictate({ Api: AndroidSpeech, onEnd: (r) => { end = r; } });
      phone({ type: "speech.result", text: "due margherite" });
      phone({ type: "speech.end" }); // una pausa, con il dito ancora premuto
      expect(end).toBeNull();
      expect(told).toEqual(["speech.start", "speech.start"]);
      phone({ type: "speech.result", text: "e una birra" });
      d.finish();
      phone({ type: "speech.end" });
      expect(end.text).toBe("due margherite e una birra");
      expect(told).toEqual(["speech.start", "speech.start", "speech.stop"]);

      for (const leave of [() => phone({ type: "speech.error", error: "aborted" }), () => { globalThis.document = { hidden: true }; }]) {
        told.length = 0;
        end = null;
        dictate({ Api: AndroidSpeech, onEnd: (r) => { end = r; } });
        phone({ type: "speech.result", text: "due margherite" });
        leave();
        phone({ type: "speech.end" });
        expect(end).toMatchObject({ text: "due margherite", error: "" });
        expect(told).toEqual(["speech.start"]);
      }
    } finally {
      delete globalThis.window;
      delete globalThis.document;
    }
  });

  test("app Android: le altre ipotesi arrivano come nel browser, e un'app vecchia senza ipotesi va bene uguale", () => {
    const speech = new AndroidSpeech();
    const heard = [];
    speech.onresult = (e) => heard.push(readResults(e.results));
    speech.hear({ text: "due di avola", alternatives: ["due diavola"] }, true);
    speech.hear({ text: "due diavola" }, true);
    expect(heard).toEqual([{ text: "due di avola", alternatives: ["due diavola"], final: true }, { text: "due diavola", alternatives: [], final: true }]);
  });
});
