import { test, expect } from "./helpers/test.js";
import { SCRIPTS } from "../demo/tutorials/scripts.js";
import { backThen, eveningShift, gesture, planScenes, previewRanges, scenesOf, splice, verdict } from "../demo/tutorials/patch.js";

// Rifare solo un pezzo di un video della guida (docs/tutorial.md): regole pure,
// senza browser né ffmpeg. Tre scene: A (2 battute), B, C; un fotogramma al secondo.
const step = (say, last = true, source = say) => ({ say, last, source });
const SCRIPT = [step("a1", false), step("a2"), step("b"), step("c")];
function take(steps, begin = 1000, length = 2) {
  const lines = steps.map((s, i) => ({ say: s.say, start: 0.5 + i * length, duration: 1, gesture: gesture(s) }));
  const end = begin + (1 + steps.length * length) * 1000;
  return { begin, end, lines, taps: steps.map((_, i) => ({ t: 1 + i * length, x: 0.5, y: 0.5 })), frames: Array.from({ length: (end - begin) / 1000 }, (_, i) => ({ file: `${begin}-${i}.jpg`, t: begin + i * 1000 })) };
}
const redone = (plan) => plan.map((s) => s.old === null);

test("video a pezzi: si rigirano solo le scene con testo o gesti cambiati, quelle nuove e quelle chieste", () => {
  const old = take(SCRIPT);
  expect(scenesOf(SCRIPT)).toEqual([[0, 1], [2], [3]]);
  expect(redone(planScenes(old.lines, SCRIPT))).toEqual([false, false, false]);
  expect(redone(planScenes(old.lines, [SCRIPT[0], step("a2 diversa"), SCRIPT[2], SCRIPT[3]]))).toEqual([true, false, false]);
  expect(redone(planScenes(old.lines, [...SCRIPT.slice(0, 2), step("b", true, "tocca altro"), SCRIPT[3]]))).toEqual([false, true, false]);
  expect(redone(planScenes(old.lines, [...SCRIPT.slice(0, 3), step("nuova"), SCRIPT[3]]))).toEqual([false, false, true, false]);
  expect(redone(planScenes(old.lines, SCRIPT, [3]))).toEqual([false, false, true]);
});

test("video a pezzi: il pezzo nuovo entra al suo posto, il resto tiene fotogrammi, tempi e tocchi di prima", () => {
  const old = take(SCRIPT);
  const script = [...SCRIPT.slice(0, 3), step("nuova"), SCRIPT[3]];
  const fresh = take(script, 50_000, 4);
  const { timeline, copies } = splice(planScenes(old.lines, script), old, fresh);
  expect(timeline.lines.map((l) => l.say)).toEqual(["a1", "a2", "b", "nuova", "c"]);
  expect(timeline.lines.map((l) => l.start)).toEqual([0.5, 2.5, 4.5, 6.5, 10.5]);
  expect(timeline.parts).toEqual([{ from: 6.5, to: 10.5 }]); // rifatti quattro secondi, non tutto
  expect(timeline.seams).toEqual([6.5, 10.5]);
  expect(timeline.end).toBe(13_000);
  const times = timeline.frames.map((f) => f.t);
  expect(times).toEqual([...times].sort((a, b) => a - b));
  copies.forEach((c, i) => expect(c.take === "fresh").toBe(times[i] >= 6500 && times[i] < 10_500));
  expect(timeline.taps.map((p) => p.t)).toEqual([1, 3, 5, 7 + 0, 11].map((t, i) => (i === 3 ? 6.5 + (1 + 3 * 4 - 12.5) : t)));
});

test("video a pezzi: tolta una scena resta un solo taglio, e senza cambi la ripresa è identica", () => {
  const old = take(SCRIPT);
  const cut = splice(planScenes(old.lines, [...SCRIPT.slice(0, 2), SCRIPT[3]]), old, null).timeline;
  expect(cut.lines.map((l) => l.say)).toEqual(["a1", "a2", "c"]);
  expect([cut.seams, cut.parts, cut.end]).toEqual([[4.5], [], 7000]);
  const same = splice(planScenes(old.lines, SCRIPT), old, null).timeline;
  expect([same.seams, same.parts, same.end]).toEqual([[], [], old.end - old.begin]);
});

test("video a pezzi: conta il punto che si tocca, un pulsante in più lì attorno si segnala soltanto", () => {
  const taps = [{ x: 0.2, y: 0.9 }];
  expect(verdict({ diff: 0.003, taps, oldTaps: taps })).toEqual({ redo: false });
  expect(verdict({ diff: 0.019, taps, oldTaps: taps })).toMatchObject({ redo: false, note: expect.stringContaining("contorno") });
  expect(verdict({ diff: 0.003, taps, oldTaps: [{ x: 0.2, y: 0.8 }] }).redo).toBe(true);
  expect(verdict({ diff: 0.003, taps, oldTaps: [] }).redo).toBe(true);
  expect(verdict({ diff: 0.1, taps, oldTaps: taps }).redo).toBe(true);
});

test("video a pezzi: l'anteprima mostra solo i secondi rifatti, con un po' di prima e di dopo", () => {
  expect(previewRanges([{ from: 1, to: 4 }, { from: 9, to: 12 }, { from: 40, to: 50 }], 52)).toEqual([{ from: 0, to: 15 }, { from: 37, to: 52 }]);
  // Una giuntura dentro un pezzo rifatto non lo accorcia.
  expect(previewRanges([{ from: 20, to: 40 }, { from: 20, to: 20 }, { from: 40, to: 40 }], 60)).toEqual([{ from: 17, to: 43 }]);
});

test("ogni copione è diviso in scene, e la voce di una scena sola è quella del copione", () => {
  for (const [id, { steps }] of Object.entries(SCRIPTS)) for (const all of Object.values(steps)) {
    expect(scenesOf(all).flat(), id).toEqual(all.map((_, i) => i));
    expect(scenesOf(all).length, id).toBeGreaterThan(3);
  }
});

test("video a pezzi: il pezzo nuovo si gira con il giorno e l'ora della vecchia ripresa, anche dopo più ritocchi", () => {
  const wall = (ms) => new Date(ms + eveningShift(ms) * 3_600_000).toISOString().slice(0, 16);
  const old = { ...take(SCRIPT, Date.parse("2026-12-29T22:18:00Z")) };
  for (const now of ["2026-12-30T09:05:00Z", "2027-03-14T23:59:00Z"].map((d) => Date.parse(d))) {
    const seen = now + eveningShift(now) * 3_600_000 + backThen(old, now);
    expect(new Date(seen).toISOString().slice(0, 16)).toBe(wall(old.begin));
    expect(wall(old.begin)).toBe("2026-12-29T19:18");
  }
  const again = splice(planScenes(old.lines, SCRIPT), old, null).timeline;
  expect([again.begin, again.filmedAt]).toEqual([0, old.begin]);
});
