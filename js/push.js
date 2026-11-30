// Notificaciones push en el teléfono (Web Push). Lógica del cliente sin DOM, con el entorno inyectable para probarla.
// Los avisos los calcula la función send-reminders con js/notify.js (la misma fuente que la campanita).
import { SUPABASE_URL } from './config.js';

export const FN_URL = `${SUPABASE_URL}/functions/v1/send-reminders`;
export const unb64u = (s) => { const t = String(s).replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (String(s).length % 4)) % 4); const r = atob(t); const o = new Uint8Array(r.length); for (let i = 0; i < r.length; i++) o[i] = r.charCodeAt(i); return o; };
export const b64u = (buf) => { let s = ''; for (const x of new Uint8Array(buf)) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };

// ¿Este teléfono puede recibir push? 'ok' | 'install' (iPhone: primero agregar a la pantalla de inicio) | 'no'
export function pushSupport(env = defaultEnv()) {
  const ios = /iPad|iPhone|iPod/.test(env.ua || '') || (env.platform === 'MacIntel' && env.touch > 1);
  if (ios && !env.standalone) return 'install';
  if (!env.hasSW || !env.hasPush || !env.hasNotification) return 'no';
  return 'ok';
}
export function defaultEnv() {
  const n = typeof navigator !== 'undefined' ? navigator : {};
  return {
    ua: n.userAgent || '', platform: n.platform || '', touch: n.maxTouchPoints || 0,
    standalone: n.standalone === true || (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches),
    hasSW: 'serviceWorker' in n, hasPush: typeof window !== 'undefined' && 'PushManager' in window, hasNotification: typeof Notification !== 'undefined',
    online: n.onLine !== false, permission: () => (typeof Notification !== 'undefined' ? Notification.permission : 'denied'),
    requestPermission: () => Notification.requestPermission(), registration: () => n.serviceWorker.ready,
    fetch: (...a) => fetch(...a), tz: () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Mexico_City',
  };
}

// Estado para la tarjeta: 'install' | 'no' | 'demo' | 'blocked' | 'active' | 'inactive'
export async function pushState(ctx, env = defaultEnv()) {
  const sup = pushSupport(env); if (sup !== 'ok') return sup;
  if (ctx.api.mode === 'demo') return 'demo';
  if (env.permission() === 'denied') return 'blocked';
  try { const sub = await (await env.registration()).pushManager.getSubscription(); return sub ? 'active' : 'inactive'; } catch { return 'inactive'; }
}
export async function fetchPublicKey(env = defaultEnv()) {
  const r = await env.fetch(FN_URL, { method: 'GET' });
  if (!r.ok) throw new Error('inactive');
  const j = await r.json(); if (typeof j?.publicKey !== 'string' || j.publicKey.length < 80) throw new Error('inactive');
  return j.publicKey;
}
// Solo se llama al tocar el botón: es cuando se pide el permiso. Devuelve { ok, reason? }
export async function enablePush(ctx, env = defaultEnv()) {
  const sup = pushSupport(env); if (sup !== 'ok') return { ok: false, reason: sup };
  if (!env.online) return { ok: false, reason: 'offline' };
  if (ctx.api.mode === 'demo') return { ok: false, reason: 'demo' };
  let key; try { key = await fetchPublicKey(env); } catch { return { ok: false, reason: 'inactive' }; }
  const perm = await env.requestPermission(); if (perm !== 'granted') return { ok: false, reason: 'denied' };
  const reg = await env.registration();
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64u(key) });
  const j = sub.toJSON ? sub.toJSON() : {};
  const p256dh = j.keys?.p256dh || b64u(sub.getKey('p256dh')), auth = j.keys?.auth || b64u(sub.getKey('auth'));
  try { await ctx.api.registerPush({ endpoint: sub.endpoint, p256dh, auth, tz: env.tz() }); }
  catch { try { await sub.unsubscribe(); } catch { /* ya */ } return { ok: false, reason: 'register' }; }
  return { ok: true };
}
export async function disablePush(ctx, env = defaultEnv()) {
  const reg = await env.registration(); const sub = await reg.pushManager.getSubscription();
  if (sub) { try { await ctx.api.unregisterPush(sub.endpoint); } catch { /* sin red: la función la borra cuando el servicio push la rechace */ } await sub.unsubscribe(); }
  return { ok: true };
}
export async function sendTest(ctx, env = defaultEnv()) {
  if (!env.online) return { ok: false, reason: 'offline' };
  const token = await ctx.api.accessToken?.(); if (!token) return { ok: false, reason: 'auth' };
  let r; try { r = await env.fetch(FN_URL, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ action: 'test' }) }); } catch { return { ok: false, reason: 'offline' }; }
  if (r.status === 404) return { ok: false, reason: 'nosub' };
  return r.ok ? { ok: true } : { ok: false, reason: 'failed' };
}
export const PUSH_MESSAGES = {
  install: 'En iPhone, primero agrega la app a tu pantalla de inicio (Compartir → Agregar a inicio) y ábrela desde ahí.',
  no: 'Este navegador no permite notificaciones push.',
  demo: 'Las notificaciones push no están disponibles en el modo demo.',
  blocked: 'Las notificaciones están bloqueadas. Actívalas en Ajustes → Notificaciones → Gym Tracker (en iPhone) o en los permisos del sitio.',
  active: 'Activas en este teléfono. Recibirás los avisos aunque la app esté cerrada.',
  inactive: 'No activadas en este teléfono.',
  offline: 'Sin conexión: conéctate a internet para activar o probar las notificaciones.',
  denied: 'No diste el permiso. Puedes volver a intentarlo cuando quieras.',
  inactive_fn: 'Los avisos con la app cerrada aún no están activados en el servidor.',
  register: 'No se pudo registrar este teléfono. Intenta de nuevo.',
  nosub: 'Este teléfono aún no está activado.', auth: 'Inicia sesión para probar.', failed: 'No se pudo enviar la prueba. Intenta de nuevo.',
};
