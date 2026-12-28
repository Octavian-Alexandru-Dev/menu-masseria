// La cassa segue le stampe automatiche (Impostazioni › Stampe automatiche):
// scarica gli orari, resta in ascolto se cambiano, e ogni 30 secondi mette in
// coda quelle arrivate all'ora scelta. Accesa più tardi le stampa appena parte,
// una volta sola al giorno anche con più casse (printSchedulesData.js).
import { useEffect } from "react";
import { subscribePrintSchedules, queueScheduledPrint } from "./printSchedulesData";
import { dayKey, runDue } from "./core/printTimes.js";

const CHECK_MS = 30_000;

export function usePrintSchedules(active) {
  useEffect(() => {
    if (!active) return undefined;
    let schedules = [];
    let checking = false;
    const done = new Map(); // id → giorno già fatto, per non chiederlo ogni volta al server
    const check = async () => {
      if (checking) return;
      checking = true;
      const now = new Date();
      const today = dayKey(now);
      for (const s of schedules.filter((x) => runDue(x, now) && done.get(x.id) !== today)) {
        try {
          await queueScheduledPrint(s, today);
          done.set(s.id, today);
        } catch (err) {
          console.error(`[print] Stampa automatica «${s.name}» non avviata, riprovo:`, err);
        }
      }
      checking = false;
    };
    const unsubscribe = subscribePrintSchedules((list) => { schedules = list; check(); }, (err) => console.error("[print] Stampe automatiche non lette:", err));
    const id = setInterval(check, CHECK_MS);
    return () => { clearInterval(id); unsubscribe(); };
  }, [active]);
}
