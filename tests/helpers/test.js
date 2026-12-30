// `test` ed `expect` di tutte le spec: quando un worker passa a un file nuovo,
// il suo database torna ai dati di partenza. Ogni file trova così gli stessi
// dati, qualunque file sia passato prima sullo stesso worker.
import { test as base } from "@playwright/test";
import { resetProject } from "./seed.js";

let readyFor = null; // file per cui i dati di questo worker sono puliti

export const test = base.extend({
  // Playwright vuole qui uno schema di destrutturazione, anche vuoto.
  // eslint-disable-next-line no-empty-pattern
  freshData: [async ({}, use, testInfo) => {
    if (readyFor !== testInfo.file) {
      await resetProject();
      readyFor = testInfo.file;
    }
    await use();
  // Tempo suo, fuori da quello del test: il primo reset di un progetto nuovo
  // carica la fotografia di seed-data e su una macchina carica è lento.
  }, { auto: true, timeout: 90_000 }],
});

// Il resto (expect, devices, _electron…) è quello di Playwright.
export * from "@playwright/test";
