// Parser de etiquetas nutrimentales (puro, sin DOM). Entrada: texto de OCR. Salida: valores por 100 g y por porción
// con confianza por campo y lista de campos dudosos. Todo texto del OCR es dato: aquí solo se extraen números.
export const FIELDS = ['kcal', 'p', 'c', 'f', 'fiber', 'sugar', 'sodium_mg'];
const MAIN = ['kcal', 'p', 'c', 'f'];

const strip = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '');
const norm = (s) => strip(s).toLowerCase().replace(/[|¦_~]/g, ' ').replace(/\s+/g, ' ').trim();

// Correcciones típicas del OCR dentro de palabras numéricas: O→0, l/I→1, S→5, B→8 (solo si hay un dígito cerca)
function fixDigits(line) {
  return line.replace(/(?<![A-Za-z0-9])([0-9OoIlSBb][0-9OoIlSBb.,]*)(?=(?:kcal|kcai|kca1|kj|mg|m9|mcg|ml|g|9)?(?![A-Za-z]))/g, (w) => {
    if (!/\d/.test(w) && !/^[Oo][.,]\d/.test(w)) return w;
    return w.replace(/[Oo]/g, '0').replace(/[Il]/g, '1').replace(/S/g, '5').replace(/[Bb]/g, '8');
  });
}

// Números con unidad en un trozo de texto. unit: kcal|kj|g|mg|mcg|ml|% o null
export function tokens(text) {
  const out = [];
  const t = fixDigits(text.replace(/(\d)\s*[,]\s*(\d)/g, '$1,$2').replace(/(\d)\s+([.,])\s*(\d)/g, '$1$2$3'));
  const re = /(\d+(?:[.,]\d+)?)\s*(kcal|kcai|kca1|kca|kj|k\]|mcg|µg|ug|mg|m9|ml|g|9|q|%|)(?![a-z])/gi;
  let m;
  while ((m = re.exec(t))) {
    let u = m[2].toLowerCase();
    if (u === 'kcai' || u === 'kca1' || u === 'kca') u = 'kcal';
    if (u === 'k]') u = 'kj';
    if (u === 'm9') u = 'mg';
    if (u === '9' || u === 'q') u = 'g?'; // "g" leída como 9: solo se acepta si el contexto lo confirma
    if (u === 'ug' || u === 'µg') u = 'mcg';
    const raw = m[1];
    out.push({ v: Number(raw.replace(',', '.')), raw, unit: u || null, idx: m.index, end: m.index + m[0].length, hasDec: /[.,]/.test(raw) });
  }
  return out;
}

const KEYS = [
  ['added_sugar', /azucares? (?:anadidos?|adicionados?|agregados?)|added sugars?|zuckerzusatz/],
  ['satfat', /grasas? saturadas?|saturated fat|saturates?|saturadas?|acidos grasos saturados/],
  ['otherfat', /grasas? trans|trans fat|monoinsaturad\w*|poliinsaturad\w*|monounsaturated|polyunsaturated|grasas? monoinsat\w*|grasas? poliinsat\w*/],
  ['sugar', /azucares(?: totales)?|azucar(?:es)?|total sugars?|sugars?|zucker|sucres/],
  ['fat', /grasas? totales?|grasa total|lipidos(?: \(grasas\))?(?: totales)?|total fat|materias? grasas?|matieres? grasses|fett|grasas?|fat/],
  ['carb', /hidratos? de carbono(?: disponibles?)?|carbohidratos?(?: totales?| disponibles?)?|total carbohydrates?|carbohydrates?|carbs|glucidos|glucides|kohlenhydrate|hidratos/],
  ['p', /proteinas?|proteins?|eiweiss|proteines|proteina/],
  ['fiber', /fibra(?: dietetica| dietaria| alimentaria)?|dietary fib(?:er|re)|fib(?:er|re)|ballaststoffe|fibres?/],
  ['sodium', /sodio|sodium|natrium/],
  ['salt', /\bsal\b|\bsalt\b|\bsel\b/],
  ['kcal', /contenido energetico|valor energetico|energia|energy|energie|calorias|calories|calorie|kilocalorias/],
];
const KEY_RE = new RegExp(`(${KEYS.map(([, r]) => `(?:${r.source})`).join('|')})`, 'g');
function keyOf(label) {
  for (const [k, r] of KEYS) if (new RegExp(`^(?:${r.source})$`).test(label)) return k;
  for (const [k, r] of KEYS) if (r.test(label)) return k;
  return null;
}

// Divide el texto en segmentos { key, text } (un nutriente y lo que le sigue hasta el siguiente nutriente)
function segments(line) {
  const n = norm(line).replace(/includes?\s+[\d.,]+\s*g\s+added/g, 'added');
  const hits = [];
  let m;
  KEY_RE.lastIndex = 0;
  while ((m = KEY_RE.exec(n))) { if (!m[0]) { KEY_RE.lastIndex++; continue; } const k = keyOf(m[0]); if (k) hits.push({ k, at: m.index, end: m.index + m[0].length, label: m[0] }); }
  // "de los cuales ..." / "of which": el subnutriente se queda; "total" antes de otro nutriente no es segmento
  return hits.map((h, i) => ({ key: h.k, label: h.label, text: n.slice(h.end, i + 1 < hits.length ? hits[i + 1].at : undefined), lead: n.slice(i ? hits[i - 1].end : 0, h.at) }));
}

const PER100_RE = /(?:por|per|pour|je)?\s*100\s*(?:g|ml|gr|9)\b/;
const SERV_HDR_RE = /por porcion|por racion|per serving|per portion|par portion|por pieza|porcion/;

// ¿Qué columnas hay? Devuelve lista ordenada de 'per100' | 'serving' | 'pack' a partir de los encabezados
function detectColumns(lines) {
  for (const raw of lines) {
    const n = norm(fixDigits(raw));
    if (/\d\s*(?:g|ml)\s*(?:por|per)\b/.test(n) && !PER100_RE.test(n)) continue;
    if (/tamano|serving size|porciones? por|servings? per|raciones por|contenido (?:neto|de la porcion)/.test(n)) continue;
    const found = [];
    const p = n.search(/(?:por|per|pour)?\s*100\s*(?:g|ml|gr|9)\b/);
    const s = n.search(/per \d+\s*(?:g|ml)\s*(?:serving|portion)|por porcion|por racion|per serving|per portion|por pieza|porcion|serving|racion/);
    const k = n.search(/por envase|per pack|per container|por paquete|por barra/);
    if (p >= 0) found.push(['per100', p]);
    if (s >= 0 && !/tamano|size|contenido de la|contenido por|porciones? por/.test(n.slice(0, s + 12))) found.push(['serving', s]);
    if (k >= 0 && !(found.length && /por envase/.test(n) && /porciones? por envase/.test(n))) found.push(['pack', k]);
    const uniq = found.sort((a, b) => a[1] - b[1]).map((x) => x[0]);
    if (uniq.length >= 2 || (uniq.length === 1 && /^\s*(?:por|per|pour)?\s*(?:100\s*(?:g|ml)|porcion|serving)\s*$/.test(n))) return { cols: uniq, line: raw };
  }
  return { cols: [], line: null };
}

// Porción y porciones por envase
function parseServing(lines) {
  const r = { serving_g: null, serving_name: null, servings_per_pack: null, pack_g: null, unit: 'g' };
  for (const raw of lines) {
    const n = norm(fixDigits(raw));
    if (/porciones? por envase|\d\s*servings? per|servings? per (?:container|package|pack)|raciones por envase|contiene\s+\d|este paquete contiene|portions? par/.test(n) && r.servings_per_pack == null) {
      const m = n.match(/(\d+(?:[.,]\d+)?)\s*(?:servings?|porciones?|raciones?|portions?)\s*(?:per|por|par)/) || n.match(/(?:envase|container|package|pack|contiene|contains)\D{0,18}?(\d+(?:[.,]\d+)?)(?!\s*(?:g|ml|kcal))/);
      if (m) r.servings_per_pack = Number(m[1].replace(',', '.'));
    }
    if (/tam\w{2,4} (?:de (?:la )?)?(?:porcion|racion)|contenido de la porcion|serving size|size|^\s*porcion\b|porcion:|por porcion de|porcion de|1 porcion|racion de|porcion \(/.test(n) && r.serving_g == null) {
      const paren = [...n.matchAll(/\(\s*(?:aprox\.?\s*)?(\d+(?:[.,]\d+)?)\s*(g|ml|gr|9)\b/g)].map((m) => ({ v: Number(m[1].replace(',', '.')), u: m[2] }));
      const plain = [...n.matchAll(/(\d+(?:[.,]\d+)?)\s*(g|ml|gr|9)\b/g)].map((m) => ({ v: Number(m[1].replace(',', '.')), u: m[2] }));
      let pick = paren[0] || plain[0];
      if (!pick) { const g9 = n.match(/\(\s*(\d{2,3})9\s*\)/); if (g9) pick = { v: Number(g9[1]), u: 'g' }; }
      if (pick && pick.v > 0 && pick.v <= 2000) {
        r.serving_g = pick.v; r.unit = pick.u === 'ml' ? 'ml' : 'g';
        const nm = n.match(/(?:size|porcion|racion)[^0-9a-z]*(?:de\s+)?(\d+(?:[.,]\d+)?\s*[a-z]{3,}(?:\s+[a-z]{3,})?)/);
        const nm2 = nm && !/^\d+\s*(?:g|ml|gr)\b/.test(nm[1]) ? nm[1] : null;
        if (nm2 && !/^\d+\s*(porc|serv)/.test(nm2)) r.serving_name = nm2.replace(/\s+(g|ml)$/, '').slice(0, 30);
      }
    }
    if (/contenido neto|net (?:wt|weight|contents?)|peso neto|net content/.test(n) && r.pack_g == null) {
      const m = n.match(/(\d+(?:[.,]\d+)?)\s*(g|ml|gr)\b/); if (m) r.pack_g = Number(m[1].replace(',', '.'));
    }
  }
  return r;
}

const gUnit = (u) => u === 'g' || u === 'g?' || u === 'ml' || u === null;
// Valores de un segmento: devuelve lista de lecturas { v, col } según el tipo de nutriente
function valuesOf(key, text, sodiumIsSalt) {
  const toks = tokens(text).filter((t) => !(t.unit === '%'));
  // "g?" (9 por g): se acepta como g
  for (const t of toks) if (t.unit === 'g?') t.unit = 'g';
  if (key === 'kcal') {
    const kc = toks.filter((t) => t.unit === 'kcal'), kj = toks.filter((t) => t.unit === 'kj');
    const out = [];
    const nu = toks.filter((t) => t.unit === null && t.v >= 20);
    // pares kJ (kcal) por columna
    const n = Math.max(kc.length, kj.length);
    for (let i = 0; i < n; i++) out.push({ kcal: kc[i]?.v ?? null, kj: kj[i]?.v ?? null });
    if (!out.length && nu.length) for (const t of nu.slice(0, 2)) out.push({ kcal: t.v, kj: null, guessed: true });
    return out;
  }
  if (key === 'sodium' || key === 'salt') {
    const m = toks.filter((t) => t.unit === 'mg' || t.unit === 'g' || t.unit === null || t.unit === 'mcg');
    return m.map((t) => ({ v: t.unit === 'g' ? t.v * 1000 : t.unit === null ? (t.v > 20 ? t.v : t.v * 1000) : t.v, noUnit: t.unit === null }));
  }
  const m = toks.filter((t) => gUnit(t.unit) || (t.unit === 'mg' && key === 'sugar' && false));
  const withUnit = m.filter((t) => t.unit === 'g' || t.unit === 'ml');
  const use = withUnit.length ? withUnit : m.filter((t) => t.unit === null);
  return use.map((t) => ({ v: t.v, noUnit: t.unit === null, raw: t.raw, hasDec: t.hasDec, alt: t.unit === null && /^\d+9$/.test(t.raw) ? Math.floor(t.v / 10) : null }));
}

const r1 = (x) => Math.round(x * 10) / 10;
const energyEst = (x) => 4 * x.p + 4 * x.c + 9 * x.f + 2 * (x.fiber || 0);
function coherent(x, tol = 0.2) {
  if (x.kcal == null || x.p == null || x.c == null || x.f == null) return null;
  const e = energyEst(x), lo = 4 * x.p + 4 * x.c + 9 * x.f;
  const hi = Math.max(e, lo + 4 * (x.fiber || 0)) + 3 * (x.sugar || 0) * 0;
  const slack = Math.max(12, tol * x.kcal);
  return x.kcal >= lo * 0.8 - slack && x.kcal <= hi * 1.0 + slack + (x.polyol || 0) * 3 + 0.12 * hi;
}
const plausible = (x, per100) => {
  for (const k of ['p', 'c', 'f', 'fiber', 'sugar']) if (x[k] != null && (x[k] < 0 || x[k] > (per100 ? 100 : 600))) return false;
  if (x.kcal != null && (x.kcal < 0 || x.kcal > (per100 ? 905 : 4000))) return false;
  if (per100 && (x.p || 0) + (x.c || 0) + (x.f || 0) > 105) return false;
  if (x.fiber != null && x.c != null && x.fiber > x.c * 1.02 + 0.5) return false;
  if (x.sugar != null && x.c != null && x.sugar > x.c * 1.05 + 0.6) return false;
  return true;
};

// Intenta arreglar un valor mal leído: una sola corrección (÷10 de un entero de 2 dígitos con punto decimal perdido)
function repair(x) {
  const cand = [];
  for (const k of ['p', 'c', 'f']) {
    if (x[k] != null && x[k] >= 10 && Number.isInteger(x[k]) && x[k] <= 99) cand.push({ ...x, [k]: x[k] / 10, _fix: k });
    if (x[k] != null && x[k] === 0) cand.push({ ...x, [k]: 8, _fix: k }); // 0 leído por 8 (raro, solo si arregla coherencia)
  }
  return cand.filter((c) => coherent(c) === true && plausible(c, false));
}

function resolveKcal(e) {
  if (!e) return { kcal: null, how: null };
  const fromKj = e.kj != null ? e.kj / 4.184 : null;
  if (e.kcal != null && fromKj != null) {
    if (Math.abs(fromKj - e.kcal) <= Math.max(6, 0.06 * e.kcal)) return { kcal: e.kcal, how: 'both' };
    return { kcal: e.kcal, how: 'mismatch', alt: fromKj };
  }
  if (e.kcal != null) return { kcal: e.kcal, how: 'kcal' };
  if (fromKj != null) return { kcal: Math.round(fromKj), how: 'kj' };
  return { kcal: null, how: null };
}

export function parseLabel(text, { hint = {} } = {}) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.slice(0, 300)).filter((l) => l.trim()).slice(0, 200);
  const joined = norm(lines.join(' '));
  const format = /nutrition facts|amount per serving|% daily value|calories|total fat/.test(joined) && !/informacion nutrimental/.test(joined) ? 'us'
    : /informacion nutrimental|nutrimental|hidratos de carbono|contenido energetico|porcion/.test(joined) ? 'mx' : /per 100|pro 100|valeurs|nutrition information|typical values|energy/.test(joined) ? 'eu' : 'unknown';
  const serving = parseServing(lines);
  const hdr = detectColumns(lines);
  if (serving.serving_g == null && hdr.line) { const m = norm(fixDigits(hdr.line)).match(/(?:porcion|racion|serving|portion)[^0-9]{0,22}(\d+(?:[.,]\d+)?)\s*(g|ml|gr|9)\b/) || norm(fixDigits(hdr.line)).match(/per\s+(\d+(?:[.,]\d+)?)\s*(g|ml)\s*(?:serving|portion)/); if (m) serving.serving_g = Number(m[1].replace(',', '.')); }
  if (hint.serving_g && !serving.serving_g) serving.serving_g = hint.serving_g;
  let cols = hdr.cols.filter((c) => c !== 'pack');
  const raw = { per100: {}, serving: {} }, notes = new Set(), fixed = new Set();
  const energyRaw = [];
  const sodiumSalt = {};
  const rows = [];
  for (let i = 0; i < lines.length; i++) for (const seg of segments(lines[i])) rows.push({ ...seg, i });
  // Valor en la línea siguiente cuando el nombre quedó solo (columnas leídas por separado)
  rows.forEach((r, j) => {
    if (!tokens(r.text).length && !rows.some((o) => o !== r && o.i === r.i && o.key !== r.key && false)) {
      const nextLine = lines[r.i + 1];
      if (nextLine && !segments(nextLine).length && tokens(nextLine).length && !/porci|serving|tamano|size/i.test(norm(nextLine))) r.text = nextLine;
    }
    void j;
  });
  for (const r of rows) if (r.key === 'kcal') {
    const tk = tokens(r.text), nl = lines[r.i + 1];
    if (tk.some((t) => t.unit === 'kj') && !tk.some((t) => t.unit === 'kcal') && nl && !segments(nl).length && /kcal|kcai/i.test(nl)) r.text += ` ${nl}`;
    if (!tk.length && nl && /kcal|kj/i.test(nl) && !segments(nl).length) r.text = nl;
  }
  const altMap = new WeakMap();
  if (!cols.length) { // sin encabezado de columnas: si varias filas traen dos valores, se deduce el orden por tamaño
    const two = rows.filter((r) => ['p', 'carb', 'fat'].includes(r.key) && valuesOf(r.key, r.text).length >= 2);
    const ek = rows.find((r) => r.key === 'kcal'), ev = ek ? valuesOf('kcal', ek.text).map((e) => resolveKcal(e).kcal) : [];
    if (two.length >= 2 && ev.length >= 2 && ev[0] && ev[1]) { cols = ev[0] > ev[1] ? ['per100', 'serving'] : ['serving', 'per100']; notes.add('cols_guessed'); }
  }
  const colFor0 = null; void colFor0;
  const colFor = (idx, count) => {
    if (count >= 2 && cols.length >= 2) return cols[idx] || null;
    if (count === 1) {
      if (cols.length === 1) return cols[0];
      if (cols.length >= 2) return cols[0]; // ambiguo: se marcará
      return null;
    }
    return cols[idx] || null;
  };
  const seen = new Set();
  for (const r of rows) {
    if (r.key === 'otherfat' || r.key === 'added_sugar' || r.key === 'satfat') continue;
    if (/^\s*(?:de|of)\b/.test(r.lead) && r.key === 'fat') continue;
    const k = r.key;
    const vals = valuesOf(k, r.text);
    if (!vals.length) continue;
    if (seen.has(`${k}`) && !(k === 'kcal' && !energyRaw.length)) { if (k !== 'sugar' && k !== 'fiber') continue; }
    if (k === 'sugar' && seen.has('sugar')) continue;
    seen.add(k);
    if (k === 'kcal') { energyRaw.push(...vals); continue; }
    const key = k === 'carb' ? 'c' : k === 'fat' ? 'f' : k === 'sodium' ? 'sodium_mg' : k === 'salt' ? 'salt' : k === 'sugar' ? 'sugar' : k;
    vals.forEach((v, idx) => {
      const col = colFor(idx, vals.length);
      let val = v.v;
      if (key === 'salt') val = (v.v / 1000) * 400; // sal g → sodio mg (≈ 40 %)
      const target = col === 'serving' ? raw.serving : col === 'per100' ? raw.per100 : (raw.unk ||= {});
      if (idx < 2 && target[key] == null) { target[key] = Math.round(val * 100) / 100; if (v.alt != null) { const a = altMap.get(target) || {}; a[key] = v.alt; altMap.set(target, a); } }
      if (v.noUnit) notes.add(`unitless:${key}`);
      if (col === null && vals.length === 1) notes.add(`nocol:${key}`);
    });
    if (vals.length === 1 && cols.length >= 2) notes.add('ambiguous_col');
  }
  // Energía por columna
  const eRes = energyRaw.map(resolveKcal);
  eRes.forEach((e, idx) => {
    const col = colFor(idx, eRes.length);
    if (e.kcal == null) return;
    const target = col === 'serving' ? raw.serving : col === 'per100' ? raw.per100 : (raw.unk ||= {});
    if (target.kcal == null) target.kcal = Math.round(e.kcal);
    if (e.how === 'mismatch') notes.add('kj_mismatch');
    if (e.how === 'kj') notes.add('kj_only');
  });
  if (!energyRaw.length) { // "108 kcal" suelto
    const m = joined.match(/(\d{2,4})\s*kcal/) || joined.match(/calorias?\s*(\d{2,4})/);
    if (m) { (raw.unk ||= {}).kcal = Number(m[1]); }
  }
  // Columna desconocida: decide con la porción (valor chico/grande) o con el formato
  const unk = raw.unk; delete raw.unk;
  if (unk) {
    const place = cols.includes('per100') && !cols.includes('serving') ? 'per100' : cols.includes('serving') && !cols.includes('per100') ? 'serving' : format === 'us' ? 'serving' : serving.serving_g && serving.serving_g !== 100 && /por porcion|per serving|amount per serving/.test(joined) ? 'serving' : /100\s*(g|ml)/.test(joined) ? 'per100' : serving.serving_g ? 'serving' : 'per100';
    const t = raw[place]; for (const [k, v] of Object.entries(unk)) if (t[k] == null) t[k] = v; if (altMap.get(unk)) altMap.set(t, { ...(altMap.get(t) || {}), ...altMap.get(unk) });
    if (!cols.length) notes.add('no_header');
  }
  // Si dos columnas pero el orden del encabezado no cuadra con la porción: reordenar por magnitud
  if (serving.serving_g && Math.abs(serving.serving_g - 100) > 5) {
    const a = raw.per100.kcal, b = raw.serving.kcal;
    if (a != null && b != null) { const ratio = b / a, expect = serving.serving_g / 100; if (Math.abs(ratio - expect) > 0.35 * Math.max(expect, 1) && Math.abs(1 / ratio - expect) < 0.35 * Math.max(expect, 1)) { [raw.per100, raw.serving] = [raw.serving, raw.per100]; notes.add('swapped_cols'); } }
  }
  // Derivar el lado que falta con el tamaño de porción
  const sg = serving.serving_g;
  const derive = (from, to, k) => { for (const f of FIELDS) if (from[f] != null && to[f] == null) to[f] = Math.round(from[f] * k * 100) / 100; };
  const derivedFrom = {};
  if (sg) {
    if (Object.keys(raw.serving).length && !Object.keys(raw.per100).length) { derive(raw.serving, raw.per100, 100 / sg); derivedFrom.per100 = 'serving'; }
    else if (Object.keys(raw.per100).length && !Object.keys(raw.serving).length) { derive(raw.per100, raw.serving, sg / 100); derivedFrom.serving = 'per100'; }
  } else if (Object.keys(raw.serving).length && !Object.keys(raw.per100).length) notes.add('no_serving_g');
  // Coherencia y reparaciones (por columna)
  const doubt = new Set(), conf = {};
  const finalize = (x, per100, label) => {
    let cur = { ...x };
    const c = coherent(cur);
    if (c === false || !plausible(cur, per100)) {
      const alts = altMap.get(x) || {}, ak = Object.keys(alts);
      let hit = null;
      for (let mask = 1; mask < 1 << ak.length && !hit; mask++) {
        const t = { ...cur }; ak.forEach((k, i) => { if (mask & (1 << i)) t[k] = alts[k]; });
        if (coherent(t) === true && plausible(t, per100)) hit = { t, keys: ak.filter((k, i) => mask & (1 << i)) };
      }
      if (hit) { cur = hit.t; hit.keys.forEach((k) => doubt.add(`${label}.${k}`)); return cur; }
      const fixes = repair(cur);
      if (fixes.length === 1) { const f = fixes[0]; fixed.add(`${label}.${f._fix}`); cur = { ...f }; delete cur._fix; doubt.add(`${label}.${f._fix}`); }
      else {
        for (const k of MAIN) doubt.add(`${label}.${k}`);
        const base = (cur.kcal != null && cur.kcal > 0);
        void base;
      }
    }
    return cur;
  };
  const out = { per100: derivedFrom.per100 ? raw.per100 : finalize(raw.per100, true, 'per100'), serving: derivedFrom.serving ? raw.serving : finalize(raw.serving, false, 'serving') };
  if (derivedFrom.per100) out.per100 = { ...out.per100 }; // la derivación ya se hizo antes de reparar; se re-deriva abajo
  if (sg) {
    if (derivedFrom.per100) { out.per100 = {}; derive(out.serving, out.per100, 100 / sg); }
    if (derivedFrom.serving) { out.serving = {}; derive(out.per100, out.serving, sg / 100); }
    // ambos presentes: verificar que sean proporcionales; si no, dudoso
    if (!derivedFrom.per100 && !derivedFrom.serving && out.per100.kcal && out.serving.kcal) {
      const ratio = out.serving.kcal / out.per100.kcal, expect = sg / 100;
      if (Math.abs(ratio - expect) > 0.2 * expect + 0.05) { notes.add('serving_mismatch'); doubt.add('serving_g'); }
    }
  }
  // Confianza por campo (sobre per100 si existe)
  const best = Object.keys(out.per100).length ? out.per100 : out.serving;
  const bestLabel0 = Object.keys(out.per100).length ? 'per100' : 'serving';
  const bestLabel = derivedFrom[bestLabel0] ? (bestLabel0 === 'per100' ? 'serving' : 'per100') : bestLabel0;
  const confidence = {};
  for (const f of FIELDS) {
    if (best[f] == null) continue;
    let c = 0.9;
    if (doubt.has(`${bestLabel}.${f}`) || (MAIN.includes(f) && [...doubt].some((d) => d.startsWith(bestLabel) && MAIN.some((m) => d.endsWith(`.${m}`))))) c = 0.35;
    if (notes.has(`unitless:${f}`)) c = Math.min(c, 0.6);
    if (f === 'kcal' && (notes.has('kj_only') || notes.has('kj_mismatch'))) c = Math.min(c, 0.55);
    if (notes.has('ambiguous_col')) c = Math.min(c, 0.5);
    if (notes.has('cols_guessed')) c = Math.min(c, 0.6);
    if (notes.has('no_header') && Object.keys(out.serving).length && Object.keys(out.per100).length) c = Math.min(c, 0.7);
    confidence[f] = c;
  }
  confidence.serving_g = sg ? (doubt.has('serving_g') ? 0.35 : 0.85) : 0;
  const missing = MAIN.filter((f) => best[f] == null);
  const doubtful = FIELDS.filter((f) => confidence[f] != null && confidence[f] < 0.7);
  if (doubt.has('serving_g') || !sg) doubtful.push('serving_g');
  for (const f of missing) if (!doubtful.includes(f)) doubtful.push(f);
  // Sal → sodio: reportar el campo de sal como sodio
  if (out.per100.salt != null) { out.per100.sodium_mg ??= Math.round(out.per100.salt); }
  delete out.per100.salt; delete out.serving.salt;
  if (Number.isFinite(sg) && sg > 0 && out.per100.kcal != null && out.serving.kcal == null) { /* derivado arriba */ }
  const ok = best.kcal != null && best.p != null && best.c != null && best.f != null;
  return {
    ok, format, per100: out.per100, serving: out.serving, serving_g: sg || null, serving_name: serving.serving_name, servings_per_pack: serving.servings_per_pack,
    pack_g: serving.pack_g, unit: serving.unit, confidence, doubtful: [...new Set(doubtful)], missing, notes: [...notes], columns: cols,
  };
}

export const round1 = r1;
// Convierte el resultado a los campos "por 100 g" listos para user_foods (null si falta lo esencial)
export function toPer100(res) {
  const x = Object.keys(res.per100).length ? res.per100 : null;
  return x;
}
