// Bridge to the Windows till client (desktop-client/, Electron). Its preload
// script exposes window.mdpDesktop to this page; in a normal browser (a
// waiter's phone, a laptop) it's undefined and the web app behaves exactly as
// before. See docs/stampa-scontrini.md for the full API contract.
//
//   version              shell version string
//   getConfig()          → Promise<{ stationName, printing }>; printing: false
//                          = this computer never prints (since 1.6.0)
//   printRaw(bytes)      → Promise<void>, rejects with a readable message
//   openSettings()       opens the native printer/app settings window
//   onUpdateAvailable(cb) → unsubscribe; cb fires when a newer web app
//                          version has been deployed
//   reloadApp()          reloads the web app (picks up a new deploy), or
//                        installs a downloaded client update and restarts
//
// Added in client 1.1.0 — check they exist before using them, since a till
// may still run an older client while the web app is already updated:
//   toggleKeyboard()     → Promise; shows/hides the Windows virtual keyboard
//   setFullscreen(bool?) → Promise<boolean>; no argument = current state
//   quitApp()            closes the client
//   getSavedLogin()      → Promise<{ email, password } | null>, the till
//                          account saved in the client's settings
//
// Added in client 1.2.0:
//   onClientUpdateState(cb) → unsubscribe; cb({ status, version, progress,
//                          error }) with the current state, then on every
//                          change. status: dev | idle | checking |
//                          up-to-date | downloading | downloaded | error
//
// Added in client 1.4.0:
//   onLogoutRequest(cb)  → unsubscribe; cb() when "Esci dall'account" is
//                          confirmed in the settings window. Its presence
//                          also hides every "Esci" button in the web app
//                          (staff-shared.jsx > logoutHiddenAtTill).
//
// Added in client 1.6.0:
//   printTo({ host, port }, bytes) → Promise<void>; like printRaw, on another
//                          printer of the local network (core/printers.js)
//   discoverPrinters()   → Promise<[{ host, port, model, till }]>; looks for
//                          printers on the network (a few seconds); till: the
//                          one already set in the client
export function getDesktopBridge() {
  return typeof window !== "undefined" && window.mdpDesktop ? window.mdpDesktop : null;
}
