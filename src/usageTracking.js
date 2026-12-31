// Ascolta i tocchi del personale e li somma (core/usage.js). Solo se un
// amministratore l'ha acceso, solo dopo l'accesso: mai i clienti del menù.
// Sommati qui e mandati ogni tanto: nel database non arriva mai un tocco solo
// con la sua ora.
import { labels, heads } from "virtual:usage-labels";
import { cellOf, controlName, createTally } from "./core/usage.js";
import { saveUsage } from "./usageData";

const SEND_EVERY = 5 * 60_000;
const LOOK_AFTER = 1200; // la schermata si è fermata
const CONTROLS = "button, a[href], input, select, textarea, summary, [role=button], [role=tab], [role=switch], [role=checkbox], [data-usage]";
const words = { labels: new Set(labels), heads };

const textOf = (el) => el.dataset.usage || el.getAttribute("aria-label") || el.labels?.[0]?.textContent || el.textContent;
const nameOf = (el) => controlName(textOf(el), words);
const visible = (el) => {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth;
};

/** getScreen: la sezione aperta. → funzione che smette. */
export function startUsageTracking({ device, getScreen }) {
  const tally = createTally();
  let screen = null;
  let seen = new Set(); // ogni pulsante si conta una volta per visita alla schermata
  let looking = null;

  const look = () => {
    looking = null;
    if (document.hidden) return;
    if (getScreen() !== screen) { screen = getScreen(); seen = new Set(); }
    for (const el of document.querySelectorAll(CONTROLS)) {
      if (!visible(el)) continue;
      const name = nameOf(el);
      if (seen.has(name)) continue;
      seen.add(name);
      tally.seen(screen, name);
    }
  };
  const lookSoon = () => { clearTimeout(looking); looking = setTimeout(look, LOOK_AFTER); };

  const onTouch = (e) => {
    if (!e.isTrusted || e.detail === 0) return; // da tastiera o dal codice: non è un punto dello schermo
    const control = e.target.closest?.(CONTROLS);
    const reacts = control || getComputedStyle(e.target).cursor === "pointer";
    const cell = cellOf({ x: e.clientX, y: e.clientY, width: window.innerWidth, height: window.innerHeight });
    tally.touch(getScreen(), control ? nameOf(control) : reacts ? controlName("", words) : null, cell);
    lookSoon();
  };
  const send = () => {
    const screens = tally.take();
    if (screens) saveUsage(device, screens).catch((err) => console.error("[uso] Tocchi non salvati:", err));
  };
  const onHide = () => { if (document.hidden) send(); };

  document.addEventListener("click", onTouch, true);
  document.addEventListener("visibilitychange", onHide);
  const timer = setInterval(send, SEND_EVERY);
  lookSoon();
  return () => {
    document.removeEventListener("click", onTouch, true);
    document.removeEventListener("visibilitychange", onHide);
    clearInterval(timer); clearTimeout(looking);
    send();
  };
}
