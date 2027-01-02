# Operazioni pensate per gli agenti

Nata il 31/12/2026, cominciata il 02/01/2027.

| Punto | A che punto è |
|---|---|
| Un'operazione intera, una chiamata | Fatto per cambiare e disdire una prenotazione (`bot/tools/reservationChanges.js`) |
| Errori che dicono come rimediare | Fatto per tutti gli strumenti (`checkInput` dell'assistente) |
| Smistatore davanti | Fatto per la voce in sala: ciò che è chiaro lo fa il telefono, il resto passa all'assistente |
| Una porta standard per altri programmi | Pronta, spenta (`assistente/docs/mcp.md`) |
| Mappa unica delle azioni in file | Da fare |

Il punto di partenza: l'assistente aveva strumenti piccoli
(`bot/menu.manifest.json`) e il modello li mette in fila: ogni passo è una chiamata
in più, quindi attesa, costo e un'occasione per sbagliare.

## L'idea
1. **Un'operazione intera, una chiamata.** «Sposta i Rossi alle 21 e aggiungi due
   persone» diventa una richiesta sola: il server trova la prenotazione, controlla
   posti e orari, sceglie il tavolo e prepara la bozza.
2. **Le regole stanno nel server**, non nelle istruzioni al modello: le stesse
   funzioni di `src/core/` usate da telefono e cassa. L'agente dice cosa vuole, il
   codice decide se si può e come.
3. **Uno smistatore davanti.** Prima si guarda se il messaggio è un'azione conosciuta:
   - chiara e completa → direttamente all'operazione, senza modello;
   - chiara ma manca un dato → una sola domanda, già pronta;
   - di un'altra app (HACCP, sensori) → all'agente di quella;
   - ambigua o nuova → al modello, come oggi.
4. **Una mappa sola delle azioni**: nome, frasi tipiche, dati che servono, chi può
   farla, quali schermate tocca. La usano l'assistente, i comandi a voce e i video
   della guida, che le azioni del personale le descrivono già (`demo/tutorials/`).

## Regole da non perdere
- **Solo i nostri agenti**: ognuno con una sua identità verificata dal server, che si
  può revocare, e solo le operazioni che gli servono. Un indirizzo nascosto o una
  chiave dentro l'app non sono una protezione.
- **L'agente agisce per una persona**: valgono i permessi di quella persona, mai di più.
- Il testo di un cliente è un dato, mai un ordine per l'agente.
- Le scritture restano bozze da confermare. La stessa richiesta mandata due volte vale una.
- Lo smistatore, se non è sicuro, passa al modello: meglio lento che sbagliato.
- Resta scritto chi ha chiesto cosa, senza dati dei clienti.

## La mappa in file separati dal codice
La mappa si scrive in file di dati (uno per argomento: tavoli, prenotazioni, menù…),
letti e controllati dal server. Cambiarla non richiede di toccare il codice.

| Nei file, si cambia al volo | Nel codice, si cambia con prove e pubblicazione |
|---|---|
| frasi tipiche, domande da fare, testi delle risposte | cosa fa davvero ogni operazione |
| operazione accesa o spenta, a quale agente va | chi è l'agente e se è dei nostri |
| limiti più stretti (quantità, orari, serve conferma) | permesso massimo e limiti che non si superano mai |

- **Un file può solo stringere, mai allargare**: se chiede più del massimo scritto nel
  codice, viene rifiutato. Così un file sbagliato o manomesso non apre porte.
- Nel file ci sono solo nomi di operazioni e controlli già esistenti (`"controlli":
  ["postiLiberi", "orarioAperto"]`), mai codice o formule da eseguire.
- Prima di entrare in uso il file passa da uno schema e dagli esempi che contiene
  (frase → operazione attesa). Se qualcosa non torna resta attiva la versione di prima.
- Ogni versione ha un numero, chi l'ha cambiata e quando; si torna indietro con un tocco.
- Lo modifica solo chi sviluppa o il proprietario, mai un agente.

## Da dove si comincia
1. Misurare: quante chiamate e quanti secondi servono oggi per le richieste più comuni.
2. Prendere le tre peggiori e farne operazioni intere.
3. Lo smistatore solo su quelle, confrontando le risposte con quelle del modello.
4. Si allarga soltanto se i numeri migliorano.
