// Test della landing sulla build statica (dist/), servita da `astro preview`.
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests",
  fullyParallel: true,
  use: { baseURL: "http://127.0.0.1:4322" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "telefono", use: { ...devices["Pixel 5"] } },
  ],
  webServer: { command: "npm run build && npx astro preview --port 4322 --host 127.0.0.1 --ignore-lock", url: "http://127.0.0.1:4322/", reuseExistingServer: false, timeout: 180_000 },
});
