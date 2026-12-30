// Produce i video della guida: voce → registrazione → montaggio.
//   npm run tutorials                    tutti, per telefono e cassa
//   npm run tutorials -- comanda conto   solo questi
//   npm run tutorials -- --phone         solo il telefono (--till: solo la cassa)
//   npm run tutorials -- --rehearse      prova generale: tempi stimati, senza voce né montaggio
//   npm run tutorials -- --voice-only    solo la voce (non serve l'emulatore)
//   npm run tutorials -- --edit-only     solo il montaggio, dall'ultima registrazione
//   npm run tutorials -- --rename        solo i nomi dei file, se è cambiato l'ordine dei video
//   npm run tutorials -- --app-only      senza la versione per sito e social (--social-only: solo quella)
// Rifare solo un pezzo di un video già girato (docs/tutorial.md, «Rifare solo un pezzo»):
//   npm run tutorials -- --check comanda            quali scene non corrispondono più all'app
//   npm run tutorials -- --patch comanda            rigira solo quelle, le ricuce e prepara l'anteprima
//   npm run tutorials -- --patch comanda --scenes=3,4   anche le scene 3 e 4
//   npm run tutorials -- --approve comanda          l'anteprima va bene: diventa il video della guida
// Richiede Docker, ffmpeg e la voce Kokoro (docs/tutorial.md): la cartella con
// modello e ambiente Python si indica con MDP_VOICE_DIR.
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";
import { FPS, INTRO, OUTRO, composeFrames } from "../demo/tutorials/compose.js";
import { SCRIPTS } from "../demo/tutorials/scripts.js";
import { eveningShift, gesture, planScenes, previewRanges, scenesOf, splice } from "../demo/tutorials/patch.js";
import { ARCHIVE, VOICES } from "../demo/tutorials/archive.js";
import { DEVICES, TUTORIALS, tutorialFileName } from "../src/core/tutorials.js";
import site from "../site.config.js";

const ROOT = path.resolve(import.meta.dirname, "..");
const WORK = path.join(ROOT, "demo", ".recordings", "tutorials");
const OUT = path.join(ROOT, "public", "tutorial");
const SOCIAL = path.join(ROOT, "demo", "social"); // per sito e social: non vanno in git
const VOICE_DIR = process.env.MDP_VOICE_DIR || path.join(ROOT, "demo", ".voice");
const VOICE = process.env.MDP_VOICE || "if_sara";
const SPEED = process.env.MDP_VOICE_SPEED || "0.88"; // un po' più lenta del parlato: chi guarda intanto cerca i pulsanti

const args = process.argv.slice(2);
const has = (flag) => args.includes(flag);
const rehearse = has("--rehearse");
const ids = args.filter((a) => !a.startsWith("--"));
const unknown = ids.filter((id) => !SCRIPTS[id]);
if (unknown.length) { console.error(`Video sconosciuti: ${unknown.join(", ")}\nDisponibili: ${Object.keys(SCRIPTS).join(", ")}`); process.exit(2); }
const devices = DEVICES.filter((d) => (has("--phone") || has("--till") ? has(`--${d}`) : true));
const patching = ["--check", "--patch", "--approve"].find(has) || null;
const PATCH = path.join(ROOT, "demo", ".recordings", "patch");
const forced = (args.find((a) => a.startsWith("--scenes="))?.slice(9) || "").split(",").filter(Boolean).map(Number);
if (forced.length && ids.length !== 1) { console.error("--scenes vale per un video solo: indica quale."); process.exit(2); }
const allWanted = devices.flatMap((device) => TUTORIALS.filter((v) => ids.length === 0 || ids.includes(v.id)).map((video) => ({
  device, video, name: `${device}/${video.id}`, steps: SCRIPTS[video.id].steps[device],
})));
const footage = (name) => path.join(ARCHIVE, name, "frames", "timeline.json");
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const wanted = patching ? allWanted.filter((w) => fs.existsSync(footage(w.name))) : allWanted;
if (patching) for (const w of allWanted.filter((x) => !wanted.includes(x))) console.log(`${w.name}: nessuna ripresa conservata, va girato per intero (npm run tutorials -- --${w.device} ${w.video.id})`);
if (patching && wanted.length === 0) process.exit(1);

const seconds = (file) => Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8" }));

/* I file prendono il numero dall'ordine dei video: se l'ordine cambia, quelli
   già girati si rinominano (in due passaggi: due video possono scambiarsi il posto). */
for (const dir of [OUT, SOCIAL].flatMap((base) => DEVICES.map((d) => path.join(base, d))).filter((d) => fs.existsSync(d))) {
  const moves = fs.readdirSync(dir).flatMap((file) => {
    const [, id, ext] = file.match(/^(?:\d+-)?(.+)\.(mp4|vtt|jpg)$/) || [];
    const video = TUTORIALS.find((v) => v.id === id);
    const name = video && `${tutorialFileName(video)}.${ext}`;
    return name && name !== file ? [{ from: path.join(dir, file), to: path.join(dir, name) }] : [];
  });
  for (const { from, to } of moves) fs.renameSync(from, `${to}.tmp`);
  for (const { to } of moves) fs.renameSync(`${to}.tmp`, to);
  if (moves.length) console.log(`${path.relative(ROOT, dir)}: ${moves.length} file rinominati`);
}
if (has("--rename")) process.exit(0);

/* Voce: una frase per file, rifatta solo se cambia il testo. */
const cache = VOICES;
fs.mkdirSync(cache, { recursive: true });
const TRIAL = `${VOICE} ${SPEED}`;
const wav = (text, voice = TRIAL) => path.join(cache, `${createHash("sha256").update(`${voice}\n${text}`).digest("hex").slice(0, 20)}.wav`);
// --final-voice: la voce definitiva per le frasi che ce l'hanno già, quella di prova per le altre.
const FINAL = "giusy 1";
const voiceFor = (text) => (has("--final-voice") && fs.existsSync(wav(text, FINAL)) ? FINAL : TRIAL);
// Di chi è la voce di una ripresa: quelle conservate prima di questa regola non lo dicono.
const voiceOf = (timeline) => timeline.voice || (timeline.lines.every((l) => fs.existsSync(wav(l.say, FINAL))) ? FINAL : TRIAL);
const stamp = (t) => new Date(Math.max(0, t) * 1000).toISOString().slice(11, 23);
const clockTime = (t) => `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, "0")}`;
const CUE_MAX = 64; // caratteri di un sottotitolo
if (patching) { await patch(); process.exit(process.exitCode || 0); }
const lines = [...new Set(wanted.flatMap((w) => w.steps.map((s) => s.say)))];
const missing = rehearse ? [] : lines.map((text) => ({ text, file: wav(text, voiceFor(text)) })).filter((l) => !fs.existsSync(l.file));
if (missing.length) {
  console.log(`Voce: ${missing.length} frasi…`);
  const run = spawnSync(path.join(VOICE_DIR, "venv/bin/python"), [path.join(ROOT, "scripts/tutorial-voice.py"), VOICE_DIR, VOICE, SPEED], { input: JSON.stringify(missing), stdio: ["pipe", "inherit", "inherit"] });
  if (run.status !== 0) { console.error("Voce non generata: vedi docs/tutorial.md."); process.exit(1); }
}
const editOnly = has("--edit-only");
for (const { name, steps } of editOnly ? [] : wanted) {
  const durations = steps.map((s) => (rehearse ? s.say.length / 14 : seconds(wav(s.say, voiceFor(s.say)))));
  fs.rmSync(path.join(WORK, name), { recursive: true, force: true });
  fs.mkdirSync(path.join(WORK, name), { recursive: true });
  fs.writeFileSync(path.join(WORK, name, "voice.json"), JSON.stringify({ durations }));
  console.log(`${name}: ${durations.reduce((a, b) => a + b, 0).toFixed(1)} s di voce`);
}
if (has("--voice-only")) process.exit(0);

/* Registrazione, su porte sue: non disturba chi ha già un emulatore acceso. */
function film(names, extra = {}) {
  // Nei video è sempre sera, verso le 19, a qualunque ora si registri: il fuso
  // orario si sceglie di conseguenza (in "Etc/GMT+5" il segno è invertito).
  const shift = eveningShift(Date.now());
  const env = { MDP_EMULATOR_OFFSET: "200", ...process.env, TZ: `Etc/GMT${shift > 0 ? "-" : "+"}${Math.abs(shift)}`, TUTORIALS: names.join(","), ...extra };
  return spawnSync("npx", ["playwright", "test", "--config", "playwright.tutorials.config.js"], { cwd: ROOT, stdio: "inherit", env });
}
if (!editOnly) {
  const rec = film(wanted.map((w) => w.name));
  if (rehearse) process.exit(rec.status);
  if (rec.status !== 0) console.error("Alcune registrazioni non sono riuscite: monto le altre.");
}

/* Montaggio: immagini da compose.js, voce agli istanti delle frasi. */

// Sottotitoli di una riga o due: si va a capo dove c'è una pausa; una frase
// senza pause troppo lunga si divide a metà. Tempi in proporzione ai caratteri.
function halve(text) {
  if (text.length <= CUE_MAX) return [text];
  const spaces = [...text.matchAll(/ /g)].map((m) => m.index);
  const middle = spaces.reduce((best, i) => (Math.abs(i - text.length / 2) < Math.abs(best - text.length / 2) ? i : best));
  return [text.slice(0, middle), text.slice(middle + 1)].flatMap(halve);
}
function cues({ say, start, duration }) {
  const parts = [];
  for (const clause of say.split(/(?<=[.,:?!]) /).flatMap(halve)) {
    const last = parts.at(-1);
    if (last && `${last} ${clause}`.length <= CUE_MAX) parts[parts.length - 1] = `${last} ${clause}`;
    else parts.push(clause);
  }
  const total = parts.reduce((s, p) => s + p.length, 0);
  let t = start;
  return parts.map((text) => { const from = t; t += (duration * text.length) / total; return { from, to: t, text }; });
}

function musicFile() {
  const music = path.join(cache, "musica.wav");
  if (!fs.existsSync(music)) execFileSync(path.join(VOICE_DIR, "venv/bin/python"), [path.join(ROOT, "scripts/tutorial-music.py"), music]);
  return music;
}

async function encode(browser, { device, video }, format, timeline, dir, output) {
  const { lines, begin, end } = timeline;
  const total = INTRO + (end - begin) / 1000 + OUTRO;
  const voices = lines.flatMap((l) => ["-i", wav(l.say, l.voice || timeline.voice)]);
  const delays = lines.map((l, i) => `[${i + 1}:a]aresample=48000,adelay=${Math.round((INTRO + l.start) * 1000)}[a${i}]`);
  const voice = `${lines.map((_, i) => `[a${i}]`).join("")}amix=inputs=${lines.length}:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000,apad`;
  // Per sito e social la musica, che si abbassa da sola sotto la voce.
  const mix = format === "social"
    ? `${voice},asplit[v1][v2];[${lines.length + 1}:a]volume=0.22,afade=t=in:d=0.8,afade=t=out:st=${(total - 1.6).toFixed(2)}:d=1.6[m];[m][v2]sidechaincompress=threshold=0.02:ratio=5:attack=60:release=600[low];[v1][low]amix=inputs=2:normalize=0,alimiter=limit=0.9[a]`
    : `${voice}[a]`;
  const ffmpeg = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-", ...voices, ...(format === "social" ? ["-i", musicFile()] : []),
    "-filter_complex", `[0:v]format=gbrp,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[v];${delays.join(";")};${mix}`, "-map", "[v]", "-map", "[a]", "-t", total.toFixed(3),
    "-c:v", "libx264", "-preset", "slow", "-crf", format === "social" ? "20" : "25", "-profile:v", "high", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
    "-c:a", "aac", "-b:a", format === "social" ? "160k" : "80k", ...(format === "social" ? [] : ["-ac", "1"]), "-movflags", "+faststart", output], { stdio: ["pipe", "inherit", "inherit"] });
  const done = new Promise((resolve, reject) => { ffmpeg.on("error", reject); ffmpeg.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg: ${code}`)))); });
  for await (const frame of composeFrames(browser, {
    format: `${device}-${format}`, timeline, dir, captions: lines.flatMap(cues),
    title: video.title, subtitle: video.description, closing: site.name, logo: path.join(ROOT, "public/logo.jpg"),
  })) {
    if (!ffmpeg.stdin.write(frame)) await once(ffmpeg.stdin, "drain");
  }
  ffmpeg.stdin.end();
  await done;
  console.log(`${path.relative(ROOT, output)}  ${total.toFixed(1)} s  ${(fs.statSync(output).size / 1024 / 1024).toFixed(1)} MB`);
}

/** Il video per l'app, con la copertina e i sottotitoli accanto. */
async function encodeApp(browser, w, timeline, dir, base) {
  await encode(browser, w, "app", timeline, dir, `${base}.mp4`);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", String(INTRO + 0.4), "-i", `${base}.mp4`, "-frames:v", "1", "-vf", `scale=${w.device === "phone" ? 393 : 960}:-1`, "-q:v", "5", `${base}.jpg`]);
  const captions = timeline.lines.flatMap(cues).map((c) => `${stamp(INTRO + c.from)} --> ${stamp(INTRO + c.to)}\n${c.text}`);
  fs.writeFileSync(`${base}.vtt`, `WEBVTT\n\n${captions.join("\n\n")}\n`);
}

/** Mette una ripresa in archivio; quella di prima resta accanto, in «frames-prima». */
function keep(dir, name) {
  const [now, before] = ["frames", "frames-prima"].map((d) => path.join(ARCHIVE, name, d));
  fs.rmSync(before, { recursive: true, force: true });
  if (fs.existsSync(now)) fs.renameSync(now, before);
  fs.mkdirSync(path.dirname(now), { recursive: true });
  fs.cpSync(dir, now, { recursive: true, mode: fs.constants.COPYFILE_FICLONE });
}

/* Rifare solo un pezzo: --check, --patch, --approve (regole in demo/tutorials/patch.js). */
async function patch() {
  if (has("--approve")) {
    for (const w of wanted) {
      const dir = path.join(PATCH, w.name);
      const timeline = fs.existsSync(path.join(dir, "video.mp4")) && readJson(path.join(dir, "frames", "timeline.json"));
      if (!timeline) { console.error(`${w.name}: nessuna anteprima da approvare.`); process.exitCode = 1; continue; }
      if (timeline.lines.some((l) => l.voice && l.voice !== timeline.voice)) { console.error(`${w.name}: ha ancora frasi con la voce di prova. Prima la voce definitiva (docs/tutorial.md), poi di nuovo --patch.`); process.exitCode = 1; continue; }
      const base = path.join(OUT, w.device, tutorialFileName(w.video));
      for (const ext of ["mp4", "vtt", "jpg"]) fs.copyFileSync(path.join(dir, `video.${ext}`), `${base}.${ext}`);
      delete timeline.seams; delete timeline.parts; // la prossima volta è una ripresa come le altre
      fs.writeFileSync(path.join(dir, "frames", "timeline.json"), JSON.stringify(timeline));
      keep(path.join(dir, "frames"), w.name);
      fs.rmSync(dir, { recursive: true, force: true });
      console.log(`${w.name}: aggiornato`);
    }
    return;
  }

  for (const w of wanted) {
    const dir = path.join(PATCH, w.name);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "plan.json"), JSON.stringify(planScenes(readJson(footage(w.name)).lines, w.steps, forced)));
    fs.writeFileSync(path.join(dir, "voice.json"), JSON.stringify({ durations: [] }));
  }
  const checked = film(wanted.map((w) => w.name), { TUTORIALS_DIR: PATCH, TUTORIALS_BEFORE: ARCHIVE, TUTORIALS_CHECK: "1" });
  if (checked.status !== 0) { console.error("Il copione non torna più con l'app: va corretto prima di rigirare (demo/tutorials/scripts.js)."); process.exitCode = 1; return; }

  const todo = [];
  for (const w of wanted) {
    const plan = readJson(path.join(PATCH, w.name, "plan.json"));
    const old = readJson(footage(w.name));
    const redo = plan.filter((s) => s.old === null);
    const shorter = scenesOf(w.steps).flat().length !== old.lines.length;
    console.log(`\n${w.name}: ${redo.length ? `${redo.length} scene su ${plan.length} da rigirare` : shorter ? "scene tolte, nessuna da rigirare" : "corrisponde ancora all'app"}`);
    for (const s of redo) console.log(`  scena ${plan.indexOf(s) + 1}, ${s.reason}: «${w.steps[s.steps[0]].say.slice(0, 70)}…»`);
    for (const s of plan.filter((x) => x.note)) console.log(`  (scena ${plan.indexOf(s) + 1}: ${s.note}; si tiene, per rigirarla --scenes=${plan.indexOf(s) + 1})`);
    if (redo.length || shorter) todo.push({ ...w, plan, old, redo });
  }
  if (has("--check") || todo.length === 0) return;

  // Voce: quella del video. Se manca una frase, per l'anteprima si usa la voce di prova.
  for (const w of todo) {
    w.voice = voiceOf(w.old);
    w.says = w.steps.map((s) => ({ ...s, voice: fs.existsSync(wav(s.say, w.voice)) ? w.voice : TRIAL }));
  }
  const lacking = todo.flatMap((w) => w.redo.flatMap((s) => s.steps).map((i) => w.says[i])).filter((s) => !fs.existsSync(wav(s.say, s.voice)));
  if (lacking.length) {
    const run = spawnSync(path.join(VOICE_DIR, "venv/bin/python"), [path.join(ROOT, "scripts/tutorial-voice.py"), VOICE_DIR, VOICE, SPEED], { input: JSON.stringify(lacking.map((s) => ({ text: s.say, file: wav(s.say, TRIAL) }))), stdio: ["pipe", "inherit", "inherit"] });
    if (run.status !== 0) { console.error("Voce di prova non generata: vedi docs/tutorial.md."); process.exitCode = 1; return; }
  }
  for (const w of todo) {
    const live = new Set(w.redo.flatMap((s) => s.steps));
    fs.writeFileSync(path.join(PATCH, w.name, "voice.json"), JSON.stringify({ durations: w.says.map((s, i) => (live.has(i) ? seconds(wav(s.say, s.voice)) : 0)) }));
  }
  const filming = todo.filter((w) => w.redo.length);
  if (filming.length && film(filming.map((w) => w.name), { TUTORIALS_DIR: PATCH, TUTORIALS_BEFORE: ARCHIVE }).status !== 0) { console.error("Riprese non riuscite."); process.exitCode = 1; return; }

  const browser = await chromium.launch();
  for (const w of todo) {
    const dir = path.join(PATCH, w.name);
    const from = { old: path.join(ARCHIVE, w.name, "frames"), fresh: path.join(dir, "nuove") };
    if (w.redo.length) fs.renameSync(path.join(dir, "frames"), from.fresh);
    const { timeline, copies } = splice(w.plan, w.old, w.redo.length ? readJson(path.join(from.fresh, "timeline.json")) : null);
    timeline.voice = w.voice;
    timeline.lines.forEach((l, i) => { l.voice = w.says[i].voice; l.gesture = gesture(w.steps[i]); });
    fs.mkdirSync(path.join(dir, "frames"));
    for (const c of copies) fs.copyFileSync(path.join(from[c.take], c.file), path.join(dir, "frames", c.to), fs.constants.COPYFILE_FICLONE);
    fs.writeFileSync(path.join(dir, "frames", "timeline.json"), JSON.stringify(timeline));
    await encodeApp(browser, w, timeline, path.join(dir, "frames"), path.join(dir, "video"));

    // L'anteprima: solo i secondi rifatti (e dove si è tagliato), con un po' di prima e di dopo.
    const changed = [...timeline.parts, ...timeline.seams.map((t) => ({ from: t, to: t }))].sort((a, b) => a.from - b.from).map((p) => ({ from: p.from + INTRO, to: p.to + INTRO }));
    const ranges = previewRanges(changed, seconds(path.join(dir, "video.mp4")));
    const cut = ranges.map((r, i) => `[0:v]trim=${r.from}:${r.to},setpts=PTS-STARTPTS[v${i}];[0:a]atrim=${r.from}:${r.to},asetpts=PTS-STARTPTS[a${i}]`).join(";");
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", path.join(dir, "video.mp4"), "-filter_complex", `${cut};${ranges.map((_, i) => `[v${i}][a${i}]`).join("")}concat=n=${ranges.length}:v=1:a=1[v][a]`, "-map", "[v]", "-map", "[a]", "-movflags", "+faststart", path.join(dir, "anteprima.mp4")]);
    const redone = timeline.parts.reduce((sum, p) => sum + p.to - p.from, 0);
    console.log(`\n${w.name}: rifatti ${redone.toFixed(0)} secondi su ${(timeline.end / 1000).toFixed(0)} (${previewRanges(changed, Infinity, 0).map((p) => `${clockTime(p.from)}–${clockTime(p.to)}`).join(", ")})`);
    console.log(`  da guardare: ${path.relative(ROOT, path.join(dir, "anteprima.mp4"))}   intero: ${path.relative(ROOT, path.join(dir, "video.mp4"))}`);
    const trial = w.steps.map((s, i) => [s, w.says[i].voice]).filter(([, v]) => v !== w.voice);
    if (trial.length) console.log(`  con la voce di prova (${trial.length} frasi): scene ${[...new Set(trial.map(([s]) => scenesOf(w.steps).findIndex((x) => x.includes(w.steps.indexOf(s))) + 1))].join(",")}`);
  }
  await browser.close();
}

let failed = false;
const browser = await chromium.launch();
for (const w of wanted) {
  const file = path.join(WORK, w.name, "frames", "timeline.json");
  if (!fs.existsSync(file)) { failed = true; console.error(`${w.name}: registrazione mancante`); continue; }
  const timeline = JSON.parse(fs.readFileSync(file, "utf8"));
  const base = path.join(OUT, w.device, tutorialFileName(w.video));
  fs.mkdirSync(path.dirname(base), { recursive: true });
  if (!editOnly) {
    timeline.voice = has("--final-voice") ? FINAL : TRIAL;
    // L'impronta dei gesti si rifà qui: Playwright riscrive il codice dei copioni, e la sua non coinciderebbe mai con quella di --check.
    timeline.lines.forEach((l, i) => { l.voice = voiceFor(l.say); l.gesture = gesture(w.steps[i]); });
    const trial = timeline.lines.filter((l) => l.voice !== timeline.voice);
    if (trial.length) console.log(`${w.name}: con la voce di prova ${trial.map((l) => `«${l.say}»`).join(" ")}`);
  }
  if (!has("--social-only")) {
    await encodeApp(browser, w, timeline, path.dirname(file), base);
    if (!editOnly) { // la ripresa si conserva: la prossima volta basta rifare un pezzo
      fs.writeFileSync(file, JSON.stringify(timeline));
      keep(path.dirname(file), w.name);
    }
  }
  if (!has("--app-only")) {
    fs.mkdirSync(path.join(SOCIAL, w.device), { recursive: true });
    await encode(browser, w, "social", timeline, path.dirname(file), path.join(SOCIAL, w.device, `${tutorialFileName(w.video)}.mp4`));
  }
}
await browser.close();
process.exit(failed ? 1 : 0);
