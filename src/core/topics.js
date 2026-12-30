// Gli argomenti dell'app: con questi si raggruppano le segnalazioni e le cose
// da fare (roadmap.json), così si contano insieme. Puro. Un argomento nuovo è
// una voce qui. `words`: radici di parole che lo fanno riconoscere in un testo;
// `screens`: le schermate da cui arriva di solito.
export const TOPICS = [
  { key: "bookings", label: "Prenotazioni", icon: "calendar", words: ["prenot", "disdett", "calendario"], screens: ["reservations"] },
  { key: "printing", label: "Stampe", icon: "printer", words: ["stamp", "scontrin", "preconto", "carta"], screens: [] },
  { key: "tables", label: "Tavoli e sala", icon: "tables", words: ["tavol", "sala", "piantina", "sedi", "post"], screens: ["waiter", "floor"] },
  { key: "orders", label: "Comande", icon: "dishes", words: ["comand", "ordin", "cucina", "piatt", "sconto", "conto"], screens: [] },
  { key: "menu", label: "Menù", icon: "menu", words: ["menu", "prezz", "categori", "traduzion", "allergen"], screens: ["admin", "menu"] },
  { key: "staff", label: "Personale", icon: "people", words: ["turn", "ore", "timbr", "collegh", "colleg", "password", "accesso"], screens: ["staff"] },
  { key: "numbers", label: "Incassi e storico", icon: "chart", words: ["incass", "statistic", "storico", "vendut"], screens: ["stats", "history"] },
  { key: "assistant", label: "Assistente", icon: "sparkles", words: ["assistente", "voce", "whatsapp", "chat"], screens: [] },
  { key: "haccp", label: "HACCP", icon: "clipboard", words: ["haccp", "temperatur", "pulizi", "lott"], screens: [] },
  { key: "app", label: "App in generale", icon: "phone", words: ["lent", "blocc", "carica", "schermo", "aggiorn", "telefono", "cassa"], screens: [] },
];
export const OTHER_TOPIC = "app";

const plain = (text) => String(text || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
export const topicOf = (key) => TOPICS.find((topic) => topic.key === key) || TOPICS.find((topic) => topic.key === OTHER_TOPIC);

/** L'argomento più probabile: le parole del testo, se no la schermata da cui si scrive. Chi sviluppa lo può correggere. */
export function guessTopic(text, screen = "") {
  const words = plain(text).split(/[^a-z0-9]+/).filter(Boolean);
  const scored = TOPICS.map((topic) => ({ key: topic.key, score: words.filter((w) => topic.words.some((root) => (root.length < 4 ? w === root : w.startsWith(root)))).length }));
  const best = scored.reduce((a, b) => (b.score > a.score ? b : a));
  if (best.score > 0) return best.key;
  return TOPICS.find((topic) => topic.screens.includes(screen))?.key || OTHER_TOPIC;
}
