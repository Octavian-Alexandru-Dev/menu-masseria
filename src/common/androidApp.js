// Il ponte con l'app Android (menu/android, menu/docs/app-android.md): il guscio che
// apre queste stesse pagine. In un browser non c'è e tutto resta com'è. NON è
// la cassa, che ha il suo programma.
//
// L'app mette in queste pagine, e solo nelle nostre, window.mdpAndroid:
// messaggi JSON { type, … } nei due versi.
//   pagina → app: hello · speech.start { lang } · speech.stop · speech.abort ·
//     share { text } · save { name, mime, data } (base64) · print ·
//     keepAwake { on } · bars { color } · back.done { id, handled } ·
//     label.read { image } (base64)
//   app → pagina: hello { version, name, can } · speech.partial/speech.result { text } ·
//     speech.error { error } · speech.end · save.done { ok } · back { id } ·
//     label.done { lines, error }
// Un'app vecchia ignora i tipi che non conosce: aggiungerne è sempre sicuro.
// Quello che sa fare in più lo dice in `can` (androidCan).
const listeners = new Map(); // tipo → funzioni
let port = null;
let app = { version: "", name: "", can: [] };

const receive = (event) => {
  let message;
  try { message = JSON.parse(event.data); } catch { return; }
  // Solo chi ascoltava già quando è arrivato, e non ha smesso nel frattempo: chi
  // comincia adesso (la voce che riprende dopo una pausa) aspetta il prossimo.
  const now = listeners.get(message.type);
  for (const cb of [...(now || [])]) if (now.has(cb)) cb(message);
};

function connect() {
  const found = typeof window === "undefined" ? null : window.mdpAndroid || null;
  if (found && found !== port) { port = found; port.addEventListener("message", receive); }
  return found;
}

export const inAndroidApp = () => Boolean(connect());
/** La versione dell'app, "" finché non ha risposto; null in un browser. */
export const androidVersion = () => (inAndroidApp() ? app.version : null);
/** Sa farlo? Es. "label" (leggere un'etichetta). */
export const androidCan = (what) => inAndroidApp() && app.can.includes(what);

export function tellAndroid(type, data = {}) {
  const to = connect();
  to?.postMessage(JSON.stringify({ type, ...data }));
  return Boolean(to);
}
/** → smetti di ascoltare */
export function onAndroid(type, cb) {
  connect();
  if (!listeners.has(type)) listeners.set(type, new Set());
  listeners.get(type).add(cb);
  return () => listeners.get(type).delete(cb);
}

/** Una domanda al telefono e la sua risposta (es. leggere un'etichetta). */
export function askAndroid(type, data, answer) {
  return new Promise((resolve) => {
    const stop = onAndroid(answer, (message) => { stop(); resolve(message); });
    tellAndroid(type, data);
  });
}

/** Presentarsi all'app: poi si sa quale versione è e cosa sa fare. Non aspetta oltre un attimo. */
export function greetAndroid(timeoutMs = 1000) {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, timeoutMs);
    onAndroid("hello", (m) => {
      app = { version: String(m.version || ""), name: String(m.name || ""), can: Array.isArray(m.can) ? m.can : [] };
      clearTimeout(timer);
      resolve();
    });
    tellAndroid("hello");
  });
}

/** Dove si dà il permesso del microfono: nel browser è del sito, nell'app è dell'app. */
export const microphoneBlockedText = () => (inAndroidApp()
  ? `Il microfono è bloccato: consentilo nelle impostazioni del telefono, App › ${app.name || "questa app"} › Autorizzazioni.`
  : "Il microfono è bloccato: consentilo nelle impostazioni del browser per questo sito.");

/** Avvia la pagina; nell'app Android prima si collega il telefono (voce, stampa, tasto indietro). Se non riesce, si apre lo stesso. */
export function withAndroid(start) {
  if (!inAndroidApp()) { start(); return; }
  import("./androidWeb.js").then((m) => m.installAndroidApp())
    .catch((err) => console.error("[app Android] Collegamento non riuscito:", err))
    .then(start);
}
