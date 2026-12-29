// Impostazioni › Assistente clienti: accenderlo, dove e quando risponde, le
// regole per le prenotazioni, cosa può dire, i limiti di spesa, cosa è già
// collegato e la prova. Regole in core/customerAssistant.js e
// core/availability.js; si applica tutto solo con «Salva».
import React, { useEffect, useState } from "react";
import { MessageCircle, Plus, Trash2 } from "lucide-react";
import { ANSWER_WHEN, INFO_MAX, SWITCHABLE_CHANNELS, describeAnswering, normalizeCustomerAssistant } from "../core/customerAssistant";
import { WEEKDAYS } from "../core/printTimes";
import { channelStatus } from "../customerAssistantApi";
import { saveCustomerAssistant, subscribeCustomerAssistant } from "../customerAssistantData";
import { Field, Notice, SectionTitle, Segmented, SidePanel, STATUS, SwitchRow, TillButton, ToggleGroup, tillInputStyle } from "../TillUi";
import { PanelHeader, SaveFooter, saveRemotely, useSaver } from "./SettingsUi";
import CustomerAssistantAccount from "./CustomerAssistantAccount";
import CustomerAssistantTry from "./CustomerAssistantTry";

const RULE_FIELDS = [
  { key: "maxCoversPerSlot", label: "Coperti allo stesso orario", hint: "Quante persone al massimo si siedono alla stessa ora. 0 = nessun limite." },
  { key: "maxCoversPerService", label: "Coperti a pranzo o a cena", hint: "Il totale di un servizio. 0 = nessun limite." },
  { key: "maxParty", label: "Gruppo grande da più di (persone)", hint: "Oltre, l'assistente prende la richiesta ma dice che dovete confermarla voi." },
  { key: "minNoticeMinutes", label: "Preavviso (minuti)", hint: "Quanto prima, al più tardi, si può chiedere un tavolo." },
  { key: "maxDaysAhead", label: "Quanti giorni prima", hint: "Più in là di così non prende richieste. 0 = nessun limite." },
];
const LIMIT_FIELDS = [
  { key: "messagesPerContact", label: "Messaggi al giorno per ogni cliente" },
  { key: "requestsPerContact", label: "Richieste al giorno per ogni cliente" },
  { key: "messagesPerDay", label: "Messaggi al giorno in tutto" },
  { key: "messagesPerMonth", label: "Messaggi al mese in tutto" },
];

function Closures({ t, closures, onChange }) {
  const input = tillInputStyle(t);
  const change = (i, more) => onChange(closures.map((c, j) => (j === i ? { ...c, ...more } : c)));
  return (
    <div role="group" aria-label="Ferie e chiusure" style={{ display: "grid", gap: 10 }}>
      <SectionTitle t={t}>Ferie e chiusure</SectionTitle>
      {closures.map((c, i) => (
        <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, padding: 12, border: `1.5px solid ${t.line}`, borderRadius: 12 }}>
          <Field t={t} label="Dal"><input type="date" aria-label={`Chiusura ${i + 1}: dal`} value={c.from} onChange={(e) => change(i, { from: e.target.value })} style={input} /></Field>
          <Field t={t} label="Al"><input type="date" aria-label={`Chiusura ${i + 1}: al`} value={c.to} min={c.from} onChange={(e) => change(i, { to: e.target.value })} style={input} /></Field>
          <div style={{ gridColumn: "1 / -1" }}><Field t={t} label="Motivo (lo dice al cliente)"><input aria-label={`Chiusura ${i + 1}: motivo`} value={c.reason} maxLength={80} placeholder="es. ferie" onChange={(e) => change(i, { reason: e.target.value })} style={input} /></Field></div>
          <TillButton t={t} size={48} icon={Trash2} onClick={() => onChange(closures.filter((_, j) => j !== i))} style={{ gridColumn: "1 / -1" }}>Togli</TillButton>
        </div>
      ))}
      <TillButton t={t} size={48} icon={Plus} onClick={() => onChange([...closures, { from: "", to: "", reason: "" }])}>Aggiungi una chiusura</TillButton>
    </div>
  );
}

// Cosa manca perché risponda davvero: lo dice l'assistente, senza segreti.
function Connections({ t }) {
  const [status, setStatus] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let gone = false;
    channelStatus().then((s) => { if (!gone) setStatus(s); }, (err) => { if (!gone) setError(err.message); });
    return () => { gone = true; };
  }, []);
  const rows = status && [
    { label: "Accesso dell'assistente", ok: status.account },
    { label: "Modello a pagamento per i clienti", ok: status.modello },
    ...SWITCHABLE_CHANNELS.map((c) => ({ label: c.label, ok: Boolean(status.canali?.[c.key]) })),
  ];
  return (
    <div role="group" aria-label="Collegamenti" style={{ display: "grid", gap: 8 }}>
      <SectionTitle t={t}>Collegamenti</SectionTitle>
      {!status && !error && <div style={{ fontSize: 16, color: t.inkSoft }}>Controllo…</div>}
      {error && <Notice notice={{ tone: "info", text: error }} />}
      {rows?.map((r) => (
        <div key={r.label} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "8px 0", borderBottom: `1px solid ${t.line}`, fontSize: 16 }}>
          <span>{r.label}</span><strong style={{ color: r.ok ? STATUS.ok : STATUS.waiting, whiteSpace: "nowrap" }}>{r.ok ? "Collegato" : "Da collegare"}</strong>
        </div>
      ))}
      {rows?.some((r) => !r.ok) && <div style={{ fontSize: 14, color: t.inkSoft, lineHeight: 1.45 }}>Finché manca un collegamento l'assistente non risponde su quel canale, anche se qui è acceso. La prova funziona lo stesso.</div>}
    </div>
  );
}

export default function CustomerAssistantPanel({ t, menu, onBack, sheet }) {
  const [saved, setSaved] = useState(null);
  const [form, setForm] = useState(null);
  const [trying, setTrying] = useState(false);
  const saver = useSaver((write) => saveRemotely(write));
  const { setNotice } = saver;
  useEffect(() => subscribeCustomerAssistant((c) => {
    setSaved(c);
    setForm((f) => f || c);
  }, (err) => {
    console.error("[impostazioni] Lettura assistente clienti fallita:", err);
    setNotice({ tone: "error", text: "Impossibile leggere le impostazioni dell'assistente." });
  }), []); // eslint-disable-line react-hooks/exhaustive-deps

  if (trying) return <CustomerAssistantTry t={t} menu={menu} sheet={sheet} onBack={() => setTrying(false)} />;

  const input = tillInputStyle(t);
  const set = (key) => (value) => { setNotice(null); setForm((f) => ({ ...f, [key]: value })); };
  const setIn = (group, key) => (value) => { setNotice(null); setForm((f) => ({ ...f, [group]: { ...f[group], [key]: value } })); };
  const numbers = (group, fields) => fields.map((f) => (
    <Field key={f.key} t={t} label={f.label} hint={f.hint}>
      <input type="number" inputMode="numeric" min="0" aria-label={f.label} value={form[group][f.key]} onChange={(e) => setIn(group, f.key)(e.target.value)} style={input} />
    </Field>
  ));
  const changed = form && saved && JSON.stringify(form) !== JSON.stringify(saved);

  const save = async () => {
    if (form.rules.closures.some((c) => !c.from)) { setNotice({ tone: "error", text: "Una chiusura non ha il giorno: scrivilo, o toglila." }); return; }
    const clean = normalizeCustomerAssistant(form); // una casella vuota torna al valore predefinito
    if (await saver.run(() => saveCustomerAssistant(clean), "Salvato.")) setForm(clean);
  };

  return (
    <SidePanel t={t} sheet={sheet} label="Assistente clienti"
      header={<PanelHeader t={t} title="Assistente clienti" subtitle="Risponde a chi scrive o chiama" onBack={onBack} />}
      footer={<SaveFooter t={t} saver={saver} onSave={save} disabled={!changed} />}>
      {!form ? <div style={{ color: t.inkSoft, fontSize: 16, paddingTop: 6 }}>Caricamento…</div> : (
        <div style={{ display: "grid", gap: 20, paddingTop: 6 }}>
          <div style={{ fontSize: 16, lineHeight: 1.45 }}>
            Dà informazioni e raccoglie prenotazioni, disdette e messaggi. Non decide niente da solo: li trovi in <strong>Prenotazioni › Richieste dei clienti</strong>. Al cliente dice subito che è un assistente automatico.
          </div>
          <SwitchRow t={t} label="Assistente acceso" checked={form.enabled} onChange={set("enabled")} description={describeAnswering(form)} />
          <TillButton t={t} icon={MessageCircle} onClick={() => setTrying(true)}>Provalo adesso</TillButton>

          <SectionTitle t={t}>Dove risponde</SectionTitle>
          {SWITCHABLE_CHANNELS.map((c) => <SwitchRow key={c.key} t={t} label={c.label} description={c.description} checked={form.channels[c.key]} onChange={setIn("channels", c.key)} />)}

          <SectionTitle t={t}>Quando risponde</SectionTitle>
          <Segmented t={t} label="Quando risponde" options={ANSWER_WHEN} value={form.answer.when} onChange={setIn("answer", "when")} />
          {form.answer.when === "off" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <Field t={t} label="Dalle"><input type="time" aria-label="Risponde dalle" value={form.answer.from} onChange={(e) => setIn("answer", "from")(e.target.value)} style={input} /></Field>
              <Field t={t} label="Alle"><input type="time" aria-label="Risponde alle" value={form.answer.to} onChange={(e) => setIn("answer", "to")(e.target.value)} style={input} /></Field>
              <div style={{ gridColumn: "1 / -1", fontSize: 14, color: t.inkSoft, lineHeight: 1.4 }}>E tutto il giorno quando siete chiusi. Nelle altre ore il messaggio finisce comunque tra le richieste.</div>
            </div>
          )}

          <SectionTitle t={t}>Giorno di chiusura</SectionTitle>
          <ToggleGroup t={t} label="Giorno di chiusura" options={WEEKDAYS} values={form.rules.closedWeekdays} onChange={setIn("rules", "closedWeekdays")} />
          <Closures t={t} closures={form.rules.closures} onChange={setIn("rules", "closures")} />

          <SectionTitle t={t}>Regole per le prenotazioni</SectionTitle>
          {numbers("rules", RULE_FIELDS)}
          <div style={{ fontSize: 14, color: t.inkSoft, lineHeight: 1.4 }}>Gli orari sono quelli di «Ordini e prenotazioni».</div>

          <Field t={t} label="Cosa può dire ai clienti" hint={`Parcheggio, animali, seggioloni, pagamenti, allergie… Dice solo questo e il menù: ciò che non c'è non lo inventa. ${form.info.length}/${INFO_MAX}`}>
            <textarea aria-label="Cosa può dire ai clienti" value={form.info} maxLength={INFO_MAX} rows={7} onChange={(e) => set("info")(e.target.value)} style={{ ...input, padding: 12, lineHeight: 1.45, resize: "vertical" }} />
          </Field>

          <SectionTitle t={t}>Limiti di spesa</SectionTitle>
          <div style={{ fontSize: 14, color: t.inkSoft, lineHeight: 1.4 }}>Raggiunto un limite non si spende più niente: chi scrive riceve un messaggio fisso e la sua richiesta arriva a voi.</div>
          {numbers("limits", LIMIT_FIELDS)}

          <Connections t={t} />
          <CustomerAssistantAccount t={t} />
        </div>
      )}
    </SidePanel>
  );
}
