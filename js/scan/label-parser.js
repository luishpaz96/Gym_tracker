// Parser de etiquetas nutrimentales (puro, sin DOM). Entrada: texto de OCR. Salida: valores por 100 g y por porción
// con confianza por campo y lista de campos dudosos. Todo texto del OCR es dato: aquí solo se extraen números.
import { solveColumn, crossFix } from './label-solve.js';
export const FIELDS = ['kcal', 'p', 'c', 'f', 'fiber', 'sugar', 'sodium_mg'];
const MAIN = ['kcal', 'p', 'c', 'f'];

const strip = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '');
const norm = (s) => strip(s).toLowerCase().replace(/[|¦_~]/g, ' ').replace(/\s+/g, ' ').trim()
  .replace(/\b(por|per|pour) ?1009\b/g, '$1 100 g').replace(/\b(por|per|pour) 100 [9yq]\b/g, '$1 100 g').replace(/\b(por|per|pour) 100 m[1i]\b/g, '$1 100 ml'); // encabezado "Por 100 g" mal leído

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
  const t = fixDigits(text.replace(/(?<![A-Za-z0-9])[Oo](?=\s*(?:g|mg|m9|9)(?![A-Za-z]))/g, '0').replace(/(?<![\d.,])(\d{1,2})\s(\d{3})(?=\s*(?:kj|kcal|mg|k\]))/gi, '$1$2').replace(/(\d)\s*[,]\s*(\d)/g, '$1,$2').replace(/(\d)\s+([.,])\s*(\d)/g, '$1$2$3'));
  const re = /(\d+(?:[.,]\d+)?)\s*(kcal|kcai|kca1|keal|kca|kj|k\]|mcg|µg|ug|mg|m9|ml|g|(?:9|q)(?![.,]?\d)|%|)(?![a-z])/gi;
  let m;
  while ((m = re.exec(t))) {
    let u = m[2].toLowerCase();
    if (u === 'kcai' || u === 'kca1' || u === 'kca' || u === 'keal') u = 'kcal';
    if (u === 'k]') u = 'kj';
    if (u === 'm9') u = 'mg';
    if (u === '9' || u === 'q') u = 'g?'; // "g" leída como 9: solo se acepta si el contexto lo confirma
    if (u === 'ug' || u === 'µg') u = 'mcg';
    let raw = m[1];
    if (!u && /^0[89]$/.test(raw)) { raw = '0'; u = 'g?'; } // "0 g" leído como "09"
    let v = Number(raw.replace(',', '.'));
    if ((u === 'kj' || u === 'kcal' || u === 'mg') && /^\d{1,2}[.,]\d{3}$/.test(raw)) v = Number(raw.replace(/[.,]/, ''));
    const lt = /(?:<|less than|menos de|menor que)\s*$/i.test(t.slice(Math.max(0, m.index - 12), m.index));
    if (lt && v <= 1) v = 0.5;
    out.push({ lt, v, raw, unit: u || null, idx: m.index, end: m.index + m[0].length, hasDec: /[.,]/.test(raw) });
  }
  return out;
}

const KEYS = [
  ['calfat', /calories from fat|calorias de grasa|calorias de la grasa|fat cal\w*\.?|cal\.? from fat|calories fr\.? fat/],
  ['polyol', /sugar alcohols?|polyols?|polioles|alcoholes? de azucar|sugar alc\.?/],
  ['added_sugar', /azucares? (?:anadidos?|adicionados?|agregados?)|added sugars?|zuckerzusatz/],
  ['satfat', /grasas? saturadas?|saturated fat|sat\.? fat|saturates?|saturadas?|acidos grasos saturados/],
  ['otherfat', /grasas? trans|trans fat|monoinsaturad\w*|poliinsaturad\w*|monounsaturated|polyunsaturated|grasas? monoinsat\w*|grasas? poliinsat\w*/],
  ['sugar', /azucares(?: totales)?|azucar(?:es)?|total sugars?|sugars?|zucker|sucres/],
  ['fat', /grasas? totales?|grasa total|lipidos(?: \(grasas\))?(?: totales)?|total fat|materias? grasas?|matieres? grasses|fett|grasas?|fat/],
  ['carb', /hidratos? de carbono(?: disponibles?)?|carbohidratos?(?: totales?| disponibles?)?|total carbohydrates?|total carb\.?|carbohydrates?|carbs|carb\.?|glucidos|glucides|kohlenhydrate|hidratos|\bcarbono\b/],
  ['p', /proteinas?|proteins?|eiweiss|proteines|proteina/],
  ['fiber', /fibra(?: dietetica| dietaria| alimentaria)?|dietary fib(?:er|re)|fib(?:er|re)|ballaststoffe|fibres?/],
  ['sodium', /sodio|sodium|natrium/],
  ['salt', /\bsal\b|\bsalt\b|\bsel\b/],
  ['kcal', /contenido energetico|valor energetico|\benergetico\b|energia|energy|energie|calorias|calories|calorie|kilocalorias/],
];
const KEY_RE = new RegExp(`(${KEYS.map(([, r]) => `(?:${r.source})`).join('|')})`, 'g');
function keyOf(label) {
  for (const [k, r] of KEYS) if (new RegExp(`^(?:${r.source})$`).test(label)) return k;
  for (const [k, r] of KEYS) if (r.test(label)) return k;
  return null;
}

// Divide el texto en segmentos { key, text } (un nutriente y lo que le sigue hasta el siguiente nutriente)
function segments(line) {
  const n = norm(line).replace(/incl(?:udes?|\.)?\s+[\d.,]+\s*g\s+added/g, 'added');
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
    if (/tamano|serving size|serv\. size|porciones? por|\bservings per\b|\d\s*servings? per|raciones por|contenido (?:neto|de la porcion)/.test(n)) continue;
    const found = [];
    const p = n.search(/(?:por|per|pour)?\s*100\s*(?:g|ml|gr|9)\b/);
    const s = n.search(/each\b[^|]{0,40}\bcontains?|per \d+\s*(?:g|ml)\s*(?:serving|portion)|per (?:\d+ )?(?:\d\/)?\d*\s*(?:cup|taza|piece|pieza|bar|barra|bottle|botella|can|lata)s?\b|por porcion|por racion|per serving|per portion|por pieza|porcion|serving|racion/);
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
    const KW = /tam\w{2,4} (?:de (?:la )?)?(?:porcion|racion)|contenido de la porcion|serving size|serv\. size|\bsize\b|^\s*porcion\b|porcion:|por porcion de|porcion de|1 porcion|racion de|porcion \(|\beach\b[^|]{0,40}\bcontains?/;
    const km = r.serving_g == null ? KW.exec(n) : null;
    if (km) {
      const each = /^each\b/.test(km[0]);
      let seg = each ? n.slice(km.index, km.index + 70) : n.slice(km.index, km.index + 60);
      { const kr = new RegExp(KEY_RE.source, 'g'); kr.lastIndex = km[0].length; const nk = kr.exec(seg); if (nk && nk[0]) seg = seg.slice(0, nk.index); } // la porción termina donde empieza otro nutriente
      const paren = [...seg.matchAll(/\(\s*(?:aprox\.?\s*|typically\s*|approx\.?\s*)?(\d+(?:[.,]\d+)?)\s*(g|ml|gr|9|8)\s*\)/g)].map((m) => ({ v: Number(m[1].replace(',', '.')), u: m[2] }));
      const plain = [...seg.matchAll(/(\d+(?:[.,]\d+)?)\s*(g|ml|gr|9)\b/g)].map((m) => ({ v: Number(m[1].replace(',', '.')), u: m[2] }));
      let pick = paren[0] || plain[0];
      if (!pick) { const g3 = seg.match(/(?:size|porcion|racion)[^0-9a-z]*(?:de\s+)?(\d{2,3})[98]\b(?!\s*(?:g|ml))/); if (g3) { pick = { v: Number(g3[1]), u: 'g' }; r.glyph = true; } }
      if (!pick) { const g9 = seg.match(/\(\s*(\d{2,3})9\s*\)/); if (g9) pick = { v: Number(g9[1]), u: 'g' }; }
      if (pick && pick.v > 0 && pick.v <= 2000) {
        r.serving_g = pick.v; r.unit = pick.u === 'ml' ? 'ml' : 'g';
        const nm = seg.match(/(?:size|porcion|racion)[^0-9a-z]*(?:de\s+)?(\d+(?:[.,]\d+)?\s*[a-z]{3,}(?:\s+[a-z]{3,})?)/);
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
    const nu = toks.filter((t) => t.unit === null && t.v >= 1);
    if (kj.length === 1 && kc.length === 1) { // energía partida en columnas: "1 703 kJ (407 126 kcal / kcal)" → 407 (por 100 g) y 126 (por porción)
      const m = nu.find((t) => t !== kc[0] && Math.abs(t.v - kj[0].v / 4.184) <= Math.max(8, 0.05 * t.v));
      if (m && m.idx < kc[0].idx) return [{ kcal: m.v, kj: kj[0].v }, { kcal: kc[0].v, kj: null }];
    }
    if (kj.length && !kc.length) { // "1803 kJ / 431 kcal" con la unidad de kcal mal leída: número sin unidad ≈ kJ/4.184
      const m = nu.find((t) => Math.abs(t.v - kj[0].v / 4.184) <= Math.max(8, 0.07 * t.v));
      if (m) kc.push(m);
    }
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
  const use = m;
  return use.map((t, i) => ({ glyph: i > 0 && t.unit === null && /^[6-9]$/.test(t.raw) && use[i - 1].unit === null && use[i - 1].end <= t.idx + 1, v: t.v, noUnit: t.unit === null, raw: t.raw, hasDec: t.hasDec, lt: t.lt }));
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
  if (e.kcal != null && e.kj != null && e.kcal > e.kj) e = { kcal: e.kj, kj: e.kcal, swapped: true };
  if (e.kcal != null && e.kj == null && e.kcal > 905 && !e.guessed) e = { kcal: null, kj: e.kcal, big: true }; // "kcal" > 905 por 100 g no existe: son kJ
  const fromKj = e.kj != null ? e.kj / 4.184 : null;
  if (e.kcal != null && fromKj != null) {
    if (Math.abs(fromKj - e.kcal) <= Math.max(6, 0.06 * e.kcal)) return { kcal: e.kcal, how: 'both' };
    return { kcal: e.kcal, how: 'mismatch', alt: fromKj };
  }
  if (e.kcal != null) return { kcal: e.kcal, how: 'kcal' };
  if (fromKj != null) return { kcal: Math.round(fromKj), how: 'kj' };
  return { kcal: null, how: null };
}

function parseOnce(text, { hint = {} } = {}) {
  let lines = String(text || '').split(/\r?\n/).map((l) => l.slice(0, 1500)).filter((l) => l.trim()).slice(0, 200);
  { const cut = lines.findIndex((l) => /percent daily values?|daily values? (?:are|may)|2,? ?000 calorie|calories:?\s*2,? ?000|valores? diarios? (?:se basan|porcentaje)/i.test(l)); if (cut > 2) lines = lines.slice(0, cut); }
  lines = lines.filter((l) => !/\bless than\b.*\d+\s*(?:g|mg)\b.*\d+\s*(?:g|mg)\b/i.test(l));
  const joined = norm(lines.join(' '));
  const format = /nutrition facts|amount per serving|% daily value|calories|total fat/.test(joined) && !/informacion nutrimental/.test(joined) ? 'us'
    : /informacion nutrimental|nutrimental|hidratos de carbono|contenido energetico|porcion/.test(joined) ? 'mx' : /per 100|pro 100|valeurs|nutrition information|typical values|energy/.test(joined) ? 'eu' : 'unknown';
  { // etiqueta partida alrededor de los valores: "lo 2301 kJ (550 kcal)" + "energético"
    for (let i = 0; i + 1 < lines.length; i++) {
      if (!segments(lines[i]).length && !/\b(?:por|per|pour)\b|tamano|porcion|serving|size/.test(norm(lines[i])) && tokens(lines[i]).filter((t) => t.unit).length && !/\d/.test(lines[i + 1]) && segments(lines[i + 1]).length === 1 && norm(lines[i + 1]).split(' ').length <= 3) { lines[i + 1] = `${lines[i + 1]} ${lines[i].replace(/^[a-zA-Z]{1,4}\s+(?=\d)/, '')}`; lines[i] = ''; }
    }
    lines = lines.filter((l) => l.trim());
  }
  const serving = parseServing(lines);
  const hdr = detectColumns(lines);
  if (serving.serving_g == null && hdr.line) { const m = norm(fixDigits(hdr.line)).match(/(?:porcion|racion|serving|portion)[^0-9]{0,22}(\d+(?:[.,]\d+)?)\s*(g|ml|gr|9)\b/) || norm(fixDigits(hdr.line)).match(/per\s+(\d+(?:[.,]\d+)?)\s*(g|ml)\s*(?:serving|portion)/); if (m) serving.serving_g = Number(m[1].replace(',', '.')); }
  if (hint.serving_g && !serving.serving_g) serving.serving_g = hint.serving_g;
  let cols = hdr.cols;
  const raw = { per100: {}, serving: {} }, notes = new Set(), fixed = new Set();
  const energyRaw = [], forcedEnergy = [];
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
  { // líneas con solo números (columna leída aparte) → renglones de nutriente que se quedaron sin valores
    const used = new Set(rows.filter((r) => tokens(r.text).length).map((r) => r.i));
    rows.forEach((r) => { if (tokens(r.text).length && lines[r.i + 1] && r.text === lines[r.i + 1]) used.add(r.i + 1); });
    const orphan = lines.map((l, i) => ({ l, i })).filter(({ l, i }) => !used.has(i) && !segments(l).length && tokens(l).some((t) => t.unit || t.hasDec) && norm(l.replace(/[\d.,%()|]+|\b(?:kcal|kj|mg|g|ml|9|8)\b/gi, '')).replace(/[^a-z]/g, '').length <= 2);
    const empty = rows.filter((r) => !tokens(r.text).length && !rows.some((o) => o !== r && o.i === r.i && tokens(o.text).length) && ['p', 'carb', 'fat', 'fiber', 'sugar', 'sodium'].includes(r.key));
    if (orphan.length && empty.length && orphan.length <= empty.length + 1) { empty.forEach((r, k) => { if (orphan[k]) r.text = orphan[k].l; }); notes.add('orphan_values'); }
  }
  for (const r of rows) if (r.key === 'kcal') {
    const tk = tokens(r.text), nl = lines[r.i + 1];
    if (tk.some((t) => t.unit === 'kj') && !tk.some((t) => t.unit === 'kcal') && nl && !segments(nl).length && /kcal|kcai/i.test(nl)) r.text += ` ${nl}`;
    if (!tk.length && nl && /kcal|kj/i.test(nl) && !segments(nl).length) r.text = nl;
  }
  const tokMap = new WeakMap();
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
    if (['otherfat', 'added_sugar', 'satfat', 'calfat', 'polyol'].includes(r.key)) continue;
    if (/^\s*(?:de|of)\b/.test(r.lead) && r.key === 'fat') continue;
    const k = r.key;
    { // "Contenido energético por porción 138 kcal": la propia fila dice de qué columna es
      const fm = r.text.match(/^\s*[:\-]?\s*(por envase|por paquete|per container|per pack|por porcion|por racion|per serving|por 100\s*(?:g|ml))\b\s*[:\-]?/);
      if (fm) {
        const fcol = /envase|paquete|container|pack/.test(fm[1]) ? 'pack' : /100/.test(fm[1]) ? 'per100' : 'serving';
        if (fcol === 'pack') continue;
        const fv = valuesOf(k, r.text.slice(fm[0].length));
        if (!fv.length) continue;
        const tg = fcol === 'serving' ? raw.serving : raw.per100;
        if (k === 'kcal') { forcedEnergy.push({ col: fcol, e: resolveKcal(fv[0]) }); continue; }
        const key2 = k === 'carb' ? 'c' : k === 'fat' ? 'f' : k === 'sodium' ? 'sodium_mg' : k;
        if (tg[key2] == null && !['salt'].includes(key2)) { tg[key2] = Math.round(fv[0].v * 100) / 100; if (['p', 'c', 'f', 'fiber', 'sugar'].includes(key2)) { const a = tokMap.get(tg) || {}; a[key2] = fv[0]; tokMap.set(tg, a); } }
        continue;
      }
    }
    let vals = valuesOf(k, r.text);
    { const keep = vals.filter((v) => !v.glyph); if ((cols.length < 2 || format === 'us' || keep.length >= cols.length) && keep.length) vals = keep; }
    if (!vals.length) continue;
    if (seen.has(`${k}`) && !(k === 'kcal' && !energyRaw.length)) { if (k !== 'sugar' && k !== 'fiber') continue; }
    if (k === 'sugar' && seen.has('sugar')) continue;
    seen.add(k);
    if (k === 'kcal') { energyRaw.push(...vals); continue; }
    const key = k === 'carb' ? 'c' : k === 'fat' ? 'f' : k === 'sodium' ? 'sodium_mg' : k === 'salt' ? 'salt' : k === 'sugar' ? 'sugar' : k;
    if (vals.length >= 2 && !cols.length && ['p', 'c', 'f'].includes(key)) notes.add('multi_nohdr');
    vals.forEach((v, idx) => {
      const col = colFor(idx, vals.length);
      let val = v.v;
      if (key === 'salt') val = (v.v / 1000) * 400; // sal g → sodio mg (≈ 40 %)
      const target = col === 'serving' ? raw.serving : col === 'per100' ? raw.per100 : col === 'pack' ? (raw.pack ||= {}) : (raw.unk ||= {});
      if (idx < 3 && (col || idx < 2) && target[key] == null) { target[key] = Math.round(val * 100) / 100; if (['p', 'c', 'f', 'fiber', 'sugar'].includes(key)) { const a = tokMap.get(target) || {}; a[key] = v; tokMap.set(target, a); } }
      if (v.noUnit) notes.add(`unitless:${key}`);
      if (v.lt) notes.add(`lt:${key}`);
      if (col === null && vals.length === 1) notes.add(`nocol:${key}`);
    });
    if (vals.length === 1 && cols.length >= 2) notes.add('ambiguous_col');
  }
  // Energía por columna
  const eRes = energyRaw.map(resolveKcal);
  eRes.forEach((e, idx) => {
    const col = colFor(idx, eRes.length);
    if (e.kcal == null) return;
    const target = col === 'serving' ? raw.serving : col === 'per100' ? raw.per100 : col === 'pack' ? (raw.pack ||= {}) : (raw.unk ||= {});
    if (target.kcal == null) target.kcal = Math.round(e.kcal);
    if (e.how === 'mismatch') notes.add('kj_mismatch');
    if (e.how === 'kj') notes.add('kj_only');
  });
  for (const fe of forcedEnergy) { const tg = fe.col === 'serving' ? raw.serving : raw.per100; if (fe.e.kcal != null && tg.kcal == null && !(energyRaw.length === 0 && false)) tg.kcal = Math.round(fe.e.kcal); }
  if (!energyRaw.length && !forcedEnergy.length) { // "108 kcal" suelto
    const m = joined.match(/(\d{2,4})\s*kcal/) || joined.match(/calorias?\s*(\d{2,4})/);
    if (m) { (raw.unk ||= {}).kcal = Number(m[1]); }
  }
  // Columna desconocida: decide con la porción (valor chico/grande) o con el formato
  const unk = raw.unk; delete raw.unk;
  if (unk) {
    const per100Txt = /(?:por|per|pour)\s*100\s*(?:g|ml|gr|9)|\b100\s*(?:g|ml)\b\s*(?:por|per)?/.test(joined.replace(/(?:porcion|serving size|racion)[^0-9]{0,20}100\s*(?:g|ml)/g, ''));
    const servTxt = /tam\w{2,4} (?:de (?:la )?)?(?:porcion|racion)|serving size|por porcion|per serving|amount per serving|porcion:|contenido de la porcion|1 porcion|1 pieza|1 barra/.test(joined);
    const tk0 = tokMap.get(unk) || {}, adj = (k) => { const t = tk0[k]; return t && t.noUnit && /\d[89]$/.test(String(t.raw)) && t.v >= 10 ? Math.floor(t.v / 10) : (unk[k] || 0); };
    const spSum = adj('p') + adj('c') + adj('f');
    const pieceCue = /\d\s*(?:pieza|piezas|pza|galleta|galletas|barra|barras|rebanada|rebanadas|taza|tazas|lata|botella|paquete|sobre|scoop|cucharada|cucharadita|vaso)\b|aprox|serving size/.test(joined);
    const nomDefault = format === 'mx' && !cols.length && spSum <= 100 && !pieceCue && !/\bpor porcion\b|\bpor racion\b|\bper serving\b/.test(joined);
    if (nomDefault) notes.add('assumed_per100');
    const place = nomDefault ? 'per100' : cols.includes('per100') && !cols.includes('serving') ? 'per100' : cols.includes('serving') && !cols.includes('per100') ? 'serving' : format === 'us' ? 'serving' : servTxt && !per100Txt ? 'serving' : per100Txt ? 'per100' : serving.serving_g ? 'serving' : 'per100';
    const t = raw[place]; for (const [k, v] of Object.entries(unk)) if (t[k] == null) t[k] = v; if (tokMap.get(unk)) tokMap.set(t, { ...(tokMap.get(t) || {}), ...tokMap.get(unk) });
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
  const solved = {};
  const allTok = [...[raw.per100, raw.serving].flatMap((t) => Object.values(tokMap.get(t) || {})), ...Object.values(tokMap.get(raw.unk || {}) || {})].filter((t) => t.v >= 1);
  const decRich = allTok.length >= 4 && allTok.filter((t) => /[.,]/.test(String(t.raw))).length / allTok.length >= 0.6;
  const finalize = (x, per100, label) => {
    const toks = tokMap.get(x) || {};
    if (!Object.keys(toks).length) return { ...x };
    const sol = solveColumn(toks, x.kcal, per100, { decRich }); solved[label] = sol;
    const cur = { ...x, ...sol.values };
    for (const k of sol.changed) doubt.add(`${label}.${k.replace('amb:', '')}`);
    if (sol.ambiguous || sol.energyBad) for (const k of MAIN) doubt.add(`${label}.${k}`);
    return cur;
  };
  const out = { per100: derivedFrom.per100 ? raw.per100 : finalize(raw.per100, true, 'per100'), serving: derivedFrom.serving ? raw.serving : finalize(raw.serving, false, 'serving') };
  if (solved.per100 && solved.serving && sg) {
    const fl = crossFix(solved.per100, solved.serving, sg, decRich);
    for (const f of fl) { const k = f.replace('mismatch:', ''); doubt.add(`per100.${k}`); doubt.add(`serving.${k}`); }
    for (const f of ['p', 'c', 'f', 'fiber', 'sugar']) { if (solved.per100.values[f] != null) out.per100[f] = solved.per100.values[f]; if (solved.serving.values[f] != null) out.serving[f] = solved.serving.values[f]; }
  }
  if (sg) {
    if (derivedFrom.per100) { out.per100 = {}; derive(out.serving, out.per100, 100 / sg); }
    if (derivedFrom.serving) { out.serving = {}; derive(out.per100, out.serving, sg / 100); }
    // ambos presentes: verificar que sean proporcionales; si no, dudoso
    if (!derivedFrom.per100 && !derivedFrom.serving && out.per100.kcal && out.serving.kcal) {
      const ratio = out.serving.kcal / out.per100.kcal, expect = sg / 100;
      if (Math.abs(ratio - expect) > 0.1 * expect + 0.03) { notes.add('serving_mismatch'); doubt.add('serving_g'); }
    }
  }
  // Confianza por campo (sobre per100 si existe)
  const best = Object.keys(out.per100).length ? out.per100 : out.serving;
  const bestLabel0 = Object.keys(out.per100).length ? 'per100' : 'serving';
  const bestLabel = derivedFrom[bestLabel0] ? (bestLabel0 === 'per100' ? 'serving' : 'per100') : bestLabel0;
  // Coherencia de la etiqueta completa: kcal vs 4p+4c+9f (±15 %); si no cuadra se marcan kcal y macros
  if (coherent(best, 0.15) === false) for (const m of MAIN) doubt.add(`${bestLabel}.${m}`);
  const mainDoubt = MAIN.some((m) => doubt.has(`${bestLabel}.${m}`));
  const scaleDoubt = ['ambiguous_col', 'cols_guessed', 'serving_mismatch', 'swapped_cols', 'multi_nohdr', 'assumed_per100', 'kj_mismatch'].some((n) => notes.has(n)) || doubt.has('serving_g');
  const confidence = {};
  for (const f of FIELDS) {
    if (best[f] == null) continue;
    let c = 0.9;
    if (doubt.has(`${bestLabel}.${f}`) || (MAIN.includes(f) && [...doubt].some((d) => d.startsWith(bestLabel) && MAIN.some((m) => d.endsWith(`.${m}`))))) c = 0.35;
    if (notes.has(`unitless:${f}`) || notes.has(`lt:${f}`)) c = Math.min(c, 0.6);
    if (f === 'kcal' && (notes.has('kj_only') || notes.has('kj_mismatch'))) c = Math.min(c, 0.55);
    if (notes.has('ambiguous_col')) c = Math.min(c, 0.5);
    if (notes.has('assumed_per100') && MAIN.includes(f)) c = Math.min(c, 0.6);
    if (notes.has('cols_guessed')) c = Math.min(c, 0.6);
    if (notes.has('no_header') && Object.keys(out.serving).length && Object.keys(out.per100).length) c = Math.min(c, 0.7);
    if (mainDoubt || scaleDoubt) c = Math.min(c, 0.35); // todo lo que salió de la misma columna/escala se marca igual: fibra, azúcar y sodio incluidos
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

const quality = (r) => MAIN.filter((f) => (Object.keys(r.per100).length ? r.per100 : r.serving)[f] != null).length;
// Texto en párrafo corrido (o renglones cortados en cualquier punto): si el análisis por líneas queda incompleto, se reintenta con todo en una línea.
export function parseLabel(text, opts = {}) {
  const a = parseOnce(text, opts);
  if (a.ok && a.doubtful.length === 0) return a;
  const flat = String(text || '').replace(/\s*\r?\n\s*/g, ' ');
  if (flat === String(text || '')) return a;
  const b = parseOnce(flat, opts);
  return quality(b) > quality(a) || (quality(b) === quality(a) && b.doubtful.length < a.doubtful.length && b.columns.length >= a.columns.length) ? b : a;
}
