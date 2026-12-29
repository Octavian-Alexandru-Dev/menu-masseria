// Gli altri menù (menus/{id}) sull'emulatore, letti e scritti come un altro dispositivo.
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc } from "firebase/firestore";
import { adminDb } from "./emulatorApp.js";

export const savedMenu = async (id) => (await getDoc(doc(await adminDb(), "menus", id))).data();
export const saveMenu = async (id, menu) => setDoc(doc(await adminDb(), "menus", id), { fixedPrice: "", included: "", categories: [], ...menu });
export const savedPlan = async () => (await getDoc(doc(await adminDb(), "menu", "data"))).data().menuPlan;
export const setPlan = async (menuPlan) => updateDoc(doc(await adminDb(), "menu", "data"), { menuPlan });

/** Come prima dei test: solo il principale, senza programma. */
export async function resetMenus() {
  const db = await adminDb();
  await setPlan({ now: null, days: {} });
  await Promise.all((await getDocs(collection(db, "menus"))).docs.map((d) => deleteDoc(d.ref)));
}
