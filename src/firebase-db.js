// Firebase configuration — Firestore ONLY (the menu database).
// This file does NOT import "firebase/auth": it is included on every visit
// to the public site, so we keep it as light as possible.
// Admin access (firebase/auth, much heavier) lives in firebase-auth.js
// and is only downloaded when someone clicks "Gestione menù".
import { WITHOUT_STORAGE } from "./browserStorage"; // first: may hide a hung IndexedDB
import { emulatorHost } from "./emulatorHost";
import { initializeApp } from "firebase/app";
import {
  initializeFirestore,
  connectFirestoreEmulator,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
} from "firebase/firestore";

// Local emulator mode (Docker, see docker-compose.emulator.yml): used by
// `npm run dev:local` and the Playwright suite, so we never touch the real
// Firebase project and can run the app without real credentials (also
// useful for letting others try the project without their own Firebase
// account). The VITE_FIREBASE_* values are ignored by the emulator: any
// placeholder works (see .env.example).
export const USE_EMULATOR = import.meta.env.VITE_USE_FIREBASE_EMULATOR === "true";

// With the emulator, w<n>.localhost works on a data set of its own: the E2E
// suite gives each parallel worker one (tests/helpers/emulatorPorts.js).
function emulatorDataSet() {
  const match = USE_EMULATOR && /^(w\d+)\.localhost$/.exec(globalThis.location?.hostname || "");
  return match ? `-${match[1]}` : "";
}

export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID + emulatorDataSet(),
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

export const app = initializeApp(firebaseConfig);

// Persistent local cache (IndexedDB): once downloaded, the menu stays saved
// on the customer's phone. On later visits it shows up instantly, even on a
// slow or absent connection, while checking for newer updates in the
// background.
//
// We use persistentMultipleTabManager (not persistentSingleTabManager):
// with the "single tab" version, if the site is open in more than one
// tab/page of the same browser at once (e.g. "Menù" and "Gestione menù"
// open together, or two tabs during a test), the second tab fails to
// acquire the cache and save operations stay pending forever, with no
// visible error. The "multi tab" version correctly coordinates the tabs
// with each other and avoids this deadlock.
//
// In memory only when the browser's IndexedDB doesn't answer (browserStorage.js).
//
// useFetchStreams — Safari (on an iPhone every browser is Safari underneath)
// holds back the last piece of a fetch() stream until more data comes, i.e.
// until the server's next heartbeat 30 s later: updates showed up half a
// minute late and the floor plan, waiting for its tables, ignored every
// gesture. There the SDK uses XMLHttpRequest instead, which delivers at once;
// elsewhere it keeps fetch(), a little quicker. The option isn't in the SDK's
// public types: when updating Firebase, floor-plan.spec.js ("su iPhone") tells
// whether it still works.
const { userAgent = "" } = globalThis.navigator || {};
const IS_SAFARI = /AppleWebKit\//.test(userAgent) && !/Chrome\//.test(userAgent);

export const db = initializeFirestore(app, {
  ...(IS_SAFARI ? { useFetchStreams: false } : null),
  localCache: WITHOUT_STORAGE
    ? memoryLocalCache()
    : persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});

if (USE_EMULATOR) {
  // 127.0.0.1, not localhost: Firestore's requests carry the cookies of the host
  // they go to, and localhost collects those of every local project. Past 8 KB
  // the emulator leaves the CORS header out and the browser discards its answers.
  // From a phone on the home network it's the computer that served the page.
  connectFirestoreEmulator(db, emulatorHost(globalThis.location?.hostname, "127.0.0.1"), Number(import.meta.env.VITE_EMULATOR_FIRESTORE_PORT) || 8080);
}
