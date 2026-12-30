// Personale: chi accede, con quale ruolo, e chi è il proprietario (staffData.js).
import React, { useState, useEffect } from "react";
import { Eye, Trash2, Plus, UserRound, EyeOff, Crown } from "lucide-react";
import {
  MIN_PASSWORD_LENGTH, OWNER_ROLE, staffRoleLabel, assignableRoles, canManageStaff, subscribeStaff, subscribeOwner, saveStaffMember, createStaffMember, removeStaffMember, claimOwnership, transferOwnership, staffAccountErrorMessage, staffLoginLabel, currentStaffUid,
} from "../staffData";
import { isValidUsername, normalizeUsername, USERNAME_MIN_LENGTH, USERNAME_MAX_LENGTH } from "../staffUsername";
import { confirmAction } from "../confirmDialog";
import { TOUCH, FONT, STATUS, TillButton, SidePanel, SectionTitle, Field, Segmented, Notice, tillInputStyle } from "../TillUi";
import { PanelHeader } from "./SettingsUi";

// "Nuovo account": the person's login (username + password) is created here,
// no Firebase console needed. "Account esistente": a role for an account
// that already exists (e.g. created earlier in the console), by its UID.
const ACCOUNT_MODES = [
  { value: "new", label: "Nuovo account" },
  { value: "existing", label: "Account esistente" },
];

export default function StaffPanel({ t, onBack, sheet, backLabel }) {
  const [staff, setStaff] = useState(null);
  const [ownerUid, setOwnerUid] = useState(undefined); // undefined = not known yet
  const [mode, setMode] = useState("new");
  const [uidValue, setUidValue] = useState("");
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState("waiter");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const input = tillInputStyle(t);
  const myUid = currentStaffUid();
  const myRole = staff?.find((m) => m.uid === myUid)?.role;
  const roles = assignableRoles(myRole);

  useEffect(() => subscribeStaff(setStaff, (err) => {
    console.error("[menu] Lettura personale fallita:", err);
    setNotice({ tone: "error", text: "Impossibile leggere l'elenco del personale." });
  }), []);
  useEffect(() => subscribeOwner(setOwnerUid, (err) => {
    console.error("[menu] Lettura proprietario fallita:", err);
    setOwnerUid(null);
  }), []);

  // An admin can only add waiters: no choice to make.
  const chosenRole = roles.some((r) => r.value === role) ? role : roles[0]?.value;
  const isNew = mode === "new";
  const ready = chosenRole && name.trim() && (isNew ? isValidUsername(username) && password.length >= MIN_PASSWORD_LENGTH : uidValue.trim());

  const add = async () => {
    if (!ready) return;
    setBusy(true);
    setNotice(null);
    try {
      if (isNew) await createStaffMember({ username, password, name, role: chosenRole });
      else await saveStaffMember(uidValue, { name, role: chosenRole });
      setNotice({
        tone: "ok",
        text: isNew
          ? `${name.trim()} aggiunto come ${staffRoleLabel(chosenRole).toLowerCase()}: entra con il nome utente ${normalizeUsername(username)} e la password scelta.`
          : `${name.trim()} aggiunto come ${staffRoleLabel(chosenRole).toLowerCase()}.`,
      });
      setUidValue("");
      setName("");
      setUsername("");
      setPassword("");
      setShowPassword(false);
      setRole("waiter");
    } catch (err) {
      console.error("[menu] Salvataggio personale fallito:", err);
      setNotice({ tone: "error", text: staffAccountErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };
  const remove = async (member) => {
    const confirmed = await confirmAction({
      title: `Togliere l'accesso a ${member.name || member.uid}?`,
      message: "Non potrà più entrare nell'area riservata. Il suo account resta: si può riaggiungere da «Account esistente».",
      confirmLabel: "Togli accesso",
      danger: true,
    });
    if (!confirmed) return;
    try {
      await removeStaffMember(member.uid);
    } catch (err) {
      console.error("[menu] Eliminazione personale fallita:", err);
      setNotice({ tone: "error", text: err?.code === "permission-denied" ? staffAccountErrorMessage(err) : "Eliminazione non riuscita. Riprova." });
    }
  };

  return (
    <SidePanel t={t} sheet={sheet} label="Personale"
      header={<PanelHeader t={t} title="Personale" subtitle="Accesso all'area riservata" onBack={onBack} backLabel={backLabel} />}
      footer={roles.length > 0 && (
        <>
          <Notice notice={notice} />
          <TillButton t={t} variant="primary" size={60} icon={Plus} disabled={busy || !ready} onClick={add}>
            {busy ? "Salvataggio…" : isNew ? "Crea account" : "Aggiungi persona"}
          </TillButton>
        </>
      )}>
      <div style={{ display: "grid", gap: 16, paddingTop: 6 }}>
        <OwnerSection t={t} staff={staff} ownerUid={ownerUid} myUid={myUid} myRole={myRole} onNotice={setNotice} />

        <div role="list" aria-label="Persone con accesso" style={{ display: "grid", gap: 8 }}>
          {staff === null && <div style={{ color: t.inkSoft, fontSize: 16 }}>Caricamento…</div>}
          {staff?.length === 0 && <div style={{ color: t.inkSoft, fontSize: 16 }}>Nessuna persona configurata.</div>}
          {staff?.map((m) => (
            <div role="listitem" key={m.uid} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 12px", borderRadius: 14, border: `1.5px solid ${t.line}`, background: t.bg }}>
              {m.role === OWNER_ROLE
                ? <Crown size={22} color={t.primary} style={{ flexShrink: 0 }} aria-hidden="true" />
                : <UserRound size={22} color={t.inkSoft} style={{ flexShrink: 0 }} aria-hidden="true" />}
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "block", fontSize: 17, fontWeight: 600 }}>{m.name || "Senza nome"} <span style={{ fontWeight: 500, color: t.inkSoft, fontSize: 15 }}>· {staffRoleLabel(m.role)}</span></span>
                <span style={{ display: "block", fontSize: m.username || m.email ? 14 : 12, color: t.inkSoft, fontFamily: m.username || m.email ? FONT : "monospace", overflow: "hidden", textOverflow: "ellipsis" }}>{staffLoginLabel(m)}</span>
              </span>
              {/* Your own access can't be removed from here (it would lock you
                  out); someone of your rank or above can't be removed at all. */}
              {m.uid === myUid
                ? <span style={{ fontSize: 15, fontWeight: 600, color: t.inkSoft, padding: "0 12px" }}>Tu</span>
                : canManageStaff(myRole, m.role) && <TillButton t={t} size={TOUCH} variant="danger" icon={Trash2} onClick={() => remove(m)} aria-label={`Togli accesso a ${m.name || m.uid}`} style={{ padding: "0 12px" }}>Togli</TillButton>}
            </div>
          ))}
        </div>

        {staff !== null && roles.length === 0 && (
          <>
            <Notice notice={notice} />
            <div style={{ fontSize: 15, color: t.inkSoft, lineHeight: 1.45 }}>Il tuo ruolo non permette di aggiungere o togliere persone.</div>
          </>
        )}

        {roles.length > 0 && (
          <>
            <SectionTitle t={t} style={{ marginTop: 6 }}>Aggiungi una persona</SectionTitle>
            <Segmented t={t} label="Tipo di account" value={mode} onChange={(v) => { setMode(v); setNotice(null); }} options={ACCOUNT_MODES} />
            <div style={{ fontSize: 14, color: t.inkSoft, lineHeight: 1.45 }}>
              {isNew
                ? "Crea il suo accesso: scegli nome utente e password e comunicali alla persona. Potrà entrare subito, da telefono o dalla cassa."
                : "Per un account che esiste già (es. creato in Firebase Console o a cui era stato tolto l'accesso): incolla il suo UID."}
              {" "}Cameriere: Tavoli, Prenotazioni e Storico. Amministratore: tutto, e aggiunge o toglie camerieri. Proprietario: tutto, e aggiunge o toglie anche amministratori.
            </div>
            <Field t={t} label="Nome"><input aria-label="Nome della persona" style={input} value={name} onChange={(e) => setName(e.target.value)} placeholder="es. Marco" /></Field>
            {isNew ? (
              <>
                <Field t={t} label="Nome utente" hint={`${USERNAME_MIN_LENGTH}–${USERNAME_MAX_LENGTH} caratteri: lettere minuscole, numeri, punto, trattino. Servirà per entrare al posto dell'email.`}>
                  <input aria-label="Nome utente della persona" style={input} value={username} onChange={(e) => setUsername(e.target.value.toLowerCase())} placeholder="es. marco" autoCapitalize="off" autoCorrect="off" autoComplete="off" spellCheck={false} />
                </Field>
                {/* Not while the first letters are being typed: only once it's
                    long enough, or has a character that can't be used. */}
                {!isValidUsername(username) && (username.trim().length >= USERNAME_MIN_LENGTH || /[^a-z0-9._-]/.test(username.trim())) && (
                  <div role="alert" style={{ fontSize: 15, color: STATUS.danger, fontWeight: 600 }}>Nome utente non valido: usa solo lettere minuscole, numeri, punto o trattino, senza spazi né «@».</div>
                )}
                <Field t={t} label="Password" hint={`Almeno ${MIN_PASSWORD_LENGTH} caratteri.`}>
                  <span style={{ display: "flex", gap: 8 }}>
                    <input aria-label="Password della persona" type={showPassword ? "text" : "password"} style={{ ...input, flex: 1, minWidth: 0 }} value={password} onChange={(e) => setPassword(e.target.value)} autoCapitalize="off" autoCorrect="off" autoComplete="new-password" />
                    <TillButton t={t} size={TOUCH} variant="secondary" icon={showPassword ? EyeOff : Eye} aria-pressed={showPassword} onClick={(e) => { e.preventDefault(); setShowPassword((s) => !s); }} style={{ padding: "0 12px", flexShrink: 0 }}>
                      {showPassword ? "Nascondi" : "Mostra"}
                    </TillButton>
                  </span>
                </Field>
              </>
            ) : (
              <Field t={t} label="UID (da Firebase Console)"><input aria-label="UID" style={input} value={uidValue} onChange={(e) => setUidValue(e.target.value)} placeholder="es. aBc123…" autoCapitalize="off" autoCorrect="off" /></Field>
            )}
            <div style={{ display: "grid", gap: 6 }}>
              <span style={{ fontSize: 15, fontWeight: 600, color: t.inkSoft }}>Ruolo</span>
              {roles.length > 1
                ? <Segmented t={t} label="Ruolo" value={chosenRole} onChange={setRole} options={roles} />
                : <span style={{ fontSize: 16 }}>{roles[0].label} <span style={{ color: t.inkSoft, fontSize: 14 }}>(solo il proprietario aggiunge amministratori)</span></span>}
            </div>
          </>
        )}
      </div>
    </SidePanel>
  );
}

// Who the owner is. No owner yet (a project from before the role existed):
// an admin can claim it, once. The owner can hand it over to an admin.
function OwnerSection({ t, staff, ownerUid, myUid, myRole, onNotice }) {
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  if (staff === null || ownerUid === undefined) return null;
  const owner = ownerUid ? staff.find((m) => m.uid === ownerUid) : null;
  const iAmOwner = myRole === OWNER_ROLE && ownerUid === myUid;
  const admins = staff.filter((m) => m.role === "admin" && m.uid !== myUid);

  const run = async (action, okText) => {
    setBusy(true);
    onNotice(null);
    try {
      await action();
      onNotice({ tone: "ok", text: okText });
      setChoosing(false);
    } catch (err) {
      console.error("[menu] Cambio proprietario fallito:", err);
      onNotice({ tone: "error", text: err?.code === "permission-denied" ? "Operazione non consentita: forse il proprietario è appena cambiato. Riapri la pagina." : "Operazione non riuscita. Verifica la connessione e riprova." });
    } finally {
      setBusy(false);
    }
  };
  const claim = async () => {
    const confirmed = await confirmAction({
      title: "Diventare il proprietario?",
      message: "Il proprietario è uno solo: potrà aggiungere e togliere amministratori e camerieri. Gli altri amministratori potranno solo aggiungere o togliere camerieri. Si può passare la proprietà a un altro amministratore in seguito.",
      confirmLabel: "Diventa proprietario",
    });
    if (confirmed) await run(() => claimOwnership(myUid), "Ora sei il proprietario.");
  };
  const transfer = async (member) => {
    const confirmed = await confirmAction({
      title: `Passare la proprietà a ${member.name || staffLoginLabel(member)}?`,
      message: "Diventerà il proprietario e tu tornerai amministratore: non potrai più aggiungere o togliere amministratori. Solo il nuovo proprietario potrà ridarti la proprietà.",
      confirmLabel: "Passa la proprietà",
      danger: true,
    });
    if (confirmed) await run(() => transferOwnership(myUid, member.uid), `${member.name || staffLoginLabel(member)} è ora il proprietario.`);
  };

  return (
    <section aria-label="Proprietario" style={{ display: "grid", gap: 10, padding: 14, borderRadius: 14, border: `1.5px solid ${owner ? t.line : STATUS.waiting}`, background: t.card }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <Crown size={22} color={owner ? t.primary : STATUS.waiting} aria-hidden="true" style={{ flexShrink: 0 }} />
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: t.inkSoft }}>Proprietario</div>
          <div style={{ fontSize: 17, fontWeight: 700 }}>
            {owner ? `${owner.name || staffLoginLabel(owner)}${iAmOwner ? " (tu)" : ""}` : "Nessun proprietario"}
          </div>
        </div>
      </div>
      {!ownerUid && (
        <div style={{ fontSize: 14, color: t.inkSoft, lineHeight: 1.45 }}>
          {myRole === "admin"
            ? "Il proprietario aggiunge e toglie amministratori. Finché non c'è, nessuno può farlo: il primo amministratore che lo diventa resta l'unico."
            : "Finché non c'è un proprietario, nessuno può aggiungere amministratori."}
        </div>
      )}
      {!ownerUid && myRole === "admin" && (
        <TillButton t={t} variant="primary" icon={Crown} disabled={busy} onClick={claim}>Diventa proprietario</TillButton>
      )}
      {iAmOwner && !choosing && (
        <TillButton t={t} icon={Crown} disabled={busy} onClick={() => setChoosing(true)}>Passa la proprietà…</TillButton>
      )}
      {iAmOwner && choosing && (
        <div role="group" aria-label="Nuovo proprietario" style={{ display: "grid", gap: 8 }}>
          <div style={{ fontSize: 14, color: t.inkSoft }}>
            {admins.length ? "A chi? Solo un amministratore può diventare proprietario." : "Nessun amministratore a cui passarla: aggiungine prima uno."}
          </div>
          {admins.map((m) => (
            <TillButton key={m.uid} t={t} disabled={busy} onClick={() => transfer(m)}>{m.name || staffLoginLabel(m)}</TillButton>
          ))}
          <TillButton t={t} variant="secondary" disabled={busy} onClick={() => setChoosing(false)}>Annulla</TillButton>
        </div>
      )}
    </section>
  );
}
