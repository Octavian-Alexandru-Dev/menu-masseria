// Comportamenti della landing (tutto il resto è HTML statico):
//  - blocchi che entrano mentre si scorre (.reveal → .in);
//  - numeri della Fattoria che contano fino al valore;
//  - barra "Prenota" su telefono nascosta quando il modulo è sullo schermo;
//  - bordo della barra in alto dopo lo scorrimento;
//  - mappa di Google caricata solo su richiesta;
//  - modulo di prenotazione → WhatsApp con il messaggio già scritto.
// Il messaggio a WhatsApp resta in italiano in ogni lingua (lo legge lo
// staff), con la lingua del cliente indicata per rispondergli nella sua.

const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const hasIO = "IntersectionObserver" in window;

/** Chiama `fn` una volta sola, quando l'elemento entra nello schermo. */
function onceVisible(elements, fn, options) {
  if (!hasIO) { elements.forEach(fn); return; }
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { fn(e.target); io.unobserve(e.target); }
  }, options);
  elements.forEach((el) => io.observe(el));
}

// ---- comparsa allo scorrimento
const revealed = document.querySelectorAll(".reveal");
if (reduce) revealed.forEach((el) => el.classList.add("in"));
else onceVisible(revealed, (el) => el.classList.add("in"), { rootMargin: "0px 0px -10% 0px", threshold: 0.12 });

// ---- numeri che contano (solo la parte numerica, il resto resta com'è)
function countUp(el) {
  const m = el.dataset.count.match(/^(\d{1,3}(?:[.,\s]\d{3})*|\d+)(.*)$/);
  if (!m) return;
  const sep = (m[1].match(/[.,\s]/) || [""])[0];
  const target = Number(m[1].replace(/[.,\s]/g, ""));
  const from = target > 1800 && target < 2100 && !sep ? 1900 : 0; // un anno parte dal 1900
  const fmt = (n) => (sep ? String(n).replace(/\B(?=(\d{3})+(?!\d))/g, sep) : String(n));
  const t0 = performance.now(), dur = 1400;
  const step = (now) => {
    const p = Math.min(1, (now - t0) / dur);
    el.textContent = fmt(Math.round(from + (target - from) * (1 - Math.pow(1 - p, 3)))) + m[2];
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
if (!reduce && hasIO) onceVisible(document.querySelectorAll("[data-count]"), countUp, { threshold: 0.6 });

// ---- barra in alto e barra "Prenota"
const nav = document.querySelector(".nav");
const hero = document.querySelector(".hero");
const bar = document.querySelector("[data-book-bar]");
const form = document.getElementById("booking-form");
if (hasIO) {
  if (nav && hero) new IntersectionObserver(([e]) => nav.classList.toggle("scrolled", e.intersectionRatio < 0.95), { threshold: [0.95] }).observe(hero);
  if (bar && form) new IntersectionObserver(([e]) => bar.classList.toggle("hidden", e.isIntersecting), { threshold: 0.05 }).observe(form);
}
const langMenu = document.querySelector(".lang");
document.addEventListener("click", (e) => { if (langMenu && !langMenu.contains(e.target)) langMenu.open = false; });

// ---- anno nel piè di pagina (la pagina è compilata una volta sola)
const year = document.getElementById("year");
if (year) year.textContent = String(new Date().getFullYear());

// ---- mappa su richiesta
const map = document.querySelector("[data-map]");
map?.querySelector("[data-map-load]")?.addEventListener("click", () => {
  const frame = document.createElement("iframe");
  frame.src = map.dataset.src;
  frame.title = map.dataset.title;
  frame.referrerPolicy = "no-referrer-when-downgrade";
  frame.allowFullscreen = true;
  map.replaceChildren(frame);
  map.classList.add("loaded");
});

// ---- prenotazione via WhatsApp
if (form) setupBooking(form);

function setupBooking(form) {
  const errors = JSON.parse(form.dataset.errors);
  const max = Number(form.dataset.max);
  const MIN_NOTICE = 30; // minuti: per oggi si prenota almeno mezz'ora prima

  const pad = (n) => String(n).padStart(2, "0");
  const localDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const minutes = (hhmm) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };
  const timeOptions = [...form.time.options].filter((o) => o.value);

  form.date.min = localDate(new Date());

  /** Per oggi, un orario è passato se non c'è più mezz'ora di preavviso. */
  const isPast = (value) => {
    const now = new Date();
    if (form.date.value !== localDate(now)) return false;
    return minutes(value) < now.getHours() * 60 + now.getMinutes() + MIN_NOTICE;
  };
  const refreshTimes = () => {
    for (const o of timeOptions) o.disabled = isPast(o.value);
    if (form.time.value && isPast(form.time.value)) form.time.value = "";
  };
  form.date.addEventListener("change", refreshTimes);
  form.time.addEventListener("focus", refreshTimes);

  // scelta rapida del numero di persone
  const chips = [...form.querySelectorAll("[data-people]")];
  const syncChips = () => chips.forEach((c) => c.setAttribute("aria-pressed", String(c.dataset.people === form.people.value.trim())));
  chips.forEach((c) => c.addEventListener("click", () => { form.people.value = c.dataset.people; syncChips(); setError(form.people, ""); }));
  form.people.addEventListener("input", syncChips);

  function setError(input, message) {
    const out = document.getElementById(`${input.id}-error`);
    if (out) out.textContent = message || "";
    input.classList.toggle("invalid", Boolean(message));
    if (message) input.setAttribute("aria-invalid", "true"); else input.removeAttribute("aria-invalid");
  }

  const validate = () => {
    const people = form.people.value.trim();
    const time = form.time.value;
    const checks = [
      [form.name, form.name.value.trim() !== "" ? "" : errors.name],
      [form.phone, /^\+?\d{8,15}$/.test(form.phone.value.trim().replace(/[\s().-]/g, "")) ? "" : errors.phone],
      [form.date, form.date.value !== "" ? "" : errors.date],
      [form.time, !time ? errors.time : isPast(time) ? errors.timePast : ""],
      [form.people, /^\d+$/.test(people) && Number(people) >= 1 && Number(people) <= max ? "" : errors.people.replace("{max}", max)],
    ];
    let first = null;
    for (const [input, message] of checks) {
      setError(input, message);
      if (message && !first) first = input;
    }
    first?.focus();
    return !first;
  };

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!validate()) return;
    const lines = [
      "Richiesta di prenotazione, Masseria della Piana",
      `Nome: ${form.name.value.trim()}`,
      `Telefono: ${form.phone.value.trim()}`,
      `Data: ${form.date.value.split("-").reverse().join("/")}`,
      `Ora: ${form.time.value}`,
      `Persone: ${form.people.value.trim()}`,
    ];
    const notes = form.notes.value.trim();
    if (notes) lines.push(`Note: ${notes}`);
    if (form.dataset.staffLang) lines.push(`Lingua del cliente: ${form.dataset.staffLang}`);
    window.location.href = `https://wa.me/${form.dataset.wa}?text=${encodeURIComponent(lines.join("\n"))}`;
  });
}
