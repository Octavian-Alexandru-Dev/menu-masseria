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
import { DEVICES, preparePage, record, shiftClock } from "./director.js";
import { backThen } from "./patch.js";
import { compareScreens } from "./screens.js";
import { person, setStage } from "./stage.js";

const READY = 45_000; // la prima apertura, prima di registrare: su un Mac carico può volerci tanto

const OUT = process.env.TUTORIALS_DIR || path.resolve(import.meta.dirname, "../.recordings/tutorials");
const BEFORE = process.env.TUTORIALS_BEFORE; // riprese di prima, di cui si rifà un pezzo (patch.js)
const CHECK = Boolean(process.env.TUTORIALS_CHECK); // si confronta soltanto, senza riprendere
const only = (process.env.TUTORIALS || "").split(",").filter(Boolean); // "phone/comanda,till/conto"

for (const device of Object.keys(DEVICES)) {
  for (const [id, script] of Object.entries(SCRIPTS)) {
    const name = `${device}/${id}`;
    if (only.length && !only.includes(name)) continue;
    test(name, async ({ browser }) => {
      const { durations } = JSON.parse(fs.readFileSync(path.join(OUT, name, "voice.json"), "utf8"));
      const shift = BEFORE ? backThen(JSON.parse(fs.readFileSync(path.join(BEFORE, name, "frames", "timeline.json"), "utf8")), Date.now()) : 0;
      await setStage(shift);
      const who = await person(script.as);
      // Una cassa accesa (con una finta stampante): comande e preconti risultano stampati.
      let till = null;
      if (device === "phone") {
        till = await browser.newPage({ viewport: { width: 1280, height: 800 } });
        if (shift) await shiftClock(till, shift);
        await installDesktopBridgeMock(till, { savedLogin: TEST_WAITER });
        await till.goto("/?area=staff");
        await expect(till.getByRole("navigation", { name: "Sezioni della sala" })).toBeVisible({ timeout: READY });
      }
      const page = await browser.newPage({ viewport: DEVICES[device].size, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
      if (shift) await shiftClock(page, shift);
      await preparePage(page, device);
      if (device === "till") await installDesktopBridgeMock(page, { savedLogin: who });
      await page.goto("/?area=staff");
      if (device === "phone") await staffLogin(page, who);
      await expect(page.getByRole("button", { name: /^Tavolo 1,/ })).toBeVisible({ timeout: READY });
      await expect(page.getByRole("button", { name: new RegExp(`^Tavolo ${TABLES.booked}, Famiglia Bianchi`) })).toBeVisible();
      await page.evaluate(() => globalThis.document.fonts.ready);
      await page.waitForTimeout(1500);
      const steps = script.steps[device];
      const dir = path.join(OUT, name);
      if (CHECK) await compareScreens(page, device, steps, { dir, before: path.join(BEFORE, name, "frames") });
      else {
        const planFile = path.join(dir, "plan.json");
        const live = fs.existsSync(planFile) ? JSON.parse(fs.readFileSync(planFile, "utf8")).filter((s) => s.old === null).flatMap((s) => s.steps) : null;
        await record(page, device, steps, durations, path.join(dir, "frames"), { live });
      }
      await page.close();
      await till?.close();
    });
  }
}
