// Dentro l'app Android (androidApp.js) mancano alcune cose che Chrome ha: il
// riconoscimento della voce, «Condividi», la stampa. Qui si rimettono con i
// nomi del web, passando dal sistema, così il resto dell'app non se ne accorge.
// Caricato solo nell'app, prima di disegnare (withAndroid).
import { greetAndroid, onAndroid, tellAndroid } from "./androidApp.js";
import { goBackInside } from "./backStack.js";

/** Come SpeechRecognition del browser, per la parte che usa dictation.js. vocabulary: i nomi da
 * riconoscere; un'app già installata, che non li conosce, li ignora. */
export class AndroidSpeech {
  constructor() { this.lang = ""; this.vocabulary = []; this.maxAlternatives = 1; this.stops = []; }

  hear({ text, alternatives = [] }, isFinal) {
    this.onresult?.({ results: [Object.assign([text, ...alternatives].map((transcript) => ({ transcript })), { isFinal })] });
  }

  start() {
    this.stops = [
      onAndroid("speech.partial", (m) => this.hear(m, false)),
      onAndroid("speech.result", (m) => this.hear(m, true)),
      onAndroid("speech.error", (m) => this.onerror?.({ error: m.error })),
      onAndroid("speech.end", () => this.finished()),
    ];
    tellAndroid("speech.start", { lang: this.lang, max: this.maxAlternatives, phrases: this.vocabulary.slice(0, 200) });
  }

  stop() { tellAndroid("speech.stop"); }

  abort() { tellAndroid("speech.abort"); this.finished(); }

  finished() {
    this.stops.splice(0).forEach((stop) => stop());
    this.onend?.();
  }
}

const put = (target, name, value) => Object.defineProperty(target, name, { value, configurable: true, writable: true });

export async function installAndroidApp() {
  put(window, "SpeechRecognition", AndroidSpeech);
  put(window, "print", () => { tellAndroid("print"); });
  put(navigator, "share", async ({ text = "", url = "" }) => { tellAndroid("share", { text: [text, url].filter(Boolean).join("\n") }); });
  // Il tasto indietro del telefono chiude prima ciò che è aperto (backStack.js).
  onAndroid("back", ({ id }) => {
    let handled = false;
    try { handled = goBackInside(); } catch (err) { console.error("[app Android] Tasto indietro:", err); }
    tellAndroid("back.done", { id, handled });
  });
  await greetAndroid();
}
