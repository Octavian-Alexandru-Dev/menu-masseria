// Esegue solo i test E2E della parte di codice toccata (vedi docs/testing.md).
//
//   npm run test:e2e:changed                    file cambiati rispetto all'ultimo commit (+ non tracciati)
//   npm run test:e2e:changed -- --base main     file cambiati rispetto al punto in cui il branch si è staccato da main
//   npm run test:e2e:changed -- reservations till-sala   proprio queste spec (nome o percorso)
//   npm run test:e2e:changed -- --area          livello 2: le stesse spec per intero, non solo i gruppi toccati
//   npm run test:e2e:changed -- --list          mostra cosa eseguirebbe e perché, senza eseguire
//   npm run test:e2e:changed -- … -- --headed   tutto ciò che segue il secondo "--" va a Playwright
//
// Da quali file a quali spec: tests/spec-map.js. Le spec scelte girano tutte
// insieme, in parallelo. Se cambia qualcosa di condiviso da tutto girano i test
// essenziali: la suite completa la fa GitHub, prima di pubblicare.
import { execSync, spawnSync } from "node:child_process";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { videosTouchedBy } from "../demo/tutorials/sources.js";
import { GROUPS } from "../tests/spec-map.js";
import { planFor, playwrightArgs } from "./test-plan.js";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const ALL_SPECS = readdirSync(path.join(ROOT, "tests")).filter((f) => f.endsWith(".spec.js")).map((f) => f.replace(/\.spec\.js$/, "")).sort();

/* ------------------------------- argomenti ------------------------------- */

const argv = process.argv.slice(2);
const dashdash = argv.indexOf("--");
const own = dashdash >= 0 ? argv.slice(0, dashdash) : argv;
const passthrough = dashdash >= 0 ? argv.slice(dashdash + 1) : [];
const listOnly = own.includes("--list");
const area = own.includes("--area");
const baseIdx = own.indexOf("--base");
const base = baseIdx >= 0 ? own[baseIdx + 1] : null;
const named = own.filter((a, i) => !a.startsWith("--") && own[i - 1] !== "--base");

const sh = (cmd) => execSync(cmd, { cwd: ROOT, encoding: "utf8" }).split("\n").map((l) => l.trim()).filter(Boolean);

/* ------------------------- dai file alle spec ------------------------- */

// Spec che importano (anche indirettamente, helper → helper) un file di tests/.
function specsImporting(testFile) {
  const files = [
    ...readdirSync(path.join(ROOT, "tests")).filter((f) => f.endsWith(".js")).map((f) => `tests/${f}`),
    ...readdirSync(path.join(ROOT, "tests/helpers")).filter((f) => f.endsWith(".js")).map((f) => `tests/helpers/${f}`),
  ];
  const found = new Set();
  const queue = [testFile];
  const seen = new Set(queue);
  while (queue.length) {
    const target = path.basename(queue.shift(), ".js");
    for (const f of files) {
      if (seen.has(f)) continue;
      const src = readFileSync(path.join(ROOT, f), "utf8");
      if (!new RegExp(`from\\s+["'][./]*(helpers/)?${target}(\\.js)?["']`).test(src)) continue;
      seen.add(f);
      if (f.endsWith(".spec.js")) found.add(path.basename(f, ".spec.js"));
      else queue.push(f);
    }
  }
  return [...found];
}

function changedFiles() {
  const ref = base ? sh(`git merge-base ${base} HEAD`)[0] : "HEAD";
  return [...new Set([...sh(`git diff --name-only ${ref}`), ...sh("git ls-files --others --exclude-standard")])].sort();
}

/* --------------------------------- run --------------------------------- */

function run(cmd, args, env = {}) {
  const res = spawnSync(cmd, args, { cwd: ROOT, stdio: "inherit", env: { ...process.env, ...env } });
  return res.status ?? 1;
}

let plan;
if (named.length) {
  const specs = new Set();
  for (const n of named) {
    const name = path.basename(n).replace(/\.spec\.js$/, "");
    const [spec, group] = name.split("#");
    if (!ALL_SPECS.includes(spec) || (group && !GROUPS[spec]?.[group])) { console.error(`Spec sconosciuta: ${n}\nDisponibili: ${ALL_SPECS.join(", ")}\nGruppi: ${Object.entries(GROUPS).flatMap(([s, g]) => Object.keys(g).map((k) => `${s}#${k}`)).join(", ")}`); process.exit(2); }
    specs.add(name);
  }
  plan = { specs, unmapped: [], reasons: [...specs].map((s) => [`(richiesta) ${s}`, s]) };
} else {
  const files = changedFiles();
  plan = planFor(files, { importersOf: specsImporting, exists: (f) => existsSync(path.join(ROOT, f)) });
  console.log(`\nFile cambiati rispetto a ${base ? `${base} (merge-base)` : "HEAD"}: ${files.length}`);
}
for (const [file, why] of plan.reasons) console.log(`  ${file}  →  ${why}`);
// Un promemoria, non un test: la regola "Video guida" in CLAUDE.md dice cosa farne.
const videos = videosTouchedBy(changedFiles());
if (videos.length) console.log(`\n🎬 Video della guida che mostrano queste schermate: ${videos.map((v) => v.id).join(", ")}\n   Se una scena è cambiata, proponi all'utente di rigirarli (CLAUDE.md, "Video guida").`);

const files = playwrightArgs(plan.specs, (f) => readFileSync(path.join(ROOT, f), "utf8"), { area });
if (files.length === 0) {
  console.log("\nNessun test da eseguire per questi cambiamenti.\n");
  process.exit(0);
}
const perSpec = files.reduce((m, f) => { const [name, line] = path.basename(f).split(".spec.js"); return m.set(name, (m.get(name) || 0) + (line ? 1 : 0)); }, new Map());
console.log(`\n▶ Da eseguire (${area ? "area" : "perimetro"}): ${[...perSpec].map(([name, n]) => (n ? `${name} (${n} test)` : name)).join(", ")}\n`);
if (listOnly) process.exit(0);

const status = run("npx", ["playwright", "test", ...files, ...passthrough]);
if (plan.unmapped.length) console.log(`\n⚠️  Da aggiungere a tests/spec-map.js: ${plan.unmapped.join(", ")}`);
console.log("\n  Per il commit basta questo. La suite completa la fa GitHub prima del rilascio (docs/testing.md).\n");
process.exit(status);
