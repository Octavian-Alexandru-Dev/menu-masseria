// Il microfono del telefono con il riconoscimento della voce del browser
// (Web Speech API): gratuito e immediato. Ascolta SOLO mentre lo si chiede,
// mai da solo. L'audio lo elabora il fornitore del browser (Google su
// Android, Apple su iPhone): niente viene salvato dall'app.
import { useEffect, useRef, useState } from "react";
import { microphoneBlockedText } from "./common/androidApp";

const Recognition = () => (typeof window === "undefined" ? null : window.SpeechRecognition || window.webkitSpeechRecognition || null);
export const speechSupported = () => Boolean(Recognition());

const ERRORS = {
  // Solo dall'app Android: il permesso è arrivato quando il pulsante era già lasciato.
  "permission-granted": "Ora puoi parlare: tieni premuto e di' cosa ti serve.",
  "service-not-allowed": "Su questo telefono il riconoscimento della voce è spento.",
  "audio-capture": "Nessun microfono trovato.",
  "language-not-supported": "Il telefono non ha ancora l'italiano per la voce: aggiungilo nelle impostazioni di Google.",
  network: "Serve la connessione per capire la voce.",
};
const NOTHING = "Non ho sentito niente: riprova.";

/**
 * onHeard(text): la frase intera, quando si smette. → { listening, partial, error, start, finish, cancel }
 * finish: si è finito di parlare (pulsante lasciato). Con start({ once: true })
 * si ferma da solo alla prima frase completa.
 */
export function useSpeech(onHeard) {
  const [listening, setListening] = useState(false);
  const [partial, setPartial] = useState("");
  const [error, setError] = useState("");
  const session = useRef(null);
  const handler = useRef(onHeard);
  handler.current = onHeard;

  const start = () => {
    const Api = Recognition();
    if (!Api || session.current) return;
    const rec = new Api();
    const me = { rec, text: "", error: "", once: false };
    session.current = me;
    rec.lang = "it-IT";
    rec.interimResults = true;
    rec.continuous = true;
    rec.onresult = (e) => {
      const results = Array.from(e.results);
      me.text = results.map((r) => r[0].transcript).join(" ").replace(/\s+/g, " ").trim();
      setPartial(me.text);
      if (me.once && results.every((r) => r.isFinal)) rec.stop();
    };
    rec.onerror = (e) => { if (e.error !== "aborted") me.error = e.error === "not-allowed" ? microphoneBlockedText() : ERRORS[e.error] || NOTHING; };
    rec.onend = () => {
      if (session.current !== me) return;
      session.current = null;
      setListening(false);
      setPartial("");
      if (me.text) handler.current(me.text);
      else setError(me.error || NOTHING);
    };
    setError("");
    setPartial("");
    try {
      rec.start();
      setListening(true);
    } catch {
      session.current = null;
      setError(NOTHING);
    }
  };
  const finish = () => session.current?.rec.stop();
  // Un tocco veloce invece della pressione: si ferma da solo a frase finita.
  const finishAlone = () => { if (session.current) session.current.once = true; };
  const cancel = () => {
    const me = session.current;
    session.current = null;
    me?.rec.abort();
    setListening(false);
    setPartial("");
  };
  useEffect(() => cancel, []);

  return { listening, partial, error, clearError: () => setError(""), start, finish, finishAlone, cancel };
}
