// Backup › Versioni precedenti: il menù com'era prima delle ultime modifiche, con
// cosa cambierebbe a tornarci (core/menuHistory.js).
import React, { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, History } from "lucide-react";
import { compareMenus, describeChanges, versionTime, GROUP_MINUTES, MAX_VERSIONS } from "../core/menuHistory.js";
import { loadMenuVersion, subscribeMenuHistory } from "../menuHistoryData";
import { confirmAction } from "../confirmDialog";
import { FONT, Notice, SectionTitle, TillButton } from "../TillUi";

const REASONS = { edit: "Prima delle modifiche", restore: "Prima di un ripristino" };

function VersionDetail({ t, entry, menu, busy, onRestore }) {
  const [version, setVersion] = useState(null);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    let open = true;
    loadMenuVersion(entry).then((v) => open && setVersion(v), (err) => open && setNotice({ tone: "error", text: err.message }));
    return () => { open = false; };
  }, [entry]);

  if (!version) return notice ? <Notice notice={notice} /> : <div role="status" style={{ fontSize: 15, color: t.inkSoft }}>Carico la versione…</div>;
  const changes = describeChanges(compareMenus(version, menu));
  if (changes.length === 0) return <div style={{ fontSize: 15, color: t.inkSoft }}>È uguale al menù di adesso.</div>;
  return (
    <>
      <div style={{ fontSize: 15, fontWeight: 600 }}>Se torni a questa versione:</div>
      <ul style={{ margin: 0, paddingLeft: 20, display: "grid", gap: 4, fontSize: 15, lineHeight: 1.4, overflowWrap: "anywhere" }}>
        {changes.map((line) => <li key={line}>{line}</li>)}
      </ul>
      <TillButton t={t} icon={History} disabled={busy} onClick={() => onRestore(version)}>{busy ? "Ripristino…" : "Torna a questa versione"}</TillButton>
    </>
  );
}

function VersionRow({ t, entry, open, onToggle, children }) {
  const Arrow = open ? ChevronDown : ChevronRight;
  return (
    <li style={{ borderRadius: 12, border: `1.5px solid ${t.line}`, background: t.card }}>
      <button type="button" className="mdp-btn" aria-expanded={open} onClick={onToggle} style={{
        display: "flex", alignItems: "center", gap: 12, width: "100%", minHeight: 60, padding: "8px 14px", border: "none",
        background: "none", color: t.ink, textAlign: "left", cursor: "pointer", fontFamily: FONT,
      }}>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: "block", fontSize: 17, fontWeight: 600 }}>{versionTime(entry.at)}</span>
          <span style={{ display: "block", fontSize: 14, color: t.inkSoft }}>{REASONS[entry.reason] || REASONS.edit} · {entry.dishes} piatti</span>
        </span>
        <Arrow size={20} color={t.inkSoft} />
      </button>
      {open && <div style={{ display: "grid", gap: 10, padding: "0 14px 14px" }}>{children}</div>}
    </li>
  );
}

export default function MenuHistory({ t, menu, onRestore }) {
  const [entries, setEntries] = useState(null);
  const [openAt, setOpenAt] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  useEffect(() => subscribeMenuHistory(setEntries, (err) => {
    console.error("[menu] Storico non letto:", err);
    setEntries([]);
    setNotice({ tone: "error", text: "Versioni non caricate: controlla la connessione e riapri la pagina." });
  }), []);

  const restore = async (entry, version) => {
    const confirmed = await confirmAction({
      title: "Tornare a questa versione?",
      message: `Il menù torna com'era: ${versionTime(entry.at)}. Cambia subito e su tutti i dispositivi. Quello di adesso resta tra le versioni precedenti.`,
      confirmLabel: "Ripristina",
      danger: true,
    });
    if (!confirmed) return;
    setBusy(true);
    setNotice(null);
    try {
      await onRestore(version);
      setOpenAt(null);
      setNotice({ tone: "ok", text: "Menù ripristinato." });
    } catch (err) {
      setNotice({ tone: "error", text: err?.message || "Ripristino non riuscito." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label="Versioni precedenti" style={{ display: "grid", gap: 10, marginTop: 8 }}>
      <SectionTitle t={t}>Versioni precedenti</SectionTitle>
      <div style={{ fontSize: 15, color: t.inkSoft, lineHeight: 1.45 }}>
        L’app tiene da sola le ultime {MAX_VERSIONS} versioni del menù principale. Le modifiche fatte entro {GROUP_MINUTES} minuti contano come una sola.
      </div>
      <Notice notice={notice} />
      {entries?.length === 0 && !notice && <div style={{ fontSize: 15 }}>Ancora nessuna: la prima arriva con la prossima modifica.</div>}
      {entries?.length > 0 && (
        <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 8 }}>
          {entries.map((entry) => (
            <VersionRow key={entry.at} t={t} entry={entry} open={openAt === entry.at} onToggle={() => setOpenAt(openAt === entry.at ? null : entry.at)}>
              <VersionDetail t={t} entry={entry} menu={menu} busy={busy} onRestore={(version) => restore(entry, version)} />
            </VersionRow>
          ))}
        </ul>
      )}
    </section>
  );
}
