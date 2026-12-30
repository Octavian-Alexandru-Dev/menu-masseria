// Il montaggio delle immagini: apertura con logo e titolo, registrazione,
// chiusura. Due formati dalla stessa registrazione:
// (per telefono e per cassa)
//  - app: a schermo intero, per la guida dentro l'app (la voce e i sottotitoli
//    bastano, l'interfaccia dev'essere grande e ferma);
//  - social: dentro un telefono, o lo schermo della cassa, su sfondo chiaro, con titolo, frasi scritte e
//    un leggero zoom sul punto toccato, per sito e social.
// Ogni fotogramma è una foto di compose.html all'istante t, passata a ffmpeg.
import path from "node:path";
import { pathToFileURL } from "node:url";
import { DISSOLVE, frameAt } from "./patch.js";

export const FPS = 30;
export const INTRO = 1.9;
export const OUTRO = 1.5;
const FADE = 0.4;
export const FORMATS = {
  "phone-app": { width: 786, height: 1702, zoom: 1 },
  "till-app": { width: 1600, height: 1000, zoom: 1 },
  "phone-social": { width: 1080, height: 1920, zoom: 1.22 },
  "till-social": { width: 1920, height: 1080, zoom: 1.35 },
};

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (v) => { const x = clamp(v); return x * x * (3 - 2 * x); };

// Media mobile: due passate danno partenze e arrivi morbidi, senza scatti.
function smooth(values, radius) {
  const sums = [0];
  for (const v of values) sums.push(sums.at(-1) + v);
  return values.map((_, i) => {
    const a = Math.max(0, i - radius);
    const b = Math.min(values.length, i + radius + 1);
    return (sums[b] - sums[a]) / (b - a);
  });
}

// Per ogni fotogramma: quanto si ingrandisce e verso dove (0–1).
function camera(taps, count, zoom) {
  const z = []; const x = []; const y = [];
  let last = taps[0] || { x: 0.5, y: 0.5 };
  for (let i = 0; i < count; i++) {
    const t = i / FPS;
    const near = taps.findLast((p) => t >= p.t - 0.7 && t <= p.t + 1.6);
    if (near) last = near;
    z.push(near ? zoom : 1); x.push(last.x); y.push(last.y);
  }
  const twice = (v) => smooth(smooth(v, 11), 11);
  const [sz, sx, sy] = [twice(z), twice(x), twice(y)];
  return (i) => ({ z: sz[i], x: sx[i], y: sy[i] });
}

/** Genera i fotogrammi (JPEG) in ordine. captions: [{ from, to, text }] nel tempo della registrazione. */
export async function* composeFrames(browser, { format, dir, timeline, captions, title, subtitle, closing, logo }) {
  const { width, height, zoom } = FORMATS[format];
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(path.join(import.meta.dirname, "compose.html")).href);
  await page.evaluate(async (d) => {
    const doc = globalThis.document;
    doc.body.className = d.format.replace("-", " ");
    doc.querySelectorAll(".logo").forEach((el) => { el.src = d.logo; });
    doc.querySelector("#title").textContent = d.title;
    doc.querySelector("#intro h1").textContent = d.title;
    doc.querySelector("#intro p").textContent = d.subtitle;
    doc.querySelector("#outro p").textContent = d.closing;
    await Promise.all([...doc.querySelectorAll(".logo")].map((el) => el.decode()));
    await doc.fonts.ready;
    globalThis.__show = async (s) => {
      const shot = doc.querySelector("#shot");
      if (s.src && shot.dataset.src !== s.src) { shot.dataset.src = s.src; shot.src = s.src; await shot.decode(); }
      const next = doc.querySelector("#next"); // dissolvenza dove si cuciono due riprese (patch.js)
      if (s.next && next.dataset.src !== s.next) { next.dataset.src = s.next; next.src = s.next; await next.decode(); }
      next.style.opacity = s.next ? s.blend : 0;
      const box = doc.querySelector("#screen").getBoundingClientRect();
      const { z, x, y } = s.camera;
      const shift = (centre, size) => Math.min(0, Math.max(size * (1 - z), size / 2 - centre * size * z));
      shot.style.transform = `translate(${shift(x, box.width)}px, ${shift(y, box.height)}px) scale(${z})`;
      next.style.transform = shot.style.transform;
      doc.querySelector("#caption").textContent = s.caption;
      for (const [id, opacity, rise] of [["intro", s.intro, s.rise], ["outro", s.outro, 0]]) {
        const el = doc.querySelector(`#${id}`);
        el.style.opacity = opacity;
        el.style.visibility = opacity > 0 ? "visible" : "hidden";
        for (const child of el.children) child.style.transform = `translateY(${rise}px)`;
      }
    };
  }, { format, title, subtitle, closing, logo: pathToFileURL(logo).href });

  const { begin, end, frames, taps, seams = [] } = timeline;
  const length = (end - begin) / 1000;
  const body = Math.round(length * FPS);
  const look = camera(taps, body, zoom);
  const total = Math.round((INTRO + length + OUTRO) * FPS);
  let at = 0;
  let previous = null;
  let previousKey = "";
  for (let i = 0; i < total; i++) {
    const t = i / FPS;
    const rec = clamp(t - INTRO, 0, length);
    while (frames[at + 1] && frames[at + 1].t <= begin + rec * 1000) at++;
    const cam = look(clamp(Math.round(rec * FPS), 0, body - 1));
    const seam = seams.find((s) => rec >= s - DISSOLVE && rec < s);
    const state = {
      ...(seam !== undefined && { next: pathToFileURL(path.join(dir, frameAt(timeline, seam).file)).href, blend: Number(ease((rec - seam + DISSOLVE) / DISSOLVE).toFixed(3)) }),
      src: pathToFileURL(path.join(dir, frames[at].file)).href,
      camera: { z: Number(cam.z.toFixed(5)), x: Number(cam.x.toFixed(5)), y: Number(cam.y.toFixed(5)) },
      caption: captions.find((c) => rec >= c.from && rec < c.to)?.text || "",
      intro: Number((1 - ease((t - INTRO + FADE) / FADE)).toFixed(3)),
      rise: Number((18 * (1 - ease(t / 0.6))).toFixed(2)),
      outro: Number(ease((t - INTRO - length) / FADE).toFixed(3)),
    };
    if (state.camera.z === 1) state.camera = { z: 1, x: 0.5, y: 0.5 };
    const key = JSON.stringify(state);
    if (key !== previousKey) { // le parti ferme non si rifotografano
      await page.evaluate((s) => globalThis.__show(s), state);
      previous = await page.screenshot({ type: "jpeg", quality: 95 });
      previousKey = key;
    }
    yield previous;
  }
  await page.close();
}
