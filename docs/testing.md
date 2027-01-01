# Test E2E — come si eseguono e come restano deterministici

La suite Playwright (`tests/*.spec.js`) gira contro gli emulatori Firebase
locali in Docker, mai contro il progetto reale. Qui: quali comandi usare
durante lo sviluppo e quali regole seguire perché un test dia sempre lo
stesso risultato. Copertura funzionale: `docs/stampa-scontrini.md` §7.

## 1. Quali test, e quando

| Livello | Quando | Comando | Dove |
|---|---|---|---|
| 1. Perimetro | a ogni modifica; basta per il commit | `npm run test:e2e:changed` | Mac |
| 2. Area | cambia una regola usata in più punti | `npm run test:e2e:changed -- --area` | Mac |
| 3. Completa | prima del rilascio, e ogni notte | la lancia GitHub | GitHub |

Altre opzioni del comando: `-- --list` mostra cosa partirebbe e perché; `-- reservations
till-sala#stampe` lancia proprio quelli; `-- --base main` confronta con `main`; dopo un secondo `--`
si passa a Playwright (`-- reservations -- --headed`). `npm run test:e2e:ui` per indagare.

**Il perimetro** è fatto di spec e di **gruppi**: `till-sala` e `floor-plan` da sole valgono il 40% del
tempo, quindi sono divise per argomento (`GROUPS` in `tests/spec-map.js`, scelti dal titolo del test).
Un file condiviso da tutto (`shared.jsx`, `firestore.rules`, configurazione…) fa partire gli
**essenziali** (`ESSENTIAL`): l'app si apre, si entra, si ordina, si stampa, si prenota, le regole tengono.

**La validazione** non ferma il lavoro. GitHub esegue la suite completa:

- a ogni push su `main`, **prima** di pubblicare: se è rossa non si pubblica niente;
- ogni notte su `main`, per gli errori che dipendono dal giorno o capitano solo a volte;
- quando serve un parere prima: `git push origin <commit>:refs/heads/validazione --force-with-lease`.
  Non pubblica il sito, ma la repo è pubblica: il codice si vede.

L'esito si legge con `node ../coordinamento/controlli.mjs`, che segnala anche i test passati solo
riprovando. Criteri per pubblicare: `MANIFESTO.md` in `masseria/coordinamento/`. Sul Mac la suite intera
satura il database di prova (scritture da 8 secondi) e fa fallire test a caso: non usarla come prova finale.

### La mappa file → spec

`tests/spec-map.js` dice quali spec coprono quale file:

- una spec cambiata esegue se stessa;
- un helper dei test esegue le spec che lo importano, anche indirettamente
  (calcolato leggendo gli `import`, nessuna lista da tenere aggiornata);
- `SHARED` elenca i file condivisi da tutto: essenziali, più le spec indicate;
- `GROUPS` divide le spec lunghe; un test nuovo deve cadere in almeno un gruppo;
- `SPECS_BY_FILE` collega ogni modulo di `src/` alle sue spec;
- `IGNORED` (più ogni `*.md`) sono file senza test (documentazione, asset).

**Quando aggiungi un file in `src/` o una spec nuova, aggiorna la mappa**:
`tests/test-levels.spec.js` fallisce se manca.

### In parallelo: un database per worker

Tutte le spec girano insieme, anche quelle con una cassa accesa (una stazione
di stampa stampa tutto ciò che è in coda) o che cambiano sala, menù o
proprietario. Possono farlo perché ogni worker di Playwright ha un **progetto
Firestore suo** nello stesso emulatore:

- l'app è aperta su `http://w<n>.localhost:4173` e, solo con l'emulatore,
  aggiunge `-w<n>` al nome del progetto (`src/firebase-db.js`);
- gli helper Node usano `PROJECT_ID` / `DOCUMENTS_URL`
  (`tests/helpers/emulatorPorts.js`): **mai il nome del progetto scritto a mano**;
- quando un worker passa a un file nuovo il suo database torna ai dati di
  partenza (`tests/helpers/test.js`, `tests/helpers/seed.js`): per questo ogni
  spec importa `test` ed `expect` da `./helpers/test.js`, non da
  `@playwright/test`;
- gli account di accesso (Auth) sono comuni a tutti: crearne sempre con email
  uniche.

Ogni worker esegue un test alla volta, quindi dentro il suo database non c'è
mai nessun altro: non serve `mode: "serial"` (resta solo in
`desktop-client.spec.js`, che avvia un solo client Electron e lavora nel
progetto di base). I test dello stesso file possono finire su worker diversi:
nessuno deve contare sui dati lasciati da un altro.

`MDP_E2E_WORKERS` cambia il numero di worker (predefinito: metà dei core; 3 sulle macchine con 8 GB o meno).
Con altre suite o altri emulatori accesi sulla stessa macchina i test
rallentano molto e possono scadere: meglio aspettare, o usare meno worker.

## 2. Perché i test sono deterministici (e come non rompere la cosa)

Prima di ottobre 2026 ogni run completo falliva su 1–3 test diversi, mai gli
stessi. Le cause e le regole che ne derivano:

1. **L'app gira come in produzione.** I test usano una build
   (`vite build` + `vite preview`, porta 4173, cartella `.e2e-dist`), non il
   server di sviluppo: quello compila ogni modulo al primo accesso, e con 4
   worker insieme login e caricamenti superavano i timeout a caso. La porta
   è dedicata e non si riusa un server già aperto, così i test non finiscono
   mai su un `npm run dev` collegato ad altro (`tests/helpers/appUrl.js`).
2. **Movimento ridotto.** I test girano con `prefers-reduced-motion: reduce`:
   le pagine intere (`SidePanel` sheet) non scivolano e gli scorrimenti
   "smooth" sono immediati (`scrollBehavior()` in `shared.jsx`, che rispetta
   la stessa preferenza del sistema anche per gli utenti). Una posizione
   misurata con `boundingBox()` è quella finale; aspetta comunque che
   l'elemento sia fermo (`toBeInViewport({ ratio: 1 })`) prima di misurarlo.
3. **Mai attese a tempo per aspettare che qualcosa succeda.** Niente
   `waitForTimeout` prima di un'asserzione positiva: usa le asserzioni che
   riprovano da sole (`expect(locator)…`, `expect.poll`) o aspetta un segnale
   preciso (ad esempio che sparisca "Caricamento…"). Un'attesa fissa è
   ammessa solo per verificare che qualcosa **non** succeda (nessun accesso
   automatico, visita non contata), e va commentata.
4. **Leggere dal server dopo un'azione: sempre `expect.poll`.** L'interfaccia
   si aggiorna già con la scrittura locale di Firestore, prima che il server
   la confermi: una lettura fatta una volta sola da Node (`findStaffByEmail`,
   `getMenu`…) può arrivare prima. Scrivi
   `await expect.poll(() => findStaffByEmail(email)).toMatchObject(…)`.
5. **Ogni test lavora sui propri dati e pulisce solo quelli.** I test dello
   stesso file si succedono sullo stesso database:
   - crea dati con nomi unici (`Date.now()`; per i tavoli `freshTableNumber()` di
     `tests/helpers/tableNumber.js`: a caso due worker possono pescare lo stesso) e cercali per
     nome, mai "il primo" o "quanti sono";
   - non modificare i dati di partenza condivisi (piatti, costi, coperto del
     seed). Se serve un piatto da modificare, crealo (nascosto,
     `visible: false`, così non compare negli altri test) e cancellalo alla
     fine (vedi `tests/admin-menu-costs.spec.js`);
   - pulisci in `afterEach` (o in un `finally`) **solo ciò che il test ha
     creato**. Mai `afterAll` per pulire: con `fullyParallel` gira in ogni
     worker che ha eseguito un test del file, e cancella i dati di un test
     ancora in corso in un altro worker.
6. **Una sessione per account negli helper.** Gli helper lato Node
   (`tests/helpers/*.js`, `tests/firestore-cleanup.js`) prendono Firestore
   da `waiterDb()` / `adminDb()` (`tests/helpers/emulatorApp.js`): un'app
   Firebase per account, così un helper da amministratore e uno da cameriere
   non si rubano la sessione (prima chi accedeva per ultimo decideva per
   tutti, e la pulizia del menù falliva in silenzio a seconda dell'ordine).
7. **La sala parte con il documento del giorno** (`installRoom`, `tests/helpers/roomPlan.js`):
   quando non c'è ancora e arrivano due scritture insieme, l'emulatore (non il
   server vero) a volte manda i messaggi fuori ordine e l'SDK scarta il
   documento nuovo: i tavoli mossi «tornano indietro». Un test sul primo
   spostamento del giorno usa `installRoom(ROOM, { firstOfDay: true })`.
8. **Tempi larghi, non stretti.** 30 s per test, 10 s per asserzione. Un
   test che si avvicina a questi limiti è troppo lungo: dividilo.

Ultimo caso non coperto: un run a cavallo della mezzanotte o del cambio di
turno (le prenotazioni "di oggi", "Ieri" nelle Statistiche, i tavoli "chiusi
nel turno") può vedere il giorno cambiare a metà. Se capita, rilancia.

## 3. Se un test fallisce

1. Rilancia solo quella spec: `npm run test:e2e:changed -- <nome>`.
2. Se ripassa, **non** è un problema risolto: è un test non deterministico.
   Cerca la causa tra quelle sopra (screenshot e `error-context.md` sono in
   `test-results/`) e correggila, invece di aggiungere retry o allungare i
   timeout.
3. Se fallisce sempre, è una regressione o un cambiamento di contratto: vedi
   le regole in `CLAUDE.md` ("Contract testing E2E").

## Test e demo locale insieme

I test accendono e spengono l'emulatore. Con la demo aperta sulle porte solite
(`npm run dev`), falli girare su porte e contenitore a parte, così la demo non
si spegne:

```
MDP_EMULATOR_OFFSET=400 COMPOSE_PROJECT_NAME=mdp-test npm run test:e2e
```

Le porte stanno in `tests/helpers/emulatorPorts.js`.

Tra mezzanotte e le 5 i Tavoli mostrano ancora la serata di ieri (`core/service.js`),
mentre i test di Prenotazioni prenotano per il giorno del calendario: di notte
falliscono. Si sposta l'orologio a un'ora di giorno con la stessa data italiana:
`TZ=Asia/Tokyo npm run test:e2e`.

## iPhone (Safari)

I telefoni della suite sono Chromium. Ciò che su iPhone va diversamente (dati in
tempo reale, tocco lungo) si prova con il motore di Safari in
`tests/floor-plan.spec.js` («su iPhone»): si installa una volta con
`npx playwright install webkit`, altrimenti quella prova risulta «skipped».
I gesti con il dito si provano con `holdWithFinger` (tocchi veri), non con
`page.mouse`: il mouse sta fermo, un dito trema.
