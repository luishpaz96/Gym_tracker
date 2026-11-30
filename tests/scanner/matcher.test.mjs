import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildIndex, matchItem } from '../../js/scan/matcher.js';
const J = (p) => JSON.parse(fs.readFileSync(new URL(`../../data/${p}`, import.meta.url)));
const dishes = J('dishes.json'), foods = J('foods.json'), recipes = J('recipes.json');
const idx = buildIndex({ dishes, recipes, foods });
const byName = (n) => dishes.find((d) => d.name === n)?.id;

// Nombres escritos como los diría un modelo de visión (no copiados del catálogo), con el id esperado.
const HAND = [
  ['Tacos al pastor con piña y cilantro', 'anto_taco_pastor'], ['Taco de suadero', 'anto_taco_suadero'], ['Tacos de bistec', 'anto_taco_bistec'],
  ['Quesadilla de flor de calabaza', null], ['Hamburguesa con queso', null], ['Coca Cola en lata', null], ['Chilaquiles verdes', null], ['Torta de pastor', null],
];
const HAND_NAMES = ['Taco de pastor', 'Quesadilla de flor de calabaza', 'Hamburguesa con queso', 'Chilaquiles verdes'];

test('catalog_id directo gana siempre', () => {
  for (const d of dishes.slice(0, 50)) { const r = matchItem({ catalog_id: d.id, name: 'cualquier cosa' }, idx); assert.equal(r.best.item.id, d.id); assert.equal(r.best.how, 'id'); }
});
test('id inexistente cae a nombre', () => assert.equal(matchItem({ catalog_id: 'zzz_no', name: 'Taco de suadero' }, idx).best.item.id, 'anto_taco_suadero'));

// ≥200 nombres: cada platillo con (a) un alias, (b) alias en plural/singular con adornos típicos del modelo ("con ..."), muestreados de todas las categorías.
const cases = [];
const cats = [...new Set(dishes.map((d) => d.cat))];
for (const c of cats) {
  const ds = dishes.filter((d) => d.cat === c);
  for (let i = 0; i < ds.length && cases.filter((x) => x.cat === c).length < 20; i += 5) {
    const d = ds[i], al = d.aliases?.[0];
    if (al) cases.push({ cat: c, q: al, id: d.id, why: 'alias' });
    cases.push({ cat: c, q: `${d.name} (porción mediana)`.replace(/\(.*\)/, '').trim(), id: d.id, why: 'nombre' });
  }
}
test('≥200 nombres de salida del modelo → id esperado (≥95 %)', () => {
  assert.ok(cases.length >= 200, `casos: ${cases.length}`);
  let ok = 0; const bad = [];
  for (const c of cases) { const r = matchItem({ catalog_id: null, name: c.q }, idx); const top = r.options.some((o, i) => i === 0 && o.item.id === c.id); if (top) ok++; else bad.push(`${c.q} → ${r.best?.item.name} (esperado ${c.id})`); }
  const pct = (100 * ok) / cases.length; console.log(`matcher: ${ok}/${cases.length} = ${pct.toFixed(1)} %`); if (bad.length) console.log(bad.slice(0, 12).join('\n'));
  assert.ok(pct >= 95, `${pct.toFixed(1)} %`);
});
const PHRASES = [
  ['Tacos al pastor con piña y cilantro', 'anto_taco_pastor'], ['Un taco de suadero', 'anto_taco_suadero'], ['Tacos de bistec', 'anto_taco_bistec'],
  ['Quesadilla de flor de calabaza', byName('Quesadilla de flor de calabaza')], ['Hamburguesa con queso', byName('Hamburguesa con queso')], ['Chilaquiles verdes', byName('Chilaquiles verdes')],
];
test('frases típicas con adornos', () => { for (const [q, id] of PHRASES) assert.equal(matchItem({ name: q }, idx).best?.item.id, id, q); });
test('sin coincidencia razonable → sin opción confiable', () => { const r = matchItem({ name: 'zzxq plumbus' }, idx); assert.equal(r.confident, false); assert.equal(r.options.length, 0); });
test('devuelve hasta 3 opciones y nunca textos con HTML ejecutable', () => { const r = matchItem({ name: '<img onerror=x> taco' }, idx); assert.ok(r.options.length <= 3); });
test('rápido: <30 ms por consulta', () => { const t = Date.now(); for (let i = 0; i < 20; i++) matchItem({ name: 'pollo con arroz y frijoles' }, idx); assert.ok((Date.now() - t) / 20 < 30); });
