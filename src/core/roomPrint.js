// La sala su carta: la piantina di un turno disegnata in scala, per chi prepara
// i tavoli, con sotto l'elenco. Puro. Due passi, come le altre stampe:
// buildRoomPayload fotografa quello che si vede (si salva in printJobs),
// drawRoom lo disegna quando stampa (escpos.js > buildRoomTicket).
import { FURNITURE_KINDS, TABLE_USES, planBounds, seatsAround, unitsOf } from "./floorPlan.js";
import { benchesOf, onBench } from "./benches.js";
import { countKinds, kindLetters, kindsOf } from "./seatKinds.js";
import { joinedText } from "./tables.js";
import { peopleOf, partyName } from "./seating.js";
import { createBitmap, textHeight, textWidth } from "./bitmap.js";

const rect = ({ x, y, w, h }) => ({ x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) });
const ROUND = new Set(["tree", "plant", "column"]);

/** info: core/seating.js > floorInfo · kinds: i tipi di ospite (core/seatKinds.js), una lettera sulla sedia e il nome nell'elenco. */
export function buildRoomPayload({ plan, info, parties, kinds = [], serviceLabel, dayLabel, now = new Date(), printedBy = "" }) {
  const letters = kindLetters(kinds);
  const who = (marks) => countKinds(kinds, marks).map(({ kind, count }) => `${letters[kind.id]} = ${kind.name}${count > 1 ? ` x${count}` : ""}`).join(", ");
  const benches = benchesOf(plan);
  const units = unitsOf(plan, (n) => info.get(n)?.unit);
  const seated = units.map((u) => {
    const party = info.get(u.number)?.party || null;
    return { ...u, party, people: u.tables.reduce((s, t) => s + (info.get(t.number)?.people || 0), 0) };
  });
  const rows = seated.filter((u) => u.party || u.tables.length > 1 || TABLE_USES[u.tables[0].use]).sort((a, b) => a.number - b.number)
    .map(({ number, tables, party, people }) => ({ number, people, name: party ? partyName(party) : TABLE_USES[tables[0].use]?.label || "Libero", time: party?.time || "", joined: joinedText(tables.map((t) => t.number).sort((a, b) => a - b)), note: [party?.notes, who(info.get(number)?.marks || [])].filter(Boolean).join(" - ") }));
  return {
    title: "SALA", serviceLabel, dayLabel, people: parties.reduce((s, p) => s + p.people, 0),
    bounds: rect(planBounds(plan, 20)),
    walls: plan.walls.map(([x, y]) => ({ x, y })),
    furniture: plan.furniture.map((f) => ({ ...rect(f), name: f.name, round: ROUND.has(f.kind), solid: FURNITURE_KINDS[f.kind].solid })),
    tables: seated.map(({ number, tables, face, party, people }) => ({
      number, people, busy: Boolean(party), rects: tables.map(rect), face: rect(face),
      benches: [], // le casse non ancora aggiornate se lo aspettano
      chairs: seatsAround(plan, tables, people, info.get(number)?.marks).map((s) => {
        const [kind] = kindsOf(kinds, s.mark);
        return { x: Math.round(s.x), y: Math.round(s.y), taken: s.taken, ...(onBench(benches, s) ? { bench: true } : null), ...(kind ? { letter: letters[kind.id] } : null) };
      }),
    })),
    seatBenches: benches.map(rect),
    rows,
    waiting: parties.filter((p) => p.tables.length === 0).map((p) => ({ name: partyName(p), people: peopleOf(p.covers), time: p.time })),
    printedLabel: `Stampato alle ${now.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}${printedBy ? ` - ${printedBy}` : ""}`,
  };
}

// La scritta più grande che ci sta, tra le misure date; null se nessuna.
const biggest = (value, w, h, scales) => scales.find((s) => textWidth(value, s) <= w && textHeight(s) <= h) || null;

/**
 * Il disegno, largo quanto la carta (`paper` punti). Una sala più larga che
 * lunga si disegna girata, così i tavoli restano grandi. Tavoli occupati e sedie
 * con una persona neri, liberi bianchi. → createBitmap
 */
export function drawRoom({ bounds, walls, furniture, tables, seatBenches = [] }, paper) {
  const sideways = bounds.w > bounds.h * 1.2;
  const k = paper / (sideways ? bounds.h : bounds.w);
  const map = createBitmap(sideways ? Math.round(bounds.w * k) : paper, sideways ? paper : Math.round(bounds.h * k));
  const X = (x) => Math.round((x - bounds.x) * k);
  const Y = (y) => Math.round((y - bounds.y) * k);
  const R = (r) => ({ x: X(r.x), y: Y(r.y), w: X(r.x + r.w) - X(r.x), h: Y(r.y + r.h) - Y(r.y) });
  const shrink = (r, by) => ({ x: r.x + by, y: r.y + by, w: r.w - 2 * by, h: r.h - 2 * by });

  walls.forEach((p, i) => { const q = walls[(i + 1) % walls.length]; map.line(X(p.x), Y(p.y), X(q.x), Y(q.y), 5); });
  for (const f of furniture) {
    const r = R(f);
    if (f.round) map.circle(r.x + Math.round(r.w / 2), r.y + Math.round(r.h / 2), Math.round(Math.min(r.w, r.h) / 2), false);
    else map.frame(r, 1, f.solid ? 0 : 4);
    const size = f.name && biggest(f.name, r.w - 6, r.h - 6, [2, 1]);
    if (size) map.text(r.x + r.w / 2, r.y + r.h / 2, f.name, size);
  }
  for (const b of seatBenches) map.frame(R(b), 2);
  for (const t of tables) {
    for (const c of t.chairs) {
      // Su una panca un posto vuoto non si disegna: non c'è una sedia da mettere.
      if (c.bench && !c.taken) continue;
      const r = R(c.bench ? { x: c.x - 10, y: c.y - 10, w: 20, h: 20 } : { x: c.x - 15, y: c.y - 15, w: 30, h: 30 });
      if (c.taken) map.fill(r); else map.frame(r, 2);
      const size = c.letter && (biggest(c.letter, r.w - 2, r.h - 2, [2, 1]) || 1);
      if (size) map.text(r.x + r.w / 2, r.y + r.h / 2, c.letter, size, false);
    }
  }
  for (const t of tables) {
    const rects = t.rects.map((r) => R(r));
    rects.forEach((r) => map.fill(r));
    if (!t.busy) {
      rects.forEach((r) => map.fill(shrink(r, 3), false));
      // Tavoli uniti: via il bordo dove si toccano.
      rects.forEach((a, i) => rects.slice(i + 1).forEach((b) => {
        const [l, r] = [Math.max(a.x, b.x), Math.min(a.x + a.w, b.x + b.w)];
        const [u, d] = [Math.max(a.y, b.y), Math.min(a.y + a.h, b.y + b.h)];
        if (r - l > d - u) map.fill({ x: l + 3, y: Math.min(u, d) - 3, w: r - l - 6, h: Math.abs(d - u) + 6 }, false);
        else map.fill({ x: Math.min(l, r) - 3, y: u + 3, w: Math.abs(r - l) + 6, h: d - u - 6 }, false);
      }));
    }
    const face = R(t.face);
    const [w, h] = [face.w - 8, face.h - 8];
    const label = t.busy && [`${t.people} PERS.`, `${t.people} P`].map((s) => [s, biggest(s, w, h * 0.4, [3, 2])]).find(([, size]) => size);
    const below = label ? textHeight(label[1]) + 5 : 0;
    const size = biggest(t.number, w, h - below, [6, 5, 4, 3, 2]) || 2;
    const top = face.y + face.h / 2 - (textHeight(size) + below) / 2;
    map.text(face.x + face.w / 2, top + textHeight(size) / 2, t.number, size, !t.busy);
    if (label) map.text(face.x + face.w / 2, top + textHeight(size) + below - textHeight(label[1]) / 2, label[0], label[1], !t.busy);
  }
  return sideways ? map.turned() : map;
}
