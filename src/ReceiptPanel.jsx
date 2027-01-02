// Preconto di un tavolo (documento non fiscale), condiviso tra telefono
// (Waiter.jsx) e Storico (TillHistory.jsx, cassa e telefono), più la scelta
// rapida della dedica occasionale usata anche alla cassa (TillSala.jsx).
import React, { useState } from "react";
import { Check, Printer, RotateCcw, Sparkles, Trash2 } from "lucide-react";
import { formatCentsAsPrice, parsePriceToCents, BackButton, tableIdentity } from "./shared";
import { orderTotalCents, chargedCovers, copertoTotalCents, markReceiptPrinted, confirmFinalReceipt } from "./orders";
import { formatTime } from "./sala-shared";
import { usePrintJob } from "./usePrintJob";
import { confirmAction } from "./confirmDialog";
import { getDesktopBridge } from "./desktop";
import { RECEIPT_DEDICATIONS } from "./core/receiptStyle";
import { TOUCH, FONT, STATUS, TillButton, SidePanel, StatusPill, PrintStatusLine, ChoiceChips } from "./TillUi";

/** Scelta rapida della dedica stampata in cima allo scontrino ("Tanti auguri!", ecc.). */
export function DedicationPicker({ t, value, onChange, compact = false }) {
  const [open, setOpen] = useState(Boolean(value));
  const active = RECEIPT_DEDICATIONS.find((d) => d.key === value);
  if (compact && !open) {
    return (
      <TillButton t={t} variant="ghost" size={TOUCH} icon={Sparkles} onClick={() => setOpen(true)} style={{ justifyContent: "flex-start", padding: "0 10px" }}>
        {active?.key ? `Dedica: ${active.label}` : "Dedica sullo scontrino"}
      </TillButton>
    );
  }
  return (
    <div style={{ display: "grid", gap: 6 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <span style={{ fontSize: 13, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, color: t.inkSoft, fontFamily: FONT }}>
          Dedica sullo scontrino
        </span>
        {compact && (
          <button type="button" onClick={() => setOpen(false)} style={{
            minHeight: 36, padding: "0 8px", border: "none", background: "none", color: t.inkSoft, fontSize: 14, fontWeight: 600, cursor: "pointer", fontFamily: FONT,
          }}>Chiudi</button>
        )}
      </div>
      <ChoiceChips
        t={t}
        label="Dedica sullo scontrino"
        value={value}
        onChange={onChange}
        options={RECEIPT_DEDICATIONS.map((d) => ({ value: d.key, label: d.label }))}
      />
    </div>
  );
}

export function ReceiptPanel({ t, menu, order, sheet = false, closed = false, label = "Preconto", backLabel = "Indietro", onClose, onDelete }) {
  const printer = usePrintJob();
  const [busy, setBusy] = useState(false);
  const [dedication, setDedication] = useState("");
  const id = tableIdentity(order);
  const items = order.items || [];
  const coperto = copertoTotalCents(order);
  const charged = chargedCovers(order);
  const confirmed = Boolean(order.receipt?.confirmedAt);
  const atTill = Boolean(getDesktopBridge());
  const when = closed && order.closedAt?.toDate ? order.closedAt.toDate() : new Date();

  const print = () => {
    printer.print(order, menu, dedication ? { dedication } : undefined);
    if (!closed) markReceiptPrinted(order.id).catch((err) => console.error("[preconto] Registrazione stampa fallita:", err));
  };
  const confirmReceipt = async () => {
    const ok = await confirmAction({
      title: "Confermare il preconto?",
      message: "Il conto viene fissato: le righe già inviate non si possono più modificare.",
      confirmLabel: "Conferma preconto",
    });
    if (!ok) return;
    setBusy(true);
    try {
      await confirmFinalReceipt(order.id, order);
    } catch (err) {
      console.error("[preconto] Conferma fallita:", err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <SidePanel
      t={t}
      sheet={sheet}
      label={label}
      header={(
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          {onClose && <BackButton t={t} onClick={onClose} label={backLabel} />}
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 21, fontWeight: 700, lineHeight: 1.2 }}>{id.primary}{id.secondary && <span style={{ fontSize: 15, fontWeight: 500, color: t.inkSoft }}> · {id.secondary}</span>}</div>
            <div style={{ fontSize: 14, color: t.inkSoft }}>
              {closed
                ? `${formatTime(order.openedAt) || "—"}–${formatTime(order.closedAt) || "—"} · ${order.waiterName || "—"}${order.status === "auto_closed" ? " · chiusura automatica" : ""}`
                : "Preconto"}
            </div>
          </div>
        </div>
      )}
      footer={(
        <>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <span style={{ fontSize: 18, fontWeight: 600 }}>Totale</span>
            <span data-testid="receipt-total" style={{ fontSize: 28, fontWeight: 800 }}>€ {formatCentsAsPrice(orderTotalCents(order))}</span>
          </div>
          <TillButton t={t} variant="primary" size={60} icon={printer.failed ? RotateCcw : Printer} disabled={printer.busy} onClick={print}>
            {printer.failed ? "Riprova stampa" : closed ? "Ristampa preconto" : "Stampa"}
          </TillButton>
          <PrintStatusLine status={printer.status} />
          {!atTill && (
            <TillButton t={t} variant="ghost" size={TOUCH} onClick={() => window.print()}>Stampa dal browser</TillButton>
          )}
          {!closed && !confirmed && (
            <TillButton t={t} icon={Check} disabled={busy || items.length === 0} onClick={confirmReceipt}>
              {busy ? "Conferma…" : "Conferma preconto"}
            </TillButton>
          )}
          {closed && onDelete && <TillButton t={t} variant="danger" icon={Trash2} onClick={onDelete}>Elimina dallo storico</TillButton>}
        </>
      )}
    >
      <style>{`
        @media print {
          body * { visibility: hidden !important; }
          .mdp-receipt-print, .mdp-receipt-print * { visibility: visible !important; }
          .mdp-receipt-print { position: absolute !important; left: 0; top: 0; width: 100%; }
        }
      `}</style>
      <div className="mdp-receipt-print" style={{ padding: "8px 0", fontFamily: FONT }}>
        <div style={{ textAlign: "center", paddingBottom: 12, marginBottom: 8, borderBottom: `1.5px dashed ${t.line}` }}>
          <div style={{ fontSize: 18, fontWeight: 700 }}>{menu?.restaurantName}</div>
          <div style={{ fontSize: 14, color: t.inkSoft }}>{id.primary}{id.secondary ? ` · ${id.secondary}` : ""}</div>
          <div style={{ fontSize: 14, color: t.inkSoft }}>{when.toLocaleDateString("it-IT")} {when.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}</div>
          <div style={{ fontSize: 13, fontWeight: 700, color: STATUS.waiting, marginTop: 4 }}>Documento non fiscale</div>
          {confirmed && <StatusPill color={STATUS.info} style={{ marginTop: 8 }}>Preconto confermato</StatusPill>}
        </div>
        {items.length === 0 && <div style={{ color: t.inkSoft, fontSize: 16, padding: "12px 0", textAlign: "center" }}>Nessun piatto ordinato.</div>}
        {items.map((l) => (
          <div key={l.lineId} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "10px 0", borderBottom: `1px solid ${t.line}`, fontSize: 16 }}>
            <span>
              <strong>{l.quantity}×</strong> {l.name}
              {l.priceNote && <span style={{ color: STATUS.info, fontWeight: 600 }}> · {l.priceNote}</span>}
              {l.notes && <span style={{ color: t.inkSoft }}> ({l.notes})</span>}
            </span>
            <span style={{ whiteSpace: "nowrap", fontWeight: 600 }}>€ {formatCentsAsPrice(parsePriceToCents(l.price) * l.quantity)}</span>
          </div>
        ))}
        {coperto > 0 && (
          <div style={{ display: "flex", justifyContent: "space-between", padding: "10px 0", fontSize: 16, color: t.inkSoft }}>
            <span>Coperto ({charged.adults} adulti, {charged.children} bambini)</span>
            <span>€ {formatCentsAsPrice(coperto)}</span>
          </div>
        )}
      </div>
      <div style={{ marginTop: 14, paddingTop: 12, borderTop: `1px solid ${t.line}` }}>
        <DedicationPicker t={t} value={dedication} onChange={setDedication} compact />
      </div>
    </SidePanel>
  );
}
