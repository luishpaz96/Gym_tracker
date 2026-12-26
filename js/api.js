// Capa de datos. Dos implementaciones con la misma interfaz:
//  - createRemoteApi: Supabase (con cola local si no hay conexión)
//  - createDemoApi: datos falsos en localStorage (modo ?demo=1; NO toca Supabase)
import { getClient } from './supabase.js';
import { APP_URL } from './config.js';
import { parseAuthUrl, linkNotice } from './authlink.js';
import { openDb } from './idb.js';
import { createSync } from './sync.js';
import { mergeRows, maxTs } from './syncmerge.js';
import { USER_FOOD_COLS, normUserFood, userFoodRow } from './scan/userfoods.js';

const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 3) | 8).toString(16); }));
export const newId = uuid;

const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
const lsDel = (k) => { try { localStorage.removeItem(k); } catch { /* sin almacenamiento */ } };

export const cleanDrops = (d) => (Array.isArray(d) ? d : []).slice(0, 6).map((x) => ({ weight_kg: Number(x.weight_kg), reps: Number(x.reps), unit: x.unit === 'lb' ? 'lb' : 'kg' })).filter((x) => Number.isFinite(x.weight_kg) && Number.isFinite(x.reps));

// Normaliza un entrenamiento (de BD o del formulario) a la forma interna.
export function normalizeWorkout(w) {
  return {
    id: w.id, performed_on: w.performed_on, plan_day: w.plan_day ?? null, notes: w.notes ?? '', created_at: w.created_at || null,
    exercises: (w.workout_exercises || w.exercises || []).map((e) => ({
      id: e.id, exercise_id: e.exercise_id, position: e.position ?? 0,
      sets: (e.sets || []).map((s) => ({ id: s.id, set_no: s.set_no, weight_kg: Number(s.weight_kg), reps: Number(s.reps), rir: s.rir === null || s.rir === undefined ? null : Number(s.rir), unit: s.unit === 'lb' ? 'lb' : 'kg', drops: cleanDrops(s.drops) }))
        .sort((a, b) => a.set_no - b.set_no),
    })).sort((a, b) => a.position - b.position),
  };
}

// Prepara ids para un entrenamiento nuevo (idempotente al reintentar la subida).
export function buildWorkout({ performed_on, plan_day, notes, exercises }) {
  return normalizeWorkout({
    id: uuid(), performed_on, plan_day: plan_day || null, notes: (notes || '').slice(0, 1000), created_at: new Date().toISOString(),
    exercises: exercises.map((e, i) => ({ id: uuid(), exercise_id: e.exercise_id, position: i,
      sets: e.sets.map((s, j) => ({ id: uuid(), set_no: j + 1, weight_kg: s.weight_kg, reps: s.reps, rir: s.rir ?? null, unit: s.unit === 'lb' ? 'lb' : 'kg', drops: cleanDrops(s.drops) })) })),
  });
}

const FOOD_COLS = 'id,logged_on,meal_slot,source,ref_id,label,servings,grams,kcal,p,c,f,fiber';
const normFood = (r) => ({ id: r.id, logged_on: r.logged_on, meal_slot: r.meal_slot, source: r.source, ref_id: r.ref_id, label: r.label || r.ref_id,
  servings: r.servings == null ? null : Number(r.servings), grams: r.grams == null ? null : Number(r.grams),
  kcal: Number(r.kcal), p: Number(r.p), c: Number(r.c), f: Number(r.f), fiber: Number(r.fiber) });
const foodRow = (e) => ({ id: e.id, logged_on: e.logged_on, meal_slot: e.meal_slot, source: e.source, ref_id: e.ref_id, label: e.label || null,
  servings: e.servings, grams: e.grams, kcal: e.kcal, p: e.p, c: e.c, f: e.f, fiber: e.fiber });
const PROFILE_COLS = 'display_name,unit,bodyweight,birth_year,sex,height_cm,goal_weight_kg,days_per_week,meals_per_day,meal_plan,favorite_powder,custom_powders,rec_feedback,train_time,routines,home_equipment,custom_exercises';
const isNetworkError = (err) => !navigator.onLine || err instanceof TypeError || /failed to fetch|network|load failed/i.test(String(err?.message || err));

// ============================== Supabase ==============================
// Error de esquema: columna o tabla que aún no existe porque no se re-ejecutó supabase/schema.sql
export const isSchemaError = (err) => ['42703', '42P01', 'PGRST204', 'PGRST205', 'PGRST200'].includes(err?.code) || /does not exist|schema cache|could not find/i.test(String(err?.message || ''));
const OPTIONAL_PROFILE_COLS = ['meals_per_day', 'meal_plan', 'favorite_powder', 'custom_powders', 'rec_feedback', 'train_time', 'routines', 'home_equipment', 'custom_exercises'];

// ¿Hay una sesión persistida (aunque su token esté vencido)? Evita pedir login por estar sin red.
async function sessionStored() {
  try { return Object.keys(localStorage).some((k) => /^sb-.*-auth-token$/.test(k)) && !navigator.onLine; } catch { return false; }
}

export function createRemoteApi() {
  const sb = getClient();
  let userId = null;
  const api = {
    mode: 'remote', user: null,
    // Procesa explícitamente el retorno de un enlace de correo (?code=, #access_token=, ?error=...).
    async init() {
      const link = parseAuthUrl(location.search, location.hash);
      api.linkNotice = null; api.recovery = false;
      if (link.touched) {
        let rec = false;
        const { data: sub } = sb.auth.onAuthStateChange((ev) => { if (ev === 'PASSWORD_RECOVERY') rec = true; });
        try {
          if (link.error) api.linkNotice = linkNotice(link.error);
          else if (link.code) { const { error } = await sb.auth.exchangeCodeForSession(link.code); if (error) throw error; }
          else if (link.tokens) { const { error } = await sb.auth.setSession(link.tokens); if (error) throw error; if (link.type === 'recovery') rec = true; }
        } catch (err) { api.linkNotice = linkNotice(err); }
        sub.subscription?.unsubscribe?.();
        api.recovery = rec;
        // Limpia el URL (quita parámetros de autenticación; conserva la ruta #/…)
        history.replaceState(null, '', location.pathname + (link.authHash ? '' : location.hash));
      }
      let session = null, netFail = false;
      try { const r = await sb.auth.getSession(); session = r.data.session; } catch { netFail = true; }
      api.user = session?.user || null; api.offlineUser = false;
      if (api.user) { api.linkNotice = null; lsSet('gt_lastuser', { id: api.user.id, email: api.user.email }); } // si hay sesión, el enlace funcionó
      else if (!link.touched) { // sin red (o token vencido sin poder renovar): entra con el último usuario, sin cerrar sesión
        const last = lsGet('gt_lastuser', null);
        if (last?.id && (netFail || !navigator.onLine || (await sessionStored()))) { api.user = { id: last.id, email: last.email }; api.offlineUser = true; }
      }
      userId = api.user?.id || null;
      return api.user;
    },
    async accessToken() { try { const r = await sb.auth.getSession(); return r.data.session?.access_token || null; } catch { return null; } },
    async registerPush(s) { const { error } = await sb.rpc('register_push', { p_endpoint: s.endpoint, p_p256dh: s.p256dh, p_auth: s.auth, p_tz: s.tz }); if (error) throw error; },
    async unregisterPush(endpoint) { const { error } = await sb.from('push_subscriptions').delete().eq('endpoint', endpoint); if (error) throw error; },
    async resendConfirmation(email) { const { error } = await sb.auth.resend({ type: 'signup', email, options: { emailRedirectTo: APP_URL } }); if (error) throw error; },
    onAuthChange(cb) {
      return sb.auth.onAuthStateChange((event, session) => {
        if (!session && api.offlineUser && event !== 'SIGNED_OUT') return; // sin red: se conserva el usuario local
        if (event === 'SIGNED_OUT') api.offlineUser = false;
        api.user = session?.user || (api.offlineUser ? api.user : null); userId = api.user?.id || null; cb(event, api.user);
      });
    },
    async signUp(email, password) {
      const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: APP_URL } });
      if (error) throw error; return data;
    },
    async signIn(email, password) { const { error } = await sb.auth.signInWithPassword({ email, password }); if (error) throw error; },
    async magicLink(email) { const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: APP_URL, shouldCreateUser: true } }); if (error) throw error; },
    async resetPassword(email) { const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: APP_URL }); if (error) throw error; },
    async updatePassword(password) { const { error } = await sb.auth.updateUser({ password }); if (error) throw error; },
    async phoneOtp(phone) { const { error } = await sb.auth.signInWithOtp({ phone }); if (error) throw error; },
    async verifyPhone(phone, token) { const { error } = await sb.auth.verifyOtp({ phone, token, type: 'sms' }); if (error) throw error; },
    async signOut({ force = false, keepData = false } = {}) {
      const uid = userId;
      if (!keepData && !force && outboxCount > 0) { const e = new Error('Hay cambios sin sincronizar'); e.code = 'PENDING'; throw e; }
      try { await sb.auth.signOut(navigator.onLine ? undefined : { scope: 'local' }); }
      catch { try { await sb.auth.signOut({ scope: 'local' }); } catch { /* sin sesión */ } }
      finally {
        sync?.stop();
        if (!keepData && uid) await wipeLocal(uid);
        lsDel('gt_draft'); if (!keepData) lsDel('gt_lastuser');
      }
    },

    // ---------- Datos locales primero: IndexedDB es la fuente de verdad; la red solo sincroniza ----------
    schemaStale: false, needsLogin: false,
    async getProfile() {
      await ensureDb();
      let p = await db.get('profile', 'me');
      if (!p && navigator.onLine && !api.offlineUser) { await withTimeout(sync.syncNow(), 8000); p = await db.get('profile', 'me'); } // primera vez en este dispositivo
      return p ? stripLocal(p) : { unit: 'kg' };
    },
    async saveProfile(p) {
      await ensureDb();
      const row = { user_id: userId, unit: p.unit === 'lb' ? 'lb' : 'kg', display_name: p.display_name || null, bodyweight: p.bodyweight || null,
        birth_year: p.birth_year ?? null, sex: p.sex ?? null, height_cm: p.height_cm ?? null, goal_weight_kg: p.goal_weight_kg ?? null, days_per_week: p.days_per_week ?? null,
        meals_per_day: p.meals_per_day ?? null, meal_plan: p.meal_plan ?? null, favorite_powder: p.favorite_powder ?? null, custom_powders: p.custom_powders ?? null, rec_feedback: p.rec_feedback ?? null,
        train_time: /^\d{2}:\d{2}$/.test(p.train_time || '') ? p.train_time : null, routines: Array.isArray(p.routines) && p.routines.length ? p.routines : null,
        home_equipment: Array.isArray(p.home_equipment) ? p.home_equipment.filter((x) => typeof x === 'string').slice(0, 30) : null,
        custom_exercises: Array.isArray(p.custom_exercises) && p.custom_exercises.length ? p.custom_exercises.slice(0, 80) : null };
      const { user_id, ...local } = row; void user_id;
      const old = (await db.get('profile', 'me')) || {};
      await db.put('profile', { ...local, key: 'me', updated_at: old.updated_at });
      await enqueue({ table: 'profiles', op: 'upsert', id: userId, data: row });
    },
    async listBodyWeights() { await ensureDb(); return (await db.getAll('weights')).map(({ measured_on, weight_kg }) => ({ measured_on, weight_kg: Number(weight_kg) })).sort((a, b) => a.measured_on.localeCompare(b.measured_on)); },
    async addBodyWeight(measured_on, weight_kg) {
      await ensureDb();
      const old = await db.get('weights', measured_on);
      await db.put('weights', { measured_on, weight_kg, updated_at: old?.updated_at });
      await enqueue({ table: 'body_weights', op: 'upsert', id: measured_on, data: { measured_on, weight_kg } });
    },
    async getPlan() { await ensureDb(); const r = await db.get('plan', 'me'); return r ? { plan: r.plan, source: r.source } : null; },
    async savePlan(plan, source) {
      await ensureDb();
      const old = await db.get('plan', 'me');
      await db.put('plan', { key: 'me', plan, source, updated_at: old?.updated_at });
      await enqueue({ table: 'user_plans', op: 'upsert', id: 'me', data: { plan, source } });
    },
    async listFoodLogs(from) { await ensureDb(); return (await db.getAll('food')).filter((e) => e.logged_on >= from).map(stripTs).sort((a, b) => a.logged_on.localeCompare(b.logged_on)); },
    async saveFoodLog(e) {
      await ensureDb();
      const old = await db.get('food', e.id);
      await db.put('food', { ...normFood(e), updated_at: old?.updated_at });
      await enqueue({ table: 'food_logs', op: 'upsert', id: e.id, data: foodRow(e) });
      return { queued: !navigator.onLine };
    },
    async deleteFoodLog(id) { await ensureDb(); await db.del('food', id); await enqueue({ table: 'food_logs', op: 'delete', id }); },
    async listUserFoods() { await ensureDb(); return (await db.getAll('ufoods')).map(stripTs).sort((a, b) => a.name.localeCompare(b.name, 'es')); },
    async saveUserFood(u) {
      await ensureDb();
      const old = await db.get('ufoods', u.id);
      const row = normUserFood({ ...u, created_at: u.created_at || old?.created_at || new Date().toISOString() });
      await db.put('ufoods', { ...row, updated_at: old?.updated_at });
      await enqueue({ table: 'user_foods', op: 'upsert', id: u.id, data: userFoodRow(row) });
      return row;
    },
    async deleteUserFood(id) { await ensureDb(); await db.del('ufoods', id); await enqueue({ table: 'user_foods', op: 'delete', id }); },
    pendingCount: () => outboxCount,
    pendingList: () => [],
    async listWorkouts() {
      await ensureDb();
      const pend = new Set((await db.getAll('outbox')).filter((o) => o.table === 'workouts').map((o) => o.id));
      return (await db.getAll('workouts')).map((w) => { const { updated_at, ...rest } = w; void updated_at; return pend.has(w.id) ? { ...rest, pending: true } : rest; }).sort((a, b) => b.performed_on.localeCompare(a.performed_on));
    },
    async saveWorkout(w) {
      await ensureDb();
      await db.put('workouts', { ...w });
      await enqueue({ table: 'workouts', op: 'upsert', id: w.id });
      return { queued: !navigator.onLine };
    },
    async flush() { await ensureDb(); return sync.syncNow(); },
    startSync() { return ensureDb().then(() => sync.start()); },
    syncStatus: () => (sync ? sync.status() : { state: 'idle', pending: outboxCount, lastSync: null }),
    onSync(fn) { syncListeners.add(fn); return () => syncListeners.delete(fn); },
    onDataChange(fn) { changeListeners.add(fn); return () => changeListeners.delete(fn); },
    async exportAll() {
      const [workouts, profile, body_weights, plan, food_logs, user_foods] = await Promise.all([api.listWorkouts(), api.getProfile(), api.listBodyWeights(), api.getPlan(), api.listFoodLogs('2000-01-01'), api.listUserFoods()]);
      return { exported_at: new Date().toISOString(), app: 'gym_tracker', email: api.user?.email || null, profile, body_weights, plan, food_logs, user_foods, workouts };
    },
    async deleteAccount() {
      const { error } = await sb.rpc('delete_my_account'); if (error) throw error;
      const uid = userId; sync?.stop(); await wipeLocal(uid); lsDel('gt_draft'); lsDel('gt_lastuser');
      try { await sb.auth.signOut({ scope: 'local' }); } catch { /* la cuenta ya no existe */ }
    },
  };

  // ---- Internos ----
  let db = null, sync = null, outboxCount = 0, dbPromise = null;
  const syncListeners = new Set(), changeListeners = new Set();
  const stripTs = (r) => { const { updated_at, ...rest } = r; void updated_at; return rest; };
  const stripLocal = (r) => { const { key, updated_at, ...rest } = r; void key; void updated_at; return rest; };
  const withTimeout = (p, ms) => Promise.race([p, new Promise((res) => setTimeout(res, ms))]);
  async function enqueue(op) { await db.add('outbox', { ...op, ts: Date.now(), tries: 0 }); outboxCount++; sync.notifyPending(); if (navigator.onLine) sync.syncNow(); }
  async function wipeLocal(uid) {
    try { await db?.clear(); db?.close(); } catch { /* ya cerrada */ }
    db = null; dbPromise = null; sync = null; outboxCount = 0;
    try { indexedDB.deleteDatabase(`gt_${uid}`); } catch { /* sin IndexedDB */ }
    for (const k of ['cache', 'profile', 'weights', 'plan', 'queue', 'fqueue', 'fdel', 'food', 'drops']) lsDel(`gt_${k}_${uid}`);
  }
  function ensureDb() {
    if (!userId) return Promise.reject(new Error('Sin sesión'));
    dbPromise ||= (async () => {
      db = await openDb(`gt_${userId}`);
      sync = createSync({ db, isNetwork: isNetworkError, push: (op) => pushOp(sb, op, api, userId, db), pull: (t, cur) => pullTable(sb, t, cur, api), apply: (t, rows) => applyPull(db, t, rows, api),
        canSync: async () => ensureSession(), onChange: (st) => { outboxCount = st.pending; syncListeners.forEach((f) => f(st)); if (st.changed) changeListeners.forEach((f) => f(st)); } });
      await migrateLegacy(db, userId);
      await sync.init(); outboxCount = sync.status().pending;
    })();
    return dbPromise;
  }
  // Sesión válida para sincronizar; si el token venció y no hay red, se sigue offline sin cerrar sesión
  async function ensureSession() {
    try {
      let { data } = await sb.auth.getSession();
      if (!data.session) { const r = await sb.auth.refreshSession(); data = r.data || {}; if (r.error && !isNetworkError(r.error)) { api.needsLogin = true; return false; } if (r.error) throw r.error; }
      if (data.session) { api.user = data.session.user; api.offlineUser = false; api.needsLogin = false; lsSet('gt_lastuser', { id: api.user.id, email: api.user.email }); }
      return !!data.session;
    } catch (err) { if (isNetworkError(err)) throw err; api.needsLogin = true; return false; }
  }
  return api;
}

const unitCol = { on: true, drops: true }; // false si la columna sets.unit aún no existe en la BD
const keepDropsLocal = (uid, w) => { // sin la columna sets.drops: conserva los drops en este dispositivo
  const m = lsGet(`gt_drops_${uid}`, {});
  w.exercises.forEach((e) => e.sets.forEach((x) => { if (x.drops?.length) m[x.id] = x.drops; }));
  lsSet(`gt_drops_${uid}`, m);
};
async function pushWorkout(sb, w, { onSchema, uid } = {}) {
  let r = await sb.from('workouts').upsert({ id: w.id, performed_on: w.performed_on, plan_day: w.plan_day, notes: w.notes || null }, { onConflict: 'id' });
  if (r.error) throw r.error;
  const wes = w.exercises.map((e) => ({ id: e.id, workout_id: w.id, exercise_id: e.exercise_id, position: e.position }));
  if (wes.length) { r = await sb.from('workout_exercises').upsert(wes, { onConflict: 'id' }); if (r.error) throw r.error; }
  const rows = () => w.exercises.flatMap((e) => e.sets.map((s) => ({ id: s.id, workout_exercise_id: e.id, set_no: s.set_no, weight_kg: s.weight_kg, reps: s.reps, rir: s.rir,
    ...(unitCol.on ? { unit: s.unit === 'lb' ? 'lb' : 'kg' } : {}), ...(unitCol.drops ? { drops: cleanDrops(s.drops) } : {}) })));
  if (w.exercises.some((e) => e.sets.length)) {
    r = await sb.from('sets').upsert(rows(), { onConflict: 'id' });
    for (let i = 0; r.error && i < 2; i++) {
      if (unitCol.drops && /drops/i.test(r.error.message || '')) { unitCol.drops = false; onSchema?.(); keepDropsLocal(uid, w); }
      else if (unitCol.on && /unit/i.test(r.error.message || '')) unitCol.on = false;
      else break;
      r = await sb.from('sets').upsert(rows(), { onConflict: 'id' });
    }
    if (r.error) throw r.error;
  }
}

// ---------- Sincronización: subir (bandeja de salida) y bajar (cambios desde la última vez) ----------
const PROFILE_VARIANTS = [`${PROFILE_COLS},updated_at`, PROFILE_COLS, '*'];
async function firstOk(variants, run, api) { // prueba variantes de columnas hasta que la BD tenga todas (esquema desactualizado)
  let last;
  for (const cols of variants) {
    const r = await run(cols);
    if (!r.error) return r.data;
    if (!isSchemaError(r.error)) throw r.error;
    api.schemaStale = true; last = r.error;
  }
  throw last;
}
async function pushOp(sb, op, api, uid, db) {
  const up = async (table, row, conflict) => { const r = await sb.from(table).upsert(row, { onConflict: conflict }); if (r.error) throw r.error; };
  switch (op.table) {
    case 'profiles': {
      let r = await sb.from('profiles').upsert(op.data, { onConflict: 'user_id' });
      if (r.error && isSchemaError(r.error)) { api.schemaStale = true; const basic = { ...op.data }; OPTIONAL_PROFILE_COLS.forEach((k) => delete basic[k]); r = await sb.from('profiles').upsert(basic, { onConflict: 'user_id' }); }
      if (r.error) throw r.error; return;
    }
    case 'body_weights': return up('body_weights', op.data, 'user_id,measured_on');
    case 'user_plans': return up('user_plans', { user_id: uid, ...op.data }, 'user_id');
    case 'food_logs': {
      if (op.op === 'delete') {
        let r = await sb.from('food_logs').update({ deleted_at: new Date().toISOString() }).eq('id', op.id);
        if (r.error && isSchemaError(r.error)) { api.schemaStale = true; r = await sb.from('food_logs').delete().eq('id', op.id); }
        if (r.error) throw r.error; return;
      }
      return up('food_logs', op.data, 'id');
    }
    case 'user_foods': {
      if (op.op === 'delete') { const r = await sb.from('user_foods').update({ deleted_at: new Date().toISOString() }).eq('id', op.id); if (r.error) { if (isSchemaError(r.error)) { api.schemaStale = true; return; } throw r.error; } return; }
      const r = await sb.from('user_foods').upsert({ ...op.data, deleted_at: null }, { onConflict: 'id' });
      if (r.error) { if (isSchemaError(r.error)) { api.schemaStale = true; return; } throw r.error; } // sin la tabla: queda en el teléfono (aviso de actualizar la base)
      return;
    }
    case 'workouts': { const w = await db.get('workouts', op.id); if (w) await pushWorkout(sb, w, { onSchema: () => { api.schemaStale = true; }, uid }); return; }
    default: return;
  }
}
async function pullTable(sb, t, cursor, api) {
  const since = (qb) => (cursor ? qb.gte('updated_at', cursor) : qb);
  switch (t) {
    case 'profiles': { const d = await firstOk(PROFILE_VARIANTS, (c) => sb.from('profiles').select(c).maybeSingle(), api); return d ? [d] : []; }
    case 'user_plans': { const d = await firstOk(['plan,source,updated_at', 'plan,source'], (c) => sb.from('user_plans').select(c).maybeSingle(), api); return d ? [d] : []; }
    case 'body_weights': return firstOk(['measured_on,weight_kg,updated_at', 'measured_on,weight_kg'], (c) => (c.includes('updated_at') ? since(sb.from('body_weights').select(c)).order('updated_at', { ascending: true }) : sb.from('body_weights').select(c)).limit(5000), api);
    case 'food_logs': return firstOk([`${FOOD_COLS},updated_at,deleted_at`, FOOD_COLS], (c) => (c.includes('updated_at') ? since(sb.from('food_logs').select(c)).order('updated_at', { ascending: true }) : sb.from('food_logs').select(c).order('logged_on', { ascending: false })).limit(5000), api);
    case 'user_foods': {
      const r = await since(sb.from('user_foods').select(`${USER_FOOD_COLS},updated_at,deleted_at`)).order('updated_at', { ascending: true }).limit(5000);
      if (r.error) { if (isSchemaError(r.error)) { api.schemaStale = true; return []; } throw r.error; }
      return r.data;
    }
    case 'workouts': {
      const cols = () => `id,set_no,weight_kg,reps,rir${unitCol.on ? ',unit' : ''}${unitCol.drops ? ',drops' : ''}`;
      for (let i = 0; i < 4; i++) {
        for (const ts of [',updated_at', '']) {
          const sel = `id,performed_on,plan_day,notes,created_at${ts},workout_exercises(id,exercise_id,position,sets(${cols()}))`;
          const r = await (ts ? since(sb.from('workouts').select(sel)).order('updated_at', { ascending: true }) : sb.from('workouts').select(sel).order('performed_on', { ascending: false })).limit(1000);
          if (!r.error) return r.data;
          if (!isSchemaError(r.error)) throw r.error;
          api.schemaStale = true;
          if (/drops/i.test(r.error.message || '') && unitCol.drops) { unitCol.drops = false; break; }
          if (/\bunit\b/i.test(r.error.message || '') && unitCol.on) { unitCol.on = false; break; }
        }
      }
      throw new Error('No se pudieron leer los entrenamientos');
    }
    default: return [];
  }
}
async function applyPull(db, t, rows, api) {
  void api;
  const pend = new Set((await db.getAll('outbox')).filter((o) => o.table === t).map((o) => o.id));
  const cursor = maxTs(rows);
  let changed = 0;
  const single = async (store, make) => {
    const r = rows[0]; if (!r || pend.size) return;
    const l = await db.get(store, 'me');
    if (!l || !l.updated_at || !r.updated_at || r.updated_at >= l.updated_at) { await db.put(store, { ...make(r), key: 'me', updated_at: r.updated_at }); changed++; }
  };
  // Perfil: si la base aún no tiene una columna opcional (esquema viejo), no borra lo que el teléfono sí tiene (p. ej. Mis rutinas).
  if (t === 'profiles') { const l = await db.get('profile', 'me'); await single('profile', (r) => { const { updated_at, ...rest } = r; void updated_at;
    if (l) OPTIONAL_PROFILE_COLS.forEach((k) => { if (!(k in r) && l[k] != null) rest[k] = l[k]; }); return rest; }); }
  else if (t === 'user_plans') await single('plan', (r) => ({ plan: r.plan, source: r.source }));
  else {
    const cfg = { body_weights: ['weights', 'measured_on', (r) => ({ measured_on: r.measured_on, weight_kg: Number(r.weight_kg), updated_at: r.updated_at, deleted_at: r.deleted_at })],
      food_logs: ['food', 'id', (r) => ({ ...normFood(r), updated_at: r.updated_at, deleted_at: r.deleted_at })],
      user_foods: ['ufoods', 'id', (r) => ({ ...normUserFood(r), updated_at: r.updated_at, deleted_at: r.deleted_at })],
      workouts: ['workouts', 'id', (r) => ({ ...normalizeWorkout(r), updated_at: r.updated_at })] }[t];
    const [store, key, norm] = cfg;
    const local = await db.getAll(store);
    const { upsert, remove } = mergeRows(local, rows.map(norm), { key, pending: pend });
    for (const r of upsert) { const { deleted_at, ...clean } = r; void deleted_at; await db.put(store, clean); changed++; }
    for (const id of remove) { await db.del(store, id); changed++; }
  }
  return { changed, cursor };
}

// Migra (una sola vez) lo que dejó la versión anterior en localStorage: cachés y colas pendientes → IndexedDB + bandeja de salida.
async function migrateLegacy(db, uid) {
  if ((await db.get('kv', 'migrated'))?.value) return;
  const take = (k, d) => { const v = lsGet(`gt_${k}_${uid}`, d); lsDel(`gt_${k}_${uid}`); return v; };
  const drops = lsGet(`gt_drops_${uid}`, {}); lsDel(`gt_drops_${uid}`);
  const put = async (store, rows) => { for (const r of rows) await db.put(store, r); };
  const withDrops = (w) => ({ ...w, exercises: (w.exercises || []).map((e) => ({ ...e, sets: (e.sets || []).map((x) => ({ ...x, drops: x.drops?.length ? x.drops : cleanDrops(drops[x.id]) })) })) });
  await put('workouts', take('cache', []).map(withDrops));
  for (const w of take('queue', [])) { await db.put('workouts', withDrops(w)); await db.add('outbox', { table: 'workouts', op: 'upsert', id: w.id, ts: Date.now(), tries: 0 }); }
  const prof = take('profile', null); if (prof && !(await db.get('profile', 'me'))) await db.put('profile', { ...prof, key: 'me' });
  await put('weights', take('weights', []));
  const plan = take('plan', null); if (plan && !(await db.get('plan', 'me'))) await db.put('plan', { key: 'me', plan: plan.plan, source: plan.source });
  await put('food', take('food', []));
  for (const e of take('fqueue', [])) { await db.put('food', e); await db.add('outbox', { table: 'food_logs', op: 'upsert', id: e.id, data: foodRow(e), ts: Date.now(), tries: 0 }); }
  for (const id of take('fdel', [])) { await db.del('food', id); await db.add('outbox', { table: 'food_logs', op: 'delete', id, ts: Date.now(), tries: 0 }); }
  await db.put('kv', { key: 'migrated', value: true });
}

// ============================== Demo ==============================
export function createDemoApi(seed) {
  const K = { w: 'gt_demo_workouts', p: 'gt_demo_profile', b: 'gt_demo_weights', l: 'gt_demo_plan', f: 'gt_demo_food', u: 'gt_demo_ufoods' };
  const plant = () => { const d = seed(); lsSet(K.w, d.workouts); lsSet(K.p, d.profile); lsSet(K.b, d.weights); lsSet(K.l, d.plan); lsSet(K.f, d.food || []); };
  const api = {
    mode: 'demo', user: { id: 'demo', email: 'demo@local' },
    async init() { if (!lsGet(K.w, null) || !lsGet(K.l, null) || !lsGet(K.f, null)) plant(); return api.user; },
    onAuthChange() { return { data: { subscription: { unsubscribe() {} } } }; },
    async getProfile() { return lsGet(K.p, { unit: 'kg' }); },
    async saveProfile(p) { lsSet(K.p, p); },
    async listBodyWeights() { return lsGet(K.b, []).sort((a, b) => a.measured_on.localeCompare(b.measured_on)); },
    async addBodyWeight(d, kg) { const l = lsGet(K.b, []).filter((r) => r.measured_on !== d); l.push({ measured_on: d, weight_kg: kg }); lsSet(K.b, l); },
    async listFoodLogs(from) { return lsGet(K.f, []).filter((e) => e.logged_on >= from); },
    async saveFoodLog(e) { const l = lsGet(K.f, []).filter((x) => x.id !== e.id); l.push(e); lsSet(K.f, l); return { queued: false }; },
    async deleteFoodLog(id) { lsSet(K.f, lsGet(K.f, []).filter((x) => x.id !== id)); },
    async accessToken() { return null; },
    async registerPush() { throw new Error('demo'); },
    async unregisterPush() { /* demo */ },
    async listUserFoods() { return lsGet(K.u, []).sort((a, b) => a.name.localeCompare(b.name, 'es')); },
    async saveUserFood(u) { const row = normUserFood({ ...u, created_at: u.created_at || new Date().toISOString() }); lsSet(K.u, [...lsGet(K.u, []).filter((x) => x.id !== row.id), row]); return row; },
    async deleteUserFood(id) { lsSet(K.u, lsGet(K.u, []).filter((x) => x.id !== id)); },
    async getPlan() { return lsGet(K.l, null); },
    async savePlan(plan, source) { lsSet(K.l, { plan, source }); },
    pendingCount: () => 0, pendingList: () => [],
    async listWorkouts() { return lsGet(K.w, []).sort((a, b) => b.performed_on.localeCompare(a.performed_on)); },
    async saveWorkout(w) { const l = lsGet(K.w, []).filter((x) => x.id !== w.id); l.push(w); lsSet(K.w, l); return { queued: false }; },
    async flush() { return 0; },
    async exportAll() { return { exported_at: new Date().toISOString(), app: 'gym_tracker', demo: true, profile: await api.getProfile(), body_weights: await api.listBodyWeights(), food_logs: await api.listFoodLogs('2000-01-01'), user_foods: await api.listUserFoods(), workouts: await api.listWorkouts() }; },
    async signOut() { Object.values(K).forEach(lsDel); lsDel('gt_draft'); },
    async deleteAccount() { await api.signOut(); },
    resetDemo() { plant(); lsDel('gt_draft'); },
  };
  return api;
}
export { lsGet, lsSet, lsDel };
