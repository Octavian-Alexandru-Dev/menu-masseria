# Personale: ore, turni, permessi, password (bozza)

Sezione «Personale», accanto a Statistiche, uguale su telefono e cassa
(`StaffSection.jsx`): **Oggi · Turni · Ore · Persone**. Prima era in Impostazioni.

## Ore

- Si entra e si esce con un tocco. L'ora è quella del server; uscendo nasce il turno
  fatto, nello stesso momento in cui ci si toglie da «al lavoro». Le regole del
  database non lasciano scrivere a nessuno ore che non ha fatto.
- **Alla cassa** l'account è di tutti: ognuno tocca il suo nome. Serve che l'account
  della cassa abbia il permesso «Fare i turni e correggere le ore».
- Dopo mezzanotte, fino alle 5, conta ancora il giorno prima.
- Chi ha il permesso corregge, aggiunge ed elimina; un turno corretto è segnato «A mano».
- Costo = ore × costo orario. Le paghe stanno in un documento a parte (`staffPay`).
- Incasso del giorno: conti chiusi, dal giorno in cui il tavolo è stato aperto.

## Permessi

`src/core/permissions.js`. Il ruolo dà quelli di partenza; su ognuno se ne aggiungono
(`allowed`) o tolgono (`denied`): si salvano solo le differenze, e togliere vince. Un
permesso nuovo è una voce di `PERMISSIONS`.

| Imposti anche dal database (`firestore.rules`, `can`) | Solo dall'app |
|---|---|
| ore, turni, paghe, accessi, cancellare un tavolo, eliminare una prenotazione, i menù aggiuntivi | cambiare i prezzi in comanda, vedere prenotazioni, storico e statistiche, il menù principale |

Quelli «solo dall'app» nascondono pagine e pulsanti, ma chi sa programmare potrebbe
aggirarli: i dati di comande e prenotazioni servono a tutti per lavorare ai tavoli.

## Password

- **Farla cambiare**: la persona, entrando, deve sceglierne una nuova. Non alla cassa.
  È una richiesta dell'app, non un blocco del database.
- **Dimenticata**: Firebase lascia cambiare la password di un altro solo a un server
  con la chiave del progetto. In prova funziona sull'emulatore (`passwordData.js`); sul
  sito vero il pulsante non c'è finché non si fa quel servizio.

## Da decidere prima di pubblicare

- L'informativa al personale (`core/legalTexts.js`) non parla di orari di lavoro: va
  aggiornata e confermata prima di registrarli. Sentire il consulente del lavoro.
- Nessuna posizione viene controllata: si può timbrare anche da casa.
- Quanto tempo tenere le ore.
