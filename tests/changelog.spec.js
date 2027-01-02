import fs from "node:fs";
import { test, expect } from "./helpers/test.js";
import { TEST_ADMIN, TEST_WAITER } from "./test-env";
import { staffLogin } from "./helpers/staffLogin";
import { PHONE, sheet } from "./helpers/phone";
import { installDesktopBridgeMock } from "./helpers/desktopBridge";
import { pickSettingInTill } from "./helpers/openSetting";
import {
  ECOSYSTEM_VERSION, RELEASES, formatReleaseDate, hasUnreadRelease, releasesFor, validateReleases,
} from "../src/common/changelog.js";

test.describe("Novità e versioni (logica)", () => {
  test("cronologia valida, ordinata e allineata alla versione di package.json", () => {
    const pkg = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"));
    expect(validateReleases(RELEASES)).toEqual([]);
    expect(ECOSYSTEM_VERSION).toBe(pkg.version);
    expect(RELEASES.length).toBeGreaterThanOrEqual(10);
    expect(releasesFor("haccp").every((r) => r.apps.includes("haccp"))).toBe(true);
    expect(releasesFor("assistente").every((r) => r.apps.includes("assistente"))).toBe(true);
    expect(formatReleaseDate("2027-01-01")).toBe("1 gen 2027");
    expect(hasUnreadRelease("")).toBe(true);
    expect(hasUnreadRelease(ECOSYSTEM_VERSION)).toBe(false);
    expect(validateReleases([{ version: "bad" }]).length).toBeGreaterThan(0);
  });
});

test.describe("Novità e versioni dal telefono", () => {
  test.use(PHONE);

  test("un cameriere apre la cronologia dal Profilo, filtra per app e il bollino sparisce", async ({ page }) => {
    await page.goto("/?area=staff");
    await staffLogin(page, TEST_WAITER);
    await page.getByRole("banner").getByRole("button", { name: /Profilo/ }).click();
    const profile = sheet(page, "Profilo");
    const row = profile.getByRole("button", { name: /Novità e versioni/ });
    await expect(row).toContainText(`Versione ${ECOSYSTEM_VERSION}`);
    await expect(row).toContainText("Nuova");
    await row.click();

    const dialog = sheet(page, "Novità e versioni");
    await expect(dialog.getByText(`v${ECOSYSTEM_VERSION}`).first()).toBeVisible();
    await expect(dialog.getByText("Versione attuale", { exact: true })).toBeVisible();
    await expect(dialog.getByText("v0.1.0")).toBeVisible();

    await dialog.getByRole("button", { name: "HACCP", exact: true }).click();
    await expect(dialog.getByText("v0.1.0")).toHaveCount(0);
    await expect(dialog.getByText(`v${ECOSYSTEM_VERSION}`).first()).toBeVisible();

    const noSideScroll = await page.evaluate(() => [...globalThis.document.querySelectorAll("[role=dialog] *, html")]
      .every((el) => el.scrollWidth <= el.clientWidth + 1 || ["visible", "hidden"].includes(globalThis.getComputedStyle(el).overflowX)));
    expect(noSideScroll).toBe(true);

    await dialog.getByRole("button", { name: "Profilo", exact: true }).click();
    await expect(profile.getByRole("button", { name: /Novità e versioni/ })).not.toContainText("Nuova");
  });
});

test("Novità e versioni alla cassa: raggiungibile da Menù › Impostazioni", async ({ page }) => {
  await installDesktopBridgeMock(page);
  await page.goto("/?area=staff");
  await staffLogin(page, TEST_ADMIN);
  await page.getByRole("navigation", { name: "Sezioni" }).getByRole("button", { name: "Menù" }).click();
  await page.getByRole("button", { name: "Impostazioni" }).click();
  await pickSettingInTill(page, "Novità e versioni");
  const panel = page.getByRole("region", { name: "Novità e versioni" });
  await expect(panel.getByText(`v${ECOSYSTEM_VERSION}`).first()).toBeVisible();
  await expect(panel.getByText("Versione attuale", { exact: true })).toBeVisible();
});
