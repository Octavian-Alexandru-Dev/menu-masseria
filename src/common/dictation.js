// Dettare una frase: lo stesso ascolto per i comandi in sala e per la chat
// dell'assistente (copia in assistente/public/common). Sopra il
// riconoscimento della voce del browser o dell'app Android rimedia a quello
// che fa perdere parole:
//  - Chrome su Android ripete ciò che ha già scritto («due», «due margherite»…);
//  - il telefono smette alla prima pausa anche se si tiene ancora premuto;
//  - dà più ipotesi, e quella giusta a volte è la seconda.
// Ascolta solo quando glielo si chiede, mai da solo. Senza React né schermate.
export const ALTERNATIVES = 5;
export const PAUSE_MS = 1200; // dopo un tocco: silenzio a frase finita
const UNFINISHED_PAUSE_MS = 2500; // silenzio con una parola lasciata a metà
const MAX_RESTARTS = 12;

const tidy = (t) => String(t || "").replace(/\s+/g, " ").trim();
const bare = (t) => tidy(t).toLowerCase();
const extend = (a, b) => bare(b).startsWith(bare(a));

/**
 * results: i risultati del riconoscimento fin qui → { text, alternatives, final }.
 * repeats: questo telefono rimanda ogni volta tutto il testo (Chrome su Android).
 */
export function readResults(results, { repeats = false } = {}) {
  const kept = [];
  for (const r of Array.from(results)) {
    const options = Array.from(r, (o) => tidy(o.transcript));
    if (!options[0]) continue;
    const before = kept[kept.length - 1];
    // Un provvisorio spacciato per finito (confidence 0), o l'inizio della stessa frase: vale l'ultimo.
    if (repeats && before && (before.draft || extend(before.options[0], options[0]))) kept.pop();
    kept.push({ options, final: r.isFinal !== false, draft: r[0].confidence === 0 });
  }
  const version = (n) => kept.map((k) => k.options[n] || k.options[0]).join(" ");
  const text = tidy(version(0));
  const most = Math.max(0, ...kept.map((k) => k.options.length));
  const alternatives = [];
  for (let n = 1; n < most; n += 1) { const t = tidy(version(n)); if (t !== text && !alternatives.includes(t)) alternatives.push(t); }
  return { text, alternatives, final: kept.every((k) => k.final) };
}

const joined = (parts) => {
  const text = tidy(parts.map((p) => p.text).join(" "));
  const most = Math.max(0, ...parts.map((p) => p.alternatives.length));
  const alternatives = [];
  for (let n = 0; n < most; n += 1) { const t = tidy(parts.map((p) => p.alternatives[n] || p.text).join(" ")); if (t !== text && !alternatives.includes(t)) alternatives.push(t); }
  return { text, alternatives };
};

/**
 * Comincia ad ascoltare. Api: SpeechRecognition · phrases: nomi da riconoscere
 * (li usa l'app Android) · onPartial(testo) · onEnd({ text, alternatives, error }).
 * alone: si ferma da sola dopo una pausa; altrimenti finché non si chiama finish().
 * → { finish, finishAlone, cancel }. Lancia se il microfono non parte.
 */
export function dictate({ Api, lang = "it-IT", phrases = [], alone = false, onPartial = () => {}, onEnd, repeats = /android/i.test(globalThis.navigator?.userAgent || "") }) {
  const said = []; // ciò che si è sentito prima di una ripartenza
  let now = { text: "", alternatives: [], final: true };
  let rec = null;
  let error = "";
  let asked = false; // si è finito di parlare: lo ha detto la persona o la pausa
  let over = false;
  let restarts = 0;
  let timer = 0;

  const stop = () => { asked = true; clearTimeout(timer); rec.stop(); };
  const waitForPause = () => {
    clearTimeout(timer);
    if (alone && !asked && (now.text || said.length)) timer = setTimeout(stop, now.final ? PAUSE_MS : UNFINISHED_PAUSE_MS);
  };
  const end = () => {
    over = true;
    clearTimeout(timer);
    onEnd({ ...joined([...said, now].filter((p) => p.text)), error });
  };
  const listen = () => {
    const me = new Api();
    rec = me;
    me.lang = lang;
    me.interimResults = true;
    me.continuous = true;
    me.maxAlternatives = ALTERNATIVES;
    me.vocabulary = phrases; // solo l'app Android (androidWeb.js); un browser lo ignora
    me.onresult = (e) => {
      if (over || me !== rec) return;
      now = readResults(e.results, { repeats });
      onPartial(joined([...said, now]).text);
      waitForPause();
    };
    // "aborted": interrotto dal telefono (l'app non si vede più), non si riprende.
    me.onerror = (e) => { if (e.error === "aborted") asked = true; else error = e.error; };
    me.onend = () => {
      if (over || me !== rec) return;
      const pause = !error || error === "no-speech";
      // Si tiene ancora premuto: il telefono si è fermato a una pausa, si riprende.
      const hidden = globalThis.document?.hidden; // nessuno sta guardando: il microfono resta spento
      if (!asked && !alone && !hidden && pause && restarts < MAX_RESTARTS) {
        if (now.text) said.push(now);
        now = { text: "", alternatives: [], final: true };
        error = "";
        restarts += 1;
        try { listen(); return; } catch { /* non riparte: vale quello che si è sentito */ }
      }
      end();
    };
    me.start();
  };
  listen();
  return {
    finish: () => { if (!over) stop(); },
    finishAlone: () => { alone = true; waitForPause(); },
    cancel: () => { over = true; clearTimeout(timer); rec.abort(); },
  };
}
