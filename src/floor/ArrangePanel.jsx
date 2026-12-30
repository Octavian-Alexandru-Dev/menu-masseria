// «Disponi i tavoli»: la disposizione proposta per il turno (core/roomArrangement.js).
// La mappa accanto la fa già vedere; qui chi va dove e perché. Niente cambia
// finché non si tocca «Usa questa», e dopo c'è «Annulla».
import React from "react";
import { Check, X } from "lucide-react";
import { coversLabel } from "../core/reservations";
import { partyName } from "../core/seating";
import { reasonsText, shiftText } from "../core/tablePlanner";
import { joinedText } from "../core/tables";
import { FONT, Notice, SectionTitle, TillButton } from "../TillUi";
import { PanelTitle } from "./FloorPanels";

const NOTHING = {
  same: "I tavoli sono già disposti al meglio.",
  none: "Nessuna prenotazione da sistemare in questo turno: chi ha un tavolo scelto da una persona resta lì.",
};

export default function ArrangePanel({ t, proposal, busy, onUse, onClose }) {
  const ok = proposal.status === "ok";
  return (
    <>
      <PanelTitle t={t} title="Disposizione consigliata" subtitle={ok ? "Sulla mappa vedi come sarà. Non è ancora cambiato niente." : NOTHING[proposal.status]} />
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, position: "sticky", top: -12, zIndex: 1, background: t.bg, padding: "4px 0" }}>
        <TillButton t={t} size={56} icon={X} style={{ flex: "1 1 120px" }} disabled={busy} onClick={onClose}>{ok ? "Lascia così" : "Chiudi"}</TillButton>
        {ok && <TillButton t={t} variant="primary" size={56} icon={Check} style={{ flex: "2 1 150px" }} disabled={busy} onClick={onUse}>{busy ? "Salvataggio…" : "Usa questa"}</TillButton>}
      </div>
      {ok && (
        <ul aria-label="Chi va dove" style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 8, fontFamily: FONT }}>
          {proposal.placed.map(({ party, tables, reasons }) => (
            <li key={party.key} style={{ display: "flex", gap: 12, padding: 10, borderRadius: 12, border: `1.5px solid ${t.line}`, background: t.card }}>
              <span style={{ minWidth: 44, height: 44, borderRadius: 10, background: t.primary, color: t.bg, fontSize: 21, fontWeight: 800, display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{tables[0]}</span>
              <span style={{ minWidth: 0, fontSize: 15, lineHeight: 1.4 }}>
                <b style={{ display: "block", fontSize: 17, overflowWrap: "anywhere" }}>{partyName(party)}</b>
                {[party.time, coversLabel(party.covers), joinedText(tables)].filter(Boolean).join(" · ")}
                <span style={{ display: "block", color: t.inkSoft }}>{reasonsText(reasons)}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {proposal.left.length > 0 && <Notice notice={{ tone: "error", text: `Non c'è posto per: ${proposal.left.map((p) => `${partyName(p)} (${p.people})`).join(", ")}.` }} />}
      {proposal.renamed.length > 0 && <><SectionTitle t={t}>Cambia solo il numero</SectionTitle><div style={{ fontSize: 15, lineHeight: 1.45 }}>{proposal.renamed.map(shiftText).join(", ")}.</div></>}
    </>
  );
}
