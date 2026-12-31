// Pianta della sala: geometria e forma dei dati, in centimetri veri. Puro.
// Niente di specifico di un locale: muri, tavoli, arredi e file stanno in
// config/floorPlan (la sala standard, Impostazioni > Sala e tavoli); gli
// spostamenti di un giorno in floorDays/{AAAA-MM-GG}, solo per i tavoli mossi.
//
// Tavolo: { number, x, y, w, h, seats, max, sides, places }
//   sides  due lettere, i due lati lunghi (sopra/sotto, o sinistra/destra se
//          è in verticale): "c" sedie, "-" niente ("b", le vecchie panche, vale "c")
//   places  dove siedono le persone spostate a mano: [{ x, y, mark, empty }]
//          dall'angolo in alto a sinistra del tavolo, così lo seguono; [] = i
//          posti di solito. mark: chi è (core/seatKinds.js); empty: una sedia vuota
//   fixed   le sedie sono esattamente quelle di `places` (se ne è spostata,
//          aggiunta o tolta una vuota), non quelle di solito
//   vertical  solo per i quadrati, che dalle misure non si capisce: è girato?
//   use     quel giorno non è per i clienti: una voce di TABLE_USES (il tavolo della torta)
// Panca: { id, table, x, y, w, h, across } — agganciata a un tavolo (`table`, il suo
//   numero di sempre) le misure partono dal suo angolo e lo segue; across: era in
//   orizzontale quando si è agganciata, così gira con lui. table null: x e y sono
//   della sala. aside: da parte, non si disegna. Le regole sono in core/benches.js.
// chairs: quante sedie ha il locale in tutto (0 = non detto).
// Arredo: { id, kind, name, x, y, w, h } — i tipi sono in FURNITURE_KINDS.

import { assignMarks } from "./seatKinds.js";

export const FURNITURE_KINDS = {
  furniture: { label: "Mobile", w: 100, h: 60, solid: true },
  counter: { label: "Bancone", w: 300, h: 80, solid: true },
  tree: { label: "Albero", w: 140, h: 140, solid: true },
  plant: { label: "Pianta", w: 60, h: 60, solid: true },
  column: { label: "Colonna", w: 40, h: 40, solid: true },
  door: { label: "Porta", w: 100, h: 20, solid: false, outside: true },
  kitchen: { label: "Cucina (da qui escono i piatti)", w: 200, h: 100, solid: false, outside: true },
  area: { label: "Altra zona", w: 200, h: 100, solid: false, outside: true },
};
/** A cosa serve un tavolo che non è per i clienti. Un uso nuovo è una voce qui (disegno e colore: core/seatKinds.js). */
export const TABLE_USES = { cake: { label: "Tavolo torta", short: "Torta", icon: "cake", color: "pink" } };
export const SIDE_KINDS = { c: "sedie", "-": "niente" };
export const NEW_TABLE = { w: 200, h: 100, seats: 6, max: 8, sides: "cc" };
export const GRID_CM = 5;
const TOUCH_GAP = 8; // cm: più vicini di così, due tavoli sono accostati

const num = (v, fallback) => (Number.isFinite(Number(v)) && v !== null && v !== "" ? Number(v) : fallback);
const rectWalls = (w, h) => [[0, 0], [w, 0], [w, h], [0, h]];
const MAX_PLACES = 60;
const places = (list) => (Array.isArray(list) ? list : []).filter((p) => Number.isFinite(p?.x) && Number.isFinite(p?.y)).slice(0, MAX_PLACES)
  .map((p) => ({ x: Math.round(p.x), y: Math.round(p.y), ...(p.empty ? { empty: true } : p.mark ? { mark: String(p.mark) } : null) }));
const MAX_BENCHES = 100;
const bench = (b) => ({
  id: String(b.id), table: num(b.table, 0) > 0 ? num(b.table, 0) : null, x: Math.round(num(b.x, 0)), y: Math.round(num(b.y, 0)),
  w: Math.max(20, num(b.w, 180)), h: Math.max(20, num(b.h, 36)), across: Boolean(b.across), ...(b.aside ? { aside: true } : null),
});
const benchList = (list) => { const seen = new Set(); return (Array.isArray(list) ? list : []).filter((b) => b?.id && !seen.has(b.id) && seen.add(b.id)).slice(0, MAX_BENCHES).map(bench); };
// Firestore non accetta liste dentro liste: i muri si salvano come { x, y }.
const point = (p) => (Array.isArray(p) ? [num(p[0], 0), num(p[1], 0)] : [num(p?.x, 0), num(p?.y, 0)]);

/** Pianta pronta all'uso, o null se non è configurata (allora c'è solo l'elenco). */
export function normalizePlan(raw) {
  if (!raw || !Array.isArray(raw.tables)) return null;
  const width = num(raw.width, 0);
  const height = num(raw.height, 0);
  if (!(width > 0 && height > 0)) return null;
  const seen = new Set();
  const tables = raw.tables.map((t) => {
    const seats = Math.max(1, num(t.seats, NEW_TABLE.seats));
    const [w, h] = [Math.max(30, num(t.w, NEW_TABLE.w)), Math.max(30, num(t.h, NEW_TABLE.h))];
    return {
      number: num(t.number, 0), x: num(t.x, 0), y: num(t.y, 0), w, h, vertical: w === h && Boolean(t.vertical),
      seats, max: Math.max(seats, num(t.max, seats)), sides: /^[bc-]{2}$/.test(t.sides) ? t.sides.replace(/b/g, "c") : "cc", places: places(t.places), fixed: Boolean(t.fixed),
      ...(num(t.from, 0) > 0 && t.from !== t.number ? { from: t.from } : null), // solo per quel giorno: il suo numero di sempre
      ...(TABLE_USES[t.use] ? { use: t.use } : null),
      ...(t.named ? { named: true } : null), // il numero di quel giorno l'ha scelto una persona
    };
  }).filter((t) => Number.isInteger(t.number) && t.number > 0 && !seen.has(t.number) && seen.add(t.number));
  const walls = Array.isArray(raw.walls) && raw.walls.length >= 3 ? raw.walls.map(point) : rectWalls(width, height);
  const zones = (Array.isArray(raw.zones) ? raw.zones : []).filter((z) => z?.name)
    .map((z) => ({ name: String(z.name), to: num(z.to, width) })).sort((a, b) => a.to - b.to);
  const furniture = (Array.isArray(raw.furniture) ? raw.furniture : []).map((f, i) => {
    const kind = FURNITURE_KINDS[f.kind] ? f.kind : "furniture";
    return { id: String(f.id || `arredo-${i + 1}`), kind, name: String(f.name || ""), x: num(f.x, 0), y: num(f.y, 0), w: Math.max(10, num(f.w, FURNITURE_KINDS[kind].w)), h: Math.max(10, num(f.h, FURNITURE_KINDS[kind].h)) };
  });
  return { width, height, walls, zones, readFrom: raw.readFrom === "top" ? "top" : "bottom", tables, furniture, benches: benchList(raw.benches), chairs: Math.max(0, Math.round(num(raw.chairs, 0))) };
}

/** La pianta com'è salvata su Firestore e nel file da esportare. */
export function serializePlan(plan) {
  const p = normalizePlan(plan);
  return { ...p, walls: p.walls.map(([x, y]) => ({ x, y })) };
}

export const emptyPlan = () => normalizePlan({ width: 800, height: 800, tables: [], furniture: [], zones: [] });
export const isRectangular = (plan) => plan.walls.length === 4;
export const resizeRoom = (plan, width, height) => (isRectangular(plan) ? { ...plan, width, height, walls: rectWalls(width, height) } : plan);

/* ----------------------------- spostamenti del giorno ----------------------------- */

const DAY_FIELDS = ["x", "y", "w", "h", "sides", "vertical"];
const samePlaces = (a, b) => JSON.stringify(places(a)) === JSON.stringify(places(b));
/**
 * Quello che si salva di un tavolo mosso (i posti restano quelli della sala standard).
 * from: quale tavolo della sala standard porta quel giorno questo numero (di
 * solito lui stesso; null: nessuno, il suo ha cambiato numero). named: quel
 * numero l'ha scelto una persona («Cambia numero»): l'app non lo cambia.
 */
export const dayEntry = (table) => ({ ...Object.fromEntries(DAY_FIELDS.filter((k) => table[k] !== undefined).map((k) => [k, table[k]])), places: places(table.places), fixed: Boolean(table.fixed), removed: Boolean(table.removed), named: Boolean(table.named), use: table.use || null, from: table.from === undefined ? table.number : table.from });
/** Due voci del giorno dicono la stessa cosa? (null: il tavolo è al posto standard) */
export const sameEntry = (a, b) => Boolean(a) === Boolean(b) && (!a || (DAY_FIELDS.every((k) => a[k] === b[k]) && Boolean(a.removed) === Boolean(b.removed) && Boolean(a.fixed) === Boolean(b.fixed) && Boolean(a.named) === Boolean(b.named) && (a.use || null) === (b.use || null) && a.from === b.from && samePlaces(a.places, b.places)));

/** La sala standard con i numeri di quel giorno: [{ table, entry: come si salva, o undefined }]. */
function numbered(plan, day) {
  const entries = day?.tables || {};
  const numbers = new Set([...plan.tables.map((t) => t.number), ...Object.keys(entries).map(Number)]);
  return [...numbers].map((n) => {
    const from = entries[n]?.from === undefined ? n : entries[n].from;
    const table = tableByNumber(plan, from);
    return table && { table: { ...table, number: n, from }, entry: entries[n] };
  }).filter(Boolean);
}
const tablesOfDay = (plan, day) => numbered(plan, day).map(({ table, entry }) => ({ ...table, ...entry, number: table.number, from: table.from }));
/** I tavoli al loro posto di sempre, con i numeri che hanno quel giorno. */
export const standardForDay = (plan, day) => plan && normalizePlan({ ...plan, tables: numbered(plan, day).map((x) => x.table) });
/** Sala standard + spostamenti del giorno, senza i tavoli tolti per oggi. Un tavolo tolto dalla standard non ricompare. */
export function planForDay(plan, day) {
  if (!plan) return plan;
  const all = tablesOfDay(plan, day);
  const gone = all.filter((t) => t.removed);
  const benches = plan.benches.map((b) => day?.benches?.[b.id] ? { ...day.benches[b.id], id: b.id } : b);
  return normalizePlan({ ...plan, tables: all.filter((t) => !t.removed), benches: unhooked(benches, gone) });
}
/** Le panche di tavoli che non ci sono più restano dov'erano, libere. */
export const unhooked = (benches, tables) => benches.map((b) => {
  const t = b.table && tables.find((x) => usualNumber(x) === b.table);
  return t ? { ...b, ...benchRect(b, t), table: null } : b;
});
/** I tavoli tolti dalla sala solo per quel giorno. */
export const removedTables = (plan, day) => (plan ? normalizePlan({ ...plan, tables: tablesOfDay(plan, day).filter((t) => t.removed) }).tables : []);
/** Un tavolo tolto torna dov'era, o nel primo punto libero. → il tavolo, o null se non c'è spazio */
export function putBack(plan, table) {
  const spot = fits(plan, table) ? table : freeSpot(plan, table.w, table.h);
  return spot && { ...table, x: spot.x, y: spot.y };
}

/* -------------------------------- geometria -------------------------------- */

/** Il numero di un tavolo nella sala standard: quel giorno può averne un altro. */
export const usualNumber = (t) => t.from ?? t.number;
/** Dov'è una panca: { x, y, w, h } nella sala. t: il suo tavolo, se è agganciata. */
export function benchRect(b, t) {
  if (!t) return { x: b.x, y: b.y, w: b.w, h: b.h };
  // Se il tavolo da allora è stato girato, la panca gira con lui (come le persone: turnPlaces).
  const r = isHorizontal(t) === b.across ? b
    : b.across ? { x: t.w - b.y - b.h, y: b.x, w: b.h, h: b.w } : { x: b.y, y: t.h - b.x - b.w, w: b.h, h: b.w };
  return { x: t.x + r.x, y: t.y + r.y, w: r.w, h: r.h };
}

export const isHorizontal = (t) => t.w > t.h || (t.w === t.h && !t.vertical);
export const overlaps = (a, b) => a.x < b.x + b.w - 1 && a.x + a.w > b.x + 1 && a.y < b.y + b.h - 1 && a.y + a.h > b.y + 1;
const contains = (r, x, y) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h;

export function pointInRoom(plan, x, y) {
  let inside = false;
  const w = plan.walls;
  for (let i = 0, j = w.length - 1; i < w.length; j = i, i += 1) {
    const [xi, yi] = w[i];
    const [xj, yj] = w[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function insideRoom(plan, r) {
  const e = 1; // chi tocca il muro è dentro
  const xs = [r.x + e, r.x + r.w / 2, r.x + r.w - e];
  const ys = [r.y + e, r.y + r.h / 2, r.y + r.h - e];
  return xs.every((x) => ys.every((y) => pointInRoom(plan, x, y)));
}

/** Accostati: lati a contatto per almeno 30 cm (non solo lo spigolo). */
export function touching(a, b) {
  const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return (ox >= -TOUCH_GAP && oy >= 30) || (oy >= -TOUCH_GAP && ox >= 30);
}

export const tableByNumber = (plan, n) => plan.tables.find((t) => t.number === n) || null;

/** Tutti accostati in un unico blocco? (un tavolo che non è in pianta non lo è) */
export function isOneBlock(plan, numbers) {
  const list = numbers.map((n) => tableByNumber(plan, n));
  if (list.some((t) => !t)) return false;
  const reached = new Set(list.slice(0, 1));
  for (const t of reached) list.forEach((o) => { if (!reached.has(o) && touching(t, o)) reached.add(o); });
  return reached.size === list.length;
}

/** Il posto è valido? `ignore`: tavoli che si stanno muovendo insieme. */
export function fits(plan, rect, ignore = []) {
  return insideRoom(plan, rect)
    && !plan.furniture.some((f) => FURNITURE_KINDS[f.kind].solid && overlaps(rect, f))
    && !plan.tables.some((t) => !ignore.includes(t.number) && overlaps(rect, t));
}

/** La sala con tutto quello che le sta intorno (la cucina, una porta). */
export function planBounds(plan, margin = 0) {
  const xs = [0, plan.width, ...plan.furniture.flatMap((f) => [f.x, f.x + f.w])];
  const ys = [0, plan.height, ...plan.furniture.flatMap((f) => [f.y, f.y + f.h])];
  const [x, y] = [Math.min(...xs) - margin, Math.min(...ys) - margin];
  return { x, y, w: Math.max(...xs) + margin - x, h: Math.max(...ys) + margin - y };
}

export function boxOf(rects) {
  const [x, y] = [Math.min(...rects.map((r) => r.x)), Math.min(...rects.map((r) => r.y))];
  return { x, y, w: Math.max(...rects.map((r) => r.x + r.w)) - x, h: Math.max(...rects.map((r) => r.y + r.h)) - y };
}

/**
 * I tavoli come si vedono: quelli uniti sono uno solo, con il numero più
 * piccolo. unitOf(n) → i numeri uniti a n, in ordine (core/seating.js).
 * → [{ number, tables, solid: è un rettangolo pieno, face: dove si scrive }]
 */
export function unitsOf(plan, unitOf) {
  const done = new Set();
  return plan.tables.flatMap((t) => {
    if (done.has(t.number)) return [];
    const numbers = unitOf(t.number) || [t.number];
    numbers.forEach((n) => done.add(n));
    const tables = plan.tables.filter((o) => numbers.includes(o.number));
    const box = boxOf(tables);
    const solid = tables.reduce((s, o) => s + o.w * o.h, 0) > box.w * box.h * 0.95;
    return [{ number: numbers[0], tables, solid, face: solid ? box : tables.find((o) => o.number === numbers[0]) || tables[0] }];
  });
}

const roundTo = (v) => Math.round(v / GRID_CM) * GRID_CM;

/** Accostati di proposito: a contatto, e non come stanno già nella sala standard. */
export function broughtTogether(plan, standard, a, b) {
  const [ta, tb] = [tableByNumber(plan, a), tableByNumber(plan, b)];
  if (!ta || !tb || !touching(ta, tb)) return false;
  const [sa, sb] = [tableByNumber(standard, a), tableByNumber(standard, b)];
  return !(sa && sb && touching(sa, sb) && ta.x - tb.x === sa.x - sb.x && ta.y - tb.y === sa.y - sb.y);
}

const REACH = 160; // cm: quanto lontano si cerca un posto per un tavolo lasciato dove non ci sta

/**
 * Trascinamento di uno o più tavoli insieme di (dx, dy): si attaccano da soli
 * al lato di un tavolo entro `snapCm`, altrimenti alla griglia. Lasciati sopra
 * un altro tavolo, si accostano al suo lato libero più vicino.
 * → { tables: [tavoli nella nuova posizione], ok }
 */
export function moveTables(plan, numbers, dx, dy, snapCm = 30) {
  const moving = numbers.map((n) => tableByNumber(plan, n)).filter(Boolean);
  const lead = moving[0];
  if (!lead) return { tables: [], ok: false };
  const others = plan.tables.filter((o) => !numbers.includes(o.number));
  const spots = moving.flatMap((t) => others.flatMap((o) => [[o.x, o.y - t.h], [o.x, o.y + o.h], [o.x - t.w, o.y], [o.x + o.w, o.y]]
    .map(([x, y]) => ({ d: Math.hypot(t.x + dx - x, t.y + dy - y), mx: x - t.x, my: y - t.y })))).sort((a, b) => a.d - b.d);
  const at = ({ mx, my }) => { const tables = moving.map((t) => ({ ...t, x: t.x + mx, y: t.y + my })); return { tables, ok: tables.every((t) => fits(plan, t, numbers)) }; };
  const free = { mx: roundTo(lead.x + dx) - lead.x, my: roundTo(lead.y + dy) - lead.y };
  const first = at(spots[0]?.d < snapCm ? spots[0] : free);
  if (first.ok || !at(free).tables.some((t) => others.some((o) => overlaps(t, o)))) return first;
  return spots.filter((x) => x.d <= REACH).map(at).find((r) => r.ok) || first;
}

// Le persone girano con il tavolo.
const turnPlaces = (t, clockwise) => (t.places || []).map((p) => ({ ...p, ...(clockwise ? { x: t.h - p.y, y: p.x } : { x: p.y, y: t.w - p.x }) }));
const turned = (r) => ({ ...r, w: r.h, h: r.w, x: roundTo(r.x + r.w / 2 - r.h / 2), y: roundTo(r.y + r.h / 2 - r.w / 2), ...(r.places ? { places: turnPlaces(r, !isHorizontal(r)) } : {}) });
/** I tavoli di `numbers` attaccati a questo, uno dopo l'altro (lui compreso). */
export function attachedTo(plan, numbers, number) {
  const reached = [number];
  for (const n of reached) for (const o of numbers) if (!reached.includes(o) && tableByNumber(plan, o) && touching(tableByNumber(plan, n), tableByNumber(plan, o))) reached.push(o);
  return reached;
}

/**
 * Uno o più tavoli attaccati, girati di 90° tutti insieme come un tavolo solo;
 * girati due volte tornano com'erano. Se lì non ci stanno vanno nel punto più
 * vicino, meglio se staccati dagli altri (toccarne uno vorrebbe dire unirsi).
 * → { tables, ok }
 */
export function rotateTables(plan, numbers) {
  const list = numbers.map((n) => tableByNumber(plan, n)).filter(Boolean);
  const [left, top] = [Math.min(...list.map((t) => t.x)), Math.min(...list.map((t) => t.y))];
  const [w, h] = [Math.max(...list.map((t) => t.x + t.w)) - left, Math.max(...list.map((t) => t.y + t.h)) - top];
  // Un blocco largo in senso orario, uno alto in senso contrario: così la seconda volta torna indietro.
  const clockwise = list.length === 1 ? isHorizontal(list[0]) : w >= h;
  const [x0, y0] = [roundTo(left + w / 2 - h / 2), roundTo(top + h / 2 - w / 2)];
  const turnedBlock = list.map((t) => {
    const [dx, dy] = [t.x - left, t.y - top];
    const flip = clockwise === isHorizontal(t); // sopra ↔ destra, sotto ↔ sinistra
    return {
      ...t, w: t.h, h: t.w, vertical: t.w === t.h && isHorizontal(t), sides: flip ? t.sides[1] + t.sides[0] : t.sides, places: turnPlaces(t, clockwise),
      x: x0 + (clockwise ? h - dy - t.h : dy), y: y0 + (clockwise ? dx : w - dx - t.w),
    };
  });
  const others = plan.tables.filter((t) => !numbers.includes(t.number));
  const spots = [];
  for (let x = -100; x <= 100; x += 10) for (let y = -100; y <= 100; y += 10) spots.push([x, y]);
  spots.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
  const fitting = spots.map(([x, y]) => turnedBlock.map((t) => ({ ...t, x: t.x + x, y: t.y + y }))).filter((tables) => tables.every((t) => fits(plan, t, numbers)));
  const tables = fitting.find((block) => !block.some((t) => others.some((o) => touching(t, o)))) || fitting[0];
  return tables ? { tables, ok: true } : { tables: turnedBlock, ok: false };
}

/* ------------------------------- tavolate dritte ------------------------------- */

const AXES = [{ at: "x", size: "w", side: "y", depth: "h" }, { at: "y", size: "h", side: "x", depth: "w" }];
/** Una tavolata vera: tavoli testa contro testa, in una riga sola. */
export function isRow(tables) {
  const box = boxOf(tables);
  return AXES.some(({ size, depth }) => box[depth] <= Math.max(...tables.map((t) => t[depth])) + TOUCH_GAP
    && box[size] <= tables.reduce((s, t) => s + t[size], 0) + TOUCH_GAP * (tables.length - 1) && tables.every((t) => t[size] >= t[depth]));
}
/** Una forma a cui ci si siede davvero: una tavolata, o due tavoli affiancati per il lungo. Mai una croce, una L o dei gradini. */
export function isTidy(tables) {
  const box = boxOf(tables);
  return isRow(tables) || (tables.length === 2 && touching(...tables) && tables.reduce((s, t) => s + t.w * t.h, 0) > box.w * box.h * 0.95);
}
const ROWS_APART = [130, 300]; // cm tra due tavolate dello stesso gruppo: ci si siede e si passa
const tablesAt = (plan, numbers) => numbers.map((n) => tableByNumber(plan, n)).filter(Boolean);
/** Insieme: un blocco solo, o due tavolate una accanto all'altra (una sola non ci stava). */
export function isTogether(plan, numbers) {
  if (isOneBlock(plan, numbers)) return true;
  if (tablesAt(plan, numbers).length < numbers.length) return false;
  const first = attachedTo(plan, numbers, numbers[0]);
  const second = numbers.filter((n) => !first.includes(n));
  if (first.length < 2 || second.length < 2 || !isOneBlock(plan, second)) return false;
  const [a, b] = [first, second].map((list) => tablesAt(plan, list));
  if (!isRow(a) || !isRow(b)) return false;
  const [p, q] = [boxOf(a), boxOf(b)];
  return AXES.some(({ at, size, side, depth }) => p[size] > p[depth] && q[size] > q[depth] && Math.min(p[at] + p[size], q[at] + q[size]) > Math.max(p[at], q[at])
    && Math.max(p[side] - q[side] - q[depth], q[side] - p[side] - p[depth]) <= ROWS_APART[1]);
}

const ROOMY = 60; // cm: tra due tavoli separati ci si deve poter sedere
const grown = (r, cm) => ({ x: r.x - cm, y: r.y - cm, w: r.w + 2 * cm, h: r.h + 2 * cm });
// Quanto pesa ogni cosa, nella stessa misura dei centimetri da spostare.
const PRICE = { move: 300, turn: 100, clear: 900, touch: 400, elbow: 200, wall: 600, narrow: 300 };
const PASSAGE = 110; // cm: almeno da un lato della tavolata si deve passare con i piatti
const AROUND_END = 80; // cm: per girare attorno a una testa
const ROW_STEP = 20; // cm: ogni quanto si prova

/** Il punto libero più vicino per un tavolo che dà fastidio, senza attaccarlo a nessuno. */
function nearestSpot(plan, t) {
  const others = plan.tables.filter((o) => o.number !== t.number);
  let best = null;
  for (let x = 0; x + t.w <= plan.width; x += 20) for (let y = 0; y + t.h <= plan.height; y += 20) {
    const away = Math.hypot(x - t.x, y - t.y);
    const spot = { ...t, x, y };
    if ((!best || away < best.away) && !others.some((o) => overlaps(grown(spot, ROOMY), o)) && fits(plan, spot, [t.number])) best = { spot, away };
  }
  return best?.spot || null;
}

/**
 * Il posto migliore per mettere dei tavoli in una tavolata sola: ogni direzione e
 * ogni punto della sala, spostandoli il meno possibile. `free`: i tavoli vuoti,
 * che si possono togliere di mezzo. beside: un'altra tavolata a cui stare accanto.
 * → { moved: tutti i tavoli spostati, cost }, o null
 */
function placeRow(plan, tables, free, beside = null) {
  const numbers = tables.map((t) => t.number);
  const others = plan.tables.filter((o) => !numbers.includes(o.number));
  const seatable = seatFree({ ...plan, tables: [] });
  const wasAt = new Map(tables.map((t) => [t.number, t]));
  // Prima solo quanto si sposta (si fa in un attimo): da lì si parte dal più vicino.
  const tries = AXES.filter(({ size, depth }) => !beside || beside[size] >= beside[depth]).flatMap((axis) => {
    const { at, size, side, depth } = axis;
    const row = tables.map((t) => (t[size] >= t[depth] ? { t, turn: 0 } : { t: turned(t), turn: PRICE.turn }))
      .sort((a, b) => a.t[at] + a.t[size] / 2 - b.t[at] - b.t[size] / 2 || a.t.number - b.t.number);
    let length = 0;
    const parts = row.map(({ t, turn }) => { const was = wasAt.get(t.number); const before = length; length += t[size]; return { t, turn, before, along: was[at] + was[size] / 2, across: was[side] + was[depth] / 2 }; });
    const [roomLong, roomWide] = at === "x" ? [plan.width, plan.height] : [plan.height, plan.width];
    const steps = (to) => Array.from({ length: Math.max(0, Math.floor(to / ROW_STEP) + 1) }, (_, i) => i * ROW_STEP);
    // Oltre alla griglia, dove almeno un tavolo resta fermo: di solito è il posto giusto.
    const starts = [...new Set([...steps(roomLong - length), ...parts.map(({ t, before }) => t[at] - before)])];
    const middles = [...new Set([...steps(roomWide), ...parts.map((p) => p.across)])];
    return middles.flatMap((middle) => starts.map((start) => ({
      axis, parts, length, start, middle,
      base: parts.reduce((sum, { t, turn, before, along, across }) => { const away = Math.hypot(start + before + t[size] / 2 - along, middle - across); return sum + (away > 0 || turn ? PRICE.move + away + turn : 0); }, 0),
    })));
  }).sort((a, b) => a.base - b.base);

  let best = null;
  for (const { axis: { at, size, side, depth }, parts, length, start, middle, base } of tries) {
    if (best && base >= best.cost) break;
    const spots = parts.map(({ t, before }) => ({ ...t, [at]: start + before, [side]: middle - t[depth] / 2 }));
    const box = boxOf(spots);
    if (beside) {
      const gap = Math.max(box[side] - beside[side] - beside[depth], beside[side] - box[side] - box[depth]);
      if (gap < ROWS_APART[0] || gap > ROWS_APART[1] || Math.min(box[at] + box[size], beside[at] + beside[size]) - Math.max(box[at], beside[at]) < length / 2) continue;
    }
    const inWay = others.filter((o) => overlaps(box, o));
    if (inWay.some((o) => !free.includes(o.number)) || !spots.every((t) => fits(plan, t, [...numbers, ...free]))) continue;
    // Da muro a muro taglierebbe la sala in due: almeno da una testa si deve girare.
    const ends = (cm) => [start - cm, start + length + cm].map((end) => seatable({ [at]: end, [side]: middle }));
    if (!ends(AROUND_END).some(Boolean)) continue;
    let cost = base + inWay.length * PRICE.clear + ends(SEAT_OFFSET).filter((ok) => !ok).length * PRICE.elbow; // anche a capotavola ci si siede
    for (const t of spots) {
      const beyond = (cm) => [-cm, t[depth] + cm].map((off) => seatable({ [at]: t[at] + t[size] / 2, [side]: t[side] + off }));
      cost += beyond(SEAT_OFFSET).filter((ok) => !ok).length * PRICE.wall + (beyond(PASSAGE).some(Boolean) ? 0 : PRICE.narrow);
    }
    for (const o of others) if (!inWay.includes(o) && overlaps(grown(box, ROOMY), o)) cost += touching(box, o) ? PRICE.touch : PRICE.elbow;
    if (best && cost >= best.cost) continue;
    let next = withTables(plan, spots);
    const cleared = [];
    for (const o of inWay) {
      const spot = nearestSpot(next, o);
      if (!spot) break;
      next = withTables(next, [spot]);
      cleared.push(spot);
    }
    if (cleared.length < inWay.length) continue;
    best = { cost, moved: [...spots.filter((t) => ["x", "y", "w", "h"].some((k) => wasAt.get(t.number)[k] !== t[k])), ...cleared] };
  }
  return best;
}

// Contro il muro un tavolo ha le sedie da un lato solo: in una tavolata le ha da tutti e due.
const bothSides = (t) => ({ ...t, sides: "cc" });

/**
 * Mette dei tavoli insieme come si farebbe in sala: una tavolata dritta, testa
 * contro testa; se così lunga non ci sta, due una accanto all'altra. Mai una
 * croce o una L. `free`: tavoli vuoti che si possono spostare per fare posto.
 * → tutti i tavoli mossi ([] se vanno già bene), o null se non c'è spazio.
 */
export function gatherTables(plan, numbers, free = []) {
  const tables = tablesAt(plan, numbers);
  if (tables.length < 2) return [];
  if (isOneBlock(plan, numbers) ? isTidy(tables) : isTogether(plan, numbers)) return [];
  const idle = free.filter((n) => !numbers.includes(n));
  const asGroup = (moved) => moved.map((t) => (numbers.includes(t.number) ? bothSides(t) : t));
  const one = placeRow(plan, tables, idle);
  if (one) return asGroup(one.moved);
  if (tables.length < 4) return null;
  const halves = AXES.flatMap(({ at }) => {
    const sorted = [...tables].sort((a, b) => a[at] - b[at] || a.number - b.number);
    const first = placeRow(plan, sorted.slice(0, Math.ceil(sorted.length / 2)), idle);
    if (!first) return [];
    const next = withTables(plan, first.moved);
    const kept = sorted.slice(0, Math.ceil(sorted.length / 2)).map((t) => tableByNumber(next, t.number));
    const second = placeRow(next, sorted.slice(Math.ceil(sorted.length / 2)), idle, boxOf(kept));
    if (!second) return [];
    const last = new Map([...first.moved, ...second.moved].map((t) => [t.number, t]));
    return [{ cost: first.cost + second.cost, moved: [...last.values()] }];
  }).sort((a, b) => a.cost - b.cost);
  return halves[0] ? asGroup(halves[0].moved) : null;
}

/**
 * Divide tavoli uniti: il primo resta dov'è, gli altri restano dove sono (se
 * erano già separati), tornano al posto della sala standard, o vanno nel punto
 * libero più vicino. → i tavoli mossi, o null se non c'è spazio.
 */
export function spreadTables(plan, standard, numbers) {
  let now = plan;
  const moved = [];
  for (const n of [...numbers].sort((a, b) => a - b).slice(1)) {
    const t = tableByNumber(now, n);
    const others = now.tables.filter((o) => o.number !== n);
    const alone = (r) => { const p = withTables(now, [r]); return fits(p, r, [n]) && !others.some((o) => broughtTogether(p, standard, n, o.number)); };
    const roomy = (r) => !others.some((o) => overlaps({ x: r.x - ROOMY, y: r.y - ROOMY, w: r.w + 2 * ROOMY, h: r.h + 2 * ROOMY }, o));
    const { x, y, w, h, vertical } = tableByNumber(standard, n) || t;
    const home = { ...t, x, y, w, h, vertical };
    if (isHorizontal(home) !== isHorizontal(t)) Object.assign(home, { sides: t.sides[1] + t.sides[0], places: turnPlaces(t, isHorizontal(t)) });
    let spot = [t, home].find(alone);
    if (!spot) {
      const around = [];
      for (let dx = -400; dx <= 400; dx += 20) for (let dy = -400; dy <= 400; dy += 20) around.push({ ...t, x: roundTo(t.x + dx), y: roundTo(t.y + dy), away: Math.hypot(dx, dy) });
      const free = around.sort((a, b) => a.away - b.away).filter(alone);
      const best = free.find(roomy) || free[0];
      if (!best) return null;
      const { away: _, ...place } = best;
      spot = place;
    }
    if (spot !== t) { now = withTables(now, [spot]); moved.push(spot); }
  }
  return moved;
}

export const withTables = (plan, changed) => ({ ...plan, tables: plan.tables.map((t) => changed.find((c) => c.number === t.number) || t) });


export const nextTableNumber = (plan) => { let n = 1; while (tableByNumber(plan, n)) n += 1; return n; };

/** Primo punto libero per un rettangolo, dall'alto a sinistra; null se non ci sta. */
export function freeSpot(plan, w, h) {
  for (let y = 0; y + h <= plan.height; y += 20) for (let x = 0; x + w <= plan.width; x += 20) if (fits(plan, { x, y, w, h })) return { x, y };
  return null;
}

/* ---------------------------------- arredi ---------------------------------- */

export const furnitureById = (plan, id) => plan.furniture.find((f) => f.id === id) || null;
export const furnitureName = (f) => f.name || FURNITURE_KINDS[f.kind].label;
/** Mette, cambia o (con item null) toglie un arredo. */
export const withFurniture = (plan, id, item) => ({
  ...plan,
  furniture: !item ? plan.furniture.filter((f) => f.id !== id)
    : furnitureById(plan, id) ? plan.furniture.map((f) => (f.id === id ? item : f)) : [...plan.furniture, item],
});
export const movedFurniture = (f, dx, dy) => ({ ...f, x: roundTo(f.x + dx), y: roundTo(f.y + dy) });
export const rotateFurniture = turned;
export const sameFurniture = (a, b) => Boolean(a) === Boolean(b) && (!a || ["kind", "name", "x", "y", "w", "h"].every((k) => a[k] === b[k]));

const SEAT_SPACE = 50; // cm: le sedie accanto a un tavolo
/** Un arredo nuovo in un punto libero, se si può lontano dalle sedute. */
export function newFurniture(plan, id, kind = "furniture") {
  const { w, h } = FURNITURE_KINDS[kind];
  const roomy = freeSpot(plan, w + 2 * SEAT_SPACE, h + 2 * SEAT_SPACE);
  const spot = roomy ? { x: roomy.x + SEAT_SPACE, y: roomy.y + SEAT_SPACE } : freeSpot(plan, w, h) || { x: 0, y: 0 };
  return { id, kind, name: "", ...spot, w, h };
}
/** Un altro tipo: le misure lo seguono solo se nessuno le ha ancora scritte. */
export function withFurnitureKind(f, kind) {
  const old = FURNITURE_KINDS[f.kind];
  const next = FURNITURE_KINDS[kind];
  return { ...f, kind, ...(f.w === old.w && f.h === old.h ? { w: next.w, h: next.h } : {}) };
}

/** Perché un arredo non può stare lì, o null. `standard`: i tavoli mossi oggi domani tornano al loro posto. */
export function furnitureProblem(f, plan, standard = plan) {
  const kind = FURNITURE_KINDS[f.kind];
  if (!kind.outside && !insideRoom(plan, f)) return "Qui non ci sta: esce dalla sala.";
  if (!kind.solid) return null;
  const under = (p) => p.tables.find((t) => overlaps(f, t));
  if (under(plan)) return `Qui non ci sta: c'è il tavolo ${under(plan).number}.`;
  if (under(standard)) return `Qui non ci sta: di solito c'è il tavolo ${under(standard).number}.`;
  return null;
}

/** Cosa non va in una sala da salvare; [] = tutto a posto. */
export function planProblems(plan) {
  const out = [];
  const seen = new Set();
  for (const t of plan.tables) {
    if (seen.has(t.number)) out.push(`Il numero ${t.number} è usato da due tavoli.`);
    seen.add(t.number);
    if (!insideRoom(plan, t)) out.push(`Il tavolo ${t.number} esce dalla sala.`);
    else if (!fits(plan, t, [t.number])) out.push(`Il tavolo ${t.number} è sopra a un altro tavolo o a un arredo.`);
  }
  return out;
}

/* ---------------------------- sedie e persone ---------------------------- */

const SEAT_OFFSET = 24; // cm: il centro di una sedia dal bordo del tavolo
const SEAT_GAP = 42; // cm: più vicine di così, due persone si danno di gomito
const SEAT_TIGHT = 30; // cm: ma se sono in troppi ci si stringe
const SEAT_STEP = 5;
const MAGNET = 14; // cm: i posti di solito e il centro di un lato attirano
const crowded = (a, b, gap = SEAT_GAP) => Math.hypot(a.x - b.x, a.y - b.y) < gap;
const seatOf = (t, x, y) => ({ table: t.number, x: t.x + Math.round(x), y: t.y + Math.round(y) });
/** Non ci si siede fuori dalla sala, in un arredo o dentro un altro tavolo (tavoli uniti). */
const seatFree = (plan) => ({ x, y }) => pointInRoom(plan, x, y) && !plan.tables.some((o) => contains(o, x, y))
  && !plan.furniture.some((f) => FURNITURE_KINDS[f.kind].solid && contains(f, x, y));

/** I posti di solito: uno di fronte all'altro sui lati lunghi, poi a capotavola. */
export function usualSeats(t) {
  const hor = isHorizontal(t);
  const [long, short] = hor ? [t.w, t.h] : [t.h, t.w];
  const at = (along, across) => (hor ? seatOf(t, along, across) : seatOf(t, across, along));
  const used = [0, 1].filter((i) => t.sides[i] !== "-");
  const first = Math.ceil(t.seats / Math.max(1, used.length));
  const rows = used.map((i, idx) => {
    const count = idx === 0 ? first : t.seats - first;
    return Array.from({ length: count }, (_, j) => at((long * (j + 0.5)) / count, i ? short + SEAT_OFFSET : -SEAT_OFFSET));
  });
  return { sides: Array.from({ length: first }, (_, j) => rows.flatMap((row) => row[j] || [])).flat(), heads: [-SEAT_OFFSET, long + SEAT_OFFSET].map((along) => at(along, short / 2)) };
}

const clearOfTables = (plan) => ({ x, y }) => !plan.tables.some((o) => overlaps({ x: x - 15, y: y - 15, w: 30, h: 30 }, o));
/** Ogni punto attorno ai tavoli dove una sedia ci sta. */
function seatsAnywhere(plan, tables) {
  const free = seatFree(plan);
  const clear = clearOfTables(plan);
  const steps = (length) => (length < 40 ? [length / 2] : Array.from({ length: Math.floor((length - 40) / SEAT_STEP) + 1 }, (_, i) => 20 + i * SEAT_STEP));
  return tables.flatMap((t) => [
    ...steps(t.w).flatMap((x) => [seatOf(t, x, -SEAT_OFFSET), seatOf(t, x, t.h + SEAT_OFFSET)]),
    ...steps(t.h).flatMap((y) => [seatOf(t, -SEAT_OFFSET, y), seatOf(t, t.w + SEAT_OFFSET, y)]),
  ]).filter((s) => free(s) && clear(s));
}

const roomFor = (seats) => (s, gap = SEAT_GAP) => !seats.some((o) => crowded(o, s, gap));

/**
 * Le sedie attorno a un tavolo (o a tavoli uniti, che sono uno solo) e chi ci
 * siede: prima dove sono state messe a mano le persone, poi le sedie messe a
 * mano, poi i posti di solito, poi a capotavola, poi dove si riesce.
 * marks: i segni del gruppo (core/seatKinds.js)
 * → [{ table, x, y, taken, mark }], prima le occupate
 */
export function seatsAround(plan, tables, people = 0, marks = []) {
  const free = seatFree(plan);
  const byHand = tables.flatMap((t) => (t.places || []).map((p) => ({ ...seatOf(t, p.x, p.y), hint: p.mark, empty: p.empty }))).filter(free);
  const out = [...byHand.filter((s) => !s.empty), ...byHand.filter((s) => s.empty)];
  const sides = (list) => list.flatMap((t) => usualSeats(t).sides).filter((s) => free(s) && roomFor(byHand)(s));
  const usual = (t) => !t.fixed && !t.use; // attorno alla torta si sta in piedi
  out.push(...sides(tables.filter(usual)));
  const others = people > out.length ? [...sides(tables.filter((t) => !usual(t))), ...tables.flatMap((t) => usualSeats(t).heads).filter(free), ...seatsAnywhere(plan, tables)] : [];
  for (const gap of [SEAT_GAP, SEAT_TIGHT]) for (const s of others) if (out.length < people && roomFor(out)(s, gap)) out.push(s);
  const chairs = tables.reduce((n, t) => n + (usual(t) ? t.seats : byHand.filter((s) => s.table === t.number).length), 0);
  const signs = assignMarks(out.slice(0, people).map((s) => s.hint), marks);
  return out.slice(0, Math.max(people, chairs)).map(({ table, x, y }, i) => ({ table, x, y, taken: i < people, ...(signs[i] ? { mark: signs[i] } : null) }));
}

/** Le sedie come si salvano. fixed: anche le vuote, e d'ora in poi solo queste. → i tavoli cambiati */
function keepSeats(tables, seats, fixed) {
  const next = tables.map((t) => ({
    ...t, fixed, places: places(seats.filter((s) => s.table === t.number && (fixed || s.taken)).map((s) => ({ x: s.x - t.x, y: s.y - t.y, mark: s.mark, empty: !s.taken }))),
  }));
  return next.filter((t, i) => !samePlaces(t.places, tables[i].places) || fixed !== Boolean(tables[i].fixed));
}
const isFixed = (tables) => tables.some((t) => t.fixed);

const LEASH = 150; // cm: una sedia non si allontana di più dal suo tavolo
const LOOSE = 25; // cm: lasciata più lontano dal bordo, resta dove la si lascia
const distance = (t, { x, y }) => Math.hypot(Math.max(t.x - x, 0, x - t.x - t.w), Math.max(t.y - y, 0, y - t.y - t.h));

/**
 * Una persona o una sedia vuota (`index` in seatsAround) portata verso (x, y):
 * si accosta al tavolo nel punto libero più vicino, o resta staccata dove la si
 * lascia. Una persona su una sedia vuota si scambia di posto. Le altre restano dove sono.
 * → { tables: i tavoli cambiati, seat: dov'è finita }
 */
export function moveSeat(plan, tables, people, index, x, y, marks = []) {
  const seats = seatsAround(plan, tables, people, marks);
  const moving = seats[index];
  if (!moving) return { tables: [], seat: null };
  const fixed = isFixed(tables) || !moving.taken;
  const others = seats.filter((s, i) => i !== index && (fixed || s.taken));
  const chair = fixed && moving.taken && others.find((s) => !s.taken && crowded(s, { x, y }, SEAT_TIGHT));
  let spot = chair;
  if (!spot) {
    const room = roomFor(others);
    const middles = tables.flatMap((t) => [seatOf(t, t.w / 2, -SEAT_OFFSET), seatOf(t, t.w / 2, t.h + SEAT_OFFSET), seatOf(t, -SEAT_OFFSET, t.h / 2), seatOf(t, t.w + SEAT_OFFSET, t.h / 2)]);
    const magnets = [...tables.flatMap((t) => usualSeats(t).sides), ...middles].filter(seatFree(plan)).map((s) => ({ ...s, pull: MAGNET }));
    const away = (s) => Math.hypot(s.x - x, s.y - y) - (s.pull || 0);
    [spot] = [...magnets, ...seatsAnywhere(plan, tables)].filter((s) => room(s)).sort((a, b) => away(a) - away(b));
    const [near] = [...tables].sort((a, b) => distance(a, { x, y }) - distance(b, { x, y }));
    const here = seatOf(near, x - near.x, y - near.y);
    const off = distance(near, here);
    if (off > SEAT_OFFSET + LOOSE && off <= LEASH && room(here) && seatFree(plan)(here) && clearOfTables(plan)(here)) spot = here;
  }
  if (!spot) return { tables: [], seat: { x: moving.x, y: moving.y } };
  const put = (s, to) => ({ ...s, table: to.table, x: to.x, y: to.y });
  return { tables: keepSeats(tables, seats.map((s, i) => (i === index ? put(s, spot) : s === chair ? put(s, moving) : s)), fixed), seat: { x: spot.x, y: spot.y } };
}

/** Una sedia vuota in più, dove c'è posto. → { tables, seat }, o null se non ci sta */
export function addSeat(plan, tables, people, marks = []) {
  const seats = seatsAround(plan, tables, people, marks);
  const spot = [...tables.flatMap((t) => usualSeats(t).sides), ...tables.flatMap((t) => usualSeats(t).heads), ...seatsAnywhere(plan, tables)].filter(seatFree(plan)).find((s) => roomFor(seats)(s));
  return spot ? { tables: keepSeats(tables, [...seats, { ...spot, taken: false }], true), seat: { x: spot.x, y: spot.y } } : null;
}
/** Via una sedia vuota. → { tables } */
export const removeSeat = (plan, tables, people, index, marks = []) => ({ tables: keepSeats(tables, seatsAround(plan, tables, people, marks).filter((s, i) => i !== index || s.taken), true) });

/** Chi è la persona `index`. → { tables, marks: i segni del gruppo } */
export function markSeat(plan, tables, people, index, mark, marks = []) {
  const seats = seatsAround(plan, tables, people, marks).map((s, i) => (i === index && s.taken ? { ...s, mark } : s));
  return { tables: keepSeats(tables, seats, isFixed(tables)), marks: seats.filter((s) => s.mark).map((s) => s.mark) };
}

/** Fila di un tavolo (indice in plan.zones), dal suo centro; -1 senza file. */
export function zoneOf(plan, t) {
  if (plan.zones.length === 0) return -1;
  const i = plan.zones.findIndex((z) => t.x + t.w / 2 < z.to);
  return i === -1 ? plan.zones.length - 1 : i;
}

/** I raccordi tra rettangoli attaccati: coperti questi, il contorno (spesso
 *  2 × inset) resta uno solo intorno a tutti, senza linee in mezzo. */
export function joints(rects, inset) {
  const span = (a, b, at, size) => [Math.max(a[at], b[at]), Math.min(a[at] + a[size], b[at] + b[size])];
  return rects.flatMap((a, i) => rects.slice(i + 1).flatMap((b) => {
    const [x0, x1] = span(a, b, "x", "w");
    const [y0, y1] = span(a, b, "y", "h");
    if (Math.abs(x1 - x0) <= TOUCH_GAP && y1 - y0 > 2 * inset) return [{ x: Math.min(x0, x1) - inset, y: y0 + inset, w: Math.abs(x1 - x0) + 2 * inset, h: y1 - y0 - 2 * inset }];
    if (Math.abs(y1 - y0) <= TOUCH_GAP && x1 - x0 > 2 * inset) return [{ x: x0 + inset, y: Math.min(y0, y1) - inset, w: x1 - x0 - 2 * inset, h: Math.abs(y1 - y0) + 2 * inset }];
    return [];
  }));
}
