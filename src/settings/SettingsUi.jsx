// Pezzi comuni alle pagine delle impostazioni del menù (../MenuSettings.jsx).
import React, { useState } from "react";
import { Check } from "lucide-react";
import { BackButton } from "../shared";
import { TillButton, Notice } from "../TillUi";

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
