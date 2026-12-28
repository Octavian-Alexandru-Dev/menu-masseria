// Tavoli › Piantina: la sala dall'alto, in scala (FloorMap.jsx), con tutto
// quello che ci si fa. La stessa schermata sui due dispositivi: sul telefono la
// mappa riempie lo spazio tra le due barre e il pannello sta sotto, a portata di
// pollice; alla cassa il pannello è la colonna di destra.
//
// Un pannello alla volta (`mode`):
//   view       un tavolo toccato: chi c'è, cosa si può fare; o il riepilogo
//   todo       chi è senza tavolo o ha qualcosa che non torna
//   assign     scegliere i tavoli di un gruppo, toccandoli
//   place      far sedere chi è appena arrivato (`arriving`): si scelgono i
//              tavoli, si spostano se serve, e confermando si apre la comanda
//   separate   come sciogliere dei tavoli uniti
//   arrange    spostare tavoli e arredi (l'unica modalità in cui un dito li trascina)
//   furniture  nome, tipo e misure di un arredo, nuovo o no (solo amministratori)
//   prospetto  il foglio per la cucina
// Qui solo presentazione: decisioni in core/seating.js, dati in useFloor.js.
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ClipboardList, List, Move, Pencil, Play, Plus, RotateCw, Trash2, Undo2, Utensils, X } from "lucide-react";
import FloorMap, { TABLE_LOOK } from "./FloorMap";
import FurnitureForm from "./FurnitureForm";
import ProspettoPanel from "./ProspettoPanel";
import { StaffNotesStrip } from "./StaffNotes";
import { confirmAction } from "./confirmDialog";
import { coversLabel } from "./core/reservations";
import { SERVICES, serviceLabel, shiftDay } from "./core/service";
import { tablesLabel, tablesText } from "./core/tables";
import {
  SEATINGS, fits, furnitureById, furnitureName, furnitureProblem, isOneBlock, movedFurniture, moveTables, neighborsOf, newFurniture, planProblems, rotateFurniture,
  rotateTable, seatingOf, tableByNumber, withFurniture, withSeating, withTables,
} from "./core/floorPlan";
import {
  TABLE_STATES, checkAssignment, joinProposal, maxAt, offPlan, partiesAt, partyName, partyProblems, partyState, removeTable, seatsAt,
  separationChoices, suggestGroup, suggestTables, unassigned,
} from "./core/seating";
import { FONT, SIDE_PANEL_WIDTH, STATUS, TOUCH, Notice, SectionTitle, Segmented, StatusPill, TillButton, useCompactLayout } from "./TillUi";
import { isAdminRole } from "./staffData";
import { useFloor } from "./useFloor";

const DAY_SHORT = new Intl.DateTimeFormat("it-IT", { weekday: "short", day: "numeric", month: "short" });
const dayText = (day, today) => (today ? "Oggi" : DAY_SHORT.format(new Date(`${day}T12:00:00`)));
const people = (n) => (n === 1 ? "1 persona" : `${n} persone`);
const actions = { display: "flex", flexWrap: "wrap", gap: 8 };
const grow = { flex: "1 1 130px", fontSize: 16, padding: "0 12px" };
const third = { flex: "1 1 100px", fontSize: 16, padding: "0 8px" };

function RowButton({ t, title, subtitle, tone, action, ...rest }) {
  return (
    <button type="button" className="mdp-btn" {...rest} style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", minHeight: 60, padding: "8px 12px", borderRadius: 12, border: `1.5px solid ${t.line}`, background: t.card, color: t.ink, textAlign: "left", cursor: "pointer", fontFamily: FONT }}>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 17, fontWeight: 700, overflowWrap: "anywhere" }}>{title}</span>
        {subtitle && <span style={{ display: "block", fontSize: 14, color: tone || t.inkSoft, fontWeight: tone ? 600 : 400, lineHeight: 1.35 }}>{subtitle}</span>}
      </span>
      {action && <span style={{ fontSize: 15, fontWeight: 700, color: t.primary, whiteSpace: "nowrap" }}>{action}</span>}
      <ChevronRight size={18} color={t.inkSoft} aria-hidden="true" style={{ flexShrink: 0 }} />
    </button>
  );
}

function PanelTitle({ t, title, subtitle, pill, onClose, closeLabel = "Chiudi" }) {
  return (
    <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, lineHeight: 1.2, fontFamily: FONT, overflowWrap: "anywhere" }}>{title}</h2>
          {pill}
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

function DayBar({ t, floor, onList }) {
  const square = { width: TOUCH, height: TOUCH, borderRadius: 12, border: `1.5px solid ${t.line}`, background: t.card, color: t.ink, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0 };
  const { day, service, today, look } = floor;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, padding: "8px 12px", background: t.bg, borderBottom: `1px solid ${t.line}`, fontFamily: FONT, color: t.ink }}>
      <button type="button" className="mdp-btn" aria-label="Giorno prima" disabled={today} onClick={() => look({ day: shiftDay(day, -1), service })} style={{ ...square, width: 40, opacity: today ? 0.35 : 1 }}><ChevronLeft size={20} /></button>
      <span aria-label="Giorno della piantina" style={{ minWidth: 48, flex: "0 1 auto", textAlign: "center", fontSize: 15, fontWeight: 700 }}>{dayText(day, today)}</span>
      <button type="button" className="mdp-btn" aria-label="Giorno dopo" onClick={() => look({ day: shiftDay(day, 1), service })} style={{ ...square, width: 40 }}><ChevronRight size={20} /></button>
      <span role="group" aria-label="Turno" style={{ display: "flex", flex: 1, justifyContent: "center", minWidth: 128 }}>
        {SERVICES.map((s, i) => (
          <button key={s.key} type="button" className="mdp-btn" aria-pressed={s.key === service} onClick={() => look({ day, service: s.key })} style={{
            minHeight: TOUCH, padding: "0 10px", fontSize: 15, fontWeight: 700, fontFamily: FONT, cursor: "pointer", border: `1.5px solid ${s.key === service ? t.primary : t.line}`,
            borderRadius: i === 0 ? "12px 0 0 12px" : "0 12px 12px 0", background: s.key === service ? t.primary : t.card, color: s.key === service ? t.bg : t.ink,
          }}>{s.label}</button>
        ))}
      </span>
      <button type="button" className="mdp-btn" aria-label="Vedi l'elenco dei tavoli" title="Elenco" onClick={onList} style={square}><List size={22} /></button>
    </div>
  );
}

// Mentre si sceglie o si sposta, giorno e turno non si cambiano: al loro posto,
// alta uguale (la mappa non deve muoversi sotto il dito), la cosa che si sta facendo.
function ModeBar({ t, floor, text, everyDay }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", boxSizing: "border-box", minHeight: TOUCH + 17, padding: "8px 12px", background: t.primary, color: t.bg, borderBottom: `1px solid ${t.primary}`, fontFamily: FONT, fontSize: 16, fontWeight: 700, textAlign: "center" }}>
      {text} · {everyDay ? "ogni giorno" : `${dayText(floor.day, floor.today)}, ${serviceLabel(floor.service).toLowerCase()}`}
    </div>
  );
}
const MODE_TEXT = { assign: "Scegli i tavoli", place: "Scegli i tavoli", separate: "Separa i tavoli", arrange: "Sposta i tavoli", furniture: "Arredi" };

/* ------------------------------------ pannelli ------------------------------------ */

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
function todoOf(floor) {
  const { plan, parties } = floor;
  const lost = offPlan(parties, plan);
  return [
    ...unassigned(parties).map((party) => ({ party, text: `${coversLabel(party.covers)}${party.time ? ` · ${party.time}` : ""}`, assign: true })),
    ...lost.map((party) => ({ party, text: `${tablesLabel(party.doc)}: fuori dalla piantina`, warn: true, assign: true })),
    ...parties.filter((p) => !lost.includes(p)).map((party) => ({ party, problems: partyProblems(plan, parties, party) })).filter((x) => x.problems.length > 0)
      .map(({ party, problems }) => ({ party, text: problems.join(" "), warn: true, assign: false })),
  ];
}

function TodoList({ t, todo, go }) {
  return (
    <div style={{ display: "grid", gap: 8 }}>
      {todo.map(({ party, text, warn, assign }) => (
        <RowButton key={party.key} t={t} title={partyName(party)} subtitle={text} tone={warn ? STATUS.danger : null} action={assign ? "Assegna" : "Vedi"}
          onClick={() => go(assign ? { type: "assign", key: party.key } : { type: "view", table: party.tables[0] })} />
      ))}
    </div>
  );
}

function Overview({ t, compact, floor, go, onNew }) {
  const todo = todoOf(floor);
  const total = floor.parties.reduce((s, p) => s + p.people, 0);
  const clash = planProblems(floor.plan);
  return (
    <>
      <div style={{ fontSize: 16, fontWeight: 700 }}>{serviceLabel(floor.service)}: {total === 0 ? "nessun cliente" : `${people(total)}, ${floor.parties.length} ${floor.parties.length === 1 ? "gruppo" : "gruppi"}`}</div>
      <Legend floor={floor} />
      {clash.length > 0 && <Notice notice={{ tone: "error", text: `${clash.join(" ")} Spostalo con «Sposta».` }} />}
      {compact && todo.length > 0 && (
        <TillButton t={t} variant="primary" size={52} onClick={() => go({ type: "todo" })}>
          {todo.every((x) => x.assign && !x.warn) ? `${todo.length} da assegnare` : `${todo.length} da sistemare`}
        </TillButton>
      )}
      <div style={actions}>
        <TillButton t={t} size={52} icon={Move} style={grow} onClick={() => go({ type: "arrange" })}>Sposta</TillButton>
        <TillButton t={t} size={52} icon={ClipboardList} style={grow} onClick={() => go({ type: "prospetto" })}>Prospetto</TillButton>
        {floor.live && <TillButton t={t} size={52} icon={Plus} style={{ ...grow, flexBasis: compact ? "100%" : 130 }} onClick={() => onNew(null)}>Nuovo tavolo</TillButton>}
      </div>
      {!compact && (todo.length > 0
        ? <><SectionTitle t={t} style={{ marginTop: 10 }}>Da sistemare · {todo.length}</SectionTitle><TodoList t={t} todo={todo} go={go} /></>
        : <div style={{ fontSize: 16, color: t.inkSoft, lineHeight: 1.5, marginTop: 6 }}>{total > 0 ? "Tutti hanno un tavolo. " : ""}Tocca un tavolo per vedere chi c'è.</div>)}
    </>
  );
}

function TablePanel({ t, floor, number, go, onNew, onOpenOrder, onAvvia, onOpenReservation }) {
  const { plan, parties, info, live, today } = floor;
  const table = tableByNumber(plan, number);
  const here = partiesAt(parties, number);
  const party = here[0];
  const close = () => go({ type: "view" });
  if (!party) {
    const waiting = unassigned(parties);
    return (
      <>
        <PanelTitle t={t} title={`Tavolo ${number}`} subtitle={`Libero · ${table.seats} posti${table.max > table.seats ? `, al massimo ${table.max}` : ""}`} onClose={close} />
        {live && <TillButton t={t} variant="primary" size={52} icon={Plus} onClick={() => onNew(number)}>Apri il tavolo {number}</TillButton>}
        {waiting.length > 0 && <SectionTitle t={t}>Oppure metti qui</SectionTitle>}
        {waiting.map((p) => <RowButton key={p.key} t={t} title={partyName(p)} subtitle={`${coversLabel(p.covers)}${p.time ? ` · ${p.time}` : ""}`} onClick={() => go({ type: "assign", key: p.key, tables: [number] })} />)}
      </>
    );
  }
  const state = partyState(party, floor.info.get(number)?.status === "problem" ? 1 : 0);
  const look = TABLE_LOOK[state];
  const problems = partyProblems(plan, parties, party);
  return (
    <>
      <PanelTitle t={t} title={`${tablesLabel(party.doc)} · ${partyName(party)}`} onClose={close}
        pill={<StatusPill color={look.bg} style={{ color: look.ink }}>{TABLE_STATES[state].one}</StatusPill>}
        subtitle={`${coversLabel(party.covers)}${party.time ? ` · ore ${party.time}` : ""} · ${seatsAt(plan, party.tables)} posti${party.tables.length > 1 ? ` · qui ${people(info.get(number).people)}` : ""}`} />
      {party.notes && <div style={{ fontSize: 15, fontWeight: 600, color: STATUS.waiting, lineHeight: 1.4 }}>{party.notes}</div>}
      {problems.map((text) => <Notice key={text} notice={{ tone: "error", text }} />)}
      {here.slice(1).map((p) => <div key={p.key} style={{ fontSize: 15, color: t.inkSoft }}>Poi: <b>{partyName(p)}</b>, {people(p.people)}{p.time ? ` alle ${p.time}` : ""}</div>)}
      {party.kind === "order" && <TillButton t={t} variant="primary" size={56} icon={Utensils} onClick={() => onOpenOrder(party.id)}>Apri la comanda</TillButton>}
      {party.kind === "reservation" && today && <TillButton t={t} variant="primary" size={56} icon={Play} onClick={() => onAvvia(party.doc)}>Avvia (sono arrivati)</TillButton>}
      <div style={actions}>
        <TillButton t={t} size={52} style={grow} onClick={() => go({ type: "assign", key: party.key, tables: party.tables })}>Cambia tavolo</TillButton>
        {party.tables.length > 1 && <TillButton t={t} size={52} style={grow} onClick={() => go({ type: "separate", key: party.key, table: number })}>Separa</TillButton>}
        {party.kind === "reservation" && <TillButton t={t} size={52} style={grow} onClick={() => onOpenReservation(party.doc)}>Prenotazione</TillButton>}
      </div>
    </>
  );
}

// onArrange: anche spostare i tavoli, prima di confermare.
function AssignPanel({ t, floor, party, tables, busy, onConfirm, onCancel, onArrange = null, title = `Dove siede ${partyName(party)}?`, hint = "", cancelLabel = "Annulla" }) {
  const { error, warnings } = checkAssignment(floor.plan, floor.parties, party, tables);
  const same = [...tables].sort().join() === [...party.tables].sort().join();
  return (
    <>
      <PanelTitle t={t} title={title} subtitle={`${coversLabel(party.covers)}${party.time ? ` · ore ${party.time}` : ""}${hint ? `. ${hint}` : ""}`} />
      <div role="status" aria-label="Tavoli scelti" style={{ fontSize: 17, fontWeight: 700 }}>
        {tables.length === 0 ? "Nessun tavolo scelto" : `${tables.length > 1 ? "Tavoli" : "Tavolo"} ${tablesText(tables)} · ${seatsAt(floor.plan, tables)} posti${maxAt(floor.plan, tables) > seatsAt(floor.plan, tables) ? ` (massimo ${maxAt(floor.plan, tables)})` : ""}`}
      </div>
      {error ? <Notice notice={{ tone: "info", text: error }} /> : !same && warnings.map((w) => <Notice key={w} notice={{ tone: "error", text: w }} />)}
      {onArrange && <TillButton t={t} size={52} icon={Move} disabled={busy} onClick={onArrange}>Sposta i tavoli</TillButton>}
      <div style={actions}>
        <TillButton t={t} size={56} style={grow} disabled={busy} onClick={onCancel}>{cancelLabel}</TillButton>
        <TillButton t={t} variant="primary" size={56} style={{ ...grow, flexGrow: 2 }} disabled={busy || Boolean(error) || same} onClick={onConfirm}>
          {busy ? "Salvataggio…" : tables.length === 0 && !error ? "Lascia senza tavolo" : warnings.length > 0 && !same ? "Conferma lo stesso" : "Conferma"}
        </TillButton>
      </div>
    </>
  );
}

function SeparatePanel({ t, floor, party, number, busy, onSeparate, onCancel }) {
  const { plan } = floor;
  const drop = removeTable(plan, party, number);
  const rest = drop.tables.join();
  const choices = separationChoices(plan, party).filter((c) => c.tables.join() !== rest);
  return (
    <>
      <PanelTitle t={t} title={`Separa i tavoli ${tablesText(party.tables)}`} subtitle={`${partyName(party)}, ${people(party.people)}${party.kind === "order" ? ", già seduti: scegli dove restano." : "."}`} onClose={onCancel} closeLabel="Non separare" />
      <RowButton t={t} disabled={busy} title={`Togli solo il ${number}`} subtitle={drop.message} tone={drop.outcome === "kept" ? null : STATUS.danger} onClick={() => onSeparate(drop.tables)} />
      {choices.map((c) => (
        <RowButton key={c.label} t={t} disabled={busy} title={c.label} tone={c.tight ? STATUS.danger : null}
          subtitle={c.tables.length === 0 ? "Tutti i tavoli tornano liberi." : c.tight ? `Sono ${people(party.people)}: al ${c.tables[0]} ce ne stanno al massimo ${maxAt(plan, c.tables)}.` : "Gli altri tornano liberi."} onClick={() => onSeparate(c.tables)} />
      ))}
    </>
  );
}

// Panche o sedie, per i tavoli dati. «Miste» solo se nella sala standard lo sono.
function SeatingChoice({ t, label, tables, standard, onChange }) {
  const options = [...Object.entries(SEATINGS), ...(seatingOf(standard) === "mixed" ? [["mixed", "Miste"]] : [])].map(([value, text]) => ({ value, label: text }));
  return (
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "6px 12px" }}>
      <span style={{ fontSize: 15, fontWeight: 600, color: t.inkSoft }}>{label}</span>
      <Segmented t={t} label={label} options={options} value={seatingOf(tables)} onChange={onChange} />
    </div>
  );
}

function FurniturePanel({ t, floor, item, onRotate, onEdit, onRemove, onUndo, onDone }) {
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

function FurnitureEditPanel({ t, compact, draft, isNew, onChange, onSave, onCancel }) {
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

function ArrangePanel({ t, floor, standard, number, onRotate, onSeating, onStandard, onAddFurniture, onUndo, onReset, onSeparate, onDone }) {
  const table = number ? tableByNumber(floor.plan, number) : null;
  const block = table ? floor.blockOf(number) : [];
  const numbers = table ? block : floor.plan.tables.map((x) => x.number);
  const pick = (plan) => numbers.map((n) => tableByNumber(plan, n));
  return (
    <>
      <PanelTitle t={t} title={table ? `Sposta ${block.length > 1 ? `i tavoli ${tablesText(block)}` : `il tavolo ${number}`}` : "Sposta i tavoli"}
        subtitle={block.length > 1 ? "Uniti: si muovono insieme." : `${onAddFurniture && !table ? "Trascina i tavoli con il dito, o tocca un arredo." : "Trascina con il dito."} I tavoli valgono per ${floor.today ? "oggi" : dayText(floor.day, false)}, a pranzo e a cena.`} />
      {numbers.length > 0 && <SeatingChoice t={t} label={table ? "Sedute" : "Sedute di tutti i tavoli"} tables={pick(floor.plan)} standard={pick(standard)} onChange={(seating) => onSeating(numbers, seating)} />}
      {!table && onAddFurniture && <TillButton t={t} size={52} icon={Plus} onClick={onAddFurniture}>Aggiungi un arredo</TillButton>}
      {table && block.length === 1 && (
        <>
          <div style={actions}>
            <TillButton t={t} size={52} icon={RotateCw} style={grow} onClick={onRotate}>Gira</TillButton>
            {floor.movedTable(number) && <TillButton t={t} size={52} style={grow} onClick={onStandard}>Come sempre</TillButton>}
          </div>
        </>
      )}
      {block.length > 1 && <TillButton t={t} size={52} onClick={onSeparate}>Separa i tavoli</TillButton>}
      <div style={actions}>
        {floor.canUndo && <TillButton t={t} size={52} icon={Undo2} style={grow} onClick={onUndo}>Annulla</TillButton>}
        {!table && floor.moved && <TillButton t={t} size={52} style={grow} onClick={onReset}>Sala standard</TillButton>}
        <TillButton t={t} variant="primary" size={52} style={{ ...grow, flexGrow: 2 }} onClick={onDone}>Fine</TillButton>
      </div>
    </>
  );
}

/* ------------------------------------ schermata ------------------------------------ */

/**
 * sala: useSalaData · plan: la sala standard · onNew(numero|null) apre "Nuovo
 * tavolo" · onList: passa all'elenco · onBottomSpace(px|null): altezza del
 * pannello, per non coprirlo con il pulsante dell'assistente.
 * arriving: { party, start } chi si sta facendo sedere (core/seating.js >
 * arrivingParty) · onSeatArriving(tavoli) apre la comanda, → true se riesce ·
 * onCancelArriving torna a "Nuovo tavolo".
 */
export default function FloorScreen({ t, menu, session, sala, plan: standard, notes, onList, onNew, onOpenOrder, onOpenReservation, onAvvia, onBottomSpace, arriving = null, onSeatArriving, onCancelArriving }) {
  const compact = useCompactLayout();
  const floor = useFloor({ plan: standard, sala });
  const { plan, parties, info } = floor;
  const canFurnish = isAdminRole(session.role); // gli arredi sono della sala di ogni giorno
  const home = { type: arriving ? "place" : "view" };
  const [mode, setMode] = useState(home);
  const [chosen, setChosen] = useState([]); // i tavoli per chi è appena arrivato
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);
  const go = (next, message = null) => {
    const party = next.type === "assign" ? parties.find((p) => p.key === next.key) : null;
    // Il tavolo consigliato è già scelto: di solito basta confermare.
    setMode(party && !next.tables ? { ...next, tables: suggestTables(plan, parties, party) } : next.type === "view" && arriving ? home : next);
    setNotice(message);
  };
  const problem = (text) => text && setNotice({ tone: "error", text });

  const party = mode.key ? parties.find((p) => p.key === mode.key) : null;
  const gone = Boolean(mode.key) && !party && !busy;
  // Avviata, annullata, chiusa o spostata a un altro turno da un altro dispositivo.
  useEffect(() => { if (gone) { setMode({ type: "view" }); setNotice({ tone: "error", text: "Nel frattempo è cambiato qualcosa: questo gruppo non è più in questo turno." }); } }, [gone]);
  const table = mode.table && tableByNumber(plan, mode.table) ? mode.table : null;
  const item = mode.item ? furnitureById(plan, mode.item) : null;
  const { draft } = mode;

  // Chi è appena arrivato siede adesso: si guarda il turno in corso, con i
  // tavoli consigliati già scelti (di solito basta confermare).
  useEffect(() => { if (arriving) { floor.look(sala.now); setMode({ type: "place" }); setChosen([]); setNotice(null); } }, [arriving]); // eslint-disable-line react-hooks/exhaustive-deps
  const canSuggest = Boolean(arriving) && floor.ready && floor.live;
  useEffect(() => { if (canSuggest) setChosen(suggestGroup(plan, parties, arriving.party, arriving.start)); }, [arriving, canSuggest]); // eslint-disable-line react-hooks/exhaustive-deps
  const seatArriving = async () => {
    setBusy(true);
    const ok = await onSeatArriving(chosen);
    setBusy(false);
    // Avviando una prenotazione il motivo lo dà già sala.startError.
    if (!ok) { setNotice(arriving.party.key === "new" ? { tone: "error", text: "Tavolo non aperto: controlla la connessione e riprova." } : null); return; }
    setMode({ type: "view", table: chosen[0] });
    setNotice({ tone: "ok", text: `${chosen.length > 1 ? "Tavoli" : "Tavolo"} ${tablesText(chosen)}: salvato. Quando vuoi, apri la comanda.` });
  };

  const panelRef = useRef(null);
  useLayoutEffect(() => {
    if (!compact || !onBottomSpace || !panelRef.current) return undefined;
    const ro = new ResizeObserver(() => onBottomSpace(panelRef.current?.offsetHeight || 0));
    ro.observe(panelRef.current);
    return () => { ro.disconnect(); onBottomSpace(null); };
  }, [compact]); // eslint-disable-line react-hooks/exhaustive-deps

  const seat = async (who, tables, okText) => {
    setBusy(true);
    const res = await floor.seat(who, tables);
    setBusy(false);
    if (!res.ok) { problem(res.error); return; }
    const next = mode.type === "arrange" ? { type: "arrange", table: mode.table } : arriving ? home : { type: "view", table: tables[0] };
    setMode(next);
    setNotice(res.tell ? { tone: "error", text: `${okText} ${res.tell}` } : { tone: "ok", text: okText });
  };
  const seatedText = (who, tables) => (tables.length === 0 ? `${partyName(who)} è da assegnare.` : `${partyName(who)}: ${tables.length > 1 ? "tavoli" : "tavolo"} ${tablesText(tables)}.`);

  const separate = async (tables) => {
    const small = maxAt(plan, tables) < party.people;
    if (small && !await confirmAction({
      title: tables.length === 0 ? `${partyName(party)} torna da assegnare?` : `Lasciare ${people(party.people)} al ${tablesText(tables)}?`,
      message: tables.length === 0 ? `I tavoli ${tablesText(party.tables)} tornano liberi.` : `Ci sono al massimo ${maxAt(plan, tables)} posti.`, confirmLabel: "Separa",
    })) return;
    seat(party, tables, seatedText(party, tables));
  };

  // Tavoli appena accostati a un gruppo: unirli o no lo decide chi li sposta.
  const askJoin = async (moved, near) => {
    const proposal = joinProposal(parties, moved, near);
    if (!proposal) return;
    if (proposal.conflict) {
      setNotice({ tone: "info", text: `${proposal.conflict.map(partyName).join(" e ")} sono due gruppi diversi: i tavoli restano solo vicini.` });
      return;
    }
    if (await confirmAction({
      title: `Unire i tavoli ${tablesText(proposal.tables)}?`,
      message: `Diventano un tavolo solo per ${partyName(proposal.party)} (${people(proposal.party.people)}), con un conto unico.`, confirmLabel: "Unisci", cancelLabel: "Solo vicini",
    })) seat(proposal.party, proposal.tables, seatedText(proposal.party, proposal.tables));
  };

  const onMove = (target, dx, dy, snap) => {
    if (target.furniture) {
      const moved = movedFurniture(draft || furnitureById(plan, target.furniture), dx, dy);
      const wrong = furnitureProblem(moved, plan, standard);
      return { plan: withFurniture(plan, moved.id, moved), ok: !wrong, wrong, item: moved };
    }
    const { tables, ok } = moveTables(plan, floor.blockOf(target.table), dx, dy, snap);
    return { plan: withTables(plan, tables), ok, tables };
  };
  const onDrop = async (target, result) => {
    if (target.furniture) {
      setNotice(result.ok ? null : { tone: "error", text: `${result.wrong} È rimasto dov'era.` });
      if (draft) { if (result.ok) setMode((m) => ({ ...m, draft: result.item })); return; }
      setMode({ type: "arrange", item: target.furniture });
      if (result.ok) floor.putFurniture(target.furniture, result.item).then(problem);
      return;
    }
    const numbers = result.tables.map((x) => x.number);
    setMode({ type: "arrange", table: target.table });
    setNotice(null);
    if (!result.ok) { setNotice({ tone: "error", text: "Qui non ci sta: il tavolo è rimasto dov'era." }); return; }
    const before = neighborsOf(plan, numbers);
    const near = neighborsOf(result.plan, numbers).filter((n) => !before.includes(n));
    floor.place(result.tables).then(problem);
    askJoin(numbers, near);
  };
  const changeOne = (next, ok = true) => { setNotice(null); if (ok) floor.place([next]).then(problem); else problem("Qui non ci sta: prima fai spazio intorno."); };
  const changeSeating = (numbers, seating) => {
    setNotice(null);
    const changed = numbers.map((n) => tableByNumber(plan, n)).map((x) => ({ x, next: withSeating(x, seating, tableByNumber(standard, x.number)) })).filter(({ x, next }) => x.sides !== next.sides);
    if (changed.length > 0) floor.place(changed.map((c) => c.next)).then(problem);
  };
  // → true se l'arredo ci sta e si salva.
  const putFurniture = (next) => {
    const wrong = furnitureProblem(next, plan, standard);
    setNotice(wrong ? { tone: "error", text: wrong } : null);
    if (!wrong) floor.putFurniture(next.id, next).then(problem);
    return !wrong;
  };
  const removeFurniture = async () => {
    if (!await confirmAction({ title: `Togliere «${furnitureName(item)}»?`, message: "Sparisce dalla piantina di ogni giorno, per tutti.", confirmLabel: "Togli", danger: true })) return;
    setMode({ type: "arrange" });
    setNotice({ tone: "ok", text: `Tolto: ${furnitureName(item)}.` });
    floor.putFurniture(item.id, null).then(problem);
  };
  const addFurniture = () => { setNotice(null); setMode({ type: "furniture", isNew: true, draft: newFurniture({ ...plan, tables: [...plan.tables, ...standard.tables] }, `arredo-${Date.now()}`) }); };
  const undo = () => { setNotice(null); floor.undo().then(problem); };
  const reset = async () => {
    const apart = parties.filter((p) => p.tables.length > 1 && !isOneBlock(standard, p.tables));
    if (await confirmAction({
      title: "Rimettere la sala standard?",
      message: `I tavoli tornano al loro posto; chi è assegnato resta al suo tavolo.${apart.length > 0 ? ` I tavoli uniti di ${apart.map(partyName).join(", ")} finiranno lontani: andranno riavvicinati o separati.` : ""}`,
      confirmLabel: "Rimetti a posto",
    })) { setMode({ type: "arrange" }); floor.reset().then(problem); }
  };

  const onTap = (target) => {
    if (mode.type === "furniture") return;
    if (target?.furniture) { go({ type: "arrange", item: target.furniture }); return; }
    if (mode.type === "place") {
      if (target) { setNotice(null); setChosen((list) => (list.includes(target.table) ? list.filter((n) => n !== target.table) : [...list, target.table])); }
      return;
    }
    if (mode.type === "assign") {
      if (target) setMode((m) => ({ ...m, tables: m.tables.includes(target.table) ? m.tables.filter((n) => n !== target.table) : [...m.tables, target.table] }));
      return;
    }
    if (mode.type === "arrange") { setMode({ type: "arrange", table: target?.table }); return; }
    go({ type: "view", table: target?.table });
  };

  const choosing = mode.type === "assign" || mode.type === "place";
  const chooser = mode.type === "place" ? arriving?.party.key : mode.key;
  const selected = mode.type === "assign" ? mode.tables : arriving && !table ? chosen : table ? floor.blockOf(table) : party ? party.tables : [];
  const infoOf = (n) => {
    const i = info.get(n) || { status: "free", label: `Tavolo ${n}` };
    return { ...i, selected: selected.includes(n), dim: choosing && !selected.includes(n) && Boolean(i.party) && i.party.key !== chooser };
  };

  const panels = {
    view: () => (table
      ? <TablePanel t={t} floor={floor} number={table} go={go} onNew={onNew} onOpenOrder={onOpenOrder} onAvvia={onAvvia} onOpenReservation={onOpenReservation} />
      : <Overview t={t} compact={compact} floor={floor} go={go} onNew={onNew} />),
    todo: () => <><PanelTitle t={t} title="Da sistemare" onClose={() => go({ type: "view" })} /><TodoList t={t} todo={todoOf(floor)} go={go} /></>,
    assign: () => party && <AssignPanel t={t} floor={floor} party={party} tables={mode.tables} busy={busy} onCancel={() => go({ type: "view" })} onConfirm={() => seat(party, mode.tables, seatedText(party, mode.tables))} />,
    place: () => arriving && (
      <AssignPanel t={t} floor={floor} party={arriving.party} tables={chosen} busy={busy} title={arriving.party.name ? `Dove siede ${arriving.party.name}?` : "Dove si siedono?"}
        hint="Tocca i tavoli per aggiungerli o toglierli" onArrange={() => go({ type: "arrange" })} cancelLabel="Indietro" onCancel={onCancelArriving} onConfirm={seatArriving} />
    ),
    separate: () => party && <SeparatePanel t={t} floor={floor} party={party} number={mode.table} busy={busy} onSeparate={separate} onCancel={() => go({ type: "view", table: mode.table })} />,
    furniture: () => (
      <FurnitureEditPanel t={t} compact={compact} draft={draft} isNew={mode.isNew} onChange={(next) => { setNotice(null); setMode((m) => ({ ...m, draft: next })); }}
        onSave={() => { if (putFurniture(draft)) setMode({ type: "arrange", item: draft.id }); }} onCancel={() => go({ type: "arrange", item: mode.isNew ? null : draft.id })} />
    ),
    arrange: () => (item ? (
      <FurniturePanel t={t} floor={floor} item={item} onRotate={() => putFurniture(rotateFurniture(item))} onEdit={() => go({ type: "furniture", draft: item })}
        onRemove={removeFurniture} onUndo={undo} onDone={() => go({ type: "view" })} />
    ) : (
      <ArrangePanel t={t} floor={floor} standard={standard} number={table} onDone={() => go({ type: "view" })} onReset={reset} onUndo={undo}
        onSeating={changeSeating} onAddFurniture={canFurnish ? addFurniture : null}
        onRotate={() => { const r = rotateTable(plan, table); changeOne(r.table, r.ok); }}
        onStandard={() => { const x = tableByNumber(standard, table); changeOne(x, fits(plan, x, [table])); }}
        onSeparate={() => go({ type: "separate", key: info.get(table).party.key, table })} />
    )),
    prospetto: () => null,
  };

  const map = (
    <FloorMap plan={draft ? withFurniture(plan, draft.id, draft) : plan} infoOf={infoOf} groups={arriving && chosen.length > 1 ? [...floor.groups, chosen] : floor.groups} draggable={mode.type === "arrange" || mode.type === "furniture"}
      pickFurniture={canFurnish && ["view", "arrange", "furniture"].includes(mode.type)} pickOnly={draft?.id} selectedFurniture={draft?.id || item?.id} onMove={onMove} onDrop={onDrop} onTap={onTap} focus={selected[0]}
      insetLeft={compact ? 0 : 66} label={`Piantina, ${serviceLabel(floor.service).toLowerCase()} di ${dayText(floor.day, floor.today).toLowerCase()}`} />
  );
  const top = (
    <>
      {MODE_TEXT[mode.type] ? <ModeBar t={t} floor={floor} text={MODE_TEXT[item ? "furniture" : mode.type]} everyDay={Boolean(item || draft)} /> : <DayBar t={t} floor={floor} onList={onList} />}
      <StaffNotesStrip notes={notes} style={{ margin: "8px 12px" }} />
    </>
  );
  const startError = sala.startError ? { tone: "error", text: sala.startError } : null;
  const body = <>{(notice || startError) && <Notice notice={notice || startError} />}{panels[mode.type]()}</>;
  const prospetto = mode.type === "prospetto" && <ProspettoPanel t={t} menu={menu} session={session} floor={floor} sheet={compact} dayLabel={DAY_SHORT.format(new Date(`${floor.day}T12:00:00`))} onClose={() => go({ type: "view" })} />;

  if (compact) {
    return (
      <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", fontFamily: FONT, color: t.ink }}>
        {top}
        {map}
        <section ref={panelRef} aria-label="Dettagli della sala" style={{ maxHeight: "52%", overflowY: "auto", overscrollBehavior: "contain", padding: "12px 14px", display: "grid", gap: 10, background: t.bg, borderTop: `1px solid ${t.line}`, boxShadow: "0 -6px 18px rgba(0,0,0,.08)", flexShrink: 0, boxSizing: "border-box" }}>
          {body}
        </section>
        {prospetto}
      </div>
    );
  }
  return (
    <div style={{ flex: 1, minHeight: 0, display: "grid", gridTemplateColumns: `minmax(0, 1fr) ${SIDE_PANEL_WIDTH}`, gridTemplateRows: "minmax(0, 1fr)", fontFamily: FONT, color: t.ink }}>
      <div style={{ minHeight: 0, minWidth: 0, display: "flex", flexDirection: "column" }}>{top}{map}</div>
      {prospetto || (
        <section aria-label="Dettagli della sala" style={{ minHeight: 0, overflowY: "auto", padding: 18, display: "flex", flexDirection: "column", gap: 12, background: t.card, borderLeft: `1px solid ${t.line}` }}>
          {body}
        </section>
      )}
    </div>
  );
}
