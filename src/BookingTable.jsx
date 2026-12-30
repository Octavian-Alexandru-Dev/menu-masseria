// Il tavolo nel modulo di una prenotazione: di solito lo sceglie l'app e dice
// perché (core/tablePlanner.js); con − e + lo sceglie la persona.
import React from "react";
import { Wand2 } from "lucide-react";
import { reasonsText, shiftText } from "./core/tablePlanner";
import { joinedText } from "./core/tables";
import RoomSketch from "./floor/RoomSketch";
import { TillButton } from "./TillUi";

const EMPTY = {
  full: "Nessun tavolo libero basta per tutti: resta da assegnare.",
  no_time: "Scegli l'orario: il tavolo arriva da solo.",
};

/** tables: quelli scelti · spot: la proposta (null = si sta calcolando) · auto: sceglie l'app · canAuto: si può tornare alla scelta dell'app */
export default function BookingTable({ t, tables, spot, auto, canAuto, onPick, onAuto }) {
  const shown = auto ? spot?.tables || [] : tables;
  const first = shown[0] || 0;
  const step = {
    width: 56, height: 56, borderRadius: 10, border: `1.5px solid ${t.line}`, background: t.card, color: t.ink, fontSize: 22, flexShrink: 0,
    display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer",
  };
  return (
    <div role="group" aria-label="Scelta del tavolo" style={{ display: "grid", gap: 10 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <span style={{ fontSize: 17, fontWeight: 600 }}>Tavolo <span style={{ fontWeight: 400, color: t.inkSoft, fontSize: 15 }}>(facoltativo)</span></span>
        <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <button type="button" aria-label="Diminuisci tavolo" onClick={() => onPick(Math.max(0, first - 1))} className="mdp-btn" style={step}>−</button>
          <span aria-label="Tavolo" style={{ minWidth: 44, textAlign: "center", fontSize: 24, fontWeight: 700 }}>{shown[0] || "—"}</span>
          <button type="button" aria-label="Aumenta tavolo" onClick={() => onPick(first + 1)} className="mdp-btn" style={step}>+</button>
        </span>
      </div>
      {auto && (
        <div role="status" style={{ fontSize: 15, color: t.inkSoft, lineHeight: 1.45 }}>
          {!spot ? "Cerco il tavolo migliore…" : spot.status === "ok" ? <><b style={{ color: t.ink }}>Scelto dall'app{shown.length > 1 ? `, ${joinedText(shown)}` : ""}.</b> {reasonsText(spot.reasons)}</> : EMPTY[spot.status]}
          {spot?.shifts.length > 0 && <div style={{ marginTop: 6 }}><b style={{ color: t.ink }}>Per fare posto cambia:</b> {spot.shifts.map(shiftText).join(", ")}.</div>}
          {spot?.renamed.length > 0 && <div style={{ marginTop: 6 }}><b style={{ color: t.ink }}>Numeri in fila, quindi:</b> {spot.renamed.map(shiftText).join(", ")}.</div>}
        </div>
      )}
      {auto && spot?.plan && <RoomSketch t={t} plan={spot.plan} standard={spot.standard} parties={spot.parties} mine={spot.tables} />}
      {!auto && canAuto && <TillButton t={t} icon={Wand2} onClick={onAuto}>Scegli il tavolo migliore</TillButton>}
    </div>
  );
}
