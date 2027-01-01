// Main app shell.
//
// Designed to be light on the customer's phone, on a connection that's
// often weak (we're at a countryside farmhouse restaurant):
//  - the staff area (StaffHome.jsx and everything behind it, Firebase
//    Authentication included) is NOT downloaded until someone opens it;
//  - the menu is read with onSnapshot + a persistent local cache (see
//    firebase-db.js): once seen, it stays saved on the phone and reappears
//    instantly even offline, while updating in the background;
//  - if the very first load is slow (poor connection) or the document
//    doesn't exist yet on Firestore, there's no longer a sample menu to
//    show in its place (removed on purpose): a spinner is shown and the
//    connection is retried up to MAX_LOAD_ATTEMPTS times (each attempt has
//    its own timeout); only after the last failed attempt do we settle on
//    an explicit message with a reload button.
import React, { Suspense } from "react";
import { lazyScreen } from "./lazyScreen";
import { FALLBACK_STYLE, Logo, useUrlState } from "./shared";
import ClientView from "./ClientView";
import { getDesktopBridge } from "./desktop";
import { MAX_LOAD_ATTEMPTS, useMenu } from "./useMenu";
import { useShownMenu } from "./useMenus";
import { menuIdFromPath } from "./core/menus";

const StaffHome = lazyScreen(() => import("./StaffHome"));
const PrintMenu = lazyScreen(() => import("./PrintMenu"));
const PrintStation = lazyScreen(() => import("./PrintStation"));

// Inside the Windows till client (desktop-client/) the print station runs
// alongside whatever screen is shown, so receipts sent from any device are
// printed even while the till is on the waiter area, the dashboard or the
// public menu. Never rendered in a normal browser.
function withPrintStation(content) {
  if (!getDesktopBridge()) return content;
  return (
    <>
      {content}
      <Suspense fallback={null}>
        <PrintStation />
      </Suspense>
    </>
  );
}

export default function App() {
  // client | staff — synced with ?area=staff in the URL, so the browser's
  // Back button returns to the public menu instead of doing nothing (see
  // useUrlState in shared.jsx).
  const [view, setView] = useUrlState("area", "client");
  // Tab opened by the menu settings ("Stampa del menù") just to show the
  // print preview: it must not open its own Firestore connection, it reads
  // the menu already prepared in sessionStorage (see PrintMenu.jsx).
  const isPrintMode = typeof window !== "undefined"
    && new URLSearchParams(window.location.search).get("print") === "1";
  const { menu, menuMissing, loadNotice, loadAttempt, patchMenu, restoreMenu } = useMenu({ enabled: !isPrintMode });

  // Dedicated, bookmarkable entries to the staff area (§2 of
  // docs/comande-camerieri.md), e.g. for a device used only for orders or
  // only at the reception: the same app (StaffHome.jsx), opened on that
  // section.
  const pathname = typeof window !== "undefined" ? window.location.pathname : "/";
  const isWaiterPath = pathname.startsWith("/cameriere") || pathname.startsWith("/waiter");
  const isReservationsPath = pathname.startsWith("/prenotazioni") || pathname.startsWith("/reservations");

  const staffPath = isWaiterPath || isReservationsPath;
  const inStaffArea = staffPath || view === "staff";
  // What customers see: the menu in the address (/m/domenica, a link or QR of
  // its own) or today's (core/menus.js).
  const shown = useShownMenu(inStaffArea ? null : menu, menuIdFromPath(pathname));

  // Leaving the staff area ("Vedi il menù dei clienti" in the menu
  // settings): back to the public menu, also clearing ?sezione (the section
  // of the staff app) with a silent replaceState, so reopening the staff
  // area starts from Tavoli again.
  const handleExitStaff = () => {
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.delete("sezione");
      window.history.replaceState(null, "", url);
    }
    setView("client");
  };

  if (isPrintMode) {
    return (
      <Suspense
        fallback={
          <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", ...FALLBACK_STYLE }}>
            Caricamento anteprima di stampa…
          </div>
        }
      >
        <PrintMenu />
      </Suspense>
    );
  }

  // The staff area can also open without a menu loaded yet: an admin can
  // create it from a JSON backup there (MenuBootstrap).
  if (inStaffArea) {
    return withPrintStation(
      <Suspense
        fallback={
          <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", ...FALLBACK_STYLE }}>
            Caricamento…
          </div>
        }
      >
        <StaffHome
          menu={menu}
          menuMissing={menuMissing}
          entrySection={isReservationsPath ? "reservations" : "waiter"}
          onPatch={patchMenu}
          onRestore={restoreMenu}
          onExit={staffPath ? () => window.location.assign("/") : handleExitStaff}
        />
      </Suspense>
    );
  }

  if (!shown) {
    return withPrintStation(
      <div style={{
        minHeight: "100vh", display: "flex", flexDirection: "column", alignItems: "center",
        justifyContent: "center", gap: 14, padding: 24, textAlign: "center", ...FALLBACK_STYLE,
      }}>
        <Logo width={120} />
        {!loadNotice && (
          <>
            <style>{`@keyframes mdpLoadSpin { to { transform: rotate(360deg); } }`}</style>
            <div
              aria-hidden="true"
              style={{
                width: 34, height: 34, borderRadius: "50%",
                border: `3px solid ${FALLBACK_STYLE.color}33`,
                borderTopColor: FALLBACK_STYLE.color,
                animation: "mdpLoadSpin .8s linear infinite",
              }}
            />
          </>
        )}
        <div role="status">
          {loadNotice
            || (loadAttempt > 1 ? `Nuovo tentativo di connessione… (${loadAttempt}/${MAX_LOAD_ATTEMPTS})` : "Caricamento menù…")}
        </div>
        {loadNotice && (
          <button
            onClick={() => window.location.reload()}
            style={{ padding: "8px 16px", border: `1px solid ${FALLBACK_STYLE.color}`, borderRadius: 6, background: "none", color: FALLBACK_STYLE.color, cursor: "pointer", fontSize: 13 }}
          >
            Ricarica pagina
          </button>
        )}
      </div>
    );
  }

  return withPrintStation(<ClientView menu={shown} onGoStaff={() => setView("staff")} />);
}
