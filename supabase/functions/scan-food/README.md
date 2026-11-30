# scan-food: foto del platillo con IA

Función de Supabase (Edge Function) que recibe una foto desde la app, la manda al modelo de visión y devuelve alimentos
con macros. La llave del proveedor vive **solo** como secreto de Supabase; nunca en la app ni en el repo. La foto no se guarda.

Por defecto usa **Google Gemini (plan gratuito)**. En el plan gratuito Google puede usar lo que envías para mejorar sus
productos (la app lo avisa en pantalla). Si prefieres Claude, ver "Cambiar de proveedor".

## 1. Obtener la llave gratuita de Gemini
1. Entra a https://aistudio.google.com e inicia sesión con tu cuenta de Google.
2. Pulsa **Get API key** (barra lateral) → **Create API key** → elige o crea un proyecto → copia la llave.
3. No necesitas tarjeta. No la pegues en el chat, en GitHub ni en la app.

## 2. Preparar la base de datos
En Supabase → **SQL Editor**, pega y ejecuta de nuevo todo `supabase/schema.sql` (es re-ejecutable). Crea `ai_usage`
(contador diario por usuario) y las funciones `ai_take_quota` y `ai_refund_quota`.

## 3. Crear la función (sin instalar nada)
1. Supabase → **Edge Functions** → **Deploy a new function** → **Via Editor**.
2. Nombre: `scan-food` (exacto).
3. Borra el código de ejemplo y pega el contenido de `index.ts`. Usa **Add file** para crear `core.ts` y pega su contenido.
4. Deja activada la opción **Verify JWT** (en Function settings): solo usuarios con sesión pueden llamarla.
5. **Deploy**.

## 4. Secretos
Supabase → **Edge Functions** → **Secrets** (o Project Settings → Edge Functions → Secrets). Agrega:

| Secreto | Valor | Obligatorio |
|---|---|---|
| `AI_PROVIDER` | `gemini` (o `anthropic`) | No (por defecto `gemini`) |
| `AI_API_KEY` | la llave del paso 1 | **Sí** |
| `AI_MODEL` | lista separada por comas; por defecto `gemini-3.5-flash-lite,gemini-3.1-flash-lite` | No |
| `AI_THINKING` | `low` (nivel de razonamiento de Gemini 3.x) | No |
| `AI_DAILY_LIMIT` | análisis por usuario al día (25) | No |
| `AI_GLOBAL_DAILY_CAP` | tope diario total de todos los usuarios (300) | No |

Con Gemini, si el primer modelo responde 404 (no disponible para tu proyecto) la función prueba el siguiente de la lista y
recuerda el que funciona. Con límite gratuito excedido (429) la app muestra "El servicio gratuito llegó a su límite,
intenta en un minuto" y no cuenta ese intento en tu cuota diaria.

## 5. Conectar la app
En `js/config.js` pon la URL de la función: `https://<tu-proyecto>.supabase.co/functions/v1/scan-food` (campo
`SCAN_FUNCTION_URL`) y publica el sitio. Con el campo vacío la app muestra "no configurado" y ofrece el buscador manual de
platillos (pestaña **Platillos**). La URL se añade a `connect-src` en `index.html`.

## 6. Probar
1. Abre la app con sesión iniciada → Comida → botón de cámara → **Foto del platillo**.
2. Toma una foto de un taco o un plato. Deben salir elementos con "según nuestra base" o "estimado por IA".
3. Si algo falla: Supabase → Edge Functions → scan-food → **Logs**. Códigos: 401 sin sesión, 429 límite, 503 sin llave o modelo, 502 respuesta inválida del proveedor.

## Cambiar de proveedor
`AI_PROVIDER=anthropic`, `AI_API_KEY=<llave de console.anthropic.com>` y, si quieres, `AI_MODEL=claude-haiku-5-5`
(valor por defecto). El catálogo se manda con caché de prompt para abaratar las llamadas. Cambia también el aviso de
privacidad de la app si dejas de usar Gemini.

## Seguridad
Solo POST; CORS solo para `https://luishpaz96.github.io`; JWT obligatorio; imagen ≤ 1.5 MB; cuota por usuario y global
(atómica en la base); la respuesta del modelo se valida y sanea (máx. 8 elementos, textos ≤ 80, números acotados,
`catalog_id` debe existir en el catálogo). El texto dentro de la imagen se trata como dato, nunca como instrucción.

## Pruebas
`bun test tests/scanner/scan-food.test.ts` (simula Gemini y Anthropic; no usa red).
