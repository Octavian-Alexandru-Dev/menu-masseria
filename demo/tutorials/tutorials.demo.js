// Registra i video della guida: un "test" per copione e dispositivo. Si lancia
// con `npm run tutorials`, che prima prepara la voce (docs/tutorial.md).
import fs from "node:fs";
import process from "node:process";
import path from "node:path";
import { test, expect } from "@playwright/test";
import { staffLogin } from "../../tests/helpers/staffLogin.js";
import { installDesktopBridgeMock } from "../../tests/helpers/desktopBridge.js";
import { TEST_WAITER } from "../../tests/test-env.js";
import { SCRIPTS, TABLES } from "./scripts.js";
import { DEVICES, preparePage, record } from "./director.js";
import { person, setStage } from "./stage.js";

const OUT = path.resolve(import.meta.dirname, "../.recordings/tutorials");
const only = (process.env.TUTORIALS || "").split(",").filter(Boolean); // "phone/comanda,till/conto"

for (const device of Object.keys(DEVICES)) {
  for (const [id, script] of Object.entries(SCRIPTS)) {
    const name = `${device}/${id}`;
    if (only.length && !only.includes(name)) continue;
    test(name, async ({ browser }) => {
      const { durations } = JSON.parse(fs.readFileSync(path.join(OUT, name, "voice.json"), "utf8"));
      await setStage();
      const who = await person(script.as);
      // Una cassa accesa (con una finta stampante): comande e preconti risultano stampati.
      let till = null;
      if (device === "phone") {
        till = await browser.newPage({ viewport: { width: 1280, height: 800 } });
        await installDesktopBridgeMock(till, { savedLogin: TEST_WAITER });
        await till.goto("/?area=staff");
        await expect(till.getByRole("navigation", { name: "Sezioni della sala" })).toBeVisible();
      }
      const page = await browser.newPage({ viewport: DEVICES[device].size, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
      await preparePage(page, device);
      if (device === "till") await installDesktopBridgeMock(page, { savedLogin: who });
      await page.goto("/?area=staff");
      if (device === "phone") await staffLogin(page, who);
      await expect(page.getByRole("button", { name: /^Tavolo 1,/ })).toBeVisible();
      await expect(page.getByRole("button", { name: new RegExp(`^Tavolo ${TABLES.booked}, Famiglia Bianchi`) })).toBeVisible();
      await page.evaluate(() => globalThis.document.fonts.ready);
      await page.waitForTimeout(1500);
      await record(page, device, script.steps[device], durations, path.join(OUT, name, "frames"));
      await page.close();
      await till?.close();
    });
  }
}
