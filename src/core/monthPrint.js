// Il calendario del mese su carta: per ogni giorno le persone prenotate a
// pranzo e a cena. Puro. Come roomPrint.js: buildMonthPayload raccoglie i
// numeri, drawMonth li disegna.
import { createBitmap, textHeight } from "./bitmap.js";
import { WEEKDAYS } from "./printTimes.js";
import { peopleOf } from "./seating.js";
import { dayKeyOf, serviceOfTime } from "./service.js";

/** Primo e ultimo giorno del mese, "AAAA-MM-GG". */
export const monthRange = (now) => ({ from: dayKeyOf(new Date(now.getFullYear(), now.getMonth(), 1)), to: dayKeyOf(new Date(now.getFullYear(), now.getMonth() + 1, 0)) });

/** days: { [giorno del mese]: { lunch, dinner, any } }, solo quelli con qualcuno. */
export function buildMonthPayload({ reservations, now, printedLabel = "" }) {
  const { from, to } = monthRange(now);
  const days = {};
  for (const r of reservations) {
    if (r.date < from || r.date > to) continue;
    const n = Number(r.date.slice(8));
    days[n] = days[n] || { lunch: 0, dinner: 0, any: 0 };
    days[n][serviceOfTime(r.time) || "any"] += peopleOf(r.covers);
  }
  const people = Object.values(days).reduce((s, d) => s + d.lunch + d.dinner + d.any, 0);
  return {
    title: now.toLocaleDateString("it-IT", { month: "long", year: "numeric" }).toUpperCase(),
    today: now.getDate(), length: Number(to.slice(8)),
    firstColumn: (new Date(now.getFullYear(), now.getMonth(), 1).getDay() + 6) % 7, // lunedì = 0
    days, people, printedLabel,
  };
}

const HEAD = 30;
const CELL = 92;

/** Sette colonne larghe quanto la carta; oggi ha il numero bianco su nero. */
export function drawMonth({ today, length, firstColumn, days }, paper) {
  const weeks = Math.ceil((firstColumn + length) / 7);
  const map = createBitmap(paper, HEAD + weeks * CELL + 2);
  const x = (column) => Math.round((column * (paper - 2)) / 7);
  WEEKDAYS.forEach((w, i) => map.text((x(i) + x(i + 1)) / 2, HEAD / 2, w.label, 2));
  for (let n = 1; n <= length; n += 1) {
    const at = firstColumn + n - 1;
    const [column, week] = [at % 7, Math.floor(at / 7)];
    const cell = { x: x(column), y: HEAD + week * CELL, w: x(column + 1) - x(column) + 2, h: CELL + 2 };
    map.frame(cell, 2);
    if (n === today) map.fill({ x: cell.x, y: cell.y, w: cell.w, h: 26 });
    map.text(cell.x + cell.w / 2, cell.y + 14, n, 2, n !== today);
    const d = days[n];
    const lines = d ? [["P", d.lunch], ["C", d.dinner], ["+", d.any]].filter(([, people]) => people > 0) : [];
    lines.forEach(([mark, people], i) => map.text(cell.x + cell.w / 2, cell.y + 32 + textHeight(2) / 2 + i * 20, `${mark} ${people}`, 2));
  }
  return map;
}
