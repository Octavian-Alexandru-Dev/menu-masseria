# Piantina della sala, tavoli uniti e prospetto

Tavoli › Piantina è la sala vista dall'alto, in scala, uguale su telefono e
cassa (`FloorScreen.jsx`; sul telefono il pannello sta sotto la mappa, alla
cassa a destra). Senza una sala configurata (`config/floorPlan`) resta solo
l'elenco dei tavoli. «Elenco» e «Vedi la piantina» si alternano, e la scelta
resta sul dispositivo.

## Il principio: una sola fonte

**Chi siede dove è scritto soltanto nella prenotazione o nella comanda**
(`tableNumber` + `tables`, `src/core/tables.js`). La piantina salva soltanto
**dove sono i tavoli**. Le due cose non possono quindi contraddirsi: un tavolo
è occupato se un gruppo lo elenca, un'unione esiste finché un gruppo ha più
tavoli, e annullare, eliminare, spostare di giorno o chiudere un conto libera i
tavoli da solo.

## Regole

| Azione | Cosa succede |
|---|---|
| Togliere un tavolo a una **prenotazione** | Se i posti rimasti bastano (al massimo ≥ persone) resta lì; se no, dopo una conferma, **torna intera da assegnare** e tutti i suoi tavoli si liberano |
| Togliere un tavolo a chi è **già seduto** | Si sceglie dove resta; mai senza tavolo. Se i posti non bastano si può, con conferma e segnalazione |
| Accostare un tavolo libero a un gruppo | «Unire…?» → un tavolo solo, **un conto solo**; «Solo vicini» sposta e basta |
| Accostare due gruppi diversi | Restano due gruppi, con un avviso |
| Accostare due tavoli liberi | Niente: si uniscono quando li si assegna insieme |
| Trascinare tavoli uniti | Si muovono insieme; trascinare non cambia mai chi è assegnato |
| Lasciare un tavolo sopra un altro, un arredo o fuori | Torna dov'era |
| «Annulla» | Solo spostamenti, su questo dispositivo; non se un collega ha mosso lo stesso tavolo dopo, né oltre un'unione o separazione |
| «Sala standard» | Rimette i tavoli al loro posto; le assegnazioni restano. I gruppi uniti finiti lontani sono segnalati |
| Assegnare | Tavolo consigliato già scelto (il più piccolo libero che basta, o tavoli accostati). Posti stretti, tavoli lontani o già prenotati nel turno: avviso, «Conferma lo stesso» |
| «Nuovo tavolo» (o «Avvia») per più persone di quante ne tiene il tavolo scritto, o senza numero | Il pulsante diventa «Scegli i tavoli»: piantina con i tavoli consigliati già scelti (accostati; se no i liberi più vicini, partendo dal numero scritto), si toccano per aggiungerli o toglierli, «Sposta i tavoli» per accostarli. «Conferma» apre la comanda e resta sulla piantina con «Apri la comanda». «Indietro» torna al modulo com'era. «Apri solo il N lo stesso» salta tutto. Gli spostamenti fatti restano anche tornando indietro |
| Spostare una comanda su un tavolo con un'altra comanda | Non si può |
| Cambiare tavolo dopo aver inviato piatti | Si può, con l'avviso di dirlo alla cucina (sulla comanda stampata c'è il vecchio numero) |
| «Avvia» con uno dei tavoli occupato | Si apre la scelta del tavolo, che dice quale è già aperto |
| «Avvia» su due dispositivi insieme | Una comanda sola: il secondo apre quella del primo |
| Stesso tavolo per due gruppi del turno | Si vede chi è seduto o arriva prima, e «Poi: …»; la doppia assegnazione è segnalata |
| Prenotazione cambiata da altri mentre si assegna | Si esce con un avviso; le scritture sono transazioni che controllano stato e tavoli |
| Tavolo tolto dalla sala con qualcuno assegnato | Il gruppo compare in «Da sistemare» come fuori dalla piantina |
| Numero cambiato dalla prenotazione | Restano solo quel tavolo; se il numero non cambia, i tavoli uniti restano |

**Giorni e turni.** Si guarda il turno in corso o uno futuro. Pranzo o cena
dipendono dall'orario (confine 17:00; prima delle 5 è ancora la cena di ieri,
`src/core/service.js`); una prenotazione senza orario vale per entrambi. Le
comande aperte contano solo nel turno in corso. La disposizione è una per
giorno; il giorno dopo si riparte dalla standard.

**Panche o sedie.** In «Sposta» si sceglie per un tavolo, per dei tavoli uniti o
per tutti insieme; «Miste» (solo se la sala standard lo è) rimette i lati della
standard. Vale per quel giorno, come gli spostamenti; per sempre, lato per lato,
in Impostazioni › Sala e tavoli. Le panche seguono sempre il tavolo. I posti tra due tavoli accostati spariscono; chi avanza va a
capotavola.

**Arredi** (albero, bancone, mobili…). Un amministratore li tocca direttamente
sulla piantina: trascinare, «Gira», «Modifica» (nome, misure vere, tipo),
«Togli» (con conferma), e «Aggiungi un arredo» da «Sposta»; «Annulla» vale
anche per loro. **Valgono per ogni giorno** (stanno in `config/floorPlan`),
quindi «Sala standard» non li tocca e i camerieri li vedono soltanto. Non vanno
sopra un tavolo, nemmeno dove quel tavolo sta di solito.

## Prospetto

Persone per tavolo, fila per fila (dal fondo o dall'alto), con bambini e note
in evidenza, i tavoli uniti legati, chi è ancora senza tavolo, e il totale da
preparare. Riguarda **un solo turno**. Tutti inclusi in partenza; un tocco
toglie un gruppo e ricalcola. Si stampa alla cassa (`printJobs`, tipo
`prospetto`). Le quantità (`menu.preparations`) si scrivono in Impostazioni ›
Preparazioni e si arrotondano in su per gruppo.

## Sala standard

Impostazioni › Sala e tavoli (`RoomEditor.jsx`, solo amministratore): tavoli
(numero, misure, posti, lati con panca/sedie/niente), arredi (tipi in
`FURNITURE_KINDS`: per aggiungerne uno basta una voce), file, misure, e un file
JSON da scaricare o caricare. I muri non rettangolari si definiscono nel file
(`walls`).

## Dove sta cosa

| | |
|---|---|
| Decisioni (assegnare, unire, separare, avvisi) | `src/core/seating.js` |
| Geometria e forma dei dati | `src/core/floorPlan.js` |
| Tavoli di un documento | `src/core/tables.js` |
| Prospetto | `src/core/prospetto.js`, `escpos.js` › `buildProspettoTicket` |
| Letture e scritture | `floorPlanData.js`, `seatingData.js`, `reservationsData.js` › `startReservation` |
| Stato della schermata | `useFloor.js` |
| Disegno e gesti | `FloorMap.jsx` |

Test: `seating.spec.js` (regole), `floor-plan.spec.js` (telefono e
impostazioni), `till-sala.spec.js` (cassa), `firestore-rules.spec.js`.
