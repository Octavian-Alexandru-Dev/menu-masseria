import { test, expect } from "./helpers/test.js";
import { TEST_ADMIN, TEST_WAITER } from "./test-env";
import { staffLogin } from "./helpers/staffLogin";
import { PHONE } from "./helpers/phone";

// Collegamento all'assistente nella barra in alto dell'area staff
// (PhoneApp.jsx, assistantLink.js): stessa scheda, nome utente nel link.
// La barra deve restare su una riga anche con un pulsante in più.
test.use(PHONE);

for (const [who, account] of [["cameriere", TEST_WAITER], ["admin", TEST_ADMIN]]) {
  test(`${who}: "Assistente" nella barra in alto apre l'assistente con il nome utente`, async ({ page }) => {
    await page.goto("/?area=staff");
    await staffLogin(page, account);
    const bar = page.getByRole("banner");
    const link = bar.getByRole("link", { name: "Assistente" });
    await expect(link).toBeVisible({ timeout: 10_000 });
    await expect(link).not.toHaveAttribute("target", "_blank");
    const href = new URL(await link.getAttribute("href"));
    expect(href.origin).toBe("https://automation-bot.automation-bot.workers.dev");
    const user = account.email.includes("@staff.masseria.local") ? account.email.split("@")[0] : account.email;
    expect(href.searchParams.get("utente")).toBe(user.toLowerCase());
    // Tutto nella larghezza del telefono: niente scorrimento orizzontale.
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth)).toBe(true);
    await expect(bar.getByRole("link", { name: "HACCP" })).toBeVisible();
    await expect(bar.getByRole("heading", { level: 1 })).toHaveCount(1); // sul telefono la dice la barra in basso: il titolo resta per chi usa un lettore di schermo
  });
}
