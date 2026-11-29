// Lógica pura de sincronización (sin red ni navegador): combinar filas, compactar la bandeja de salida y reintentos.

// Fusiona filas remotas en las locales. Última escritura gana por updated_at; un cambio local
// pendiente en la bandeja de salida (id en `pending`) siempre gana; deleted_at = lápida (borrado).
// local: arreglo de filas; devuelve { upsert: [...], remove: [ids] } (idempotente).
export function mergeRows(local, remote, { key = 'id', pending = new Set(), ts = 'updated_at', del = 'deleted_at' } = {}) {
  const byId = new Map((local || []).map((r) => [r[key], r]));
  const upsert = [], remove = [];
  for (const r of remote || []) {
    const id = r[key];
    if (pending.has(id)) continue;
    const l = byId.get(id);
    if (r[del]) { if (l) remove.push(id); continue; }
    if (!l || !l[ts] || !r[ts] || r[ts] >= l[ts]) upsert.push(r);
  }
  return { upsert, remove };
}
export const maxTs = (rows, ts = 'updated_at') => (rows || []).reduce((m, r) => (r[ts] && (!m || r[ts] > m) ? r[ts] : m), null);

// Deja solo la última operación por (tabla, id): upsert+upsert → el último; upsert+delete → delete. Conserva el orden por seq.
export function compactOutbox(ops) {
  const last = new Map();
  for (const o of ops || []) last.set(`${o.table}:${o.id}`, o);
  return [...last.values()].sort((a, b) => a.seq - b.seq);
}
export const backoffMs = (tries) => Math.min(300000, 2000 * 2 ** Math.max(0, tries - 1));
export const MAX_TRIES = 8;

// Procesa la bandeja en orden. handler(op) lanza si falla. Error de red: se detiene (se reintenta luego).
// Otro error: suma un intento; al llegar a MAX_TRIES la operación se descarta como fallida.
export async function runOutbox(ops, handler, { isNetwork = () => false } = {}) {
  const done = [], failed = [], keep = []; let stopped = false;
  for (const op of ops) {
    if (stopped) { keep.push(op); continue; }
    try { await handler(op); done.push(op); }
    catch (err) {
      if (isNetwork(err)) { stopped = true; keep.push(op); continue; }
      const tries = (op.tries || 0) + 1;
      if (tries >= MAX_TRIES) failed.push({ ...op, tries, error: String(err?.message || err) });
      else keep.push({ ...op, tries });
    }
  }
  return { done, failed, keep, stopped };
}
