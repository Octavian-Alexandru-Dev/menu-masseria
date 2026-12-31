// Telefono › la comanda di un tavolo.
import React, { useState, useEffect, useRef } from "react";
import { Plus, Minus, X, Utensils, Search, Send, Receipt, Lock, Trash2, Printer, ChevronUp, ChevronDown, LayoutGrid } from "lucide-react";
import { formatCentsAsPrice, parsePriceToCents, tableIdentity, BackButton, scrollBehavior } from "../shared";
import { orderTotalCents, chargedCovers, copertoTotalCents } from "../orders";
import { confirmAction } from "../confirmDialog";
import { formatTime, SyncBadge, useOrderDraft } from "../sala-shared";
import { ChangeTableButton, LineEditor, CoversControl, DishTile, OrderMenuBar, RepeatRow, TicketLine, ReceiptPanel } from "../OrderUi";
import { StaffNotesStrip } from "../StaffNotes";
import { GuideButton } from "../TutorialGuide";
import { VoiceCommand } from "../VoiceCommand";
import { orderableDishes } from "../core/dishSearch";
import { voiceCommandsOn } from "../core/orderingOptions";
import { useKeepAwake } from "../useKeepAwake";
import { useBack } from "../common/backStack";
import { dishesCard, notUnderstood } from "./voiceCards";
import { orderableDish } from "../repeatOrder";
import { TOUCH, FONT, STATUS, SIDE_PANEL_WIDTH, TillButton, SidePanel, SectionTitle, CategoryGrid, useCompactLayout } from "../TillUi";

// Kitchen tickets of the table (useOrderKitchenTickets): the last one's print
// status and, for any that may not have reached the kitchen, "Ristampa" and
// "Ignora". Shown above the bottom bar and in the ticket's footer.
function KitchenTicketStatus({ t, kitchenTicket }) {
  const { status, problems, busy } = kitchenTicket;
  if (!status && problems.length === 0) return null;
  return (
    <div style={{ display: "grid", gap: 8 }}>
      {problems.length > 0 && (
        <div role="group" aria-label="Comande cucina non stampate" style={{ display: "grid", gap: 10, padding: 10, borderRadius: 12, border: `2px solid ${STATUS.danger}`, background: t.card }}>
          {problems.map((p) => (
            <div key={p.id} style={{ display: "grid", gap: 8 }}>
              <div style={{ fontSize: 15, fontWeight: 700, color: STATUS.danger, lineHeight: 1.35 }}>⚠ {p.title}: {p.status.text}</div>
              <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 8 }}>
                <TillButton t={t} size={TOUCH} icon={Printer} disabled={busy} onClick={p.retry}>Ristampa</TillButton>
                <TillButton t={t} size={TOUCH} variant="ghost" disabled={busy} onClick={p.dismiss}>Ignora</TillButton>
              </div>
            </div>
          ))}
        </div>
      )}
      {status && (
        <div role="status" aria-label="Stampa comanda cucina" style={{
          fontSize: 14, fontWeight: 600, textAlign: "center",
          color: status.tone === "error" ? STATUS.danger : status.tone === "ok" ? STATUS.ok : t.inkSoft,
        }}>
          Comanda cucina: {status.text}
        </div>
      )}
    </div>
  );
}

// A line still to send, in the ticket: tap the name → its editor (note,
// price…); − / + right there for the quantity (− on the last one removes it).
function DraftLineRow({ t, line, onEdit, onChangeQty, onRemove }) {
  const qtyBtn = {
    width: TOUCH, height: TOUCH, borderRadius: 12, border: `1.5px solid ${t.line}`, background: t.card, color: t.ink,
    display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0,
  };
  const total = parsePriceToCents(line.price) * line.quantity;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 0", borderBottom: `1px solid ${t.line}` }}>
      <button type="button" onClick={onEdit} aria-label={`Modifica ${line.name}`} className="mdp-btn" style={{
        flex: 1, minWidth: 0, minHeight: 56, textAlign: "left", border: "none", background: "none", color: t.ink, cursor: "pointer", padding: "4px 2px", fontFamily: FONT,
      }}>
        <span style={{ display: "block", fontSize: 17, fontWeight: 600, lineHeight: 1.25 }}>{line.name}</span>
        <span style={{ display: "block", fontSize: 13, color: t.inkSoft, marginTop: 2 }}>
          {line.priceNote && <span style={{ color: STATUS.info, fontWeight: 700 }}>{line.priceNote} · </span>}
          {line.notes ? <span style={{ color: STATUS.waiting, fontWeight: 600 }}>{line.notes} · </span> : null}
          € {formatCentsAsPrice(total)} · tocca per nota e prezzo
        </span>
      </button>
      {line.quantity > 1 ? (
        <button type="button" aria-label={`Diminuisci quantità di ${line.name}`} onClick={() => onChangeQty(-1)} className="mdp-btn" style={qtyBtn}><Minus size={20} /></button>
      ) : (
        <button type="button" aria-label={`Rimuovi ${line.name} dalla comanda`} onClick={onRemove} className="mdp-btn" style={{ ...qtyBtn, color: STATUS.danger }}><Trash2 size={19} /></button>
      )}
      <span style={{ minWidth: 26, textAlign: "center", fontSize: 20, fontWeight: 800 }}>{line.quantity}</span>
      <button type="button" aria-label={`Aumenta quantità di ${line.name}`} onClick={() => onChangeQty(1)} className="mdp-btn" style={qtyBtn}><Plus size={20} /></button>
    </div>
  );
}

const HEADER_HEIGHT = 64;

// The "Categorie" button floating under the sticky bar (48px + 8px below, tucked under the search).
const PICKER_HEIGHT = 48;

// openOrders, onVoice: the other tables, and a spoken command that isn't about
// this one; spoken: dishes said before getting here ("due margherite al 5").
export function OrderDetail({ t, menu, menuId, menus, menuCosts, order, senderName, notes, onBack, onChangeTable = null, openOrders = [], onVoice = null, spoken = null, onGuide = null }) {
  const d = useOrderDraft({ menu, menuCosts, order, senderName });
  useKeepAwake();
  // Tablet: dishes and ticket side by side (no full-screen pages, no bottom bar).
  const wide = !useCompactLayout();
  const colMax = wide ? "none" : 640;
  // null (the dishes) | { type: "ticket" } | { type: "line", lineId, sent } | { type: "receipt", from }
  // On a tablet null and "ticket" are the same: the ticket is always in view.
  const [panel, setPanel] = useState(null);
  const [activeCat, setActiveCat] = useState(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  useBack(() => setPickerOpen(false), pickerOpen);
  const sectionRefs = useRef({});
  // Height of the bars stuck at the top (header + search + "Categorie"):
  // where a section lands when jumped to, and which one counts as "in view".
  const stickyRef = useRef(null);
  const [stickyBottom, setStickyBottom] = useState(200);
  // The grid at the top is in view (no need for the "Categorie" button).
  const gridRef = useRef(null);
  const [gridInView, setGridInView] = useState(true);
  const id = tableIdentity(order);
  const locked = Boolean(order.receipt?.confirmedAt);
  const sentLines = order.items || [];
  const coperto = copertoTotalCents(order);
  const charged = chargedCovers(order);

  const sections = [
    ...d.filteredNormalItems.map((c) => ({ id: c.id, name: c.name, items: c.items.map((item) => ({ item, categoryId: c.id, categoryName: c.name })), offMenu: false })),
    ...(d.filteredOffMenuItems.length > 0
      ? [{ id: "__offmenu__", name: "Fuori menù", offMenu: true, items: d.filteredOffMenuItems.map((item) => ({ item, categoryId: item._categoryId, categoryName: item._categoryName })) }]
      : []),
  ];
  const draftQty = (itemId) => d.draft.filter((l) => l.menuItemId === itemId).reduce((s, l) => s + l.quantity, 0);
  const categoryCards = sections.map((s) => {
    const inDraft = s.items.reduce((n, { item }) => n + draftQty(item.id), 0);
    return {
      id: s.id, name: s.name, highlight: inDraft > 0,
      detail: `${s.items.length} ${s.items.length === 1 ? "piatto" : "piatti"}${inDraft > 0 ? ` · ${inDraft} da inviare` : ""}`,
      ...(s.offMenu ? { accent: STATUS.waiting, icon: <Utensils size={15} /> } : null),
    };
  });
  const currentId = activeCat && sections.some((s) => s.id === activeCat) ? activeCat : sections[0]?.id;
  const currentName = sections.find((s) => s.id === currentId)?.name;

  useEffect(() => {
    const el = stickyRef.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const measure = () => setStickyBottom(Math.round(el.getBoundingClientRect().height + HEADER_HEIGHT + 1));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // The category chip follows the scroll (the section under the sticky
  // bars) — except right after a chip was tapped: the last sections can't
  // scroll up to the top, and the scroll would otherwise light up the one
  // before. A scroll by the user (touch, wheel) hands it back to the scroll.
  const sectionKey = sections.map((s) => s.id).join("|");
  const chosenRef = useRef(false);
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return undefined;
    // The first section whose bottom is still below the sticky bars.
    const follow = () => {
      if (chosenRef.current) return;
      const els = Object.values(sectionRefs.current).filter(Boolean);
      const current = els.find((el) => el.getBoundingClientRect().bottom > stickyBottom + PICKER_HEIGHT + 10) || els[els.length - 1];
      if (current) setActiveCat(current.dataset.sectionId);
    };
    const observer = new IntersectionObserver(follow, { rootMargin: `-${stickyBottom}px 0px -55% 0px` });
    Object.values(sectionRefs.current).forEach((el) => el && observer.observe(el));
    const release = () => { chosenRef.current = false; };
    const onScroll = () => follow();
    window.addEventListener("touchmove", release, { passive: true });
    window.addEventListener("wheel", release, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener("touchmove", release);
      window.removeEventListener("wheel", release);
      window.removeEventListener("scroll", onScroll);
    };
  }, [sectionKey, stickyBottom]);

  const showGrid = !d.isItemSearching && sections.length > 0;
  useEffect(() => {
    const el = gridRef.current;
    if (!showGrid || !el || typeof IntersectionObserver === "undefined") { setGridInView(showGrid); return undefined; }
    const observer = new IntersectionObserver(([entry]) => setGridInView(entry.isIntersecting), { rootMargin: `-${stickyBottom}px 0px 0px 0px` });
    observer.observe(el);
    return () => observer.disconnect();
  }, [showGrid, stickyBottom]);
  const showPicker = showGrid && (!gridInView || pickerOpen);

  const jumpTo = (sectionId) => {
    chosenRef.current = true;
    setPickerOpen(false);
    setActiveCat(sectionId);
    sectionRefs.current[sectionId]?.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
  };

  useEffect(() => {
    if (!pickerOpen) return undefined;
    const onKey = (e) => { if (e.key === "Escape") setPickerOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pickerOpen]);

  const editingLine = panel?.type === "line"
    ? (panel.sent ? sentLines : d.draft).find((l) => l.lineId === panel.lineId)
    : null;

  const removeEditingLine = async () => {
    if (panel.sent) {
      const confirmed = await confirmAction({
        title: `Rimuovere ${editingLine.name}?`,
        message: "Il piatto è già stato inviato: viene tolto dalla comanda e dal conto.",
        confirmLabel: "Rimuovi", danger: true,
      });
      if (!confirmed) return;
    }
    if (await d.removeLine(panel)) setPanel({ type: "ticket" });
  };

  const doClose = async () => {
    const pending = d.draftCount > 0 ? ` Attenzione: ${d.draftCount} piatti non ancora inviati verranno persi.` : "";
    const confirmed = await confirmAction({
      title: `Chiudere ${id.primary}?`,
      message: `${sentLines.length} voci ordinate${coperto > 0 ? ` + coperto (${charged.adults} adulti, ${charged.children} bambini)` : ""} — totale € ${formatCentsAsPrice(orderTotalCents(order))}. Nessun preconto viene stampato: la comanda viene archiviata nello storico.${pending}`,
      confirmLabel: "Conferma chiusura",
      danger: true,
    });
    if (confirmed && await d.closeTable()) onBack();
  };

  const send = async () => {
    await d.send();
  };

  const [voiceCard, setVoiceCard] = useState(null);
  const spokenDone = useRef(false);
  useEffect(() => {
    if (!spoken || spokenDone.current) return;
    spokenDone.current = true;
    setVoiceCard(dishesCard(spoken, d));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const onVoiceCommand = (command, heard) => {
    if (command.type === "dishes" && (command.orderId === order.id || !command.tableNumber)) return dishesCard(command, d);
    if (command.type === "send") {
      return d.draftCount > 0
        ? { text: `${d.draftCount} ${d.draftCount === 1 ? "piatto" : "piatti"} da inviare.`, tone: "info", actions: [{ label: "Invia comanda", primary: true, onClick: () => { send(); } }] }
        : { text: "Non c'è niente da inviare.", tone: "info" };
    }
    if (command.type === "receipt") { setPanel({ type: "receipt", from: null }); return null; }
    if (command.type === "undo") {
      const last = d.draft[d.draft.length - 1];
      return last ? { text: `Tolgo ${last.quantity} ${last.name}?`, tone: "info", actions: [{ label: "Togli", primary: true, onClick: () => { d.removeDraftLine(last.lineId); } }] } : { text: "Non c'è niente da annullare.", tone: "info" };
    }
    return command.type === "unknown" ? notUnderstood(heard, orderableDishes(menu)) : onVoice?.(command, heard) || null;
  };
  const voice = onVoice && voiceCommandsOn(menu) && (
    <VoiceCommand t={t} context={{ dishes: orderableDishes(menu), openOrders, inTable: true }} onCommand={onVoiceCommand} card={voiceCard} onCard={setVoiceCard}
      style={wide ? { position: "fixed", left: 16, bottom: "calc(16px + env(safe-area-inset-bottom))", zIndex: 31, justifyItems: "start" } : { position: "absolute", right: 16, bottom: "calc(100% + 12px)" }} />
  );

  // The ticket and what opens from it: full-screen pages on a phone
  // (`sheet`), the right-hand column on a tablet (where, with nothing else
  // open, the ticket itself is shown).
  const sidePanel = (sheet) => {
    if (panel?.type === "line" && editingLine) {
      return (
        <LineEditor key={editingLine.lineId} t={t} menu={menu} sheet={sheet} line={editingLine} sent={panel.sent} locked={panel.sent && locked}
          onSave={(patch) => d.saveLine(panel, patch)} onRemove={removeEditingLine}
          onRepeat={panel.sent && orderableDish(editingLine, menu) ? () => { d.repeat({ ...orderableDish(editingLine, menu), notes: editingLine.notes }); setPanel({ type: "ticket" }); } : null}
          onClose={() => setPanel({ type: "ticket" })} />
      );
    }
    if (panel?.type === "receipt") {
      return (
        <ReceiptPanel t={t} menu={menu} order={order} sheet={sheet} backLabel={panel.from || !sheet ? "Comanda" : "Piatti"} onClose={() => setPanel(panel.from)} />
      );
    }
    if (sheet && panel?.type !== "ticket") return null;
    return (
      <SidePanel
        t={t}
        sheet={sheet}
        label="Comanda del tavolo"
        header={(
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            {sheet && <BackButton t={t} onClick={() => setPanel(null)} label="Piatti" />}
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 20, fontWeight: 800 }}>Comanda</div>
              <div style={{ fontSize: 14, color: t.inkSoft }}>{id.primary}{id.secondary ? ` · ${id.secondary}` : ""}</div>
            </div>
          </div>
        )}
        footer={(
          <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
              <span style={{ fontSize: 18, fontWeight: 600 }}>Totale</span>
              <span data-testid="phone-order-total" style={{ fontSize: 28, fontWeight: 800 }}>€ {formatCentsAsPrice(d.totalCents)}</span>
            </div>
            {d.copertoCents > 0 && <div style={{ fontSize: 14, color: t.inkSoft, marginTop: -8, textAlign: "right" }}>di cui coperto € {formatCentsAsPrice(d.copertoCents)}</div>}
            {d.sendError && <div role="alert" style={{ color: STATUS.danger, fontSize: 15 }}>{d.sendError}</div>}
            {(d.draftCount > 0 || d.sending) && (
              <TillButton t={t} variant="primary" size={60} icon={Send} disabled={d.sending || d.draftCount === 0} onClick={send}>
                {d.sending && d.draftCount === 0 ? "Invio…" : `Invia comanda (${d.draftCount})`}
              </TillButton>
            )}
            <KitchenTicketStatus t={t} kitchenTicket={d.kitchenTicket} />
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <TillButton t={t} icon={Receipt} onClick={() => setPanel({ type: "receipt", from: { type: "ticket" } })}>Preconto</TillButton>
              <TillButton t={t} variant="danger" icon={Lock} disabled={d.closing} onClick={doClose} style={{ padding: "0 8px", whiteSpace: "nowrap" }}>
                {d.closing ? "Chiusura…" : "Chiudi tavolo"}
              </TillButton>
            </div>
          </>
        )}
      >
        {sentLines.length === 0 && d.draft.length === 0 && (
          <div style={{ color: t.inkSoft, fontSize: 17, padding: "16px 0", lineHeight: 1.5 }}>
            Ancora nulla per questo tavolo.<br />Torna ai piatti e toccane uno per aggiungerlo.
          </div>
        )}
        {d.draft.length > 0 && (
          <div role="group" aria-label="Da inviare" style={{ borderRadius: 14, border: `2px solid ${t.primary}`, padding: "8px 12px", background: `${t.primary}0d`, marginBottom: 16 }}>
            <SectionTitle t={t} color={t.primary} style={{ margin: "2px 0 2px" }}>Da inviare</SectionTitle>
            {d.draft.map((l) => (
              <DraftLineRow key={l.lineId} t={t} line={l}
                onEdit={() => setPanel({ type: "line", lineId: l.lineId, sent: false })}
                onChangeQty={(delta) => d.changeQty(l.lineId, delta)}
                onRemove={() => d.removeDraftLine(l.lineId)} />
            ))}
          </div>
        )}
        {sentLines.length > 0 && (
          <div role="group" aria-label="Già inviato">
            <SectionTitle t={t} color={STATUS.ok} style={{ margin: "4px 0 2px" }}>Inviata{locked ? " · preconto confermato" : " · tocca una riga per modificarla"}</SectionTitle>
            {sentLines.map((l) => <TicketLine key={l.lineId} t={t} line={l} sent onSelect={() => setPanel({ type: "line", lineId: l.lineId, sent: true })} />)}
          </div>
        )}
      </SidePanel>
    );
  };

  const draftTotal = d.draft.reduce((s, l) => s + parsePriceToCents(l.price) * l.quantity, 0);
  const ticketSummary = d.draftCount > 0
    ? `${d.draftCount} da inviare · € ${formatCentsAsPrice(draftTotal)}`
    : sentLines.length > 0
      ? `${sentLines.length} ${sentLines.length === 1 ? "voce" : "voci"} · totale € ${formatCentsAsPrice(d.totalCents)}`
      : "Ancora vuota";

  return (
    <div style={{ fontFamily: FONT, color: t.ink, minHeight: "100dvh", background: t.bg }}>
      {/* Top bar: back, which table, sync state. */}
      <header style={{
        position: "sticky", top: 0, zIndex: 30, background: t.card, borderBottom: `1px solid ${t.line}`,
        padding: "env(safe-area-inset-top) 16px 0",
      }}>
        <div style={{ height: HEADER_HEIGHT, display: "flex", alignItems: "center", gap: 12 }}>
          <BackButton t={t} onClick={onBack} label="Tavoli" />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 20, fontWeight: 800, lineHeight: 1.15, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              <span>{id.primary}</span>
              {id.secondary && <span style={{ fontSize: 15, fontWeight: 500, color: t.inkSoft }}> · {id.secondary}</span>}
            </div>
            <div style={{ fontSize: 13, color: t.inkSoft, display: "flex", alignItems: "center", lineHeight: 1.2, overflow: "hidden" }}>
              <SyncBadge t={t} hasPendingWrites={order._hasPendingWrites} />
            </div>
          </div>
          {onChangeTable && <ChangeTableButton t={t} onClick={onChangeTable} />}
          {onGuide && <GuideButton t={t} onClick={onGuide} />}
        </div>
      </header>

      <div style={wide ? { display: "grid", gridTemplateColumns: `minmax(0, 1fr) ${SIDE_PANEL_WIDTH}`, alignItems: "start" } : undefined}>
        <div style={{ minWidth: 0 }}>
          <div style={{ maxWidth: colMax, margin: "0 auto", padding: "12px 16px 0" }}>
            <StaffNotesStrip notes={notes} style={{ marginBottom: 10 }} />
            <OrderMenuBar t={t} order={order} menus={menus} menuId={menuId} style={{ padding: "0 0 10px" }} />
            <div style={{ padding: 12, borderRadius: 14, border: `1.5px solid ${t.line}`, background: t.card, display: "grid", gap: 8 }}>
              <CoversControl t={t} order={order} compact />
              <div style={{ fontSize: 13, color: t.inkSoft }}>Aperto alle {formatTime(order.openedAt) || "—"}</div>
              {order.notes && <div style={{ fontSize: 15, color: STATUS.waiting, fontWeight: 600 }}>{order.notes}</div>}
              {coperto > 0 && <div style={{ fontSize: 13, color: t.inkSoft }}>Coperto € {order.coperto?.adults || "0,00"} adulti · € {order.coperto?.children || "0,00"} bambini</div>}
            </div>
          </div>

          {/* Search (+ "Categorie" once the grid has scrolled away): stay at the top while scrolling the dishes. */}
          <div ref={stickyRef} style={{
            position: "sticky", top: `calc(${HEADER_HEIGHT + 1}px + env(safe-area-inset-top))`, zIndex: 20, background: t.bg,
            padding: "10px 0 8px", borderBottom: `1px solid ${t.line}`, marginTop: 4,
          }}>
            <div style={{ maxWidth: colMax, margin: "0 auto" }}>
              {d.searchEnabled && (
                <div style={{ position: "relative", margin: "0 16px 8px" }}>
                  <Search size={18} color={t.inkSoft} style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }} />
                  <input type="text" value={d.itemSearch} onChange={(e) => d.setItemSearch(e.target.value)} placeholder="Cerca un piatto…" aria-label="Cerca un piatto"
                    enterKeyHint="search"
                    style={{ width: "100%", minHeight: 48, padding: "0 48px 0 42px", borderRadius: 12, border: `1.5px solid ${t.line}`, background: t.card, color: t.ink, fontSize: 17, fontFamily: FONT, boxSizing: "border-box", WebkitAppearance: "none" }} />
                  {d.isItemSearching && (
                    <button type="button" onClick={() => d.setItemSearch("")} aria-label="Cancella ricerca" className="mdp-btn" style={{
                      position: "absolute", right: 0, top: 0, width: TOUCH, height: TOUCH, border: "none", background: "none", color: t.inkSoft, cursor: "pointer",
                      display: "flex", alignItems: "center", justifyContent: "center",
                    }}><X size={20} /></button>
                  )}
                </div>
              )}
            </div>
            {/* Floats under the bar (no layout jump when it appears). */}
            {showPicker && (
              <div style={{ position: "absolute", left: 0, right: 0, top: "100%", background: t.bg, borderBottom: `1px solid ${t.line}`, marginTop: -9, padding: "0 0 8px" }}>
                <div style={{ position: "relative", maxWidth: colMax, margin: "0 auto", padding: "0 16px" }}>
                  <button type="button" onClick={() => setPickerOpen((o) => !o)} aria-expanded={pickerOpen} aria-controls="phone-category-picker"
                    aria-label={`Categorie: ${currentName}`} className="mdp-btn" style={{
                      width: "100%", minHeight: 48, padding: "0 14px", borderRadius: 12, cursor: "pointer", fontFamily: FONT,
                      border: `1.5px solid ${pickerOpen ? t.primary : t.line}`, background: t.card, color: t.ink,
                      display: "flex", alignItems: "center", gap: 10, textAlign: "left",
                    }}>
                    <LayoutGrid size={19} color={t.inkSoft} style={{ flexShrink: 0 }} />
                    <span style={{ fontSize: 15, fontWeight: 600, color: t.inkSoft, flexShrink: 0 }}>Categorie</span>
                    <span style={{ flex: 1, minWidth: 0, fontSize: 16, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{currentName}</span>
                    <ChevronDown size={20} color={t.inkSoft} style={{ flexShrink: 0, transform: pickerOpen ? "rotate(180deg)" : "none", transition: "transform .15s" }} />
                  </button>
                  {pickerOpen && (
                    <>
                      <button type="button" aria-label="Chiudi le categorie" onClick={() => setPickerOpen(false)} tabIndex={-1} style={{
                        position: "fixed", inset: 0, top: stickyBottom, zIndex: 1, border: "none", background: "rgba(0,0,0,0.25)", cursor: "default",
                      }} />
                      <div id="phone-category-picker" style={{
                        position: "absolute", left: 16, right: 16, top: "calc(100% + 6px)", zIndex: 2, padding: 10, borderRadius: 14,
                        background: t.bg, border: `1.5px solid ${t.line}`, boxShadow: "0 12px 28px rgba(0,0,0,0.18)",
                        maxHeight: "60dvh", overflowY: "auto",
                      }}>
                        <CategoryGrid t={t} label="Scegli una categoria" categories={categoryCards} activeId={currentId} onSelect={jumpTo} />
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>

          <div style={{ maxWidth: colMax, margin: "0 auto", padding: wide ? "12px 16px 24px" : "12px 16px calc(150px + env(safe-area-inset-bottom))" }}>
            {!d.isItemSearching && (
              <RepeatRow t={t} dishes={d.repeatRow} draft={d.draft} onAdd={d.repeat} onRemoveOne={d.takeBackOne} style={{ marginBottom: 18 }} />
            )}
            {showGrid && (
              <div ref={gridRef} style={{ marginBottom: 18 }}>
                <CategoryGrid t={t} label="Categorie del menù" categories={categoryCards} activeId={currentId} onSelect={jumpTo} />
              </div>
            )}

            {d.searchEnabled && d.searchTagChips.length > 0 && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 14 }}>
                {d.searchTagChips.map((tag) => {
                  const active = d.itemSearch.trim().toLowerCase() === tag.toLowerCase();
                  return (
                    <button key={tag} type="button" onClick={() => d.toggleSearchTag(tag)} className="mdp-btn" aria-pressed={active} style={{
                      minHeight: 40, padding: "0 14px", borderRadius: 20, fontSize: 14, cursor: "pointer", fontFamily: FONT,
                      border: `1.5px solid ${active ? t.ink : t.line}`, background: active ? t.ink : t.bg, color: active ? t.bg : t.inkSoft,
                    }}>{tag}</button>
                  );
                })}
              </div>
            )}

            {d.isItemSearching && sections.length === 0 && (
              <div style={{ textAlign: "center", color: t.inkSoft, fontSize: 16, padding: "24px 0" }}>Nessun piatto trovato.</div>
            )}

            {sections.map((s) => (
              <section key={s.id} ref={(el) => { sectionRefs.current[s.id] = el; }} data-section-id={s.id} aria-label={s.name}
                style={{ marginBottom: 20, scrollMarginTop: `calc(${stickyBottom + PICKER_HEIGHT + 8}px + env(safe-area-inset-top))` }}>
                <div style={{ fontSize: 17, fontWeight: 700, marginBottom: 8, color: s.offMenu ? STATUS.waiting : t.ink, display: "flex", alignItems: "center", gap: 6 }}>
                  {s.offMenu && <Utensils size={16} />}{s.name}
                </div>
                <div style={{ display: "grid", gridTemplateColumns: wide ? "repeat(auto-fill, minmax(190px, 1fr))" : "repeat(2, minmax(0, 1fr))", gap: 10 }}>
                  {s.items.map(({ item, categoryId, categoryName }) => (
                    <DishTile key={`${categoryId}-${item.id}`} t={t} item={item} offMenu={s.offMenu} compact
                      quantityInDraft={draftQty(item.id)} onAdd={() => d.addToDraft(item, categoryId, categoryName)} onRemove={() => d.removeOneFromDraft(item.id)} />
                  ))}
                </div>
              </section>
            ))}
          </div>
        </div>

        {/* Tablet: the ticket (or the line being edited, or the receipt) in a
            column on the right, as tall as the screen under the top bar. */}
        {wide && (
          <div style={{
            position: "sticky", top: `calc(${HEADER_HEIGHT + 1}px + env(safe-area-inset-top))`,
            height: `calc(100dvh - ${HEADER_HEIGHT + 1}px - env(safe-area-inset-top))`, display: "grid",
          }}>
            {sidePanel(false)}
          </div>
        )}
      </div>

      {/* The one bar that never moves: the ticket on the left, the next
          action on the right (send what's new, or the receipt). */}
      {!wide && !panel && (
        <div style={{
          position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 30, background: t.card, borderTop: `1px solid ${t.line}`,
          padding: "10px 16px calc(10px + env(safe-area-inset-bottom))", boxShadow: "0 -6px 18px rgba(0,0,0,0.08)",
        }}>
          {voice}
          <div style={{ maxWidth: 640, margin: "0 auto", display: "grid", gap: 8 }}>
            {d.sendError && <div role="alert" style={{ color: STATUS.danger, fontSize: 15, fontWeight: 600 }}>{d.sendError}</div>}
            <KitchenTicketStatus t={t} kitchenTicket={d.kitchenTicket} />
            <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.15fr)", gap: 10 }}>
              <button type="button" onClick={() => setPanel({ type: "ticket" })} aria-label="Apri la comanda del tavolo" className="mdp-btn" style={{
                minHeight: 60, padding: "6px 12px", borderRadius: 12, border: `1.5px solid ${d.draftCount > 0 ? t.primary : t.line}`,
                background: t.card, color: t.ink, cursor: "pointer", textAlign: "left", fontFamily: FONT,
                display: "flex", alignItems: "center", gap: 8,
              }}>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: "block", fontSize: 16, fontWeight: 700 }}>Comanda</span>
                  <span style={{ display: "block", fontSize: 13, color: d.draftCount > 0 ? t.primary : t.inkSoft, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{ticketSummary}</span>
                </span>
                <ChevronUp size={20} color={t.inkSoft} />
              </button>
              {d.draftCount > 0 || d.sending ? (
                <TillButton t={t} variant="primary" size={60} disabled={d.sending || d.draftCount === 0} onClick={send} style={{ padding: "0 8px", fontSize: 17, whiteSpace: "nowrap" }}>
                  {d.sending && d.draftCount === 0 ? "Invio…" : `Invia comanda (${d.draftCount})`}
                </TillButton>
              ) : (
                <TillButton t={t} size={60} icon={Receipt} onClick={() => setPanel({ type: "receipt", from: null })}>Preconto</TillButton>
              )}
            </div>
          </div>
        </div>
      )}

      {!wide && sidePanel(true)}
      {wide && voice}
    </div>
  );
}
