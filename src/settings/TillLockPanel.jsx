import React, { useState, useEffect } from "react";
import { Check } from "lucide-react";
import { subscribeTillLock, saveTillLock, isValidPin, LOCK_TIMEOUTS, PIN_MIN_LENGTH, PIN_MAX_LENGTH } from "../tillLockData";
import { PinDots, pressPinKey } from "../TillLock";
import { STATUS, TillButton, SidePanel, SectionTitle, SwitchRow, Segmented, Keypad, Notice } from "../TillUi";
import { PanelHeader } from "./SettingsUi";

// The till's PIN lock (tillLockData.js, TillLock.jsx), set from the till or a
// phone. The PIN is typed on the keypad (the till has no keyboard) and
// shown only as dots; leaving it empty keeps the current one.
export default function TillLockPanel({ t, onBack, sheet }) {
  const [config, setConfig] = useState(null);
  const [values, setValues] = useState(null);
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  useEffect(() => subscribeTillLock((c) => {
    setConfig(c);
    setValues((v) => v || { enabled: c.enabled, timeoutMinutes: c.timeoutMinutes, lockOnStart: c.lockOnStart });
  }, (err) => {
    console.error("[menu] Lettura blocco cassa fallita:", err);
    setNotice({ tone: "error", text: "Impossibile leggere le impostazioni del blocco." });
  }), []);

  const set = (key) => (value) => { setNotice(null); setValues((v) => ({ ...v, [key]: value })); };
  const hasPin = Boolean(config?.pinHash);
  const pinTyped = pin.length > 0;
  const pinOk = !pinTyped || isValidPin(pin);
  const needsPin = values?.enabled && !hasPin && !pinTyped;
  const changed = values && config && (pinTyped || values.enabled !== config.enabled || values.timeoutMinutes !== config.timeoutMinutes || values.lockOnStart !== config.lockOnStart);

  const save = async () => {
    if (needsPin) { setNotice({ tone: "error", text: "Scegli un PIN per attivare il blocco." }); return; }
    if (!pinOk) { setNotice({ tone: "error", text: `Il PIN deve avere da ${PIN_MIN_LENGTH} a ${PIN_MAX_LENGTH} cifre.` }); return; }
    setBusy(true);
    setNotice(null);
    try {
      await saveTillLock({ ...values, pin: pinTyped ? pin : undefined });
      setPin("");
      setNotice({ tone: "ok", text: values.enabled ? "Blocco della cassa salvato." : "Blocco della cassa disattivato." });
    } catch (err) {
      console.error("[menu] Salvataggio blocco cassa fallito:", err);
      setNotice({ tone: "error", text: err?.code === "permission-denied" ? "Solo un amministratore può cambiare il blocco della cassa." : "Salvataggio non riuscito. Verifica la connessione e riprova." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <SidePanel t={t} sheet={sheet} label="Blocco cassa"
      header={<PanelHeader t={t} title="Blocco cassa" subtitle="PIN per sbloccare la cassa" onBack={onBack} />}
      footer={(
        <>
          <Notice notice={notice} />
          <TillButton t={t} variant="primary" size={60} icon={Check} disabled={busy || !changed} onClick={save}>
            {busy ? "Salvataggio…" : "Salva"}
          </TillButton>
        </>
      )}>
      {!values ? (
        <div style={{ color: t.inkSoft, fontSize: 16, paddingTop: 6 }}>Caricamento…</div>
      ) : (
        <div style={{ display: "grid", gap: 16, paddingTop: 6 }}>
          <SwitchRow t={t} label="Blocca la cassa con un PIN" checked={values.enabled} onChange={set("enabled")}
            description="La cassa mostra una schermata di blocco che si apre solo col PIN. Le stampe continuano anche da bloccata. Sul telefono non cambia nulla." />
          <SectionTitle t={t}>PIN</SectionTitle>
          <div style={{ fontSize: 14, color: t.inkSoft, lineHeight: 1.45 }}>
            {hasPin ? "Un PIN è già impostato: scrivine uno nuovo solo per cambiarlo." : "Nessun PIN impostato."}
            {` Solo numeri, da ${PIN_MIN_LENGTH} a ${PIN_MAX_LENGTH} cifre.`}
          </div>
          <PinDots t={t} length={pin.length} label={hasPin ? "Nuovo PIN" : "PIN"} />
          {!pinOk && <div role="alert" style={{ color: STATUS.danger, fontSize: 15, fontWeight: 600, textAlign: "center" }}>Almeno {PIN_MIN_LENGTH} cifre.</div>}
          <Keypad t={t} onKey={(k) => { setNotice(null); setPin((p) => pressPinKey(p, k)); }} keyHeight={56} />
          <SectionTitle t={t}>Blocco automatico</SectionTitle>
          <div style={{ display: "grid", gap: 6 }}>
            <span style={{ fontSize: 15, fontWeight: 600, color: t.inkSoft }}>Si blocca dopo, senza tocchi</span>
            <Segmented t={t} label="Si blocca dopo" value={values.timeoutMinutes} onChange={set("timeoutMinutes")} options={LOCK_TIMEOUTS} />
          </div>
          <SwitchRow t={t} label="Bloccata all'avvio" checked={values.lockOnStart} onChange={set("lockOnStart")}
            description="All'apertura del programma della cassa chiede subito il PIN." />
        </div>
      )}
    </SidePanel>
  );
}
