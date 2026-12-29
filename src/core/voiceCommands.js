// Comandi a voce in sala: dalla frase riconosciuta dal telefono all'azione,
// senza passare dall'assistente (niente rete, niente attesa). Capisce i
// piatti con quantità e note, il tavolo, le sezioni; quello che non capisce lo
// dice, e non sceglie mai a caso tra due piatti simili. Puro.
import { fold } from "./text.js";
import { hasWords, nameWords, sameWords } from "./dishSearch.js";
import { tablesOf } from "./tables.js";

const UNITS = { un: 1, uno: 1, una: 1, due: 2, tre: 3, quattro: 4, cinque: 5, sei: 6, sette: 7, otto: 8, nove: 9, dieci: 10, undici: 11, dodici: 12, tredici: 13, quattordici: 14, quindici: 15, sedici: 16, diciassette: 17, diciotto: 18, diciannove: 19 };
const TENS = { venti: 20, trenta: 30, quaranta: 40, cinquanta: 50, sessanta: 60, settanta: 70, ottanta: 80, novanta: 90 };
export const MAX_QUANTITY = 30;

/** "ventuno" → 21, "due" → 2, "12" → 12; null se non è un numero. */
export function numberWord(word) {
  if (/^\d{1,5}$/.test(word)) return Number(word);
  if (word in UNITS) return UNITS[word];
  for (const [ten, value] of Object.entries(TENS)) {
    if (word === ten) return value;
    const stem = ten.slice(0, -1);
    if (word.startsWith(stem)) {
      const unit = UNITS[word.slice(word.startsWith(ten) ? ten.length : stem.length)];
      if (unit && unit < 10) return value + unit;
    }
  }
  return null;
}

// Parole che non dicono quale piatto è.
const FILLERS = new Set(["aggiungi", "aggiungere", "aggiungimi", "metti", "mettere", "mettimi", "segna", "segnami", "segnare", "ordina", "ordinare", "porta", "portami", "manda", "voglio", "vorrei", "vogliono", "prendono", "prende", "mi", "ci", "poi", "allora", "ancora", "anche", "piu", "per", "favore", "grazie", "ok", "altro", "altra", "altri", "altre", "da", "bere", "mangiare", "porzione", "porzioni"]);
const LINKS = new Set(["e", "ed", "di", "del", "della", "dei", "delle", "al", "alla", "alle", "ai", "allo", "con", "il", "la", "le", "lo", "i", "gli", "in", "da", "a"]);
const NOTE_STARTS = new Set(["senza", "con", "poco", "poca", "pochi", "poche", "molto", "molta", "ben", "extra", "niente", "no", "allergico", "allergica", "allergia", "media", "sangue"]);
const LONGEST_NAME = 8;

export const VOICE_SECTIONS = [
  { key: "waiter", words: ["tavoli", "sala", "piantina"] },
  { key: "reservations", words: ["prenotazioni"] },
  { key: "history", words: ["storico"] },
  { key: "admin", words: ["menu"] },
  { key: "stats", words: ["statistiche"] },
];

const tokensOf = (text) => fold(text).replace(/['’]/g, " ").replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
const digits = (tokens) => tokens.map((w) => { const n = numberWord(w); return n === null ? w : String(n); });

// Una lettera sbagliata nelle parole lunghe: il riconoscimento della voce scrive a orecchio.
function nearly(a, b) {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i += 1;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
}

function matching(index, words) {
  if (words.length === 0) return [];
  const same = index.filter((d) => sameWords(words, d.words));
  if (same.length) return same;
  const has = index.filter((d) => hasWords(words, d.words));
  return has.length ? has : index.filter((d) => words.every((w) => d.words.some((x) => nearly(w, x))));
}

const numberedWords = (name) => nameWords(digits(tokensOf(name)).join(" ")).filter((w) => !LINKS.has(w));

// Il pezzo più lungo da `at` che sta nel nome di almeno un piatto.
function longestDish(index, tokens, at) {
  for (let len = Math.min(LONGEST_NAME, tokens.length - at); len > 0; len -= 1) {
    const span = tokens.slice(at, at + len);
    if (LINKS.has(span[0]) || LINKS.has(span[len - 1])) continue;
    const found = matching(index, nameWords(span.join(" ")).filter((w) => !LINKS.has(w)));
    if (found.length) return { found, len, text: span.join(" ") };
  }
  return null;
}

/** Le righe di una comanda detta a voce. → { lines: [{ item, category, quantity, notes }], unclear: [{ text, quantity, notes, choices }] } */
export function parseDishes(text, dishes) {
  const index = dishes.map((d) => ({ ...d, words: numberedWords(d.item.name) }));
  const tokens = digits(tokensOf(text));
  const lines = [];
  const unclear = [];
  let unknown = [];
  const flush = () => { if (unknown.length) unclear.push({ text: unknown.join(" "), quantity: 1, notes: "", choices: [] }); unknown = []; };
  let i = 0;
  while (i < tokens.length) {
    if (FILLERS.has(tokens[i]) || LINKS.has(tokens[i])) { i += 1; continue; }
    // "4 formaggi" è un nome, "4 margherite" una quantità: prima si prova il nome intero.
    const number = /^\d+$/.test(tokens[i]) ? Number(tokens[i]) : null;
    let quantity = 1;
    let start = i;
    let hit = longestDish(index, tokens, i);
    if (number !== null && !(hit && hit.len > 1)) {
      quantity = number;
      start = i + 1;
      while (start < tokens.length && (FILLERS.has(tokens[start]) || LINKS.has(tokens[start]))) start += 1;
      hit = longestDish(index, tokens, start);
    }
    if (!hit || quantity < 1 || quantity > MAX_QUANTITY) { unknown.push(tokens[i]); i += 1; continue; }
    flush();
    i = start + hit.len;
    let notes = "";
    if (NOTE_STARTS.has(tokens[i]) || (LINKS.has(tokens[i]) && tokens[i + 1] === "sangue")) {
      const from = i;
      while (i < tokens.length && !/^\d+$/.test(tokens[i])) i += 1;
      let to = i;
      while (to > from && LINKS.has(tokens[to - 1])) to -= 1;
      notes = tokens.slice(from, to).join(" ");
    }
    if (hit.found.length === 1) lines.push({ item: hit.found[0].item, category: hit.found[0].category, quantity, notes });
    else unclear.push({ text: hit.text, quantity, notes, choices: hit.found.slice(0, 6).map(({ item, category }) => ({ item, category })) });
  }
  flush();
  return { lines, unclear };
}

/**
 * openOrders: i tavoli aperti · inTable: si è già dentro una comanda.
 * → { type: "dishes", orderId, tableNumber, lines, unclear }  (orderId null = tavolo non aperto, o non detto)
 *   { type: "open", orderId } · { type: "new", tableNumber, adults } · { type: "section", key }
 *   { type: "send" } · { type: "receipt" } · { type: "undo" } · { type: "unknown" }
 */
export function parseVoiceCommand(text, { dishes, openOrders = [], inTable = false }) {
  const said = digits(tokensOf(text)).join(" ");
  if (!said) return { type: "unknown" };
  if (/^(annulla|torna indietro|no annulla|cancella)$/.test(said)) return { type: "undo" };
  if (/^(invia|manda|conferma)( (la|in|alla|comanda|cucina|ordine|tutto|l))*$/.test(said)) return { type: "send" };
  if (/^(fai |stampa |apri )?(il |lo )?(preconto|conto|scontrino)$/.test(said)) return { type: "receipt" };

  const section = VOICE_SECTIONS.find((s) => new RegExp(`^((apri|vai|mostra|mostrami|torna|fammi vedere)( (a|ai|al|alle|allo|nel|nelle|i|il|le|lo|la|in))* )?(${s.words.join("|")})$`).test(said));
  if (section) return { type: "section", key: section.key };

  const table = /(?:^| )tavolo (\d{1,5})(?: |$)/.exec(said);
  const tableNumber = table ? Number(table[1]) : null;
  const open = tableNumber === null ? null : openOrders.find((o) => tablesOf(o).includes(tableNumber)) || null;

  const people = /(?:^| )(?:per|da|siamo|sono|in) (\d{1,3})(?: (?:persone|coperti|adulti|posti))?$/.exec(said);
  if (/^(nuovo tavolo|apri (un )?(nuovo )?tavolo)( |$)/.test(said) && (people || said.startsWith("nuovo"))) {
    if (open) return { type: "open", orderId: open.id };
    return { type: "new", tableNumber, adults: people ? Number(people[1]) : null };
  }

  const rest = table ? said.replace(/(^| )(?:(?:al|sul|per il|del|nel|il|apri|vai|a) )*tavolo \d{1,5}(?= |$)/, " ").trim() : said;
  if (table && (!rest || /^(apri|vai|mostra)$/.test(rest))) return open ? { type: "open", orderId: open.id } : { type: "new", tableNumber, adults: null };

  const { lines, unclear } = parseDishes(rest, dishes);
  if (lines.length === 0 && !unclear.some((u) => u.choices.length)) return { type: "unknown" };
  return { type: "dishes", orderId: open?.id || null, tableNumber: inTable && !table ? null : tableNumber, lines, unclear };
}

/** "2 Margherita (senza cipolla), 1 Coca Cola" */
export const spokenLinesText = (lines) => lines.map((l) => `${l.quantity} ${l.item.name}${l.notes ? ` (${l.notes})` : ""}`).join(", ");
