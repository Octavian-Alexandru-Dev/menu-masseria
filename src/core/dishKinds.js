// Che cos'è una voce del menù (un vino, un primo, un dolce…): serve a proporre
// le cose giuste al tavolo (upsell.js). Lo sceglie il ristoratore in Gestione
// menù, per tutta la categoria (category.kind) o per il singolo piatto
// (item.kind, che vince). Un tipo nuovo è una voce di DISH_KINDS.
//
// Finché nessuno l'ha scelto si va a intuito dalle parole del nome e della
// categoria (GUESSES): un ripiego per i menù già salvati e per le righe
// scritte a mano, non il posto dove aggiungere i piatti di un locale.
//
// Puro: niente Firebase né React.
const fold = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export const DISH_KINDS = [
  { key: "antipasto", label: "Antipasto" },
  { key: "primo", label: "Primo" },
  { key: "secondo", label: "Secondo" },
  { key: "contorno", label: "Contorno" },
  { key: "dolce", label: "Dolce" },
  { key: "acqua", label: "Acqua", drink: true },
  { key: "vino", label: "Vino", drink: true },
  { key: "birra", label: "Birra", drink: true },
  { key: "bibita", label: "Bibita", drink: true },
  { key: "caffe", label: "Caffè", afterMeal: true },
  { key: "digestivo", label: "Digestivo", afterMeal: true },
  { key: "menu", label: "Menù a prezzo fisso", whole: true },
  { key: "bambini", label: "Per bambini", whole: true },
];
const BY_KEY = new Map(DISH_KINDS.map((k) => [k.key, k]));

export const DRINKS = DISH_KINDS.filter((k) => k.drink).map((k) => k.key);
export const isFoodKind = (key) => !BY_KEY.get(key)?.drink && !BY_KEY.get(key)?.afterMeal;
/** Una portata, che in un menù a prezzo fisso è di solito compresa (non le bevande, né un altro menù). */
export const isCourseKind = (key) => isFoodKind(key) && !BY_KEY.get(key)?.whole;
export const isDishKind = (key) => BY_KEY.has(key);
export const kindLabel = (key) => BY_KEY.get(key)?.label || "";

/** "Vino", "vino", "Menù a prezzo fisso" → la chiave; "" per toglierlo, null se non esiste. */
export function parseKind(text) {
  const wanted = fold(text).trim();
  if (!wanted) return "";
  return DISH_KINDS.find((k) => k.key === wanted || fold(k.label) === wanted)?.key || null;
}

// La prima che corrisponde vince. Dove si cerca: "name" il solo nome del
// piatto, "category" la sola categoria, "both" tutti e due.
const GUESSES = [
  ["bambini", "both", /\b(baby|bambin)/],
  ["menu", "name", /^menu\b/],
  ["menu", "category", /\bmenu\b/],
  ["acqua", "name", /\bacqua\b/],
  ["birra", "name", /\bbirr/],
  ["vino", "both", /\bvin[oi]\b|bollicin|spumant|prosecco|\bbrut\b/],
  ["bibita", "both", /bibit|bevand|drink|coca|fanta|sprite|chinotto|aranciat|\bsoda\b/],
  ["digestivo", "both", /digestiv|amar[oi]\b|liquor|grappa|limoncello/],
  ["caffe", "name", /caffe|espresso/],
  ["dolce", "both", /dolc|gelat|dessert|tartufo|torta|tiramis/],
  ["antipasto", "both", /antipast|tagliere|formagg|salum/],
  ["primo", "both", /\bprimi\b|\bprimo\b|pasta|scialatiell|pacchier|penne|risott|mezze maniche/],
  ["contorno", "both", /contorn|patat|insalat/],
];
const DEFAULT_KIND = "secondo";

/** Il tipo che si intuisce dai nomi, quando nessuno l'ha scelto. */
export function guessKind(item, category) {
  const name = fold(item?.name);
  const cat = fold(category?.name);
  const text = { name, category: cat, both: `${name} ${cat}` };
  return GUESSES.find(([, where, words]) => words.test(text[where]))?.[0] || DEFAULT_KIND;
}

export function kindOf(item, category) {
  return [item?.kind, category?.kind].find(isDishKind) || guessKind(item, category);
}
