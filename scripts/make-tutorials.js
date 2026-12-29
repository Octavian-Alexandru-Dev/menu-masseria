// Produce i video della guida: voce → registrazione → montaggio.
//   npm run tutorials                    tutti, per telefono e cassa
//   npm run tutorials -- comanda conto   solo questi
//   npm run tutorials -- --phone         solo il telefono (--till: solo la cassa)
//   npm run tutorials -- --rehearse      prova generale: tempi stimati, senza voce né montaggio
//   npm run tutorials -- --voice-only    solo la voce (non serve l'emulatore)
//   npm run tutorials -- --edit-only     solo il montaggio, dall'ultima registrazione
//   npm run tutorials -- --rename        solo i nomi dei file, se è cambiato l'ordine dei video
//   npm run tutorials -- --app-only      senza la versione per sito e social (--social-only: solo quella)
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
const wanted = devices.flatMap((device) => TUTORIALS.filter((v) => ids.length === 0 || ids.includes(v.id)).map((video) => ({
  device, video, name: `${device}/${video.id}`, steps: SCRIPTS[video.id].steps[device],
})));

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
const cache = path.join(ROOT, "demo", ".recordings", "voice");
fs.mkdirSync(cache, { recursive: true });
const wav = (text) => path.join(cache, `${createHash("sha256").update(`${VOICE} ${SPEED}\n${text}`).digest("hex").slice(0, 20)}.wav`);
const lines = [...new Set(wanted.flatMap((w) => w.steps.map((s) => s.say)))];
const missing = rehearse ? [] : lines.map((text) => ({ text, file: wav(text) })).filter((l) => !fs.existsSync(l.file));
if (missing.length) {
  console.log(`Voce: ${missing.length} frasi…`);
  const run = spawnSync(path.join(VOICE_DIR, "venv/bin/python"), [path.join(ROOT, "scripts/tutorial-voice.py"), VOICE_DIR, VOICE, SPEED], { input: JSON.stringify(missing), stdio: ["pipe", "inherit", "inherit"] });
  if (run.status !== 0) { console.error("Voce non generata: vedi docs/tutorial.md."); process.exit(1); }
}
const editOnly = has("--edit-only");
for (const { name, steps } of editOnly ? [] : wanted) {
  const durations = steps.map((s) => (rehearse ? s.say.length / 14 : seconds(wav(s.say))));
  fs.rmSync(path.join(WORK, name), { recursive: true, force: true });
  fs.mkdirSync(path.join(WORK, name), { recursive: true });
  fs.writeFileSync(path.join(WORK, name, "voice.json"), JSON.stringify({ durations }));
  console.log(`${name}: ${durations.reduce((a, b) => a + b, 0).toFixed(1)} s di voce`);
}
if (has("--voice-only")) process.exit(0);

/* Registrazione, su porte sue: non disturba chi ha già un emulatore acceso. */
if (!editOnly) {
  // Nei video è sempre sera, verso le 19, a qualunque ora si registri: il fuso
  // orario si sceglie di conseguenza (in "Etc/GMT+5" il segno è invertito).
  const shift = ((19 - new Date().getUTCHours() + 36) % 24) - 12;
  const env = { MDP_EMULATOR_OFFSET: "200", ...process.env, TZ: `Etc/GMT${shift > 0 ? "-" : "+"}${Math.abs(shift)}`, TUTORIALS: wanted.map((w) => w.name).join(",") };
  const rec = spawnSync("npx", ["playwright", "test", "--config", "playwright.tutorials.config.js"], { cwd: ROOT, stdio: "inherit", env });
  if (rehearse) process.exit(rec.status);
  if (rec.status !== 0) console.error("Alcune registrazioni non sono riuscite: monto le altre.");
}

/* Montaggio: immagini da compose.js, voce agli istanti delle frasi. */
const stamp = (t) => new Date(Math.max(0, t) * 1000).toISOString().slice(11, 23);

// Sottotitoli di una riga o due: si va a capo dove c'è una pausa; una frase
// senza pause troppo lunga si divide a metà. Tempi in proporzione ai caratteri.
const CUE_MAX = 64;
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

const music = path.join(cache, "musica.wav");
if (!fs.existsSync(music)) execFileSync(path.join(VOICE_DIR, "venv/bin/python"), [path.join(ROOT, "scripts/tutorial-music.py"), music]);

async function encode(browser, { device, video, name }, format, timeline, output) {
  const { lines, begin, end } = timeline;
  const total = INTRO + (end - begin) / 1000 + OUTRO;
  const voices = lines.flatMap((l) => ["-i", wav(l.say)]);
  const delays = lines.map((l, i) => `[${i + 1}:a]aresample=48000,adelay=${Math.round((INTRO + l.start) * 1000)}[a${i}]`);
  const voice = `${lines.map((_, i) => `[a${i}]`).join("")}amix=inputs=${lines.length}:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000,apad`;
  // Per sito e social la musica, che si abbassa da sola sotto la voce.
  const mix = format === "social"
    ? `${voice},asplit[v1][v2];[${lines.length + 1}:a]volume=0.22,afade=t=in:d=0.8,afade=t=out:st=${(total - 1.6).toFixed(2)}:d=1.6[m];[m][v2]sidechaincompress=threshold=0.02:ratio=5:attack=60:release=600[low];[v1][low]amix=inputs=2:normalize=0,alimiter=limit=0.9[a]`
    : `${voice}[a]`;
  const ffmpeg = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-", ...voices, ...(format === "social" ? ["-i", music] : []),
    "-filter_complex", `[0:v]format=gbrp,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[v];${delays.join(";")};${mix}`, "-map", "[v]", "-map", "[a]", "-t", total.toFixed(3),
    "-c:v", "libx264", "-preset", "slow", "-crf", format === "social" ? "20" : "25", "-profile:v", "high", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
    "-c:a", "aac", "-b:a", format === "social" ? "160k" : "80k", ...(format === "social" ? [] : ["-ac", "1"]), "-movflags", "+faststart", output], { stdio: ["pipe", "inherit", "inherit"] });
  const done = new Promise((resolve, reject) => { ffmpeg.on("error", reject); ffmpeg.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg: ${code}`)))); });
  for await (const frame of composeFrames(browser, {
    format: `${device}-${format}`, timeline, dir: path.join(WORK, name, "frames"), captions: lines.flatMap(cues),
    title: video.title, subtitle: video.description, closing: site.name, logo: path.join(ROOT, "public/logo.jpg"),
  })) {
    if (!ffmpeg.stdin.write(frame)) await once(ffmpeg.stdin, "drain");
  }
  ffmpeg.stdin.end();
  await done;
  console.log(`${path.relative(ROOT, output)}  ${total.toFixed(1)} s  ${(fs.statSync(output).size / 1024 / 1024).toFixed(1)} MB`);
}

let failed = false;
const browser = await chromium.launch();
for (const w of wanted) {
  const file = path.join(WORK, w.name, "frames", "timeline.json");
  if (!fs.existsSync(file)) { failed = true; console.error(`${w.name}: registrazione mancante`); continue; }
  const timeline = JSON.parse(fs.readFileSync(file, "utf8"));
  const base = path.join(OUT, w.device, tutorialFileName(w.video));
  fs.mkdirSync(path.dirname(base), { recursive: true });
  if (!has("--social-only")) {
    await encode(browser, w, "app", timeline, `${base}.mp4`);
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", String(INTRO + 0.4), "-i", `${base}.mp4`, "-frames:v", "1", "-vf", `scale=${w.device === "phone" ? 393 : 960}:-1`, "-q:v", "5", `${base}.jpg`]);
    const captions = timeline.lines.flatMap(cues).map((c) => `${stamp(INTRO + c.from)} --> ${stamp(INTRO + c.to)}\n${c.text}`);
    fs.writeFileSync(`${base}.vtt`, `WEBVTT\n\n${captions.join("\n\n")}\n`);
  }
  if (!has("--app-only")) {
    fs.mkdirSync(path.join(SOCIAL, w.device), { recursive: true });
    await encode(browser, w, "social", timeline, path.join(SOCIAL, w.device, `${tutorialFileName(w.video)}.mp4`));
  }
}
await browser.close();
process.exit(failed ? 1 : 0);
