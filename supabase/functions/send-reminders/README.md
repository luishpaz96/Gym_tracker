# send-reminders: avisos push en tu teléfono

Envía los avisos de la campanita (entrenar, comida, proteína, pesarte...) a tu iPhone aunque la app esté cerrada.
No necesitas crear llaves ni secretos: la función genera sola sus llaves VAPID y las guarda en la tabla `push_config`
(que nadie puede leer desde la app).

## Pasos (una sola vez)

1. **Actualiza la base**: Supabase → SQL Editor → pega todo `supabase/schema.sql` → Run (se puede correr de nuevo sin riesgo).
2. **Programa el reloj**: SQL Editor → pega todo `supabase/push_cron.sql` → Run. Llama a la función cada 10 minutos.
3. **Crea la función**: Edge Functions → Deploy a new function → Via Editor → nombre `send-reminders` →
   borra el ejemplo → pega todo `supabase/functions/send-reminders/deploy/index.ts` → Deploy function.
4. **Desactiva "Verify JWT"** de `send-reminders` (Settings de la función; en algunos paneles se llama
   "Enforce JWT verification" o "Verify JWT with legacy secret"). Es seguro: el reloj no lleva sesión, la función
   solo envía avisos a quien ya se suscribió, tiene un candado (si corre dos veces en menos de 4 min no hace nada),
   y la prueba manual exige tu sesión y se valida dentro de la función.
5. **En el iPhone** (iOS 16.4 o más nuevo): abre la app en Safari → Compartir → Agregar a inicio → ábrela desde el ícono →
   Cuenta → Notificaciones → "Activar notificaciones en este teléfono" → acepta el permiso → "Probar notificación".

## Cómo funciona

- Cada 10 min la función revisa a cada persona suscrita con su hora local y envía solo los avisos de la campanita que
  tocaron en los últimos 20 min y que no se hayan enviado (`push_sent`). Nada antes de las 05:00 ni después de las 22:00.
- Si el servicio push responde 404/410 (desinstalaste la app), la suscripción se borra sola.
- Los avisos usan el mismo código que la campanita (`js/notify.js`); `deploy/index.ts` se genera con
  `python3 tools/build_send_reminders.py` y una prueba avisa si quedó desactualizado.
- El mensaje no lleva tu correo ni datos personales: solo el texto del aviso.

## Si algo falla

- "Los avisos con la app cerrada aún no están activados en el servidor": falta el paso 3 o el 4.
- No llega nada: revisa que el permiso esté en Ajustes → Notificaciones → Gym Tracker y que el paso 2 se haya corrido.
