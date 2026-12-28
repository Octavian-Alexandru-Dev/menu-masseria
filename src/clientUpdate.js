// Quando il programma della cassa (desktop-client/) non riesce ad aggiornarsi:
// cosa dire a chi è alla cassa. Le versioni prima della 1.5.1 cercano gli
// aggiornamenti in un posto che non esiste più: riprovare è inutile, va
// installata a mano una volta quella nuova.
import site from "../site.config.js";

export const CLIENT_DOWNLOAD_URL = import.meta.env?.VITE_CLIENT_DOWNLOAD_URL || site.tillDownloadUrl;
const FIRST_SELF_UPDATING = [1, 5, 1];
const DETAIL_MAX = 90;

/** Una versione che non si può leggere (es. "test") si considera aggiornata. */
export function updatesItself(version) {
  const parts = /^(\d+)\.(\d+)\.(\d+)/.exec(version || "")?.slice(1).map(Number);
  if (!parts) return true;
  const i = parts.findIndex((n, k) => n !== FIRST_SELF_UPDATING[k]);
  return i === -1 || parts[i] > FIRST_SELF_UPDATING[i];
}

/** → { key, text, detail?, download? }; key: lo stesso avviso, chiuso una volta, non torna. */
export function updateFailure(version, error) {
  if (!updatesItself(version)) {
    return { key: "outdated", text: `Questa cassa ha una versione vecchia del programma (${version}), che non si aggiorna più da sola. Scarica e installa quella nuova: impostazioni e accesso restano.`, download: CLIENT_DOWNLOAD_URL };
  }
  // Gli errori di rete arrivano con tutta la risposta del server: basta l'inizio.
  const line = String(error || "").split(/\\n|\n/)[0].trim();
  const detail = line.length > DETAIL_MAX ? `${line.slice(0, DETAIL_MAX)}…` : line;
  return { key: detail, text: "Aggiornamento del programma non riuscito: riproverà da solo più tardi.", detail };
}
