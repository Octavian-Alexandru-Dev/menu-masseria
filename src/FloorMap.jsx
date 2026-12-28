// La sala vista dall'alto e in scala: disegna una pianta (core/floorPlan.js) e
// gestisce i gesti. Non sa nulla di prenotazioni né di Firestore: riceve già
// pronto cosa scrivere su ogni tavolo e riferisce cosa è stato toccato o
// trascinato. Usata dai Tavoli (FloorScreen.jsx) e dalle Impostazioni
// (RoomEditor.jsx).
//
// Gesti: un dito sposta la vista — o il tavolo, se `draggable` —, due dita (o
// +/−, o la rotella) ingrandiscono. Un tocco prende il tavolo più vicino entro
// HIT px: a sala intera, su un telefono, un tavolo è alto meno di un dito.
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { FONT, STATUS, TOUCH } from "./TillUi";
import { furnitureName, furnitureOf } from "./core/floorPlan";

const HIT = 22;
const CONTROLS = 68; // px occupati in basso da + e −
const MARGIN = 12; // cm attorno alla sala
const MAX_SCALE = 1.5; // px per cm
const INK = "#1b1b1a";
const FLOOR = "#f1e7d6";

// Colori di stato della sala: fissi (come STATUS), sempre insieme a un testo.
export const TABLE_LOOK = {
  free: { label: "Liberi", bg: "#fffdf8", line: "#b9a98c", ink: "#4a463e" },
  arriving: { label: "In arrivo", bg: "#f8d48a", line: "#b98219", ink: INK },
  toOrder: { label: "Da ordinare", bg: "#a35a00", line: "#7a4300", ink: "#fff" },
  served: { label: "Serviti", bg: STATUS.ok, line: "#1c5232", ink: "#fff" },
  bill: { label: "Conto", bg: STATUS.info, line: "#1d4176", ink: "#fff" },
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
  else if (f.kind === "area") shape = <><rect x={f.x} y={f.y} width={f.w} height={f.h} rx="12" fill="none" stroke="#8d867a" strokeWidth="4" strokeDasharray="14 10" />{text(cx, cy, f.name, 13, "#5d5b57")}</>;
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

// Cosa c'è scritto su un tavolo: da lontano numero e nome, da vicino anche
// persone e orario.
function TableText({ t, info, k, px, text }) {
  const look = TABLE_LOOK[info.status] || TABLE_LOOK.free;
  const cx = t.x + t.w / 2;
  const cy = t.y + t.h / 2;
  const wPx = t.w * k;
  const hPx = t.h * k;
  const f = Math.min(1.4, Math.max(1, k / 0.6));
  const line = (y, value, size, weight = 700) => {
    const w = String(value).length * size * 0.62 + 10;
    return (
      <g key={`${y}${value}`}>
        {w > wPx + 2 && <rect x={cx - px(w) / 2} y={y - px(size * 0.75)} width={px(w)} height={px(size * 1.5)} rx={px(5)} fill={look.bg} stroke={look.line} strokeWidth={px(1)} />}
        {text(cx, y, value, size, look.ink, weight)}
      </g>
    );
  };
  const lines = [[String(t.number), 19 * f, 800]];
  if (info.name) lines.push([info.name.length > 11 ? `${info.name.slice(0, 10)}…` : info.name, 12 * f, 700]);
  // Persone e orario solo se ci stanno: da lontano basta il nome (e i pallini).
  for (const extra of [info.detail, info.time]) if (extra && extra.length * 11.5 * f * 0.62 + 8 <= wPx) lines.push([extra, 11.5 * f, 600]);
  // Tante righe quante ce ne stanno in altezza, mai sotto una misura leggibile.
  const gap = 3;
  let shown = lines.length;
  const height = (n) => lines.slice(0, n).reduce((s, l) => s + l[1], 0) + gap * (n - 1);
  while (shown > 1 && height(shown) > hPx - 2) shown -= 1;
  let y = cy - px(height(shown) / 2);
  return lines.slice(0, shown).map(([value, size, weight]) => {
    const at = y + px(size / 2);
    y += px(size + gap);
    return line(at, value, size, weight);
  });
}

/**
 * plan        pianta da disegnare
 * infoOf(n)   { status, name, detail, time, people, label, alert, dim, selected, badge }
 * groups      [[numeri]] tavoli uniti, con un contorno solo
 * draggable   trascina i tavoli (e gli arredi, con pickFurniture)
 * pickOnly    id del solo arredo che si può prendere (mentre lo si modifica)
 * onMove(target, dx, dy, snapCm) → { plan, ok }: la pianta mentre si trascina
 * onDrop(target, { plan, ok }), onTap(target | null)
 *   target: { table } | { furniture }
 */
export default function FloorMap({ plan, infoOf, groups = [], draggable = false, pickFurniture = false, pickOnly = null, selectedFurniture = null, onMove, onDrop, onTap, focus = null, insetBottom = 0, insetLeft = 0, label = "Piantina della sala" }) {
  const boxRef = useRef(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState({ x: 0, y: 0, k: null }); // k null = tutta la sala
  const [preview, setPreview] = useState(null); // { plan, ok, target } mentre si trascina
  const shown = preview?.plan || plan;

  const bounds = useMemo(() => {
    const xs = [0, plan.width, ...plan.furniture.flatMap((f) => [f.x, f.x + f.w])];
    const ys = [0, plan.height, ...plan.furniture.flatMap((f) => [f.y, f.y + f.h])];
    const x = Math.min(...xs) - MARGIN;
    const y = Math.min(...ys) - MARGIN;
    return { x, y, w: Math.max(...xs) + MARGIN - x, h: Math.max(...ys) + MARGIN - y };
  }, [plan]);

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
  latest.current = { v, k, plan, size, clamp };

  const zoomAt = (nextK, sx, sy) => {
    const { v: cur, clamp: c } = latest.current;
    const limited = c({ ...cur, k: nextK }).k;
    setView({ k: limited, x: cur.x + sx / cur.k - sx / limited, y: cur.y + sy / cur.k - sy / limited });
  };

  // Il tavolo (o l'arredo) scelto resta in vista sopra il pannello in basso.
  const focused = plan.tables.find((t) => t.number === focus) || plan.furniture.find((f) => f.id === selectedFurniture) || null;
  useEffect(() => {
    if (!focused || !size.h) return;
    const { v: cur } = latest.current;
    const seen = (size.h - insetBottom - CONTROLS) / cur.k; // non sotto + e −: lì non si può prendere
    if (focused.y + focused.h + 10 > cur.y + seen) setView({ ...cur, y: focused.y + focused.h + 10 - seen });
    else if (focused.y < cur.y) setView({ ...cur, y: focused.y - 30 });
  }, [focus, selectedFurniture, insetBottom, size.h]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---- gesti ---- */
  const pointers = useRef(new Map());
  const gesture = useRef(null);
  // Punto in px CSS del riquadro: anche con lo zoom dell'app (displayZoom.js).
  const local = (e) => {
    const r = boxRef.current.getBoundingClientRect();
    const z = r.width / (latest.current.size.w || r.width);
    return [(e.clientX - r.left) / z, (e.clientY - r.top) / z];
  };
  const pick = ([sx, sy]) => {
    const { v: cur, plan: p } = latest.current;
    const x = cur.x + sx / cur.k;
    const y = cur.y + sy / cur.k;
    const nearest = (list) => list.reduce((best, r) => {
      const d = Math.hypot(Math.max(r.x - x, 0, x - r.x - r.w), Math.max(r.y - y, 0, y - r.y - r.h));
      return d <= HIT / cur.k && (!best || d < best.d) ? { r, d } : best;
    }, null);
    const table = pickOnly ? null : nearest(p.tables);
    const item = pickFurniture ? nearest(p.furniture.filter((f) => !pickOnly || f.id === pickOnly)) : null;
    if (item && (!table || item.d < table.d)) return { furniture: item.r.id };
    return table ? { table: table.r.number } : null;
  };
  const cancelDrag = () => { gesture.current = null; setPreview(null); };

  const onPointerDown = (e) => {
    if (e.button > 0 || e.target.closest("[data-map-control]")) return;
    boxRef.current.setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, local(e));
    if (pointers.current.size === 2) {
      cancelDrag();
      const [a, b] = [...pointers.current.values()];
      gesture.current = { pinch: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, k: latest.current.k };
    } else if (pointers.current.size === 1) {
      const at = local(e);
      gesture.current = { at, from: latest.current.v, target: pick(at), moved: false };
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
    if (!g.moved && Math.hypot(dx, dy) < 8) return;
    g.moved = true;
    if (draggable && g.target) {
      g.result = onMove(g.target, dx / k, dy / k, Math.min(35, 15 / k));
      setPreview({ ...g.result, target: g.target });
    } else setView({ k: g.from.k, x: g.from.x - dx / g.from.k, y: g.from.y - dy / g.from.k });
  };
  const onPointerEnd = (e) => {
    if (!pointers.current.delete(e.pointerId)) return;
    const g = gesture.current;
    if (g?.pinch) { if (pointers.current.size === 0) gesture.current = null; return; }
    gesture.current = null;
    setPreview(null);
    if (!g || e.type === "pointercancel") return;
    if (g.result) onDrop(g.target, g.result);
    else if (!g.moved) onTap?.(g.target);
  };
  useEffect(() => {
    const el = boxRef.current;
    const onWheel = (e) => { e.preventDefault(); zoomAt(latest.current.k * Math.exp(-e.deltaY * 0.002), ...local(e)); };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);  

  /* ---- disegno ---- */
  const px = (value) => value / k;
  const text = (x, y, value, fontPx, fill, weight = 700) => (
    <text x={x} y={y} fontSize={px(fontPx)} fontWeight={weight} fill={fill} textAnchor="middle" dominantBaseline="central" pointerEvents="none">{value}</text>
  );
  const wrong = preview && !preview.ok ? preview : null;
  const isWrong = (n) => wrong && (wrong.target.table === n || groups.some((g) => g.includes(n) && g.includes(wrong.target.table)));
  const infos = new Map(shown.tables.map((t) => [t.number, infoOf(t.number)]));
  const button = { minWidth: TOUCH, height: TOUCH, borderRadius: 14, border: "none", background: "#fff", color: INK, boxShadow: "0 2px 8px rgba(0,0,0,.22)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", fontFamily: FONT, fontSize: 14, fontWeight: 700 };

  return (
    <div ref={boxRef} data-testid="floor-map" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerEnd} onPointerCancel={onPointerEnd}
      style={{ position: "relative", flex: 1, minHeight: 0, minWidth: 0, overflow: "hidden", background: "#dcd8ce", touchAction: "none", userSelect: "none", WebkitUserSelect: "none" }}>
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
        {shown.tables.map((t) => {
          const info = infos.get(t.number);
          const look = TABLE_LOOK[info.status] || TABLE_LOOK.free;
          const { benches, seats } = furnitureOf(shown, t, info.people || 0);
          return (
            <g key={t.number} opacity={info.dim ? 0.28 : 1} pointerEvents="none">
              {benches.map((b, i) => <g key={i}><rect x={b.x + 3} y={b.y + 5} width={b.w} height={b.h} rx="6" fill="#0002" /><rect {...{ x: b.x, y: b.y, width: b.w, height: b.h }} rx="6" fill="#b98a5a" stroke="#8a6239" strokeWidth="2" /></g>)}
              {seats.map((s, i) => (
                <g key={i}>
                  {s.chair && <rect x={s.x - 17} y={s.y - 17} width="34" height="34" rx="9" fill="#e9dcc6" stroke="#8a6239" strokeWidth="2" />}
                  {s.taken && <circle cx={s.x} cy={s.y} r="13" fill={look.line} stroke="#fff" strokeWidth="3" />}
                </g>
              ))}
            </g>
          );
        })}
        {shown.tables.map((t) => {
          const info = infos.get(t.number);
          const look = TABLE_LOOK[info.status] || TABLE_LOOK.free;
          const bad = isWrong(t.number);
          return (
            <g key={t.number} role="button" tabIndex={0} aria-label={info.label} aria-pressed={Boolean(info.selected)} opacity={info.dim ? 0.28 : 1}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onTap?.({ table: t.number }); } }} style={{ cursor: draggable ? "grab" : "pointer" }}>
              <rect x={t.x + 4} y={t.y + 7} width={t.w} height={t.h} rx="9" fill="#0003" />
              <rect x={t.x + 1} y={t.y + 1} width={t.w - 2} height={t.h - 2} rx="9" fill={bad ? "#f3b5aa" : look.bg}
                stroke={bad ? STATUS.danger : info.selected ? INK : look.line} strokeWidth={px(bad || info.selected ? 4 : 1.5)} />
            </g>
          );
        })}
        {groups.map((g) => {
          const list = shown.tables.filter((t) => g.includes(t.number));
          if (list.length < 2) return null;
          const x = Math.min(...list.map((t) => t.x));
          const y = Math.min(...list.map((t) => t.y));
          const w = Math.max(...list.map((t) => t.x + t.w)) - x;
          const h = Math.max(...list.map((t) => t.y + t.h)) - y;
          const filled = list.reduce((s, t) => s + t.w * t.h, 0) > w * h * 0.95;
          // Uniti davvero: un contorno solo. Ancora lontani: una linea che li lega.
          return filled
            ? <rect key={g.join()} x={x - 3} y={y - 3} width={w + 6} height={h + 6} rx="12" fill="none" stroke={INK} strokeWidth={px(2.5)} pointerEvents="none" />
            : <path key={g.join()} d={`M${list.map((t) => `${t.x + t.w / 2} ${t.y + t.h / 2}`).join("L")}`} fill="none" stroke={INK} strokeWidth={px(2.5)} strokeDasharray={`${px(7)} ${px(5)}`} pointerEvents="none" />;
        })}
        {shown.tables.map((t) => {
          const info = infos.get(t.number);
          return (
            <g key={t.number} opacity={info.dim ? 0.28 : 1} pointerEvents="none" aria-hidden="true">
              <TableText t={t} info={info} k={k} px={px} text={text} />
              {info.alert && <g><circle cx={t.x + t.w} cy={t.y} r={px(10)} fill={STATUS.danger} stroke="#fff" strokeWidth={px(2)} />{text(t.x + t.w, t.y, "!", 13, "#fff", 800)}</g>}
              {info.badge && (() => {
                const w = px(info.badge.length * 7.6 + 12);
                const x = Math.max(v.x + px(2), Math.min(v.x + size.w / k - w - px(2), t.x + t.w / 2 - w / 2));
                return <g><rect x={x} y={t.y - px(25)} width={w} height={px(22)} rx={px(7)} fill={INK} />{text(x + w / 2, t.y - px(14), info.badge, 12, "#fff")}</g>;
              })()}
            </g>
          );
        })}
        </g>
      </svg>
      <div data-map-control style={{ position: "absolute", left: 10 + insetLeft, bottom: 10 + insetBottom, display: "flex", gap: 6 }}>
        <button type="button" className="mdp-btn" aria-label="Ingrandisci la piantina" onClick={() => zoomAt(k * 1.5, size.w / 2, (size.h - insetBottom) / 2)} style={button}><Plus size={22} /></button>
        <button type="button" className="mdp-btn" aria-label="Riduci la piantina" onClick={() => zoomAt(k / 1.5, size.w / 2, (size.h - insetBottom) / 2)} style={button}><Minus size={22} /></button>
        {zoomed && <button type="button" className="mdp-btn" onClick={() => setView({ x: 0, y: 0, k: null })} style={{ ...button, padding: "0 12px" }}>Tutta la sala</button>}
      </div>
    </div>
  );
}
