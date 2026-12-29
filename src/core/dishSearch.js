// Dal nome detto da una persona al piatto del menù. Le stesse regole per
// l'assistente (bot/find.js) e per i comandi a voce (voiceCommands.js):
// singolare o plurale ("margherite" → Margherita), qualche sinonimo (gassata =
// frizzante). Più risultati = si chiede quale, mai una scelta a caso. Puro.
import { fold } from "./text.js";

const SYNONYMS = { gassata: "frizzante", gasata: "frizzante", gassate: "frizzante", liscia: "naturale", lisce: "naturale", cocacola: "coca cola", coke: "coca cola" };

/** Le parole che contano, senza la vocale finale ("bistecche" e "bistecca" sono uguali). */
export const nameWords = (t) => fold(t).replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean)
  .flatMap((w) => (SYNONYMS[w] || w).split(" "))
  .map((w) => (w.length > 3 ? w.replace(/[aeiou]$/, "").replace(/([cg])h$/, "$1") : w));

export const sameWords = (a, b) => a.length === b.length && a.every((w) => b.includes(w));
export const hasWords = (q, d) => q.every((w) => d.some((x) => x === w || (w.length >= 3 && x.startsWith(w))));

/** Tutti i piatti ordinabili adesso, con la loro categoria: [{ item, category }]. */
export const orderableDishes = (menu) => (menu?.categories || []).flatMap((category) => (category.items || [])
  .filter((item) => item.visible !== false)
  .map((item) => ({ item, category })));
