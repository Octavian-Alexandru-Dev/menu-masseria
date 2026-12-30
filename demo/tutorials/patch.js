// Rifare solo un pezzo di un video (docs/tutorial.md, «Rifare solo un pezzo»):
// quali scene si tengono, quali si rigirano, e come si ricuciono. Una scena è
// un paragrafo del copione: si taglia solo lì, dove c'è il respiro e lo schermo
// è fermo. Solo regole: file, browser e ffmpeg stanno altrove.
import { createHash } from "node:crypto";

export const DISSOLVE = 0.35; // secondi di dissolvenza su ogni giuntura
export const SAME_SCREEN = 0.006; // parte di schermo che può essere diversa senza che si noti: un orario
export const OTHER_SCREEN = 0.025; // oltre questa, è un'altra schermata
const MOVED = 0.03; // spostamento (parte di schermo) oltre il quale chi guarda cercherebbe il pulsante nel posto sbagliato

/** I punti toccati o indicati da una battuta: i tocchi vecchi non dicono la battuta, solo l'istante. */
export const tapsOf = (take, i) => take.taps.filter((p) => {
  const [from, to] = span(take, i, 1);
  return p.step === undefined ? p.t >= from && p.t < to : p.step === i;
});

/**
 * Che fare di una scena rimasta uguale nel testo. Conta quello che la scena
 * indica o tocca: se è altrove si rigira. Un pulsante in più lì attorno no: si
 * segnala («contorno»), e decide chi rilegge il video.
 */
export function verdict({ diff, taps, oldTaps }) {
  const moved = taps.length !== oldTaps.length || taps.some((p, i) => Math.hypot(p.x - oldTaps[i].x, p.y - oldTaps[i].y) > MOVED);
  if (moved) return { redo: true, reason: "si tocca in un altro punto" };
  if (diff > OTHER_SCREEN) return { redo: true, reason: `schermata cambiata (${(diff * 100).toFixed(1)}%)` };
  if (diff > SAME_SCREEN) return { redo: false, note: `contorno cambiato (${(diff * 100).toFixed(1)}%)` };
  return { redo: false };
}

/** Impronta dei gesti di una battuta: cambia se cambia cosa si tocca, anche a testo uguale. */
export const gesture = (step) => createHash("sha256").update(step.source || "").digest("hex").slice(0, 12);

/** Le battute raggruppate in scene: [[0], [1, 2], …]. */
export function scenesOf(steps) {
  const scenes = [[]];
  steps.forEach((s, i) => { scenes.at(-1).push(i); if (s.last && i < steps.length - 1) scenes.push([]); });
  return scenes;
}

/**
 * Per ogni scena del copione di adesso: da quale battuta della vecchia ripresa
 * comincia (`old`), o perché va girata (`reason`). `forced`: numeri di scena (da 1).
 */
export function planScenes(oldLines, steps, forced = []) {
  let from = 0;
  return scenesOf(steps).map((scene, n) => {
    const at = oldLines.findIndex((_, i) => i >= from && scene.every((s, k) => oldLines[i + k]?.say === steps[s].say));
    if (at < 0) return { steps: scene, old: null, reason: "testo nuovo o cambiato" };
    from = at + scene.length;
    if (forced.includes(n + 1)) return { steps: scene, old: null, reason: "chiesta" };
    if (scene.some((s, k) => oldLines[at + k].gesture && oldLines[at + k].gesture !== gesture(steps[s]))) return { steps: scene, old: null, reason: "gesti cambiati" };
    return { steps: scene, old: at, reason: null };
  });
}

/** Istanti (secondi) in cui comincia e finisce un gruppo di battute di una ripresa. */
export function span({ begin, end, lines }, first, count) {
  return [first === 0 ? 0 : lines[first].start, lines[first + count]?.start ?? (end - begin) / 1000];
}

/** Ore da aggiungere all'UTC perché siano le 19 e qualcosa: nei video è sempre sera. */
export const eveningShift = (utcMs) => ((19 - new Date(utcMs).getUTCHours() + 36) % 24) - 12;
/** Quando fu girata: si conserva a parte, perché una ripresa ricucita riparte da zero. */
export const filmedAt = (take) => take.filmedAt ?? take.begin;
/** Millisecondi da sommare all'orologio perché siano il giorno e l'ora di quella ripresa: un pezzo nuovo non deve mostrare un'altra data. */
export const backThen = (take, now) => filmedAt(take) + eveningShift(filmedAt(take)) * 3_600_000 - now - eveningShift(now) * 3_600_000;

/** Il fotogramma che si vedeva all'istante `t` (secondi). */
export const frameAt = ({ begin, frames }, t) => frames.findLast((f) => f.t <= begin + t * 1000) || frames[0];

/**
 * Cuce le due riprese in una sola: { timeline, copies: [{ take, file, to }] }.
 * `timeline.seams`: dove si passa da una ripresa all'altra; `timeline.parts`: i secondi rifatti.
 */
export function splice(plan, old, fresh) {
  const out = { begin: 0, end: 0, frames: [], lines: [], taps: [], seams: [], parts: [] };
  const copies = [];
  let t = 0;
  let previous = null;
  for (const scene of plan) {
    const kept = scene.old !== null;
    const [take, name, first] = kept ? [old, "old", scene.old] : [fresh, "fresh", scene.steps[0]];
    const [from, to] = span(take, first, scene.steps.length);
    const joined = previous && previous.name === name && Math.abs(previous.to - from) < 0.001;
    if (previous && !joined) out.seams.push(t);
    const start = frameAt(take, from);
    const inside = take.frames.filter((f) => f.t > take.begin + from * 1000 && f.t < take.begin + to * 1000);
    for (const [f, at] of [[start, t], ...inside.map((f) => [f, t + (f.t - take.begin) / 1000 - from])]) {
      const file = `f${String(out.frames.length).padStart(5, "0")}.jpg`;
      copies.push({ take: name, file: f.file, to: file });
      out.frames.push({ file, t: at * 1000 });
    }
    for (let k = 0; k < scene.steps.length; k++) {
      const line = take.lines[first + k];
      out.lines.push({ ...line, start: t + line.start - from });
    }
    out.taps.push(...take.taps.filter((p) => p.t >= from && p.t < to).map((p) => ({ ...p, t: t + p.t - from })));
    if (!kept) {
      const last = out.parts.at(-1);
      if (last && Math.abs(last.to - t) < 0.001) last.to = t + to - from;
      else out.parts.push({ from: t, to: t + to - from });
    }
    t += to - from;
    previous = { name, to };
  }
  out.end = t * 1000;
  out.filmedAt = filmedAt(old);
  return { timeline: out, copies };
}

/** I secondi da riguardare: quelli rifatti e un po' prima e dopo, senza sovrapposizioni. */
export function previewRanges(parts, total, margin = 3) {
  const ranges = [];
  for (const p of parts) {
    const [from, to] = [Math.max(0, p.from - margin), Math.min(total, p.to + margin)];
    if (ranges.length && from <= ranges.at(-1).to) ranges.at(-1).to = Math.max(ranges.at(-1).to, to);
    else ranges.push({ from, to });
  }
  return ranges;
}
