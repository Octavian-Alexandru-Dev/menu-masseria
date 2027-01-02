# Masseria della Piana — Digital Menu

A React + Firebase digital menu for a real restaurant (Masseria della Piana,
an agriturismo in Candidoni, RC): a public multi-language menu for
customers, plus a restricted staff area for menu management, digital order
taking (waiter/kitchen), table reservations, and sales statistics.

Built as freelance work and running in production — used daily by the
restaurant for the customer-facing menu and for internal order and
reservation management.

This README is the technical entry point for developers. For other
audiences:
- [`GUIDA.md`](GUIDA.md) (Italian) — non-technical setup guide for the
  restaurant owner, covering the real Firebase project, Cloudinary, and
  deployment.
- [`CLAUDE.md`](CLAUDE.md) — project conventions for AI coding agents
  (testing, deploy pipeline, concurrent-session etiquette).
- [`ROADMAP.md`](ROADMAP.md) (Italian) — backlog of planned improvements.
- [`docs/architecture.md`](docs/architecture.md) — module map and the
  reasoning behind the current architecture.
- [`docs/data-model.md`](docs/data-model.md) — the Firestore schema.
- [`docs/stampa-scontrini.md`](docs/stampa-scontrini.md) (Italian) — the
  Windows till client and receipt printing on the thermal printer.
- [`docs/comande-camerieri.md`](docs/comande-camerieri.md) and
  [`docs/prenotazioni.md`](docs/prenotazioni.md) (Italian) — detailed design
  docs for the order-taking and reservations features.
- [`docs/testing.md`](docs/testing.md) (Italian) — running the E2E tests
  (only the touched part while developing, the full suite at the end) and
  the rules that keep them deterministic.
- [`docs/ambiente-di-prova.md`](docs/ambiente-di-prova.md) (Italian) — the
  always-on staging copy on a home computer: latest `main`, demo data, local
  emulator (`npm run prova`).

## Live demo

- **Public menu:** [menu.masseria-della-piana.it](https://menu.masseria-della-piana.it/)
- **Restaurant landing page:** [masseria-della-piana.it](https://www.masseria-della-piana.it/)

These are the real production environments. Staff-only areas (order
taking, kitchen, reservations, admin) require staff credentials and aren't
publicly accessible — to try them without access to the real project, see
[Try it locally](#try-it-locally-no-real-credentials-needed) below.

## What the till looks like

<details>
<summary>Show the till client in action (4 GIFs)</summary>

Recorded against the local emulator with demo data (`npm run demo:gifs`,
see [`demo/README.md`](demo/README.md)); the orange circles mark each tap.

**Tables and order:** floor grid, new table from the on-screen keypad, dish
tiles by category, a note on a line from the side panel, send to the kitchen.

![Till: tables grid, keypad, dish tiles, sending the order](docs/demo/cassa-comanda.gif)

**Bill:** a 20% discount on one line, the pre-bill printed at the till,
closing the table, the history with reprint.

![Till: discount, printed pre-bill, closing, history](docs/demo/cassa-conto.gif)

**Reservations:** times picked with a tap, saved already confirmed, then a
reservation started straight into its table.

![Till: reservations calendar, new reservation, starting a table](docs/demo/cassa-prenotazioni.gif)

**Admin at the till:** statistics with period comparison, menu management.

![Till: statistics and menu management](docs/demo/cassa-statistiche-menu.gif)

</details>

## Windows till client — download

**[⬇ Download Masseria-Cassa-Setup.exe](https://www.masseria-della-piana.it/download/cassa/)**
(Windows 10/11, 64-bit — always the latest release)

The till client (`desktop-client/`, Electron) wraps the same staff web app
in a fullscreen window for the 12" touch terminal at the till, and prints
receipts sent from any staff device (waiters' phones included) directly on
the thermal printer. The UI is loaded from the live site, so a normal
hosting deploy updates the till too — a new installer is only needed when
the client itself changes, and from 1.1.0 the client installs those by
itself (electron-updater, from GitHub Releases), so the link above is only
needed for a first install. The installer isn't code-signed: Edge may block
the download (*⋯ → Keep → Keep anyway*) and on first run Windows SmartScreen
shows "Windows protected your PC" → *More info* → *Run anyway*. Setup, printer settings and troubleshooting:
[`docs/stampa-scontrini.md`](docs/stampa-scontrini.md).

## Features

### At a glance

| Area | Who | What it does |
|---|---|---|
| **Public menu** | customers | Multilingual (IT/EN/ES/DE/FR), themed, searchable, dish photos with zoom, allergens/tags, review and social links |
| **Order taking** | waiters (phone) · till | Tables, covers, dish tiles, notes, quantities, offered/discounted lines, send to kitchen |
| **Kitchen ticket** | kitchen | Printed ESC/POS ticket with only the dishes flagged "In comanda" — no kitchen screen |
| **Pre-bill and receipts** | till · any staff device | Printed on the 80mm thermal printer through a print queue, with live status |
| **Reservations** | staff | Month calendar with covers per day, booking slots, start a booked table in one tap |
| **History** | staff | Closed orders, reprint, receipt detail |
| **Menu management** | admin | Dishes, categories, prices, availability, costs, photos, translations, printable PDF menu, JSON backup |
| **Statistics** | admin | Revenue and rankings by dish, category, waiter, hour, weekday; period comparison; menu visits |
| **Staff and roles** | owner · admin | Owner > admin > waiter hierarchy, username-only accounts, quick re-login |
| **Till security** | till | PIN lock with idle timeout and lock-on-start |
| **Windows till client** | till | Electron kiosk shell, raw TCP printing, auto-update |

### Public menu (customers)

- **Five languages** (IT/EN/ES/DE/FR). Translations are generated once in
  the menu settings as editable drafts, so switching language costs no
  network call. Missing texts fall back to Italian.
- **Search** that ignores case and accents, and works **across every
  language**: a foreign guest can type "steak" and find "Costata".
  Searching a category name lists the whole category. Internal search tags
  (e.g. "Bibita") group unrelated dishes and are never shown to customers.
- **Dish photos** with a full-screen zoom, visible tags/badges, off-menu
  and staff-only dishes hidden from customers, unavailable dishes hidden
  without deleting them.
- **Cover charge** (adults/children), **Google/TripAdvisor review links**
  and social links in the footer.
- **Themes**: seven presets chosen from the settings (see
  [Themes](#themes)).
- **SEO**: meta tags, Open Graph/Twitter Card, `schema.org/Restaurant`
  structured data, sitemap. Menu visits are counted for the statistics.
- Kept light: the public bundle never imports Firebase Auth.

### Staff area — one interface per function, on two devices

The staff area runs on **phones/tablets** (`PhoneApp.jsx`, installable
PWA, portrait and landscape) and on the **till** (`TillSala.jsx`, inside
the Windows client). Reservations, history, menu and statistics are **the
same screens** on both, laid out by screen size. Only the floor/order
screen has two presentations, because the gesture differs: split screen
with keypad at the till, dish tiles with a fixed bottom bar on the phone.

- **Phone app**: no dashboard — it opens on Tables. Sections sit in a
  bottom bar (Tables · Reservations · History · Menu · Statistics) with
  icon and label always visible. Every editor is a full-screen page with
  the main action at the bottom. There is no sideways scrolling at 393px,
  touch targets are ≥ 48px, and a **zoom** setting covers older eyes and
  small screens.
- **Tables**: grid of open tables (number, name, covers, elapsed time,
  total, status written on a fixed colour), new table from a keypad, a
  warning if the table is already open, and today's reservations on top
  with "Start".
- **Order**: categories in a grid, dish tiles where one tap adds one, line
  editor (quantity, kitchen note, price: full, offered, −10/−20/−50%,
  custom from the keypad, remove) applied only on **Save**, send to
  kitchen, pre-bill, close table with confirmation.
- **Kitchen ticket**: only dishes flagged "In comanda" (no drinks), big
  bold text, no prices, minimal paper, never lost: if printing fails it
  can be reprinted or dismissed from the order.
- **Receipt printing**: "Print" from any device queues a job in Firestore.
  The till client prints it as ESC/POS on the 80mm printer and the status
  ("in queue", "printed", "error") goes back live to the device that
  asked.
- **Reservations**: month calendar with bookings and covers per day,
  booking slots, saved already confirmed, opened from Tables, started
  straight into a table, deletable by admins.
- **History**: closed orders with full receipt and reprint.
- **Menu management**: dishes and categories (price from an on-screen
  keypad, availability, off-menu, staff-only, kitchen-ticket flag,
  **internal cost** for margins, photo upload to Cloudinary, search tags),
  identity, theme, cover charge, review/social links, translations
  (automatic for missing texts, editable by hand, deletable per
  language), **printable PDF menu** (language, photos, prices, columns,
  page format, categories), **JSON backup and restore**. Every "Save"
  writes only what changed, in a Firestore transaction on the live menu.
- **Statistics** (admins): presets or custom dates, comparison with
  another period, rankings by dish, category, waiter, hour and weekday,
  public menu visits.
- **Staff and roles**: **owner > admin > waiter**. The single owner adds
  and removes admins and waiters; an admin only waiters. Ownership is
  claimed once and can be handed over. New accounts have a **username**
  only (no email needed). The login screen offers **"Log back in as …"**
  for the last account used. Rank is enforced by Firestore rules, not
  just by the UI.
- **Till PIN lock**: numeric PIN (4–12 digits, stored as a hash), idle
  timeout and lock-on-start, configured from the settings. There is no
  "Log out" at the till.

### Themes

Seven presets in `src/shared.jsx` → `THEMES`:

| Theme | Background | Fonts | Notes |
|---|---|---|---|
| Essenziale (`minimal`) | white | Roboto | the one in production |
| **Bianco Terracotta** (`bianco_terracotta`) | pure white | Roboto | near-black ink, terracotta accent |
| **Bianco Oliva** (`bianco_oliva`) | pure white | Fraunces + Work Sans | olive accent, editorial italic titles |
| **Bianco Vino** (`bianco_vino`) | pure white | Roboto | wine-red accent |
| Calabria Rustica, Notte di Cirò, Uliveto | cream / dark | Fraunces + Work Sans | original themes |

The three **"Bianco" themes** exist for dish photos **without a
transparent background**. Page, cards and the photo frame (`bgAlt`) are
all pure `#FFFFFF`, and the thin border around thumbnails is dropped
(`photoFrame: false`), so a photo shot on white blends in instead of
showing a box. The palettes follow the **60-30-10** rule (white dominant,
warm neutrals for text and hairlines, a single accent) and are checked
against **WCAG 2.1 AA** on white: body text ≈ 17:1, secondary text ≈ 7:1,
accents ≥ 5.9:1, so the accent stays readable even as text. The theme
picker shows primary and accent swatches, since the white themes share the
same background.

Status colours in the staff area (`STATUS` in `TillUi.jsx`) are fixed
across themes and always paired with a written label.

### Ecosystem

This menu is one of the apps built for Masseria della Piana. Its sibling
[**HACCP Control**](https://github.com/octavian-alexandru-dev/HACCP-Control)
(digital food-safety registers, lots, traceability, labels) uses the same
stack, the same "Essenziale" look and the same staff conventions (48px
targets, fixed status colours), but a **separate Firebase project and
deploy**, so an incident in one can never touch the other.

**Assistant.** Both apps expose their functions to a natural-language
assistant that lives in its own repo,
[**Automation-BOT**](https://github.com/Octavian-Alexandru-Dev/Automation-BOT)
(free: Cloudflare Workers + Gemini free tier, no credit card), following a
[common interface](https://github.com/Octavian-Alexandru-Dev/Automation-BOT/blob/main/contract/README.md).
This app's tools are in `bot/`:

- `bot/menu.manifest.json` declares 11 tools, 4 available today: search
  dishes and prices, open tables with running totals, reservations for a
  day or range (phone numbers are never returned), new reservation. Planned:
  cancellation, "dish sold out today" / new price, adding to an order,
  takings, dish allergens (from the HACCP recipes).
- `bot/plugin.js` implements them without Firebase or React, through the
  client the bot passes in (Firestore REST with the user's own ID token, so
  **these same `firestore.rules` apply**). No tool writes: it prepares a
  draft that the person confirms with a tap.
- The shared logic moved to `src/core/` (prices, order totals, reservation
  document) and is used by both the app and the plugin: a reservation taken
  by the assistant is **identical** to one taken at the till, plus
  `via: "assistente"` and `conversationId`.
- Covered by `tests/bot-contract.spec.js`.

## Stack

- **React 18** + **Vite** — no framework/router beyond a hand-rolled
  `useUrlState` hook (see `src/shared.jsx`) that syncs a couple of pieces of
  UI state with the URL query string.
- **Firestore** (realtime listeners, persistent local cache) for all data;
  **Firebase Authentication** (email/password) for the staff area.
- **Cloudinary** for dish photo uploads (unsigned, client-side).
- **Playwright** for end-to-end tests, run against a local, containerized
  Firebase emulator — never against the real project.
- Plain JavaScript throughout (no TypeScript), plain inline styles (no CSS
  framework) — see `src/shared.jsx`'s `THEMES`/`TYPE`/`SPACE` tokens for the
  design system.

## Try it locally (no real credentials needed)

The app runs entirely against a containerized Firebase emulator,
pre-seeded with a demo menu and test staff accounts — no real Firebase
project required:

```bash
npm install
docker compose -f docker-compose.emulator.yml up -d --wait   # Firestore + Auth emulator, pre-seeded
npm run dev
```

Open the URL printed in the console. Staff accounts available in the
emulator (fixed, non-sensitive credentials — valid only locally, seeded by
`scripts/seed-emulator.js`):

| Role | Email | Password |
|---|---|---|
| Owner | `owner@test.local` | `Test1234!` |
| Admin | `admin@test.local` | `Test1234!` |
| Waiter | `waiter@test.local` | `Test1234!` |
| Kitchen (legacy role, kept for the login tests: the kitchen area was removed in favour of printed tickets) | `kitchen@test.local` | `Test1234!` |

## Developing against the real Firebase project

To run `npm run dev:prod` (the real project, not the emulator) you need a `.env` file with the
Firebase and Cloudinary config — see `GUIDA.md` for how to get these
values from the Firebase console. If you have access to the
`Menu-masseria` Bitwarden Secrets Manager project (see
`.bws-token.example`), `scripts/bws-env.sh` generates `.env` for you
instead of copying `.env.example` by hand.

## Common commands

| Command | What it does |
|---|---|
| `npm run dev:prod` | Start the dev server against the **real** Firebase project configured in `.env`: everything saved is real (a red banner says so). |
| `npm run dev` (= `dev:local`) | Start the local Firebase emulator (Docker) + dev server, no `.env` needed. |
| `npm run build` | Production build (`vite build`) into `dist/`. |
| `npm run lint` | ESLint (see `eslint.config.js`). |
| `npm run test:e2e` | Full Playwright suite — self-contained, starts/seeds/tears down the emulator automatically. Requires Docker. |
| `npm run test:e2e:ui` | Playwright in interactive UI mode. |
| `npm run test:e2e:changed` | Only the E2E specs covering the files changed since the last commit (or `-- <spec names>`, `-- --list`). For day-to-day development; finish with the full suite. See [`docs/testing.md`](docs/testing.md). |
| `npm run emulators:up` / `emulators:down` | Start/stop the emulator container directly. |
| `npm run seed:emulator` | (Re-)seed the running emulator with demo data — idempotent. |
| `cd desktop-client && npm install && npx install-electron` | Install the till client's dependencies (also enables `tests/desktop-client.spec.js`). |
| `cd desktop-client && npm start` | Run the till client locally (settings: gear button bottom left → *Impostazioni stampante*). |
| `cd desktop-client && npm run dist:win` | Build the Windows installer into `desktop-client/dist/` (works from macOS too). |

See [`CLAUDE.md`](CLAUDE.md) for the full testing workflow, including when
to run the suite and how to handle a failing test after a change.

## Project structure

```
src/
  MenuApp.jsx        # app shell: routing (URL path/query), menu loading, menu writes (patch / restore)
  ClientView.jsx      # public menu (no Firebase Auth import — kept light)
  MenuToKeep.jsx      # PDF download and offline notice for customers (docs/menu.md)
  StaffHome.jsx         # staff entry: login + role, then PhoneApp (phones) or TillSala (till)
  PhoneApp.jsx          # staff app for phones: top bar + bottom navigation
  Waiter.jsx            # Tables and order screen on phones
  TillSala.jsx          # till: sections bar + tables and order screen
  TillReservations.jsx, TillHistory.jsx, TillMenu.jsx, MenuSettings.jsx, TillStats.jsx  # the other sections, same screen on phone and till
  TillUi.jsx, OrderUi.jsx  # shared UI pieces (buttons, panels, keypads; line editor, receipt…)
  PrintMenu.jsx         # printable menu (PDF)
  sala-shared.jsx       # Sala logic shared by Waiter.jsx and TillSala.jsx (draft, send, kitchen ticket…)
  PrintStation.jsx, printJobs.js, usePrintJob.js, escpos.js, kitchenTicket.js, desktop.js  # print queue + ESC/POS (station runs in the till client only)
  menuEdit.js, menuBackup.js, menuPrint.js, staffData.js  # menu edits as pure functions, backup, printable menu, staff accounts
  shared.jsx, staff-shared.jsx   # cross-cutting UI/data helpers, no Firebase (shared.jsx) vs. auth+role (staff-shared.jsx)
  orders.js, reservationsData.js, statsData.js, menuCosts.js  # Firestore data layer, one module per domain
  firebase-db.js, firebase-auth.js, cloudinary.js  # external service clients
  core/                 # pure logic shared with the assistant: money.js, orderTotals.js, reservations.js
bot/             # tools exposed to the assistant (manifest, plugin, files.json, contract copy) — see Automation-BOT
desktop-client/  # Windows till client (Electron): fullscreen shell + raw TCP printing + settings window
docs/            # design docs and this technical documentation
scripts/         # emulator seeding/export scripts, Bitwarden env generation
tests/           # Playwright E2E specs + fixtures
seed-data/       # baked-in emulator snapshot (see docs/seed-data.md)
```

See [`docs/architecture.md`](docs/architecture.md) for how these fit
together and why the app stays a single deployable instead of being split
up.

## Deployment

On every push to `main`, GitHub Actions automatically publishes the app to
Firebase Hosting and updates Firestore security rules
(`.github/workflows/firebase-hosting-merge.yml`) — see the "Deploy —
firestore.rules" section in [`CLAUDE.md`](CLAUDE.md) for a gotcha worth
knowing (a rules change needs that workflow to run at least once before
it's live). The landing page (`landing/`, an [Astro](https://astro.build) site in five
languages compiled to static HTML: `cd landing && npm run dev` to preview,
`npm test` for its Playwright tests; restaurant facts such as phone, hours and
address live in one place, `landing/src/data/restaurant.js`) is built and published
separately via FTP to the Tophost hosting for the main domain, only when `main`
is pushed, through a local `pre-push` git hook (`.githooks/pre-push` +
`scripts/ftp-deploy-landing.sh`) — never from CI, since Tophost blocks FTP
from GitHub Actions runner IPs. Like the app's own `.env` (see
[Developing against the real Firebase project](#developing-against-the-real-firebase-project)),
the hook pulls the Tophost FTP credentials from the `Menu-masseria`
Bitwarden Secrets Manager project when `.bws-token` is present, falling
back to a local `.ftp-credentials` file otherwise (format in
`.ftp-credentials.example`).

The Windows till client is released separately: pushing a `cassa-v<version>`
tag (e.g. `git tag cassa-v1.0.1 && git push origin cassa-v1.0.1`) makes
`.github/workflows/desktop-client-release.yml` build the installer on a
Windows runner and publish it as the latest GitHub Release, which is what
the download link above points to.

Full operational documentation, written for the restaurant owner (no
technical prerequisites): [`GUIDA.md`](GUIDA.md).
