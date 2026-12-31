// Dove scrivere su un tavolo della piantina. Uniti, più tavoli sono uno solo (un
// numero, un nome), ma chi apparecchia vuole sapere quanti siedono a ognuno: la
// scritta principale sta a cavallo dei primi due, e su ogni tavolo il suo numero
// di persone. Puro: misure in px, disegna FloorMap.jsx.
import { touching } from "./floorPlan.js";

export const COUNT = { w: 24, h: 14 }; // px: il cartellino con le persone di un tavolo
const EDGE = 2;

/**
 * tables: i tavoli uniti · face: dove si scriverebbe di solito (unitsOf) · k: px per cm ·
 * counts: ci saranno anche le persone di ogni tavolo
 * → { x, y (il centro, in cm), w, h (lo spazio, in px) }
 */
export function mainSpot({ tables, face, solid }, k, counts) {
  const usual = { x: face.x + face.w / 2, y: face.y + face.h / 2, w: face.w * k, h: face.h * k };
  if (!counts || tables.length < 2 || !solid) return usual;
  const [a, ...rest] = [...tables].sort((p, q) => p.y - q.y || p.x - q.x);
  const b = rest.find((t) => touching(a, t));
  if (!b) return usual;
  const down = b.y >= a.y + a.h - 10; // uno sotto l'altro
  return down
    ? { x: a.x + a.w / 2, y: b.y, w: Math.min(a.w, b.w) * k, h: (Math.min(a.h, b.h) * k - COUNT.h - 2 * EDGE) * 2 }
    : { x: b.x, y: a.y + a.h / 2, w: (Math.min(a.w, b.w) * k - COUNT.w - 2 * EDGE) * 2, h: Math.min(a.h, b.h) * k };
}

/**
 * Il punto di ogni tavolo dove il suo cartellino non copre la scritta principale:
 * in mezzo se si può, se no verso un'estremità. main: { x, y in cm, w, h in px }, quanto occupa
 * → [{ number, x, y }] in cm; un tavolo senza spazio non c'è
 */
export function countSpots(tables, main, k) {
  return tables.flatMap((t) => {
    const [cx, cy] = [t.x + t.w / 2, t.y + t.h / 2];
    const [dx, dy] = [t.w / 2 - (COUNT.w / 2 + EDGE) / k, t.h / 2 - (COUNT.h / 2 + EDGE) / k];
    if (dx < 0 || dy < 0) return [];
    const clear = ([x, y]) => Math.abs(x - main.x) * k >= (main.w + COUNT.w) / 2 || Math.abs(y - main.y) * k >= (main.h + COUNT.h) / 2;
    const spot = [[cx, cy], [cx, cy - dy], [cx, cy + dy], [cx - dx, cy], [cx + dx, cy]].find(clear);
    return spot ? [{ number: t.number, x: spot[0], y: spot[1] }] : [];
  });
}

/** Le tacche dove un tavolo finisce e comincia l'altro: [{ x1, y1, x2, y2 }], due per giuntura. */
export function seams(tables, length = 16) {
  return tables.flatMap((a, i) => tables.slice(i + 1).filter((b) => touching(a, b)).flatMap((b) => {
    const [x0, x1] = [Math.max(a.x, b.x), Math.min(a.x + a.w, b.x + b.w)];
    const [y0, y1] = [Math.max(a.y, b.y), Math.min(a.y + a.h, b.y + b.h)];
    if (x1 - x0 > y1 - y0) { const y = (y0 + y1) / 2; return [{ x1: x0, y1: y, x2: x0 + length, y2: y }, { x1: x1 - length, y1: y, x2: x1, y2: y }]; }
    const x = (x0 + x1) / 2;
    return [{ x1: x, y1: y0, x2: x, y2: y0 + length }, { x1: x, y1: y1 - length, x2: x, y2: y1 }];
  }));
}
