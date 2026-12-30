import process from "node:process";
import { defineConfig } from "@playwright/test";
import base from "./playwright.config.js";
import { APP_URL } from "./tests/helpers/appUrl.js";

// Video e demo usano il progetto di base, preparato dai loro copioni: niente
// database per worker (playwright.config.js lo accende quando viene importato).
delete process.env.MDP_E2E_ISOLATE;

// Registrazione dei video della guida (docs/tutorial.md): stesso emulatore e
// stessa build dei test E2E. Uno alla volta: condividono i tavoli aperti.
export default defineConfig({
  testDir: "./demo/tutorials",
  testMatch: /tutorials\.demo\.js$/,
  outputDir: "./demo/.recordings/playwright",
  globalSetup: base.globalSetup,
  globalTeardown: base.globalTeardown,
  webServer: base.webServer,
  workers: 1,
  reporter: "list",
  timeout: 240_000,
  use: {
    baseURL: APP_URL, locale: "it-IT", timezoneId: process.env.TZ || "Europe/Rome", actionTimeout: 10_000,
    launchOptions: { args: ["--lang=it-IT"], env: { ...process.env, LANGUAGE: "it", LANG: "it_IT.UTF-8" } }, // date e ore all'italiana
  },
});
