// Il menù dei clienti anche senza rete: il service worker (public/sw.js) tiene sul
// telefono la pagina, i caratteri e le foto già viste; i piatti li tiene Firestore
// (firebase-db.js). Solo per i clienti: cassa e app Android hanno il loro modo.
import { inAndroidApp } from "./common/androidApp.js";
import { getDesktopBridge } from "./desktop";
import { WITHOUT_STORAGE } from "./browserStorage";
import { subscribeMenuConfirmed } from "./menuData";
import { serviceNow } from "./core/service.js";

const SEEN_KEY = "mdp.menuSeenOn";

// Prima il menù sullo schermo, poi il resto: la connessione qui è spesso debole.
const pageLoaded = () => new Promise((resolve) => {
  if (document.readyState === "complete") resolve();
  else window.addEventListener("load", resolve, { once: true });
});

/** → true quando il menù si può riaprire senza rete. */
export async function keepMenuOffline() {
  const { serviceWorker } = navigator;
  if (!import.meta.env.PROD || !serviceWorker || WITHOUT_STORAGE || inAndroidApp() || getDesktopBridge()) return false;
  try {
    await pageLoaded();
    await serviceWorker.register("/sw.js");
    const { active } = await serviceWorker.ready;
    // Foto e caratteri di questa prima visita sono arrivati prima di lui.
    active.postMessage({ type: "keep", urls: performance.getEntriesByType("resource").map((r) => r.name) });
    return true;
  } catch (err) {
    console.warn("[menù] Non disponibile senza rete:", err);
    return false;
  }
}

/** onChange(confermato dal server?), e segna in che giorno il menù era sicuramente quello giusto. → per smettere */
export const followMenuDate = (onChange) => subscribeMenuConfirmed((confirmed) => {
  if (confirmed) try { localStorage.setItem(SEEN_KEY, serviceNow().day); } catch { /* il PDF esce senza data */ }
  onChange(confirmed);
});

/** "31/12/2026" nel modo della lingua scelta, o "" se non si sa. */
export function menuDate(lang) {
  try {
    const day = localStorage.getItem(SEEN_KEY);
    return day ? new Date(`${day}T12:00`).toLocaleDateString(lang === "en" ? "en-GB" : lang) : "";
  } catch { return ""; }
}
