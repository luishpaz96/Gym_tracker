// Controlador del OCR en el teléfono: descarga (una vez) el núcleo y los modelos a la caché `gt-ocr`, arranca el worker y expone
// recognize(variante, psm) → texto. Nada se descarga hasta que la persona usa el modo etiqueta (o lo pide en Cuenta).
export const OCR_CACHE = 'gt-ocr';
const BASE = 'vendor/tesseract/';
export const simdSupported = () => { try { return WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11])); } catch { return false; } };
export const ocrFiles = (simd = simdSupported()) => {
  const core = simd ? 'tesseract-core-simd-lstm' : 'tesseract-core-lstm';
  return [{ name: `${core}.js`, mb: 0.1 }, { name: `${core}.wasm`, mb: 2.8 }, { name: 'eng.traineddata', mb: 4.1 }, { name: 'spa.traineddata', mb: 2.3 }].map((f) => ({ ...f, url: new URL(BASE + f.name, document.baseURI).href }));
};
export const OCR_TOTAL_MB = 9.3;
const hasCaches = () => typeof caches !== 'undefined';

export async function ocrReady() {
  if (!hasCaches()) return false;
  const c = await caches.open(OCR_CACHE);
  for (const f of ocrFiles()) if (!(await c.match(f.url))) return false;
  return true;
}
export async function clearOcr() { if (hasCaches()) await caches.delete(OCR_CACHE); }

// Descarga lo que falte. onProgress(0..1). Lanza si falla la red.
export async function downloadOcr({ onProgress, signal } = {}) {
  const files = ocrFiles(); const total = files.reduce((a, f) => a + f.mb, 0); let done = 0;
  const c = hasCaches() ? await caches.open(OCR_CACHE) : null;
  for (const f of files) {
    if (signal?.aborted) throw new DOMException('cancelado', 'AbortError');
    if (c && (await c.match(f.url))) { done += f.mb; onProgress?.(done / total); continue; }
    const r = await fetch(f.url, { credentials: 'omit', signal });
    if (!r.ok) throw new Error(`No se pudo descargar ${f.name} (${r.status})`);
    if (c) await c.put(f.url, r.clone());
    await r.arrayBuffer(); done += f.mb; onProgress?.(done / total);
  }
}
async function bytes(url) {
  if (hasCaches()) { const m = await (await caches.open(OCR_CACHE)).match(url); if (m) return m.arrayBuffer(); }
  const r = await fetch(url, { credentials: 'omit' }); if (!r.ok) throw new Error(`No se pudo leer ${url}`); return r.arrayBuffer();
}

// Crea el motor. Devuelve { recognize(variant, psm), close() }.
export async function createOcr({ onStatus, onProgress } = {}) {
  const files = ocrFiles();
  onStatus?.('Preparando el lector…');
  const [wasm, eng, spa] = await Promise.all([bytes(files[1].url), bytes(files[2].url), bytes(files[3].url)]);
  const worker = new Worker(new URL('./ocr-worker.js', import.meta.url));
  let nextId = 1; const waiting = new Map();
  const ready = new Promise((res, rej) => { waiting.set('init', { res, rej }); });
  worker.addEventListener('message', (e) => {
    const m = e.data || {};
    if (m.type === 'ready') waiting.get('init')?.res();
    else if (m.type === 'progress') onProgress?.(m.progress);
    else if (m.type === 'result') { waiting.get(m.id)?.res(m.text); waiting.delete(m.id); }
    else if (m.type === 'error') { const w = waiting.get(m.id ?? 'init'); w?.rej(new Error(m.message)); waiting.delete(m.id ?? 'init'); }
  });
  worker.addEventListener('error', (e) => { for (const w of waiting.values()) w.rej(new Error(e.message || 'Error del lector')); waiting.clear(); });
  worker.postMessage({ type: 'init', coreUrl: files[0].url, wasm, langs: { eng, spa } }, [wasm, eng, spa]);
  await ready;
  return {
    recognize: (v, psm = 3) => new Promise((res, rej) => { const id = nextId++; waiting.set(id, { res, rej }); const data = v.data.slice(); worker.postMessage({ type: 'recognize', id, w: v.w, h: v.h, data, psm }, [data.buffer]); }),
    close() { try { worker.postMessage({ type: 'close' }); } catch { /* ya cerrado */ } setTimeout(() => worker.terminate(), 300); },
  };
}
