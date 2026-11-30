// Cliente de Open Food Facts + mapeo a alimentos del usuario. Todo lo que llega de la API es dato no confiable:
// números validados y acotados, textos recortados y sin caracteres de control (siempre se muestran con textContent).
export const OFF_HOST = 'https://world.openfoodfacts.org';
export const OFF_FIELDS = 'product_name,product_name_es,brands,serving_size,serving_quantity,nutriments,image_front_small_url';
export const offUrl = (code) => `${OFF_HOST}/api/v2/product/${code}.json?fields=${OFF_FIELDS}`;
export const validBarcode = (c) => /^\d{8,14}$/.test(String(c));

const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const num = (v) => { if (v === '' || v === null || v === undefined || typeof v === 'boolean') return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const round1 = (x) => Math.round(x * 10) / 10;
const inRange = (v, lo, hi) => v != null && v >= lo && v <= hi;

// Valores por 100 g desde nutriments. Si faltan, se derivan de los valores por porción (serving_quantity).
export function mapNutriments(n, servingG) {
  n = n && typeof n === 'object' ? n : {};
  const per100 = {}, derived = new Set();
  const get = (k, hi) => { let v = num(n[`${k}_100g`]); if (v == null && servingG > 0) { const s = num(n[`${k}_serving`]); if (s != null) { v = (s * 100) / servingG; derived.add(k); } } return inRange(v, 0, hi) ? v : null; };
  let kcal = num(n['energy-kcal_100g']);
  if (kcal == null) { const kj = num(n['energy_100g']) ?? num(n['energy-kj_100g']); if (kj != null) { kcal = kj / 4.184; derived.add('kcal'); } }
  if (kcal == null && servingG > 0) { const s = num(n['energy-kcal_serving']) ?? (num(n['energy-kj_serving']) != null ? num(n['energy-kj_serving']) / 4.184 : null); if (s != null) { kcal = (s * 100) / servingG; derived.add('kcal'); } }
  per100.kcal = inRange(kcal, 0, 900) ? Math.round(kcal) : null;
  per100.p = get('proteins', 100); per100.c = get('carbohydrates', 100); per100.f = get('fat', 100); per100.fiber = get('fiber', 100); per100.sugar = get('sugars', 100);
  let sod = num(n.sodium_100g); // g por 100 g → mg
  if (sod == null) { const salt = num(n.salt_100g); if (salt != null) sod = salt / 2.5; }
  per100.sodium_mg = sod != null && sod >= 0 && sod <= 40 ? Math.round(sod * 1000) : null;
  for (const k of ['p', 'c', 'f', 'fiber', 'sugar']) if (per100[k] != null) per100[k] = round1(per100[k]);
  // coherencia básica: macros no pueden pesar más de 100 g; azúcares ≤ carbohidratos
  const sum = (per100.p || 0) + (per100.c || 0) + (per100.f || 0);
  const suspicious = sum > 105 || (per100.sugar != null && per100.c != null && per100.sugar > per100.c + 0.5) || (per100.fiber != null && per100.c != null && per100.fiber > per100.c + 0.5);
  return { per100, derived: [...derived], suspicious };
}

export function servingFrom(p) {
  let g = num(p.serving_quantity); if (!(g > 0 && g <= 2000)) g = null;
  const txt = clean(p.serving_size, 30);
  if (g == null) { const m = txt.match(/(\d+(?:[.,]\d+)?)\s*(?:g|ml)\b/i); if (m) { const v = Number(m[1].replace(',', '.')); if (v > 0 && v <= 2000) g = v; } }
  return { serving_g: g, serving_name: txt || null };
}

// json: respuesta de la API. Devuelve { status:'found'|'notfound', food? }
export function mapOffResponse(json, code) {
  if (!json || typeof json !== 'object' || json.status === 0 || json.status_verbose === 'product not found' || !json.product || typeof json.product !== 'object') return { status: 'notfound' };
  const p = json.product;
  const { serving_g, serving_name } = servingFrom(p);
  const { per100, derived, suspicious } = mapNutriments(p.nutriments, serving_g);
  const name = clean(p.product_name_es || p.product_name, 80);
  const brand = clean(String(p.brands || '').split(',')[0], 60) || null;
  const missing = ['kcal', 'p', 'c', 'f'].filter((k) => per100[k] == null);
  const img = typeof p.image_front_small_url === 'string' && /^https:\/\/images\.openfoodfacts\.org\//.test(p.image_front_small_url) ? p.image_front_small_url.slice(0, 300) : null;
  return { status: 'found', food: { name: name || 'Producto sin nombre', brand, barcode: String(code), serving_g, serving_name, ...per100, source: 'barcode_off', image: img }, missing, derived, suspicious };
}

// fetchImpl inyectable (pruebas). Resultado: found | notfound | offline | error
export async function lookupBarcode(code, { fetchImpl = (typeof fetch === 'function' ? fetch : null), timeoutMs = 9000 } = {}) {
  if (!validBarcode(code)) return { status: 'error', reason: 'invalid' };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return { status: 'offline' };
  const ctl = typeof AbortController === 'function' ? new AbortController() : null; const timer = ctl && setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetchImpl(offUrl(code), { headers: { Accept: 'application/json' }, credentials: 'omit', referrerPolicy: 'no-referrer', signal: ctl?.signal });
    if (r.status === 404) return { status: 'notfound' };
    if (!r.ok) return { status: 'error', reason: `http ${r.status}` };
    let json; try { json = await r.json(); } catch { return { status: 'error', reason: 'json' }; }
    return mapOffResponse(json, code);
  } catch (e) { return { status: e?.name === 'AbortError' || e instanceof TypeError ? 'offline' : 'error', reason: String(e?.message || e).slice(0, 80) }; }
  finally { clearTimeout(timer); }
}
