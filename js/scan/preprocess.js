// Preprocesado de imagen para OCR. Funciones puras sobre arreglos (sirven en el teléfono y en las pruebas de Node).
// Pipeline: gris → escala (~1800 px lado largo) → aplanar iluminación (divide por el fondo) → estirar contraste → (opcional) binarización adaptativa.
export function rgbaToGray(rgba, w, h) {
  const g = new Uint8ClampedArray(w * h);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (rgba[j] * 77 + rgba[j + 1] * 150 + rgba[j + 2] * 29) >> 8;
  return g;
}

// Escala con interpolación bilineal; al reducir mucho promedia antes (evita aliasing).
export function resizeGray(src, w, h, nw, nh) {
  let s = src, sw = w, sh = h;
  while (nw * 2 <= sw && nh * 2 <= sh) { // reducción a la mitad (promedio 2x2)
    const hw = sw >> 1, hh = sh >> 1, d = new Uint8ClampedArray(hw * hh);
    for (let y = 0; y < hh; y++) for (let x = 0; x < hw; x++) { const i = 2 * y * sw + 2 * x; d[y * hw + x] = (s[i] + s[i + 1] + s[i + sw] + s[i + sw + 1] + 2) >> 2; }
    s = d; sw = hw; sh = hh;
  }
  if (sw === nw && sh === nh) return { data: s, w: nw, h: nh };
  const out = new Uint8ClampedArray(nw * nh), fx = sw / nw, fy = sh / nh;
  for (let y = 0; y < nh; y++) {
    const sy = Math.min(sh - 1.001, Math.max(0, (y + 0.5) * fy - 0.5)), y0 = sy | 0, wy = sy - y0;
    for (let x = 0; x < nw; x++) {
      const sx = Math.min(sw - 1.001, Math.max(0, (x + 0.5) * fx - 0.5)), x0 = sx | 0, wx = sx - x0, i = y0 * sw + x0;
      out[y * nw + x] = (s[i] * (1 - wx) + s[i + 1] * wx) * (1 - wy) + (s[i + sw] * (1 - wx) + s[i + sw + 1] * wx) * wy + 0.5;
    }
  }
  return { data: out, w: nw, h: nh };
}

// Imagen integral → promedio en ventanas (radio r) en tiempo constante
function integral(g, w, h) {
  const I = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += g[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row; } }
  return I;
}
export function boxMean(g, w, h, r, I = integral(g, w, h)) {
  const m = new Float32Array(w * h), W = w + 1;
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      m[y * w + x] = (I[y1 * W + x1] - I[y0 * W + x1] - I[y1 * W + x0] + I[y0 * W + x0]) / ((x1 - x0) * (y1 - y0));
    }
  }
  return m;
}

// Quita sombras y reflejos suaves: píxel / fondo local (el fondo es el máximo suavizado: papel).
export function flatten(g, w, h) {
  const r = Math.max(12, Math.round(Math.min(w, h) / 24));
  // el "papel" se estima con un promedio grande tras recortar las partes oscuras (texto) hacia la media local
  const m1 = boxMean(g, w, h, r), clipped = new Uint8ClampedArray(g.length);
  for (let i = 0; i < g.length; i++) clipped[i] = g[i] < m1[i] ? m1[i] : g[i];
  const bg = boxMean(clipped, w, h, r), out = new Uint8ClampedArray(g.length);
  for (let i = 0; i < g.length; i++) out[i] = Math.min(255, (g[i] * 230) / Math.max(24, bg[i]));
  return stretch(out);
}
// Estira el contraste entre los percentiles 1 y 99
export function stretch(g, lo = 0.01, hi = 0.99) {
  const hist = new Uint32Array(256); for (let i = 0; i < g.length; i++) hist[g[i]]++;
  let acc = 0, a = 0, b = 255; const n = g.length;
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= lo * n) { a = v; break; } }
  acc = 0; for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc >= (1 - hi) * n) { b = v; break; } }
  if (b - a < 20) return g;
  const out = new Uint8ClampedArray(g.length), k = 255 / (b - a);
  for (let i = 0; i < g.length; i++) out[i] = (g[i] - a) * k;
  return out;
}
// Binarización adaptativa (umbral = media local − offset); texto negro sobre fondo blanco
export function adaptiveBinarize(g, w, h, { r = Math.max(10, Math.round(Math.min(w, h) / 40)), k = 0.1 } = {}) {
  const m = boxMean(g, w, h, r), out = new Uint8ClampedArray(g.length);
  for (let i = 0; i < g.length; i++) out[i] = g[i] < m[i] * (1 - k) ? 0 : 255;
  return out;
}
// Suavizado gaussiano aproximado (3 pasadas de caja) contra ruido y artefactos JPEG
export function blur(g, w, h, r = 1) {
  let cur = g;
  for (let k = 0; k < 3; k++) { const m = boxMean(cur, w, h, r); const o = new Uint8ClampedArray(g.length); for (let i = 0; i < o.length; i++) o[i] = m[i] + 0.5; cur = o; }
  return cur;
}
// Realce de bordes (unsharp mask) tras suavizar: devuelve más nítidos los puntos decimales
export function sharpen(g, w, h, amount = 0.8, r = 2) {
  const b = boxMean(g, w, h, r), o = new Uint8ClampedArray(g.length);
  for (let i = 0; i < o.length; i++) o[i] = g[i] + amount * (g[i] - b[i]);
  return o;
}
export const mean = (g) => { let s = 0; for (let i = 0; i < g.length; i++) s += g[i]; return s / g.length; };
export const invert = (g) => { const o = new Uint8ClampedArray(g.length); for (let i = 0; i < g.length; i++) o[i] = 255 - g[i]; return o; };

export const TARGET_LONG_SIDE = 1900;
// Devuelve variantes listas para el OCR: [{name, data, w, h}]. rgba: píxeles RGBA ya orientados (EXIF) y recortados.
export function labelVariants(rgba, w, h, { target = TARGET_LONG_SIDE, denoise = 0, sharp = 0 } = {}) {
  const gray = rgbaToGray(rgba, w, h);
  const k = target / Math.max(w, h), nw = Math.round(w * k), nh = Math.round(h * k);
  const sized = Math.abs(k - 1) < 0.05 ? { data: gray, w, h } : resizeGray(gray, w, h, nw, nh);
  let g = sized.data; const W = sized.w, H = sized.h;
  const dark = mean(g) < 100; // fondo oscuro con texto claro: se invierte
  if (dark) g = invert(g);
  if (denoise) g = blur(g, W, H, denoise);
  const flat0 = flatten(g, W, H);
  const flat = sharp ? sharpen(flat0, W, H, sharp) : flat0;
  const out = [{ name: 'flat', data: flat, w: W, h: H }];
  out.push({ name: 'bin', data: adaptiveBinarize(flat, W, H), w: W, h: H });
  out.push({ name: 'plain', data: stretch(g), w: W, h: H });
  // escala menor + suavizado leve: errores distintos a los de la lectura principal (para fusionar)
  const k2 = 0.78, r = resizeGray(flat, W, H, Math.round(W * k2), Math.round(H * k2));
  out.push({ name: 'flat_s', data: r.data, w: r.w, h: r.h });
  return out;
}
