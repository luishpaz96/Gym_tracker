import { test, expect } from 'bun:test';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { localNow, dueNow, inQuietHours, runReminders, handle, getVapid, resolveKeys, ORIGIN, LOCK_MIN, type Deps, type Store, type SubRow } from '../../supabase/functions/send-reminders/core.ts';

function mkStore(subs: SubRow[], data: any = { profile: {}, plan: null, foodLogs: [], workouts: [], weights: [] }) {
  const sent = new Set<string>(); const cfg: Record<string, any> = {}; const deleted: string[] = []; const ok: string[] = []; let purged = '';
  const s: Store = {
    listSubscriptions: async () => subs.filter((x) => !deleted.includes(x.id)), listUserSubscriptions: async (u) => subs.filter((x) => x.user_id === u && !deleted.includes(x.id)),
    loadUserData: async (u) => { if (data instanceof Error) throw data; return typeof data === 'function' ? data(u) : data; },
    sentIds: async (u, ids) => new Set(ids.filter((i) => sent.has(`${u}|${i}`))), markSent: async (u, i) => { sent.add(`${u}|${i}`); },
    deleteSubscription: async (id) => { deleted.push(id); }, touchOk: async (id) => { ok.push(id); }, purgeSent: async (iso) => { purged = iso; },
    getConfig: async (k) => cfg[k] ?? null, setConfig: async (k, v) => { cfg[k] = v; }, insertConfigIfAbsent: async (k, v) => { if (!(k in cfg)) cfg[k] = v; },
  };
  return { s, sent, cfg, deleted, ok, purged: () => purged };
}
const sub = (id: string, over: Partial<SubRow> = {}): SubRow => ({ id, user_id: 'u1', endpoint: `https://push.example/${id}`, p256dh: 'x'.repeat(87), auth: 'y'.repeat(22), tz: 'America/Mexico_City', ...over });
// 2026-03-10 (sin horario de verano en México): 12:10Z = 06:10 locales
const at = (iso: string) => new Date(iso);
function deps(store: Store, now: Date, status: number | ((s: SubRow) => number) = 201, calls: any[] = []): Deps {
  return { env: {}, store, now: () => now, push: async (s, p) => { calls.push({ s, p }); return typeof status === 'function' ? status(s) : status; }, getUser: async (t) => (t === 'good' ? { id: 'u1' } : null) };
}

test('localNow: zona horaria de la suscripción', () => {
  expect(localNow('America/Mexico_City', at('2026-03-10T12:10:00Z'))).toEqual({ date: '2026-03-10', minutes: 370 });
  expect(localNow('America/Mexico_City', at('2026-03-10T03:30:00Z'))).toEqual({ date: '2026-03-09', minutes: 21 * 60 + 30 });
  expect(localNow('Pacific/Auckland', at('2026-03-10T12:10:00Z')).date).toBe('2026-03-11');
  expect(localNow('No/Existe', at('2026-03-10T12:10:00Z'))).toEqual({ date: '2026-03-10', minutes: 370 }); // cae a México
});
test('horario silencioso: nada antes de 05:00 ni después de 22:00', () => {
  expect(inQuietHours(4 * 60 + 59)).toBe(true); expect(inQuietHours(5 * 60)).toBe(false); expect(inQuietHours(22 * 60)).toBe(false); expect(inQuietHours(22 * 60 + 1)).toBe(true);
  expect(dueNow([{ id: 'a', at: '04:50' }], 4 * 60 + 55)).toEqual([]); expect(dueNow([{ id: 'a', at: '22:00' }], 22 * 60 + 5)).toEqual([]);
});
test('ventana: solo los últimos 20 min', () => {
  const l = [{ id: 'a', at: '06:00' }, { id: 'b', at: '06:10' }, { id: 'c', at: '06:30' }];
  expect(dueNow(l, 6 * 60 + 15).map((x) => x.id)).toEqual(['a', 'b']); expect(dueNow(l, 6 * 60 + 20).map((x) => x.id)).toEqual(['a', 'b']); expect(dueNow(l, 6 * 60 + 21).map((x) => x.id)).toEqual(['b']); expect(dueNow(l, 5 * 60 + 50)).toEqual([]);
});
test('envía el aviso de pesarse (06:00) a las 06:10 locales y no lo repite (dedupe)', async () => {
  const st = mkStore([sub('s1')]); const calls: any[] = [];
  const r = await runReminders(deps(st.s, at('2026-03-10T12:10:00Z'), 201, calls));
  expect(r.sent).toBe(1); expect(calls[0].p.id).toBe('weigh:2026-03-10'); expect(calls[0].p.title).toBe('No olvides pesarte'); expect(calls[0].p.href).toBe('#/summary');
  expect(st.sent.has('u1|weigh:2026-03-10')).toBe(true); expect(st.ok).toEqual(['s1']);
  const r2 = await runReminders(deps(st.s, at('2026-03-10T12:20:00Z'), 201, calls)); expect(r2.sent).toBe(0); expect(calls.length).toBe(1);
});
test('fuera de la ventana no se envía; en horario silencioso tampoco', async () => {
  const a = mkStore([sub('s1')]); const c1: any[] = []; await runReminders(deps(a.s, at('2026-03-10T12:40:00Z'), 201, c1)); expect(c1.filter((x) => x.p.id.startsWith('weigh')).length).toBe(0); // 06:40
  const b = mkStore([sub('s1')]); const c2: any[] = []; await runReminders(deps(b.s, at('2026-03-10T10:30:00Z'), 201, c2)); expect(c2.length).toBe(0); // 04:30 locales
  const d = mkStore([sub('s1')]); const c3: any[] = []; await runReminders(deps(d.s, at('2026-03-11T04:10:00Z'), 201, c3)); expect(c3.length).toBe(0); // 22:10 locales
});
test('comida sin registrar: 30 min después (08:30) con el plan por defecto', async () => {
  const st = mkStore([sub('s1')]); const calls: any[] = [];
  await runReminders(deps(st.s, at('2026-03-10T14:35:00Z'), 201, calls)); // 08:35
  expect(calls.some((c) => c.p.id === 'meal:2026-03-10:1')).toBe(true);
});
test('404 y 410 borran la suscripción; 500 no la borra ni marca enviado', async () => {
  for (const code of [404, 410]) { const st = mkStore([sub('s1')]); const r = await runReminders(deps(st.s, at('2026-03-10T12:10:00Z'), code)); expect(r.deleted).toBe(1); expect(st.deleted).toEqual(['s1']); expect(st.sent.size).toBe(0); }
  const st = mkStore([sub('s1')]); const r = await runReminders(deps(st.s, at('2026-03-10T12:10:00Z'), 500)); expect(r.deleted).toBe(0); expect(r.errors).toBe(1); expect(st.sent.size).toBe(0);
  const st2 = mkStore([sub('s1')]); const r2 = await runReminders({ ...deps(st2.s, at('2026-03-10T12:10:00Z')), push: async () => { throw new Error('red'); } }); expect(r2.errors).toBe(1); expect(st2.deleted).toEqual([]);
});
test('candado anti-abuso: dos corridas en < 4 min → la segunda no hace nada', async () => {
  const st = mkStore([sub('s1')]); const calls: any[] = [];
  await runReminders(deps(st.s, at('2026-03-10T12:00:00Z'), 201, calls));
  const r = await runReminders(deps(st.s, at('2026-03-10T12:03:00Z'), 201, calls)); expect(r.skipped).toBe(true);
  const r3 = await runReminders(deps(st.s, at('2026-03-10T12:00:00Z'.replace(':00:', ':05:')), 201, calls)); expect(r3.skipped).toBeUndefined(); expect(LOCK_MIN).toBe(4);
});
test('purga de push_sent a los 30 días', async () => { const st = mkStore([sub('s1')]); await runReminders(deps(st.s, at('2026-03-10T12:10:00Z'))); expect(st.purged()).toBe('2026-02-08T12:10:00.000Z'); });
test('dos teléfonos del mismo usuario: ambos reciben, se marca una vez; el muerto se borra', async () => {
  const st = mkStore([sub('s1'), sub('s2')]); const calls: any[] = [];
  const r = await runReminders(deps(st.s, at('2026-03-10T12:10:00Z'), (s) => (s.id === 's2' ? 410 : 201), calls));
  expect(r.sent).toBe(1); expect(r.deleted).toBe(1); expect(st.deleted).toEqual(['s2']); expect(st.sent.has('u1|weigh:2026-03-10')).toBe(true);
  const st2 = mkStore([sub('s1'), sub('s2')]); const c2: any[] = []; await runReminders(deps(st2.s, at('2026-03-10T12:10:00Z'), 201, c2)); expect(c2.filter((c) => c.p.id.startsWith('weigh')).length).toBe(2);
});
test('zonas horarias distintas por suscripción', async () => {
  const st = mkStore([sub('s1', { tz: 'America/Tijuana' })]); const calls: any[] = [];
  await runReminders(deps(st.s, at('2026-03-10T12:10:00Z'), 201, calls)); expect(calls.length).toBe(0); // 05:10 en Tijuana: aún no son las 06:00 ni pasó 20 min… weigh 06:00 no vence
});
test('un usuario con datos rotos no detiene a los demás', async () => {
  const st = mkStore([sub('s1', { user_id: 'bad' }), sub('s2', { user_id: 'u2' })], (u: string) => { if (u === 'bad') throw new Error('x'); return { profile: {}, plan: null, foodLogs: [], workouts: [], weights: [] }; });
  const calls: any[] = []; const r = await runReminders(deps(st.s, at('2026-03-10T12:10:00Z'), 201, calls)); expect(r.errors).toBe(1); expect(r.sent).toBe(1); expect(calls[0].s.id).toBe('s2');
});
test('sin suscripciones: no genera llaves ni envía', async () => { const st = mkStore([]); const r = await runReminders(deps(st.s, at('2026-03-10T12:10:00Z'))); expect(r.subs).toBe(0); expect(st.cfg.vapid).toBeUndefined(); });
test('payload sin datos personales y ≤ 3 KB', async () => {
  const st = mkStore([sub('s1')], { profile: { email: 'a@b.mx', display_name: 'Ana' }, plan: null, foodLogs: [], workouts: [], weights: [] }); const calls: any[] = [];
  await runReminders(deps(st.s, at('2026-03-10T12:10:00Z'), 201, calls)); const j = JSON.stringify(calls[0].p); expect(j).not.toContain('a@b.mx'); expect(j.length).toBeLessThan(3072); expect(Object.keys(calls[0].p).sort()).toEqual(['body', 'href', 'id', 'title']);
});

// ---- HTTP ----
const req = (method: string, body: any = {}, h: Record<string, string> = {}) => ({ method, headers: (k: string) => h[k.toLowerCase()] ?? null, json: async () => { if (body === '__bad') throw new Error('x'); return body; } });
test('GET devuelve solo la llave pública y la genera una sola vez', async () => {
  const st = mkStore([]); const d = deps(st.s, new Date());
  const a: any = await handle(req('GET'), d), b: any = await handle(req('GET'), d);
  expect(a.status).toBe(200); expect(a.body.publicKey).toBe(b.body.publicKey); expect(Object.keys(a.body)).toEqual(['publicKey']); expect(JSON.stringify(a)).not.toContain('"d"');
  expect(st.cfg.vapid.privateJwk.d).toBeTruthy(); expect(a.headers['Access-Control-Allow-Origin']).toBe(ORIGIN);
});
test('OPTIONS y métodos no permitidos', async () => { const d = deps(mkStore([]).s, new Date()); expect((await handle(req('OPTIONS'), d)).status).toBe(204); expect((await handle(req('PUT'), d)).status).toBe(405); });
test('test con JWT: envía "Notificación de prueba" a las suscripciones del usuario', async () => {
  const st = mkStore([sub('s1'), sub('s9', { user_id: 'otro' })]); const calls: any[] = [];
  const r: any = await handle(req('POST', { action: 'test' }, { authorization: 'Bearer good', origin: ORIGIN }), deps(st.s, new Date(), 201, calls));
  expect(r.status).toBe(200); expect(r.body.sent).toBe(1); expect(calls.length).toBe(1); expect(calls[0].s.id).toBe('s1'); expect(calls[0].p.title).toBe('Notificación de prueba');
});
test('test: sin token, token malo, origen ajeno, sin suscripción', async () => {
  const mk = () => deps(mkStore([sub('s1')]).s, new Date());
  expect((await handle(req('POST', { action: 'test' }), mk())).status).toBe(401);
  expect((await handle(req('POST', { action: 'test' }, { authorization: 'Bearer nope' }), mk())).status).toBe(401);
  expect((await handle(req('POST', { action: 'test' }, { authorization: 'Bearer good', origin: 'https://evil.example' }), mk())).status).toBe(403);
  expect((await handle(req('POST', { action: 'test' }, { authorization: 'Bearer good' }), deps(mkStore([]).s, new Date()))).status).toBe(404);
});
test('test: servicio push muerto (410) borra la suscripción y responde 502', async () => {
  const st = mkStore([sub('s1')]); const r: any = await handle(req('POST', { action: 'test' }, { authorization: 'Bearer good' }), deps(st.s, new Date(), 410)); expect(r.status).toBe(502); expect(st.deleted).toEqual(['s1']);
});
test('POST sin sesión (cron) corre los recordatorios; cuerpo malformado también', async () => {
  const st = mkStore([sub('s1')]); const r: any = await handle(req('POST', '__bad'), deps(st.s, at('2026-03-10T12:10:00Z'))); expect(r.status).toBe(200); expect(r.body.sent).toBe(1);
});
test('llaves nuevas de Supabase y getVapid estable', async () => {
  expect(resolveKeys({ SUPABASE_URL: 'u', SUPABASE_PUBLISHABLE_KEYS: '{"default":"p"}', SUPABASE_SECRET_KEYS: '{"default":"s"}' })).toEqual({ url: 'u', publishable: 'p', secret: 's' }); expect(resolveKeys({})).toBeNull();
  const st = mkStore([]); const a = await getVapid(st.s), b = await getVapid(st.s); expect(a.publicKey).toBe(b.publicKey);
});

// ---- archivo único de despliegue ----
test('deploy/index.ts está al día (python3 tools/build_send_reminders.py)', () => {
  let ok = true; try { execSync('python3 tools/build_send_reminders.py --check', { cwd: new URL('../..', import.meta.url).pathname }); } catch { ok = false; }
  expect(ok).toBe(true);
  const t = readFileSync(new URL('../../supabase/functions/send-reminders/deploy/index.ts', import.meta.url).pathname, 'utf8');
  expect(t).not.toMatch(/from ['"]\.\.?\//); expect(t).toContain('Deno.serve'); expect(t).toContain('Notificación de prueba'); expect(t).toContain('No olvides pesarte');
});
