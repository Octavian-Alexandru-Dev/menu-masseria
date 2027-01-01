import { AUTH_URL, FIRESTORE_PORT, PROJECT_ID } from "./helpers/emulatorPorts.js";
import { test, expect } from "./helpers/test.js";
import { initializeApp } from "firebase/app";
import { getAuth, connectAuthEmulator, signInWithEmailAndPassword, createUserWithEmailAndPassword } from "firebase/auth";
import { getFirestore, connectFirestoreEmulator, doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, increment, Timestamp, writeBatch, serverTimestamp } from "firebase/firestore";
import { serviceDay } from "../src/core/staffNotes.js";
import { assistantDb, deleteRequestsByName } from "./helpers/customerRequests";
import { buildCustomerRequest } from "../src/core/customerRequests.js";
import { canManageStaff } from "../src/core/permissions.js";
import { normalizeCustomerAssistant } from "../src/core/customerAssistant.js";
import { TEST_OWNER, TEST_ADMIN, TEST_WAITER, TEST_KITCHEN, TEST_NO_ROLE } from "./test-env";

// Regole di firestore.rules sull'emulatore, senza browser. Da quando gli
// account si creano dall'app (Impostazioni > Personale), essere autenticati
// non basta più: chiunque conosca la chiave web può crearsi un account, quindi
// i dati dello staff si aprono solo a chi ha un ruolo in staff/{uid}, e solo
// un amministratore assegna ruoli. Ogni account usa una sua app Firebase
// (nome = email), così le sessioni non si sovrascrivono a vicenda.
const apps = new Map();
async function as(account) {
  if (!apps.has(account.email)) {
    const app = initializeApp({ apiKey: "demo-key", projectId: PROJECT_ID }, `rules-${account.email}`);
    const auth = getAuth(app);
    const db = getFirestore(app);
    connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });
    connectFirestoreEmulator(db, "localhost", FIRESTORE_PORT);
    apps.set(account.email, { auth, db });
  }
  const { auth, db } = apps.get(account.email);
  if (auth.currentUser?.email !== account.email) {
    if (account.create) await createUserWithEmailAndPassword(auth, account.email, account.password);
    else await signInWithEmailAndPassword(auth, account.email, account.password);
  }
  return { db, uid: auth.currentUser.uid };
}

// Un visitatore del menù pubblico: nessun account.
function anonymousDb() {
  const app = initializeApp({ apiKey: "demo-key", projectId: PROJECT_ID }, `rules-anon-${Date.now()}-${Math.random()}`);
  const db = getFirestore(app);
  connectFirestoreEmulator(db, "localhost", FIRESTORE_PORT);
  return db;
}

// Un minuto fa: "adesso" può coincidere al millesimo con l'ora del server.
const notServerTime = () => Timestamp.fromMillis(Date.now() - 60_000);

async function denied(promise) {
  await expect(promise).rejects.toMatchObject({ code: "permission-denied" });
}

test("un account appena registrato da fuori (senza ruolo) non legge né scrive i dati dello staff, né si dà un ruolo", async () => {
  const stranger = { email: `estraneo-${Date.now()}@test.local`, password: "Prova123!", create: true };
  const { db, uid } = await as(stranger);
  // Il proprio documento si legge (anche se non esiste): è così che l'app mostra "nessun ruolo".
  expect((await getDoc(doc(db, "staff", uid))).exists()).toBe(false);
  await denied(setDoc(doc(db, "staff", uid), { name: "Io", role: "admin" }));
  await denied(getDocs(collection(db, "staff")));
  await denied(getDocs(collection(db, "orders")));
  await denied(getDocs(collection(db, "reservations")));
  await denied(getDocs(collection(db, "printJobs")));
  await denied(getDoc(doc(db, "menuCosts", "data")));
  await denied(setDoc(doc(db, "menu", "data"), { categories: [] }));
  // Il menù resta pubblico in lettura.
  expect((await getDoc(doc(db, "menu", "data"))).exists()).toBe(true);
});

test("gli account senza un ruolo in uso (nessuno, o il vecchio 'kitchen') restano fuori dai dati", async () => {
  for (const account of [TEST_NO_ROLE, TEST_KITCHEN]) {
    const { db } = await as(account);
    await denied(getDocs(collection(db, "orders")));
    await denied(getDocs(collection(db, "reservations")));
  }
});

test("un cameriere lavora su comande e prenotazioni e vede il personale, ma non assegna ruoli", async () => {
  const { db, uid } = await as(TEST_WAITER);
  await getDocs(collection(db, "orders"));
  await getDocs(collection(db, "reservations"));
  await getDoc(doc(db, "menuCosts", "data"));
  expect((await getDocs(collection(db, "staff"))).size).toBeGreaterThan(0);
  await denied(setDoc(doc(db, "staff", uid), { name: "Cameriere di test", role: "admin" }));
  await denied(setDoc(doc(db, "staff", `rules-waiter-${Date.now()}`), { name: "Amico", role: "waiter" }));
});

test("prenotazioni: le elimina per sempre solo un amministratore; quelle scadute anche la pulizia automatica di un cameriere", async () => {
  const waiter = await as(TEST_WAITER);
  const admin = await as(TEST_ADMIN);
  const base = { date: "2026-01-01", name: `Regole ${Date.now()}`, status: "started" };
  const ref = doc(waiter.db, "reservations", `rules-res-${Date.now()}`);
  await setDoc(ref, base);
  await denied(deleteDoc(ref));
  await deleteDoc(doc(admin.db, "reservations", ref.id));
  expect((await getDoc(ref)).exists()).toBe(false);

  // Scaduta (expireAt nel passato): la pulizia giornaliera gira anche sul telefono di un cameriere.
  const expired = doc(waiter.db, "reservations", `rules-res-expired-${Date.now()}`);
  await setDoc(expired, { ...base, status: "cancelled", expireAt: Timestamp.fromMillis(Date.now() - 60_000) });
  await deleteDoc(expired);
  expect((await getDoc(expired)).exists()).toBe(false);
});

test("un amministratore aggiunge e toglie solo camerieri", async () => {
  const { db, uid } = await as(TEST_ADMIN);
  const ref = doc(db, "staff", `rules-admin-${Date.now()}`);
  await setDoc(ref, { name: "Persona di prova", role: "waiter" });
  expect((await getDoc(ref)).data().role).toBe("waiter");
  // Né un amministratore, né un proprietario, né promuovere il cameriere.
  await denied(setDoc(doc(db, "staff", `rules-admin2-${Date.now()}`), { name: "Altro admin", role: "admin" }));
  await denied(setDoc(doc(db, "staff", `rules-owner-${Date.now()}`), { name: "Altro proprietario", role: "owner" }));
  await denied(updateDoc(ref, { role: "admin" }));
  await deleteDoc(ref);
  expect((await getDoc(ref)).exists()).toBe(false);

  // Gli altri amministratori e il proprietario restano fuori portata.
  const { uid: ownerUid } = await as(TEST_OWNER);
  await denied(deleteDoc(doc(db, "staff", ownerUid)));
  await denied(setDoc(doc(db, "staff", ownerUid), { name: "Declassato", role: "waiter" }));
  // Con un proprietario già presente non si prende la proprietà.
  const claim = writeBatch(db);
  claim.update(doc(db, "staff", uid), { role: "owner" });
  claim.set(doc(db, "config", "owner"), { uid });
  await denied(claim.commit());
  await denied(updateDoc(doc(db, "staff", uid), { role: "owner" }));
  expect((await getDoc(doc(db, "config", "owner"))).data().uid).toBe(ownerUid);
});

test("il proprietario aggiunge e toglie amministratori e camerieri, ma non sé stesso né un secondo proprietario", async () => {
  const { db, uid } = await as(TEST_OWNER);
  const admin = doc(db, "staff", `rules-owner-admin-${Date.now()}`);
  await setDoc(admin, { name: "Admin di prova", role: "admin" });
  await updateDoc(admin, { role: "waiter" });
  await updateDoc(admin, { role: "admin" });
  await denied(updateDoc(admin, { role: "owner" })); // senza passare config/owner
  await denied(setDoc(doc(db, "staff", `rules-owner2-${Date.now()}`), { name: "Secondo", role: "owner" }));
  await deleteDoc(admin);
  await denied(deleteDoc(doc(db, "staff", uid)));
  await denied(updateDoc(doc(db, "staff", uid), { role: "admin" })); // declassarsi senza passare la proprietà
  await denied(deleteDoc(doc(db, "config", "owner")));
});

test("un cameriere non toglie nessuno", async () => {
  const { uid: adminUid } = await as(TEST_ADMIN);
  const { db } = await as(TEST_WAITER);
  await denied(deleteDoc(doc(db, "staff", adminUid)));
  expect((await getDoc(doc(db, "config", "owner"))).exists()).toBe(true); // lo legge, per l'elenco del personale
});

test("blocco cassa: lo legge tutto il personale, lo imposta solo un amministratore, solo con i campi previsti", async () => {
  const { db: waiterDb } = await as(TEST_WAITER);
  await getDoc(doc(waiterDb, "config", "tillLock"));
  const valid = { enabled: false, timeoutMinutes: 5, lockOnStart: true, pinHash: "", pinSalt: "" };
  await denied(setDoc(doc(waiterDb, "config", "tillLock"), valid));
  const { db: strangerDb } = await as(TEST_NO_ROLE);
  await denied(getDoc(doc(strangerDb, "config", "tillLock")));
  const { db } = await as(TEST_ADMIN);
  await denied(setDoc(doc(db, "config", "tillLock"), { ...valid, pin: "1234" })); // mai il PIN in chiaro
  await denied(setDoc(doc(db, "config", "tillLock"), { ...valid, timeoutMinutes: "5" }));
  // (La scrittura valida dell'admin la copre tests/menu-settings.spec.js: qui
  // cambierebbe il blocco sotto ai piedi di quel test, che gira in parallelo.)
  // Altri documenti di config/ restano chiusi.
  await denied(setDoc(doc(db, "config", "altro"), { x: 1 }));
});

test("stampa stato HACCP: la legge tutto il personale, la imposta solo un amministratore; il giorno stampato lo prenota la cassa", async () => {
  const { db: waiterDb } = await as(TEST_WAITER);
  await getDoc(doc(waiterDb, "config", "haccpPrint"));
  const valid = { enabled: false, days: [0, 2, 3, 4, 5, 6], time: "11:30" };
  await denied(setDoc(doc(waiterDb, "config", "haccpPrint"), valid));
  const { db: strangerDb } = await as(TEST_NO_ROLE);
  await denied(getDoc(doc(strangerDb, "config", "haccpPrint")));
  await denied(setDoc(doc(strangerDb, "config", "haccpPrintRun"), { day: "1999-01-01", at: serverTimestamp() }));
  const { db } = await as(TEST_ADMIN);
  await denied(setDoc(doc(db, "config", "haccpPrint"), { ...valid, time: "25:00" }));
  await denied(setDoc(doc(db, "config", "haccpPrint"), { ...valid, enabled: "sì" }));
  await denied(setDoc(doc(db, "config", "haccpPrint"), { ...valid, extra: 1 }));
  // (La scrittura valida dell'admin la copre tests/haccp-print.spec.js.)
  // Il giorno stampato: solo data e ora del server, da chiunque del personale.
  await denied(setDoc(doc(waiterDb, "config", "haccpPrintRun"), { day: "1999-01-01", at: notServerTime() }));
  await denied(setDoc(doc(waiterDb, "config", "haccpPrintRun"), { day: "1999-01-01", at: serverTimestamp(), by: "x" }));
});

test("stampanti e stampe automatiche: le legge il personale, le cambia un amministratore; il giorno stampato solo con l'ora del server", async () => {
  const { db: waiterDb } = await as(TEST_WAITER);
  const { db: strangerDb } = await as(TEST_NO_ROLE);
  const { db } = await as(TEST_ADMIN);
  for (const [name, field] of [["printers", "printers"], ["printSchedules", "schedules"]]) {
    await getDoc(doc(waiterDb, "config", name));
    await denied(setDoc(doc(waiterDb, "config", name), { [field]: [] }));
    await denied(getDoc(doc(strangerDb, "config", name)));
    await denied(setDoc(doc(db, "config", name), { [field]: "x" }));
    await denied(setDoc(doc(db, "config", name), { [field]: [], extra: 1 }));
    await denied(setDoc(doc(db, "config", name), { [field]: Array.from({ length: 21 }, (_, i) => ({ id: String(i) })) }));
  }
  // (La scrittura valida dell'admin la copre tests/auto-print.spec.js.)
  const run = (who, data) => setDoc(doc(who, "printRuns", "regole"), data);
  await run(waiterDb, { day: "1999-01-01", at: serverTimestamp() });
  await denied(run(waiterDb, { day: "1999-01-01", at: notServerTime() }));
  await denied(run(waiterDb, { day: "ieri", at: serverTimestamp() }));
  await denied(run(waiterDb, { day: "1999-01-01", at: serverTimestamp(), by: "x" }));
  await denied(run(strangerDb, { day: "1999-01-01", at: serverTimestamp() }));
});

test("piantina: la sala standard la cambia solo un amministratore; gli spostamenti del giorno tutto il personale, con ora e autore veri", async () => {
  const { db, uid } = await as(TEST_WAITER);
  const { db: strangerDb } = await as(TEST_NO_ROLE);
  const { db: admin } = await as(TEST_ADMIN);
  const plan = { width: 500, height: 500, walls: [], zones: [], readFrom: "bottom", tables: [], furniture: [] };
  await getDoc(doc(db, "config", "floorPlan"));
  await denied(getDoc(doc(strangerDb, "config", "floorPlan")));
  await denied(setDoc(doc(db, "config", "floorPlan"), plan));
  await denied(deleteDoc(doc(db, "config", "floorPlan")));
  await denied(setDoc(doc(admin, "config", "floorPlan"), { ...plan, extra: 1 }));
  await denied(setDoc(doc(admin, "config", "floorPlan"), { ...plan, width: 0 }));
  await denied(setDoc(doc(admin, "config", "floorPlan"), { ...plan, benches: "tante" }));
  await denied(setDoc(doc(admin, "config", "floorPlan"), { ...plan, chairs: "tante" }));
  // (La scrittura valida dell'admin la copre tests/floor-plan.spec.js: qui accenderebbe la piantina negli altri test.)
  const day = doc(db, "floorDays", "1999-01-01"); // lontano da ogni giorno usato dall'app
  const move = { tables: { 5: { x: 10, y: 20 } }, updatedAt: serverTimestamp(), updatedBy: { uid } };
  await setDoc(day, move, { merge: true });
  expect((await getDoc(day)).data().tables["5"]).toEqual({ x: 10, y: 20 });
  await denied(setDoc(day, { ...move, updatedBy: { uid: "un-altro" } }));
  await denied(setDoc(day, { ...move, updatedAt: notServerTime() }));
  await denied(setDoc(day, { ...move, note: "x" }));
  await denied(setDoc(doc(db, "floorDays", "domani"), move));
  await setDoc(day, { ...move, benches: { p1: { table: 204, x: 0, y: 0, w: 180, h: 36, across: true, aside: false } } });
  await denied(setDoc(day, { ...move, benches: ["p1"] }));
  await denied(getDoc(doc(strangerDb, "floorDays", "1999-01-01")));
  await denied(setDoc(doc(strangerDb, "floorDays", "1999-01-02"), move));
  await deleteDoc(day);
});

test("visite al menù: chiunque può solo aggiungere 1 al giorno, e solo il personale le legge", async () => {
  const db = anonymousDb();
  // Un giorno tutto per questo test (anno passato a caso), lontano da quelli dell'app.
  const day = `19${String(10 + Math.floor(Math.random() * 89))}-0${1 + Math.floor(Math.random() * 9)}-1${Math.floor(Math.random() * 9)}`;
  const ref = doc(db, "menuViews", day);
  await denied(setDoc(ref, { count: 50 }));
  await denied(setDoc(ref, { count: 1, chi: "io" }));
  await denied(setDoc(doc(db, "menuViews", "non-una-data"), { count: 1 }));
  await setDoc(ref, { count: increment(1) }, { merge: true }); // primo del giorno: 1
  await setDoc(ref, { count: increment(1) }, { merge: true }); // poi +1
  await denied(setDoc(ref, { count: increment(5) }, { merge: true }));
  await denied(setDoc(ref, { count: 0 }));
  await denied(deleteDoc(ref));
  await denied(getDoc(ref));

  const { db: staffDb } = await as(TEST_WAITER);
  expect((await getDoc(doc(staffDb, "menuViews", day))).data().count).toBe(2);
  const { db: strangerDb } = await as(TEST_NO_ROLE);
  await denied(getDoc(doc(strangerDb, "menuViews", day)));
});

test("novità sul sito: chiunque legge solo le pubblicate, le scrivono solo proprietario e amministratori, con i campi previsti", async () => {
  const { db: admin, uid } = await as(TEST_ADMIN);
  const by = { uid, name: "Admin" };
  const base = {
    kind: "event", title: `Regole novità ${Date.now()}`, text: "", eventDate: "2026-12-31", price: "", showFrom: null, showUntil: "2026-12-31",
    published: true, createdAt: serverTimestamp(), updatedAt: serverTimestamp(), createdBy: by, updatedBy: by, via: null, conversationId: null,
  };
  const pub = doc(collection(admin, "news"));
  const hidden = doc(collection(admin, "news"));
  try {
    await setDoc(pub, base);
    await setDoc(hidden, { ...base, title: `${base.title} bozza`, published: false });
    // Campi o valori non previsti: rifiutati.
    await denied(setDoc(doc(collection(admin, "news")), { ...base, kind: "promo" }));
    await denied(setDoc(doc(collection(admin, "news")), { ...base, extra: 1 }));
    await denied(setDoc(doc(collection(admin, "news")), { ...base, title: "" }));
    await denied(setDoc(doc(collection(admin, "news")), { ...base, eventDate: "31/12/2026" }));
    await denied(setDoc(doc(collection(admin, "news")), { ...base, updatedBy: { uid: "altro", name: "x" } }));
    // In modifica la data di creazione non cambia (l'amministratore la riscrive com'era).
    await denied(setDoc(pub, { ...base, createdAt: Timestamp.fromMillis(0) }));
    const createdAt = (await getDoc(pub)).data().createdAt;
    await setDoc(pub, { ...base, createdAt, text: "Modificata" });

    // Il cameriere (e chi non ha un ruolo) non scrive.
    const { db: waiter, uid: wuid } = await as(TEST_WAITER);
    await denied(setDoc(doc(collection(waiter, "news")), { ...base, createdBy: { uid: wuid, name: "" }, updatedBy: { uid: wuid, name: "" } }));
    await denied(deleteDoc(doc(waiter, "news", pub.id)));
    expect((await getDoc(hidden)).exists()).toBe(true);

    // Chi visita il sito: solo le pubblicate, con la query che lo dice.
    const anon = anonymousDb();
    expect((await getDoc(doc(anon, "news", pub.id))).data().title).toBe(base.title);
    await denied(getDoc(doc(anon, "news", hidden.id)));
    await denied(getDocs(collection(anon, "news")));
    const { query, where } = await import("firebase/firestore");
    const list = await getDocs(query(collection(anon, "news"), where("published", "==", true)));
    expect(list.docs.map((d) => d.id)).toContain(pub.id);
    expect(list.docs.map((d) => d.id)).not.toContain(hidden.id);
    await denied(setDoc(doc(collection(anon, "news")), base));
  } finally {
    await deleteDoc(pub).catch(() => {});
    await deleteDoc(hidden).catch(() => {});
  }
});

test("note per la sala: le legge, scrive, corregge ed elimina tutto il personale con i campi previsti, nessun altro", async () => {
  const { db: waiter, uid } = await as(TEST_WAITER);
  const by = { uid, name: "Cameriere" };
  // Scaduta l'altro ieri: non compare sulle pagine degli altri test in corso.
  const base = {
    text: "Regole note", showUntil: serviceDay(Date.now() - 2 * 24 * 3600_000),
    createdAt: serverTimestamp(), createdBy: by, updatedAt: serverTimestamp(), updatedBy: by,
  };
  const ref = doc(collection(waiter, "staffNotes"));
  const other = () => doc(collection(waiter, "staffNotes"));
  try {
    await setDoc(ref, base);
    await denied(setDoc(other(), { ...base, text: "" }));
    await denied(setDoc(other(), { ...base, text: "x".repeat(501) }));
    await denied(setDoc(other(), { ...base, extra: 1 }));
    await denied(setDoc(other(), { ...base, showUntil: "domani" }));
    await denied(setDoc(other(), { ...base, createdBy: { uid: "altro", name: "x" } }));
    await denied(setDoc(other(), { ...base, updatedBy: { uid: "altro", name: "x" } }));

    // Un collega la corregge a suo nome; chi l'ha creata resta scritto.
    const { db: admin, uid: adminUid } = await as(TEST_ADMIN);
    const adminBy = { uid: adminUid, name: "Admin" };
    await updateDoc(doc(admin, "staffNotes", ref.id), { text: "Corretta", updatedAt: serverTimestamp(), updatedBy: adminBy });
    await denied(updateDoc(doc(admin, "staffNotes", ref.id), { createdBy: adminBy, updatedAt: serverTimestamp(), updatedBy: adminBy }));

    const { db: stranger } = await as(TEST_NO_ROLE);
    for (const db of [stranger, anonymousDb()]) {
      await denied(getDocs(collection(db, "staffNotes")));
      await denied(deleteDoc(doc(db, "staffNotes", ref.id)));
      await denied(setDoc(doc(collection(db, "staffNotes")), base));
    }
    await deleteDoc(doc(admin, "staffNotes", ref.id));
    expect((await getDoc(ref)).exists()).toBe(false);
  } finally {
    await deleteDoc(ref).catch(() => {});
  }
});

test("conferme dei documenti legali: ognuno scrive solo la propria, con l'ora del server; nessuno le cambia o le toglie", async () => {
  const waiter = await as(TEST_WAITER);
  const admin = await as(TEST_ADMIN);
  const version = `t${Date.now()}`.slice(0, 20);
  const valid = { uid: waiter.uid, name: "Cameriere di test", document: "terms", version, textHash: "a".repeat(64), acceptedAt: serverTimestamp() };
  const ref = doc(waiter.db, "legalAcceptances", `${waiter.uid}_terms_${version}`);

  await denied(setDoc(ref, { ...valid, acceptedAt: Timestamp.fromMillis(Date.now() - 86_400_000) })); // retrodatata
  await denied(setDoc(ref, { ...valid, ip: "127.0.0.1" })); // niente dati in più
  await denied(setDoc(doc(waiter.db, "legalAcceptances", `altro-${version}`), valid)); // id libero
  // Nemmeno un amministratore conferma al posto di un altro.
  await denied(setDoc(doc(admin.db, "legalAcceptances", ref.id), valid));

  await setDoc(ref, valid);
  await denied(updateDoc(ref, { version: "2" }));
  await denied(deleteDoc(ref));
  await denied(deleteDoc(doc(admin.db, "legalAcceptances", ref.id)));
  // L'elenco completo lo legge solo chi amministra.
  await denied(getDocs(collection(waiter.db, "legalAcceptances")));
  expect((await getDocs(collection(admin.db, "legalAcceptances"))).size).toBeGreaterThan(0);
});

test("video visti: li scrive solo la persona; li legge lei e chi amministra, non un collega", async () => {
  const waiter = await as(TEST_WAITER);
  const admin = await as(TEST_ADMIN);
  const mine = doc(waiter.db, "onboarding", waiter.uid);
  await setDoc(mine, { welcomed: true }, { merge: true });
  expect((await getDoc(mine)).data().welcomed).toBe(true);
  await denied(setDoc(mine, { role: "admin" }, { merge: true }));
  expect((await getDoc(doc(admin.db, "onboarding", waiter.uid))).data().welcomed).toBe(true);
  expect((await getDocs(collection(admin.db, "onboarding"))).size).toBeGreaterThan(0);
  await denied(getDoc(doc(waiter.db, "onboarding", admin.uid)));
  await denied(getDocs(collection(waiter.db, "onboarding")));
  await denied(deleteDoc(mine));
  await denied(setDoc(doc(admin.db, "onboarding", waiter.uid), { welcomed: false }));
});

test("assistente dei clienti: legge solo prenotazioni e le sue impostazioni, lascia solo richieste nuove, non decide", async () => {
  const bot = await assistantDb();
  const { db: waiter, uid } = await as(TEST_WAITER);
  const { db: admin } = await as(TEST_ADMIN);
  const { db: stranger } = await as(TEST_NO_ROLE);
  const name = `Regole assistente ${Date.now()}`;
  const request = (more) => ({
    ...buildCustomerRequest({ kind: "booking", channel: "whatsapp", name, phone: "3331234567", date: "2027-01-02", time: "20:30", covers: { adults: 2, children: 0 } }, { serverTime: serverTimestamp(), expireAt: Timestamp.fromMillis(Date.now() + 86400_000) }),
    ...more,
  });
  const newRef = (db) => doc(collection(db, "customerRequests"));
  try {
    const mine = newRef(bot);
    await setDoc(mine, request());
    await getDocs(collection(bot, "reservations"));
    await getDoc(doc(bot, "config", "customerAssistant"));
    for (const c of ["orders", "staff", "customerRequests", "printJobs", "staffNotes"]) await denied(getDocs(collection(bot, c)));
    await denied(getDoc(doc(bot, "menuCosts", "data")));
    await denied(setDoc(doc(bot, "menu", "data"), { categories: [] }));
    await denied(setDoc(doc(collection(bot, "reservations")), { name, date: "2027-01-02", status: "confirmed" }));
    await denied(updateDoc(doc(bot, "customerRequests", mine.id), { status: "accepted" }));
    // Niente già accettato, niente senza scadenza, niente campi in più, niente testi enormi.
    for (const wrong of [{ status: "accepted" }, { expireAt: null }, { extra: 1 }, { notes: "x".repeat(501) }, { test: true }, { kind: "altro" }]) await denied(setDoc(newRef(bot), request(wrong)));

    // Il personale: solo richieste di prova; decide, ma non riscrive ciò che ha chiesto il cliente.
    await denied(setDoc(newRef(waiter), request()));
    await setDoc(newRef(waiter), request({ test: true }));
    const by = { uid, name: "Cameriere" };
    await denied(updateDoc(doc(waiter, "customerRequests", mine.id), { status: "accepted", handledBy: by, name: "Altro" }));
    await denied(updateDoc(doc(waiter, "customerRequests", mine.id), { status: "accepted", handledBy: { uid: "un-altro", name: "X" } }));
    await updateDoc(doc(waiter, "customerRequests", mine.id), { status: "refused", handledBy: by, handledAt: serverTimestamp() });
    await denied(deleteDoc(doc(waiter, "customerRequests", mine.id)));

    await denied(getDocs(collection(stranger, "customerRequests")));
    await denied(setDoc(newRef(stranger), request()));
    await denied(setDoc(newRef(anonymousDb()), request()));

    const config = normalizeCustomerAssistant(null);
    await denied(setDoc(doc(waiter, "config", "customerAssistant"), config));
    await denied(setDoc(doc(bot, "config", "customerAssistant"), config));
    await denied(setDoc(doc(admin, "config", "customerAssistant"), { ...config, altro: 1 }));
  } finally {
    await deleteRequestsByName(name);
  }
});

test("audit hardening: un cameriere non modifica menu/data, menuCosts/data, staff né comande già chiuse", async () => {
  expect(canManageStaff("owner", "assistant")).toBe(false);
  expect(canManageStaff("admin", "assistant")).toBe(false);
  const { db: waiterDb, uid: waiterUid } = await as(TEST_WAITER);
  const { db: adminDb } = await as(TEST_ADMIN);
  await denied(updateDoc(doc(waiterDb, "menu", "data"), { restaurantName: "Riscritto" }));
  await denied(setDoc(doc(waiterDb, "menuCosts", "data"), { x: "1,00" }, { merge: true }));
  await denied(updateDoc(doc(waiterDb, "staff", waiterUid), { allowed: ["menu.edit", "staff.accounts"] }));
  const closed = doc(waiterDb, "orders", `rules-closed-${Date.now()}`);
  await setDoc(closed, { status: "closed", tableNumber: 99, items: [], closedAt: serverTimestamp(), openedAt: serverTimestamp() });
  try {
    await denied(updateDoc(closed, { items: [{ lineId: "l1", name: "Falso", price: "0,00", quantity: 1 }] }));
    await updateDoc(closed, { receipt: { printedAt: serverTimestamp() } });
  } finally {
    await deleteDoc(doc(adminDb, "orders", closed.id));
  }
});
