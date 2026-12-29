// Condizioni d'uso e informativa privacy del personale (core/legalTexts.js):
//  - LegalGate: prima di entrare, i documenti ancora da confermare. Caselle
//    vuote e separate, testo intero a un tocco, "Esci" per chi non conferma;
//  - LegalPanel: per rileggerli ("Profilo" sul telefono, Impostazioni ovunque);
//    un amministratore vede anche chi li ha confermati.
import React, { useEffect, useState } from "react";
import { Check, FileText, LogOut } from "lucide-react";
import { THEMES, GlobalStyle, Logo } from "./shared";
import { FONT, STATUS, TOUCH, TillButton, SidePanel, SectionTitle, StatusPill, Notice } from "./TillUi";
import { HubRow, PanelHeader } from "./settings/SettingsUi";
import { acceptanceOverview, isUpdated, pendingDocuments } from "./core/legal";
import { DOCUMENTS, LEGAL_IS_DRAFT, acceptDocuments, subscribeAcceptances } from "./legalData";
import { staffLogout } from "./staffSession";
import { subscribeStaff } from "./staffData";

function DraftNotice() {
  if (!LEGAL_IS_DRAFT) return null;
  return (
    <div role="note" style={{ padding: "10px 14px", borderRadius: 12, border: `1.5px solid ${STATUS.waiting}`, color: STATUS.waiting, fontSize: 15, fontWeight: 600, lineHeight: 1.4 }}>
      Bozza non ancora approvata: si vede solo in locale.
    </div>
  );
}

function DocumentPage({ t, document, sheet, onBack, backLabel }) {
  return (
    <SidePanel t={t} sheet={sheet} label={document.title}
      header={<PanelHeader t={t} title={document.title} subtitle={`Versione ${document.version}`} onBack={onBack} backLabel={backLabel} />}>
      <article style={{ maxWidth: 640, margin: "0 auto", display: "grid", gap: 20, fontSize: 17, lineHeight: 1.55, paddingTop: 6 }}>
        <DraftNotice />
        {document.sections.map((s) => (
          <section key={s.title}>
            <h2 style={{ margin: "0 0 6px", fontSize: 18, fontWeight: 700, fontFamily: FONT }}>{s.title}</h2>
            {s.text.map((p) => <p key={p} style={{ margin: "0 0 8px" }}>{p}</p>)}
          </section>
        ))}
      </article>
    </SidePanel>
  );
}

function ConfirmRow({ t, document, checked, onChange }) {
  return (
    <label style={{
      display: "flex", alignItems: "center", gap: 14, minHeight: 64, padding: "10px 14px", borderRadius: 12, cursor: "pointer",
      border: `1.5px solid ${checked ? t.primary : t.line}`, background: t.card,
    }}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} style={{ width: 26, height: 26, flexShrink: 0, accentColor: t.primary }} />
      <span>
        <span style={{ display: "block", fontSize: 17, fontWeight: 600, lineHeight: 1.35 }}>{document.confirm}</span>
        {document.note && <span style={{ display: "block", fontSize: 14, color: t.inkSoft, marginTop: 2 }}>{document.note}</span>}
      </span>
    </label>
  );
}

export function LegalGate({ theme, session, acceptances }) {
  const t = THEMES[theme] || THEMES.minimal;
  const [documents] = useState(() => pendingDocuments(DOCUMENTS, acceptances));
  const [checked, setChecked] = useState({});
  const [reading, setReading] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const missing = documents.filter((d) => !checked[d.key]);
  const updated = documents.some((d) => isUpdated(d, acceptances));

  const confirm = async () => {
    setBusy(true);
    setNotice(null);
    try {
      await acceptDocuments({ uid: session.user.uid, name: session.name }, documents);
    } catch (err) {
      console.error("[legale] Conferma non salvata:", err);
      setNotice({ tone: "error", text: "Conferma non salvata. Controlla la connessione e riprova." });
      setBusy(false);
    }
  };

  return (
    <div className="mdp-root" style={{ minHeight: "100dvh", background: t.bg, color: t.ink, fontFamily: FONT, display: "flex", flexDirection: "column" }}>
      <GlobalStyle t={t} />
      <main style={{ flex: 1, width: "100%", maxWidth: 560, margin: "0 auto", padding: "calc(24px + env(safe-area-inset-top)) 16px 24px", boxSizing: "border-box", display: "grid", gap: 18, alignContent: "start" }}>
        <Logo width={96} />
        <div style={{ textAlign: "center" }}>
          <h1 style={{ margin: 0, fontSize: 26, fontWeight: 700, fontFamily: FONT }}>Prima di iniziare</h1>
          <p style={{ margin: "8px 0 0", fontSize: 17, color: t.inkSoft, lineHeight: 1.45 }}>
            {updated ? "Questi testi sono cambiati: rileggili e conferma di nuovo." : "Leggi questi testi e conferma: serve una volta sola."}
          </p>
        </div>
        <DraftNotice />
        {documents.map((d) => (
          <section key={d.key} aria-label={d.title} style={{ display: "grid", gap: 8 }}>
            <HubRow t={t} icon={FileText} label={d.title} description={d.summary} badge="Leggi" onClick={() => setReading(d)} />
            <ConfirmRow t={t} document={d} checked={Boolean(checked[d.key])} onChange={(v) => setChecked((c) => ({ ...c, [d.key]: v }))} />
          </section>
        ))}
      </main>
      <footer style={{ position: "sticky", bottom: 0, background: t.card, borderTop: `1px solid ${t.line}`, padding: "12px 16px calc(12px + env(safe-area-inset-bottom))" }}>
        <div style={{ maxWidth: 560, margin: "0 auto", display: "grid", gap: 8 }}>
          <Notice notice={notice} />
          <TillButton t={t} variant="primary" size={60} icon={Check} disabled={busy || missing.length > 0} onClick={confirm}>
            {busy ? "Salvataggio…" : "Conferma e continua"}
          </TillButton>
          <TillButton t={t} variant="ghost" size={TOUCH} icon={LogOut} disabled={busy} onClick={staffLogout}>Esci</TillButton>
        </div>
      </footer>
      {reading && <DocumentPage t={t} document={reading} sheet onBack={() => setReading(null)} backLabel="Conferma" />}
    </div>
  );
}

function Overview({ t }) {
  const [staff, setStaff] = useState(null);
  const [acceptances, setAcceptances] = useState(null);
  useEffect(() => subscribeStaff(setStaff, (err) => console.error("[legale] Personale non letto:", err)), []);
  useEffect(() => subscribeAcceptances(setAcceptances, (err) => console.error("[legale] Conferme non lette:", err)), []);
  if (!staff || !acceptances) return null;
  return (
    <section aria-label="Chi ha confermato" style={{ display: "grid", gap: 8 }}>
      <SectionTitle t={t}>Chi ha confermato</SectionTitle>
      {acceptanceOverview(staff, DOCUMENTS, acceptances).map(({ member, pending }) => (
        <div key={member.uid} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, minHeight: TOUCH, fontSize: 16 }}>
          <span style={{ minWidth: 0 }}>{member.name || member.uid}</span>
          <StatusPill color={pending.length === 0 ? STATUS.ok : STATUS.waiting}>{pending.length === 0 ? "Confermati" : "Da confermare"}</StatusPill>
        </div>
      ))}
    </section>
  );
}

export function LegalPanel({ t, sheet, onBack, backLabel, isAdmin = true }) {
  const [reading, setReading] = useState(null);
  if (reading) return <DocumentPage t={t} document={reading} sheet={sheet} onBack={() => setReading(null)} backLabel="Indietro" />;
  return (
    <SidePanel t={t} sheet={sheet} label="Condizioni e privacy"
      header={<PanelHeader t={t} title="Condizioni e privacy" onBack={onBack} backLabel={backLabel} />}>
      <div style={{ display: "grid", gap: 10, paddingTop: 6 }}>
        <DraftNotice />
        {DOCUMENTS.map((d) => <HubRow key={d.key} t={t} icon={FileText} label={d.title} description={d.summary} onClick={() => setReading(d)} />)}
        {isAdmin && <Overview t={t} />}
      </div>
    </SidePanel>
  );
}
