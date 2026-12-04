// Receta con IA (pantalla Recetas): lógica pura. La IA propone ingredientes y pasos; los macros los calcula la app
// con el catálogo de alimentos (o con la estimación por 100 g que validó la función si el alimento no está en el catálogo).
import { round } from './calc.js';

// Básicos que se preguntan ANTES de pedir la receta: solo se usan los que marques (los tienes o los consigues ahora).
export const STAPLES = [
  ['Básicos', ['Sal', 'Pimienta', 'Aceite', 'Ajo', 'Cebolla', 'Limón']],
  ['Especias y sazón', ['Orégano', 'Comino', 'Chile en polvo', 'Paprika', 'Canela', 'Consomé en polvo', 'Salsa de soya']],
  ['Refrigerador', ['Huevo', 'Leche', 'Queso', 'Crema', 'Mantequilla', 'Jitomate', 'Chiles frescos', 'Cilantro']],
  ['Despensa', ['Arroz', 'Frijoles', 'Tortillas', 'Pan', 'Avena', 'Pasta', 'Atún en lata', 'Harina']],
];
const ALL_STAPLES = new Set(STAPLES.flatMap(([, xs]) => xs));
export const MAX_HAVE = 300;
export const GOALS = { proteina: 'alta en proteína', ligera: 'ligera (pocas calorías)', balanceada: 'balanceada' };

const clean = (s, n) => String(s ?? '').replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\u200d\ufe0f]/gu, ' ').replace(/[\u0000-\u001f\u007f<>`{}\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
/** "pollo, arroz y brócoli" → ['pollo', 'arroz', 'brócoli'] (máx. 25 de 60 caracteres). */
export function splitIngredients(text) {
  return [...new Set(String(text ?? '').slice(0, MAX_HAVE).split(/[,;\n\r]|\sy\s|\se\s/i).map((x) => clean(x, 60)).filter((x) => x.length >= 2))].slice(0, 25);
}

/** Datos que se mandan a la IA. Solo lo que escribiste, los básicos que marcaste y tus metas por comida. */
export function recipeContext({ have, staples = [], servings = 2, goal = 'proteina', quick = false, perMeal = null }) {
  return {
    ingredientes_que_tengo: splitIngredients(have),
    basicos_disponibles: staples.filter((s) => ALL_STAPLES.has(s)),
    porciones: Math.max(1, Math.min(8, Math.round(+servings) || 2)),
    objetivo: GOALS[goal] || GOALS.balanceada,
    rapida_menos_de_30_min: !!quick,
    metas_por_comida: perMeal && perMeal.kcal > 0 ? { kcal: Math.round(perMeal.kcal), proteina_g: Math.round(perMeal.p) } : null,
  };
}

const newId = () => `ai_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
/** Convierte la respuesta validada de la función en una receta como las del catálogo (con per_serving calculado). */
export function buildRecipe(res, foodById, id = newId()) {
  const tot = { kcal: 0, p: 0, c: 0, f: 0, fiber: 0 };
  const ingredients = (res.ingredients || []).map((i) => {
    const food = i.food_id ? foodById[i.food_id] : null, k = (+i.g || 0) / 100;
    const per = food || i.est;
    if (per) for (const m of ['kcal', 'p', 'c', 'f', 'fiber']) tot[m] += (+per[m] || 0) * k;
    return { food: food ? food.id : null, name: clean(food ? food.name : i.name, 80), g: round(+i.g || 0, 1), note: clean(i.note, 60), source: i.source === 'basico' ? 'basico' : 'tuyo', est: food ? null : (i.est || null) };
  });
  const servings = Math.max(1, Math.min(12, Math.round(+res.servings) || 2));
  const per_serving = Object.fromEntries(Object.entries(tot).map(([k, v]) => [k, round(v / servings, k === 'kcal' ? 0 : 1)]));
  return { id, ai: true, name: clean(res.name, 80) || 'Receta con IA', intro: clean(res.intro, 240), servings, time_min: Math.round(+res.time_min) || 30, level: res.level === 'media' ? 'media' : 'fácil',
    ingredients, steps: (res.steps || []).map((s) => clean(s, 240)).filter(Boolean), tags: (res.tags || []).map((t) => clean(t, 30)), tips: (res.tips || []).map((t) => clean(t, 180)), per_serving,
    estimated: ingredients.some((i) => !i.food && i.est), unknown: ingredients.filter((i) => !i.food && !i.est).map((i) => i.name), created_at: new Date().toISOString() };
}

// "Mis recetas con IA": se guardan en este teléfono (máx. 30), por usuario.
export const MAX_SAVED = 30;
const key = (uid) => `gt-ai-recipes:${uid || 'anon'}`;
export function listSaved(uid) {
  try { const v = JSON.parse(localStorage.getItem(key(uid)) || '[]'); return Array.isArray(v) ? v.filter((r) => r && typeof r.id === 'string' && /^ai_[a-z0-9]+$/.test(r.id) && r.per_serving) : []; } catch { return []; }
}
export function saveRecipe(uid, r) {
  const list = [r, ...listSaved(uid).filter((x) => x.id !== r.id)].slice(0, MAX_SAVED);
  try { localStorage.setItem(key(uid), JSON.stringify(list)); return true; } catch { return false; }
}
export function deleteSaved(uid, id) { try { localStorage.setItem(key(uid), JSON.stringify(listSaved(uid).filter((x) => x.id !== id))); } catch { /* sin almacenamiento */ } }
const SKEY = (uid) => `gt-ai-staples:${uid || 'anon'}`;
export const lastStaples = (uid) => { try { const v = JSON.parse(localStorage.getItem(SKEY(uid)) || '[]'); return Array.isArray(v) ? v.filter((s) => ALL_STAPLES.has(s)) : []; } catch { return []; } };
export const rememberStaples = (uid, xs) => { try { localStorage.setItem(SKEY(uid), JSON.stringify(xs.filter((s) => ALL_STAPLES.has(s)))); } catch { /* sin almacenamiento */ } };
