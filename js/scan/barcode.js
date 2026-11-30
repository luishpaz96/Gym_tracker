// Decodificador de códigos de barras EAN-13 / EAN-8 / UPC-A / UPC-E en JS puro (sobre imágenes en gris).
// Muestrea varias líneas de escaneo (horizontales, inclinadas ±25° y verticales), mide las corridas con cruces sub-píxel,
// busca las guardas, lee los dígitos L/G/R, valida paridad y dígito verificador, y exige la misma lectura en ≥2 líneas.
const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const R = L.map((s) => [...s].map((b) => (b === '1' ? '0' : '1')).join(''));
const G = R.map((s) => [...s].reverse().join(''));
const runsOf = (s) => { const r = []; let c = s[0], n = 0; for (const ch of s) { if (ch === c) n++; else { r.push(n); c = ch; n = 1; } } r.push(n); return r; };
const TABLES = { L: L.map(runsOf), G: G.map(runsOf), R: R.map(runsOf) };
const PARITY13 = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
const PARITY_E0 = ['GGGLLL', 'GGLGLL', 'GGLLGL', 'GGLLLG', 'GLGGLL', 'GLLGGL', 'GLLLGG', 'GLGLGL', 'GLGLLG', 'GLLGLG']; // sistema 0, por dígito verificador
const swapLG = (s) => [...s].map((c) => (c === 'L' ? 'G' : 'L')).join('');

export function checkDigit(body) { // body: dígitos sin el verificador; pesos 3,1 desde la derecha
  let s = 0; for (let i = 0; i < body.length; i++) s += Number(body[body.length - 1 - i]) * (i % 2 === 0 ? 3 : 1);
  return (10 - (s % 10)) % 10;
}
export const validCode = (c) => /^\d{8}$|^\d{12,13}$/.test(c) && checkDigit(c.slice(0, -1)) === Number(c.at(-1));
export function expandUpcE(d6, ns, check) {
  const [a, b, c, d, e, f] = d6.split('');
  let body;
  if ('012'.includes(f)) body = `${ns}${a}${b}${f}0000${c}${d}${e}`;
  else if (f === '3') body = `${ns}${a}${b}${c}00000${d}${e}`;
  else if (f === '4') body = `${ns}${a}${b}${c}${d}00000${e}`;
  else body = `${ns}${a}${b}${c}${d}${e}0000${f}`;
  return body + check;
}

// Mejor dígito para 4 corridas (empieza en espacio), con la varianza de ZXing (patternMatchVariance):
// error individual ≤ 0.8 módulos y promedio ≤ 0.48. Devuelve { d, set, err } con err = suma de desviaciones en módulos.
function digitOf(r, sets) {
  const T = r[0] + r[1] + r[2] + r[3]; const m = T / 7; let best = null;
  if (!(m > 0.4)) return { d: 0, set: 'L', err: 99 };
  for (const set of sets) for (let d = 0; d < 10; d++) {
    const p = TABLES[set][d]; let err = 0, bad = false;
    for (let i = 0; i < 4; i++) { const e = Math.abs(r[i] / m - p[i]); if (e > MAX_INDIV) { bad = true; break; } err += e; }
    if (!bad && (!best || err < best.err)) best = { d, set, err };
  }
  return best && best.err / 7 < 0.48 ? best : { d: 0, set: 'L', err: 99 };
}
const MAX_INDIV = 0.8;
const MAX_DIGIT_ERR = 3.3, MAX_TOTAL_ERR = 24;

// runs: anchos (en píxeles) alternando barra/espacio; runs[0] es barra si firstDark. Intenta cada posición de inicio.
export function decodeRuns(runs, firstDark = true) {
  const out = [];
  for (let i = firstDark ? 2 : 1; i + 33 <= runs.length; i += 2) { // i: índice de una barra
    const g = [runs[i], runs[i + 1], runs[i + 2]]; const m = (g[0] + g[1] + g[2]) / 3;
    if (m < 0.8) continue;
    if (Math.max(...g) / Math.min(...g) > 2.2) continue; // guarda 1:1:1
    // zona de silencio previa: el espacio anterior debe ser ancho (≥ 5 módulos)
    const q = runs[i - 1]; if (q < 5 * m * 0.9 && i - 1 > 0) continue; // el primer tramo toca el borde: se acepta
    // EAN-13 / UPC-A: 3 + 24 + 5 + 24 + 3 = 59 elementos
    const tryEan = (nLeft, nRight, hasFirst) => {
      const need = 3 + nLeft * 4 + 5 + nRight * 4 + 3;
      if (i + need > runs.length) return null;
      let p = i + 3, tot = 0, sets = '', digs = [];
      for (let k = 0; k < nLeft; k++, p += 4) { const x = digitOf(runs.slice(p, p + 4), ['L', 'G']); if (x.err > MAX_DIGIT_ERR) return null; tot += x.err; sets += x.set; digs.push(x.d); }
      const mid = runs.slice(p, p + 5); const mm = mid.reduce((a, b) => a + b, 0) / 5; if (Math.max(...mid) / Math.min(...mid) > 2.4 || Math.abs(mm - m) / m > 0.5) return null; p += 5;
      for (let k = 0; k < nRight; k++, p += 4) { const x = digitOf(runs.slice(p, p + 4), ['R']); if (x.err > MAX_DIGIT_ERR) return null; tot += x.err; digs.push(x.d); }
      const end = runs.slice(p, p + 3); if (Math.max(...end) / Math.min(...end) > 2.4 || Math.abs((end[0] + end[1] + end[2]) / 3 - m) / m > 0.5) return null;
      const after = runs[p + 3]; if (after !== undefined && p + 3 < runs.length - 1 && after < 4 * m * 0.9) return null; // silencio posterior (el último tramo toca el borde: se acepta)
      if (tot > MAX_TOTAL_ERR * (nLeft + nRight) / 12 * 0.5) return null;
      if (hasFirst) { const first = PARITY13.indexOf(sets); if (first < 0) return null; digs = [first, ...digs]; } else if (sets !== 'L'.repeat(nLeft)) return null;
      return { digs, err: tot, end: p + 3 };
    };
    let r = tryEan(6, 6, true);
    if (r) { const code = r.digs.join(''); if (validCode(code)) out.push({ code: code[0] === '0' ? code.slice(1) : code, format: code[0] === '0' ? 'UPC_A' : 'EAN_13', err: r.err, i0: i, i1: r.end }); }
    r = tryEan(4, 4, false);
    if (r) { const code = r.digs.join(''); if (validCode(code)) out.push({ code, format: 'EAN_8', err: r.err, i0: i, i1: r.end }); }
    // UPC-E: 3 + 24 + 6 elementos
    // UPC-E es el formato más propenso a falsos positivos (un EAN-13 con su centro mal leído se parece): zona de silencio real ≥ 7 módulos, ancho total = 51 módulos y guarda final completa
    if (i + 33 <= runs.length && runs[i - 1] >= 7 * m * 0.9) {
      let p = i + 3, tot = 0, sets = '', digs = [], bad = false;
      for (let k = 0; k < 6 && !bad; k++, p += 4) { const x = digitOf(runs.slice(p, p + 4), ['L', 'G']); if (x.err > MAX_DIGIT_ERR) bad = true; tot += x.err; sets += x.set; digs.push(x.d); }
      if (!bad) {
        const end = runs.slice(p, p + 6); const mm = end.reduce((a, b) => a + b, 0) / 6;
        if (end.length === 6 && Math.max(...end) / Math.min(...end) < 2.4 && Math.abs(mm - m) / m < 0.5 && tot < MAX_TOTAL_ERR / 2 && runs[p + 6] !== undefined && runs[p + 6] >= 5 * m * 0.9 && Math.abs(runs.slice(i, p + 6).reduce((x, y) => x + y, 0) / 51 - m) / m < 0.2) {
          for (let chk = 0; chk < 10; chk++) for (const ns of [0, 1]) {
            const pat = ns === 0 ? PARITY_E0[chk] : swapLG(PARITY_E0[chk]);
            if (pat === sets) { const full = expandUpcE(digs.join(''), ns, chk); if (validCode(full)) out.push({ code: full, format: 'UPC_E', err: tot, i0: i, i1: p + 6 }); }
          }
        }
      }
    }
  }
  return out;
}

// Señal 1D → corridas con cruces sub-píxel contra un umbral local
export function signalToRuns(sig) {
  const n = sig.length; if (n < 60) return null;
  const win = Math.max(25, n >> 3);
  const pre = new Float32Array(n + 1); for (let i = 0; i < n; i++) pre[i + 1] = pre[i] + sig[i];
  const sm = new Float32Array(n); // suavizado leve (3 muestras) contra ruido
  for (let i = 0; i < n; i++) sm[i] = (sig[Math.max(0, i - 1)] + 2 * sig[i] + sig[Math.min(n - 1, i + 1)]) / 4;
  // umbral = punto medio entre mínimo y máximo locales (ventana), más robusto que la media con códigos densos
  const thr = new Float32Array(n);
  const lo = new Float32Array(n), hi = new Float32Array(n);
  const half = win >> 1;
  for (let i = 0; i < n; i++) { let a = 255, b = 0; const s0 = Math.max(0, i - half), s1 = Math.min(n - 1, i + half); for (let k = s0; k <= s1; k += 2) { const v = sm[k]; if (v < a) a = v; if (v > b) b = v; } lo[i] = a; hi[i] = b; }
  for (let i = 0; i < n; i++) thr[i] = (lo[i] + hi[i]) / 2;
  const sorted = Float32Array.from(sm).sort(), gRange = sorted[Math.floor(n * 0.97)] - sorted[Math.floor(n * 0.03)];
  const gate = Math.max(16, 0.25 * gRange);
  const cross = []; let prev = sm[0] < thr[0];
  let dark0 = prev; // el tramo inicial es oscuro si dark0 (se corrige al primer cruce)
  for (let i = 1; i < n; i++) {
    if (hi[i] - lo[i] < gate) { prev = sm[i] < thr[i]; continue; } // sin contraste local
    const cur = sm[i] < thr[i];
    if (cur !== prev) { if (!cross.length) dark0 = prev; const d0 = sm[i - 1] - thr[i - 1], d1 = sm[i] - thr[i]; const t = d0 === d1 ? 0.5 : d0 / (d0 - d1); cross.push(i - 1 + Math.min(1, Math.max(0, t))); prev = cur; }
  }
  if (cross.length < 20) return null;
  const runs = [cross[0]]; for (let i = 1; i < cross.length; i++) runs.push(cross[i] - cross[i - 1]);
  runs.push(n - cross[cross.length - 1]);
  const pos = [0, ...cross]; // inicio (muestra) de cada tramo
  return { runs, firstDark: dark0, pos, sm, gRange }; // runs[0] = tramo inicial (zona de silencio si es claro)
}

// Muestrea una línea (x0,y0)→(x1,y1) con interpolación bilineal
function sampleLine(g, w, h, x0, y0, x1, y1, os = 1) {
  const len = (Math.hypot(x1 - x0, y1 - y0) * os) | 0; const out = new Float32Array(len);
  const dx = (x1 - x0) / len, dy = (y1 - y0) / len;
  for (let i = 0; i < len; i++) {
    const x = x0 + dx * i, y = y0 + dy * i; const xi = x | 0, yi = y | 0; if (xi < 0 || yi < 0 || xi >= w - 1 || yi >= h - 1) { out[i] = 255; continue; }
    const fx = x - xi, fy = y - yi, k = yi * w + xi;
    out[i] = (g[k] * (1 - fx) + g[k + 1] * fx) * (1 - fy) + (g[k + w] * (1 - fx) + g[k + w + 1] * fx) * fy;
  }
  return out;
}
// Recorta una línea de ángulo `deg` que pasa por (cx,cy) a los bordes de la imagen
function lineThrough(cx, cy, deg, w, h) {
  const a = (deg * Math.PI) / 180, ux = Math.cos(a), uy = Math.sin(a); let t0 = -1e9, t1 = 1e9;
  const clip = (p, u, max) => { if (Math.abs(u) < 1e-9) return; const a1 = (1 - p) / u, a2 = (max - 2 - p) / u; t0 = Math.max(t0, Math.min(a1, a2)); t1 = Math.min(t1, Math.max(a1, a2)); };
  clip(cx, ux, w); clip(cy, uy, h);
  return [cx + ux * t0, cy + uy * t0, cx + ux * t1, cy + uy * t1];
}

export const DEFAULT_ANGLES = [0, -4, 4, -8, 8, -12, 12, -16, 16, -20, 20, -25, 25, 90, 86, 94, 82, 98, 78, 102, 74, 106];
// Decodifica una imagen en gris. Devuelve { code, format, votes } o null.
export function decodeGray(gray, w, h, { angles = DEFAULT_ANGLES, lines = 24, minVotes = 2, os = 1, deadline = 0 } = {}) {
  const votes = new Map();
  const add = (res, ang) => { const e = votes.get(res.code) || { code: res.code, format: res.format, votes: 0, err: 0, angles: new Set() }; e.votes++; e.err += res.err; e.angles.add(ang); votes.set(res.code, e); };
  const tryLine = (sig, ang) => {
    const rr = signalToRuns(sig); if (!rr) return;
    const runs = rr.runs, seen = new Set(), R = runs.length;
    for (const res of decodeRuns(runs, rr.firstDark)) if (!seen.has(res.code)) { seen.add(res.code); add(res, ang); }
    const lastDark = runs.length % 2 === 1 ? rr.firstDark : !rr.firstDark; // lectura al revés (código boca abajo)
    for (const res of decodeRuns([...runs].reverse(), lastDark)) if (!seen.has(res.code)) { seen.add(res.code); add(res, ang); }
  };
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  for (const ang of angles) {
    if (deadline && now() > deadline) break; // presupuesto de tiempo agotado: se decide con lo leído hasta ahora
    const a = (ang * Math.PI) / 180; const nx = -Math.sin(a), ny = Math.cos(a);
    const span = Math.abs(nx) * w + Math.abs(ny) * h; // extensión perpendicular
    for (let k = 0; k < lines; k++) {
      const off = ((k + 0.5) / lines - 0.5) * span * 0.96;
      const cx = w / 2 + nx * off, cy = h / 2 + ny * off;
      const [x0, y0, x1, y1] = lineThrough(cx, cy, ang, w, h);
      if (Math.hypot(x1 - x0, y1 - y0) < 80) continue;
      tryLine(sampleLine(gray, w, h, x0, y0, x1, y1, os), ang);
    }
    const top = [...votes.values()].sort((p, q) => q.votes - p.votes)[0];
    if (top && top.votes >= minVotes + 2) break; // lectura sobrada: no seguir probando ángulos
  }
  const ranked = [...votes.values()].sort((a, b) => b.votes - a.votes || a.err - b.err);
  const best = ranked[0];
  if (!best || best.votes < minVotes) return null;
  if (best.format === 'UPC_E' && (best.votes < 4 || ranked.some((r) => r !== best && r.format !== 'UPC_E'))) return null; // UPC-E: ≥4 votos y ninguna lectura (ni parcial) de EAN/UPC-A en la imagen
  if (ranked[1] && ranked[1].votes === best.votes && ranked[1].code !== best.code && best.votes < 3) return null; // empate: ambiguo
  return { code: best.code, format: best.format, votes: best.votes, err: Math.round((best.err / best.votes) * 100) / 100, angles: best.angles.size };
}

// Escala si hace falta (imágenes enormes o diminutas) y prueba en gris. gray: Uint8ClampedArray
export async function decodeBarcodeGray(gray, w, h, opts = {}) {
  // opts.live: cuadro de video (presupuesto ~150 ms, una sola pasada; opts.hard=true cada N cuadros activa la pasada extra)
  // foto fija: presupuesto total ~600 ms (en el teléfono la CPU es más lenta, pero el presupuesto es de reloj, no de pasos)
  const { resizeGray } = await import('./preprocess.js');
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const t0 = now(), total = opts.budgetMs ?? (opts.live ? 150 : 600);
  const tries = [];
  const long = Math.max(w, h);
  if (long > 1500) { const k = 1400 / long; tries.push(resizeGray(gray, w, h, Math.round(w * k), Math.round(h * k))); }
  else tries.push({ data: gray, w, h });
  if (!opts.live) {
    if (long < 700) { const k = 1.6 * (700 / long); tries.push(resizeGray(gray, w, h, Math.round(w * k), Math.round(h * k))); }
    else if (long > 1500) tries.push({ data: gray, w, h });
    else { const k = 0.7; tries.push(resizeGray(gray, w, h, Math.round(w * k), Math.round(h * k))); }
  }
  for (const t of tries) { if (now() - t0 > total) break; const r = decodeGray(t.data, t.w, t.h, { ...opts, deadline: t0 + total }); if (r) return r; }
  // "Esforzarse más": códigos chicos/borrosos → muestreo ×2 a lo largo de la línea, más líneas y ángulos intermedios (solo foto fija o 1 de cada N cuadros)
  if (!opts.live || opts.hard) {
    const more = [0, -2, 2, -6, 6, -10, 10, -14, 14, -18, 18, -22, 22, 90, 88, 92, 84, 96, 80, 100];
    for (const t of tries) { if (now() - t0 > total) break; const r = decodeGray(t.data, t.w, t.h, { ...opts, os: 2, lines: 32, angles: more, minVotes: 3, deadline: t0 + total }); if (r) return r; }
  }
  return null;
}
