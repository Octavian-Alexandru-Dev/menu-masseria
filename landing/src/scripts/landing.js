// Comportamenti della landing (tutto il resto è HTML statico):
//  - blocchi che entrano mentre si scorre (.reveal → .in);
//  - numeri della Fattoria che contano fino al valore;
//  - barra "Prenota" su telefono nascosta quando il modulo è sullo schermo;
//  - bordo della barra in alto dopo lo scorrimento;
//  - modulo di prenotazione → WhatsApp con il messaggio già scritto.
// Il messaggio a WhatsApp resta in italiano in ogni lingua: lo legge lo staff.

const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---- comparsa allo scorrimento
const revealed = document.querySelectorAll(".reveal");
if (reduce || !("IntersectionObserver" in window)) {
  revealed.forEach((el) => el.classList.add("in"));
} else {
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
  }, { rootMargin: "0px 0px -10% 0px", threshold: 0.12 });
  revealed.forEach((el) => io.observe(el));
}
document.querySelectorAll(".facts .fact").forEach((el, i) => el.style.setProperty("--n", i));

// ---- numeri che contano (solo la parte numerica, il resto resta com'è)
function countUp(el) {
  const text = el.dataset.count;
  const m = text.match(/^(\d{1,3}(?:[.,\s]\d{3})*|\d+)(.*)$/);
  if (!m || reduce) return;
  const sep = (m[1].match(/[.,\s]/) || [""])[0];
  const target = Number(m[1].replace(/[.,\s]/g, ""));
  const isYear = target > 1800 && target < 2100 && !sep;
  const from = isYear ? 1900 : 0;
  const fmt = (n) => (sep ? String(n).replace(/\B(?=(\d{3})+(?!\d))/g, sep) : String(n));
  const t0 = performance.now(), dur = 1400;
  const step = (now) => {
    const p = Math.min(1, (now - t0) / dur);
    const eased = 1 - Math.pow(1 - p, 3);
    el.textContent = fmt(Math.round(from + (target - from) * eased)) + m[2];
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
if (!reduce && "IntersectionObserver" in window) {
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { countUp(e.target); io.unobserve(e.target); }
  }, { threshold: 0.6 });
  document.querySelectorAll("[data-count]").forEach((el) => io.observe(el));
}

// ---- barra in alto e barra "Prenota"
const nav = document.querySelector(".nav");
const sentinel = document.querySelector(".hero");
const bar = document.querySelector("[data-book-bar]");
const form = document.getElementById("booking-form");
if ("IntersectionObserver" in window) {
  if (nav && sentinel) new IntersectionObserver(([e]) => nav.classList.toggle("scrolled", e.intersectionRatio < 0.95), { threshold: [0.95] }).observe(sentinel);
  if (bar && form) new IntersectionObserver(([e]) => bar.classList.toggle("hidden", e.isIntersecting), { threshold: 0.05 }).observe(form);
}
const langMenu = document.querySelector(".lang");
document.addEventListener("click", (e) => { if (langMenu && !langMenu.contains(e.target)) langMenu.open = false; });

// ---- prenotazione via WhatsApp
if (form) {
  const errors = JSON.parse(form.dataset.errors);
  const max = Number(form.dataset.max);
  const today = new Date();
  form.date.min = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);

  const setError = (input, message) => {
    const out = document.getElementById(`${input.id}-error`);
    if (out) out.textContent = message || "";
    input.classList.toggle("invalid", Boolean(message));
    if (message) input.setAttribute("aria-invalid", "true"); else input.removeAttribute("aria-invalid");
  };

  const validate = () => {
    const checks = [
      [form.name, form.name.value.trim() !== "", errors.name],
      [form.phone, /^\+?\d{8,15}$/.test(form.phone.value.trim().replace(/[\s().-]/g, "")), errors.phone],
      [form.date, form.date.value !== "", errors.date],
      [form.time, form.time.value !== "", errors.time],
      [form.people, /^\d+$/.test(form.people.value.trim()) && Number(form.people.value) >= 1 && Number(form.people.value) <= max, errors.people.replace("{max}", max)],
    ];
    let first = null;
    for (const [input, ok, msg] of checks) {
      setError(input, ok ? "" : msg);
      if (!ok && !first) first = input;
    }
    if (first) first.focus();
    return !first;
  };

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!validate()) return;
    const date = form.date.value.split("-").reverse().join("/");
    const lines = [
      "Richiesta di prenotazione, Masseria della Piana",
      `Nome: ${form.name.value.trim()}`,
      `Telefono: ${form.phone.value.trim()}`,
      `Data: ${date}`,
      `Ora: ${form.time.value}`,
      `Persone: ${form.people.value.trim()}`,
    ];
    const notes = form.notes.value.trim();
    if (notes) lines.push(`Note: ${notes}`);
    window.location.href = `https://wa.me/393481000710?text=${encodeURIComponent(lines.join("\n"))}`;
  });
}
