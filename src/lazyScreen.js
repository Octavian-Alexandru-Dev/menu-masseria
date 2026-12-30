// Una schermata scaricata solo quando serve. Se non si scarica (il Wi-Fi salta
// un attimo, o l'app è stata appena aggiornata e quel file non c'è più) la
// pagina si ricarica da sola appena il sito risponde: riprovare senza ricaricare
// non basta, il browser si ricorda il file fallito. Una volta sola: se non
// serve, ci pensa AppErrorBoundary.jsx.
import { lazy } from "react";

const RELOADED_KEY = "mdp.screenReload";
const ONCE_EVERY_MS = 60_000;
const TRIES_AFTER_MS = [300, 1500, 3000];
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** Il sito risponde? Prova per qualche secondo. */
export async function siteAnswers() {
  for (const ms of TRIES_AFTER_MS) {
    await wait(ms);
    try { if ((await fetch(window.location.href, { cache: "no-store" })).ok) return true; } catch { /* ancora senza rete */ }
  }
  return false;
}

/** Segna che si sta ricaricando. false: appena fatto, o non si può segnare (si ricaricherebbe all'infinito). */
export function mayReload() {
  try {
    if (Date.now() - Number(sessionStorage.getItem(RELOADED_KEY) || 0) < ONCE_EVERY_MS) return false;
    sessionStorage.setItem(RELOADED_KEY, String(Date.now()));
    return true;
  } catch { return false; }
}

async function loadOrReload(load) {
  try { return await load(); } catch (err) {
    console.warn("[app] Schermata non scaricata:", err);
    if (!await siteAnswers() || !mayReload()) throw err;
    window.location.reload();
    return new Promise(() => {}); // resta «Caricamento…» finché la pagina riparte
  }
}

/** load: () => import("./Schermata") */
export const lazyScreen = (load) => lazy(() => loadOrReload(load));
