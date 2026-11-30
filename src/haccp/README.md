# Copie dall'HACCP (HACCP-Control)

Questi file sono **copie** dei moduli puri di `HACCP-Control` (stesso
progetto Firebase, stesso database): la cassa li usa per stampare lo
scontrino "Stato dei registri HACCP" (`src/haccpStatus.js`,
`PrintStation.jsx`) con le stesse regole e la stessa impaginazione
dell'anteprima nell'app HACCP (`?sezione=scontrino`).

| File | Origine |
|---|---|
| `statusReport.js` | `HACCP-Control/src/core/statusReport.js` |
| `schedule.js` | `HACCP-Control/src/core/schedule.js` |
| `temperatureGrid.js` | `HACCP-Control/src/core/temperatureGrid.js` |
| `registers.js` | `HACCP-Control/src/core/registers.js` |
| `checklists.js` | `HACCP-Control/src/core/checklists.js` |
| `receiptCow.js` | `HACCP-Control/src/ui/receiptCow.js` |

Non modificarli qui: si cambiano nell'HACCP e si ricopiano (con la riga
"COPIA da …" in testa). Non importano Firebase né React, tranne
`receiptCow.js` che disegna su canvas (solo browser).
