// Sezione "In evidenza" (Landing.astro, #novita): serate, offerte e avvisi
// pubblicati dallo staff (app del menù > Impostazioni > Novità sul sito, o
// l'assistente). La pagina è statica: le novità si leggono all'apertura dal
// Worker dell'assistente (GET /api/pubblico/menu/novita, solo campi
// pubblici, niente richieste a Google) e si filtrano di nuovo qui con le
// stesse regole dell'app (src/core/siteNews.js), perché la risposta può
// arrivare dalla cache di qualche minuto prima (a cavallo della mezzanotte).
// Se non ce n'è nessuna, o la rete non risponde, la sezione resta nascosta.
// I testi li scrive lo staff in italiano: nelle altre lingue una riga lo dice.
import { newsOnSite } from "../../../src/core/siteNews.js";

const section = document.querySelector("[data-news]");
if (section) loadNews(section).catch(() => { /* la sezione resta nascosta */ });

const romeToday = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" }).format(new Date());

async function loadNews(section) {
  const res = await fetch(section.dataset.src, { headers: { accept: "application/json" } });
  if (!res.ok) return;
  const body = await res.json();
  const today = romeToday();
  const visible = newsOnSite(body?.data?.novita || [], today);
  if (visible.length === 0) return;
  render(section, visible, today);
}

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) node.setAttribute(k, v);
  for (const c of children) if (c != null && c !== "") node.append(c);
  return node;
}

function render(section, items, today) {
  const labels = JSON.parse(section.dataset.labels);
  const lang = document.documentElement.lang || "it";
  const dateFmt = new Intl.DateTimeFormat(lang, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const list = section.querySelector("[data-news-list]");
  list.replaceChildren(...items.map((n) => {
    const when = n.kind === "event" && n.eventDate ? dateFmt.format(new Date(`${n.eventDate}T12:00:00Z`)) : null;
    const bookable = n.kind !== "news";
    const card = el("article", { class: `news-card news-${n.kind}`, "aria-labelledby": `news-${n.id}` },
      el("p", { class: "news-kind" }, labels.kinds[n.kind] || labels.kinds.news),
      el("h3", { id: `news-${n.id}`, lang: "it" }, n.title),
      when ? el("p", { class: "news-when" }, when) : null,
      n.text ? el("p", { class: "news-text", lang: "it" }, n.text) : null,
      n.price ? el("p", { class: "news-price", lang: "it" }, n.price) : null,
    );
    if (bookable) {
      const withDate = n.kind === "event" && n.eventDate && n.eventDate >= today;
      const btn = el("a", { class: "btn btn-dark btn-sm news-book", href: "#prenota" }, withDate ? labels.bookDate : labels.book);
      btn.addEventListener("click", () => prefillBooking(n, withDate));
      card.append(btn);
    }
    return card;
  }));
  section.hidden = false;
}

// "Prenota per questa data": il modulo di prenotazione con la data della
// serata e, nelle note, per cosa si prenota (arriva allo staff su WhatsApp).
function prefillBooking(n, withDate) {
  const form = document.getElementById("booking-form");
  if (!form) return;
  if (withDate) {
    form.date.value = n.eventDate;
    form.date.dispatchEvent(new Event("change"));
  }
  const tag = `Per: ${n.title}`;
  if (!form.notes.value.includes(tag)) form.notes.value = form.notes.value.trim() ? `${tag}\n${form.notes.value.trim()}` : tag;
}
