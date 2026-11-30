// Empareja lo que dice la IA ("Tacos al pastor con piña") con platillos, recetas y alimentos de nuestra base.
// Puro (sin DOM). Devuelve hasta 3 opciones ordenadas; el usuario siempre confirma.
const STOP = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'con', 'al', 'en', 'y', 'e', 'a', 'un', 'una', 'unos', 'unas', 'para', 'sin', 'tipo', 'estilo', 'por']);
export const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9ñ ]+/g, ' ').replace(/\s+/g, ' ').trim();
// singular simple (tacos→taco, quesadillas→quesadilla, tostadas→tostada, panes→pan, jugos→jugo)
const stem = (w) => (w.length > 4 && w.endsWith('es') && /[ncrsdlz]es$/.test(w) && !/(ces|nes)$/.test(w.slice(0, -0)) ? w.slice(0, -2) : w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w);
export const toks = (s) => norm(s).split(' ').filter((w) => w && !STOP.has(w)).map(stem);

export function buildIndex({ dishes = [], recipes = [], foods = [] } = {}) {
  const rows = [], byDishId = new Map(), exact = new Map();
  const push = (kind, item, names) => {
    const ts = names.map((n) => ({ n: norm(n), t: toks(n) })).filter((x) => x.t.length);
    const row = { kind, item, names: ts };
    rows.push(row);
    for (const x of ts) { const k = x.t.join(' '); if (!exact.has(k)) exact.set(k, []); exact.get(k).push(row); }
    return row;
  };
  for (const d of dishes) byDishId.set(d.id, push('dish', d, [d.name, ...(d.aliases || [])]));
  for (const r of recipes) push('recipe', r, [r.name]);
  for (const f of foods) push('food', f, [f.name, ...(f.keywords || [])]);
  const df = new Map(); // frecuencia de documento por token → peso tipo IDF
  for (const r of rows) for (const w of new Set(r.names.flatMap((x) => x.t))) df.set(w, (df.get(w) || 0) + 1);
  return { rows, byDishId, exact, df, N: rows.length };
}

const KIND_BONUS = { dish: 0.08, recipe: 0.0, food: -0.03 };
function scoreRow(q, row, idx) {
  const w = (t) => Math.log(1 + idx.N / (1 + (idx.df.get(t) || 0)));
  let best = 0;
  const qset = new Set(q);
  const qw = q.reduce((s, t) => s + w(t), 0) || 1;
  for (const nm of row.names) {
    const nset = new Set(nm.t);
    let inter = 0, nw = 0;
    for (const t of nset) { const wt = w(t); nw += wt; if (qset.has(t)) inter += wt; }
    if (!inter) continue;
    const cover = inter / nw, recall = inter / qw; // cuánto del nombre aparece / cuánto de lo dicho se explica
    let s = 0.55 * cover + 0.45 * recall;
    if (cover === 1 && recall === 1) s = 1;
    else if (cover === 1) s = Math.max(s, 0.62 + 0.3 * recall); // el nombre completo está contenido en lo dicho ("tacos al pastor con piña")
    if (nm.t.length === 1 && q.length > 1 && cover === 1) s -= 0.12; // nombre de una palabra dentro de una frase larga: menos fiable
    best = Math.max(best, s);
  }
  return best + KIND_BONUS[row.kind] * (best >= 1 ? 0.2 : 1);
}

// item: { catalog_id, name }. Devuelve { options:[{kind,item,score,source}], best, confident }
export function matchItem(item, idx, { max = 3 } = {}) {
  const out = [];
  const direct = item?.catalog_id ? idx.byDishId.get(item.catalog_id) : null;
  if (direct) out.push({ kind: 'dish', item: direct.item, score: 1, how: 'id' });
  const q = toks(item?.name || '');
  if (q.length) {
    const key = q.join(' ');
    const seen = new Set(out.map((o) => o.item.id));
    const cand = new Set();
    for (const r of idx.exact.get(key) || []) cand.add(r);
    for (const t of q) for (const r of idx.rows) { if (cand.size > 4000) break; if (r.names.some((x) => x.t.includes(t))) cand.add(r); }
    const scored = [...cand].map((r) => ({ kind: r.kind, item: r.item, score: scoreRow(q, r, idx), how: 'name' })).filter((o) => o.score > 0.3 && !seen.has(o.item.id)).sort((a, b) => b.score - a.score);
    for (const s of scored) { if (out.length >= max) break; out.push(s); }
  }
  out.sort((a, b) => b.score - a.score);
  const best = out[0] || null;
  return { options: out.slice(0, max), best, confident: !!best && best.score >= 0.75 };
}
