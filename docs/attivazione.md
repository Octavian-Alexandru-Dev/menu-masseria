# Attivare l'app per un nuovo locale

Dalla cartella vuota al primo servizio. La può seguire **una persona** (basta
fare i passi in ordine) o **un assistente AI** (regole qui sotto). La parte
tecnica della pubblicazione è spiegata in dettaglio in [`GUIDA.md`](../GUIDA.md).

**Regola di manutenzione:** quando si aggiunge all'app un'impostazione o un
campo che il ristoratore deve compilare, si aggiunge qui nello stesso
intervento: una domanda in §1, la riga in §3 o §4 e il controllo in §6.

### Se la segue un'AI

1. Comincia da §1: raccogli le risposte in un file `cliente/dati.md` (fuori dal
   repository o ignorato da git) e chiedi quello che manca, poche domande per
   volta. **Non inventare mai** prezzi, allergeni, quantità, orari, dati legali.
   Quello che manca resta vuoto e finisce nell'elenco «da completare».
2. **Password, PIN e chiavi non passano dalla chat**: le scrive la persona. I
   passi «Persona» qui sotto non li può fare un'AI.
3. Prima prova tutto in locale (`npm run dev`), poi chiedi conferma prima di
   pubblicare, di caricare un file sul sito vero o di creare un account.
4. Prima di sostituire un menù già online scarica il backup, e controlla che nel
   file nuovo ci siano solo le modifiche volute.
5. Un passo è finito quando è vero il suo «Fatto quando», non prima.

---

## 1. Le domande da fare al cliente

| Argomento | Cosa chiedere |
|---|---|
| Locale | nome, frase di apertura, località, indirizzo completo, nota in fondo al menù, logo, colori preferiti |
| Link | sito, Instagram, Facebook, negozio online, Google e TripAdvisor per le recensioni |
| Dominio | l'indirizzo del menù (es. `menu.locale.it`) e chi gestisce il DNS |
| Menù | categorie, piatti, prezzi, descrizioni, foto; cosa è «Fuori menù» (solo per il personale) o nascosto |
| Cucina | quali piatti vanno sulla comanda stampata (le bibite di solito no) |
| Note rapide | cosa chiedono spesso i clienti, per categoria e per piatto: cottura della carne, senza glutine, da dividere… |
| Riordini | cosa si riordina durante il pasto (acqua, vino, birre): sono i piatti «Ripetibili» |
| Coperto | quanto per adulto e per bambino |
| Sconti | le percentuali usate di solito |
| Prenotazioni | orari di pranzo e cena, ogni quanti minuti; quante portate a persona di solito (antipasto, primo, secondo, dolce = 4) |
| Altri menù | se ce ne sono (domenica, operai, feste): quali giorni, prezzo fisso a persona, cosa comprende |
| Sala | misure, tavoli (numero, posti, posti al massimo, misure), arredi, **da dove escono i piatti**, nomi delle file |
| Preparazioni | cosa prepara la cucina per ogni persona o gruppo (es. un tagliere ogni 4), adulti e bambini |
| Lingue | in quali lingue serve il menù, e chi ricontrolla le traduzioni |
| Costi | il costo interno dei piatti, se servono i margini nelle statistiche |
| Personale | nome e ruolo di ognuno (un solo proprietario, amministratori, camerieri) |
| Cassa | computer, stampante (modello, indirizzo in rete), altre stampanti e cosa esce da ognuna |
| Stampe automatiche | cosa stampare da solo, in quali giorni e a che ora; elenco delle pulizie e delle cose da fare |
| Blocco cassa | se serve un PIN, e dopo quanti minuti |
| HACCP | se usa anche l'app HACCP, e quando stampare lo stato dei registri |
| Novità | serate, offerte e avvisi già in programma |
| Legale | ragione sociale, partita IVA, sede legale, email per la privacy, chi fornisce l'app |

## 2. Pubblicazione (una volta sola)

| # | Passo | Chi | Fatto quando |
|---|---|---|---|
| 1 | Progetto Firebase, database, accesso con email e password (`GUIDA.md` §2) | Persona | la console mostra Firestore e Authentication attivi |
| 2 | Primo account e documento `staff/{uid}` con ruolo `admin` (`GUIDA.md` §2) | Persona | il documento esiste con `name` e `role` |
| 3 | `.env` con i valori di Firebase e di Cloudinary per le foto (`GUIDA.md` §3 e §3bis) | Persona | `npm run build` finisce senza errori |
| 4 | `.firebaserc`: il progetto del cliente | AI o persona | il nome non è quello di un altro locale |
| 5 | `site.config.js`: nome, indirizzi, social, HACCP, assistente, `usernameDomain`. **`usernameDomain` non si cambia più** dopo il primo account | AI o persona | nessun dato di un altro locale nel file |
| 5a | `site.config.js > androidApp`: nome e identificativo dell'app Android (**`applicationId` non si cambia più** dopo la prima installazione), repo dove sta l'APK; chiave di firma e segreti (`docs/app-android.md`) | persona | l'APK si installa e apre il sito del cliente |
| 5b | `site.config.js > features`: quali funzioni accendere (es. i video della guida, da girare con il menù e la sala del cliente) | AI o persona | nell'app si vedono solo quelle scelte |
| 6 | In `public/`: logo, icone, `staff.webmanifest`, `robots.txt`, `sitemap.xml` | AI o persona | logo e nome giusti aprendo il sito |
| 7 | Regole del database (`GUIDA.md` §5) | Persona | pubblicate senza errori, **prima** di entrare nell'app |
| 8 | Sito (`GUIDA.md` §6) e dominio | Persona | il sito si apre dal suo indirizzo |

## 3. Quello che si carica da file

Il modo più veloce: l'AI (o chi installa) prepara i file, la persona li carica.

### Il menù: `menu.json`

`menu.json` in questo repository è un esempio completo. Al primo accesso l'app
dice «Nessun menù trovato» e chiede il file; dopo si usa **Menù › Impostazioni ›
Backup › Ripristina da un backup**, che sostituisce tutto il menù. Il formato è in
[`data-model.md`](data-model.md) (`menu/data`). Nel file ci stanno:

| Campo | Cosa è | Se manca |
|---|---|---|
| `restaurantName`, `tagline`, `location`, `footerNote`, `theme` | testi e colori | testi vuoti |
| `coperto` | `{ adults, children }`, prezzi come `"2,50"` | nessun coperto |
| `quickDiscounts` | sconti rapidi, es. `[10, 20, 50]` | 10, 20, 50 |
| `reservationSlots` | orari di pranzo e cena e ogni quanti minuti | 12:30–14:30, 20:00–22:30, ogni 15 |
| `tablePlanning` | `{ auto, courses, numbers }`: tavolo scelto dall'app per le prenotazioni, portate servite di solito, numeri dei tavoli rimessi in fila quando se ne uniscono | acceso, 3 portate, in fila |
| `seatKinds` | tipi di ospite; `stock` sui seggioloni: quanti ne ha il locale (chiedere) | tipi di serie, seggioloni non contati |
| `preparations` | quante cose preparare a persona | nessuna nel prospetto |
| `reviewLinks`, `socialLinks` | link, ognuno con `visible` | non si vedono |
| `translations` | tutti i testi in `en`, `es`, `de`, `fr` | si legge l'italiano |
| categoria e piatto: `quickNotes` | note rapide: virgola tra una e l'altra, `/` tra le alternative (`"Al sangue / Media / Ben cotta, Senza sale"`) | nessun pulsante |
| categoria e piatto: `kind` | che cos'è (`primo`, `vino`, `dolce`…: `src/core/dishKinds.js`), per le proposte al tavolo | si intuisce dal nome |
| piatto: `repeatable` | `true`: si riordina con un tocco | non compare in «Ripeti» |
| piatto: `kitchenTicket` | `false`: non va sulla comanda della cucina | va in stampa |
| piatto: `staffOnly`, `visible` | «Fuori menù», visibile ai clienti | — |
| piatto: `image`, `searchTags`, `tag` | foto, parole per la ricerca, etichetta | — |

Ogni categoria e ogni piatto ha un `id` unico: non si cambia più, perché lo usano
traduzioni, costi e statistiche.

**Fatto quando:** il numero di categorie e piatti è giusto, un piatto con le note
rapide mostra i pulsanti nella comanda, **Traduzioni** non ha più il numero «da
tradurre».

### La sala: un file della piantina

**Menù › Impostazioni › Sala e tavoli › File › Carica**, poi **Salva la sala**. Un
esempio è `demo/tutorials/room.json`; le misure sono in centimetri. Oppure si
disegna lì con «+ Tavolo» e «+ Arredo». Chiedere anche **quante panche** ci sono («+ Panca», dopo
aver toccato il tavolo dove stanno di solito) e **quante sedie in tutto**: così l'app dice se bastano. **Fatto quando:** in Tavoli la piantina ha
tutti i tavoli con i numeri e i posti veri, e un arredo di tipo **Cucina** dove escono
i piatti (serve a scegliere il tavolo delle prenotazioni).

## 4. Quello che si compila nell'app

Tutto in **Menù › Impostazioni**, da telefono o dalla cassa.

| Pagina | Cosa mettere | Chi | Fatto quando |
|---|---|---|---|
| Accesso unico, password e email | Chiave di servizio e account email (`Automation-BOT/docs/account.md`, «Accenderlo») | Persona (chiavi) | da Sala a HACCP si passa senza password; «Password dimenticata?» manda l'email |
| Contare i tocchi (quali pulsanti si usano) | Profilo › Come va l'app › Uso, dopo l'informativa approvata | Persona | dopo qualche minuto d'uso compaiono i numeri |
| Entrata automatica | Impostazioni › Entrata automatica, dopo l'informativa approvata | Persona | con il Wi-Fi del locale l'app propone l'entrata |
| Personale | **Diventa proprietario**, poi un account per ognuno e uno per la cassa | Persona (password) | ognuno entra con il suo nome utente |
| Locale e grafica, Coperto e ricerca, Ordini e prenotazioni, Link e social, Traduzioni | già nel file: solo da controllare | AI o persona | i dati sono quelli di §1 |
| Menù › Nuovo menù | gli altri menù: piatti, prezzo fisso, giorni ([`menu.md`](menu.md)) | AI o persona | nel giorno giusto il sito mostra quello, e il suo QR lo apre |
| Tipi di ospite | quanti seggioloni ci sono | AI o persona | nella prenotazione, chiedendone uno in più, compare l'avviso |
| Preparazioni | cosa e quante, per adulto e bambino | AI o persona | Tavoli › Piantina › Prospetto fa i conti giusti |
| Gestione menù, dentro il piatto | costo interno (non sta nel file del menù) | Persona | Statistiche mostra il margine |
| Stampanti | le altre stampanti del locale e cosa esce da ognuna | Persona, dalla cassa | la prova esce dalla stampante giusta |
| Stampe automatiche | cosa, giorni e ora; pulizie e cose da fare | AI o persona | l'elenco mostra giorno e ora |
| Stampa stato HACCP | giorni e ora, o spenta se non usa l'app HACCP | AI o persona | «Prossima stampa» è giusta, o l'interruttore è su «No» |
| Blocco cassa | PIN e minuti | Persona (PIN) | la cassa si blocca e si riapre |
| Novità sul sito | serate, offerte, avvisi con le date | AI o persona | si vedono in cima al sito |

Quando i documenti legali sono pronti (`site.config.js > legal`, vedi
[`legale.md`](legale.md)) compaiono anche **Formazione** e **Condizioni e
privacy**. Finché manca un dato, l'app non chiede niente a nessuno.

## 5. La cassa

[`stampa-scontrini.md`](stampa-scontrini.md) §3: programma, account della cassa,
stampante, **Stampa di prova**. Lo fa una persona davanti al computer. **Fatto
quando:** la prova esce, e una comanda inviata dal telefono si stampa in cucina.

## 6. La prova generale

Con due persone, prima del primo servizio. Poi si cancella il tavolo di prova.

- [ ] Un cliente apre il menù dal telefono, cambia lingua e cerca un piatto.
- [ ] Un cameriere entra, apre un tavolo e ordina un piatto con una nota rapida.
- [ ] La comanda esce in cucina con la nota, senza le bibite.
- [ ] «Ripeti» riordina l'acqua con un tocco.
- [ ] Lo sconto e il coperto sul preconto sono giusti.
- [ ] Una prenotazione si crea negli orari giusti e si vede sulla piantina.
- [ ] Il prospetto per la cucina ha le quantità giuste.
- [ ] Se i video sono accesi, tutti li trovano in **Guida**.
- [ ] **Backup › Scarica backup (JSON)**: il file è salvato in un posto sicuro (è solo il menù principale).

## 7. Da completare

Alla fine si consegna al cliente un elenco breve: cosa è ancora vuoto, perché
serve e in quale pagina si mette.
