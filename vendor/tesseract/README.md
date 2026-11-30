# vendor/tesseract

Archivos autoalojados para el OCR de etiquetas (modo "Etiqueta nutrimental"). No van en el precaché inicial: la app los
descarga a la caché `gt-ocr` la primera vez que se usa el modo etiqueta, o desde Cuenta → Uso sin internet.

| Archivo | Origen | Versión | Licencia |
|---|---|---|---|
| `tesseract-core-lstm.js` / `.wasm`, `tesseract-core-simd-lstm.js` / `.wasm` | https://github.com/naptha/tesseract.js-core (paquete npm `tesseract.js-core`) | 7.0.0 | Apache-2.0 (`LICENSE-tesseract.js-core.txt`) |
| `eng.traineddata`, `spa.traineddata` (modelos "fast", LSTM) | https://github.com/tesseract-ocr/tessdata_fast | commit `87416418657359cb625c412a48b6e1d6d41c29bd` | Apache-2.0 (`LICENSE-tessdata_fast.txt`) |

La variante `simd-lstm` se usa cuando el navegador soporta WebAssembly SIMD; si no, `lstm`. El worker propio
(`js/scan/ocr-worker.js`) maneja la API embind del núcleo igual que `tesseract.js` v7 (`src/worker-script/index.js`).
