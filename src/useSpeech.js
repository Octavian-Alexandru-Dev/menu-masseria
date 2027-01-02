// Il microfono del telefono con il riconoscimento della voce del browser
// (Web Speech API): gratuito e immediato. Ascolta SOLO mentre lo si chiede,
// mai da solo. L'audio lo elabora il fornitore del browser (Google su
// Android, Apple su iPhone): niente viene salvato dall'app.
import { useEffect, useRef, useState } from "react";
import { microphoneBlockedText } from "./common/androidApp";
import { dictate } from "./common/dictation";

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
 * onHeard(testo, altre ipotesi del telefono): la frase intera, quando si smette.
 * phrases: i nomi che si possono dire (li usa l'app Android).
 * → { listening, partial, error, start, finish, finishAlone, cancel }
 * finish: si è finito di parlare (pulsante lasciato). Pause, ripetizioni e
 * ripartenze: common/dictation.js.
 */
export function useSpeech(onHeard, phrases = []) {
  const [listening, setListening] = useState(false);
  const [partial, setPartial] = useState("");
  const [error, setError] = useState("");
  const session = useRef(null);
  const handler = useRef(onHeard);
  handler.current = onHeard;

  const start = () => {
    const Api = Recognition();
    if (!Api || session.current) return;
    setError("");
    setPartial("");
    try {
      session.current = dictate({
        Api, phrases, onPartial: setPartial,
        onEnd: ({ text, alternatives, error: code }) => {
          session.current = null;
          setListening(false);
          setPartial("");
          if (text) handler.current(text, alternatives);
          else setError(code === "not-allowed" ? microphoneBlockedText() : ERRORS[code] || NOTHING);
        },
      });
      setListening(true);
    } catch (err) {
      console.error("[voce] Il microfono non parte:", err);
      setError(NOTHING);
    }
  };
  const finish = () => session.current?.finish();
  // Un tocco veloce invece della pressione: si ferma da solo a frase finita.
  const finishAlone = () => session.current?.finishAlone();
  const cancel = () => {
    session.current?.cancel();
    session.current = null;
    setListening(false);
    setPartial("");
  };
  useEffect(() => cancel, []);

  return { listening, partial, error, clearError: () => setError(""), start, finish, finishAlone, cancel };
}
