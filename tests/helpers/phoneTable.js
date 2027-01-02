import { expect } from "@playwright/test";

// Un tavolo nuovo dal telefono (Tavoli > Nuovo tavolo), aperto sulla sua comanda:
// si aspetta che sia aperto davvero, prima di tornare indietro o parlare.
export async function openPhoneTable(page, n) {
  await page.getByRole("button", { name: /nuovo tavolo/i }).click();
  await page.getByRole("textbox", { name: "Numero tavolo" }).or(page.getByRole("spinbutton", { name: "Numero tavolo" })).fill(String(n));
  await page.getByRole("button", { name: `Apri tavolo ${n}` }).click();
  await expect(page.getByRole("button", { name: "Apri la comanda del tavolo" })).toBeVisible({ timeout: 10_000 });
}
