# Segnalazioni, errori, cose da fare, ore

## Chi vede cosa

| | Cameriere | Amministratore, proprietario | Sviluppatore |
|---|---|---|---|
| «Segnala» e le proprie risposte | sì | sì | sì |
| «Come va l'app» | no (`app.view` si può dare) | legge | legge e gestisce |
| Testo delle segnalazioni | le proprie | tutte | tutte |
| Voce delle segnalazioni | la propria | no | tutte |
| Ore e costi | no | solo giornate confermate; il preventivo se è mostrato | tutto, e scrive la tariffa |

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

## Uso: cosa si tocca e cosa mai

«Come va l'app» › **Uso** (`core/usage.js`, `usageTracking.js`): i pulsanti più toccati,
quelli che si vedono ma nessuno tocca, i tocchi a vuoto e la mappa dello schermo, per
schermata e per dispositivo. Lo accende un amministratore; spento, non si ascolta niente.

- **Mai le persone**: un documento per settimana e dispositivo con le somme di tutti
  (`usage/{settimana}_{dispositivo}`). Niente nome, ruolo, ora. Si cancella dopo 26 settimane.
- **Mai i dati**: si scrivono solo i nomi dei pulsanti presenti nel codice
  (`scripts/usage/labels.js`, letti da Vite). Un cliente, un piatto o un tavolo diventano
  «Voce di un elenco».
- «Mai toccato» si dice solo di un pulsante visto almeno 20 volte.
- Contare i tocchi **di una persona** sarebbe un controllo a distanza dei lavoratori
  (art. 4 dello Statuto): non farlo senza il consulente del lavoro.
- Finché l'informativa non è approvata (`docs/legale.md`) sul sito vero non si può accendere.

## Avviso sul telefono

`src/developerAlert.js` chiede all'assistente (`POST /api/avvisi`) di mandare una
notifica a chi ha il ruolo sviluppatore. Serve aver acceso le notifiche una volta
nell'assistente, con lo stesso account. Dice solo «c'è qualcosa di nuovo»; al massimo una
ogni dieci minuti.

## Lavorare un'ora al giorno su quello che arriva

1. «Come va l'app» › Situazione › **Copia tutto per Claude**, e si incolla nella conversazione.
2. Si corregge, si prova, si pubblica.
3. Si segna «Risolto» e si risponde a chi ha scritto.
4. `npm run ore`, si carica il file in Ore e costi e si conferma la giornata.

## Ore e costi

`npm run ore` legge le conversazioni di Claude Code su questo computer (app, assistente,
HACCP: tutta la cartella `masseria/`): solo orari, conteggi e titoli dei commit, mai il testo.

- **Il tuo tempo** è una stima dai messaggi che scrivi: due messaggi a meno di mezz'ora
  contano tutto il tempo in mezzo, uno isolato dieci minuti. È la proposta, non la verità:
  telefonate, prove a mano e tempo speso altrove si aggiungono con «+».
- **Ore degli agenti**: il tempo di Claude, separato e mai dentro le ore da fatturare. Ogni
  agente conta il suo: due insieme per un'ora sono due ore. Le attese oltre cinque minuti
  (una prova lunga) non contano, quindi il numero è per difetto.
- **Token e valore**: per modello, ai prezzi ufficiali del giorno in cui si misura
  (`core/modelPrices.js`, con la fonte). È il valore di listino, non la spesa vera di chi ha un
  abbonamento. Un modello senza prezzo si vede e nel totale manca: si aggiunge una voce.
- **Giornate stimate**: dove le conversazioni non ci sono più (`npm run ore -- --da=2026-08-01`)
  le ore si stimano dai commit, sono segnate come stimate e non hanno agenti né token.
- **Tariffa**: euro all'ora, cambio del dollaro, se sommare i token e se il cliente vede il
  preventivo. Sta solo nel database (`config/workBilling`), mai nel codice.
- **Il cliente** vede le giornate confermate: ore, agenti, token, valore. «Conferma tutte le
  giornate» conferma un mese con le ore proposte.
- Claude Code cancella le conversazioni vecchie dopo circa un mese: va lanciato almeno ogni due
  settimane. Il file però tiene le giornate già contate (`demo/.recordings/ore-di-lavoro.json`: non si cancella).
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
