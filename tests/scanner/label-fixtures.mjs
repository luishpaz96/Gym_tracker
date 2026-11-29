// Textos de etiqueta (como los devolvería el OCR) con los valores esperados. Bases escritas a mano + variantes con ruido de OCR.
const B = [];
const add = (id, text, exp) => B.push({ id, text: text.trim(), exp });

add('mx-2col-kj', `
INFORMACIÓN NUTRIMENTAL
Tamaño de la porción 30 g
Porciones por envase: 2
                         Por 100 g    Por porción
Contenido energético     1850 kJ (442 kcal)   555 kJ (133 kcal)
Proteínas                12.5 g       3.8 g
Grasas totales           18 g         5.4 g
  Grasa saturada         6 g          1.8 g
Hidratos de carbono disponibles  55 g  16.5 g
  Azúcares               30 g         9 g
  Azúcares añadidos      25 g         7.5 g
Fibra dietética          4 g          1.2 g
Sodio                    300 mg       90 mg`, { per100: { kcal: 442, p: 12.5, c: 55, f: 18, fiber: 4, sugar: 30, sodium_mg: 300 }, serving: { kcal: 133, p: 3.8, c: 16.5, f: 5.4 }, serving_g: 30, spp: 2 });

add('mx-barra-porcion', `
Información nutrimental
Tamaño de porción: 1 barra (45 g)
Porciones por envase: 1
Contenido energético 780 kJ (186 kcal)
Proteínas 20 g
Grasas (lípidos) totales 6 g
Grasa saturada 3 g
Hidratos de carbono disponibles 14 g
Azúcares 2 g
Fibra dietética 8 g
Sodio 160 mg`, { per100: { kcal: 413, p: 44.4, c: 31.1, f: 13.3 }, serving: { kcal: 186, p: 20, c: 14, f: 6, fiber: 8 }, serving_g: 45, spp: 1 });

add('mx-nuevo-100g-solo', `
Información nutrimental
Por 100 g
Contenido energético 2120 kJ / 507 kcal
Grasas totales 28 g
De las cuales saturadas 11 g
Carbohidratos 55 g
De los cuales azúcares 36 g
Fibra 3.5 g
Proteína 6.4 g
Sodio 150 mg
Contenido neto 40 g`, { per100: { kcal: 507, p: 6.4, c: 55, f: 28, fiber: 3.5, sugar: 36, sodium_mg: 150 }, serving_g: null });

add('mx-porcion-solo', `
INFORMACIÓN NUTRIMENTAL
Porción: 1 galleta (11 g)
Porciones por envase: 12
Contenido energético 220 kJ (52 kcal)
Proteínas 0.6 g
Grasas totales 2.1 g
Hidratos de carbono disponibles 7.6 g
Azúcares 2.2 g
Fibra dietética 0.3 g
Sodio 40 mg`, { serving: { kcal: 52, p: 0.6, c: 7.6, f: 2.1 }, per100: { kcal: 473, p: 5.5, c: 69.1, f: 19.1 }, serving_g: 11, spp: 12 });

add('mx-bebida-ml', `
Información nutrimental
Tamaño de la porción 250 ml
Porciones por envase: 4
                   por 100 ml     por porción
Contenido energético  180 kJ (43 kcal)   450 kJ (108 kcal)
Proteínas   3.4 g    8.5 g
Grasas totales   1.6 g   4 g
Hidratos de carbono disponibles  4.2 g  10.5 g
Azúcares  4.2 g  10.5 g
Sodio 45 mg  112 mg`, { per100: { kcal: 43, p: 3.4, c: 4.2, f: 1.6, sugar: 4.2 }, serving: { kcal: 108, p: 8.5, c: 10.5, f: 4 }, serving_g: 250, spp: 4 });

add('mx-orden-invertido', `
Información nutrimental
Por porción (25 g)   Por 100 g
Contenido energético  490 kJ (117 kcal)  1960 kJ (468 kcal)
Proteínas 2.5 g  10 g
Grasas totales 4 g  16 g
Hidratos de carbono disponibles 17.5 g  70 g
Azúcares 6 g  24 g
Fibra dietética 2 g  8 g`, { per100: { kcal: 468, p: 10, c: 70, f: 16, fiber: 8, sugar: 24 }, serving: { kcal: 117, p: 2.5, c: 17.5, f: 4 }, serving_g: 25 });

add('mx-kcal-primero', `
Información Nutrimental
Porción 30 g (aprox. 2 galletas)
Calorías 130 kcal
Proteínas 3 g
Grasas totales 4.5 g
Carbohidratos 20 g
Azúcares 5 g
Fibra 1 g
Sodio 190 mg`, { serving: { kcal: 130, p: 3, c: 20, f: 4.5 }, per100: { kcal: 433, p: 10, c: 66.7, f: 15 }, serving_g: 30 });

add('us-classic', `
Nutrition Facts
8 servings per container
Serving size 2/3 cup (55g)
Amount per serving
Calories 230
% Daily Value*
Total Fat 8g 10%
Saturated Fat 1g 5%
Trans Fat 0g
Cholesterol 0mg 0%
Sodium 160mg 7%
Total Carbohydrate 37g 13%
Dietary Fiber 4g 14%
Total Sugars 12g
Includes 10g Added Sugars 20%
Protein 3g`, { serving: { kcal: 230, p: 3, c: 37, f: 8, fiber: 4, sugar: 12, sodium_mg: 160 }, per100: { kcal: 418, p: 5.5, c: 67.3, f: 14.5 }, serving_g: 55, spp: 8 });

add('us-bar', `
Nutrition Facts
Serving Size 1 bar (60g)
Servings Per Container 1
Calories 210
Total Fat 7g 9%
Saturated Fat 3g 15%
Sodium 220mg 10%
Total Carbohydrate 23g 8%
Dietary Fiber 9g 32%
Total Sugars 1g
Protein 20g`, { serving: { kcal: 210, p: 20, c: 23, f: 7, fiber: 9, sugar: 1, sodium_mg: 220 }, per100: { kcal: 350, p: 33.3, c: 38.3, f: 11.7 }, serving_g: 60, spp: 1 });

add('us-dual', `
Nutrition Facts
Serving size 1 cup (240mL)
                    Per serving   Per 100 mL
Calories            120           50
Total Fat           2.5 g         1 g
Total Carbohydrate  12 g          5 g
Total Sugars        12 g          5 g
Protein             11 g          4.6 g`, { serving: { kcal: 120, p: 11, c: 12, f: 2.5 }, per100: { kcal: 50, p: 4.6, c: 5, f: 1 }, serving_g: 240 });

add('us-whey', `
Supplement Facts
Serving Size: 1 scoop (31 g)
Servings Per Container: 30
Amount Per Serving
Calories 120
Total Fat 1.5 g
Total Carbohydrate 3 g
Dietary Fiber 1 g
Sugars 1 g
Protein 24 g
Sodium 130 mg`, { serving: { kcal: 120, p: 24, c: 3, f: 1.5, fiber: 1, sugar: 1, sodium_mg: 130 }, per100: { kcal: 387, p: 77.4, c: 9.7, f: 4.8 }, serving_g: 31, spp: 30 });

add('eu-kj-kcal', `
Nutrition Information
Typical values per 100g
Energy 1650kJ / 394kcal
Fat 15g
of which saturates 4.1g
Carbohydrate 51g
of which sugars 21g
Fibre 6.2g
Protein 11g
Salt 0.8g`, { per100: { kcal: 394, p: 11, c: 51, f: 15, fiber: 6.2, sugar: 21, sodium_mg: 320 } });

add('eu-portion', `
Nutrition Information
Typical values       per 100 g    per 30 g serving
Energy               1590 kJ      477 kJ
                     377 kcal     113 kcal
Fat                  8.0 g        2.4 g
Carbohydrate         62 g         18.6 g
of which sugars      14 g         4.2 g
Fibre                9.0 g        2.7 g
Protein              13 g         3.9 g`, { per100: { kcal: 377, p: 13, c: 62, f: 8, fiber: 9, sugar: 14 }, serving: { kcal: 113, p: 3.9, c: 18.6, f: 2.4 }, serving_g: 30 });

add('bilingue', `
INFORMACIÓN NUTRIMENTAL / NUTRITION FACTS
Tamaño de la porción / Serving size: 28 g
Porciones por envase / Servings per container: 6
Contenido energético / Energy 520 kJ (124 kcal)
Proteínas / Protein 4 g
Grasas totales / Total fat 5 g
Hidratos de carbono / Carbohydrates 15 g
Azúcares / Sugars 1 g
Fibra dietética / Dietary fiber 3 g
Sodio / Sodium 110 mg`, { serving: { kcal: 124, p: 4, c: 15, f: 5, fiber: 3, sugar: 1, sodium_mg: 110 }, per100: { kcal: 443, p: 14.3, c: 53.6, f: 17.9 }, serving_g: 28, spp: 6 });

add('mx-yogurt', `
Información nutrimental
Porción: 1 envase (150 g)
Porciones por envase: 1
Por 100 g          Por porción
Energía 295 kJ (70 kcal) 443 kJ (105 kcal)
Proteínas 9 g  13.5 g
Grasas totales 0.4 g  0.6 g
Hidratos de carbono 7.3 g  11 g
Azúcares 6.9 g  10.4 g
Sodio 40 mg  60 mg`, { per100: { kcal: 70, p: 9, c: 7.3, f: 0.4 }, serving: { kcal: 105, p: 13.5, c: 11, f: 0.6 }, serving_g: 150, spp: 1 });

add('mx-cereal-nutrimental', `
Información nutrimental
Tamaño de la porción 40 g (1 taza)
Porciones por envase: 10
Por 100 g | Por porción
Contenido energético 1580 kJ (375 kcal) | 632 kJ (150 kcal)
Proteínas 7 g | 2.8 g
Grasas (lípidos) totales 2 g | 0.8 g
Hidratos de carbono disponibles 80 g | 32 g
Azúcares totales 22 g | 8.8 g
Fibra dietética 6 g | 2.4 g
Sodio 420 mg | 168 mg`, { per100: { kcal: 375, p: 7, c: 80, f: 2, fiber: 6, sugar: 22, sodium_mg: 420 }, serving: { kcal: 150, p: 2.8, c: 32, f: 0.8 }, serving_g: 40, spp: 10 });

add('mx-atun', `
INFORMACION NUTRIMENTAL
Por 100 g
Energia 520 kJ (124 kcal)
Proteinas 26 g
Grasas totales 2.1 g
Hidratos de carbono 0 g
Sodio 380 mg
Porción 56 g
Porciones por envase 3`, { per100: { kcal: 124, p: 26, c: 0, f: 2.1, sodium_mg: 380 }, serving_g: 56, spp: 3 });

add('us-new-2020', `
Nutrition Facts
about 3 servings per container
Serving size 1 package (85g)
Amount per serving
Calories 340
Total Fat 14g 18%
Saturated Fat 5g 25%
Total Carbohydrate 41g 15%
Dietary Fiber 2g 7%
Total Sugars 6g
Added Sugars 4g 8%
Protein 12g
Sodium 890mg 39%`, { serving: { kcal: 340, p: 12, c: 41, f: 14, fiber: 2, sugar: 6, sodium_mg: 890 }, per100: { kcal: 400, p: 14.1, c: 48.2, f: 16.5 }, serving_g: 85 });

// ---------- Ruido de OCR ----------
const rng = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const noisy = (text, seed, level) => {
  const r = rng(seed);
  return text.split('\n').map((line) => {
    if (level >= 1) line = line.replace(/\bkcal\b/g, () => (r() < 0.5 ? 'kcaI' : 'Kcal'));
    if (level >= 1) line = line.replace(/(\d)\.(\d)/g, (m, a, b) => (r() < 0.4 ? `${a},${b}` : m));
    if (level >= 2) line = line.replace(/(\d+) g\b/g, (m, a) => (r() < 0.35 ? `${a}g` : m));
    if (level >= 2) line = line.replace(/\b0\b/g, (m) => (r() < 0.3 ? 'O' : m));
    if (level >= 2) line = line.replace(/\b(\d)(\d) /g, (m, a, b) => (r() < 0.2 && a === '1' ? `l${b} ` : m));
    if (level >= 3) line = line.replace(/(\d+) g\b/g, (m, a) => (r() < 0.2 ? `${a} 9` : m));
    if (level >= 3) line = line.replace(/(\d+) ?mg\b/g, (m, a) => (r() < 0.3 ? `${a} m9` : m));
    if (level >= 3) line = line.replace(/ {2,}/g, () => (r() < 0.5 ? ' | ' : '  '));
    if (level >= 1) line = line.replace(/Proteínas?/i, (m) => (r() < 0.3 ? m.replace('í', 'i') : m));
    if (level >= 2) line = line.replace(/[áéíóú]/g, (m) => (r() < 0.4 ? { á: 'a', é: 'e', í: 'i', ó: 'o', ú: 'u' }[m] : m));
    return line;
  }).join('\n');
};
export const FIXTURES = [...B.map((b) => ({ ...b, noise: 0 }))];
let seed = 7;
for (const b of B) for (const level of [1, 2, 3]) FIXTURES.push({ id: `${b.id}~n${level}`, text: noisy(b.text, seed++, level), exp: b.exp, noise: level });

// Variantes escritas a mano con errores que el OCR comete de verdad
FIXTURES.push({ id: 'hand-ocr-1', noise: 4, exp: { per100: { kcal: 442, p: 12.5, c: 55, f: 18 }, serving_g: 30 }, text: `
lnformación nutrimental
Tamafío de la porción 30 9
Por 1OO g   Por porción
Contenido energético 1850 kJ (442 kcaI)   555 kJ (133 kcaI)
Proteínas 12,5 9   3,8 9
Grasas totales 18 9   5,4 9
Hidratos de carbono disponibles 55 9   16,5 9` });
FIXTURES.push({ id: 'hand-ocr-2', noise: 4, exp: { serving: { kcal: 230, p: 3, c: 37, f: 8, fiber: 4 }, serving_g: 55 }, text: `
Nutrition Facts
Serving size 2/3 cup (559)
Calories 23O
Total Fat 89 10%
Sodium 160mg 7%
Total Carbohydrate 379 13%
Dietary Fiber 49 14%
Protein 39` });
FIXTURES.push({ id: 'hand-ocr-3-valor-lineas-aparte', noise: 4, exp: { per100: { kcal: 413, p: 44.4, c: 31.1, f: 13.3 }, serving: { kcal: 186, p: 20, c: 14, f: 6 }, serving_g: 45 }, text: `
Información nutrimental
Tamaño de porción: 1 barra (45 g)
Contenido energético
780 kJ (186 kcal)
Proteínas
20 g
Grasas totales
6 g
Hidratos de carbono disponibles
14 g` });
