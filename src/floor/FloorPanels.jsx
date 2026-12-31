// I pannelli della piantina (FloorScreen.jsx): barra del giorno, riepilogo, un
// tavolo libero, quante persone, scelta dei tavoli, arredi. Solo presentazione: le
// decisioni sono in core/seating.js, le azioni le riceve.
import React, { useState } from "react";
import { Armchair, Baby, Check, ChevronLeft, ChevronRight, ClipboardList, List, Maximize2, Move, PackageOpen, Pencil, Plus, Pointer, RotateCw, Timer, Trash2, Undo2, User, Users, Wand2, X } from "lucide-react";
import { TABLE_LOOK } from "../FloorMap";
import FurnitureForm from "../FurnitureForm";
import RoomPrintButton from "./RoomPrintButton";
import { coversLabel } from "../core/reservations";
import { countKinds, kindsOf, markWith, stockProblems } from "../core/seatKinds";
import { KindBadge } from "./seatIcons";
import { SERVICES, serviceLabel, shiftDay } from "../core/service";
import { joinedText, tablesLabel, tablesText } from "../core/tables";
import { furnitureName, planProblems, tableByNumber } from "../core/floorPlan";
import { TABLE_STATES, checkAssignment, fitsWell, maxAt, offPlan, partyFits, partyName, partyProblems, seatsAt, unassigned } from "../core/seating";
import { FONT, STATUS, TOUCH, Notice, SectionTitle, TillButton } from "../TillUi";

const DAY_SHORT = new Intl.DateTimeFormat("it-IT", { weekday: "short", day: "numeric", month: "short" });
export const dayLabel = (day) => DAY_SHORT.format(new Date(`${day}T12:00:00`));
export const dayText = (day, today) => (today ? "Oggi" : dayLabel(day));
const people = (n) => (n === 1 ? "1 persona" : `${n} persone`);
const actions = { display: "flex", flexWrap: "wrap", gap: 8 };
const grow = { flex: "1 1 130px", fontSize: 16, padding: "0 12px" };
const third = { flex: "1 1 100px", fontSize: 16, padding: "0 8px" };

// drag: si può trascinare di lato, verso la mappa (in su e in giù scorre l'elenco).
function RowButton({ t, title, subtitle, tone, action, drag = false, ...rest }) {
  return (
    <button type="button" className="mdp-btn" {...rest} style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", minHeight: 60, padding: "8px 12px", borderRadius: 12, border: `1.5px solid ${t.line}`, background: t.card, color: t.ink, textAlign: "left", cursor: "pointer", fontFamily: FONT, touchAction: drag ? "pan-y" : undefined }}>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 17, fontWeight: 700, overflowWrap: "anywhere" }}>{title}</span>
        {subtitle && <span style={{ display: "block", fontSize: 14, color: tone || t.inkSoft, fontWeight: tone ? 600 : 400, lineHeight: 1.35 }}>{subtitle}</span>}
      </span>
      {action && <span style={{ fontSize: 15, fontWeight: 700, color: t.primary, whiteSpace: "nowrap" }}>{action}</span>}
      <ChevronRight size={18} color={t.inkSoft} aria-hidden="true" style={{ flexShrink: 0 }} />
    </button>
  );
}

export function PanelTitle({ t, title, subtitle, onClose, closeLabel = "Chiudi" }) {
  return (
    <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, lineHeight: 1.2, fontFamily: FONT, overflowWrap: "anywhere" }}>{title}</h2>
        </div>
        {subtitle && <div style={{ fontSize: 15, color: t.inkSoft, marginTop: 3, lineHeight: 1.35 }}>{subtitle}</div>}
      </div>
      {onClose && (
        <button type="button" className="mdp-btn" aria-label={closeLabel} onClick={onClose} style={{ width: TOUCH, height: TOUCH, margin: "-6px -6px 0 0", border: "none", background: "none", color: t.inkSoft, cursor: "pointer", flexShrink: 0 }}><X size={24} /></button>
      )}
    </div>
  );
}

/* ----------------------------- barra: giorno e turno ----------------------------- */

// onMenu: sul telefono il riepilogo sta dietro «Altro», per lasciare spazio alla mappa.
export function DayBar({ t, floor, onList, onMenu = null }) {
  const square = { minWidth: TOUCH, height: TOUCH, borderRadius: 12, border: `1.5px solid ${t.line}`, background: t.card, color: t.ink, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0, fontFamily: FONT, fontSize: 15, fontWeight: 700 };
  const { day, service, today, look } = floor;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 10px", background: t.bg, borderBottom: `1px solid ${t.line}`, fontFamily: FONT, color: t.ink }}>
      {!today && <button type="button" className="mdp-btn" aria-label="Giorno prima" onClick={() => look({ day: shiftDay(day, -1), service })} style={{ ...square, minWidth: 40 }}><ChevronLeft size={20} /></button>}
      <span aria-label="Giorno della piantina" style={{ minWidth: 44, textAlign: "center", fontSize: 15, fontWeight: 700 }}>{dayText(day, today)}</span>
      <button type="button" className="mdp-btn" aria-label="Giorno dopo" onClick={() => look({ day: shiftDay(day, 1), service })} style={{ ...square, minWidth: 40 }}><ChevronRight size={20} /></button>
      <span role="group" aria-label="Turno" style={{ display: "flex", flex: 1, justifyContent: "center", minWidth: 128 }}>
        {SERVICES.map((s, i) => (
          <button key={s.key} type="button" className="mdp-btn" aria-pressed={s.key === service} onClick={() => look({ day, service: s.key })} style={{
            minHeight: TOUCH, padding: "0 9px", fontSize: 15, fontWeight: 700, fontFamily: FONT, cursor: "pointer", border: `1.5px solid ${s.key === service ? t.primary : t.line}`,
            borderRadius: i === 0 ? "12px 0 0 12px" : "0 12px 12px 0", background: s.key === service ? t.primary : t.card, color: s.key === service ? t.bg : t.ink,
          }}>{s.label}</button>
        ))}
      </span>
      {(today || !onMenu) && <button type="button" className="mdp-btn" aria-label="Vedi l'elenco dei tavoli" title="Elenco" onClick={onList} style={square}><List size={22} /></button>}
      {onMenu && <button type="button" className="mdp-btn" onClick={onMenu} style={{ ...square, padding: "0 9px" }}>Altro</button>}
    </div>
  );
}

// Mentre si sceglie o si sposta, giorno e turno non si cambiano: al loro posto,
// alta uguale (la mappa non deve muoversi sotto il dito), la cosa che si sta facendo.
export function ModeBar({ t, floor, text, everyDay }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", boxSizing: "border-box", minHeight: TOUCH + 13, padding: "8px 12px", background: t.primary, color: t.bg, borderBottom: `1px solid ${t.primary}`, fontFamily: FONT, fontSize: 16, fontWeight: 700, textAlign: "center" }}>
      {text} · {everyDay ? "ogni giorno" : `${dayText(floor.day, floor.today)}, ${serviceLabel(floor.service).toLowerCase()}`}
    </div>
  );
}
/* ------------------------------ riepilogo e da sistemare ------------------------------ */

function Legend({ floor }) {
  const counts = {};
  for (const i of floor.info.values()) counts[i.status] = (counts[i.status] || 0) + 1;
  return (
    <div aria-label="Legenda" role="group" style={{ display: "flex", flexWrap: "wrap", gap: "4px 14px", fontSize: 14 }}>
      {Object.entries(TABLE_STATES).filter(([k]) => counts[k]).map(([k, s]) => (
        <span key={k} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <span aria-hidden="true" style={{ width: 14, height: 14, borderRadius: 4, background: TABLE_LOOK[k].bg, border: `1.5px solid ${TABLE_LOOK[k].line}` }} />{s.many} {counts[k]}
        </span>
      ))}
    </div>
  );
}

// Cosa resta da fare: chi è senza tavolo, chi è a un tavolo che non c'è, chi ha
// un problema (posti, tavoli lontani, doppia assegnazione).
export function todoOf(floor) {
  const { plan, parties } = floor;
  const lost = offPlan(parties, plan);
  return [
    ...unassigned(parties).map((party) => ({ party, text: `${coversLabel(party.covers)}${party.time ? ` · ${party.time}` : ""}`, assign: true })),
    ...lost.map((party) => ({ party, text: `${tablesLabel(party.doc)}: fuori dalla piantina`, warn: true, assign: true })),
    ...parties.filter((p) => !lost.includes(p)).map((party) => ({ party, problems: partyProblems(plan, parties, party) })).filter((x) => x.problems.length > 0)
      .map(({ party, problems }) => ({ party, text: problems.join(" "), warn: true, assign: false })),
  ];
}

const todoTarget = ({ party, assign }) => (assign ? { type: "assign", key: party.key } : { type: "table", table: party.tables[0] });

// carryProps(gruppo): trascinarlo sulla mappa, oltre che toccarlo.
export function TodoList({ t, todo, go, carryProps }) {
  return (
    <div style={{ display: "grid", gap: 8 }}>
      {todo.map((x) => (
        <RowButton key={x.party.key} t={t} title={partyName(x.party)} subtitle={x.text} tone={x.warn ? STATUS.danger : null} action={x.assign ? "Fai sedere" : "Vedi"} onClick={() => go(todoTarget(x))}
          {...(x.assign && carryProps ? { ...carryProps(x.party), drag: true } : null)} />
      ))}
    </div>
  );
}

// Telefono: chi aspetta un tavolo, sotto la mappa. I primi due, gli altri dietro «+N».
export function Tray({ t, todo, go, carryProps, canArrange }) {
  if (todo.length === 0) return null;
  const shown = todo.length > 3 ? todo.slice(0, canArrange ? 1 : 2) : todo.slice(0, canArrange ? 2 : 3);
  const chip = { minHeight: 52, minWidth: 0, borderRadius: 12, padding: "4px 10px", background: t.card, color: t.ink, cursor: "pointer", fontFamily: FONT, textAlign: "left" };
  return (
    <section aria-label="Da sistemare" style={{ display: "flex", gap: 6, padding: "6px 10px", background: t.bg, borderTop: `1px solid ${t.line}` }}>
      {canArrange && todo.some((x) => x.assign) && (
        <button type="button" className="mdp-btn" aria-label="Disponi i tavoli da solo" onClick={() => go({ type: "arrange" })} style={{ ...chip, border: "none", background: t.primary, color: t.bg, display: "flex", alignItems: "center", gap: 6, fontSize: 15, fontWeight: 700 }}><Wand2 size={22} aria-hidden="true" />Disponi</button>
      )}
      {shown.map((x) => (
        <button key={x.party.key} type="button" className="mdp-btn" aria-label={`${partyName(x.party)}, ${people(x.party.people)}: ${x.assign ? "scegli il tavolo" : "da controllare"}`} onClick={() => go(todoTarget(x))} {...(x.assign ? carryProps(x.party) : null)}
          style={{ ...chip, touchAction: x.assign ? "none" : undefined, userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none", flex: "1 1 0", display: "flex", alignItems: "center", gap: 8, border: `2px solid ${x.warn ? STATUS.danger : STATUS.waiting}` }}>
          <span style={{ fontSize: 20, fontWeight: 800, display: "inline-flex", alignItems: "center", gap: 2, color: x.warn ? STATUS.danger : t.ink }}>{x.warn ? "!" : ""}{x.party.people}<User size={16} aria-hidden="true" /></span>
          <span style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{partyName(x.party)}{x.party.time && <span style={{ display: "block", fontSize: 13, fontWeight: 500, color: t.inkSoft }}>{x.party.time}</span>}</span>
        </button>
      ))}
      {todo.length > shown.length && <button type="button" className="mdp-btn" aria-label={`Altri ${todo.length - shown.length} da sistemare`} onClick={() => go({ type: "menu" })} style={{ ...chip, border: `1.5px solid ${t.line}`, fontSize: 18, fontWeight: 800, minWidth: 52, textAlign: "center" }}>+{todo.length - shown.length}</button>}
    </section>
  );
}

const GESTURES = [
  [Pointer, "Un tocco", "apre il tavolo"],
  [RotateCw, "Due tocchi", "lo girano"],
  [Move, "Trascina", "lo sposta; attaccato a un altro diventa un tavolo solo"],
  [Timer, "Tieni premuto", "finché il cerchio si riempie: tutto quello che puoi fare al tavolo"],
  [Users, "Tieni premuto e trascina", "sposta i clienti a un altro tavolo"],
  [Armchair, "Trascina una panca", "la aggancia al tavolo o la stacca (prima ingrandisci)"],
  [User, "Trascina una persona", "la sposta attorno al tavolo (prima ingrandisci)"],
  [Maximize2, "Due tocchi sul pavimento", "ingrandiscono"],
];
function Gestures({ t }) {
  return (
    <section aria-label="Gesti" style={{ display: "grid", gap: 8, marginTop: 4 }}>
      {GESTURES.map(([Icon, what, does]) => (
        <div key={what} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 15, color: t.inkSoft, lineHeight: 1.35 }}><Icon size={20} aria-hidden="true" style={{ flexShrink: 0 }} /><span><b style={{ color: t.ink }}>{what}</b> {does}</span></div>
      ))}
    </section>
  );
}

export function Overview({ t, compact, floor, todo, go, carryProps, printedBy, onAddFurniture, onReturn, onReset }) {
  const total = floor.parties.reduce((s, p) => s + p.people, 0);
  const clash = planProblems(floor.plan);
  return (
    <>
      <PanelTitle t={t} title={serviceLabel(floor.service)} onClose={compact ? () => go({ type: "view" }) : null}
        subtitle={total === 0 ? "Nessun cliente" : `${people(total)}, ${floor.parties.length} ${floor.parties.length === 1 ? "gruppo" : "gruppi"}`} />
      <Legend floor={floor} />
      <GuestKinds t={t} floor={floor} />
      <SeatingNeeds t={t} floor={floor} />
      {clash.length > 0 && <Notice notice={{ tone: "error", text: `${clash.join(" ")} Trascinalo dove c'è posto.` }} />}
      {todo.length > 0 && <><SectionTitle t={t}>Da sistemare · {todo.length}</SectionTitle><TodoList t={t} todo={todo} go={go} carryProps={carryProps} /></>}
      <div style={actions}>
        {floor.live && <TillButton t={t} variant="primary" size={56} icon={Plus} style={grow} onClick={() => go({ type: "new" })}>Nuovo tavolo</TillButton>}
        <TillButton t={t} size={56} icon={ClipboardList} style={grow} onClick={() => go({ type: "prospetto" })}>Prospetto</TillButton>
      </div>
      {floor.canArrange && floor.parties.some((p) => p.kind === "reservation") && <TillButton t={t} size={56} icon={Wand2} onClick={() => go({ type: "arrange" })}>Disponi i tavoli</TillButton>}
      <RoomPrintButton t={t} floor={floor} dayLabel={dayLabel(floor.day)} printedBy={printedBy} />
      <div style={actions}>
        {onAddFurniture && <TillButton t={t} size={52} icon={Plus} style={grow} onClick={onAddFurniture}>Aggiungi un arredo</TillButton>}
        {floor.moved && <TillButton t={t} size={52} style={grow} onClick={onReset}>Sala standard</TillButton>}
      </div>
      {floor.removed.length > 0 && <SectionTitle t={t}>Tolti per {floor.today ? "oggi" : "quel giorno"}</SectionTitle>}
      {floor.removed.map((x) => <RowButton key={x.number} t={t} title={`Tavolo ${x.number}`} subtitle={`${x.seats} posti`} action="Rimetti" onClick={() => onReturn(x)} />)}
      <Gestures t={t} />
    </>
  );
}

/** Le sedie bastano? E quante panche sono ai tavoli. Solo se la sala dice quante ce ne sono. */
function SeatingNeeds({ t, floor }) {
  if (floor.plan.benches.length === 0 && !floor.plan.chairs) return null;
  const n = floor.needs();
  return (
    <>
      <div role="group" aria-label="Sedie e panche" style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 16 }}>
        <Armchair size={24} color={t.inkSoft} aria-hidden="true" style={{ flexShrink: 0 }} />
        <span><b>{n.chairs}{n.owned ? ` di ${n.owned}` : ""}</b> sedie per i clienti{n.benches > 0 && <> · <b>{n.atTables} di {n.benches}</b> panche ai tavoli</>}</span>
      </div>
      {n.missing > 0 && <Notice notice={{ tone: "error", text: `${n.missing === 1 ? "Manca 1 sedia" : `Mancano ${n.missing} sedie`}${n.atTables < n.benches ? ": metti altre panche ai tavoli" : ""}.` }} />}
    </>
  );
}

/** Quanti seggioloni, vegetariani… nel turno, e a che tavoli. */
function GuestKinds({ t, floor }) {
  const marks = floor.parties.flatMap((p) => p.marks);
  const list = countKinds(floor.kinds, marks);
  if (list.length === 0) return null;
  const where = (kind) => floor.parties.filter((p) => countKinds([kind], p.marks).length > 0).map((p) => (p.tables.length > 0 ? `T${p.tables[0]}` : partyName(p))).join(", ");
  return (
    <>
    <ul aria-label="Tipi di ospite" style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 6 }}>
      {list.map(({ kind, count }) => <li key={kind.id} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 16 }}><KindBadge kind={kind} size={28} /><span style={{ flex: 1, minWidth: 0 }}><b>{count}{kind.stock ? ` di ${kind.stock}` : ""} {kind.name}</b> <span style={{ color: t.inkSoft }}>{where(kind)}</span></span></li>)}
    </ul>
    {stockProblems(floor.kinds, marks).map((text) => <Notice key={text} notice={{ tone: "error", text }} />)}
    </>
  );
}

/* ------------------------------------ un tavolo ------------------------------------ */

const MOST = 20;

/**
 * Quante persone? Un tocco sul numero degli adulti e il tavolo è aperto; i
 * bambini, se ci sono, si mettono prima. fits(adulti, bambini): ci stanno bene (se
 * no si scelgono altri tavoli) · onPick(adulti, bambini) · onDetails(bambini): il
 * modulo completo, con nome e note.
 */
export function GuestPad({ t, fits, busy, onPick, onDetails }) {
  const [children, setChildren] = useState(0);
  const round = { width: TOUCH, height: TOUCH, borderRadius: 12, border: `1.5px solid ${t.line}`, background: t.card, color: t.ink, fontSize: 24, fontWeight: 700, cursor: "pointer", fontFamily: FONT };
  return (
    <div role="group" aria-label="Quante persone" style={{ display: "grid", gap: 8 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <Baby size={26} aria-hidden="true" /><span style={{ flex: 1, fontSize: 16, fontWeight: 700 }}>Bambini</span>
        <button type="button" className="mdp-btn" aria-label="Diminuisci bambini" disabled={children === 0} onClick={() => setChildren(children - 1)} style={{ ...round, opacity: children === 0 ? 0.35 : 1 }}>−</button>
        <span aria-label="Bambini" style={{ minWidth: 30, textAlign: "center", fontSize: 22, fontWeight: 800 }}>{children}</span>
        <button type="button" className="mdp-btn" aria-label="Aumenta bambini" onClick={() => setChildren(children + 1)} style={round}>+</button>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 16, fontWeight: 700 }}><User size={22} aria-hidden="true" />Adulti: tocca il numero</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 6 }}>
        {Array.from({ length: MOST }, (_, i) => i + 1).map((n) => {
          const inside = fits(n, children);
          return (
            <button key={n} type="button" className="mdp-btn" disabled={busy} aria-label={n === 1 ? "1 adulto" : `${n} adulti`} onClick={() => onPick(n, children)} style={{
              height: 48, borderRadius: 12, border: `1.5px ${inside ? "solid" : "dashed"} ${inside ? t.primary : t.inkSoft}`, background: inside ? t.primary : t.card, color: inside ? t.bg : t.ink, fontSize: 21, fontWeight: 800, cursor: "pointer", fontFamily: FONT,
            }}>{n}</button>
          );
        })}
      </div>
      <TillButton t={t} variant="ghost" size={TOUCH} style={{ fontSize: 15 }} disabled={busy} onClick={() => onDetails(children)}>Con nome o note, o più di {MOST}…</TillButton>
    </div>
  );
}

/** Un tavolo libero toccato: chi aspetta, o quante persone. Il resto è nella tendina (TableMenu.jsx). */
export function FreeTablePanel({ t, floor, number, busy, onGuests, onDetails, onSeatHere, onClose }) {
  const block = floor.blockOf(number);
  const [seats, max] = [seatsAt(floor.plan, block), maxAt(floor.plan, block)];
  const joined = joinedText(block) && ` · ${joinedText(block)}`;
  return (
    <>
      <PanelTitle t={t} title={`Tavolo ${block[0]}`} subtitle={`Libero · ${seats} posti${max > seats ? `, al massimo ${max}` : ""}${joined}`} onClose={onClose} />
      {unassigned(floor.parties).map((p) => <RowButton key={p.key} t={t} disabled={busy} title={partyName(p)} subtitle={`${coversLabel(p.covers)}${p.time ? ` · ${p.time}` : ""}`} action="Metti qui" onClick={() => onSeatHere(p)} />)}
      {floor.live && <GuestPad t={t} fits={(n, children) => fitsWell(block.map((x) => tableByNumber(floor.plan, x)), n + children, children)} busy={busy} onPick={onGuests} onDetails={onDetails} />}
    </>
  );
}

/** Dove si siedono? Basta toccare un tavolo; se ne servono di più si sommano, e si finisce con «Conferma». */
export function ChoosePanel({ t, floor, party, tables, busy, onConfirm, onCancel }) {
  const { error, warnings } = checkAssignment(floor.plan, floor.parties, party, tables);
  const same = [...tables].sort().join() === [...party.tables].sort().join();
  const max = maxAt(floor.plan, tables);
  const tight = max >= party.people && !partyFits(floor.plan, tables, party); // ci stanno, ma pigiati
  const single = tables.length <= floor.unitOf(tables[0]).length;
  return (
    <>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <span style={{ fontSize: 26, fontWeight: 800, display: "inline-flex", alignItems: "center", gap: 4 }}>{party.people}<User size={22} aria-hidden="true" /></span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800, lineHeight: 1.2, fontFamily: FONT, overflowWrap: "anywhere" }}>{party.name || "Dove si siedono?"}</h2>
          <div role="status" aria-label="Tavoli scelti" style={{ fontSize: 15, fontWeight: 600, color: max < party.people || tight ? STATUS.waiting : STATUS.ok }}>
            {tables.length === 0 ? "Tocca un tavolo" : `${single ? `Tavolo ${tables[0]}` : `Tavoli ${tablesText(tables)}`} · ${max < party.people ? `aggiungine un altro: ${max} posti` : tight ? "si sta stretti: aggiungine un altro, o conferma" : `${max} posti`}`}
          </div>
        </div>
      </div>
      {!same && !error && warnings.filter(() => max >= party.people).map((w) => <Notice key={w} notice={{ tone: "error", text: w }} />)}
      <div style={actions}>
        <TillButton t={t} size={56} icon={X} style={grow} disabled={busy} onClick={onCancel}>Indietro</TillButton>
        <TillButton t={t} variant="primary" size={56} icon={Check} style={{ ...grow, flexGrow: 2 }} disabled={busy || Boolean(error) || same} onClick={onConfirm}>{busy ? "Salvataggio…" : "Conferma"}</TillButton>
      </div>
    </>
  );
}

/**
 * Il tavolo è ingrandito: persone e sedie si trascinano, o si toccano. seat: la
 * sedia toccata (core/floorPlan.js > seatsAround) · onMark(segno): chi è la
 * persona · bench: la panca toccata · onAddBench: null se sono tutte ai tavoli · onUsual: tutte ai posti di solito.
 */
export function PeoplePanel({ t, party, number, kinds, seat, bench, onAddBench, onStoreBench, onMark, onAdd, onRemove, onUsual, onUndo, onDone }) {
  const ids = kindsOf(kinds, seat?.mark).map((k) => k.id);
  const hint = bench ? "Panca: trascinala lungo il tavolo, o via per staccarla." : seat ? (seat.taken ? "Chi è? Tocca, anche più di uno." : "Sedia vuota.") : party ? "Trascina persone e sedie. Tocca una persona per dire chi è." : "Trascina le sedie dove vuoi.";
  return (
    <>
      <PanelTitle t={t} title={`Tavolo ${number}${party ? ` · ${partyName(party)}` : ""}`} subtitle={hint} />
      {seat?.taken && (
        <div role="group" aria-label="Chi è" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 8 }}>
          {kinds.map((k) => {
            const on = ids.includes(k.id);
            return (
              <button key={k.id} type="button" className="mdp-btn" aria-pressed={on} onClick={() => onMark(markWith(kinds, on ? ids.filter((x) => x !== k.id) : [...ids, k.id]))} style={{
                display: "flex", alignItems: "center", gap: 8, minHeight: TOUCH, padding: "4px 8px", borderRadius: 12, border: on ? `3px solid ${t.ink}` : `1.5px solid ${t.line}`, background: t.card, color: t.ink, fontFamily: FONT, fontSize: 15, fontWeight: on ? 800 : 600, textAlign: "left", cursor: "pointer",
              }}><KindBadge kind={k} />{k.name}</button>
            );
          })}
        </div>
      )}
      <div style={actions}>
        {seat && !seat.taken ? <TillButton t={t} size={52} variant="danger" icon={Trash2} style={third} onClick={onRemove}>Togli questa sedia</TillButton>
          : <TillButton t={t} size={52} icon={Plus} style={third} onClick={onAdd}>Aggiungi una sedia</TillButton>}
        {bench ? <TillButton t={t} size={52} icon={PackageOpen} style={third} onClick={onStoreBench}>Metti da parte la panca</TillButton>
          : onAddBench && <TillButton t={t} size={52} icon={Plus} style={third} onClick={onAddBench}>Aggiungi una panca</TillButton>}
      </div>
      <div style={actions}>
        {onUndo && <TillButton t={t} size={56} icon={Undo2} style={third} onClick={onUndo}>Annulla</TillButton>}
        {onUsual && <TillButton t={t} size={56} style={third} onClick={onUsual}>Come di solito</TillButton>}
        <TillButton t={t} variant="primary" size={56} icon={Check} style={{ ...third, flexGrow: 2 }} onClick={onDone}>Fine</TillButton>
      </div>
    </>
  );
}

/** Una panca toccata sulla mappa. onRotate: null se è a un tavolo (gira con lui). */
export function BenchPanel({ t, bench, onRotate, onStore, onDone }) {
  return (
    <>
      <PanelTitle t={t} title="Panca" subtitle={bench.table ? `Al tavolo ${bench.table}: lo segue. Trascinala via per staccarla.` : "Staccata. Trascinala accanto a un tavolo: si aggancia da sola."} onClose={onDone} />
      <div style={actions}>
        {onRotate && <TillButton t={t} size={52} icon={RotateCw} style={third} onClick={onRotate}>Gira</TillButton>}
        <TillButton t={t} size={52} icon={PackageOpen} style={third} onClick={onStore}>Metti da parte</TillButton>
      </div>
    </>
  );
}

export function FurniturePanel({ t, floor, item, onRotate, onEdit, onRemove, onUndo, onDone }) {
  return (
    <>
      <PanelTitle t={t} title={furnitureName(item)} subtitle={`${item.w} × ${item.h} cm. Trascinalo con il dito: resta così ogni giorno.`} />
      <div style={actions}>
        <TillButton t={t} size={52} icon={RotateCw} style={third} onClick={onRotate}>Gira</TillButton>
        <TillButton t={t} size={52} icon={Pencil} style={third} onClick={onEdit}>Modifica</TillButton>
        <TillButton t={t} size={52} variant="danger" icon={Trash2} style={third} onClick={onRemove}>Togli</TillButton>
      </div>
      <div style={actions}>
        {floor.canUndo && <TillButton t={t} size={52} icon={Undo2} style={grow} onClick={onUndo}>Annulla</TillButton>}
        <TillButton t={t} variant="primary" size={52} style={{ ...grow, flexGrow: 2 }} onClick={onDone}>Fine</TillButton>
      </div>
    </>
  );
}

export function FurnitureEditPanel({ t, compact, draft, isNew, onChange, onSave, onCancel }) {
  return (
    <>
      <PanelTitle t={t} title={isNew ? "Nuovo arredo" : `Modifica ${furnitureName(draft)}`} subtitle="Misure vere, in centimetri. Trascinalo dove va." />
      <FurnitureForm t={t} item={draft} onChange={onChange} />
      {/* Sempre in vista, anche se i campi non ci stanno tutti. */}
      <div style={{ ...actions, position: "sticky", bottom: -12, margin: "0 -4px -12px", padding: "8px 4px 12px", background: compact ? t.bg : t.card }}>
        <TillButton t={t} size={56} style={grow} onClick={onCancel}>Annulla</TillButton>
        <TillButton t={t} variant="primary" size={56} style={{ ...grow, flexGrow: 2 }} onClick={onSave}>{isNew ? "Aggiungi" : "Salva"}</TillButton>
      </div>
    </>
  );
}
