// The staff area on a phone (or any browser outside the till): one app with
// its sections in a bottom navigation bar — Tavoli · Prenotazioni · Storico
// · Personale and, for admins, Menù · Statistiche. The same sections as the till's
// TillSala.jsx: Prenotazioni, Storico, Menù and Statistiche are the very
// same screens (TillReservations/TillHistory/TillMenu/TillStats), laid out
// in one column on a phone; Tavoli has its own phone layout (Waiter.jsx).
//
//  - top bar (common/AppBars.jsx, the same in HACCP and the assistant): the
//    areas of the app, «Guida» (the videos, TutorialGuide.jsx: also inside a
//    table) and «Profilo» (phone/ProfilePage.jsx);
//  - bottom bar: the sections, with the number of open tables as a badge
//    on Tavoli;
//  - task screens (a table's order, a new table, a dish being edited, the
//    full menu editor) take the whole screen, without the two bars, and
//    have their own "back" at the top left (`setImmersive`).
//
// The section is kept in the URL (?sezione=…, useUrlState) so the browser's
// Back button and a reload stay where they were.
import React, { useState, useEffect, useMemo, Suspense } from "react";
import site from "../site.config.js";
import { lazyScreen } from "./lazyScreen";
import { LayoutGrid, CalendarDays, History, BookOpen, BarChart3, UsersRound, CircleUser, CirclePlay } from "lucide-react";
import { THEMES, GlobalStyle, currentShiftLabel, useUrlState, scrollBehavior } from "./shared";
import { subscribeOpenOrders } from "./orders";
import { AppBar, BarButton, SectionBar } from "./common/AppBars.jsx";
import { BOTTOM_BAR_HEIGHT, FONT, TOP_BAR_HEIGHT, uiColors } from "./common/look.js";
import { MY_AREA, areasFor, openArea } from "./areas";
import { FLOATING_SPACE, useFloatingAction } from "./FloatingAction";
import { useCompactLayout, useSheetOpen } from "./TillUi";
import { DEVELOPER_ROLE, isAdminRole } from "./staffData";
import ArrivalCard from "./ArrivalCard";
import { useNewSignals } from "./useAppHealth";
import { useCan } from "./usePermissions";
import { subscribeWaitingRequests } from "./customerRequestsData";
import { askAssistant, handToAssistant, useAssistantWidget } from "./assistantWidget";
import { TutorialGuide } from "./TutorialGuide";
import { LegalPanel } from "./LegalScreens";
import { useTutorials } from "./useTutorials";
import { shouldWelcome } from "./core/tutorials";
import { tellAndroid } from "./common/androidApp.js";
import { useAndroidRelease } from "./useAndroidRelease";
import { AndroidAppPage } from "./AndroidAppPage";
import ProfilePage from "./phone/ProfilePage";
import ZoomPage from "./phone/ZoomPage";
import ChangelogPage from "./phone/ChangelogPage";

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
    add("meta", { name: "apple-mobile-web-app-title", content: site.androidApp.name });
    return () => added.forEach((el) => el.remove());
  }, [t.card]);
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
  const floating = useFloatingAction(); // «Nuovo tavolo», «Nuova prenotazione»…
  const [panelSpace, setPanelSpace] = useState(null); // quanto occupa in basso la piantina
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
    { key: "waiter", label: "Tavoli", icon: LayoutGrid, badge: openTables },
    ...(can("bookings.view") ? [{ key: "reservations", label: "Prenotazioni", icon: CalendarDays, badge: waitingRequests }] : []),
    ...(can("history.view") ? [{ key: "history", label: "Storico", icon: History }] : []),
    ...(admin ? [{ key: "admin", label: "Menù", icon: BookOpen }] : []),
    ...(can("stats.view") ? [{ key: "stats", label: "Statistiche", icon: BarChart3 }] : []),
    { key: "staff", label: "Personale", icon: UsersRound },
  ];
  const current = sections.find((s) => s.key === section) || sections[0];
  const areas = useMemo(() => areasFor(session.user?.email), [session.user?.email]);
  // Pulsante fisso dell'assistente (assistantWidget.js): sopra la barra in
  // basso e sopra ciò che c'è già lì; nascosto dentro un tavolo, dove la barra
  // d'azione occupa tutta la larghezza.
  useAssistantWidget({
    user: session.user, t, areas, onArea: openArea, hidden: immersive || covered || sheetOpen || page !== null || arrivalOpen,
    bottom: BOTTOM_BAR_HEIGHT + 16 + (panelSpace ?? (floating ? FLOATING_SPACE : 0)),
  });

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
    content = <WaiterPanel menu={menu} session={session} setImmersive={setImmersive} setBottomSpace={setPanelSpace} setCovered={setCovered} request={tableRequest} onRequestHandled={() => setTableRequest(null)} onOpenReservation={openReservation}
      onSection={chooseByVoice} assistant={{ ask: handToAssistant, open: () => askAssistant(session.user?.email) }} onGuide={openGuide} />;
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
      "--mdp-bottom-nav": immersive ? "0px" : `calc(${BOTTOM_BAR_HEIGHT + 1}px + env(safe-area-inset-bottom))`,
      ...uiColors({ accent: t.accent, primary: t.primary, onPrimary: t.bg, ink: t.ink, soft: t.inkSoft, line: t.line, card: t.card }),
    }}>
      <GlobalStyle t={t} />
      {!immersive && (
        <AppBar areas={areas} current={MY_AREA} onArea={openArea} title={current.label} detail={`${session.name} · turno di ${currentShiftLabel()}`}>
          {openGuide && <BarButton icon={CirclePlay} label="Guida" onClick={openGuide} />}
          <BarButton icon={CircleUser} label="Profilo" onClick={() => setPage("more")} badge={newSignals} badgeLabel={`${newSignals} novità`} />
        </AppBar>
      )}
      <main style={{ paddingBottom: "var(--mdp-bottom-nav)" }}>
        <Suspense fallback={loading}>{content}</Suspense>
      </main>
      {!immersive && <SectionBar label="Sezioni" sections={sections} current={current.key} onChoose={choose} />}
      <ArrivalCard t={t} person={{ uid: session.user.uid, name: session.name }} bottom={BOTTOM_BAR_HEIGHT + 12} hidden={immersive || covered || sheetOpen || page !== null} onOpenChange={setArrivalOpen} />
      {page === "more" && <ProfilePage t={t} session={session} backLabel={current.label} seesHealth={can("app.view")} newSignals={newSignals} androidOffer={androidOffer} onOpen={setPage} onClose={() => setPage(null)} />}
      <Suspense fallback={null}>
        {page === "feedback" && <FeedbackPage t={t} session={session} backLabel="Profilo" onBack={() => setPage("more")} />}
        {page === "health" && can("app.view") && <AppHealth t={t} session={session} backLabel="Profilo" onBack={() => setPage("more")} />}
        {page === "account" && <AccountPage t={t} session={session} backLabel="Profilo" onBack={() => setPage("more")} />}
        {page === "reports" && <ReportsPage t={t} backLabel="Profilo" onBack={() => setPage("more")} onAccount={() => setPage("account")} />}
      </Suspense>
      {page === "android" && androidOffer && <AndroidAppPage t={t} offer={androidOffer} backLabel="Profilo" onBack={() => setPage("more")} />}
      {page === "zoom" && <ZoomPage t={t} backLabel="Profilo" onClose={() => setPage("more")} onSaved={() => setPage(null)} />}
      {page === "changelog" && <ChangelogPage t={t} sheet backLabel="Profilo" onBack={() => setPage("more")} />}
      {page === "legal" && <LegalPanel t={t} sheet isAdmin={isAdmin} backLabel="Profilo" onBack={() => setPage("more")} />}
      {page === "guide" && <TutorialGuide t={t} device="phone" guide={guide} screen={immersive ? "order" : GUIDE_SCREEN[current.key]} onBack={() => setPage(null)} />}
      {page === "welcome" && <TutorialGuide t={t} device="phone" guide={guide} welcomeName={session.name} onBack={() => { guide.welcomed(); setPage(null); }} />}
    </div>
  );
}
