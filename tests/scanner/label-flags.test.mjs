// Que ningún valor dudoso salga sin marcar: escalas/columnas adivinadas, coherencia de kcal y ceros.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLabel } from '../../js/scan/label-parser.js';

const has = (r, ...fs) => fs.forEach((f) => assert.ok(r.doubtful.includes(f), `${f} debería estar marcado: ${r.doubtful}`));
test('párrafo con macros dudosos: fibra, azúcar y sodio también se marcan', () => {
  const r = parseLabel('Información nutrimental por 100 g: Contenido energético 1900 kJ (454 kcal), Proteínas 6.5 9, Grasas totales 239, Hidratos de carbono disponibles 539, Azúcares 2.89, Fibra dietética 459, Sodio 671 mg. Tamaño de la porción: 46 g.');
  has(r, 'p', 'c', 'f', 'fiber', 'sugar');
});
test('3 columnas sin encabezado: todo marcado', () => {
  const r = parseLabel('INFORMACIÓN NUTRIMENTAL\nTamaño de la porción 33 g\nContenido energético 1900 kJ / 454 kcal 627 kJ / 150 kcal 2508 kJ / 599 kcal\nProteínas 6.5 g 2.1 g 8.6 g\nGrasas totales 22 g 7.3 g 29 g\nHidratos de carbono disponibles 58 g 19 g 77 g\nAzúcares 30 g 9.9 g 40 g\nFibra dietética 2 g 0.7 g 2.6 g');
  has(r, 'kcal', 'p', 'c', 'f', 'sugar', 'fiber');
});
test('kcal que no cuadra con los macros → kcal y macros marcados', () => {
  const r = parseLabel('Información nutrimental\nPor 100 g\nContenido energético 900 kcal\nProteínas 5 g\nGrasas totales 2 g\nHidratos de carbono disponibles 10 g');
  has(r, 'kcal', 'p', 'c', 'f');
});
test('etiqueta limpia y coherente: sin marcas', () => {
  const r = parseLabel('Información nutrimental\nPor 100 g\nContenido energético 1900 kJ (454 kcal)\nProteínas 6.5 g\nGrasas totales 23 g\nHidratos de carbono disponibles 53 g\nFibra dietética 4.5 g\nAzúcares 2.8 g');
  assert.deepEqual(r.doubtful.filter((d) => d !== 'serving_g'), []);
});
for (const [name, line] of [['O g', 'Fibra dietética O g'], ['0 9', 'Fibra dietética 0 9'], ['0g', 'Fibra dietética 0g 0%'], ['Og', 'Fibra dietética Og'], ['0.0 g', 'Fibra dietética 0.0 g'], ['09', 'Fibra dietética 09']]) {
  test(`cero de fibra: "${name}" → 0`, () => {
    const r = parseLabel(`Información nutrimental\nPor 100 g\nContenido energético 400 kcal\nProteínas 8 g\nGrasas totales 10 g\nHidratos de carbono disponibles 60 g\nAzúcares 5 g\n${line}\nSodio 10 mg`);
    assert.equal(r.per100.fiber, 0);
  });
}
test('cero: grasa 0 g y sodio 0 mg', () => {
  const r = parseLabel('Información nutrimental\nPor 100 g\nContenido energético 160 kcal\nProteínas 0 g\nGrasas totales 0 g\nHidratos de carbono disponibles 40 g\nSodio 0 mg');
  assert.equal(r.per100.f, 0); assert.equal(r.per100.p, 0); assert.equal(r.per100.sodium_mg, 0);
});
