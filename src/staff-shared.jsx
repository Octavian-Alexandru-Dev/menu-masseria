// The staff screens before the app: login, messages, loading (the session
// itself is in staffSession.js). Loaded only by the staff area (lazy-loaded in
// MenuApp.jsx), never by the public site.
import React, { useState, useEffect, useRef } from "react";
import { Lock, AlertCircle, LogOut, UserRound, LogIn, Power, KeyRound, Eye, EyeOff } from "lucide-react";
import { THEMES, FALLBACK_STYLE } from "./shared";
import { FONT, STATUS, TOUCH, TillButton, Field, tillInputStyle } from "./TillUi";
import { CardTitle, StaffCard } from "./StaffCard";
import ForgotPassword from "./account/ForgotPassword";
import { GoogleSignIn } from "./account/GoogleAccess";
import { googleAvailable } from "./googleAccessData";
import { getDesktopBridge } from "./desktop";
import { MY_AREA, areasFor } from "./areas";
import { AreaWaiting } from "./common/AppBars.jsx";
import { TOP_BAR_HEIGHT } from "./common/look.js";
import { canCloseTill, closeTill } from "./closeTill";
import { loginName } from "./staffUsername";
import { loggedOutOnPurpose, logoutHiddenAtTill, signInErrorMessage, staffSignIn, useLastStaffAccount } from "./staffSession";

export function StaffLoginScreen({ title, subtitle, theme }) {
  const t = THEMES[theme] || THEMES.minimal;
  const [email, setEmail] = useState("");
  const [pass, setPass] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false);
  // Till account saved in the Windows client (desktop-client/credentials.js):
  // automatic sign-in, plus a one-tap button after a deliberate logout.
  const [savedLogin, setSavedLogin] = useState(null);
  const passRef = useRef(null);

  // remember: false for the till's saved account, already kept (encrypted)
  // by the client itself.
  const signIn = async (emailValue, passValue, failurePrefix = "", remember = true) => {
    setError("");
    setBusy(true);
    try {
      await staffSignIn(emailValue, passValue, { remember });
      return null;
    } catch (err) {
      const code = (err && err.code) || "unknown";
      setError(failurePrefix + signInErrorMessage(code));
      return code;
    } finally {
      setBusy(false);
    }
  };
  // Last account that signed in here: "Rientra come …".
  const last = useLastStaffAccount({ signIn, setEmail, setError, passRef });
  const lastAccount = last.account;

  const submit = (e) => {
    e.preventDefault();
    signIn(email, pass);
  };

  // The till's saved account already has its own one-tap button.
  const showLastAccount = lastAccount && lastAccount.email !== savedLogin?.email;

  const signInSaved = () => signIn(savedLogin.email, savedLogin.password, "Accesso con l'account della cassa non riuscito (controlla le credenziali in Impostazioni): ", false);

  useEffect(() => {
    const bridge = getDesktopBridge();
    if (!bridge || typeof bridge.getSavedLogin !== "function") return;
    let cancelled = false;
    bridge.getSavedLogin().then((login) => {
      if (cancelled || !login?.email || !login?.password) return;
      setSavedLogin(login);
      if (!loggedOutOnPurpose()) {
        signIn(login.email, login.password, "Accesso automatico non riuscito (controlla le credenziali in Impostazioni): ", false);
      }
    }).catch((err) => console.error("[login] Credenziali della cassa non disponibili:", err));
    return () => { cancelled = true; };
  }, []);

  const input = tillInputStyle(t);
  if (forgot) return <StaffCard t={t}><ForgotPassword t={t} user={email} onBack={() => setForgot(false)} /></StaffCard>;
  return (
    <StaffCard t={t}>
      <form onSubmit={submit} style={{ display: "grid", gap: 16 }}>
        <CardTitle t={t} title={title} subtitle={subtitle} />

        {savedLogin && (
          <>
            <TillButton t={t} variant="primary" size={60} icon={LogIn} onClick={signInSaved} disabled={busy}>
              {busy ? "Accesso…" : `Accedi come ${loginName(savedLogin.email)}`}
            </TillButton>
            <div style={{ textAlign: "center", fontSize: 15, color: t.inkSoft }}>oppure con un altro account:</div>
          </>
        )}

        {showLastAccount && (
          <LastAccountSuggestion t={t} account={lastAccount} busy={busy} onUse={last.use} onForget={last.forget} />
        )}

        <Field t={t} label="Nome utente">
          <input
            type="text" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus={!showLastAccount}
            autoComplete="username" aria-label="Nome utente" autoCapitalize="off" autoCorrect="off" spellCheck={false} style={input}
          />
        </Field>
        <Field t={t} label="Password">
          <div style={{ position: "relative" }}>
            <input
              ref={passRef} type={showPass ? "text" : "password"} value={pass} onChange={(e) => setPass(e.target.value)}
              autoComplete="current-password" aria-label="Password" style={{ ...input, paddingRight: 52 }}
            />
            <button
              type="button"
              onClick={() => setShowPass((v) => !v)}
              aria-label={showPass ? "Nascondi password" : "Mostra password"}
              aria-pressed={showPass}
              className="mdp-btn"
              style={{
                position: "absolute", right: 2, top: "50%", transform: "translateY(-50%)",
                width: TOUCH, height: TOUCH, background: "none", border: "none", color: t.inkSoft,
                display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer",
              }}
            >
              {showPass ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
            </button>
          </div>
        </Field>

        {error && (
          <div role="alert" style={{ display: "flex", gap: 8, alignItems: "flex-start", color: STATUS.danger, fontSize: 15, fontWeight: 600, lineHeight: 1.4 }}>
            <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} /> {error}
          </div>
        )}

        <TillButton t={t} type="submit" variant="primary" size={56} icon={Lock} disabled={busy}>
          {busy ? "Accesso…" : "Accedi"}
        </TillButton>
        {googleAvailable() && <GoogleSignIn t={t} disabled={busy} />}
        {/* Alla cassa l'account è di tutti: la password la cambia chi amministra. */}
        {!getDesktopBridge() && <TillButton t={t} type="button" variant="ghost" icon={KeyRound} onClick={() => setForgot(true)}>Password dimenticata?</TillButton>}
      </form>
      {canCloseTill() && <TillButton t={t} variant="danger" size={56} icon={Power} onClick={() => closeTill()} style={{ width: "100%", marginTop: 24 }}>Chiudi programma</TillButton>}
    </StaffCard>
  );
}

// "Rientra come …" above the username/password fields (StaffLoginScreen and
// Gestione menù's login in Admin.jsx): the last account that signed in on
// this device. A tap fills in its username and moves to the password; "Non sei
// tu?" removes the suggestion (a shared phone or laptop).
export function LastAccountSuggestion({ t, account, busy, onUse, onForget }) {
  const login = loginName(account.email);
  const who = account.name && account.name !== account.email ? account.name : login;
  return (
    <div role="group" aria-label="Ultimo account usato" style={{ display: "grid", gap: 4 }}>
      <button type="button" onClick={onUse} disabled={busy} autoFocus className="mdp-btn" aria-label={`Rientra come ${who} (${login})`} style={{
        width: "100%", minHeight: 64, padding: "10px 14px", background: `${t.primary}10`, color: t.ink,
        border: `1.5px solid ${t.primary}`, borderRadius: 12, cursor: "pointer", fontFamily: FONT,
        display: "flex", alignItems: "center", gap: 12, textAlign: "left",
      }}>
        <UserRound size={24} color={t.primary} aria-hidden="true" style={{ flexShrink: 0 }} />
        <span style={{ minWidth: 0 }}>
          <span style={{ display: "block", fontSize: 17, fontWeight: 700 }}>{busy ? "Accesso…" : `Rientra come ${who}`}</span>
          {who !== login && (
            <span style={{ display: "block", fontSize: 14, color: t.inkSoft, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {login}
            </span>
          )}
        </span>
      </button>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <span style={{ fontSize: 14, color: t.inkSoft }}>oppure un altro account:</span>
        <button type="button" onClick={onForget} disabled={busy} className="mdp-btn" style={{
          minHeight: TOUCH, padding: "0 4px", background: "none", border: "none", fontFamily: FONT,
          color: t.inkSoft, fontSize: 15, textDecoration: "underline", cursor: "pointer",
        }}>
          Non sei tu?
        </button>
      </div>
    </div>
  );
}

export function StaffMessageScreen({ theme, title, message, onLogout }) {
  const t = THEMES[theme] || THEMES.minimal;
  return (
    <StaffCard t={t}>
      <div style={{ display: "grid", gap: 14, textAlign: "center", justifyItems: "center" }}>
        <AlertCircle size={34} color={STATUS.waiting} />
        <div style={{ fontSize: 22, fontWeight: 700 }}>{title}</div>
        <div style={{ fontSize: 16, color: t.inkSoft, lineHeight: 1.5 }}>{message}</div>
        {!logoutHiddenAtTill() && (
          <TillButton t={t} icon={LogOut} onClick={onLogout} style={{ width: "100%", marginTop: 6 }}>Esci</TillButton>
        )}
      </div>
    </StaffCard>
  );
}

export function StaffLoadingScreen({ theme }) {
  const bg = theme ? (THEMES[theme]?.bg || FALLBACK_STYLE.background) : FALLBACK_STYLE.background;
  const color = theme ? (THEMES[theme]?.ink || FALLBACK_STYLE.color) : FALLBACK_STYLE.color;
  return (
    <AreaWaiting areas={areasFor("")} current={MY_AREA}>
    <div role="status" style={{ minHeight: `calc(100dvh - ${TOP_BAR_HEIGHT}px)`, display: "flex", flexDirection: "column", gap: 14, alignItems: "center", justifyContent: "center", background: bg, color, fontFamily: FONT, fontSize: 17 }}>
      <style>{"@keyframes mdpStaffSpin { to { transform: rotate(360deg); } }"}</style>
      <span aria-hidden="true" style={{ width: 34, height: 34, borderRadius: "50%", border: `3px solid ${color}33`, borderTopColor: color, animation: "mdpStaffSpin .8s linear infinite" }} />
      Caricamento…
    </div>
    </AreaWaiting>
  );
}
