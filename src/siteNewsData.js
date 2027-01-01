// Novità sul sito (collezione news, docs/data-model.md): lettura e scrittura
// dall'area staff (MenuSettings.jsx > Novità sul sito). Le regole su cosa è
// valido e cosa è visibile stanno in src/core/siteNews.js, le stesse che usano
// l'assistente (bot/plugin.js) e la landing (landing/src/scripts/news.js).
// Scrivono il proprietario e gli amministratori (firestore.rules).
import { collection, deleteDoc, doc, getDoc, limit, onSnapshot, query, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";
import { db } from "./firebase-db";
import { auth } from "./firebase-auth";
import { buildNewsDoc, normalizeNews } from "./core/siteNews";

export function subscribeSiteNews(onChange, onError) {
  return onSnapshot(query(collection(db, "news"), limit(100)), (snap) => onChange(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), onError);
}

async function currentAuthor() {
  const user = auth.currentUser;
  if (!user) throw Object.assign(new Error("Accesso scaduto: rientra e riprova."), { code: "unauthenticated" });
  const staff = await getDoc(doc(db, "staff", user.uid));
  return { uid: user.uid, name: staff.exists() ? staff.data().name || "" : "" };
}

/**
 * Salva una novità: nuova se `existing` manca, altrimenti ne aggiorna i campi
 * (chi e quando l'ha creata restano). Lancia un Error con `errors` se i campi non vanno.
 * Restituisce l'id.
 */
export async function saveSiteNews(input, existing = null) {
  const { values, errors } = normalizeNews(input);
  if (errors.length) throw Object.assign(new Error(errors[0]), { errors });
  const author = await currentAuthor();
  const ref = existing ? doc(db, "news", existing.id) : doc(collection(db, "news"));
  const data = buildNewsDoc(values, author, serverTimestamp());
  if (!existing) await setDoc(ref, data);
  else {
    // In modifica non si toccano chi e quando l'ha creata: subito dopo il
    // salvataggio l'elenco può avere ancora createdAt in attesa del server,
    // e riscriverlo lo cambierebbe (le regole lo rifiutano).
    const { createdAt: _createdAt, createdBy: _createdBy, ...changes } = data;
    await updateDoc(ref, changes);
  }
  return ref.id;
}

export function deleteSiteNews(id) {
  return deleteDoc(doc(db, "news", id));
}

// Il giorno di oggi nel fuso del locale (AAAA-MM-GG), come la landing e il bot.
export function todayInRome(now = new Date()) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" }).format(now);
}
