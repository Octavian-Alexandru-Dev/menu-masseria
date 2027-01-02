// Backup: scaricare tutto il menù in un file, ripristinarlo, tornare a una versione
// precedente (MenuHistory.jsx), o crearlo da un file.
import React, { useState } from "react";
import { Download, Upload } from "lucide-react";
import { THEMES, Logo, GlobalStyle } from "../shared";
import { parseMenuJsonFile, downloadMenuJson } from "../menuBackup";
import { confirmAction } from "../confirmDialog";
import { FONT, TillButton, SidePanel, SectionTitle, Notice } from "../TillUi";
import { PanelHeader } from "./SettingsUi";
import MenuHistory from "./MenuHistory";

function RestoreButton({ t, label, busy, onFile }) {
  return (
    <label className="mdp-btn" style={{
      minHeight: 56, borderRadius: 12, border: `1.5px solid ${t.line}`, background: t.card, color: t.ink,
      display: "flex", alignItems: "center", justifyContent: "center", gap: 8, fontSize: 17, fontWeight: 600,
      cursor: busy ? "default" : "pointer", opacity: busy ? 0.5 : 1, fontFamily: FONT,
    }}>
      <Upload size={20} /> {busy ? "Ripristino…" : label}
      <input type="file" accept="application/json" disabled={busy} style={{ display: "none" }}
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; onFile(f); }} />
    </label>
  );
}

// Reads a backup file and, after a confirmation, replaces the menu with it.
function useRestore(onRestore, { confirmFirst = true } = {}) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const restore = async (file) => {
    setNotice(null);
    let data;
    try {
      data = await parseMenuJsonFile(file);
    } catch (err) {
      setNotice({ tone: "error", text: err.message });
      return;
    }
    if (confirmFirst) {
      const confirmed = await confirmAction({
        title: "Sostituire tutto il menù con il backup?",
        message: `Il menù attuale viene sostituito da «${data.restaurantName || "backup"}» (${data.categories.length} categorie), subito e su tutti i dispositivi. Quello di adesso resta tra le versioni precedenti.`,
        confirmLabel: "Ripristina",
        danger: true,
      });
      if (!confirmed) return;
    }
    setBusy(true);
    try {
      await onRestore(data);
      setNotice({ tone: "ok", text: "Menù ripristinato dal backup." });
    } catch (err) {
      setNotice({ tone: "error", text: err?.message || "Ripristino non riuscito." });
    } finally {
      setBusy(false);
    }
  };
  return { busy, notice, restore };
}

export default function BackupPanel({ t, menu, onRestore, onBack, sheet }) {
  const r = useRestore(onRestore);
  return (
    <SidePanel t={t} sheet={sheet} label="Backup"
      header={<PanelHeader t={t} title="Backup" subtitle="Tutto il menù in un file" onBack={onBack} />}>
      <div style={{ display: "grid", gap: 16, paddingTop: 6 }}>
        <div style={{ fontSize: 15, color: t.inkSoft, lineHeight: 1.45 }}>
          Il file contiene piatti, categorie, traduzioni, link e impostazioni (non i costi interni né il personale).
        </div>
        <TillButton t={t} variant="primary" icon={Download} onClick={() => downloadMenuJson(menu)}>Scarica backup (JSON)</TillButton>
        <SectionTitle t={t} style={{ marginTop: 8 }}>Ripristina</SectionTitle>
        <div style={{ fontSize: 15, color: t.inkSoft, lineHeight: 1.45 }}>
          Sostituisce tutto il menù con quello del file, subito e su tutti i dispositivi. Chiede conferma prima.
        </div>
        <RestoreButton t={t} label="Ripristina da un backup" busy={r.busy} onFile={r.restore} />
        <Notice notice={r.notice} />
        <MenuHistory t={t} menu={menu} onRestore={onRestore} />
      </div>
    </SidePanel>
  );
}

// No menu on the server yet (first setup, or a restored database): the only
// way forward is creating it from a backup file.
export function MenuBootstrap({ t = THEMES.minimal, onRestore }) {
  const r = useRestore(onRestore, { confirmFirst: false });
  return (
    <div className="mdp-root" style={{ minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", padding: 20, background: t.bg, fontFamily: FONT, color: t.ink }}>
      <GlobalStyle t={t} />
      <div style={{ width: "100%", maxWidth: 420, padding: 24, borderRadius: 20, border: `1.5px solid ${t.line}`, background: t.card, display: "grid", gap: 14, textAlign: "center" }}>
        <div style={{ display: "flex", justifyContent: "center" }}><Logo width={110} /></div>
        <div style={{ fontSize: 24, fontWeight: 700 }}>Nessun menù trovato</div>
        <div style={{ fontSize: 16, color: t.inkSoft, lineHeight: 1.5 }}>
          Il menù non esiste ancora sul server. Crealo da un backup JSON (scaricato da Impostazioni → Backup).
        </div>
        <RestoreButton t={t} label="Crea il menù da un backup" busy={r.busy} onFile={r.restore} />
        <Notice notice={r.notice} />
      </div>
    </div>
  );
}
