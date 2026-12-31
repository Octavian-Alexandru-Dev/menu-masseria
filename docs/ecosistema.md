# Un'app sola: Sala, HACCP e assistente

Per chi lavora è **una sola app**, «Masseria», con tre aree in alto: **Sala**,
**HACCP**, **Assistente**. Per chi la sviluppa restano tre progetti, che si
pubblicano da soli e non si rompono a vicenda.

## Come sta insieme

| Pezzo | Dove sta | Chi lo usa |
|---|---|---|
| Aree, barre, colori, misure, zoom, tasto indietro, ponte con il telefono | `src/common/` (qui) | HACCP (copia in `src/common/`), assistente (copia in `public/common/`) |
| Regole per passare da un'app all'altra | `src/core/appAccess.js` (qui) | HACCP |
| Regole dei registri, scontrino HACCP | `src/core/` dell'HACCP | cassa (copia in `src/haccp/`) |
| Contratto degli strumenti dell'assistente | `contract/` dell'assistente | menù e HACCP |
| Guscio Android | `android/` (qui) | tutte |

**Le copie** le fa `masseria/coordinamento/copie.mjs` (elenco in `copie.json`):
si cambia l'originale, poi `node copie.mjs aggiorna`. In ogni progetto una prova
(`copie`) diventa rossa se una copia è stata toccata a mano.

**Stesso indirizzo.** L'HACCP si pubblica sul suo sito e anche dentro quello del
menù, a `/haccp/` (`scripts/build-site.js`, usato dai workflow dei due repo).
Stesso indirizzo vuol dire un accesso solo e gli stessi dati salvati sul
telefono: da Sala ad HACCP si passa con un tocco. Le sue intestazioni di
sicurezza lo seguono. Senza rete l'HACCP si apre lo stesso; Sala no, e chi la
tocca legge perché e resta dov'è.

**Si vede che è un'app sola.** La barra delle aree sta nello stesso punto,
al pixel, su telefono e computer; al tocco accende subito l'area nuova, e il
contenuto scorre nel suo verso (`src/common/areaMotion.js`): verso HACCP avanti,
verso Sala indietro. Chi ha chiesto meno movimento passa senza scorrimento.
 L'assistente sta su Cloudflare: si apre
sopra la schermata, con l'accesso dell'app.

**Ordine di pubblicazione:** HACCP, poi menù, poi assistente.

**In locale:** `npm run dev`, e l'HACCP con `npm run dev -- --port 5273 --base
/haccp/` nella sua cartella: il menù lo mostra a `/haccp/`.

## I moduli

1. **Dati** — `*Data.js`: gli unici che parlano con Firestore.
2. **Regole** — `src/core/`: funzioni pure, senza Firebase né schermate. Le usano
   allo stesso modo telefono, cassa e assistente.
3. **Schermate** — `*.jsx`: solo ciò che si vede.
4. **Base comune** — `src/common/`: sta in piedi da sola, si copia nelle altre app.
5. **Telefono** — `android/`: sa fare poche cose (foto, voce, etichette, file) e
   lo dice alla pagina (`can`). Cosa farne lo decide la pagina.

`tests/architecture.spec.js` controlla questi confini e non lascia crescere i
file oltre 450 righe; quelli già oltre possono solo dimagrire.

**Cosa cambia senza reinstallare niente.** Schermate e regole arrivano dal sito:
si pubblica e ogni telefono ha la versione nuova alla prossima apertura. Menù,
sconti, orari, tipi di ospite e fogli da stampare sono dati, si cambiano dalle
impostazioni. L'app Android si aggiorna solo quando il telefono deve imparare a
fare una cosa nuova.

**Un'area nuova** è una voce in `src/common/areas.js` più il suo indirizzo in
ogni app.

## Il piano

| Fase | Cosa | Stato |
|---|---|---|
| 1 | Stesse barre e stesso aspetto nelle tre app, un accesso solo, app Android unica, copie controllate, confini controllati | fatta |
| 2 | Funzioni sul telefono: etichette lette senza rete, voce senza rete | fatta |
| 3 | Sala e HACCP tenute aperte insieme nell'app, per passare dall'una all'altra all'istante; avvisi HACCP come notifiche del telefono; tema scuro anche in Sala | da fare |
| 4 | Dividere i file ancora lunghi (`TillSala`, `TillMenu`, `core/floorPlan`, `app.js` dell'assistente), uno alla volta quando si tocca quella parte | da fare |
| 5 | Piccoli modelli sul telefono | da decidere, vedi sotto |

## Modelli sul telefono: stima

Cosa gira già sul telefono: la lettura delle etichette (modello di Google dentro
l'app, circa 4 MB per tipo di processore, [ML Kit][ocr]) e la voce senza rete dove
il telefono ha l'italiano.

I numeri vengono da chi fa i modelli, misurati su telefoni **di fascia alta**:
su quelli del personale vanno rimisurati.

| Modello | Peso | Velocità dichiarata | A cosa servirebbe | Giudizio |
|---|---|---|---|---|
| [FunctionGemma 270M][fg] | 288 MB | 154 parole-token al secondo, risponde dopo 0,3 s | Capire «due tagliatelle al sette» e trasformarlo in comanda, senza rete | **Il primo da provare.** Dal 58% all'85% di risposte giuste dopo l'addestramento sul compito (prova di Google); l'italiano non è dichiarato |
| [Gemma 3 1B][lm] | 1 GB | 33 al secondo | Riassunti brevi | Pesante per ciò che dà |
| [Gemma 4 E2B][lm] | 2,6 GB | 47–52 al secondo | Un piccolo assistente senza rete | Solo telefoni recenti; usa fino a 1,7 GB di memoria |
| [Gemini Nano][nano] | già nel telefono | — | Riassunti e riscritture | Solo su alcuni modelli costosi; italiano non confermato |

**Come si farebbe.** Il guscio Android impara un messaggio in più («capisci
questa frase») e lo dice in `can`; il modello si scarica con il Wi-Fi, una volta;
la pagina lo usa solo se c'è, altrimenti l'assistente di oggi. La risposta passa
dalle stesse regole (`src/core/`) e una persona conferma sempre.

**Prima di cominciare serve sapere** quali telefoni ha il personale (memoria e
versione di Android). Il passo successivo è una prova con 200 frasi vere di sala:
si va avanti solo se ne capisce almeno 95 su 100, perché una comanda sbagliata
costa più di una scritta a mano.

**Dove conviene restare in rete:** domande sugli incassi, testi lunghi, foto di
bolle intere. Lì un modello grande sbaglia meno e il telefono non si scalda.

[ocr]: https://developers.google.com/ml-kit/vision/text-recognition/v2/android
[fg]: https://ai.google.dev/gemma/docs/functiongemma/model_card
[lm]: https://developers.google.com/edge/litert-lm/overview
[nano]: https://developers.google.com/ml-kit/genai/prompt/android/get-started
