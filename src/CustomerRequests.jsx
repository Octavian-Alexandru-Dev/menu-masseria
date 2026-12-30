// Prenotazioni › Richieste dei clienti: chi ha scritto o chiamato mentre
// nessuno poteva rispondere, raccolto dall'assistente. La stessa schermata alla
// cassa (elenco + pannello a destra) e sul telefono (il pannello a tutta
// pagina). Accettare crea la prenotazione, poi si avvisa il cliente. Regole e
// testi in core/customerRequests.js, posti in core/availability.js, dati in
// customerRequestsData.js.
import React, { useEffect, useState } from "react";
import { Ban, CalendarCheck, Check, MessageCircle, MessageSquareText, Phone, Trash2, X } from "lucide-react";
import { BackButton } from "./shared";
import { FONT, SIDE_PANEL_WIDTH, STATUS, Notice, SectionTitle, SidePanel, StatusPill, TillButton, useCompactLayout } from "./TillUi";
import { confirmAction } from "./confirmDialog";
import { checkAvailability, dayLoad, isBookable, partySize } from "./core/availability";
import { channelLabel } from "./core/customerAssistant";
import { REQUEST_STATUS, callLink, isNewRequest, requestKindLabel, requestLine, requestReply, requestToReservation, reservationsToCancel, sortRequests, whatsappLink } from "./core/customerRequests";
import { reservationSlots } from "./core/orderingOptions";
import { coversLabel, dateKey } from "./core/reservations";
import { serviceLabel, serviceOfTime } from "./core/service";
import { subscribeCustomerAssistant } from "./customerAssistantData";
import { sendAssistantReply } from "./customerAssistantApi";
import { RequestError, acceptBooking, acceptCancellation, closeRequest, deleteRequest, markNotified, subscribeCustomerRequests } from "./customerRequestsData";
import { runDailyCleanup } from "./dataRetention";
import { proposeTable } from "./autoTables";
import { subscribeReservationsForDate } from "./reservationsData";
import { isAdminRole } from "./staffData";

const KIND_ICON = { booking: CalendarCheck, cancel: Ban, message: MessageSquareText };
const STATUS_COLOR = { new: STATUS.waiting, accepted: STATUS.ok, refused: STATUS.idle, done: STATUS.idle };
const RECEIVED = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const receivedText = (r) => (r.createdAt?.toDate ? RECEIVED.format(r.createdAt.toDate()) : "adesso");

function RequestRow({ t, r, selected, onSelect }) {
  const Icon = KIND_ICON[r.kind] || MessageSquareText;
  return (
    <button type="button" onClick={onSelect} aria-pressed={selected} className="mdp-btn"
      aria-label={`${r.name}, ${requestKindLabel(r.kind).toLowerCase()}, ${REQUEST_STATUS[r.status]}`}
      style={{
        display: "flex", alignItems: "flex-start", gap: 14, minHeight: 76, padding: "12px 14px", borderRadius: 14, textAlign: "left", width: "100%",
        border: `1.5px solid ${selected ? t.primary : t.line}`, background: selected ? `${t.primary}12` : t.card, color: t.ink, cursor: "pointer", fontFamily: FONT,
      }}>
      <Icon size={24} color={t.primary} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
      <span style={{ flex: 1, minWidth: 0, display: "grid", gap: 3 }}>
        <span style={{ fontSize: 18, fontWeight: 700, overflowWrap: "anywhere" }}>{r.name}</span>
        <span style={{ fontSize: 15 }}>{requestKindLabel(r.kind)}</span>
        <span style={{ fontSize: 15, color: t.inkSoft, lineHeight: 1.35, overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>{requestLine(r)}</span>
        <span style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 4, alignItems: "center" }}>
          <StatusPill color={STATUS_COLOR[r.status]}>{REQUEST_STATUS[r.status]}</StatusPill>
          {r.test && <StatusPill color={STATUS.info}>Prova</StatusPill>}
          <span style={{ fontSize: 13, color: t.inkSoft }}>{channelLabel(r.channel)} · {receivedText(r)}</span>
        </span>
      </span>
    </button>
  );
}

// Quanta gente c'è già quella sera, e se secondo le regole c'è posto.
function RoomThatDay({ t, r, menu, config, reservations }) {
  const now = new Date();
  const party = partySize(r.covers);
  const load = dayLoad(reservations, r.date, r.time);
  const answer = checkAvailability({
    rules: { ...config.rules, minNoticeMinutes: 0 }, slots: reservationSlots(menu), reservations, date: r.date, time: r.time, party,
    now: { day: dateKey(now), minutes: now.getHours() * 60 + now.getMinutes() },
  });
  const ok = isBookable(answer.status);
  return (
    <div role="group" aria-label="Posti quel giorno" style={{ padding: 14, borderRadius: 14, border: `1.5px solid ${ok ? t.line : STATUS.danger}`, background: t.bg, display: "grid", gap: 6, fontSize: 16, lineHeight: 1.4 }}>
      <div style={{ fontWeight: 700 }}>
        {serviceLabel(serviceOfTime(r.time))}: {load.reservations} {load.reservations === 1 ? "prenotazione" : "prenotazioni"}, {load.serviceCovers} coperti
      </div>
      <div style={{ color: t.inkSoft }}>{load.slotCovers ? `Alle ${r.time} si siedono già in ${load.slotCovers}` : `Alle ${r.time} non si siede nessun altro`}{config.rules.maxCoversPerSlot ? ` (massimo ${config.rules.maxCoversPerSlot})` : ""}.</div>
      {(!ok || answer.status === "staff") && <div style={{ color: ok ? STATUS.waiting : STATUS.danger, fontWeight: 700 }}>{ok ? "Gruppo grande: decidi tu." : answer.reason}</div>}
    </div>
  );
}

// Dopo la decisione: il cliente aspetta di saperlo.
function TellCustomer({ t, r, menu, busy, onSendByAssistant, onTold }) {
  const message = requestReply(r, menu?.restaurantName);
  const wa = message && whatsappLink(r.phone, message);
  const call = callLink(r.phone);
  const link = { textDecoration: "none" };
  if (!message && !call) return null;
  return (
    <div role="group" aria-label="Avvisa il cliente" style={{ display: "grid", gap: 10 }}>
      <SectionTitle t={t}>{r.notified ? "Cliente avvisato" : message ? "Avvisa il cliente" : "Rispondi"}</SectionTitle>
      {message && <div style={{ padding: 12, borderRadius: 12, background: t.bg, border: `1px solid ${t.line}`, fontSize: 16, lineHeight: 1.45 }}>{message}</div>}
      {message && r.channel === "whatsapp" && !r.test && !r.notified && (
        <TillButton t={t} variant="primary" icon={MessageCircle} disabled={busy} onClick={onSendByAssistant}>Rispondi su WhatsApp</TillButton>
      )}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
        {wa && <a href={wa} target="_blank" rel="noreferrer" onClick={() => onTold("whatsapp")} style={{ ...link, flex: "1 1 160px", display: "grid" }}><TillButton t={t} icon={MessageCircle} tabIndex={-1} style={{ pointerEvents: "none" }}>Scrivi dal mio WhatsApp</TillButton></a>}
        {call && <a href={call} onClick={() => onTold("phone")} style={{ ...link, flex: "1 1 120px", display: "grid" }}><TillButton t={t} icon={Phone} tabIndex={-1} style={{ pointerEvents: "none" }}>Chiama</TillButton></a>}
      </div>
    </div>
  );
}

function RequestDetail({ t, r, menu, config, by, canDelete, sheet, onClose, onOpenReservation }) {
  const [reservations, setReservations] = useState([]);
  const [chosen, setChosen] = useState(null); // disdetta: quale prenotazione
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const isNew = isNewRequest(r);
  useEffect(() => (r.date ? subscribeReservationsForDate(r.date, setReservations, (err) => console.error("[richieste] Lettura prenotazioni fallita:", err)) : undefined), [r.date]);

  const run = async (action, okText, failText = "Non riuscito. Verifica la connessione e riprova.") => {
    setBusy(true);
    setNotice(null);
    try {
      await action();
      if (okText) setNotice({ tone: "ok", text: okText });
    } catch (err) {
      if (!(err instanceof RequestError)) console.error("[richieste] Operazione fallita:", err);
      setNotice({ tone: "error", text: err instanceof RequestError || err?.forPeople ? err.message : failText });
    } finally {
      setBusy(false);
    }
  };
  const candidates = r.kind === "cancel" ? reservationsToCancel(r, reservations) : [];
  const toCancel = chosen || (candidates.filter((c) => c.likely).length === 1 ? candidates.find((c) => c.likely).reservation.id : null);

  const refuse = async () => {
    if (await confirmAction({ title: `Rifiutare la richiesta di ${r.name}?`, message: "Non nasce nessuna prenotazione. Poi puoi avvisare il cliente.", confirmLabel: "Rifiuta", cancelLabel: "Indietro", danger: true })) {
      run(() => closeRequest(r.id, "refused", by));
    }
  };
  const remove = async () => {
    if (await confirmAction({ title: `Eliminare la richiesta di ${r.name}?`, message: "Sparisce per tutti e non si può recuperare. L'eventuale prenotazione resta.", confirmLabel: "Elimina", cancelLabel: "Indietro", danger: true })) {
      run(async () => { await deleteRequest(r.id); onClose(); });
    }
  };
  const row = (label, value) => value ? (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "10px 0", borderBottom: `1px solid ${t.line}`, fontSize: 17 }}>
      <span style={{ color: t.inkSoft, flexShrink: 0 }}>{label}</span><span style={{ fontWeight: 600, textAlign: "right", overflowWrap: "anywhere" }}>{value}</span>
    </div>
  ) : null;
  const booked = r.status === "accepted" && r.kind === "booking" && reservations.find((x) => x.id === r.reservationId);

  let actions = null;
  if (isNew && r.kind === "booking") {
    actions = (
      <>
        <TillButton t={t} variant="primary" size={60} icon={Check} disabled={busy} onClick={() => run(async () => acceptBooking(r.id, by, r.test ? null : await proposeTable(menu, requestToReservation(r))), r.test ? "Accettata. Era una prova: nessuna prenotazione creata." : "Accettata: la prenotazione è nel calendario.")}>Accetta la prenotazione</TillButton>
        <TillButton t={t} variant="danger" icon={X} disabled={busy} onClick={refuse}>Rifiuta</TillButton>
      </>
    );
  } else if (isNew && r.kind === "cancel") {
    actions = (
      <>
        <TillButton t={t} variant="primary" size={60} icon={Check} disabled={busy || !toCancel} onClick={() => run(() => acceptCancellation(r.id, toCancel, by), "Prenotazione annullata.")}>Annulla la prenotazione</TillButton>
        <TillButton t={t} icon={Check} disabled={busy} onClick={() => run(() => closeRequest(r.id, "done", by))}>Segna come vista</TillButton>
      </>
    );
  } else if (isNew) {
    actions = <TillButton t={t} variant="primary" size={60} icon={Check} disabled={busy} onClick={() => run(() => closeRequest(r.id, "done", by))}>Segna come vista</TillButton>;
  } else if (booked) {
    actions = <TillButton t={t} variant="primary" size={60} icon={CalendarCheck} onClick={() => onOpenReservation(booked)}>Vedi la prenotazione</TillButton>;
  }

  return (
    <SidePanel t={t} sheet={sheet} label="Richiesta del cliente"
      header={(
        <>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            {sheet && <BackButton t={t} onClick={onClose} label="Richieste" />}
            <StatusPill color={STATUS_COLOR[r.status]}>{REQUEST_STATUS[r.status]}</StatusPill>
          </div>
          <div style={{ fontSize: 24, fontWeight: 700, marginTop: 8, overflowWrap: "anywhere" }}>{r.name}</div>
          <div style={{ fontSize: 16, color: t.inkSoft }}>{requestKindLabel(r.kind)}</div>
        </>
      )}
      footer={(notice || actions) && <><Notice notice={notice} />{actions}</>}>
      <div style={{ display: "grid", gap: 16 }}>
        {r.test && <Notice notice={{ tone: "info", text: "È una richiesta di prova: accettandola non cambia niente nel calendario." }} />}
        <div>
          {r.kind !== "message" && row("Quando", requestLine({ ...r, kind: "cancel" }))}
          {r.kind === "booking" && row("Persone", coversLabel(r.covers))}
          {row("Telefono", r.phone)}
          {row(r.kind === "message" ? "Messaggio" : "Note", r.notes)}
          {row("Arrivata", `${channelLabel(r.channel)}, ${receivedText(r)}`)}
          {row("Vista da", r.handledBy?.name)}
        </div>
        {isNew && r.kind === "booking" && <RoomThatDay t={t} r={r} menu={menu} config={config} reservations={reservations} />}
        {isNew && r.kind === "cancel" && (
          <div role="group" aria-label="Quale prenotazione" style={{ display: "grid", gap: 8 }}>
            <SectionTitle t={t}>Quale prenotazione?</SectionTitle>
            {candidates.length === 0 && <div style={{ fontSize: 16, color: t.inkSoft }}>Nessuna prenotazione quel giorno: chiama il cliente per capire.</div>}
            {candidates.map(({ reservation: x, likely }) => (
              <TillButton key={x.id} t={t} aria-pressed={toCancel === x.id} onClick={() => setChosen(x.id)}
                style={{ justifyContent: "flex-start", textAlign: "left", ...(toCancel === x.id ? { border: `2.5px solid ${t.primary}`, background: `${t.primary}12` } : null) }}>
                {x.time || "—"} · {x.name} · {partySize(x.covers)} pers.{likely ? " · sembra questa" : ""}
              </TillButton>
            ))}
          </div>
        )}
        {(!isNew || r.kind === "message") && (
          <TellCustomer t={t} r={r} menu={menu} busy={busy}
            onSendByAssistant={() => run(async () => { await sendAssistantReply(r.id); await markNotified(r.id, "assistant", by); }, "Messaggio mandato.", "Messaggio non mandato: scrivi dal tuo WhatsApp o chiama.")}
            onTold={(how) => { if (!isNew) markNotified(r.id, how, by).catch((err) => console.error("[richieste] Avviso non segnato:", err)); }} />
        )}
        {canDelete && <TillButton t={t} variant="ghost" icon={Trash2} disabled={busy} onClick={remove}>Elimina la richiesta</TillButton>}
        <div style={{ fontSize: 14, color: t.inkSoft, lineHeight: 1.4 }}>Le richieste si cancellano da sole dopo 30 giorni.</div>
      </div>
    </SidePanel>
  );
}

export default function CustomerRequests({ t, menu, session, onBack, onOpenReservation }) {
  const compact = useCompactLayout();
  const [requests, setRequests] = useState(null);
  const [config, setConfig] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [showHandled, setShowHandled] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => { runDailyCleanup(); }, []);
  useEffect(() => subscribeCustomerRequests(setRequests, (err) => {
    console.error("[richieste] Lettura fallita:", err);
    setError({ tone: "error", text: "Impossibile leggere le richieste. Verifica la connessione." });
  }), []);
  useEffect(() => subscribeCustomerAssistant(setConfig, (err) => console.error("[richieste] Lettura impostazioni fallita:", err)), []);

  const { waiting, handled } = sortRequests(requests || []);
  const selected = (requests || []).find((r) => r.id === selectedId);
  const by = { uid: session.user.uid, name: session.name };
  const rowOf = (r) => <RequestRow key={r.id} t={t} r={r} selected={r.id === selectedId} onSelect={() => setSelectedId(r.id)} />;

  const list = (
    <section aria-label="Richieste dei clienti" style={compact ? { padding: "16px 16px 96px" } : { minHeight: 0, overflowY: "auto", padding: "18px 20px 96px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
        <BackButton t={t} onClick={onBack} label="Calendario" />
        <div style={{ fontSize: compact ? 20 : 24, fontWeight: 700 }}>Richieste dei clienti</div>
      </div>
      <Notice notice={error} />
      {!requests && !error && <div style={{ color: t.inkSoft, fontSize: 17 }}>Caricamento…</div>}
      {requests && waiting.length === 0 && (
        <div style={{ color: t.inkSoft, fontSize: 17, lineHeight: 1.45, padding: "20px 14px", border: `1.5px dashed ${t.line}`, borderRadius: 14 }}>
          Nessuno aspetta una risposta.
          {config && !config.enabled && <div style={{ fontSize: 15, marginTop: 6 }}>Qui arrivano le richieste raccolte dall'assistente dei clienti, che adesso è spento: lo accende un amministratore da Menù › Impostazioni › Assistente clienti.</div>}
        </div>
      )}
      <div style={{ display: "grid", gap: 10 }}>{waiting.map(rowOf)}</div>
      {handled.length > 0 && (
        <div style={{ marginTop: 18 }}>
          <TillButton t={t} variant="ghost" aria-expanded={showHandled} onClick={() => setShowHandled((v) => !v)} style={{ paddingLeft: 0 }}>{showHandled ? "Nascondi" : "Mostra"} già viste ({handled.length})</TillButton>
          {showHandled && <div style={{ display: "grid", gap: 10, marginTop: 8 }}>{handled.map(rowOf)}</div>}
        </div>
      )}
    </section>
  );
  const detail = selected && config && (
    <RequestDetail key={selected.id} t={t} r={selected} menu={menu} config={config} by={by} canDelete={isAdminRole(session.role)} sheet={compact}
      onClose={() => setSelectedId(null)} onOpenReservation={onOpenReservation} />
  );

  if (compact) return <div style={{ fontFamily: FONT, color: t.ink }}>{list}{detail}</div>;
  return (
    <div style={{ flex: 1, minHeight: 0, display: "grid", gridTemplateColumns: `minmax(0, 1fr) ${SIDE_PANEL_WIDTH}`, fontFamily: FONT, color: t.ink }}>
      {list}
      {detail || <SidePanel t={t} label="Richiesta del cliente"><div style={{ color: t.inkSoft, fontSize: 17, padding: "28px 0", lineHeight: 1.5 }}>Tocca una richiesta per vederla e rispondere.</div></SidePanel>}
    </div>
  );
}
