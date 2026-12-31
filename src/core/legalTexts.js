// I testi che il personale legge al primo accesso: condizioni d'uso dell'app e
// informativa privacy (art. 13 GDPR). BOZZA da approvare: le decisioni aperte
// sono in docs/legale.md.
//
// `version`: si cambia a ogni modifica di sostanza del testo, e l'app lo
// ripropone a tutti. Una correzione di forma non la cambia. Ogni accettazione
// conserva versione e impronta del testo letto (legal.js), e il testo di
// allora si ritrova nella storia di questo file.
//
// Un documento nuovo è una voce in LEGAL_DOCUMENTS. `confirm`: la frase
// accanto alla casella. L'informativa si dichiara letta, NON si accetta: non è
// un consenso (tra datore di lavoro e lavoratore non sarebbe libero).

const contact = (l) => `${l.controller.name}, ${l.controller.address}, email ${l.controller.email}`;

export const LEGAL_DOCUMENTS = [
  {
    key: "terms",
    version: "1",
    title: "Condizioni d'uso dell'app",
    summary: "Come si usa l'app e come si protegge il proprio account.",
    confirm: "Ho letto e accetto le condizioni d'uso dell'app",
    sections: (l) => [
      { title: "Cos'è questa app", text: [
        `È lo strumento di lavoro con cui il personale di ${l.controller.name} gestisce tavoli, comande, prenotazioni e menù. L'app è fornita da ${l.provider.name}.`,
      ] },
      { title: "Il tuo account", text: [
        "L'account è personale: quello che fai nell'app viene registrato con il tuo nome. Non dare la password a nessuno, nemmeno a un collega.",
        "Tieni il blocco schermo sul telefono da cui usi l'app. Se lo perdi, o pensi che qualcuno conosca la tua password, avvisa subito un amministratore.",
        "Quando smetti di lavorare qui, l'accesso viene tolto.",
      ] },
      { title: "I dati dei clienti", text: [
        "Nomi, telefoni e note delle prenotazioni servono solo al servizio. Non copiarli, non fotografarli e non usarli per contattare i clienti per altri motivi.",
        "Nelle note scrivi solo quello che serve. Per un'allergia basta l'indicazione per la cucina, per esempio «senza glutine»: niente diagnosi né altri dettagli sulla salute.",
        "Nelle note per la sala non scrivere informazioni personali su clienti o colleghi.",
      ] },
      { title: "Il preconto non è uno scontrino", text: [
        "Il preconto stampato dall'app è un documento non fiscale. Lo scontrino o la fattura si fanno con gli strumenti previsti dalla legge.",
      ] },
      { title: "L'assistente", text: [
        "L'assistente usa l'intelligenza artificiale e può sbagliare: controlla sempre la bozza prima di confermarla.",
        "Non scrivergli telefoni o informazioni sulla salute dei clienti: inseriscili tu nella prenotazione.",
      ] },
      { title: "I video della guida", text: [
        "I brevi video della sezione «Guida» spiegano come si usa l'app: guardali quando inizi a lavorare qui e quando ne esce uno nuovo.",
        "Gli amministratori vedono quali video hai completato dal tuo account, per organizzare la formazione e capire chi ha bisogno di una mano. L'informativa privacy spiega i dettagli.",
      ] },
      { title: "L'entrata automatica", text: [
        "Se il locale la usa e tu la accendi, aprendo l'app con il Wi-Fi del locale la tua entrata si segna da sola. È una comodità: puoi rifiutarla o spegnerla quando vuoi, e segnare entrata e uscita con un tocco dal telefono o dalla cassa. Non cambia niente per te.",
        "Controlla che gli orari siano giusti. Un'entrata sbagliata si toglie subito dall'app; dopo, chiedi a un amministratore di correggerla.",
      ] },
      { title: "Se l'app non funziona", text: [
        "L'app dipende dalla connessione e da servizi esterni, quindi può non essere disponibile. In quel caso si prendono le comande su carta e si avvisa un amministratore.",
      ] },
      { title: "Il tuo rapporto di lavoro", text: [
        "Queste condizioni riguardano solo l'uso dell'app: non cambiano il tuo contratto di lavoro e non aggiungono sanzioni. Se l'account viene usato in modo improprio, un amministratore può sospendere l'accesso.",
      ] },
      { title: "Se le condizioni cambiano", text: [
        "Se cambiano in modo importante, l'app ti mostra il nuovo testo e ti chiede di nuovo di accettarlo. Puoi rileggerle quando vuoi.",
      ] },
    ],
  },
  {
    key: "privacy",
    version: "1",
    title: "Informativa privacy per il personale",
    summary: "Quali dati su di te usa l'app, perché, e i tuoi diritti.",
    confirm: "Ho letto l'informativa privacy",
    note: "Non è un consenso: conferma solo che l'hai ricevuta.",
    sections: (l) => [
      { title: "Chi decide come si usano i tuoi dati", text: [
        `Il titolare del trattamento è ${contact(l)}.`,
        `${l.provider.name} (${l.provider.email}) fornisce l'app e tratta i dati per conto del titolare.`,
      ] },
      { title: "Quali dati", text: [
        "Account: nome, nome utente, ruolo e password (la password è conservata cifrata da Google, nessuno può leggerla).",
        "Attività: i tavoli che apri, le prenotazioni e le note che scrivi vengono salvati con il tuo nome, la data e l'ora.",
        "Orari: i turni previsti, le entrate e le uscite che segni e le ore che ne risultano, con chi le ha corrette e se l'entrata si è segnata da sola. La paga oraria, se viene inserita, la vede solo chi ha il permesso.",
        "Email personale, solo se la aggiungi: serve a rimettere la password e a mandarti i riassunti che scegli. I colleghi non la vedono e la togli quando vuoi dal tuo profilo.",
        "Account Google, solo se lo colleghi: Google ci comunica il tuo indirizzo Gmail, il nome e la foto del profilo. Servono solo a riconoscerti quando entri: l'app non legge la tua posta, i contatti o i file, e non riceve la password di Google. I colleghi non li vedono e lo scolleghi quando vuoi dal tuo profilo.",
        "Passaggio tra le app: per non farti riscrivere la password, quando passi da un'app all'altra si crea un codice che dura un minuto.",
        "Entrata automatica, solo se la accendi: quando l'app è aperta, controlla se il telefono è sulla stessa rete del locale. Nel database resta soltanto l'orario di entrata e di uscita. L'ultima volta che eri al locale resta sul tuo telefono, e serve a chiederti a che ora sei uscito. Se non usi il Wi-Fi del locale, sul tuo telefono resta da quando a quando hai usato l'app in giornata: serve a proporti l'ora di entrata o di uscita, che vale solo se la confermi tu. Nessun altro la vede.",
        "Segnalazioni: quello che scrivi o registri a voce in «Segnala», con il tuo nome, la data e il tipo di dispositivo. Il microfono si accende solo quando lo tocchi.",
        "Comandi a voce, solo mentre tieni premuto il pulsante: a trasformare la voce in testo è il servizio del tuo telefono o del browser, di solito di Google o Apple. L'app non conserva la registrazione.",
        "Microfono e foto: il microfono si usa solo dopo il tuo permesso, che puoi togliere dalle impostazioni del telefono. Delle foto l'app riceve solo quella che scegli o scatti.",
        "App Android, se la installi: per sapere se c'è una versione nuova il telefono contatta GitHub, che ospita il file e vede l'indirizzo di rete.",
        "Uso dell'app, solo se il locale lo accende: quante volte in tutto viene toccato ogni pulsante e in che punto dello schermo, sommati per settimana e per tipo di dispositivo. Non c'è chi ha toccato, né l'ora: serve a capire quali pulsanti sono scomodi o inutili, non quanto lavora una persona. Si cancella dopo sei mesi.",
        "Errori dell'app: quando qualcosa si rompe l'app salva da sola il messaggio tecnico, la schermata, il tipo di dispositivo e il ruolo. Non il tuo nome.",
        "Accesso: Google registra l'indirizzo IP e il tipo di dispositivo per proteggere gli account.",
        "Guida: quali video hai completato con il tuo account. Non registriamo quando li guardi, per quanto tempo o quante volte. Se li guardi alla cassa, che ha un account condiviso, non risulta chi li ha visti.",
        "Documenti: quando hai letto questi testi e in quale versione.",
        "Sul tuo dispositivo: l'ultimo account usato, la password cifrata per rientrare con un tocco, le comande non ancora inviate e le preferenze di visualizzazione. L'app non usa cookie pubblicitari o di profilazione.",
      ] },
      { title: "Perché, e su quale base", text: [
        "Per farti lavorare con l'app e organizzare il servizio: esecuzione del contratto di lavoro (art. 6.1.b del GDPR).",
        "Per organizzare i turni, contare le ore e calcolare il costo del lavoro: esecuzione del contratto e obblighi di legge del datore di lavoro (art. 6.1.b e 6.1.c).",
        "Per proteggere gli account e i dati, e per risolvere errori su comande e conti: legittimo interesse del titolare (art. 6.1.f).",
        "Per correggere gli errori dell'app e rispondere a quello che segnali: legittimo interesse del titolare ad avere uno strumento che funziona (art. 6.1.f).",
        "Per organizzare la formazione sull'app e sapere chi ha ancora bisogno di aiuto: legittimo interesse del titolare a far lavorare tutti con strumenti che conoscono (art. 6.1.f).",
        "Per dimostrare di averti informato: legittimo interesse del titolare a documentare il rispetto delle regole (art. 6.1.f).",
        "Questi dati servono per usare l'app: senza, l'account non può funzionare.",
      ] },
      { title: "Statistiche e controllo del lavoro", text: [
        "Le vendite si possono raggruppare anche per la persona che ha aperto il tavolo. Servono a organizzare il servizio, non a controllare a distanza il lavoro o a valutare le singole persone.",
        "Anche l'elenco dei video completati serve solo alla formazione: non a valutare il tuo lavoro né a prendere provvedimenti.",
        "L'app non rileva la tua posizione, non cerca i dispositivi collegati alla rete e non ti segue durante il lavoro. L'entrata automatica dice solo se il telefono è sulla rete del locale, e solo mentre l'app è aperta.",
        "L'app non prende decisioni automatiche su di te: un'entrata segnata da sola si può sempre correggere.",
      ] },
      { title: "Chi può vederli", text: [
        "I colleghi con accesso all'app vedono il nome di chi ha aperto un tavolo o scritto una prenotazione o una nota. Gli amministratori vedono anche l'elenco degli account, chi ha confermato questi documenti e quali video della guida ha completato ognuno.",
        "Le segnalazioni le leggono gli amministratori e chi sviluppa l'app. Le registrazioni a voce le sente solo chi sviluppa.",
        "Fornitori che trattano i dati per far funzionare l'app: Google (accesso, database e sito), Cloudflare (riconosce la rete del locale senza conservare l'indirizzo, conserva la tua email personale e le scelte sui riassunti, manda i video della guida), Resend (spedisce le email), GitHub (il file dell'app Android) e, se usi l'assistente, anche il fornitore del modello di intelligenza artificiale (Google o Groq). I dati non vengono venduti.",
      ] },
      { title: "Dove si trovano", text: [
        `Il database si trova in centri dati di Google: ${l.dataRegion}. Il servizio di accesso di Google (Firebase Authentication) lavora da centri dati negli Stati Uniti. Il trasferimento fuori dall'Unione europea si basa sulla decisione di adeguatezza UE-USA (Data Privacy Framework), a cui Google aderisce.`,
      ] },
      { title: "Per quanto tempo", text: [
        "L'account resta finché lavori qui. Google conserva gli indirizzi IP degli accessi per alcune settimane.",
        "Turni e ore, con la paga oraria se inserita: fino a 5 anni, come i documenti del rapporto di lavoro.",
        "La registrazione a voce di una segnalazione si cancella dopo 60 giorni da quando è chiusa. Gli errori dell'app che non si ripetono si cancellano dopo 180 giorni.",
        "Indirizzo Gmail, nome e foto dell'account Google restano finché non lo scolleghi.",
        "L'email personale e le scelte sui riassunti restano finché non le togli. I passaggi da un'app all'altra si cancellano dopo 90 giorni.",
        "L'elenco dei video completati si cancella quando ti viene tolto l'accesso.",
        "Il tuo nome sulle comande chiuse e sulle prenotazioni si cancella dopo 12 mesi. Restano solo i numeri del servizio.",
        "La prova che hai letto questi testi: fino a 5 anni dopo la fine del rapporto di lavoro.",
      ] },
      { title: "I tuoi diritti", text: [
        `Puoi chiedere di vedere i tuoi dati, correggerli, cancellarli, limitarne l'uso, riceverne una copia o opporti a un trattamento, scrivendo a ${l.controller.email}. La risposta arriva entro un mese.`,
        "Se ritieni che i tuoi dati siano usati in modo scorretto, puoi rivolgerti al Garante per la protezione dei dati personali (www.garanteprivacy.it).",
      ] },
    ],
  },
];
