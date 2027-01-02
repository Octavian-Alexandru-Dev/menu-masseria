# Condizioni d'uso e privacy — stato e decisioni aperte

> **Bozza di lavoro, non un parere legale.** I testi vanno riletti da un
> avvocato o da un consulente privacy prima di approvarli; i punti sul
> controllo del lavoro anche dal consulente del lavoro.
> Ultimo aggiornamento: 29/12/2026.

## 1. Come funziona nell'app

- Al primo accesso da telefono o browser, ogni persona vede «Prima di
  iniziare» (`src/LegalScreens.jsx`): due testi, due caselle vuote e separate.
  - **Condizioni d'uso**: si *accettano*.
  - **Informativa privacy**: si dichiara *letta*. Non è un consenso: tra datore
    di lavoro e lavoratore il consenso di regola non è libero, quindi la base
    giuridica è un'altra (contratto, legittimo interesse).
- La conferma è salvata in `legalAcceptances`: chi, quale testo, quale
  versione, impronta SHA-256 del testo letto, ora del server. Niente IP né
  dispositivo. Dall'app nessuno la modifica o la cancella (`firestore.rules`).
- Cambiando `version` in `src/core/legalTexts.js`, l'app ripropone il testo a
  tutti. Le conferme precedenti restano.
- Si rileggono da «Profilo» (telefono) e da Impostazioni. Chi amministra vede
  chi ha confermato.
- **Cassa**: non chiede nulla. L'account è condiviso, nessuno può confermare
  per gli altri; ognuno conferma dal proprio telefono.
- **Senza rete** si entra lo stesso, e la richiesta torna alla prossima
  apertura: il servizio non si ferma.

### Come si attiva

Oggi è **spento sul sito vero** e si vede solo in locale, segnato come bozza.
Si accende quando in `site.config.js > legal` ci sono tutti i dati e
`approvedOn`, e nei testi non c'è più nessun `[DA DECIDERE]`. Lo controlla
`legalReady()`, con un test.

## 2. Chi è chi

| Ruolo | Chi | Che documento serve |
|---|---|---|
| Titolare | Cooperativa Fattoria della Piana (da confermare) | Informative, registro dei trattamenti |
| Responsabile (art. 28) | Chi fornisce l'app | **Contratto di servizio + nomina a responsabile**, firmati fuori dall'app |
| Sub-responsabili | Google (Firebase, Gemini), Cloudflare, Groq, Cloudinary | Elenco allegato alla nomina |
| Interessati | Personale, clienti che prenotano | Due informative diverse |

Il contratto tra fornitore e ristorante **non** va fatto accettare con una
casella nell'app. Limiti di responsabilità, foro e rinnovo automatico sono
clausole da approvare in modo specifico (artt. 1341–1342 c.c.), e per Cass.
ord. 20945/2026 la sola spunta non basta nemmeno tra aziende. Serve una firma,
anche elettronica semplice ma riferita a quelle clausole (es. con codice OTP).
Per questo nelle condizioni del personale quelle clausole non ci sono.

## 3. Problemi trovati, in ordine di urgenza

1. **Assistente su piano gratuito di Gemini.** Le prenotazioni dettate
   all'assistente contengono nomi, telefoni, a volte allergie. I termini di
   Google (in vigore dal 23/03/2026) ammettono **solo i servizi a pagamento**
   per app usate da persone nello SEE, e chiedono di non inviare dati personali
   a quelli gratuiti. Per gli utenti SEE Google dichiara di applicare
   comunque le regole sui dati del piano a pagamento, ma la condizione d'uso
   resta violata. → Passare al piano a pagamento, e verificare allo stesso modo
   Groq, che conserva i dati negli Stati Uniti. Dal 02/01/2027 anche la voce in
   sala passa le frasi all'assistente: può contenere cognomi, mai allergie dette
   o telefoni riconosciuti, nomi dei tavoli e note (`src/waiter/voiceCards.js`).
2. **Manca l'informativa per i clienti** che prenotano (nome, telefono, note):
   né il menù né il sito ne hanno una. → Pagina sul sito, richiamata dal modulo
   di prenotazione e disponibile a voce. Bozza: `docs/informativa-clienti.md`.
3. **Allergie = dati sulla salute (art. 9).** Oggi stanno in un campo di testo
   libero. → Decidere la base giuridica (consenso del cliente quando le
   comunica) e cancellarle presto.
4. **Vendite per cameriere.** L'assistente raggruppa le vendite per chi ha
   aperto il tavolo. Se servisse a valutare le persone, può servire un accordo
   sindacale o l'autorizzazione dell'Ispettorato (art. 4 Statuto dei
   lavoratori). La bozza dichiara che non si fa: dev'essere vero.
   Lo stesso vale per **Formazione** (chi ha completato i video della guida,
   visibile a chi amministra): è un'informazione su singoli lavoratori. L'app
   registra il minimo (video completato sì/no, niente orari), la mostra solo
   dopo che la persona ha confermato l'informativa e la cancella con
   l'accesso. La bozza dichiara che serve solo a formare, non a valutare né a
   sanzionare: dev'essere vero. → Farlo confermare al consulente del lavoro.
   **Email personale e riassunti** (`docs/accesso-unico.md`): l'email è facoltativa, sta nel
   database dell'assistente (Cloudflare), non la vedono i colleghi; Resend spedisce i messaggi. Finché
   l'informativa non è approvata non si può aggiungere. Resend e Cloudflare vanno tra i fornitori.
   **Entrare con Google** (`docs/accesso-unico.md`): facoltativo. Firebase Authentication conserva
   indirizzo Gmail, nome e foto dell'account collegato; l'app non li copia nel database e non chiede
   altri permessi. La frase è già nella bozza dell'informativa. → Frase approvata il 01/01/2027; resta da
   approvare l'informativa intera.
   **Entrata automatica** (Wi-Fi del locale, `docs/personale.md`): gli strumenti che
   registrano gli accessi e le presenze non richiedono l'accordo sindacale (art. 4,
   comma 2), ma serve comunque un'informativa chiara. Sul telefono personale il Garante
   (2016) ha chiesto che resti possibile timbrare in un altro modo e di non conservare
   la posizione: l'app fa così, è facoltativa e salva solo l'orario. → Conferma del
   consulente del lavoro prima di accenderla.
5. **Scadenza dei dati dei clienti: fatta.** Dopo 30 giorni nome, telefono, note e segni
   spariscono da prenotazioni, comande e piantina (`src/core/retention.js`); restano i
   numeri per le statistiche. Il nome del cameriere sparisce dopo 12 mesi.
6. **«Togli accesso» non elimina l'account** Firebase (nome utente e password
   restano). → Va cancellato dalla Firebase Console finché non lo fa l'app.
7. **Google Fonts** dal server di Google, sul menù pubblico: invia l'IP dei
   clienti a Google. → Servire i caratteri dal nostro sito.

## 4. Decisioni da prendere

| # | Domanda | Proposta |
|---|---|---|
| 1 | Chi è il titolare, con quale sede legale e indirizzo email per la privacy? | La Cooperativa, P.IVA 01425780804, Contrada Sovereto snc, Candidoni; PEC fattoriadellapiana@pec.it. Sede da confermare con una visura |
| 2 | Chi fornisce l'app, e in che veste (persona fisica, ditta, dipendente)? | — Cambia contratto e nomina |
| 3 | L'app sarà venduta ad altri ristoranti? | Se sì, il contratto va pensato per più clienti |
| 4 | Per quanto tenere il nome del cameriere sulle comande? | **Deciso: 12 mesi, poi anonimo** (`src/core/retention.js`). Clienti: 30 giorni |
| 5 | Per quanto tenere le conferme dopo la fine del rapporto? | 5 anni, come turni e ore: scritto nei testi, da verificare con il consulente. La cancellazione è a mano |
| 6 | Le vendite per cameriere servono davvero? | Toglierle, se nessuno le usa |
| 7 | Località del database Firestore? | **Stati Uniti** (`nam5`, verificato il 30/12/2026): lo dice l'informativa. Non si può spostare: per averlo in Europa serve un database nuovo e una migrazione |
| 8 | C'è un DPO? Un registro dei trattamenti? | Da chiedere alla Cooperativa |
| 9 | Lavorano minorenni? | Se sì, testo e regole da adattare |

## 5. Fonti

- Termini Gemini API: <https://aistudio.google.com/docs/terms>
- Privacy in Firebase (Authentication solo negli USA, IP per alcune settimane):
  <https://firebase.google.com/support/privacy>
- Cass. ord. 20945/2026, commenti (ordinanza non letta per intero):
  <https://www.ecnews.it/legale/diritto-civile/obbligazioni-e-contratti/clausole-vessatorie-nei-contratti-telematici-b2b-la-mera-flaggatura-non-vale-come-specifica-approvazione/>,
  <https://edotto.com/articolo/contratti-telematici-la-spunta-non-basta-per-le-clausole-vessatorie>
- Dati in Groq: <https://console.groq.com/docs/your-data>
