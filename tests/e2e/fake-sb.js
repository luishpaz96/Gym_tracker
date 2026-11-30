// Supabase simulado para pruebas: guarda su "base remota" en localStorage (sobrevive a recargas) y falla como sin red si navigator.onLine es false.
(() => {
  const KEY = 'fake_remote';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const save = (d) => localStorage.setItem(KEY, JSON.stringify(d));
  let tick = Date.now();
  const stamp = () => new Date(++tick).toISOString();
  const PK = { profiles: 'user_id', user_plans: 'user_id', body_weights: 'measured_on', workouts: 'id', workout_exercises: 'id', sets: 'id', food_logs: 'id', user_foods: 'id' };
  const net = () => { if (!navigator.onLine) throw new TypeError('Failed to fetch'); };
  function from(t) {
    const st = { op: 'select', cols: '*', filters: [], order: null, limit: 1e9, single: false };
    const o = {
      select(c) { st.cols = c || '*'; return o; }, order(c, { ascending = true } = {}) { st.order = [c, ascending]; return o; }, limit(n) { st.limit = n; return o; },
      gte(c, v) { st.filters.push((r) => r[c] >= v); return o; }, eq(c, v) { st.filters.push((r) => r[c] === v); return o; }, maybeSingle() { st.single = true; return o; },
      upsert(rows) { st.op = 'upsert'; st.rows = [].concat(rows); return o; }, update(p) { st.op = 'update'; st.patch = p; return o; }, delete() { st.op = 'delete'; return o; },
      then(res, rej) { return Promise.resolve().then(run).then(res, rej); },
    };
    function run() {
      net();
      const db = load(); const rows = (db[t] ||= []); const pk = PK[t] || 'id';
      if (st.op === 'upsert') {
        for (const r of st.rows) { const i = rows.findIndex((x) => x[pk] === r[pk] && (t !== 'body_weights' || true)); const row = { ...(i >= 0 ? rows[i] : {}), ...r, updated_at: stamp() }; if (i >= 0) rows[i] = row; else rows.push(row); }
        save(db); return { error: null };
      }
      if (st.op === 'update') { rows.filter((r) => st.filters.every((f) => f(r))).forEach((r) => Object.assign(r, st.patch, { updated_at: stamp() })); save(db); return { error: null }; }
      if (st.op === 'delete') { db[t] = rows.filter((r) => !st.filters.every((f) => f(r))); save(db); return { error: null }; }
      let out = rows.filter((r) => st.filters.every((f) => f(r)));
      if (st.order) out = [...out].sort((a, b) => (a[st.order[0]] > b[st.order[0]] ? 1 : -1) * (st.order[1] ? 1 : -1));
      out = out.slice(0, st.limit);
      if (t === 'workouts') out = out.map((w) => ({ ...w, workout_exercises: (db.workout_exercises || []).filter((e) => e.workout_id === w.id).map((e) => ({ ...e, sets: (db.sets || []).filter((s) => s.workout_exercise_id === e.id) })) }));
      return { data: st.single ? (out[0] || null) : out, error: null };
    }
    return o;
  }
  const session = () => ({ user: { id: 'u1', email: 'a@b.mx' }, access_token: 't', expires_at: 9e9 });
  window.supabase = { createClient: () => ({
    auth: { getSession: async () => ({ data: { session: localStorage.getItem('fake_signedout') ? null : session() } }), refreshSession: async () => { net(); return { data: { session: session() }, error: null }; },
      onAuthStateChange: () => ({ data: { subscription: {} } }), signOut: async () => { localStorage.setItem('fake_signedout', '1'); return { error: null }; } },
    from, rpc: async () => ({ error: null }) }) };
})();
