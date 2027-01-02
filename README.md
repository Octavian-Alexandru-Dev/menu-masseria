# Masseria Sala, Menù e Cassa (`menu-masseria`)

**Il menù digitale per i clienti e l'app di sala per chi lavora**, in un solo progetto. I clienti leggono il menù sul telefono, in cinque lingue; camerieri, cassa e amministratori gestiscono tavoli, comande, prenotazioni, stampe, personale e incassi.

Sviluppata come lavoro freelance per la **Masseria della Piana**, agriturismo a Candidoni (RC), dove è in produzione e si usa ogni giorno.

> **Parte dell'ecosistema [Masseria Platform](https://github.com/Octavian-Alexandru-Dev/masseria-platform)** —
> **Sala & Menù** ·
> [HACCP Control](https://github.com/Octavian-Alexandru-Dev/HACCP-Control) ·
> [Assistente AI](https://github.com/Octavian-Alexandru-Dev/Automation-BOT) ·
> [Sonde IoT](https://github.com/Octavian-Alexandru-Dev/masseria-sensori) ·
> [Coordinamento](https://github.com/Octavian-Alexandru-Dev/masseria-coordinamento)

**Indice:** [Demo live](#demo-live) · [La cassa in azione](#la-cassa-in-azione) · [Scaricare la cassa](#scaricare-la-cassa-per-windows) · [Funzionalità](#funzionalità-principali) · [Architettura](#architettura-e-stack) · [Avvio in locale](#avvio-in-locale) · [Test](#test-e-qualità) · [Rilascio](#rilascio--deploy) · [Documentazione](#documentazione-approfondita)

---

## Demo live

- **Menù dei clienti:** [menu.masseria-della-piana.it](https://menu.masseria-della-piana.it/)
- **Sito del ristorante:** [www.masseria-della-piana.it](https://www.masseria-della-piana.it/)

Sono gli ambienti di produzione veri. L'area del personale richiede un account; per provarla basta l'[avvio in locale](#avvio-in-locale) con i dati demo.

## La cassa in azione

<details>
<summary>Mostra la cassa in uso (4 GIF)</summary>

Registrate sull'emulatore locale con i dati demo (`npm run demo:gifs`, vedi [`demo/README.md`](demo/README.md)); i cerchi arancioni segnano ogni tocco.

**Tavoli e comanda:** griglia della sala, tavolo nuovo dal tastierino, piatti per categoria, nota su una riga dal pannello laterale, invio in cucina.

![Cassa: griglia dei tavoli, tastierino, piatti, invio della comanda](docs/demo/cassa-comanda.gif)

**Conto:** sconto del 20% su una riga, preconto stampato alla cassa, chiusura del tavolo, storico con ristampa.

![Cassa: sconto, preconto stampato, chiusura, storico](docs/demo/cassa-conto.gif)

**Prenotazioni:** orari scelti con un tocco, prenotazione salvata già confermata, poi avviata direttamente sul suo tavolo.

![Cassa: calendario delle prenotazioni, nuova prenotazione, avvio del tavolo](docs/demo/cassa-prenotazioni.gif)

**Amministrazione alla cassa:** statistiche con confronto tra periodi, gestione del menù.

![Cassa: statistiche e gestione del menù](docs/demo/cassa-statistiche-menu.gif)

</details>

## Scaricare la cassa per Windows

**[⬇ Scarica Masseria-Cassa-Setup.exe](https://www.masseria-della-piana.it/download/cassa/)** (Windows 10/11, 64 bit, sempre l'ultima versione)

Il client (`desktop-client/`, Electron) apre la stessa app del personale a schermo intero sul terminale touch da 12" e stampa sulla termica ciò che arriva da qualsiasi dispositivo, telefoni dei camerieri compresi.

- **Aggiornamenti:** l'interfaccia arriva dal sito, quindi un normale deploy aggiorna anche la cassa. Un installer nuovo serve solo quando cambia il client e, dalla versione 1.1.0, si installa da solo: il link qui sopra serve alla prima installazione.
- **Avvisi di Windows:** l'installer non è firmato. Edge può bloccare il download (*⋯ → Conserva → Conserva comunque*) e al primo avvio SmartScreen mostra un avviso (*Ulteriori informazioni → Esegui comunque*).
- **Configurazione, stampanti e problemi comuni:** [`docs/stampa-scontrini.md`](docs/stampa-scontrini.md).

---

## Funzionalità principali

| Area | Per chi | Cosa fa |
|---|---|---|
| **Menù pubblico** | clienti | Cinque lingue (IT/EN/ES/DE/FR), temi grafici, ricerca, foto con zoom, allergeni ed etichette, recensioni e social; si scarica in PDF e si apre anche senza rete |
| **Più menù** | clienti · admin | Menù distinti (domenica, operai, prezzo fisso) con giorni attivi, link e codice QR propri |
| **Comande** | camerieri (telefono) · cassa | Tavoli, coperti, piatti con un tocco, note, quantità, righe offerte o scontate, invio in cucina, comandi a voce |
| **Comanda di cucina** | cucina | Foglio ESC/POS con i soli piatti segnati "In comanda": nessuno schermo in cucina |
| **Preconto e scontrini** | cassa · ogni dispositivo | Stampa sulla termica da 80 mm tramite una coda, con lo stato in tempo reale |
| **Piantina della sala** | personale | Tavoli da spostare, unire e girare con i gesti; sedie, bambini, seggioloni, celiaci; scelta automatica del tavolo |
| **Prenotazioni** | personale | Calendario del mese con i coperti per giorno, fasce orarie, avvio del tavolo con un tocco |
| **Storico** | personale | Conti chiusi, dettaglio, ristampa |
| **Gestione del menù** | admin | Piatti, categorie, prezzi, disponibilità, costi, foto, traduzioni, backup JSON, ultime 30 versioni ripristinabili |
| **Statistiche** | admin | Incassi e classifiche per piatto, categoria, cameriere, ora e giorno; confronto tra periodi; visite al menù |
| **Personale e permessi** | proprietario · admin | Ruoli, permessi per singola persona, turni, ore lavorate, accesso con il solo nome utente |
| **Sicurezza della cassa** | cassa | Blocco con PIN, per inattività e all'avvio |
| **Cassa Windows** | cassa | Schermo intero, stampa diretta via rete, aggiornamento automatico |
| **App Android** | personale | App installabile con voce, fotocamera e tasto indietro integrati |

### Novità recenti

| Funzione | Cosa cambia per chi lavora |
|---|---|
| **Atelier dello Scontrino** | Grafica del preconto incisa a 1 bit per la stampante termica: tre stili, illustrazioni, disegno a mano o foto, frasi a rotazione o codice QR, dedica al tavolo prima della stampa |
| **Studio Stampa del menù** | Anteprima dal vivo dei fogli prima di stampare o salvare in PDF: una colonna, due colonne o degustazione, cornici, ornamenti, formato A4, A5 o Letter |
| **Automazioni dalla cassa** | Regole *Quando – Se – Fai* eseguite dalla cassa, senza servizi esterni. Per esempio: oltre 40 coperti prenotati, lascia una nota in sala e stampa il prospetto. Una galleria offre ricette pronte |
| **Impostazioni a categorie** | Sei categorie con sottovoci e ricerca, organizzate come le Impostazioni di macOS |
| **Novità e versioni** | La storia degli aggiornamenti in parole semplici, con versione unica e filtro per Sala, HACCP e Assistente |

Il dettaglio di ogni area, temi compresi, è in [`docs/funzionalita.md`](docs/funzionalita.md).

---

## Architettura e stack

- **React 18 + Vite**, JavaScript senza TypeScript, stili inline con token condivisi. Nessun router: un piccolo hook (`useUrlState`) tiene lo stato nell'indirizzo.
- **Cloud Firestore** in tempo reale con cache locale; **Firebase Authentication** solo per il personale: il menù pubblico non la carica, per restare leggero.
- **Cloudinary** per le foto dei piatti.
- **Electron** per la cassa Windows, **Astro** per il sito, un guscio nativo per **Android**.
- **Playwright** per i test end-to-end, sempre contro un emulatore Firebase in Docker.

Telefono e cassa usano le **stesse schermate**, adattate alla misura dello schermo. Solo tavoli e comanda hanno due versioni, perché cambia il gesto: tastierino e schermo diviso alla cassa, piatti e barra in basso sul telefono.

### Un'app sola con HACCP e Assistente

Per il personale Sala, HACCP e Assistente sono tre aree della stessa app, con un solo accesso. Per chi sviluppa restano repository separati. HACCP Control si pubblica sul proprio sito e anche dentro questo, a `/haccp/`; le due app condividono il progetto Firebase e un unico file di regole, unito al momento del deploy. Vedi [`docs/ecosistema.md`](docs/ecosistema.md).

L'assistente usa gli strumenti dichiarati in `bot/`: per il personale non scrivono da soli, preparano una bozza che una persona conferma.

### Struttura del progetto

```
src/
  MenuApp.jsx           guscio: indirizzi, caricamento e salvataggio del menù
  ClientView.jsx        menù pubblico (senza Firebase Auth)
  StaffHome.jsx         ingresso del personale: accesso e ruolo, poi telefono o cassa
  PhoneApp.jsx          app del personale per telefono e tablet
  Waiter.jsx, waiter/   tavoli e comanda sul telefono
  TillSala.jsx          cassa: barra delle sezioni, tavoli e comanda
  Till*.jsx             prenotazioni, storico, menù, statistiche: uguali su telefono e cassa
  TillUi.jsx, OrderUi.jsx, sala-shared.jsx      pezzi e logica comuni a telefono e cassa
  MenuSettings.jsx, settings/   impostazioni a categorie e i loro pannelli
  floor/                piantina della sala
  menus/                più menù, link e codici QR
  staff/, account/      turni, ore, permessi; accesso e password
  health/               «Come va l'app»: errori, richieste, cose da fare
  phone/                profilo, zoom, novità e versioni
  PrintStation.jsx, escpos.js, printJobs.js     coda di stampa ed ESC/POS
  receiptLayout.js, receiptQr.js, menuPdf.js    scontrino e PDF del menù
  *Data.js, orders.js   accesso ai dati, un modulo per argomento
  core/                 regole pure, senza Firebase né React (le usa anche l'assistente)
  common/               base comune copiata in HACCP e Assistente
  haccp/                copie dei moduli HACCP che servono alla cassa
bot/             strumenti esposti all'assistente
desktop-client/  cassa Windows (Electron)
android/         app Android del personale
landing/         sito del ristorante (Astro, cinque lingue)
demo/            scene delle GIF e dei video guida
docs/            documentazione tecnica e di progetto
scripts/         emulatore, build del sito, pubblicazione, strumenti
seed-data/       dati iniziali dell'emulatore
tests/           test Playwright
```

Le ragioni delle scelte sono in [`docs/architecture.md`](docs/architecture.md), lo schema dei dati in [`docs/data-model.md`](docs/data-model.md).

---

## Avvio in locale

Servono **Node.js 22** e **Docker** in esecuzione. Nessuna credenziale reale: l'app gira su un emulatore Firebase con menù e account demo.

```bash
npm install
npm run dev
```

`npm run dev` avvia l'emulatore, lo popola e apre il server di sviluppo: l'indirizzo compare nel terminale.

**Account demo** (validi solo nell'emulatore, creati da `scripts/seed-emulator.js`):

| Ruolo | Email | Password |
|---|---|---|
| Proprietario | `owner@test.local` | `Test1234!` |
| Amministratore | `admin@test.local` | `Test1234!` |
| Cameriere | `waiter@test.local` | `Test1234!` |
| Cucina (ruolo storico, resta per i test di accesso) | `kitchen@test.local` | `Test1234!` |

### Comandi comuni

| Comando | Cosa fa |
|---|---|
| `npm run dev` (= `dev:local`) | Emulatore con dati demo e server di sviluppo, senza `.env` |
| `npm run dev:prod` | Server di sviluppo sul progetto Firebase **reale** indicato in `.env`: ciò che si salva è vero (lo ricorda un avviso rosso) |
| `npm run build` | Build di produzione in `dist/` |
| `npm run lint` | ESLint |
| `npm run emulators:up` / `emulators:down` | Accende / spegne solo l'emulatore |
| `npm run seed:emulator` | Ripopola l'emulatore con i dati demo (ripetibile) |
| `npm run demo:gifs` | Rigenera le GIF di questo README (serve anche `ffmpeg`) |
| `npm run prova` | Ambiente di prova sempre acceso ([guida](docs/ambiente-di-prova.md)) |
| `cd desktop-client && npm install && npx install-electron` | Installa le dipendenze della cassa (abilita anche `tests/desktop-client.spec.js`) |
| `cd desktop-client && npm start` | Avvia la cassa in locale (ingranaggio in basso a sinistra → *Impostazioni stampante*) |
| `cd desktop-client && npm run dist:win` | Crea l'installer Windows in `desktop-client/dist/`, anche da macOS |
| `cd landing && npm install && npm run dev` | Anteprima del sito del ristorante |

### Collegarsi al progetto Firebase reale

`npm run dev:prod` richiede un file `.env` con la configurazione di Firebase e Cloudinary: [`GUIDA.md`](GUIDA.md) spiega dove trovare i valori, `.env.example` li elenca. Chi ha accesso al progetto `Menu-masseria` su Bitwarden Secrets Manager (vedi `.bws-token.example`) può generarlo con `scripts/bws-env.sh`.

---

## Test e qualità

| Comando | Quando |
|---|---|
| `npm run lint` | Sempre |
| `npm run test:e2e:changed` | Durante lo sviluppo: solo i test che coprono i file modificati (`-- --list` li elenca, `-- <spec>` li sceglie) |
| `npm run test:e2e:changed -- --area` | Quando cambia una regola usata in più punti |
| `npm run test:e2e` | Suite completa: accende, popola e spegne l'emulatore da sola |
| `npm run test:e2e:ui` | Modalità interattiva di Playwright |
| `cd landing && npm test` | Test del sito |

La suite completa gira su GitHub Actions prima di ogni pubblicazione e ogni notte. Livelli, mappa dei file e regole per test deterministici: [`docs/testing.md`](docs/testing.md). Cosa fare quando un test fallisce: [`CLAUDE.md`](CLAUDE.md).

---

## Rilascio / Deploy

> **Un push su `main` pubblica in produzione.**

| Cosa | Come parte | Dove finisce |
|---|---|---|
| **App e regole Firestore** | Push su `main` → `firebase-hosting-merge.yml`: lint e suite completa, poi build, regole unite menù + HACCP e sito; aggiorna anche il sito HACCP | Firebase Hosting |
| **Sito del ristorante** (`landing/`) | Push di `main` dal proprio computer, con l'hook `.githooks/pre-push` e `scripts/ftp-deploy-landing.sh` | Hosting Tophost, via FTP |
| **Cassa Windows** | Tag `cassa-v<versione>` → `desktop-client-release.yml` | GitHub Releases, da cui scarica il link qui sopra |
| **App Android** | Push su `main` che tocca `android/` → `android.yml` | GitHub Releases (`app-android`) |

- **Regole Firestore:** una regola nuova vale in produzione solo dopo che il workflow è passato. L'emulatore non se ne accorge, perché legge sempre il file locale: vedi "Deploy — firestore.rules" in [`CLAUDE.md`](CLAUDE.md).
- **Sito:** si pubblica dal computer e non da GitHub Actions perché Tophost blocca l'FTP da quegli indirizzi. Le credenziali arrivano da Bitwarden se c'è `.bws-token`, altrimenti da `.ftp-credentials` (formato in `.ftp-credentials.example`). Telefono, orari e indirizzo del locale stanno in un solo file: `landing/src/data/restaurant.js`.
- **Cassa:** per esempio `git tag cassa-v1.0.1 && git push origin cassa-v1.0.1`.

---

## Documentazione approfondita

**Per il ristorante**
- [`GUIDA.md`](GUIDA.md): configurare Firebase e Cloudinary e pubblicare, senza conoscenze tecniche
- [`docs/attivazione.md`](docs/attivazione.md): attivare l'app per un nuovo locale

**Funzioni**
- [`docs/funzionalita.md`](docs/funzionalita.md): tutte le funzioni nel dettaglio, i temi, gli strumenti dell'assistente
- [`docs/comande-camerieri.md`](docs/comande-camerieri.md), [`docs/prenotazioni.md`](docs/prenotazioni.md), [`docs/sala-piantina.md`](docs/sala-piantina.md): comande, prenotazioni, piantina
- [`docs/stampa-scontrini.md`](docs/stampa-scontrini.md): cassa Windows, stampanti, scontrini
- [`docs/menu.md`](docs/menu.md): più menù, PDF, menù senza rete
- [`docs/personale.md`](docs/personale.md), [`docs/accesso-unico.md`](docs/accesso-unico.md): turni, permessi, accesso unico
- [`docs/app-android.md`](docs/app-android.md): app Android
- [`docs/canali-clienti.md`](docs/canali-clienti.md): assistente dei clienti e comandi a voce
- [`docs/tutorial.md`](docs/tutorial.md): video della guida
- [`docs/segnalazioni.md`](docs/segnalazioni.md): segnalazioni, errori, cose da fare

**Sviluppo**
- [`docs/architecture.md`](docs/architecture.md), [`docs/ecosistema.md`](docs/ecosistema.md), [`docs/data-model.md`](docs/data-model.md): architettura, app unica, dati
- [`docs/testing.md`](docs/testing.md), [`docs/seed-data.md`](docs/seed-data.md), [`docs/ambiente-di-prova.md`](docs/ambiente-di-prova.md): test, dati demo, ambiente di prova
- [`CLAUDE.md`](CLAUDE.md), [`docs/operazioni-per-agenti.md`](docs/operazioni-per-agenti.md): regole per gli agenti AI
- [`ROADMAP.md`](ROADMAP.md): cosa è previsto

**Privacy:** [`docs/legale.md`](docs/legale.md), [`docs/informativa-clienti.md`](docs/informativa-clienti.md)
