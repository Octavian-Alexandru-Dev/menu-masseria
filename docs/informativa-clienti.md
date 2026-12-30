# Informativa privacy per i clienti che prenotano — bozza

> **Bozza, non pubblicata e non un parere legale.** Va riletta da un avvocato o
> da un consulente privacy. I punti `[DA DECIDERE]` dipendono dalle decisioni in
> `docs/legale.md` §4. Le parti sull'assistente valgono solo se è acceso
> (`docs/canali-clienti.md`).

## Il testo

**In breve.** Per tenerti un tavolo ci servono un nome, un numero di telefono, il
giorno, l'ora e quante persone siete. Li usiamo solo per la tua prenotazione, non
per farti pubblicità, e non li vendiamo a nessuno.

**Chi decide come si usano i tuoi dati.** Il titolare del trattamento è Cooperativa
Fattoria della Piana Società Agricola, P.IVA 01425780804, con sede in Contrada
Sovereto snc, 89020 Candidoni (RC), PEC fattoriadellapiana@pec.it.

**Quali dati.** Nome, telefono, giorno, ora, numero di adulti e bambini, le note che
ci lasci e il tavolo assegnato. Se scrivi all'assistente, anche il contenuto della
conversazione che serve a raccogliere la richiesta.

**Allergie e intolleranze.** Sono dati sulla salute: dirceli è una tua scelta. Se ce
li comunichi, li usiamo solo per prepararti un pasto sicuro. [DA DECIDERE: base
giuridica e modo di raccogliere il consenso.] Se preferisci, dillo a voce al
personale quando arrivi.

**Perché, e su quale base.** Per gestire la prenotazione che hai chiesto (art. 6.1.b
del GDPR). Senza nome e telefono non possiamo confermarla né avvisarti se cambia
qualcosa.

**Chi li vede.** Il personale del ristorante e i fornitori che fanno funzionare il
servizio per nostro conto: Google (archivio dei dati) e, se usi l'assistente,
Cloudflare e i servizi di intelligenza artificiale che capiscono i messaggi
[DA DECIDERE: elenco definitivo, dopo la scelta del piano di Gemini e la verifica di
Groq]. Alcuni possono trattare dati fuori dall'Unione europea [DA DECIDERE: quali e
con quali garanzie].

**L'assistente non decide.** È un programma, non una persona: raccoglie la richiesta,
e la accetta o la rifiuta sempre qualcuno del personale.

**Per quanto tempo.** Le richieste raccolte dall'assistente si cancellano dopo 30
giorni. 30 giorni dopo la tua visita cancelliamo
nome, telefono, note e ogni segno su allergie o esigenze, dalla prenotazione e dal conto
del tavolo. Restano solo numeri che non ti riguardano più: piatti, prezzi, orari.

**I tuoi diritti.** Puoi chiederci di vedere, correggere o cancellare i tuoi dati, di
limitarne l'uso, di averne una copia o di opporti, scrivendo a
fattoriadellapiana@pec.it.
Se hai dato un consenso, puoi ritirarlo quando vuoi. Puoi anche rivolgerti al Garante
per la protezione dei dati personali (garanteprivacy.it).

**A voce, al telefono:** «Usiamo nome e numero solo per la prenotazione.
L'informativa completa è sul nostro sito.»

## Prima di pubblicarla

1. **La scadenza dev'essere vera.** Lo è: `src/core/retention.js` e
   `REQUEST_RETENTION_DAYS`. La pulizia gira quando il personale apre l'app: se il
   locale resta chiuso, i dati aspettano la riapertura.
2. Sede legale da confermare con una visura: il negozio online della cooperativa, in
   una pagina, indica Via Nazionale 66, Reggio Calabria. Chiedere anche se c'è un DPO.
3. Piano a pagamento per Gemini, verifica di Groq, elenco dei fornitori.
4. Poi: pagina sul sito, collegata dove si prenota e nel primo messaggio
   dell'assistente.
