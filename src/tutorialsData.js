// Quali video della guida ha visto ognuno (onboarding/{uid}): segue la persona
// da un dispositivo all'altro. Lo scrive solo lei; lo legge anche chi amministra
// (Impostazioni > Formazione), come spiega l'informativa (docs/legale.md).
import { collection, doc, onSnapshot, setDoc } from "firebase/firestore";
import { db } from "./firebase-db";

const progressRef = (uid) => doc(db, "onboarding", uid);

/** onChange({ welcomed, seen }), solo quando il server ha risposto o c'è una copia sul dispositivo. */
export function subscribeProgress(uid, onChange, onError) {
  return onSnapshot(progressRef(uid), (snap) => {
    if (!snap.exists() && snap.metadata.fromCache) return; // senza rete non si sa: niente benvenuto a sproposito
    onChange({ welcomed: false, seen: {}, ...snap.data() });
  }, onError);
}

export const markWelcomed = (uid) => setDoc(progressRef(uid), { welcomed: true }, { merge: true });
export const markSeen = (uid, video) => setDoc(progressRef(uid), { seen: { [video.id]: video.version } }, { merge: true });

/** Il progresso di tutti, per uid (solo amministratori). */
export function subscribeAllProgress(onChange, onError) {
  return onSnapshot(collection(db, "onboarding"), (snap) => onChange(Object.fromEntries(snap.docs.map((d) => [d.id, d.data()]))), onError);
}
