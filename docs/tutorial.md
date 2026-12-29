# Video della guida

Brevi video (un minuto e mezzo, due) con voce italiana, sottotitoli e i tocchi in
evidenza. Ognuno c'è in due versioni, girate sulla schermata vera: telefono e
cassa. Si aprono da **Guida**, sempre in vista (sul telefono in alto e dentro
ogni tavolo, alla cassa nella barra in alto), e da soli al primo accesso sul
telefono. La guida propone per primo il video della schermata da cui si apre.

**Per chi non legge.** La guida usa numeri e icone, le stesse dei pulsanti. Nei
copioni ogni pulsante ha posto e aspetto («il pulsante nero in basso»), mai
solo come si chiama. Prima di ogni tocco il resto dello schermo si scurisce.

Non sono girati a mano: uno script usa l'app sull'emulatore, con il menù vero
(`menu.json`) e la sala vera (`demo/tutorials/room.json`); persone, prenotazioni
e comande sono inventate, mai prese dal sito. Se cambia l'interfaccia si
rifanno con un comando.

```bash
npm run tutorials -- --rehearse      # prova generale: dice se un copione non torna più
npm run tutorials                    # tutti, per telefono e cassa
npm run tutorials -- comanda --till  # solo questo, solo per la cassa
npm run tutorials -- --app-only      # senza la versione per sito e social
```

| File | Cosa contiene |
|---|---|
| `src/core/tutorials.js` | Elenco, ordine, titoli, icone, chi li vede, di quale schermata parlano |
| `demo/tutorials/scripts.js` | Copioni: frase detta + tocchi |
| `demo/tutorials/director.js` | Registrazione, riflettore, dito |
| `demo/tutorials/stage.js`, `room.json` | La sala, con prenotazioni e persone di esempio |
| `demo/tutorials/compose.js`, `.html` | Apertura, chiusura, cornice, zoom |
| `demo/tutorials/sources.js` | Quale schermata si vede in quale video |
| `scripts/make-tutorials.js` | Voce → registrazione → montaggio |
| `public/tutorial/{phone,till}/` | Risultato per l'app: `.mp4`, `.vtt`, `.jpg`, numerati nell'ordine dell'elenco (`01-giro.mp4`) |
| `demo/social/` | Versione per sito e social, con musica (non va in git) |

La musica è composta da `scripts/tutorial-music.py`: nessuna licenza.

La registrazione usa porte sue (`MDP_EMULATOR_OFFSET`,
`tests/helpers/emulatorPorts.js`), così non disturba un emulatore già acceso.

**Quando rifarli.** `npm run tutorials:stale` elenca i video che mostrano
schermate cambiate dopo la ripresa (da quale file a quali video:
`demo/tutorials/sources.js`); lo ricorda anche `npm run test:e2e:changed`. Cosa
proporre e come: regola "Video guida" in `CLAUDE.md`.

**Aggiungere un video**: una voce in `src/core/tutorials.js`, il copione in
`scripts.js`, poi `npm run tutorials -- <id>`. Se cambia l'ordine dell'elenco,
`npm run tutorials -- --rename` rinumera i file (e `tutorials:stale` da quel
commit li considera appena girati: controllarlo prima). Se un video cambia tanto da
doverlo rivedere, si aumenta la sua `version`.

## Accendere e spegnere

I video sono dietro due interruttori in `site.config.js > features`:
`guidePhone` (acceso) e `guideTill` (spento: i video della cassa sono da rigirare e non stanno in git). Spenti: niente «Guida», niente
benvenuto, niente Formazione, e i file video non finiscono nella versione
pubblicata. Per provarli senza accenderli a tutti: `VITE_FEATURES=guidePhone npm run
dev` (o `all`). Un'altra funzione da accendere più avanti si fa allo stesso modo:
una voce in `features`, letta con `isOn("nome")` (`src/features.js`).

## Stile dei copioni

Chiesto dal proprietario: ogni testo nuovo o corretto si scrive così. Il modello
sono i copioni che ci sono già.

- **Si parte da una domanda vera**, detta ad alta voce come la farebbe chi è in
  sala: il cliente («posso cambiare una cosa?») o chi lavora («come lo faccio
  sapere alla cucina?»). Si capisce subito a quale bisogno si risponde.
- **Poi la risposta, mostrandola**: breve, e intanto si vede il gesto. Una domanda,
  una risposta, un'azione alla volta; la domanda dopo nasce da quella prima («E se
  ne vogliono due?»).
- **Come si parla**: frasi corte, «tu», parole di tutti i giorni. Via le formule da
  manuale: «per prima cosa», «a questo punto», «possiamo procedere», «ecco fatto».
- **Il perché** solo dove serve, e alla fine l'avvertenza che evita l'errore più comune.
- **Ogni pulsante ha posto e aspetto** («il pulsante nero in basso»); numeri in lettere.
- **Telefono e cassa**: il testo è lo stesso; dove il pulsante sta in un altro posto la
  frase cambia («Sul telefono…», «Alla cassa…»), e ogni video usa solo la sua.
- **Lunghezza**: 700–1.300 caratteri. In `scripts.js` un `paragraph` è una domanda con la
  sua risposta, con il respiro lungo alla fine; ogni `step` è una battuta.

## Preparare la voce (una volta)

Voce [Kokoro](https://github.com/thewh1teagle/kokoro-onnx), licenza Apache
2.0, che gira sul computer. Le voci di macOS (`say`) non si usano: la licenza
di macOS le limita all'uso personale.

```bash
mkdir -p demo/.voice && cd demo/.voice
python3.12 -m venv venv && ./venv/bin/pip install kokoro-onnx soundfile
curl -LO https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.onnx
curl -LO https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin
```

`MDP_VOICE_DIR` indica un'altra cartella, `MDP_VOICE` un'altra voce
(`if_sara`, predefinita, o `im_nicola`).

Questa è la voce **di prova**: gratuita, per provare copioni e riprese.

## La voce definitiva

Voce **Giusy** di ElevenLabs (`voice_id` `8KInRSd4DtD5L5gK7itu`, modello
`eleven_v4`). Consuma i crediti dell'abbonamento (circa 500 a video): si usa solo
quando il testo è definitivo, una lettura per video, e si rifà solo il video in
cui è cambiata una frase.

1. `node demo/voice/prompts.js <id>`: il testo da far leggere, con le pause.
2. Generata la lettura e scaricato il file: `python demo/voice/split.py <id> <file.mp3>`
   la rallenta appena (0,94), controlla che le parole siano quelle del copione
   (somiglianza 1.000) e la divide nelle battute.
3. Riprese con quelle battute (la durata delle scene segue la voce):

```bash
MDP_VOICE=giusy MDP_VOICE_SPEED=1 npm run tutorials -- --app-only --phone <id>
```

Le battute stanno in `demo/.recordings/voice/`, fuori da git: si conservano, perché
rifarle costa crediti.
