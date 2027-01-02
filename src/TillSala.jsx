// Sala (waiter area) for the till — the full-screen POS layout shown inside
// the Windows client (desktop-client/) instead of the phone layout of
// Waiter.jsx. Same data and rules, shared through sala-shared.jsx; so the
// till can also replace a waiter's phone (open tables, take and send
// orders, edit lines, receipts, closing) when nobody has one at hand.
// Storico and Prenotazioni have till versions too (TillHistory.jsx,
// TillReservations.jsx) and, for admin accounts, so do Menù and Statistiche
// (TillMenu.jsx, TillStats.jsx): every section built from the same pieces
// (TillUi.jsx) and reached from the same top bar — at the till there's no
// phone-style Dashboard to go back to (StaffHome.jsx).
//
// Layout follows established guidance (docs/stampa-scontrini.md §4.1):
//  - floor at a glance: every open table is a tile in a grid that fills the
//    screen — number, name, covers, elapsed time, running total, status
//    written on a fixed colour;
//  - order screen split like common restaurant POS: menu tiles on the left
//    (every category at once in a grid, no search; categories and dish
//    tiles — with their photo — scroll together under the table header), the ticket in the side panel on the right.
//    Tapping a ticket line opens its editor right there (quantity, price —
//    offered, discounted, custom — note, removal): editing in context, the
//    total stays in view; changes apply only on "Salva";
//  - touch targets ≥ 48px, on-screen keypads (no keyboard at the till),
//    confirmation before irreversible actions, no "Esci" (it lives in the
//    client's settings);
//  - optional PIN lock (TillLock.jsx): after some minutes without touches,
//    at startup, or with "Blocca" in the top bar.
//
// No kitchen states ("uscita"): the kitchen has no screen, lines are just
// "sent" (see the Cucina note in docs/stampa-scontrini.md).
import React, { useState, useEffect, useRef, Suspense } from "react";
import { lazyScreen } from "./lazyScreen";
import {
  Plus, Users, Clock, Utensils, CalendarDays, History, LayoutGrid, BookOpen, BarChart3, UsersRound,
  Send, Lock, Printer, LogOut, Map as MapIcon, Power,
  MessageCircle,
} from "lucide-react";
import {
  THEMES, GlobalStyle, Logo, formatCentsAsPrice, tableIdentity, currentShiftLabel, BackButton,
} from "./shared";
import { orderTotalCents, markReceiptPrinted } from "./orders";
import { coversLabel } from "./reservationsData";
import { confirmAction } from "./confirmDialog";
import { staffLogout, logoutHiddenAtTill } from "./staffSession";
import { formatTime, elapsedLabel, SyncBadge, useSalaData, useOrderDraft, tableStatus } from "./sala-shared";
import { chosenTables, openOrderAt, tablesOf } from "./core/tables";
import { arrivingParty, bookedAt, bookedText, needsTableChoice, newTableStep, occupiedText, peopleOf } from "./core/seating";
import { useFloorPlan } from "./useFloor";
import { useMenus } from "./useMenus";
import FloorScreen from "./FloorScreen";
import { canCloseTill, closeTill } from "./closeTill";
import { orderableDish } from "./repeatOrder";
import { ChangeTableButton, LineEditor, CoversControl, DishTile, OrderMenuBar, RepeatRow, TicketLine, ReservationCard, DedicationPicker } from "./OrderUi";
import { StaffNotesBoard, StaffNotesStrip, useStaffNotes } from "./StaffNotes";
import { pendingDishes, pendingLabel } from "./orderDrafts";
import { usePrintJob } from "./usePrintJob";
import {
  TOUCH, FONT, STATUS, SIDE_PANEL_WIDTH, TillButton, Stepper, Keypad, SidePanel, SectionTitle, StatusPill, PrintStatusLine, CategoryGrid, Notice,
} from "./TillUi";
import { subscribeWaitingRequests } from "./customerRequestsData";
import { DEVELOPER_ROLE, isAdminRole } from "./staffData";
import { useNewSignals } from "./useAppHealth";
import { useTillLock, TillLockScreen } from "./TillLock";
import { GuideButton, TutorialGuide } from "./TutorialGuide";
import { useTutorials } from "./useTutorials";
import { useCan } from "./usePermissions";

const TillHistory = lazyScreen(() => import("./TillHistory"));
const TillReservations = lazyScreen(() => import("./TillReservations"));
const TillMenu = lazyScreen(() => import("./TillMenu"));
const TillStats = lazyScreen(() => import("./TillStats"));
const StaffSection = lazyScreen(() => import("./StaffSection"));
const FeedbackPage = lazyScreen(() => import("./FeedbackPage"));
const AppHealth = lazyScreen(() => import("./AppHealth"));

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

const DATE_LABEL = new Intl.DateTimeFormat("it-IT", { weekday: "long", day: "numeric", month: "long" });

/* --------------------------------- top bar --------------------------------- */

// Sempre nello stesso angolo, in ogni sezione: chi chiude la sera non deve cercarlo.
function CloseButton({ openTables }) {
  if (!canCloseTill()) return null;
  return (
    <button type="button" className="mdp-btn" aria-label="Chiudi programma" onClick={() => closeTill({ openTables })} style={{
      display: "grid", justifyItems: "center", alignContent: "center", gap: 2, minWidth: 76, height: 56, padding: "0 10px", borderRadius: 12, flexShrink: 0,
      border: `1.5px solid ${STATUS.danger}`, background: "#fff", color: STATUS.danger, fontSize: 15, fontWeight: 700, fontFamily: FONT, cursor: "pointer",
    }}>
      <Power size={20} aria-hidden="true" /> Chiudi
    </button>
  );
}

// Pulsante di servizio: icona sopra il nome, per lasciare posto alle sezioni.
const SMALL = { flexDirection: "column", gap: 2, fontSize: 12, padding: "0 6px", minWidth: 54, flexShrink: 0 };

function TopBar({ t, session, tab, onTab, openCount, withAdmin, onLock, onGuide, onFeedback, newSignals }) {
  const now = useClock();
  const can = useCan();
  const [waitingRequests, setWaitingRequests] = useState(0); // clienti che aspettano una risposta
  useEffect(() => subscribeWaitingRequests(setWaitingRequests, (err) => console.error("[till] Errore lettura richieste:", err)), []);
  const tabs = [
    { key: "floor", label: "Tavoli", icon: LayoutGrid, badge: openCount },
    ...(can("bookings.view") ? [{ key: "reservations", label: "Prenotazioni", icon: CalendarDays, badge: waitingRequests }] : []),
    ...(can("history.view") ? [{ key: "history", label: "Storico", icon: History }] : []),
    ...(withAdmin ? [{ key: "menu", label: "Menù", icon: BookOpen }] : []),
    ...(can("stats.view") ? [{ key: "stats", label: "Statistiche", icon: BarChart3 }] : []),
    { key: "staff", label: "Personale", icon: UsersRound },
  ];
  return (
    <div style={{
      display: "flex", alignItems: "center", gap: 14, padding: "10px 16px", minHeight: 76, flexShrink: 0,
      background: t.card, borderBottom: `1px solid ${t.line}`,
    }}>
      {/* Su uno schermo stretto prima del logo vengono le sezioni. */}
      <style>{"@media (max-width: 1100px) { .mdp-till-logo { display: none; } }"}</style>
      <span className="mdp-till-logo" style={{ flexShrink: 0 }}><Logo width={withAdmin ? 52 : 64} /></span>
      <nav aria-label="Sezioni della sala" style={{ display: "flex", gap: 6, minWidth: 0, overflowX: "auto" }}>
        {tabs.map((tb) => {
          const active = tab === tb.key;
          return (
            <button
              key={tb.key}
              type="button"
              onClick={() => onTab(tb.key)}
              aria-current={active ? "page" : undefined}
              className="mdp-btn"
              style={{
                display: "flex", alignItems: "center", gap: 8, minHeight: 56, padding: withAdmin ? "0 14px" : "0 20px", borderRadius: 12, flexShrink: 0, whiteSpace: "nowrap",
                border: `1.5px solid ${active ? t.primary : t.line}`, background: active ? t.primary : t.bg,
                color: active ? t.bg : t.ink, fontSize: 17, fontWeight: 600, cursor: "pointer", fontFamily: FONT,
              }}
            >
              <tb.icon size={20} /> {tb.label}
              {tb.badge > 0 && (
                <span style={{
                  minWidth: 26, height: 26, borderRadius: 13, padding: "0 7px", fontSize: 14, fontWeight: 700,
                  display: "inline-flex", alignItems: "center", justifyContent: "center",
                  background: active ? t.bg : t.primary, color: active ? t.primary : t.bg,
                }}>{tb.badge}</span>
              )}
            </button>
          );
        })}
      </nav>
      {onGuide && <GuideButton t={t} height={56} onClick={onGuide} />}
      <TillButton t={t} icon={MessageCircle} size={56} onClick={onFeedback} aria-label={newSignals > 0 ? `Segnala, ${newSignals} novità` : undefined} style={SMALL}>Segnala{newSignals > 0 ? ` · ${newSignals}` : ""}</TillButton>
      {/* PIN lock on (Menù › Impostazioni › Blocco cassa): lock it now. */}
      {onLock && (
        <TillButton t={t} icon={Lock} size={TOUCH} onClick={onLock} style={{ fontSize: 15, flexShrink: 0 }}>Blocca</TillButton>
      )}
      {/* Only for clients older than 1.4.0, which have no "Esci
          dall'account" in their settings yet (confirmed, see staffLogout). */}
      {!logoutHiddenAtTill() && (
        <TillButton t={t} icon={LogOut} size={TOUCH} onClick={staffLogout} style={{ fontSize: 15, color: t.inkSoft }}>Esci</TillButton>
      )}
      {/* Se manca spazio cede la data, non le sezioni. */}
      <div style={{ marginLeft: "auto", textAlign: "right", fontFamily: FONT, flexShrink: 1000, minWidth: 76, whiteSpace: "nowrap" }}>
        <div style={{ fontSize: 26, fontWeight: 700, color: t.ink, lineHeight: 1.1 }}>
          {now.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}
        </div>
        <div style={{ fontSize: 14, color: t.inkSoft, textTransform: "capitalize", overflow: "hidden", textOverflow: "ellipsis" }}>
          {DATE_LABEL.format(now)} · {currentShiftLabel()} · {session.name}
        </div>
      </div>
      <CloseButton openTables={openCount} />
    </div>
  );
}

/* ---------------------------------- floor ---------------------------------- */

function TableTile({ t, order, kitchenProblems, onOpen }) {
  const id = tableIdentity(order);
  const status = tableStatus(order, kitchenProblems);
  const covers = (order.covers?.adults || 0) + (order.covers?.children || 0);
  const pending = pendingDishes(order); // chosen at this till and not sent yet
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`${id.primary}${id.secondary ? ` (${id.secondary})` : ""} — ${status.label} — totale € ${formatCentsAsPrice(orderTotalCents(order))}${pending > 0 ? ` — ${pendingLabel(pending)}` : ""}`}
      className="mdp-btn"
      style={{
        position: "relative", display: "flex", flexDirection: "column", alignItems: "stretch", textAlign: "left",
        minHeight: 190, padding: "14px 16px 14px 22px", borderRadius: 16, border: `1.5px solid ${t.line}`,
        background: t.card, cursor: "pointer", fontFamily: FONT, color: t.ink, overflow: "hidden",
        boxShadow: "0 2px 8px rgba(0,0,0,0.05)",
      }}
    >
      <span aria-hidden="true" style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 8, background: status.color }} />
      <span style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
        <span style={{ fontSize: 15, color: t.inkSoft, fontWeight: 600, textTransform: "uppercase", letterSpacing: 0.6 }}>Tavolo</span>
        {order._hasPendingWrites && <SyncBadge t={t} hasPendingWrites />}
      </span>
      <span style={{ fontSize: 44, fontWeight: 700, lineHeight: 1.05 }}>{tablesOf(order)[0]}</span>
      {order.tableName && (
        <span style={{ fontSize: 16, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{order.tableName}</span>
      )}
      <span style={{ display: "flex", gap: 12, fontSize: 14, color: t.inkSoft, marginTop: 4 }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><Users size={14} /> {covers}</span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><Clock size={14} /> {elapsedLabel(order.openedAt)}</span>
      </span>
      <span style={{ marginTop: "auto", paddingTop: 10, fontSize: 22, fontWeight: 700 }}>€ {formatCentsAsPrice(orderTotalCents(order))}</span>
      <StatusPill color={status.color} style={{ alignSelf: "flex-start", marginTop: 6 }}>{status.label}</StatusPill>
      {pending > 0 && <StatusPill color={STATUS.waiting} style={{ alignSelf: "flex-start", marginTop: 6 }}>{pendingLabel(pending)}</StatusPill>}
    </button>
  );
}

function FloorView({ t, notes, session, orders, kitchenProblemsByOrder, todaysReservations, onNew, onOpen, onOpenReservation, onAvvia, onMap = null, startError = "" }) {
  const sorted = [...orders].sort((a, b) => (a.tableNumber || 0) - (b.tableNumber || 0));
  return (
    <div style={{ flex: 1, minHeight: 0, display: "flex" }}>
      <div style={{ flex: 1, minWidth: 0, overflowY: "auto", padding: "18px 20px 96px" }}>
        {onMap && <TillButton t={t} icon={MapIcon} onClick={onMap} style={{ marginBottom: 14 }}>Vedi la piantina</TillButton>}
        {startError && <div style={{ marginBottom: 14 }}><Notice notice={{ tone: "error", text: startError }} /></div>}
        <StaffNotesBoard t={t} notes={notes} session={session} />
        <div data-testid="till-floor-grid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(190px, 1fr))", gap: 14 }}>
          <button type="button" onClick={onNew} className="mdp-btn" style={{
            minHeight: 190, borderRadius: 16, border: `2px dashed ${t.primary}`, background: t.bg, color: t.primary,
            display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8,
            fontSize: 19, fontWeight: 700, cursor: "pointer", fontFamily: FONT,
          }}>
            <Plus size={40} strokeWidth={2.5} /> Nuovo tavolo
          </button>
          {sorted.map((o) => <TableTile key={o.id} t={t} order={o} kitchenProblems={kitchenProblemsByOrder[o.id] || 0} onOpen={() => onOpen(o.id)} />)}
        </div>
      </div>

      {todaysReservations.length > 0 && (
        <aside aria-label="Prenotazioni di oggi" style={{
          width: 320, flexShrink: 0, overflowY: "auto", padding: "18px 16px 96px", borderLeft: `1px solid ${t.line}`, background: t.card, fontFamily: FONT,
        }}>
          <SectionTitle t={t} color={t.secondary} style={{ marginBottom: 12 }}>Prenotazioni di oggi · {todaysReservations.length}</SectionTitle>
          <div style={{ display: "grid", gap: 10 }}>
            {todaysReservations.map((r) => <ReservationCard key={r.id} t={t} reservation={r} onOpen={onOpenReservation} onAvvia={onAvvia} stacked />)}
          </div>
        </aside>
      )}
    </div>
  );
}

/* ------------------------- table number keypad dialog ------------------------- */

// Opening a table: table number from the on-screen keypad, covers with
// steppers, optional name/notes. With `reservation`: starting a booked
// table (only the number is asked).
// If the people don't fit there, the main button leads to the floor plan to
// pick more tables (onPickOnMap); `initial`: the fields, coming back from it.
function NewTableDialog({ t, plan, openOrders, reservations = [], onCancel, onCreate, onPickOnMap, onGoTo, busy, reservation, initial = {}, error }) {
  const [digits, setDigits] = useState(String(initial.tableNumber || reservation?.tableNumber || ""));
  const [adults, setAdults] = useState(initial.adults || 0);
  const [children, setChildren] = useState(initial.children || 0);
  const [tableName, setTableName] = useState(initial.tableName || "");
  const [notes, setNotes] = useState(initial.notes || "");
  const number = parseInt(digits, 10) || 0;
  const tables = chosenTables(number, reservation, initial.joined);
  // Mentre si apre, la comanda appena creata arriva già nell'elenco: è la nostra, non un doppione.
  const alreadyOpen = busy ? null : openOrderAt(openOrders, tables);
  const booked = bookedAt(reservations, tables, reservation?.id);
  const fields = { tableNumber: number, tables, tableName: tableName.trim(), adults, children, notes, joined: initial.joined };
  const step = newTableStep(plan, { number, tables, people: peopleOf(reservation?.covers || fields) });

  const press = (k) => {
    if (k === "C") setDigits("");
    else if (k === "⌫") setDigits((d) => d.slice(0, -1));
    else setDigits((d) => (d.length >= 4 ? d : (d + k).replace(/^0+/, "")));
  };
  const inputStyle = {
    width: "100%", minHeight: 52, padding: "0 14px", borderRadius: 12, border: `1.5px solid ${t.line}`,
    background: t.card, color: t.ink, fontSize: 17, fontFamily: FONT, boxSizing: "border-box",
  };

  return (
    <div role="presentation" onClick={onCancel} style={{
      position: "fixed", inset: 0, zIndex: 100, background: "rgba(20,15,10,0.55)",
      display: "flex", alignItems: "center", justifyContent: "center", padding: 20,
    }}>
      <div role="dialog" aria-modal="true" aria-label={reservation ? `Avvia ${reservation.name || "prenotazione"}` : "Nuovo tavolo"} onClick={(e) => e.stopPropagation()} style={{
        width: "100%", maxWidth: reservation ? 440 : 820, maxHeight: "100%", overflowY: "auto", background: t.bg, borderRadius: 20,
        padding: 24, fontFamily: FONT, color: t.ink, boxShadow: "0 20px 60px rgba(0,0,0,0.3)",
      }}>
        <div style={{ fontSize: 26, fontWeight: 700, marginBottom: 4 }}>
          {reservation ? `Avvia ${reservation.name || "prenotazione"}` : "Nuovo tavolo"}
        </div>
        {reservation && (
          <div style={{ fontSize: 16, color: t.inkSoft, marginBottom: 8 }}>{coversLabel(reservation.covers)}{reservation.notes ? ` · ${reservation.notes}` : ""}</div>
        )}
        <div style={{ display: "grid", gridTemplateColumns: reservation ? "1fr" : "minmax(260px, 1fr) minmax(280px, 1.1fr)", gap: 24, marginTop: 12 }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 600, color: t.inkSoft, marginBottom: 6 }}>Numero tavolo</div>
            <div aria-label="Numero tavolo" role="textbox" aria-readonly="true" style={{
              minHeight: 72, borderRadius: 14, border: `2px solid ${t.primary}`, background: t.card, marginBottom: 12,
              display: "flex", alignItems: "center", justifyContent: "center", fontSize: 44, fontWeight: 700,
              color: digits ? t.ink : t.inkSoft,
            }}>{digits || "—"}</div>
            <Keypad t={t} onKey={press} />
          </div>
          {!reservation && (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div style={{ fontSize: 15, fontWeight: 600, color: t.inkSoft }}>Coperti</div>
              <Stepper t={t} label="Adulti" value={adults} onChange={setAdults} />
              <Stepper t={t} label="Bambini" value={children} onChange={setChildren} />
              <label style={{ fontSize: 15, fontWeight: 600, color: t.inkSoft }}>
                Nome (facoltativo)
                <input style={{ ...inputStyle, marginTop: 6 }} placeholder="es. Famiglia Rossi" value={tableName} onChange={(e) => setTableName(e.target.value)} />
              </label>
              <label style={{ fontSize: 15, fontWeight: 600, color: t.inkSoft }}>
                Note (allergie, richieste…)
                <input style={{ ...inputStyle, marginTop: 6 }} value={notes} onChange={(e) => setNotes(e.target.value)} />
              </label>
            </div>
          )}
        </div>

        {alreadyOpen && (
          <div role="alert" style={{ marginTop: 16, padding: "10px 14px", borderRadius: 12, background: "#fff4e0", color: "#7a4a00", fontSize: 16, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
            <span>{occupiedText(alreadyOpen, tables)}</span>
            <button type="button" onClick={() => onGoTo(alreadyOpen.id)} className="mdp-btn" style={{
              minHeight: TOUCH, padding: "0 16px", borderRadius: 10, border: "none", background: "#7a4a00", color: "#fff", fontSize: 15, fontWeight: 700, cursor: "pointer",
            }}>Vai al tavolo {tablesOf(alreadyOpen)[0]}</button>
          </div>
        )}
        {!alreadyOpen && booked && <div role="status" style={{ marginTop: 16, fontSize: 16, fontWeight: 600, color: STATUS.waiting }}>{bookedText(booked)}</div>}
        {error && <div style={{ marginTop: 16 }}><Notice notice={{ tone: "error", text: error }} /></div>}

        {step.map && step.text && <div style={{ marginTop: 16 }}><Notice notice={{ tone: "info", text: step.text }} /></div>}

        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginTop: 20 }}>
          <TillButton t={t} size={60} onClick={onCancel} style={{ flex: 1 }}>Annulla</TillButton>
          {step.map && number > 0 && !alreadyOpen && <TillButton t={t} size={60} disabled={busy} style={{ flex: 1.5 }} onClick={() => onCreate(fields)}>Apri solo il {number} lo stesso</TillButton>}
          <TillButton t={t} variant="primary" size={60} icon={step.map ? MapIcon : undefined} disabled={(!number && !step.map) || busy || Boolean(alreadyOpen)} style={{ flex: 2 }}
            onClick={() => (step.map ? onPickOnMap : onCreate)(fields)}>
            {busy ? "Apertura…" : step.map ? "Scegli i tavoli" : reservation ? "Apri comanda" : number ? `Apri tavolo ${number}` : "Apri tavolo"}
          </TillButton>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------- order screen ------------------------------- */

function OrderView({ t, menu, menuId, menus, menuCosts, order, senderName, notes, onBack, onChangeTable = null }) {
  const d = useOrderDraft({ menu, menuCosts, order, senderName });
  const [categoryId, setCategoryId] = useState(null);
  const menuScrollRef = useRef(null);
  const dishGridRef = useRef(null);
  const [editing, setEditing] = useState(null), [dedication, setDedication] = useState(""); // editing: { lineId, sent }
  const printer = usePrintJob();
  const id = tableIdentity(order);
  const locked = Boolean(order.receipt?.confirmedAt);

  const tabs = [
    ...d.normalItems.map((c) => ({ id: c.id, name: c.name })),
    ...(d.offMenuItems.length > 0 ? [{ id: "__offmenu__", name: "Fuori menù" }] : []),
  ];
  const activeTab = categoryId && tabs.some((tb) => tb.id === categoryId) ? categoryId : tabs[0]?.id;

  // Which tiles to show: the selected category. No dish search at the till:
  // the category grid is enough there, and the search field with its tag
  // chips took so much height that the dishes no longer fitted on screen.
  let tiles;
  if (activeTab === "__offmenu__") {
    tiles = d.offMenuItems.map((item) => ({ item, categoryId: item._categoryId, categoryName: item._categoryName, offMenu: true }));
  } else {
    const cat = d.normalItems.find((c) => c.id === activeTab);
    tiles = (cat?.items || []).map((item) => ({ item, categoryId: cat.id, categoryName: cat.name, offMenu: false }));
  }
  // A category tapped while its dishes would start low on the screen (small
  // till screen or zoom, long category grid): bring the dishes up.
  useEffect(() => {
    const box = menuScrollRef.current;
    const grid = dishGridRef.current;
    if (!categoryId || !box || !grid) return;
    const top = grid.getBoundingClientRect().top - box.getBoundingClientRect().top;
    if (top < 0 || top > box.clientHeight * 0.6) box.scrollTo({ top: box.scrollTop + top - 12, behavior: "smooth" });
  }, [categoryId]);
  const draftQty = (itemId) => d.draft.filter((l) => l.menuItemId === itemId).reduce((s, l) => s + l.quantity, 0);
  // Every category at once (CategoryGrid): how many dishes, how many already
  // picked and not sent yet.
  const categoryCards = tabs.map((tb) => {
    const items = tb.id === "__offmenu__" ? d.offMenuItems : d.normalItems.find((c) => c.id === tb.id)?.items || [];
    const inDraft = items.reduce((n, item) => n + draftQty(item.id), 0);
    return {
      id: tb.id, name: tb.name, highlight: inDraft > 0,
      detail: `${items.length} ${items.length === 1 ? "piatto" : "piatti"}${inDraft > 0 ? ` · ${inDraft} da inviare` : ""}`,
      ...(tb.id === "__offmenu__" ? { accent: STATUS.waiting, icon: <Utensils size={16} /> } : null),
    };
  });

  const sentLines = order.items || [];
  const editingLine = editing
    ? (editing.sent ? sentLines : d.draft).find((l) => l.lineId === editing.lineId)
    : null;

  const saveLine = (patch) => d.saveLine(editing, patch);
  const confirmRemove = () => confirmAction({ title: `Rimuovere ${editingLine.name}?`, message: "Il piatto è già stato inviato: viene tolto dalla comanda e dal conto.", confirmLabel: "Rimuovi", danger: true });
  const removeLine = async () => { if ((!editing.sent || await confirmRemove()) && await d.removeLine(editing)) setEditing(null); };

  const printReceipt = async () => {
    if (d.draftCount > 0) {
      const go = await confirmAction({
        title: "Ci sono piatti non inviati",
        message: `${d.draftCount} piatti nella sezione "Da inviare" non sono ancora nella comanda e non compariranno sul preconto.`,
        confirmLabel: "Stampa comunque",
      });
      if (!go) return;
    }
    printer.print(order, menu, dedication ? { dedication } : undefined);
    markReceiptPrinted(order.id).catch((err) => console.error("[till] Registrazione stampa fallita:", err));
  };

  const doClose = async () => {
    const pending = d.draftCount > 0 ? ` Attenzione: ${d.draftCount} piatti non ancora inviati verranno persi.` : "";
    const confirmed = await confirmAction({
      title: `Chiudere ${id.primary}?`,
      message: `${sentLines.length} voci ordinate — totale € ${formatCentsAsPrice(orderTotalCents(order))}. La comanda viene archiviata nello storico.${pending}`,
      confirmLabel: "Chiudi tavolo",
      danger: true,
    });
    if (confirmed && await d.closeTable()) onBack();
  };

  const ticket = (
    <SidePanel
      t={t}
      label="Comanda del tavolo"
      header={<SectionTitle t={t}>Comanda — {id.primary}</SectionTitle>}
      footer={(
        <>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <span style={{ fontSize: 18, fontWeight: 600 }}>Totale</span>
            <span data-testid="till-order-total" style={{ fontSize: 30, fontWeight: 800 }}>€ {formatCentsAsPrice(d.totalCents)}</span>
          </div>
          {d.copertoCents > 0 && <div style={{ fontSize: 14, color: t.inkSoft, marginTop: -8, textAlign: "right" }}>di cui coperto € {formatCentsAsPrice(d.copertoCents)}</div>}
          {d.sendError && <div role="alert" style={{ color: STATUS.danger, fontSize: 15 }}>{d.sendError}</div>}
          <TillButton t={t} variant="primary" size={64} icon={Send} disabled={d.sending || d.draftCount === 0} onClick={d.send}>
            {d.sending ? "Invio…" : `Invia comanda (${d.draftCount})`}
          </TillButton>
          <PrintStatusLine status={d.kitchenTicket.status} label="Stampa comanda cucina" prefix="Comanda cucina" />
          {d.kitchenTicket.problems.length > 0 && (
            <div role="group" aria-label="Comande cucina non stampate" style={{ display: "grid", gap: 10, padding: 12, borderRadius: 12, border: `2px solid ${STATUS.danger}` }}>
              {d.kitchenTicket.problems.map((p) => (
                <div key={p.id} style={{ display: "grid", gap: 8 }}>
                  <div style={{ fontSize: 15, fontWeight: 700, color: STATUS.danger, lineHeight: 1.35 }}>⚠ {p.title}: {p.status.text}</div>
                  <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 8 }}>
                    <TillButton t={t} icon={Printer} disabled={d.kitchenTicket.busy} onClick={p.retry} style={{ padding: "0 8px", whiteSpace: "nowrap" }}>Ristampa comanda cucina</TillButton>
                    <TillButton t={t} variant="ghost" disabled={d.kitchenTicket.busy} onClick={p.dismiss}>Ignora</TillButton>
                  </div>
                </div>
              ))}
            </div>
          )}
          <DedicationPicker t={t} value={dedication} onChange={setDedication} compact />
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <TillButton t={t} icon={Printer} disabled={printer.busy} onClick={printReceipt} style={{ padding: "0 8px", whiteSpace: "nowrap" }}>{printer.failed ? "Riprova stampa" : "Stampa preconto"}</TillButton>
            <TillButton t={t} variant="danger" icon={Lock} disabled={d.closing} onClick={doClose} style={{ padding: "0 8px", whiteSpace: "nowrap" }}>{d.closing ? "Chiusura…" : "Chiudi tavolo"}</TillButton>
          </div>
          <PrintStatusLine status={printer.status} />
        </>
      )}
    >
      {sentLines.length === 0 && d.draft.length === 0 && (
        <div style={{ color: t.inkSoft, fontSize: 17, padding: "16px 0", lineHeight: 1.5 }}>
          Ancora nulla per questo tavolo.<br />Tocca un piatto a sinistra per aggiungerlo.
        </div>
      )}
      {d.draft.length > 0 && (
        <div role="group" aria-label="Da inviare" style={{ borderRadius: 14, border: `2px solid ${t.primary}`, padding: "8px 12px", background: `${t.primary}0d`, marginBottom: 14 }}>
          <SectionTitle t={t} color={t.primary} style={{ margin: "2px 0 2px" }}>Da inviare · tocca una riga per modificarla</SectionTitle>
          {d.draft.map((l) => <TicketLine key={l.lineId} t={t} line={l} sent={false} onSelect={() => setEditing({ lineId: l.lineId, sent: false })} />)}
        </div>
      )}
      {sentLines.length > 0 && (
        <div role="group" aria-label="Già inviato">
          <SectionTitle t={t} color={STATUS.ok} style={{ margin: "4px 0 2px" }}>Già inviato{locked ? " · preconto confermato" : ""}</SectionTitle>
          {sentLines.map((l) => <TicketLine key={l.lineId} t={t} line={l} sent onSelect={() => setEditing({ lineId: l.lineId, sent: true })} />)}
        </div>
      )}
    </SidePanel>
  );

  return (
    <div style={{ flex: 1, minHeight: 0, display: "grid", gridTemplateColumns: `minmax(0, 1fr) ${SIDE_PANEL_WIDTH}`, fontFamily: FONT, color: t.ink }}>
      <section aria-label="Menu" style={{ display: "flex", flexDirection: "column", minHeight: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16, padding: "14px 20px", borderBottom: `1px solid ${t.line}`, flexWrap: "wrap" }}>
          <BackButton t={t} onClick={onBack} label="Tavoli" />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 26, fontWeight: 700, lineHeight: 1.1 }}>
              {id.primary}{id.secondary && <span style={{ fontSize: 17, fontWeight: 500, color: t.inkSoft }}> · {id.secondary}</span>}
            </div>
            <div style={{ fontSize: 14, color: t.inkSoft, display: "flex", gap: 10, alignItems: "center", marginTop: 2 }}>
              <span>Aperto alle {formatTime(order.openedAt) || "—"}</span>
              <SyncBadge t={t} hasPendingWrites={order._hasPendingWrites} />
            </div>
            {order.notes && <div style={{ fontSize: 14, color: STATUS.waiting, marginTop: 2, fontWeight: 600 }}>{order.notes}</div>}
          </div>
          {onChangeTable && <ChangeTableButton t={t} onClick={onChangeTable} />}
          <div style={{ marginLeft: "auto" }}><CoversControl t={t} order={order} /></div>
        </div>

        {/* Categories and dishes scroll together under the table header: with
            a long menu the category grid alone can fill a small till screen,
            and the dishes must stay reachable at any size and zoom. */}
        <div ref={menuScrollRef} data-testid="till-menu-scroll" style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "12px 20px 96px" }}>
          <StaffNotesStrip notes={notes} style={{ marginBottom: 12 }} />
          <OrderMenuBar t={t} order={order} menus={menus} menuId={menuId} style={{ padding: "0 0 12px" }} />
          <RepeatRow t={t} dishes={d.repeatRow} draft={d.draft} onAdd={d.repeat} onRemoveOne={d.takeBackOne} style={{ marginBottom: 14 }} />
          <CategoryGrid t={t} label="Categorie del menù" minWidth={150} categories={categoryCards}
            activeId={activeTab} onSelect={setCategoryId} />
          <div ref={dishGridRef} aria-label="Piatti" role="group" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))", gap: 12, marginTop: 14 }}>
            {tiles.map(({ item, categoryId: cId, categoryName, offMenu }) => (
              <DishTile key={`${cId}-${item.id}`} t={t} item={item} offMenu={offMenu} quantityInDraft={draftQty(item.id)}
                onAdd={() => d.addToDraft(item, cId, categoryName)} onRemove={() => d.removeOneFromDraft(item.id)} />
            ))}
          </div>
        </div>
      </section>

      {editingLine
        ? <LineEditor key={editingLine.lineId} t={t} menu={menu} line={editingLine} sent={editing.sent} locked={editing.sent && locked}
            onSave={saveLine} onRemove={removeLine}
            onRepeat={editing.sent && orderableDish(editingLine, menu) ? () => { d.repeat({ ...orderableDish(editingLine, menu), notes: editingLine.notes }); setEditing(null); } : null}
            onClose={() => setEditing(null)} />
        : ticket}
    </div>
  );
}

/* ---------------------------------- shell ---------------------------------- */

// admin: menu editing props from StaffHome/MenuApp (onPatch, onRestore,
// onExit) — present only for admin accounts, and it adds the Menù and
// Statistiche sections.
export default function TillSala({ menu, session, initialTab = "floor", admin = null }) {
  const t = THEMES[menu?.theme] || THEMES.minimal;
  const sala = useSalaData({ menu, session });
  const menus = useMenus(menu);
  const roomReady = sala.ordersReady && menus.ready;
  const notes = useStaffNotes();
  const tillLock = useTillLock();
  const [guideOpen, setGuideOpen] = useState(false);
  const [page, setPage] = useState(null); // pagina intera: "feedback" | "health"
  const newSignals = useNewSignals(session.role === DEVELOPER_ROLE);
  const { plan, view: floorView, setView: setFloorView, restoreView } = useFloorPlan();
  const withAdmin = Boolean(admin);
  const can = useCan();
  const guide = useTutorials({ uid: session.user.uid, isAdmin: withAdmin, device: "till" });
  const [tab, setTab] = useState(() => (!withAdmin && (initialTab === "menu" || initialTab === "stats") ? "floor" : initialTab)); // floor | reservations | history | menu | stats
  const [openOrderId, setOpenOrderId] = useState(null);
  const [dialog, setDialog] = useState(null); // { reservation?, initial? }
  // Someone to seat on the floor plan: { fields, reservation, party, start }.
  const [arriving, setArriving] = useState(null);
  const [moving, setMoving] = useState(null); // comanda (id) a cui cambiare tavolo sulla piantina
  // A reservation of today tapped in Tavoli: Prenotazioni opens on it.
  const [reservationToOpen, setReservationToOpen] = useState(null);
  const [busy, setBusy] = useState(false);

  const currentOrder = openOrderId ? sala.orders.find((o) => o.id === openOrderId) : null;
  const goToOrder = (orderId) => { setTab("floor"); setOpenOrderId(orderId); };

  const openOrStart = async (fields, reservation) => {
    setBusy(true);
    const newId = reservation ? await sala.startFromReservation(reservation, fields.tables) : await sala.createTable(fields);
    setBusy(false);
    return newId;
  };
  // Il server può rispondere tardi: se intanto si è annullato, si resta dove si è.
  const shownDialog = useRef(null);
  shownDialog.current = dialog;
  const create = async (fields) => {
    const newId = await openOrStart(fields, dialog?.reservation);
    if (newId && shownDialog.current === dialog) { setDialog(null); goToOrder(newId); }
  };
  const seatOnMap = (fields, reservation, fromForm) => {
    goTab("floor");
    setArriving({ fields, reservation, party: arrivingParty(fields, reservation), start: fields.tableNumber, fromForm });
    setFloorView("map", { remember: false });
    setDialog(null);
  };
  const seatGuests = async ({ fields, reservation }, tables) => {
    const newId = await openOrStart({ ...fields, tableNumber: tables[0], tables }, reservation);
    if (newId) setArriving(null);
    return newId;
  };
  const cancelArriving = () => {
    restoreView();
    if (arriving.fromForm) setDialog({ reservation: arriving.reservation, initial: arriving.fields });
    setArriving(null);
  };
  const changeTable = (orderId) => {
    goTab("floor");
    setMoving(orderId);
    setFloorView("map", { remember: false });
  };

  const onAvvia = async (reservation) => {
    if (needsTableChoice(reservation, sala.orders)) {
      if (plan) seatOnMap({ tables: [] }, reservation, false);
      else setDialog({ reservation });
      return;
    }
    setBusy(true);
    const newId = await sala.startFromReservation(reservation);
    setBusy(false);
    if (newId) goToOrder(newId);
  };

  const goTab = (key) => {
    setTab(key);
    setOpenOrderId(null);
    setArriving(null);
    setMoving(null);
    setReservationToOpen(null);
  };
  const openReservation = (reservation) => {
    goTab("reservations");
    setReservationToOpen(reservation);
  };
  const loading = <div style={{ padding: 40, color: t.inkSoft, fontSize: 18, fontFamily: FONT }}>Caricamento…</div>;

  return (
    <div className="mdp-root" style={{ height: "100vh", display: "flex", flexDirection: "column", background: t.bg, overflow: "hidden" }}>
      <GlobalStyle t={t} />
      <TopBar t={t} session={session} tab={tab} onTab={goTab} openCount={sala.orders.length} withAdmin={withAdmin} onLock={tillLock.active ? tillLock.lock : null} onGuide={guide.enabled ? () => setGuideOpen(true) : null}
        onFeedback={() => setPage("feedback")} newSignals={newSignals} />
      {!tillLock.locked && (
        <Suspense fallback={null}>
          {page === "feedback" && <FeedbackPage t={t} session={session} backLabel="Indietro" onBack={() => setPage(null)} onHealth={can("app.view") ? () => setPage("health") : null} />}
          {page === "health" && can("app.view") && <AppHealth t={t} session={session} backLabel="Segnala" onBack={() => setPage("feedback")} />}
        </Suspense>
      )}
      {guideOpen && !tillLock.locked && <TutorialGuide t={t} device="till" guide={guide} screen={tab === "floor" && currentOrder ? "order" : tab} onBack={() => setGuideOpen(false)} />}

      {tab === "menu" && withAdmin && (
        <Suspense fallback={loading}>
          <TillMenu t={t} menu={menu} admin={admin} />
        </Suspense>
      )}

      {tab === "staff" && (
        <Suspense fallback={loading}>
          <StaffSection t={t} session={session} />
        </Suspense>
      )}

      {tab === "stats" && can("stats.view") && (
        <Suspense fallback={loading}>
          <TillStats t={t} />
        </Suspense>
      )}

      {tab === "history" && (
        <Suspense fallback={loading}>
          <TillHistory t={t} menu={menu} isAdmin={isAdminRole(session.role)} />
        </Suspense>
      )}

      {tab === "reservations" && (
        <Suspense fallback={loading}>
          <TillReservations t={t} menu={menu} session={session} initialReservation={reservationToOpen} onAvvia={onAvvia} onGoToTable={goToOrder} />
        </Suspense>
      )}

      {tab === "floor" && (!roomReady || plan === undefined) && (
        <div style={{ padding: 40, color: t.inkSoft, fontSize: 18, fontFamily: FONT }}>Caricamento tavoli…</div>
      )}

      {tab === "floor" && roomReady && openOrderId && currentOrder && (
        <OrderView key={currentOrder.id} t={t} menu={menus.forOrder(currentOrder).menu} menuId={menus.forOrder(currentOrder).id} menus={menus.all} menuCosts={sala.menuCosts} order={currentOrder} senderName={session.name} notes={notes} onBack={() => setOpenOrderId(null)} onChangeTable={plan ? () => changeTable(currentOrder.id) : null} />
      )}

      {tab === "floor" && roomReady && openOrderId && !currentOrder && (
        <div style={{ padding: 40, fontFamily: FONT, fontSize: 18, color: t.inkSoft, display: "grid", gap: 16, justifyItems: "start" }}>
          Questo tavolo non è più aperto.
          <BackButton t={t} onClick={() => setOpenOrderId(null)} label="Tavoli" />
        </div>
      )}

      {tab === "floor" && roomReady && !openOrderId && plan && floorView === "map" && (
        <FloorScreen t={t} menu={menu} session={session} sala={sala} plan={plan} notes={notes}
          onList={() => setFloorView("list")} onNew={(fields) => setDialog({ initial: fields })}
          arriving={arriving} onSeat={seatGuests} onCancelArriving={cancelArriving} moving={moving} onMoved={() => setMoving(null)}
          onOpenOrder={setOpenOrderId} onOpenReservation={openReservation} onAvvia={onAvvia} />
      )}

      {tab === "floor" && roomReady && !openOrderId && (plan === null || (plan && floorView === "list")) && (
        <FloorView
          onMap={plan ? () => setFloorView("map") : null} startError={sala.startError}
          t={t} notes={notes} session={session} orders={sala.orders} kitchenProblemsByOrder={sala.kitchenProblemsByOrder} todaysReservations={sala.todaysReservations}
          onNew={() => setDialog({})} onOpen={setOpenOrderId} onOpenReservation={openReservation} onAvvia={onAvvia}
        />
      )}

      {dialog && (
        <NewTableDialog
          t={t} plan={plan} openOrders={sala.orders} reservations={sala.todaysReservations} reservation={dialog.reservation} initial={dialog.initial} busy={busy} error={sala.startError}
          onCancel={() => setDialog(null)} onCreate={create} onPickOnMap={(fields) => seatOnMap(fields, dialog.reservation, true)}
          onGoTo={(orderId) => { setDialog(null); goToOrder(orderId); }}
        />
      )}

      {tillLock.locked && <TillLockScreen t={t} config={tillLock.config} sessionName={session.name} openTables={sala.orders.length} onUnlock={tillLock.unlock} />}
    </div>
  );
}
