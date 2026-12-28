// Strumenti del menù e cassa per l'assistente (interfaccia comune v1.1,
// Automation-BOT/contract/README.md).
//
// Questo file è dell'app, non del bot: chi cambia l'app aggiorna qui gli
// strumenti nello stesso commit. Stesse regole del plugin di HACCP:
// nessun import di Firebase o React (solo `ctx.db`, Firestore REST con il
// token della persona, quindi valgono firestore.rules), logica condivisa in
// src/core/, nessuna scrittura diretta (solo bozze da confermare).
import manifest from "./menu.manifest.json" with { type: "json" };
import { newsOnSite } from "../src/core/siteNews.js";
import { newsPublic, newsTools } from "./tools/news.js";
import { menuTools } from "./tools/menu.js";
import { reservationsTools } from "./tools/reservations.js";
import { tablesTools } from "./tools/tables.js";
import { salesTools } from "./tools/sales.js";

const handlers = { ...newsTools, ...menuTools, ...reservationsTools, ...tablesTools, ...salesTools };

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

export default { manifest, handlers, identify, feeds };
