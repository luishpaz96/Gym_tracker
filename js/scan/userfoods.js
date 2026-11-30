// Alimentos propios ("Mis productos"): validación del formulario y renglones de registro. Puro (sin DOM).
import { round } from '../calc.js';

const num = (v) => (v === '' || v === null || v === undefined ? NaN : Number(String(v).replace(',', '.')));
const txt = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
export const SOURCES = ['barcode_off', 'label_ocr', 'label_ai', 'photo_ai', 'manual'];

// f: valores del formulario (por 100 g). Devuelve { ok, errors:{campo:mensaje}, value }
export function validateUserFood(f) {
  const errors = {};
  const name = txt(f.name, 80), brand = txt(f.brand, 60), serving_name = txt(f.serving_name, 30);
  if (!name) errors.name = 'Escribe un nombre (hasta 80 caracteres).';
  const n = { kcal: num(f.kcal), p: num(f.p), c: num(f.c), f: num(f.f) };
  if (!(n.kcal >= 0 && n.kcal <= 900)) errors.kcal = 'Calorías por 100 g: entre 0 y 900.';
  for (const k of ['p', 'c', 'f']) if (!(n[k] >= 0 && n[k] <= 100)) errors[k] = 'Entre 0 y 100 g por cada 100 g.';
  const opt = (k, hi) => { const v = num(f[k]); if (Number.isNaN(v)) return null; if (!(v >= 0 && v <= hi)) { errors[k] = `Entre 0 y ${hi}.`; return null; } return v; };
  const fiber = opt('fiber', 100), sugar = opt('sugar', 100), sodium_mg = opt('sodium_mg', 40000);
  if (!errors.p && !errors.c && !errors.f && n.p + n.c + n.f > 105) errors.p = 'Proteína + carbohidratos + grasa no pueden pasar de 100 g por cada 100 g.';
  if (sugar != null && !errors.c && sugar > n.c + 0.5) errors.sugar = 'Los azúcares no pueden superar los carbohidratos.';
  if (fiber != null && !errors.c && fiber > n.c + 0.5) errors.fiber = 'La fibra no puede superar los carbohidratos.';
  let serving_g = num(f.serving_g); if (Number.isNaN(serving_g)) serving_g = null; else if (!(serving_g > 0 && serving_g <= 2000)) { errors.serving_g = 'La porción debe pesar entre 1 y 2000 g.'; serving_g = null; }
  let barcode = f.barcode ? String(f.barcode).replace(/\s/g, '') : null; if (barcode && !/^\d{8,14}$/.test(barcode)) { errors.barcode = 'Código de 8 a 14 dígitos.'; barcode = null; }
  const source = SOURCES.includes(f.source) ? f.source : 'manual';
  const r1 = (x) => (x == null ? null : round(x, 1));
  return { ok: !Object.keys(errors).length, errors, value: { name, brand: brand || null, barcode, serving_g: r1(serving_g), serving_name: serving_name || null, kcal: r1(n.kcal), p: r1(n.p), c: r1(n.c), f: r1(n.f), fiber: r1(fiber), sugar: r1(sugar), sodium_mg: sodium_mg == null ? null : Math.round(sodium_mg), source } };
}

// Fila local/remota ↔ objeto de la app
export const USER_FOOD_COLS = 'id,name,brand,barcode,serving_g,serving_name,kcal,p,c,f,fiber,sugar,sodium_mg,source,created_at';
export function normUserFood(r) {
  const n = (v) => (v == null ? null : Number(v));
  return { id: r.id, name: txt(r.name, 80), brand: r.brand ? txt(r.brand, 60) : null, barcode: r.barcode || null, serving_g: n(r.serving_g), serving_name: r.serving_name ? txt(r.serving_name, 30) : null,
    kcal: Number(r.kcal), p: Number(r.p), c: Number(r.c), f: Number(r.f), fiber: n(r.fiber), sugar: n(r.sugar), sodium_mg: n(r.sodium_mg), source: SOURCES.includes(r.source) ? r.source : 'manual', created_at: r.created_at || null };
}
export const userFoodRow = (u) => ({ id: u.id, name: u.name, brand: u.brand, barcode: u.barcode, serving_g: u.serving_g, serving_name: u.serving_name, kcal: u.kcal, p: u.p, c: u.c, f: u.f, fiber: u.fiber, sugar: u.sugar, sodium_mg: u.sodium_mg, source: u.source });

// Renglón de food_logs: por gramos (source 'user_food'); el snapshot de macros no depende de que el alimento siga existiendo
export function entryFromUserFood(u, grams, { id, logged_on, meal_slot }) {
  const k = grams / 100, r = (v) => round((Number(v) || 0) * k, 1);
  return { id, logged_on, meal_slot, source: 'user_food', ref_id: u.id, label: `${u.brand ? `${u.brand} ` : ''}${u.name}`.slice(0, 80), servings: null, grams: round(grams, 1), kcal: r(u.kcal), p: r(u.p), c: r(u.c), f: r(u.f), fiber: r(u.fiber) };
}
// Un alimento con porción conocida se muestra como "1 porción (45 g)"
export const userFoodUnit = (u) => (u.serving_g ? { name: u.serving_name || 'porción', g: u.serving_g } : null);

// Reutiliza el alimento ya guardado con el mismo código de barras
export const findByBarcode = (list, code) => (code ? list.find((u) => u.barcode === String(code)) || null : null);
