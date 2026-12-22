// Cuadros de un video para la evaluación de técnica. Todo pasa en el teléfono: el video nunca sale de él.
// Se toman cuadros JPEG parejos del tramo elegido (sin audio) y solo esos cuadros se envían a la IA.

export const MAX_VIDEOS = 3;
export const MAX_FRAMES_PER_VIDEO = 12;   // 3 videos x 12 = 36 (el servidor acepta 40): menos cuadros = respuesta más rápida
export const MAX_CLIP_S = 20;             // tramo máximo a analizar por video
export const MIN_CLIP_S = 1;
export const MAX_SIDE = 640;              // lado mayor del cuadro, en px
export const MAX_FRAME_BYTES = 150_000;   // el servidor acepta hasta 200 KB por cuadro
export const MAX_FILE_BYTES = 600 * 1024 * 1024;

const r2 = (n) => Math.round(n * 100) / 100;

// Tramo por defecto: todo el video si dura poco; si no, los primeros 12 s.
export function defaultTrim(duration) {
  const d = Number.isFinite(duration) && duration > 0 ? duration : 0;
  return { start: 0, end: r2(Math.min(d, 12)) };
}
// Acota un tramo al video: inicio < fin, mínimo 1 s y máximo 30 s.
export function clampTrim(start, end, duration) {
  const d = Math.max(0, +duration || 0);
  let s = Math.max(0, Math.min(+start || 0, d)), e = Math.max(0, Math.min(+end || 0, d));
  if (e < s) [s, e] = [e, s];
  if (e - s > MAX_CLIP_S) e = s + MAX_CLIP_S;
  if (e - s < MIN_CLIP_S) { e = Math.min(d, s + MIN_CLIP_S); s = Math.max(0, e - MIN_CLIP_S); }
  return { start: r2(s), end: r2(e) };
}
// Cuántos cuadros y en qué segundos: unos 3 por segundo (para ver la bajada y la subida), entre 6 y 12, repartidos parejo.
export function framePlan(start, end, max = MAX_FRAMES_PER_VIDEO) {
  const dur = Math.max(0, end - start);
  if (dur <= 0) return [];
  const n = Math.max(Math.min(6, max), Math.min(max, Math.round(dur * 3)));
  return Array.from({ length: n }, (_, i) => r2(start + (dur * (i + 0.5)) / n));
}
// El tiempo del cuadro más cercano a t (para enseñar la foto de cada corrección).
export function nearestFrame(frames, t) {
  if (!frames?.length || !Number.isFinite(+t)) return null;
  return frames.reduce((best, f) => (Math.abs(f.t - t) < Math.abs(best.t - t) ? f : best), frames[0]);
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function once(target, ev, ms, errEv = 'error') {
  return new Promise((resolve, reject) => {
    const done = (fn, v) => { clearTimeout(to); target.removeEventListener(ev, onOk); target.removeEventListener(errEv, onErr); fn(v); };
    const onOk = () => done(resolve);
    const onErr = () => done(reject, new Error('video'));
    const to = setTimeout(() => done(reject, new Error('timeout')), ms);
    target.addEventListener(ev, onOk); target.addEventListener(errEv, onErr);
  });
}

// Prepara el <video> (ya en pantalla) con el archivo. Devuelve la duración. Errores en español para la pantalla.
export async function loadVideo(video, file) {
  if (!file || !/^video\//.test(file.type || 'video/')) throw new Error('Ese archivo no es un video.');
  if (file.size > MAX_FILE_BYTES) throw new Error('El video es muy pesado. Recórtalo o grábalo más corto.');
  video.muted = true; video.playsInline = true; video.preload = 'auto';
  video.setAttribute('playsinline', ''); video.setAttribute('muted', '');
  const url = URL.createObjectURL(file);
  video.src = url;
  try { await once(video, 'loadedmetadata', 20000); } catch { URL.revokeObjectURL(url); throw new Error('No se pudo leer este video. Prueba grabarlo de nuevo o en formato MP4.'); }
  let d = video.duration;
  if (!Number.isFinite(d)) { // algunos WebM no traen duración: se calcula yendo al final
    try { video.currentTime = 1e7; await once(video, 'seeked', 8000); d = video.duration || video.currentTime; video.currentTime = 0; await once(video, 'seeked', 8000); } catch { d = 0; }
  }
  if (!(d > 0.4)) { URL.revokeObjectURL(url); throw new Error('El video es demasiado corto.'); }
  return { url, duration: r2(d) };
}

async function seek(video, t) {
  if (Math.abs(video.currentTime - t) < 0.001) return;
  const p = once(video, 'seeked', 6000);
  video.currentTime = t;
  await p;
  // espera a que el cuadro esté pintado (si el navegador lo permite), sin colgarse
  if (video.requestVideoFrameCallback) await Promise.race([new Promise((r) => video.requestVideoFrameCallback(() => r())), wait(120)]);
}

const sizeOf = (dataUrl) => Math.floor((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75);
// Brillo promedio (0-255) de un cuadro reducido: para detectar cuadros negros (videos que el navegador no pudo decodificar).
function brightness(canvas) {
  const s = document.createElement('canvas'); s.width = 16; s.height = 16;
  const c = s.getContext('2d', { willReadFrequently: true }); c.drawImage(canvas, 0, 0, 16, 16);
  const d = c.getImageData(0, 0, 16, 16).data; let sum = 0;
  for (let i = 0; i < d.length; i += 4) sum += d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
  return sum / 256;
}

// Toma los cuadros en los segundos indicados. Devuelve [{ t, data (base64 JPEG sin prefijo), url (data: para miniaturas) }].
export async function extractFrames(video, times, { onProgress, maxSide = MAX_SIDE } = {}) {
  const w0 = video.videoWidth, h0 = video.videoHeight;
  if (!w0 || !h0) throw new Error('No se pudo leer la imagen de este video. Prueba grabarlo en formato MP4.');
  const k = Math.min(1, maxSide / Math.max(w0, h0));
  const canvas = document.createElement('canvas'); canvas.width = Math.round(w0 * k); canvas.height = Math.round(h0 * k);
  const g = canvas.getContext('2d');
  const wasPaused = video.paused; video.pause();
  const out = []; let dark = 0;
  for (let i = 0; i < times.length; i++) {
    const t = Math.min(times[i], Math.max(0, (video.duration || times[i]) - 0.05));
    await seek(video, t);
    g.drawImage(video, 0, 0, canvas.width, canvas.height);
    if (brightness(canvas) < 6) dark++;
    let q = 0.72, url = canvas.toDataURL('image/jpeg', q);
    while (sizeOf(url) > MAX_FRAME_BYTES && q > 0.35) { q -= 0.12; url = canvas.toDataURL('image/jpeg', q); }
    if (!url.startsWith('data:image/jpeg')) throw new Error('Tu navegador no pudo preparar el video.');
    out.push({ t: r2(times[i]), data: url.slice(url.indexOf(',') + 1), url });
    onProgress?.(i + 1, times.length);
  }
  if (!wasPaused) video.play().catch(() => {});
  if (dark === out.length) throw new Error('Los cuadros salieron negros: tu navegador no pudo leer este video. Prueba con otro o grábalo desde la app.');
  return out;
}
