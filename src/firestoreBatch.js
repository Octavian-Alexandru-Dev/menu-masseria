import { writeBatch } from "firebase/firestore";
import { db } from "./firebase-db";

const BATCH_SIZE = 400; // Firestore ne accetta 500 per volta

/** Tante modifiche ({ ref, data }) a gruppi. */
export async function updateAll(changes) {
  for (let i = 0; i < changes.length; i += BATCH_SIZE) {
    const batch = writeBatch(db);
    for (const { ref, data } of changes.slice(i, i + BATCH_SIZE)) batch.update(ref, data);
    await batch.commit();
  }
}
