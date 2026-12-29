// Quali video della guida mostrano schermate cambiate dopo che sono stati
// girati: `npm run tutorials:stale`. Solo un elenco: non registra niente.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { videosTouchedBy } from "../demo/tutorials/sources.js";
import { DEVICES, TUTORIALS, tutorialFiles } from "../src/core/tutorials.js";

const ROOT = path.resolve(import.meta.dirname, "..");
const git = (...args) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8" }).split("\n").filter(Boolean);
const changedAt = (file) => (fs.existsSync(path.join(ROOT, file)) ? fs.statSync(path.join(ROOT, file)).mtimeMs : Infinity);

const pending = new Set([...git("diff", "--name-only", "HEAD"), ...git("ls-files", "--others", "--exclude-standard")]);
const stale = TUTORIALS.flatMap((video) => {
  const { id } = video;
  const mp4 = DEVICES.map((d) => `public${tutorialFiles(video, d).video}`);
  // Girato adesso e non ancora in un commit: conta l'ora dei file.
  if (mp4.every((f) => pending.has(f) && fs.existsSync(path.join(ROOT, f)))) {
    const filmed = Math.min(...mp4.map(changedAt));
    return videosTouchedBy([...pending].filter((f) => changedAt(f) > filmed)).filter((v) => v.id === id);
  }
  const [commit] = git("log", "-1", "--format=%H", "--", ...mp4);
  const files = commit ? [...new Set([...git("diff", "--name-only", commit), ...pending])] : ["src/PhoneApp.jsx"];
  return videosTouchedBy(files).filter((v) => v.id === id);
});

if (stale.length === 0) console.log("Video della guida: tutti aggiornati.");
else {
  console.log("Video della guida con schermate cambiate da quando sono stati girati:");
  for (const v of stale) console.log(`  ${v.id} («${v.title}»)  ←  ${v.files.join(", ")}`);
  console.log(`Se la scena è cambiata davvero: npm run tutorials -- --app-only ${stale.map((v) => v.id).join(" ")}`);
}
