// Un tavolo nuovo dal telefono (Tavoli > Nuovo tavolo), aperto sulla sua comanda.
export async function openPhoneTable(page, n) {
  await page.getByRole("button", { name: /nuovo tavolo/i }).click();
  await page.getByRole("textbox", { name: "Numero tavolo" }).or(page.getByRole("spinbutton", { name: "Numero tavolo" })).fill(String(n));
  await page.getByRole("button", { name: `Apri tavolo ${n}` }).click();
}
