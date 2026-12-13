// Novità sul sito (collezione news, src/core/siteNews.js) sull'emulatore:
// lettura e pulizia di quelle create dai test (per prefisso del titolo).
import { collection, getDocs, deleteDoc } from "firebase/firestore";
import { adminDb } from "./emulatorApp.js";

export async function findNewsByTitle(title) {
  const db = await adminDb();
  const snap = await getDocs(collection(db, "news"));
  const d = snap.docs.find((x) => x.data().title === title);
  return d ? { id: d.id, ...d.data() } : null;
}

// Best-effort, come firestore-cleanup.js: non deve mai far fallire un test.
export async function deleteNewsByTitlePrefix(prefix) {
  try {
    const db = await adminDb();
    const snap = await getDocs(collection(db, "news"));
    await Promise.all(snap.docs.filter((d) => String(d.data().title || "").startsWith(prefix)).map((d) => deleteDoc(d.ref)));
  } catch (err) {
    console.warn("[test] pulizia novità non riuscita:", err?.message);
  }
}
