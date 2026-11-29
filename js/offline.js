// Uso sin internet: descarga opcional de las animaciones de ejercicios + estado del almacenamiento.
import { framesOf } from './technique.js';

export const MEDIA_CACHE = 'gt-media';
const AVG_FRAME_KB = 45;

export const allFrameUrls = (exercises) => [...new Set((exercises || []).flatMap(framesOf))];
export const estimateMB = (n) => Math.max(1, Math.round((n * AVG_FRAME_KB) / 1024));
export const hasCaches = () => typeof caches !== 'undefined';

export async function cachedCount(urls) {
  if (!hasCaches()) return 0;
  const c = await caches.open(MEDIA_CACHE);
  let n = 0; for (const u of urls) if (await c.match(u)) n++;
  return n;
}
// Descarga los cuadros que falten (4 a la vez). onProgress(hechos, total). signal.aborted cancela.
export async function downloadFrames(urls, { onProgress, signal } = {}) {
  const c = await caches.open(MEDIA_CACHE);
  let done = 0, failed = 0, i = 0;
  const total = urls.length;
  const worker = async () => {
    while (i < total && !signal?.aborted) {
      const u = urls[i++];
      try {
        if (!(await c.match(u))) { const r = await fetch(u, { mode: 'cors', credentials: 'omit' }); if (r.ok) await c.put(u, r); else failed++; }
      } catch { failed++; }
      onProgress?.(++done, total);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return { done, failed, aborted: !!signal?.aborted };
}
export async function clearFrames() { if (hasCaches()) await caches.delete(MEDIA_CACHE); }
export async function storageInfo() {
  const out = { usage: null, quota: null, persisted: null };
  try { const e = await navigator.storage?.estimate?.(); out.usage = e?.usage ?? null; out.quota = e?.quota ?? null; } catch { /* sin estimate */ }
  try { out.persisted = (await navigator.storage?.persisted?.()) ?? null; } catch { /* sin persisted */ }
  return out;
}
export async function requestPersist() { try { return !!(await navigator.storage?.persist?.()); } catch { return false; } }
export const fmtBytes = (b) => (b == null ? '—' : b > 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.max(0.1, b / 1e6).toFixed(1)} MB`);
