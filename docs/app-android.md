# App Android del personale

Un'app sola, «Masseria», da installare (`android/`, Kotlin), che apre Sala,
HACCP e assistente (`docs/ecosistema.md`) e dà loro ciò che un browser non ha: la voce, lo schermo che
resta acceso, il tasto indietro che chiude le pagine, «Condividi», la stampa, i
file. Le schermate restano quelle del sito: quando si pubblica il sito cambiano
da sole, senza reinstallare. Solo telefono e tablet: alla cassa c'è il suo
programma (`desktop-client/`), e l'app non viene mai scambiata per la cassa.

Quella dell'assistente (repo Automation-BOT) apre solo l'assistente, dentro
Chrome: a chi comincia adesso basta questa.

## Installarla su un telefono

Dal telefono Android, con Chrome: area riservata › **Profilo** › **Installa
l'app Android**, poi i tre passi che si leggono lì. La prima volta Android chiede
di consentire a Chrome di installare app: è normale, perché l'app non viene dal
Play Store. La voce compare solo se una versione è pubblicata.

Serve Android 8 o più nuovo. Su un telefono con «Android System WebView» molto
vecchio (prima della versione 88) l'app si apre, ma senza voce, condivisione e
stampa: basta aggiornarlo dal Play Store.

**Aggiornarla**: quando esce una versione nuova, in Profilo compare **Aggiorna
l'app**. Si installa sopra a quella di prima e si resta dentro.

## Cosa chiede al telefono, e perché

| Cosa | Quando | Permesso |
|---|---|---|
| Voce (comandi a voce, messaggi in «Segnala») | Solo premendo il microfono. La prima volta il telefono chiede il permesso; appena dato si preme di nuovo | Microfono |
| Foto di un piatto | Toccando «Carica foto»: galleria o fotocamera, con le schermate del telefono | Nessuno: arriva solo la foto scelta |
| Leggere un'etichetta (lotto e scadenza, HACCP › Accettazione merce) | Toccando «Leggi l'etichetta»: la foto la legge il telefono, senza rete, e non si salva | Nessuno |
| Salvare un file (copia del menù, ore, QR) | Toccando il pulsante: il telefono chiede dove metterlo | Nessuno |
| Vibrazione | Comanda inviata, conferme, gesti sulla piantina | Nessuna domanda |
| Schermo acceso | Solo dentro la comanda di un tavolo | Nessuna domanda |
| Condividere, stampare | Dai loro pulsanti | Nessuna domanda |

L'app **non** ha posizione, rubrica, notifiche, ricerca di dispositivi, servizi
che restano accesi né statistiche d'uso. Quando non è sullo schermo il
riconoscimento della voce si ferma.

**La voce** la trasforma in testo il servizio del telefono, di solito quello di
Google: l'audio può essere mandato a Google, come succede già con Chrome. L'app
non lo salva. Senza rete la capisce il telefono da solo, se ha scaricato
l'italiano (Impostazioni di Android › Riconoscimento vocale). Da Android 13 la pagina
passa i nomi dei piatti, che il telefono preferisce a parole dal suono uguale.

**Aggiornamenti**: per sapere se c'è una versione nuova il telefono chiede a
GitHub, dove sta il file, al più ogni sei ore. Lo fa anche Chrome su Android,
per proporre di installarla. GitHub vede l'indirizzo di rete,
non chi è la persona.

## Come è fatta

- **Cosa si apre dentro** (`SitePolicy.kt`): menù, HACCP e assistente, così
  l'accesso unico funziona (`docs/accesso-unico.md`). Ogni altro collegamento si
  apre nel browser o nella sua app (telefono, WhatsApp, posta). Solo HTTPS; niente
  accesso ai file del telefono; un certificato non valido non si accetta mai.
- **Il ponte** (`Bridge.kt`, `src/common/androidApp.js`): messaggi JSON tra la pagina e
  il telefono, solo per l'indirizzo del menù, dove sta anche l'HACCP. L'assistente
  si apre, ma non può comandare il telefono. L'elenco dei messaggi è in testa a
  `src/common/androidApp.js`. Il sito si aggiorna prima dell'app: un tipo che l'app non
  conosce viene ignorato, quindi se ne possono aggiungere, mai cambiare di senso.
- **Le cose che mancano al WebView** (`src/common/androidWeb.js`): `SpeechRecognition`,
  `navigator.share` e `print` si rimettono con i loro nomi. Il resto del codice
  non sa di essere nell'app.
- **Tasto indietro** (`BackKey.kt`, `src/common/backStack.js`): chiude l'ultima cosa
  aperta come il suo pulsante; se non c'è niente torna alla sezione di prima, poi
  mette l'app da parte. Chi disegna una pagina con `BackButton` non deve fare
  niente; per il resto c'è `useBack(chiudi)`.
- **Senza rete all'avvio**: una schermata con «Riprova». Se la rete manca dopo,
  ci pensa il sito come sempre.
- **L'accesso** resta nel telefono, anche chiudendo l'app; non finisce nelle copie
  nel cloud né passa a un telefono nuovo.
- **Ciò che è del locale** sta in `site.config.js`: indirizzi, `androidApp`
  (identificativo, nome, dove sta l'APK). L'icona è `public/staff-icon-512.png`.
  `applicationId` **non si cambia più** dopo la prima installazione.

Limiti noti: nell'HACCP aperto dentro l'app non si scaricano file e non si
stampa, e nell'assistente non c'è il microfono, perché il ponte è solo del menù.
Da Chrome funzionano come prima.

## Pubblicare una versione

`.github/workflows/android.yml` parte da solo quando su `main` cambia `android/`
(o a mano, Actions › App Android › Run workflow). Fa i test, compila, firma e
mette `sala.apk` nella release **`app-android`**. La versione è `1.0.<numero
dell'esecuzione>`. Le modifiche al solo sito non fanno uscire una versione.

Se cambia `site.config.js` (un indirizzo, il nome dell'app) va lanciato a mano:
l'app legge quei dati quando viene compilata.

**Perché non disturba la cassa.** Nella stessa pagina delle release ci sono le
versioni del programma della cassa (`cassa-v…`):

- la cassa dalla 1.5.1 cerca gli aggiornamenti solo su
  `site.config.js > tillDownloadUrl`, non su GitHub;
- quelle più vecchie leggono l'ultima release («latest»): la nostra è segnata
  come pre-release e `--latest=false`, quindi non lo diventa mai;
- `desktop-client-release.yml` e `scripts/ftp-deploy-cassa.sh` guardano solo i tag
  `cassa-v*`;
- la nostra release è una sola e il suo file si sostituisce: il collegamento
  `releases/download/app-android/sala.apk` è fisso senza usare «latest».

Un test (`tests/android-app.spec.js`) controlla che resti così.

## La chiave di firma

Android accetta un aggiornamento solo se è firmato con la **stessa chiave** della
versione installata. Persa la chiave, tutti devono disinstallare e reinstallare.

- Sta fuori dal repo (che è pubblico), con una copia in un posto sicuro.
- Alias `sala` (o `ANDROID_KEY_ALIAS` in compilazione); stessa password per
  archivio e chiave.
- Su GitHub, Settings › Secrets › Actions: `ANDROID_KEYSTORE_BASE64` (il file in
  base64) e `ANDROID_KEYSTORE_PASSWORD`. Senza, il workflow non fallisce: produce
  solo un APK di prova.

## Provarla sul computer

Serve Android SDK (`ANDROID_HOME`), JDK 17 e Node. La versione di prova ha un
altro identificativo (`….prova`), così sta accanto a quella vera, e può aprire
un sito sul computer:

```
cd android
./gradlew testDebugUnitTest lintRelease        # test in Kotlin e controlli
./gradlew assembleDebug -PsiteUrl=http://localhost:4173/
adb reverse tcp:4173 tcp:4173                  # il sito (build con VITE_USE_FIREBASE_EMULATOR)
adb reverse tcp:8080 tcp:8080                  # emulatore Firestore
adb reverse tcp:9099 tcp:9099                  # emulatore degli accessi
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

Senza `-PsiteUrl` anche la versione di prova apre il sito vero: lì ogni cosa
salvata è vera.

I test della parte web (con il telefono simulato) sono in
`tests/android-app.spec.js`. Da rifare a mano dopo una modifica al guscio:
accesso che resta chiudendo l'app, tasto indietro, voce, foto, tastiera che non
copre i campi, avvio senza rete.

## Più avanti

**Notifiche** (piatto pronto, prenotazione nuova): servirebbero Firebase Cloud
Messaging, il permesso delle notifiche, un servizio che le manda e un'aggiunta
all'informativa. Utili solo se il personale le vuole anche con l'app chiusa.
