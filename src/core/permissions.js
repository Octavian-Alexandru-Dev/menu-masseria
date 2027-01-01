// Cosa può fare ognuno. Il ruolo dà i permessi di partenza; su ogni persona se
// ne possono aggiungere (`allowed`) o togliere (`denied`), e togliere vince
// sempre. Puro. Un permesso nuovo è una voce di PERMISSIONS; se protegge dei
// dati, la stessa chiave va controllata con can('…') in firestore.rules: qui si
// decide solo cosa si vede. Le regole, in parole: docs/personale.md.

// I ruoli, dal più alto. Vecchi, sconosciuti e di chi non è una persona valgono
// come un cameriere: li toglie qualsiasi amministratore.
const ROLE_RANK = { owner: 3, admin: 2, developer: 2, waiter: 1 };
export const roleRank = (role) => ROLE_RANK[role] || 1;
export const isStaffRole = (role) => Object.hasOwn(ROLE_RANK, role || "");
/** Può quello che può un amministratore (Menù, Statistiche, eliminare per sempre…). */
export const isAdminRole = (role) => isStaffRole(role) && roleRank(role) >= 2;
/** Chi ha `myRole` può cambiare o togliere chi ha `targetRole`? (mai l'account tecnico `assistant`) */
export const canManageStaff = (myRole, targetRole) => targetRole !== "assistant" && isAdminRole(myRole) && roleRank(targetRole) < roleRank(myRole);

export const AREAS = [
  { key: "room", label: "Tavoli e comande" },
  { key: "bookings", label: "Prenotazioni" },
  { key: "business", label: "Menù e incassi" },
  { key: "staff", label: "Personale" },
  { key: "app", label: "L'app" },
];

// roles: chi ce l'ha di solito (il proprietario tutti, sempre) ·
// only: si può dare solo a chi ha questo ruolo · needs: non ha senso senza un altro
export const PERMISSIONS = [
  { key: "tables.discount", area: "room", label: "Cambiare i prezzi", description: "Sconti, piatti offerti, prezzo scritto a mano", roles: ["admin", "waiter"] },
  { key: "tables.cancel", area: "room", label: "Cancellare un tavolo aperto", description: "La comanda sparisce senza entrare negli incassi", roles: ["admin", "waiter"] },
  { key: "bookings.view", area: "bookings", label: "Vedere le prenotazioni", description: "Calendario, nomi e telefoni", roles: ["admin", "waiter"] },
  { key: "bookings.delete", area: "bookings", label: "Eliminare una prenotazione", description: "Per sempre. Annullarla possono tutti", roles: ["admin"], needs: "bookings.view" },
  { key: "history.view", area: "business", label: "Vedere lo storico", description: "I conti già chiusi", roles: ["admin", "waiter"] },
  { key: "menu.edit", area: "business", label: "Cambiare il menù", description: "Piatti, prezzi e impostazioni", roles: ["admin"], only: "admin" },
  { key: "stats.view", area: "business", label: "Vedere le statistiche", description: "Incassi, piatti venduti, visite", roles: ["admin"] },
  { key: "staff.hours", area: "staff", label: "Vedere le ore di tutti", description: "Entrate, uscite e grafici. Le proprie le vede ognuno", roles: ["admin"] },
  { key: "staff.edit", area: "staff", label: "Fare i turni e correggere le ore", description: "Anche timbrare per un collega", roles: ["admin"], needs: "staff.hours" },
  { key: "staff.pay", area: "staff", label: "Vedere paghe e costi", description: "Quanto costa ogni persona", roles: ["admin"], needs: "staff.hours" },
  { key: "staff.accounts", area: "staff", label: "Gestire accessi e permessi", description: "Aggiungere persone, password, questi interruttori", roles: ["admin"], only: "admin" },
  { key: "app.view", area: "app", label: "Vedere come va l'app", description: "Errori, richieste, cosa arriverà e ore di lavoro", roles: ["admin"] },
];

// Combinazioni pronte: un tocco, poi si ritocca. Una nuova è una voce qui.
export const PROFILES = [
  { key: "role", label: "Come il ruolo", allowed: [], denied: [] },
  { key: "room", label: "Responsabile di sala", allowed: ["bookings.delete", "staff.hours", "staff.edit"], denied: [] },
  { key: "office", label: "Contabile", allowed: ["stats.view", "staff.hours", "staff.pay", "history.view"], denied: ["tables.discount", "tables.cancel"] },
  { key: "trainee", label: "In prova", allowed: [], denied: ["tables.discount", "tables.cancel", "history.view"] },
];

const byKey = new Map(PERMISSIONS.map((p) => [p.key, p]));
const list = (member, field) => (Array.isArray(member?.[field]) ? member[field] : []);
// Chi sviluppa l'app può tutto quello che può un amministratore.
const sameAs = (role) => (role === "developer" ? "admin" : role);
const byRole = (role, p) => role === "owner" || p.roles.includes(sameAs(role));
/** Si può dare a questa persona? (alcuni solo a un amministratore) */
export const grantable = (member, key) => { const p = byKey.get(key); return Boolean(p) && (!p.only || p.only === sameAs(member?.role) || member?.role === "owner"); };

/** member: staff/{uid} (role, allowed, denied). */
export function can(member, key) {
  const p = byKey.get(key);
  if (!p || !member?.role) return false;
  if (member.role === "owner") return true;
  if (list(member, "denied").includes(key) || !grantable(member, key)) return false;
  if (p.needs && !can(member, p.needs)) return false;
  return byRole(member.role, p) || list(member, "allowed").includes(key);
}

/** I campi da salvare dopo aver acceso o spento un permesso: solo le differenze dal ruolo. */
export function withPermission(member, key, on) {
  const p = byKey.get(key);
  const without = (field) => list(member, field).filter((k) => k !== key);
  const next = { allowed: without("allowed"), denied: without("denied") };
  if (on && !byRole(member.role, p)) next.allowed.push(key);
  if (!on && byRole(member.role, p)) next.denied.push(key);
  // Accenderlo serve a poco se manca quello da cui dipende: si accende anche lui.
  return on && p.needs && !can({ ...member, ...next }, p.needs) ? withPermission({ ...member, ...next }, p.needs, true) : next;
}

/** Un profilo per questa persona: solo quello che cambia davvero rispetto al suo ruolo. */
export const profileFields = (member, profile) => ({
  allowed: profile.allowed.filter((k) => grantable(member, k) && !byRole(member.role, byKey.get(k))),
  denied: profile.denied.filter((k) => byRole(member.role, byKey.get(k))),
});
const same = (a, b) => [...a].sort().join() === [...b].sort().join();
export const profileOf = (member) => PROFILES.find((p) => { const f = profileFields(member, p); return same(f.allowed, list(member, "allowed")) && same(f.denied, list(member, "denied")); })?.key || null;

/** Diverso da quello che il ruolo dà di solito? */
export const changedFromRole = (member, key) => can(member, key) !== can({ role: member.role }, key);

/** Quello che `me` può dare o togliere: mai qualcosa che è stato tolto a lui. */
export const canGrant = (me, member, key) => can(me, "staff.accounts") && can(me, key) && grantable(member, key);
