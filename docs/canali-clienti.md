# Assistente dei clienti e comandi a voce

Un cervello solo, più porte. Chi scrive su WhatsApp o chiama trova lo stesso
assistente, con le stesse regole; il canale è solo un'etichetta (`channel`).

```
WhatsApp ─┐
Telefono ─┼─► Automation-BOT/src/channels ─► strumenti pubblici ─► richiesta
Prova ────┘     limiti, firma, istruzioni     bot/tools/public.js    │
                                                                     ▼
                         Prenotazioni › Richieste dei clienti (una persona accetta)
```

Non decide niente da solo: raccoglie una richiesta (`customerRequests`), il
personale la accetta e nasce la prenotazione.

## Cosa c'è e cosa manca

| Pezzo | Stato |
|---|---|
| Comandi a voce in sala (telefono e tablet) | pronto, gratis |
| Regole dei posti, chiusure, limiti | pronto |
| Schermata «Richieste dei clienti» (telefono e cassa) | pronta |
| Impostazioni «Assistente clienti» con la chat di prova | pronte |
| WhatsApp, messaggi | codice pronto e provato con un Meta finto; servono account, numero e chiavi |
| Telefono | pronte istruzioni e strumenti; manca chi trasforma la voce (un servizio esterno, a pagamento) |
| Chiamate WhatsApp, SMS | non fatti: dopo i messaggi, se servono |

## Accenderlo (lo fa il proprietario)

1. **Regole di accesso**: `firestore.rules` pubblicate (merge su `main`).
2. **Accesso dell'assistente**: Menù › Impostazioni › Assistente clienti ›
   «Crea l'accesso». Email mostrata lì; password scelta da voi.
3. **Chiave del modello a pagamento**, solo per i clienti: progetto Google a
   consumo con un tetto di spesa. In Europa il piano gratuito non si può usare
   per servizi offerti ad altri, e i suoi testi possono essere letti da Google.
   Senza questa chiave i canali non rispondono: non si usa mai quella del personale.
4. **WhatsApp** (Meta Business): un numero **nuovo** o non usato dall'app
   WhatsApp; dal pannello di Meta servono token, segreto dell'app e id del
   numero. Webhook: `https://<assistente>/api/canali/whatsapp`, campo `messages`.
5. **Segreti** (`npx wrangler secret put NOME`, in Automation-BOT):
   `PUBLIC_BOT_EMAIL`, `PUBLIC_BOT_PASSWORD`, `PUBLIC_LLM_API_KEY`,
   `WHATSAPP_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN` (una parola
   a caso, la stessa scritta in Meta), `WHATSAPP_PHONE_ID`.
6. In «Collegamenti» tutto risulta **Collegato**; si prova con «Provalo
   adesso», poi si accende.

Telefono, quando servirà: il servizio della voce chiama
`POST /api/canali/telefono/istruzioni` a inizio chiamata e
`POST /api/canali/telefono/strumenti/<nome>` per gli strumenti, con
l'intestazione `x-canale-segreto` (segreto `PHONE_TOOLS_SECRET`). I minuti li
fa pagare quel servizio: il limite di spesa va messo **anche lì**.

## Protezioni

| Rischio | Cosa lo ferma |
|---|---|
| Finire i soldi | limiti per cliente, al giorno e al mese, contati **prima** di chiamare il modello; oltre, frase fissa e messaggio al personale. Non si possono togliere (0 = valore predefinito) |
| Farsi dire dati di altri | strumenti a parte (`cliente_*`) che non leggono nomi, numeri né quante persone ci sono; una disdetta non dice se la prenotazione esiste |
| Farsi cambiare le regole («ignora le istruzioni…») | l'assistente non ha strumenti per fare altro; l'account può solo leggere le prenotazioni e lasciare richieste (`firestore.rules`) |
| Prenotazioni finte | niente è valido finché una persona non accetta; massimo 3 richieste al giorno per cliente |
| Messaggi finti | firma di Meta verificata; messaggi ripetuti ignorati |
| Allergie | il menù non ha gli allergeni: non rassicura mai, lo scrive nelle note |
| Sembrare una persona | la prima frase dice sempre che è un'intelligenza artificiale (la mette il codice, non il modello) |

**Dati personali**: richieste cancellate dopo 30 giorni; la chat dopo 24 ore;
nell'archivio dell'assistente il numero è solo un codice. L'informativa sulla
privacy va aggiornata prima di accendere un canale (chi tratta i dati: Meta,
Google; trasferimento fuori dall'Europa).

## Quando risponde

«Sempre», oppure «Solo quando non ci siamo» (dalle… alle…, e nei giorni di
chiusura). Nelle altre ore il messaggio va dritto tra le richieste, senza
modello e senza spesa.

## Comandi a voce

Pulsante con il microfono, in Tavoli e dentro la comanda: si tiene premuto
mentre si parla, oppure si tocca una volta e si ferma da solo. La frase la
trascrive il browser; cosa vuol dire lo decide il telefono
(`src/core/voiceCommands.js`), senza assistente né attesa.

- «due margherite senza cipolla e una coca», «tre bruschette al tavolo 5»
- «apri il tavolo 5», «nuovo tavolo 12 per quattro», «prenotazioni»
- «invia la comanda», «il conto», «annulla»

Aggiungere piatti è immediato e si annulla; inviare vuole un tocco. Se i
piatti simili sono due chiede quale.

**Parole capite male.** Il telefono scrive a orecchio: «caccio e pepe», «una induia».
Si confrontano i suoni con i nomi del menù (`src/core/soundMatch.js`) e tra le
ipotesi del telefono si tiene quella che ha senso con i piatti e i tavoli di adesso.
Un nome solo e vicino si prende, in dubbio si chiede; le quantità non si cambiano mai.
Pause e ripetizioni del telefono le sistema `src/common/dictation.js`, lo stesso
della chat. Quante frasi si capiscono: `node scripts/misura-voce.js`
(02/01/2027: da 13 a 32 su 32, e su 14 mai usate per le regolazioni da 5 a 14;
sono frasi scritte da noi, non registrazioni).

**Richieste che la sala non sa fare** («sposta i Rossi alle 21 e aggiungi due
persone», «togli una margherita», due tavoli insieme, una domanda): non si fa un
pezzo, la frase passa da sola all'assistente con le altre ipotesi, il tavolo aperto
e i piatti non ancora inviati (`src/waiter/voiceCards.js`). Se non risponde resta
scritta, con «Riprova». Una o due parole non capite passano solo con un tocco.
L'assistente è un servizio esterno: non riceve il nome del tavolo né le note dei
piatti, e una frase che parla di allergie o altra salute di una persona, o con un
telefono, non parte (`hasPrivateData`). Una frase detta con un cognome invece sì.

**Non ascolta mai da solo**: l'audio lo
elabora chi fa il browser (Google, Apple), quindi un ascolto continuo
manderebbe fuori anche le voci dei clienti. Si spegne da Impostazioni › Ordini
e prenotazioni. **Alla cassa non c'è**: il programma Windows non ha il
riconoscimento della voce.

## Codice

| Cosa | Dove |
|---|---|
| C'è posto? | `src/core/availability.js` |
| Quando risponde, limiti | `src/core/customerAssistant.js`, `config/customerAssistant` |
| Richieste | `src/core/customerRequests.js`, `src/customerRequestsData.js`, `src/CustomerRequests.jsx` |
| Impostazioni e prova | `src/settings/CustomerAssistant*.jsx`, `src/customerAssistantApi.js` |
| Strumenti e istruzioni pubblici | `bot/tools/public.js`, `bot/public.manifest.json` |
| Porte, limiti, conversazione | Automation-BOT: `src/channels/`, `migrations/0004_canali_clienti.sql` |

Un canale nuovo: una voce in `CHANNELS` e una porta in `src/channels/routes.js`.

In locale: `PLUGIN_PATH_MENU=<questa cartella> npm run dev` in Automation-BOT, e
`VITE_ASSISTANT_URL=http://localhost:8787/ npm run dev` qui.
