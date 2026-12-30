// Un progetto finto per provare l'ambiente di prova (scripts/staging.js) senza
// Docker né rete: un «GitHub» in una cartella temporanea, la copia scaricata, i
// comandi npm e docker finti (annotano cosa si chiede loro) e due emulatori
// finti che rispondono come quelli veri alle prove rapide (staging/check.js).
import { execFile, execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { promisify } from "node:util";
import { portsFor } from "./emulatorPorts.js";

const REPO = path.resolve(import.meta.dirname, "../..");
const TOOL = ["scripts/staging.js", "scripts/staging", "tests/helpers/emulatorPorts.js", "tests/test-env.js", ".gitignore", ".firebaserc"];
const EMULATOR = ["docker-compose.emulator.yml", "Dockerfile.emulator", "firebase.json", "firestore.rules"];
const IDENTITY = { GIT_AUTHOR_NAME: "Prova", GIT_AUTHOR_EMAIL: "prova@example.com", GIT_COMMITTER_NAME: "Prova", GIT_COMMITTER_EMAIL: "prova@example.com", GIT_CONFIG_GLOBAL: "/dev/null" };

const NPM = `#!/usr/bin/env node
const fs = require("node:fs");
fs.appendFileSync(process.env.FAKE_LOG, "npm " + process.argv.slice(2).join(" ") + "\\n");
if (fs.readFileSync("package-lock.json", "utf8").includes("guasto")) { console.error("npm error code E404"); process.exit(1); }
fs.mkdirSync("node_modules", { recursive: true });
fs.symlinkSync(${JSON.stringify(fs.realpathSync(path.join(REPO, "node_modules/vite")))}, "node_modules/vite");
`;
const DOCKER = `#!/usr/bin/env node
require("node:fs").appendFileSync(process.env.FAKE_LOG, "docker " + process.argv.slice(2).join(" ") + " | " + ["MDP_FIRESTORE_PORT", "MDP_UI_PORT"].map((k) => process.env[k]).join(" ") + "\\n");
`;
const SEED = `import fs from "node:fs";
fs.appendFileSync(process.env.FAKE_LOG, "seed " + process.env.MDP_EMULATOR_OFFSET + "\\n");
`;

/** L'app finta: scrive la sua versione e con quale emulatore parla. */
export const appSaying = (text) => ({ "src/main.js": `document.getElementById("root").textContent = ["${text}", import.meta.env.VITE_FIREBASE_PROJECT_ID, import.meta.env.VITE_EMULATOR_FIRESTORE_PORT].join(" ");\n` });

export function createStagingRepo() {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "mdp-prova-")));
  const at = (...parts) => path.join(home, ...parts);
  const env = { ...process.env, ...IDENTITY, FAKE_LOG: at("comandi.log"), PATH: `${at("bin")}${path.delimiter}${process.env.PATH}` };
  const git = (dir, ...args) => execFileSync("git", ["-C", dir, ...args], { env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

  fs.mkdirSync(at("bin"));
  fs.writeFileSync(at("bin/npm"), NPM, { mode: 0o755 });
  fs.writeFileSync(at("bin/docker"), DOCKER, { mode: 0o755 });
  fs.writeFileSync(at("comandi.log"), "");
  execFileSync("git", ["init", "--quiet", "--bare", "--initial-branch=main", at("github.git")], { env });
  execFileSync("git", ["init", "--quiet", "--initial-branch=main", at("sviluppo")], { env });
  for (const file of [...TOOL, ...EMULATOR]) fs.cpSync(path.join(REPO, file), at("sviluppo", file), { recursive: true });
  git(at("sviluppo"), "remote", "add", "origin", at("github.git"));

  /** Come chi sviluppa: salva i file e li pubblica su main. Restituisce il commit. */
  function publish(files) {
    for (const [name, text] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(at("sviluppo", name)), { recursive: true });
      fs.writeFileSync(at("sviluppo", name), text);
    }
    git(at("sviluppo"), "add", "-A");
    git(at("sviluppo"), "commit", "--quiet", "-m", "Prova");
    git(at("sviluppo"), "push", "--quiet", "origin", "main");
    return git(at("sviluppo"), "rev-parse", "HEAD");
  }
  publish({
    ...appSaying("versione 1"),
    "index.html": '<!doctype html><html><head><title>Prova</title></head><body><div id="root"></div><script type="module" src="/src/main.js"></script></body></html>\n',
    "package.json": '{ "name": "prova", "type": "module" }\n',
    "package-lock.json": '{ "versione": 1 }\n',
    "scripts/seed-emulator.js": SEED,
  });

  const started = [];
  return {
    at, git, publish,
    clone(name) { execFileSync("git", ["clone", "--quiet", at("github.git"), at(name)], { env }); return at(name); },
    /** npm run prova <comando>: { code, out }. */
    async run(folder, ...args) {
      try {
        const { stdout, stderr } = await promisify(execFile)(process.execPath, ["scripts/staging.js", ...args], { cwd: folder, env });
        return { code: 0, out: stdout + stderr };
      } catch (err) { return { code: err.code, out: `${err.stdout}${err.stderr}` }; }
    },
    /** `start`, che resta acceso: { exited: Promise<codice>, child }. */
    start(folder) {
      const child = spawn(process.execPath, ["scripts/staging.js", "start"], { cwd: folder, env, stdio: "ignore" });
      const exited = new Promise((resolve) => { child.on("exit", resolve); });
      started.push({ child, exited });
      return { child, exited };
    },
    /** I comandi chiesti a npm, docker e ai dati di partenza da quando si è guardato l'ultima volta. */
    commands() {
      const lines = fs.readFileSync(at("comandi.log"), "utf8").split("\n").filter(Boolean);
      fs.writeFileSync(at("comandi.log"), "");
      return lines.filter((l) => !l.startsWith("docker info"));
    },
    async remove() {
      for (const { child, exited } of started) if (child.exitCode === null) { child.kill("SIGTERM"); await exited; }
      fs.rmSync(home, { recursive: true, force: true });
    },
  };
}

const listen = (server, port) => new Promise((resolve, reject) => { server.once("error", reject); server.listen(port, "127.0.0.1", resolve); });
const freePort = async () => { const server = http.createServer(); await listen(server, 0); const { port } = server.address(); await new Promise((r) => { server.close(r); }); return port; };

/** Firestore e Auth finti sulle porte di un `offset` libero: { offset, webPort, broken, close() }. */
export async function fakeEmulators() {
  const fake = { broken: false };
  const reply = (res, status, body = {}) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(body)); };
  const firestore = () => http.createServer((req, res) => {
    if (req.url.endsWith("/menu/data")) reply(res, fake.broken ? 500 : 200, { fields: { categories: {} } });
    else if (req.url.includes("/staff/")) reply(res, req.headers.authorization === "Bearer gettone" ? 200 : 403);
    else reply(res, 200);
  });
  const auth = () => http.createServer((req, res) => { req.resume(); reply(res, 200, { idToken: "gettone", localId: "u1" }); });
  for (let tries = 0; ; tries++) {
    const offset = 20_000 + Math.floor(Math.random() * 10_000);
    const ports = portsFor(offset);
    const servers = [firestore(), auth()];
    try {
      await listen(servers[0], ports.firestore);
      await listen(servers[1], ports.auth);
      return Object.assign(fake, { offset, webPort: await freePort(), close: () => servers.forEach((s) => { s.closeAllConnections(); s.close(); }) });
    } catch (err) { servers.forEach((s) => s.close()); if (tries > 20) throw err; }
  }
}
