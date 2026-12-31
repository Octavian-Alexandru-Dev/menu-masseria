// Il passaggio da un'area all'altra, come in un'app sola: la barra resta ferma
// e accende subito l'area toccata, il contenuto esce da una parte e quello nuovo
// entra dall'altra. Verso destra o sinistra secondo l'ordine nella barra: Sala è
// a sinistra di HACCP, quindi tornando in Sala si torna «indietro».
//
// Sono pagine diverse dello stesso sito: chi parte lascia un appunto, chi arriva
// lo trova quando la sua schermata è pronta. Stile in look.js.
import { AREAS } from "./areas.js";

const NOTE = "mdp.area-move";
const FRESH_MS = 15000; // un appunto vecchio non muove niente
export const LEAVE_MS = 140;
const ENTER_MS = 320;

const RESET_MS = 4000; // non si è partiti davvero (altra scheda, rete assente): si rimette tutto com'era

const place = (id) => AREAS.findIndex((a) => a.id === id);
/** "next": l'area nuova è più a destra; "back": più a sinistra; null: la stessa, o una che non si conosce. */
export function direction(from, to) {
  if (from === to || place(from) < 0 || place(to) < 0) return null;
  return place(to) > place(from) ? "next" : "back";
}

const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const root = () => document.documentElement;
/** Scorre solo ciò che sta nella pagina: i pulsanti fissi restano al loro posto e svaniscono. */
const markSliding = () => document.querySelectorAll(".ui-top ~ *").forEach((el) => { if (getComputedStyle(el).position === "static") el.classList.add("ui-slide"); });

const NOTE_MS = 5000;
function tell(text) {
  document.querySelector(".ui-note")?.remove();
  const box = Object.assign(document.createElement("div"), { className: "ui-note", textContent: text });
  box.setAttribute("role", "status");
  (document.querySelector(".ui-top")?.parentElement || document.body).append(box);
  setTimeout(() => box.remove(), NOTE_MS);
}

const note = () => { try { return JSON.parse(sessionStorage.getItem(NOTE)); } catch { return null; } };
/** Si sta arrivando da un'altra area: l'attesa mostra già la barra. */
export const arriving = () => { const n = note(); return Boolean(n) && Date.now() - n.at < FRESH_MS; };

let undo = () => {};

/** Si parte: il contenuto esce, poi go(). Senza rete si resta, se l'altra area non si aprirebbe. */
export function leaveArea(from, to, go) {
  const area = AREAS[place(to)];
  if (navigator.onLine === false && from !== to && area && !area.offline) { tell(`Senza rete ${area.label} non si apre. Qui puoi continuare.`); return; }
  const way = direction(from, to);
  try { sessionStorage.setItem(NOTE, JSON.stringify({ from, at: Date.now() })); } catch { /* senza appunto si arriva senza movimento */ }
  if (!way || still()) { go(); return; }
  const light = (id) => document.querySelectorAll("area-bar").forEach((bar) => bar.setAttribute("current", id));
  undo = () => { delete root().dataset.areaLeave; light(from); undo = () => {}; };
  markSliding();
  root().dataset.areaLeave = way;
  light(to);
  setTimeout(go, LEAVE_MS);
  setTimeout(() => undo(), RESET_MS);
}

/** Si è arrivati e la schermata c'è: il contenuto entra. Una volta sola. */
export function enterArea(here) {
  const way = arriving() ? direction(note().from, here) : null;
  try { sessionStorage.removeItem(NOTE); } catch { /* niente appunto */ }
  if (!way || still()) return;
  markSliding();
  root().dataset.areaEnter = way;
  setTimeout(() => { delete root().dataset.areaEnter; }, ENTER_MS);
}

// Tornando con «indietro» il browser può ridare la pagina com'era: a metà uscita.
if (typeof window !== "undefined") {
  window.addEventListener("pageshow", (e) => { if (e.persisted) undo(); });
}
