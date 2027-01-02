// Quante frasi di sala capisce il telefono da solo: node scripts/misura-voce.js
// [un altro voiceCommands.js da confrontare]. Le frasi e cosa devono fare stanno in
// tests/fixtures/voicePhrases.js; nessuna rete, nessun modello.
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { CONTROL, MENU_NAMES, NOT_ON_MENU, OPEN_TABLES, PHRASES } from "../tests/fixtures/voicePhrases.js";

const file = process.argv[2] ? pathToFileURL(resolve(process.argv[2])).href : "../src/core/voiceCommands.js";
const voice = await import(file);
const dishes = MENU_NAMES.map((name, i) => ({ item: { id: `i${i}`, name }, category: { id: "c", name: "Tutto" } }));
const context = { dishes, openOrders: OPEN_TABLES };
function measure(title, phrases) {
  let good = 0;
  for (const p of phrases) {
    const heard = p.repeated ? (voice.understand ? p.repeated.at(-1) : p.repeated.join(" ")) : p.heard || p.said;
    const c = voice.understand ? voice.understand([heard, ...(p.others || [])], context).command : voice.parseVoiceCommand(heard, context);
    const got = c.type !== "dishes" ? c.type
      : c.lines.length === 0 && c.unclear.some((u) => u.choices.length) ? "chiede"
        : voice.spokenLinesText(c.lines) + (c.unclear.length ? ` + dubbi: ${c.unclear.map((u) => u.text).join(" / ")}` : "");
    const ok = got === p.expect && (!p.table || c.orderId === p.table);
    if (ok) good += 1;
    console.log(`${ok ? "✓" : "✗"} «${heard}»${ok ? "" : `\n    atteso: ${p.expect}\n    avuto:  ${got}`}`);
  }
  console.log(`\n${title}: ${good} su ${phrases.length}.\n`);
}
measure("Frasi", PHRASES);
measure("Controllo", CONTROL);
const wrong = NOT_ON_MENU.filter((name) => voice.parseDishes(`due ${name}`, dishes).lines.length > 0);
console.log(`Piatti che non ci sono, scambiati per altri: ${wrong.length} su ${NOT_ON_MENU.length}${wrong.length ? ` (${wrong.join(", ")})` : ""}.`);
