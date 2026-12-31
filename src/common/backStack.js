// Il tasto indietro del telefono (app Android): chiude l'ultima cosa aperta,
// come il suo pulsante sullo schermo. Chi si può chiudere lo dice con useBack:
// i pulsanti «Indietro» (BackButton, PageBar) lo fanno già per ogni pagina.
import { useEffect, useRef } from "react";

const open = []; // le pagine aperte: l'ultima è quella davanti
const above = []; // ciò che sta sopra a tutto e non è una nostra pagina (la chat dell'assistente)

/** close: cosa fa il suo pulsante «indietro»; active: false se adesso non c'è niente da chiudere. */
export function useBack(close, active = true) {
  const current = useRef(close);
  current.current = close;
  const works = active && Boolean(close);
  useEffect(() => {
    if (!works) return undefined;
    const entry = () => current.current?.();
    open.push(entry);
    return () => { open.splice(open.indexOf(entry), 1); };
  }, [works]);
}

/** tryClose(): true se era aperto e l'ha chiuso. */
export const closeFirst = (tryClose) => { above.push(tryClose); };

/** true se ha chiuso qualcosa; false: si torna alla sezione di prima, o si esce. */
export function goBackInside() {
  if (above.some((tryClose) => tryClose())) return true;
  const last = open.at(-1);
  last?.();
  return Boolean(last);
}
