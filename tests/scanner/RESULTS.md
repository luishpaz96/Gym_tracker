# Resultados del escáner (corpus propio; todo simulado: sin iPhone, sin IA real, sin Open Food Facts real)

## Parser de etiquetas (texto)
`node --test tests/scanner/label-parser.test.mjs` → 111/111 fixtures (MX NOM-051 incl. 1/2/3 columnas, párrafo corrido, kJ/kcal con miles, sin encabezado legible; EE. UU. nuevo y viejo con "Calories from Fat"/"Fat Cal" y tabla de pie; dos columnas; UK "Each … contains"; UE; bilingüe; ruido de OCR).

## OCR de punta a punta (tesseract nativo, multipasada + fusión), 52 etiquetas × 11+2 diseños
| Nivel | n | kcal | p | c | f | fiber | sugar | porción | errores silenciosos |
|---|---|---|---|---|---|---|---|---|---|
| clean | 52 | 98.1 % | 96.2 % | 90.4 % | 96.2 % | 80.8 % | 96.2 % | 100 % | 3 |
| light | 52 | 96.2 % | 92.3 % | 90.4 % | 94.2 % | 82.7 % | 96.2 % | 100 % | 0 |
Corpus previo de 44 (moderate): kcal 93, p 71, c 68, f 71 %, 1 silencioso. Moderada queda bajo la meta de 80 %: lo que falla es OCR ilegible y queda marcado como dudoso.
En navegador real (Chromium, worker sobre tesseract-core vendorizado): etiqueta de prueba leída (kcal 371, p 24.3, porción 35 g); los carbohidratos salieron mal y el formulario los marcó (ver tests/e2e/scan.cjs).

## Código de barras (decodificador propio)
| Corpus | n | leídas | equivocadas | ms/img |
|---|---|---|---|---|
| sintético clean/light/moderate/hard/small | 24/24/24/24/12 | 100/100/95.8/95.8/100 % | 0 | 37/35/71/114/11 |
| tipo foto real (72) | 72 | 72.2 % | 0 | 195 |
| sin código | 44 | 0 falsos positivos | | |
UPC-E estricto (silencio ≥7 módulos, ancho 51 módulos, ≥4 votos, sin lecturas EAN/UPC-A en la imagen). Presupuesto: foto 600 ms; cámara en vivo 150 ms por cuadro y pasada extra 1 de cada 6.

## Otras
- Open Food Facts + user_foods: 9/9 (`tests/scanner/off-userfoods.test.mjs`).
- Emparejador: 237/240 = 98.8 % (nombres tomados de alias del catálogo + frases tipo modelo; ver matcher.test.mjs).
- scan-food (bun): 24/24 — CORS, sesión, tamaño, modo, cuota usuario/global, failover de modelo, 429 sin cuota, 5xx, esquema, inyección, llaves nuevas, URL del catálogo.
- E2E Chromium 390×844 (`tests/e2e/scan.cjs`): foto→resultados→confirmar, 429, Platillos, etiqueta con OCR real, barras→OFF, código repetido, no encontrado, permiso denegado, Mis productos, sin red, sincronización de user_foods, sin errores de consola/CSP.
