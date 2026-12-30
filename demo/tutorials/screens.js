// Esegue in fretta tutto il copione e confronta lo schermo con la vecchia
// ripresa, alla fine di ogni battuta: una scena dove si vede altro va rigirata,
// anche se il testo non è cambiato, e un pezzo nuovo si ferma dove lo schermo
// torna uguale a prima. Aggiorna plan.json (patch.js).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { DEVICES, record } from "./director.js";
import { SAME_SCREEN, frameAt, span, tapsOf, verdict } from "./patch.js";

// Metà grandezza, in grigio: basta per vedere un pulsante spostato.
const pixels = (input, { width, height }) => execFileSync("ffmpeg", ["-loglevel", "error", "-i", "-", "-vf", `scale=${width / 2}:${height / 2}:flags=area,format=gray`, "-f", "rawvideo", "-"], { input, maxBuffer: 1 << 26 });
function difference(a, b) {
  let n = 0;
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 32) n++;
  return n / a.length;
}

export async function compareScreens(page, device, steps, { dir, before }) {
  const { size } = DEVICES[device];
  const old = JSON.parse(fs.readFileSync(path.join(before, "timeline.json"), "utf8"));
  const planFile = path.join(dir, "plan.json");
  const plan = JSON.parse(fs.readFileSync(planFile, "utf8"));
  const shots = path.join(dir, "differenze");
  fs.rmSync(shots, { recursive: true, force: true });
  fs.mkdirSync(shots, { recursive: true });

  /** Quanto è diverso lo schermo dal fotogramma che si vedeva appena prima di `t`; aspetta che si fermi. */
  const compare = async (t, label) => {
    // Anche poco dopo: una stampa in arrivo o un avviso che sparisce non cadono sempre nello stesso attimo.
    const files = [...new Set([-0.05, 0.4, 1.5].map((d) => path.join(before, frameAt(old, Math.max(0, t + d)).file)))];
    const wanted = files.map((f) => pixels(fs.readFileSync(f), size));
    const file = files[0];
    let best = { diff: Infinity };
    let last = Infinity;
    for (let tries = 0; tries < 8 && best.diff > SAME_SCREEN; tries++) {
      if (tries) await page.waitForTimeout(700);
      const shot = await page.screenshot({ type: "jpeg", quality: 92 });
      const now = pixels(shot, size);
      const diff = Math.min(...wanted.map((w) => difference(now, w)));
      if (diff < best.diff) best = { diff, shot };
      if (tries >= 3 && Math.abs(diff - last) < 0.0005) break; // è fermo, e resta diverso
      last = diff;
    }
    if (best.diff > SAME_SCREEN) {
      fs.writeFileSync(path.join(shots, `${label}-adesso.jpg`), best.shot);
      fs.copyFileSync(file, path.join(shots, `${label}-prima.jpg`));
    }
    return best.diff;
  };
  const after = {}; // battuta → istanti della vecchia ripresa da ritrovare quando finisce
  for (const scene of plan.filter((s) => s.old !== null)) {
    scene.diff = 0;
    const [start] = span(old, scene.old, 1);
    (after[scene.steps[0] - 1] ||= []).push({ scene, t: start, label: `scena-${plan.indexOf(scene) + 1}-inizio` });
    scene.steps.forEach((s, k) => (after[s] ||= []).push({ scene, t: span(old, scene.old + k, 1)[1], label: `scena-${plan.indexOf(scene) + 1}-battuta-${k + 1}` }));
  }
  const check = async (i) => { for (const { scene, t, label } of after[i] || []) scene.diff = Math.max(scene.diff, await compare(t, label)); };
  await record(page, device, steps, steps.map(() => 0), path.join(dir, "check"), { live: [], onStep: check, onStart: () => check(-1) });
  const now = JSON.parse(fs.readFileSync(path.join(dir, "check", "timeline.json"), "utf8"));
  fs.rmSync(path.join(dir, "check"), { recursive: true, force: true });
  for (const scene of plan.filter((s) => s.old !== null)) {
    const all = scene.steps.map((s, k) => verdict({ diff: scene.diff, taps: tapsOf(now, s), oldTaps: tapsOf(old, scene.old + k) }));
    const { redo, reason, note } = all.find((v) => v.redo) || all[0];
    if (redo) Object.assign(scene, { old: null, reason });
    else if (note) scene.note = note;
  }
  fs.writeFileSync(planFile, JSON.stringify(plan));
}
