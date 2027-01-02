// Quali schermate si vedono in quale video della guida: da un file cambiato ai
// video da riguardare. È un indizio, non una sentenza: un file tocca anche
// scene che nel video non ci sono (le decide chi ha fatto la modifica, vedi
// "Video guida" in CLAUDE.md). La usano `npm run tutorials:stale` e
// `npm run test:e2e:changed`. Una schermata nuova va aggiunta qui (lo controlla
// tests/onboarding.spec.js): lista vuota se nessun video la mostra.
// Le chiavi che finiscono con "/" valgono per tutta la cartella.
import { TUTORIALS } from "../../src/core/tutorials.js";

const ALL = TUTORIALS.map((v) => v.id);
const FLOOR = ["giro", "comanda", "prenotazioni", "piantina"];
const NONE = [];

export const VIDEOS_BY_FILE = {
  "src/PhoneApp.jsx": ALL, "src/TillSala.jsx": ALL, "src/TillUi.jsx": ALL, "src/common/AppBars.jsx": ALL,
  "src/FloatingAction.jsx": ["giro", "comanda", "prenotazioni"], "src/phone/": NONE,
  "src/TutorialGuide.jsx": ["giro"],
  "src/BookingTable.jsx": ["prenotazioni"], "src/floor/RoomSketch.jsx": ["prenotazioni"], "src/floor/ArrangePanel.jsx": NONE, "src/menus/": ["menu"],
  "src/FloorScreen.jsx": FLOOR, "src/FloorMap.jsx": FLOOR, "src/floor/": FLOOR, "src/core/floorPlan.js": ["piantina"], "src/core/seating.js": ["piantina"], "src/core/tableMenu.js": ["piantina", "prenotazioni"],
  "src/Waiter.jsx": ["giro", "comanda", "modifiche", "conto"], "src/waiter/OrderDetail.jsx": ["giro", "comanda", "modifiche", "conto"],
  "src/waiter/NewTableForm.jsx": NONE, "src/waiter/TableList.jsx": ["note-sala"],
  "src/OrderUi.jsx": ["comanda", "modifiche", "conto"], "src/ReceiptPanel.jsx": ["conto"], "src/sala-shared.jsx": ["comanda", "modifiche", "conto"],
  "src/VoiceCommand.jsx": FLOOR,
  "src/StaffNotes.jsx": ["note-sala"],
  "src/TillReservations.jsx": ["prenotazioni"],
  "src/TillHistory.jsx": ["giro"],
  "src/AppHealth.jsx": NONE, "src/health/": NONE, "src/FeedbackPage.jsx": NONE,
  "src/TillMenu.jsx": ["menu"], "src/MenuSettings.jsx": NONE, "src/settings/StaffPanel.jsx": ["personale"], "src/StaffSection.jsx": ["personale"], "src/staff/PeopleView.jsx": ["personale"], "src/staff/": NONE, "src/account/": NONE, "src/StaffCard.jsx": NONE, "src/settings/": NONE,
  "demo/tutorials/scripts.js": NONE,
  // Schermate che oggi nessun video mostra.
  "src/AppErrorBoundary.jsx": NONE, "src/ClientView.jsx": NONE, "src/BrandIcons.jsx": NONE, "src/MenuToKeep.jsx": NONE, "src/CustomerRequests.jsx": NONE, "src/FurnitureForm.jsx": NONE, "src/LegalScreens.jsx": NONE, "src/MenuApp.jsx": NONE, "src/PrintMenu.jsx": NONE,
  "src/PrintStation.jsx": NONE, "src/ProspettoPanel.jsx": NONE, "src/RoomEditor.jsx": NONE, "src/StaffHome.jsx": NONE, "src/TillLock.jsx": NONE,
  "src/ArrivalCard.jsx": NONE, "src/AndroidAppPage.jsx": NONE,
  "src/TillStats.jsx": NONE, "src/UpdateBanner.jsx": NONE, "src/confirmDialog.jsx": NONE, "src/main.jsx": NONE, "src/shared.jsx": NONE, "src/staff-shared.jsx": NONE,
};

// La voce più precisa: il file, se no la sua cartella.
export const videosOf = (file) => VIDEOS_BY_FILE[file] ?? VIDEOS_BY_FILE[Object.keys(VIDEOS_BY_FILE).find((k) => k.endsWith("/") && file.startsWith(k))];

/** [{ id, title, files }] nell'ordine della guida. */
export function videosTouchedBy(files) {
  return TUTORIALS.map((v) => ({ id: v.id, title: v.title, files: files.filter((f) => videosOf(f)?.includes(v.id)) })).filter((v) => v.files.length > 0);
}
