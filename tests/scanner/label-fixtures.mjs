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

// ---------- Patrones de etiquetas reales de EE. UU. / Reino Unido (revisión independiente) ----------
const X = (id, text, exp) => FIXTURES.push({ id, text: text.trim(), exp, noise: 0 });
X('us-old-calfat-footer', `
Nutrition Facts
Serving Size 1 cup (228g)
Servings Per Container 2
Amount Per Serving
Calories 250   Calories from Fat 110
% Daily Value*
Total Fat 12g 18%
Saturated Fat 3g 15%
Trans Fat 3g
Cholesterol 30mg 10%
Sodium 470mg 20%
Total Carbohydrate 31g 10%
Dietary Fiber 0g 0%
Sugars 5g
Protein 5g
Vitamin A 4% • Vitamin C 2%
* Percent Daily Values are based on a 2,000 calorie diet. Your Daily Values may be higher or lower depending on your calorie needs:
Calories: 2,000 2,500
Total Fat Less than 65g 80g
Sat Fat Less than 20g 25g
Cholesterol Less than 300mg 300mg
Sodium Less than 2,400mg 2,400mg
Total Carbohydrate 300g 375g
Dietary Fiber 25g 30g`, { serving: { kcal: 250, p: 5, c: 31, f: 12, fiber: 0, sugar: 5 }, serving_g: 228, spp: 2 });
X('us-old-calfat-misma-linea', `
Nutrition Facts
Serv. Size 1 Tbsp (15g)
Amount Per Serving
Calories 15 Calories from Fat 5
Total Fat 0.5g 1%
Sodium 120mg 5%
Total Carbohydrate 2g 1%
Sugars 1g
Protein 0g`, { serving: { kcal: 15, p: 0, c: 2, f: 0.5 }, serving_g: 15 });
X('us-old-fatcal', `
NUTRITION FACTS
Serving Size 1 bar (40g)
Calories 190   Fat Cal. 70
Total Fat 8g 12%
Total Carbohydrate 24g 8%
Dietary Fiber 3g 12%
Sugars 12g
Protein 6g`, { serving: { kcal: 190, p: 6, c: 24, f: 8, fiber: 3, sugar: 12 }, serving_g: 40 });
X('us-dos-columnas', `
Nutrition Facts
2 servings per container
Serving size 1 1/2 cup (220g)
                       Per serving    Per container
Calories               220            440
Total Fat              8g             16g
  Saturated Fat        1g             2g
Total Carbohydrate     32g            64g
  Dietary Fiber        6g             12g
  Total Sugars         4g             8g
Protein                5g             10g`, { serving: { kcal: 220, p: 5, c: 32, f: 8, fiber: 6, sugar: 4 }, serving_g: 220, spp: 2 });
X('us-dos-columnas-b', `
Nutrition Facts
3 servings per container
Serving size 1 cup (240mL)
Amount per serving     Per container
Calories 150           450
Total Fat 3g 4%        9g 12%
Total Carbohydrate 22g 8%   66g 24%
Total Sugars 10g       30g
Protein 11g            33g`, { serving: { kcal: 150, p: 11, c: 22, f: 3, sugar: 10 }, serving_g: 240, spp: 3 });
X('us-alcohol-azucar', `
Nutrition Facts
Serving size 1 bar (60g)
Calories 200
Total Fat 8g
Total Carbohydrate 24g 9%
Dietary Fiber 3g 11%
Total Sugars 2g
Includes 1g Added Sugars 2%
Sugar Alcohol 8g
Protein 20g`, { serving: { kcal: 200, p: 20, c: 24, f: 8, fiber: 3, sugar: 2 }, serving_g: 60 });
X('us-incl-added', `
Nutrition Facts
Serving size 1 bottle (355 mL)
Calories 150
Total Fat 0g
Total Carbohydrate 39g
Total Sugars 36g
Incl. 32g Added Sugars 64%
Protein 0g`, { serving: { kcal: 150, p: 0, c: 39, f: 0, sugar: 36 }, serving_g: 355 });
X('us-botella', `
Nutrition Facts
Serving Size 1 Bottle (355 mL)
Servings Per Container 1
Calories 140
Total Fat 0g 0%
Sodium 45mg 2%
Total Carbohydrate 35g 12%
Sugars 35g
Protein 0g`, { serving: { kcal: 140, p: 0, c: 35, f: 0, sugar: 35 }, serving_g: 355, spp: 1 });
X('us-oz-g', `
Nutrition Facts
Serving size 2.5 oz (70g)
Calories 190
Total Fat 4.5g 6%
Total Carbohydrate 30g 11%
Protein 5g`, { serving: { kcal: 190, p: 5, c: 30, f: 4.5 }, serving_g: 70 });
X('us-media-taza', `
Nutrition Facts
Serving size 1/2 Cup (130g)
Calories 110
Total Fat 2g
Total Carbohydrate 20g
Protein 3g`, { serving: { kcal: 110, p: 3, c: 20, f: 2 }, serving_g: 130 });
X('us-dos-tercios-foto', `
Nutrition Facts
8 servings per container
Serving Size 2/3 cup (109g)
Calories 230
Total Fat 8g
Total Carbohydrate 37g
Protein 3g`, { serving: { kcal: 230, p: 3, c: 37, f: 8 }, serving_g: 109, spp: 8 });
X('uk-porcion', `
Nutrition Information
Typical values     per 100g     Each 828g portion contains
Energy             440kJ/105kcal    3643kJ/868kcal
Fat                4.1g         34g
of which saturates 1.5g         12g
Carbohydrate       11g          91g
of which sugars    2.3g         19g
Fibre              1.5g         12g
Protein            6.2g         51g
Salt               0.60g        5.0g`, { per100: { kcal: 105, p: 6.2, c: 11, f: 4.1, fiber: 1.5, sugar: 2.3 }, serving: { kcal: 868, p: 51, c: 91, f: 34 }, serving_g: 828 });
X('uk-rebanada', `
Nutrition
Typical values     per 100g     Each slice (typically 44g) contains
Energy             1060kJ/252kcal   466kJ/111kcal
Fat                2.5g         1.1g
Carbohydrate       47g          20.7g
of which sugars    3.5g         1.5g
Fibre              3.2g         1.4g
Protein            9.4g         4.1g`, { per100: { kcal: 252, p: 9.4, c: 47, f: 2.5, fiber: 3.2, sugar: 3.5 }, serving: { kcal: 111, p: 4.1, c: 20.7, f: 1.1 }, serving_g: 44 });
X('us-menor-que-1g', `
Nutrition Facts
Serving size 1 cup (30g)
Calories 120
Total Fat <1g
Total Carbohydrate 26g
Dietary Fiber Less than 1g
Total Sugars 9g
Protein 2g`, { serving: { kcal: 120, p: 2, c: 26, f: 0.5, sugar: 9 }, serving_g: 30 });
X('us-horizontal-bloques', `
Nutrition Facts
Serving Size 1 cup (140g)
Calories 280
Total Fat 14g 18%   Total Carb. 30g 11%
Sat. Fat 8g 40%     Dietary Fiber 1g 4%
Protein 5g          Sugars 26g`, { serving: { kcal: 280, p: 5, c: 30, f: 14, fiber: 1, sugar: 26 }, serving_g: 140 });
X('us-proteina-26-carb-32', `
Nutrition Facts
Serving size 1 scoop (36g)
Calories from Fat 15  Calories 150
Total Fat 1.5g 2%
Total Carbohydrate 3g 1%
Protein 26g`, { serving: { kcal: 150, p: 26, c: 3, f: 1.5 }, serving_g: 36 });
X('us-calorias-5', `
Nutrition Facts
Serving size 1 tsp (5g)
Calories 5
Total Fat 0g
Total Carbohydrate 1g
Protein 0g`, { serving: { kcal: 5, p: 0, c: 1, f: 0 }, serving_g: 5 });

// ---------- NOM-051: patrones de la tercera revisión independiente ----------
X('mx-kj-slash-kcal', `
INFORMACIÓN NUTRIMENTAL
Tamaño de la porción 32 g
Porciones por envase 3
Por 100 g
Contenido energético 1803 kJ / 431 kcal
Proteínas 6.5 g
Grasas totales 13 g
Grasas saturadas 6.7 g
Grasas trans 12 mg
Hidratos de carbono disponibles 70 g
Azúcares 23 g
Azúcares añadidos 18.7 g
Fibra dietética 2.7 g
Sodio 345 mg`, { per100: { kcal: 431, p: 6.5, c: 70, f: 13, fiber: 2.7, sugar: 23, sodium_mg: 345 }, serving_g: 32, spp: 3 });
X('mx-kj-espacio-miles', `
INFORMACIÓN NUTRIMENTAL
Porción: 40 g
Por 100 g
Contenido energético 1 912 kJ (457 kcal)
Proteínas 9,5 g
Grasas totales 16,2 g
Hidratos de carbono 66 g
Azúcares 12,4 g
Fibra dietética 3,1 g
Sodio 410 mg`, { per100: { kcal: 457, p: 9.5, c: 66, f: 16.2, fiber: 3.1, sugar: 12.4, sodium_mg: 410 }, serving_g: 40 });
X('mx-kj-solo', `
INFORMACIÓN NUTRIMENTAL
Por 100 g
Contenido energético 1674 kJ
Proteínas 8 g
Grasas totales 12 g
Hidratos de carbono disponibles 62 g
Azúcares 10 g`, { per100: { kcal: 400, p: 8, c: 62, f: 12, sugar: 10 } });
X('mx-3col', `
INFORMACIÓN NUTRIMENTAL
Tamaño de la porción 33 g
Porciones por envase 4
                         Por 100 g   Por porción (33 g)   Por envase
Contenido energético     1900 kJ / 454 kcal   627 kJ / 150 kcal   2508 kJ / 599 kcal
Proteínas                6.5 g       2.1 g       8.6 g
Grasas totales           22 g        7.3 g       29 g
Hidratos de carbono disponibles  58 g   19 g   77 g
Azúcares                 30 g        9.9 g       40 g
Fibra dietética          2 g         0.7 g       2.6 g
Sodio                    320 mg      106 mg      422 mg`, { per100: { kcal: 454, p: 6.5, c: 58, f: 22, sugar: 30, fiber: 2, sodium_mg: 320 }, serving: { kcal: 150, p: 2.1, c: 19, f: 7.3 }, serving_g: 33, spp: 4 });
X('mx-3col-envase-dos', `
INFORMACIÓN NUTRIMENTAL
Contenido neto 200 g
Porción 50 g
              Por 100 g    Por porción    Por envase
Contenido energético  380 kcal   190 kcal   760 kcal
Proteínas    14.1 g    7.1 g    28.2 g
Grasas totales   9 g   4.5 g    18 g
Hidratos de carbono   60 g   30 g   120 g
Azúcares   4 g  2 g   8 g`, { per100: { kcal: 380, p: 14.1, c: 60, f: 9, sugar: 4 }, serving: { kcal: 190, p: 7.1, c: 30, f: 4.5 }, serving_g: 50 });
X('mx-envase-kcal-suelto', `
INFORMACIÓN NUTRIMENTAL
Tamaño de la porción 25 g
Contenido energético por envase: 209 kcal
Por 100 g
Contenido energético 418 kJ / 100 kcal
Proteínas 3 g
Grasas totales 1 g
Hidratos de carbono 20 g`, { per100: { kcal: 100, p: 3, c: 20, f: 1 }, serving_g: 25 });
X('mx-parrafo', `
INFORMACIÓN NUTRIMENTAL por 100 g: Contenido energético 1803 kJ / 431 kcal, Proteínas 6.5 g, Grasas totales 13g, Grasas saturadas 6.7 g, Grasas trans 12 mg, Hidratos de carbono disponibles 70g, Azúcares 23 g, Azúcares añadidos 18.7g, Fibra dietética 2.7g, Sodio 345 mg. Tamaño de la porción: 32 g. Contenido energético por porción 138 kcal.`,
  { per100: { kcal: 431, p: 6.5, c: 70, f: 13, fiber: 2.7, sugar: 23, sodium_mg: 345 }, serving_g: 32 });
X('mx-parrafo-cortado', `
INFORMACIÓN NUTRIMENTAL por 100 g: Contenido energético 1803 kJ /
431 kcal, Proteínas 6.5 g, Grasas totales 13g, Grasas
saturadas 6.7 g, Grasas trans 12 mg, Hidratos de carbono
disponibles 70g, Azúcares 23 g, Azúcares añadidos
18.7g, Fibra dietética 2.7g, Sodio 345 mg. Tamaño de
la porción: 32 g. Contenido energético por porción 138 kcal.`,
  { per100: { kcal: 431, p: 6.5, c: 70, f: 13, fiber: 2.7, sugar: 23, sodium_mg: 345 }, serving_g: 32 });
X('mx-parrafo-porcion-134', `
Información nutrimental: Tamaño de la porción 134 g (1 pieza). Porciones por envase: 1. Por porción: Contenido energético 215 kcal, Proteínas 8,2 g, Grasas totales 9,6 g, Hidratos de carbono disponibles 24 g, Azúcares 5,8 g, Fibra dietética 1,5 g, Sodio 480 mg.`,
  { serving: { kcal: 215, p: 8.2, c: 24, f: 9.6, sugar: 5.8, fiber: 1.5 }, serving_g: 134 });
X('mx-coma-pegado', `
INFORMACIÓN NUTRIMENTAL
Tamaño de la porción 47 g
Por porción
Contenido energético 780 kJ (186 kcal)
Proteínas 5,8 g
Grasas totales 13g
Hidratos de carbono 18.7g
Azúcares 9,3g`, { serving: { kcal: 186, p: 5.8, c: 18.7, f: 13, sugar: 9.3 }, serving_g: 47 });
X('mx-2col-pct-vd', `
INFORMACIÓN NUTRIMENTAL
Porción 43 g
                       Por 100 g   Por porción   %VRN*
Contenido energético   2150 kJ/514 kcal   924 kJ/221 kcal   11 %
Proteínas              7 g    3 g    6 %
Grasas totales         30 g   12.9 g   18 %
Hidratos de carbono    52 g   22.4 g
Azúcares               25 g   10.8 g
Sodio                  400 mg   172 mg   9 %`, { per100: { kcal: 514, p: 7, c: 52, f: 30, sugar: 25, sodium_mg: 400 }, serving: { kcal: 221, p: 3, c: 22.4, f: 12.9 }, serving_g: 43 });
X('mx-1col-porcion-sin-100', `
INFORMACIÓN NUTRIMENTAL
Tamaño de porción: 1 pieza (47 g)
Porciones por envase: 1
Contenido energético 195 kcal (816 kJ)
Proteínas 3,1 g
Grasas totales 9 g
Hidratos de carbono disponibles 25 g
Azúcares 14 g`, { serving: { kcal: 195, p: 3.1, c: 25, f: 9, sugar: 14 }, serving_g: 47 });

// ---------- Cuarta revisión: OCR real de etiquetas MX sin encabezado legible ----------
X('mx-real-por100-y', `
Información nutrimental
Tamaño de la porción: 46 g
Porciones por envase: 2
Por 100 y
Contenido energético 1900 kJ (454 kcal)
Proteínas 6.5 9
Grasas totales 239
Grasas saturadas 109
Grasas trans 25 mg
Hidratos de carbono disponibles 539
Azúcares 2.89
Azúcares añadidos 2.29
Fibra dietética 459
Sodio 671 mg
Contenido energético por envase: 209 kcal`, { per100: { kcal: 454, p: 6.5, c: 53, f: 23, sugar: 2.8, fiber: 4.5, sodium_mg: 671 }, serving_g: 46 });
X('mx-real-por-1009', `
Información nutrimental
Tamaño de la porción: 46 g
Por 1009
Contenido energético 1900 kJ (454 kcal)
Proteínas 6.5 g
Grasas totales 23 g
Hidratos de carbono disponibles 53 g`, { per100: { kcal: 454, p: 6.5, c: 53, f: 23 }, serving_g: 46 });
X('mx-sin-encabezado', `
INFORMACIÓN NUTRIMENTAL
Tamaño de la porción 46 g
Contenido energético 1900 kJ (454 kcal)
Proteínas 6.5 g
Grasas totales 23 g
Hidratos de carbono disponibles 53 g
Azúcares 2.8 g`, { per100: { kcal: 454, p: 6.5, c: 53, f: 23, sugar: 2.8 }, serving_g: 46 });
X('mx-energia-partida', `
Información nutrimental
Tamaño de la porción 31 g
Por 100 g Por porción (31 g)
Contenido energético
1 703 kJ (407 126 kcal / kcal)
Proteínas 8 g 2.5 g
Grasas totales 15 g 4.7 g
Hidratos de carbono disponibles 55 g 17 g`, { per100: { kcal: 407, p: 8, f: 15, c: 55 }, serving: { kcal: 126, p: 2.5, f: 4.7, c: 17 }, serving_g: 31 });
X('us-fat-cal-120', `
Nutrition Facts
Serving Size 1 cup (240g)
Calories 350   Fat Cal 120
Total Fat 13g
Total Carbohydrate 45g
Protein 12g`, { serving: { kcal: 350, p: 12, c: 45, f: 13 }, serving_g: 240 });
X('us-2col-grande', `
Nutrition Facts
Serving size 1 bar (50g)
        Per serving   Per container
Calories 350  1050
Total Fat 13g  39g
Total Carbohydrate 45g  135g
Total Sugars 37g  111g
Protein 6g  18g`, { serving: { kcal: 350, p: 6, c: 45, f: 13, sugar: 37 }, serving_g: 50 });
