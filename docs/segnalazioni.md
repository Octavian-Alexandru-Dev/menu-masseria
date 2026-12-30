# Segnalazioni, errori, cose da fare, ore

## Chi vede cosa

| | Cameriere | Amministratore, proprietario | Sviluppatore |
|---|---|---|---|
| «Segnala» e le proprie risposte | sì | sì | sì |
| «Come va l'app» | no (`app.view` si può dare) | legge | legge e gestisce |
| Testo delle segnalazioni | le proprie | tutte | tutte |
| Voce delle segnalazioni | la propria | no | tutte |
| Ore | no | solo confermate | tutte |

Il ruolo **sviluppatore** può tutto quello che può un amministratore. Lo dà solo il
proprietario (Personale › Persone). Sul telefono
«Segnala» e «Come va l'app» sono in Profilo; alla cassa «Segnala» è nella barra in alto e
da lì si apre «Come va l'app».

## Errori

`src/errorTracking.js` parte dopo l'accesso (i clienti del menù non si tracciano) e
raccoglie le schermate interrotte, gli errori del codice e quelli gestiti che il codice
scrive con `console.error("[parte] …", err)`: tra questi i salvataggi rifiutati dalle regole.

- Lo stesso errore è un documento solo con un contatore, anche in versioni diverse.
- La rete che va e viene non si registra. Al massimo un invio ogni cinque minuti per errore.
- L'app prova a cavarsela: una schermata non scaricata o rotta si ricarica da sola, una volta.
- Un errore risolto che ricompare riapre da solo; uno che tace da 14 giorni si mette da parte.
- La prima volta parte un avviso (sotto).

## Avviso sul telefono

`src/developerAlert.js` chiede all'assistente (`POST /api/avvisi`) di mandare una
notifica a chi ha il ruolo sviluppatore. Serve aver acceso le notifiche una volta
nell'assistente, con lo stesso account. Dice solo «c'è qualcosa di nuovo»; al massimo una
ogni dieci minuti.

## Lavorare un'ora al giorno su quello che arriva

1. «Come va l'app» › Situazione › **Copia tutto per Claude**, e si incolla nella conversazione.
2. Si corregge, si prova, si pubblica.
3. Si segna «Risolto» e si risponde a chi ha scritto.
4. `npm run ore`, si carica il file in Ore e si conferma la giornata.

## Ore

`npm run ore` legge le conversazioni di Claude Code su questo computer (app, assistente,
HACCP: tutta la cartella `masseria/`): solo orari, conteggi e titoli dei commit, mai il testo.

- **Il tuo tempo** è una stima dai messaggi che scrivi: due messaggi a meno di mezz'ora
  contano tutto il tempo in mezzo, uno isolato dieci minuti. È la proposta, non la verità:
  telefonate, prove a mano e tempo speso altrove si aggiungono con «+».
- **Il lavoro di Claude** è separato e non entra nelle ore da fatturare.
- Conversazioni aperte insieme contano una volta sola.
- Claude Code cancella le conversazioni vecchie dopo circa un mese: va lanciato almeno ogni due settimane.
- Una giornata confermata non si sovrascrive ricaricando il file.

## Cose da fare

`roadmap.json`, aggiornato da Claude (regola in `CLAUDE.md`). Collegando una richiesta a
una cosa da fare si vede quante persone la chiedono, e sale in cima.

## Ambienti

| | Dove | Dati | Errori |
|---|---|---|---|
| Sviluppo | portatile, una cartella per progetto | finti, emulatore | `npm run errori` |
| Prova | un computer di casa sempre acceso (da scegliere), ultima versione di `main`: `docs/ambiente-di-prova.md` | finti, emulatore | «Come va l'app» di quella copia; `npm run prova status` se una versione non parte |
| Vero | sito pubblicato | veri | «Come va l'app» |

La versione accompagna ogni errore; quelle in locale finiscono con «(prova)».
