// Decide qué lectura de OCR conservar: prueba variantes de imagen (y modos de página) hasta tener una lectura confiable y,
// si ninguna lo es, FUSIONA los resultados campo por campo (el valor que más lecturas coinciden gana; lo discutido queda dudoso).
// `ocr(variant, psm)` → texto (en el teléfono: el worker de tesseract; en las pruebas: tesseract nativo).
import { parseLabel } from './label-parser.js';

const MAIN = ['kcal', 'p', 'c', 'f'];
export function scoreParse(res) {
  if (!res) return 0;
  let s = 0;
  for (const f of MAIN) if (res.per100[f] != null || res.serving[f] != null) s += 10;
  for (const f of ['fiber', 'sugar', 'sodium_mg']) if (res.per100[f] != null || res.serving[f] != null) s += 2;
  if (res.serving_g) s += 3;
  s -= res.doubtful.filter((d) => MAIN.includes(d)).length * 4;
  return s;
}
export const isGood = (res) => !!res && res.ok && !res.doubtful.some((d) => MAIN.includes(d)) && !!(res.serving_g || Object.keys(res.per100).length);

const near = (a, b) => Math.abs(a - b) <= Math.max(0.15, 0.04 * Math.max(Math.abs(a), Math.abs(b)));
// Fusión por campo entre varias lecturas
export function mergeResults(list) {
  const ranked = [...list].sort((a, b) => scoreParse(b) - scoreParse(a));
  const base = JSON.parse(JSON.stringify(ranked[0]));
  const doubt = new Set(base.doubtful);
  for (const side of ['per100', 'serving']) {
    const fields = new Set(list.flatMap((r) => Object.keys(r[side])));
    for (const f of fields) {
      const vals = list.map((r) => r[side][f]).filter((v) => v != null);
      // grupos de valores que coinciden
      const groups = [];
      for (const v of vals) { const g = groups.find((x) => near(x.v, v)); if (g) g.n++; else groups.push({ v, n: 1 }); }
      groups.sort((a, b) => b.n - a.n);
      const top = groups[0];
      const cur = base[side][f];
      if (cur == null || (top.n > 1 && !near(cur, top.v) && top.n > (groups.find((g) => near(g.v, cur))?.n || 0))) base[side][f] = top.v;
      const agree = groups.find((g) => near(g.v, base[side][f]))?.n || 0;
      const disputed = groups.length > 1 && agree < Math.ceil(vals.length * 0.6);
      if (MAIN.includes(f) && (cur == null || disputed) && agree < 2) { doubt.add(f); }
    }
  }
  if (!base.serving_g) base.serving_g = list.map((r) => r.serving_g).find((v) => v) || null;
  base.doubtful = [...doubt]; base.merged = list.length;
  // confianza: lo que no está en doubtful sube; lo dudoso baja
  for (const f of Object.keys(base.confidence)) base.confidence[f] = doubt.has(f) ? Math.min(base.confidence[f], 0.4) : Math.max(base.confidence[f], 0.8);
  return base;
}

export async function readLabel(variants, ocr, { onStep, maxPasses = 5 } = {}) {
  const results = []; const tried = [];
  const attempt = async (v, psm) => {
    onStep?.(`${v.name}/psm${psm}`);
    const text = await ocr(v, psm);
    const res = parseLabel(text);
    tried.push({ variant: v.name, psm, score: scoreParse(res) });
    results.push({ res, text, variant: v.name, psm });
    return res;
  };
  const plan = [[0, 3], [0, 6], [3, 3], [2, 3], [1, 3]].filter(([i]) => variants[i]).slice(0, maxPasses);
  for (const [i, psm] of plan) { const r = await attempt(variants[i], psm); if (isGood(r) && results.length >= 1 && (results.length === 1 ? true : true)) { if (isGood(r)) break; } }
  const parsed = results.map((r) => r.res);
  const bestOne = [...results].sort((a, b) => scoreParse(b.res) - scoreParse(a.res))[0];
  const res = parsed.length > 1 && !isGood(bestOne.res) ? mergeResults(parsed) : bestOne.res;
  return { res, text: bestOne.text, score: scoreParse(res), variant: bestOne.variant, psm: bestOne.psm, tried };
}
