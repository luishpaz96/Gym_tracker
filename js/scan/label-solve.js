// Elige la mejor lectura de cada valor de una etiqueta cuando el OCR dudó (g leída como 9/8, punto decimal perdido…).
// Cada valor trae candidatos con una penalización; se escoge la combinación de menor costo según coherencia de calorías,
// relaciones entre nutrientes y (si hay dos columnas) proporcionalidad con la porción. Sin magia: todo queda marcado como dudoso.
const GLYPH_PEN = { 9: 0.35, 8: 0.45, 2: 0.75, 6: 0.85 };
const r2 = (x) => Math.round(x * 100) / 100;

// token: { v, raw, noUnit, hasDec } → candidatos [{ v, pen, note }]
export function candsFor(t, decRich = false) {
  const out = [{ v: t.v, pen: 0, note: 'read' }];
  const raw = String(t.raw); const digits = raw.replace(/\D/g, ''); const dec = (raw.split(/[.,]/)[1] || '').length;
  if (t.noUnit) {
    out[0].pen = 0.3 + (dec >= 2 ? 1.2 : 0) + (dec === 0 && digits.length >= 3 ? 0.7 : 0);
    const last = Number(raw.at(-1));
    const canDrop = (dec >= 2) || (dec === 0 && digits.length >= 2);
    if (canDrop && GLYPH_PEN[last] != null) {
      const cut = raw.slice(0, -1); const v = Number(cut.replace(',', '.'));
      if (Number.isFinite(v)) out.push({ v: r2(v), pen: GLYPH_PEN[last], note: 'glyph' });
      if (dec === 0 && cut.length >= 2) out.push({ v: r2(Number(cut) / 10), pen: GLYPH_PEN[last] + 0.45, note: 'glyph+dec' });
    }
  } else if (dec === 0 && digits.length >= 2 && digits.length <= 3) out.push({ v: r2(t.v / 10), pen: 1.3, note: 'dec' }); // "14 g" por "1.4 g"
  if (decRich) for (const c of out) if (c.v >= 10 && Number.isInteger(c.v) && !c.note.includes('dec')) c.pen += 0.6; // tabla con decimales: un entero de 2+ dígitos es sospechoso
  return out;
}

const energy = (x) => 4 * x.p + 4 * x.c + 9 * x.f;
function energyCost(x, kcal) {
  if (kcal == null) return 0;
  const part = 4 * (x.p || 0) + 4 * (x.c || 0) + 9 * (x.f || 0);
  if (x.p == null || x.c == null || x.f == null) return part > kcal * 1.15 + 10 ? ((part - kcal) / Math.max(kcal, 50)) * 14 : 0; // faltan valores: al menos que lo leído no exceda las calorías
  const est = energy(x), slack = 0.1 * kcal + 8 + 4 * Math.min(x.fiber || 0, 12);
  const err = Math.max(0, Math.abs(kcal - est) - slack);
  return (err / Math.max(kcal, 50)) * 14;
}
const rangeCost = (x, per100) => {
  let c = 0;
  for (const k of ['p', 'c', 'f']) if (x[k] != null && x[k] > (per100 ? 100 : 700)) c += 50;
  if (per100 && (x.p || 0) + (x.c || 0) + (x.f || 0) > 106) c += 50;
  return c;
};

// toks: { p, c, f, fiber, sugar } → token|undefined. Devuelve { values, changed:Set, ambiguous, cost }
export function solveColumn(toks, kcal, per100, { decRich = false } = {}) {
  const main = ['p', 'c', 'f'].filter((k) => toks[k]);
  const cands = main.map((k) => candsFor(toks[k], decRich));
  let best = null, second = null;
  const rec = (i, cur, pen) => {
    if (i === main.length) {
      const x = {}; main.forEach((k, j) => { x[k] = cur[j].v; });
      for (const k of ['fiber']) if (toks[k]) x[k] = toks[k].v;
      const cost = pen + energyCost(x, kcal) + rangeCost(x, per100);
      const e = { cost, pick: [...cur] };
      if (!best || cost < best.cost) { second = best; best = e; } else if (!second || cost < second.cost) second = e;
      return;
    }
    for (const c of cands[i]) { cur[i] = c; rec(i + 1, cur, pen + c.pen); }
  };
  if (main.length) rec(0, [], 0);
  const values = {}, changed = new Set();
  main.forEach((k, j) => { values[k] = best.pick[j].v; if (best.pick[j].note !== 'read') changed.add(k); });
  // la lectura "tal cual" también cuenta como dudosa si empata con otra combinación coherente
  const ambiguous = !!(second && second.cost - best.cost < (decRich ? 0.9 : 0.6) && main.some((k, j) => second.pick[j].v !== best.pick[j].v));
  const energyBad = main.length === 3 && energyCost(values, kcal) > 0.5;
  // fibra y azúcares: restricciones respecto a carbohidratos
  const c = values.c;
  for (const k of ['fiber', 'sugar']) {
    if (!toks[k]) continue;
    const cs = candsFor(toks[k], decRich).map((cd) => {
      let pen = cd.pen;
      if (k === 'fiber' && c != null && cd.v >= 10) { const q = cd.v / Math.max(c, 0.1); if (q > 0.7) pen += 1.5; else if (q > 0.5) pen += 0.7; }
      if (c != null) {
        if (cd.v > c * 1.02 + 0.6) pen += 40;
        if (k === 'sugar' && values.fiber != null && cd.v + values.fiber > c * 1.05 + 1) pen += 20;
      }
      if (cd.v > 100) pen += 40;
      return { ...cd, pen };
    }).sort((a, b) => a.pen - b.pen);
    values[k] = cs[0].v; if (cs[0].note !== 'read') changed.add(k);
    if (cs.length > 1 && cs[1].pen - cs[0].pen < (decRich ? 0.8 : 0.4)) changed.add(`amb:${k}`);
    if (k === 'fiber') { // la fibra se decide antes que el azúcar
      const c2 = values.c; void c2;
    }
  }
  return { values, changed, ambiguous, energyBad, cost: best?.cost ?? 0, toks, cands };
}

// Con dos columnas y porción conocida: serving ≈ per100 × porción/100. Reelige los candidatos de cada campo para que concuerden.
export function crossFix(a, b, sg, decRich = false) {
  const k = sg / 100, flags = new Set();
  for (const f of ['p', 'c', 'f', 'fiber', 'sugar']) {
    const ta = a.toks[f], tb = b.toks[f]; if (!ta || !tb) continue;
    const ca = candsFor(ta, decRich), cb = candsFor(tb, decRich);
    const cap = (v, col) => (f === 'fiber' || f === 'sugar') && col.values.c != null && v > col.values.c * 1.02 + 0.6 ? 40 : 0;
    const score = (x, y) => { const d = Math.abs(y.v - x.v * k), tol = Math.max(0.2, 0.07 * Math.max(y.v, x.v * k)); return x.pen + y.pen + cap(x.v, a) + cap(y.v, b) + (d > tol ? 2.5 + 3 * (d / Math.max(0.5, y.v, x.v * k)) : 0); };
    let best = null;
    for (const x of ca) for (const y of cb) { const s = score(x, y); if (!best || s < best.s) best = { s, x, y }; }
    const curA = a.values[f], curB = b.values[f];
    const curScore = score(ca.find((c) => c.v === curA) || { v: curA, pen: 0 }, cb.find((c) => c.v === curB) || { v: curB, pen: 0 });
    if (best && best.s + 0.01 < curScore) { a.values[f] = best.x.v; b.values[f] = best.y.v; flags.add(f); }
    const d = Math.abs(b.values[f] - a.values[f] * k); if (d > Math.max(0.2, 0.1 * b.values[f])) flags.add(`mismatch:${f}`);
  }
  return flags;
}
