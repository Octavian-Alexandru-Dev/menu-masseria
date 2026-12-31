// La build da pubblicare: il menù e, dentro /haccp/, l'HACCP. Allo stesso
// indirizzo un accesso solo vale per tutti e due (docs/ecosistema.md).
//   node scripts/build-site.js --haccp ../haccp [--publish]
// --publish scrive in firebase.json anche le intestazioni dell'HACCP (solo su
// GitHub: in locale resterebbe un file cambiato).
// La usano i due workflow, del menù e dell'HACCP: chi pubblica per ultimo non
// toglie l'altro. Se l'HACCP non si costruisce si ferma, e resta online com'era.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { haccpEnv, HACCP_BASE, siteProblems, withHaccpHeaders } from "./site/rules.js";

const ROOT = path.resolve(import.meta.dirname, "..");
const args = process.argv.slice(2);
const at = args.indexOf("--haccp");
const haccp = path.resolve(at >= 0 ? args[at + 1] : "../haccp");
const out = path.join(ROOT, "dist");

function build(folder, extra, env) {
  const vite = path.join(folder, "node_modules/vite/bin/vite.js");
  if (!fs.existsSync(vite)) throw new Error(`Manca ${vite}: npm ci in ${folder}`);
  const { status } = spawnSync(process.execPath, [vite, "build", ...extra], { cwd: folder, env, stdio: "inherit" });
  if (status !== 0) throw new Error(`Build non riuscita in ${folder}`);
}
const read = (file) => { try { return fs.readFileSync(path.join(out, file), "utf8"); } catch { return ""; } };
const json = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

try {
  build(ROOT, [], process.env);
  build(haccp, ["--base", HACCP_BASE, "--outDir", path.join(out, "haccp"), "--emptyOutDir"], haccpEnv(process.env));
  const problems = siteProblems({ menuHtml: read("index.html"), menuWorker: read("sw.js"), haccpHtml: read("haccp/index.html"), haccpWorker: read("haccp/sw.js") });
  if (problems.length) throw new Error(problems.join("; "));
  if (args.includes("--publish")) {
    const config = path.join(ROOT, "firebase.json");
    fs.writeFileSync(config, `${JSON.stringify(withHaccpHeaders(json(config), json(path.join(haccp, "firebase.json"))), null, 2)}\n`);
  }
  console.log("Pronto da pubblicare: menù in dist/, HACCP in dist/haccp/");
} catch (err) {
  console.error(`[sito] ${err.message}`);
  process.exitCode = 1;
}
