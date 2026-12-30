// Si accorge da solo degli errori dell'app mentre il personale la usa, e li
// passa a errorReportsData.js: schermate interrotte (AppErrorBoundary.jsx),
// errori del codice, promesse senza risposta e gli errori già gestiti che il
// codice scrive nella console (console.error("[parte] …", err)): sono i più
// silenziosi, come un salvataggio rifiutato dalle regole.
// Solo dopo l'accesso: i clienti che guardano il menù non vengono tracciati.
import { buildErrorReport, createLimiter } from "./core/errorReports.js";

const WAITING_MAX = 10;
const allowed = createLimiter();
let context = null; // () => { screen, device, version, role }; null = nessuno è entrato
let waiting = []; // successi prima dell'accesso, o mentre si apriva
let sending = false; // un errore nel salvare un errore non ne genera altri

async function send(event) {
  const report = buildErrorReport(event, context());
  if (!report || !allowed(report.id)) return;
  sending = true;
  try {
    const { saveErrorReport } = await import("./errorReportsData");
    await saveErrorReport(report);
  } catch (err) {
    console.warn("[errori] Non salvato:", err?.message);
  } finally { sending = false; }
}

/** kind: ERROR_KINDS (core/errorReports.js); where: in quale parte dell'app, se si sa. */
export function reportError(kind, error, where = "") {
  if (sending || !error) return;
  if (context) send({ kind, error, where });
  else if (waiting.length < WAITING_MAX) waiting.push({ kind, error, where });
}

let installed = false;
function install() {
  if (installed) return;
  installed = true;
  window.addEventListener("error", (e) => reportError("code", e.error || (e.message ? { message: e.message, stack: `${e.filename || ""}:0` } : null)));
  window.addEventListener("unhandledrejection", (e) => reportError("code", e.reason));
  const original = console.error;
  console.error = (...args) => {
    original.apply(console, args);
    const error = args.find((a) => a instanceof Error);
    if (error) reportError("handled", error, typeof args[0] === "string" ? args[0] : "");
  };
}

/** Chiamato quando qualcuno è entrato; la funzione che torna lo spegne (uscita). */
export function startErrorTracking(getContext) {
  install();
  context = getContext;
  waiting.splice(0).forEach(send);
  return () => { context = null; waiting = []; };
}
