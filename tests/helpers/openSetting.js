// Helper condiviso per aprire una voce di Impostazioni del menù passando dalla
// sua categoria (src/core/settingsTree.js), sia sul telefono (sheet) sia alla
// cassa (region).
import { SETTINGS_ITEMS, categoryOfSetting } from "../../src/core/settingsTree.js";
import { sheet } from "./phone.js";

export function categoryLabelFor(itemLabel) {
  const item = SETTINGS_ITEMS.find((i) => i.label === itemLabel);
  return item ? categoryOfSetting(item.key)?.label || null : null;
}

/** Telefono: da Impostazioni del menù apre Categoria → Voce → ritorna lo sheet della voce. */
export async function pickSettingSheet(page, itemLabel) {
  const cat = categoryLabelFor(itemLabel);
  const hub = sheet(page, "Impostazioni del menù");
  if (cat) {
    await hub.getByRole("button", { name: new RegExp(`^${cat}`) }).click();
    await sheet(page, cat).getByRole("button", { name: new RegExp(`^${itemLabel}`) }).click();
  } else {
    await hub.getByRole("button", { name: new RegExp(`^${itemLabel}`) }).click();
  }
  return sheet(page, itemLabel);
}

/** Telefono: clicca una voce (anche un'azione come «Vedi il menù dei clienti») dalla sua categoria. */
export async function clickSettingInPhone(page, itemLabel) {
  const cat = categoryLabelFor(itemLabel);
  const hub = sheet(page, "Impostazioni del menù");
  if (cat) {
    await hub.getByRole("button", { name: new RegExp(`^${cat}`) }).click();
    await sheet(page, cat).getByRole("button", { name: new RegExp(`^${itemLabel}`) }).click();
  } else {
    await hub.getByRole("button", { name: new RegExp(`^${itemLabel}`) }).click();
  }
}

/** Cassa: da Impostazioni del menù apre Categoria → Voce. */
export async function pickSettingInTill(page, itemLabel) {
  const cat = categoryLabelFor(itemLabel);
  const hub = page.getByRole("region", { name: "Impostazioni del menù" });
  if (cat) {
    await hub.getByRole("button", { name: new RegExp(`^${cat}`) }).click();
    await page.getByRole("region", { name: cat }).getByRole("button", { name: new RegExp(`^${itemLabel}`) }).click();
  } else {
    await hub.getByRole("button", { name: new RegExp(`^${itemLabel}`) }).click();
  }
}
