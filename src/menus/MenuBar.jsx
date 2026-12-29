// I menù del locale in fila: si tocca quello da guardare o cambiare. L'occhio è
// su quello che vedono i clienti adesso.
import React from "react";
import { Eye, Plus, SlidersHorizontal } from "lucide-react";
import { FONT, TOUCH } from "../TillUi";

const chip = (t, active) => ({
  minHeight: TOUCH, padding: "0 16px", borderRadius: 24, border: `1.5px solid ${active ? t.primary : t.line}`, flexShrink: 0,
  background: active ? t.primary : t.card, color: active ? t.bg : t.ink, fontSize: 16, fontWeight: 600, fontFamily: FONT, cursor: "pointer",
  display: "flex", alignItems: "center", gap: 8, whiteSpace: "nowrap",
});

/** menus: [{ id, name }] · onNew, onManage: solo dove si gestiscono */
export default function MenuBar({ t, label, menus, activeId, shownId = null, onPick, onNew = null, onManage = null, style }) {
  return (
    <div role="group" aria-label={label} style={{ display: "flex", gap: 8, overflowX: "auto", padding: "10px 16px", ...style }}>
      {menus.map((m) => (
        <button key={m.id} type="button" className="mdp-btn" aria-pressed={m.id === activeId} onClick={() => onPick(m.id)} style={chip(t, m.id === activeId)}>
          {m.id === shownId && <Eye size={18} aria-label="Lo vedono i clienti:" />}{m.name}
        </button>
      ))}
      {onNew && <button type="button" className="mdp-btn" onClick={onNew} style={{ ...chip(t, false), borderStyle: "dashed", color: t.primary, borderColor: t.primary }}><Plus size={20} />Nuovo menù</button>}
      {onManage && <button type="button" className="mdp-btn" onClick={onManage} style={{ ...chip(t, false), order: -1 }}><SlidersHorizontal size={18} />Quando si vede e QR</button>}
    </div>
  );
}
