// Proposte al tavolo (per l'assistente, e riusabili dall'app): cosa
// proporre a chi ordina, con i dati del menù e niente a memoria.
//
// - Bevande abbinate ai piatti: acqua, vino (scelto dalle descrizioni della
//   Carta dei vini: "Perfetto con primi piatti…", "ideale con carni rosse…"),
//   vino della casa, bibite e birre, tutte insieme.
// - La linea della casa: il Menù completo per tutti gli adulti, il menù
//   bambini per i bambini.
// - Menù concordato: se la prenotazione del gruppo lo dice nelle note, quello
//   vale e il Menù completo non si propone.
//
// Puro: niente Firebase né React (lo verifica tests/bot-contract.spec.js).
import { parsePriceToCents } from "./money.js";

const fold = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const euro = (price) => {
  const cents = parsePriceToCents(price);
  return cents > 0 ? `€ ${price}` : String(price || "");
};

// Tipo di voce dal nome suo e della categoria.
export function kindOf(item, category) {
  const n = fold(item?.name);
  const c = fold(category?.name);
  const both = `${n} ${c}`;
  if (/\b(baby|bambin)/.test(both)) return "bambini";
  if (/^men[uù]\b/.test(n) || /\bmen[uù]\b/.test(c)) return "menu";
  if (/\bacqua\b/.test(n)) return "acqua";
  if (/\bbirr/.test(n)) return "birra";
  if (/\bvin[oi]\b|bollicin|spumant|prosecco|\bbrut\b/.test(both)) return "vino";
  if (/bibit|bevand|drink|coca|fanta|sprite|chinotto|aranciat|\bsoda\b/.test(both)) return "bibita";
  if (/digestiv|amar[oi]\b|liquor|grappa|limoncello/.test(both)) return "digestivo";
  if (/caffe|espresso/.test(n)) return "caffe";
  if (/dolc|gelat|dessert|tartufo|torta|tiramis/.test(both)) return "dolce";
  if (/antipast|tagliere|formagg|salum/.test(both)) return "antipasto";
  if (/\bprimi\b|\bprimo\b|pasta|scialatiell|pacchier|penne|risott|mezze maniche/.test(both)) return "primo";
  if (/contorn|patat|insalat/.test(both)) return "contorno";
  return "secondo";
}

export const DRINKS = ["acqua", "birra", "vino", "bibita"];

// Voci ordinabili: visibili, nelle categorie visibili (anche "solo staff").
export function menuEntries(menu) {
  return (menu?.categories || [])
    .filter((c) => c.visible !== false)
    .flatMap((c) => (c.items || []).filter((i) => i.visible !== false).map((item) => ({ item, category: c, kind: kindOf(item, c) })));
}

// Parole delle descrizioni dei vini per portata.
const PAIRING_WORDS = {
  antipasto: ["antipast", "formagg", "salum", "aperitiv"],
  primo: ["primi", "primo", "pasta", "ragu"],
  secondo: ["carn", "grigli", "arrost", "brace", "selvaggin"],
  dolce: ["dolc", "dessert", "pasticc"],
};

// Frase della descrizione che spiega l'abbinamento (la prima che cita una
// delle parole), altrimenti l'inizio della descrizione.
function why(description, words) {
  const text = String(description || "").replace(/\s+/g, " ").trim();
  const sentences = text.split(/(?<=[.!?])\s+/);
  return (sentences.find((s) => words.some((w) => fold(s).includes(w))) || sentences[0] || "").slice(0, 140);
}

// Bevande da proporre insieme per questi piatti (righe o voci del menù).
export function drinkPairings(menu, foodKinds = []) {
  const entries = menuEntries(menu).filter((e) => !e.item.staffOnly);
  const courses = [...new Set(foodKinds.filter((k) => PAIRING_WORDS[k]))];
  const words = courses.flatMap((k) => PAIRING_WORDS[k]);
  const house = (e) => /della casa/.test(fold(e.item.name));
  const wines = entries.filter((e) => e.kind === "vino" && !house(e) && parsePriceToCents(e.item.price) > 0)
    .map((e) => {
      const d = fold(e.item.description);
      const score = courses.filter((k) => PAIRING_WORDS[k].some((w) => d.includes(w))).length;
      return { e, score };
    })
    .filter((x) => x.score > 0 || !courses.length)
    .sort((a, b) => b.score - a.score || parsePriceToCents(a.e.item.price) - parsePriceToCents(b.e.item.price))
    .slice(0, 3)
    .map(({ e }) => ({ nome: e.item.name, prezzo: euro(e.item.price), perche: why(e.item.description, words) }));
  const list = (kind, max = 4) => entries.filter((e) => e.kind === kind).slice(0, max).map((e) => ({ nome: e.item.name, prezzo: euro(e.item.price) }));
  return {
    portate: courses,
    acqua: list("acqua", 2),
    vini: wines,
    vinoDellaCasa: entries.filter((e) => e.kind === "vino" && house(e)).map((e) => ({ nome: e.item.name, prezzo: euro(e.item.price) })),
    bibite: list("bibita", 4),
    birre: list("birra", 2),
  };
}

const setMenuInfo = (e) => ({ nome: e.item.name.trim(), prezzo: euro(e.item.price), comprende: String(e.item.description || "").trim() });

// Note di una prenotazione che parlano di un menù già concordato.
export const agreedMenuNote = (notes) => (/men[uù]|concordat|a (persona|testa)|€|euro/i.test(String(notes || "")) ? String(notes).trim() : null);

// Cosa proporre per un tavolo: lines = tutte le righe del tavolo (già
// mandate + nuove), adults/children dai coperti, booking = prenotazione di
// oggi (le note possono dire il menù concordato). null se non c'è niente.
export function tableSuggestions({ menu, lines = [], adults = 0, children = 0, booking = null }) {
  const entries = menuEntries(menu);
  const byId = new Map(entries.map((e) => [e.item.id, e]));
  // Righe fuori menù: il tipo dal solo nome (la categoria "Fuori menù" non
  // le rende un menù); "Menù concordato" conta come menù.
  const kindOfLine = (l) => byId.get(l.menuItemId)?.kind || (l.menuItemId ? "secondo" : kindOf({ name: l.name }, { name: "" }));
  const count = (kind) => lines.filter((l) => kindOfLine(l) === kind).reduce((s, l) => s + (l.quantity || 0), 0);
  const food = lines.map(kindOfLine).filter((k) => !DRINKS.includes(k) && !["digestivo", "caffe"].includes(k));
  const out = {};

  const agreed = agreedMenuNote(booking?.notes);
  if (agreed) out.menuConcordato = { note: agreed, persone: (booking.covers?.adults || 0) + (booking.covers?.children || 0) };

  // La linea della casa: Menù completo per tutti (se non c'è un concordato).
  const setMenus = entries.filter((e) => e.kind === "menu" && !e.item.staffOnly && parsePriceToCents(e.item.price) > 0);
  const main = setMenus.find((e) => /complet/.test(fold(e.item.name))) || setMenus[0];
  const sets = count("menu");
  if (!agreed && main && adults > sets) {
    out.menuCompleto = { ...setMenuInfo(main), daProporre: adults - sets, alternative: setMenus.filter((e) => e !== main).map(setMenuInfo) };
  }
  // Bambini: il loro menù.
  const baby = entries.filter((e) => e.kind === "bambini" && /^men[uù]/.test(fold(e.item.name)));
  const babyMain = baby.find((e) => /complet/.test(fold(e.item.name))) || baby[0];
  const babies = lines.filter((l) => kindOfLine(l) === "bambini" && /^men[uù]/.test(fold(l.name))).reduce((s, l) => s + (l.quantity || 0), 0);
  if (!agreed && babyMain && children > babies) out.menuBambini = { ...setMenuInfo(babyMain), daProporre: children - babies };

  // Bevande: nessuna in comanda → tutte insieme; niente vino → solo i vini.
  const drinks = DRINKS.reduce((s, k) => s + count(k), 0);
  const kinds = food.length ? food : main ? ["antipasto", "primo", "secondo"] : [];
  if (drinks === 0) out.bevande = drinkPairings(menu, kinds);
  else if (count("vino") === 0 && food.length) out.vino = drinkPairings(menu, kinds).vini;
  return Object.keys(out).length ? out : null;
}
