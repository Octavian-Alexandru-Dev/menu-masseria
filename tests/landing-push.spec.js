import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test, expect } from "./helpers/test.js";

// Il controllo prima del push (.githooks/pre-push) pubblica la landing sul sito
// vero. Solo da main: un push verso un ramo di prova (validazione) non deve
// pubblicare niente. Si prova in un repo finto, con un finto caricamento.
const ZERO = "0".repeat(40);
const ENV = { PATH: process.env.PATH, HOME: tmpdir(), GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null" };
let dir, before, landing, other;

test.beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "landing-push-"));
  const git = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd: dir, env: ENV, encoding: "utf8" }).trim();
  const commit = (file) => { writeFileSync(path.join(dir, file), file); git("add", "-A"); git("commit", "-qm", file); return git("rev-parse", "HEAD"); };
  git("init", "-q");
  mkdirSync(path.join(dir, "landing")); mkdirSync(path.join(dir, "scripts"));
  copyFileSync(".githooks/pre-push", path.join(dir, "pre-push"));
  writeFileSync(path.join(dir, "scripts/ftp-deploy-landing.sh"), "#!/bin/sh\ntouch pubblicata\n", { mode: 0o755 });
  before = commit("a.txt"); landing = commit("landing/index.html"); other = commit("b.txt");
});
test.afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** Come git chiama il controllo: una riga per ogni ramo spinto. Dice se ha pubblicato. */
function push(...lines) {
  rmSync(path.join(dir, "pubblicata"), { force: true });
  const run = spawnSync("bash", ["pre-push", "origin", "url"], { cwd: dir, env: ENV, input: lines.map((l) => `${l.join(" ")}\n`).join(""), encoding: "utf8" });
  expect(run.status, run.stderr).toBe(0);
  return existsSync(path.join(dir, "pubblicata"));
}

test("un ramo di prova non pubblica la landing, nuovo o già esistente", () => {
  expect(push(["HEAD", landing, "refs/heads/validazione", ZERO])).toBe(false);
  expect(push(["HEAD", landing, "refs/heads/validazione-mirata", before])).toBe(false);
  expect(push(["refs/tags/cassa-v1", landing, "refs/tags/cassa-v1", ZERO])).toBe(false);
});

test("main pubblica solo se la landing è cambiata, anche insieme ad altri rami", () => {
  expect(push(["refs/heads/main", landing, "refs/heads/main", before])).toBe(true);
  expect(push(["refs/heads/main", other, "refs/heads/main", landing])).toBe(false);
  expect(push(["HEAD", landing, "refs/heads/validazione", ZERO], ["refs/heads/main", landing, "refs/heads/main", before])).toBe(true);
});
