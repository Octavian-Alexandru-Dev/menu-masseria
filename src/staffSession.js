// The staff session: who is signed in and with which role (staff/{uid}, see
// docs/comande-camerieri.md, §3), signing in, signing out. The screens are in
// staff-shared.jsx.
import { useState, useEffect } from "react";
import { auth, signInWithEmailAndPassword, signOut, onAuthStateChanged } from "./firebase-auth";
import { confirmAction } from "./confirmDialog";
import { getDesktopBridge } from "./desktop";
import { getLastStaffAccount, rememberStaffAccount, forgetLastStaffAccount, rememberStaffPassword, loadStaffPassword, forgetStaffPassword } from "./lastStaffAccount";
import { subscribeStaffMember } from "./staffData";
import { loginEmail, loginName } from "./staffUsername";
import { leaveSharedAccess } from "./appAccess";

// Set by a deliberate, confirmed logout at the till: the login screen then
// waits for a tap on "Accedi come …" instead of signing straight back in
// (so another account can be used). Reset by reloading/restarting the
// client, which signs in automatically again.
let manualLogoutAtTill = false;
export const loggedOutOnPurpose = () => manualLogoutAtTill;

// A staff member's session state:
//  - "loading": don't know yet whether they're authenticated / don't know their role yet
//  - "signed-out": no authenticated user
//  - "no-role": authenticated, but no staff/{uid} document with a valid role
//  - "ready": authenticated and with an assigned role
export function useStaffSession() {
  const [fbUser, setFbUser] = useState(undefined); // undefined = not known yet
  const [staffDoc, setStaffDoc] = useState(undefined);

  useEffect(() => onAuthStateChanged(auth, (u) => setFbUser(u || null)), []);

  useEffect(() => {
    if (!fbUser) {
      setStaffDoc(undefined);
      return undefined;
    }
    return subscribeStaffMember(fbUser.uid, (data) => {
      // Suggested again on the login screen after a logout ("Rientra come …").
      if (data?.role) rememberStaffAccount(fbUser.email, data.name);
      setStaffDoc(data);
    });
  }, [fbUser]);

  if (fbUser === undefined) return { status: "loading" };
  if (fbUser === null) return { status: "signed-out" };
  if (staffDoc === undefined) return { status: "loading" };
  if (!staffDoc || !staffDoc.role) return { status: "no-role", user: fbUser };
  return { status: "ready", user: fbUser, role: staffDoc.role, member: staffDoc, name: staffDoc.name || loginName(fbUser.email) };
}

const WRONG_CREDENTIALS = new Set(["auth/invalid-credential", "auth/wrong-password", "auth/user-not-found"]);

export function signInErrorMessage(code) {
  if (WRONG_CREDENTIALS.has(code)) return "Nome utente o password non corretti.";
  if (code === "auth/invalid-email") return "Nome utente non valido.";
  if (code === "auth/too-many-requests") return "Troppi tentativi. Riprova tra qualche minuto.";
  return "Accesso non riuscito. Riprova.";
}

// Sign-in used by both login screens (StaffLoginScreen, Admin.jsx's
// AdminLogin), with a username or an email (staffUsername.js). Returns null on success, the Firebase error code otherwise
// (the message is already shown). remember: keep the account (and the
// password, encrypted — lastStaffAccount.js) for "Rientra come …".
export async function staffSignIn(email, password, { remember = true } = {}) {
  const cred = await signInWithEmailAndPassword(auth, loginEmail(email), password);
  if (remember) {
    rememberStaffAccount(cred.user.email);
    await rememberStaffPassword(cred.user.email, password);
  }
  return cred;
}

// "Rientra come …" on a login screen: the last account that signed in on
// this device. use() signs straight back in with the remembered password;
// without one (never stored, or it changed since) it fills in the username and
// moves to the password field.
export function useLastStaffAccount({ signIn, setEmail, setError, passRef }) {
  const [account, setAccount] = useState(getLastStaffAccount);
  const use = async () => {
    const password = await loadStaffPassword(account.email);
    if (password) {
      const code = await signIn(account.email, password);
      if (!code) return;
      if (!WRONG_CREDENTIALS.has(code)) return; // e.g. offline: the error is shown, tap again later
      await forgetStaffPassword();
      setError("La password di questo account è cambiata: inseriscila di nuovo.");
    } else {
      setError("");
    }
    setEmail(loginName(account.email));
    passRef.current?.focus();
  };
  const forget = async () => {
    setEmail(""); // subito: dopo l'attesa cancellerebbe il nome che si sta già scrivendo
    await forgetLastStaffAccount();
    setAccount(null);
  };
  return { account, use, forget };
}

// At the till (client ≥ 1.4.0, whose settings window has its own "Esci
// dall'account") no "Esci" button is shown anywhere in the web app: logging
// out there is rare and deliberate, so it lives in the client's settings,
// out of the way of an accidental tap. Older clients keep the confirmed
// "Esci" below, otherwise they would have no way to log out at all.
export function logoutHiddenAtTill() {
  const bridge = getDesktopBridge();
  return Boolean(bridge && typeof bridge.onLogoutRequest === "function");
}

// Logout asked from the client's settings window (PrintStation.jsx listens
// for it): already confirmed there, so no dialog — and no automatic sign-in
// afterwards, the login screen offers "Accedi come …" instead.
export function tillLogout() {
  manualLogoutAtTill = true;
  return signOut(auth);
}

// Inside the till client a stray tap on "Esci" would leave the till logged
// out (and stop the print station): there it asks for confirmation first.
// On phones/browsers it logs out immediately, as before.
export async function staffLogout() {
  if (getDesktopBridge()) {
    const confirmed = await confirmAction({
      title: "Uscire dall'account?",
      message: "La cassa smetterà di stampare i preconti finché non si accede di nuovo.",
      confirmLabel: "Esci",
      danger: true,
    });
    if (!confirmed) return;
    manualLogoutAtTill = true;
  }
  await leaveSharedAccess(); // anche dalle altre app, su questo dispositivo
  return signOut(auth);
}
