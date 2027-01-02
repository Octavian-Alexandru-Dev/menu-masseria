// Storico del menù principale: le ultime 30 versioni, per tornare indietro dopo
// un errore o un backup sbagliato. Regole pure; i dati sono in menuHistoryData.js.
//
// Una versione è il menù com'era PRIMA di una modifica. Ogni «Salva» scrive
// subito, quindi le modifiche vicine contano come una sola: altrimenti una
// serata di ritocchi ai prezzi cancellerebbe la versione di ieri.
//
// I posti sono 30 e fissi (menuHistory/v00…v29): la versione nuova prende quello
// della più vecchia, nella stessa transazione che salva il menù. Così non serve
// nessuna pulizia. L'elenco sta a parte (menuHistory/index), leggero da aprire.
export const MAX_VERSIONS = 30;
export const GROUP_MINUTES = 10;

const SLOTS = Array.from({ length: MAX_VERSIONS }, (_, i) => `v${String(i).padStart(2, "0")}`);

const dishesOf = (menu) => (menu?.categories || []).flatMap((c) => c.items || []);

/** L'elenco salvato, dalla più recente; le voci rovinate si saltano. */
export function historyEntries(index) {
  return (Array.isArray(index?.entries) ? index.entries : [])
    .filter((e) => SLOTS.includes(e?.slot) && Number.isFinite(e.at))
    .sort((a, b) => b.at - a.at);
}

/**
 * La versione da conservare prima di scrivere `next` al posto di `current`.
 * reason: "edit" | "restore" (un ripristino si conserva sempre, perché cambia tutto).
 * → { entry, entries } oppure null se non serve.
 */
export function versionToKeep({ index, current, next, reason, now }) {
  if (!current || same(current, next)) return null;
  const entries = historyEntries(index);
  const last = entries[0];
  // Valore assoluto: un dispositivo con l'ora avanti non deve fermare lo storico.
  if (reason !== "restore" && last && Math.abs(now - last.at) < GROUP_MINUTES * 60_000) return null;
  const used = entries.map((e) => e.slot);
  const slot = SLOTS.find((s) => !used.includes(s)) || entries.at(-1).slot;
  const entry = { slot, at: now, reason, dishes: dishesOf(current).length };
  return { entry, entries: [entry, ...entries.filter((e) => e.slot !== slot)] };
}

/** Uguali nel contenuto, qualunque sia l'ordine dei campi. */
export function same(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => Object.hasOwn(b, k) && same(a[k], b[k]));
}

/** Cosa cambia per chi torna da `current` a `version`. */
export function compareMenus(version, current) {
  const then = new Map(dishesOf(version).map((d) => [d.id, d]));
  const now = new Map(dishesOf(current).map((d) => [d.id, d]));
  const both = [...then.values()].filter((d) => now.has(d.id)).map((d) => ({ then: d, now: now.get(d.id) }));
  const withoutPrice = (d) => ({ ...d, price: "" });
  const rest = (menu) => ({
    ...menu,
    categories: (menu?.categories || []).map((c) => ({ ...c, items: (c.items || []).map((d) => d.id).filter((id) => then.has(id) && now.has(id)) })),
  });
  return {
    back: [...then.values()].filter((d) => !now.has(d.id)).map((d) => d.name),
    gone: [...now.values()].filter((d) => !then.has(d.id)).map((d) => d.name),
    prices: both.filter((p) => p.then.price !== p.now.price).map((p) => ({ name: p.then.name, from: p.now.price, to: p.then.price })),
    edited: both.filter((p) => !same(withoutPrice(p.then), withoutPrice(p.now))).map((p) => p.then.name),
    other: !same(rest(version), rest(current)),
  };
}

const SHOWN = 5;
const some = (list) => (list.length > SHOWN ? `${list.slice(0, SHOWN).join(", ")} e altri ${list.length - SHOWN}` : list.join(", "));

/** Le differenze in parole, una riga ciascuna; vuoto = uguale a quello di adesso. */
export function describeChanges({ back, gone, prices, edited, other }) {
  return [
    back.length > 0 && `Tornano: ${some(back)}`,
    gone.length > 0 && `Spariscono: ${some(gone)}`,
    prices.length > 0 && `Prezzi: ${some(prices.map((p) => `${p.name} da ${p.from || "—"} a ${p.to || "—"}`))}`,
    edited.length > 0 && `Testi e opzioni: ${some(edited)}`,
    other && "Cambiano anche categorie, traduzioni o impostazioni",
  ].filter(Boolean);
}

/** «Oggi, 14:32», «Ieri, 09:10», «mercoledì 30 dicembre, 18:05». */
export function versionTime(at, now = new Date()) {
  const date = new Date(at);
  const time = date.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (date.toDateString() === now.toDateString()) return `Oggi, ${time}`;
  if (date.toDateString() === yesterday.toDateString()) return `Ieri, ${time}`;
  return `${date.toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" })}, ${time}`;
}
