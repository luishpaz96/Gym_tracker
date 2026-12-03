// Lógica pura de send-reminders: ventana de envío, dedupe, horario silencioso, candado anti-abuso y manejo de suscripciones muertas.
// Los avisos salen de js/notify.js (la MISMA fuente de verdad que la campanita de la app).
// @ts-ignore: módulo JS del cliente (se empaqueta con bun build en deploy/index.ts)
import { buildNotifications } from '../../../js/notify.js';
// @ts-ignore
import { targetsOf } from '../../../js/stats.js';
import { generateVapid, sendPush, type VapidKeys } from './webpush.ts';

export const ORIGIN = 'https://luishpaz96.github.io';
export const WINDOW_MIN = 20;          // se envían avisos cuyo `at` cayó en los últimos 20 min
export const QUIET_BEFORE = 5 * 60;    // nada antes de 05:00 …
export const QUIET_AFTER = 22 * 60;    // … ni después de 22:00 (hora local)
export const LOCK_MIN = 4;             // si la última corrida fue hace menos de 4 min, no hace nada
export const PURGE_DAYS = 30;

export type Env = Record<string, string | undefined>;
export interface SubRow { id: string; user_id: string; endpoint: string; p256dh: string; auth: string; tz: string }
export interface UserData { profile: any; plan: any; foodLogs: any[]; workouts: any[]; weights: any[]; exercises?: any[] | null }
export interface Store {
  listSubscriptions(): Promise<SubRow[]>;
  listUserSubscriptions(userId: string): Promise<SubRow[]>;
  loadUserData(userId: string, date: string): Promise<UserData>;
  sentIds(userId: string, ids: string[]): Promise<Set<string>>;
  markSent(userId: string, id: string): Promise<void>;
  deleteSubscription(id: string): Promise<void>;
  touchOk(id: string): Promise<void>;
  purgeSent(olderThanIso: string): Promise<void>;
  getConfig(key: string): Promise<any | null>;
  setConfig(key: string, value: any): Promise<void>;
  insertConfigIfAbsent(key: string, value: any): Promise<void>;
}
export interface Deps {
  env: Env; store: Store; now: () => Date;
  push: (sub: SubRow, payload: unknown, keys: VapidKeys) => Promise<number>;
  getUser: (token: string) => Promise<{ id: string } | null>;
}
export interface Out { status: number; headers: Record<string, string>; body: unknown }

export const cors = (): Record<string, string> => ({ 'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Vary': 'Origin', 'Content-Type': 'application/json; charset=utf-8' });
const out = (status: number, body: unknown): Out => ({ status, headers: cors(), body });

export function resolveKeys(env: Env): { url: string; publishable: string; secret: string } | null {
  const pick = (json: string | undefined, legacy: string | undefined) => {
    try { const o = JSON.parse(json || ''); const v = o && typeof o === 'object' ? (typeof o.default === 'string' ? o.default : Object.values(o).find((x) => typeof x === 'string')) : null; if (typeof v === 'string' && v) return v; } catch { /* sin JSON válido */ }
    return legacy || '';
  };
  const url = env.SUPABASE_URL || '', publishable = pick(env.SUPABASE_PUBLISHABLE_KEYS, env.SUPABASE_ANON_KEY), secret = pick(env.SUPABASE_SECRET_KEYS, env.SUPABASE_SERVICE_ROLE_KEY);
  return url && publishable && secret ? { url, publishable, secret } : null;
}

// Fecha y minutos locales en una zona horaria (IANA). Zona inválida → México.
export function localNow(tz: string, d: Date): { date: string; minutes: number } {
  const fmt = (zone: string) => new Intl.DateTimeFormat('en-CA', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(d);
  let parts; try { parts = fmt(tz); } catch { parts = fmt('America/Mexico_City'); }
  const g = (t: string) => parts.find((p) => p.type === t)!.value;
  return { date: `${g('year')}-${g('month')}-${g('day')}`, minutes: Number(g('hour')) * 60 + Number(g('minute')) };
}
export const toMin = (hhmm: string) => { const [h, m] = String(hhmm).split(':').map(Number); return h * 60 + m; };
export const inQuietHours = (minutes: number) => minutes < QUIET_BEFORE || minutes > QUIET_AFTER;

// Avisos que toca enviar ahora (sin mirar los ya enviados): `at` dentro de los últimos WINDOW_MIN minutos y fuera del horario silencioso.
export function dueNow(list: { id: string; at: string }[], minutes: number) {
  if (inQuietHours(minutes)) return [];
  return list.filter((n) => { const d = minutes - toMin(n.at); return d >= 0 && d <= WINDOW_MIN; });
}
const dayAdd = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

export async function getVapid(store: Store): Promise<VapidKeys> {
  let v = await store.getConfig('vapid');
  if (!v?.publicKey || !v?.privateJwk) { await store.insertConfigIfAbsent('vapid', await generateVapid()); v = await store.getConfig('vapid'); } // si dos corridas compiten, gana la primera
  return v as VapidKeys;
}
const payloadOf = (n: { id: string; title: string; text: string; href: string }) => ({ title: String(n.title).slice(0, 120), body: String(n.text).slice(0, 300), id: String(n.id).slice(0, 80), href: String(n.href).slice(0, 60) });

export async function runReminders(d: Deps): Promise<{ skipped?: boolean; subs: number; sent: number; deleted: number; errors: number }> {
  const now = d.now();
  const last = await d.store.getConfig('last_run');
  if (last?.at && now.getTime() - Date.parse(last.at) < LOCK_MIN * 60_000) return { skipped: true, subs: 0, sent: 0, deleted: 0, errors: 0 };
  await d.store.setConfig('last_run', { at: now.toISOString() });
  await d.store.purgeSent(new Date(now.getTime() - PURGE_DAYS * 864e5).toISOString());
  const subs = await d.store.listSubscriptions();
  const stats = { subs: subs.length, sent: 0, deleted: 0, errors: 0 };
  if (!subs.length) return stats;
  const keys = await getVapid(d.store);
  const byUser = new Map<string, SubRow[]>();
  for (const s of subs) byUser.set(s.user_id, [...(byUser.get(s.user_id) || []), s]);
  for (const [uid, list] of byUser) {
    try {
      const sentOk = new Set<string>(); const dataCache = new Map<string, UserData>();
      for (const sub of list) {
        const ln = localNow(sub.tz, now);
        if (inQuietHours(ln.minutes)) continue;
        let data = dataCache.get(ln.date); if (!data) { data = await d.store.loadUserData(uid, ln.date); dataCache.set(ln.date, data); }
        let targets = null; try { targets = targetsOf({ profile: data.profile, weights: data.weights }); } catch { /* sin perfil completo */ }
        const items = buildNotifications({ now: ln, plan: data.plan, profile: data.profile || {}, foodLogs: data.foodLogs, workouts: data.workouts, weights: data.weights, targets, exercises: data.exercises || null });
        const due = dueNow(items, ln.minutes); if (!due.length) continue;
        const already = await d.store.sentIds(uid, due.map((n) => n.id));
        for (const n of due) {
          if (already.has(n.id)) continue;
          let st = 0; try { st = await d.push(sub, payloadOf(n), keys); } catch { st = 0; }
          if (st === 404 || st === 410) { await d.store.deleteSubscription(sub.id); stats.deleted++; break; }
          if (st >= 200 && st < 300) { sentOk.add(n.id); stats.sent++; await d.store.touchOk(sub.id); } else stats.errors++;
        }
      }
      for (const id of sentOk) await d.store.markSent(uid, id);
    } catch { stats.errors++; } // un usuario con datos raros no detiene a los demás
  }
  return stats;
}

export async function handle(req: { method: string; headers: (k: string) => string | null; json: () => Promise<any> }, d: Deps): Promise<Out> {
  if (req.method === 'OPTIONS') return { status: 204, headers: cors(), body: null };
  if (req.method === 'GET') { const k = await getVapid(d.store); return out(200, { publicKey: k.publicKey }); } // solo la llave pública
  if (req.method !== 'POST') return out(405, { error: 'method' });
  let b: any = {}; try { b = await req.json(); } catch { b = {}; }
  if (b && b.action === 'test') {
    const origin = req.headers('origin'); if (origin && origin !== ORIGIN) return out(403, { error: 'origin' });
    const token = /^Bearer\s+(\S+)$/i.exec(req.headers('authorization') || '')?.[1];
    if (!token) return out(401, { error: 'auth', message: 'Inicia sesión' });
    const user = await d.getUser(token).catch(() => null); if (!user) return out(401, { error: 'auth', message: 'Sesión no válida' });
    const subs = await d.store.listUserSubscriptions(user.id);
    if (!subs.length) return out(404, { error: 'nosub', message: 'Este teléfono aún no está activado' });
    const keys = await getVapid(d.store); let sent = 0, deleted = 0;
    for (const s of subs) {
      let st = 0; try { st = await d.push(s, { title: 'Notificación de prueba', body: 'Si ves esto, los recordatorios llegarán a este teléfono.', id: `test:${d.now().getTime()}`, href: '#/cuenta' }, keys); } catch { st = 0; }
      if (st === 404 || st === 410) { await d.store.deleteSubscription(s.id); deleted++; } else if (st >= 200 && st < 300) { sent++; await d.store.touchOk(s.id); }
    }
    return out(sent ? 200 : 502, { sent, deleted });
  }
  return out(200, await runReminders(d)); // cron (sin sesión): el candado evita que llamarla de más haga daño
}
export { sendPush };
