// Strumenti del menù e cassa per l'assistente (interfaccia comune v1.1,
// Automation-BOT/contract/README.md).
//
// Questo file è dell'app, non del bot: chi cambia l'app aggiorna qui gli
// strumenti nello stesso commit. Stesse regole del plugin di HACCP:
// nessun import di Firebase o React (solo `ctx.db`, Firestore REST con il
// token della persona, quindi valgono firestore.rules), logica condivisa in
// src/core/, nessuna scrittura diretta (solo bozze da confermare).
import manifest from "./menu.manifest.json" with { type: "json" };
import publicManifest from "./public.manifest.json" with { type: "json" };
import { isAnswering, normalizeCustomerAssistant } from "../src/core/customerAssistant.js";
import { buildCustomerRequest, REQUEST_RETENTION_DAYS, requestReply } from "../src/core/customerRequests.js";
import { publicTools } from "./tools/public.js";
import { newsOnSite } from "../src/core/siteNews.js";
import { newsPublic, newsTools } from "./tools/news.js";
import { menuTools } from "./tools/menu.js";
import { reservationsTools } from "./tools/reservations.js";
import { reservationChangeTools } from "./tools/reservationChanges.js";
import { tablesTools } from "./tools/tables.js";
import { salesTools } from "./tools/sales.js";
import { reports } from "./reports.js";
import { can, canManageStaff } from "../src/core/permissions.js";

const handlers = { ...newsTools, ...menuTools, ...reservationsTools, ...reservationChangeTools, ...tablesTools, ...salesTools };

// Ruolo e nome dal documento staff/{uid} (useStaffSession in staffSession.js).
async function identify({ db, uid, email }) {
  const staff = await db.get(`staff/${uid}`);
  if (!staff?.role || !manifest.roles.includes(staff.role)) return null;
  return { role: staff.role, name: staff.name || staff.username || email || "" };
}

// Dati pubblici (GET /api/pubblico/menu/<nome> sul Worker dell'assistente,
// senza account): le novità da mostrare oggi sul sito, solo campi pubblici.
// La query rispetta firestore.rules (chi non è collegato legge solo le
// pubblicate).
const feeds = {
  async novita({ db, clock }) {
    const published = await db.query("news", { where: [["published", "==", true]], limit: 50 });
    return { oggi: clock.today, novita: newsOnSite(published, clock.today).map(newsPublic) };
  },
};

// Il profilo che parla con i clienti (tools/public.js): fuori da manifest e
// handlers, così gli strumenti del personale e quelli dei clienti non si
// mescolano mai. Chi risponde sui canali (Automation-BOT/src/channels) usa solo questo.
const customers = {
  manifest: publicManifest,
  handlers: publicTools,
  /** L'account dell'assistente ha il ruolo giusto? (mai uno del personale) */
  identify: async ({ db, uid }) => (await db.get(`staff/${uid}`))?.role === publicManifest.role,
  config: async ({ db }) => normalizeCustomerAssistant(await db.get("config/customerAssistant")),
  isAnswering,
  /** Nome del locale e la risposta a una richiesta già decisa. */
  name: async ({ db }) => (await db.get("menu/data"))?.restaurantName || "",
  request: ({ db, id }) => db.get(`customerRequests/${id}`),
  replyTo: requestReply,
  /** Un messaggio arrivato quando l'assistente non risponde: al personale, senza modello. */
  leaveMessage: ({ db, clock, channel, contact, name, text }) => db.commit(db.encodeWrites([{
    op: "create", path: `customerRequests/${db.newId()}`,
    data: buildCustomerRequest({ kind: "message", channel, name: name || contact, phone: contact, notes: text }, { serverTime: db.SERVER_TIME, expireAt: new Date(clock.now.getTime() + REQUEST_RETENTION_DAYS * 86400_000) }),
  }])),
};

// Chi lavora qui, per gli account comuni alle app (Automation-BOT/src/account):
// chi comanda su chi lo decidono le stesse regole dell'app.
const people = {
  state: async ({ db, uid }) => ({ mustChangePassword: (await db.get(`staff/${uid}`))?.mustChangePassword === true }),
  canManage: async ({ db, uid, target }) => {
    const [me, other] = await Promise.all([db.get(`staff/${uid}`), db.get(`staff/${target}`)]);
    return Boolean(other) && can(me, "staff.accounts") && canManageStaff(me.role, other.role);
  },
};

export default { manifest, handlers, identify, feeds, public: customers, people, reports };
