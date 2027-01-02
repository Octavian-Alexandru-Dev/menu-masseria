# Funzionalità nel dettaglio

Cosa fa l'app, area per area. La sintesi e l'avvio rapido sono nel [README](../README.md).

- [Menù pubblico](#menù-pubblico)
- [Area del personale](#area-del-personale)
- [Novità della versione 2.2](#novità-della-versione-22)
- [Temi](#temi)
- [Strumenti per l'assistente](#strumenti-per-lassistente)

## Menù pubblico

- **Cinque lingue** (IT/EN/ES/DE/FR). Le traduzioni si generano una volta sola dalle impostazioni, come bozze modificabili: cambiare lingua non costa chiamate di rete. Un testo mancante resta in italiano.
- **Ricerca** che ignora maiuscole e accenti e funziona **in tutte le lingue**: un ospite straniero scrive "steak" e trova "Costata". Il nome di una categoria ne elenca tutti i piatti. Le etichette interne di ricerca (per esempio "Bibita") raggruppano piatti diversi e i clienti non le vedono mai.
- **Foto dei piatti** con zoom a schermo intero ed etichette visibili. I piatti fuori menù o riservati al personale non compaiono; quelli non disponibili si nascondono senza cancellarli.
- **Coperto** (adulti e bambini), **recensioni** Google e TripAdvisor, link social in fondo alla pagina.
- **PDF e uso senza rete**: il menù si scarica e si riapre anche offline ([`menu.md`](menu.md)).
- **Temi**: sette, scelti dalle impostazioni (vedi [Temi](#temi)).
- **Motori di ricerca**: meta tag, Open Graph e Twitter Card, dati strutturati `schema.org/Restaurant`, sitemap. Le visite al menù si contano per le statistiche.
- Leggero: il pacchetto pubblico non importa mai Firebase Auth.

## Area del personale

Funziona su **telefoni e tablet** (`PhoneApp.jsx`, PWA installabile, in verticale e orizzontale) e alla **cassa** (`TillSala.jsx`, nel client Windows). Prenotazioni, storico, menù e statistiche sono **le stesse schermate**, disposte secondo la misura dello schermo. Solo tavoli e comanda hanno due versioni, perché cambia il gesto: schermo diviso con tastierino alla cassa, piatti con barra fissa in basso sul telefono.

- **App sul telefono**: si apre sui Tavoli, senza cruscotto. Le sezioni stanno in una barra in basso con icona e nome sempre visibili (Tavoli, Prenotazioni, Storico, Menù, Statistiche, Personale); ognuno vede quelle che i suoi permessi consentono. Ogni modifica è una pagina intera con l'azione principale in fondo. Niente scorrimento laterale a 393px, bersagli di almeno 48px, **zoom** regolabile per chi vede meno bene e per gli schermi piccoli.
- **Tavoli**: griglia dei tavoli aperti (numero, nome, coperti, tempo trascorso, totale, stato scritto su un colore fisso), tavolo nuovo dal tastierino, avviso se è già aperto, prenotazioni di oggi con "Avvia".
- **Comanda**: categorie in griglia, un tocco aggiunge un piatto. L'editor di riga (quantità, nota per la cucina, prezzo intero, offerto, −10/−20/−50% o scritto dal tastierino, rimozione) vale solo dopo **Salva**. Poi invio in cucina, preconto, chiusura con conferma.
- **Comanda di cucina**: solo i piatti segnati "In comanda" (niente bevande), testo grande in grassetto, senza prezzi, con poca carta. Non si perde: se la stampa fallisce si ristampa o si scarta dalla comanda.
- **Stampa dei conti**: "Stampa" da qualsiasi dispositivo mette un lavoro in coda su Firestore. La cassa lo stampa in ESC/POS sulla termica da 80 mm e lo stato ("in coda", "stampato", "errore") torna in tempo reale a chi l'ha chiesto.
- **Prenotazioni**: calendario del mese con prenotazioni e coperti per giorno, fasce orarie, salvataggio già confermato, apertura anche dai Tavoli, avvio diretto sul tavolo. Le elimina solo chi ne ha il permesso.
- **Storico**: conti chiusi con scontrino completo e ristampa.
- **Gestione del menù**: piatti e categorie (prezzo dal tastierino, disponibilità, fuori menù, solo personale, "In comanda", **costo interno** per i margini, foto su Cloudinary, etichette di ricerca), identità, tema, coperto, recensioni e social, traduzioni (automatiche per i testi mancanti, modificabili a mano, cancellabili per lingua), **menù stampabile in PDF**, **backup e ripristino JSON**, **ultime 30 versioni** del menù ripristinabili. Ogni "Salva" scrive solo ciò che è cambiato, in una transazione sul menù corrente.
- **Statistiche**: periodi pronti o date libere, confronto con un altro periodo, classifiche per piatto, categoria, cameriere, ora e giorno della settimana, visite al menù pubblico.
- **Personale e ruoli**: **proprietario > amministratore > cameriere**. Il proprietario, uno solo, aggiunge e toglie amministratori e camerieri; un amministratore solo i camerieri. La proprietà si prende una volta e si può cedere. Al ruolo si aggiungono o tolgono permessi per singola persona ([`personale.md`](personale.md)). I nuovi account hanno solo un **nome utente**, senza email. La schermata di accesso ripropone l'ultimo account usato. I gradi li impongono le regole Firestore, non solo l'interfaccia.
- **Blocco della cassa**: PIN di 4–12 cifre salvato come hash, blocco per inattività e all'avvio, dalle impostazioni. Alla cassa non c'è "Esci".

## Novità della versione 2.2

- **Atelier dello Scontrino**: grafica del preconto incisa a 1 bit per la stampante termica.
  - Stili: *Essenziale*, *Xilografia*, *Locanda storica*.
  - Illustrazioni: ramo d'ulivo, spiga di grano, calice e tralcio, sole e colline, oppure un disegno o una foto convertita in incisione.
  - In più, un pensiero a rotazione o un codice QR.
  - Prima della stampa si può aggiungere una dedica al tavolo ("Tanti auguri!", "Grazie della serata!", "Benvenuti!").
- **Studio Stampa del menù**: anteprima dal vivo dei fogli. Impaginazione *Classico*, *Bistrot* (due colonne) o *Degustazione*; cornice, ornamento, densità; formato A4, A5 o Letter; codice QR facoltativo. Lo stile scelto vale per la stampa in sala e per il PDF scaricato dai clienti.
- **Automazioni dalla cassa**: regole *Quando – Se – Fai* eseguite dalla cassa, senza servizi esterni.
  - *Quando*: a un'ora precisa o con un controllo periodico, nei giorni scelti.
  - *Se*: coperti o prenotazioni oltre una soglia, tavolate grandi, ospiti speciali, tavoli aperti, un tavolo aperto da molto, registri HACCP da completare.
  - *Fai*: nota per la sala, avviso stampato, foglio (prenotazioni, prospetto cucina, sala, pulizie, calendario), stato HACCP, cambio del menù visibile.
  - Una galleria offre ricette pronte; "Prova adesso" mostra il risultato sui dati del momento.
- **Impostazioni a categorie**: *Locale e Menù*, *Sala e Servizio*, *Stampe e Cassa*, *Automazioni e Sito*, *Personale e Accessi*, *Sistema e Dati*, con ricerca per parole chiave. La struttura è in `src/core/settingsTree.js`.
- **Novità e versioni**: cronologia in parole semplici di Sala, HACCP e Assistente, che condividono lo stesso numero di versione. Fonte unica: `src/common/changelog.js`.

## Temi

Sette temi in `src/shared.jsx` → `THEMES`:

| Tema | Sfondo | Caratteri | Note |
|---|---|---|---|
| Essenziale (`minimal`) | bianco | Roboto | quello in produzione |
| **Bianco Terracotta** (`bianco_terracotta`) | bianco puro | Roboto | testo quasi nero, accento terracotta |
| **Bianco Oliva** (`bianco_oliva`) | bianco puro | Fraunces + Work Sans | accento oliva, titoli in corsivo editoriale |
| **Bianco Vino** (`bianco_vino`) | bianco puro | Roboto | accento rosso vino |
| Calabria Rustica, Notte di Cirò, Uliveto | crema / scuro | Fraunces + Work Sans | temi originali |

I tre temi **"Bianco"** sono pensati per foto dei piatti **senza sfondo trasparente**. Pagina, schede e riquadro della foto (`bgAlt`) sono tutti `#FFFFFF` e il bordo delle miniature sparisce (`photoFrame: false`): una foto scattata su bianco si fonde con la pagina invece di mostrare un riquadro.

Le palette seguono la regola **60-30-10** (bianco dominante, neutri caldi per testo e filetti, un solo accento) e sono verificate **WCAG 2.1 AA** sul bianco: testo circa 17:1, testo secondario circa 7:1, accenti almeno 5,9:1, leggibili anche come testo. Il selettore mostra colore primario e accento, perché i temi bianchi hanno lo stesso sfondo.

I colori di stato dell'area del personale (`STATUS` in `TillUi.jsx`) sono uguali in tutti i temi e sempre accompagnati da un testo.

## Strumenti per l'assistente

L'assistente in linguaggio naturale sta in [**Automation-BOT**](https://github.com/Octavian-Alexandru-Dev/Automation-BOT) (Cloudflare Workers) e usa le funzioni di ogni app tramite un'[interfaccia comune](https://github.com/Octavian-Alexandru-Dev/Automation-BOT/blob/main/contract/README.md). Quelle di questa app sono in `bot/`:

- `bot/menu.manifest.json` dichiara gli strumenti per il personale: piatti e prezzi, tavoli aperti e totali, prenotazioni (ricerca, creazione, modifica, disdetta), lettura e modifica della carta, comande, abbinamenti, incassi, novità sul sito. Gli allergeni, dalle ricette HACCP, sono previsti.
- `bot/public.manifest.json` dichiara quelli per i clienti, che registrano una richiesta solo dopo la loro conferma ([`canali-clienti.md`](canali-clienti.md)).
- `bot/plugin.js` li realizza senza Firebase né React, con il client che riceve dal bot (Firestore REST con il token della persona: **valgono le stesse `firestore.rules`**). Gli strumenti del personale non scrivono da soli: preparano una bozza che la persona conferma con un tocco.
- La logica comune sta in `src/core/` (prezzi, totali, prenotazioni) e la usano sia l'app sia il plugin. Una prenotazione presa dall'assistente è **identica** a una presa alla cassa, con in più `via: "assistente"` e `conversationId`.
- I test sono in `tests/bot-contract.spec.js`.
