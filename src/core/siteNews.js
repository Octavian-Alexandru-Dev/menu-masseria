// Novità sul sito (collezione news, vedi docs/data-model.md): comunicazioni,
// offerte e serate speciali (Pasqua, Pasquetta, Natale, Capodanno…) che il
// proprietario o un amministratore pubblica e che la landing
// (landing/src/scripts/news.js) mostra nella sezione "In evidenza".
//
// Modulo puro (niente Firebase né React): lo usano l'app (siteNewsData.js,
// MenuSettings.jsx > Novità sul sito), l'assistente (bot/plugin.js) e la
// landing, così le regole su cosa è visibile e quando stanno in un posto solo.

export const NEWS_KINDS = [
  { value: "event", label: "Serata" },
  { value: "offer", label: "Offerta" },
  { value: "news", label: "Avviso" },
];
export const NEWS_KIND_VALUES = NEWS_KINDS.map((k) => k.value);
export const newsKindLabel = (kind) => NEWS_KINDS.find((k) => k.value === kind)?.label || "Avviso";

export const NEWS_TITLE_MAX = 80;
export const NEWS_TEXT_MAX = 400;
export const NEWS_PRICE_MAX = 40;
// Quante novità mostra la landing al massimo (le altre restano in attesa).
export const NEWS_ON_SITE_MAX = 4;

// Campi scritti dall'app e dall'assistente (firestore.rules li controlla).
export const NEWS_FIELDS = [
  "kind", "title", "text", "eventDate", "price", "showFrom", "showUntil", "published",
  "createdAt", "updatedAt", "createdBy", "updatedBy", "via", "conversationId",
];

const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const isDay = (v) => typeof v === "string" && DAY.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

/** Il giorno `days` giorni dopo `day` (AAAA-MM-GG). */
export function addDays(day, days) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Controlla e normalizza i campi scritti da chi pubblica. Restituisce
 * { values, errors }: errors è un elenco di frasi (vuoto se tutto va bene).
 * Regole: titolo obbligatorio; una serata ha la sua data; "visibile fino al"
 * non prima di "visibile dal"; per una serata, se manca, la fine è il giorno
 * della serata stessa (il giorno dopo non ha più senso mostrarla).
 */
export function normalizeNews(input = {}) {
  const errors = [];
  const kind = NEWS_KIND_VALUES.includes(input.kind) ? input.kind : "news";
  const title = String(input.title || "").trim().replace(/\s+/g, " ");
  const text = String(input.text || "").trim();
  const price = String(input.price || "").trim();
  const eventDate = kind === "event" ? String(input.eventDate || "").trim() || null : null;
  const showFrom = String(input.showFrom || "").trim() || null;
  let showUntil = String(input.showUntil || "").trim() || null;
  if (kind === "event" && !showUntil && eventDate) showUntil = eventDate;

  if (!title) errors.push("Scrivi un titolo.");
  if (title.length > NEWS_TITLE_MAX) errors.push(`Il titolo è troppo lungo (al massimo ${NEWS_TITLE_MAX} caratteri).`);
  if (text.length > NEWS_TEXT_MAX) errors.push(`Il testo è troppo lungo (al massimo ${NEWS_TEXT_MAX} caratteri).`);
  if (price.length > NEWS_PRICE_MAX) errors.push(`Il prezzo è troppo lungo (al massimo ${NEWS_PRICE_MAX} caratteri).`);
  if (kind === "event" && !eventDate) errors.push("Scegli la data della serata.");
  if (eventDate && !isDay(eventDate)) errors.push("La data della serata non è valida.");
  if (showFrom && !isDay(showFrom)) errors.push("La data di inizio non è valida.");
  if (showUntil && !isDay(showUntil)) errors.push("La data di fine non è valida.");
  if (showFrom && showUntil && isDay(showFrom) && isDay(showUntil) && showUntil < showFrom) errors.push("La fine viene prima dell'inizio.");

  return {
    values: { kind, title, text, eventDate, price, showFrom, showUntil, published: input.published !== false },
    errors,
  };
}

/**
 * Il documento completo di una novità nuova: i campi controllati più chi e
 * quando. In modifica si scrivono tutti tranne createdAt e createdBy.
 */
export function buildNewsDoc(values, { uid, name, via = null, conversationId = null }, serverTime) {
  const by = { uid, name: name || "" };
  return {
    ...values,
    createdAt: serverTime,
    createdBy: by,
    updatedAt: serverTime,
    updatedBy: by,
    via: via || null,
    conversationId: via ? conversationId || null : null,
  };
}

/**
 * Dove sta una novità rispetto al giorno `today` (AAAA-MM-GG, fuso del
 * locale): "draft" (non pubblicata), "scheduled" (pubblicata, comparirà),
 * "live" (sul sito adesso), "expired" (finita).
 */
export function newsStatus(item, today) {
  if (!item || item.published === false) return "draft";
  if (item.showUntil && item.showUntil < today) return "expired";
  if (item.showFrom && item.showFrom > today) return "scheduled";
  return "live";
}

export const NEWS_STATUS_LABEL = { draft: "Non pubblicata", scheduled: "Programmata", live: "Sul sito ora", expired: "Finita" };

// Prima le serate (la più vicina in cima), poi offerte e avvisi, i più
// recenti prima.
function siteOrder(a, b) {
  const ae = a.kind === "event" && a.eventDate, be = b.kind === "event" && b.eventDate;
  if (ae && be) return a.eventDate.localeCompare(b.eventDate);
  if (ae) return -1;
  if (be) return 1;
  return String(b.showFrom || "").localeCompare(String(a.showFrom || "")) || String(a.title).localeCompare(String(b.title));
}

/** Le novità da mostrare sul sito il giorno `today`, già in ordine. */
export function newsOnSite(items, today, max = NEWS_ON_SITE_MAX) {
  return (items || []).filter((n) => newsStatus(n, today) === "live").sort(siteOrder).slice(0, max);
}

/** Tutte, per chi le gestisce: sul sito, programmate, non pubblicate, finite. */
export function newsForStaff(items, today) {
  const rank = { live: 0, scheduled: 1, draft: 2, expired: 3 };
  return [...(items || [])].sort((a, b) => rank[newsStatus(a, today)] - rank[newsStatus(b, today)] || siteOrder(a, b));
}

const dayLabel = (day) => (day ? day.split("-").reverse().join("/") : "");
/** "Serata del 31/12/2026, sul sito dal 20/12/2026": quando si vede, in parole. */
export function newsWhen(item) {
  const parts = [];
  if (item.kind === "event" && item.eventDate) parts.push(`Serata del ${dayLabel(item.eventDate)}`);
  if (item.showFrom && item.showUntil) parts.push(`sul sito dal ${dayLabel(item.showFrom)} al ${dayLabel(item.showUntil)}`);
  else if (item.showFrom) parts.push(`sul sito dal ${dayLabel(item.showFrom)}`);
  else if (item.showUntil) parts.push(`sul sito fino al ${dayLabel(item.showUntil)}`);
  return parts.join(", ");
}

/** Il modulo vuoto di una novità nuova. */
export const emptyNews = (today) => ({ kind: "event", title: "", text: "", eventDate: "", price: "", showFrom: today, showUntil: "", published: true });
