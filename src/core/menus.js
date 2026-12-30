// Più menù dello stesso locale: quello di sempre (menu/data, il «principale», con
// anche tutte le impostazioni) e gli altri (menus/{id}: domenica, operai…), ognuno
// con i suoi piatti e i suoi prezzi. I piatti copiati tengono il loro id, così
// costi interni e statistiche continuano a valere. Puro.
//
// menus/{id}: { name, categories, translations?, fixedPrice, included, coversIncluded, createdAt }
//   id          è anche il suo indirizzo (/m/{id}): non cambia mai, i QR stampati restano validi
//   fixedPrice  "25,00" a persona, o "" se si paga a piatti; con il prezzo fisso un
//               piatto a "0,00" è compreso, uno con un prezzo si paga a parte
//   included    cosa comprende ("antipasto, primo, secondo, acqua e vino")
//   coversIncluded  il prezzo fisso comprende anche il coperto
// menu/data.menuPlan: quale vedono i clienti
//   { now: { id, until } | null   scelto a mano: until "AAAA-MM-GG" = fino a quella sera, "" = finché non si cambia
//     days: { [id]: { days: [0..6], services: ["lunch", "dinner"] } } }   da solo, ogni settimana
import { fold } from "./text.js";
import { serviceNow, SERVICES } from "./service.js";
import { isCourseKind, kindOf } from "./dishKinds.js";
import { parsePriceToCents, formatCentsAsPrice } from "./money.js";

export const MAIN_MENU = "main";
export const MAIN_MENU_NAME = "Menù principale";
export const MAX_MENUS = 20;
const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const INCLUDED = "0,00";

export const isMenuId = (id) => ID.test(id || "") && id.length <= 60 && id !== MAIN_MENU;

/** "Menù della Domenica" → "menu-della-domenica", diverso da quelli che ci sono già. */
export function menuIdFor(name, taken = []) {
  const base = fold(name).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "") || "menu";
  const used = new Set([...taken, MAIN_MENU]);
  let id = base;
  for (let n = 2; used.has(id); n += 1) id = `${base}-${n}`;
  return id;
}

const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

/** Le portate a "0,00", cioè comprese; bevande, menù per bambini e piatti «su richiesta» restano a pagamento. */
export const includeCourses = (menu) => ({
  ...menu,
  categories: menu.categories.map((c) => ({ ...c, items: c.items.map((i) => (isCourseKind(kindOf(i, c)) && parsePriceToCents(i.price) > 0 ? { ...i, price: INCLUDED } : i)) })),
});

/** Un menù nuovo: copia di un altro (`from`: con categories e translations), o vuoto (null). */
export function buildMenu({ name, from = null, fixedPrice = "", included = "", coversIncluded = false }) {
  const menu = {
    categories: clone(from?.categories) || [], ...(from?.translations ? { translations: clone(from.translations) } : {}),
    name: name.trim(), fixedPrice: fixedPrice || "", included: (included || "").trim(),
    coversIncluded: Boolean(fixedPrice && coversIncluded),
  };
  return fixedPrice ? includeCourses(menu) : menu;
}

/** "25", "25.5", "€ 25,50" → "25,00", "25,50"; "" resta ""; null se non è un prezzo. */
export function parseFixedPrice(text) {
  const written = String(text || "").replace("€", "").trim();
  if (!written) return "";
  if (!/^\d{1,4}([.,]\d{1,2})?$/.test(written)) return null;
  const cents = parsePriceToCents(written.replace(".", ","));
  return cents > 0 ? formatCentsAsPrice(cents) : null;
}

/** In un menù a prezzo fisso, un piatto senza un prezzo suo è compreso. */
export const isIncluded = (menu, item) => Boolean(menu?.variant?.fixedPrice) && item.price === INCLUDED;

/** Il piatto da mettere in conto una volta a persona, quando il menù è a prezzo fisso. Non va in cucina. */
function fixedCategory(menu) {
  if (!menu.fixedPrice) return [];
  return [{
    id: `fixed-${menu.id}`, name: "Prezzo fisso", subtitle: "Uno a persona", visible: true,
    items: [{ id: `fixed-${menu.id}`, name: menu.name, price: menu.fixedPrice, description: menu.included || "", visible: true, staffOnly: false, kitchenTicket: false, repeatable: false, kind: "menu", perPerson: true, ...(menu.coversIncluded ? { coversIncluded: true } : {}) }],
  }];
}

// I testi del locale tradotti sono del principale, quelli dei piatti di ogni menù.
function translationsOf(main, variant) {
  const langs = new Set([...Object.keys(main.translations || {}), ...Object.keys(variant.translations || {})]);
  return Object.fromEntries([...langs].map((lang) => [lang, { ...variant.translations?.[lang], ...main.translations?.[lang], categories: variant.translations?.[lang]?.categories || {} }]));
}

/**
 * Il menù com'è da mostrare: le impostazioni del principale con i piatti di
 * `variant` (null = il principale). `order`: per la comanda, con il prezzo
 * fisso tra i piatti da mettere in conto.
 */
export function asMenu(main, variant, { order = false } = {}) {
  if (!main || !variant) return main;
  return {
    ...main, translations: translationsOf(main, variant),
    categories: [...(order ? fixedCategory(variant) : []), ...(variant.categories || [])],
    variant: { id: variant.id, name: variant.name, fixedPrice: variant.fixedPrice || "", included: variant.included || "", coversIncluded: Boolean(variant.fixedPrice && variant.coversIncluded) },
  };
}

/** Gli altri menù con lo stesso piatto (stesso id): [{ id, name }], senza quello aperto. */
export const menusWithDish = (itemId, main, others, openId) => [{ ...main, id: MAIN_MENU, name: MAIN_MENU_NAME }, ...(others || [])]
  .filter((m) => m.id !== openId && m.categories?.some((c) => c.items.some((i) => i.id === itemId)))
  .map(({ id, name }) => ({ id, name }));

/** Quanti metterne al primo tocco: il prezzo fisso subito per tutti gli adulti, il resto uno. */
export function firstQuantity(item, order, draft = []) {
  const there = [...(order?.items || []), ...draft].some((l) => l.menuItemId === item.id);
  return item.perPerson && !there ? Math.max(1, order?.covers?.adults || 1) : 1;
}

/* ------------------------------ quale si vede ------------------------------ */

const planOf = (main) => ({ now: main?.menuPlan?.now || null, days: main?.menuPlan?.days || {} });
const weekday = (day) => new Date(`${day}T12:00:00`).getDay();

/** Il menù che vedono i clienti: { id, why: "hand" | "days" | "usual", until }. now: { day, service } (serviceNow). */
export function shownMenu(main, now) {
  const plan = planOf(main);
  if (plan.now && (!plan.now.until || plan.now.until >= now.day)) return { id: plan.now.id || MAIN_MENU, why: "hand", until: plan.now.until || "" };
  const found = Object.keys(plan.days).sort().find((id) => plan.days[id].days?.includes(weekday(now.day)) && plan.days[id].services?.includes(now.service));
  return found ? { id: found, why: "days", until: "" } : { id: MAIN_MENU, why: "usual", until: "" };
}

const DAYS = ["domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato"];
const inWeekOrder = (days) => [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
/** "ogni domenica a pranzo", "ogni sabato e domenica"; "" se non torna da solo. */
export function daysText(rule) {
  const days = inWeekOrder(rule?.days || []);
  const services = rule?.services || [];
  if (days.length === 0 || services.length === 0) return "";
  const names = days.map((d) => DAYS[d]);
  const list = days.length === 7 ? "giorno" : names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names.at(-1)}` : names[0];
  return `ogni ${list}${services.length === SERVICES.length ? "" : services[0] === "lunch" ? " a pranzo" : " a cena"}`;
}

/** Lo stato di un menù in una riga, per chi lo gestisce. */
export function menuStatus(main, id, now) {
  const shown = shownMenu(main, now);
  const rule = daysText(planOf(main).days[id]);
  if (shown.id === id) {
    if (shown.why === "hand") return { live: true, text: shown.until ? "I clienti vedono questo, fino a stasera" : "I clienti vedono questo, finché non lo cambi" };
    return { live: true, text: rule ? `I clienti vedono questo: ${rule}` : "I clienti vedono questo" };
  }
  if (id === MAIN_MENU) return { live: false, text: "Torna da solo quando finisce l'altro" };
  return { live: false, text: rule ? `Si vede da solo ${rule}` : "Si vede solo dal suo link" };
}

/** Due menù negli stessi giorni e turni: vale il primo, meglio dirlo. → id dell'altro, o null */
export function sameDays(main, id, rule) {
  const days = planOf(main).days;
  return Object.keys(days).find((other) => other !== id && days[other].days?.some((d) => rule.days.includes(d)) && days[other].services?.some((s) => rule.services.includes(s))) || null;
}

/* ------------------- modifiche al principale (menuEdits: menu → menu) ------------------- */

const withPlan = (menu, change) => ({ ...menu, menuPlan: { ...planOf(menu), ...change } });
/** id "main" con until "" = torna tutto normale. */
export const showMenu = (id, until = "") => (menu) => withPlan(menu, { now: { id, until } });
export const showUsual = () => (menu) => withPlan(menu, { now: null });
export const setMenuDays = (id, rule) => (menu) => {
  const { [id]: _, ...others } = planOf(menu).days;
  return withPlan(menu, { days: rule.days.length > 0 && rule.services.length > 0 ? { ...others, [id]: { days: inWeekOrder(rule.days), services: SERVICES.map((s) => s.key).filter((k) => rule.services.includes(k)) } } : others });
};
/** Un menù eliminato non deve restare in programma. */
export const forgetMenu = (id) => (menu) => {
  const plan = planOf(menu);
  const { [id]: _, ...days } = plan.days;
  return { ...menu, menuPlan: { now: plan.now?.id === id ? null : plan.now, days } };
};

/* ---------------------------------- link ---------------------------------- */

const PATH = /^\/m\/([a-z0-9-]+)\/?$/;
/** Il menù chiesto dall'indirizzo (/m/operai), o null. */
export const menuIdFromPath = (pathname) => { const id = PATH.exec(pathname || "")?.[1]; return isMenuId(id) ? id : null; };
/** Il principale non ha un link suo: la pagina del sito mostra sempre quello del momento. */
export const menuLink = (siteUrl, id) => (id === MAIN_MENU ? siteUrl : new URL(`/m/${id}`, siteUrl).href);

const openedAt = (order) => order?.openedAt?.toDate?.() || (order?.openedAt ? new Date(order.openedAt) : null);
/**
 * Il menù con cui si prende questa comanda: quello scelto per il tavolo,
 * altrimenti quello del turno in cui è stato aperto (un pranzo che finisce tardi
 * resta un pranzo).
 */
export function orderMenuId(order, main, now) {
  if (order?.menuId) return order.menuId;
  const opened = openedAt(order);
  return shownMenu(main, opened ? serviceNow(opened) : now).id;
}
