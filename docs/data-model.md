# Data model (Firestore)

Firestore is schemaless — this document describes the shape the app's code
actually reads and writes, not an enforced schema. `firestore.rules` is the
only place access is actually constrained. For `orders` and `reservations`,
this is a condensed reference; [`comande-camerieri.md`](comande-camerieri.md)
and [`prenotazioni.md`](prenotazioni.md) are the full design docs (lifecycle,
rationale for each decision) and take precedence if this page and those
disagree.

## `menu/data` (single document)

The entire public menu. Public read, authenticated write
(`firestore.rules`). No dedicated data-layer module — read/written directly
by `MenuApp.jsx`.

| Field | Type | Notes |
|---|---|---|
| `restaurantName`, `tagline`, `location`, `footerNote` | string | |
| `theme` | string | One of the keys in `THEMES` (`src/shared.jsx`): `rustica`, `ciro`, `uliveto`, `minimal`, `bianco_terracotta`, `bianco_oliva`, `bianco_vino` (the last three: pure white background, card and photo frame, for dish photos without transparency). |
| `searchEnabled` | boolean | Missing/`true` = the dish search bar is shown; introduced after launch, so absence means "on". |
| `coperto` | `{ adults: string, children: string }` | Per-person cover charge, Italian-format price strings (e.g. `"2,50"`). |
| `quickDiscounts` | number[] | Percentages offered in the line editor; missing = `[10, 20, 50]` (`src/core/orderingOptions.js`). |
| `reservationSlots` | `{ lunch: { from, to }, dinner: { from, to }, stepMinutes }` | Times offered when booking (`"12:30"`; empty = no service); missing = defaults in `orderingOptions.js`. |
| `seatKinds` | `{ id, name, color, icon, stock? }[]` | Guest types for the chairs on the floor plan (high chair, vegetarian…); `color`/`icon` are keys of `SEAT_COLORS`/`SEAT_ICONS` in `src/core/seatKinds.js`. `stock` = how many the restaurant owns (only for `STOCK_ICONS`, e.g. high chairs; missing = not counted). Missing = `DEFAULT_SEAT_KINDS`; `[]` = none. |
| `preparations` | `{ id, name, adults, children, every }[]` | What the kitchen prepares per guest, totalled in the prospetto: `adults`/`children` pieces every `every` people, rounded up per party (`src/core/prospetto.js`). Missing = none. |
| `tablePlanning` | `{ auto, courses, numbers }` | Tables picked by the app for a booking (`src/core/tablePlanner.js`): `auto: false` = off, `courses` = dishes usually served to each guest, `numbers: false` = table numbers aren't put back in sequence when tables are joined. Missing = on, 3, on. |
| `menuPlan` | `{ now: { id, until } \| null, days: { [menuId]: { days, services } } }` | Which menu customers see (`src/core/menus.js`): `now` = chosen by hand (`until` a day key, or `""` = until changed), `days` = by itself every week (0 = Sunday, `lunch`/`dinner`). Missing = this one. |
| `categories` | array of Category (below) | Order in the array is display order. |
| `translations` | `{ [langCode]: Translation }` | `langCode` ∈ `en, es, de, fr` (see `LANGUAGES` in `shared.jsx`); no `it` key, Italian is the source data above. |
| `reviewLinks` | `{ google?: LinkEntry, tripadvisor?: LinkEntry }` | |
| `socialLinks` | `{ instagram?: LinkEntry, facebook?: LinkEntry, shop?: LinkEntry }` | |

**Category**: `{ id: string, name: string, subtitle: string, visible: boolean, quickNotes?: string, kind?: string, items: Item[] }`

**Item**: `{ id: string, name: string, price: string, description: string, tag?: string, image?: string, searchTags?: string, quickNotes?: string, visible: boolean, staffOnly: boolean, kitchenTicket?: boolean, repeatable?: boolean, kind?: string }`
— `repeatable`: shown in "Ripeti" once sent; missing = `false`.
— `kind` (category and item): what the dish is (`vino`, `primo`, `dolce`…, the
keys of `DISH_KINDS` in `src/core/dishKinds.js`), used for what to propose at
the table. The item's wins over its category's; missing/`""` on both = guessed
from the words of the names.
— `quickNotes` (category and item): the waiter's quick notes for the line
editor, comma-separated, `/` between alternatives (`"Al sangue / Ben cotta,
Senza glutine"`, see `src/quickNotes.js`).
`price` is an Italian-format string (`"12,50"`) or a free-text value like
`"SU RICHIESTA"` (rendered specially, see `renderPrice` in `ClientView.jsx`).
`staffOnly` items are never shown on the public menu but are orderable from
Waiter's "Fuori menù" section. `kitchenTicket` ("In comanda"): whether the
dish is printed on the kitchen ticket when an order is sent (see
`src/kitchenTicket.js`); **missing = `true`** (menus saved before the flag
keep printing everything), drinks are typically `false`. A new dish gets
its category's default (`false` only if no dish in the category is printed).

The menu editor (`TillMenu.jsx` + `MenuSettings.jsx`, the same screens on
the till and on phones) writes these fields one edit at a time
(`src/core/menuEdit.js`), applied in a Firestore transaction to the current
server document (`useMenu.js > patchMenu`). The assistant applies the same
edits (`menu_carta_prepara` in `bot/plugin.js`): one draft with every change,
written on confirmation as an update of only the changed top-level fields with
a precondition on the menu it read, plus `menuCosts/data` for internal costs. The only whole-document
write is restoring a JSON backup (`MenuApp.jsx > handleRestore`).

**Translation**: `{ restaurantName?, tagline?, footerNote?, categories: { [catId]: { name?, subtitle?, items: { [itemId]: { name?, description?, tag? } } } } }`
— every field is optional per-entry (falls back to the Italian source, see
`applyTranslation` in `shared.jsx`); a field is never left `undefined`
though (Firestore rejects nested `undefined`), it's `""` when there's
nothing to translate.

**LinkEntry**: `{ url: string, visible: boolean }`

## `menuHistory/{id}` (previous versions of the main menu)

The last 30 versions of `menu/data`, each one the menu *before* an edit
(`src/core/menuHistory.js`), written in the same transaction as the edit
(`menuData.js > writeMenu`). Edits less than 10 minutes after the latest version
share it; a restore always adds one. Only who can edit the menu reads or writes
them; nobody deletes.
- `index`: `{ entries: [{ slot, at (ms), reason: "edit" | "restore", dishes }] }`
- `v00`…`v29`: `{ json, at }`, the whole menu as JSON text. A new version takes the
  slot of the oldest, so nothing ever needs cleaning up.

Not recorded: the other menus (`menus/{id}`), the daily menu switch made by the
till's automations, and the assistant's edits by themselves (the next edit from the
app keeps the menu with them in it).

## `menus/{id}` (the other menus)

Sunday, workers' lunch… (`src/core/menus.js`, [`menu.md`](menu.md)). `menu/data`
stays the main one and holds the settings of all. The id is also its address
(`/m/{id}`) and never changes. Anyone can get one, only staff can list them, only an
admin can write.
- `name`, `categories`, `translations?`: same shape as `menu/data`; copied dishes
  keep their id, so costs and stats still match.
- `fixedPrice`: `"30,00"` per person, or `""`. With a fixed price a dish at `"0,00"`
  is included. `included`: what it covers, as text. `createdAt`.
- `coversIncluded`: true when the fixed price also covers the cover charge; it is copied
  onto the order line (`items[].coversIncluded`), each one removing one cover from the bill.

## `menuCosts/data` (single document)

Internal dish costs, used only to compute margin in the Stats dashboard.
Kept in a document separate from `menu/data` specifically because
Firestore has no field-level rules — this is the only way to keep it from
being visible in the public menu's network response. Authenticated
read/write only.

```
{ [menuItemId]: "3,50" }   // same price-string format as Item.price
```

No entry for an item means "no cost set" — Stats excludes those lines from
the margin instead of treating them as zero cost.

## `staff/{uid}` (one document per staff member)

Role assignment for a Firebase Auth user. The `uid` is the Firebase Auth
uid. Accounts are created from the app (Menù → Impostazioni → Personale →
"Nuovo account", `staffData.js` > `createStaffMember`) with a **username**,
not an email: Firebase Auth needs an email, so the username stands for
`{username}@staff.masseria.local`, an address that receives no mail and is
never shown (`src/staffUsername.js`; the login field takes a username, or
an email for the accounts that have a real one. Creation: a secondary Firebase
app creates the Auth account so the admin stays signed in, then the admin
writes this doc; if that write fails the new account is deleted again). A
role can also be given to an existing account by uid. Each user reads their
own doc, staff read all of them; writes follow the hierarchy below (see
"Trust boundary"). The very first admin of a new project is created by hand
in the Firebase console (GUIDA.md), and then claims the owner role from
Personale.

**Hierarchy** (`staffData.js`): `owner` (only one) > `admin` > `waiter`.
Owner and admin have the same rights in the app; they differ only in whom
they can add, change or remove — people of a lower rank than their own: the
owner admins and waiters, an admin only waiters, a waiter nobody. Nobody
removes the owner. The `owner` role is never assigned from the form: it is
claimed once (no owner yet, `claimOwnership`) or handed over by the owner to
an admin (`transferOwnership`, the owner becomes an admin), each time in one
batch with `config/owner`.

| Field | Type | Notes |
|---|---|---|
| `name` | string | Display name, shown as "Ciao, {name}" etc. |
| `username` | string? | Login username (lowercase letters, digits, `.`, `_`, `-`; 3–30), set when the account was created from the app; shown in the Personale list. Missing for older accounts and those added by uid. |
| `email` | string? | Firebase Auth email: the internal `{username}@staff.masseria.local` for accounts created with a username, a real email for older ones (shown in the list when there's no `username`). Missing for accounts added by uid. |
| `role` | string | `"owner"`, `"admin"` or `"waiter"`. `"kitchen"` is an old role: the kitchen area was removed (the kitchen works from printed tickets), such accounts get a message asking for a role change. Any other value (or a missing doc) is a valid state the UI handles explicitly (`useStaffSession` in `staff-shared.jsx`: `"no-role"` / an unrecognized role → "Accesso non consentito"). |

## `config/owner`

`{ uid: string }`: who the owner is (their `staff/{uid}.role` is
`"owner"`). Missing on a project created before the role existed, until an
admin claims it (Personale → "Diventa proprietario"). Created only by that
claim, then changed only by a handover; never deleted from the app. Read by
staff.

## `config/tillLock`

The till's PIN lock (`src/tillLockData.js`, `TillLock.jsx`), set from Menù
→ Impostazioni → Blocco cassa by an admin or the owner; read by staff (the
till's account may be a waiter). Missing = lock off.

| Field | Type | Notes |
|---|---|---|
| `enabled` | boolean | Lock on/off. |
| `pinHash` | string | SHA-256 (hex) of `"{pinSalt}:{pin}"`. The PIN (4–12 digits) is never stored. |
| `pinSalt` | string | Random, new at every PIN change. |
| `timeoutMinutes` | number | Minutes without touches before the till locks; `0` = never by itself. |
| `lockOnStart` | boolean | Locked when the till starts. A lock also survives a reload (`mdp.tillLocked` in the till's localStorage). |

## `config/haccpPrint` and `config/haccpPrintRun`

The till's HACCP status ticket (`src/haccpPrint.js`, `docs/stampa-scontrini.md`
§2.2), set from Menù → Impostazioni → Stampa stato HACCP by an admin or the
owner; read by staff (the print station schedules it). Missing = defaults:
on, every day but Monday (`[2,3,4,5,6,0]`), `11:30`.

| Field | Type | Notes |
|---|---|---|
| `enabled` | boolean | Automatic print on/off ("Stampa ora" always works). |
| `days` | number[] | Days of the week, `Date.getDay()` values (0 = Sunday). |
| `time` | string | `"HH:MM"`. |

`config/haccpPrintRun` `{ day: "YYYY-MM-DD", at: serverTimestamp }`: the
day already printed, booked in a transaction by the first till that gets
there, so it prints once a day even with several tills on.

Print jobs of `type: "haccp"` (`printJobs`) have no payload (`payload:
null`) and an `auto` flag; the station reads the HACCP registers (HACCP
collections in the same database, read-only role `cassa` in
`haccpStaff/{uid}`) when it prints.

## `config/printers`, `config/printSchedules` and `printRuns/{scheduleId}`

Set by an admin in Menù → Impostazioni → Stampanti / Stampe automatiche, read by
staff (`docs/stampa-scontrini.md` §2.3–2.4). Missing = only the till's printer,
no automatic print.

- `config/printers` `{ printers: [{ id, name, host, port, prints }] }`:
  `prints` = the `printJobs` types that come out there (`PRINT_KINDS` in
  `src/core/printers.js`); the till's own printer isn't listed (it's in the
  Windows client's settings) and gets everything else.
- `config/printSchedules` `{ schedules: [{ id, name, enabled, days, time,
  reports, tasks, printerId, since }] }`: `reports` = keys of `REPORTS`
  (`src/core/dailyReports.js`), `tasks` = the hand-written to-do list,
  `printerId` `""` = the till's, `since` (ms) = when days/time were chosen, so a
  time already past that day doesn't print at once.
- `printRuns/pulizia-dati`, same shape: last day the 30-day cleanup of guest data ran
  (`src/dataRetention.js`), so one device a day does it for the whole restaurant.
- `printRuns/{scheduleId}` `{ day: "YYYY-MM-DD", at }`: last day printed,
  written in the same transaction that queues the job (`auto-{id}-{day}`).

## `menuViews/{YYYY-MM-DD}` (one document per day)

Visits to the public menu, for Statistiche (`src/menuViews.js`,
`TillStats.jsx`). The document id is the visitor's local calendar day.

| Field | Type | Notes |
|---|---|---|
| `count` | number | Devices that opened the public menu that day. A device counts once a day (marker `mdp.menuViewDay` in its localStorage); staff devices (`mdp.lastStaffAccount` present) and the till client are never counted. |

No personal data. Written by anyone without an account, but the rules only
allow creating a day at `1` or adding exactly `1`, with no other field and
no delete; read by staff only. A determined visitor could still inflate it
one at a time: an indicator, not an accounting figure.

## `news/{id}` (site news: events, offers, notices)

Shown in the "In evidenza" section of the landing page (`landing/`), written
by the owner or an admin from Menù → Impostazioni → Novità sul sito
(`MenuSettings.jsx`, `src/siteNewsData.js`) or through the assistant
(`menu_novita_prepara`). Validation, visibility and order on the site:
`src/core/siteNews.js`, shared by the app, the assistant and the landing.
The landing never reads Firestore itself (no request to Google before
consent): it calls the assistant's Worker, `GET /api/pubblico/menu/novita`
(`feeds.novita` in `bot/plugin.js`, anonymous query `where published ==
true`, public fields only, cached 5 minutes).

| Field | Type | Notes |
|---|---|---|
| `kind` | `"event"` \| `"offer"` \| `"news"` | Serata (a dated evening: Christmas, New Year's Eve, Easter Monday…), Offerta, Avviso. |
| `title` | string | 1–80 characters. |
| `text` | string | Up to 400 characters, shown as written (line breaks kept). |
| `eventDate` | `"YYYY-MM-DD"` \| null | Only for `event` (required there). |
| `price` | string | Free text, up to 40 characters ("€ 70 a persona"); empty = not shown. |
| `showFrom` / `showUntil` | `"YYYY-MM-DD"` \| null | Visible on the site in that range (Rome time zone); `null` = no bound. An event without `showUntil` gets its `eventDate`. |
| `published` | boolean | `false` = kept in the list but not on the site. |
| `createdAt` / `createdBy` | timestamp / `{ uid, name }` | Set once; edits never rewrite them (rules check it). |
| `updatedAt` / `updatedBy` | timestamp / `{ uid, name }` | Server time and the caller's uid (rules check both). |
| `via`, `conversationId` | string \| null | `"assistente"` and the conversation when written by the assistant. |

The site shows at most 4 at a time: events first (nearest date first), then
offers and notices (most recent `showFrom` first).

## `staffNotes/{id}` (notes for the staff)

Free-text messages between colleagues ("Piatto del giorno: …"), shown at the
top of Tavoli and inside every table's order (`StaffNotes.jsx`,
`staffNotesData.js`, rules on what's valid and visible in
`src/core/staffNotes.js`). Any staff member reads, writes, edits and deletes
them; nobody else can read them.

| Field | Type | Notes |
|---|---|---|
| `text` | string | 1–500 characters, line breaks kept. |
| `showUntil` | `"YYYY-MM-DD"` \| null | Last service day it's shown ("Solo per oggi"; the service day ends at 5 a.m., Rome time); `null` = until deleted. |
| `createdAt` / `createdBy` | timestamp / `{ uid, name }` | Set once. |
| `updatedAt` / `updatedBy` | timestamp / `{ uid, name }` | Last edit: server time and the caller's uid (rules check both). |

Notes expired for more than 7 days are deleted by the first device that
opens the staff area.

## `legalAcceptances/{uid}_{document}_{version}` — conferme dei documenti legali

Una prova: si aggiunge e basta (`src/core/legal.js`, `docs/legale.md`).

| Campo | Tipo | Significato |
|---|---|---|
| `uid`, `name` | string | Chi ha confermato |
| `document` | string | `terms` o `privacy` |
| `version` | string | Versione del testo |
| `textHash` | string | SHA-256 del testo letto |
| `acceptedAt` | timestamp | Ora del server |

## `onboarding/{uid}` — video della guida già visti

Lo scrive solo la persona (`src/tutorialsData.js`); lo legge anche chi amministra
(Impostazioni › Formazione). `welcomed` (bool, benvenuto già chiuso) e `seen`
(mappa id del video → versione vista): niente orari. Si cancella togliendo
l'accesso (`removeStaffMember`).

## `config/floorPlan` and `floorDays/{YYYY-MM-DD}`

The dining room, in centimetres (`src/core/floorPlan.js`, rules of behaviour in
`docs/sala-piantina.md`). They only say **where tables are**, never who sits
there.

- `config/floorPlan` (staff read, admin write): `{ width, height, walls: [{x,y}],
  zones: [{name, to}], readFrom: "bottom"|"top", tables, furniture, benches, chairs }`. Table:
  `{ number, x, y, w, h, seats, max, sides, places, fixed }`,
  `sides` = two letters for the two long sides (`c` chairs — an old `b`, bench, reads as `c` —, `-`
  none), `places` = `[{x, y, mark?, empty?}]`, people put by hand around the table, from its
  top-left corner (`[]` = the usual seats; only set in `floorDays`); `mark` = which entry of the party's
  `guestMarks` sits there, `empty` = an empty chair; `fixed` = the chairs are exactly those in `places`. Furniture: `{ id, kind, name, x, y, w, h }`, `kind` in
  `FURNITURE_KINDS`. Bench (`src/core/benches.js`): `{ id, table, x, y, w, h, across, aside? }`; `table` = the standard
  number of the table it is hooked to (`x`, `y` from that table's corner, `across` = it was horizontal then) or `null`
  (`x`, `y` in the room); `aside` = put away, not drawn. `chairs` = how many chairs the restaurant owns (0 = not said). Missing document = no floor plan, only the table list.
- `floorDays/{day}` (all staff): `{ tables: { [number]: { x, y, w, h, sides, places, fixed, removed, from, named, use } },
  benches?: { [id]: bench }, updatedAt, updatedBy }`, only the tables and benches
  moved that day, merged one by one. `use`: what the table is for that day, a key of `TABLE_USES` (`cake`), `null` = guests. `removed`: not in the room that day. `from`: which standard
  table carries this number that day (itself, unless renumbered; `null` = nobody, its table got another number). `named`: the number was chosen by a person, the app never changes it. No document = standard room.

## `shifts`, `shiftClocks`, `rota`, `staffPay`

Staff hours (`src/core/shifts.js`, `docs/personale.md`).

- `shiftClocks/{uid}`: who is at work now, `{ uid, name, start, shift, source? }` (`shift` = id it will get in `shifts`; `source: "wifi"` = clocked in by itself, `src/core/arrival.js`: the person can delete it within 10 minutes; `source: "phone"` = a past start, at most 12 hours ago, proposed by the phone and confirmed by the person).
- `config/workplace`: `{ enabled }` (admins). `config/workplaceNetwork`: `{ v4?, v6?, at }`, code of the restaurant's network written by the till (`src/workplaceData.js`; keyed hash from the assistant's `GET /api/rete`, never the address).
- `shifts/{id}`: hours worked, `{ uid, name, day, month, start, end, breakMinutes, note, source: "clock"|"wifi"|"manual", updatedAt, updatedBy }`.
- `rota/{id}`: planned shifts, `{ uid, name, day, from: "18:00", to: "23:30" }`.
- `staffPay/{uid}`: `{ hourlyCents, updatedAt, updatedBy }`, only for who has `staff.pay`.
- `staff/{uid}` also holds `allowed`/`denied` (`src/core/permissions.js`: differences from the role), `mustChangePassword` and `inviteGoogle` (true on accounts created from the app since Google sign-in: the first access proposes linking it, `src/core/googleAccess.js`).

## `config/customerAssistant` and `customerRequests/{id}`

The assistant that answers customers (`docs/canali-clienti.md`).

- `config/customerAssistant` (`src/core/customerAssistant.js`): `enabled`,
  `channels { whatsapp, phone }`, `answer { when, from, to }`, `info` (what it
  may tell customers), `rules` (booking rules, `src/core/availability.js`),
  `limits`. Read by staff and by the assistant, written by admins.
- `customerRequests/{id}` (`src/core/customerRequests.js`): `kind`
  (`booking`/`cancel`/`message`), `channel`, `test`, `name`, `phone`, `date`,
  `time`, `covers`, `notes`, `large`, `status`
  (`new`/`accepted`/`refused`/`done`), `createdAt`, `expireAt` (30 days),
  `handledBy`, `handledAt`, `reservationId`, `notified`. Created only by the
  assistant (`staff/{uid}.role == "assistant"`), or by staff with `test: true`;
  staff decide, but can't change what the customer asked.

`menu/data.voiceCommands` (boolean, missing = on): the "speak" button on phones.

## `orders/{orderId}`

One document per table order. See `docs/comande-camerieri.md` §4.2 for the
full field list and lifecycle (open → closed/auto_closed, the receipt
sub-object, the 24h auto-close). Key points not to duplicate here:
- `tables`: every table of a joined group, `tableNumber` = the smallest one. Missing
  or not containing `tableNumber` (older documents and app versions) = just
  `tableNumber` (`tablesOf` in `src/core/tables.js`). Same on reservations,
  where both are empty until a table is assigned.
- `guestMarks?`: string[], one per person who has something to note: ids of `menu.seatKinds`
  joined by `+` (`"child+vegetarian"`, `src/core/seatKinds.js`). Written on the reservation or on the
  order, copied from one to the other when the party arrives. Missing = none.
- `menuId?`: the menu chosen for this table (`main` or a `menus` id). Missing = the one
  shown during the service the table was opened in (`orderMenuId`).
- `items[]` lines are a point-in-time snapshot of name/price/category/cost
  at send time — renaming a dish or changing its price later never changes
  historical orders or stats.
- A line's `price` is the price actually charged. When it was changed at
  the till (offered, discounted, custom — `TillSala.jsx`), the line also
  carries `originalPrice` (the menu price) and `priceNote` ("Offerto",
  "Sconto 20%", "Prezzo modificato", shown on the receipt); both `null`
  otherwise. Totals, receipts and stats need no special case.
- `closedAt: null` on an open order, set on close; combined with `status`,
  this is what both the realtime "open orders" listener and the paginated
  history query filter on.
- Orders are never deleted automatically (Stats read them), but 30 days after
  closing they lose every customer field (`core/retention.js`);
  admin-only manual deletion exists (Storico, `TillHistory.jsx`).

## `reservations/{id}`

One document per table reservation. See `docs/prenotazioni.md` §3 for the
full field list and status lifecycle (`confirmed → started`, or
`cancelled`/`no_show`; a reservation is saved already `confirmed`, and
`pending`/`rejected` only survive on older documents — `pending` counts as
`confirmed`, see `isBooked()`). Key point: `date` is stored as a local
`"YYYY-MM-DD"` string, not a Firestore `Timestamp` — see the note in
`reservationsData.js`'s `dateKey()` for why (avoids UTC/local timezone bugs
for date-range queries). `tablesAuto: true` + `tablesWhy: string[]` = tables
picked by the app, and why (`src/core/tablePlanner.js`): only these may be
moved to make room for another booking. Removed when a person picks the table.

## `printJobs/{id}`

Print queue for the thermal printer at the till — see
`docs/stampa-scontrini.md` for the full flow. `type`:

- `"receipt"`: one document per "Stampa" press; `payload` is a snapshot of
  the receipt (table label, lines with precomputed totals, cover charge,
  total), so what prints is what was on screen even if the order changes
  meanwhile (`buildReceiptPayload` in `printJobs.js`).
- `"kitchen"`: one document per "Invia comanda" that contains at least one
  dish flagged "In comanda"; `payload` (`buildKitchenTicketPayload` in
  `kitchenTicket.js`): `{ tableLabel, tableNumber, tableName, covers,
  timeLabel, waiterName, tableNotes, addition, groups: [{ categoryName,
  lines: [{ quantity, name, notes }] }] }` — no prices; `addition` = the
  table already had dishes for the kitchen. Written in the same batch as the
  order lines it prints (`sendOrderLinesWithKitchenTicket`), so the two
  can't come apart.

- `"prospetto"`: the kitchen summary of a service; `payload` from
  `buildProspettoPayload` (`src/core/prospetto.js`), `orderId: null`.
- `"room"`: the dining room drawn on the ticket; `payload` from
  `buildRoomPayload` (`src/core/roomPrint.js`), `orderId: null`.

- `"report"`: an automatic print (`src/core/printSchedules.js`); `payload`
  `{ name, reports, tasks }`, the till reads the data when it prints; `auto`:
  queued by the schedule, not by "Stampa ora".
- `"test"`: "Stampa di prova" of a registered printer, `payload: { name }`.

`printerId` (optional): the printer asked for; without it the one chosen for
that type. `printerName`: where it came out, when not the till's printer.

They all carry `orderId`. `status`: `pending` →
`printing` (claimed by a till client in a transaction, `claimedBy`) →
`printed` | `error` (`error` holds a readable message); `pending` jobs older
than 10 minutes become `expired` instead of printing. A retry puts the same
document back to `pending` (with a fresh `createdAt`). A kitchen ticket that
didn't print can be set to `dismissed` ("Ignora": the kitchen already has
those dishes). Kitchen tickets are looked up by `orderId` (each order screen
lists its unprinted ones) and by `status` (the table lists flag tables with
an `error` / `expired` / stuck `printing` ticket). The till prints queued
jobs in `createdAt` order. Jobs older than 7 days are deleted lazily by
the till client at startup — no TTL policy or scheduled job.

## Trust boundary (`firestore.rules`)

Being signed in is **not** enough: with email/password enabled anyone who
has the (public) web API key can create a Firebase Auth account — that's
also how the app creates staff accounts. So every collection requires
`isStaff()`: a `staff/{uid}` doc with a role in use (`owner` / `admin` / `waiter`;
the old `kitchen` role and unknown roles are out). `menu/data` is publicly
readable. `staff/{uid}`: own doc readable by its owner (even when missing:
that's how the UI detects "no role"), all docs readable by staff, writes by
rank (`rankOf`/`myRank`: you write or delete only docs whose current and new
role rank below yours; plus the owner claim and handover, which must update
`config/owner` in the same batch). `isAdmin()` (owner or admin) covers the
admin-only writes elsewhere. Cost: one extra read of the caller's `staff` doc per
request.

Beyond that there is no per-role enforcement in the rules: a waiter can
technically write anything an admin can except `staff/`; the finer
restrictions (a waiter can't access Stats or edit the menu) are enforced in
the UI only — a deliberate trade-off, all staff are trusted personnel.
`menuViews/{day}` is the one collection the public writes to (see above).
`news/{id}`: anyone reads the published ones (and may list only with
`where published == true`), staff read all, only the owner/admins write,
with the fields and formats above.
Covered by `tests/firestore-rules.spec.js`.

`staffNotes/{id}`: staff only, any role, with the fields and formats above.

## Entity relationships

```mermaid
erDiagram
    MENU_DATA ||--o{ CATEGORY : contains
    CATEGORY ||--o{ ITEM : contains
    ITEM ||--o| MENU_COSTS : "cost keyed by itemId"
    STAFF ||--o{ ORDERS : opens
    ORDERS ||--o{ ORDER_LINE : items
    ITEM ||--o{ ORDER_LINE : "snapshot at send time"
    RESERVATIONS |o--o| ORDERS : "startReservation sets orderId"
    STAFF ||--o{ RESERVATIONS : "confirms/rejects"
```

## `feedback/{id}`, `feedbackAudio/{id}` — segnalazioni del personale

`src/core/feedback.js`, `src/feedbackData.js`, spiegazione in `docs/segnalazioni.md`.

| Campo | Tipo | Significato |
|---|---|---|
| `kind` | string | `error`, `question`, `idea` |
| `text` | string | Fino a 1000 caratteri; vuoto se c'è solo la voce |
| `topic` | string | Una chiave di `src/core/topics.js`: proposta dall'app, corretta da chi sviluppa |
| `audioSeconds` | int | 0 = niente voce (o già cancellata) |
| `screen`, `device`, `version` | string | Da dove è partita |
| `status` | string | `new`, `doing`, `done`, `declined` |
| `reply` | string | La risposta |
| `roadmapId` | string \| null | La cosa di `roadmap.json` che la soddisfa: così si conta chi la chiede |
| `createdAt`, `updatedAt`, `createdBy` | timestamp, `{ uid, name }` | |

`feedbackAudio/{stesso id}`: `uid`, `type`, `data` (byte, fino a 900 KB), `createdAt`.

## `usage/{settimana}_{dispositivo}`, `config/usage` — tocchi sull'app

Somme di tutti, mai una persona (`src/core/usage.js`): `week` (il lunedì), `device` (`phone`,
`till`), `screens.{sezione}` = `{ touches: {pulsante: n}, seen: {pulsante: n}, cells: {c2r7: n},
empty: n }`, `updatedAt`. Solo se `config/usage.enabled`; si cancella dopo 26 settimane.

## `errorReports/{impronta}` — errori dell'app

Un documento per ogni errore diverso (`src/core/errorReports.js`): `kind` (`crash`,
`code`, `handled`), `message` e `stack` ripuliti, `place`, `count`, `days`
(`{ "AAAA-MM-GG": quante }`), `firstSeenAt`, `lastSeenAt`; dell'ultima volta
`screen`, `device`, `version`, `role`. `status` (`new`, `doing`, `fixed`), `statusAt`,
`statusBy`: «È tornato» e «Non si ripete più» si calcolano, non si salvano.

## `workLog/{AAAA-MM-GG}` — ore di lavoro sull'app

`src/core/workLog.js`. Misurati: `minutes` (persona, stima), `agentMinutes`,
`sessions`, `tokens` (`input`, `output`, `cache`), `crew` (il tempo di ogni agente:
`{ helper, minutes }`), `models` (token e `cost` in dollari di listino per modello),
`done` (titoli dei commit). `crew` e `models` mancano o sono `null` nelle giornate
caricate prima del 31/12/2026. `estimated`: ore stimate dai commit. Decisi da una persona: `billedMinutes`, `note`, `confirmed`.

`config/workBilling` (`src/core/workBilling.js`): `hourlyRate`, `euroPerDollar`,
`includeAi`, `shared`. Lo scrive chi sviluppa; chi amministra lo legge solo se `shared`.
