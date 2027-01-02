// Tavoli — digital order taking on phones (see docs/comande-camerieri.md):
// the "Tavoli" section of the phone app (PhoneApp.jsx), loaded only in the
// staff area, never from the public site.
//
// Inside the Windows till client the same area is shown with the
// full-screen POS layout of TillSala.jsx instead; data and rules are shared
// through sala-shared.jsx, and the order screen's pieces (line editor,
// covers, dish tiles) through OrderUi.jsx — so the phone works like the
// till, laid out for one hand:
//  - tables as tiles (number, name, covers, time, total, status written on
//    a fixed colour), "Nuovo tavolo" as a floating button in thumb reach;
//  - a table's order on its own full screen: dishes as tiles in two
//    columns (one tap = one more, the count on the tile, the dish's photo),
//    every category at a glance in a grid at the top (tap → its section);
//    once the grid has scrolled away, a "Categorie" button appears under the
//    search, shows the category in view and reopens the grid from anywhere;
//    and one bar at
//    the bottom that never moves — "Comanda" (the ticket) on the left,
//    "Invia comanda" (or "Preconto") on the right;
//  - the ticket and a line's editor open as full-screen pages, like the
//    till's side panel: tap a line to change quantity, price (offered,
//    discount, custom), note, or to remove it — applied only on "Salva".
//
// On a tablet (a screen wider than a phone: useCompactLayout) the same
// screens use the whole width: tables and today's reservations fill more
// columns, and a table's order is split like the till's — dishes on the
// left, the ticket always in view on the right (with the line editor and
// the receipt opening there, in its place), no bar at the bottom.
import React, { useState, useEffect } from "react";
import FloorScreen from "./FloorScreen";
import { THEMES } from "./shared";
import { useSalaData } from "./sala-shared";
import { useStaffNotes } from "./StaffNotes";
import { arrivingParty, needsTableChoice } from "./core/seating";
import { useFloorPlan } from "./useFloor";
import { useMenus } from "./useMenus";
import { FONT, TillButton } from "./TillUi";
import { TableList } from "./waiter/TableList";
import { NewTableForm } from "./waiter/NewTableForm";
import { OrderDetail } from "./waiter/OrderDetail";
import { VoiceCommand } from "./VoiceCommand";
import { orderableDishes } from "./core/dishSearch";
import { voiceCommandsOn } from "./core/orderingOptions";
import { otherRequestCard, whichTableCard } from "./waiter/voiceCards";

const BUTTON_SPACE = 72; // «Nuovo tavolo» e il pulsante dell'assistente, uno sopra l'altro

// The "Tavoli" section of the phone app (PhoneApp.jsx). setImmersive: hides
// the app's bars while a task screen (a table, a new table) is open.
// request: sent from Prenotazioni — { type: "avvia", reservation } starts a
// booked table, { type: "open", orderId } opens one already started.
// onOpenReservation: the other way, a reservation of today opened in
// Prenotazioni.
// onSection, assistant: what a spoken command can ask of the app around
// ("prenotazioni", or a request only the assistant can carry out: voiceCards.js).
export function WaiterPanel({ menu, session, setImmersive = () => {}, setBottomSpace = () => {}, setCovered = () => {}, request = null, onRequestHandled = () => {}, onOpenReservation = () => {}, onSection = null, assistant = null, onGuide = null }) {
  const t = THEMES[menu?.theme] || THEMES.minimal;
  const sala = useSalaData({ menu, session });
  const menus = useMenus(menu);
  const { plan, view: floorView, setView: setFloorView, restoreView } = useFloorPlan();
  const { orders, ordersReady, shiftClosedOrders, todaysReservations, menuCosts, kitchenProblemsByOrder, createTable: openTable, startFromReservation, startError } = sala;
  const notes = useStaffNotes();
  const [view, setView] = useState({ mode: "list" }); // list | new (reservation?) | detail
  const [creating, setCreating] = useState(false);
  // Someone to seat on the floor plan: { fields, reservation, party, start, spoken }.
  const [arriving, setArriving] = useState(null);
  const [moving, setMoving] = useState(null); // comanda (id) a cui cambiare tavolo sulla piantina

  useEffect(() => {
    setImmersive(view.mode !== "list");
    window.scrollTo(0, 0);
  }, [view.mode]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => setImmersive(false), []); // eslint-disable-line react-hooks/exhaustive-deps

  const openOrStart = async (fields, reservation) => {
    setCreating(true);
    const id = reservation ? await startFromReservation(reservation, fields.tables) : await openTable(fields);
    setCreating(false);
    return id;
  };
  // Il server può rispondere tardi: se intanto si è andati altrove, ci si resta.
  const showOpened = (id, spoken) => { if (id) setView((now) => (now === view ? { mode: "detail", orderId: id, spoken } : now)); };
  const createTable = async (fields) => {
    showOpened(await openOrStart(fields, view.reservation), view.spoken);
  };

  // Comandi a voce (core/voiceCommands.js): qui quelli che portano da un'altra parte.
  const [voiceCard, setVoiceCard] = useState(null);
  const [panelSpace, setPanelSpace] = useState(null); // quanto occupa in basso la piantina
  const [covering, setCovering] = useState(false);
  const reportSpace = (px) => { setPanelSpace(px); setBottomSpace(px); };
  const reportCover = (on) => { setCovering(on); setCovered(on); };
  const newTable = (tableNumber, spoken = null, adults = null) => setView({ mode: "new", initial: { ...(tableNumber ? { tableNumber } : null), ...(adults ? { adults } : null) }, spoken });
  const onVoice = (command, heard, others = [], where = { schermata: "Tavoli" }) => {
    if (command.type === "open") { setView({ mode: "detail", orderId: command.orderId }); return null; }
    if (command.type === "new") { newTable(command.tableNumber, null, command.adults); return null; }
    if (command.type === "section" && onSection) {
      if (!onSection(command.key)) return { text: "Il tuo accesso non ha quella sezione.", tone: "info" };
      setView({ mode: "list" });
      return null;
    }
    if (command.type === "dishes") {
      if (command.orderId) { setView({ mode: "detail", orderId: command.orderId, spoken: command }); return null; }
      return whichTableCard(command, orders, {
        onOrder: (orderId, spoken) => { setView({ mode: "detail", orderId, spoken }); },
        onNew: (tableNumber, spoken) => { newTable(tableNumber, spoken); },
      });
    }
    if (["send", "receipt", "undo"].includes(command.type)) return { text: "Apri prima un tavolo, poi ripeti.", tone: "info" };
    return otherRequestCard(command, heard, others, where, assistant, orderableDishes(menus.forOrder(null).menu));
  };
  const voice = voiceCommandsOn(menu) && !covering && !arriving && !moving && (
    <VoiceCommand t={t} context={{ dishes: orderableDishes(menus.forOrder(null).menu), openOrders: orders }} onCommand={onVoice} card={voiceCard} onCard={setVoiceCard}
      style={{ position: "fixed", right: 16, zIndex: 31, bottom: `calc(var(--mdp-bottom-nav, 0px) + ${16 + (panelSpace ?? BUTTON_SPACE) + BUTTON_SPACE}px)` }} />
  );
  const seatOnMap = (fields, reservation, fromForm) => {
    setArriving({ fields, reservation, party: arrivingParty(fields, reservation), start: fields.tableNumber, fromForm, spoken: view.spoken });
    setFloorView("map", { remember: false });
    setView({ mode: "list" });
  };
  const seatGuests = async ({ fields, reservation }, tables) => {
    const id = await openOrStart({ ...fields, tableNumber: tables[0], tables }, reservation);
    if (id) setArriving(null);
    if (arriving?.spoken) showOpened(id, arriving.spoken); // i piatti già detti a voce
    return id;
  };
  const cancelArriving = () => {
    restoreView();
    if (arriving.fromForm) setView({ mode: "new", reservation: arriving.reservation, initial: arriving.fields, spoken: arriving.spoken });
    setArriving(null);
  };
  const changeTable = (orderId) => {
    setMoving(orderId);
    setFloorView("map", { remember: false });
    setView({ mode: "list" });
  };

  const handleAvviaReservation = async (reservation) => {
    if (needsTableChoice(reservation, orders)) {
      if (plan) seatOnMap({ tables: [] }, reservation, false);
      else setView({ mode: "new", reservation });
      return;
    }
    setCreating(true);
    const id = await startFromReservation(reservation);
    setCreating(false);
    showOpened(id);
  };

  useEffect(() => {
    if (!request || !ordersReady) return;
    onRequestHandled();
    if (request.type === "open") setView({ mode: "detail", orderId: request.orderId });
    else if (request.type === "avvia") handleAvviaReservation(request.reservation);
  }, [request, ordersReady]); // eslint-disable-line react-hooks/exhaustive-deps

  const currentOrder = view.mode === "detail" ? orders.find((o) => o.id === view.orderId) : null;

  if (!ordersReady || !menus.ready || plan === undefined) {
    return <div style={{ textAlign: "center", padding: 40, color: t.inkSoft, fontFamily: FONT }}>Caricamento tavoli…</div>;
  }
  if (view.mode === "new") {
    return (
      <NewTableForm t={t} plan={plan} openOrders={orders} reservations={todaysReservations} reservation={view.reservation} initial={view.initial} busy={creating} error={startError}
        onCancel={() => setView({ mode: "list" })} onCreate={createTable} onPickOnMap={(fields) => seatOnMap(fields, view.reservation, true)}
        onGoTo={(orderId) => setView({ mode: "detail", orderId })} />
    );
  }
  if (view.mode === "detail" && currentOrder) {
    const own = menus.forOrder(currentOrder);
    return <OrderDetail key={currentOrder.id} t={t} menu={own.menu} menuId={own.id} menus={menus.all} menuCosts={menuCosts} order={currentOrder} senderName={session.name} notes={notes} onBack={() => setView({ mode: "list" })} onChangeTable={plan ? () => changeTable(currentOrder.id) : null}
      openOrders={orders} onVoice={onVoice} spoken={view.spoken} onGuide={onGuide} />;
  }
  if (view.mode === "detail") {
    return (
      <div style={{ textAlign: "center", padding: "60px 24px", color: t.inkSoft, fontFamily: FONT, fontSize: 17 }}>
        Questo tavolo non è più aperto.
        <div style={{ marginTop: 16 }}>
          <TillButton t={t} onClick={() => setView({ mode: "list" })}>Torna ai tavoli</TillButton>
        </div>
      </div>
    );
  }
  if (plan && floorView === "map") {
    return (
      // Alta quanto lo spazio tra le due barre, su telefono e tablet: la mappa riempie ciò che il pannello lascia.
      <div style={{ height: "calc(100dvh - var(--mdp-top-bar, 0px) - var(--mdp-bottom-nav, 0px))", display: "flex", flexDirection: "column" }}>
        <FloorScreen t={t} menu={menu} session={session} sala={sala} plan={plan} notes={notes} onBottomSpace={reportSpace} onCover={reportCover}
          onList={() => setFloorView("list")} onNew={(fields) => setView({ mode: "new", initial: fields })}
          arriving={arriving} onSeat={seatGuests} onCancelArriving={cancelArriving} moving={moving} onMoved={() => setMoving(null)}
          onOpenOrder={(id) => setView({ mode: "detail", orderId: id })} onOpenReservation={onOpenReservation} onAvvia={handleAvviaReservation} />
        {voice}
      </div>
    );
  }
  return (<>
    <TableList
      onMap={plan ? () => setFloorView("map") : null}
      startError={startError}
      t={t}
      menu={menu}
      session={session}
      notes={notes}
      orders={orders}
      kitchenProblemsByOrder={kitchenProblemsByOrder}
      shiftClosedOrders={shiftClosedOrders}
      onOpenNew={() => setView({ mode: "new" })}
      onOpenOrder={(id) => setView({ mode: "detail", orderId: id })}
      todaysReservations={todaysReservations}
      onOpenReservation={onOpenReservation}
      onAvviaReservation={handleAvviaReservation}
    />
    {voice}
  </>);
}
