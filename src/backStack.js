// Il tasto indietro del telefono (app Android): chiude l'ultima cosa aperta,
// come il suo pulsante sullo schermo. Chi si può chiudere lo dice con
// useBack: BackButton lo fa già per ogni pagina che ne ha uno.
import { useEffect, useRef } from "react";

const open = [];

/** close: cosa fa il suo pulsante «indietro»; active: false se adesso non c'è niente da chiudere. */
export function useBack(close, active = true) {
  const current = useRef(close);
  current.current = close;
  useEffect(() => {
    if (!active) return undefined;
    const entry = () => current.current?.();
    open.push(entry);
    return () => { open.splice(open.indexOf(entry), 1); };
  }, [active]);
}

/** true se ha chiuso qualcosa; false: si torna alla sezione di prima, o si esce. */
export function goBackInside() {
  if (window.Assistente?.isOpen?.()) { window.Assistente.close(); return true; }
  const last = open[open.length - 1];
  last?.();
  return Boolean(last);
}
