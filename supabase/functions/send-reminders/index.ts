// Punto de entrada Deno (Supabase Edge Function). La lógica vive en core.ts y webpush.ts.
// @ts-nocheck
import { createClient } from 'npm:@supabase/supabase-js@2';
import { handle, resolveKeys, cors, sendPush } from './core.ts';

const dayAdd = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

// Catálogo de ejercicios del sitio (músculos de cada ejercicio) para saber qué sesión del plan ya hiciste esta semana.
const SITE = (Deno.env.get('SITE_URL') || 'https://luishpaz96.github.io/Gym_tracker').replace(/\/+$/, '');
let exCache = { at: 0, data: null };
async function getExercises() {
  if (exCache.data && Date.now() - exCache.at < 6 * 3600_000) return exCache.data;
  try {
    const r = await fetch(`${SITE}/data/exercises.json`); if (!r.ok) return exCache.data;
    const d = await r.json();
    exCache = { at: Date.now(), data: (Array.isArray(d) ? d : []).filter((e) => e && typeof e.id === 'string').map((e) => ({ id: e.id, group: e.group, primary: Array.isArray(e.primary) ? e.primary : [] })) };
  } catch { /* sin catálogo: se compara por ejercicio */ }
  return exCache.data;
}

function makeStore(admin) {
  const one = async (q) => { const { data, error } = await q; if (error) throw error; return data; };
  return {
    listSubscriptions: () => one(admin.from('push_subscriptions').select('id,user_id,endpoint,p256dh,auth,tz').limit(5000)),
    listUserSubscriptions: (uid) => one(admin.from('push_subscriptions').select('id,user_id,endpoint,p256dh,auth,tz').eq('user_id', uid)),
    async loadUserData(uid, date) {
      const [profile, plan, food, wk, w] = await Promise.all([
        one(admin.from('profiles').select('*').eq('user_id', uid).maybeSingle()),
        one(admin.from('user_plans').select('plan').eq('user_id', uid).maybeSingle()),
        one(admin.from('food_logs').select('*').eq('user_id', uid).gte('logged_on', dayAdd(date, -1)).is('deleted_at', null).limit(500)),
        one(admin.from('workouts').select('performed_on,plan_day,created_at,workout_exercises(exercise_id,sets(reps))').eq('user_id', uid).gte('performed_on', dayAdd(date, -10)).is('deleted_at', null).limit(100)),
        one(admin.from('body_weights').select('measured_on,weight_kg').eq('user_id', uid).order('measured_on', { ascending: false }).limit(1)),
      ]);
      return { profile, plan: plan?.plan ?? null, foodLogs: food || [], workouts: (wk || []).map((x) => ({ performed_on: x.performed_on, plan_day: x.plan_day, created_at: x.created_at, exercises: (x.workout_exercises || []).map((e) => ({ exercise_id: e.exercise_id, sets: e.sets || [] })) })), weights: (w || []).reverse(), exercises: await getExercises() };
    },
    async sentIds(uid, ids) { const d = await one(admin.from('push_sent').select('notif_id').eq('user_id', uid).in('notif_id', ids)); return new Set((d || []).map((r) => r.notif_id)); },
    async markSent(uid, id) { await one(admin.from('push_sent').upsert({ user_id: uid, notif_id: id }, { onConflict: 'user_id,notif_id', ignoreDuplicates: true })); },
    async deleteSubscription(id) { await one(admin.from('push_subscriptions').delete().eq('id', id)); },
    async touchOk(id) { await one(admin.from('push_subscriptions').update({ last_ok_at: new Date().toISOString() }).eq('id', id)); },
    async purgeSent(iso) { await one(admin.from('push_sent').delete().lt('sent_at', iso)); },
    async getConfig(key) { const d = await one(admin.from('push_config').select('value').eq('key', key).maybeSingle()); return d?.value ?? null; },
    async setConfig(key, value) { await one(admin.from('push_config').upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: 'key' })); },
    async insertConfigIfAbsent(key, value) { await one(admin.from('push_config').upsert({ key, value }, { onConflict: 'key', ignoreDuplicates: true })); },
  };
}

Deno.serve(async (req) => {
  const keys = resolveKeys(Deno.env.toObject());
  if (!keys) return new Response(JSON.stringify({ error: 'config', message: 'La función no está configurada' }), { status: req.method === 'OPTIONS' ? 204 : 503, headers: cors() });
  const admin = createClient(keys.url, keys.secret, { auth: { persistSession: false } });
  const client = createClient(keys.url, keys.publishable, { auth: { persistSession: false } });
  try {
    const out = await handle({ method: req.method, headers: (k) => req.headers.get(k), json: () => req.json() }, {
      env: Deno.env.toObject(), store: makeStore(admin), now: () => new Date(),
      push: (sub, payload, vapid) => sendPush(sub, payload, vapid),
      getUser: async (token) => { const { data, error } = await client.auth.getUser(token); return error || !data?.user ? null : { id: data.user.id }; },
    });
    return new Response(out.body == null ? null : JSON.stringify(out.body), { status: out.status, headers: out.headers });
  } catch (e) {
    // Mensaje técnico recortado (p. ej. "Could not find the table 'public.push_config'"): sin datos de usuarios ni llaves.
    const detail = String(e?.message || e?.code || e).replace(/sb_secret_[\w-]+|eyJ[\w.-]{20,}/g, '[llave]').replace(/[<>`{}]/g, ' ').slice(0, 200);
    console.error('send-reminders:', detail);
    return new Response(JSON.stringify({ error: 'internal', detail }), { status: 500, headers: cors() });
  }
});
