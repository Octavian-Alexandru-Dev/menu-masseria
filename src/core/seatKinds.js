// Chi siede su una sedia: bambino, seggiolone, vegetariano… Puro. I tipi li
// sceglie il ristoratore (Impostazioni > Tipi di ospite) nel documento del menù:
//   menu.seatKinds [{ id, name, color, icon, stock }], in ordine (stock: quanti ce
//   ne sono nel locale, per i seggioloni; facoltativo); senza, quelli qui sotto.
//
// «Segno» (mark): i tipi di una persona, uniti da "+" ("child+vegetarian").
// I segni di un gruppo stanno con il gruppo, nella prenotazione o nella comanda
// (guestMarks: un segno per ogni persona che ne ha), e lo seguono da un tavolo
// all'altro. La piantina ricorda solo su quale sedia (floorDays, places[].mark).

export const SEAT_COLORS = {
  green: { label: "Verde", hex: "#2f6b2f" },
  blue: { label: "Blu", hex: "#1f5fa8" },
  purple: { label: "Viola", hex: "#6b3fa0" },
  pink: { label: "Rosa", hex: "#b0306e" },
  red: { label: "Rosso", hex: "#b3261e" },
  orange: { label: "Arancio", hex: "#a84a00" },
  teal: { label: "Turchese", hex: "#00696b" },
  grey: { label: "Grigio", hex: "#4d4d4d" },
};
/** Disegni tra cui scegliere (floor/seatIcons.js ha quello di ognuno). */
export const SEAT_ICONS = {
  child: "Bambino", highchair: "Seggiolone", baby: "Neonato", leaf: "Foglia", sprout: "Germoglio", gluten: "Senza glutine", milk: "Senza latte",
  alert: "Attenzione", wheelchair: "Carrozzina", cake: "Torta", star: "Stella", heart: "Cuore", dog: "Cane",
};
export const DEFAULT_SEAT_KINDS = [
  { id: "child", name: "Bambino", color: "blue", icon: "child" },
  { id: "highchair", name: "Seggiolone", color: "purple", icon: "highchair" },
  { id: "baby", name: "Neonato", color: "pink", icon: "baby" },
  { id: "vegetarian", name: "Vegetariano", color: "green", icon: "leaf" },
  { id: "vegan", name: "Vegano", color: "teal", icon: "sprout" },
  { id: "celiac", name: "Celiaco", color: "orange", icon: "gluten" },
  { id: "allergy", name: "Allergia", color: "red", icon: "alert" },
  { id: "wheelchair", name: "Carrozzina", color: "grey", icon: "wheelchair" },
];
export const MAX_SEAT_KINDS = 12;

/** I disegni di una cosa che si porta al tavolo: il locale ne ha un certo numero. */
export const STOCK_ICONS = ["highchair", "baby"];
const MAX_STOCK = 99;
const stockOf = (k) => { const n = Number(k?.stock); return STOCK_ICONS.includes(k?.icon) && Number.isInteger(n) && n > 0 ? { stock: Math.min(n, MAX_STOCK) } : null; };

const key = (map, value) => (Object.hasOwn(map, value) ? value : Object.keys(map)[0]);
const normalize = (list) => {
  const seen = new Set();
  return list.map((k) => ({ id: String(k?.id || "").replace(/\+/g, ""), name: String(k?.name || "").trim(), color: key(SEAT_COLORS, k?.color), icon: key(SEAT_ICONS, k?.icon), ...stockOf(k) }))
    .filter((k) => k.id && k.name && !seen.has(k.id) && seen.add(k.id)).slice(0, MAX_SEAT_KINDS);
};
export const seatKinds = (menu) => normalize(Array.isArray(menu?.seatKinds) ? menu.seatKinds : DEFAULT_SEAT_KINDS);

/** Dal modulo delle impostazioni ai dati da salvare. */
export function parseSeatKinds(rows) {
  const names = rows.map((r) => String(r.name || "").trim().toLowerCase());
  if (names.some((n) => !n)) return { error: "Ogni tipo deve avere un nome.", value: null };
  if (new Set(names).size < names.length) return { error: "Ci sono due tipi con lo stesso nome.", value: null };
  return { error: null, value: normalize(rows) };
}

/** I segni salvati con un gruppo. */
export const marksOf = (doc) => (Array.isArray(doc?.guestMarks) ? doc.guestMarks : []).filter((m) => typeof m === "string" && m);
/** I tipi di un segno, nell'ordine scelto; quelli tolti dalle impostazioni non si vedono più. */
export const kindsOf = (kinds, mark) => { const ids = String(mark || "").split("+"); return kinds.filter((k) => ids.includes(k.id)); };
/** Il segno con esattamente questi tipi, sempre nello stesso ordine. */
export const markWith = (kinds, ids) => kinds.filter((k) => ids.includes(k.id)).map((k) => k.id).join("+");

/** Quanti di ogni tipo: [{ kind, count }], solo quelli che ci sono. */
export const countKinds = (kinds, marks) => kinds.map((kind) => ({ kind, count: marks.filter((m) => kindsOf([kind], m).length > 0).length })).filter((x) => x.count > 0);
/**
 * I segni di un gruppo di `people` persone con `count` ospiti di un tipo. Uno in
 * più è una persona nuova; se hanno già tutti un segno, si aggiunge a chi non ce l'ha.
 */
export function withKindCount(kinds, marks, id, count, people) {
  const has = (m) => kindsOf(kinds, m).some((k) => k.id === id);
  const idsOf = (m) => kindsOf(kinds, m).map((k) => k.id);
  const next = [...marks];
  while (next.filter(has).length < count) {
    if (next.length < people) { next.push(id); continue; }
    const i = next.findIndex((m) => !has(m));
    if (i < 0) break;
    next[i] = markWith(kinds, [...idsOf(next[i]), id]);
  }
  while (next.filter(has).length > count) {
    // Prima chi ha solo questo segno: gli altri dicono anche altro.
    const alone = next.findLastIndex((m) => m === id);
    const i = alone >= 0 ? alone : next.findLastIndex(has);
    const rest = markWith(kinds, idsOf(next[i]).filter((x) => x !== id));
    if (rest) next[i] = rest; else next.splice(i, 1);
  }
  return next;
}

/** Quello che non basta: marks di tutto il turno → ["Seggiolone: ne servono 5, ne avete 4."] */
export const stockProblems = (kinds, marks) => countKinds(kinds, marks).filter(({ kind, count }) => kind.stock && count > kind.stock)
  .map(({ kind, count }) => `${kind.name}: ne servono ${count}, ne avete ${kind.stock}.`);

/** "Seggiolone, Vegetariano ×2" */
export const marksText = (kinds, marks) => countKinds(kinds, marks).map(({ kind, count }) => (count > 1 ? `${kind.name} ×${count}` : kind.name)).join(", ");

// I disegni che vogliono dire «è un bambino»: contano tra i bambini prenotati.
const CHILD_ICONS = ["child", "highchair", "baby"];
/**
 * Il riassunto da scrivere sul tavolo: quanti di ogni tipo, e i bambini detti
 * prenotando anche se nessuno ha ancora segnato su quale sedia stanno.
 * → [{ id, name, color, icon, count }], prima i bambini
 */
export function guestSummary(kinds, marks, children = 0) {
  const counted = countKinds(kinds, marks).map(({ kind, count }) => ({ ...kind, count }));
  const young = (k) => CHILD_ICONS.includes(k.icon);
  const missing = children - marks.filter((m) => kindsOf(kinds, m).some(young)).length;
  if (missing > 0) {
    const child = counted.find((k) => k.icon === "child");
    if (child) child.count += missing;
    else counted.unshift({ ...(kinds.find((k) => k.icon === "child") || { id: "child", name: "Bambino", color: "blue", icon: "child" }), count: missing });
  }
  return [...counted.filter(young), ...counted.filter((k) => !young(k))];
}
export const summaryText = (summary) => summary.map((k) => `${k.name} ×${k.count}`).join(", ");

/** Una lettera diversa per ogni tipo, per la carta: { id: "V" }. */
export function kindLetters(kinds) {
  const used = new Set();
  return Object.fromEntries(kinds.map((k) => {
    const letter = [...k.name.toUpperCase().normalize("NFD").replace(/[^A-Z0-9]/g, ""), ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].find((c) => !used.has(c));
    used.add(letter);
    return [k.id, letter];
  }));
}

/**
 * I segni di un gruppo sulle persone sedute (`marks` per posto, già ricordati
 * sulla piantina): prima chi è già al suo posto, poi gli altri dove capita. Un
 * segno che il gruppo non ha (era del pranzo) non si vede.
 * hints: il segno ricordato per ogni persona, o null → i segni, uno per persona
 */
export function assignMarks(hints, marks) {
  const left = [...marks];
  const out = hints.map((hint) => { const i = hint ? left.indexOf(hint) : -1; return i < 0 ? null : left.splice(i, 1)[0]; });
  for (let i = out.length - 1; i >= 0 && left.length > 0; i -= 1) if (!out[i]) out[i] = left.shift();
  return out;
}
