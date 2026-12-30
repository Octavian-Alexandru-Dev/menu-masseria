import { test, expect } from "./helpers/test.js";
import { TEST_ADMIN, TEST_WAITER } from "./test-env";
import { staffLogin } from "./helpers/staffLogin";
import { PHONE } from "./helpers/phone";

// Collegamento all'HACCP nella barra in alto dell'area staff (PhoneApp.jsx,
// haccpLink.js): stessi account, sito separato. Il link porta il nome utente
// così l'HACCP lo trova già scritto, e si apre nella stessa scheda (dall'HACCP
// "Sala" riporta qui). Non si apre il sito vero: si controlla dove punta.
test.use(PHONE);

for (const [who, account] of [["cameriere", TEST_WAITER], ["admin", TEST_ADMIN]]) {
  test(`${who}: "HACCP" nella barra in alto apre l'HACCP nella stessa scheda con il nome utente`, async ({ page }) => {
    await page.goto("/?area=staff");
    await staffLogin(page, account);
    const link = page.getByRole("banner").getByRole("link", { name: "HACCP" });
    await expect(link).toBeVisible({ timeout: 10_000 });
    await expect(link).not.toHaveAttribute("target", "_blank");
    const href = new URL(await link.getAttribute("href"));
    expect(href.origin).toBe("https://haccp.masseria-della-piana.it");
    const user = account.email.includes("@staff.masseria.local") ? account.email.split("@")[0] : account.email;
    expect(href.searchParams.get("utente")).toBe(user.toLowerCase());
    // Gli altri pulsanti della barra restano.
    await expect(page.getByRole("banner").getByRole("button", { name: "Profilo" })).toBeVisible();
  });
}
