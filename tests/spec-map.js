// Quali spec E2E coprono quale parte del codice, per
// `npm run test:e2e:changed` (scripts/test-e2e-changed.js): durante lo
// sviluppo si eseguono solo i test di ciò che è cambiato; la suite completa
// (`npm run test:e2e`) resta la verifica finale. Vedi docs/testing.md.
//
// Tre livelli (masseria/coordinamento/MANIFESTO.md, docs/testing.md):
//  1. perimetro (`test:e2e:changed`): i gruppi legati ai file toccati;
//  2. area (`… -- --area`): le stesse spec, per intero;
//  3. completa (`npm run test:e2e`): la fa GitHub prima di pubblicare.
//
// Regole, nell'ordine:
//  1. una spec cambiata → se stessa;
//  2. un helper dei test cambiato → le spec che lo importano (calcolato);
//  3. un file in SHARED (condiviso da tutto) → i test ESSENTIAL più i suoi;
//  4. un file in SPECS_BY_FILE → quelle spec;
//  5. un file in IGNORED → nessun test (documentazione, asset del sito…);
//  6. qualunque altro file → ESSENTIAL, con un avviso. Aggiungilo qui:
//     tests/test-levels.spec.js fallisce se un file di src/ o bot/ manca.
//
// "till-sala#stampe" è un gruppo di una spec grande (GROUPS), scelto dal
// titolo dei test: un test nuovo deve cadere in almeno un gruppo.
//
// Le chiavi sono percorsi dalla radice del repo; quelle che finiscono con "/"
// valgono per tutta la cartella. I nomi delle spec sono senza ".spec.js".

/** I gruppi dentro le spec più lunghe: { spec: { gruppo: quali titoli } }. */
export const GROUPS = {
  "till-sala": {
    essenziale: /^dalla cassa si apre un tavolo|^'Invia comanda' stampa/,
    comanda: /tavolo|tavoli|comanda|riga|categori|piatt|preconto/i,
    prenotazioni: /prenotazion|richieste dei clienti|Disponi i tavoli/i,
    stampe: /stamp|comanda cucina|preconto/i,
    menu: /menù|impostazioni|categori/i,
    personale: /personale|blocco|bloccata|account/i,
    bacheca: /note per la sala|novità|Segnala/i,
    statistiche: /statistiche/i,
    barra: /Chiudi|bloccata|sezioni/,
    piantina: /piantina|Disponi i tavoli/i,
  },
  "floor-plan": {
    prenotazioni: /prenota|Disponi|da solo|gruppo grande|gruppi|Avvia|altro turno|prospetto|senza tavolo|assegna/i,
    persone: /persone|ospite|seggiol|sedie|panche|adulti|colpo d'occhio/i,
    impostazioni: /Impostazioni|arred|mobile|torta|Togli dalla sala|sala standard/i,
    tavoli: /tavol|sala in scala|tocc|cerchio|dito|mappa|comanda/i,
  },
  "waiter-order": { essenziale: /^apre un tavolo, invia un piatto/ },
  reservations: { essenziale: /^una nuova prenotazione è subito valida/ },
};

/** Se questi sono verdi l'app si apre, si entra, si ordina, si stampa e si prenota. */
export const ESSENTIAL = ["architecture", "copie", "admin-login", "client-view", "firestore-rules", "bot-contract", "waiter-order#essenziale", "till-sala#essenziale", "reservations#essenziale"];

const LOOK = ["phone-app", "till-sala#comanda", "menu-settings"];
const ACCESS = ["staff-home", "app-access", "account", "till-client", "onboarding"];
/** Condivisi da tutto: gli essenziali, più questi. Tutto il resto lo prova GitHub. */
export const SHARED = {
  "package.json": ["desktop-client"], "package-lock.json": ["desktop-client"], "playwright.config.js": [], "vite.config.js": ["menu-offline", "onboarding"], "site.config.js": ["onboarding"], "index.html": [],
  "firestore.rules": ["staff-hours", "usage", "app-health", "menu-history"], "firebase.json": ["haccp-link"], "docker-compose.emulator.yml": [], "Dockerfile.emulator": [], "seed-data/": [], "scripts/seed-emulator.js": [],
  "tests/helpers/test.js": [], "tests/helpers/seed.js": [], "tests/global-setup.js": [], "tests/global-teardown.js": [], "tests/test-env.js": [],
  "tests/helpers/emulatorApp.js": [], "tests/helpers/emulatorPorts.js": [], "tests/helpers/appUrl.js": [],
  "src/main.jsx": ["app-crash"], "src/MenuApp.jsx": ["app-crash", "staff-home"], "src/useMenu.js": ["menus", "menu-settings", "menu-history"], "src/menuData.js": ["menus", "menu-settings", "admin-menu-costs", "menu-history"],
  "src/shared.jsx": LOOK, "src/TillUi.jsx": LOOK, "src/confirmDialog.jsx": ["order-history", "till-sala#comanda"],
  "src/firebase-db.js": ["browser-storage"], "src/firebase-auth.js": ACCESS, "src/browserStorage.js": ["browser-storage"],
  "src/staff-shared.jsx": ACCESS, "src/staffSession.js": ACCESS, "src/staffUsername.js": [...ACCESS, "menu-settings"], "src/StaffHome.jsx": ACCESS,
};

const PHONE_STAFF = ["haccp-link", "assistant-link", "assistant-widget", "phone-app", "staff-home", "waiter-order", "reservations", "order-history", "stats-dashboard", "menu-settings", "admin-menu-costs"];
const FLOOR = ["seating", "floor-plan", "till-sala#piantina"];
const SALA = ["quick-notes", "repeat-order", "waiter-order", "phone-app", "reservations", "receipt-printing", "till-sala#comanda"];
const MENU_ADMIN = ["quick-notes", "ordering-options", "menu-edit", "menu-settings", "admin-menu-costs", "phone-app", "till-sala#menu"];
const PRINTING = ["receipt-printing", "escpos", "haccp-print", "auto-print", "waiter-order", "till-sala#stampe", "desktop-client"];
const TILL = ["till-client", "till-sala", "desktop-client"];

export const SPECS_BY_FILE = {
  // Piantina, tavoli uniti, prospetto.
  "src/FloorMap.jsx": FLOOR, "src/FloorScreen.jsx": FLOOR, "src/ProspettoPanel.jsx": ["floor-plan#prenotazioni", "till-sala#piantina"], "src/RoomEditor.jsx": ["floor-plan#impostazioni", "till-sala#piantina"], "src/FurnitureForm.jsx": ["floor-plan#impostazioni", "till-sala#piantina"],
  "src/core/tableMenu.js": FLOOR, "src/core/tableFace.js": FLOOR, "src/core/benches.js": [...FLOOR, "escpos"], "src/floor/GuestKindsPicker.jsx": ["floor-plan#persone", "reservations", "till-sala#prenotazioni"], "src/core/seatKinds.js": [...FLOOR, "auto-print", "bot-contract"], "src/cancelOrderData.js": FLOOR,
  "src/useFloor.js": FLOOR, "src/floorPlanData.js": [...FLOOR, "firestore-rules"], "src/seatingData.js": [...FLOOR, "reservations"],
  "src/core/floorPlan.js": FLOOR, "src/core/seating.js": [...FLOOR, ...SALA], "src/core/prospetto.js": ["seating", "floor-plan#prenotazioni", "till-sala#piantina"], "src/core/roomPrint.js": [...FLOOR, "escpos"], "src/core/bitmap.js": [...FLOOR, "escpos"],
  "src/core/tables.js": [...FLOOR, ...SALA, "bot-contract"], "src/core/service.js": [...FLOOR, ...SALA],
  // Entrata automatica dalla rete del locale.
  "src/core/arrival.js": ["arrival"], "src/useArrival.js": ["arrival", "staff-hours"], "src/ArrivalCard.jsx": ["arrival", "phone-app"], "src/workplaceData.js": ["arrival"], "src/settings/ArrivalPanel.jsx": ["arrival"],
  // Accesso unico tra le app, password, email e riassunti.
  "src/core/appAccess.js": ["app-access"], "src/appAccess.js": ["app-access", "haccp-link", "assistant-widget", "staff-home"], "src/useAppAccess.js": ["app-access", "staff-home", "account"], "src/accountData.js": ["account", "app-access", "staff-hours"],
  "src/core/googleAccess.js": ["google-access"], "src/googleAccessData.js": ["google-access", "staff-home"], "src/account/GoogleAccess.jsx": ["google-access", "account", "staff-home"],
  "src/account/": ["account", "app-access", "staff-hours"], "src/shareText.js": ["account", "staff-hours"], "src/core/emailReports.js": ["account", "bot-contract"], "bot/reports.js": ["bot-contract"], "src/StaffCard.jsx": ["staff-home", "admin-login", "account"],
  // App Android del personale (il guscio ha i suoi test in Kotlin, workflow android.yml).
  "src/core/androidApp.js": ["android-app"], "src/common/androidApp.js": ["android-app", "voice-commands", "app-health"], "src/common/androidWeb.js": ["android-app"], "src/useAndroidRelease.js": ["android-app", "phone-app"], "src/AndroidAppPage.jsx": ["android-app"], "tests/helpers/androidApp.js": ["android-app"],
  "src/common/backStack.js": ["android-app", "assistant-widget", "phone-app", "floor-plan#tavoli", "till-sala"], "src/vibrate.js": ["android-app", "floor-plan#tavoli"], "src/useKeepAwake.js": ["android-app", "waiter-order"], "src/common/saveFile.js": ["menu-offline", "android-app", "menu-settings", "floor-plan#tavoli", "menus", "staff-hours"], ".github/workflows/android.yml": ["android-app"],
  // Personale: ore, turni, permessi, password.
  "src/StaffSection.jsx": ["staff-hours", "phone-app", "till-sala#personale"], "src/staff/": ["staff-hours", "till-sala#personale"], "src/core/shifts.js": ["staff-hours"], "src/shiftsData.js": ["staff-hours", "firestore-rules"],
  "src/useStaffHours.js": ["staff-hours"], "src/passwordData.js": ["staff-hours", "account"], "src/core/permissions.js": ["staff-hours", ...PHONE_STAFF, "till-sala#personale"], "src/usePermissions.js": ["staff-hours", ...PHONE_STAFF, "till-sala#personale"],
  "src/core/usage.js": ["usage"], "src/usageData.js": ["usage"], "src/usageTracking.js": ["usage"], "src/useUsage.js": ["usage"], "src/health/UsageView.jsx": ["usage"], "scripts/usage/": ["usage"],
  "tests/architecture.spec.js": ["architecture"],
  "src/AppHealth.jsx": ["app-health", "till-sala#bacheca"], "src/health/": ["app-health", "till-sala#bacheca"], "src/FeedbackPage.jsx": ["app-health", "till-sala#bacheca"], "src/useAppHealth.js": ["app-health", "phone-app"],
  "src/core/feedback.js": ["app-health"], "src/core/topics.js": ["app-health"], "src/core/errorReports.js": ["app-health"], "src/core/roadmap.js": ["app-health"], "src/core/workLog.js": ["app-health"], "src/core/modelPrices.js": ["app-health"], "src/core/workBilling.js": ["app-health"], "src/core/devBrief.js": ["app-health"],
  "src/feedbackData.js": ["app-health"], "src/errorReportsData.js": ["app-health"], "src/errorTracking.js": ["app-health", "app-crash"], "src/workLogData.js": ["app-health"], "src/roadmapData.js": ["app-health"], "src/useRecorder.js": ["app-health"],
  "src/developerAlert.js": ["app-health"], "src/appInfo.js": ["app-health"], "roadmap.json": ["app-health"], "scripts/work-hours.js": ["app-health"], "scripts/local-errors.js": ["app-health"],
  // Ambiente di prova sempre acceso.
  "scripts/staging.js": ["staging"], "scripts/staging/": ["staging"], "src/emulatorHost.js": ["staging", "staff-home", "client-view"],
  "src/lazyScreen.js": ["app-crash"], "src/AppErrorBoundary.jsx": ["app-crash"],
  "src/ClientView.jsx": ["client-view", "menus", "menu-offline"], "src/BrandIcons.jsx": ["client-view"],
  "src/MenuToKeep.jsx": ["menu-offline", "client-view"], "src/offlineMenu.js": ["menu-offline"], "src/menuPdf.js": ["menu-offline", "print-studio"], "public/sw.js": ["menu-offline"],
  "src/menuViews.js": ["client-view", "stats-dashboard"],
  "src/PrintMenu.jsx": ["print-menu", "menu-settings", "print-studio"],
  "src/menuPrint.js": ["print-menu", "menu-settings", "menu-offline", "print-studio"],
  "src/core/menuPrintStyle.js": ["print-menu", "menu-offline", "print-studio"],
  "src/core/receiptStyle.js": [...PRINTING, "print-studio"],
  "src/core/receiptArt.js": [...PRINTING, "print-studio"],
  "src/receiptLayout.js": [...PRINTING, "print-studio"],
  "src/receiptQr.js": [...PRINTING, "print-studio"],
  "src/ReceiptPanel.jsx": [...SALA, "print-studio"],
  "src/PhoneApp.jsx": PHONE_STAFF,
  "src/assistantWidget.js": ["assistant-widget", "assistant-link"],
  "src/haccpLink.js": ["haccp-link"],
  "src/assistantLink.js": ["assistant-link"],
  // Primo accesso: documenti da confermare e video guida.
  "src/core/legal.js": ["onboarding"], "src/core/legalTexts.js": ["onboarding"], "src/legalData.js": ["onboarding", "firestore-rules", "staging"],
  "src/useLegal.js": ["onboarding", "staff-home"], "src/LegalScreens.jsx": ["onboarding", "menu-settings"],
  "src/core/features.js": ["onboarding"], "src/features.js": ["onboarding"],
  "src/core/tutorials.js": ["onboarding"], "src/tutorialVideos.js": ["onboarding"], "src/tutorialsData.js": ["onboarding", "firestore-rules"],
  "src/useTutorials.js": ["onboarding", "phone-app"], "src/settings/TrainingPanel.jsx": ["onboarding", "menu-settings"], "src/TutorialGuide.jsx": ["onboarding", "phone-app", "till-sala#bacheca"],
  "tests/helpers/newStaff.js": ["onboarding", "menu-settings"], "tests/fixtures/tutorial.webm": ["onboarding"],
  "src/lastStaffAccount.js": ["staff-home", "admin-login", "till-client", "client-view"],
  "src/StaffNotes.jsx": ["staff-notes", "till-sala#bacheca"],
  "src/staffNotesData.js": ["staff-notes", "till-sala#bacheca", "firestore-rules"],
  "src/core/staffNotes.js": ["staff-notes", "till-sala#bacheca"],
  "src/quickNotes.js": ["quick-notes", "till-sala#comanda"],
  "src/repeatOrder.js": ["repeat-order", "phone-app", "till-sala#comanda"],
  "src/orderDrafts.js": ["voice-commands", "phone-app", "waiter-order", "till-sala#comanda"],
  "src/Waiter.jsx": ["voice-commands", ...SALA, "staff-notes", "floor-plan#tavoli"],
  "src/waiter/": ["voice-commands", ...SALA, "staff-notes", "floor-plan#tavoli"],
  "src/floor/": ["floor-plan", "till-sala#piantina"],
  "src/TillSala.jsx": TILL,
  "src/OrderUi.jsx": SALA,
  "src/sala-shared.jsx": ["voice-commands", ...SALA],
  "src/core/retention.js": ["data-retention", "reservations", "order-history"], "src/dataRetention.js": ["data-retention", "reservations", "customer-requests"], "src/firestoreBatch.js": ["data-retention"], "tests/helpers/dataRetention.js": ["data-retention", "reservations"],
  "src/orders.js": ["data-retention", ...SALA, "order-history", "stats-dashboard", "bot-contract"],
  // Comandi a voce, assistente dei clienti (docs/canali-clienti.md).
  "src/VoiceCommand.jsx": ["voice-commands"], "src/useSpeech.js": ["voice-commands"], "src/core/voiceCommands.js": ["voice-commands", "voice-understanding"],
  "src/core/soundMatch.js": ["voice-understanding", "voice-commands", "bot-contract"], "src/common/dictation.js": ["voice-understanding", "voice-commands"], "tests/fixtures/voicePhrases.js": ["voice-understanding"], "scripts/misura-voce.js": ["voice-understanding"],
  "src/core/text.js": ["voice-commands", "bot-contract"], "src/core/dishSearch.js": ["voice-commands", "bot-contract"],
  "src/CustomerRequests.jsx": ["customer-requests", "till-sala#prenotazioni"], "src/customerRequestsData.js": ["customer-requests", "till-sala#prenotazioni", "firestore-rules"],
  "src/customerAssistantData.js": ["customer-requests", "till-sala#prenotazioni", "firestore-rules"], "src/customerAssistantApi.js": ["customer-requests"],
  "src/core/customerRequests.js": ["customer-requests", "till-sala#prenotazioni", "bot-contract"], "src/core/customerAssistant.js": ["customer-requests", "bot-contract"],
  "src/core/availability.js": ["customer-requests", "till-sala#prenotazioni", "bot-contract"],
  // Più menù (domenica, operai…).
  "src/core/menus.js": ["menus", "client-view", "print-menu", ...SALA, "admin-menu-costs", "bot-contract"], "src/menusData.js": ["menus"], "src/useMenus.js": ["menus", "client-view", "waiter-order", "till-sala#comanda"],
  "src/menus/": ["menus", "admin-menu-costs", "till-sala#menu"], "tests/helpers/menus.js": ["menus"],
  "src/core/tablePlanner.js": ["table-planner", ...FLOOR, "reservations", "customer-requests", "bot-contract", "ordering-options"],
  "src/core/dayRoom.js": ["table-planner", ...FLOOR, "reservations", "customer-requests", "bot-contract"], "src/core/roomArrangement.js": ["table-planner", "floor-plan#prenotazioni", "till-sala#piantina"],
  "src/autoTables.js": ["reservations", "customer-requests", "floor-plan#prenotazioni", "till-sala#prenotazioni"], "src/BookingTable.jsx": ["reservations", "floor-plan#prenotazioni", "till-sala#prenotazioni"],
  "src/TillReservations.jsx": ["customer-requests", "reservations", "till-sala#prenotazioni", "floor-plan#prenotazioni"],
  "src/reservationsData.js": ["data-retention", "customer-requests", "reservations", "till-sala#prenotazioni", "bot-contract", "floor-plan#prenotazioni"],
  // Logica pura condivisa con il bot (Automation-BOT): app + contratto.
  "src/core/money.js": [...SALA, "order-history", "stats-dashboard", "menu-settings", "bot-contract"],
  "tests/spec-map.js": ["test-levels"], "scripts/test-plan.js": ["test-levels"], "scripts/test-e2e-changed.js": ["test-levels"],
  "src/core/orderTotals.js": [...SALA, "order-history", "stats-dashboard", "bot-contract"],
  "src/core/reservations.js": ["reservations", "till-sala#prenotazioni", "bot-contract"],
  "src/core/orderLine.js": [...SALA, "bot-contract"],
  "src/core/kitchenTicket.js": [...PRINTING, "bot-contract"],
  "src/core/salesStats.js": ["stats-dashboard", "till-sala#statistiche", "bot-contract"],
  "src/core/openOrder.js": [...SALA, "bot-contract"],
  "src/core/orderingOptions.js": ["voice-commands", "customer-requests", "repeat-order", "ordering-options", "reservations", "till-sala#prenotazioni", "bot-contract"],
  "src/core/upsell.js": ["bot-contract"], "src/core/dishKinds.js": ["bot-contract", "ordering-options"],
  "src/core/siteNews.js": ["site-news", "till-sala#bacheca", "bot-contract"],
  "src/siteNewsData.js": ["site-news", "till-sala#bacheca", "firestore-rules"],
  "bot/": ["bot-contract"],
  "src/TillHistory.jsx": ["order-history", "waiter-order", "till-sala#comanda"],
  "src/TillStats.jsx": ["stats-dashboard", "till-sala#statistiche"],
  "src/statsData.js": ["stats-dashboard", "till-sala#statistiche"],
  "src/TillMenu.jsx": [...MENU_ADMIN, "menus"],
  "src/MenuSettings.jsx": ["customer-requests", ...MENU_ADMIN, "owner-claim", "site-news", "floor-plan#impostazioni", "automations", "settings-tree"],
  "src/core/settingsTree.js": ["settings-tree", "menu-settings", "till-sala#menu"],
  "src/settings/": ["customer-requests", "voice-commands", ...MENU_ADMIN, "owner-claim", "site-news", "floor-plan#impostazioni", "haccp-print", "auto-print", "print-menu", "print-studio", "automations", "settings-tree"],
  "src/core/menuTranslations.js": ["menu-settings"],
  "src/menuEdit.js": MENU_ADMIN,
  "src/core/menuEdit.js": [...MENU_ADMIN, "bot-contract"],
  "src/menuBackup.js": ["menu-settings"],
  "src/core/menuHistory.js": ["menu-history"], "src/menuHistoryData.js": ["menu-history", "menu-settings"], "src/settings/MenuHistory.jsx": ["menu-history"], "src/settings/BackupPanel.jsx": ["menu-history", "menu-settings", "android-app"],
  "src/staffData.js": ["menu-settings", "till-sala#personale", "firestore-rules", "owner-claim", "staff-home", "phone-app", "reservations", "order-history"],
  "src/tillLockData.js": ["menu-settings", "till-sala#personale", "firestore-rules"],
  "src/TillLock.jsx": ["menu-settings", "till-sala#personale"],
  "tests/helpers/staffRoles.js": ["menu-settings", "till-sala#personale", "owner-claim"],
  "src/cloudinary.js": ["menu-settings", "phone-app", "client-view"],
  "src/menuCosts.js": ["admin-menu-costs", "stats-dashboard", "waiter-order"],
  "src/printJobs.js": PRINTING,
  "src/usePrintJob.js": PRINTING,
  "src/PrintStation.jsx": [...PRINTING, "automations"],
  "src/escpos.js": PRINTING,
  "src/kitchenTicket.js": PRINTING,
  // Stampe automatiche e stampanti.
  "src/core/printTimes.js": ["auto-print", "haccp-print", "till-sala#stampe"],
  "src/core/printers.js": ["auto-print", "till-sala#stampe"], "src/printersData.js": ["auto-print", "till-sala#stampe", "firestore-rules"],
  "src/core/printSchedules.js": ["auto-print", "till-sala#stampe"], "src/printSchedulesData.js": ["auto-print", "till-sala#stampe", "firestore-rules"],
  "src/core/dailyReports.js": ["auto-print", "till-sala#stampe"], "src/dailyReportsData.js": ["auto-print", "till-sala#stampe"],
  "src/core/monthPrint.js": ["auto-print", "till-sala#stampe"], "src/usePrintSchedules.js": ["auto-print", "till-sala#stampe"],
  // Automazioni eseguite dalla cassa (con Galleria pronta).
  "src/core/automations.js": ["automations"], "src/core/automationCatalog.js": ["automations"], "src/automationsData.js": ["automations", "firestore-rules"], "src/useAutomations.js": ["automations"],
  // Scontrino dello stato HACCP (copie dei moduli dell'HACCP in src/haccp/).
  "src/haccpPrint.js": ["haccp-print", "till-sala#stampe", "firestore-rules"],
  "src/haccpPrintTimes.js": ["haccp-print", "till-sala#stampe"],
  "src/haccpStatus.js": ["haccp-print", "till-sala#stampe"],
  "src/haccp/": ["haccp-print", "till-sala#stampe", "copie"],
  "src/desktop.js": [...TILL, "receipt-printing"],
  "src/UpdateBanner.jsx": ["till-client", "desktop-client"], "src/clientUpdate.js": ["till-client"], "src/closeTill.js": ["till-client", "till-sala#barra"],
  "desktop-client/": ["desktop-client", "till-client", "printer-socket"],
  "public/staff.webmanifest": ["phone-app"],
  "src/common/displayZoom.js": ["phone-app"],
  "src/common/changelog.js": ["changelog", "app-health", "copie"],
  "src/phone/ChangelogPage.jsx": ["changelog"],
  // Le barre e le aree, uguali nelle tre app; le copie tra i progetti.
  "src/common/": ["haccp-link", "assistant-link", "assistant-widget", "phone-app", "app-access"], "src/areas.js": ["haccp-link", "assistant-widget", "app-access"],
  "src/FloatingAction.jsx": ["assistant-widget", "waiter-order", "reservations"], "src/phone/": ["phone-app", "staff-home", "android-app", "onboarding", "changelog"], "copie.lock.json": ["copie"],
  ".githooks/": ["landing-push"],
  "scripts/build-site.js": ["haccp-link"], "scripts/site/": ["haccp-link"],
  "demo/tutorials/patch.js": ["tutorial-patch"], "demo/tutorials/scripts.js": ["tutorial-patch", "onboarding"],
};

// Più ogni file Markdown (*.md), ovunque.
export const IGNORED = [
  "docs/", ".gitignore", ".github/", ".vscode/", ".claude/", "landing/", "android/", "demo/", "menu.json",
  ".env.example", ".bws-token.example", ".ftp-credentials.example", ".firebaserc", "playwright.demo.config.js",
  "scripts/make-demo-gifs.js", "scripts/make-tutorials.js", "scripts/tutorial-voice.py", "scripts/tutorial-music.py", "scripts/tutorials-stale.js", "playwright.tutorials.config.js", "scripts/export-seed-data.sh", "scripts/ftp-deploy-landing.sh", "scripts/bws-env.sh",
  "scripts/remote.sh", "public/", "eslint.config.js",
];

// Prima corrispondenza di `file` in una lista o mappa di percorsi ("dir/" = tutta la cartella).
export function matchPath(file, keys) {
  return keys.find((k) => (k.endsWith("/") ? file.startsWith(k) : file === k));
}
