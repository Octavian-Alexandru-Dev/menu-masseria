// Comandi a voce in sala: dalla frase riconosciuta dal telefono all'azione,
// senza passare dall'assistente (niente rete, niente attesa). Capisce i
// piatti con quantità e note, il tavolo, le sezioni; quello che non capisce lo
// dice, e non sceglie mai a caso tra due piatti simili. Una richiesta che non è
// un comando di sala (spostare, prenotare, togliere, due tavoli insieme…) è
// dell'assistente: la si passa intera, senza farne un pezzo. Puro.
import { fold } from "./text.js";
import { hasWords, nameWords, sameWords } from "./dishSearch.js";
import { closestNames, soundIndex } from "./soundMatch.js";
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
const NOTE_ONLY = new Set(["senza", "niente", "no", "extra", "allergico", "allergica", "allergia"]); // mai dentro un nome storpiato
const toShare = (tokens, i) => tokens[i] === "da" && tokens[i + 1] === "dividere"; // «da dividere» è una nota del piatto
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

// Nessun nome scritto così: il pezzo da `at` che suona più vicino a un piatto.
function soundingDish(index, tokens, at) {
  let best = null;
  for (let len = Math.min(LONGEST_NAME, tokens.length - at); len > 0; len -= 1) {
    const span = tokens.slice(at, at + len);
    if (LINKS.has(span[len - 1]) || span.slice(1).some((w) => /^\d+$/.test(w) || NOTE_ONLY.has(w))) continue;
    const near = closestNames(span.join(" "), index.sounds);
    // Dal pezzo più lungo: il primo sicuro vale, così non avanza mezzo nome.
    if (near.sure !== null) return { found: [index[near.sure]], sure: true, len, text: span.join(" "), score: near.score };
    if (near.maybe.length && (!best || near.score > best.score)) best = { found: near.maybe.map((n) => index[n]), sure: false, len, text: span.join(" "), score: near.score };
  }
  return best;
}

// «vino bianco della casa»: tre pezzi di nomi diversi, detti di seguito senza
// un numero né una «e», sono un nome solo che nel menù non c'è.
const AND = new Set(["e", "ed"]);
const isPiece = (hit) => numberedWords(hit.text).length < Math.min(...hit.found.map((d) => d.words.length));

/** Le righe di una comanda detta a voce. → { lines: [{ item, category, quantity, notes }], unclear: [{ text, quantity, notes, choices }] } */
export function parseDishes(text, dishes) {
  const index = dishes.map((d) => ({ ...d, words: numberedWords(d.item.name) }));
  index.sounds = soundIndex(dishes.map((d) => d.item.name));
  const tokens = digits(tokensOf(text));
  const lines = [];
  const unclear = [];
  let unknown = [];
  const flush = () => { if (unknown.length) unclear.push({ text: unknown.join(" "), quantity: 1, notes: "", choices: [] }); unknown = []; };
  let before = null; // l'ultimo piatto preso, se era solo un pezzo di nome: { from, end, hit, quantity, asked }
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
    // Scritto storpiato: si prova il suono, anche dove le lettere danno solo un pezzo («tira mi su»).
    if (!hit || hit.len < 3) {
      const at = number !== null && start === i ? i + 1 : start;
      const sound = soundingDish(index, tokens, at);
      if (sound && (!hit || (sound.sure && sound.len > hit.len))) { hit = sound; start = at; quantity = number ?? 1; }
    }
    if (!hit || quantity < 1 || quantity > MAX_QUANTITY) { unknown.push(tokens[i]); i += 1; continue; }
    flush();
    const piece = isPiece(hit);
    if (piece && before && number === null && tokens.slice(before.end, start).every((w) => LINKS.has(w) && !AND.has(w))) {
      if (before.asked) unclear.pop(); else lines.pop();
      const found = [...new Set([...before.hit.found, ...hit.found])];
      i = start + hit.len;
      before = { end: i, hit: { text: tokens.slice(before.from, i).join(" "), found }, from: before.from, quantity: before.quantity, asked: true };
      unclear.push({ text: before.hit.text, quantity: before.quantity, notes: "", choices: found.slice(0, 6).map(({ item, category }) => ({ item, category })) });
      continue;
    }
    i = start + hit.len;
    let notes = "";
    if (NOTE_STARTS.has(tokens[i]) || toShare(tokens, i) || (LINKS.has(tokens[i]) && tokens[i + 1] === "sangue")) {
      const from = i;
      while (i < tokens.length && !/^\d+$/.test(tokens[i])) i += 1;
      let to = i;
      while (to > from && LINKS.has(tokens[to - 1])) to -= 1;
      notes = tokens.slice(from, to).join(" ");
    }
    if (hit.found.length === 1 && hit.sure !== false) lines.push({ item: hit.found[0].item, category: hit.found[0].category, quantity, notes });
    else unclear.push({ text: hit.text, quantity, notes, choices: hit.found.slice(0, 6).map(({ item, category }) => ({ item, category })) });
    before = piece && !notes ? { from: start, end: i, hit, quantity, asked: !(hit.found.length === 1 && hit.sure !== false) } : null;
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

// Parole di un lavoro che qui non si fa: non sono piatti, e prenderne solo un
// pezzo farebbe danni («togli una margherita» ne aggiungerebbe una).
const OTHER_WORK = new RegExp(`(?:^| )(?:${[
  "prenot(?!azioni)\\w*", "spost\\w*", "cambi\\w*", "modific\\w*", "corregg\\w*", "disdi\\w*", "disdett\\w*", "togli\\w*", "toglier\\w*", "leva\\w*", "elimin\\w*", "rimuov\\w*", "cancell\\w*", "annull\\w*",
  "unisc\\w*", "divid\\w*", "scont[oi]", "offr\\w*", "offert\\w*", "omaggio", "prezz[oi]", "cost(?:a|ano|ava|avano|o|i)", "incass\\w*", "vendut\\w*", "finit[oaie]", "esaurit\\w*", "terminat\\w*", "tornat[oaie]",
  "gradi", "temperatur\\w*", "pulit[oaie]", "lott[oi]", "scad\\w*", "ricord\\w*", "avvis\\w*", "propon\\w*", "consigli\\w*", "allergen\\w*", "ieri", "domani", "dopodomani", "stasera", "settimana",
].join("|")})(?= |$)`);
const QUESTION = /^(?:e )?(?:mi (?:dici|sai dire) )?(?:chi|cosa|che|quale|quali|quanto|quanta|quanti|quante|quando|dove|come|perche)(?: |$)/;
const LEFT_OVER = 3; // parole non capite: sotto è un piatto che non c'è, da qui è una richiesta diversa
const ENOUGH_WORDS = 3; // parole di una frase mai capita: sotto è rumore

// Una parola che sta nel nome di un piatto capito è quel piatto, non un lavoro.
function otherWork(said, command) {
  const names = new Set((command.lines || []).flatMap((l) => tokensOf(l.item.name)));
  return OTHER_WORK.test(said.replace(/(^| )(?:da dividere|temperatura ambiente)(?= |$)/g, " ").split(" ").filter((w) => w && !names.has(w)).join(" "));
}

/** La frase è per l'assistente? → true se qui se ne farebbe solo un pezzo, o niente. */
export function needsAssistant(text, command) {
  const said = digits(tokensOf(text)).join(" ");
  const count = said ? said.split(" ").length : 0;
  if (["send", "receipt", "undo", "section", "open"].includes(command.type)) return false;
  if (command.type === "unknown") return count >= ENOUGH_WORDS;
  if (otherWork(said, command) || QUESTION.test(said)) return true;
  if (new Set([...said.matchAll(/(?:^| )tavolo (\d{1,5})(?= |$)/g)].map((m) => m[1])).size > 1) return true;
  if (command.type !== "dishes") return false;
  return command.unclear.filter((u) => !u.choices.length).flatMap((u) => u.text.split(" ")).length >= LEFT_OVER;
}

// Quanto resta in dubbio in un comando: meno è meglio.
const doubts = (c) => (c.type === "unknown" ? 100
  : c.type !== "dishes" ? 0
    : c.unclear.reduce((n, u) => n + (u.choices.length ? 1 : 2 * u.text.split(" ").length), 0));

/**
 * Le ipotesi del telefono, la più probabile prima → { heard, command }: quella che
 * ha più senso con il menù e i tavoli di adesso. A parità vale la prima: le
 * quantità non si scelgono. command.type può essere "assistant".
 */
export function understand(texts, context) {
  const tries = texts.filter((t) => String(t || "").trim()).map((heard) => ({ heard, command: parseVoiceCommand(heard, context) }));
  if (tries.length === 0) return { heard: "", command: { type: "unknown" } };
  // La prima ipotesi è già una richiesta diversa: un'altra non deve farla sembrare una comanda.
  if (tries[0].command.type !== "unknown" && needsAssistant(tries[0].heard, tries[0].command) && otherWork(digits(tokensOf(tries[0].heard)).join(" "), tries[0].command)) return { heard: tries[0].heard, command: { type: "assistant" } };
  const best = tries.reduce((a, b) => (doubts(b.command) < doubts(a.command) ? b : a));
  return needsAssistant(best.heard, best.command) ? { heard: tries[0].heard, command: { type: "assistant" } } : best;
}

// Salute di una persona (non gli allergeni di un piatto) e numeri di telefono:
// all'assistente, che è un servizio esterno, non si mandano (docs/legale.md, 3.1).
const PRIVATE = /(?<!\p{L})(allergic[oaihe]+|allergi[ae]|intolleran\p{L}*|celiac\p{L}*|diabetic\p{L}*|diabete|incinta|gravidanza|malat\p{L}*)(?!\p{L})|(\d[ .-]{0,2}){7,}/iu;

/** true se la frase parla della salute di qualcuno o contiene un telefono. */
export const hasPrivateData = (text) => PRIVATE.test(String(text || ""));

/** "2 Margherita (senza cipolla), 1 Coca Cola" */
export const spokenLinesText = (lines) => lines.map((l) => `${l.quantity} ${l.item.name}${l.notes ? ` (${l.notes})` : ""}`).join(", ");
