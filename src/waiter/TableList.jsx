// Telefono › Tavoli: l'elenco dei tavoli aperti, le prenotazioni di oggi e i
// conti chiusi nel turno.
import React, { useState } from "react";
import { Plus, Users, Clock, Map as MapIcon } from "lucide-react";
import { formatCentsAsPrice, tableIdentity, currentShiftLabel } from "../shared";
import { orderTotalCents } from "../orders";
import { elapsedLabel, SyncBadge, tableStatus } from "../sala-shared";
import { ReceiptPanel, ReservationCard } from "../OrderUi";
import { ClosedOrderRow } from "../TillHistory";
import { StaffNotesBoard } from "../StaffNotes";
import { pendingDishes, pendingLabel } from "../orderDrafts";
import { FONT, STATUS, TillButton, SectionTitle, StatusPill, Notice } from "../TillUi";

// Several cards side by side once there's room (one column on a phone).
// Widest the tables screen gets on a large tablet (beyond, it's centred).
const WIDE_MAX = 1280;

const cardGrid = { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(340px, 100%), 1fr))", gap: 8 };

function TodaysReservations({ t, reservations, onOpen, onAvvia }) {
  if (reservations.length === 0) return null;
  return (
    <section aria-label="Prenotazioni di oggi" style={{ marginBottom: 22 }}>
      <SectionTitle t={t} color={t.secondary} style={{ marginBottom: 10 }}>Prenotazioni di oggi · {reservations.length}</SectionTitle>
      <div style={cardGrid}>
        {reservations.map((r) => <ReservationCard key={r.id} t={t} reservation={r} onOpen={onOpen} onAvvia={onAvvia} />)}
      </div>
    </section>
  );
}

function TableCard({ t, order, kitchenProblems, onOpen }) {
  const id = tableIdentity(order);
  const status = tableStatus(order, kitchenProblems);
  const covers = (order.covers?.adults || 0) + (order.covers?.children || 0);
  const pending = pendingDishes(order); // chosen on this device and not sent yet
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`${id.primary}${id.secondary ? ` (${id.secondary})` : ""} — ${status.label} — totale € ${formatCentsAsPrice(orderTotalCents(order))}${pending > 0 ? ` — ${pendingLabel(pending)}` : ""}`}
      className="mdp-btn"
      style={{
        position: "relative", display: "flex", flexDirection: "column", alignItems: "stretch", textAlign: "left", gap: 2,
        minHeight: 150, padding: "12px 12px 12px 18px", borderRadius: 16, border: `1.5px solid ${t.line}`,
        background: t.card, cursor: "pointer", fontFamily: FONT, color: t.ink, overflow: "hidden",
        boxShadow: "0 1px 4px rgba(0,0,0,0.05)", WebkitTapHighlightColor: "transparent",
      }}
    >
      <span aria-hidden="true" style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 6, background: status.color }} />
      <span style={{ fontSize: 21, fontWeight: 800, lineHeight: 1.15 }}>{id.primary}</span>
      {id.secondary && (
        <span style={{ fontSize: 15, fontWeight: 600, color: t.inkSoft, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{id.secondary}</span>
      )}
      <span style={{ display: "flex", gap: 10, fontSize: 13, color: t.inkSoft, marginTop: 2, flexWrap: "wrap" }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><Users size={13} /> {covers}</span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><Clock size={13} /> {elapsedLabel(order.openedAt)}</span>
      </span>
      <span style={{ marginTop: "auto", paddingTop: 8, fontSize: 19, fontWeight: 700 }}>€ {formatCentsAsPrice(orderTotalCents(order))}</span>
      <StatusPill color={status.color} style={{ alignSelf: "flex-start", marginTop: 4, whiteSpace: "normal", fontSize: 12, padding: "3px 8px" }}>{status.label}</StatusPill>
      {pending > 0 && <StatusPill color={STATUS.waiting} style={{ alignSelf: "flex-start", marginTop: 4, whiteSpace: "normal", fontSize: 12, padding: "3px 8px" }}>{pendingLabel(pending)}</StatusPill>}
      {order._hasPendingWrites && <span style={{ marginTop: 4 }}><SyncBadge t={t} hasPendingWrites /></span>}
    </button>
  );
}

export function TableList({ t, menu, session, notes, orders, kitchenProblemsByOrder = {}, shiftClosedOrders, onOpenNew, onOpenOrder, todaysReservations, onOpenReservation, onAvviaReservation, onMap = null, startError = "" }) {
  const [closedOrderId, setClosedOrderId] = useState(null);
  const closedOrder = shiftClosedOrders.find((o) => o.id === closedOrderId);
  const sorted = [...orders].sort((a, b) => (a.tableNumber || 0) - (b.tableNumber || 0));
  return (
    <div style={{ maxWidth: WIDE_MAX, margin: "0 auto", padding: "16px 16px 104px", fontFamily: FONT, color: t.ink }}>
      {onMap && <TillButton t={t} icon={MapIcon} onClick={onMap} style={{ width: "100%", marginBottom: 14 }}>Vedi la piantina</TillButton>}
      {startError && <div style={{ marginBottom: 14 }}><Notice notice={{ tone: "error", text: startError }} /></div>}
      <StaffNotesBoard t={t} notes={notes} session={session} />
      <TodaysReservations t={t} reservations={todaysReservations} onOpen={onOpenReservation} onAvvia={onAvviaReservation} />

      <SectionTitle t={t} color={t.secondary} style={{ marginBottom: 10 }}>Tavoli aperti · {sorted.length}</SectionTitle>
      {sorted.length === 0 && (
        <div style={{ textAlign: "center", color: t.inkSoft, fontSize: 16, padding: "28px 12px", border: `1.5px dashed ${t.line}`, borderRadius: 16 }}>
          Nessun tavolo aperto al momento.
          <div style={{ fontSize: 14, marginTop: 6 }}>Tocca «Nuovo tavolo» in basso per aprirne uno.</div>
        </div>
      )}
      <div data-testid="phone-tables-grid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 12 }}>
        {sorted.map((o) => (
          <TableCard key={o.id} t={t} order={o} kitchenProblems={kitchenProblemsByOrder[o.id] || 0} onOpen={() => onOpenOrder(o.id)} />
        ))}
      </div>

      {/* Tables closed during the current shift (§9 of the doc): they don't
          disappear from the screen entirely — they stay accessible here
          until the shift changes (afterwards, only from the History). */}
      {shiftClosedOrders.length > 0 && (
        <div style={{ marginTop: 28 }}>
          <SectionTitle t={t} color={t.secondary} style={{ marginBottom: 10 }}>Chiusi nel turno — {currentShiftLabel()}</SectionTitle>
          <div style={cardGrid}>
            {shiftClosedOrders.map((o) => (
              <ClosedOrderRow key={o.id} t={t} order={o} selected={false} onSelect={() => setClosedOrderId(o.id)} />
            ))}
          </div>
        </div>
      )}

      {/* Primary action of the screen, floating above the bottom bar: always
          in the same place, within reach of the thumb. */}
      <button type="button" onClick={onOpenNew} className="mdp-btn" style={{
        position: "fixed", right: 16, bottom: "calc(var(--mdp-bottom-nav, 0px) + 16px)", zIndex: 30,
        minHeight: 60, padding: "0 22px 0 18px", borderRadius: 18, border: "none", background: t.primary, color: t.bg,
        fontSize: 17, fontWeight: 700, fontFamily: FONT, cursor: "pointer", display: "flex", alignItems: "center", gap: 10,
        boxShadow: "0 6px 18px rgba(0,0,0,0.22)",
      }}>
        <Plus size={24} strokeWidth={2.5} /> Nuovo tavolo
      </button>

      {closedOrder && (
        <ReceiptPanel t={t} menu={menu} order={closedOrder} closed sheet backLabel="Tavoli" onClose={() => setClosedOrderId(null)} />
      )}
    </div>
  );
}
