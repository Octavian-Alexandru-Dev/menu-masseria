import { test, expect } from "./helpers/test.js";
import { TEST_ADMIN, TEST_WAITER } from "./test-env";
import { staffLogin } from "./helpers/staffLogin";
import { PHONE, sheet } from "./helpers/phone";
import { haccpEnv, headersInside, siteProblems, withHaccpHeaders } from "../scripts/site/rules.js";

// L'HACCP è un'area di quest'app (src/areas.js, haccpLink.js): sta allo stesso
// indirizzo, a /haccp/, quindi si apre già dentro e senza chiedere niente.
// Qui è finto: quello vero lo costruisce scripts/build-site.js.
test.describe("Dal telefono", () => {
  test.use(PHONE);

  for (const [who, account] of [["cameriere", TEST_WAITER], ["admin", TEST_ADMIN]]) {
    test(`${who}: le tre aree in alto, «HACCP» si apre nella stessa scheda e sullo stesso sito`, async ({ page, baseURL }) => {
      await page.route("**/haccp/", (r) => r.fulfill({ contentType: "text/html", body: "<title>HACCP</title>" }));
      await page.goto("/?area=staff");
      await staffLogin(page, account);
      const top = page.getByRole("banner");
      const areas = top.getByRole("navigation", { name: "Aree dell'app" });
      await expect(areas.getByRole("link")).toHaveText(["Sala", "HACCP", "Assistente"], { timeout: 10_000 });
      await expect(areas.getByRole("link", { name: "Sala" })).toHaveAttribute("aria-current", "page");
      for (const link of await areas.getByRole("link").all()) expect((await link.boundingBox()).height).toBeGreaterThanOrEqual(48);
      expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth - globalThis.innerWidth)).toBeLessThanOrEqual(0);

      // In una pagina interna c'è solo «indietro»; le aree tornano con lei chiusa.
      await top.getByRole("button", { name: "Profilo" }).click();
      await expect(sheet(page, "Profilo")).toBeVisible();
      await sheet(page, "Profilo").getByRole("button", { name: "Tavoli" }).click();

      await areas.getByRole("link", { name: "HACCP" }).click();
      await expect(page).toHaveURL(new URL("/haccp/", baseURL).href);
    });
  }
});

test.describe("Il passaggio da un'area all'altra (common/areaMotion.js)", () => {
  test.use(PHONE);

  test("la barra accende subito l'area toccata e il contenuto si muove nel suo verso; al ritorno, all'indietro", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.addInitScript(() => {
      globalThis.moves = JSON.parse(globalThis.sessionStorage.getItem("test.moves") || "[]");
      new globalThis.MutationObserver(() => {
        const { areaEnter, areaLeave } = globalThis.document.documentElement.dataset;
        if (!areaEnter && !areaLeave) return;
        const lit = globalThis.document.querySelector("area-bar [aria-current]")?.textContent;
        globalThis.moves.push(areaEnter ? `entra ${areaEnter}` : `esce ${areaLeave}, accesa ${lit}`);
        globalThis.sessionStorage.setItem("test.moves", JSON.stringify(globalThis.moves));
      }).observe(globalThis.document, { attributes: true, subtree: true, attributeFilter: ["data-area-enter", "data-area-leave"] });
    });
    // Un finto HACCP, da cui si torna in Sala lasciando lo stesso appunto.
    await page.route("**/haccp/", (r) => r.fulfill({ contentType: "text/html", body: `<title>HACCP</title><a href="/?area=staff" onclick='sessionStorage.setItem("mdp.area-move", JSON.stringify({ from: "haccp", at: Date.now() }))'>Sala</a>` }));
    await page.goto("/?area=staff");
    await staffLogin(page, TEST_WAITER);
    const areas = page.getByRole("navigation", { name: "Aree dell'app" });
    await areas.getByRole("link", { name: "HACCP" }).click();
    await expect(page).toHaveTitle("HACCP"); // anche in Sala c'è un «Sala» da toccare
    await page.getByRole("link", { name: "Sala" }).click();
    await expect(areas.getByRole("link", { name: "Sala" })).toHaveAttribute("aria-current", "page");
    await expect.poll(() => page.evaluate(() => globalThis.moves)).toEqual(["esce next, accesa HACCP", "entra back"]);
  });

  test("senza rete l'assistente a tutta pagina non si apre: si resta qui e si legge perché", async ({ page, context }) => {
    await page.goto("/?area=staff");
    await staffLogin(page, TEST_WAITER);
    const bar = page.getByRole("navigation", { name: "Aree dell'app" });
    await expect(bar.getByRole("link", { name: "Assistente" })).toBeVisible();
    await context.setOffline(true);
    await bar.getByRole("link", { name: "Assistente" }).click();
    await expect(page.getByText("Senza rete Assistente non si apre. Qui puoi continuare.")).toBeVisible();
    await expect(page).toHaveURL(/area=staff/);
    await context.setOffline(false);
  });

  test("chi ha chiesto meno movimento passa senza animazione", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.route("**/haccp/", (r) => r.fulfill({ contentType: "text/html", body: "<title>HACCP</title>" }));
    await page.goto("/?area=staff");
    await staffLogin(page, TEST_WAITER);
    await page.getByRole("link", { name: "HACCP" }).click();
    await expect(page).toHaveURL(/\/haccp\/$/);
  });
});

test.describe("Un sito solo per menù e HACCP (scripts/site/rules.js)", () => {
  test("le intestazioni dell'HACCP valgono solo sotto /haccp/, dopo quelle del menù", () => {
    const haccp = { hosting: { headers: [{ source: "**", headers: ["a"] }, { source: "/", headers: ["b"] }, { source: "/assets/**", headers: ["c"] }, { source: "**/*.@(html)", headers: ["d"] }] } };
    expect(headersInside(haccp.hosting.headers).map((h) => h.source)).toEqual(["/haccp", "/haccp/**", "/haccp/", "/haccp/assets/**", "/haccp/**/*.@(html)"]);
    const menu = { hosting: { public: "dist", headers: [{ source: "/x", headers: [] }] }, firestore: {} };
    const once = withHaccpHeaders(menu, haccp);
    expect(once.hosting.headers[0].source).toBe("/x");
    expect(withHaccpHeaders(once, haccp)).toEqual(once);
  });

  test("ogni app si costruisce con le sue impostazioni, e se manca un pezzo non si pubblica", () => {
    expect(haccpEnv({ PATH: "/bin", VITE_A: "menù", VITE_B: "menù", HACCP_VITE_A: "haccp" })).toEqual({ PATH: "/bin", VITE_A: "haccp" });
    const good = { menuHtml: "<html>", menuWorker: 'ASSETS = ["/assets/y.js"]', haccpHtml: '<script src="/haccp/assets/x.js">', haccpWorker: '["/haccp/assets/x.js"]' };
    expect(siteProblems(good)).toEqual([]);
    expect(siteProblems({ ...good, haccpHtml: "" })).toEqual(["manca l'HACCP"]);
    expect(siteProblems({ ...good, haccpHtml: '<script src="/assets/x.js">' })).toHaveLength(1);
    expect(siteProblems({ ...good, haccpWorker: "" })).toHaveLength(1);
    expect(siteProblems({ ...good, menuWorker: "ASSETS = [/* __MENU_ASSETS__ */]" })).toEqual(["il menù non si aprirebbe senza rete"]);
  });
});
