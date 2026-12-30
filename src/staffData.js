// Staff accounts (staff/{uid}: name + role [+ username + email + allowed + denied
// + mustChangePassword, docs/personale.md]), see
// docs/comande-camerieri.md §3. Managed from the menu settings
// (StaffSection.jsx > Persone): a new person gets their Firebase Auth
// account (username + password, staffUsername.js) created right there, or a role is assigned to
// an account that already exists (its uid).
//
// Hierarchy: owner (only one, config/owner) > admin > waiter. Owner and
// admin can do the same things in the app; they differ in whom they can add
// or remove: only people of a lower rank than their own (the owner admins
// and waiters, an admin only waiters, a waiter nobody). Enforced by
// firestore.rules; the functions below only shape the UI after it.
import { collection, doc, setDoc, updateDoc, onSnapshot, writeBatch } from "firebase/firestore";
import { db } from "./firebase-db";
import { auth, createAuthAccount } from "./firebase-auth";
import { loginEmail, normalizeUsername } from "./staffUsername";

// Chi sviluppa l'app: può tutto quello che può un amministratore, e in più
// risponde alle segnalazioni e segue gli errori (docs/segnalazioni.md). Lo
// assegna solo il proprietario.
export const DEVELOPER_ROLE = "developer";

// The roles that can be assigned from Personale ("owner" can't: it is
// claimed once, then handed over — claimOwnership/transferOwnership).
export const STAFF_ROLES = [
  { value: "waiter", label: "Cameriere" },
  { value: "admin", label: "Amministratore" },
  { value: DEVELOPER_ROLE, label: "Sviluppatore" },
];
export const OWNER_ROLE = "owner";
// The account of the assistant that talks to customers (docs/canali-clienti.md):
// not a person, it can't enter the app; created in Impostazioni > Assistente clienti.
export const ASSISTANT_ROLE = "assistant";

const ROLE_RANK = { owner: 3, admin: 2, [DEVELOPER_ROLE]: 2, waiter: 1 };
// Old, unknown and non-person roles rank like a waiter: any admin can remove them.
export function roleRank(role) {
  return ROLE_RANK[role] || 1;
}

// Admin rights in the app (Menù, Statistiche, deleting for good…).
export function isAdminRole(role) {
  return role === "admin" || role === DEVELOPER_ROLE || role === OWNER_ROLE;
}

export function isStaffRole(role) {
  return role in ROLE_RANK;
}

// Roles `myRole` can give to someone.
export function assignableRoles(myRole) {
  if (!isAdminRole(myRole)) return [];
  return STAFF_ROLES.filter((r) => roleRank(r.value) < roleRank(myRole));
}

// Whether `myRole` can change or remove someone holding `targetRole`.
export function canManageStaff(myRole, targetRole) {
  return isAdminRole(myRole) && roleRank(targetRole) < roleRank(myRole);
}

// Firebase Auth's own minimum.
export const MIN_PASSWORD_LENGTH = 6;

// "kitchen": old role, the kitchen area was removed (printed tickets now).
export function staffRoleLabel(role) {
  if (role === OWNER_ROLE) return "Proprietario";
  if (role === ASSISTANT_ROLE) return "Assistente per i clienti";
  return STAFF_ROLES.find((r) => r.value === role)?.label || (role === "kitchen" ? "Cucina (ruolo non più usato)" : role || "nessun ruolo");
}

export function subscribeStaff(onChange, onError) {
  return onSnapshot(collection(db, "staff"), (snap) => onChange(snap.docs.map((d) => ({ uid: d.id, ...d.data() }))), onError);
}

export function saveStaffMember(uid, { name, role }) {
  return setDoc(doc(db, "staff", uid.trim()), { name: name.trim(), role });
}
/** Le differenze dal ruolo: { allowed, denied } (core/permissions.js). */
export const savePermissions = (uid, { allowed, denied }) => updateDoc(doc(db, "staff", uid), { allowed, denied });

// New account + role in one go; resolves with the new uid. `email` is the
// internal address standing for the username (how Firebase Auth knows it).
export function createStaffMember({ username, password, name, role }) {
  const email = loginEmail(username);
  return createAuthAccount(email, password, (uid) => setDoc(doc(db, "staff", uid), { name: name.trim(), role, username: normalizeUsername(username), email }));
}

// What identifies a member in the lists: username, else email, else uid.
export function staffLoginLabel(member) {
  return member.username || member.email || member.uid;
}

// Con l'accesso si cancella anche l'elenco dei video della guida visti, come
// promette l'informativa privacy (core/legalTexts.js).
export function removeStaffMember(uid) {
  const batch = writeBatch(db);
  batch.delete(doc(db, "staff", uid));
  batch.delete(doc(db, "onboarding", uid));
  return batch.commit();
}

// config/owner: { uid } of the owner, null while there is none (a project
// created before the role existed, until an admin claims it).
export function subscribeOwner(onChange, onError) {
  return onSnapshot(doc(db, "config", "owner"), (snap) => onChange(snap.exists() ? snap.data().uid || null : null), onError);
}

// No owner yet: the admin `uid` becomes the owner. Allowed only while
// config/owner doesn't exist, so it works once per project.
export function claimOwnership(uid) {
  const batch = writeBatch(db);
  batch.update(doc(db, "staff", uid), { role: OWNER_ROLE });
  batch.set(doc(db, "config", "owner"), { uid });
  return batch.commit();
}

// The owner hands the role over to an admin and becomes an admin.
export function transferOwnership(myUid, newOwnerUid) {
  const batch = writeBatch(db);
  batch.update(doc(db, "staff", newOwnerUid), { role: OWNER_ROLE });
  batch.update(doc(db, "staff", myUid), { role: "admin" });
  batch.set(doc(db, "config", "owner"), { uid: newOwnerUid });
  return batch.commit();
}

export function staffAccountErrorMessage(err) {
  switch (err?.code) {
    case "auth/email-already-in-use": return "Questo nome utente è già usato. Scegline un altro, o se è di una persona senza accesso aggiungila da «Account esistente».";
    case "auth/invalid-email": return "Nome utente non valido.";
    case "auth/weak-password": return `La password deve avere almeno ${MIN_PASSWORD_LENGTH} caratteri.`;
    case "auth/operation-not-allowed":
    case "auth/admin-restricted-operation": return "La creazione di account è disattivata nel progetto Firebase (Authentication → Impostazioni).";
    case "auth/network-request-failed": return "Nessuna connessione. Riprova.";
    case "permission-denied": return "Il tuo ruolo non permette di aggiungere o cambiare questa persona.";
    default: return "Salvataggio non riuscito. Verifica la connessione e riprova.";
  }
}

/** One member's document, or null: the role of who is signed in. */
export function subscribeStaffMember(uid, onChange) {
  return onSnapshot(doc(db, "staff", uid), (snap) => onChange(snap.exists() ? snap.data() : null));
}
export const currentStaffUid = () => auth.currentUser?.uid;
