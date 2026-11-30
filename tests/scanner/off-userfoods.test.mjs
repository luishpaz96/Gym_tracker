import test from 'node:test';
import assert from 'node:assert/strict';
import { mapOffResponse, lookupBarcode, mapNutriments } from '../../js/scan/off.js';
import { validateUserFood, entryFromUserFood, findByBarcode } from '../../js/scan/userfoods.js';

const P = (n, extra = {}) => ({ status: 1, product: { product_name: 'Galleta', brands: 'Marca', nutriments: n, ...extra } });
test('OFF completo', () => { const r = mapOffResponse(P({ 'energy-kcal_100g': 450, proteins_100g: 7, carbohydrates_100g: 70, fat_100g: 15, fiber_100g: 3, sugars_100g: 20, sodium_100g: 0.3 }), '7501'); assert.equal(r.status, 'found'); assert.deepEqual([r.food.kcal, r.food.p, r.food.c, r.food.f, r.food.sodium_mg], [450, 7, 70, 15, 300]); assert.deepEqual(r.missing, []); });
test('OFF solo kJ', () => { const r = mapOffResponse(P({ energy_100g: 1884, proteins_100g: 7, carbohydrates_100g: 70, fat_100g: 15 }), '7501'); assert.equal(r.food.kcal, 450); assert.ok(r.derived.includes('kcal')); });
test('OFF solo por porción', () => { const r = mapOffResponse(P({ 'energy-kcal_serving': 135, proteins_serving: 3, carbohydrates_serving: 21, fat_serving: 4.5 }, { serving_quantity: 30 }), '7501'); assert.equal(r.food.kcal, 450); assert.equal(r.food.p, 10); });
test('OFF campos faltantes', () => { const r = mapOffResponse(P({ 'energy-kcal_100g': 450 }), '7501'); assert.deepEqual(r.missing.sort(), ['c', 'f', 'p']); assert.equal(r.food.p, null); });
test('OFF producto inexistente / basura', () => { assert.equal(mapOffResponse({ status: 0 }, '1').status, 'notfound'); assert.equal(mapOffResponse(null, '1').status, 'notfound'); assert.equal(mapOffResponse('x', '1').status, 'notfound'); });
test('OFF saneado: números absurdos y textos largos', () => { const r = mapOffResponse(P({ 'energy-kcal_100g': 99999, proteins_100g: 1e9, carbohydrates_100g: -5 }, { product_name: 'x'.repeat(500) }), '7501'); assert.equal(r.food.kcal, null); assert.equal(r.food.p, null); assert.equal(r.food.c, null); assert.ok(r.food.name.length <= 80); });
test('lookup: 404, sin red, error, código inválido', async () => {
  assert.equal((await lookupBarcode('7501234567890', { fetchImpl: async () => new Response('{}', { status: 404 }) })).status, 'notfound');
  assert.equal((await lookupBarcode('7501234567890', { fetchImpl: async () => { throw new TypeError('x'); } })).status, 'offline');
  assert.equal((await lookupBarcode('7501234567890', { fetchImpl: async () => new Response('x', { status: 500 }) })).status, 'error');
  assert.equal((await lookupBarcode('abc')).status, 'error');
  const ok = await lookupBarcode('7501234567890', { fetchImpl: async (u, o) => { assert.match(String(u), /^https:\/\/world\.openfoodfacts\.org\/api\/v2\/product\/7501234567890\.json/); assert.equal(o.credentials, 'omit'); return new Response(JSON.stringify(P({ 'energy-kcal_100g': 100, proteins_100g: 1, carbohydrates_100g: 20, fat_100g: 1 })), { status: 200 }); } });
  assert.equal(ok.status, 'found');
});
test('user_food: validación', () => {
  const ok = validateUserFood({ name: ' Barra ', kcal: 400, p: 20, c: 40, f: 15, barcode: '7501234567890', source: 'label_ocr' }); assert.ok(ok.ok); assert.equal(ok.value.name, 'Barra');
  for (const bad of [{ name: '', kcal: 1, p: 1, c: 1, f: 1 }, { name: 'x', kcal: 5000, p: 1, c: 1, f: 1 }, { name: 'x', kcal: 100, p: 60, c: 60, f: 10 }, { name: 'x', kcal: 100, p: 1, c: 5, f: 1, sugar: 40 }, { name: 'x', kcal: 100, p: 1, c: 1, f: 1, barcode: '12ab' }]) assert.equal(validateUserFood(bad).ok, false);
  assert.equal(validateUserFood({ name: 'x', kcal: 1, p: 1, c: 1, f: 1, source: 'hack' }).value.source, 'manual');
});
test('user_food: entrada por gramos y búsqueda por código', () => {
  const u = { id: 'a', name: 'Barra', brand: 'M', barcode: '7501234567890', kcal: 400, p: 20, c: 40, f: 15, fiber: 5 };
  const e = entryFromUserFood(u, 50, { id: 'e1', logged_on: '2026-01-01', meal_slot: 1 }); assert.equal(e.source, 'user_food'); assert.equal(e.kcal, 200); assert.equal(e.grams, 50); assert.equal(e.servings, null);
  assert.equal(findByBarcode([u], '7501234567890'), u); assert.equal(findByBarcode([u], '1'), null);
});
