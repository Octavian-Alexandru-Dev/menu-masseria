// Il ponte con l'app Android del personale (android/, docs/app-android.md): il
// guscio nativo che apre questa stessa pagina. In un browser non c'è e tutto
// resta com'è. NON è la cassa: getDesktopBridge() (desktop.js) resta null, e
// l'interfaccia è quella del telefono.
//
// L'app mette in questa pagina, e solo in questa origine, window.mdpAndroid:
// messaggi JSON { type, … } nei due versi.
//   pagina → app: hello · speech.start { lang } · speech.stop · speech.abort ·
//     share { text } · save { name, mime, data } (base64) · print ·
//     keepAwake { on } · bars { color } · back.done { id, handled }
//   app → pagina: hello { version } · speech.partial/speech.result { text } ·
//     speech.error { error } · speech.end · save.done { ok } · back { id }
// Un'app vecchia ignora i tipi che non conosce: aggiungerne è sempre sicuro.
import site from "../site.config.js";

const listeners = new Map(); // tipo → funzioni
let port = null;
let version = null;

const receive = (event) => {
  let message;
  try { message = JSON.parse(event.data); } catch { return; }
  listeners.get(message.type)?.forEach((cb) => cb(message));
};

function connect() {
  const found = typeof window === "undefined" ? null : window.mdpAndroid || null;
  if (found && found !== port) { port = found; port.addEventListener("message", receive); }
  return found;
}

export const inAndroidApp = () => Boolean(connect());
/** La versione dell'app, "" finché non ha risposto; null in un browser. */
export const androidVersion = () => (inAndroidApp() ? version || "" : null);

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

/** Presentarsi all'app: poi se ne conosce la versione. Non aspetta oltre un attimo. */
export function greetAndroid(timeoutMs = 1000) {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, timeoutMs);
    onAndroid("hello", (m) => { version = String(m.version || ""); clearTimeout(timer); resolve(); });
    tellAndroid("hello");
  });
}

/** Dove si dà il permesso del microfono: nel browser è del sito, nell'app è dell'app. */
export const microphoneBlockedText = () => (inAndroidApp()
  ? `Il microfono è bloccato: consentilo nelle impostazioni del telefono, App › ${site.androidApp.name} › Autorizzazioni.`
  : "Il microfono è bloccato: consentilo nelle impostazioni del browser per questo sito.");
