import fs from "node:fs";
import path from "node:path";
import { test, expect } from "./helpers/test.js";
import { emulatorHost } from "../src/emulatorHost.js";
import { allGood, buildEnv, cannotPrepare, emulatorEnv, failedAgain, homeAddresses, nextStep, publicAddress, readOptions, reasonFrom, refusal, secondsToNext, statusText } from "../scripts/staging/rules.js";
import { acceptancesOf, createNewStaff, removeNewStaff } from "./helpers/newStaff";
import { PHONE } from "./helpers/phone";
import { staffLogin } from "./helpers/staffLogin";
import { appSaying, createStagingRepo, fakeEmulators } from "./helpers/stagingRepo.js";

// Ambiente di prova sempre acceso (docs/ambiente-di-prova.md): le regole, e il
// programma vero su un progetto finto. Docker e npm qui sono finti: la prova con
// quelli veri si fa a mano, è descritta nel documento.
const OK = { folder: "/casa/prova", preparedFor: "/casa/prova", worktree: false, changed: [], foreignCommits: false, envFiles: [] };

test.describe("regole (logica)", () => {
  test("da un telefono gli emulatori sono sul computer della pagina; sullo stesso computer non cambia niente", () => {
    expect(["localhost", "w2.localhost", "127.0.0.1", "[::1]", "", undefined].map((h) => emulatorHost(h, "qui"))).toEqual(Array(6).fill("qui"));
    expect(["192.168.1.20", "computer.local", "localhost.example.com"].map((h) => emulatorHost(h, "qui"))).toEqual(["192.168.1.20", "computer.local", "localhost.example.com"]);
  });

  test("lavora solo in una cartella tutta sua, senza niente da perdere", () => {
    expect(refusal(OK)).toBeNull();
    expect(refusal({ worktree: true })).toMatch(/copia di lavoro/);
    expect(refusal({ ...OK, preparedFor: undefined })).toMatch(/non è stata preparata/);
    expect(refusal({ ...OK, preparedFor: "/altrove" })).toMatch(/spostata o copiata/);
    expect(refusal({ ...OK, changed: ["src/a.js"] })).toMatch(/non salvate \(src\/a\.js\)/);
    expect(refusal({ ...OK, foreignCommits: true })).toMatch(/su main non ci sono/);
    expect(refusal({ ...OK, envFiles: [".env"] })).toMatch(/credenziali/);
    const fresh = { worktree: false, leftovers: [".DS_Store"], branches: 1, stashes: false };
    expect(cannotPrepare(fresh)).toBeNull();
    for (const used of [{ worktree: true }, { leftovers: ["node_modules/"] }, { branches: 2 }, { stashes: true }]) expect(cannotPrepare({ ...fresh, ...used })).toBeTruthy();
  });

  test("una versione che non va si riprova tre volte, poi si aspetta la prossima o che qualcuno lo chieda", () => {
    expect(nextStep({ target: "b", good: "b" })).toBe("none");
    expect(nextStep({ target: "b", good: "a" })).toBe("update");
    let failed = null;
    for (const tries of [1, 2, 3]) {
      expect(nextStep({ target: "b", good: "a", failed })).toBe("update");
      failed = failedAgain(failed, { sha: "b", step: "x", reason: "y", at: 0 });
      expect(failed.tries).toBe(tries);
    }
    expect(nextStep({ target: "b", good: "a", failed })).toBe("wait");
    expect(nextStep({ target: "b", good: "a", failed, asked: true })).toBe("update");
    expect(nextStep({ target: "c", good: "a", failed })).toBe("update");
    expect(failedAgain(failed, { sha: "c" }).tries).toBe(1);
    expect([secondsToNext({ minutes: 5 }), secondsToNext({ minutes: 5, problem: "Docker" })]).toEqual([300, 30]);
  });

  test("mai il progetto vero, qualunque cosa ci sia nel terminale; il pannello dei dati solo su questo computer", () => {
    const terminal = { PATH: "/bin", VITE_FIREBASE_PROJECT_ID: "vero", VITE_ASSISTANT_URL: "https://vero", NODE_ENV: "production", MDP_UI_PORT: "4000" };
    const env = buildEnv({ offset: 2400 }, terminal);
    expect(env).toMatchObject({ PATH: "/bin", VITE_USE_FIREBASE_EMULATOR: "true", VITE_FIREBASE_PROJECT_ID: "demo-masseria-test", VITE_EMULATOR_FIRESTORE_PORT: "10480", VITE_EMULATOR_AUTH_PORT: "11499", VITE_WITHOUT_HACCP: "1" });
    expect(JSON.stringify(env)).not.toMatch(/vero|production/);
    expect(emulatorEnv({ offset: 2400 }, terminal)).toEqual({ PATH: "/bin", MDP_EMULATOR_OFFSET: "2400", MDP_FIRESTORE_PORT: "0.0.0.0:10480", MDP_AUTH_PORT: "0.0.0.0:11499", MDP_UI_PORT: "127.0.0.1:6400" });
  });

  test("porte: spostate tutte o solo quella dell'app; no a quelle che i browser non aprono", () => {
    expect(readOptions([])).toEqual({ value: { offset: 1200, minutes: 5 } });
    expect(readOptions(["--offset", "2400", "--web-port", "8123"]).value).toMatchObject({ offset: 2400, webPort: 8123 });
    expect(readOptions(["--offset", "2000"]).error).toContain("10080");
    for (const wrong of [["--boh", "1"], ["--offset"], ["--offset", "tanto"], ["--minutes", "0"], ["--offset", "60000"], ["--web-port", "9280"]]) expect(readOptions(wrong).error).toBeTruthy();
  });

  test("gli indirizzi di casa sì, quelli finti di Docker no; attaccato a Internet ci si ferma", () => {
    const one = (address, internal = false) => [{ family: "IPv6", address: "2001:db8::1", internal }, { family: "IPv4", address, internal }];
    const home = { lo0: one("127.0.0.1", true), en0: one("192.168.1.20"), bridge100: one("192.168.139.3"), docker0: one("172.17.0.1"), utun4: one("100.90.1.2"), en5: one("169.254.3.4") };
    expect(homeAddresses(home)).toEqual(["192.168.1.20"]);
    expect(publicAddress(home)).toBeNull();
    expect(publicAddress({ ...home, eth0: one("93.184.216.34") })).toBe("93.184.216.34");
  });

  test("il perché si legge in poche righe, e «status» dice indirizzo, versione e cosa non va", () => {
    const e = String.fromCharCode(27);
    expect(reasonFrom(`vite v5\n${e}[31merror during build:${e}[39m\n[vite:esbuild] Transform failed with 1 error:\nsrc/main.js:1:6: ERROR: Expected ";"\nfile: src/main.js:1:6\n    at x (y.js:1)\n    ^\naltro\nancora`)).toBe('src/main.js:1:6: ERROR: Expected ";" · file: src/main.js:1:6 · altro');
    expect(reasonFrom("uno\ndue\ntre\nquattro\n")).toBe("due · tre · quattro");
    expect(reasonFrom("")).toBe("nessun messaggio");
    const state = { good: { version: "20261230-aaaaaaa", at: 0 }, failed: { sha: "b", version: "20261230-bbbbbbb", step: "costruire l'app", reason: "manca una virgola", tries: 2, at: 0 }, problem: null, checkedAt: 0 };
    const seen = { on: true, answers: true, state, ports: { web: 5373 }, addresses: ["192.168.1.20"], logFile: "/x/staging.log" };
    const text = statusText(seen);
    for (const part of ["acceso", "http://192.168.1.20:5373/cameriere", "in uso: 20261230-aaaaaaa", "20261230-bbbbbbb, provata 2 volte", "costruire l'app", "manca una virgola"]) expect(text).toContain(part);
    expect(allGood(seen)).toBe(false);
    const fine = { ...seen, state: { ...state, failed: null } };
    expect(allGood(fine)).toBe(true);
    expect(allGood({ ...fine, state: { ...fine.state, busy: "accensione" } })).toBe(false);
    expect(statusText({ ...seen, answers: false })).toContain("non risponde");
    expect(statusText({ ...seen, addresses: [] })).toContain("dal telefono non si apre");
    expect(statusText({ on: false, state: {}, ports: {}, addresses: [], logFile: "" })).toContain("spento");
  });
});

test.describe("dal telefono, su http", () => {
  test.use(PHONE);
  test("il browser non calcola impronte: chi è appena arrivato conferma i documenti ed entra lo stesso", async ({ page }) => {
    // Come su http://192.168.1.20: qui l'indirizzo è localhost, che il browser considera protetto.
    await page.addInitScript(() => { Object.defineProperty(Object.getPrototypeOf(globalThis.crypto), "subtle", { get: () => undefined }); });
    const account = await createNewStaff();
    try {
      await page.goto("/cameriere");
      await staffLogin(page, account);
      await page.getByRole("checkbox", { name: /accetto le condizioni d'uso/i }).check();
      await page.getByRole("checkbox", { name: /ho letto l'informativa privacy/i }).check();
      await page.getByRole("button", { name: "Conferma e continua" }).click();
      await expect(page.getByRole("dialog", { name: "Video guida" })).toBeVisible();
      expect((await acceptancesOf(account.uid)).map((a) => a.textHash)).toEqual(["0".repeat(64), "0".repeat(64)]);
    } finally { await removeNewStaff(account); }
  });
});

test.describe("il programma, su un progetto finto", () => {
  let repo, emulators;
  test.beforeEach(async () => { repo = createStagingRepo(); emulators = await fakeEmulators(); });
  test.afterEach(async () => { await repo.remove(); emulators.close(); });
  const prepare = (folder) => repo.run(folder, "prepare", "--offset", String(emulators.offset), "--web-port", String(emulators.webPort));

  test("rifiuta le cartelle dove si lavora e non tocca niente", async () => {
    // Quella di chi sviluppa: ci sono già delle librerie.
    const used = repo.clone("usata");
    fs.mkdirSync(path.join(used, "node_modules/x"), { recursive: true });
    fs.writeFileSync(path.join(used, "node_modules/x/a.js"), "");
    expect(await prepare(used)).toMatchObject({ code: 1, out: expect.stringContaining("appena scaricata") });
    expect(await repo.run(used, "start")).toMatchObject({ code: 1, out: expect.stringContaining("non è stata preparata") });

    const mine = repo.clone("prova");
    expect(await prepare(mine)).toMatchObject({ code: 0 });
    expect((await prepare(mine)).code).toBe(1); // non è più appena scaricata
    const before = repo.git(mine, "rev-parse", "HEAD");
    repo.publish(appSaying("versione 2"));

    fs.appendFileSync(path.join(mine, "index.html"), "<!-- lavoro mio -->\n");
    expect(await repo.run(mine, "start")).toMatchObject({ code: 1, out: expect.stringContaining("index.html") });
    expect(fs.readFileSync(path.join(mine, "index.html"), "utf8")).toContain("lavoro mio");
    repo.git(mine, "commit", "--quiet", "-am", "Solo qui");
    expect(await repo.run(mine, "start")).toMatchObject({ code: 1, out: expect.stringContaining("su main non ci sono") });
    expect(repo.git(mine, "log", "-1", "--format=%s")).toBe("Solo qui");
    repo.git(mine, "reset", "--quiet", "--hard", before);

    fs.writeFileSync(path.join(mine, ".env"), "VITE_FIREBASE_PROJECT_ID=vero\n");
    expect(await repo.run(mine, "start")).toMatchObject({ code: 1, out: expect.stringContaining("credenziali") });
    fs.rmSync(path.join(mine, ".env"));

    fs.cpSync(mine, repo.at("copia"), { recursive: true });
    expect(await repo.run(repo.at("copia"), "start")).toMatchObject({ code: 1, out: expect.stringContaining("spostata o copiata") });
    repo.git(mine, "worktree", "add", "--quiet", "--detach", repo.at("collegata"));
    for (const folder of [mine, repo.at("collegata")]) expect(await repo.run(folder, "start")).toMatchObject({ code: 1, out: expect.stringContaining("copia di lavoro") });
    expect(repo.commands()).toEqual([]);
  });

  test("segue main, e se una versione non va resta quella di prima con il perché", async ({ page }) => {
    test.setTimeout(120_000);
    const folder = repo.clone("prova");
    await prepare(folder);
    const app = `http://localhost:${emulators.webPort}/cameriere`;
    const shows = async (text) => { await page.goto(app); await expect(page.getByText(`${text} demo-masseria-test ${8080 + emulators.offset}`)).toBeVisible(); };
    const status = () => repo.run(folder, "status");
    const project = `docker compose -p mdp-prova-${emulators.offset} -f docker-compose.emulator.yml`;
    const ports = `0.0.0.0:${8080 + emulators.offset} 127.0.0.1:${4000 + emulators.offset}`;
    const restarted = [`${project} build | ${ports}`, `${project} down | ${ports}`, `${project} up -d --wait | ${ports}`, `seed ${emulators.offset}`];
    const install = "npm ci --include=dev --no-audit --no-fund";

    // Accensione: scarica, installa, costruisce, dati di partenza.
    const { exited } = repo.start(folder);
    await expect.poll(async () => (await status()).code, { timeout: 60_000 }).toBe(0);
    await shows("versione 1");
    expect(repo.commands()).toEqual([install, ...restarted]);
    expect(await repo.run(folder, "start")).toMatchObject({ code: 1, out: expect.stringContaining("già acceso") });

    // Una versione nuova: le librerie sono le stesse e i dati restano.
    repo.publish(appSaying("versione 2"));
    expect(await repo.run(folder, "update")).toMatchObject({ code: 0 });
    await shows("versione 2");
    expect(repo.commands()).toEqual([]);

    // Non si costruisce.
    repo.publish({ "src/main.js": "const = ;\n" });
    expect(await repo.run(folder, "update")).toMatchObject({ code: 1, out: expect.stringMatching(/NON installata.*costruire l'app.*src\/main\.js:1/) });
    await shows("versione 2");
    // Le librerie non si installano: tornano quelle di prima.
    repo.publish({ ...appSaying("versione 3"), "package-lock.json": '{ "guasto": true }\n' });
    expect(await repo.run(folder, "update")).toMatchObject({ code: 1, out: expect.stringMatching(/installare le librerie.*E404/) });
    expect(fs.existsSync(path.join(folder, "node_modules/vite"))).toBe(true);
    await shows("versione 2");
    // Si costruisce ma la pagina è vuota.
    repo.publish({ "package-lock.json": '{ "versione": 1 }\n', "index.html": "<!doctype html><title>Vuota</title>\n" });
    expect(await repo.run(folder, "update")).toMatchObject({ code: 1, out: expect.stringMatching(/provare l'app|costruire l'app/) });
    await shows("versione 2");
    repo.commands();
    // Le regole nuove non funzionano: gli emulatori tornano a quelle di prima.
    const page1 = repo.git(repo.at("sviluppo"), "show", "HEAD~3:index.html");
    const rules = fs.readFileSync(repo.at("sviluppo/firestore.rules"), "utf8");
    emulators.broken = true;
    repo.publish({ "index.html": page1, "firestore.rules": `${rules}// cambiate\n` });
    expect(await repo.run(folder, "update")).toMatchObject({ code: 1, out: expect.stringMatching(/preparare i dati finti.*non si legge/) });
    expect(repo.commands()).toEqual([...restarted, ...restarted]);
    expect(fs.readFileSync(path.join(folder, "firestore.rules"), "utf8")).toBe(rules);
    emulators.broken = false;
    await shows("versione 2");

    // Corretta: librerie nuove, tutto riparte, il problema sparisce.
    repo.publish({ ...appSaying("versione 4"), "package-lock.json": '{ "versione": 2 }\n' });
    const fixed = await repo.run(folder, "update");
    expect(fixed).toMatchObject({ code: 0 });
    expect(fixed.out).not.toContain("NON installata");
    await shows("versione 4");
    expect(repo.commands()).toEqual([install, ...restarted]);
    expect(fs.readdirSync(path.join(folder, ".staging/builds"))).toHaveLength(1);

    // Qualcuno ci mette le mani: continua a servire, ma non aggiorna.
    fs.appendFileSync(path.join(folder, "index.html"), "<!-- lavoro mio -->\n");
    repo.publish(appSaying("versione 5"));
    expect(await repo.run(folder, "update")).toMatchObject({ code: 1, out: expect.stringContaining("non salvate (index.html)") });
    await shows("versione 4");
    expect(fs.readFileSync(path.join(folder, "index.html"), "utf8")).toContain("lavoro mio");

    // Spento: libera la porta e spegne solo i suoi emulatori.
    expect(await repo.run(folder, "stop")).toMatchObject({ code: 0 });
    expect(await exited).toBe(0);
    expect(repo.commands()).toEqual([`${project} down | ${ports}`]);
    await expect(fetch(app)).rejects.toThrow();
    expect((await status()).out).toContain("spento");
  });

  test("interrotto di colpo, alla riaccensione riparte dalla versione buona", async () => {
    test.setTimeout(90_000);
    const folder = repo.clone("prova");
    await prepare(folder);
    const running = async () => (await repo.run(folder, "status")).code;
    const first = repo.start(folder);
    await expect.poll(running, { timeout: 60_000 }).toBe(0);
    first.child.kill("SIGKILL");
    await first.exited;
    // Corrente saltata a metà di un aggiornamento: cartella già avanti, librerie da parte.
    const good = repo.git(folder, "rev-parse", "HEAD");
    repo.publish({ "src/main.js": "const = ;\n" });
    repo.git(folder, "fetch", "--quiet");
    repo.git(folder, "checkout", "--quiet", "--detach", "origin/main");
    fs.renameSync(path.join(folder, "node_modules"), path.join(folder, ".staging/node_modules.before"));
    const second = repo.start(folder);
    await expect.poll(async () => (await repo.run(folder, "status")).out, { timeout: 60_000 }).toMatch(/NON installata/);
    await expect.poll(() => repo.git(folder, "rev-parse", "HEAD")).toBe(good);
    expect((await fetch(`http://localhost:${emulators.webPort}/`)).status).toBe(200);
    second.child.kill("SIGTERM");
    expect(await second.exited).toBe(0);
  });
});
