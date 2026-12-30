// La regia: esegue un copione (scripts.js) mentre si registra lo schermo, e
// mostra dove cade ogni tocco. Restituisce fotogrammi e istanti delle frasi:
// il montaggio lo fa scripts/make-tutorials.js.
import fs from "node:fs";
import path from "node:path";
import { gesture } from "./patch.js";

// Ogni dispositivo è impaginato com'è davvero e registrato più fitto: la
// registrazione prende i pixel CSS, quindi la finestra è più grande e la
// pagina torna alla larghezza vera tramite il meta viewport.
export const DEVICES = {
  phone: { layoutWidth: 393, size: { width: 786, height: 1702 } }, // telefono da 6"
  till: { layoutWidth: 1280, size: { width: 1920, height: 1200 } }, // cassa 1280×800
};
const GAP = 300; // pausa tra una battuta e la successiva dello stesso paragrafo (ms)
const ANSWER = 600; // dopo una domanda, prima della risposta
const BREATH = 1000; // e tra un paragrafo e l'altro

/** Sposta l'orologio della pagina (patch.js, `backThen`). */
export const shiftClock = (page, ms) => page.addInitScript((offset) => {
  const Real = globalThis.Date;
  globalThis.Date = class extends Real {
    constructor(...args) { super(...(args.length ? args : [Real.now() + offset])); }
    static now() { return Real.now() + offset; }
  };
}, ms);

export async function preparePage(page, device) {
  await page.addInitScript((layoutWidth) => {
    const fix = () => {
      const meta = globalThis.document.querySelector('meta[name="viewport"]');
      if (!meta) return;
      const zoom = parseFloat(/initial-scale=([\d.]+)/.exec(meta.content)?.[1] || "1");
      const wanted = `width=${Math.round(layoutWidth / zoom)}`;
      if (meta.content !== wanted && !/^width=\d+$/.test(meta.content)) meta.content = wanted;
    };
    new globalThis.MutationObserver(fix).observe(globalThis.document, { subtree: true, childList: true, attributes: true, attributeFilter: ["content"] });

    // Il dito: arriva, preme, lascia un'onda. Sopra a tutto, mai cliccabile.
    globalThis.__finger = (x, y, press) => {
      const zoom = globalThis.innerWidth / layoutWidth; // stessa grandezza anche con lo zoom dell'app
      const size = (layoutWidth > 600 ? 64 : 54) * zoom;
      const dot = globalThis.document.createElement("div");
      Object.assign(dot.style, {
        position: "fixed", left: `${x - size / 2}px`, top: `${y - size / 2}px`, width: `${size}px`, height: `${size}px`, boxSizing: "border-box",
        borderRadius: "50%", pointerEvents: "none", zIndex: 2147483647,
        background: "rgba(255,150,0,0.38)", border: `${3 * zoom}px solid rgba(235,110,0,0.95)`, boxShadow: "0 2px 10px rgba(0,0,0,0.3)",
      });
      globalThis.document.documentElement.appendChild(dot);
      const frames = press
        ? [{ transform: "scale(1.7)", opacity: 0 }, { transform: "scale(1)", opacity: 1, offset: 0.35 }, { transform: "scale(0.78)", opacity: 1, offset: 0.5 }, { transform: "scale(1)", opacity: 1, offset: 0.65 }, { transform: "scale(1.9)", opacity: 0 }]
        : [{ transform: "scale(1.6)", opacity: 0 }, { transform: "scale(1)", opacity: 1, offset: 0.2 }, { transform: "scale(1.25)", opacity: 0.9, offset: 0.5 }, { transform: "scale(1)", opacity: 1, offset: 0.8 }, { transform: "scale(1.6)", opacity: 0 }];
      dot.animate(frames, { duration: press ? 900 : 1500, easing: "ease-out" }).finished.then(() => dot.remove());
    };
    // Il riflettore: il resto si scurisce e resta illuminato solo il punto di
    // cui si parla, prima che il dito arrivi. Chi non legge vede dove guardare.
    globalThis.__spot = ({ x, y, w, h }, ms) => {
      const pad = 7;
      const spot = globalThis.document.createElement("div");
      Object.assign(spot.style, {
        position: "fixed", left: `${x - pad}px`, top: `${y - pad}px`, width: `${w + 2 * pad}px`, height: `${h + 2 * pad}px`, boxSizing: "border-box",
        borderRadius: "18px", pointerEvents: "none", zIndex: 2147483646, border: "4px solid #ff9600", boxShadow: "0 0 0 4000px rgba(20,16,8,0.42)",
      });
      globalThis.document.documentElement.appendChild(spot);
      const fade = Math.min(0.3, 220 / ms);
      spot.animate([{ opacity: 0, transform: "scale(1.12)" }, { opacity: 1, transform: "scale(1)", offset: fade }, { opacity: 1, offset: 1 - fade }, { opacity: 0 }], { duration: ms, easing: "ease-out" }).finished.then(() => spot.remove());
    };
    // Il dito che trascina: segue il mouse finché non si lascia.
    globalThis.__drag = (x, y, state) => {
      let dot = globalThis.document.getElementById("__drag");
      if (!dot) {
        dot = globalThis.document.createElement("div");
        dot.id = "__drag";
        Object.assign(dot.style, { position: "fixed", width: "54px", height: "54px", boxSizing: "border-box", borderRadius: "50%", pointerEvents: "none", zIndex: 2147483647, background: "rgba(255,150,0,0.38)", border: "3px solid rgba(235,110,0,0.95)", boxShadow: "0 2px 10px rgba(0,0,0,0.3)" });
        globalThis.document.documentElement.appendChild(dot);
      }
      Object.assign(dot.style, { left: `${x - 27}px`, top: `${y - 27}px` });
      if (state === "end") dot.animate([{ opacity: 1 }, { opacity: 0, transform: "scale(1.8)" }], { duration: 350 }).finished.then(() => dot.remove());
    };
  }, DEVICES[device].layoutWidth);
}

function createUi(page, clock) {
  const until = async (at, before = 0) => {
    if (at === undefined || clock.quick) return;
    const wait = clock.start + at * clock.duration - before - Date.now();
    if (wait > 0) await page.waitForTimeout(wait);
  };
  const area = async (locator) => {
    await locator.waitFor({ state: "visible" });
    const scrolled = await locator.evaluate((el) => {
      const r = el.getBoundingClientRect();
      if (r.top >= 70 && r.bottom <= globalThis.innerHeight - 90) return false;
      if (globalThis.getComputedStyle(el).position === "fixed" || el.closest("nav, header, footer")) return false;
      let box = el.parentElement; // solo se c'è qualcosa da scorrere: un pulsante in fondo a un pannello resta lì
      while (box && !(box.scrollHeight > box.clientHeight + 4 && /auto|scroll/.test(globalThis.getComputedStyle(box).overflowY))) box = box.parentElement;
      if (!box && globalThis.document.documentElement.scrollHeight <= globalThis.innerHeight + 4) return false;
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      return true;
    });
    if (scrolled) await page.waitForTimeout(650);
    return locator.evaluate((el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  };
  const focus = async ({ x, y }) => {
    const [width, height] = await page.evaluate(() => [globalThis.innerWidth, globalThis.innerHeight]);
    clock.taps.push({ t: Date.now(), x: x / width, y: y / height, step: clock.step }); // per l'inquadratura (compose.js)
  };
  const middle = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
  // La luce arriva SPOT ms prima del tocco; `spot: false` per i tocchi a raffica.
  const SPOT = 950;
  const tap = async (locator, { at, spot = true } = {}) => {
    if (clock.quick) { await focus(middle(await area(locator))); await locator.click(); return; }
    await until(at, spot ? SPOT : 0);
    const r = await area(locator);
    const p = middle(r);
    await focus(p);
    if (spot) {
      await page.evaluate(([box, ms]) => globalThis.__spot(box, ms), [r, SPOT + 350]);
      await page.waitForTimeout(SPOT - 330);
    }
    await page.evaluate(([x, y]) => globalThis.__finger(x, y, true), [p.x, p.y]);
    await page.waitForTimeout(430); // il clic cade mentre il dito preme
    await locator.click();
  };
  return {
    page, tap,
    /** Mostra un punto senza toccarlo, per tutto il tempo indicato (parte di frase). */
    point: async (locator, { at, until: end = 1 } = {}) => {
      if (clock.quick) { await focus(middle(await area(locator))); return; } // deve esserci comunque: se manca, la scena non è più vera
      await until(at);
      const r = await area(locator);
      await focus(middle(r));
      const ms = Math.max(1100, clock.start + end * clock.duration - Date.now());
      await page.evaluate(([box, time]) => globalThis.__spot(box, time), [r, ms]);
      await page.waitForTimeout(ms);
    },
    type: async (locator, text, { at, delay = 75 } = {}) => { await tap(locator, { at }); await locator.fill(""); await locator.pressSequentially(text, { delay }); },
    /** Trascina da un punto a un altro ({ x, y } in pagina), tenendo premuto `hold` ms prima di muovere. */
    drag: async (from, to, { at, hold = 250, ms = 1100 } = {}) => {
      await until(at);
      await focus(from);
      await page.mouse.move(from.x, from.y);
      await page.evaluate(([x, y]) => globalThis.__drag(x, y), [from.x, from.y]);
      await page.waitForTimeout(250);
      await page.mouse.down();
      await page.waitForTimeout(hold);
      const steps = Math.round(ms / 25);
      const start = Math.min(0.5, 14 / Math.hypot(to.x - from.x, to.y - from.y)); // il primo passo si sente subito: tenendo premuto ancora si aprirebbe la tendina
      for (let i = 1; i <= steps; i++) {
        const k = i / steps; const e = start + (1 - start) * k * k * (3 - 2 * k);
        const [x, y] = [from.x + (to.x - from.x) * e, from.y + (to.y - from.y) * e];
        await page.mouse.move(x, y);
        await page.evaluate(([a, b]) => globalThis.__drag(a, b), [x, y]);
        await page.waitForTimeout(16);
      }
      await page.waitForTimeout(250);
      await page.mouse.up();
      await focus(to);
      await page.evaluate(([x, y]) => globalThis.__drag(x, y, "end"), [to.x, to.y]);
    },
    /** Tiene premuto un punto senza muoversi (la tendina di un tavolo). */
    hold: async (locator, { at, ms = 1700 } = {}) => {
      await until(at);
      const p = middle(await area(locator));
      await focus(p);
      await page.mouse.move(p.x, p.y);
      await page.evaluate(([x, y]) => globalThis.__drag(x, y), [p.x, p.y]);
      await page.waitForTimeout(250);
      await page.mouse.down();
      await page.waitForTimeout(ms);
      await page.mouse.up();
      await page.evaluate(([x, y]) => globalThis.__drag(x, y, "end"), [p.x, p.y]);
    },
    box: area,
    centre: async (locator) => middle(await area(locator)),
  };
}

/**
 * durations: secondi di voce per frase. Scrive i fotogrammi in `outDir` e il loro tempo in timeline.json.
 * `live`: le battute da girare davvero; le altre si eseguono in fretta, solo per arrivare
 * allo stesso punto (patch.js). `onStep(i)`: dopo ogni battuta eseguita in fretta.
 */
export async function record(page, device, steps, durations, outDir, { live = null, onStep = null, onStart = null } = {}) {
  fs.mkdirSync(outDir, { recursive: true });
  const frames = [];
  const writes = [];
  await page.screencast.start({
    quality: 92, size: DEVICES[device].size,
    onFrame: ({ data, timestamp }) => {
      const file = `f${String(frames.length).padStart(5, "0")}.jpg`;
      frames.push({ file, t: timestamp });
      writes.push(fs.promises.writeFile(path.join(outDir, file), data));
    },
  });
  await page.waitForTimeout(500);
  const begin = Date.now();
  const clock = { taps: [] };
  const ui = createUi(page, clock);
  const lines = [];
  await page.waitForTimeout(500);
  await onStart?.();
  for (const [i, step] of steps.entries()) {
    clock.quick = Boolean(live) && !live.includes(i);
    clock.step = i;
    clock.start = Date.now();
    clock.duration = durations[i] * 1000;
    lines.push({ say: step.say, start: (clock.start - begin) / 1000, duration: durations[i], gesture: gesture(step) });
    await step.act?.(ui);
    if (clock.quick) { await page.waitForTimeout(500); await onStep?.(i); continue; }
    await page.waitForTimeout(Math.max(0, clock.start + clock.duration - Date.now()) + (step.last ? BREATH : step.say.endsWith("?") ? ANSWER : GAP));
  }
  await page.waitForTimeout(900);
  const end = Date.now();
  await page.screencast.stop();
  await Promise.all(writes);
  fs.writeFileSync(path.join(outDir, "timeline.json"), JSON.stringify({ begin, end, frames, lines, taps: clock.taps.map((p) => ({ ...p, t: (p.t - begin) / 1000 })) }));
}
