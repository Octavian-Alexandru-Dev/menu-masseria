// Entry point of the staff area: login, role check (staff/{uid}.role), then
// the app for that device. Reached from the "Area riservata" button at the
// bottom of the public menu (ClientView) — access only granted after
// authentication.
//  - at the till (Windows client): the till's full-screen interface
//    (TillSala.jsx), every section in its top bar;
//  - on a phone or any other browser: the phone app (PhoneApp.jsx), the
//    same sections in a bottom navigation bar. No Dashboard in between: the
//    app opens on Tavoli, the live counts it used to show are badges on the
//    bottom bar.
//
// /cameriere and /prenotazioni remain directly reachable too (useful for a
// dedicated device): they open the same app on Tavoli / Prenotazioni
// (`entrySection`, MenuApp.jsx).
//
// There is no kitchen area any more: the kitchen works from the tickets
// printed at the till (kitchenTicket.js). Accounts still holding the old
// "kitchen" role get an explanation instead of an area.
import React, { Suspense, useEffect, useState } from "react";
import { lazyScreen } from "./lazyScreen";
import { useUrlState } from "./shared";
import { StaffLoginScreen, StaffMessageScreen, StaffLoadingScreen } from "./staff-shared";
import { staffLogout, useStaffSession } from "./staffSession";
import { getDesktopBridge } from "./desktop";
import { MenuBootstrap } from "./settings/BackupPanel";
import { isAdminRole, isStaffRole } from "./staffData";
import { useLegalStatus } from "./useLegal";
import { LegalGate } from "./LegalScreens";
import NewPasswordScreen from "./staff/NewPasswordScreen";
import { GoogleInvite } from "./account/GoogleAccess";
import { declineGoogleInvite, inviteToGoogle } from "./googleAccessData";
import AccessScreen from "./account/AccessScreens";
import { useAppAccess } from "./useAppAccess";
import { PermissionsProvider } from "./usePermissions";
import { can } from "./core/permissions.js";
import { useUsageTracking } from "./useUsage";
import { startErrorTracking } from "./errorTracking";
import { APP_VERSION, currentScreen, deviceName } from "./appInfo";

// Each interface is loaded only when needed: a phone never downloads the
// till's screens, and the phone app loads each section on first use.
const TillSala = lazyScreen(() => import("./TillSala"));
const PhoneApp = lazyScreen(() => import("./PhoneApp"));

// Section (?sezione) → section of the till's top bar.
const TILL_TAB_FOR_AREA = { waiter: "floor", reservations: "reservations", history: "history", admin: "menu", stats: "stats", staff: "staff" };

// menuMissing: the menu document doesn't exist on the server (an admin
// creates it from a backup). onPatch/onRestore/onExit: MenuApp.jsx.
export default function StaffHome({ menu, menuMissing = false, entrySection = "waiter", onPatch, onRestore, onExit }) {
  const session = useStaffSession();
  // Section in the URL (?sezione): the till opens on it; on a phone the app
  // keeps it in sync itself (PhoneApp.jsx).
  const [area] = useUrlState("sezione", entrySection);
  const theme = menu?.theme;
  const access = useAppAccess(session);

  // Owner and admin: the same areas (they differ only in Personale).
  const canAdmin = session.status === "ready" && isAdminRole(session.role);
  const canWaiter = session.status === "ready" && isStaffRole(session.role);
  const atTill = Boolean(getDesktopBridge()) && canWaiter;
  // Da qui in poi l'app si accorge da sola dei suoi errori (errorTracking.js).
  useEffect(() => (canWaiter ? startErrorTracking(() => ({ screen: currentScreen(), device: deviceName(), version: APP_VERSION, role: session.role })) : undefined), [canWaiter, session.role]);
  useUsageTracking(canWaiter, { device: atTill ? "till" : "phone", getScreen: currentScreen });
  // Condizioni d'uso e informativa privacy, da confermare prima di entrare.
  // Non alla cassa: il suo account è condiviso, nessuno può confermare per gli
  // altri (ognuno lo fa dal proprio telefono).
  const [googleAnswer, setGoogleAnswer] = useState(null); // uid di chi ha già risposto all'invito
  const legal = useLegalStatus(session.user?.uid, canWaiter && !atTill);

  // Si arriva da un'altra nostra app, o da un collegamento per la password.
  if (access.step) return <AccessScreen theme={theme} access={access} />;
  if (session.status === "loading") return <StaffLoadingScreen theme={theme} />;
  if (session.status === "signed-out") {
    return <StaffLoginScreen title="Area riservata" subtitle="Accedi con il tuo account del personale" theme={theme} />;
  }
  if (session.status === "no-role") {
    return (
      <StaffMessageScreen
        theme={theme}
        title="Account senza ruolo"
        message="Il tuo account non ha ancora un ruolo assegnato. Contatta l'amministratore per essere abilitato."
        onLogout={staffLogout}
      />
    );
  }

  if (session.role === "kitchen") {
    return (
      <StaffMessageScreen
        theme={theme}
        title="L'area Cucina non c'è più"
        message="La cucina ora riceve le comande stampate dalla cassa. Chiedi all'amministratore di cambiare il ruolo di questo account (es. Cameriere)."
        onLogout={staffLogout}
      />
    );
  }

  if (!canAdmin && !canWaiter) {
    return (
      <StaffMessageScreen
        theme={theme}
        title="Accesso non consentito"
        message="Questo account non è abilitato per nessuna area riservata."
        onLogout={staffLogout}
      />
    );
  }

  // Non alla cassa: il suo account è di tutti, si cambia da un telefono.
  if (session.member.mustChangePassword && !atTill) return <NewPasswordScreen theme={theme} session={session} />;

  if (legal.status === "loading") return <StaffLoadingScreen theme={theme} />;
  if (legal.status === "pending") return <LegalGate key={session.user.uid} theme={theme} session={session} acceptances={legal.acceptances} />;

  // Chi è stato aggiunto da poco: invito a collegare Google (docs/accesso-unico.md).
  if (googleAnswer !== session.user.uid && inviteToGoogle(session.user.uid, session.member)) {
    const done = () => setGoogleAnswer(session.user.uid);
    return <GoogleInvite theme={theme} name={session.name} onDone={done} onDecline={() => { declineGoogleInvite(session.user.uid); done(); }} />;
  }

  // Menu editing (Menù section, admins only): every change is saved at once.
  const admin = canAdmin && can(session.member, "menu.edit") ? { onPatch, onRestore, onExit } : null;

  if (!menu) {
    if (!menuMissing) return <StaffLoadingScreen theme={theme} />;
    if (canAdmin) return <MenuBootstrap onRestore={onRestore} />;
    return (
      <StaffMessageScreen
        theme={theme}
        title="Menù non ancora disponibile"
        message="Il menù non è ancora stato creato. Chiedi a un amministratore di crearlo dall'area riservata."
        onLogout={staffLogout}
      />
    );
  }

  // At the till (Windows client) every section is part of one full-screen
  // interface (TillSala.jsx: Tavoli, Prenotazioni, Storico and, for admins,
  // Menù and Statistiche in its top bar).
  if (atTill) {
    return (
      <Suspense fallback={<StaffLoadingScreen theme={theme} />}>
        <PermissionsProvider member={session.member}>
          <TillSala menu={menu} session={session} initialTab={TILL_TAB_FOR_AREA[area] || "floor"} admin={admin} />
        </PermissionsProvider>
      </Suspense>
    );
  }

  // Phone / browser: the same sections in a bottom bar (PhoneApp.jsx).
  return (
    <Suspense fallback={<StaffLoadingScreen theme={theme} />}>
      <PermissionsProvider member={session.member}>
        <PhoneApp menu={menu} session={session} admin={admin} initialSection={entrySection} />
      </PermissionsProvider>
    </Suspense>
  );
}
