// Quali spec E2E coprono quale parte del codice, per
// `npm run test:e2e:changed` (scripts/test-e2e-changed.js): durante lo
// sviluppo si eseguono solo i test di ciò che è cambiato; la suite completa
// (`npm run test:e2e`) resta la verifica finale. Vedi docs/testing.md.
//
// Regole, nell'ordine:
//  1. una spec cambiata → se stessa;
//  2. un helper dei test cambiato → le spec che lo importano (calcolato);
//  3. un file in FULL_SUITE → tutta la suite (configurazione, dati di
//     partenza, regole, pezzi usati da ogni schermata);
//  4. un file in SPECS_BY_FILE → quelle spec;
//  5. un file in IGNORED → nessun test (documentazione, asset del sito…);
//  6. qualunque altro file → tutta la suite, con un avviso: meglio un test
//     di troppo che una regressione non vista. Aggiungi qui il file nuovo.
//
// Le chiavi sono percorsi dalla radice del repo; quelle che finiscono con "/"
// valgono per tutta la cartella. I nomi delle spec sono senza ".spec.js".

export const FULL_SUITE = [
  "package.json", "package-lock.json", "playwright.config.js", "vite.config.js", "site.config.js", "index.html",
  "firestore.rules", "firebase.json", "docker-compose.emulator.yml", "Dockerfile.emulator", "seed-data/",
  "scripts/seed-emulator.js",
  "tests/helpers/test.js", "tests/helpers/seed.js", "tests/spec-map.js", "tests/global-setup.js", "tests/global-teardown.js", "tests/test-env.js",
  "tests/helpers/emulatorApp.js", "tests/helpers/emulatorPorts.js", "tests/helpers/appUrl.js",
  "src/main.jsx", "src/MenuApp.jsx", "src/useMenu.js", "src/menuData.js", "src/shared.jsx", "src/TillUi.jsx", "src/confirmDialog.jsx",
  "src/firebase-db.js", "src/firebase-auth.js", "src/browserStorage.js", "src/staff-shared.jsx", "src/staffSession.js", "src/staffUsername.js", "src/StaffHome.jsx",
];

const PHONE_STAFF = ["haccp-link", "assistant-link", "assistant-widget", "phone-app", "staff-home", "waiter-order", "reservations", "order-history", "stats-dashboard", "menu-settings", "admin-menu-costs"];
const FLOOR = ["seating", "floor-plan", "till-sala"];
const SALA = ["quick-notes", "repeat-order", "waiter-order", "phone-app", "reservations", "receipt-printing", "till-sala"];
const MENU_ADMIN = ["quick-notes", "ordering-options", "menu-edit", "menu-settings", "admin-menu-costs", "phone-app", "till-sala"];
const PRINTING = ["receipt-printing", "escpos", "haccp-print", "auto-print", "waiter-order", "till-sala", "desktop-client"];
const TILL = ["till-client", "till-sala", "desktop-client"];

export const SPECS_BY_FILE = {
  // Piantina, tavoli uniti, prospetto.
  "src/FloorMap.jsx": FLOOR, "src/FloorScreen.jsx": FLOOR, "src/ProspettoPanel.jsx": FLOOR, "src/RoomEditor.jsx": FLOOR, "src/FurnitureForm.jsx": FLOOR,
  "src/core/tableMenu.js": FLOOR, "src/core/tableFace.js": FLOOR, "src/core/benches.js": [...FLOOR, "escpos"], "src/floor/GuestKindsPicker.jsx": ["floor-plan", "reservations", "till-sala"], "src/core/seatKinds.js": [...FLOOR, "auto-print", "bot-contract"], "src/cancelOrderData.js": FLOOR,
  "src/useFloor.js": FLOOR, "src/floorPlanData.js": [...FLOOR, "firestore-rules"], "src/seatingData.js": [...FLOOR, "reservations"],
  "src/core/floorPlan.js": FLOOR, "src/core/seating.js": [...FLOOR, ...SALA], "src/core/prospetto.js": FLOOR, "src/core/roomPrint.js": [...FLOOR, "escpos"], "src/core/bitmap.js": [...FLOOR, "escpos"],
  "src/core/tables.js": [...FLOOR, ...SALA, "bot-contract"], "src/core/service.js": [...FLOOR, ...SALA],
  // Entrata automatica dalla rete del locale.
  "src/core/arrival.js": ["arrival"], "src/useArrival.js": ["arrival", "staff-hours"], "src/ArrivalCard.jsx": ["arrival", "phone-app"], "src/workplaceData.js": ["arrival"], "src/settings/ArrivalPanel.jsx": ["arrival"],
  // Accesso unico tra le app, password, email e riassunti.
  "src/core/appAccess.js": ["app-access"], "src/appAccess.js": ["app-access", "haccp-link", "assistant-widget", "staff-home"], "src/useAppAccess.js": ["app-access", "staff-home", "account"], "src/accountData.js": ["account", "app-access", "staff-hours"],
  "src/core/googleAccess.js": ["google-access"], "src/googleAccessData.js": ["google-access", "staff-home"], "src/account/GoogleAccess.jsx": ["google-access", "account", "staff-home"],
  "src/account/": ["account", "app-access", "staff-hours"], "src/shareText.js": ["account", "staff-hours"], "src/core/emailReports.js": ["account", "bot-contract"], "bot/reports.js": ["bot-contract"], "src/StaffCard.jsx": ["staff-home", "admin-login", "account"],
  // App Android del personale (il guscio ha i suoi test in Kotlin, workflow android.yml).
  "src/core/androidApp.js": ["android-app"], "src/common/androidApp.js": ["android-app", "voice-commands", "app-health"], "src/common/androidWeb.js": ["android-app"], "src/useAndroidRelease.js": ["android-app", "phone-app"], "src/AndroidAppPage.jsx": ["android-app"], "tests/helpers/androidApp.js": ["android-app"],
  "src/common/backStack.js": ["android-app", "assistant-widget", "phone-app", "floor-plan", "till-sala"], "src/vibrate.js": ["android-app", "floor-plan"], "src/useKeepAwake.js": ["android-app", "waiter-order"], "src/common/saveFile.js": ["menu-offline", "android-app", "menu-settings", "floor-plan", "menus", "staff-hours"], ".github/workflows/android.yml": ["android-app"],
  // Personale: ore, turni, permessi, password.
  "src/StaffSection.jsx": ["staff-hours", "phone-app", "till-sala"], "src/staff/": ["staff-hours", "till-sala"], "src/core/shifts.js": ["staff-hours"], "src/shiftsData.js": ["staff-hours", "firestore-rules"],
  "src/useStaffHours.js": ["staff-hours"], "src/passwordData.js": ["staff-hours", "account"], "src/core/permissions.js": ["staff-hours", ...PHONE_STAFF, "till-sala"], "src/usePermissions.js": ["staff-hours", ...PHONE_STAFF, "till-sala"],
  "src/core/usage.js": ["usage"], "src/usageData.js": ["usage"], "src/usageTracking.js": ["usage"], "src/useUsage.js": ["usage"], "src/health/UsageView.jsx": ["usage"], "scripts/usage/": ["usage"],
  "tests/architecture.spec.js": ["architecture"],
  "src/AppHealth.jsx": ["app-health", "till-sala"], "src/health/": ["app-health", "till-sala"], "src/FeedbackPage.jsx": ["app-health", "till-sala"], "src/useAppHealth.js": ["app-health", "phone-app"],
  "src/core/feedback.js": ["app-health"], "src/core/topics.js": ["app-health"], "src/core/errorReports.js": ["app-health"], "src/core/roadmap.js": ["app-health"], "src/core/workLog.js": ["app-health"], "src/core/modelPrices.js": ["app-health"], "src/core/workBilling.js": ["app-health"], "src/core/devBrief.js": ["app-health"],
  "src/feedbackData.js": ["app-health"], "src/errorReportsData.js": ["app-health"], "src/errorTracking.js": ["app-health", "app-crash"], "src/workLogData.js": ["app-health"], "src/roadmapData.js": ["app-health"], "src/useRecorder.js": ["app-health"],
  "src/developerAlert.js": ["app-health"], "src/appInfo.js": ["app-health"], "roadmap.json": ["app-health"], "scripts/work-hours.js": ["app-health"], "scripts/local-errors.js": ["app-health"],
  // Ambiente di prova sempre acceso.
  "scripts/staging.js": ["staging"], "scripts/staging/": ["staging"], "src/emulatorHost.js": ["staging", "staff-home", "client-view"],
  "src/lazyScreen.js": ["app-crash"], "src/AppErrorBoundary.jsx": ["app-crash"],
  "src/ClientView.jsx": ["client-view", "menus", "menu-offline"], "src/BrandIcons.jsx": ["client-view"],
  "src/MenuToKeep.jsx": ["menu-offline", "client-view"], "src/offlineMenu.js": ["menu-offline"], "src/menuPdf.js": ["menu-offline"], "public/sw.js": ["menu-offline"],
  "src/menuViews.js": ["client-view", "stats-dashboard"],
  "src/PrintMenu.jsx": ["print-menu", "menu-settings"],
  "src/menuPrint.js": ["print-menu", "menu-settings", "menu-offline"],
  "src/PhoneApp.jsx": PHONE_STAFF,
  "src/assistantWidget.js": ["assistant-widget", "assistant-link"],
  "src/haccpLink.js": ["haccp-link"],
  "src/assistantLink.js": ["assistant-link"],
  // Primo accesso: documenti da confermare e video guida.
  "src/core/legal.js": ["onboarding"], "src/core/legalTexts.js": ["onboarding"], "src/legalData.js": ["onboarding", "firestore-rules", "staging"],
  "src/useLegal.js": ["onboarding", "staff-home"], "src/LegalScreens.jsx": ["onboarding", "menu-settings"],
  "src/core/features.js": ["onboarding"], "src/features.js": ["onboarding"],
  "src/core/tutorials.js": ["onboarding"], "src/tutorialVideos.js": ["onboarding"], "src/tutorialsData.js": ["onboarding", "firestore-rules"],
  "src/useTutorials.js": ["onboarding", "phone-app"], "src/settings/TrainingPanel.jsx": ["onboarding", "menu-settings"], "src/TutorialGuide.jsx": ["onboarding", "phone-app", "till-sala"],
  "tests/helpers/newStaff.js": ["onboarding", "menu-settings"], "tests/fixtures/tutorial.webm": ["onboarding"],
  "src/lastStaffAccount.js": ["staff-home", "admin-login", "till-client", "client-view"],
  "src/StaffNotes.jsx": ["staff-notes", "till-sala"],
  "src/staffNotesData.js": ["staff-notes", "till-sala", "firestore-rules"],
  "src/core/staffNotes.js": ["staff-notes", "till-sala"],
  "src/quickNotes.js": ["quick-notes", "till-sala"],
  "src/repeatOrder.js": ["repeat-order", "phone-app", "till-sala"],
  "src/orderDrafts.js": ["voice-commands", "phone-app", "waiter-order", "till-sala"],
  "src/Waiter.jsx": ["voice-commands", ...SALA, "staff-notes", "floor-plan"],
  "src/waiter/": ["voice-commands", ...SALA, "staff-notes", "floor-plan"],
  "src/floor/": ["floor-plan", "till-sala"],
  "src/TillSala.jsx": TILL,
  "src/OrderUi.jsx": SALA,
  "src/sala-shared.jsx": ["voice-commands", ...SALA],
  "src/core/retention.js": ["data-retention", "reservations", "order-history"], "src/dataRetention.js": ["data-retention", "reservations", "customer-requests"], "src/firestoreBatch.js": ["data-retention"], "tests/helpers/dataRetention.js": ["data-retention", "reservations"],
  "src/orders.js": ["data-retention", ...SALA, "order-history", "stats-dashboard", "bot-contract"],
  // Comandi a voce, assistente dei clienti (docs/canali-clienti.md).
  "src/VoiceCommand.jsx": ["voice-commands"], "src/useSpeech.js": ["voice-commands"], "src/core/voiceCommands.js": ["voice-commands"],
  "src/core/text.js": ["voice-commands", "bot-contract"], "src/core/dishSearch.js": ["voice-commands", "bot-contract"],
  "src/CustomerRequests.jsx": ["customer-requests", "till-sala"], "src/customerRequestsData.js": ["customer-requests", "till-sala", "firestore-rules"],
  "src/customerAssistantData.js": ["customer-requests", "till-sala", "firestore-rules"], "src/customerAssistantApi.js": ["customer-requests"],
  "src/core/customerRequests.js": ["customer-requests", "till-sala", "bot-contract"], "src/core/customerAssistant.js": ["customer-requests", "bot-contract"],
  "src/core/availability.js": ["customer-requests", "till-sala", "bot-contract"],
  // Più menù (domenica, operai…).
  "src/core/menus.js": ["menus", "client-view", "print-menu", ...SALA, "admin-menu-costs", "bot-contract"], "src/menusData.js": ["menus"], "src/useMenus.js": ["menus", "client-view", "waiter-order", "till-sala"],
  "src/menus/": ["menus", "admin-menu-costs", "till-sala"], "tests/helpers/menus.js": ["menus"],
  "src/core/tablePlanner.js": ["table-planner", ...FLOOR, "reservations", "customer-requests", "bot-contract", "ordering-options"],
  "src/core/dayRoom.js": ["table-planner", ...FLOOR, "reservations", "customer-requests", "bot-contract"], "src/core/roomArrangement.js": ["table-planner", "floor-plan", "till-sala"],
  "src/autoTables.js": ["reservations", "customer-requests", "floor-plan", "till-sala"], "src/BookingTable.jsx": ["reservations", "floor-plan", "till-sala"],
  "src/TillReservations.jsx": ["customer-requests", "reservations", "till-sala", "floor-plan"],
  "src/reservationsData.js": ["data-retention", "customer-requests", "reservations", "till-sala", "bot-contract", "floor-plan"],
  // Logica pura condivisa con il bot (Automation-BOT): app + contratto.
  "src/core/money.js": [...SALA, "order-history", "stats-dashboard", "menu-settings", "bot-contract"],
  "src/core/orderTotals.js": [...SALA, "order-history", "stats-dashboard", "bot-contract"],
  "src/core/reservations.js": ["reservations", "till-sala", "bot-contract"],
  "src/core/orderLine.js": [...SALA, "bot-contract"],
  "src/core/kitchenTicket.js": [...PRINTING, "bot-contract"],
  "src/core/salesStats.js": ["stats-dashboard", "till-sala", "bot-contract"],
  "src/core/openOrder.js": [...SALA, "bot-contract"],
  "src/core/orderingOptions.js": ["voice-commands", "customer-requests", "repeat-order", "ordering-options", "reservations", "till-sala", "bot-contract"],
  "src/core/upsell.js": ["bot-contract"], "src/core/dishKinds.js": ["bot-contract", "ordering-options"],
  "src/core/siteNews.js": ["site-news", "till-sala", "bot-contract"],
  "src/siteNewsData.js": ["site-news", "till-sala", "firestore-rules"],
  "bot/": ["bot-contract"],
  "src/TillHistory.jsx": ["order-history", "waiter-order", "till-sala"],
  "src/TillStats.jsx": ["stats-dashboard", "till-sala"],
  "src/statsData.js": ["stats-dashboard", "till-sala"],
  "src/TillMenu.jsx": [...MENU_ADMIN, "menus"],
  "src/MenuSettings.jsx": ["customer-requests", ...MENU_ADMIN, "owner-claim", "site-news", "floor-plan"],
  "src/settings/": ["customer-requests", "voice-commands", ...MENU_ADMIN, "owner-claim", "site-news", "floor-plan", "haccp-print", "auto-print", "print-menu"],
  "src/core/menuTranslations.js": ["menu-settings"],
  "src/menuEdit.js": MENU_ADMIN,
  "src/core/menuEdit.js": [...MENU_ADMIN, "bot-contract"],
  "src/menuBackup.js": ["menu-settings"],
  "src/staffData.js": ["menu-settings", "till-sala", "firestore-rules", "owner-claim", "staff-home", "phone-app", "reservations", "order-history"],
  "src/tillLockData.js": ["menu-settings", "till-sala", "firestore-rules"],
  "src/TillLock.jsx": ["menu-settings", "till-sala"],
  "tests/helpers/staffRoles.js": ["menu-settings", "till-sala", "owner-claim"],
  "src/cloudinary.js": ["menu-settings", "phone-app", "client-view"],
  "src/menuCosts.js": ["admin-menu-costs", "stats-dashboard", "waiter-order"],
  "src/printJobs.js": PRINTING,
  "src/usePrintJob.js": PRINTING,
  "src/PrintStation.jsx": PRINTING,
  "src/escpos.js": PRINTING,
  "src/kitchenTicket.js": PRINTING,
  // Stampe automatiche e stampanti.
  "src/core/printTimes.js": ["auto-print", "haccp-print", "till-sala"],
  "src/core/printers.js": ["auto-print", "till-sala"], "src/printersData.js": ["auto-print", "till-sala", "firestore-rules"],
  "src/core/printSchedules.js": ["auto-print", "till-sala"], "src/printSchedulesData.js": ["auto-print", "till-sala", "firestore-rules"],
  "src/core/dailyReports.js": ["auto-print", "till-sala"], "src/dailyReportsData.js": ["auto-print", "till-sala"],
  "src/core/monthPrint.js": ["auto-print", "till-sala"], "src/usePrintSchedules.js": ["auto-print", "till-sala"],
  // Scontrino dello stato HACCP (copie dei moduli dell'HACCP in src/haccp/).
  "src/haccpPrint.js": ["haccp-print", "till-sala", "firestore-rules"],
  "src/haccpPrintTimes.js": ["haccp-print", "till-sala"],
  "src/haccpStatus.js": ["haccp-print", "till-sala"],
  "src/haccp/": ["haccp-print", "till-sala", "copie"],
  "src/desktop.js": [...TILL, "receipt-printing"],
  "src/UpdateBanner.jsx": ["till-client", "desktop-client"], "src/clientUpdate.js": ["till-client"], "src/closeTill.js": ["till-client", "till-sala"],
  "desktop-client/": ["desktop-client", "till-client"],
  "public/staff.webmanifest": ["phone-app"],
  "src/common/displayZoom.js": ["phone-app"],
  // Le barre e le aree, uguali nelle tre app; le copie tra i progetti.
  "src/common/": ["haccp-link", "assistant-link", "assistant-widget", "phone-app", "app-access"], "src/areas.js": ["haccp-link", "assistant-widget", "app-access"],
  "src/FloatingAction.jsx": ["assistant-widget", "waiter-order", "reservations"], "src/phone/": ["phone-app", "staff-home", "android-app", "onboarding"], "copie.lock.json": ["copie"],
  "scripts/build-site.js": ["haccp-link"], "scripts/site/": ["haccp-link"],
  "demo/tutorials/patch.js": ["tutorial-patch"], "demo/tutorials/scripts.js": ["tutorial-patch", "onboarding"],
};

// Più ogni file Markdown (*.md), ovunque.
export const IGNORED = [
  "docs/", ".gitignore", ".github/", ".githooks/", ".vscode/", ".claude/", "landing/", "android/", "demo/", "menu.json",
  ".env.example", ".bws-token.example", ".ftp-credentials.example", ".firebaserc", "playwright.demo.config.js",
  "scripts/make-demo-gifs.js", "scripts/make-tutorials.js", "scripts/tutorial-voice.py", "scripts/tutorial-music.py", "scripts/tutorials-stale.js", "playwright.tutorials.config.js", "scripts/export-seed-data.sh", "scripts/ftp-deploy-landing.sh", "scripts/bws-env.sh",
  "scripts/test-e2e-changed.js", "scripts/remote.sh", "public/", "eslint.config.js",
];

// Prima corrispondenza di `file` in una lista o mappa di percorsi ("dir/" = tutta la cartella).
export function matchPath(file, keys) {
  return keys.find((k) => (k.endsWith("/") ? file.startsWith(k) : file === k));
}
