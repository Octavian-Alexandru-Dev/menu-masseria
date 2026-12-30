// The staff area on a phone (or any browser outside the till): one app with
// its sections in a bottom navigation bar — Tavoli · Prenotazioni · Storico
// · Personale and, for admins, Menù · Statistiche. The same sections as the till's
// TillSala.jsx: Prenotazioni, Storico, Menù and Statistiche are the very
// same screens (TillReservations/TillHistory/TillMenu/TillStats), laid out
// in one column on a phone; Tavoli has its own phone layout (Waiter.jsx).
// The tabs sit at the bottom, within reach of the thumb, as in native phone
// apps (Material navigation bar: 3–5 destinations, icon + visible label).
//
//  - top bar: the section's name, who is signed in and the shift, "HACCP"
//    (link to the HACCP app, same accounts: haccpLink.js), the assistant,
//    "Guida" (the videos, TutorialGuide.jsx: also inside a table) and
//    "Profilo" ("Zoom" — size of the whole interface on this device,
//    displayZoom.js —, terms and privacy, "Esci");
//  - bottom bar: the sections, with the number of open tables as a badge
//    on Tavoli;
//  - task screens (a table's order, a new table, a dish being edited, the
//    full menu editor) take the whole screen, without the two bars, and
//    have their own "back" at the top left (`setImmersive`).
//
// The section is kept in the URL (?sezione=…, useUrlState) so the browser's
// Back button and a reload stay where they were.
import React, { useState, useEffect, Suspense } from "react";
import { lazyScreen } from "./lazyScreen";
import { LayoutGrid, CalendarDays, History, BookOpen, BarChart3, UsersRound, LogOut, ZoomIn, ClipboardCheck, Sparkles, CircleUser, CirclePlay, FileText, Activity, MessageCircle, KeyRound, Newspaper } from "lucide-react";
import { THEMES, GlobalStyle, currentShiftLabel, useUrlState, scrollBehavior, BackButton } from "./shared";
import { staffLogout, logoutHiddenAtTill } from "./staffSession";
import { subscribeOpenOrders } from "./orders";
import { ZOOM_LEVELS, zoomLabel, getSavedZoom, saveZoom, applyZoom, zoomSupported } from "./displayZoom";
import { FONT, TOUCH, TillButton, SidePanel, Segmented, SectionTitle, useCompactLayout, useSheetOpen } from "./TillUi";
import { DEVELOPER_ROLE, isAdminRole } from "./staffData";
import ArrivalCard from "./ArrivalCard";
import { useNewSignals } from "./useAppHealth";
import { useCan } from "./usePermissions";
import { subscribeWaitingRequests } from "./customerRequestsData";
import { openApp } from "./appAccess";
import { haccpLink } from "./haccpLink";
import { assistantLink } from "./assistantLink";
import { askAssistant, useAssistantWidget, openAssistant } from "./assistantWidget";
import { HubRow, PanelHeader } from "./settings/SettingsUi";
import { TutorialGuide } from "./TutorialGuide";
import { LegalPanel } from "./LegalScreens";
import { useTutorials } from "./useTutorials";
import { shouldWelcome } from "./core/tutorials";
import { DOCUMENTS } from "./legalData";
import { tellAndroid } from "./androidApp";
import { useAndroidRelease } from "./useAndroidRelease";
import { AndroidAppPage, AndroidAppRow } from "./AndroidAppPage";

const WaiterPanel = lazyScreen(() => import("./Waiter").then((m) => ({ default: m.WaiterPanel })));
const TillReservations = lazyScreen(() => import("./TillReservations"));
const TillHistory = lazyScreen(() => import("./TillHistory"));
const TillMenu = lazyScreen(() => import("./TillMenu"));
const TillStats = lazyScreen(() => import("./TillStats"));
const StaffSection = lazyScreen(() => import("./StaffSection"));
const FeedbackPage = lazyScreen(() => import("./FeedbackPage"));
const AppHealth = lazyScreen(() => import("./AppHealth"));
const AccountPage = lazyScreen(() => import("./account/AccountPage"));
const ReportsPage = lazyScreen(() => import("./account/ReportsPage"));

export const TOP_BAR_HEIGHT = 60;
export const BOTTOM_NAV_HEIGHT = 68;
const FAB_SPACE = 72;
// Sezione → schermata di cui parla un video (core/tutorials.js).
const GUIDE_SCREEN = { waiter: "floor", reservations: "reservations", admin: "menu" };

// Installable from the browser ("Aggiungi a schermata Home"): only the staff
// area links the manifest, so the public menu never offers to install it.
function useStaffAppMeta(t) {
  useEffect(() => {
    const added = [];
    const add = (tag, attrs) => {
      const el = document.createElement(tag);
      Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
      document.head.appendChild(el);
      added.push(el);
    };
    tellAndroid("bars", { color: t.card }); // le barre del telefono, dentro l'app Android
    if (!document.querySelector('link[rel="manifest"]')) add("link", { rel: "manifest", href: "/staff.webmanifest" });
    add("meta", { name: "theme-color", content: t.card });
    add("meta", { name: "apple-mobile-web-app-capable", content: "yes" });
    add("meta", { name: "mobile-web-app-capable", content: "yes" });
    add("meta", { name: "apple-mobile-web-app-title", content: "Sala" });
    return () => added.forEach((el) => el.remove());
  }, [t.card]);
}

// A top-bar action: icon above a short label, like the bottom bar's (it
// keeps its label even at the largest zoom, where the bar is narrowest: a
// 393px phone at 150% is 262px wide, so margins and width shrink there,
// never below the 48px touch target).
const topBarButtonStyle = (t) => ({
  minWidth: "clamp(48px, calc(100vw - 250px), 56px)", minHeight: TOUCH, padding: "2px clamp(0px, calc((100vw - 290px) / 4), 6px)", borderRadius: 12, border: "none", background: "none",
  color: t.inkSoft, fontSize: 12, fontWeight: 600, fontFamily: FONT, cursor: "pointer", flexShrink: 0,
  display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 2,
  textDecoration: "none",
});

// Verso un'altra app senza riscrivere la password (appAccess.js); con Ctrl o
// ⌘ resta un collegamento normale. `first`: chi può gestire il tocco prima.
const goTo = (app, href, first) => (e) => {
  if (e.metaKey || e.ctrlKey || e.shiftKey) return;
  first?.(e);
  if (e.defaultPrevented) return;
  e.preventDefault();
  openApp(app, href);
};

// href: un collegamento a un'altra app con lo stesso aspetto dei pulsanti
// della barra. Si apre nella stessa scheda, come cambiare sezione: dall'HACCP
// il pulsante "Sala" riporta qui.
function TopBarButton({ t, icon: Icon, label, onClick, href, badge = 0 }) {
  if (href) {
    return (
      <a href={href} onClick={onClick} className="mdp-btn" style={topBarButtonStyle(t)}>
        <Icon size={22} /> {label}
      </a>
    );
  }
  return (
    <button type="button" onClick={onClick} className="mdp-btn" style={{ ...topBarButtonStyle(t), position: "relative" }}>
      <Icon size={22} /> {label}
      {badge > 0 && <span aria-label={`${badge} novità`} style={{ position: "absolute", top: 0, right: 4, minWidth: 20, height: 20, padding: "0 5px", boxSizing: "border-box", borderRadius: 10, display: "grid", placeItems: "center", background: t.primary, color: t.bg, fontSize: 12, fontWeight: 700 }}>{badge}</span>}
    </button>
  );
}

function TopBar({ t, title, session, newSignals, onGuide, onMore }) {
  const [haccp, assistant] = [haccpLink(session.user?.email), assistantLink(session.user?.email)];
  return (
    <header style={{
      position: "sticky", top: 0, zIndex: 40, background: t.card, borderBottom: `1px solid ${t.line}`,
      padding: "env(safe-area-inset-top) 8px 0 16px", fontFamily: FONT, color: t.ink,
    }}>
      <div style={{ height: TOP_BAR_HEIGHT, display: "flex", alignItems: "center", gap: 4 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, lineHeight: 1.15, fontFamily: FONT, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{title}</h1>
          <div style={{ fontSize: 13, color: t.inkSoft, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {session.name} · turno di {currentShiftLabel()}
          </div>
        </div>
        {/* Autocontrollo HACCP: altra app, stessi account (haccpLink.js). */}
        <TopBarButton t={t} icon={ClipboardCheck} label="HACCP" href={haccp} onClick={goTo("haccp", haccp)} />
        {/* Assistente: chat che prepara comande e registrazioni (assistantLink.js). */}
        <TopBarButton t={t} icon={Sparkles} label="Assistente" href={assistant} onClick={goTo("assistente", assistant, openAssistant)} />
        {onGuide && <TopBarButton t={t} icon={CirclePlay} label="Guida" onClick={onGuide} />}
        <TopBarButton t={t} icon={CircleUser} label="Profilo" onClick={onMore} badge={newSignals} />
      </div>
    </header>
  );
}

// The size of the whole interface on this device (displayZoom.js), as a
// full-screen page. A level applies at once, as a preview — the page itself
// is redrawn at that size, so the effect is seen before deciding; "Salva"
// keeps it on this device, going back without saving restores the previous
// one. On a computer the browser has its own zoom: the page says so.
function ZoomPage({ t, backLabel, onClose, onSaved }) {
  const supported = zoomSupported();
  const [saved] = useState(getSavedZoom);
  const [value, setValue] = useState(saved);
  const choose = (zoom) => { setValue(zoom); applyZoom(zoom); };
  const cancel = () => { applyZoom(saved); onClose(); };
  const save = () => { saveZoom(value); onSaved(); };
  return (
    <SidePanel
      t={t}
      sheet
      label="Zoom"
      header={(
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <BackButton t={t} onClick={cancel} label={backLabel} />
          <div style={{ fontSize: 21, fontWeight: 700, minWidth: 0 }}>Zoom</div>
        </div>
      )}
      footer={supported && (
        <TillButton t={t} variant="primary" size={60} disabled={value === saved} onClick={save}>
          {value === saved ? `Zoom ${zoomLabel(saved)} salvato` : `Salva zoom ${zoomLabel(value)}`}
        </TillButton>
      )}
    >
      <div style={{ maxWidth: 560, margin: "0 auto", display: "grid", gap: 16, paddingTop: 4, fontSize: 16, lineHeight: 1.45 }}>
        {supported ? (
          <>
            <p style={{ margin: 0 }}>
              Ingrandisci o rimpicciolisci testi e pulsanti di tutta l'app, solo su questo dispositivo.
              L'anteprima è immediata: premi «Salva» per tenerla anche le prossime volte.
            </p>
            <SectionTitle t={t}>Livello di zoom</SectionTitle>
            <Segmented t={t} label="Livello di zoom" value={value} onChange={choose}
              options={ZOOM_LEVELS.map((zoom) => ({ value: zoom, label: zoom === 1 ? "100% · normale" : zoomLabel(zoom) }))} />
            <p style={{ margin: 0, fontSize: 14, color: t.inkSoft }}>
              Più grande è più facile da leggere; più piccolo mostra più cose insieme. Su un tablet, ingrandendo
              si passa alla disposizione del telefono (una colonna).
            </p>
          </>
        ) : (
          <p role="status" style={{ margin: 0 }}>
            Su un computer usa lo zoom del browser: <b>Ctrl</b> e <b>+</b> o <b>−</b> (<b>⌘</b> su Mac).
            Questa impostazione serve su telefoni e tablet, dove il browser non ha uno zoom.
          </p>
        )}
      </div>
    </SidePanel>
  );
}

// Quello che serve ogni tanto. "Esci" sta qui, lontano dai tocchi per sbaglio.
function MorePage({ t, backLabel, seesHealth, newSignals, androidOffer, onOpen, onClose }) {
  return (
    <SidePanel t={t} sheet label="Profilo" header={<PanelHeader t={t} title="Profilo" onBack={onClose} backLabel={backLabel} />}>
      <div style={{ display: "grid", gap: 10, paddingTop: 6 }}>
        {seesHealth && <HubRow t={t} icon={Activity} label="Come va l'app" description="Errori, richieste, cosa arriverà, ore di lavoro" badge={newSignals > 0 ? `${newSignals} novità` : null} onClick={() => onOpen("health")} />}
        {androidOffer && <AndroidAppRow t={t} offer={androidOffer} onClick={() => onOpen("android")} />}
        <HubRow t={t} icon={Newspaper} label="Riassunti" description="Com'è oggi e com'è andata la settimana, da leggere o mandare" onClick={() => onOpen("reports")} />
        <HubRow t={t} icon={KeyRound} label="Il mio account" description="La tua password, la tua email" onClick={() => onOpen("account")} />
        <HubRow t={t} icon={MessageCircle} label="Segnala" description="Qualcosa non va, una domanda, un'idea: anche a voce" onClick={() => onOpen("feedback")} />
        <HubRow t={t} icon={ZoomIn} label="Zoom" description="Testi e pulsanti più grandi o più piccoli" onClick={() => onOpen("zoom")} />
        {DOCUMENTS.length > 0 && <HubRow t={t} icon={FileText} label="Condizioni e privacy" description="Come si usa l'app e come sono trattati i tuoi dati" onClick={() => onOpen("legal")} />}
        {!logoutHiddenAtTill() && <TillButton t={t} size={60} icon={LogOut} onClick={staffLogout} style={{ marginTop: 14 }}>Esci</TillButton>}
      </div>
    </SidePanel>
  );
}

function BottomNav({ t, sections, current, onChoose }) {
  return (
    <nav aria-label="Sezioni" style={{
      position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 40, background: t.card, borderTop: `1px solid ${t.line}`,
      paddingBottom: "env(safe-area-inset-bottom)", fontFamily: FONT,
    }}>
      <div style={{ display: "grid", gridTemplateColumns: sections.length > 5 ? `repeat(${sections.length}, minmax(0, auto))` : `repeat(${sections.length}, 1fr)`, height: BOTTOM_NAV_HEIGHT, maxWidth: 640, margin: "0 auto" }}>
        {sections.map((s) => {
          const active = s.key === current;
          return (
            <button key={s.key} type="button" onClick={() => onChoose(s.key)} aria-current={active ? "page" : undefined} className="mdp-btn" style={{
              display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 3,
              minWidth: 0, border: "none", background: "none", cursor: "pointer", padding: "6px 0",
              color: active ? t.ink : t.inkSoft, fontFamily: FONT, WebkitTapHighlightColor: "transparent",
            }}>
              <span style={{
                position: "relative", width: "min(60px, 100%)", height: 32, borderRadius: 16, display: "flex", alignItems: "center", justifyContent: "center",
                background: active ? `${t.primary}1f` : "transparent", transition: "background .15s",
              }}>
                <s.icon size={22} strokeWidth={active ? 2.4 : 2} color={active ? t.primary : t.inkSoft} />
                {s.badge > 0 && (
                  <span aria-hidden="true" style={{
                    position: "absolute", top: -4, right: 6, minWidth: 20, height: 20, borderRadius: 10, padding: "0 5px",
                    background: t.primary, color: "#fff", fontSize: 12, fontWeight: 700,
                    display: "flex", alignItems: "center", justifyContent: "center", border: `2px solid ${t.card}`,
                  }}>{s.badge}</span>
                )}
              </span>
              <span style={{ fontSize: sections.length > 5 ? 11.5 : 12, fontWeight: active ? 700 : 500, letterSpacing: sections.length > 5 ? -0.3 : -0.1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "100%" }}>
                {s.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

// admin: menu editing props from StaffHome/MenuApp (onPatch, onRestore,
// onExit) — present only for admin accounts, it adds the Menù section.
export default function PhoneApp({ menu, session, admin = null, initialSection = "waiter" }) {
  const t = THEMES[menu?.theme] || THEMES.minimal;
  const isAdmin = isAdminRole(session.role);
  const newSignals = useNewSignals(session.role === DEVELOPER_ROLE);
  const can = useCan();
  const androidOffer = useAndroidRelease();
  const [section, setSection] = useUrlState("sezione", initialSection);
  const [immersive, setImmersive] = useState(false);
  // From Prenotazioni to Tavoli: { type: "avvia", reservation } or { type: "open", orderId }.
  const [tableRequest, setTableRequest] = useState(null);
  // The other way: a reservation of today tapped in Tavoli, opened in Prenotazioni.
  const [reservationToOpen, setReservationToOpen] = useState(null);
  const [openTables, setOpenTables] = useState(0);
  const [waitingRequests, setWaitingRequests] = useState(0); // clienti che aspettano una risposta
  const [page, setPage] = useState(null); // null | "more" | "welcome" | "guide" | "zoom" | "legal" | "android" …
  const guide = useTutorials({ uid: session.user.uid, isAdmin, device: "phone" });
  const openGuide = guide.enabled ? () => setPage("guide") : null;
  // Primo accesso: la guida si apre da sola, una volta.
  useEffect(() => { if (shouldWelcome(guide.progress)) setPage((p) => p ?? "welcome"); }, [guide.progress]);
  // Height taken at the bottom of Tavoli: "Nuovo tavolo", or the floor plan's panel.
  const [bottomSpace, setBottomSpace] = useState(FAB_SPACE);
  const sheetOpen = useSheetOpen(); // «Salva» in fondo: il pulsante lo coprirebbe
  const [covered, setCovered] = useState(false); // una tendina aperta sulla piantina: il pulsante ne coprirebbe le voci
  const [arrivalOpen, setArrivalOpen] = useState(false); // il cartellino dell'entrata automatica
  const compact = useCompactLayout();
  useStaffAppMeta(t);

  useEffect(() => subscribeOpenOrders(
    (list) => setOpenTables(list.length),
    (err) => console.error("[app] Errore lettura tavoli aperti:", err),
  ), []);

  useEffect(() => subscribeWaitingRequests(setWaitingRequests, (err) => console.error("[app] Errore lettura richieste:", err)), []);

  const sections = [
    { key: "waiter", label: "Tavoli", title: "Tavoli", icon: LayoutGrid, badge: openTables },
    ...(can("bookings.view") ? [{ key: "reservations", label: "Prenotazioni", title: "Prenotazioni", icon: CalendarDays, badge: waitingRequests }] : []),
    ...(can("history.view") ? [{ key: "history", label: "Storico", title: "Storico", icon: History }] : []),
    ...(admin ? [{ key: "admin", label: "Menù", title: "Menù", icon: BookOpen }] : []),
    ...(can("stats.view") ? [{ key: "stats", label: "Statistiche", title: "Statistiche", icon: BarChart3 }] : []),
    { key: "staff", label: "Personale", title: "Personale", icon: UsersRound },
  ];
  const current = sections.find((s) => s.key === section) || sections[0];
  // Pulsante fisso dell'assistente (assistantWidget.js): sopra la barra in
  // basso e, in Tavoli, sopra "Nuovo tavolo"; nascosto dentro un tavolo, dove
  // la barra d'azione in basso occupa tutta la larghezza.
  useAssistantWidget({ user: session.user, t, bottom: BOTTOM_NAV_HEIGHT + 16 + (current.key === "waiter" ? bottomSpace : 0), hidden: immersive || covered || sheetOpen || page !== null || arrivalOpen });

  const choose = (key) => {
    if (key === current.key) { window.scrollTo({ top: 0, behavior: scrollBehavior() }); return; }
    setImmersive(false);
    setReservationToOpen(null);
    setSection(key);
    window.scrollTo(0, 0);
  };
  const chooseByVoice = (key) => {
    if (!sections.some((s) => s.key === key)) return false;
    choose(key);
    return true;
  };
  const openReservation = (reservation) => {
    setImmersive(false);
    setReservationToOpen(reservation);
    setSection("reservations");
    window.scrollTo(0, 0);
  };
  const goToTables = (request) => {
    setTableRequest(request);
    setSection("waiter");
    window.scrollTo(0, 0);
  };

  const loading = <div style={{ padding: 40, color: t.inkSoft, fontSize: 17, fontFamily: FONT, textAlign: "center" }}>Caricamento…</div>;

  let content;
  if (current.key === "reservations") {
    content = <TillReservations t={t} menu={menu} session={session} initialReservation={reservationToOpen} onAvvia={(reservation) => goToTables({ type: "avvia", reservation })} onGoToTable={(orderId) => goToTables({ type: "open", orderId })} />;
  } else if (current.key === "history") {
    content = <TillHistory t={t} menu={menu} isAdmin={isAdmin} />;
  } else if (current.key === "admin") {
    content = <TillMenu t={t} menu={menu} admin={admin} />;
  } else if (current.key === "stats") {
    content = <TillStats t={t} />;
  } else if (current.key === "staff") {
    content = <StaffSection t={t} session={session} />;
  } else {
    content = <WaiterPanel menu={menu} session={session} setImmersive={setImmersive} setBottomSpace={(px) => setBottomSpace(px ?? FAB_SPACE)} setCovered={setCovered} request={tableRequest} onRequestHandled={() => setTableRequest(null)} onOpenReservation={openReservation}
      onSection={chooseByVoice} askAssistant={() => { askAssistant(session.user?.email); }} onGuide={openGuide} />;
  }
  // Wider screens (a tablet, a computer) get the till's layout of these
  // sections (list + side panel), which needs a fixed height between the
  // two bars; on a phone they flow in one column.
  if (!compact && current.key !== "waiter") {
    content = <div style={{ height: "calc(100dvh - var(--mdp-top-bar) - var(--mdp-bottom-nav))", display: "flex", flexDirection: "column" }}>{content}</div>;
  }

  return (
    <div className="mdp-root" style={{
      minHeight: "100dvh", background: t.bg, fontFamily: FONT,
      "--mdp-top-bar": immersive ? "0px" : `calc(${TOP_BAR_HEIGHT + 1}px + env(safe-area-inset-top))`,
      "--mdp-bottom-nav": immersive ? "0px" : `calc(${BOTTOM_NAV_HEIGHT + 1}px + env(safe-area-inset-bottom))`,
    }}>
      <GlobalStyle t={t} />
      {!immersive && <TopBar t={t} title={current.title} session={session} newSignals={newSignals} onGuide={openGuide} onMore={() => setPage("more")} />}
      <main style={{ paddingBottom: "var(--mdp-bottom-nav)" }}>
        <Suspense fallback={loading}>{content}</Suspense>
      </main>
      {!immersive && <BottomNav t={t} sections={sections} current={current.key} onChoose={choose} />}
      <ArrivalCard t={t} person={{ uid: session.user.uid, name: session.name }} bottom={BOTTOM_NAV_HEIGHT + 12} hidden={immersive || covered || sheetOpen || page !== null} onOpenChange={setArrivalOpen} />
      {page === "more" && <MorePage t={t} backLabel={current.title} seesHealth={can("app.view")} newSignals={newSignals} androidOffer={androidOffer} onOpen={setPage} onClose={() => setPage(null)} />}
      <Suspense fallback={null}>
        {page === "feedback" && <FeedbackPage t={t} session={session} backLabel="Profilo" onBack={() => setPage("more")} />}
        {page === "health" && can("app.view") && <AppHealth t={t} session={session} backLabel="Profilo" onBack={() => setPage("more")} />}
        {page === "account" && <AccountPage t={t} session={session} backLabel="Profilo" onBack={() => setPage("more")} />}
        {page === "reports" && <ReportsPage t={t} backLabel="Profilo" onBack={() => setPage("more")} onAccount={() => setPage("account")} />}
      </Suspense>
      {page === "android" && androidOffer && <AndroidAppPage t={t} offer={androidOffer} backLabel="Profilo" onBack={() => setPage("more")} />}
      {page === "zoom" && <ZoomPage t={t} backLabel="Profilo" onClose={() => setPage("more")} onSaved={() => setPage(null)} />}
      {page === "legal" && <LegalPanel t={t} sheet isAdmin={isAdmin} backLabel="Profilo" onBack={() => setPage("more")} />}
      {page === "guide" && <TutorialGuide t={t} device="phone" guide={guide} screen={immersive ? "order" : GUIDE_SCREEN[current.key]} onBack={() => setPage(null)} />}
      {page === "welcome" && <TutorialGuide t={t} device="phone" guide={guide} welcomeName={session.name} onBack={() => { guide.welcomed(); setPage(null); }} />}
    </div>
  );
}
