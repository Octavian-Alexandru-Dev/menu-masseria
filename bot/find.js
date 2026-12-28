// Dal nome detto da una persona al piatto, alla categoria o al tavolo aperto.
// Più risultati o nessuno: un errore con i candidati, mai una scelta a caso.
import { tablesOf } from "../src/core/tables.js";
import { normalize, tableText } from "./text.js";

// Un piatto per nome, come lo dice un cameriere: senza accenti né trattini,
// singolare o plurale ("margherite" → Margherita, "acque frizzanti" →
// Acqua frizzante, "coca-cola" → Coca Cola), qualche sinonimo (gassata =
// frizzante). Prima il nome esatto, poi le stesse parole, poi "contiene".
const SYNONYMS = { gassata: "frizzante", gasata: "frizzante", gassate: "frizzante", liscia: "naturale", lisce: "naturale", cocacola: "coca cola", coke: "coca cola" };

const words = (t) => normalize(t).replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean)
  .flatMap((w) => (SYNONYMS[w] || w).split(" "))
  .map((w) => (w.length > 3 ? w.replace(/[aeiou]$/, "") : w));

const sameWords = (a, b) => a.length === b.length && a.every((w) => b.includes(w));

const hasWords = (q, d) => q.every((w) => d.some((x) => x === w || (w.length >= 3 && x.startsWith(w))));

export function findDish(ctx, dishes, text, where = "nel menù") {
  const n = normalize(text);
  if (!n) throw new ctx.ToolError("INVALID_INPUT", "Manca il nome di un piatto.");
  const pick = (list) => (list.length === 1 ? list[0] : null);
  const exact = dishes.filter((d) => normalize(d.item.name) === n);
  if (exact.length === 1) return exact[0];
  const q = words(text);
  const same = dishes.filter((d) => sameWords(q, words(d.item.name)));
  if (pick(same)) return same[0];
  const partial = dishes.filter((d) => hasWords(q, words(d.item.name)) || normalize(d.item.name).includes(n) || (n.length > 3 && n.includes(normalize(d.item.name))));
  if (pick(partial)) return partial[0];
  const pool = exact.length > 1 ? exact : same.length > 1 ? same : partial;
  const candidates = (pool.length ? pool : dishes).slice(0, 8).map((d) => ({ id: d.item.id, nome: d.item.name }));
  if (pool.length > 1) throw new ctx.ToolError("AMBIGUOUS", `Più piatti corrispondono a "${text}": quale?`, { candidates });
  throw new ctx.ToolError("NOT_FOUND", where === "nel menù"
    ? `Nessun piatto del menù corrisponde a "${text}". Se è un piatto della casa o di un menù concordato, dimmi il prezzo e lo metto fuori menù.`
    : `Nessun piatto "${text}" ${where}.`, { candidates });
}

export function findCategory(ctx, categories, text) {
  const t = String(text || "").trim();
  if (!t) throw new ctx.ToolError("INVALID_INPUT", "Manca la categoria.");
  const byId = categories.find((c) => c.id === t);
  if (byId) return byId;
  const n = normalize(t);
  const stem = (x) => words(x).join(" ");
  const exact = categories.filter((c) => normalize(c.name) === n || stem(c.name) === stem(t));
  if (exact.length === 1) return exact[0];
  const partial = categories.filter((c) => normalize(c.name).includes(n) || n.includes(normalize(c.name)));
  if (partial.length === 1) return partial[0];
  const candidates = (partial.length ? partial : categories).slice(0, 10).map((c) => ({ id: c.id, nome: c.name }));
  if (partial.length > 1) throw new ctx.ToolError("AMBIGUOUS", `Più categorie corrispondono a "${t}": quale?`, { candidates });
  throw new ctx.ToolError("NOT_FOUND", `Nessuna categoria "${t}" nel menù.`, { candidates });
}

// Tavolo aperto per numero o per nome (contiene, senza accenti).
export function findOpenTable(ctx, openOrders, { tavolo, nome }) {
  let list = [];
  if (Number.isInteger(tavolo) && tavolo >= 1) list = openOrders.filter((o) => tablesOf(o).includes(tavolo));
  else {
    const n = normalize(nome).replace(/^(tavolo|tav\.?)\s+/, "");
    list = openOrders.filter((o) => normalize(o.tableName) === n);
    if (!list.length) list = openOrders.filter((o) => n && normalize(o.tableName).includes(n));
  }
  const what = Number.isInteger(tavolo) ? `Il tavolo ${tavolo}` : `Il tavolo "${nome}"`;
  if (list.length === 0) {
    throw new ctx.ToolError("NOT_FOUND", `${what} non è aperto: posso aprirlo io (con i coperti) e mandare la comanda insieme.`, { candidates: openOrders.map((o) => ({ id: o.id, nome: tableText(o) })).slice(0, 8) });
  }
  if (list.length > 1) throw new ctx.ToolError("AMBIGUOUS", `Ci sono ${list.length} tavoli aperti che corrispondono: quale?`, { candidates: list.map((o) => ({ id: o.id, nome: tableText(o) })) });
  return list[0];
}
