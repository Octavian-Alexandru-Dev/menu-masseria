# Guida: pubblicare il menù su Firebase (gratis)

Questa guida presuppone che tu non abbia esperienza tecnica: segui i passaggi
nell'ordine. Serve un account Google (puoi usarne uno che hai già, tipo Gmail).

Questa è la parte tecnica. L'elenco completo per attivare un nuovo locale (dati da
chiedere, menù, sala, personale, cassa, prova finale) è in
[`docs/attivazione.md`](docs/attivazione.md).

---

## 1. Installa Node.js (una sola volta)

Scarica e installa la versione "LTS" da **https://nodejs.org** (va bene per
Windows e Mac). Serve per costruire il sito prima di pubblicarlo.

Per verificare che sia installato, apri il Terminale (Mac) o il Prompt dei
comandi/PowerShell (Windows) e scrivi:

```
node -v
```

Deve mostrare un numero di versione (es. `v20.11.0`).

---

## 2. Crea il progetto Firebase

1. Vai su **https://console.firebase.google.com**
2. Clicca **"Aggiungi progetto"**, dagli un nome (es. `masseria-menu`)
3. Puoi disattivare Google Analytics quando richiesto (non serve)
4. Attendi la creazione del progetto

### Attiva Firestore (il database)
1. Nel menù a sinistra: **Build → Firestore Database**
2. **Crea database**
3. Scegli **"Avvia in modalità produzione"**
4. Scegli una località vicina all'Italia (es. `eur3 (europe-west)`)

### Attiva l'accesso admin (Authentication)
1. Nel menù a sinistra: **Build → Authentication**
2. **Inizia**, poi scegli il provider **Email/Password** → attivalo
3. Vai sulla scheda **Users** → **Aggiungi utente**
4. Inserisci l'email e la password che userai TU per accedere alla gestione
   del menù (es. la tua email personale). Questa sostituisce il vecchio
   "admin / masseria2026".
5. Copia l'**UID** dell'utente appena creato (colonna "UID utente"), poi in
   **Build → Firestore Database → Avvia raccolta**: ID raccolta `staff`, ID
   documento = l'UID copiato, due campi di tipo stringa: `name` (il tuo
   nome) e `role` con valore `admin`. Serve solo per questo primo account:
   tutti gli altri li crei poi dall'app (vedi le Domande frequenti).

### Recupera la configurazione dell'app web
1. Nel menù a sinistra, clicca sull'icona a forma di ingranaggio → **Impostazioni progetto**
2. In basso, sezione **"Le tue app"** → clicca l'icona **</>** (web)
3. Dai un nome all'app (es. `menu-web`) → **Registra app**
4. Ti mostrerà un blocco di codice con `apiKey`, `authDomain`, ecc. Tienilo
   a portata di mano, ti serve tra poco.

---

## 3. Prepara il progetto sul tuo computer

1. Estrai la cartella `masseria-menu-firebase` che ti ho fornito, in un
   punto comodo (es. Desktop)
2. Apri il Terminale/Prompt dei comandi **dentro quella cartella**
   (su Mac: trascina la cartella sull'icona del Terminale; su Windows: apri
   la cartella, poi Shift + tasto destro → "Apri finestra PowerShell qui")
3. Installa le librerie necessarie:

```
npm install
```

4. Copia il file `.env.example` e rinominalo in `.env`
5. Apri `.env` con un editor di testo e incolla i valori presi dal punto
   "Recupera la configurazione" qui sopra, uno per riga, ad esempio:

```
VITE_FIREBASE_API_KEY=AIzaSyXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX
VITE_FIREBASE_AUTH_DOMAIN=masseria-menu.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=masseria-menu
VITE_FIREBASE_STORAGE_BUCKET=masseria-menu.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=123456789012
VITE_FIREBASE_APP_ID=1:123456789012:web:abcdef123456
```

---

## 3bis. Foto dei piatti

Per poter caricare le foto dei piatti dal pannello di gestione, serve un
account gratuito su un servizio dedicato alle immagini (Cloudinary): il piano
free basta ampiamente per poche decine di foto e non richiede carta di
credito.

1. Vai su **https://cloudinary.com** → **Sign up free** (login con account google)
2. Una volta dentro, nella Dashboard trovi in alto il tuo **Cloud name**:
   tienilo a portata di mano
3. Vai su **Settings** (icona ingranaggio) → scheda **Upload**
4. Scorri fino a **Upload presets** → **Add upload preset**
5. Imposta:
   - **Signing Mode**: `Unsigned`
   - **Folder**: `menu` (facoltativo, tiene ordinate le foto)
   - Sotto **Upload Manipulations / Format and quality restrictions**, se
     disponibile, limita i formati accettati alle sole immagini
6. Salva e copia il **nome del preset** che hai scelto
7. Apri il file `.env` (creato al punto 3) e aggiungi in fondo:

```
VITE_CLOUDINARY_CLOUD_NAME=il-tuo-cloud-name
VITE_CLOUDINARY_UPLOAD_PRESET=il-nome-del-preset
```

Da qui in poi, nel pannello di gestione, ogni voce del menù avrà un pulsante
**"Carica foto"**: la foto viene caricata su Cloudinary e mostrata
automaticamente sia nel pannello che nel menù pubblico, già ottimizzata
(formato moderno e dimensione ridotta) senza bisogno di comprimerla a mano
prima di caricarla.

Se cambi o aggiungi queste variabili dopo aver già pubblicato il sito, ricordati
di rifare i comandi del punto 6 (`npm run build` e `firebase deploy`) per
renderle effettive online.

---

## 4. Installa lo strumento di pubblicazione Firebase

Nello stesso Terminale:

```
npm install -g firebase-tools
firebase login
```

Si aprirà il browser per accedere con lo stesso account Google usato per
Firebase: consenti l'accesso.

Poi collega la cartella al progetto creato prima:

```
firebase use --add
```

Scegli il progetto dalla lista (es. `masseria-menu`) e dagli l'alias `default`
quando richiesto.

---

## 5. Pubblica le regole di sicurezza del database

```
firebase deploy --only firestore:rules
```

Questo pubblica il file `firestore.rules` già incluso, che permette a
chiunque di **vedere** il menù ma solo a te (da autenticato) di **modificarlo**.

---

## 6. Costruisci e pubblica il sito

Ogni volta che vuoi aggiornare il sito online (anche in futuro, dopo altre
modifiche), esegui questi due comandi dalla cartella del progetto:

```
npm run build
firebase deploy --only hosting
```

Al termine, il Terminale mostrerà un indirizzo tipo:

```
Hosting URL: https://masseria-menu.web.app
```

Quello è il link pubblico del tuo menù, utilizzabile da subito (anche per un
QR code sul tavolo).

---

## 7. Come accedere alla gestione del menù

Vai sul tuo sito → in fondo alla pagina clicca **"Gestione menù"** → accedi
con l'email e la password create al punto 2 ("Attiva l'accesso admin").

---

## 8. Pubblicare la landing page (`landing_page/`)

La landing page (la pagina che spiega il ristorante e rimanda al menù) è
separata dal resto del sito: vive nella cartella `landing_page/` e viene
pubblicata non su Firebase ma via FTP sull'hosting Tophost del dominio
`masseria-della-piana.it`.

### Pubblicazione automatica

Ogni volta che fai `git push` su `main` e i commit inviati modificano
qualcosa dentro `landing_page/`, un hook Git locale (`.githooks/pre-push`)
esegue automaticamente `scripts/ftp-deploy-landing.sh`, che carica tutti i
file della cartella sul server Tophost. Non serve fare nient'altro: basta
salvare le modifiche, committarle e pushare come al solito.

Vedrai nel terminale, durante il push, righe come:

```
pre-push: landing_page/ è cambiata, eseguo il deploy FTP...
FTP deploy: carico index.html
...
FTP deploy: landing_page/ pubblicata su ftp.masseria-della-piana.it.
```

Se non modifichi nulla dentro `landing_page/`, l'hook non fa nulla (push
normale, senza upload).

### Pubblicare senza fare push

Se vuoi ricaricare la landing page sul server senza creare un commit/push
(ad esempio per ritestare una modifica non ancora committata), lancia lo
script direttamente dal terminale, dalla cartella del progetto:

```
./scripts/ftp-deploy-landing.sh
```

Carica sempre lo stato attuale dei file su disco in `landing_page/` (non
serve che siano committati).

### Configurazione necessaria (una sola volta per computer)

L'hook automatico e lo script leggono le credenziali FTP dal file
`.ftp-credentials` nella cartella principale del progetto — un file privato,
**mai** caricato su GitHub (è escluso tramite `.gitignore`). Se lavori da un
computer nuovo dove questo file non esiste, crealo così:

```
FTP_HOST='ftp.masseria-della-piana.it'
FTP_USERNAME='masseria-della-piana.it'
FTP_PASSWORD='la-password-ftp-di-tophost'
```

E attiva l'hook automatico sul push (va fatto una sola volta per ciascun
computer):

```
git config core.hooksPath .githooks
```

Senza questo comando, il push funziona normalmente ma non pubblica
automaticamente la landing page — resta comunque possibile lanciare lo
script a mano come descritto sopra.

---

## Domande frequenti

**Posso aggiungere altri utenti (camerieri, altri amministratori)?**
Sì, direttamente dall'app: **Personale → Persone → Aggiungi o togli una persona → Nuovo
account**, scegli nome, **nome utente** (es. `marco`: niente email) e
password, poi **Crea account**. La persona entra subito scrivendo il nome
utente e la password nella schermata di accesso. "Togli accesso" le toglie il ruolo (l'account
resta, si può riaggiungere da "Account esistente").

I ruoli sono tre: il **proprietario** (uno solo) aggiunge e toglie
amministratori e camerieri; un **amministratore** aggiunge e toglie solo
camerieri; un **cameriere** nessuno. Per il resto proprietario e
amministratore vedono e fanno le stesse cose.

**Chi è il proprietario?** In un progetto nuovo (o in uno nato prima di
questo ruolo) non c'è: il primo amministratore che apre **Personale** vede
"Nessun proprietario" e tocca **Diventa proprietario** (vale una volta
sola: dopo, nessun altro può farlo). Il proprietario può poi passare il
ruolo a un altro amministratore (**Passa la proprietà…**), tornando
amministratore. In alternativa, da Firebase Console: crea il documento
`config/owner` con il campo `uid` (stringa) uguale all'UID della persona e
imposta `role` = `owner` nel suo documento `staff/{uid}` — **solo dopo** che
le regole aggiornate sono state pubblicate.

**Posso bloccare la cassa con un PIN?** Sì: **Menù → Impostazioni → Blocco
cassa** (da amministratore o proprietario, anche dal telefono). Scegli un
PIN di sole cifre (da 4 a 12), dopo quanti minuti senza tocchi si blocca (o
"Mai") e se è bloccata all'avvio; alla cassa c'è anche il pulsante
**Blocca**. Le stampe continuano anche a cassa bloccata. PIN dimenticato:
un amministratore ne imposta uno nuovo dalla stessa pagina.

**Posso usare un mio dominio (es. menu.masseriadellapiana.it)?**
Sì, gratis: Firebase Hosting → "Aggiungi dominio personalizzato" e segui le
istruzioni per puntare il dominio (richiede accesso al pannello DNS di dove
hai registrato il dominio).

**Ho dimenticato la password admin, come la reimposto?**
Per un account con un'email vera: Firebase Authentication → Users → clicca
sui tre puntini accanto al tuo utente → "Reimposta password", oppure
elimina l'utente e ricrealo.

Per un account con nome utente, con il servizio degli account acceso
(`docs/accesso-unico.md`): «Password dimenticata?» dal login, o **Personale →
Persone → la persona → L'ha dimenticata**. Senza quel servizio non arriva
nessuna email (dietro c'è un
indirizzo interno, `nome@staff.masseria.local`, che non riceve posta):
**Personale → Togli accesso**, poi in Firebase Authentication → Users
elimina l'utente `nome@staff.masseria.local` e ricrealo da **Personale →
Nuovo account** con lo stesso nome utente e una password nuova.

**Quanto costa nel tempo?**
Per un solo ristorante con traffico normale resti sempre nella fascia
gratuita ("Spark") di Firebase: nessun costo, nessuna pubblicità, nessun
limite di tempo. Anche le foto dei piatti restano gratis: con poche decine di
immagini sei molto lontano dai limiti del piano free di Cloudinary (25 GB al
mese, storage + banda + trasformazioni comprese).
