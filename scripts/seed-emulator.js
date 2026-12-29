// Popola gli emulatori Firebase locali (Auth + Firestore, vedi
// docker-compose.emulator.yml) con un menù demo e tre account di test
// (admin/cameriere/cucina), così l'app e la suite Playwright funzionano da
// subito senza un vero progetto Firebase. Idempotente: rieseguibile senza
// duplicare nulla (stesse email fisse, stesso path del documento menù).
//
// Uso: npm run seed:emulator (richiede gli emulatori già avviati, vedi
// npm run emulators:up).
import { AUTH_URL, FIRESTORE_PORT, FIRESTORE_URL } from "../tests/helpers/emulatorPorts.js";
import { initializeApp } from "firebase/app";
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword, signInWithEmailAndPassword } from "firebase/auth";
import { getFirestore, connectFirestoreEmulator, doc, setDoc, Timestamp } from "firebase/firestore";
import { LEGAL_DOCUMENTS } from "../src/core/legalTexts.js";
import { acceptanceId } from "../src/core/legal.js";

const PROJECT_ID = "demo-masseria-test";
const app = initializeApp({ apiKey: "demo-key", projectId: PROJECT_ID });
const auth = getAuth(app);
const db = getFirestore(app);
connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });
connectFirestoreEmulator(db, "localhost", FIRESTORE_PORT);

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
  return { lineId, menuItemId, name, price, quantity, categoryId, categoryName, notes: "", cost, status: "sent", sentAt: Timestamp.fromDate(sentAt), outAt: null };
}

function buildTestOrder({ tableNumber, waiterUid, waiterName, adults, children, status, openedAt, closedAt, items }) {
  return {
    tableNumber, tableName: "", covers: { adults, children },
    coperto: { adults: DEMO_MENU.coperto.adults, children: DEMO_MENU.coperto.children },
    notes: "", waiterUid, waiterName, status,
    openedAt: Timestamp.fromDate(openedAt), closedAt: Timestamp.fromDate(closedAt), expireAt: null,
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

  for (const [id, order] of Object.entries(orders)) {
    await withRetry(() => setDoc(doc(db, "orders", id), order));
  }
}

// staff/{uid} e config/owner li scrive solo il personale con il grado giusto
// (firestore.rules), e al primo avvio non c'è ancora nessuno: si scrivono con
// le credenziali "owner" della REST API dell'emulatore (nulla a che vedere
// col ruolo di proprietario), che ignorano le regole (solo in locale — sul
// progetto reale il primo admin si crea a mano, vedi GUIDA.md).
async function setDocAsOwner(path, fields) {
  const url = `${FIRESTORE_URL}/v1/projects/${PROJECT_ID}/databases/(default)/documents/${path}`;
  const value = (v) => {
    if (typeof v === "number") return { integerValue: String(v) };
    if (typeof v === "boolean") return { booleanValue: v };
    if (v instanceof Date) return { timestampValue: v.toISOString() };
    return { stringValue: v };
  };
  const body = { fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, value(v)])) };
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
  const base = `${FIRESTORE_URL}/v1/projects/${PROJECT_ID}/databases/(default)/documents`;
  const res = await withRetry(() => fetch(`${base}/menuViews?pageSize=1000`, { headers: { Authorization: "Bearer owner" } }));
  const { documents = [] } = await res.json();
  for (const { name } of documents) {
    const key = name.split("/").pop();
    if (seeded.has(key)) continue;
    await withRetry(async () => {
      const del = await fetch(`${base}/menuViews/${key}`, { method: "DELETE", headers: { Authorization: "Bearer owner" } });
      if (!del.ok) throw new Error(`menuViews/${key}: ${del.status}`);
    });
  }
}

async function main() {
  const uids = {};
  for (const [key, account] of Object.entries(SEED_ACCOUNTS)) {
    const uid = await ensureUser(account);
    uids[key] = uid;
    if (account.role) {
      await withRetry(() => setStaffDocAsOwner(uid, { name: account.name, role: account.role, email: account.email }));
      await withRetry(() => seedOnboarding(uid, account.name));
    }
  }
  await withRetry(() => setDocAsOwner("config/owner", { uid: uids.owner }));
  // Il resto (menù, comande) lo scrive l'admin, come farebbe dall'app.
  await withRetry(() => signInWithEmailAndPassword(auth, SEED_ACCOUNTS.admin.email, SEED_ACCOUNTS.admin.password));

  await withRetry(() => setDoc(doc(db, "menu", "data"), DEMO_MENU));
  await withRetry(() => setDoc(doc(db, "menuCosts", "data"), DEMO_COSTS));
  // Stampa HACCP programmata spenta nell'emulatore: accesa, ogni pagina-cassa
  // dei test la metterebbe in coda all'ora scelta. La accende solo il suo
  // test (tests/haccp-print.spec.js), che poi la rispegne.
  await withRetry(() => setDoc(doc(db, "config", "haccpPrint"), { enabled: false, days: [0, 2, 3, 4, 5, 6], time: "11:30" }));
  await seedTestOrders(uids);
  await seedMenuViews();

  console.log("[seed-emulator] Fatto:", uids);
  console.log("");
  console.log("Credenziali di accesso (emulatore locale — vedi npm run dev:local):");
  for (const account of Object.values(SEED_ACCOUNTS)) {
    if (!account.role || account.role === "legacy-role") continue; // account solo per test automatici, non per l'uso interattivo
    console.log(`  ${account.role.padEnd(7)} → ${account.email} / ${account.password}`);
  }
  console.log("");
  process.exit(0);
}

main().catch((err) => {
  console.error("[seed-emulator] Fallito:", err);
  process.exit(1);
});
