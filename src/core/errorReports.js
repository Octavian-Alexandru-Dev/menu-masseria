// Gli errori dell'app, raccolti da soli. Puro: chi li cattura è
// ../errorTracking.js, chi li salva ../errorReportsData.js.
//
// Un errore che si ripete è UN documento con un contatore, riconosciuto
// dall'impronta: messaggio (senza numeri e dati) più il punto del codice (senza
// riga e senza la sigla del file, che cambiano a ogni pubblicazione).
// Niente nomi, telefoni o email: il messaggio si ripulisce prima di salvarlo, e
// di chi era davanti allo schermo si tiene solo il ruolo.
export const ERROR_KINDS = {
  crash: "Schermata interrotta",
  code: "Errore nel codice",
  handled: "Operazione non riuscita",
};
export const MESSAGE_MAX = 300;
export const STACK_MAX = 2000;
export const ERROR_KEEP_DAYS = 180;
/** Senza ripetersi per tanti giorni, un errore non chiede più attenzione. */
export const QUIET_DAYS = 14;
const DAY = 24 * 3600_000;

// Rumore: la rete che va e viene, estensioni del browser, avvisi innocui.
const NOISE = [/ResizeObserver loop/i, /^Script error\.?$/i, /-extension:\/\//i, /AbortError/i, /Failed to fetch$/i, /NetworkError/i, /Load failed$/i, /client is offline/i];
const NOISY_CODES = new Set(["unavailable", "deadline-exceeded", "cancelled", "auth/network-request-failed", "auth/invalid-credential", "auth/wrong-password", "auth/user-not-found", "auth/too-many-requests"]);

export function cleanText(text, max) {
  return String(text || "")
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[email]")
    .replace(/(https?:\/\/[^\s?#)]+)[?#][^\s):]*/g, "$1")
    .replace(/\+?\d[\d .-]{6,}\d/g, "[numero]")
    .replace(/(["'«“])[^"'»”\n]{25,}(["'»”])/g, "$1…$2")
    .slice(0, max);
}

export function isNoise({ message = "", stack = "", code = "" }) {
  return NOISY_CODES.has(code) || NOISE.some((re) => re.test(message)) || /-extension:\/\//i.test(stack);
}

// "at salva (https://sito/assets/Waiter-B3x9.js:1:20344)" → "Waiter.js"
function place(stack) {
  const file = /([\w.-]+)\.(?:jsx?|mjs)(?:[?:)]|$)/m.exec(stack || "")?.[1] || "";
  return file.replace(/-[\w-]{8}$/, "");
}
function hash(text) {
  let a = 0x811c9dc5, b = 0x9e3779b9;
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 0x01000193);
    b = Math.imul(b ^ text.charCodeAt(i), 0x5bd1e995);
  }
  return [a, b].map((n) => (n >>> 0).toString(16).padStart(8, "0")).join("");
}
export const fingerprint = ({ message, stack }) => hash(`${cleanText(message, MESSAGE_MAX).replace(/\d+/g, "0")}|${place(stack)}`);

/** Quello che è successo → { id, fields }, o null se è rumore. `context`: { screen, device, version, role }. */
export function buildErrorReport({ kind, error, where = "" }, context) {
  const raw = {
    message: [where, error?.code && !String(error?.message).includes(error.code) ? `(${error.code})` : "", error?.message || String(error || "")].filter(Boolean).join(" "),
    stack: String(error?.stack || ""), code: error?.code || "",
  };
  if (isNoise({ ...raw, message: error?.message || raw.message })) return null;
  const pick = (key) => String(context?.[key] || "").slice(0, 60);
  return {
    id: fingerprint(raw),
    fields: {
      kind: ERROR_KINDS[kind] ? kind : "code", message: cleanText(raw.message, MESSAGE_MAX) || "Errore senza messaggio", stack: cleanText(raw.stack, STACK_MAX),
      place: place(raw.stack), screen: pick("screen"), device: pick("device"), version: pick("version"), role: pick("role"),
    },
  };
}

/** Per non riempire il database: lo stesso errore al massimo ogni `every` ms, e `max` errori diversi per apertura. */
export function createLimiter({ every = 5 * 60_000, max = 20 } = {}) {
  const last = new Map();
  return (id, now = Date.now()) => {
    if (last.has(id) ? now - last.get(id) < every : last.size >= max) return false;
    last.set(id, now);
    return true;
  };
}

const ms = (at) => (at?.toMillis ? at.toMillis() : at instanceof Date ? at.getTime() : 0);
export const ERROR_STATES = {
  new: { label: "Nuovo", open: true },
  back: { label: "È tornato", open: true },
  doing: { label: "Ci lavoro", open: true },
  fixed: { label: "Risolto", open: false },
  quiet: { label: "Non si ripete più", open: false },
};
/** Lo stato vero: un errore risolto che ricompare in seguito riapre da solo, uno che tace si mette da parte da solo. */
export function errorState(report, now = Date.now()) {
  if (report.status === "fixed") return ms(report.lastSeenAt) > ms(report.statusAt) ? "back" : "fixed";
  if (now - ms(report.lastSeenAt) > QUIET_DAYS * DAY && ms(report.lastSeenAt) > 0) return "quiet";
  return report.status === "doing" ? "doing" : "new";
}
export const isOpenError = (report, now) => ERROR_STATES[errorState(report, now)].open;
/** Quelli su cui non si sta ancora lavorando: il numero sul pulsante. */
export const needsAttention = (report, now) => ["new", "back"].includes(errorState(report, now));

/** Prima gli aperti; tra loro le schermate interrotte, poi i più frequenti. */
export const byImportance = (reports, now = Date.now()) => [...reports].sort((a, b) =>
  isOpenError(b, now) - isOpenError(a, now) || (b.kind === "crash") - (a.kind === "crash") || b.count - a.count || ms(b.lastSeenAt) - ms(a.lastSeenAt));

export const expiredErrors = (reports, now = Date.now()) => reports.filter((r) => ms(r.lastSeenAt) > 0 && now - ms(r.lastSeenAt) > ERROR_KEEP_DAYS * DAY);

const dayKey = (at) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
export const errorDay = (at = new Date()) => dayKey(at);
/** Quante volte al giorno, negli ultimi `days`: [{ day, count }]. */
export function errorsPerDay(reports, now = new Date(), days = 14) {
  return Array.from({ length: days }, (_, i) => {
    const day = dayKey(new Date(now.getTime() - (days - 1 - i) * DAY));
    return { day, count: reports.reduce((sum, r) => sum + (r.days?.[day] || 0), 0) };
  });
}
