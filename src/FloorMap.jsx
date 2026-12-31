// La sala vista dall'alto e in scala: disegna una pianta (core/floorPlan.js) e
// gestisce i gesti. Non sa nulla di prenotazioni né di Firestore: riceve già
// pronto cosa scrivere su ogni tavolo e riferisce cosa è stato toccato o
// trascinato. Usata dai Tavoli (FloorScreen.jsx) e dalle Impostazioni
// (RoomEditor.jsx).
//
// Gesti: un dito su un tavolo lo trascina (se `draggable`), sul pavimento sposta
// la vista; tavoli uniti sono uno solo: un riquadro, un numero, un gesto; due
// dita (o +/−, o la rotella) ingrandiscono. Due tocchi: su un tavolo `onDouble`, sul
// pavimento ingrandiscono lì, o rimettono tutta la sala. Tenere premuto: attorno al
// dito un cerchio si riempie, e quando è pieno `onHold`; se intanto si muove il dito, prende in mano i clienti (`canLift`). Una persona
// si trascina attorno al suo tavolo (`people`). Un tocco prende il tavolo più vicino entro
// HIT px: a sala intera, su un telefono, un tavolo è alto meno di un dito.
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Clock, Maximize2, Minus, NotebookPen, Plus, Receipt, Users, Utensils } from "lucide-react";
import { FONT, STATUS, TOUCH } from "./TillUi";
import { SEAT_COLORS, kindsOf } from "./core/seatKinds";
import { SeatIcon } from "./floor/seatIcons";
import { COUNT, countSpots, mainSpot, seams } from "./core/tableFace";
import { vibrate } from "./vibrate";
import { benchesOf, onBench } from "./core/benches";
import { boxOf, furnitureName, joints, planBounds, seatsAround, unitsOf } from "./core/floorPlan";

const HIT = 22;
const RING_MS = 250; // da qui si vede il cerchio
const HOLD_MS = 550; // da qui, muovendo il dito, si portano via i clienti; e non è più un tocco
const MENU_MS = 1250; // il cerchio è pieno
const RING = 46; // px di raggio: si vede attorno al dito
// px di cui il puntatore può muoversi restando fermo: il mouse, un dito, un dito
// che tiene premuto (trema, e la pelle si schiaccia).
const STILL = { mouse: 9, finger: 12, holding: 20 };
const DOUBLE_MS = 260; // quanto si aspetta un secondo tocco prima di dire che era uno solo
const buzz = () => vibrate("tick");
const NEAR = 0.6; // px per cm: da qui in su una persona si prende con il dito
const AROUND = 80; // cm attorno al tavolo ingrandito: le sedie e un po' di sala
const CONTROLS = 68; // px occupati in basso da + e −
const MARGIN = 12; // cm attorno alla sala
const MAX_SCALE = 1.5; // px per cm
const INK = "#1b1b1a";
const FLOOR = "#f1e7d6";

// Colori di stato della sala: fissi (come STATUS), sempre insieme a un disegno
// (Icon) che si capisce senza leggere e senza distinguere i colori.
export const TABLE_LOOK = {
  free: { label: "Liberi", bg: "#fffdf8", line: "#b9a98c", ink: "#4a463e" },
  arriving: { label: "In arrivo", Icon: Clock, bg: "#f8d48a", line: "#b98219", ink: INK },
  toOrder: { label: "Da ordinare", Icon: NotebookPen, bg: "#a35a00", line: "#7a4300", ink: "#fff" },
  served: { label: "Serviti", Icon: Utensils, bg: STATUS.ok, line: "#1c5232", ink: "#fff" },
  bill: { label: "Conto", Icon: Receipt, bg: STATUS.info, line: "#1d4176", ink: "#fff" },
  problem: { label: "Da controllare", bg: STATUS.danger, line: "#7c2015", ink: "#fff" },
};

function Tree({ f, small }) {
  const cx = f.x + f.w / 2;
  const cy = f.y + f.h / 2;
  const r = Math.min(f.w, f.h) / 2;
  const star = (radius, turn) => Array.from({ length: 28 }, (_, i) => {
    const a = (i * Math.PI) / 14 + turn;
    const q = i % 2 ? radius * 0.8 : radius;
    return `${i ? "L" : "M"}${(cx + q * Math.sin(a)).toFixed(1)} ${(cy - q * Math.cos(a)).toFixed(1)}`;
  }).join("");
  return (
    <g>
      <circle cx={cx + 6} cy={cy + 9} r={r * 0.97} fill="#0002" />
      {[[1, "#24593a"], [0.7, "#357a4f"], [0.42, "#4c9a66"]].map(([k, c], i) => <path key={c} d={`${star(r * k, i * 0.2)}Z`} fill={c} />)}
      {!small && [0, 1, 2, 3, 4, 5, 6].map((i) => <circle key={i} cx={cx + r * 0.62 * Math.sin(i * 0.9)} cy={cy - r * 0.62 * Math.cos(i * 0.9)} r={r * 0.09} fill={i % 2 ? "#d8453a" : "#f0c04a"} />)}
    </g>
  );
}

// onPick: si può toccare (e raggiungere da tastiera) come un tavolo.
function Furniture({ f, text, selected, wrong, px, onPick }) {
  const cx = f.x + f.w / 2;
  const cy = f.y + f.h / 2;
  const frame = selected || wrong ? <rect x={f.x} y={f.y} width={f.w} height={f.h} rx="8" fill={wrong ? "#f3b5aa99" : "none"} stroke={wrong ? STATUS.danger : INK} strokeWidth={px(3.5)} strokeDasharray={`${px(8)} ${px(5)}`} /> : null;
  // Un nome più largo del mobile va su un cartellino, se no non si legge.
  const name = (y, size, fill, back) => {
    if (!f.name) return null;
    const w = px(f.name.length * size * 0.62 + 10);
    return <>{w > f.w && <rect x={cx - w / 2} y={y - px(size * 0.75)} width={w} height={px(size * 1.5)} rx={px(5)} fill={back} />}{text(cx, y, f.name, size, fill)}</>;
  };
  let shape;
  if (f.kind === "tree" || f.kind === "plant") shape = <Tree f={f} small={f.kind === "plant"} />;
  else if (["area", "kitchen"].includes(f.kind)) shape = <><rect x={f.x} y={f.y} width={f.w} height={f.h} rx="12" fill="none" stroke="#8d867a" strokeWidth="4" strokeDasharray="14 10" />{text(cx, cy, f.name, 13, "#5d5b57")}</>;
  else if (f.kind === "counter" || f.kind === "furniture") {
    const [body, top] = f.kind === "counter" ? ["#5b4330", "#7a5a40"] : ["#7d6247", "#9a7c5c"];
    const edge = Math.min(34, f.h / 3);
    shape = <><rect x={f.x} y={f.y} width={f.w} height={f.h} rx={Math.min(10, f.h / 4)} fill={body} /><rect x={f.x} y={f.y} width={f.w} height={edge} rx={Math.min(10, edge / 2)} fill={top} />{name(cy + edge / 4, f.kind === "counter" ? 13 : 12, "#fff", body)}</>;
  } else shape = <><rect x={f.x} y={f.y} width={f.w} height={f.h} rx="6" fill="#cfc3ad" stroke="#a3967c" strokeWidth="2" />{name(cy, 11, "#5d5b57", "#e9e1d1")}</>;
  if (!onPick) return <g pointerEvents="none">{shape}{frame}</g>;
  return (
    <g role="button" tabIndex={0} aria-label={`${furnitureName(f)}, arredo`} aria-pressed={Boolean(selected)} style={{ cursor: "pointer" }}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick({ furniture: f.id }); } }}>{shape}{frame}</g>
  );
}

// Uno o più rettangoli attaccati con un contorno solo, senza linee in mezzo.
function Outline({ rects, fill, stroke, width }) {
  const at = (r, grow) => ({ x: r.x - grow, y: r.y - grow, width: r.w + 2 * grow, height: r.h + 2 * grow, rx: 9 });
  return <>{rects.map((r, i) => <rect key={i} {...at(r, width / 2)} fill={stroke} />)}{rects.map((r, i) => <rect key={i} {...at(r, -width / 2)} fill={fill} />)}{rects.length > 1 && rects.map((r, i) => <rect key={i} {...at(r, -width / 2)} rx={0} fill={fill} />)}
    {joints(rects, width / 2).map((r, i) => <rect key={i} x={r.x - 1} y={r.y} width={r.w + 2} height={r.h} fill={fill} />)}</>;
}

// Il cerchio che si riempie attorno al dito mentre si tiene premuto.
function HoldRing({ at }) {
  const r = RING - 5;
  const round = 2 * Math.PI * r;
  return (
    <svg data-testid="hold-ring" aria-hidden="true" width={2 * RING} height={2 * RING} style={{ position: "absolute", left: at[0] - RING, top: at[1] - RING, zIndex: 20, pointerEvents: "none", transform: "rotate(-90deg)" }}>
      <style>{`@keyframes mdpHoldRing { from { stroke-dashoffset: ${round}; } to { stroke-dashoffset: 0; } }`}</style>
      <circle cx={RING} cy={RING} r={r} fill="#fff4" stroke="#fff" strokeWidth="10" />
      <circle cx={RING} cy={RING} r={r} fill="none" stroke={INK} strokeWidth="7" strokeLinecap="round" strokeDasharray={round} style={{ animation: `mdpHoldRing ${MENU_MS - RING_MS}ms linear both` }} />
    </svg>
  );
}

// Una sedia: vuota, con una persona, o con il colore e il disegno di chi è (il
// secondo tipo, per esempio bambino e vegetariano, è il tondino nell'angolo).
function Seat({ s, look, kinds, held, selected }) {
  const [kind, second] = s.taken ? kinds : [];
  const back = kind ? SEAT_COLORS[kind.color].hex : "#e9dcc6";
  return (
    <>
      <rect x={s.x - 17} y={s.y - 17} width="34" height="34" rx="9" fill={back} stroke={kind ? "#fff" : "#8a6239"} strokeWidth="2" />
      {kind && <SeatIcon icon={kind.icon} x={s.x - 12} y={s.y - 12} width={24} height={24} color="#fff" strokeWidth={2.4} />}
      {!kind && s.taken && <circle cx={s.x} cy={s.y} r={held ? 19 : 13} fill={held ? INK : look.line} stroke="#fff" strokeWidth="3" />}
      {second && <g><circle cx={s.x + 14} cy={s.y - 14} r="10" fill={SEAT_COLORS[second.color].hex} stroke="#fff" strokeWidth="2" /><SeatIcon icon={second.icon} x={s.x + 7.5} y={s.y - 20.5} width={13} height={13} color="#fff" strokeWidth={2.6} /></g>}
      {(selected || (held && (kind || !s.taken))) && <rect x={s.x - 22} y={s.y - 22} width="44" height="44" rx="12" fill="none" stroke={INK} strokeWidth="4" />}
    </>
  );
}
// Chi siede su una panca: niente sedia, solo la persona; un posto vuoto è un cerchietto.
function BenchSeat({ s, look, kinds, held, selected }) {
  if (kinds.length > 0 || held || selected) return <Seat s={s} look={look} kinds={kinds} held={held} selected={selected} />;
  return <circle cx={s.x} cy={s.y} r={s.taken ? 13 : 9} fill={s.taken ? look.line : "#e9dcc6"} stroke={s.taken ? "#fff" : "#8a6239"} strokeWidth={s.taken ? 3 : 2} />;
}
// Una panca. onPick: si tocca e si raggiunge da tastiera, come un tavolo.
function Bench({ b, selected, wrong, px, onPick }) {
  const act = onPick && { role: "button", tabIndex: 0, "aria-label": b.table ? `Panca al tavolo ${b.table}` : "Panca staccata", "aria-pressed": selected, style: { cursor: "grab" }, onKeyDown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick({ bench: b.id }); } } };
  return (
    <g data-testid="bench" {...act} {...(onPick ? null : { "aria-hidden": true, pointerEvents: "none" })}>
      <rect x={b.x} y={b.y} width={b.w} height={b.h} rx="6" fill={wrong ? "#f3b5aa" : "#b98a5a"} stroke={wrong ? STATUS.danger : selected ? INK : "#7a5230"} strokeWidth={wrong || selected ? px(4) : 3} />
    </g>
  );
}
const seatLabel = (s, kinds) => (s.taken ? ["Persona", ...kinds.map((k) => k.name)].join(", ") : "Sedia vuota");

// Cosa c'è scritto su un tavolo, dall'alto: numero e persone, il nome, l'orario,
// e quanti bambini, celiaci… (il colore e il disegno della loro sedia). Se non ci
// sta tutto restano le righe più importanti (`rank`), nello stesso ordine.
const LINE_GAP = 4;
const wide = (value, size) => String(value).length * size * 0.62;
function nameLines(name, room) {
  if (name.length <= room) return [name];
  const cut = name.lastIndexOf(" ", room);
  const at = cut > 2 ? cut : room;
  const rest = name.slice(at).trim();
  return [name.slice(0, at).replace(/[ ,]+$/, ""), rest.length > room ? `${rest.slice(0, room - 1)}…` : rest];
}
function TableText({ unit, info, k, px, text }) {
  const { number, tables, seats } = unit;
  const look = TABLE_LOOK[info.status] || TABLE_LOOK.free;
  const each = info.guests > 0 && tables.length > 1; // quanti a ogni tavolo di un tavolo unito
  const { x: cx, y: cy, w: wPx, h: hPx } = mainSpot(unit, k, each);
  const f = Math.min(1.4, Math.max(1, k / 0.6));
  // Un pezzo: { w, draw(x, y) } con x il suo bordo sinistro, tutto in px dal centro.
  const words = (value, size, weight = 700) => ({ w: wide(value, size), draw: (x, y) => text(cx + px(x + wide(value, size) / 2), y, value, size, look.ink, weight) });
  const icon = 13 * f;
  const people = info.guests > 0 && { w: icon + 3 + wide(info.guests, 14 * f), draw: (x, y) => <><Users x={cx + px(x)} y={y - px(icon / 2)} width={px(icon)} height={px(icon)} color={look.ink} strokeWidth={2.6} />{text(cx + px(x + icon + 3 + wide(info.guests, 14 * f) / 2), y, info.guests, 14 * f, look.ink, 800)}</> };
  const chip = (kind) => {
    const w = icon + 6 + (kind.count ? 3 + wide(kind.count, 12 * f) : 0);
    return { w, draw: (x, y) => <><rect x={cx + px(x)} y={y - px(icon / 2 + 2)} width={px(w)} height={px(icon + 4)} rx={px(5)} fill={SEAT_COLORS[kind.color].hex} stroke="#fff" strokeWidth={px(1)} /><SeatIcon icon={kind.icon} x={cx + px(x + 3)} y={y - px(icon / 2)} width={px(icon)} height={px(icon)} color="#fff" strokeWidth={2.4} />{kind.count > 0 && text(cx + px(x + icon + 5 + wide(kind.count, 12 * f) / 2), y, kind.count, 12 * f, "#fff", 800)}</> };
  };
  const SPACE = 5;
  const lengthOf = (parts) => parts.reduce((s, p) => s + p.w, 0) + SPACE * (parts.length - 1);
  const fitsIn = (parts) => lengthOf(parts) <= wPx - 6;
  const lines = [];
  const add = (parts, size, rank) => lines.push({ parts, size, rank });
  const title = words(number, 19 * f, 800);
  if (people && fitsIn([title, people])) add([title, people], 19 * f, 0);
  else { add([title], 19 * f, 0); if (people) add([people], 14 * f, 1); }
  const [first, second] = info.name ? nameLines(info.name, Math.max(11, Math.floor((wPx - 8) / (12 * f * 0.62)))) : [];
  if (first) add([words(first, 12 * f)], 12 * f, 2);
  if (second) add([words(second, 12 * f)], 12 * f, 50);
  for (const extra of [info.detail, info.time]) if (extra && wide(extra, 11.5 * f) <= wPx) add([words(extra, 11.5 * f, 600)], 11.5 * f, 40);
  let row = [];
  const chips = [];
  for (const one of (info.summary || []).map(chip)) { if (row.length > 0 && !fitsIn([...row, one])) { chips.push(row); row = []; } row.push(one); }
  if (row.length > 0) chips.push(row);
  chips.forEach((parts, i) => add(parts, icon + 4, 3 + i));

  const tall = (list, between) => list.reduce((s, l) => s + l.size, 0) + between * (list.length - 1);
  const gap = tall(lines, LINE_GAP) <= hPx - 2 ? LINE_GAP : Math.min(LINE_GAP, 2); // se non ci sta tutto, righe più vicine prima di toglierne
  const height = (list) => tall(list, gap);
  const kept = [];
  for (const line of [...lines].sort((a, b) => a.rank - b.rank)) if (kept.length === 0 || height([...kept, line]) <= hPx - 2) kept.push(line);
  const shown = lines.filter((l) => kept.includes(l));
  let y = cy - px(height(shown) / 2);
  const spots = each ? countSpots(tables, { x: cx, y: cy, w: Math.max(...shown.map((l) => lengthOf(l.parts) + 10)), h: height(shown) }, k) : [];
  const main = shown.map(({ parts, size }, i) => {
    const at = y + px(size / 2);
    y += px(size + gap);
    const w = lengthOf(parts);
    let x = -w / 2;
    return (
      <g key={i}>
        {w > wPx - 2 && <rect x={cx - px(w / 2 + 5)} y={at - px(size * 0.7)} width={px(w + 10)} height={px(size * 1.4)} rx={px(5)} fill={look.bg} stroke={look.line} strokeWidth={px(1)} />}
        {parts.map((p, j) => { const left = x; x += p.w + SPACE; return <g key={j}>{p.draw(left, at)}</g>; })}
      </g>
    );
  });
  return (
    <>
      {each && seams(tables).map((s, i) => <line key={i} {...s} stroke={look.line} strokeWidth={px(2)} />)}
      {main}
      {spots.map((s) => (
        <g key={s.number} data-testid={`people-at-${s.number}`}>
          <rect x={s.x - px(COUNT.w / 2)} y={s.y - px(COUNT.h / 2)} width={px(COUNT.w)} height={px(COUNT.h)} rx={px(COUNT.h / 2)} fill="#fff" stroke={look.line} strokeWidth={px(1)} />
          {text(s.x, s.y, seats.filter((seat) => seat.taken && seat.table === s.number).length, 12, INK, 800)}
        </g>
      ))}
    </>
  );
}

/**
 * plan        pianta da disegnare
 * infoOf(n)   { status, name, detail, guests, summary, time, people, label, alert, dim, selected, lead, unit }
 *             guests: quante persone; summary: quanti di ogni tipo (core/seatKinds.js > guestSummary)
 *             unit: i numeri che insieme sono un tavolo solo (il primo si legge)
 * links       [[numeri]] tavoli separati di uno stesso gruppo, legati da una linea
 * draggable   true, o (target) => booleano: cosa si trascina
 * pickOnly    id del solo arredo che si può prendere (mentre lo si modifica)
 * onMove(target, dx, dy, snapCm) → { plan, ok }: la pianta mentre si trascina
 * onDrop(target, { plan, ok }), onTap(target | null)
 *   target: { table: il numero che si legge, person: quale, se se ne è presa una } | { furniture } | { bench }
 *   Con person, onMove dà anche seat: { x, y }, dove si siederebbe
 * benches     le panche si prendono: quelle staccate sempre, quelle ai tavoli da abbastanza vicino
 *             (da lontano, se no, spostando un tavolo si porterebbe via la panca); "always": anche da lontano · selectedBench: id
 * people      le persone si trascinano, da abbastanza vicino
 * peopleAt    numero del tavolo di cui si sistemano persone e sedie: si ingrandisce,
 *             e si prendono (o si toccano) solo loro, anche le sedie vuote
 * kinds       i tipi di ospite (core/seatKinds.js) · selectedSeat: { x, y } di una sedia
 * onHold(target)  premuto finché il cerchio si riempie, senza muoversi (o tasto destro del mouse)
 * onDouble(target)  due tocchi di fila (senza, il tocco singolo non aspetta)
 * canLift(target), onLift(target, punto), onCarry(punto, sopra), onCarryEnd(sopra | null)
 *             tenere premuto e trascinare: chi è seduto lì, non il tavolo
 * highlight   numero del tavolo su cui si sta per lasciare qualcuno
 * apiRef      riceve { pointOf(evento), tableAt(punto) }, per chi trascina da fuori, e
 *             rectOf(numero): dov'è un tavolo nel riquadro, in px
 * onMove può dare anche link: [numeri] che lasciando si unirebbero
 * loading     i dati non sono ancora tutti qui (chi chiama non fa trascinare)
 * zoomButtons     + e − (sul telefono bastano due dita)
 */
export default function FloorMap({ plan, infoOf, links = [], draggable = false, pickFurniture = false, pickOnly = null, selectedFurniture = null, benches = false, selectedBench = null, onMove, onDrop, onTap, onHold, onDouble, canLift, onLift, onCarry, onCarryEnd, people = false, peopleAt = null, kinds = [], selectedSeat = null, highlight = null, apiRef, zoomButtons = true, loading = false, focus = [], insetBottom = 0, insetLeft = 0, label = "Piantina della sala" }) {
  const boxRef = useRef(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState({ x: 0, y: 0, k: null }); // k null = tutta la sala
  const [preview, setPreview] = useState(null); // { plan, ok, target } mentre si trascina
  const [pressed, setPressed] = useState(null); // il tavolo sotto il dito: si vede subito che ha sentito
  const [ring, setRing] = useState(null); // dove si tiene premuto, mentre il cerchio si riempie
  const shown = preview?.plan || plan;

  const units = unitsOf(shown, (n) => infoOf(n).unit)
    .map((u) => ({ ...u, seats: seatsAround(shown, u.tables, u.tables.reduce((s, t) => s + (infoOf(t.number).people || 0), 0), infoOf(u.number).marks) }));
  const benchesShown = benchesOf(shown);
  const bounds = useMemo(() => planBounds(plan, MARGIN), [plan]);

  useLayoutEffect(() => {
    const el = boxRef.current;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const whole = size.w ? Math.min(size.w / bounds.w, size.h / bounds.h) : 0.4;
  // Tutta la larghezza della sala (il resto si scorre), senza esagerare sugli schermi larghi.
  const fit = size.w ? Math.min(size.w / bounds.w, Math.max(whole, 0.62)) : 0.4;
  const minK = Math.min(whole, fit);
  const clamp = (v) => {
    const k = Math.min(MAX_SCALE, Math.max(minK, v.k ?? fit));
    const vw = size.w / k;
    const vh = size.h / k;
    const pad = (insetBottom + CONTROLS) / k; // fino a scoprire ciò che sta sotto + e −
    const slide = (pos, start, length, seen) => Math.min(start + length - seen, Math.max(start, pos));
    // Se ci sta tutta: centrata in orizzontale, ma ferma in alto, così non salta quando il pannello sotto cambia altezza.
    return {
      k,
      x: vw >= bounds.w ? bounds.x - (vw - bounds.w) / 2 : slide(v.x, bounds.x, bounds.w, vw),
      y: vh >= bounds.h + pad ? bounds.y : slide(v.y, bounds.y, bounds.h + pad, vh),
    };
  };
  const v = clamp(view);
  const { k } = v;
  const zoomed = Math.abs(k - fit) > 0.02;

  const latest = useRef(null);
  latest.current = { v, k, plan, size, clamp, onTap, onHold, units, benches: benchesShown };

  const zoomAt = (nextK, sx, sy) => {
    const { v: cur, clamp: c } = latest.current;
    const limited = c({ ...cur, k: nextK }).k;
    setView({ k: limited, x: cur.x + sx / cur.k - sx / limited, y: cur.y + sy / cur.k - sy / limited });
  };

  // I tavoli (o l'arredo) scelti restano in vista sopra il pannello in basso.
  const inFocus = [...plan.tables.filter((t) => focus.includes(t.number)), ...plan.furniture.filter((f) => f.id === selectedFurniture)];
  const top = Math.min(...inFocus.map((r) => r.y));
  const bottom = Math.max(...inFocus.map((r) => r.y + r.h));
  useEffect(() => {
    if (inFocus.length === 0 || !size.h) return;
    const { v: cur } = latest.current;
    const seen = (size.h - insetBottom - CONTROLS) / cur.k; // non sotto + e −: lì non si può prendere
    const above = 14 / cur.k; // il disegno dello stato sporge sopra
    if (top - above < cur.y || bottom - top + above > seen) setView({ ...cur, y: top - above });
    else if (bottom + 10 > cur.y + seen) setView({ ...cur, y: bottom + 10 - seen });
  }, [focus.join(), selectedFurniture, insetBottom, size.h]); // eslint-disable-line react-hooks/exhaustive-deps

  // Le persone di un tavolo: si ingrandisce lui, e finito si torna a tutta la sala.
  const wasNear = useRef(false);
  useEffect(() => {
    const unit = units.find((u) => u.number === peopleAt);
    if (unit && size.w) {
      const box = boxOf(unit.tables);
      const near = Math.min(size.w / (box.w + 2 * AROUND), size.h / (box.h + 2 * AROUND), MAX_SCALE);
      setView({ k: near, x: box.x + box.w / 2 - size.w / near / 2, y: box.y + box.h / 2 - size.h / near / 2 });
      wasNear.current = true;
    } else if (!peopleAt && wasNear.current) {
      wasNear.current = false;
      setView({ x: 0, y: 0, k: null });
    }
  }, [peopleAt, size.w, size.h]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---- gesti ---- */
  const pointers = useRef(new Map());
  const gesture = useRef(null);
  // Punto in px CSS del riquadro: anche con lo zoom dell'app (displayZoom.js).
  const local = (e) => {
    const r = boxRef.current.getBoundingClientRect();
    const z = r.width / (latest.current.size.w || r.width);
    return [(e.clientX - r.left) / z, (e.clientY - r.top) / z];
  };
  const benchUnder = (x, y, margin = 4) => latest.current.benches.find((b) => x > b.x - margin && x < b.x + b.w + margin && y > b.y - margin && y < b.y + b.h + margin);
  const pick = ([sx, sy]) => {
    const { v: cur, plan: p, units: all } = latest.current;
    const x = cur.x + sx / cur.k;
    const y = cur.y + sy / cur.k;
    if (peopleAt || (people && cur.k >= NEAR && !p.tables.some((t) => x > t.x && x < t.x + t.w && y > t.y && y < t.y + t.h))) {
      const reach = Math.max(18, (peopleAt ? HIT : 12) / cur.k);
      const inReach = (c) => c.d <= (onBench(latest.current.benches, c.seat) ? Math.min(reach, 20) : reach); // tra una persona e l'altra si prende la panca
      const [closest] = all.filter((u) => !peopleAt || u.number === peopleAt)
        .flatMap((u) => u.seats.flatMap((s, person) => (s.taken || peopleAt ? [{ table: u.number, person, seat: s, d: Math.hypot(s.x - x, s.y - y) }] : [])))
        .sort((a, b) => a.d - b.d);
      if (closest && inReach(closest)) return { table: closest.table, person: closest.person };
      const bench = peopleAt && benches && benchUnder(x, y);
      if (peopleAt) return bench ? { bench: bench.id } : null;
    }
    const nearest = (list) => list.reduce((best, r) => {
      const d = Math.hypot(Math.max(r.x - x, 0, x - r.x - r.w), Math.max(r.y - y, 0, y - r.y - r.h));
      return d <= HIT / cur.k && (!best || d < best.d) ? { r, d } : best;
    }, null);
    const near = benches && !pickOnly && (benchUnder(x, y) || benchUnder(x, y, 12 / cur.k));
    if (near && (benches === "always" || cur.k >= NEAR || !near.table) && !p.tables.some((t) => x > t.x && x < t.x + t.w && y > t.y && y < t.y + t.h)) return { bench: near.id };
    const table = pickOnly ? null : nearest(p.tables);
    const item = pickFurniture ? nearest(p.furniture.filter((f) => !pickOnly || f.id === pickOnly)) : null;
    if (item && (!table || item.d < table.d)) return { furniture: item.r.id };
    return table ? { table: latest.current.units.find((u) => u.tables.some((t) => t.number === table.r.number)).number } : null;
  };
  const tableAt = ([x, y]) => {
    const { size: box } = latest.current;
    const target = x < 0 || y < 0 || x > box.w || y > box.h ? null : pick([x, y]);
    return target?.table ? target : null;
  };
  const rectOf = (number) => {
    const { v: cur, units: all } = latest.current;
    const unit = all.find((u) => u.tables.some((t) => t.number === number));
    const box = unit && boxOf(unit.tables);
    return box && { x: (box.x - cur.x) * cur.k, y: (box.y - cur.y) * cur.k, w: box.w * cur.k, h: box.h * cur.k };
  };
  useLayoutEffect(() => { if (apiRef) apiRef.current = { pointOf: local, tableAt, rectOf }; });
  const holdTimers = useRef([]);
  const stopHold = () => { holdTimers.current.forEach(clearTimeout); holdTimers.current = []; setRing(null); };
  const tapTimer = useRef(null);
  const lastTap = useRef(null); // { key, at } mentre si aspetta il secondo tocco
  useEffect(() => () => { holdTimers.current.forEach(clearTimeout); clearTimeout(tapTimer.current); }, []);
  const cancelDrag = () => {
    stopHold();
    if (gesture.current?.lifted) onCarryEnd(null);
    gesture.current = null;
    setPreview(null);
    setPressed(null);
  };
  const keyOf = (target) => (target ? target.furniture || target.bench || `t${target.table}` : "floor");
  const tapped = (g) => {
    if (g.second) {
      if (g.target) { buzz(); onDouble(g.target); } else if (zoomed) setView({ x: 0, y: 0, k: null });
      else zoomAt(latest.current.k * 2, ...g.at);
      return;
    }
    // Un arredo prima si sceglie, e subito; solo dopo, due tocchi lo girano.
    if (!onDouble || (g.target?.furniture && g.target.furniture !== selectedFurniture)) { onTap?.(g.target); return; }
    lastTap.current = { key: keyOf(g.target), at: g.at };
    setPressed(g.target?.table || null);
    tapTimer.current = setTimeout(() => { lastTap.current = null; setPressed(null); latest.current.onTap?.(g.target); }, DOUBLE_MS);
  };
  const grabs = (target) => target?.person >= 0 || Boolean(target) && (typeof draggable === "function" ? draggable(target) : draggable);

  const onPointerDown = (e) => {
    if (e.button > 0 || e.target.closest("[data-map-control]")) return;
    boxRef.current.setPointerCapture?.(e.pointerId);
    if (e.isPrimary) pointers.current.clear(); // primo dito: uno rimasto da prima è un rilascio mai arrivato
    pointers.current.set(e.pointerId, local(e));
    clearTimeout(tapTimer.current);
    const last = lastTap.current;
    lastTap.current = null;
    if (pointers.current.size === 2) {
      cancelDrag();
      const [a, b] = [...pointers.current.values()];
      gesture.current = { pinch: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, k: latest.current.k };
    } else if (pointers.current.size === 1) {
      const at = local(e);
      gesture.current = { at, from: latest.current.v, target: pick(at), moved: false };
      const g = gesture.current;
      g.second = Boolean(last) && last.key === keyOf(g.target) && Math.hypot(at[0] - last.at[0], at[1] - last.at[1]) < 40;
      setPressed(g.target?.table || null);
      if (onHold && g.target?.table) {
        const later = (ms, then) => holdTimers.current.push(setTimeout(() => { if (gesture.current === g && !g.moved) then(); }, ms));
        later(RING_MS, () => { g.holding = true; setRing(at); });
        later(HOLD_MS, () => { g.held = true; if (canLift?.(g.target)) { g.lifted = true; onLift(g.target, at); } });
        later(MENU_MS, () => { buzz(); cancelDrag(); latest.current.onHold?.({ table: g.target.table }); });
      }
    }
  };
  const onPointerMove = (e) => {
    const g = gesture.current;
    if (!g || !pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, local(e));
    if (g.pinch) {
      if (pointers.current.size < 2) return;
      const [a, b] = [...pointers.current.values()];
      zoomAt((g.k * Math.hypot(a[0] - b[0], a[1] - b[1])) / g.pinch, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      return;
    }
    const [x, y] = local(e);
    const dx = x - g.at[0];
    const dy = y - g.at[1];
    const still = e.pointerType === "mouse" ? STILL.mouse : g.holding ? STILL.holding : STILL.finger;
    if (!g.moved && Math.hypot(dx, dy) < still) return;
    g.moved = true;
    stopHold();
    if (g.lifted) { g.over = tableAt([x, y]); onCarry([x, y], g.over); return; }
    if (grabs(g.target)) {
      g.result = onMove(g.target, dx / k, dy / k, Math.min(35, 15 / k));
      const link = (g.result.ok && g.result.link?.join()) || "";
      if (link && link !== g.link) buzz(); // la calamita ha preso
      g.link = link;
      setPreview({ ...g.result, target: g.target });
    } else setView({ k: g.from.k, x: g.from.x - dx / g.from.k, y: g.from.y - dy / g.from.k });
  };
  const onPointerEnd = (e) => {
    if (!pointers.current.delete(e.pointerId)) return;
    const g = gesture.current;
    if (g?.pinch) { if (pointers.current.size === 0) gesture.current = null; return; }
    const dropped = g?.lifted && g.moved && e.type !== "pointercancel";
    if (dropped) { g.lifted = false; onCarryEnd(g.over || null); }
    cancelDrag();
    if (!g || dropped || e.type === "pointercancel") return;
    if (g.result) onDrop(g.target, g.result);
    else if (!g.moved && !g.held) tapped(g); // lasciato prima che il cerchio fosse pieno: niente
  };
  // Il tasto destro del mouse apre la stessa tendina; il tocco lungo del telefono non deve aprire quella del browser.
  const onContextMenu = (e) => {
    e.preventDefault();
    const target = e.nativeEvent.pointerType === "mouse" ? tableAt(local(e)) : null;
    if (target && onHold) { cancelDrag(); onHold({ table: target.table }); }
  };
  useEffect(() => {
    const el = boxRef.current;
    const onWheel = (e) => { e.preventDefault(); zoomAt(latest.current.k * Math.exp(-e.deltaY * 0.002), ...local(e)); };
    // Safari su iPhone, tenendo premuto, sceglie il testo vicino e si prende il
    // tocco: la piantina glielo toglie. I pulsanti sopra la mappa restano normali.
    const onTouchStart = (e) => { if (!e.target.closest("[data-map-control]")) e.preventDefault(); };
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("touchstart", onTouchStart, { passive: false });
    return () => { el.removeEventListener("wheel", onWheel); el.removeEventListener("touchstart", onTouchStart); };
  }, []);  

  /* ---- disegno ---- */
  const px = (value) => value / k;
  const text = (x, y, value, fontPx, fill, weight = 700) => (
    <text x={x} y={y} fontSize={px(fontPx)} fontWeight={weight} fill={fill} textAnchor="middle" dominantBaseline="central" pointerEvents="none">{value}</text>
  );
  const wrong = preview && !preview.ok ? preview : null;
  const infos = new Map(shown.tables.map((t) => [t.number, infoOf(t.number)]));
  const button = { minWidth: TOUCH, height: TOUCH, borderRadius: 14, border: "none", background: "#fff", color: INK, boxShadow: "0 2px 8px rgba(0,0,0,.22)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", fontFamily: FONT, fontSize: 14, fontWeight: 700 };

  return (
    <div ref={boxRef} data-testid="floor-map" aria-busy={loading} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerEnd} onPointerCancel={onPointerEnd} onContextMenu={onContextMenu}
      style={{ position: "relative", flex: 1, minHeight: 0, minWidth: 0, overflow: "hidden", background: "#dcd8ce", touchAction: "none", userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none" }}>
      <svg role="group" aria-label={label} width="100%" height="100%" style={{ display: "block", position: "absolute", inset: 0, fontFamily: FONT }}>
        <style>{"[data-testid=floor-map] g:focus:not(:focus-visible) { outline: none; }"}</style>
        <defs>
          <pattern id="mdp-floor" width="100" height="100" patternUnits="userSpaceOnUse"><rect width="100" height="100" fill={FLOOR} /><path d="M100 0H0V100" fill="none" stroke="#e4d6bf" strokeWidth="2" /></pattern>
        </defs>
        {/* Non viewBox: cambiando altezza al riquadro ridisegnerebbe la sala spostata per un istante. */}
        <g transform={`scale(${k}) translate(${-v.x} ${-v.y})`}>
        <path d={`M${shown.walls.map((p) => p.join(" ")).join("L")}Z`} fill="url(#mdp-floor)" stroke="#4a433a" strokeWidth="16" strokeLinejoin="round" paintOrder="stroke" />
        {shown.furniture.map((f) => <Furniture key={f.id} f={f} text={text} px={px} selected={selectedFurniture === f.id} wrong={wrong?.target.furniture === f.id}
          onPick={pickFurniture && (!pickOnly || pickOnly === f.id) ? onTap : null} />)}
        {benchesShown.map((b) => <Bench key={b.id} b={b} px={px} selected={selectedBench === b.id || preview?.target.bench === b.id} wrong={wrong?.target.bench === b.id}
          onPick={benches && (benches === "always" || !b.table || k >= NEAR || Boolean(peopleAt)) ? onTap : null} />)}
        {units.map(({ number, seats }) => {
          const info = infos.get(number);
          const look = TABLE_LOOK[info.status] || TABLE_LOOK.free;
          return (
            <g key={number} opacity={info.dim ? 0.28 : 1} pointerEvents="none">
              {seats.map((s, i) => {
                const here = (p) => Boolean(p) && s.x === p.x && s.y === p.y;
                const who = kindsOf(kinds, s.mark);
                const selected = peopleAt === number && here(selectedSeat);
                const Place = onBench(benchesShown, s) ? BenchSeat : Seat;
                const pick = () => onTap?.({ table: number, person: i });
                return (
                  <g key={i} {...(peopleAt === number ? { role: "button", tabIndex: 0, "aria-label": seatLabel(s, who), "aria-pressed": selected, onKeyDown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } } } : null)}>
                    <Place s={s} look={look} kinds={who} held={preview?.target.table === number && here(preview.seat)} selected={selected} />
                  </g>
                );
              })}
            </g>
          );
        })}
        {units.map(({ number, tables }) => {
          const info = infos.get(number);
          const look = TABLE_LOOK[info.status] || TABLE_LOOK.free;
          const bad = wrong?.target.table === number;
          const lit = highlight === number || pressed === number || info.selected;
          return (
            <g key={number} role="button" tabIndex={0} aria-label={info.label} aria-pressed={Boolean(info.selected)} opacity={info.dim ? 0.28 : 1}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onTap?.({ table: number }); } }} style={{ cursor: draggable ? "grab" : "pointer" }}>
              {tables.map((t) => <rect key={t.number} x={t.x + 4} y={t.y + 7} width={t.w} height={t.h} rx="9" fill="#0003" />)}
              <Outline rects={tables} fill={bad ? "#f3b5aa" : look.bg} stroke={bad ? STATUS.danger : lit ? INK : look.line} width={px(bad || lit ? 4 : 1.5)} />
            </g>
          );
        })}
        {links.map((g) => {
          const list = shown.tables.filter((t) => g.includes(t.number));
          return list.length > 1 && <path key={g.join()} d={`M${list.map((t) => `${t.x + t.w / 2} ${t.y + t.h / 2}`).join("L")}`} fill="none" stroke={INK} strokeWidth={px(2.5)} strokeDasharray={`${px(7)} ${px(5)}`} pointerEvents="none" />;
        })}
        {/* Lasciando adesso si uniscono: si vede prima di alzare il dito. */}
        {preview?.ok && shown.tables.filter((t) => preview.link?.includes(t.number)).map((t) => <rect key={t.number} data-testid="link" x={t.x - 2} y={t.y - 2} width={t.w + 4} height={t.h + 4} rx="11" fill="none" stroke={STATUS.ok} strokeWidth={px(5)} pointerEvents="none" />)}
        {units.map((unit) => {
          const { number, face: t } = unit;
          const info = infos.get(number);
          const look = TABLE_LOOK[info.status] || TABLE_LOOK.free;
          return (
            <g key={number} opacity={info.dim ? 0.28 : 1} pointerEvents="none" aria-hidden="true">
              <TableText unit={unit} info={info} k={k} px={px} text={text} />
              {info.alert && <g><circle cx={t.x + t.w} cy={t.y} r={px(10)} fill={STATUS.danger} stroke="#fff" strokeWidth={px(2)} />{text(t.x + t.w, t.y, "!", 13, "#fff", 800)}</g>}
              {look.Icon && info.lead && (() => { // sempre dentro il riquadro, anche per un tavolo contro il muro
                const [x, y] = [Math.max(t.x, v.x + px(13)), Math.max(t.y, v.y + px(13))];
                return <g><circle cx={x} cy={y} r={px(11)} fill="#fff" stroke={look.line} strokeWidth={px(1.5)} /><look.Icon x={x - px(7)} y={y - px(7)} width={px(14)} height={px(14)} color={INK} strokeWidth={2.4} /></g>;
              })()}
            </g>
          );
        })}
        </g>
      </svg>
      {ring && <HoldRing at={ring} />}
      {zoomed && <button data-map-control type="button" className="mdp-btn" aria-label="Tutta la sala" title="Tutta la sala" onClick={() => setView({ x: 0, y: 0, k: null })} style={{ ...button, position: "absolute", top: 8, left: 8 + insetLeft }}><Maximize2 size={21} /></button>}
      {zoomButtons && (
        <div data-map-control style={{ position: "absolute", left: 10 + insetLeft, bottom: 10 + insetBottom, display: "flex", gap: 6 }}>
          <button type="button" className="mdp-btn" aria-label="Ingrandisci la piantina" onClick={() => zoomAt(k * 1.5, size.w / 2, (size.h - insetBottom) / 2)} style={button}><Plus size={22} /></button>
          <button type="button" className="mdp-btn" aria-label="Riduci la piantina" onClick={() => zoomAt(k / 1.5, size.w / 2, (size.h - insetBottom) / 2)} style={button}><Minus size={22} /></button>
        </div>
      )}
    </div>
  );
}
