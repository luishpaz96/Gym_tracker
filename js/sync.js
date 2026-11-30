// Motor de sincronización: sube la bandeja de salida a Supabase y baja los cambios desde la última vez.
// Nunca bloquea la interfaz; se dispara al abrir la app, al volver la conexión, al volver a primer plano y cada 5 min.
import { compactOutbox, runOutbox, backoffMs } from './syncmerge.js';

export const PULL_TABLES = ['profiles', 'body_weights', 'user_plans', 'food_logs', 'user_foods', 'workouts'];

// db: almacén local; push(op); pull(tabla, cursor) → filas; apply(tabla, filas) → { changed, cursor }
export function createSync({ db, push, pull, apply, isNetwork, canSync, onChange }) {
  const st = { state: 'idle', pending: 0, lastSync: null, error: null, failed: 0, changed: 0 };
  let running = null, retryTimer = null, fails = 0, interval = null;
  const emit = () => onChange?.({ ...st });
  const set = (patch) => { Object.assign(st, patch); emit(); };
  const countPending = async () => { st.pending = (await db.getAll('outbox')).length; };
  const kv = async (key) => (await db.get('kv', key))?.value ?? null;
  const kvSet = (key, value) => db.put('kv', { key, value });

  async function run() {
    await countPending();
    if (!navigator.onLine) { set({ state: 'offline' }); return 0; }
    set({ state: 'syncing', error: null });
    let pushed = 0;
    try {
      if (canSync && !(await canSync())) { set({ state: 'auth' }); return 0; }
      const all = await db.getAll('outbox'), ops = compactOutbox(all);
      const keepSeq = new Set(ops.map((o) => o.seq));
      for (const o of all) if (!keepSeq.has(o.seq)) await db.del('outbox', o.seq); // reemplazadas por una operación más nueva
      const res = await runOutbox(ops, push, { isNetwork });
      for (const o of res.done) await db.del('outbox', o.seq);
      for (const o of res.keep) await db.put('outbox', o);
      for (const o of res.failed) { await db.del('outbox', o.seq); st.failed++; await kvSet('failed', [...((await kv('failed')) || []), { table: o.table, id: o.id, error: o.error }].slice(-20)); }
      pushed = res.done.length;
      await countPending();
      if (res.stopped) { fails++; set({ state: 'offline' }); schedule(); return pushed; }
      let changed = 0;
      for (const t of PULL_TABLES) {
        const cursor = await kv(`cur_${t}`);
        const rows = await pull(t, cursor);
        const r = await apply(t, rows);
        changed += r.changed || 0;
        if (r.cursor) await kvSet(`cur_${t}`, r.cursor);
      }
      fails = 0; const now = Date.now();
      await kvSet('lastSync', now);
      set({ state: 'ok', lastSync: now, changed });
    } catch (err) {
      fails++;
      if (isNetwork(err)) set({ state: 'offline' });
      else set({ state: 'error', error: String(err?.message || err).slice(0, 200) });
      schedule();
    }
    return pushed;
  }
  function schedule() { clearTimeout(retryTimer); retryTimer = setTimeout(() => syncNow(), backoffMs(Math.max(1, fails))); }
  function syncNow() {
    if (!running) running = run().finally(() => { running = null; });
    return running;
  }
  const onOnline = () => syncNow();
  const onVis = () => { if (document.visibilityState === 'visible') syncNow(); };
  return {
    syncNow,
    status: () => ({ ...st }),
    async init() { st.lastSync = await kv('lastSync'); await countPending(); emit(); },
    notifyPending: async () => { await countPending(); emit(); },
    start() {
      window.addEventListener('online', onOnline); window.addEventListener('offline', () => { countPending().then(() => set({ state: 'offline' })); });
      document.addEventListener('visibilitychange', onVis);
      interval = setInterval(() => syncNow(), 5 * 60 * 1000);
      return syncNow();
    },
    stop() { clearInterval(interval); clearTimeout(retryTimer); window.removeEventListener('online', onOnline); document.removeEventListener('visibilitychange', onVis); },
  };
}
