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

## Entrata automatica

Chi arriva e apre l'app con il Wi-Fi del locale risulta entrato, senza toccare niente
(`core/arrival.js`, `useArrival.js`, `ArrivalCard.jsx`).

- **Come lo capisce**: la cassa scrive il codice della rete a cui è collegata
  (`config/workplaceNetwork`), il telefono confronta il suo. Il codice lo dà l'assistente
  (`GET /api/rete`): è cifrato e non viene conservato.
- **Perché la cassa non cerca i telefoni**: iPhone e Android danno al Wi-Fi un indirizzo
  finto, una pagina web non conosce il proprio, e si vedrebbero anche i telefoni dei clienti.
- **Quando entra da sola**: da 45 minuti prima del turno previsto alla sua fine, o se quel
  giorno nessuno ha turni previsti. Altrimenti chiede con un tocco. Mai appena finito un turno.
- **Uscita**: il telefono non può accorgersene ad app chiusa. Alla riapertura fuori dal
  locale propone l'ora in cui c'era ancora; mai durante il turno previsto.
- **Scelta**: la accende un amministratore (Impostazioni › Entrata automatica) e poi ognuno
  sul suo telefono. L'entrata sbagliata si toglie nei primi 10 minuti. Nelle ore resta «Da sola».
- **Senza il Wi-Fi del locale** (dati del telefono, «Relay privato» di iCloud): il telefono
  ricorda da quando si usa l'app in giornata e, dentro il turno previsto (o se oggi nessuno
  ha turni), chiede «Hai già cominciato a lavorare?» con quell'ora. Vale solo se la persona
  conferma. L'uso dell'app resta sul telefono: nel database va solo l'ora confermata, e in
  «Ore» si legge «Ora proposta dal telefono». L'uscita si propone allo stesso modo.
- **Non funziona** ad app chiusa: resta il tocco.
- **Mai dai tocchi**: le ore non si ricavano dai conteggi di «Uso» (`docs/segnalazioni.md`),
  che non dicono chi è stato.
- **Finché l'informativa non è approvata** (`docs/legale.md`) sul sito vero non si può accendere.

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
- **La propria**: Profilo › Il mio account.
- **Dimenticata**: dal login «Password dimenticata?», se la persona ha aggiunto la sua email. Altrimenti
  chi gestisce il personale apre Persone › la persona › «L'ha dimenticata» e mostra un codice da
  inquadrare: vale una volta, per un'ora. Nessuno sceglie, vede o detta la password di un altro.
  Serve il servizio degli account (`docs/accesso-unico.md`); spento, il pulsante non c'è.
- **Telefono perso**: Il mio account › «Esci da tutti i dispositivi».

## Da decidere prima di pubblicare

- L'informativa al personale (`core/legalTexts.js`) parla di orari ed entrata automatica, ma
  va approvata prima di registrarli. Sentire il consulente del lavoro.
- Nessuna posizione viene controllata: con un tocco si può timbrare anche da casa.
- Quanto tempo tenere le ore.
