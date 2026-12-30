# Ambiente di prova sempre acceso

Un computer di casa che fa girare da solo l'ultima versione dell'app, con dati
finti. Si apre dal telefono, sul Wi-Fi di casa, e si usa come quella vera: tavoli,
comande, prenotazioni. Niente di quello che si fa lì arriva al ristorante.

- **Si aggiorna da solo**: ogni cinque minuti guarda se c'è una versione nuova.
- **Non si rompe**: la versione nuova si prova prima di metterla in uso. Se qualcosa
  non va resta quella di prima, e c'è scritto il perché.
- **Resta in casa**: da Internet non si vede, e non contiene password né dati veri.

## Cosa serve

- Un computer che può restare sempre acceso, Mac o Linux, meglio con almeno 8 GB di
  memoria e 10 GB liberi, collegato al router di casa. Un solo Wi-Fi va bene.
- Tre programmi gratuiti, da installare una volta sola: **Git** (git-scm.com),
  **Node** (nodejs.org, versione 22 o più nuova) e **Docker** (docker.com: Docker
  Desktop sul Mac, Docker Engine con «compose» su Linux).

Due impostazioni del computer:

1. **Non deve andare in stop.** Mac: Impostazioni di Sistema › Energia. Linux:
   impostazioni di risparmio energetico.
2. **Docker si apre da solo all'accensione.** Mac: Docker Desktop › Settings ›
   General › «Start Docker Desktop when you sign in». Linux: `sudo systemctl enable
   --now docker`, e il tuo utente nel gruppo `docker`.

## Prepararlo (una volta sola)

Apri il Terminale e copia questi comandi, uno alla volta:

```
git clone https://github.com/Octavian-Alexandru-Dev/menu-masseria.git ~/masseria-prova
cd ~/masseria-prova
npm run prova prepare
npm run prova start
```

La prima volta ci mette diversi minuti, perché scarica tutto. È pronto quando scrive
**In uso** e, sotto, l'indirizzo per il telefono.

La cartella `masseria-prova` è solo sua: **non ci si lavora dentro**. Se ci trova
qualcosa di modificato si ferma e lo dice, invece di cancellarlo.

## Provarlo dal telefono

1. Collega il telefono al Wi-Fi di casa.
2. Apri l'indirizzo che ha scritto, per esempio `http://192.168.1.20:5373/cameriere`.
3. Entra con uno degli account finti, password `Test1234!`:

| Per provare come | Utente |
|---|---|
| Cameriere | `waiter@test.local` |
| Amministratore | `admin@test.local` |
| Proprietario | `owner@test.local` |

Se il Mac chiede se «node» può accettare connessioni in entrata, rispondi **Consenti**.

L'indirizzo può cambiare quando si riavvia il router: quello giusto lo dice sempre
`npm run prova status`. Di solito funziona anche il nome del computer, che non cambia:
`http://nome-del-computer.local:5373/cameriere`.

## Farlo partire da solo

Così riparte anche dopo che è mancata la corrente. Prima spegni quello acceso a mano
(`npm run prova stop`), poi copia tutto il blocco del tuo computer nel Terminale.

**Mac** (parte quando l'utente entra: conviene l'accesso automatico):

```
cd ~/masseria-prova
cat > ~/Library/LaunchAgents/masseria.prova.plist <<FINE
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>masseria.prova</string>
  <key>ProgramArguments</key><array>
    <string>$(command -v node)</string>
    <string>$PWD/scripts/staging.js</string>
    <string>start</string>
  </array>
  <key>WorkingDirectory</key><string>$PWD</string>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>$PATH</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
  <key>ThrottleInterval</key><integer>60</integer>
</dict></plist>
FINE
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/masseria.prova.plist
```

Riaccenderlo dopo uno `stop`: `launchctl kickstart gui/$(id -u)/masseria.prova`.
Toglierlo: `launchctl bootout gui/$(id -u)/masseria.prova`, poi si cancella il file.

**Linux**:

```
cd ~/masseria-prova
mkdir -p ~/.config/systemd/user
cat > ~/.config/systemd/user/masseria-prova.service <<FINE
[Unit]
Description=Ambiente di prova della masseria

[Service]
WorkingDirectory=$PWD
ExecStart=$(command -v node) $PWD/scripts/staging.js start
Environment="PATH=$PATH"
Restart=on-failure
RestartSec=60
TimeoutStopSec=120

[Install]
WantedBy=default.target
FINE
systemctl --user daemon-reload
systemctl --user enable --now masseria-prova
loginctl enable-linger
```

Riaccenderlo dopo uno `stop`: `systemctl --user start masseria-prova`.
Toglierlo: `systemctl --user disable --now masseria-prova`, poi si cancella il file.

## Tutti i giorni

Dalla cartella (`cd ~/masseria-prova`):

| Comando | Cosa fa |
|---|---|
| `npm run prova status` | Dice se è acceso, l'indirizzo, la versione in uso e cosa non va |
| `npm run prova update` | Controlla subito, senza aspettare i cinque minuti |
| `npm run prova stop` | Spegne tutto |
| `npm run prova start` | Accende (se non parte già da solo) |

Quando la versione nuova non va, `status` lo scrive così:

```
Ambiente di prova: acceso
Versione in uso: 20261230-ab3a35e, dal 30/12/26, 13:20
Versione nuova NON installata (20261230-c41d07b, provata una volta, …).
  Si è fermata qui: costruire l'app. Perché: src/main.jsx:27:6 …
```

Non c'è niente da fare: copia quelle righe a chi sviluppa. Riprova da solo altre due
volte, poi aspetta la prossima versione.

## Se qualcosa non va

| Cosa si vede | Cosa fare |
|---|---|
| «Docker non risponde» | Apri Docker e aspetta un minuto: riprova da solo |
| «Non riesco a controllare le novità» | Manca Internet: intanto l'app continua a funzionare |
| «Ci sono modifiche non salvate» | Qualcuno ha lavorato in quella cartella. Fallo vedere a chi sviluppa |
| Dal telefono non si apre | Stesso Wi-Fi? (non quello degli ospiti, né i dati del telefono). L'indirizzo è quello di `status`? |
| La pagina si apre ma non carica i dati | Un firewall lascia passare solo una porta: servono tutte e tre quelle qui sotto |
| «Port … is already in use» | Un altro programma usa quella porta: rifai la cartella con un altro `--offset` (sotto) |
| Non si capisce | Spegni, cancella la cartella e rifai «Prepararlo»: non c'è niente da perdere |

## Da sapere

- **I dati finti tornano come all'inizio** ogni volta che si riaccende, e quando una
  versione nuova cambia le regole o i dati di partenza. Con le altre versioni restano.
- **Dal telefono non si provano** il microfono (comandi a voce, «Segnala» a voce), il
  PIN della cassa e la password ricordata: il browser li concede solo ai siti
  protetti. Si provano sul computer stesso, da `http://localhost:5373/cameriere`.
- **Spenti apposta**: l'assistente a comparsa, il caricamento delle foto, l'accesso
  unico. I collegamenti «Assistente» e «HACCP» aprono invece **le app vere**.
- **Le stampe** restano in coda: qui non c'è una cassa.
- **Gli errori** si leggono in «Come va l'app» di questa copia, con la versione
  seguita da «(prova)».
- La versione nuova passa solo una prova rapida (si costruisce, si apre, i dati
  rispondono, si entra). I test completi (`npm run test:e2e`) qui non girano ancora.

## Sicurezza

- Chi è sul Wi-Fi di casa può entrare: gli account finti sono scritti in un progetto
  pubblico. Va bene perché dentro non c'è niente di vero: **non scriverci nomi,
  telefoni o prezzi veri**.
- **Non aprire porte sul router** e non usare servizi che lo rendono visibile da fuori.
  Se il computer è attaccato direttamente a Internet, senza router, non si accende.
- Non ha credenziali: scarica il progetto pubblico e basta. Non pubblica, non salva
  modifiche, non parla con il database vero. Se trova un file `.env` si ferma.

## Per chi sviluppa

`scripts/staging.js` (comandi) e `scripts/staging/`: `rules.js` decide (puro),
`machine.js` esegue (git, npm, Docker, Vite), `supervisor.js` è il ciclo, `check.js`
la prova rapida, `web.js` serve la versione (`vite preview`). Impostazioni, versioni
costruite, stato e registro stanno in `.staging/`, fuori da git.

**Un aggiornamento**: `git fetch`; se `origin/main` è andato avanti, si passa a quel
commit (`checkout --detach`, mai forzato) → `npm ci` solo se `package-lock.json` è
cambiato, con le librerie di prima da parte → `vite build` in una cartella nuova →
prova su una porta locale → se sono cambiate regole, immagine o dati di partenza,
emulatori rifatti → prova dei dati → si serve la versione nuova. Un errore in
qualunque punto rimette commit, librerie, emulatori e app di prima. Lo stesso alla
riaccensione dopo un'interruzione.

**Porte** (`--offset` di `prepare`, predefinito 1200, le sposta tutte):

| | Porta | Chi la vede |
|---|---|---|
| App | 5373 (`--web-port` cambia solo questa) | la rete di casa |
| Firestore | 9280 | la rete di casa |
| Accessi (Auth) | 10299 | la rete di casa |
| Pannello dell'emulatore | 5200 | solo quel computer |

`prepare` accetta anche `--minutes N` (ogni quanto controlla). Con le opzioni si scrive
`npm run prova -- prepare --offset 1300`. Si prepara una volta sola: per cambiare si
rifà la cartella.

Dal telefono l'app cerca gli emulatori sul computer da cui arriva la pagina
(`src/emulatorHost.js`): solo se costruita per l'emulatore, sul sito non cambia nulla.

Se cambia il programma stesso, la versione nuova si usa dalla prossima accensione.

Test: `tests/staging.spec.js` (regole, e il programma vero con npm e Docker finti).
Con quelli veri si prova a mano, in una cartella temporanea e con un `--offset` suo.
