// L'accesso con cui l'assistente dei clienti entra nei dati: un account a
// parte (ruolo «assistant», firestore.rules) che vede solo le sue impostazioni
// e le prenotazioni, e può soltanto lasciare richieste. Non è una persona e
// non apre l'app. La password la sceglie l'amministratore e la mette anche tra
// i segreti dell'assistente (docs/canali-clienti.md): qui non resta scritta.
import React, { useEffect, useState } from "react";
import { UserPlus } from "lucide-react";
import { ASSISTANT_ROLE, MIN_PASSWORD_LENGTH, createStaffMember, staffAccountErrorMessage, subscribeStaff } from "../staffData";
import { Field, Notice, SectionTitle, TillButton, tillInputStyle } from "../TillUi";

const USERNAME = "assistente-clienti";

export default function CustomerAssistantAccount({ t }) {
  const [accounts, setAccounts] = useState(null);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  useEffect(() => subscribeStaff((list) => setAccounts(list.filter((m) => m.role === ASSISTANT_ROLE)), (err) => console.error("[impostazioni] Lettura accessi fallita:", err)), []);

  const create = async () => {
    setBusy(true);
    setNotice(null);
    try {
      await createStaffMember({ username: USERNAME, password, name: "Assistente clienti", role: ASSISTANT_ROLE });
      setPassword("");
      setNotice({ tone: "ok", text: "Accesso creato. Ora metti la stessa password tra i segreti dell'assistente." });
    } catch (err) {
      console.error("[impostazioni] Accesso dell'assistente non creato:", err);
      setNotice({ tone: "error", text: staffAccountErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  if (!accounts) return null;
  return (
    <div role="group" aria-label="Accesso dell'assistente" style={{ display: "grid", gap: 10 }}>
      <SectionTitle t={t}>Accesso dell'assistente</SectionTitle>
      {accounts.length > 0 ? (
        <div style={{ fontSize: 16, lineHeight: 1.45 }}>Creato: <strong style={{ overflowWrap: "anywhere" }}>{accounts[0].email || accounts[0].uid}</strong>. Vede solo le prenotazioni, per dire se c'è posto. Per toglierlo: Personale.</div>
      ) : (
        <>
          <div style={{ fontSize: 14, color: t.inkSoft, lineHeight: 1.45 }}>Un accesso solo suo: vede solo le prenotazioni, per dire se c'è posto, e può soltanto lasciare richieste.</div>
          <Field t={t} label="Password (lunga, solo per lui)">
            <input type="password" autoComplete="new-password" aria-label="Password dell'assistente" value={password} onChange={(e) => setPassword(e.target.value)} style={tillInputStyle(t)} />
          </Field>
          <TillButton t={t} icon={UserPlus} disabled={busy || password.length < Math.max(12, MIN_PASSWORD_LENGTH)} onClick={create}>{busy ? "Creazione…" : "Crea l'accesso"}</TillButton>
          <div style={{ fontSize: 13, color: t.inkSoft }}>Almeno 12 caratteri.</div>
        </>
      )}
      <Notice notice={notice} />
    </div>
  );
}
