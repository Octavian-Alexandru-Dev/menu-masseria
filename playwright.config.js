import { totalmem } from "node:os";
import { defineConfig, devices } from "@playwright/test";
import { APP_PORT, APP_URL } from "./tests/helpers/appUrl.js";
import { AUTH_PORT, FIRESTORE_PORT } from "./tests/helpers/emulatorPorts.js";

// Un database per worker (tests/helpers/emulatorPorts.js): ogni processo worker
// rilegge questo file con il proprio TEST_PARALLEL_INDEX.
process.env.MDP_E2E_ISOLATE = "1";
const worker = process.env.TEST_PARALLEL_INDEX;
const baseURL = worker === undefined ? APP_URL : APP_URL.replace("localhost", `w${worker}.localhost`);

// Con 8 GB (o meno) più di 3 worker vanno più lenti e fanno scadere i test:
// Chromium, emulatore e build si contendono la memoria.
const SMALL_MACHINE = totalmem() <= 8 * 1024 ** 3;

// L'intera suite gira contro gli emulatori Firebase locali (Docker), mai
// contro il progetto reale: globalSetup li avvia e li popola con dati demo
// (tests/global-setup.js), globalTeardown li spegne (tests/global-teardown.js),
// e l'app qui sotto viene costruita con VITE_USE_FIREBASE_EMULATOR=true così
// si collega all'emulatore invece che a ".env".
//
// Determinismo (vedi docs/testing.md): build di produzione invece del server
// di sviluppo (che compila ogni modulo al primo accesso, lento e variabile
// con più worker insieme), movimento ridotto (niente animazioni né
// scorrimenti "smooth" a metà quando si misura o si clicca), tempi larghi.
export default defineConfig({
  testDir: "./tests",
  globalSetup: "./tests/global-setup.js",
  globalTeardown: "./tests/global-teardown.js",
  fullyParallel: true,
  workers: Number(process.env.MDP_E2E_WORKERS) || (SMALL_MACHINE ? 3 : undefined),
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: "list",
  timeout: 30_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL,
    contextOptions: { reducedMotion: "reduce" },
    serviceWorkers: "block", // le richieste che passano da lì non si possono fingere; lo prova menu-offline.spec.js
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  // Tutte le spec insieme: nessuna divide i dati con un'altra in corso, anche
  // quelle con una cassa (stazione di stampa) accesa o che cambiano sala, menù
  // o proprietario.
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `npx vite build --outDir .e2e-dist --emptyOutDir --logLevel warn && npx vite preview --outDir .e2e-dist --port ${APP_PORT} --strictPort`,
    url: APP_URL,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      VITE_USE_FIREBASE_EMULATOR: "true",
      VITE_EMULATOR_FIRESTORE_PORT: String(FIRESTORE_PORT),
      VITE_EMULATOR_AUTH_PORT: String(AUTH_PORT),
      VITE_FIREBASE_API_KEY: "demo-key",
      VITE_FIREBASE_PROJECT_ID: "demo-masseria-test",
      VITE_FIREBASE_AUTH_DOMAIN: "localhost", // serve alla finestra di Google, che qui è quella dell'emulatore
      // Azzerate esplicitamente: senza questo, Vite le leggerebbe comunque
      // dal vero ".env" dello sviluppatore (queste due non vengono
      // sovrascritte sopra come le VITE_FIREBASE_*), facendo sì che il
      // pulsante "Carica foto" di Admin.jsx tenti un upload reale verso
      // Cloudinary durante i test invece di fallire in modo deterministico
      // con "Upload immagini non configurato" (cloudinary.js).
      VITE_CLOUDINARY_CLOUD_NAME: "",
      VITE_CLOUDINARY_UPLOAD_PRESET: "",
      // Widget dell'assistente (src/assistantWidget.js): indirizzo spento,
      // così i test non caricano il bot vero; assistant-widget.spec.js lo simula.
      // Funzioni accese nei test anche se sul sito sono spente (site.config.js
      // > features); com'è da spente lo prova onboarding.spec.js.
      VITE_FEATURES: "all",
      VITE_ASSISTANT_WIDGET_URL: "http://127.0.0.1:9/widget.js",
      // Nei test nessuna chiamata a GitHub per la versione dell'app Android.
      VITE_ANDROID_RELEASE_URL: "http://127.0.0.1:9/app-android",
      // I video della guida: indirizzo finto, lo simula tests/onboarding.spec.js.
      VITE_TUTORIAL_VIDEO_URL: "http://video.test/media",
      // Il servizio degli account comuni: spento, lo simulano i test (tests/helpers/accountService.js).
      VITE_ACCOUNT_URL: "http://127.0.0.1:9",
    },
  },
});
