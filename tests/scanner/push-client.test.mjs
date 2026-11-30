import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { pushSupport, pushState, enablePush, disablePush, sendTest, fetchPublicKey, unb64u, b64u, PUSH_MESSAGES } from '../../js/push.js';

const KEY = b64u(new Uint8Array(65).fill(4));
function mkEnv(o = {}) {
  const calls = { perm: 0, subscribe: [], fetch: [], unsub: 0 };
  let sub = o.sub || null; let perm = o.permission || 'default';
  const reg = { pushManager: { getSubscription: async () => sub, subscribe: async (opt) => { calls.subscribe.push(opt); sub = { endpoint: 'https://push.example/abc', toJSON: () => ({ keys: { p256dh: 'P'.repeat(87), auth: 'A'.repeat(22) } }), unsubscribe: async () => { calls.unsub++; sub = null; return true; } }; return sub; } } };
  if (sub) sub.unsubscribe = async () => { calls.unsub++; sub = null; };
  const env = { ua: 'iPhone', platform: 'iPhone', touch: 5, standalone: true, hasSW: true, hasPush: true, hasNotification: true, online: true,
    permission: () => perm, requestPermission: async () => { calls.perm++; perm = o.grant === false ? 'denied' : 'granted'; return perm; }, registration: async () => reg,
    fetch: async (u, init) => { calls.fetch.push([u, init]); return o.fetch ? o.fetch(u, init) : { ok: true, status: 200, json: async () => ({ publicKey: KEY }) }; }, tz: () => 'America/Mexico_City', ...o.env };
  return { env, calls };
}
const mkCtx = (o = {}) => { const reg = []; return { reg, api: { mode: o.mode || 'remote', accessToken: async () => (o.token === undefined ? 'jwt' : o.token), registerPush: async (s) => { if (o.fail) throw new Error('x'); reg.push(s); }, unregisterPush: async (e) => { reg.push(['del', e]); } } }; };

test('soporte: iPhone sin pantalla de inicio => install; sin PushManager => no', () => {
  assert.equal(pushSupport(mkEnv({ env: { standalone: false } }).env), 'install');
  assert.equal(pushSupport(mkEnv({ env: { hasPush: false } }).env), 'no');
  assert.equal(pushSupport(mkEnv().env), 'ok');
  assert.match(PUSH_MESSAGES.install, /Compartir → Agregar a inicio/);
});
test('estado: demo, bloqueado, inactivo, activo', async () => {
  assert.equal(await pushState(mkCtx({ mode: 'demo' }), mkEnv().env), 'demo');
  assert.equal(await pushState(mkCtx(), mkEnv({ permission: 'denied' }).env), 'blocked');
  assert.equal(await pushState(mkCtx(), mkEnv().env), 'inactive');
  assert.equal(await pushState(mkCtx(), mkEnv({ sub: { endpoint: 'e' } }).env), 'active');
});
test('el permiso solo se pide al activar, no al consultar', async () => {
  const { env, calls } = mkEnv(); await pushState(mkCtx(), env); assert.equal(calls.perm, 0);
  const ctx = mkCtx(); const r = await enablePush(ctx, env);
  assert.equal(r.ok, true); assert.equal(calls.perm, 1);
  assert.equal(calls.subscribe[0].userVisibleOnly, true); assert.equal(calls.subscribe[0].applicationServerKey.length, 65);
  assert.deepEqual(ctx.reg[0], { endpoint: 'https://push.example/abc', p256dh: 'P'.repeat(87), auth: 'A'.repeat(22), tz: 'America/Mexico_City' });
});
test('activar: sin instalar, sin red, sin función, permiso negado, registro fallido', async () => {
  const a = mkEnv({ env: { standalone: false } }); assert.equal((await enablePush(mkCtx(), a.env)).reason, 'install'); assert.equal(a.calls.perm, 0);
  const b = mkEnv({ env: { online: false } }); assert.equal((await enablePush(mkCtx(), b.env)).reason, 'offline'); assert.equal(b.calls.perm, 0);
  const c = mkEnv({ fetch: async () => ({ ok: false, status: 404 }) }); assert.equal((await enablePush(mkCtx(), c.env)).reason, 'inactive'); assert.equal(c.calls.perm, 0);
  const d = mkEnv({ grant: false }); assert.equal((await enablePush(mkCtx(), d.env)).reason, 'denied'); assert.equal(d.calls.subscribe.length, 0);
  const e = mkEnv(); const r = await enablePush(mkCtx({ fail: true }), e.env); assert.equal(r.reason, 'register'); assert.equal(e.calls.unsub, 1);
  assert.equal((await enablePush(mkCtx({ mode: 'demo' }), mkEnv().env)).reason, 'demo');
});
test('clave pública inválida se rechaza', async () => { await assert.rejects(fetchPublicKey(mkEnv({ fetch: async () => ({ ok: true, json: async () => ({ publicKey: 'x' }) }) }).env)); });
test('base64url ida y vuelta', () => { const u = new Uint8Array([251, 255, 0, 1, 2]); assert.deepEqual([...unb64u(b64u(u))], [...u]); });
test('desactivar: borra la fila y la suscripción', async () => {
  const { env, calls } = mkEnv({ sub: { endpoint: 'https://push.example/z' } }); const ctx = mkCtx(); await disablePush(ctx, env);
  assert.deepEqual(ctx.reg, [['del', 'https://push.example/z']]); assert.equal(calls.unsub, 1);
});
test('probar: envía JWT, sin red, sin sesión, 404', async () => {
  const a = mkEnv({ fetch: async () => ({ ok: true, status: 200 }) }); assert.equal((await sendTest(mkCtx(), a.env)).ok, true);
  assert.equal(a.calls.fetch[0][1].headers.authorization, 'Bearer jwt'); assert.equal(a.calls.fetch[0][1].body, '{"action":"test"}');
  assert.equal((await sendTest(mkCtx(), mkEnv({ env: { online: false } }).env)).reason, 'offline');
  assert.equal((await sendTest(mkCtx({ token: null }), mkEnv().env)).reason, 'auth');
  assert.equal((await sendTest(mkCtx(), mkEnv({ fetch: async () => ({ ok: false, status: 404 }) }).env)).reason, 'nosub');
});

// ---- sw.js: push y notificationclick con un `self` simulado ----
function loadSW() {
  const handlers = {}; const shown = []; const opened = []; const focused = [];
  const self = { addEventListener: (t, f) => { handlers[t] = f; }, registration: { scope: 'https://x.github.io/Gym_tracker/', showNotification: async (t, o) => { shown.push([t, o]); } },
    clients: { matchAll: async () => self._wins, openWindow: async (u) => { opened.push(u); }, claim: async () => {} }, skipWaiting() {}, _wins: [] };
  vm.runInNewContext(fs.readFileSync(new URL('../../sw.js', import.meta.url), 'utf8'), { self, caches: {}, URL, fetch: async () => {}, console, Promise, Response: class {}, Request: class {}, setTimeout });
  return { handlers, shown, opened, focused, self };
}
test('sw push: muestra siempre una notificación con tag, href seguro e iconos', async () => {
  const { handlers, shown } = loadSW(); let p;
  handlers.push({ data: { json: () => ({ title: 'Hola', body: 'b', id: 'meal:1', href: '#/comida' }) }, waitUntil: (x) => { p = x; } }); await p;
  assert.equal(shown[0][0], 'Hola'); assert.equal(shown[0][1].tag, 'meal:1'); assert.equal(shown[0][1].data.href, '#/comida'); assert.ok(shown[0][1].icon && shown[0][1].badge);
  handlers.push({ data: { json: () => ({ title: 'x', href: 'https://evil.example' }) }, waitUntil: (x) => { p = x; } }); await p; assert.equal(shown[1][1].data.href, '#/');
  handlers.push({ data: { json: () => { throw new Error('bad'); } }, waitUntil: (x) => { p = x; } }); await p; assert.equal(shown[2][0], 'Gym Tracker');
  handlers.push({ data: null, waitUntil: (x) => { p = x; } }); await p; assert.equal(shown.length, 4);
});
test('sw notificationclick: enfoca la app abierta o abre una nueva', async () => {
  const t = loadSW(); let p, closed = false;
  const ev = { notification: { close: () => { closed = true; }, data: { href: '#/cuenta' } }, waitUntil: (x) => { p = x; } };
  t.handlers.notificationclick(ev); await p; assert.ok(closed); assert.deepEqual(t.opened, ['https://x.github.io/Gym_tracker/#/cuenta']);
  let nav = null, foc = 0; t.self._wins = [{ url: 'https://x.github.io/Gym_tracker/#/hoy', focus: async () => { foc++; }, navigate: async (u) => { nav = u; } }];
  t.handlers.notificationclick(ev); await p; assert.equal(foc, 1); assert.equal(nav, 'https://x.github.io/Gym_tracker/#/cuenta'); assert.equal(t.opened.length, 1);
});
