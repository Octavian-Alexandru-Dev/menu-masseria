// Le azioni dell'ambiente di prova su questo computer: file, git, librerie,
// costruzione, emulatori, app servita. Cosa fare lo decide rules.js, quando
// supervisor.js. Tutto quello che si scrive sta in .staging/ (fuori da git) e
// in node_modules/: il resto della cartella lo cambia solo git.
import { createHash } from "node:crypto";
import { fork, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { buildEnv, composeProject, emulatorEnv, reasonFrom, stagingPorts } from "./rules.js";

export const ROOT = fs.realpathSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.."));
const HOME = path.join(ROOT, ".staging");
const at = (name) => path.join(HOME, name);
export const LOG_FILE = at("staging.log");
const LOG_MAX = 5_000_000;

/* ---------------------------------- file ---------------------------------- */

const read = (name) => { try { return JSON.parse(fs.readFileSync(at(name), "utf8")); } catch { return null; } };
function write(name, value) {
  fs.mkdirSync(HOME, { recursive: true });
  fs.writeFileSync(at(`${name}.new`), JSON.stringify(value, null, 1));
  fs.renameSync(at(`${name}.new`), at(name)); // mai un file a metà
}
export const readSettings = () => read("settings.json");
export const writeSettings = (settings) => write("settings.json", { ...settings, folder: ROOT });
export const readState = () => read("state.json") || {};
export const writeState = (state) => write("state.json", state);

/** Chi vuole qualcosa dal programma acceso lo lascia scritto qui: { what: "update" | "stop", id }. */
export const ask = (what) => { const id = `${Date.now()}-${process.pid}`; write("request.json", { what, id }); return id; };
export function takeRequest() {
  const request = read("request.json");
  if (request) fs.rmSync(at("request.json"), { force: true });
  return request;
}

const FRESH = 20_000;
export const beat = () => write("alive.json", { pid: process.pid, at: Date.now() });
export const stopBeating = () => fs.rmSync(at("alive.json"), { force: true });
export function isOn() {
  const alive = read("alive.json");
  if (!alive || Date.now() - alive.at > FRESH) return false;
  try { process.kill(alive.pid, 0); return true; } catch (err) { return err.code === "EPERM"; }
}

/** Il registro. In una cartella non preparata non si lascia niente. */
export function log(text) {
  if (!fs.existsSync(at("settings.json"))) return;
  if (fs.statSync(LOG_FILE, { throwIfNoEntry: false })?.size > LOG_MAX) fs.renameSync(LOG_FILE, `${LOG_FILE}.1`);
  fs.appendFileSync(LOG_FILE, text);
}

/* --------------------------------- comandi --------------------------------- */

let cancelled = false;
let running = null;
const killGroup = (child, signal) => { try { process.kill(-child.pid, signal); } catch { /* già finito */ } };
/** Si sta spegnendo: ferma il comando in corso e non ne parte un altro (tranne `always`). */
export function cancelCommands() { cancelled = true; if (running) killGroup(running, "SIGTERM"); }

/** Esegue un comando nella cartella: il testo che scrive, o un errore con il perché. `quiet`: nel registro solo se fallisce. */
function run(command, args, { env = process.env, minutes = 2, always = false, quiet = false } = {}) {
  if (cancelled && !always) return Promise.reject(new Error("interrotto"));
  const title = `\n[${new Date().toISOString()}] ${command} ${args.join(" ")}\n`;
  if (!quiet) log(title);
  return new Promise((resolve, reject) => {
    // In un gruppo suo: si ferma con tutti i processi che ha avviato.
    const child = spawn(command, args, { cwd: ROOT, env, detached: true, stdio: ["ignore", "pipe", "pipe"] });
    let output = "", stdout = "", late = false;
    const timer = setTimeout(() => { late = true; killGroup(child, "SIGKILL"); }, minutes * 60_000);
    if (!always) running = child;
    const listen = (stream, keep) => stream.on("data", (data) => { const text = data.toString(); if (!quiet) log(text); output = (output + text).slice(-100_000); if (keep) stdout += text; });
    listen(child.stdout, true);
    listen(child.stderr, false);
    const done = (finish) => { clearTimeout(timer); if (running === child) running = null; finish(); };
    child.on("error", (err) => done(() => reject(new Error(err.code === "ENOENT" ? `manca il programma «${command}»` : err.message))));
    child.on("close", (code) => done(() => {
      if (code === 0) { resolve(stdout); return; }
      if (quiet && !cancelled) log(`${title}${output}`);
      reject(Object.assign(new Error(late ? `non ha finito in ${minutes} minuti` : reasonFrom(output.replaceAll(`${ROOT}/`, ""))), { code }));
    }));
  });
}

/* ----------------------------------- git ----------------------------------- */

const BRANCH = "refs/remotes/origin/main";
// Nessun hook, nessuna domanda: il programma gira da solo.
const git = (args, options) => run("git", ["-c", "core.hooksPath=/dev/null", ...args], { quiet: true, ...options, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } });
const line = async (args) => (await git(args)).trim();
/** Per i comandi che rispondono sì (0) o no (1). */
const yes = (args) => git(args).then(() => true, (err) => { if (err.code === 1) return false; throw err; });

// In una copia di lavoro .git è un file; se ne ha di collegate, sono elencate in .git/worktrees.
const GIT = path.join(ROOT, ".git"), LINKED = path.join(GIT, "worktrees");
const isWorktree = () => !fs.statSync(GIT, { throwIfNoEntry: false })?.isDirectory() || (fs.existsSync(LINKED) && fs.readdirSync(LINKED).length > 0);
const statusFiles = async (...options) => (await git(["status", "--porcelain", ...options])).split("\n").filter(Boolean).map((l) => l.slice(3));

/** Com'è la cartella, per rules.js > refusal. */
export async function folderFacts() {
  const worktree = isWorktree();
  if (worktree) return { worktree };
  return {
    worktree, folder: ROOT, preparedFor: readSettings()?.folder,
    changed: await statusFiles(),
    foreignCommits: !(await yes(["merge-base", "--is-ancestor", "HEAD", BRANCH])),
    envFiles: fs.readdirSync(ROOT).filter((f) => /^\.env(\..+)?$/.test(f) && f !== ".env.example"),
  };
}
/** Com'è una cartella da preparare, per rules.js > cannotPrepare. */
export async function newFolderFacts() {
  const worktree = isWorktree();
  if (worktree) return { worktree };
  return {
    worktree, leftovers: await statusFiles("--ignored"),
    branches: (await line(["for-each-ref", "--format=%(refname)", "refs/heads"])).split("\n").length,
    stashes: Boolean(await line(["stash", "list"])),
  };
}

export const fetchMain = () => git(["fetch", "--quiet", "origin", `+refs/heads/main:${BRANCH}`], { minutes: 5 });
export const mainSha = () => line(["rev-parse", BRANCH]);
export const headSha = () => line(["rev-parse", "HEAD"]);
/** Come in vite.config.js: la versione che si legge nell'app. */
export const versionOf = (sha) => line(["log", "-1", "--format=%cd-%h", "--date=format:%Y%m%d", sha]);
/** Senza forzare: se ci fosse qualcosa da perdere, git si rifiuta. */
export const checkout = (sha) => git(["checkout", "--quiet", "--detach", sha]);

/* --------------------------------- librerie --------------------------------- */

const MODULES = path.join(ROOT, "node_modules");
const ASIDE = at("node_modules.before");
const STAMP = path.join(MODULES, ".package-lock.sha256");
const remove = (dir) => fs.rmSync(dir, { recursive: true, force: true });

/** `npm ci` solo se package-lock.json è cambiato. Quelle di prima restano da parte finché la versione nuova non è in uso. */
export async function installModules() {
  const wanted = createHash("sha256").update(fs.readFileSync(path.join(ROOT, "package-lock.json"))).digest("hex");
  if (fs.existsSync(STAMP) && fs.readFileSync(STAMP, "utf8") === wanted) return;
  if (fs.existsSync(STAMP)) { remove(ASIDE); fs.renameSync(MODULES, ASIDE); }
  await run("npm", ["ci", "--include=dev", "--no-audit", "--no-fund"], { minutes: 20 });
  fs.writeFileSync(STAMP, wanted);
}
export function restoreModules() {
  if (!fs.existsSync(ASIDE)) return;
  remove(MODULES);
  fs.renameSync(ASIDE, MODULES);
}
export const forgetOldModules = () => remove(ASIDE);

/* ----------------------------- costruire e servire ----------------------------- */

const buildDir = (sha) => path.join(HOME, "builds", sha);
export const hasBuild = (sha) => fs.existsSync(path.join(buildDir(sha), "index.html"));
export async function build(sha, settings) {
  await run(process.execPath, ["node_modules/vite/bin/vite.js", "build", "--outDir", buildDir(sha), "--emptyOutDir", "--logLevel", "warn"], { env: buildEnv(settings, process.env), minutes: 15 });
}
export function keepOnlyBuild(sha) {
  for (const name of fs.readdirSync(at("builds"))) if (name !== sha) remove(buildDir(name));
}

/** Serve una versione costruita (web.js, un processo a parte): { sha, port, on(), stop() }. */
export function serve(sha, { host, port }) {
  if (cancelled) return Promise.reject(new Error("interrotto"));
  return new Promise((resolve, reject) => {
    const child = fork(path.join(ROOT, "scripts/staging/web.js"), [buildDir(sha), host, String(port)], { cwd: ROOT, stdio: ["ignore", "pipe", "pipe", "ipc"] });
    let output = "";
    for (const stream of [child.stdout, child.stderr]) stream.on("data", (data) => { log(data.toString()); output = (output + data).slice(-10_000); });
    const ended = new Promise((done) => { child.on("exit", done); });
    ended.then(() => reject(new Error(reasonFrom(output))));
    child.on("message", ({ port: opened }) => resolve({
      sha, port: opened,
      on: () => child.exitCode === null && child.signalCode === null,
      stop: async () => { const timer = setTimeout(() => child.kill("SIGKILL"), 5000); child.kill(); await ended; clearTimeout(timer); },
    }));
  });
}

/** Le prove rapide della versione scaricata (check.js): falliscono con il perché. */
export const check = (...args) => run(process.execPath, ["scripts/staging/check.js", ...args.map(String)], { minutes: 2 });
export const checkBuild = (sha) => check("build", buildDir(sha));
/** La versione nuova di questo programma si avvia? Se no, al prossimo riavvio del computer non partirebbe più niente. */
export const checkTool = () => run(process.execPath, ["scripts/staging.js", "help"]);

/* -------------------------------- emulatori -------------------------------- */

const compose = (settings, args, options) => run("docker", ["compose", "-p", composeProject(settings), "-f", "docker-compose.emulator.yml", ...args], { ...options, env: emulatorEnv(settings, process.env) });
export const dockerReady = () => run("docker", ["info", "--format", "{{.ServerVersion}}"], { minutes: 1, quiet: true }).then(() => true, () => false);

// Se cambia uno di questi file gli emulatori ripartono, con i dati di partenza.
const EMULATOR_FILES = ["Dockerfile.emulator", "docker-compose.emulator.yml", "firebase.json", ".firebaserc", "firestore.rules", "seed-data", "scripts/seed-emulator.js", "tests/helpers/seed.js", "tests/helpers/emulatorPorts.js"];
export const emulatorFilesChanged = async (from, to) => !(await yes(["diff", "--quiet", from, to, "--", ...EMULATOR_FILES]));

/** Fa ripartire gli emulatori con i dati di partenza. `strict`: false = se l'immagine non si può rifare (niente rete) va bene quella che c'è. */
export async function startEmulators(settings, { strict }) {
  try { await compose(settings, ["build"], { minutes: 30 }); } catch (err) { if (strict) throw err; }
  await compose(settings, ["down"]);
  await compose(settings, ["up", "-d", "--wait"], { minutes: 30 });
  await run(process.execPath, ["scripts/seed-emulator.js"], { env: emulatorEnv(settings, process.env), minutes: 3 });
}
export const stopEmulators = (settings) => compose(settings, ["down"], { always: true });

export const answers = (port) => fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(5000) }).then((res) => res.ok, () => false);
export async function emulatorsAnswer(settings) {
  const { firestore, auth } = stagingPorts(settings);
  return (await answers(firestore)) && answers(auth);
}
