# Piantina della sala, tavoli uniti e prospetto

Tavoli › Piantina è la sala vista dall'alto, in scala, uguale su telefono e
cassa (`FloorScreen.jsx` e `src/floor/`; sul telefono la mappa prende tutto lo schermo
e un pannello compare solo quando serve, alla cassa è la colonna di destra). Senza una sala configurata (`config/floorPlan`) resta solo
l'elenco dei tavoli. «Elenco» e «Vedi la piantina» si alternano, e la scelta
resta sul dispositivo.

## Il principio: una sola fonte

**Chi siede dove è scritto soltanto nella prenotazione o nella comanda**
(`tableNumber` + `tables`, `src/core/tables.js`). La piantina salva soltanto
**dove sono i tavoli**. Le due cose non possono quindi contraddirsi: un tavolo
è occupato se un gruppo lo elenca, un'unione esiste finché un gruppo ha più
tavoli, e annullare, eliminare, spostare di giorno o chiudere un conto libera i
tavoli da solo.

## I gesti

La sala si usa di fretta: nessuna modalità da accendere e nessuna conferma. Ogni
gesto agisce subito e «Annulla» (per 2 minuti) rimette tavoli e gruppi com'erano.

| Gesto | Cosa succede |
|---|---|
| Toccare un tavolo occupato | Si apre la comanda |
| Toccare un tavolo libero | «Quante persone?»: un tocco sul numero e la comanda è aperta. Prima, se servono, i bambini; nome e note nel modulo completo |
| Toccare un tavolo prenotato | La sua tendina: «Sono arrivati», cambia tavolo, togli dal tavolo… |
| Trascinare un tavolo | Si sposta. **Attaccato a un altro, diventano un tavolo solo**: un riquadro, il numero più piccolo, un gesto per spostarlo o girarlo |
| «Separa» (nella tendina di un tavolo unito) | Torna quello che era: i clienti restano al numero che avevano, gli altri tavoli si liberano e vanno al loro posto |
| Due tocchi su un tavolo | Gira di 90°; altri due e torna com'era. Vale anche per un arredo già scelto, e in Impostazioni › Sala e tavoli |
| Due tocchi sul pavimento | Ingrandisce lì, o torna a tutta la sala |
| Tenere premuto (alla cassa anche il tasto destro) | Attorno al dito un cerchio si riempie in circa un secondo, poi si apre la **tendina** con tutto quello che si può fare al tavolo |
| Tenere premuto e, mentre il cerchio si riempie, trascinare | I clienti (non il tavolo) si portano a un altro tavolo |
| Trascinare una persona (da vicino, o con «Persone e sedie») | Si siede lì: un altro lato, a capotavola. Le altre restano ferme |
| In «Persone e sedie»: trascinare una sedia vuota, toccare una persona | La sedia resta lì; della persona si dice chi è (seggiolone, vegetariano…) |
| Trascinare una panca (staccata: sempre; agganciata: da vicino o in «Persone e sedie») | Si aggancia al lato di un tavolo, anche a cavallo di due, o si stacca |
| Trascinare chi aspetta su un tavolo, o toccarlo e poi toccare il tavolo | È seduto lì |

Trascinando, un contorno verde dice prima di lasciare che i tavoli si uniranno;
i telefoni Android danno anche una piccola vibrazione. Un tocco solo aspetta un
quarto di secondo, per capire se ne arriva un altro; mentre si scelgono i tavoli
no, perché lì due tocchi non servono. Ogni gesto ha anche la via con un pulsante
(«Gira», «Sposta» nella comanda, «Cambia tavolo»), e l'elenco dei gesti è in fondo
al riepilogo («Altro» sul telefono).

## La tendina di un tavolo

`floor/TableMenu.jsx`; le voci sono i dati di `TABLE_ACTIONS` in
`core/tableMenu.js` (una voce nuova è una riga lì e la sua azione in
`FloorScreen.jsx`). Sta accanto al tavolo, sempre dentro la mappa; toccando fuori
si chiude. Sulla mappa non restano altri pulsanti, tranne «Annulla» e, dopo aver
aperto più tavoli insieme, «Apri la comanda»; «Nuovo tavolo» è in «Altro».

| Voce | Quando | Cosa fa |
|---|---|---|
| Apri la comanda / Sono arrivati / Apri il tavolo | occupato / prenotato / libero | Come il tocco |
| Cambia tavolo | c'è qualcuno | |
| Persone e sedie | sempre | Ingrandisce il tavolo: vedi «Dove siede ogni persona» |
| Vedi la prenotazione, Togli dal tavolo | prenotato | |
| Gira | sempre | Come due tocchi |
| **Cambia numero** | sempre | Il tavolo prende il numero scritto, **solo per quel giorno**, e chi ci siede o l'ha prenotato (a ogni turno) lo segue. Se il numero c'è già, i due se lo scambiano. Un tavolo unito mostra sempre il più piccolo dei suoi: si può solo scendere, o prima separare. Per sempre: Impostazioni › Sala e tavoli |
| **Unisci al N** | c'è un tavolo libero già accostato (o, da libero, un gruppo accanto) | Il gruppo prende anche quello, senza spostare niente |
| **Tavolo torta** | libero e non unito | Quel giorno serve per la torta: non si apre, non si propone, non si unisce e non ha sedie. Toccandolo si apre la tendina, dove si toglie. Un altro uso è una voce di `TABLE_USES` |
| Separa | tavoli uniti | |
| **Cancella il tavolo** | c'è una comanda | La comanda sparisce, senza passare dallo Storico e dagli incassi (se hanno pagato si usa «Chiudi»). Senza piatti è immediato; con dei piatti chiede conferma. Se veniva da una prenotazione, questa torna in attesa. Se intanto un collega ha aggiunto dei piatti non si cancella (`cancelOrderData.js`) |
| **Togli dalla sala** | libero | Il tavolo non c'è, solo per quel giorno. Si rimette da «Altro», o con «Sala standard»; se qualcuno l'ha prenotato all'altro turno lo dice |

«Annulla» vale per tutte.

Con il dito: il cerchio non si annulla se il dito trema o si schiaccia (fino a
20 px, `STILL` in `FloorMap.jsx`), e la piantina ferma il tocco lungo di Safari
(selezione del testo) in `touchstart`.

## Regole

| Azione | Cosa succede |
|---|---|
| Attaccare un tavolo libero a un gruppo | Un tavolo solo, **un conto solo**, il numero più piccolo ovunque (piantina, comanda, conto, prospetto, assistente). `tables` tiene i numeri veri, per separarli. Se la cucina ha già una comanda con l'altro numero, l'avviso di dirlo |
| Attaccare due tavoli liberi | Un tavolo solo, con i posti sommati e il numero più piccolo. Non si salva: si vede da dove sono i tavoli (`freeGroups`) |
| Tavoli già accostati nella sala standard | Restano separati, se no una fila intera sarebbe un tavolo solo. Si uniscono con «Unisci al N», scegliendoli insieme, o riportando quello libero accanto al gruppo |
| Tanti adulti a un tavolo (oltre uno in più a capotavola per tavolo, `fitsWell`) | Pigiati si sta solo se non c'è altro: l'app propone due tavoli e, scegliendone uno a mano, chiede «Conferma». Un bambino in più non conta |
| Attaccare due gruppi di clienti | Restano due conti, con un avviso |
| Separare un tavolo occupato | I clienti restano al numero più piccolo; se i posti non bastano è segnalato con «!» |
| Lasciare un tavolo sopra un altro | Gli si mette accanto, sul lato libero più vicino |
| Lasciarlo sopra un arredo o fuori | Torna dov'era |
| Girare un tavolo | Dove non ci sta si sposta quanto basta |
| Più persone dei posti | Piantina con i tavoli consigliati già scelti; si toccano (o si trascinano accanto) per cambiarli, poi «Conferma»: **si mettono da soli in una tavolata** (`gatherTables`) |
| Scegliere un tavolo che basta da solo | Fatto al primo tocco. Se è già prenotato nel turno, l'avviso e poi «Conferma» |
| Aprire o cambiare con più tavoli | Si resta sulla piantina, con «Apri la comanda» |
| Mettere una comanda su un tavolo con un'altra comanda | Non si può |
| Cambiare tavolo dopo aver inviato piatti | Si può, con l'avviso di dirlo alla cucina |
| «Avvia» senza tavolo, o con uno occupato | Si sceglie sulla piantina |
| «Avvia» su due dispositivi insieme | Una comanda sola: il secondo apre quella del primo |
| Stesso tavolo per due gruppi del turno | Si vede chi è seduto o arriva prima; la doppia assegnazione è segnalata |
| Prenotazione cambiata da altri mentre si sceglie | Si esce con un avviso; le scritture sono transazioni che controllano stato e tavoli |
| Tavolo tolto dalla sala con qualcuno assegnato | Il gruppo compare tra quelli da sistemare |
| «Sala standard» (l'unica con conferma: vale per tutti e non si annulla) | Rimette i tavoli al loro posto, con il loro numero e quelli tolti; ognuno resta al suo tavolo |
| Numero cambiato dalla prenotazione | Restano solo quel tavolo; se il numero non cambia, i tavoli uniti restano |

**Giorni e turni.** Si guarda il turno in corso o uno futuro. Pranzo o cena
dipendono dall'orario (confine 17:00; prima delle 5 è ancora la cena di ieri,
`src/core/service.js`); una prenotazione senza orario vale per entrambi. Le
comande aperte contano solo nel turno in corso. La disposizione è una per
giorno; il giorno dopo si riparte dalla standard.

**Dove siede ogni persona.** Di solito una di fronte all'altra sui lati lunghi,
poi a capotavola. «Persone e sedie» (nella tendina del tavolo) ingrandisce il tavolo: ogni persona si trascina in
qualunque punto attorno, capotavola compreso, e il tavolo non si muove per
sbaglio. Da abbastanza vicino si trascinano anche direttamente sulla mappa. I posti
di solito e il centro di un lato attirano; sopra un'altra persona ci si siede
accanto. «Come di solito» le rimette tutte a posto. Sono posizioni del tavolo
(`places`, dall'angolo del tavolo: lo seguono se si sposta o si gira) e valgono
per quel giorno come gli spostamenti: chi arriva dopo a quel tavolo trova le
sedie dove sono rimaste. Se il gruppo cresce, chi si aggiunge prende un posto libero; i
posti tra due tavoli uniti, nel muro o in un arredo non esistono. Le
panche salvate in passato nei lati del tavolo (`"b"` in `sides`) si leggono come
sedie: quelle vere sono qui sotto.

**Le sedie vuote** si trascinano, si aggiungono e si tolgono nello stesso posto,
anche a un tavolo libero (tavolo ingrandito). Vicino al tavolo si accostano; più
in là, fino a un metro e mezzo, restano staccate dove le si lascia. Dalla prima
modifica a una sedia vuota quel tavolo ha **esattamente** le sedie che si vedono
(`fixed`), finché non si tocca «Come di solito». Una persona portata su una sedia
vuota si scambia di posto con lei. Se arriva più gente delle sedie, si aggiungono da sole.

**Le panche** (`core/benches.js`). Quante sono si dice in Impostazioni › Sala e
tavoli («Panca»; con un tavolo scelto si mette lì), insieme alle sedie che il
locale ha in tutto. Agganciata a un tavolo la panca lo segue quando si sposta, si
gira o cambia numero; se non ci sta più va nel punto libero più vicino. Trascinata
si aggancia entro 45 cm da un lato, attirata dai punti in cui copre persone intere;
può stare a cavallo di due tavoli. In «Persone e sedie»: «Aggiungi una panca»
(prima quelle da parte, poi quelle staccate, dove fa risparmiare più sedie) e «Metti
da parte la panca». Gli spostamenti valgono per quel giorno (`floorDays.benches`), con
«Annulla» e «Sala standard». Chi siede dove non cambia: una persona il cui posto
cade su una panca non usa una sedia. Il riepilogo («Altro») dice quante sedie servono
su quante ce ne sono, quante panche sono ai tavoli, e avvisa se le sedie mancano;
seggioloni, neonati e carrozzine non ne usano.

**Chi è ogni persona.** Un tocco su una persona e si sceglie uno o più tipi:
Bambino, Seggiolone, Neonato, Vegetariano, Vegano, Celiaco, Allergia,
Carrozzina. Nomi, colori e disegni si cambiano in Impostazioni › Tipi di ospite
(`menu.seatKinds`, `core/seatKinds.js`; un colore o un disegno nuovo è una voce di
`SEAT_COLORS` o `SEAT_ICONS`). La sedia prende il colore e il disegno del primo
tipo, il secondo è un tondino nell'angolo. I segni stanno **con il gruppo**
(`guestMarks` nella prenotazione, copiati nella comanda quando arrivano): lo
seguono a un altro tavolo, e a cena non si vedono quelli del pranzo. La piantina
ricorda solo su quale sedia (`places[].mark`). Il conto dei tipi è nel riepilogo,
nella tendina del tavolo, nella nota del prospetto e nella sala stampata, dove
sulla sedia c'è una lettera. Non cambiano i coperti: un bambino si conta sempre
tra i coperti del gruppo.

Si può dire anche prima, **scrivendo la prenotazione** («Chi c'è»,
`floor/GuestKindsPicker.jsx`, `withKindCount`) o all'assistente (`ospiti`). Seggioloni
e simili possono avere una quantità («Quanti ne avete», `stock`): il riepilogo
scrive «3 di 4», e se nel turno non bastano lo dice, anche mentre si prenota.

**Cosa si legge su un tavolo** (`TableText` in `FloorMap.jsx`): numero e quante
persone, il nome, l'orario, e un'etichetta per ogni tipo di ospite con il colore e il
disegno della sua sedia («☺ 6», «senza glutine 2»). I bambini si contano dalla
prenotazione anche se nessuno ha segnato le sedie, una volta sola
(`guestSummary` in `core/seatKinds.js`); gli altri tipi dai segni del gruppo. Su un
tavolo piccolo visto da lontano restano le righe più importanti; da vicino tutte.
Su più tavoli uniti il totale sta sul primo e **ogni tavolo ha il suo cartellino
bianco con quanti ci siedono**, contati dalle persone disegnate (`core/tableFace.js`).

**Arredi** (albero, bancone, mobili…). Un amministratore li tocca direttamente
sulla piantina (solo dopo si trascinano, così non si muovono per sbaglio): trascinare, «Gira», «Modifica» (nome, misure vere, tipo),
«Togli» (con conferma), e «Aggiungi un arredo» dal riepilogo; «Annulla» vale
anche per loro. **Valgono per ogni giorno** (stanno in `config/floorPlan`),
quindi «Sala standard» non li tocca e i camerieri li vedono soltanto. Non vanno
sopra un tavolo, nemmeno dove quel tavolo sta di solito.

## Il tavolo scelto da solo

Quando si aggiunge una prenotazione (dall'app, dall'assistente, o accettando una
richiesta) e nessuno dice il tavolo, lo sceglie `src/core/tablePlanner.js`. Ogni
sistemazione possibile costa dei secondi di lavoro al personale; vince la più
economica, e i motivi che l'hanno fatta vincere restano scritti nella prenotazione
(«Scelto dall'app»):

| Conta | Perché |
|---|---|
| la misura giusta | un posto vuoto non si può dare ad altri; stare stretti solo se non c'è di meglio |
| meno tavoli da spostare | accostarli e rimetterli a posto è il lavoro più lungo (`WORK.moveTable`) |
| la strada dalla cucina | più persone e più portate, più viaggi |
| la fila lunga libera | serve ai gruppi: non si spezza per una coppia (ma pesa sempre meno di un tavolo da spostare) |
| chi arriva alla stessa ora | vicini si servono in un giro solo |

- **Solo tavolate vere** (`gatherTables`, `isTidy`): i tavoli si mettono testa contro
  testa in una riga dritta, mai a croce, a L o a gradini. Se serve si spostano i
  tavoli vuoti che danno fastidio, mai quelli occupati o prenotati quel giorno. Una fila non va mai da muro a
  muro. Se una sola non ci sta, due parallele (`isTogether`). Una forma fatta a mano,
  trascinando i tavoli, resta com'è (`tablesToMove`).
- Se i tavoli scelti sono lontani si accostano da soli sulla piantina di quel giorno
  (`core/dayRoom.js`): la strada si misura dopo averli uniti.
- La strada si misura dall'arredo di tipo **Cucina** (dove escono i piatti): se non
  c'è, quel motivo non conta.
- Per fare posto può spostare solo prenotazioni messe dall'app, mai quelle scelte da
  una persona, e lo dice («Per fare posto cambia…»). Un tavolo scelto a mano resta.
- Se non c'è posto la prenotazione si salva senza tavolo, con l'avviso.
- Impostazioni › Ordini e prenotazioni: «Scegli il tavolo da solo» e «Portate
  servite di solito» (più portate, più conta stare vicino alla cucina).

### Numeri in fila

Un gruppo di tavoli uniti ha un numero solo, il più piccolo; gli altri sparirebbero
lasciando dei buchi (1, 4, 5…). Quando l'app sistema la sala, i tavoli che si vedono
prendono numeri di seguito, nel solito ordine, e quelli nascosti dentro un gruppo
prendono gli ultimi (`settleDay` in `core/dayRoom.js`).

- Vale solo per quel giorno (`floorDays`): la sala standard non cambia.
- Le prenotazioni seguono il loro tavolo: cambia il numero, non il posto.
- Mai mentre ci sono comande aperte quel giorno: piatti e conti hanno già un numero.
- Un numero scelto da una persona («Cambia numero», `named`) non si tocca. Ogni serie
  (1–99, 201–299…) si conta per conto suo.
- Si spegne in Impostazioni › Ordini e prenotazioni: «Numeri dei tavoli in fila».

### «Disponi i tavoli»

Nel riepilogo della piantina: propone la disposizione migliore per tutte le
prenotazioni del turno (`core/roomArrangement.js`). La mappa la fa vedere prima; non
cambia niente finché non si tocca «Usa questa», e poi c'è «Annulla». Non sposta chi è
seduto né chi è stato messo a mano; dice per chi non c'è posto.

## Prospetto

Persone per tavolo, fila per fila (dal fondo o dall'alto), con bambini e note
in evidenza; **tavoli uniti = un tavolo solo** (un 4 e un 2 attaccati sono un 6); chi è ancora senza tavolo, e il totale da
preparare. Riguarda **un solo turno**. Tutti inclusi in partenza; un tocco
toglie un gruppo e ricalcola. Si stampa alla cassa (`printJobs`, tipo
`prospetto`). Le quantità (`menu.preparations`) si scrivono in Impostazioni ›
Preparazioni e si arrotondano in su per gruppo.

## La sala sullo scontrino

«Stampa la sala» (riepilogo della piantina) stampa alla cassa il disegno in
scala del turno che si guarda: tavoli occupati neri con numero e persone, liberi
bianchi, le sedie (nere quelle con una persona, dove siede davvero, con la lettera di chi è: «S = Seggiolone»), arredi; sotto, chi siede dove, quali tavoli sono uniti
e chi è senza tavolo. Una sala più larga che lunga si stampa per il lungo della
carta. `src/core/roomPrint.js` (dati e disegno, su `core/bitmap.js`),
`escpos.js` › `buildRoomTicket`, `printJobs` tipo `room`.

## Sala standard

Impostazioni › Sala e tavoli (`RoomEditor.jsx`, solo amministratore): tavoli
(numero, misure, posti, lati con sedie o niente), panche, sedie in tutto, arredi (tipi in
`FURNITURE_KINDS`: per aggiungerne uno basta una voce), file, misure, e un file
JSON da scaricare o caricare. I muri non rettangolari si definiscono nel file
(`walls`).

## Dove sta cosa

| | |
|---|---|
| Decisioni (assegnare, unire, separare, avvisi) | `src/core/seating.js` |
| Geometria e forma dei dati | `src/core/floorPlan.js` |
| Tavoli di un documento | `src/core/tables.js` |
| Panche, sedie che bastano | `src/core/benches.js` |
| Persone su ogni tavolo unito | `src/core/tableFace.js` |
| Tavolo scelto da solo | `src/core/tablePlanner.js`, `autoTables.js`, `BookingTable.jsx`, `floor/RoomSketch.jsx` |
| Tavoli accostati e numeri in fila | `src/core/dayRoom.js` |
| «Disponi i tavoli» | `src/core/roomArrangement.js`, `floor/ArrangePanel.jsx`, `seatingData.js` › `saveArrangement` |
| Prospetto | `src/core/prospetto.js`, `escpos.js` › `buildProspettoTicket` |
| Letture e scritture | `floorPlanData.js`, `seatingData.js`, `reservationsData.js` › `startReservation` |
| Stato della schermata | `useFloor.js` |
| Disegno e gesti | `FloorMap.jsx` |

Test: `seating.spec.js` e `table-planner.spec.js` (regole), `floor-plan.spec.js` (telefono e
impostazioni), `till-sala.spec.js` (cassa), `firestore-rules.spec.js`.
