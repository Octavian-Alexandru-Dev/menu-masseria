// Stile e personalizzazione grafica dello scontrino non fiscale (preconto).
// Salvato nel documento del menù (`menu.receiptStyle`, così viaggia anche col
// backup JSON) e fotografato sul job di stampa al momento di «Stampa»
// (printJobs.js > buildReceiptPayload). Funzioni pure: nessun DOM, Firebase o React.

export const RECEIPT_PRESETS = [
  { key: "classic", label: "Essenziale", description: "Pulito e diretto, con filetti semplici" },
  { key: "bottega", label: "Xilografia", description: "Divisori incisi a 1-bit in stile tipografico" },
  { key: "locanda", label: "Locanda storica", description: "Intestazione incorniciata e riquadro sul totale" },
];

export const RECEIPT_STAMPS = [
  { key: "none", label: "Nessuna" },
  { key: "olive", label: "Ramo d'ulivo" },
  { key: "wheat", label: "Spiga di grano" },
  { key: "wine", label: "Calice e tralcio" },
  { key: "sun", label: "Sole e colline" },
  { key: "sketch", label: "Disegno o foto incisa" },
];

export const RECEIPT_SURPRISES = [
  { key: "none", label: "Nessuna" },
  { key: "quotes", label: "Pensiero a rotazione" },
  { key: "qr", label: "Codice QR inciso" },
];

export const RECEIPT_DEDICATIONS = [
  { key: "", label: "Nessuna" },
  { key: "auguri", label: "Tanti auguri!", banner: "TANTI AUGURI!" },
  { key: "grazie", label: "Grazie della serata!", banner: "GRAZIE DELLA SERATA!" },
  { key: "benvenuti", label: "Benvenuti!", banner: "BENVENUTI!" },
];

export const SKETCH_WIDTH = 192;
export const SKETCH_HEIGHT = 96;
const SKETCH_BYTES = (SKETCH_WIDTH / 8) * SKETCH_HEIGHT; // 2304 byte → ~3072 char base64
const MAX_QUOTES = 24;
const MAX_QUOTE_LEN = 140;

export const DEFAULT_QUOTES = [
  "La tavola è l'unico luogo dove non ci si annoia mai dalla prima ora.",
  "Chi mangia bene e beve in compagnia, porta il sorriso per tutta la via.",
  "Ogni piatto racconta la terra, il tempo lento e le mani di chi lo prepara.",
];

export const DEFAULT_RECEIPT_STYLE = {
  preset: "classic",
  showLogo: true,
  showCheckBox: true,
  greeting: "Grazie e a presto!",
  stamp: "none",
  sketch: "",
  surpriseMode: "none",
  quotes: DEFAULT_QUOTES,
  qrUrl: "",
  qrCaption: "Il nostro menù sempre con te",
};

const VALID_PRESETS = new Set(RECEIPT_PRESETS.map((p) => p.key));
const VALID_STAMPS = new Set(RECEIPT_STAMPS.map((s) => s.key));
const VALID_SURPRISES = new Set(RECEIPT_SURPRISES.map((s) => s.key));

const cleanLine = (s, max) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

export function parseQuotesText(text) {
  return String(text ?? "")
    .split(/\r?\n/)
    .map((l) => cleanLine(l, MAX_QUOTE_LEN))
    .filter(Boolean)
    .slice(0, MAX_QUOTES);
}

export function normalizeReceiptStyle(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  const preset = VALID_PRESETS.has(r.preset) ? r.preset : DEFAULT_RECEIPT_STYLE.preset;
  const stamp = VALID_STAMPS.has(r.stamp) ? r.stamp : DEFAULT_RECEIPT_STYLE.stamp;
  const surpriseMode = VALID_SURPRISES.has(r.surpriseMode) ? r.surpriseMode : DEFAULT_RECEIPT_STYLE.surpriseMode;
  const quotes = Array.isArray(r.quotes)
    ? r.quotes.map((q) => cleanLine(q, MAX_QUOTE_LEN)).filter(Boolean).slice(0, MAX_QUOTES)
    : DEFAULT_QUOTES;
  const sketch = typeof r.sketch === "string" && r.sketch.length <= Math.ceil((SKETCH_BYTES * 4) / 3) + 8 ? r.sketch : "";
  const greeting = r.greeting !== undefined ? cleanLine(r.greeting, 120) : DEFAULT_RECEIPT_STYLE.greeting;
  const qrUrl = cleanLine(r.qrUrl, 240);
  const qrCaption = r.qrCaption !== undefined ? cleanLine(r.qrCaption, 80) : DEFAULT_RECEIPT_STYLE.qrCaption;
  return {
    preset,
    showLogo: r.showLogo !== false,
    showCheckBox: r.showCheckBox !== false,
    greeting,
    stamp: stamp === "sketch" && !sketch ? "none" : stamp,
    sketch,
    surpriseMode,
    quotes,
    qrUrl,
    qrCaption,
  };
}

export const receiptStyleOf = (menu) => normalizeReceiptStyle(menu?.receiptStyle);

/** Sceglie una frase dalla lista: `index` (o `random`, 0..1) la pesca in modo riproducibile. */
export function pickReceiptQuote(quotes, { index = null, random = Math.random } = {}) {
  const list = Array.isArray(quotes) ? quotes.filter(Boolean) : [];
  if (list.length === 0) return "";
  const i = index != null ? Math.abs(Math.trunc(index)) % list.length : Math.floor(random() * list.length) % list.length;
  return list[i];
}

export function dedicationBanner(key) {
  return RECEIPT_DEDICATIONS.find((d) => d.key === key)?.banner || "";
}

/** Indirizzo predefinito per il QR dello scontrino: recensione visibile oppure menù pubblico. */
export function defaultReceiptQrUrl(menu, siteUrl = "") {
  const google = menu?.reviewLinks?.google;
  if (google?.visible && google?.url) return google.url;
  const trip = menu?.reviewLinks?.tripadvisor;
  if (trip?.visible && trip?.url) return trip.url;
  return siteUrl || "";
}

/**
 * Fotografia dello stile per un singolo scontrino: già risolta (frase pescata,
 * eventuale dedica del tavolo, URL del QR), così anteprima e stampa coincidono
 * e una ristampa mostra esattamente ciò che era stato chiesto.
 */
export function buildReceiptStyleSnapshot(menu, { styleOverride = null, dedication = "", siteUrl = "", quoteIndex = null, random = Math.random } = {}) {
  const style = normalizeReceiptStyle(styleOverride || menu?.receiptStyle);
  const quote = style.surpriseMode === "quotes" ? pickReceiptQuote(style.quotes, { index: quoteIndex, random }) : "";
  const qrUrl = style.surpriseMode === "qr" ? (style.qrUrl || defaultReceiptQrUrl(menu, siteUrl)) : "";
  return {
    preset: style.preset,
    showLogo: style.showLogo,
    showCheckBox: style.showCheckBox,
    greeting: style.greeting,
    stamp: style.stamp,
    sketch: style.stamp === "sketch" ? style.sketch : "",
    quote,
    qrUrl,
    qrCaption: qrUrl ? style.qrCaption : "",
    dedication: dedicationBanner(dedication),
  };
}

/** true quando lo scontrino usa almeno una personalizzazione rispetto allo standard storico. */
export function hasCustomReceiptStyle(snapshot) {
  if (!snapshot) return false;
  return snapshot.preset !== "classic"
    || snapshot.showLogo === false
    || snapshot.showCheckBox === false
    || snapshot.greeting !== DEFAULT_RECEIPT_STYLE.greeting
    || (snapshot.stamp && snapshot.stamp !== "none")
    || Boolean(snapshot.quote)
    || Boolean(snapshot.qrUrl)
    || Boolean(snapshot.dedication);
}
