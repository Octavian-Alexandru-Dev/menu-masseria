// Chi c'è nel gruppo, mentre si prende la prenotazione: quanti seggioloni,
// celiaci… Un tocco ne aggiunge uno, «−» lo toglie. Regole in core/seatKinds.js.
import React from "react";
import { Minus } from "lucide-react";
import { countKinds, withKindCount } from "../core/seatKinds";
import { KindBadge } from "./seatIcons";
import { FONT, TOUCH } from "../TillUi";

/** marks: i segni del gruppo · people: quante persone sono · onChange(segni) */
export default function GuestKindsPicker({ t, kinds, marks, people, onChange }) {
  const counts = new Map(countKinds(kinds, marks).map(({ kind, count }) => [kind.id, count]));
  const side = { height: TOUCH + 4, border: `1.5px solid ${t.line}`, background: t.card, color: t.ink, cursor: "pointer", fontFamily: FONT };
  return (
    <div role="group" aria-label="Chi c'è" style={{ display: "grid", gap: 8 }}>
      <span style={{ fontSize: 17, fontWeight: 600 }}>Chi c'è <span style={{ fontWeight: 400, color: t.inkSoft, fontSize: 15 }}>(facoltativo: tocca quanti sono)</span></span>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(158px, 1fr))", gap: 8 }}>
        {kinds.map((k) => {
          const n = counts.get(k.id) || 0;
          return (
            <div key={k.id} style={{ display: "flex", minWidth: 0 }}>
              {n > 0 && <button type="button" className="mdp-btn" aria-label={`Togli: ${k.name}`} onClick={() => onChange(withKindCount(kinds, marks, k.id, n - 1, people))} style={{ ...side, width: TOUCH, flexShrink: 0, borderRadius: "12px 0 0 12px", borderRight: "none", display: "inline-flex", alignItems: "center", justifyContent: "center" }}><Minus size={20} /></button>}
              <button type="button" className="mdp-btn" aria-label={`Aggiungi: ${k.name}, ora ${n}`} onClick={() => onChange(withKindCount(kinds, marks, k.id, n + 1, people))} style={{
                ...side, flex: 1, minWidth: 0, borderRadius: n > 0 ? "0 12px 12px 0" : 12, padding: "0 6px", display: "flex", alignItems: "center", gap: 6, fontSize: 14, fontWeight: n > 0 ? 800 : 600, textAlign: "left",
              }}>
                <KindBadge kind={k} size={28} /><span style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere", lineHeight: 1.15 }}>{k.name}</span>{n > 0 && <span style={{ fontSize: 19, fontWeight: 800 }}>{n}</span>}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Quanti di ogni tipo, con il disegno: «(seggiolone) 2». */
export function KindCounts({ kinds, marks, size = 20 }) {
  return countKinds(kinds, marks).map(({ kind, count }) => (
    <span key={kind.id} role="img" aria-label={`${kind.name}: ${count}`} style={{ display: "inline-flex", alignItems: "center", gap: 4, fontWeight: 700 }}><KindBadge kind={kind} size={size} />{count}</span>
  ));
}
