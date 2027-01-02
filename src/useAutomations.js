// Esecutore delle automazioni sulla Cassa (montato in PrintStation.jsx):
// ascolta config/automations e ogni 30 secondi controlla quelle arrivate
// al loro orario o fascia periodica, caricando i dati una volta per giro.
import { useEffect } from "react";
import { automationDue, automationSlotKey } from "./core/automations.js";
import { subscribeAutomations, loadAutomationSnapshot, executeAutomation } from "./automationsData";

const CHECK_MS = 30_000;

export function useAutomations(active) {
  useEffect(() => {
    if (!active) return undefined;
    let list = [];
    let checking = false;
    const seen = new Map(); // id → ultimo slot già gestito in questa sessione

    const check = async () => {
      if (checking) return;
      const now = new Date();
      const due = list.filter((a) => automationDue(a, now) && seen.get(a.id) !== automationSlotKey(a, now));
      if (due.length === 0) return;
      checking = true;
      try {
        const snapshot = await loadAutomationSnapshot(due, now);
        for (const a of due) {
          const slot = automationSlotKey(a, now);
          try {
            await executeAutomation(a, { now, snapshot });
            seen.set(a.id, slot);
          } catch (err) {
            console.error(`[automazioni] «${a.name}» non eseguita, riprovo:`, err);
          }
        }
      } catch (err) {
        console.error("[automazioni] Lettura dati per controllo fallita:", err);
      } finally {
        checking = false;
      }
    };

    const stop = subscribeAutomations((items) => { list = items; check(); }, (err) => console.error("[automazioni] Impostazioni non lette:", err));
    const timer = setInterval(check, CHECK_MS);
    return () => { clearInterval(timer); stop(); };
  }, [active]);
}
