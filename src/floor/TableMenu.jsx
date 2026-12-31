// La tendina di un tavolo: si apre accanto al tavolo tenendolo premuto (o
// toccandone uno prenotato) e contiene tutto quello che ci si può fare. Solo
// presentazione: le voci sono in core/tableMenu.js, le azioni in FloorScreen.jsx.
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useCan } from "../usePermissions";
import { ArrowLeftRight, CakeSlice, CalendarDays, Check, EyeOff, Hash, Link2, Play, Plus, RotateCw, Scissors, Trash2, UserMinus, Users, Utensils, X } from "lucide-react";
import { TABLE_LOOK } from "../FloorMap";
import { coversLabel } from "../core/reservations";
import { tableActions } from "../core/tableMenu";
import { marksText } from "../core/seatKinds";
import { TABLE_USES, tableByNumber } from "../core/floorPlan";
import { joinedText } from "../core/tables";
import { TABLE_STATES, partiesAt, partyName, partyProblems, partyState, seatsAt } from "../core/seating";
import { FONT, STATUS, TOUCH, Keypad, Notice, StatusPill, TillButton } from "../TillUi";

const ICONS = { open: Utensils, arrived: Play, guests: Plus, move: ArrowLeftRight, people: Users, booking: CalendarDays, turn: RotateCw, number: Hash, join: Link2, use: CakeSlice, split: Scissors, unseat: UserMinus, cancel: Trash2, remove: EyeOff };
const WIDTH = 272;
const EDGE = 8; // px dal bordo della mappa

/** Il numero nuovo, sul tastierino, al posto delle voci. */
function NumberPad({ t, digits, press, check, onSave }) {
  const { error, swap } = check;
  return (
    <div style={{ display: "grid", gap: 8, padding: "10px 12px 12px", borderTop: `1px solid ${t.line}` }}>
      <div role="status" aria-label="Numero nuovo" style={{ minHeight: 44, borderRadius: 12, border: `2px solid ${t.ink}`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 28, fontWeight: 800 }}>{digits || "–"}</div>
      <Keypad t={t} onKey={press} keyHeight={48} />
      {digits && error && <Notice notice={{ tone: "error", text: error }} />}
      {swap && <Notice notice={{ tone: "info", text: `Il ${digits} c'è già: si scambiano il numero.` }} />}
      <TillButton t={t} variant="primary" size={52} icon={Check} disabled={Boolean(error)} onClick={onSave}>{swap ? "Scambia" : "Salva"}</TillButton>
    </div>
  );
}

/** rectOf() → il tavolo sulla mappa, in px: { x, y, w, h }, o null · onAction(chiave, cosa) · near: i tavoli accanto a cui si può unire · onNumber(numero nuovo) */
export default function TableMenu({ t, floor, number, near = [], rectOf, onAction, onNumber, onClose }) {
  const { plan, parties, info, live, today } = floor;
  const boxRef = useRef(null);
  const [at, setAt] = useState(null);
  const [digits, setDigits] = useState(null); // numero nuovo, mentre lo si scrive
  const writing = digits !== null;
  // Il dito che ha tenuto premuto si alza sopra la tendina: non è un tocco su una voce.
  const pressed = useRef(false);
  const here = partiesAt(parties, number);
  const party = here[0] || null;
  const block = floor.blockOf(number);
  const use = TABLE_USES[tableByNumber(plan, number)?.use];
  const can = useCan();
  const actions = tableActions({ party: party?.kind || null, live, today, joined: floor.unitOf(number).length > 1, near, use: tableByNumber(plan, number)?.use || null }, can);

  // Accanto al tavolo, sotto se ci sta, e sempre tutta dentro la mappa.
  useLayoutEffect(() => {
    const el = boxRef.current;
    const place = () => {
      const { clientWidth: W, clientHeight: H } = el.parentElement;
      const table = rectOf() || { x: W / 2, y: H / 2, w: 0, h: 0 };
      const h = el.offsetHeight;
      const inside = (v, size, all) => Math.max(EDGE, Math.min(v, all - size - EDGE));
      const [below, above] = [table.y + table.h + 10, table.y - h - 10];
      const fits = below + h <= H - EDGE ? below : above >= EDGE ? above : null;
      const beside = table.x + table.w + 10 + WIDTH <= W - EDGE ? table.x + table.w + 10 : table.x - WIDTH - 10;
      setAt({ x: inside(fits === null ? beside : table.x + table.w / 2 - WIDTH / 2, WIDTH, W), y: fits ?? inside(table.y + table.h / 2 - h / 2, h, H) });
    };
    place();
    const frame = requestAnimationFrame(place); // la mappa può aver appena scorso
    const ro = new ResizeObserver(place);
    ro.observe(el.parentElement);
    ro.observe(el); // una riga in più, e il pulsante in fondo uscirebbe dallo schermo
    return () => { cancelAnimationFrame(frame); ro.disconnect(); };
  }, [number, actions.length, writing]); // eslint-disable-line react-hooks/exhaustive-deps

  // Solo quando si vede: un elemento nascosto non riceve la tastiera.
  const placed = Boolean(at);
  useEffect(() => { if (placed) boxRef.current.focus({ preventScroll: true }); }, [placed, writing]);

  const check = writing ? floor.renumber(block[0], Number(digits)) : null;
  const press = (k) => setDigits((d) => (k === "C" ? "" : k === "⌫" ? d.slice(0, -1) : `${d}${k}`.replace(/^0+/, "").slice(0, 4)));
  const save = () => { if (!check.error) onNumber(Number(digits)); };
  const onKeyDown = (e) => {
    if (e.key === "Escape") { e.stopPropagation(); onClose(); return; }
    if (!writing) return;
    if (/^\d$/.test(e.key)) press(e.key);
    else if (e.key === "Backspace") press("⌫");
    else if (e.key === "Enter" && e.target === e.currentTarget) save();
  };

  const state = partyState(party, info.get(number)?.status === "problem" ? 1 : 0);
  const joined = joinedText(block);
  const details = [party && coversLabel(party.covers), party?.time && `ore ${party.time}`, use ? use.label : `${seatsAt(plan, block)} posti`, joined, party && marksText(floor.kinds, party.marks)].filter(Boolean).join(" · ");
  const row = { display: "flex", alignItems: "center", gap: 12, width: "100%", minHeight: 50, padding: "0 14px", border: "none", borderTop: `1px solid ${t.line}`, background: "none", textAlign: "left", fontFamily: FONT, fontSize: 17, fontWeight: 600, cursor: "pointer" };
  return (
    <>
      <div data-testid="menu-backdrop" onPointerDown={onClose} style={{ position: "absolute", inset: 0, zIndex: 30, background: "rgba(20,15,10,.28)", touchAction: "none" }} />
      <div ref={boxRef} role="dialog" aria-label={`Tavolo ${block[0]}`} tabIndex={-1}
        onPointerDown={() => { pressed.current = true; }}
        onClickCapture={(e) => { if (e.detail > 0 && !pressed.current) { e.preventDefault(); e.stopPropagation(); } }}
        onKeyDown={onKeyDown}
        style={{ position: "absolute", zIndex: 31, left: at?.x ?? 0, top: at?.y ?? 0, width: WIDTH, maxHeight: `calc(100% - ${2 * EDGE}px)`, overflowY: "auto", overscrollBehavior: "contain", boxSizing: "border-box", visibility: at ? "visible" : "hidden", borderRadius: 16, background: t.card, color: t.ink, boxShadow: "0 12px 34px rgba(0,0,0,.38)", outline: "none", fontFamily: FONT, userSelect: "none", WebkitUserSelect: "none" }}>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 4, padding: "10px 4px 10px 14px" }}>
          <div style={{ flex: 1, minWidth: 0, display: "grid", gap: 4, justifyItems: "start" }}>
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800, lineHeight: 1.25, overflowWrap: "anywhere" }}>Tavolo {block[0]}{party ? ` · ${partyName(party)}` : ""}</h2>
            <StatusPill color={TABLE_LOOK[state].bg} style={{ color: TABLE_LOOK[state].ink, border: `1px solid ${TABLE_LOOK[state].line}` }}>{TABLE_STATES[state].one}</StatusPill>
            <div style={{ fontSize: 14, color: t.inkSoft, lineHeight: 1.35 }}>{details}</div>
            {party?.notes && <div style={{ fontSize: 14, fontWeight: 600, color: STATUS.waiting, lineHeight: 1.35 }}>{party.notes}</div>}
            {party && partyProblems(plan, parties, party).map((text) => <Notice key={text} notice={{ tone: "error", text }} />)}
            {here.slice(1).map((p) => <div key={p.key} style={{ fontSize: 14, color: t.inkSoft }}>Poi: <b>{partyName(p)}</b>, {p.people} {p.people === 1 ? "persona" : "persone"}{p.time ? ` alle ${p.time}` : ""}</div>)}
          </div>
          <button type="button" className="mdp-btn" aria-label="Chiudi" onClick={onClose} style={{ width: TOUCH, height: TOUCH, marginTop: -8, border: "none", background: "none", color: t.inkSoft, cursor: "pointer", flexShrink: 0 }}><X size={22} /></button>
        </div>
        {writing ? <NumberPad t={t} digits={digits} press={press} check={check} onSave={save} /> : actions.map(({ key, arg, label, main, danger }) => {
          const Icon = ICONS[key];
          return (
            <button key={`${key}${arg ?? ""}`} type="button" className="mdp-btn" onClick={() => (key === "number" ? setDigits("") : onAction(key, arg))} style={{ ...row, ...(main ? { background: t.primary, color: t.bg, minHeight: 56, fontWeight: 700 } : { color: danger ? STATUS.danger : t.ink }) }}>
              <Icon size={21} aria-hidden="true" style={{ flexShrink: 0 }} />{label}
            </button>
          );
        })}
      </div>
    </>
  );
}
