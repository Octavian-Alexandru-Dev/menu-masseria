// Note per la sala: messaggi liberi per i colleghi (il piatto del giorno, un
// piatto finito, un'avvertenza), uguali al telefono e alla cassa.
//  - StaffNotesBoard: in cima ai Tavoli, prima di tutto il resto. Un tocco su
//    una nota la modifica; "Aggiungi nota" ne scrive una;
//  - StaffNotesStrip: dentro un tavolo, una riga sola che si apre al tocco:
//    il cameriere la ha davanti mentre prende l'ordinazione.
// Dati in staffNotesData.js, regole in core/staffNotes.js.
import React, { useState, useEffect } from "react";
import { StickyNote, Plus, Pencil, ChevronDown, Trash2, Check } from "lucide-react";
import { BackButton } from "./shared";
import { FONT, TOUCH, STATUS, TillButton, SidePanel, Field, Segmented, Notice, SectionTitle, tillInputStyle } from "./TillUi";
import { confirmAction } from "./confirmDialog";
import { subscribeStaffNotes, saveStaffNote, deleteStaffNote } from "./staffNotesData";
import { activeStaffNotes, serviceDay, STAFF_NOTE_MAX } from "./core/staffNotes";
import { formatTime } from "./sala-shared";

const NOTE_COLORS = { background: "#fff4e0", border: "#e0b25c", color: "#4a2f00", soft: "#7a4a00" };

export function useStaffNotes() {
  const [notes, setNotes] = useState([]);
  const [today, setToday] = useState(() => serviceDay());
  useEffect(() => subscribeStaffNotes(setNotes, (err) => console.error("[note] Errore lettura note per la sala:", err)), []);
  // La cassa resta accesa per giorni: le note "solo per oggi" spariscono da sole.
  useEffect(() => {
    const id = setInterval(() => setToday(serviceDay()), 60_000);
    return () => clearInterval(id);
  }, []);
  return activeStaffNotes(notes, today);
}

function noteDetails(note) {
  const at = note.updatedAt?.toDate?.();
  const sameDay = at && at.toDateString() === new Date().toDateString();
  const when = !at ? "adesso" : sameDay ? formatTime(note.updatedAt) : at.toLocaleDateString("it-IT", { day: "numeric", month: "short" });
  return [note.updatedBy?.name, when, note.showUntil ? "solo per oggi" : "finché non viene tolta"].filter(Boolean).join(" · ");
}

function NoteEditor({ t, note, session, onClose }) {
  const [text, setText] = useState(note?.text || "");
  const [onlyToday, setOnlyToday] = useState(note ? Boolean(note.showUntil) : true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const title = note ? "Modifica nota" : "Nuova nota";

  const run = async (action, failure) => {
    setBusy(true);
    setError("");
    try {
      await action();
      onClose();
    } catch (err) {
      console.error("[note] Operazione fallita:", err);
      setError(failure);
      setBusy(false);
    }
  };
  const save = () => run(
    () => saveStaffNote({ text, onlyToday, authorName: session.name }, note),
    "Nota non salvata: controlla la connessione e riprova. Se è stata eliminata da un collega, scrivine una nuova.",
  );
  const remove = async () => {
    const ok = await confirmAction({ title: "Eliminare la nota?", message: "Sparisce per tutti i colleghi.", confirmLabel: "Elimina", danger: true });
    if (ok) run(() => deleteStaffNote(note.id), "Nota non eliminata: controlla la connessione e riprova.");
  };

  return (
    <SidePanel
      t={t}
      sheet
      label={title}
      header={(
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <BackButton t={t} onClick={onClose} label="Tavoli" />
          <div style={{ fontSize: 21, fontWeight: 700, minWidth: 0 }}>{title}</div>
        </div>
      )}
      footer={(
        <>
          {error && <Notice notice={{ tone: "error", text: error }} />}
          <TillButton t={t} variant="primary" size={60} icon={Check} disabled={busy || !text.trim()} onClick={save}>{busy ? "Salvataggio…" : "Salva"}</TillButton>
        </>
      )}
    >
      <div style={{ display: "grid", gap: 20, maxWidth: 640, margin: "0 auto", paddingTop: 4 }}>
        <Field t={t} label="Testo della nota" hint={`Lo vedono tutti i colleghi, nei Tavoli e dentro ogni comanda. ${text.length}/${STAFF_NOTE_MAX}`}>
          <textarea aria-label="Testo della nota" rows={5} maxLength={STAFF_NOTE_MAX} autoFocus={!note} value={text} onChange={(e) => setText(e.target.value)}
            placeholder="es. Piatto del giorno: paccheri allo scoglio, 18 €"
            style={{ ...tillInputStyle(t), minHeight: 150, padding: "12px 14px", resize: "vertical", lineHeight: 1.45 }} />
        </Field>
        <div style={{ display: "grid", gap: 8 }}>
          <SectionTitle t={t}>Quanto resta visibile</SectionTitle>
          <Segmented t={t} label="Quanto resta visibile" value={onlyToday} onChange={setOnlyToday}
            options={[{ value: true, label: "Solo per oggi" }, { value: false, label: "Finché non la tolgo" }]} />
        </div>
        {note && <TillButton t={t} variant="danger" icon={Trash2} disabled={busy} onClick={remove}>Elimina nota</TillButton>}
      </div>
    </SidePanel>
  );
}

export function StaffNotesBoard({ t, notes, session, style }) {
  const [editing, setEditing] = useState(null); // null | { note? }
  return (
    <section aria-label="Note per la sala" style={{ fontFamily: FONT, marginBottom: 20, ...style }}>
      {notes.length === 0 ? (
        <button type="button" onClick={() => setEditing({})} className="mdp-btn" style={{
          width: "100%", minHeight: TOUCH, padding: "0 14px", borderRadius: 12, border: `1.5px dashed ${t.line}`, background: "none", color: t.inkSoft,
          fontSize: 15, fontWeight: 600, fontFamily: FONT, cursor: "pointer", display: "flex", alignItems: "center", gap: 10, textAlign: "left",
        }}>
          <StickyNote size={19} style={{ flexShrink: 0 }} /> Lascia una nota ai colleghi
        </button>
      ) : (
        <>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 6 }}>
            <SectionTitle t={t} color={t.secondary}>Note per la sala · {notes.length}</SectionTitle>
            <TillButton t={t} variant="ghost" size={TOUCH} icon={Plus} onClick={() => setEditing({})} style={{ padding: "0 8px", fontSize: 15, flexShrink: 0 }}>Aggiungi nota</TillButton>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(300px, 100%), 1fr))", gap: 8 }}>
            {notes.map((n) => (
              <button key={n.id} type="button" onClick={() => setEditing({ note: n })} aria-label={`Modifica nota: ${n.text}`} className="mdp-btn" style={{
                display: "flex", alignItems: "flex-start", gap: 10, minHeight: 60, padding: "12px 14px", borderRadius: 14, textAlign: "left", cursor: "pointer",
                border: `1.5px solid ${NOTE_COLORS.border}`, background: NOTE_COLORS.background, color: NOTE_COLORS.color, fontFamily: FONT,
              }}>
                <StickyNote size={20} color={STATUS.waiting} style={{ flexShrink: 0, marginTop: 2 }} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: "block", fontSize: 17, fontWeight: 600, lineHeight: 1.35, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{n.text}</span>
                  <span style={{ display: "block", fontSize: 13, color: NOTE_COLORS.soft, marginTop: 4 }}>{noteDetails(n)}</span>
                </span>
                <Pencil size={16} color={NOTE_COLORS.soft} style={{ flexShrink: 0, marginTop: 4 }} />
              </button>
            ))}
          </div>
        </>
      )}
      {editing && <NoteEditor t={t} note={editing.note} session={session} onClose={() => setEditing(null)} />}
    </section>
  );
}

export function StaffNotesStrip({ notes, style }) {
  const [open, setOpen] = useState(false);
  if (notes.length === 0) return null;
  return (
    <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={`Note per la sala: ${notes.map((n) => n.text).join(" — ")}`} className="mdp-btn" style={{
      display: "flex", alignItems: open ? "flex-start" : "center", gap: 10, width: "100%", minHeight: TOUCH, padding: "10px 14px", borderRadius: 12, textAlign: "left",
      border: `1.5px solid ${NOTE_COLORS.border}`, background: NOTE_COLORS.background, color: NOTE_COLORS.color, fontFamily: FONT, cursor: "pointer", ...style,
    }}>
      <StickyNote size={19} color={STATUS.waiting} style={{ flexShrink: 0 }} />
      <span style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 600, lineHeight: 1.4 }}>
        {open
          ? notes.map((n) => <span key={n.id} style={{ display: "block", whiteSpace: "pre-wrap", overflowWrap: "anywhere", marginBottom: 6 }}>{n.text}</span>)
          : <span style={{ display: "block", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{notes.map((n) => n.text).join(" · ")}</span>}
      </span>
      {notes.length > 1 && !open && <span style={{ fontSize: 13, fontWeight: 700, color: NOTE_COLORS.soft, flexShrink: 0 }}>{notes.length} note</span>}
      <ChevronDown size={19} color={NOTE_COLORS.soft} style={{ flexShrink: 0, transform: open ? "rotate(180deg)" : "none", transition: "transform .15s" }} />
    </button>
  );
}
