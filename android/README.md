# Gym Tracker para Android

App nativa mínima que abre https://luishpaz96.github.io/Gym_tracker/ a pantalla completa (WebView). Las
actualizaciones de la app web llegan solas; el APK solo cambia si cambia este proyecto.

**Descargar:** `apk/GymTracker.apk` (también en https://luishpaz96.github.io/Gym_tracker/apk/GymTracker.apk).
Al instalar, Android pide permitir "instalar apps desconocidas" para el navegador o el administrador de archivos.

**Cómo se compila:** `.github/workflows/android.yml` en cada cambio de `android/`. Verifica la firma y sube el APK
con su huella SHA-256 (`apk/GymTracker.apk.sha256`).

**Firma:** sin secretos, cada compilación usa una llave temporal (nunca sale del servidor de compilación), así que
para instalar una versión nueva hay que desinstalar la anterior (tus datos están en la nube). Para actualizar sin
desinstalar, guarda tu propia llave en GitHub → Settings → Secrets and variables → Actions:
`ANDROID_KEYSTORE_B64` (el .jks en base64) y `ANDROID_KEYSTORE_PASS`. Nunca subas la llave al repo.

**Seguridad:** solo navega dentro de la app y de Supabase por HTTPS (otros enlaces se abren en el navegador), sin
tráfico en texto plano, sin acceso a archivos del teléfono, sin copias de seguridad de la app, y la cámara se
pide solo cuando el escáner la usa.

**Límite:** las notificaciones push del sistema no funcionan dentro de un WebView de Android; para recibirlas usa la
app instalada desde Chrome ("Agregar a pantalla de inicio").
