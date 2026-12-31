// Le panche della sala: si agganciano al lato di un tavolo (anche a cavallo di due)
// e lo seguono quando si sposta o si gira, si staccano, si mettono da parte. Chi
// siede dove non cambia: una persona il cui posto cade su una panca non usa una
// sedia, e così si sa se le sedie bastano. Puro; la forma dei dati è in
// core/floorPlan.js. Le regole, in parole: docs/sala-piantina.md, «Le panche».
import { FURNITURE_KINDS, benchRect, insideRoom, isHorizontal, overlaps, seatsAround, usualNumber, usualSeats } from "./floorPlan.js";
import { kindsOf } from "./seatKinds.js";

export const BENCH = { w: 180, h: 36 }; // cm, se nessuno l'ha misurata: tre persone
const GAP = 6; // cm tra il tavolo e la panca
const HOOK = 45; // cm: lasciata più vicina di così a un lato, si aggancia
const MAGNET = 14; // cm: i punti in cui copre delle persone intere attirano
const HOLD = 40; // cm: quanto deve stare davanti al suo tavolo
const STEP = 20; // cm: ogni quanto si cerca un posto libero
const round = (v) => Math.round(v / 5) * 5;
const centre = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
const grown = (r, cm) => ({ x: r.x - cm, y: r.y - cm, w: r.w + 2 * cm, h: r.h + 2 * cm });
const away = (r, { x, y }) => Math.hypot(centre(r).x - x, centre(r).y - y);

/** Ci sta? others: le altre panche già a posto. */
const benchFits = (plan, r, others) => insideRoom(plan, r) && !plan.tables.some((t) => overlaps(r, t)) && !others.some((o) => overlaps(r, o))
  && !plan.furniture.some((f) => FURNITURE_KINDS[f.kind].solid && overlaps(r, f));

/** I punti dei quattro lati di un tavolo dove una panca si aggancia, il più vicino possibile a `to`. */
function hooksOn(t, b, to) {
  const [long, deep] = [Math.max(b.w, b.h), Math.min(b.w, b.h)];
  const seats = usualSeats(t).sides;
  const along = (start, size, at, points) => {
    const [least, most] = [start + HOLD - long / 2, start + size - HOLD + long / 2];
    const free = { c: round(Math.min(most, Math.max(least, at))), pull: 0 };
    return [free, ...[start + size / 2, ...points].map((c) => ({ c, pull: MAGNET }))];
  };
  const across = along(t.x, t.w, to.x, seats.map((s) => s.x)).flatMap(({ c, pull }) => [t.y - GAP - deep, t.y + t.h + GAP].map((y) => ({ x: c - long / 2, y, w: long, h: deep, pull })));
  const down = along(t.y, t.h, to.y, seats.map((s) => s.y)).flatMap(({ c, pull }) => [t.x - GAP - deep, t.x + t.w + GAP].map((x) => ({ x, y: c - long / 2, w: deep, h: long, pull })));
  return [...across, ...down].map(({ pull, ...r }) => ({ rect: r, table: t, d: away(r, to) - pull }));
}
const hooked = (b, rect, t) => ({ id: b.id, table: usualNumber(t), x: Math.round(rect.x - t.x), y: Math.round(rect.y - t.y), w: rect.w, h: rect.h, across: isHorizontal(t) });
const loose = (b, rect) => ({ id: b.id, table: null, x: Math.round(rect.x), y: Math.round(rect.y), w: rect.w, h: rect.h, across: false });

/** Il punto libero più vicino, prima ai lati del suo tavolo e poi nella sala. */
function nearestSpot(plan, b, rect, t, placed) {
  const at = centre(rect);
  const own = t ? hooksOn(t, b, at).sort((p, q) => p.d - q.d).find((h) => benchFits(plan, h.rect, placed)) : null;
  if (own) return own.rect;
  let best = null;
  for (const [w, h] of [[rect.w, rect.h], [rect.h, rect.w]]) for (let x = 0; x + w <= plan.width; x += STEP) for (let y = 0; y + h <= plan.height; y += STEP) {
    const spot = { x, y, w, h };
    const d = away(spot, at);
    if ((!best || d < best.d) && benchFits(plan, spot, placed)) best = { spot, d };
  }
  return best?.spot || null;
}

const known = new WeakMap(); // una pianta non cambia mai: si calcola una volta
/**
 * Le panche che si vedono: [{ id, x, y, w, h, table: il numero di quel giorno, o null }].
 * Spostando i tavoli una panca può finire dove non ci sta (contro un muro, sotto un
 * altro tavolo): va nel punto libero più vicino. Se non c'è, non si disegna.
 */
export function benchesOf(plan) {
  if (known.has(plan)) return known.get(plan);
  const out = [];
  for (const b of plan.benches || []) {
    if (b.aside) continue;
    const t = b.table ? plan.tables.find((x) => usualNumber(x) === b.table) || null : null;
    const rect = benchRect(b, t);
    const spot = benchFits(plan, rect, out) ? rect : nearestSpot(plan, b, rect, t, out);
    if (spot) out.push({ id: b.id, ...spot, table: t && overlaps(grown(spot, GAP + 4), t) ? t.number : null });
  }
  known.set(plan, out);
  return out;
}
export const benchById = (plan, id) => benchesOf(plan).find((b) => b.id === id) || null;
/** Le panche da parte. */
export const benchesAside = (plan) => (plan.benches || []).filter((b) => b.aside);
/** Le panche che toccano questi tavoli, anche quelle a cavallo con un altro. */
export const benchesAt = (plan, tables) => benchesOf(plan).filter((b) => tables.some((t) => overlaps(grown(b, GAP + 4), t)));
/** Mette o cambia una panca. */
export const withBench = (plan, b) => ({ ...plan, benches: plan.benches.some((x) => x.id === b.id) ? plan.benches.map((x) => (x.id === b.id ? b : x)) : [...plan.benches, b] });

const others = (plan, id) => benchesOf(plan).filter((b) => b.id !== id);
/**
 * Una panca trascinata di (dx, dy): si aggancia da sola al lato di un tavolo, se no
 * resta dove la si lascia. → { bench: come si salva, ok }
 */
export function moveBench(plan, id, dx, dy) {
  const now = benchById(plan, id);
  const to = { x: centre(now).x + dx, y: centre(now).y + dy };
  const rest = others(plan, id);
  const spot = { x: round(now.x + dx), y: round(now.y + dy), w: now.w, h: now.h };
  // Lasciata sopra un tavolo, va al suo lato più vicino.
  const [hook] = plan.tables.flatMap((t) => hooksOn(t, now, to)).filter((h) => h.d <= HOOK || overlaps(spot, h.table)).sort((a, b) => a.d - b.d).filter((h) => benchFits(plan, h.rect, rest));
  if (hook) return { bench: hooked(now, hook.rect, hook.table), ok: true };
  return { bench: loose(now, spot), ok: benchFits(plan, spot, rest) };
}
/** Una panca staccata, girata. → { bench, ok } */
export function rotateBench(plan, id) {
  const now = benchById(plan, id);
  const spot = { x: round(centre(now).x - now.h / 2), y: round(centre(now).y - now.w / 2), w: now.h, h: now.w };
  return { bench: loose(now, spot), ok: !now.table && benchFits(plan, spot, others(plan, id)) };
}
/** Da parte: non si disegna più, e si può rimettere a un altro tavolo. */
export const putAside = (plan, id) => ({ ...plan.benches.find((b) => b.id === id), table: null, aside: true });

const covers = (r, s) => s.x >= r.x && s.x <= r.x + r.w && s.y >= r.y && s.y <= r.y + r.h;
/** Questo posto (core/floorPlan.js > seatsAround) è su una panca? */
export const onBench = (benches, seat) => benches.some((b) => covers(b, seat));

/**
 * Una panca in più a questi tavoli (uniti: sono uno solo), dove fa risparmiare più
 * sedie. b: la panca da mettere · seats: seatsAround di quei tavoli. → la panca, o null se non ci sta
 */
export function hookBench(plan, tables, b, seats) {
  const rest = others(plan, b.id);
  const chairs = seats.filter((s) => !onBench(rest, s));
  const saved = (r) => chairs.reduce((n, s) => n + (covers(r, s) ? (s.taken ? 10 : 1) : 0), 0);
  const [best] = tables.flatMap((t) => usualSeats(t).sides.flatMap((s) => hooksOn(t, b, s))).filter((h) => benchFits(plan, h.rect, rest))
    .map((h) => ({ ...h, saved: saved(h.rect) })).sort((p, q) => q.saved - p.saved || p.d - q.d);
  return best?.saved > 0 ? hooked(b, best.rect, best.table) : null;
}
/** Una panca nuova nel primo punto libero della sala. → la panca, o null */
export function freeBench(plan, b) {
  const spot = nearestSpot(plan, b, { x: 0, y: 0, w: b.w, h: b.h }, null, others(plan, b.id));
  return spot && loose(b, spot);
}

const OWN_SEAT = ["highchair", "baby", "wheelchair"]; // chi non usa una sedia della sala
/**
 * Quante sedie servono ai clienti e quante panche sono ai tavoli.
 * units: [{ seats }], i posti di ogni tavolo → { chairs, owned: 0 = non detto, missing, benches, atTables }
 */
export function seatingNeeds(plan, units, kinds = []) {
  const benches = benchesOf(plan);
  const chairs = units.flatMap((u) => u.seats).filter((s) => s.taken && !onBench(benches, s) && !kindsOf(kinds, s.mark).some((k) => OWN_SEAT.includes(k.icon))).length;
  return { chairs, owned: plan.chairs || 0, missing: plan.chairs ? Math.max(0, chairs - plan.chairs) : 0, benches: plan.benches.length, atTables: benchesAt(plan, plan.tables).length };
}
/** I posti di ogni tavolo che si vede. info: core/seating.js > floorInfo · units: core/floorPlan.js > unitsOf */
export const seatedUnits = (plan, units, info) => units.map((u) => ({ ...u, seats: seatsAround(plan, u.tables, u.tables.reduce((s, t) => s + (info.get(t.number)?.people || 0), 0), info.get(u.number)?.marks) }));

const FIELDS = ["table", "x", "y", "w", "h", "across", "aside"];
/** Due voci del giorno di una panca dicono la stessa cosa? (null: è al posto di sempre) */
export const sameBench = (a, b) => Boolean(a) === Boolean(b) && (!a || FIELDS.every((k) => (a[k] || null) === (b[k] || null)));
