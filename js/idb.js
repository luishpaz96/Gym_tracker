// Almacén local en IndexedDB (fuente de verdad en el dispositivo). Si IndexedDB no existe o falla
// (p. ej. algunas ventanas privadas), usa una copia en memoria con la misma interfaz.
const STORES = { kv: 'key', profile: 'key', plan: 'key', workouts: 'id', weights: 'measured_on', food: 'id', ufoods: 'id', outbox: 'seq' };

function memoryDb() {
  const data = Object.fromEntries(Object.keys(STORES).map((s) => [s, new Map()])); let seq = 0;
  const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
  return {
    memory: true,
    async get(s, k) { return clone(data[s].get(k)); },
    async getAll(s) { return [...data[s].values()].map(clone); },
    async put(s, v) { data[s].set(v[STORES[s]], clone(v)); },
    async add(s, v) { const k = ++seq; data[s].set(k, { ...clone(v), seq: k }); return k; },
    async del(s, k) { data[s].delete(k); },
    async clear(s) { if (s) data[s].clear(); else Object.values(data).forEach((m) => m.clear()); },
    close() {},
  };
}

export function openDb(name) {
  if (typeof indexedDB === 'undefined') return Promise.resolve(memoryDb());
  return new Promise((resolve) => {
    let req;
    try { req = indexedDB.open(name, 2); } catch { resolve(memoryDb()); return; }
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const [s, kp] of Object.entries(STORES)) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, kp === 'seq' ? { keyPath: 'seq', autoIncrement: true } : { keyPath: kp });
    };
    req.onerror = () => resolve(memoryDb());
    req.onblocked = () => resolve(memoryDb());
    req.onsuccess = () => {
      const db = req.result;
      const run = (s, mode, fn) => new Promise((res, rej) => { const tx = db.transaction(s, mode); const r = fn(tx.objectStore(s)); tx.oncomplete = () => res(r?.result); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });
      resolve({
        memory: false,
        get: (s, k) => run(s, 'readonly', (st) => st.get(k)),
        getAll: (s) => run(s, 'readonly', (st) => st.getAll()),
        put: (s, v) => run(s, 'readwrite', (st) => st.put(v)),
        add: (s, v) => run(s, 'readwrite', (st) => st.add(v)),
        del: (s, k) => run(s, 'readwrite', (st) => st.delete(k)),
        clear: (s) => (s ? run(s, 'readwrite', (st) => st.clear()) : Promise.all(Object.keys(STORES).map((x) => run(x, 'readwrite', (st) => st.clear())))),
        close: () => db.close(),
      });
    };
  });
}
