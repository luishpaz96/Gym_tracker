// Service worker "primero sin conexión": precachea toda la app (HTML, CSS, JS, íconos, data/*.json y las 2 librerías CDN)
// en una caché con versión. Los archivos propios salen siempre de esa caché (la app abre al instante y sin red);
// una versión nueva se instala aparte y solo se activa cuando la persona toca "Recargar" (sin mezclar versiones).
// Nunca intercepta Supabase ni peticiones que no sean GET. La lista y la versión las genera tools/build_sw_manifest.py.
const VERSION = 'gt-8e5e649bca';
/*MANIFEST*/
const PRECACHE = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'js/achievements.js',
  'js/aiquota.js',
  'js/airecipe.js',
  'js/api.js',
  'js/auth.js',
  'js/authlink.js',
  'js/bodymap.js',
  'js/bodyweight.js',
  'js/calc.js',
  'js/charts.js',
  'js/coachdata.js',
  'js/config.js',
  'js/customex.js',
  'js/data.js',
  'js/demo.js',
  'js/grading.js',
  'js/homegym.js',
  'js/idb.js',
  'js/main.js',
  'js/medals.js',
  'js/notify.js',
  'js/notifyui.js',
  'js/nutrition.js',
  'js/offline.js',
  'js/overload.js',
  'js/plan-generator.js',
  'js/planctl.js',
  'js/privacy.js',
  'js/profile.js',
  'js/push.js',
  'js/pushui.js',
  'js/recipe-photos.js',
  'js/recommend.js',
  'js/routines.js',
  'js/scan/barcode.js',
  'js/scan/label-parser.js',
  'js/scan/label-scan.js',
  'js/scan/label-solve.js',
  'js/scan/matcher.js',
  'js/scan/ocr-worker.js',
  'js/scan/ocr.js',
  'js/scan/off.js',
  'js/scan/preprocess.js',
  'js/scan/userfoods.js',
  'js/screens/aireceta.js',
  'js/screens/biblioteca.js',
  'js/screens/bodymap_panel.js',
  'js/screens/charts_panel.js',
  'js/screens/coach.js',
  'js/screens/comida.js',
  'js/screens/complements.js',
  'js/screens/cuenta.js',
  'js/screens/customex_ui.js',
  'js/screens/grade.js',
  'js/screens/homegym_ui.js',
  'js/screens/intro.js',
  'js/screens/logentry.js',
  'js/screens/logros.js',
  'js/screens/onboarding.js',
  'js/screens/picker.js',
  'js/screens/powders.js',
  'js/screens/recetas.js',
  'js/screens/rutinas.js',
  'js/screens/scan.js',
  'js/screens/summary.js',
  'js/screens/tecnica.js',
  'js/screens/track.js',
  'js/search.js',
  'js/session.js',
  'js/stats.js',
  'js/supabase.js',
  'js/sync.js',
  'js/syncmerge.js',
  'js/syncui.js',
  'js/techeval.js',
  'js/technique.js',
  'js/tips.js',
  'js/ui.js',
  'js/unavailable.js',
  'js/units.js',
  'js/videoframes.js',
  'js/viewport.js',
  'js/weight.js',
  'js/where.js',
  'js/workoutadder.js',
  'data/dish_categories.json',
  'data/dishes.json',
  'data/dishes_index.json',
  'data/exercises.json',
  'data/foods.json',
  'data/muscles.json',
  'data/plan.json',
  'data/protein_powders.json',
  'data/recipe_categories.json',
  'data/recipes.json',
];
/*END MANIFEST*/
const CDN = [
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js',
  'https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.js',
];
const FRAMES = 'https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@f00c92c7dcf1216a928a52c3706c7ce8e2f71ed5/exercises/';
const PHOTOS_HOST = 'https://upload.wikimedia.org/';
const MEDIA = 'gt-media';   // animaciones (se conserva entre versiones; la persona puede borrarla)
const PHOTOS = 'gt-photos'; // fotos de recetas vistas, con tope (LRU)
const PHOTO_CAP = 300;
const OCR = 'gt-ocr';       // núcleo y modelos del OCR (se descargan al usar el modo etiqueta; nunca en el precaché)

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    // Archivos propios: obligatorios (si falta uno, la instalación falla y sigue la versión anterior)
    await Promise.all(PRECACHE.map((u) => cache.add(new Request(u, { cache: 'reload' }))));
    // Librerías CDN: se guardan tal cual (mismos bytes que verifica el SRI); si el CDN no responde se reintenta al usarlas
    await Promise.all(CDN.map((u) => cache.add(new Request(u, { mode: 'cors', credentials: 'omit' })).catch(() => null)));
    if (!self.registration.active) self.skipWaiting(); // primera instalación: activar ya; las actualizaciones esperan al botón "Recargar"
  })());
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keep = new Set([VERSION, MEDIA, PHOTOS, OCR]);
    await Promise.all((await caches.keys()).filter((k) => !keep.has(k)).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});
// ---- Notificaciones push (Web Push): el servicio push despierta al SW aunque la app esté cerrada ----
const safeHref = (h) => (typeof h === 'string' && /^#\/[a-z]{1,20}$/.test(h) ? h : '#/');
self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch { d = {}; }
  const title = String(d.title || 'Gym Tracker').slice(0, 120);
  // iOS exige mostrar siempre una notificación por cada push
  e.waitUntil(self.registration.showNotification(title, { body: String(d.body || '').slice(0, 300), tag: String(d.id || 'gt').slice(0, 80), data: { href: safeHref(d.href) }, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png' }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(`./${safeHref(e.notification.data?.href)}`, self.registration.scope).href;
  e.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of list) { if (c.url.startsWith(self.registration.scope)) { await c.focus(); try { await c.navigate(url); } catch { /* sin navigate: se queda donde estaba */ } return; } }
    await self.clients.openWindow(url);
  })());
});
self.addEventListener('message', (e) => { if (e.data === 'SKIP_WAITING') self.skipWaiting(); });

// Imagen de otro origen: se pide con CORS (la respuesta guardada no es "opaca" y ocupa su tamaño real)
async function cachedImage(req, cacheName, cap) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req.url);
  if (hit) { if (cap) { await cache.delete(req.url); await cache.put(req.url, hit.clone()); } return hit; } // LRU: reinserta al final
  let res;
  try { res = await fetch(new Request(req.url, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer' })); } catch { res = null; }
  if (!res || !res.ok) return fetch(req); // sin CORS o sin red: petición normal (no se guarda)
  await cache.put(req.url, res.clone());
  if (cap) { const keys = await cache.keys(); for (const k of keys.slice(0, Math.max(0, keys.length - cap))) await cache.delete(k); }
  return res;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin && url.pathname.includes('/vendor/tesseract/')) { // OCR: caché propia, sin mezclarlo con el precaché
    e.respondWith((async () => { const hit = await (await caches.open(OCR)).match(req.url); return hit || fetch(req); })());
    return;
  }
  if (url.origin === self.location.origin) {
    e.respondWith((async () => {
      const cache = await caches.open(VERSION);
      if (req.mode === 'navigate') { // cualquier URL de la app (?demo=1, ?code=…, #/ruta) abre la misma página guardada
        const page = await cache.match(new URL('index.html', self.registration.scope).href);
        if (page) return page;
      }
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok && !url.search) cache.put(req, res.clone());
      return res;
    })());
    return;
  }
  if (CDN.includes(req.url)) {
    e.respondWith((async () => {
      const cache = await caches.open(VERSION);
      const hit = await cache.match(req.url);
      if (hit) return hit;
      const res = await fetch(req); // el CDN no respondió al instalar: se guarda ahora
      if (res.ok) cache.put(req.url, res.clone());
      return res;
    })());
    return;
  }
  if (req.url.startsWith(FRAMES)) { e.respondWith(cachedImage(req, MEDIA, 0)); return; }
  if (req.url.startsWith(PHOTOS_HOST)) { e.respondWith(cachedImage(req, PHOTOS, PHOTO_CAP)); return; }
  // Supabase, Wikimedia Commons (API) y todo lo demás: directo a la red
});
