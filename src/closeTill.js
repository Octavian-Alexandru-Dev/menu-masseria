// Chiudere il programma della cassa (client Windows): un solo modo, con la
// stessa conferma, da ogni punto in cui si può fare — barra in alto, cassa
// bloccata, schermata di accesso, rotella «Cassa».
import { confirmAction } from "./confirmDialog";
import { getDesktopBridge } from "./desktop";

/** false in un browser e con i client 1.0, che non sanno chiudersi. */
export const canCloseTill = () => typeof getDesktopBridge()?.quitApp === "function";

export function closeTillMessage(openTables = 0) {
  const tables = openTables === 0 ? "" : openTables === 1 ? "C'è ancora 1 tavolo aperto: resta salvato. " : `Ci sono ancora ${openTables} tavoli aperti: restano salvati. `;
  return `${tables}Finché è chiuso, comande e preconti dai telefoni non si stampano. Per riaprirlo, tocca la sua icona sul desktop.`;
}

export async function closeTill({ openTables = 0 } = {}) {
  const sure = await confirmAction({
    title: "Chiudere il programma della cassa?", message: closeTillMessage(openTables), confirmLabel: "Sì, chiudi", cancelLabel: "No, resta aperto", danger: true,
  });
  if (sure) getDesktopBridge().quitApp();
}
