# scan-food: IA de la app (platillos, etiquetas, texto, rutina y análisis)

Modos: `dish` (foto del platillo), `label` (etiqueta), `text` (describir comida), `routine` (Rutina con IA en Track), `review` (Análisis con IA en Summary), `recipe` (Crear receta con IA en Recetas; lee `data/foods.json` del sitio) y `quota` (saldo del día para el contador de la app; no gasta consultas).
El día de la cuota es el de la Ciudad de México (`ai_today()` en `schema.sql`). Cada respuesta trae `quota: { limit, used, remaining }`.
Los modos `routine` y `review` reciben un resumen de datos del usuario (sin nombre ni correo, máx. 24 000 caracteres tras limpiarlo) y leen el catálogo de ejercicios de `data/exercises.json` del sitio; todos comparten la cuota diaria.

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
(contador diario por usuario) y las funciones `ai_take_quota` y `ai_refund_quota`. Solo la función puede ejecutarlas (rol `service_role`): ningún usuario puede llamarlas directo.

## 3. Crear la función (sin instalar nada, un solo archivo)
1. Supabase → **Edge Functions** → **Deploy a new function** → **Via Editor**.
2. Nombre: `scan-food` (exacto).
3. Borra el código de ejemplo y pega TODO el contenido de `supabase/functions/scan-food/deploy/index.ts` (es un solo archivo; no hace falta crear `core.ts`).
4. Pulsa **Deploy function**.
5. Abre los detalles de la función y **desactiva** "Verify JWT with legacy secret" / "Enforce JWT verification" (según cómo lo nombre el dashboard). Con las llaves nuevas de Supabase (`sb_publishable_…` / `sb_secret_…`) la verificación del gateway puede rechazar tokens válidos. Sigue siendo seguro: la función exige `Authorization: Bearer <sesión>` y valida la sesión con `auth.getUser(token)` ANTES de hacer cualquier cosa costosa (cuota o llamada al modelo); sin sesión válida responde 401.

`deploy/index.ts` se genera con `python3 tools/build_scan_food.py` a partir de `core.ts` + `index.ts` (una prueba falla si no están al día); si cambias las fuentes, vuelve a generarlo y pega de nuevo.

## 4. Secretos
Supabase → **Edge Functions** → **Secrets** → **Add new secret** (Key / Value) → **Save**. Agrega:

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
No hay que editar nada: la app usa `https://<tu-proyecto>.supabase.co/functions/v1/scan-food` (sale de `SUPABASE_URL`) y la CSP ya permite `*.supabase.co`. Mientras la función no esté desplegada (404) o falte la llave (503), la app muestra "La foto con IA aún no está activada" y ofrece el buscador manual (pestaña **Platillos**).

Las llaves de Supabase (`SUPABASE_PUBLISHABLE_KEYS`, `SUPABASE_SECRET_KEYS`, o las legacy `SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY`) las inyecta Supabase solo; no las pegues. Opcional: secreto `SITE_URL` si el sitio cambia de dirección (por defecto `https://luishpaz96.github.io/Gym_tracker`, de donde se lee `data/dishes_index.json`).

## 6. Probar
1. Abre la app con sesión iniciada → Comida → botón de cámara → **Foto del platillo**.
2. Toma una foto de un taco o un plato. Deben salir elementos con "según nuestra base" o "estimado por IA".
3. Si algo falla: Supabase → Edge Functions → scan-food → **Logs**. Códigos: 401 sin sesión, 429 límite, 503 sin llave o modelo, 502 respuesta inválida del proveedor.

## Cambiar de proveedor
`AI_PROVIDER=anthropic`, `AI_API_KEY=<llave de console.anthropic.com>` y, si quieres, `AI_MODEL=claude-haiku-5-5`
(valor por defecto). El catálogo se manda con caché de prompt para abaratar las llamadas. Cambia también el aviso de
privacidad de la app si dejas de usar Gemini.

## Seguridad
Solo POST; CORS solo para `https://luishpaz96.github.io`; sesión obligatoria (validada con `auth.getUser`); cuerpo ≤ 2.2 MB (413 antes de leerlo) e imagen ≤ 1.5 MB; cuota por usuario y global
(atómica en la base); la respuesta del modelo se valida y sanea (máx. 8 elementos, textos ≤ 80, números acotados,
`catalog_id` debe existir en el catálogo). El texto dentro de la imagen se trata como dato, nunca como instrucción.

## Pruebas
`bun test tests/scanner/scan-food.test.ts` (simula Gemini y Anthropic; no usa red).
