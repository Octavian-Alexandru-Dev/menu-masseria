// I copioni dei video della guida (src/core/tutorials.js), uno per
// dispositivo: per ogni battuta, cosa si dice e cosa si fa intanto. La «|» nel
// testo (non si legge) segna dove cade ogni tocco: arriva all'azione come
// { at: 0–1 }, uno per «|». Cambiato un testo o l'interfaccia:
// `npm run tutorials -- <id>` (docs/tutorial.md).
//
// Come si scrivono: docs/tutorial.md, «Stile dei copioni».
export const WAITER = "waiter";
export const ADMIN = "admin";
/** Che parte fa ogni tavolo della sala (room.json); chi ci siede lo mette stage.js. */
export const TABLES = { free: 2, occupied: 6, alsoOccupied: 10, booked: 12 };

const button = (ui, name, options) => ui.page.getByRole("button", { name, ...options });
const nav = (ui, name) => ui.page.getByRole("navigation", { name: /^Sezioni/ }).getByRole("button", { name });
const spot = (ui, n) => button(ui, new RegExp(`^Tavolo ${n},`)); // il tavolo sulla piantina
const category = (ui, name) => ui.page.getByRole("tablist", { name: "Categorie del menù" }).getByRole("tab", { name: new RegExp(`^${name}`) });
function step(text, act) {
  const parts = text.split("|");
  const say = parts.join("");
  const marks = parts.slice(0, -1).map((_, i) => ({ at: parts.slice(0, i + 1).join("").length / say.length }));
  return { say, source: String(act || ""), act: act && ((ui) => act(ui, ...marks)) }; // source: patch.js riconosce i gesti cambiati
}
/** Battute dello stesso discorso: si dicono di seguito, e il respiro lungo viene alla fine (director.js). */
const paragraph = (...steps) => steps.map((s, i) => ({ ...s, last: i === steps.length - 1 }));

/** Un punto della piantina spostato di tanti centimetri dal centro di un tavolo. */
async function near(ui, n, dx, dy) {
  const [two, three] = [await ui.centre(spot(ui, 2)), await ui.centre(spot(ui, 3))];
  const perCm = (two.y - three.y) / 255; // tra i centri dei tavoli 2 e 3 (room.json)
  const from = await ui.centre(spot(ui, n));
  return { x: from.x + dx * perCm, y: from.y + dy * perCm };
}
/** Il posto a capotavola (a destra) di un tavolo della piantina. */
async function headOf(ui, n) {
  const r = await ui.box(spot(ui, n));
  return { x: r.x + r.w * 1.14, y: r.y + r.h / 2 };
}
const dragTable = async (ui, n, dx, dy, options) => ui.drag(await near(ui, n, 0, 0), await near(ui, n, dx, dy), options);

const giro = (till) => [
  paragraph(step("Ciao! Hai appena aperto l'app e ti stai chiedendo: da dove comincio? Rispondiamo alle domande che si fanno tutti, il primo giorno.")),
  paragraph(step("La prima è: che cosa sto guardando?"), step("È la sala, vista dall'alto. |Ogni riquadro è un tavolo, con il suo numero.", (ui, a) => ui.point(spot(ui, 1), a))),
  paragraph(
    step("E come faccio a sapere quali tavoli sono liberi? Semplice: guarda il colore."),
    step("|Bianco vuol dire libero.", (ui, a) => ui.point(spot(ui, TABLES.free), a)),
    step("|Giallo, invece, vuol dire prenotato: i clienti devono ancora arrivare.", (ui, a) => ui.point(spot(ui, TABLES.booked), a)),
    step("E |verde vuol dire che sono già seduti.", (ui, a) => ui.point(spot(ui, TABLES.occupied), a)),
  ),
  paragraph(
    step("E se voglio aprire un tavolo, per vedere a che punto è? |Lo tocchi, e si apre la sua pagina.", (ui, a) => ui.tap(spot(ui, TABLES.occupied), a)),
    step("Poi, per tornare alla sala, |tocca la freccia in alto a sinistra.", (ui, a) => ui.tap(button(ui, "Tavoli", { exact: true }).first(), a)),
  ),
  paragraph(step("E dove trovo tutto il resto?"), step(till ? "Alla cassa, nella barra in alto." : "Sul telefono, nella barra in basso."), step("|Il disegno delle persone è per i tuoi turni.", (ui, a) => ui.tap(nav(ui, "Personale"), a)), step("|Il calendario è per le prenotazioni, e |l'orologio è per i conti già chiusi.", async (ui, a, b) => {
    await ui.tap(nav(ui, "Prenotazioni"), a);
    await ui.tap(nav(ui, "Storico"), b);
  })),
  paragraph(
    step("Ultima domanda: e se tra una settimana non mi ricordo più come si fa?"),
    step("Nessun problema: tocca |il cerchio con il triangolo, in alto. Lì ci sono tutti i video, e li rivedi quando vuoi.", (ui, a) => ui.tap(button(ui, "Guida", { exact: true }), a)),
  ),
];

const comanda = (till) => [
  paragraph(step("Sono appena entrati due clienti. Dove li faccio sedere?")),
  paragraph(
    step("Allora, guarda la sala: i tavoli bianchi sono liberi. |Ne tocchi uno,", (ui, a) => ui.tap(spot(ui, TABLES.free), a)),
    step("e l'app ti chiede quante persone sono. Sono in due, quindi |tocchi il numero due.", (ui, a) => ui.tap(button(ui, "2 adulti", { exact: true }), a)),
  ),
  paragraph(
    step("Adesso vogliono ordinare. Come trovo il piatto giusto? Il menù è diviso come quello di carta: vogliono la carne, quindi |apri i secondi.", (ui, a) => ui.tap(category(ui, "Secondi"), a)),
    step("E lì |lo riconosci dalla foto.", (ui, a) => ui.point(button(ui, /^Aggiungi Tagliata/), a)),
  ),
  paragraph(
    step("Bene: |lo tocchi una volta, ed è nell'ordine.", (ui, a) => ui.tap(button(ui, /^Aggiungi Tagliata/), a)),
    step("E se ne vogliono due? |Lo tocchi ancora. Il numerino nell'angolo ti dice quanti ne hai messi.", (ui, a) => ui.tap(button(ui, /^Aggiungi Tagliata/), a)),
  ),
  paragraph(step("Ne ho messo uno di troppo, e adesso? Niente paura: |tocchi il meno, e torna a uno.", (ui, a) => ui.tap(button(ui, /^Togli uno: Tagliata/), a))),
  paragraph(
    step("Come lo faccio sapere alla cucina? Con il pulsante nero, quello con l'aeroplanino."),
    step(till ? "Alla cassa |è a destra." : "Sul telefono |è in basso.", (ui, a) => ui.tap(button(ui, /^Invia comanda/), a)),
    step("Così in cucina esce il foglio con i piatti da preparare, e non devi andare a dirlo a voce."),
  ),
  paragraph(
    step("E se dopo dieci minuti vogliono qualcos'altro?"),
    step("Fai la stessa cosa: |tocchi il nuovo piatto, e poi |di nuovo l'aeroplanino.", async (ui, a, b) => {
      await ui.tap(button(ui, /^Aggiungi Grigliata mista/), a);
      await ui.tap(button(ui, /^Invia comanda/), b);
    }),
    step("In cucina arriva solo l'aggiunta: quello che avevi già mandato non si ripete."),
  ),
];

const modifiche = (till) => [
  paragraph(step("Il cliente ti chiama e ti dice: scusi, posso cambiare una cosa? Come si fa?")),
  paragraph(
    step("Intanto |tocchi il suo tavolo.", (ui, a) => ui.tap(spot(ui, TABLES.occupied), a)),
    till
      ? step("Alla cassa, quello che ha ordinato è già lì, a destra.")
      : step("Per vedere quello che ha ordinato, sul telefono |tocchi il pulsante in basso a sinistra.", (ui, a) => ui.tap(button(ui, "Apri la comanda del tavolo"), a)),
    step("Poi |tocchi il piatto da cambiare.", (ui, a) => ui.tap(button(ui, /^Modifica Tagliata/), a)),
  ),
  paragraph(step("Ne vuole uno in più? |Tocchi il più. E se ne vuole uno in meno? |Tocchi il meno.", async (ui, a, b) => {
    await ui.tap(button(ui, "Aumenta quantità"), a);
    await ui.tap(button(ui, "Diminuisci quantità"), b);
  })),
  paragraph(
    step("E se lo vuole cotto in un certo modo, o senza qualcosa? |Qui sotto ci sono le note rapide: le richieste più comuni, già pronte.", (ui, a) => ui.point(ui.page.getByRole("group", { name: "Note rapide" }), a)),
    step("Lo vuole senza sale? |Un tocco, e non devi scrivere niente.", (ui, a) => ui.tap(button(ui, "Senza sale", { exact: true }), a)),
  ),
  paragraph(step("Devo fargli uno sconto: devo mettermi a fare i conti? No. |Tocchi lo sconto, e il prezzo lo calcola l'app.", (ui, a) => ui.tap(button(ui, "Sconto 20%"), a))),
  paragraph(
    step("Ho finito, posso uscire? Non ancora: prima |tocchi il pulsante nero in basso.", (ui, a) => ui.tap(button(ui, "Salva", { exact: true }), a)),
    step("Perché se esci senza toccarlo, non cambia niente."),
  ),
  paragraph(
    step("E la cucina, lo sa? Attenzione: se il piatto era già stato mandato, il foglio non esce di nuovo."),
    step("Quindi la modifica dilla tu al cuoco, a voce."),
  ),
];

const conto = (till) => [
  paragraph(step("I clienti hanno finito, e ti chiedono: ci porta il conto? Vediamo come si fa.")),
  paragraph(
    step("Intanto |tocchi il loro tavolo.", (ui, a) => ui.tap(spot(ui, TABLES.occupied), a)),
    till
      ? step("Quanto devono pagare? Alla cassa |lo vedi subito, a destra, in fondo alla lista.", (ui, a) => ui.point(ui.page.getByTestId("till-order-total"), a))
      : step("Poi, in basso a destra, |tocchi il disegno dello scontrino.", (ui, a) => ui.tap(button(ui, "Preconto"), a)),
  ),
  paragraph(
    till
      ? step("La somma l'ha già fatta l'app.")
      : step("Quanto devono pagare? |È scritto qui: la somma l'ha già fatta l'app.", (ui, a) => ui.point(ui.page.getByTestId("receipt-total"), a)),
    step("Adesso dai un'occhiata ai piatti: se è tutto giusto, |tocchi la stampante.", (ui, a) => ui.tap(button(ui, till ? "Stampa preconto" : "Stampa", { exact: true }), a)),
    step("Il foglio esce dalla stampante della cassa: lo prendi, e lo porti al tavolo."),
  ),
  paragraph(step("Ma questo è già lo scontrino? No: è solo il conto da far vedere al cliente. Lo scontrino fiscale si fa a parte, come sempre.")),
  paragraph(
    step("Hanno pagato, e se ne vanno. Come libero il tavolo?"),
    ...(till ? [step("Alla cassa lo fai da questa stessa pagina.")] : [step("Sul telefono |torni indietro con la freccia in alto, e |riapri la lista in basso a sinistra.", async (ui, a, b) => {
      await ui.tap(button(ui, "Piatti", { exact: true }), a);
      await ui.tap(button(ui, "Apri la comanda del tavolo"), b);
    })]),
    step("Poi |tocchi il lucchetto. L'app ti chiede se sei sicuro, così non chiudi un tavolo per sbaglio. |Confermi, ed è fatta.", async (ui, a, b) => {
      await ui.tap(button(ui, "Chiudi tavolo"), a);
      await ui.tap(till ? ui.page.getByRole("alertdialog").getByRole("button", { name: "Chiudi tavolo" }) : button(ui, "Conferma chiusura"), b);
    }),
  ),
  paragraph(step("E come so che è andato tutto bene? Guarda la sala: |il tavolo è tornato bianco, pronto per i prossimi clienti.", (ui, a) => ui.point(spot(ui, TABLES.occupied), a))),
];

const prenotazioni = (till) => [
  paragraph(step("Squilla il telefono: buonasera, vorrei prenotare per stasera. Dove lo scrivo?")),
  paragraph(
    step(till ? "Nel calendario, |in alto." : "Nel calendario, |in basso.", (ui, a) => ui.tap(nav(ui, "Prenotazioni"), a)),
    step("Qui vedi chi ha già prenotato, e a che ora arriva."),
  ),
  paragraph(step(till ? "Poi, per aggiungerne una, |tocchi il pulsante nero con il più, in basso a destra." : "Poi, per aggiungerne una, |tocchi il pulsante nero con il più.", (ui, a) => ui.tap(button(ui, "Nuova prenotazione"), a))),
  paragraph(
    step("Che cosa devo chiedere al cliente? Tre cose. La prima: a che ora arrivate? Alle otto e mezza, |quindi venti e trenta.", (ui, a) => ui.tap(button(ui, "20:30", { exact: true }), a)),
    step("La seconda: a che nome? |Rossi. Lo scrivi qui.", (ui, a) => ui.type(ui.page.getByPlaceholder("es. Famiglia Rossi"), "Rossi", a)),
    step("La terza: in quanti siete? |Tocchi il più, una volta per ogni persona, fino |a cinque.", async (ui, a, b) => {
      await ui.tap(button(ui, "Aumenta adulti"), a);
      for (const t of [(a.at + b.at) / 2, b.at]) await ui.tap(button(ui, "Aumenta adulti"), { at: t, spot: false });
    }),
  ),
  paragraph(
    step("E dove li faccio sedere? |Ci pensa l'app: sceglie il tavolo giusto, e ti scrive anche il perché.", (ui, a) => ui.point(ui.page.getByRole("group", { name: "Scelta del tavolo" }), a)),
    step("Ne preferisci un altro? |Lo cambi qui, con il meno e il più.", (ui, a) => ui.point(button(ui, "Aumenta tavolo"), a)),
  ),
  paragraph(step("È tutto giusto? Allora |tocchi il pulsante nero in basso, e la prenotazione è salvata.", (ui, a) => ui.tap(button(ui, "Salva prenotazione"), a))),
  paragraph(step("Più tardi si apre la porta: buonasera, siamo i Bianchi, avevamo prenotato. Qual è il loro tavolo?")),
  paragraph(
    step("Per saperlo, |torni |alla sala.", async (ui, a, b) => {
      if (!till) await ui.tap(button(ui, "Prenotazioni", { exact: true }).last(), { ...a, spot: false });
      await ui.tap(nav(ui, /^(\d+ ?)?Tavoli/), b);
    }),
    step("|È quello giallo, con il loro nome sopra.", (ui, a) => ui.point(spot(ui, TABLES.booked), a)),
  ),
  paragraph(
    step("E come dico all'app che sono arrivati? |Tocchi il tavolo, e poi |il pulsante nero.", async (ui, a, b) => {
      await ui.tap(spot(ui, TABLES.booked), a);
      await ui.tap(button(ui, "Sono arrivati"), b);
    }),
    step("Da qui in poi è un tavolo come gli altri: li fai accomodare, e prendi l'ordine."),
  ),
];

const piantina = () => [
  paragraph(step("Abbiamo spostato un tavolo, e adesso la sala sullo schermo non è più uguale a quella vera. Come la sistemo?")),
  paragraph(step("Proprio come faresti con le mani: |ci appoggi il dito, lo trascini, e lo lasci dove ti serve.", (ui, a) => dragTable(ui, 1, 120, 40, { ...a, hold: 60, ms: 1900 }))),
  paragraph(
    step("Arriva un gruppo numeroso, e un tavolo solo non basta. Come ne unisco due?"),
    step("Semplice: |ne trascini uno accanto all'altro, finché si toccano. Da adesso sono un tavolo solo, con un conto solo.", (ui, a) => dragTable(ui, 2, 0, -155, { ...a, hold: 60, ms: 1900 })),
  ),
  paragraph(
    step("Il gruppo è andato via. Come li divido?"),
    step("|Tieni il dito fermo sul tavolo. Vedi il cerchio che si riempie? Quando è pieno, si apre un elenco con tutto quello che puoi fare.", (ui, a) => ui.hold(spot(ui, 2), a)),
    step("Lì |tocchi le forbici, e tornano due tavoli separati.", (ui, a) => ui.tap(button(ui, "Separa", { exact: true }), a)),
  ),
  paragraph(
    step("E se qualcuno vuole sedersi a capotavola? |Tieni premuto il tavolo, come prima, e |tocchi il disegno delle persone.", async (ui, a, b) => {
      await ui.hold(spot(ui, TABLES.occupied), a);
      await ui.tap(button(ui, "Persone e sedie"), b);
    }),
    step("Poi |trascini la persona al suo posto, e quando hai finito |tocchi il pulsante nero.", async (ui, a, b) => {
      await ui.drag(await ui.centre(ui.page.getByRole("button", { name: /^Persona/ }).last()), await headOf(ui, TABLES.occupied), { ...a, hold: 60, ms: 1600 });
      await ui.tap(button(ui, "Fine", { exact: true }), b);
    }),
  ),
  paragraph(
    step("I clienti ti chiedono: possiamo cambiare tavolo? Certo. |Appoggi il dito sul loro tavolo, e aspetti che compaia il cerchio.", (ui, a) => ui.point(spot(ui, TABLES.occupied), a)),
    step("|Appena lo vedi, senza alzare il dito, li trascini su un tavolo bianco.", async (ui, a) => ui.drag(await ui.centre(spot(ui, TABLES.occupied)), await ui.centre(spot(ui, 5)), { ...a, hold: 700, ms: 2200 })),
    step("E quello che avevano ordinato? Va con loro, non si perde niente."),
    step("Se però la cucina ha già ricevuto l'ordine, avvisala: i piatti vanno portati al tavolo nuovo."),
  ),
  paragraph(step("Ho sbagliato, posso tornare indietro? Sempre. |Tocchi la freccia che gira all'indietro, e l'ultima cosa che hai fatto si annulla.", (ui, a) => ui.tap(button(ui, "Annulla l'ultima cosa fatta"), a))),
];

const noteSala = (till) => [
  paragraph(step("Sono finite le patate al forno. Come lo dico a tutti, senza andare a cercare i colleghi uno per uno?")),
  paragraph(
    step(till ? "Lasci un messaggio nell'app. Alla cassa, |tocchi le tre righe sopra la sala." : "Lasci un messaggio nell'app. Sul telefono, |tocchi le tre righe in alto.", (ui, a) => ui.tap(button(ui, "Vedi l'elenco dei tavoli"), a)),
    step("Poi |tocchi il foglietto.", (ui, a) => ui.tap(button(ui, "Lascia una nota ai colleghi"), a)),
  ),
  paragraph(step("Che cosa scrivo? Quello che diresti a voce: |le patate al forno sono finite.", (ui, a) => ui.type(ui.page.getByLabel("Testo della nota"), "Le patate al forno sono finite", { ...a, delay: 60 }))),
  paragraph(
    step("E domani il messaggio c'è ancora? No, sparisce da solo."),
    step("Se invece ti serve più a lungo, |tocchi qui, e resta finché non lo togli tu.", (ui, a) => ui.point(button(ui, "Finché non la tolgo"), a)),
  ),
  paragraph(
    step("Per mandarlo, |tocchi il pulsante nero in basso.", (ui, a) => ui.tap(button(ui, "Salva", { exact: true }), a)),
    step("E chi lo vede? |Tutti i colleghi, sul loro telefono e alla cassa.", (ui, a) => ui.point(button(ui, /^Modifica nota/), a)),
  ),
  paragraph(step("E quando le patate sono di nuovo pronte? |Tocchi il messaggio, e poi |il cestino.", async (ui, a, b) => {
    await ui.tap(button(ui, /^Modifica nota/), a);
    await ui.point(button(ui, "Elimina nota"), b);
  })),
];

const menu = (till) => [
  paragraph(step("È finita la tagliata, e non voglio che qualcuno la ordini ancora. Come la tolgo dal menù?")),
  paragraph(
    step(till ? "Allora, apri il menù: alla cassa |è il libro in alto." : "Allora, apri il menù: sul telefono |è il libro in basso.", (ui, a) => ui.tap(nav(ui, "Menù"), a)),
    step("Poi |entri nei secondi, e |trovi il piatto.", async (ui, a, b) => {
      await ui.tap(ui.page.getByRole("tab", { name: /^Secondi/ }), a);
      await ui.point(button(ui, /^Modifica Tagliata/), b);
    }),
  ),
  paragraph(
    step("Adesso |lo tocchi, e cerchi |la levetta verde.", async (ui, a, b) => {
      await ui.tap(button(ui, /^Modifica Tagliata/), a);
      await ui.point(ui.page.getByRole("switch", { name: "Disponibile" }), b);
    }),
    step("|La spegni con un tocco. Da quando salvi, i clienti non vedono più il piatto, e i camerieri non possono ordinarlo.", (ui, a) => ui.tap(ui.page.getByRole("switch", { name: "Disponibile" }), a)),
  ),
  paragraph(step("E quando torna? |La riaccendi, nello stesso modo.", (ui, a) => ui.tap(ui.page.getByRole("switch", { name: "Disponibile" }), a))),
  paragraph(step("Già che siamo qui: come cambio il prezzo? |Lo tocchi, |scrivi quello nuovo con i numeri, |e confermi.", async (ui, a, b, c) => {
    await ui.tap(button(ui, "Cambia prezzo"), a);
    for (const [i, digit] of ["2", "0", "0", "0"].entries()) await ui.tap(button(ui, `Cifra ${digit}`), { at: b.at + ((c.at - b.at) * i) / 4, spot: false });
    await ui.tap(button(ui, /^Usa €/), c);
  })),
  paragraph(
    step("I clienti chiedono sempre le stesse cose, al sangue, ben cotta: devo scriverle ogni volta? No. |Le metti qui, nelle note rapide, e in sala basterà un tocco.", (ui, a) => ui.point(ui.page.getByLabel("Note rapide del piatto"), a)),
    step("Ricorda solo: tra una nota e l'altra metti una virgola."),
  ),
  paragraph(
    step("Ho finito? Manca solo una cosa: |il pulsante nero in basso.", (ui, a) => ui.tap(button(ui, "Salva", { exact: true }), a)),
    step("Perché se esci prima di toccarlo, il menù resta com'era."),
  ),
];

const personale = (till) => [
  paragraph(step("Oggi comincia una collega nuova. Come la faccio entrare nell'app?")),
  paragraph(
    ...(till
      ? [step("Alla cassa, |tocchi il disegno delle persone, in alto,", (ui, a) => ui.tap(nav(ui, "Personale"), a))]
      : [step("Sul telefono, |tocchi il disegno delle persone, in basso a destra,", (ui, a) => ui.tap(nav(ui, "Personale"), a))]),
    step("e poi |Persone. Qui c'è l'elenco di chi può già entrare.", (ui, a) => ui.tap(button(ui, "Persone", { exact: true }), a)),
    step("Per aggiungerne una, |tocchi il pulsante con il più.", (ui, a) => ui.tap(button(ui, "Aggiungi o togli una persona"), a)),
  ),
  paragraph(
    step("E che cosa le serve? Tre cose. |Il suo nome. |Un nome utente, corto e facile da ricordare.", async (ui, a, b) => {
      await ui.type(ui.page.getByLabel("Nome della persona"), "Elena", a);
      await ui.type(ui.page.getByLabel("Nome utente della persona"), "elena", b);
    }),
    step("E |una password.", (ui, a) => ui.type(ui.page.getByLabel("Password della persona"), "Esempio2027", { ...a, delay: 60 })),
    step("Poi |tocchi il pulsante nero in basso, e l'accesso è pronto.", (ui, a) => ui.tap(button(ui, "Crea account"), a)),
  ),
  paragraph(step("E come glielo faccio sapere? Diglielo a voce. Un foglietto con la password, prima o poi, lo trova qualcun altro.")),
  paragraph(
    step("E se un giorno qualcuno non lavora più con noi?"),
    step("In quel caso torni in questa pagina, cerchi il suo nome, e tocchi |il cestino lì accanto. Da quel momento non può più entrare.", (ui, a) => ui.point(button(ui, "Togli accesso a Luca"), a)),
  ),
];

const both = (as, steps) => ({ as, steps: { phone: steps(false).flat(), till: steps(true).flat() } });
export const SCRIPTS = {
  giro: both(WAITER, giro),
  comanda: both(WAITER, comanda),
  modifiche: both(WAITER, modifiche),
  conto: both(WAITER, conto),
  prenotazioni: both(WAITER, prenotazioni),
  piantina: both(WAITER, piantina),
  "note-sala": both(WAITER, noteSala),
  menu: both(ADMIN, menu),
  personale: both(ADMIN, personale),
};
