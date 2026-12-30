// Dati di partenza degli emulatori: account di test (Auth, comuni a tutti i
// progetti) e documenti Firestore del progetto PROJECT_ID (uno per worker nella
// suite E2E). Usato da scripts/seed-emulator.js e da helpers/test.js.
import { initializeApp } from "firebase/app";
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword, signInWithEmailAndPassword } from "firebase/auth";
import { AUTH_URL, BASE_PROJECT_ID, DOCUMENTS_URL, FIRESTORE_URL, PROJECT_ID } from "./emulatorPorts.js";
import { LEGAL_DOCUMENTS } from "../../src/core/legalTexts.js";
import { acceptanceId } from "../../src/core/legal.js";

const app = initializeApp({ apiKey: "demo-key", projectId: BASE_PROJECT_ID }, "seed");
const auth = getAuth(app);
connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });

export const SEED_ACCOUNTS = {
  // Il proprietario (unico, config/owner — vedi firestore.rules): aggiunge e
  // toglie amministratori e camerieri.
  owner: { email: "owner@test.local", password: "Test1234!", name: "Proprietario di test", role: "owner" },
  admin: { email: "admin@test.local", password: "Test1234!", name: "Admin di test", role: "admin" },
  waiter: { email: "waiter@test.local", password: "Test1234!", name: "Cameriere di test", role: "waiter" },
  kitchen: { email: "kitchen@test.local", password: "Test1234!", name: "Cucina di test", role: "kitchen" },
  // Nessun documento staff/{uid} creato per questo account (vedi main()): usato
  // per testare lo stato "no-role" di useStaffSession (staff-shared.jsx).
  noRole: { email: "norole@test.local", password: "Test1234!" },
  // role volutamente non tra quelli assegnabili dall'interfaccia Admin
  // (waiter/kitchen/admin): usato per testare lo stato "Accesso non
  // consentito" di StaffHome.jsx (staffDoc.role verità ma nessuna delle tre
  // aree core lo riconosce).
  invalidRole: { email: "invalidrole@test.local", password: "Test1234!", name: "Ruolo non valido", role: "legacy-role" },
};

// Il container passa da "healthy" (healthcheck su Firestore+Auth) a
// effettivamente pronto a rispondere con un margine di qualche istante:
// qualche tentativo con backoff evita un fallimento raro per timing invece
// di un vero problema di connessione.
async function withRetry(fn, attempts = 5) {
  for (let i = 1; i <= attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      if (i === attempts) throw err;
      await new Promise((r) => setTimeout(r, 1000 * i));
    }
  }
}

async function ensureUser({ email, password }) {
  return withRetry(async () => {
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      return cred.user.uid;
    } catch (err) {
      if (err.code === "auth/email-already-in-use") {
        const cred = await signInWithEmailAndPassword(auth, email, password);
        return cred.user.uid;
      }
      throw err;
    }
  });
}

const DEMO_MENU = {
  theme: "minimal",
  restaurantName: "Masseria Demo",
  location: "Località Demo",
  tagline: "Menù di prova — dati seed dell'emulatore",
  footerNote: "Ambiente locale, nessun dato reale",
  searchEnabled: true,
  coperto: { adults: "2,00", children: "1,00" },
  categories: [
    {
      id: "cat-antipasti",
      name: "Antipasti",
      subtitle: "",
      quickNotes: "Senza glutine, Senza lattosio, Da dividere",
      visible: true,
      items: [
        { id: "item-bruschetta", name: "Bruschetta", price: "6,00", tag: "", description: "Pomodoro e basilico", visible: true, staffOnly: false },
        { id: "item-caprese", name: "Caprese", price: "7,00", tag: "", description: "Mozzarella e pomodoro", visible: true, staffOnly: false },
      ],
    },
    {
      id: "cat-primi",
      name: "Primi",
      subtitle: "",
      visible: true,
      items: [
        { id: "item-orecchiette", name: "Orecchiette", price: "10,00", tag: "", description: "Cime di rapa", visible: true, staffOnly: false },
      ],
    },
    {
      id: "cat-dolci",
      name: "Dolci",
      subtitle: "",
      visible: true,
      items: [
        {
          id: "item-tiramisu", name: "Tiramisù", price: "5,00", tag: "", description: "Ricetta della casa",
          visible: true, staffOnly: false,
          // Unica voce con immagine nel menù seed: usata per testare la modale
          // di zoom in ClientView.jsx (si apre solo per le voci con item.image).
          image: "https://placehold.co/400x300.png",
        },
      ],
    },
    {
      id: "cat-bevande",
      name: "Bevande",
      subtitle: "",
      visible: true,
      // Le bevande non vanno in cucina: non stampate sulla comanda
      // (kitchenTicket: false, vedi src/kitchenTicket.js). Le altre voci non
      // hanno il campo = stampate, come i menù salvati prima del flag.
      items: [
        { id: "item-acqua", name: "Acqua naturale", price: "2,00", tag: "", description: "0,75L", searchTags: "Bibita", repeatable: true, visible: true, staffOnly: false, kitchenTicket: false },
        { id: "item-vino-casa", name: "Vino della casa", price: "12,00", tag: "", description: "Rosso o bianco, la caraffa", searchTags: "Bibita, Alcolico", quickNotes: "Rosso / Bianco", repeatable: true, visible: true, staffOnly: false, kitchenTicket: false },
      ],
    },
  ],
};

// Comande chiuse di test per la Dashboard statistiche (src/Stats.jsx,
// src/statsData.js): date relative a "adesso" al momento del seed (non fisse)
// così i preset "Oggi"/"Ieri"/"Ultimi 7 giorni" le trovano sempre, a
// prescindere da quando gira la suite. ID fissi (idempotente come il resto
// del file). Scritte direttamente via setDoc, non tramite il flusso reale
// openOrder/sendOrderLines/closeOrder — qui serve controllo esatto su
// date/importi, non il percorso applicativo.
function dateAt(daysOffset, hour, minute) {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  d.setHours(hour, minute, 0, 0);
  return d;
}

// DEMO_COSTS: costi interni dei piatti (src/menuCosts.js), mai esposti al
// menù pubblico — vedi firestore.rules, menuCosts/data. La riga di
// "stats-midnight-late" viene seedata SENZA cost apposta (vedi sotto), per
// testare che un costo mancante escluda quella riga dal margine invece di
// contarla come margine zero.
const DEMO_COSTS = {
  "item-bruschetta": "2,00",
  "item-caprese": "2,50",
  "item-orecchiette": "3,00",
  "item-tiramisu": "1,50",
  "item-acqua": "0,30",
  "item-vino-casa": "4,00",
};

function buildTestOrderLine({ lineId, menuItemId, name, price, quantity, categoryId, categoryName, sentAt, cost = null }) {
  return { lineId, menuItemId, name, price, quantity, categoryId, categoryName, notes: "", cost, status: "sent", sentAt, outAt: null };
}

function buildTestOrder({ tableNumber, waiterUid, waiterName, adults, children, status, openedAt, closedAt, items }) {
  return {
    tableNumber, tableName: "", covers: { adults, children },
    coperto: { adults: DEMO_MENU.coperto.adults, children: DEMO_MENU.coperto.children },
    notes: "", waiterUid, waiterName, status,
    openedAt, closedAt, expireAt: null,
    items,
  };
}

async function seedTestOrders(uids) {
  const waiterUid = uids.waiter;
  const waiterName = SEED_ACCOUNTS.waiter.name;
  const adminUid = uids.admin;
  const adminName = SEED_ACCOUNTS.admin.name;

  const orders = {
    // Oggi, cameriere di test: antipasto + bevanda — copre Antipasti e Bevande,
    // usata anche per il totale del preset "Oggi".
    "stats-today-1": buildTestOrder({
      tableNumber: 501, waiterUid, waiterName, adults: 2, children: 0, status: "closed",
      openedAt: dateAt(0, 12, 30), closedAt: dateAt(0, 13, 30),
      items: [
        buildTestOrderLine({ lineId: "l1", menuItemId: "item-bruschetta", name: "Bruschetta", price: "6,00", quantity: 2, categoryId: "cat-antipasti", categoryName: "Antipasti", sentAt: dateAt(0, 12, 35), cost: DEMO_COSTS["item-bruschetta"] }),
        buildTestOrderLine({ lineId: "l2", menuItemId: "item-acqua", name: "Acqua naturale", price: "2,00", quantity: 2, categoryId: "cat-bevande", categoryName: "Bevande", sentAt: dateAt(0, 12, 36), cost: DEMO_COSTS["item-acqua"] }),
      ],
    }),
    // Oggi, admin, chiusa AUTOMATICAMENTE (tavolo dimenticato): serve a
    // testare l'interruttore "includi comande chiuse automaticamente".
    "stats-today-2": buildTestOrder({
      tableNumber: 502, waiterUid: adminUid, waiterName: adminName, adults: 1, children: 0, status: "auto_closed",
      openedAt: dateAt(0, 10, 0), closedAt: dateAt(0, 14, 0),
      items: [
        buildTestOrderLine({ lineId: "l1", menuItemId: "item-vino-casa", name: "Vino della casa", price: "12,00", quantity: 1, categoryId: "cat-bevande", categoryName: "Bevande", sentAt: dateAt(0, 10, 5), cost: DEMO_COSTS["item-vino-casa"] }),
      ],
    }),
    // Ieri, cameriere di test: primo + dolce — copre Primi e Dolci, e dà un
    // secondo giorno distinto per "Ultimi 7 giorni" vs "Oggi".
    "stats-yesterday-1": buildTestOrder({
      tableNumber: 503, waiterUid, waiterName, adults: 3, children: 1, status: "closed",
      openedAt: dateAt(-1, 20, 0), closedAt: dateAt(-1, 21, 30),
      items: [
        buildTestOrderLine({ lineId: "l1", menuItemId: "item-orecchiette", name: "Orecchiette", price: "10,00", quantity: 3, categoryId: "cat-primi", categoryName: "Primi", sentAt: dateAt(-1, 20, 10), cost: DEMO_COSTS["item-orecchiette"] }),
        buildTestOrderLine({ lineId: "l2", menuItemId: "item-tiramisu", name: "Tiramisù", price: "5,00", quantity: 1, categoryId: "cat-dolci", categoryName: "Dolci", sentAt: dateAt(-1, 21, 0), cost: DEMO_COSTS["item-tiramisu"] }),
      ],
    }),
    // A cavallo della mezzanotte locale: verifica che "Ieri" e "Oggi" separino
    // correttamente i confini di giorno (mai UTC — vedi resolvePresetRange in
    // src/statsData.js). Questa riga NON ha un costo (cost resta null): serve
    // a testare che il margine escluda le righe senza costo noto invece di
    // contarle a margine zero (vedi aggregateOrders in src/statsData.js).
    "stats-midnight-late": buildTestOrder({
      tableNumber: 504, waiterUid, waiterName, adults: 1, children: 0, status: "closed",
      openedAt: dateAt(-1, 23, 30), closedAt: dateAt(-1, 23, 58),
      items: [buildTestOrderLine({ lineId: "l1", menuItemId: "item-caprese", name: "Caprese", price: "7,00", quantity: 1, categoryId: "cat-antipasti", categoryName: "Antipasti", sentAt: dateAt(-1, 23, 35) })],
    }),
    "stats-midnight-early": buildTestOrder({
      tableNumber: 505, waiterUid, waiterName, adults: 1, children: 0, status: "closed",
      openedAt: dateAt(0, 0, 2), closedAt: dateAt(0, 0, 20),
      items: [buildTestOrderLine({ lineId: "l1", menuItemId: "item-caprese", name: "Caprese", price: "7,00", quantity: 1, categoryId: "cat-antipasti", categoryName: "Antipasti", sentAt: dateAt(0, 0, 5), cost: DEMO_COSTS["item-caprese"] })],
    }),
  };

  await Promise.all(Object.entries(orders).map(([id, order]) => withRetry(() => setDocAsOwner(`orders/${id}`, order))));
}

// staff/{uid} e config/owner li scrive solo il personale con il grado giusto
// (firestore.rules), e al primo avvio non c'è ancora nessuno: si scrivono con
// le credenziali "owner" della REST API dell'emulatore (nulla a che vedere
// col ruolo di proprietario), che ignorano le regole (solo in locale — sul
// progetto reale il primo admin si crea a mano, vedi GUIDA.md).
// Un valore JavaScript nel formato della REST API di Firestore.
function value(v) {
  if (v === null) return { nullValue: null };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === "boolean") return { booleanValue: v };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(value) } };
  if (typeof v === "object") return { mapValue: { fields: fieldsOf(v) } };
  return { stringValue: v };
}
const fieldsOf = (object) => Object.fromEntries(Object.entries(object).map(([k, v]) => [k, value(v)]));

async function setDocAsOwner(path, fields) {
  const url = `${DOCUMENTS_URL}/${path}`;
  const body = { fields: fieldsOf(fields) };
  const res = await fetch(url, { method: "PATCH", headers: { Authorization: "Bearer owner", "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
}
// Gli account di test hanno già confermato i documenti legali e già visto il
// benvenuto della guida: i test partono dall'app, non da quelle schermate.
// Quelle si provano con account appena creati (tests/onboarding.spec.js).
async function seedOnboarding(uid, name) {
  for (const document of LEGAL_DOCUMENTS) {
    await setDocAsOwner(`legalAcceptances/${acceptanceId(uid, document)}`, {
      uid, name, document: document.key, version: document.version, textHash: "0".repeat(64), acceptedAt: new Date(),
    });
  }
  await setDocAsOwner(`onboarding/${uid}`, { welcomed: true });
}
const setStaffDocAsOwner = (uid, fields) => setDocAsOwner(`staff/${uid}`, fields);

// Visite al menù dei giorni passati (menuViews/{YYYY-MM-DD}, src/menuViews.js),
// relative a oggi: la sezione "Visite al menù" delle Statistiche ha subito dei
// numeri, e i test le confrontano (tests/stats-dashboard.spec.js). Oggi resta
// fuori: lo incrementano i test del menù pubblico. Le regole permettono solo
// +1 per volta, quindi anche queste si scrivono come "owner".
const SEED_MENU_VIEWS = { 1: 12, 2: 7, 4: 20, 5: 3, 6: 9 }; // giorni fa → visite
async function seedMenuViews() {
  const seeded = new Set();
  for (const [daysAgo, count] of Object.entries(SEED_MENU_VIEWS)) {
    const d = new Date();
    d.setDate(d.getDate() - Number(daysAgo));
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    seeded.add(key);
    await withRetry(() => setDocAsOwner(`menuViews/${key}`, { count }));
  }
  // Il resto va via: la snapshot dentro l'immagine (seed-data/) porta le visite
  // relative al giorno in cui è stata esportata, che con il passare dei giorni
  // cadrebbero dentro il periodo controllato dai test e ne cambierebbero i
  // totali. Oggi compreso: lo incrementano solo i test.
  const res = await withRetry(() => fetch(`${DOCUMENTS_URL}/menuViews?pageSize=1000`, { headers: { Authorization: "Bearer owner" } }));
  const { documents = [] } = await res.json();
  for (const { name } of documents) {
    const key = name.split("/").pop();
    if (seeded.has(key)) continue;
    await withRetry(async () => {
      const del = await fetch(`${DOCUMENTS_URL}/menuViews/${key}`, { method: "DELETE", headers: { Authorization: "Bearer owner" } });
      if (!del.ok) throw new Error(`menuViews/${key}: ${del.status}`);
    });
  }
}

let accounts = null; // Promise<{ chiave: uid }>, una volta per processo
function ensureAccounts() {
  accounts ||= (async () => {
    const uids = {};
    for (const [key, account] of Object.entries(SEED_ACCOUNTS)) uids[key] = await ensureUser(account);
    return uids;
  })();
  accounts.catch(() => { accounts = null; });
  return accounts;
}

/** Scrive i dati di partenza nel progetto, sopra quelli che ci sono. */
export async function seedProject() {
  const uids = await ensureAccounts();
  await Promise.all(Object.entries(SEED_ACCOUNTS).filter(([, a]) => a.role).map(async ([key, account]) => {
    await withRetry(() => setStaffDocAsOwner(uids[key], { name: account.name, role: account.role, email: account.email }));
    await withRetry(() => seedOnboarding(uids[key], account.name));
  }));
  await Promise.all([
    withRetry(() => setDocAsOwner("config/owner", { uid: uids.owner })),
    withRetry(() => setDocAsOwner("menu/data", DEMO_MENU)),
    withRetry(() => setDocAsOwner("menuCosts/data", DEMO_COSTS)),
    // Stampa HACCP programmata spenta nell'emulatore: accesa, ogni pagina-cassa
    // dei test la metterebbe in coda all'ora scelta. La accende solo il suo
    // test (tests/haccp-print.spec.js), che poi la rispegne.
    withRetry(() => setDocAsOwner("config/haccpPrint", { enabled: false, days: [0, 2, 3, 4, 5, 6], time: "11:30" })),
    seedTestOrders(uids),
    seedMenuViews(),
  ]);
  return uids;
}

/** Svuota il progetto e rimette i dati di partenza. */
export async function resetProject() {
  // Con scritture del test precedente ancora in volo l'emulatore risponde 409: si riprova.
  await withRetry(async () => {
    const res = await fetch(`${FIRESTORE_URL}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`, { method: "DELETE" });
    if (!res.ok) throw new Error(`Svuotamento ${PROJECT_ID}: ${res.status} ${await res.text()}`);
  });
  await seedProject();
}
