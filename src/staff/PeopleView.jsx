// Persone: chi lavora qui, con ruolo, permessi, paga e password.
import React, { useState } from "react";
import { Check, ChevronRight, KeyRound, SlidersHorizontal, UserPlus } from "lucide-react";
import { FONT, STATUS, ChoiceChips, Field, Notice, SectionTitle, SidePanel, StatusPill, SwitchRow, TillButton, tillInputStyle } from "../TillUi";
import { PanelHeader } from "../settings/SettingsUi";
import StaffPanel from "../settings/StaffPanel";
import { confirmAction } from "../confirmDialog";
import { useCan, useMember } from "../usePermissions";
import { usePay } from "../useStaffHours";
import { savePay, shiftErrorText } from "../shiftsData";
import { MIN_PASSWORD_LENGTH, canManageStaff, savePermissions, staffLoginLabel, staffRoleLabel } from "../staffData";
import { askNewPassword, canSetPasswords, setPasswordFor } from "../passwordData";
import { AREAS, PERMISSIONS, PROFILES, can as allows, canGrant, changedFromRole, profileFields, profileOf, withPermission } from "../core/permissions.js";
import { formatCentsAsPrice, parsePriceToCents } from "../shared";
import { Avatar } from "./StaffCharts";

function Permissions({ t, me, member, locked, run }) {
  const save = (fields) => run(() => savePermissions(member.uid, fields));
  return (
    <section aria-label="Permessi" style={{ display: "grid", gap: 12 }}>
      <SectionTitle t={t}>Cosa può fare</SectionTitle>
      {locked
        ? <div style={{ fontSize: 15, color: t.inkSoft }}>{member.role === "owner" ? "Il proprietario può fare tutto." : "Puoi guardare, non cambiare."}</div>
        : <ChoiceChips t={t} label="Permessi pronti" value={profileOf(member)} onChange={(key) => save(profileFields(member, PROFILES.find((p) => p.key === key)))} options={PROFILES.map((p) => ({ value: p.key, label: p.label }))} />}
      {AREAS.map((area) => (
        <div key={area.key} role="group" aria-label={area.label} style={{ display: "grid", gap: 8 }}>
          <div style={{ fontSize: 15, fontWeight: 700, marginTop: 6 }}>{area.label}</div>
          {PERMISSIONS.filter((p) => p.area === area.key).map((p) => (
            <SwitchRow key={p.key} t={t} label={p.label} checked={allows(member, p.key)} disabled={locked || !canGrant(me, member, p.key)} onChange={(on) => save(withPermission(member, p.key, on))}
              description={`${p.description}${p.only && member.role === "waiter" ? ". Solo per un amministratore" : changedFromRole(member, p.key) ? ". Diverso dal suo ruolo" : ""}`} />
          ))}
        </div>
      ))}
    </section>
  );
}

function Password({ t, member, run }) {
  const [password, setPassword] = useState("");
  const waiting = member.mustChangePassword === true;
  const force = async () => {
    if (waiting) return run(() => askNewPassword(member.uid, false), "Tolto l'obbligo.");
    if (await confirmAction({ title: `Far cambiare la password a ${member.name}?`, message: "Finché non ne sceglie una nuova non potrà usare l'app.", confirmLabel: "Fai cambiare" })) return run(() => askNewPassword(member.uid), "Fatto: la dovrà cambiare subito.");
    return null;
  };
  const give = async () => { if (await run(() => setPasswordFor(member.uid, password), "Fatto: dille la password, poi dovrà sceglierne una sua.")) setPassword(""); };
  return (
    <section aria-label="Password" style={{ display: "grid", gap: 10 }}>
      <SectionTitle t={t}>Password</SectionTitle>
      {waiting && <StatusPill color={STATUS.waiting}>Deve ancora sceglierne una nuova</StatusPill>}
      <TillButton t={t} icon={KeyRound} onClick={force}>{waiting ? "Non serve più cambiarla" : "Falla cambiare al prossimo accesso"}</TillButton>
      {canSetPasswords && (
        <div style={{ display: "grid", gap: 10, padding: 14, borderRadius: 14, border: `1.5px solid ${t.line}` }}>
          <Field t={t} label="Password provvisoria" hint={`Se l'ha dimenticata. Almeno ${MIN_PASSWORD_LENGTH} caratteri. Funziona solo in prova: sul sito vero serve un servizio in più.`}>
            <input style={tillInputStyle(t)} value={password} onChange={(e) => setPassword(e.target.value)} autoCapitalize="off" autoCorrect="off" autoComplete="off" spellCheck={false} />
          </Field>
          <TillButton t={t} disabled={password.length < MIN_PASSWORD_LENGTH} onClick={give}>Dai questa password</TillButton>
        </div>
      )}
    </section>
  );
}

function Pay({ t, uid, hourlyCents, run }) {
  const [text, setText] = useState(hourlyCents ? formatCentsAsPrice(hourlyCents) : "");
  const cents = parsePriceToCents(text);
  return (
    <section aria-label="Paga" style={{ display: "grid", gap: 10 }}>
      <SectionTitle t={t}>Costo</SectionTitle>
      <div style={{ display: "flex", gap: 10, alignItems: "flex-end" }}>
        <div style={{ flex: 1, minWidth: 0 }}><Field t={t} label="Quanto costa all'ora (€)"><input inputMode="decimal" style={tillInputStyle(t)} value={text} onChange={(e) => setText(e.target.value.replace(/[^\d,.]/g, ""))} placeholder="es. 12,50" /></Field></div>
        <TillButton t={t} icon={Check} disabled={cents === (hourlyCents || 0)} onClick={() => run(() => savePay(uid, cents), "Paga salvata.")}>Salva</TillButton>
      </div>
    </section>
  );
}

function MemberPage({ t, uid, people, onBack, sheet }) {
  const me = useMember();
  const can = useCan();
  const pay = usePay(can("staff.pay"));
  const [notice, setNotice] = useState(null);
  const member = people.find((p) => p.uid === uid);
  if (!member) return null;
  const run = async (write, okText = null) => {
    setNotice(null);
    try { await write(); if (okText) setNotice({ tone: "ok", text: okText }); return true; } catch (err) { setNotice({ tone: "error", text: shiftErrorText(err) }); return false; }
  };
  const manage = canManageStaff(me.role, member.role);
  return (
    <SidePanel t={t} sheet={sheet} label={member.name}
      header={<PanelHeader t={t} title={member.name} subtitle={`${staffRoleLabel(member.role)} · ${staffLoginLabel(member)}`} onBack={onBack} backLabel="Persone" />}
      footer={notice && <Notice notice={notice} />}>
      <div style={{ display: "grid", gap: 24, paddingTop: 6 }}>
        <Permissions t={t} me={me} member={member} locked={!manage} run={run} />
        {can("staff.pay") && <Pay key={pay[uid] || 0} t={t} uid={uid} hourlyCents={pay[uid]} run={run} />}
        {manage && <Password t={t} member={member} run={run} />}
      </div>
    </SidePanel>
  );
}

export default function PeopleView({ t, people, openPanel, closePanel }) {
  const accounts = () => openPanel(({ sheet }) => <StaffPanel t={t} sheet={sheet} backLabel="Persone" onBack={closePanel} />);
  const open = (uid) => openPanel((live) => <MemberPage key={uid} t={t} uid={uid} people={live.people} sheet={live.sheet} onBack={closePanel} />);
  return (
    <>
      <div role="list" aria-label="Persone" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 300px), 1fr))", gap: 10 }}>
        {people.map((p) => {
          const changed = PERMISSIONS.filter((x) => changedFromRole(p, x.key)).length;
          return (
            <div role="listitem" key={p.uid}>
              <button type="button" className="mdp-btn" onClick={() => open(p.uid)} style={{ display: "flex", alignItems: "center", gap: 12, width: "100%", minHeight: 80, padding: "10px 14px", borderRadius: 16, border: `1.5px solid ${t.line}`, background: t.card, color: t.ink, fontFamily: FONT, textAlign: "left", cursor: "pointer" }}>
                <Avatar t={t} name={p.name} size={48} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: "block", fontSize: 18, fontWeight: 700 }}>{p.name}</span>
                  <span style={{ display: "block", fontSize: 14, color: t.inkSoft }}>{staffRoleLabel(p.role)}</span>
                  {changed > 0 && <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 14, fontWeight: 600, color: STATUS.info }}><SlidersHorizontal size={14} aria-hidden="true" />{changed === 1 ? "1 permesso su misura" : `${changed} permessi su misura`}</span>}
                  {p.mustChangePassword && <span style={{ display: "block", fontSize: 14, fontWeight: 600, color: STATUS.waiting }}>Password da cambiare</span>}
                </span>
                <ChevronRight size={20} color={t.inkSoft} aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
      <TillButton t={t} variant="primary" size={60} icon={UserPlus} onClick={accounts}>Aggiungi o togli una persona</TillButton>
    </>
  );
}
