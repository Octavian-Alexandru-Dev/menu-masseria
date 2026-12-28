// When the browser's own database (IndexedDB) stops answering.
//
// Firestore's offline cache, Firebase Auth's session and the remembered
// password all live in IndexedDB, and Firebase waits for it before sending
// anything: in a browser whose IndexedDB hangs (opening it neither succeeds
// nor fails) the app would stay on "Caricamento…" for ever, without a single
// request to the server.
//
// The way out: MenuApp.jsx notices that nothing arrives, checks IndexedDB
// (storageResponds) and reloads the page without it (restartWithoutStorage).
// In that mode the menu isn't kept for offline use and the staff sign in
// once more (Auth falls back to localStorage), but everything works.
const FLAG = "mdp.noIndexedDB";
// Then the normal mode is tried again: the browser may have been restarted
// or have recovered.
const RETRY_AFTER_MS = 60 * 60_000;

function readFlag() {
  try {
    const since = Number(sessionStorage.getItem(FLAG));
    return since > 0 && Date.now() - since < RETRY_AFTER_MS;
  } catch {
    return false;
  }
}

export const WITHOUT_STORAGE = typeof window !== "undefined" && readFlag();

// Hidden rather than handled one library at a time: every Firebase module
// (Auth, the heartbeat behind each request) already copes with a browser
// that has no IndexedDB, none with one that never answers.
if (WITHOUT_STORAGE) {
  try {
    Object.defineProperty(window, "indexedDB", { value: undefined, configurable: true });
  } catch { /* not redefinable here: Firestore still uses its in-memory cache */ }
}

const answerOf = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

// Firestore's own database has to be read, not just any database opened: a
// transaction left hanging (another tab, the browser itself) blocks that one
// while every other database keeps working.
async function readFirestoreStorage() {
  const existing = await indexedDB.databases?.() || [];
  const name = existing.map((d) => d.name).find((n) => n?.startsWith("firestore/"));
  const db = await answerOf(indexedDB.open(name || "mdp-probe"));
  try {
    const stores = [...db.objectStoreNames];
    if (stores.length > 0) await answerOf(db.transaction(stores, "readonly").objectStore(stores[0]).count());
  } finally {
    db.close();
  }
}

/** false only when the browser's storage gives no answer at all (an error is an answer). */
export function storageResponds(timeoutMs = 2000) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), timeoutMs);
    readFirestoreStorage().catch(() => {}).then(() => { clearTimeout(timer); resolve(true); });
  });
}

/** Reloads the page without IndexedDB. false (and no reload) if that's already the case. */
export function restartWithoutStorage() {
  if (WITHOUT_STORAGE) return false;
  try {
    sessionStorage.setItem(FLAG, String(Date.now()));
  } catch {
    return false; // couldn't remember it: it would reload for ever
  }
  window.location.reload();
  return true;
}
