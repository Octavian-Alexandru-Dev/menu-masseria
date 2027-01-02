# Più menù: domenica, operai, feste

Un locale può tenere più menù pronti e scegliere quale vedono i clienti. Ognuno ha
i suoi piatti, le sue ricette e i suoi prezzi; nome del locale, colori, coperto,
link e impostazioni sono in comune.

## Come si usa

- **Menù**, in alto: i menù in fila. Si tocca quello da guardare o cambiare;
  l'occhio è su quello che vedono i clienti adesso. **Nuovo menù** parte da una
  copia (o vuoto).
- **Quando si vede e QR** (del menù aperto):
  - «Mostralo ai clienti adesso», fino a stasera o finché non lo si cambia;
    «Torna a quello previsto» lo toglie;
  - i giorni in cui si vede da solo, ogni settimana, a pranzo o a cena;
  - il suo link e il suo QR; nome, prezzo fisso e cosa comprende; eliminarlo.
- **In comanda** si ordina dal menù del momento. Se ce n'è più di uno, in cima si
  sceglie quello del tavolo (gli operai a pranzo, gli altri dal menù normale).

## Quale QR stampare

- **Uno solo sui tavoli**, quello del menù principale (l'indirizzo del sito): mostra
  sempre il menù del momento, quindi non si ristampa e non si cambia mai.
- **Quello di un menù** (`/m/operai`) mostra sempre e solo quello: per chi deve
  vedere quello anche quando in sala ce n'è un altro. L'indirizzo non è segreto:
  chi lo conosce lo apre. Resta uguale anche se il menù cambia nome.

## Regole (`src/core/menus.js`)

- Vince la scelta fatta a mano, poi il giorno e il turno, poi il principale. Il
  turno cambia alle 17 e la giornata finisce alle 5 (`core/service.js`).
- **Prezzo fisso**: in comanda c'è un riquadro con il nome del menù; il primo tocco
  ne mette uno per ogni adulto, poi uno alla volta. Non va in cucina. Un piatto a
  0,00 è «compreso», uno con un prezzo si paga a parte. Creando un menù a prezzo
  fisso le portate diventano comprese; bevande, menù per bambini e piatti «su
  richiesta» tengono il loro prezzo.
- Il coperto è quello delle impostazioni anche con il prezzo fisso, a meno che nel
  menù sia acceso **«Coperto compreso»** (`coversIncluded`): allora ogni prezzo fisso
  messo in conto toglie un coperto, prima agli adulti e poi ai bambini. Chi al tavolo
  ordina dalla carta lo paga. Il segno resta sulla riga della comanda: cambiando il
  menù, i conti già iniziati non cambiano (`core/orderTotals.js` › `chargedCovers`).
- Una comanda usa il menù scelto per il tavolo (`menuId`), altrimenti quello del
  turno in cui il tavolo è stato aperto: un pranzo che finisce alle 17:30 resta un
  pranzo.
- Un piatto copiato tiene il suo `id`: costi interni e statistiche valgono per
  tutti i menù. Modificandolo, «Fai lo stesso anche in» salva la stessa modifica
  anche negli altri (piatto finito, ricetta corretta).
- Un menù eliminato esce dal programma; chi apre il suo link vede quello del momento.
- Traduzioni e Stampa del menù lavorano sul menù aperto; il **Backup** è solo del
  principale.
- **Backup › Versioni precedenti**: le ultime 30 versioni del principale. Toccandone una
  si legge cosa cambierebbe, poi si può tornare indietro; anche il menù sostituito resta
  tra le versioni.
- L'assistente ordina e risponde ai clienti con il menù del momento; per cambiare
  un altro menù basta nominarlo («nel menù della domenica…»).

## Tenere il menù: PDF e senza rete

- **«Scarica il menù in PDF»**, in cima alla pagina dei clienti: gli stessi piatti e
  prezzi, nella lingua scelta; da `/m/domenica` si scarica quello. Lo fa il telefono,
  quindi è sempre aggiornato e nessuno deve caricare un file. Pagine A5, senza foto;
  in fondo a ognuna c'è il giorno in cui il menù è stato confermato dal server.
- **Senza rete**: chi ha aperto il menù una volta lo riapre anche senza connessione,
  con la ricerca, il PDF e le foto già viste. La pagina lo dice («Il menù si apre anche
  senza rete») e, quando la rete manca, avvisa di quando è la copia.
- `public/sw.js` tiene pagina, caratteri e foto; i piatti li tiene Firestore. Riguarda
  solo i clienti: area del personale, HACCP, cassa e app Android non passano da lì.
  Alla build `vite.config.js` ci scrive i file da tenere; se mancano, il sito non si
  pubblica (`scripts/site/rules.js`).

## Dove sta cosa

| | |
|---|---|
| Regole | `src/core/menus.js` |
| Letture e scritture | `src/menusData.js`, `orders.js` › `setOrderMenu` |
| PDF e uso senza rete | `src/MenuToKeep.jsx`, `menuPdf.js`, `offlineMenu.js`, `public/sw.js` |
| Quale si vede, quale per ogni tavolo | `src/useMenus.js` |
| Schermate | `src/menus/`, `TillMenu.jsx`, `OrderUi.jsx` › `OrderMenuBar`, `ClientView.jsx` |
| Assistente | `bot/menus.js` |
| Accessi | `firestore.rules` › `menus` |

Test: `tests/menus.spec.js` (una fase sua: cambia il menù di tutti).
