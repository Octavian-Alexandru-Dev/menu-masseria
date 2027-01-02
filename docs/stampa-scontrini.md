# Stampa preconti alla cassa — client Windows "Masseria Cassa"

Il preconto (documento **non fiscale**) si stampa sulla stampante termica
della cassa premendo "Stampa", da qualunque dispositivo dello staff: il
telefono di un cameriere, un tablet o la cassa stessa. Sulla stessa
stampante esce anche la **comanda per la cucina** a ogni "Invia comanda",
solo con i piatti segnati "In comanda" (§2.1).

**Download dell'installer:**
[Masseria-Cassa-Setup.exe](https://www.masseria-della-piana.it/download/cassa/)
(Windows 10/11 a 64 bit, sempre l'ultima versione).

## 1. La stampante

| | |
|---|---|
| Etichetta | Buffetti PRT 105 (stampante termica non fiscale, 80 mm, Ethernet) |
| Modello reale | **POSBANK A6E**, firmware `SV2.00.18R` (letto con `GS I`) |
| Indirizzo | `192.168.1.164`, porta raw **9100**, MAC `44:a8:c2:f1:ee:4e` |
| Protocollo | ESC/POS |
| Larghezza | **42 colonne** in Font A (circa 512 punti stampabili) |
| Code page | **CP858** (`ESC t 19`): accenti italiani ed **€**. CP850 e CP437 stampano "?" al posto dell'euro |
| Taglio | `GS V 66 0` (taglio parziale con avanzamento), verificato |

Questi valori sono stati verificati con prove di stampa reali. **Consiglio:**
riserva l'IP `192.168.1.164` nel DHCP del router per il MAC qui sopra, così
non cambia dopo un riavvio. Se dovesse cambiare comunque, si risolve da
*Impostazioni → Cerca stampanti in rete* (§5).

## 2. Come funziona

```
Telefono cameriere / cassa                   Firestore                    Client Windows (cassa)
  "Stampa" nel preconto  ──addDoc──►  printJobs/{id} status=pending  ──onSnapshot──►  PrintStation.jsx
                                                                            transazione: pending → printing
  "Invia comanda"       ──addDoc──►  (type=kitchen, solo piatti
                                      "In comanda")
  stato in tempo reale  ◄──────────  printing → printed | error  ◄──────  escpos.js → bytes
  (preconto, OrderUi.jsx,                                                  window.mdpDesktop.printRaw
   sotto "Invia comanda")                                                  → main.js → TCP 9100 → stampante
```

- Un browser non può aprire una connessione TCP diretta verso la stampante:
  per questo la stampa passa da una **coda su Firestore** (`printJobs`, vedi
  `docs/data-model.md`) e la esegue il client della cassa.
- **Interfaccia aggiornata a ogni deploy:** il client carica il sito di
  produzione (`https://menu.masseria-della-piana.it/?area=staff`). Anche il
  layout dello scontrino (`src/escpos.js`) e la stazione di stampa
  (`src/PrintStation.jsx`) fanno parte della web app, quindi **ogni deploy
  li aggiorna anche alla cassa**. Il client Windows si limita a inviare byte
  alla stampante e cambia raramente.
- **Aggiornamenti senza interruzioni:** ogni 10 minuti il client controlla
  se il sito è cambiato. Se sì, mostra un banner "È disponibile una nuova
  versione dell'app — Aggiorna ora", senza ricaricare la pagina mentre
  qualcuno sta lavorando. All'avvio il client riparte sempre dalla versione
  più recente.
- **Nessuna stampa doppia:** se ci sono più casse accese, una transazione
  assegna ogni richiesta a una sola cassa.
- **Richieste vecchie:** una richiesta rimasta in coda per più di 10 minuti
  (per esempio con la cassa spenta) viene segnata come "scaduta" e non viene
  stampata.
- **Accesso:** la stazione di stampa si attiva solo dopo il login di un
  account dello staff nel client, perché la coda è protetta dalle regole
  Firestore come le comande.

### Stati della stampa visibili nel preconto

| Stato | Testo mostrato |
|---|---|
| `pending` | "Inviato alla cassa, in attesa…". Dopo 15 secondi: "La cassa non ha ancora preso la stampa: il programma della cassa è acceso e connesso?" |
| `printing` | "Stampa in corso alla cassa…" |
| `printed` | "Stampato alla cassa" |
| `error` | "Stampa non riuscita: <motivo>" e pulsante **Riprova stampa** |
| `expired` | "Richiesta scaduta: nessuna cassa l'ha stampata." e pulsante **Riprova stampa** |

"Stampa dal browser" resta disponibile come alternativa (stampa nativa con
qualunque stampante).

### Contenuto dello scontrino

Logo (convertito per la termica: oro e nero in nero pieno, grigi della casa
retinati), "Preconto - Tavolo N", data e ora, righe (quantità, nome, note,
importo allineato a destra), coperto, **TOTALE** a doppia altezza, riquadro
"**Qualcosa non torna?** Controlla il tuo conto e se trovi un errore, dillo a
uno di noi. Lo sistemiamo subito con un sorriso.", "Grazie e a presto!",
"DOCUMENTO NON FISCALE", taglio.

### 2.1 Comanda per la cucina

In cucina non c'è uno schermo: le comande si appendono al tabellone. A ogni
**Invia comanda** (dal telefono o dalla cassa) la cassa stampa un biglietto
con **solo i piatti appena inviati che hanno "In comanda" acceso** nel menù
(`src/kitchenTicket.js`). Le bevande, per esempio, non si stampano.

- **Il flag "In comanda"** si imposta per ogni piatto: alla cassa in
  *Menù → piatto → In comanda*, oppure per tutta la categoria con *Tutti in
  comanda / Nessuno in comanda*; dal telefono in Gestione menù
  (interruttore "In comanda (stampato in cucina)"). Se un piatto non ha
  ancora il campo vale **sì**: meglio una bibita stampata per sbaglio che un
  piatto che la cucina non vede. Un piatto nuovo eredita l'impostazione
  della sua categoria.
- **Cosa c'è sul biglietto** (`buildKitchenTicket` in `src/escpos.js`):
  - in alto il **numero del tavolo** a dimensione tripla, poi il nome del
    tavolo se c'è;
  - ora, coperti e chi ha inviato;
  - **AGGIUNTA** in negativo se il tavolo aveva già piatti per la cucina;
  - le note del tavolo (allergie) in negativo;
  - i piatti per portata, nell'ordine del menù: nome della categoria, poi
    "2x Orecchiette" a doppia altezza e larghezza (21 caratteri per riga) e
    la nota del piatto in negativo.
- **Pensata per essere letta da lontano e con poca carta:** tutto in
  grassetto, nessun logo, nessun prezzo, nessuna riga vuota né testo finale,
  taglio subito dopo l'ultimo piatto.
- **Righe e comanda insieme:** i piatti inviati e il loro biglietto sono
  scritti in un'unica operazione (`sendOrderLinesWithKitchenTicket` in
  `src/printJobs.js`): con la rete lenta, anche se la pagina si ricarica a
  metà invio, non può succedere che i piatti arrivino sul tavolo senza il
  biglietto. I piatti toccati mentre l'invio è in corso finiscono in una
  nuova bozza, non si perdono.
- **Stato visibile a chi invia:** sotto "Invia comanda" compare "Comanda
  cucina: Stampato alla cassa" (o in attesa, come per il preconto) per il
  biglietto dell'ultimo invio. Se nessun piatto va in cucina, non viene
  stampato nulla e non compare nessuno stato.
- **Una comanda non stampata non si perde:** lo stato è letto dalla coda di
  stampa per ogni tavolo (`useOrderKitchenTickets` in
  `src/usePrintJob.js`), non dallo schermo che l'ha inviata. Se la stampa
  fallisce (carta finita, stampante spenta), scade o si interrompe:
  - il tavolo lo dice nell'elenco dei tavoli, su telefono e cassa
    ("Comanda cucina non stampata", in rosso alla cassa);
  - aprendo il tavolo, da qualunque dispositivo e anche dopo altri invii,
    ogni comanda non stampata ha **Ristampa comanda cucina** (cassa) /
    **Ristampa** (telefono) e **Ignora** (con conferma, se la cucina ha
    già quei piatti);
  - si vede anche mentre si stanno aggiungendo altri piatti.
- **Ordine di stampa:** se la cassa era spenta e trova più richieste in
  coda, le stampa nell'ordine in cui sono state fatte (mai un'AGGIUNTA
  prima della comanda di cui fa parte).
- **Emoji nelle note** (dalla tastiera del telefono): stampate come "?",
  la stampante non le ha.
- **Limite noto:** le modifiche dopo l'invio (quantità cambiata, riga
  rimossa) non stampano un biglietto di variazione. Va detto a voce in
  cucina, oppure si può aggiungere in futuro.

### 2.2 Stato dei registri HACCP (la mucca)

Sulla stessa stampante la cassa stampa lo **stato dei registri HACCP**: cosa
è stato compilato ieri, cosa manca negli ultimi 7 giorni, i registri fermi
da più di 7 giorni, le non conformità aperte e il resoconto degli **ultimi 30
giorni** (oggi escluso). In cima una mucca, anonima: **felice** se è tutto
compilato, **triste** se negli ultimi 7 giorni manca qualcosa o c'è una non
conformità aperta, **disperata** se un registro giornaliero non ha voci da
più di 7 giorni. Solo dati oggettivi, mai "ritardo".

- **Quando:** *Menù → Impostazioni → Stampa stato HACCP* (telefono e
  cassa): acceso/spento, giorni, ora. Di base **alle 11:30 tutti i giorni
  tranne il lunedì**. Se a quell'ora la cassa è spenta, la stampa esce
  appena si accende, una volta sola quel giorno; con più casse accese la
  stampa la prima che ci arriva (`config/haccpPrintRun`, transazione).
  **Stampa ora** funziona sempre e mostra l'esito sotto il pulsante.
- **Come:** nessun server. La stazione di stampa (`PrintStation.jsx`) mette
  in coda una stampa `type: "haccp"` (`printJobs`, come il preconto) e,
  quando la prende, legge i registri dell'HACCP (stesso database) e prepara
  lo scontrino (`src/haccpStatus.js`, `buildHaccpStatusTicket` in
  `src/escpos.js`). Calcolo, impaginazione e disegno della mucca sono copie
  dei moduli dell'HACCP (`src/haccp/`, vedi il README lì): l'anteprima
  nell'app HACCP (*Scontrino stato HACCP*) è identica alla carta.
- **Permessi:** l'account della cassa deve avere nell'HACCP il ruolo
  **cassa** (sola lettura dei registri, §3.3). Senza, la stampa finisce con
  "La cassa non può leggere i registri HACCP…" e la stampante resta
  "pronta": non è un suo guasto.

### 2.3 Stampe automatiche

*Menù → Impostazioni → Stampe automatiche* (telefono e cassa, solo
amministratori): un elenco di stampe che la cassa fa **da sola**, ognuna con
nome, giorni, ora, stampante e cosa contiene. Nessuna finché non se ne aggiunge
una; quella nuova è già pronta: ogni giorno alle 10:00, prenotazioni del giorno
e calendario del mese.

| Foglio (`REPORTS` in `src/core/dailyReports.js`) | Contenuto |
|---|---|
| Prenotazioni del giorno | Per turno e per ora: nome, persone, bambini, tavolo, note |
| Calendario del mese | Disegnato: per ogni giorno le persone prenotate a pranzo (P), a cena (C) o senza orario (+); oggi in evidenza |
| Sala da preparare | Il disegno dei tavoli (come «Stampa la sala»), uno per turno |
| Preparazioni | Il prospetto per la cucina, uno per turno |
| Pulizie | Dal piano di pulizia dell'HACCP: quelle di oggi, e quelle della settimana e del mese non ancora fatte, con la casella |
| Cose da fare | Un elenco scritto dal ristoratore, con la casella |

- **Come:** nessun server. La cassa scarica gli orari (`config/printSchedules`),
  resta in ascolto se cambiano e ogni 30 secondi mette in coda quelle arrivate
  all'ora scelta (`src/usePrintSchedules.js`). Accesa più tardi, le stampa
  appena parte. **Una volta al giorno** anche con più casse: il giorno
  (`printRuns/{id}`) e la stampa in coda si scrivono nella stessa transazione.
  Un orario già passato quando lo si sceglie vale dalla volta dopo.
- I dati si leggono **al momento della stampa**. Dopo le 17 il pranzo non si
  stampa più. Un foglio che non si riesce a preparare lo dice sulla carta, gli
  altri escono lo stesso.
- Le **pulizie** leggono l'HACCP: all'account della cassa serve lo stesso ruolo
  «cassa» dello stato HACCP (§3.3).
- Un foglio nuovo è una voce di `REPORTS`; un dato nuovo una voce di `SOURCES`
  in `src/dailyReportsData.js`. Lo stato HACCP (§2.2) resta nella sua pagina.

### 2.4 Più stampanti

*Menù → Impostazioni → Stampanti*: quella della cassa c'è sempre (si imposta nel
programma della cassa); le altre si aggiungono qui con nome e indirizzo nella
rete del locale. Per ognuna si sceglie **cosa esce da lì** (comande, preconti,
prospetto, sala, stato HACCP); quello che nessuna ha scelto esce alla cassa. Per
le stampe automatiche la stampante si sceglie nella loro pagina.

- Le stampe le manda sempre la cassa, che deve essere accesa e sulla stessa rete.
- **Serve il programma della cassa dalla 1.6.0** (`printTo`, `discoverPrinters`
  in `src/desktop.js`). Con uno più vecchio la stampa finisce con «il programma
  della cassa va aggiornato»: mai sulla stampante sbagliata.
- **Cerca nella rete** c'è solo alla cassa (un telefono non può farlo); da
  telefono si scrive l'indirizzo. **Stampa di prova** funziona da entrambi.
- Il programma accetta solo indirizzi della rete locale (`isLocalTarget`).
- Gli scontrini sono fatti per carta da 80 mm: una stampante da 58 mm non va bene.
- Se la stampante della cucina non risponde, la comanda è segnalata come non
  stampata, con «Ristampa», come sempre.

## 3. Installazione sulla cassa

1. Scarica [Masseria-Cassa-Setup.exe](https://www.masseria-della-piana.it/download/cassa/)
   (se Edge blocca il download, vedi §3.1) ed eseguilo. L'installer non è
   firmato digitalmente, quindi Windows mostra "PC protetto da Windows":
   scegli **Ulteriori informazioni → Esegui comunque**.
2. Si apre a schermo intero. Apri **menu Cassa → Impostazioni stampante →
   Account della cassa**, inserisci email e password dell'account della cassa
   (§3.3) e premi **Salva credenziali**. Da quel momento l'accesso è
   automatico.
3. In Impostazioni premi **Stampa di prova**. Se esce lo scontrino di prova,
   è tutto pronto.
4. Facoltativo: spunta "Avvia all'accensione del computer" e premi **Salva**.

### 3.1 Edge blocca il download

Edge (con Microsoft Defender SmartScreen) blocca gli eseguibili **non firmati
digitalmente** e "scaricati raramente". Il blocco riguarda il singolo file,
quindi **si ripresenterebbe a ogni nuova versione**. Per questo:

- **La soluzione definitiva è l'aggiornamento automatico** (§3.2): dalla
  versione 1.1.0 il programma si aggiorna da solo, senza passare dal browser,
  quindi Edge non entra più in gioco. Il download dal browser serve solo per
  la prima installazione su un PC nuovo (o per passare dalla 1.0.0 alla
  1.1.0, l'ultima volta).
- **Quando serve comunque scaricarlo da Edge:** nel pannello dei download
  (icona freccia in alto a destra) passa sul file bloccato → **⋯ → Mantieni**.
  Se compare "Assicurati di considerare attendibile…", scegli **Mostra
  altro → Mantieni comunque**. Se il pulsante non c'è, prova da un altro
  browser (Chrome mostra un avviso più semplice da superare).
- **Togliere il blocco per davvero, per tutti** richiede di **firmare
  l'installer** con un certificato di firma del codice. L'opzione più
  economica è *Azure Trusted Signing* di Microsoft (abbonamento mensile di
  qualche euro), integrabile nel workflow di release. Prima verifica i
  requisiti di idoneità aggiornati per attività/persone in Italia. Con
  certificati tradizionali (OV) l'avviso sparisce dopo che il file ha
  accumulato "reputazione".
- **Da evitare:** disattivare SmartScreen in Edge
  (`edge://settings/privacy`). Funziona, ma toglie una protezione a tutto il
  computer della cassa.

**Bookmark consigliato** (scarica sempre l'ultima versione, il nome del file
è sempre lo stesso: la pagina mostra l'ultima versione):
`https://www.masseria-della-piana.it/download/cassa/`

### 3.2 Aggiornamenti e reinstallazione

- **Da dove arrivano:** dalla 1.5.1 il programma scarica gli aggiornamenti
  da https://www.masseria-della-piana.it/download/cassa/ (spazio FTP della landing su Tophost). Il
  tag `cassa-v…` compila l'installer su GitHub (Release privata, archivio);
  poi `scripts/ftp-deploy-cassa.sh` **da questo Mac** lo carica sul dominio
  (Tophost blocca l'FTP dai server di GitHub Actions), una cartella per
  versione, e aggiorna `latest.yml` per ultimo. Le
  versioni fino alla 1.4.0 li cercavano nelle Release di GitHub, che con la
  repo privata non sono più leggibili: **sulle casse con la 1.4.0 o
  precedente installa una volta a mano la 1.5.1** dal link qui sopra
  (aggiornamento sul posto, impostazioni e credenziali restano); da lì in
  poi gli aggiornamenti tornano automatici.
- **Automatici (dalla 1.1.0):** il programma controlla gli aggiornamenti
  all'avvio e ogni 6 ore e li scarica in background. Un banner in basso
  racconta cosa succede (dalla 1.2.0):
  - "Download dell'aggiornamento del programma (versione X) in corso — 42%.
    Puoi continuare a lavorare.";
  - "Aggiornamento del programma pronto (versione X)…" con **Aggiorna ora**:
    toccandolo compare un conto alla rovescia di 5 secondi ("il programma si
    chiude e si riapre da solo, non riaprirlo nel frattempo"). Poi il
    programma si chiude e l'installer lavora **senza finestre** per circa un
    minuto: una notifica di Windows lo ricorda (dalla 1.3.0). Infine il
    programma si riapre da solo. Se ignori il banner, l'aggiornamento si
    installa alla prossima chiusura;
  - "Questa cassa ha una versione vecchia del programma…" con **Scarica**:
    solo sulle versioni prima della 1.5.1, che non si aggiornano più da sole
    (`src/clientUpdate.js`);
  - "Aggiornamento del programma non riuscito: riproverà da solo più tardi"
    (chiudibile), per esempio senza internet;
  - dopo il riavvio: "Programma aggiornato alla versione X." per qualche
    secondo.

  Lo stesso vale per l'interfaccia: "È disponibile una nuova versione
  dell'interfaccia" → **Aggiorna ora** → "Aggiornamento dell'interfaccia in
  corso…" → "Interfaccia aggiornata all'ultima versione.". Il semplice
  controllo degli aggiornamenti non mostra nulla. Lo stato si vede in *Impostazioni →
  Aggiornamenti del programma* (con "Controlla aggiornamenti").
- **Installare una nuova versione sopra quella già presente** (es. dal
  bookmark): è un aggiornamento sul posto. L'installer riconosce il
  programma già installato, sostituisce i file e **conserva impostazioni,
  credenziali salvate e accesso**, che stanno in `%APPDATA%\Masseria Cassa`,
  fuori dalla cartella del programma. Se il programma è aperto, l'installer
  chiede di chiuderlo (o lo chiude lui). Non serve disinstallare prima.
- Disinstallando da *Impostazioni di Windows → App* le impostazioni restano
  comunque in `%APPDATA%\Masseria Cassa` (cancellale a mano se vuoi
  ripartire da zero).
- Le modifiche all'interfaccia (sito) **non** passano da qui: arrivano col
  normale deploy (banner "Aggiorna ora" entro 10 minuti).

### 3.2.1 Sul Mac

Lo stesso programma si apre anche su un Mac, per vedere e gestire il locale da
fuori: `cd desktop-client && npm run dist:mac`, poi si copia
`dist/mac-arm64/Masseria Cassa.app` in Applicazioni. Differenze:

- **di suo non stampa**: chi stampa prende tutte le richieste in coda, quindi un
  secondo computer lontano dal locale farebbe sparire gli scontrini. «Stampa»
  funziona lo stesso: esce dalla cassa. È la spunta *Impostazioni → Questo
  computer stampa* (dalla 1.6.0; su Windows è accesa);
- non si aggiorna da solo (serve un certificato Apple): l'interfaccia sì, il
  programma si ricompila; niente tastiera a schermo.

### 3.3 Creare l'account della cassa

Un account dedicato, invece di quello personale di qualcuno, rende chiaro
chi fa cosa e si può revocare senza toccare gli altri.

1. Dal proprietario (o da un amministratore, se basta il ruolo Cameriere),
   nell'app: **Menù → Impostazioni → Personale → Nuovo account**. Nome `Cassa`, nome utente ad esempio
   `cassa`, una password robusta e il ruolo:
   - **Cameriere** (vede la Sala con preconti e chiusura tavoli, oltre a
     storico e prenotazioni);
   - **Amministratore** se alla cassa devono servire anche le sezioni
     **Menù** e **Statistiche** (§4.1).

   **Crea account**: l'account esiste subito, con il suo ruolo, senza passare
   dalla Console Firebase.
2. Sul PC della cassa: *menu Cassa → Impostazioni stampante → Account della
   cassa* → email e password → **Salva credenziali**.

La password viene cifrata con la protezione dati di Windows (DPAPI): è
leggibile solo dallo stesso utente Windows sullo stesso PC, e la riceve solo
il sito dell'app.

3. Per lo scontrino dello stato HACCP (§2.2): nella Console Firebase, crea
   il documento `haccpStaff/{uid dell'account della cassa}` con
   `{ name: "Cassa", role: "cassa" }`. Il ruolo **cassa** legge apparecchi,
   piano di pulizia, impostazioni e registri dell'HACCP, non scrive nulla e
   non entra nell'app HACCP (regole nel repo HACCP-Control).

## 4. Menu Cassa e impostazioni

Il pulsante con la **rotella delle impostazioni** in basso a sinistra mostra
lo stato della stampante con un pallino:
verde = pronta, arancione = stampa in corso, rosso = errore (il motivo
compare accanto), grigio = serve il login. Toccandolo si apre il **menu
Cassa**:

- **Tastiera**: mostra/nasconde la tastiera virtuale di Windows. Il tipo si
  sceglie in Impostazioni: touch moderna, oppure tastiera su schermo
  classica (una finestra mobile, utile se quella touch non compare).
  Suggerimento: in *Impostazioni di Windows → Ora e lingua → Digitazione →
  Tastiera virtuale* puoi farla comparire **da sola** toccando un campo di
  testo.
- **Esci da schermo intero / Schermo intero** (esce anche dalla modalità
  chiosco).
- **Impostazioni stampante** (anche con Ctrl+Maiusc+P).
- **Chiudi programma**, con conferma: finché è chiuso le stampe dai telefoni
  restano in coda.

**Chiudere il programma** (`src/closeTill.js`) si può anche senza aprire quel
menu: **«Chiudi»** è sempre in alto a destra, in ogni sezione; e c'è «Chiudi
programma» sulla cassa bloccata (**senza PIN**: chi chiude il locale può non
averlo; alla riapertura è ancora bloccata) e nella schermata di accesso. La
conferma dice quanti tavoli restano aperti e come riaprirlo. Solo alla cassa:
un telefono chiude le app da sé.

**"Esci" (logout) alla cassa chiede conferma.** Dopo un'uscita voluta non
rientra da solo, così si può accedere con un altro account, ma basta un
tocco su **"Accedi come cassa@…"**. Riavviando o ricaricando il programma
l'accesso torna automatico. Sui telefoni "Esci" funziona come prima, senza
conferma.

**"Rientra come …" (telefono e cassa).** Dopo un'uscita, voluta o per
sbaglio, la schermata di accesso mostra sopra email e password l'ultimo
account entrato da quel dispositivo ("Rientra come Mario", con l'email
sotto): un tocco e si rientra, senza riscrivere la password. Email e nome
stanno in `localStorage`; la password è cifrata (AES-GCM) in IndexedDB con
una chiave creata sul dispositivo e non esportabile (`src/lastStaffAccount.js`):
una copia della memoria del browser non la rivela, solo questa pagina su
questo dispositivo può usarla. Se nel frattempo la password è cambiata, il
tocco compila l'email e chiede la password nuova. "Non sei tu?" toglie
suggerimento e password (telefono o portatile condiviso). Alla cassa, se
l'ultimo account è quello salvato nel programma resta solo "Accedi come …",
che usa le credenziali del programma.

Impostazioni:

- **Stampante:** indirizzo IP e porta, **Verifica stato** (raggiungibile,
  modello, carta presente/quasi finita/esaurita, coperchio aperto, offline),
  **Stampa di prova** (funziona anche senza internet), **Cerca stampanti in
  rete** (scansione della rete locale sulla porta 9100, con modello e
  pulsante "Usa questa").
- **Account della cassa:** credenziali salvate e accesso automatico (§3.3).
- **Schermo e tastiera:** avvio a schermo intero, modalità chiosco
  (impedisce di uscire dallo schermo intero da tastiera), zoom
  dell'interfaccia (80–150%, utile sul 12"), avvio automatico, tipo di
  tastiera virtuale.
- **Aggiornamenti del programma:** stato, "Controlla aggiornamenti",
  "Installa e riavvia".
- **Avanzate:** nome della postazione (registrato su ogni stampa),
  indirizzo dell'app, **Ricarica app**, strumenti sviluppatore, **Chiudi
  programma**.

Tasti, se è collegata una tastiera: **F11** schermo intero, **F5** o
**Ctrl+R** ricarica, **Ctrl+Maiusc+P** impostazioni, **Ctrl+Maiusc+I**
strumenti sviluppatore.

Le impostazioni sono salvate in `%APPDATA%\Masseria Cassa\settings.json`,
le credenziali (cifrate) in `login.json` nella stessa cartella.

## 4.1 Interfaccia della cassa (Sala)

Dentro il client Windows la Sala ha un'interfaccia propria, a tutto schermo
e in stile cassa POS (`src/TillSala.jsx`). Usa gli stessi dati e le stesse
regole della Sala da telefono (`src/sala-shared.jsx`), quindi la cassa può
sostituire il telefono di un cameriere: aprire tavoli, prendere e inviare
comande, preconto, chiusura.

- **Un'unica interfaccia, senza Dashboard:** alla cassa si entra subito
  nella Sala. Le sezioni stanno sempre nella barra in alto: **Tavoli ·
  Prenotazioni · Storico** e, per gli account admin, **Menù · Statistiche**.
  A destra ci sono l'ora, il turno e l'utente. L'area Cucina non esiste più
  (né alla cassa né sui telefoni): in cucina arriva la comanda stampata
  (§2.1). Un account rimasto con il vecchio ruolo "cucina" vede un
  messaggio che chiede di cambiargli ruolo.
- **Tavoli:** griglia che riempie lo schermo, ordinata per numero. Ogni
  riquadro mostra numero, nome, coperti, tempo, totale e lo stato **scritto**
  su un colore fisso (vedi *Stato dei tavoli senza cucina* sotto). A destra
  ci sono le prenotazioni di oggi (`ReservationCard`, `OrderUi.jsx`):
  toccando la scheda si apre la prenotazione in Prenotazioni (dettagli,
  modifica, avvio), "Avvia" apre subito il tavolo.
- **Note per la sala** (`StaffNotes.jsx`, uguali sul telefono): in cima ai
  Tavoli, messaggi a testo libero per i colleghi (piatto del giorno, piatti
  finiti…), con chi li ha scritti e quando. Li scrive, corregge ed elimina
  tutto il personale; "Solo per oggi" sparisce a fine servizio (alle 5),
  "Finché non la tolgo" resta. Dentro ogni tavolo una riga li richiama e si
  apre al tocco.
- **Piatti da inviare:** il **−** sul riquadro ne toglie uno (prima dalla
  riga senza nota). Restano nel `localStorage` del dispositivo
  (`orderDrafts.js`) finché non si inviano o si chiude il tavolo: uscire dal
  tavolo o ricaricare la pagina non li perde, e il riquadro del tavolo dice
  "N piatti da inviare". Solo su quel dispositivo: gli altri li vedono dopo
  l'invio.
- **Note rapide** (`quickNotes.js`, uguali sul telefono): nella modifica
  riga, sotto "Nota per la cucina", pulsanti con le note più usate. Le
  scrive il ristoratore in **Gestione menù**: nella categoria (valgono per
  tutti i suoi piatti) e nel singolo piatto (in più, mostrate per prime),
  separate da virgola; con `/` se ne sceglie una sola ("Al sangue / Media
  cottura / Ben cotta"). Stanno nel menù, quindi anche nel backup JSON.
  Scrivono nella nota della riga, che resta libera; un secondo tocco le
  toglie. Su una riga già inviata la nota cambiata non si ristampa: lo
  schermo dice di avvisare la cucina a voce.
- **Ripeti** (`repeatOrder.js`, uguale sul telefono): sopra le categorie, i
  piatti già inviati al tavolo che in Gestione menù sono **Ripetibili** (sul
  piatto o su tutta la categoria; di solito le bevande), al massimo 5,
  dall'ultimo. Un tocco ne
  mette un'altra tra i piatti da inviare, con la stessa nota e il prezzo del
  menù (mai lo sconto o "Offerto"); **−** la toglie. Gli altri piatti si
  ripetono dalla modifica della riga inviata.
- **Nuovo tavolo:** tastierino numerico a schermo (la cassa non ha
  tastiera), coperti con +/−, nome e note facoltativi. Se il tavolo è già
  aperto lo segnala e offre "Vai al tavolo".
- **Comanda:** a sinistra **tutte le categorie in una griglia** sempre
  visibile (nome, quanti piatti e quanti "da inviare", mai una striscia che
  scorre di lato) e sotto i piatti a riquadri con la **foto in
  miniatura** quando c'è (la stessa del menù dei clienti; tocco = +1, con il
  conteggio sul riquadro). Sotto l'intestazione del tavolo, categorie e
  piatti **scorrono insieme**, così con un menù lungo, su uno schermo
  piccolo o con lo zoom del client l'ultimo piatto si raggiunge sempre; se
  i piatti della categoria toccata partono troppo in basso, l'elenco sale da
  solo fino a mostrarli. **Niente ricerca dei piatti alla cassa** (né campo
  né etichette): la barra di ricerca con le sue etichette occupava metà
  dello schermo e copriva i piatti; si sceglie dalle categorie. La ricerca
  resta solo sul telefono (§4.2) e nel menù dei clienti, ed è l'unica
  differenza voluta della comanda tra i due dispositivi. A destra, nella barra
  laterale, lo scontrino del tavolo ("Da inviare" e "Già inviato") e, sempre
  nello stesso posto in basso, Totale, **Invia comanda**, **Stampa
  preconto** (stampa diretta, con lo stato della stampa sotto) e **Chiudi
  tavolo** (con conferma).
- **Modifica di una riga** (anche già inviata): si tocca la riga nello
  scontrino e l'editor si apre **nella barra laterale**, senza cambiare
  schermata (il totale e il tavolo restano in vista: è il modello delle
  casse POS più diffuse). Si possono cambiare **quantità**, **prezzo**
  (*Pieno*, *Offerto* = 0 €, sconti rapidi *−10/−20/−50%*, *Altro* = prezzo
  libero dal tastierino, in centesimi come sulle casse), **nota** e
  **rimuovere** la riga (con conferma se già inviata). Nulla cambia finché
  non si preme **Salva**. Il prezzo cambiato resta sulla riga con il motivo
  ("Offerto", "Sconto 20%", "Prezzo modificato") e il prezzo del menù: tutti
  i totali (preconto, storico, statistiche) usano il prezzo effettivo, e sul
  preconto stampato compare ad esempio "Caprese (offerto)". Con il preconto
  confermato le righe già inviate sono bloccate.
- **Stato dei tavoli senza cucina:** non c'è un tablet in cucina, quindi la
  cassa non mostra più stati "uscita": i riquadri dicono *Da ordinare*,
  *Comanda inviata* (verde) o *Preconto stampato / confermato* (blu).
- **Storico:** elenco delle comande chiuse per giorno a sinistra, dettaglio
  nella barra laterale con **Ristampa preconto** (e, per l'admin, elimina
  dallo storico con conferma).
- **Prenotazioni:** calendario grande a sinistra (per ogni giorno
  prenotazioni e coperti), prenotazioni del giorno al centro con lo stato
  scritto (*Prenotata*, *Al tavolo*, *Annullata*…), scheda o modulo nella barra
  laterale. Nel modulo gli orari si scelgono a tocco (gli stessi del modulo
  di prenotazione del sito: pranzo 12:30–14:30, cena 20:00–22:30), coperti e
  tavolo con +/−; un solo **Salva prenotazione** (nasce già confermata, non
  c'è più "da confermare"); azioni Modifica / Annulla e **Avvia**
  (il giorno stesso: apre il tavolo, chiedendo il numero col tastierino se
  manca).
- **Menù** (solo admin, `src/TillMenu.jsx`): stesso schema della comanda.
  A sinistra le categorie in griglia (con quanti piatti, "nascosta" se lo è)
  e i piatti a riquadri con la foto in miniatura; ogni riquadro dice
  prezzo e, scritto, *Non in comanda*, *Nascosto* o *Fuori menù*.
  - **Piatto nella barra laterale**: nome, prezzo dal tastierino (in
    centesimi; parte dal prezzo attuale e la prima cifra ne inizia uno
    nuovo) o "Su richiesta", interruttori grandi *In comanda* /
    *Disponibile* / *Fuori menù*, descrizione, etichetta, costo interno (dal
    tastierino), tag di ricerca, foto, categoria. Nulla cambia finché non si
    preme **Salva** (bloccato finché un tastierino è aperto: si conferma con
    «Usa»). In un piatto nuovo *In comanda* segue la categoria scelta, finché
    non lo si tocca a mano.
    *Sposta prima/dopo* ed *Elimina* (con conferma) agiscono subito.
  - **Nessun piatto selezionato**: la barra mostra la categoria (nome,
    sottotitolo, visibilità, *Tutti/Nessuno in comanda*, posizione,
    eliminazione).
  - **Impostazioni** (`src/MenuSettings.jsx`): un elenco, ogni voce un
    pannello con **Salva** in fondo — *Locale e grafica* (nome, località,
    frase di apertura, nota a piè di pagina, tema), *Coperto e ricerca*
    (coperto adulti/bambini dal tastierino, ricerca piatti), *Link e social*
    (recensioni Google/TripAdvisor, Instagram, Facebook, shop: link e
    interruttore "Mostra"), *Traduzioni* (per lingua: traduzione automatica
    dei testi mancanti, ogni testo correggibile a mano, eliminazione con
    conferma), *Personale* (proprietario — "Diventa proprietario" se non
    c'è, "Passa la proprietà…" per il proprietario —; nuovo account con
    nome, email, password e ruolo, oppure ruolo a un account esistente dal
    suo UID: il proprietario sceglie Cameriere o Amministratore,
    l'amministratore aggiunge solo camerieri; "Togli accesso" con conferma
    solo su chi ha un ruolo più basso del proprio, mai sul proprio account),
    *Blocco cassa* (PIN da 4 a 12 cifre dal tastierino, blocco dopo 1–30
    minuti senza tocchi o "Mai", bloccata all'avvio: vale **solo alla
    cassa** — sul telefono la pagina c'è per impostarlo, ma il telefono non
    si blocca, lo fa già da sé — vedi sotto), *Stampa del menù* (lingua, contenuto, impaginazione,
    categorie → anteprima di stampa / PDF), *Backup* (scarica il JSON;
    ripristino da file con conferma, subito su tutti i dispositivi) e *Vedi
    il menù dei clienti*. Non c'è più un editor "completo" separato (ex
    `Admin.jsx`): tutto il menù si gestisce da qui, con una modifica alla
    volta salvata subito sul server — non esistono più modifiche "in
    sospeso" da salvare o scartare.
  - **Ogni "Salva" modifica solo i campi cambiati di quel piatto o di quella
    categoria** (non quelli rimasti com'erano all'apertura del pannello),
    dentro una
    transazione sul menù com'è sul server in quel momento: la cassa resta
    aperta tutto il giorno e non riscrive mai la sua copia intera,
    cancellando ciò che è stato cambiato nel frattempo da un telefono. Le
    modifiche fatte altrove compaiono da sole, senza ricaricare (anche nella
    Sala: prezzi e piatti nuovi).
- **Statistiche** (solo admin, `src/TillStats.jsx`): periodo a tocco (Oggi,
  Ieri, Ultimi 7 giorni, Ultimi 30 giorni, Mese corrente, Anno corrente) o
  date libere (Personalizzato), numeri grandi (incasso, scontrino medio,
  coperti, comande, piatti, margine), confronto con il periodo precedente o
  con un altro periodo (variazione scritta con freccia), classifica dei
  piatti per quantità/incasso/margine e, nella barra laterale, piatti
  ordinati meno, incasso per categoria, per cameriere, per ora e per giorno
  della settimana — elenchi con barre, leggibili senza grafici. Sezioni con
  il titolo, sempre nello stesso ordine: **Vendite**, **Visite al menù**,
  **Piatti più venduti**, poi i dettagli. *Visite al menù*
  (`src/menuViews.js`): visite nel periodo (con la variazione se c'è un
  confronto), media al giorno, giorno migliore e un grafico a colonne (una al
  giorno, una al mese oltre i ~2 mesi; tocco su una colonna → giorno e
  numero) oppure l'elenco. Una visita = un dispositivo che apre il menù
  pubblico in un giorno; non contano i dispositivi dello staff né la cassa.
- **Stampa interrotta:** se il programma della cassa si chiude mentre sta
  stampando, dopo 30 secondi chi ha chiesto la stampa vede "La stampa si è
  interrotta" e può premere **Riprova stampa**.
- **Niente "Esci"** in nessuna parte della web app alla cassa (client
  ≥ 1.4.0): il logout è in *Impostazioni → Account della cassa → Esci
  dall'account…*, nascosto in un pannello richiudibile e con doppia
  conferma. Le credenziali restano salvate: per rientrare basta "Accedi come …".

Principi seguiti (nessuna invenzione da zero):

- **Bersagli touch ≥ 48px**, distanziati: Material Design (48dp), Apple
  Human Interface Guidelines (44pt), WCAG 2.2 — 2.5.5 (44px, AAA) e 2.5.8
  (24px, minimo AA).
- **Icone con etichetta di testo sempre visibile**, in particolare per la
  navigazione (Nielsen Norman Group, "Icon Usability"): da qui il pulsante
  **Indietro** con freccia + testo, alto 48px e con bordo, sempre in alto a
  sinistra, sia sul telefono sia alla cassa (`BackButton` in `shared.jsx`).
- **Pratiche comuni delle casse per la ristorazione:** stato dei tavoli
  leggibile senza aprirli, colore mai unico indicatore, schermate semplici
  e senza ingombri durante la presa della comanda, comandi sempre nella
  stessa posizione, pensare a chi la usa per la prima volta.
- **Euristiche di Nielsen:** visibilità dello stato del sistema
  (sincronizzazione, stampa, aggiornamenti), prevenzione degli errori
  (conferme, tavolo già aperto), riconoscere invece di ricordare (riquadri e
  schede invece di codici).

Ogni funzione nuova va fatta in entrambe le versioni (regola in `CLAUDE.md`).

#### Blocco della cassa con PIN (solo alla cassa)

Facoltativo, impostato da **Menù → Impostazioni → Blocco cassa**
(amministratore o proprietario, dalla cassa o dal telefono; dati in
`config/tillLock`, `src/tillLockData.js`). Quando è attivo la cassa
(`TillSala.jsx`) mostra la schermata **Cassa bloccata** (`TillLock.jsx`):

- dopo i minuti scelti senza tocchi (1, 2, 5, 10, 30 o "Mai"), all'avvio se
  scelto, oppure subito col pulsante **Blocca** nella barra in alto;
- si apre col PIN (solo cifre, da 4 a 12) dal tastierino a schermo — o dalla
  tastiera, se c'è: il PIN giusto apre da solo, **Sblocca** dice "PIN
  errato" se è sbagliato; le cifre non si vedono mai, solo i pallini;
- resta bloccata dopo un ricaricamento o un riavvio del programma;
- intanto la stazione di stampa lavora: preconti e comande dai telefoni
  escono lo stesso;
- se un amministratore spegne il blocco, la cassa si riapre da sola.

Solo alla cassa (eccezione voluta alla regola "una schermata per due
dispositivi"): un telefono ha già il suo blocco schermo. La pagina delle
impostazioni c'è anche sul telefono, così un PIN dimenticato si cambia da
lì. Il menu Cassa nativo del client (rotella in basso a sinistra) resta
raggiungibile anche a cassa bloccata.

**Solo sul telefono e nel browser**, non alla cassa: la richiesta di confermare
condizioni d'uso e informativa privacy, e il benvenuto della video guida.
L'account della cassa è condiviso, quindi nessuno può confermare per gli altri.
I testi si aprono comunque da Impostazioni (`docs/legale.md`).

**Guida**, nella barra in alto, apre i video girati sulla schermata della
cassa, sopra quello che si sta facendo: chiudendola la comanda è ancora lì. È
per tutti, non solo per chi amministra (`docs/tutorial.md`).

- **Niente comandi a voce alla cassa**: il programma Windows non ha il
  riconoscimento della voce del browser. Sul telefono ci sono
  (`docs/canali-clienti.md`). «Richieste dei clienti» invece c'è su entrambi,
  in cima a Prenotazioni, con quante aspettano sulla sezione.

### 4.2 App del telefono (area staff)

Sul telefono (e in qualunque browser fuori dalla cassa) l'area staff è
un'app sola, `src/PhoneApp.jsx`, costruita con gli stessi principi e gli
stessi pezzi della cassa (`TillUi.jsx`, `OrderUi.jsx`), disposti per
l'uso a una mano su uno schermo da 6":

- **Niente Dashboard:** dopo l'accesso si apre subito **Tavoli**. Le sezioni
  stanno nella **barra in basso** (Tavoli · Prenotazioni · Storico e, per
  gli admin, Menù · Statistiche), con icona ed etichetta sempre visibili; i
  tavoli aperti sono il badge su Tavoli. In alto: nome della sezione, chi è
  collegato, il turno, **Guida** (i video: anche dentro un tavolo) e **Profilo** (zoom, condizioni e privacy, "Esci"). La sezione resta nell'URL (`?sezione=…`):
  il tasto Indietro e un ricaricamento restano lì.
- **Tavoli:** riquadri a due colonne (numero, nome, coperti, tempo, totale,
  stato scritto su colore fisso come alla cassa); **Nuovo tavolo** è il
  pulsante flottante in basso a destra. Il modulo del nuovo tavolo è a
  schermo intero (numero dalla tastiera numerica del telefono, coperti con
  +/−, avviso se il tavolo è già aperto con "Vai al tavolo"). In cima, le
  prenotazioni di oggi (stessa `ReservationCard` della cassa): toccando la
  scheda si apre la prenotazione in Prenotazioni, "Avvia" apre subito il
  tavolo.
- **Comanda:** schermata intera senza le barre dell'app. In alto il tavolo e
  i coperti; sotto, la ricerca e, già all'apertura, le **categorie in una
  griglia** (nome, quanti piatti, quanti "da inviare"): tutte visibili a
  colpo d'occhio senza toccare nulla, un tocco porta alla sezione. Quando la
  griglia esce dallo schermo compare sotto la ricerca il pulsante
  **Categorie · (categoria in vista)**, che segue lo scorrimento e riapre la
  griglia da qualunque punto; tornando in cima sparisce. I piatti a **riquadri in due
  colonne: un tocco = uno in più**, con il conteggio sul riquadro e la foto
  in miniatura quando c'è; con un piatto scelto compare **−** sul riquadro,
  che ne toglie uno senza aprire la comanda. Note per la sala e piatti da
  inviare conservati: come alla cassa (§4.1). In basso una barra che non si sposta mai: **Comanda** (quanti da
  inviare e totale) a sinistra, **Invia comanda (N)** — o **Preconto**
  quando non c'è nulla da inviare — a destra. Lo stato della comanda per la
  cucina (e "Ristampa"/"Ignora" se non è stata stampata) sta sopra la barra.
- **Comanda del tavolo** (tocco su "Comanda"): pagina a schermo intero con
  "Da inviare" (− / + su ogni riga; con una sola porzione il "−" diventa
  "Rimuovi") e "Inviata", totale, Invia comanda, Preconto e **Chiudi
  tavolo** (con conferma). Toccando una riga si apre la **modifica riga**
  della cassa: quantità, nota per la cucina, prezzo (Pieno, Offerto,
  −10/−20/−50%, Altro dal tastierino), Rimuovi — tutto solo con **Salva**.
- **Menù** (solo admin): la stessa schermata della cassa (`TillMenu.jsx`,
  `MenuSettings.jsx`) in una colonna: categorie in griglia, riquadri dei
  piatti con la foto, "Nuovo piatto", e in alto Nuova categoria / Impostazioni. Il
  piatto, la categoria e ogni impostazione si aprono a pagina intera con
  **Salva** sempre in fondo; ogni "Salva" modifica solo i campi cambiati.
- **Prenotazioni, Storico, Statistiche**: le stesse schermate della cassa
  (`TillReservations.jsx`, `TillHistory.jsx`, `TillStats.jsx`) in una
  colonna, con la scheda o il modulo a pagina intera. "Avvia" di una
  prenotazione porta ai Tavoli e apre la comanda; al contrario, toccando una
  delle prenotazioni di oggi nei Tavoli si apre la sua scheda in
  Prenotazioni (tornando poi a Prenotazioni dalla barra si riparte
  dall'elenco). Lo Storico apre ogni
  comanda come preconto (ristampa, "Stampa dal browser", per l'admin
  eliminazione e "Svuota storico", sempre con conferma). Le Statistiche
  hanno periodi a tocco o date libere, confronto con il periodo precedente
  o con un altro periodo, classifiche, incasso per ora e per giorno della
  settimana, piatti ordinati meno.
- **Preconto** (dalla comanda): pagina intera con l'anteprima del
  documento non fiscale, **Stampa** (alla cassa, con lo stato in tempo
  reale), "Stampa dal browser" e **Conferma preconto** (con conferma: le
  righe inviate non si modificano più). Per togliere una riga si usa la
  modifica riga, come alla cassa.
- **Accesso e messaggi** (`staff-shared.jsx`): la schermata di accesso,
  "Rientra come …" e i messaggi (account senza ruolo, ecc.) usano gli
  stessi pezzi e lo stesso aspetto dell'app.
- **Zoom** (solo telefono e tablet, `src/common/displayZoom.js`): da «Profilo» nella barra in
  alto, pagina intera con i livelli 80–150%. L'anteprima è immediata (la
  pagina si ridispone davvero: il livello cambia la larghezza del meta
  viewport, quindi anche la disposizione telefono/tablet di
  `useCompactLayout`); **Salva** lo tiene nel `localStorage` del dispositivo,
  tornando indietro senza salvare si torna al livello di prima. Su un
  computer la pagina rimanda allo zoom del browser (Ctrl/⌘ + e −), che lì
  esiste già. **Non c'è alla cassa**: il client Windows ignora il meta
  viewport e lo schermo della cassa è fisso.
- **Tablet** (oltre 760px di larghezza, es. 10" in verticale; un 7" in
  verticale usa la disposizione del telefono): i Tavoli usano tutta la
  larghezza (più colonne di tavoli, prenotazioni di oggi e chiusi nel
  turno affiancati); la comanda di un tavolo è divisa come alla cassa —
  piatti a sinistra, **comanda sempre visibile in una colonna a destra**
  (Invia, Preconto, Chiudi tavolo), dove si aprono anche la modifica riga e
  il preconto; niente barra in basso. Prenotazioni, Storico, Menù e
  Statistiche avevano già la disposizione della cassa.
- **Numero prima del nome:** ovunque (tavoli, comanda, Storico, preconto
  stampato) il tavolo è "Tavolo N" in grande e il nome (della prenotazione o
  scelto all'apertura) piccolo, in secondo piano (`tableIdentity`). Anche la
  scheda di una prenotazione di oggi nei Tavoli, se ha già il tavolo, mostra
  prima il numero.
- **Installabile:** nell'area staff (solo lì, non nel menù pubblico) c'è il
  manifest `public/staff.webmanifest`: da Chrome/Safari "Aggiungi a
  schermata Home" la apre a tutto schermo come un'app. Orientamento libero
  (`"orientation": "any"`): su un tablet si usa anche in orizzontale.

Principi in più rispetto alla cassa, per il telefono: azioni principali
nella parte bassa dello schermo, raggiungibile col pollice; barra di
navigazione in basso con 3–5 destinazioni (Material Design); schermate
operative a pagina intera invece di finestre sovrapposte; testo ≥ 16px nei
campi (niente zoom automatico su iOS); nessuno scorrimento laterale a
393px di larghezza.

## 5. Risoluzione problemi

| Sintomo | Cosa fare |
|---|---|
| Sul telefono resta "La cassa non ha ancora preso la stampa" | Il client della cassa è acceso? È stato fatto il login (pallino non grigio)? La cassa è connessa a internet? |
| "La stampante non risponde" / "Indirizzo non raggiungibile" | Stampante accesa, cavo di rete collegato? Poi **Verifica stato**. Se l'IP è cambiato: **Cerca stampanti in rete → Usa questa → Salva**. |
| "Carta esaurita" | Sostituisci il rotolo, poi **Riprova stampa** dal preconto. Per le comande cucina: i tavoli con "Comanda cucina non stampata" → apri il tavolo → **Ristampa comanda cucina**. |
| Una bibita esce sulla comanda della cucina (o un piatto non esce) | Cassa → Menù → tocca il piatto → **In comanda** → Salva. Per tutte le bevande insieme: scheda Bevande → **Nessuno in comanda**. |
| Alla cassa non ci sono Menù e Statistiche | Servono a un account **admin**: cambia `role` dell'account della cassa (§3.3). |
| Caratteri strani al posto di accenti o € | La stampante non è in CP858: segnalalo, il layout si corregge in `src/escpos.js` con un semplice deploy. |
| Schermata "Impossibile caricare l'app" | Manca internet sulla cassa. La pagina riprova da sola ogni 30 secondi, oppure premi **Riprova**. |
| Interfaccia troppo piccola o grande | Impostazioni → Zoom interfaccia. |
| "Accesso automatico non riuscito" | Password dell'account della cassa cambiata: aggiornala in Impostazioni → Account della cassa. |
| La tastiera touch non compare | Impostazioni → Tastiera virtuale → "Tastiera su schermo classica". |
| Il programma "non si apre" subito dopo un aggiornamento | Probabilmente l'installer sta ancora lavorando: aspetta un minuto, si riapre da solo. Dalla 1.3.0 riaprirlo in quel momento mostra la notifica "Aggiornamento in corso" ed esce senza fare danni; se è già aperto, toccare l'icona porta in primo piano la finestra esistente (mai una seconda copia). Nel Task Manager **una** sola copia del programma conta comunque 5–6 processi "Masseria Cassa" (principale, GPU, rete, pagina…): è normale. |
| Comportamenti strani da capire | Impostazioni → Avanzate → **Apri cartella log** (`%APPDATA%\Masseria Cassa\logs\main.log`): avvii, seconde aperture, aggiornamenti, errori di caricamento. |
| Download dell'installer bloccato da Edge | §3.1. Dalla 1.1.0 non serve più riscaricarlo: si aggiorna da solo. |

## 6. Sviluppo e rilascio

- Codice: `desktop-client/` (Electron 44). `src/main.js` (finestra, IPC,
  controllo aggiornamenti del sito), `src/printer.js` (TCP, stato, ricerca,
  stampa di prova), `src/keyboard.js` (tastiera virtuale), `src/credentials.js`
  (account della cassa, cifrato con safeStorage), `src/updater.js`
  (aggiornamento automatico del client, electron-updater), `src/preload.js` (bridge `window.mdpDesktop`, contratto
  in `src/desktop.js` della web app), `src/settings.*` (finestra impostazioni).
- Sicurezza: `contextIsolation` + `sandbox` attivi. Ogni chiamata del bridge
  viene accettata solo se arriva dall'origine dell'app configurata. I link
  ad altri siti si aprono nel browser di sistema.
- Avvio locale: `cd desktop-client && npm install && npx install-electron &&
  npm start`. Per puntarlo all'emulatore, imposta in Impostazioni
  l'indirizzo dell'app `http://localhost:5173/?area=staff` (con
  `npm run dev:local` avviato).
- Installer: `npm run dist:win` (funziona anche da macOS) genera
  `desktop-client/dist/Masseria-Cassa-Setup.exe` (+ `latest.yml` per gli
  aggiornamenti automatici).
- **Rilascio:** aggiorna `version` in `desktop-client/package.json`, poi
  `git tag cassa-v1.1.1 && git push origin cassa-v1.1.1` (la versione del tag
  vince comunque su quella del file).
  Il workflow `.github/workflows/desktop-client-release.yml` costruisce
  l'installer su Windows e lo pubblica come ultima GitHub Release, che è il
  file a cui punta il link di download. Serve **solo** quando cambia
  `desktop-client/`; il resto arriva con il normale deploy.

## 7. Matrice di copertura dei test

| Comportamento | Test |
|---|---|
| Codifica CP858 (accenti, €, caratteri tipografici, lettere sconosciute) | `tests/escpos.spec.js` |
| Nessuna riga oltre le 42 colonne; importo a destra sulla prima riga | `tests/escpos.spec.js` |
| Contenuto dello scontrino (righe, note, coperto, totale, messaggio, non fiscale, taglio) | `tests/escpos.spec.js` |
| Logo → raster `GS v 0` largo quanto la carta; fallback testuale senza logo | `tests/escpos.spec.js` |
| Telefono: "Stampa" accoda, stato "in attesa" con cassa spenta | `tests/receipt-printing.spec.js` |
| Cassa accesa dopo: prende la richiesta in coda, stampa, il telefono vede "Stampato" | `tests/receipt-printing.spec.js` |
| Browser normale: niente pulsante stampante, "Stampa dal browser" presente | `tests/receipt-printing.spec.js` |
| Errore di stampa: messaggio sul telefono, pallino rosso alla cassa, "Riprova stampa" | `tests/receipt-printing.spec.js` |
| Stato HACCP: di base alle 11:30 tranne il lunedì; stampa dall'ora scelta in poi (cassa accesa dopo), mai nei giorni esclusi; valori non validi → di base | `tests/haccp-print.spec.js` |
| Stato HACCP: scontrino ESC/POS (42 colonne, mucca raster, titolo grande, fascia in negativo, CP858, taglio; senza mucca esce lo stesso) | `tests/haccp-print.spec.js` |
| Telefono: Impostazioni → Stampa stato HACCP — giorni e ora con i tasti, "Salva" solo se cambia, persistenza, prossima stampa scritta, "Stampa ora" accoda | `tests/haccp-print.spec.js` |
| Cassa: stampa HACCP programmata una sola volta al giorno anche con due casse; senza ruolo "cassa" nell'HACCP esito spiegato, stampante "pronta"; "Stampa ora" con "Riprova stampa" | `tests/till-sala.spec.js` |
| Regole: impostazioni della stampa HACCP le scrive solo l'amministratore, con i soli campi previsti; il giorno stampato solo con data e ora del server | `tests/firestore-rules.spec.js` |
| Stampe automatiche (logica): da quando partono, cosa manca, i fogli (prenotazioni, calendario, sala e preparazioni per turno, pulizie, cose da fare), larghezza della carta | `tests/auto-print.spec.js` |
| Telefono: Impostazioni → Stampe automatiche — nuova già pronta, cose da fare mancanti, salvare, ricaricare, «Stampa ora», togliere | `tests/auto-print.spec.js` |
| Cassa: stampa automatica una volta sola anche con due casse, sulla stampante scelta; un foglio non letto non ferma gli altri | `tests/till-sala.spec.js` |
| Stampanti: indirizzi solo della rete del locale, una stampante sola per tipo; da telefono aggiunta, prova, scelta nelle stampe automatiche | `tests/auto-print.spec.js` |
| Cassa: stampanti cercate nella rete, prova riuscita e non, programma vecchio spiegato; il vero client manda i byte all'altra stampante e rifiuta indirizzi esterni | `tests/till-sala.spec.js`, `tests/desktop-client.spec.js` |
| Un computer che non stampa (Mac): nessuna stampa presa, nemmeno le automatiche; la spunta nelle impostazioni del programma | `tests/till-sala.spec.js`, `tests/desktop-client.spec.js` |
| Regole: stampanti e stampe automatiche le cambia solo un amministratore; il giorno stampato solo con l'ora del server | `tests/firestore-rules.spec.js` |
| Richiesta in coda da oltre 10 minuti → `expired`, non stampata | `tests/receipt-printing.spec.js` |
| Piantina, aprire: tavolo e numero di persone aprono la comanda; tante persone → consiglio, cambiare toccando o trascinando, indietro, conferma che accosta i tavoli; da elenco e da «Avvia»; «lo stesso» per un tavolo solo | `tests/seating.spec.js`, `tests/floor-plan.spec.js`, `tests/till-sala.spec.js` |
| Tipo di categoria e piatto (vino, primo…) scelto in Gestione menù, il piatto vince sulla categoria; anche dalla chat; ripiego sul nome | `tests/ordering-options.spec.js`, `tests/bot-contract.spec.js` |
| Cassa: «Chiudi» sempre visibile (ogni sezione, dentro una comanda, 1024px), dalla cassa bloccata senza PIN (che resta bloccata alla riapertura) e dalla schermata di accesso; conferma, «No, resta aperto» non chiude | `tests/till-sala.spec.js`, `tests/till-client.spec.js` |
| Cassa: programma troppo vecchio per aggiornarsi da solo — avviso chiaro con «Scarica», chiuso una volta non torna; gli errori lunghi si accorciano | `tests/till-client.spec.js` |
| Client Electron vero: carica la web app, espone il bridge, i byte arrivano alla stampante TCP | `tests/desktop-client.spec.js` |
| Impostazioni native: verifica stato, stampa di prova, errore comprensibile su porta sbagliata | `tests/desktop-client.spec.js` |
| Menu Cassa: tastiera, entra/esci da schermo intero, impostazioni, chiudi con conferma (annulla/conferma) | `tests/till-client.spec.js` |
| Client 1.0.0 già installato: il menu mostra solo "Impostazioni stampante" | `tests/till-client.spec.js` |
| Pulsante del menu Cassa: rotella delle impostazioni con pallino di stato | `tests/till-client.spec.js` |
| Banner interfaccia: nuova versione → "Aggiorna ora" → in corso → "Interfaccia aggiornata" dopo il ricaricamento | `tests/till-client.spec.js` |
| Banner programma: download con %, pronto, installazione; errore chiudibile; "Programma aggiornato alla versione X" una sola volta dopo il riavvio | `tests/till-client.spec.js` |
| Accesso automatico con credenziali salvate; credenziali sbagliate → errore comprensibile | `tests/till-client.spec.js` |
| "Esci" alla cassa: conferma, annulla, nessun rientro automatico dopo uscita voluta, rientro con un tocco | `tests/till-client.spec.js` |
| "Esci" nel browser normale: esce subito senza conferma | `tests/till-client.spec.js` |
| "Rientra come …" dopo l'uscita: ultimo account sopra i campi, rientro con un tocco (password mai in chiaro in `localStorage`), password cambiata → email compilata e password da riscrivere, "Non sei tu?" lo toglie; alla cassa anche senza account salvato e senza rientro automatico, nessun doppione con "Accedi come …" | `tests/staff-home.spec.js`, `tests/till-client.spec.js` |
| Seconda apertura del programma: esce subito, la finestra già aperta resta visibile, riga nel log | `tests/desktop-client.spec.js` |
| Aggiorna ora (programma): avviso con conto alla rovescia prima di chiudere | `tests/till-client.spec.js` |
| Client Electron vero: API 1.1.0/1.2.0 (stato schermo intero, nessuna credenziale, stato aggiornamenti "dev"), errore tastiera fuori da Windows | `tests/desktop-client.spec.js` |
| Cassa: griglia dei tavoli a tutta larghezza, schede e "Nuovo tavolo" ≥ 48px | `tests/till-sala.spec.js` |
| Cassa: apertura con tastierino, comanda a riquadri per categoria, nota dall'editor, invio, stato e totale sul riquadro del tavolo | `tests/till-sala.spec.js` |
| Cassa: niente ricerca piatti (né campo né etichette), si sceglie dalle categorie; tavolo già aperto segnalato con "Vai al tavolo", chiusura con conferma e tavolo nello Storico | `tests/till-sala.spec.js` |
| Cassa: menù lungo (12 categorie × 10 piatti) su schermo 1024×738 — categorie e piatti scorrono insieme con la rotellina, l'ultimo piatto si raggiunge e si aggiunge, niente tagliato sotto il bordo | `tests/till-sala.spec.js` |
| Nessun "Esci" alla cassa con client 1.4 (tutte le sezioni e le impostazioni del menù); logout dalle impostazioni senza rientro automatico; "Esci" con conferma per i client 1.1–1.3 | `tests/till-client.spec.js` |
| Telefono: "Indietro" con etichetta e alto almeno 48px | `tests/waiter-order.spec.js` |
| Cassa: modifica riga nella barra laterale (quantità, sconto, offerto, prezzo libero da tastierino), solo con "Salva"; su righe da inviare e già inviate; preconto stampato con "(sconto 20%)"/"(prezzo modificato)" | `tests/till-sala.spec.js` |
| Cassa: rimozione di una riga già inviata con conferma | `tests/till-sala.spec.js` |
| Cassa: nessuno stato "uscita"; riquadro "Comanda inviata" / "Preconto stampato" | `tests/till-sala.spec.js` |
| Cassa: preconto stampato direttamente dalla barra laterale, avviso se ci sono piatti non inviati | `tests/till-sala.spec.js` |
| Cassa: Storico con dettaglio e ristampa preconto | `tests/till-sala.spec.js` |
| Cassa: Prenotazioni — nuova con orari a tocco e un solo "Salva prenotazione" (subito valida, niente "da confermare"), avvio con tastierino che apre il tavolo; calendario con prenotazioni e coperti del giorno | `tests/till-sala.spec.js` |
| Cassa: Tavoli — toccando una prenotazione di oggi si apre la sua scheda in Prenotazioni (giorno e riga selezionati) e da lì si avvia; il tasto rapido "Avvia" sulla scheda apre subito il tavolo | `tests/till-sala.spec.js` |
| Cassa: Prenotazioni — un'avviata lascia l'elenco del giorno e si ritrova tra "avviate, annullate e non presentate"; il cameriere non la elimina (né pulsante né swipe); l'admin la elimina dalla scheda con conferma e il tavolo resta aperto ("Tavolo N (nome)"); swipe lungo col mouse → conferma → eliminata dal server | `tests/till-sala.spec.js` |
| Prenotazioni (telefono): avviata fuori dall'elenco del giorno e tra le avviate, cameriere senza "Elimina" né swipe; admin elimina un'annullata dalla scheda (≥ 48px, "Indietro" la lascia, sparisce anche dopo il ricaricamento); swipe corto scopre "Elimina" senza aprire la scheda, lungo chiede subito conferma | `tests/reservations.spec.js` |
| Regole Firestore: le prenotazioni le elimina solo un admin; quelle scadute anche un cameriere (pulizia automatica) | `tests/firestore-rules.spec.js` |
| Numero prima del nome: scheda di una prenotazione di oggi con tavolo assegnato ("Tavolo N · ora", nome sotto), intestazione della comanda "Tavolo N · nome", riquadro del tavolo "Tavolo N (nome)"; alla cassa "Comanda — Tavolo N" | `tests/reservations.spec.js`, `tests/till-sala.spec.js` |
| Zoom (telefono): da «Profilo» nella barra in alto (≥ 48px), anteprima immediata, "Indietro" senza salvare la annulla, "Salva" in fondo la tiene dopo il ricaricamento (`localStorage`), al 150% nessuno scorrimento laterale e comandi ≥ 48px, ritorno al 100%; dal computer rimanda allo zoom del browser | `tests/phone-app.spec.js` |
| Tablet 10" (800×1280): tavoli a tutta larghezza; comanda in una colonna sempre visibile accanto ai piatti (nessuna pagina intera né barra in basso), aggiunta e invio da lì, preconto nella stessa colonna e ritorno; con lo zoom al 125% passa alla disposizione del telefono | `tests/phone-app.spec.js` |
| Comanda per la cucina: solo piatti "In comanda", ordine del menù, piatti tolti dal menù stampati, AGGIUNTA solo se c'erano già piatti per la cucina, niente da stampare con sole bevande | `tests/escpos.spec.js` |
| Comanda stampata: tavolo a dimensione tripla, piatti a doppia (≤ 21 colonne), note e AGGIUNTA in negativo, grassetto, niente prezzi/logo, taglio subito | `tests/escpos.spec.js` |
| Piatto nuovo: "In comanda" ereditato dalla categoria | `tests/escpos.spec.js`, `tests/till-sala.spec.js` |
| Cassa: "Invia comanda" stampa la comanda (senza bevande), stato "Comanda cucina", nessuna stampa con sole bevande, AGGIUNTA al secondo invio | `tests/till-sala.spec.js` |
| Telefono: dopo "Invia comanda" lo stato della comanda cucina è visibile (in attesa con cassa spenta) | `tests/waiter-order.spec.js` |
| Comanda cucina non stampata (errore): tavolo segnalato nell'elenco, ristampa riaprendo il tavolo anche dopo altri invii e mentre si aggiungono piatti, "Ignora" con conferma | `tests/till-sala.spec.js`, `tests/waiter-order.spec.js` |
| Emoji nelle note stampate come "?", andare a capo sui caratteri stampati | `tests/escpos.spec.js` |
| Aggiungere un piatto/una categoria due volte (riprova dopo timeout) non crea copie | `tests/menu-edit.spec.js` |
| Telefono: comandi del tavolo (coperti, piatti, categorie, barra in basso, quantità, rimuovi, modifica riga, Invia comanda) ≥ 44px | `tests/waiter-order.spec.js` |
| Telefono 6" (393×851): nessuna schermata scorre di lato (sezioni, comanda, comanda del tavolo, modifica riga); barra delle sezioni in fondo con etichette intere | `tests/phone-app.spec.js` |
| Telefono: un tocco = un piatto in più col conteggio sul riquadro; "Invia comanda" nella barra in basso; riga inviata resa "Offerto" dall'editor con "Salva" | `tests/phone-app.spec.js` |
| Telefono: "−" sul riquadro del piatto (≥ 48px, il riquadro non cambia misura) ne toglie uno, prima dalle righe senza nota | `tests/phone-app.spec.js` |
| Telefono: piatti da inviare conservati uscendo dal tavolo e dopo un ricaricamento, segnalati sul riquadro del tavolo; dopo l'invio non si ripropongono, neanche se la pagina si ricarica durante l'invio | `tests/phone-app.spec.js` |
| Note per la sala (telefono): nuova (vuota non si salva), in cima ai Tavoli, vista e corretta da un collega, richiamo nella comanda, eliminazione con conferma, "Solo per oggi" scaduta nascosta, abbandono senza salvare; regole (logica) | `tests/staff-notes.spec.js` (fase propria) |
| Cassa: nota per la sala scritta, vista nella comanda ed eliminata; "−" sul riquadro e piatti da inviare dopo un ricaricamento | `tests/till-sala.spec.js` |
| Note rapide: di categoria e di piatto, alternative con "/", testo scritto a mano conservato (logica); scritte in Gestione menù dal telefono e viste nella comanda; si toccano, si tolgono, avviso sulle righe già inviate; cassa: dalla barra laterale | `tests/quick-notes.spec.js`, `tests/till-sala.spec.js` |
| Ordini e prenotazioni (impostazioni): sconti rapidi e orari prenotabili propri del locale, valori errati rifiutati, effetto in prenotazione; «Ripetibile» per categoria | `tests/ordering-options.spec.js` |
| Ripeti: solo piatti segnati «Ripetibile» e ancora ordinabili, dall'ultimo, stessa nota e prezzo pieno (logica); telefono: riga Ripeti con «−», piatto ripetuto dalla riga inviata, un piatto dopo un "Offerto" si paga; cassa | `tests/repeat-order.spec.js`, `tests/till-sala.spec.js` |
| Archivio del browser (IndexedDB) che non risponde: menù pubblico e area staff si caricano lo stesso (ricarica automatica senza cache), accesso compreso e mantenuto dopo un ricaricamento; in un browser sano nessun ricaricamento | `tests/browser-storage.spec.js` |
| Solo in locale: molti cookie di altri progetti su `localhost` (oltre 8 KB) non impediscono di caricare menù e tavoli dall'emulatore, chiamato su `127.0.0.1` | `tests/browser-storage.spec.js` |
| Regole Firestore: note per la sala — solo il personale legge e scrive, con i campi previsti; chi le ha create non cambia | `tests/firestore-rules.spec.js` |
| Telefono: tutte le categorie in una griglia in cima, già tutta visibile all'apertura senza toccare nulla (con piatti e "da inviare", ≥ 48px, niente scorrimento laterale), che porta alla sezione; passata la griglia compare il pulsante "Categorie: …" che segue la sezione in vista e riapre la griglia (Esc la chiude), e sparisce tornando in cima; l'ultima resta evidenziata anche se non può salire in cima (bug corretto) | `tests/phone-app.spec.js` |
| Telefono: foto in miniatura sui piatti della comanda e della gestione menù (nessun riquadro vuoto senza foto); categorie del menù in griglia | `tests/phone-app.spec.js` |
| Cassa: categorie in una griglia sempre visibile (nessuna oltre il bordo), con piatti e "da inviare"; foto in miniatura sui piatti della comanda e del Menù | `tests/till-sala.spec.js` |
| Visite al menù: aprire il menù pubblico conta una visita per oggi, una sola al giorno per dispositivo; un dispositivo dello staff non conta | `tests/client-view.spec.js` |
| Statistiche (telefono): sezione "Visite al menù" — numero del giorno, variazione col periodo precedente, totale/media/giorno migliore, una colonna al giorno toccabile, elenco, periodo senza visite; sezione "Vendite" | `tests/stats-dashboard.spec.js` |
| Cassa: Statistiche — "Visite al menù" con il numero del giorno e una colonna al giorno | `tests/till-sala.spec.js` |
| Regole Firestore: visite al menù — chiunque può solo iniziare un giorno da 1 o aggiungere 1 (nessun altro valore o campo, nessuna eliminazione), solo il personale le legge | `tests/firestore-rules.spec.js` |
| Telefono: gestione menù rapida — piatto nuovo con prezzo dal tastierino, "Aggiungi piatto"/"Salva" in fondo allo schermo, "Disponibile" spento → "Nascosto" | `tests/phone-app.spec.js` |
| Telefono: area staff installabile (manifest solo nell'area staff, orientamento libero: tablet anche in orizzontale) | `tests/phone-app.spec.js` |
| Tablet ruotato da verticale a orizzontale e ritorno: comanda e Tavoli si ridispongono su tutta la larghezza, nessuno scorrimento laterale | `tests/phone-app.spec.js` |
| Telefono: niente Dashboard, sezioni nella barra in basso (Menù/Statistiche solo admin), tasto Indietro del browser tra le sezioni | `tests/staff-home.spec.js` |
| Telefono: nota, quantità e rimozione di una riga da inviare dalla comanda del tavolo | `tests/waiter-order.spec.js` |
| Menù pubblico in PDF: piatti, prezzi, lingua e menù giusti, più pagine senza spezzare i piatti, errore e nuovo tentativo | `tests/menu-offline.spec.js` |
| Menù pubblico senza rete: si riapre con ricerca, PDF e avviso con la data; non tocca area del personale, HACCP e cassa | `tests/menu-offline.spec.js` |
| Menù pubblico: lingua scelta (`aria-pressed`) e categoria corrente (`aria-current`) leggibili dagli screen reader | `tests/client-view.spec.js` |
| Impostazioni del menù (telefono): elenco e ritorno; Locale e link salvano solo ciò che cambia e il menù pubblico li mostra; tema evidenziato; coperto dal tastierino solo con «Usa» | `tests/menu-settings.spec.js` |
| Impostazioni del menù (telefono): traduzione corretta a mano e lingua eliminata con conferma; ruolo dato a un account esistente (UID) e tolto con conferma | `tests/menu-settings.spec.js` |
| Personale (telefono): nuovo account con nome utente (niente email; un'email o caratteri non ammessi → errore, maiuscole → minuscole) e password (minimo 6 caratteri, "Mostra"), l'admin resta collegato, la persona entra subito col nome utente, col suo ruolo, vede i tavoli e dopo l'uscita "Rientra come" mostra il nome utente; nome utente già usato → errore e nessuno aggiunto; il proprio accesso non si può togliere ("Tu"); niente scorrimento laterale, comandi ≥ 48px, "Crea account" in fondo | `tests/menu-settings.spec.js` |
| Cassa: Personale — l'admin crea un account (solo cameriere, nessuna scelta del ruolo) senza uscire | `tests/till-sala.spec.js` |
| Ruoli: il proprietario sceglie Cameriere/Amministratore, dà il ruolo di amministratore da UID e lo toglie; l'amministratore aggiunge solo camerieri, non vede "Togli" sul proprietario; "Passa la proprietà…" con conferma (annulla) | `tests/menu-settings.spec.js` |
| Ruoli: senza proprietario un amministratore lo diventa dopo conferma (annulla → nulla cambia), poi passa la proprietà a un altro amministratore e torna amministratore | `tests/owner-claim.spec.js` (fase propria) |
| Regole: admin solo camerieri, proprietario admin e camerieri, nessuno toglie il proprietario o ne crea un secondo, presa in carico negata se c'è già; blocco cassa letto dal personale, scritto solo da admin con i campi previsti | `tests/firestore-rules.spec.js` |
| Blocco cassa (telefono): senza PIN non si attiva, PIN corto rifiutato, PIN a lunghezza libera solo a pallini e salvato come hash, tempo e avvio salvati e ritrovati, nessuno scorrimento laterale, "Salva" ≥ 48px, il telefono non si blocca | `tests/menu-settings.spec.js` |
| Novità sul sito (telefono): serata senza data non si salva, salvata → "Sul sito ora" con la data, tolta dal sito → "Non pubblicata" con la data di creazione invariata, eliminazione con conferma (Annulla la lascia), offerta con inizio futuro → "Programmata", "Salva" ≥ 48px, nessuno scorrimento laterale; regole di visibilità e ordine (logica) | `tests/site-news.spec.js` |
| Novità sul sito (cassa): avviso nuovo nell'elenco della barra laterale, eliminato con conferma | `tests/till-sala.spec.js` |
| Regole Firestore: novità sul sito — chiunque legge solo le pubblicate (elenco solo con `published == true`), scrivono solo proprietario e amministratori con i campi previsti, la data di creazione non cambia | `tests/firestore-rules.spec.js` |
| Blocco cassa (cassa): bloccata all'avvio, PIN errato, correzione di una cifra, sblocco automatico, "Blocca", resta bloccata dopo un ricaricamento, sblocco da tastiera; blocco dopo il tempo senza tocchi (un tocco fa ripartire il conto), riapertura se il blocco viene spento; Blocco cassa e Personale nelle impostazioni alla cassa | `tests/till-sala.spec.js` |
| Regole Firestore: un account registrato da fuori o senza ruolo in uso (nessuno, "kitchen") non legge né scrive comande, prenotazioni, stampe, costi, menù, e non si dà un ruolo; il cameriere lavora ma non assegna ruoli; l'admin sì; menù pubblico in lettura | `tests/firestore-rules.spec.js` |
| Impostazioni del menù (telefono): stampa del menù — errore senza categorie, anteprima in una nuova scheda; backup scaricato, file non valido, ripristino che chiede conferma; "Vedi il menù dei clienti" | `tests/menu-settings.spec.js` |
| Scontrino del conto (Atelier) e Studio Stampa del menù: stili tipografici, incisioni 1-bit, disegno/foto retinata, frasi a rotazione, codice QR inciso, dedica rapida al tavolo, stampa di prova alla cassa; fogli impaginati dal vivo, salvataggio modello e download PDF vettoriale (logica, telefono 393px e cassa) | `tests/print-studio.spec.js` |
| Automazioni eseguite dalla cassa: Galleria di ricette pronte, editor Quando/Se/Fai con condizioni E/O e variabili dinamiche, simulazione sui dati reali, esecuzione automatica alla cassa (avviso stampato + nota in sala + slot anti-duplicato) e regole Firestore (logica, telefono 393px e cassa) | `tests/automations.spec.js` |
| Gerarchia Impostazioni stile macOS: 6 categorie con sottocategorie, barra di ricerca istantanea su nome/descrizione/parole chiave, controllo automatico dei limiti (max 7 categorie, max 6 voci/categoria) su telefono 393px e cassa | `tests/settings-tree.spec.js` |
| Grafica: i temi su bianco (Bianco Terracotta/Oliva/Vino) sono nell'elenco e selezionabili; con uno di questi la miniatura della foto sul menù pubblico ha sfondo bianco puro e nessun bordo | `tests/menu-settings.spec.js` |
| Costo interno del piatto dal tastierino nella scheda del piatto, salvato e mantenuto dopo il ricaricamento; scheda aperta prima dell'arrivo dei costi (bug corretto) | `tests/admin-menu-costs.spec.js` |
| Storico (telefono): "Carica altre", comanda come preconto in sola lettura con ristampa, cameriere senza eliminazione, admin elimina con conferma (persistente), "Svuota storico" con conferma | `tests/order-history.spec.js` |
| Prenotazioni (telefono): crea (subito valida, senza Conferma/Rifiuta né "da confermare") e annulla con conferma, vecchie prenotazioni "da confermare" mostrate come le altre (anche nei Tavoli), modulo con un solo "Salva prenotazione" obbligato dal nome e in basso, orario e data liberi, tutti i campi ritrovati in modifica, calendario con mesi e riepilogo per giorno, "Avvia" da Prenotazioni e dai Tavoli | `tests/reservations.spec.js` |
| Dati dei clienti dopo 30 giorni: nome, telefono, note e segni spariscono da prenotazioni, comande e piantina, con statistiche identiche; le recenti restano; la pulizia la fa un dispositivo solo al giorno; dopo un anno spariscono anche i nomi del personale; Storico solo degli ultimi 30 giorni | `tests/data-retention.spec.js`, `tests/reservations.spec.js` |
| Telefono: Tavoli — toccando una prenotazione di oggi (≥ 48px, nessuno scorrimento laterale) si apre la sua scheda in Prenotazioni, da cui si modifica e si avvia; tornando a Prenotazioni dalla barra si riparte dall'elenco | `tests/reservations.spec.js` |
| Statistiche (telefono): numeri e classifiche, importi esatti di "Ieri", esclusione delle chiusure automatiche, periodo personalizzato vuoto, margine senza costi noti, incasso per ora e per giorno in euro, confronto con il periodo precedente e con un altro periodo | `tests/stats-dashboard.spec.js` |
| Telefono: preconto a pagina intera; riga inviata tolta dalla modifica riga, preconto confermato che blocca le righe | `tests/waiter-order.spec.js` |
| Cassa (admin): sezioni Menù e Statistiche nella barra; un cameriere non le vede | `tests/till-sala.spec.js`, `tests/till-client.spec.js` |
| Cassa: Menù — piatto nuovo con prezzo dal tastierino, modifica (disponibile, in comanda) solo con "Salva", eliminazione con conferma, salvataggio verificato sul server | `tests/till-sala.spec.js` |
| Cassa: Menù — le modifiche da un altro dispositivo compaiono da sole e un salvataggio dalla cassa non le cancella (salva solo i campi cambiati, anche con il pannello già aperto) | `tests/till-sala.spec.js` |
| Cassa: Menù — "In comanda" del piatto nuovo segue la categoria scelta; tastierino che riparte dalla prima cifra; costo interno da tastierino; niente "Salva" con un tastierino aperto | `tests/till-sala.spec.js` |
| Cassa: impostazioni del menù nella barra laterale, valgono solo con "Salva" (coperto); nessuna "Gestione completa" | `tests/till-sala.spec.js`, `tests/till-client.spec.js` |
| Cassa: Menù — "Tutti/Nessuno in comanda" per categoria | `tests/till-sala.spec.js` |
| Cassa: Statistiche — periodo a tocco (≥ 48px), numeri, classifica, confronto con il periodo precedente | `tests/till-sala.spec.js` |
| Vecchio ruolo "cucina": nessuna area, messaggio che spiega perché (telefono con "Esci", cassa senza); admin senza area Cucina nella barra delle sezioni | `tests/staff-home.spec.js`, `tests/till-client.spec.js` |
| Regole della sala (logica): tavoli uniti e documenti vecchi, turno e giorno, separare/unire/assegnare, tavolo consigliato, persone per tavolo, spostamenti, dove siede ogni persona, sala rovinata, prospetto e comanda con il solo numero più piccolo, sala disegnata sulla carta | `tests/seating.spec.js` |
| Piantina (telefono): mappa grande (oltre il 70% dello schermo) senza scorrimento laterale; attaccare unisce in un tavolo solo (numero più piccolo) e «Separa» lo divide, senza conferme, «Annulla»; non si trascina finché i dati non sono arrivati; chi aspetta si fa sedere con due tocchi; comanda → «Cambia tavolo» con avviso per la cucina; due gruppi diversi restano due; due tocchi girano (anche tavoli uniti) o ingrandiscono; tenere premuto e trascinare sposta i clienti; chi aspetta si trascina al tavolo; sala standard | `tests/floor-plan.spec.js` |
| Piantina: le persone si trascinano dove siedono (capotavola, tavoli uniti, girando il tavolo; «Annulla», «Come di solito», gruppo che se ne va), solo quel giorno; arredi toccati, spostati, girati, tolti con conferma e aggiunti con misure vere, non sopra un tavolo né fuori dalla sala; un cameriere non li cambia | `tests/floor-plan.spec.js`, `tests/till-sala.spec.js`, `tests/seating.spec.js` |
| Piantina, tavolate: per ogni gruppo da 8 a 60 e con la sala mezza occupata l'app fa solo file dritte, o due parallele; si spostano solo tavoli vuoti, mai da muro a muro; una croce fatta dall'app si raddrizza, quella fatta a mano resta | `tests/table-planner.spec.js`, `tests/till-sala.spec.js` |
| Piantina, scritte sul tavolo: numero, persone, nome, orario, bambini (anche solo prenotati) e altri tipi con il loro disegno | `tests/seating.spec.js`, `tests/floor-plan.spec.js`, `tests/till-sala.spec.js` |
| Piantina, «Persone e sedie»: sedie vuote trascinate, staccate, tolte e aggiunte (anche a un tavolo libero), solo quel giorno; chi è ogni persona (uno o più tipi, «Annulla», riassunto, dalla prenotazione alla comanda, prospetto e sala stampata); Impostazioni › Tipi di ospite (nome mancante, colore, disegno, uso sulla mappa) | `tests/seating.spec.js`, `tests/floor-plan.spec.js`, `tests/till-sala.spec.js`, `tests/bot-contract.spec.js` |
| Tendina di un tavolo (tenendo premuto, tasto destro alla cassa): cerchio che si riempie, lasciare prima non fa niente, tutta dentro lo schermo, voci ≥ 48px, toccando fuori o con Esc si chiude; «Cancella il tavolo» (vuoto subito, con piatti conferma, comanda cambiata da un collega, prenotazione che torna in attesa, «Annulla»); «Togli dalla sala» e rimetterlo; «Cambia numero» (nuovo, già usato = scambio, stesso numero, avviso per la cucina, «Annulla», «Sala standard») | `tests/floor-plan.spec.js`, `tests/till-sala.spec.js`, `tests/seating.spec.js` |
| Piantina con il dito e su iPhone: il dito che trema non annulla il cerchio, un tocco di cui si perde il rilascio non blocca il successivo; su Safari la sala è pronta subito (dati non trattenuti) e il tocco lungo non seleziona testo. Serve `npx playwright install webkit`, se no la prova di Safari si salta | `tests/floor-plan.spec.js` |
| Una schermata che non si scarica (rete che salta): l'app si ricarica da sola una volta; se non basta, messaggio con «Ricarica» (≥ 48px) invece della pagina bianca | `tests/app-crash.spec.js` |
| Piantina: aprendo un tavolo la scheda non cambia pulsanti sotto il dito; con la rete lenta o assente dopo poco c'è «Apri la comanda», e al ritorno della rete la comanda è una sola | `tests/floor-plan.spec.js` |
| Tavoli uniti: un contorno solo, che non copre il numero | `tests/seating.spec.js` |
| Ogni schermata dice in quali video della guida si vede | `tests/onboarding.spec.js` |
| Piantina, tavoli stretti: tanti adulti vanno su due tavoli, pigiati solo se non c'è altro; «Unisci al N» e «Annulla»; persone su ogni tavolo unito | `tests/seating.spec.js`, `tests/table-planner.spec.js`, `tests/floor-plan.spec.js`, `tests/till-sala.spec.js` |
| Tavolo torta: si segna e si toglie dalla tendina, resta dopo un ricaricamento, solo quel giorno, non si apre, non si propone, non si unisce | gli stessi |
| Panche: seguono il tavolo, si agganciano (anche a cavallo), si staccano, si aggiungono e si mettono da parte, «Annulla»; sedie che bastano o no; Impostazioni (panche e sedie in tutto); sala stampata | `tests/seating.spec.js`, `tests/floor-plan.spec.js`, `tests/till-sala.spec.js`, `tests/firestore-rules.spec.js` |
| Prenotazione: seggioloni, celiaci… scritti subito, avviso se nel turno i seggioloni non bastano, modifica; lo stesso dall'assistente | `tests/reservations.spec.js`, `tests/bot-contract.spec.js` |
| Impostazioni: Sala e tavoli (aggiungere, numero doppio, uscire senza salvare), Preparazioni | `tests/floor-plan.spec.js` |
| Piantina alla cassa: trascinare e unire, doppio clic che gira, chi aspetta trascinato dall'elenco e poi a un altro tavolo, annullare, aprire e spostare una comanda, far sedere una prenotazione, stampare il prospetto e la sala (errore e nuova prova) | `tests/till-sala.spec.js` |
| Regole di accesso alla sala standard e agli spostamenti del giorno | `tests/firestore-rules.spec.js` |
| Assistente: tavoli uniti occupati, trovati da ogni numero, copiati dalla prenotazione | `tests/bot-contract.spec.js` |
| Primo accesso: due conferme separate e mai già spuntate, testo intero, prova salvata, uscita senza confermare, testo cambiato riproposto; da Profilo si riaprono; chi amministra vede chi ha confermato | `tests/onboarding.spec.js` |
| Video guida: benvenuto una volta sola, video per ruolo e per dispositivo, «Visto» che resta, rivedi e prossimo, video non disponibile; «Guida» da ogni sezione e da dentro un tavolo senza perdere i piatti scelti, con il video di quella schermata; alla cassa nella barra in alto, e nessuna richiesta all'account condiviso | `tests/onboarding.spec.js` |
| Video della guida scaricati dall'assistente; se non risponde, dalla copia sul sito, riprendendo da dov'era | `onboarding.spec.js` |
| Video guida spenti (`features` in `site.config.js`): niente «Guida», benvenuto e Formazione, su telefono e cassa; accesi da una parte sola | `onboarding.spec.js` |
| Formazione: chi amministra vede quanti video ha visto ognuno e quali mancano (secondo il ruolo, anche «da rivedere»), aggiornato da solo; niente su chi non ha confermato l'informativa; tolto l'accesso l'elenco si cancella | `tests/onboarding.spec.js` |
| Regole: conferme solo proprie, con l'ora del server, mai cambiate o tolte; video visti scritti solo dalla persona, letti da lei e da chi amministra, non da un collega | `tests/firestore-rules.spec.js` |
| Archivio del browser bloccato (tutto, o solo quello di Firestore) e server irraggiungibile: il menù si carica senza cache, o un messaggio spiega e la pagina riparte da sola | `tests/browser-storage.spec.js` |
| Comandi a voce (telefono): quantità, note, plurali, nomi con numeri, piatti simili (chiede quale), piatto che non c'è; nella comanda si aggiunge e si annulla, l'invio vuole un tocco; dall'elenco «al tavolo N», tavolo non detto o non aperto; sezioni; microfono bloccato; pulsante assente senza riconoscimento della voce e alla cassa; mai in ascolto da solo | `tests/voice-commands.spec.js`, `tests/till-sala.spec.js` |
| Richieste dei clienti: posti del giorno, accettata = prenotazione e cliente da avvisare (WhatsApp, telefono, invio fallito), rifiuto con conferma, disdetta con la prenotazione giusta, messaggio visto; elenco e dettaglio affiancati alla cassa | `tests/customer-requests.spec.js`, `tests/till-sala.spec.js` |
| Personale: entrare e uscire (dal telefono, con ricaricamento), turni previsti, ore corrette, paga e costi, resoconto; permessi dati e tolti a ognuno (anche nel database); password da cambiare e provvisoria | `tests/staff-hours.spec.js`, `tests/till-sala.spec.js` |
| Un'app sola: stesse tre aree in alto nelle tre app, passaggio animato nel verso giusto (e senza, per chi ha chiesto meno movimento), senza rete si resta con il motivo; HACCP dentro lo stesso sito, copie uguali | `tests/haccp-link.spec.js`, `tests/copie.spec.js`, `tests/assistant-widget.spec.js`; HACCP `tests/production-build.spec.js`, `tests/phone-shell.spec.js`; assistente `e2e/widget.spec.js` |
| «Uso»: tocchi contati solo se acceso, senza persone né dati, mai toccati, mappa; regole; telefono e cassa | `tests/usage.spec.js` |
| Entrata senza Wi-Fi: ora proposta dal telefono, confermata dalla persona; uscita proposta | `tests/arrival.spec.js` |
| Confini tra dati, regole e schermate; file che non crescono | `tests/architecture.spec.js` |
| Entrata automatica dalla rete del locale: quando entra, chiede o tace; prima scelta, annulla, rifiuto e ripensamento, fuori dal locale, uscita dimenticata; accesa da Impostazioni e rete riconosciuta dalla cassa; regole del database | `tests/arrival.spec.js` |
| Tavolo scelto dall'app: regole e motivi, chi si può spostare; nel modulo (cambiarlo, rimetterlo, sala piena, risposta del server persa: salvata una volta sola), dalle richieste dei clienti e dall'assistente | `tests/table-planner.spec.js`, `tests/floor-plan.spec.js`, `tests/till-sala.spec.js`, `tests/bot-contract.spec.js` |
| Numeri dei tavoli in fila (accostando tavoli lontani, chi segue il suo tavolo, mai con comande aperte, numero scelto a mano) e «Disponi i tavoli» (proposta sulla mappa, usarla, lasciar stare, annullare) | `tests/table-planner.spec.js`, `tests/floor-plan.spec.js`, `tests/till-sala.spec.js`, `tests/bot-contract.spec.js` |
| Più menù: quale si vede (a mano, giorni, principale), creare da una copia o a prezzo fisso, link e QR, menù eliminato, stesso piatto in più menù, accessi; comanda con il menù del tavolo e prezzo fisso per gli adulti; coperto compreso nel prezzo fisso (chi ordina dalla carta lo paga); telefono e cassa | `tests/menus.spec.js`, `tests/bot-contract.spec.js` |
| Storico del menù: modifiche vicine in una versione sola, ultime 30, differenze in parole, accessi; tornare indietro dal telefono (annulla e conferma), versione sostituita nel frattempo, elenco alla cassa | `tests/menu-history.spec.js` |
| Assistente clienti: regole dei posti, quando risponde, limiti; impostazioni (chiusura senza giorno, campo vuoto, collegamenti) e chat di prova (risposta, errore) | `tests/customer-requests.spec.js` |
| Assistente clienti: accessi (solo prenotazioni e richieste nuove) e strumenti pubblici (niente dati di altri) | `tests/firestore-rules.spec.js`, `tests/bot-contract.spec.js`; canali veri in Automation-BOT `test/channels.test.js` |
| Rete lenta: aperto un tavolo e tornati indietro (o «Annulla» alla cassa), quando il server risponde si resta dove si era | `tests/waiter-order.spec.js`, `tests/till-sala.spec.js` |
| Pulsante dell'assistente nascosto nelle pagine intere (coprirebbe «Salva») | `tests/assistant-widget.spec.js` |
| «Segnala»: testo e voce (rifare, inviare, riascoltare), risposta di chi sviluppa; cosa chiedono di più; telefono e cassa | `tests/app-health.spec.js`, `tests/till-sala.spec.js` |
| Errori dell'app: raccolti da soli, contati, risolti, riaperti se tornano; niente dati personali; ripartenza da sola di una schermata rotta | `tests/app-health.spec.js`, `tests/app-crash.spec.js` |
| Ambiente di prova sempre acceso: rifiuta le cartelle dove si lavora, segue `main`, versione che non si costruisce, librerie che mancano, pagina vuota o regole guaste = resta quella di prima con il perché, ripresa dopo un'interruzione, spegnimento; Docker e npm finti | `tests/staging.spec.js` |
| «Come va l'app»: cosa vedono cameriere, amministratore e sviluppatore; cose da fare; ore (file sbagliato, conferma, riepilogo del mese), agenti, token e valore di listino, tariffa e preventivo mostrato o no al cliente, e accessi | `tests/app-health.spec.js` |
| Un solo accesso: arrivo da un'altra app, da fuori (si chiede), codice scaduto, servizio spento, «Entra con l'account del menù», uscita comune; alla cassa il codice non vale | `tests/app-access.spec.js`; servizio in Automation-BOT `test/account.test.js`, `e2e/access.spec.js` |
| Password: dimenticata (dal login, dal codice di chi gestisce, collegamento già usato), cambiata dal profilo, uscita da tutti i dispositivi | `tests/account.spec.js`, `tests/staff-hours.spec.js` |
| Email personale (codice sbagliato, tolta) e riassunti: testi senza dati dei clienti, letti, mandati, per email all'ora scelta; permessi | `tests/account.spec.js`, `tests/bot-contract.spec.js` |
| Non coperto: email davvero consegnate, chiave di servizio vera, passaggio tra app installate su iPhone | — |
| App Android: proposta solo su Android e solo se pubblicata, aggiornamento, release che non tocca quella della cassa; tasto indietro (pagine, conferma, tavolo), schermo acceso, vibrazione, voce e permesso del microfono, file, condividere, stampare; alla cassa resta la cassa | `tests/android-app.spec.js` (telefono simulato); guscio: `android/app/src/test` |
| Non coperto dai test: guscio Android su un telefono vero (voce di Google, fotocamera, installazione da Chrome); prova a mano in `docs/app-android.md` | — |
| Non coperto dai test: la registrazione su un iPhone vero, la notifica allo sviluppatore (in Automation-BOT `test/alerts.test.js`) | — |
| Non coperto automaticamente: riconoscimento della voce reale del telefono, WhatsApp e telefono veri; stampa fisica su POSBANK (anche la leggibilità reale della comanda a doppia/tripla dimensione), ricerca in rete reale, installer NSIS e aggiornamento automatico su Windows, apertura durante l'installer (notifica + uscita), notifiche di Windows, tastiera touch/osk reale, cifratura DPAPI | Verifica manuale (§3) |
