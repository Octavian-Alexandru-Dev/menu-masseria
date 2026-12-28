// Pezzi comuni alle pagine delle impostazioni del menù (../MenuSettings.jsx).
import React, { useState } from "react";
import { Check, ChevronRight } from "lucide-react";
import { BackButton } from "../shared";
import { FONT, STATUS, TillButton, Notice } from "../TillUi";

// Saving state shared by the panels: busy flag + one-line outcome.
export function useSaver(onPatch) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const run = async (edit, okText) => {
    setBusy(true);
    setNotice(null);
    try {
      await onPatch(edit);
      if (okText) setNotice({ tone: "ok", text: okText });
      return true;
    } catch (err) {
      setNotice({ tone: "error", text: err?.message || "Salvataggio non riuscito." });
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, notice, setNotice, run };
}

// Only the entries of `current` that differ from `opened`.
export function changedFields(current, opened) {
  return Object.fromEntries(Object.entries(current).filter(([key, value]) => value !== opened[key]));
}

export function PanelHeader({ t, title, subtitle, onBack, backLabel = "Impostazioni" }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
      <BackButton t={t} onClick={onBack} label={backLabel} />
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 21, fontWeight: 700, lineHeight: 1.2 }}>{title}</div>
        {subtitle && <div style={{ fontSize: 14, color: t.inkSoft }}>{subtitle}</div>}
      </div>
    </div>
  );
}

export function SaveFooter({ t, saver, onSave, disabled, label = "Salva" }) {
  return (
    <>
      <Notice notice={saver.notice} />
      <TillButton t={t} variant="primary" size={60} icon={Check} disabled={saver.busy || disabled} onClick={onSave}>
        {saver.busy ? "Salvataggio…" : label}
      </TillButton>
    </>
  );
}

// Una voce di un elenco di pagine: icona, nome, cosa contiene.
export function HubRow({ t, icon: Icon, label, description, badge, onClick }) {
  return (
    <button type="button" onClick={onClick} className="mdp-btn" style={{
      display: "flex", alignItems: "center", gap: 14, width: "100%", minHeight: 68, padding: "10px 14px",
      borderRadius: 14, border: `1.5px solid ${t.line}`, background: t.card, color: t.ink, textAlign: "left", cursor: "pointer", fontFamily: FONT,
    }}>
      <span style={{ width: 40, height: 40, borderRadius: 12, background: `${t.primary}14`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
        <Icon size={21} color={t.primary} />
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 17, fontWeight: 600 }}>{label}</span>
        {description && <span style={{ display: "block", fontSize: 14, color: t.inkSoft, marginTop: 2 }}>{description}</span>}
      </span>
      {badge && <span style={{ fontSize: 13, fontWeight: 700, color: STATUS.waiting, whiteSpace: "nowrap" }}>{badge}</span>}
      <ChevronRight size={20} color={t.inkSoft} />
    </button>
  );
}

/** Per useSaver, quando si salva fuori dal menù: run(() => scrittura, testo). */
export async function saveRemotely(write) {
  try {
    await write();
  } catch (err) {
    console.error("[impostazioni] Salvataggio fallito:", err);
    throw new Error(err?.code === "permission-denied" ? "Solo un amministratore può cambiare queste impostazioni." : "Salvataggio non riuscito. Verifica la connessione e riprova.");
  }
}
