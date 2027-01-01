import { test, expect } from "./helpers/test.js";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /area riservata|staff area/i }).click();
});

test("shows the login form with email and password fields", async ({ page }) => {
  await expect(page.getByRole("textbox", { name: "Nome utente", exact: true })).toBeVisible();
  await expect(page.locator('input[type="password"]')).toBeVisible();
  await expect(page.getByRole("button", { name: /accedi|login|sign in/i })).toBeVisible();
});

test("rejects invalid credentials with an error message", async ({ page }) => {
  await page.getByRole("textbox", { name: "Nome utente", exact: true }).fill("nonexistent-user@example.com");
  await page.locator('input[type="password"]').fill("wrong-password");
  await page.getByRole("button", { name: /accedi|login|sign in/i }).click();
  await expect(page.getByText(/non corrett|non riuscito|invalid|failed/i)).toBeVisible({ timeout: 10_000 });
});

test("mostra e nasconde la password dal pulsante dedicato", async ({ page }) => {
  const pass = page.getByLabel("Password", { exact: true });
  await pass.fill("segreta123");
  await expect(pass).toHaveAttribute("type", "password");
  const show = page.getByRole("button", { name: "Mostra password" });
  await expect(show).toHaveAttribute("aria-pressed", "false");
  await show.click();
  await expect(pass).toHaveAttribute("type", "text");
  const hide = page.getByRole("button", { name: "Nascondi password" });
  await expect(hide).toHaveAttribute("aria-pressed", "true");
  await hide.click();
  await expect(pass).toHaveAttribute("type", "password");
});
