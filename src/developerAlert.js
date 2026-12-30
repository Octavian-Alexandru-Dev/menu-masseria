// Avvisa subito chi sviluppa con una notifica sul telefono. La manda
// l'assistente (Automation-BOT, POST /api/avvisi) a chi ha il ruolo sviluppatore
// e le notifiche accese lì. Parte solo «c'è qualcosa di nuovo»: né il testo né
// chi l'ha scritto. Se non riesce non importa: è tutto in «Come va l'app».
import { auth } from "./firebase-auth";
import { ASSISTANT_URL } from "./assistantLink";
import { USE_EMULATOR } from "./firebase-db";

const URL_ALERTS = import.meta.env.VITE_DEVELOPER_ALERT_URL ?? (USE_EMULATOR ? "" : new URL("api/avvisi", ASSISTANT_URL).href);

/** kind: "errore" | "segnalazione". */
export async function alertDeveloper(kind) {
  if (!URL_ALERTS || !auth.currentUser) return;
  try {
    const token = await auth.currentUser.getIdToken();
    // Testo semplice e risposta ignorata: così il browser non chiede il permesso tra siti.
    await fetch(URL_ALERTS, { method: "POST", mode: "no-cors", headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ tipo: kind, tokens: { menu: token } }) });
  } catch { /* l'avviso è un di più */ }
}
