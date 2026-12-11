# Cantiere 26_071 Gardesana – gestione operativa (versione DEMO)

Webapp per telefono e computer, indipendente dalla webapp del sopralluogo: tutti i file stanno in questa cartella
e la cartella si pubblica da sola su GitHub Pages. Non usa servizi esterni: le registrazioni restano nel telefono.

## Prima di pubblicare: una volta sola
Fai doppio clic su **`PREPARA_CARTELLA.bat`**. Copia qui la cartella `tiles` (planimetrie raster, migliaia di file)
dalla webapp del sopralluogo e toglie la cartella `apps-script` della versione precedente.
Se preferisci farlo a mano: copia `webapp_sopralluogo_26071_gardesana\Gardesana\tiles` dentro questa cartella.

## Pubblicazione su GitHub Pages (serve https per il GPS)
Nuovo repository, per esempio `piemontecnica/Cantiere-Gardesana`, con dentro il contenuto di questa cartella:
```bash
cd webapp_cantiere_26071_gardesana
git init -b main
git add .
git commit -m "Webapp gestione cantiere 26_071 Gardesana - demo"
git remote add origin https://github.com/piemontecnica/Cantiere-Gardesana.git
git push -u origin main
```
Poi su GitHub: **Settings → Pages → Branch: main / (root) → Save**. L'app sarà su `https://piemontecnica.github.io/Cantiere-Gardesana/`.
Sul telefono: menu del browser → "Aggiungi a schermata Home".

## Cosa fa
- **Cantieri fissi** (campo base, aree di supporto, impianti, pozzi del microtunnel, spingitubo, vasca rompitratta, IS Cisano):
  tocca l'area, **Registra le presenze**, spunta personale e mezzi, lavorazioni, meteo, note. Il pulsante **Copia** riprende la squadra del giorno prima.
- **Cantiere mobile**: il preposto, sul posto, preme il pulsante; il GPS fissa il punto, l'app riconosce la macro-tratta e calcola la progressiva.
  "Fine cantiere" con il GPS dà la seconda progressiva e la lunghezza.
- **Livelli e legenda** (primo pulsante a destra; il secondo porta direttamente alla sezione **Progetto definitivo**): come nella webapp del sopralluogo – tavole B-14 ÷ B-46 e planimetria generale nord (raster),
  quadro d'unione con "Vai al foglio", condotte in ghisa, PRFV e PEAD, tubazioni esistenti, chiusure e viabilità alternativa, camere e pozzetti
  e impianti con i simboli delle tavole. Toccando un impianto, una vasca o un pozzetto si aprono le **tavole PDF** collegate (26 tavole in `docs/`),
  anche dalla scheda del cantiere fisso. Planimetrie e PDF si possono scaricare per l'uso senza rete.
- **Giornale**: totali del giorno e esportazione CSV per Excel (registrazioni e presenze nominative).
- **Preposto, dati e anagrafica** (omino): nome del preposto, invio delle registrazioni, importazione, anagrafica.

## Aprirla dal computer senza pubblicarla
Doppio clic su `index.html`: mappa, cantieri, legenda e dati del progetto funzionano; le tavole PDF si aprono nel visualizzatore del browser
invece che in quello interno, e lo scarico per l'uso offline è disponibile solo dal sito pubblicato.

## Dove stanno i dati
Nel telefono (memoria del browser), anche senza rete. Per riunirli:
1. ogni preposto preme **Invia le registrazioni all'ufficio**: parte un file `.json` (WhatsApp, mail…);
2. in ufficio, nella stessa app, **Importa registrazioni da altri telefoni** e scegli i file ricevuti;
3. dal **Giornale** si esporta in CSV per Excel. Reimportare lo stesso file non crea doppioni; vale l'ultima modifica.

GitHub Pages pubblica solo file: non può ricevere dati dai telefoni. Un archivio condiviso su GitHub richiederebbe un token GitHub su ogni telefono.

## Versione demo
In `config.js` c'è `demo: true`: in alto compare **DEMO**, il preposto proposto è "Andrea Rinaldi" e al primo avvio
vengono caricate registrazioni di esempio negli **ultimi tre giorni lavorativi** (oggi resta libero per la prova dal vivo).
**Personale, imprese (Impresa Alfa S.p.A., Beta Costruzioni S.r.l., Gamma Scavi S.r.l., Delta Asfalti S.r.l.) e targhe sono inventati.**
Dal pannello dei dati si possono togliere o ricaricare le giornate di esempio; non vengono mai inviate con i file.

Per la versione di lavoro: `demo: false` in `config.js` e anagrafica vera in `data/anagrafica.js`.

## Progressive e cantieri fissi
- Progressive **GIS per macro-tratta**, dall'inizio di ogni macro-tratta del cronoprogramma proposto (`Qgis/Cronoprogramma_proposta.gpkg`, rev. 10/12/2026),
  nel verso della sua descrizione (es. GH-A dal confine con Lazise). Non coincidono con le progressive dei profili: si correggono a mano.
- Perimetri dei cantieri fissi dalle tavole PSC E-9 ed E-10, georeferenziate su edifici, strade e opere della cartella `Qgis` (scarto 5–10 m).
  IS Cisano è un'area indicativa. Si modificano in `data/cantiere.js`.

## Contenuto
- `index.html`, `style.css`, `app.js`, `sw.js`, `manifest.webmanifest`, `config.js`
- `data/cantiere.js` (cantieri fissi, macro-tratte, lavorazioni), `data/anagrafica.js` (personale e mezzi di esempio),
  `data/progetto.js` (dati del progetto definitivo letti dall'app: condotte, pozzetti, impianti, fogli, tavole PDF collegate),
  `data/*.geojson`, `data/documenti.json`, `data/tiles_offline.json` (gli stessi dati in formato originale, da cui si rigenera `progetto.js`)
- `docs/` tavole PDF, `tiles/` planimetrie raster (dopo `PREPARA_CARTELLA.bat`), `lib/` Leaflet, leaflet-rotate, pdf.js
