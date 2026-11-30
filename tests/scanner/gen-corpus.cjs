// Genera el corpus de etiquetas: HTML → PNG con Chromium (varias tipografías, diseños y colores) + verdad (truth.json).
// Uso: NODE_PATH=$(npm root -g) node tests/scanner/gen-corpus.cjs <dir_salida> [n]
const pw = require('playwright'); const fs = require('fs'); const path = require('path');
const out = process.argv[2]; const N = Number(process.argv[3] || 24); fs.mkdirSync(out, { recursive: true });
let seed = 12345; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const pick = (a) => a[Math.floor(rnd() * a.length)]; const r1 = (x) => Math.round(x * 10) / 10;
const FONTS = ['Liberation Sans Narrow', 'FreeSans', 'Montserrat', 'DejaVu Sans', 'Carlito', 'Fira Sans', 'Liberation Sans', 'Bitter', 'DM Sans', 'Crimson Text', 'Caladea'];
const THEMES = [
  { bg: '#ffffff', fg: '#111', panel: '#fff', pk: '#d33' }, { bg: '#f3e9d2', fg: '#222', panel: '#fffdf5', pk: '#2a6' },
  { bg: '#1c5c3a', fg: '#101010', panel: '#f7f7f0', pk: '#fc0' }, { bg: '#c0392b', fg: '#000', panel: '#fff', pk: '#fff' },
  { bg: '#222', fg: '#f2f2f2', panel: '#2b2b2b', pk: '#fa0' }, { bg: '#ffd84a', fg: '#111', panel: '#fffbe6', pk: '#c00' },
  { bg: '#2c4a8a', fg: '#0b0b0b', panel: '#eef2fb', pk: '#fff' },
];
const LAYOUTS = ['mx2', 'mx1', 'us', 'eu', 'mxnew', 'bi', 'mx3', 'mxpar', 'usold', 'us2', 'uk', 'mxnom', 'mxnarrow'];
const NAMES = ['Barra proteica choco', 'Galletas integrales', 'Cereal de avena', 'Yogurt griego natural', 'Granola con miel', 'Papas sabor queso', 'Leche deslactosada', 'Atún en agua', 'Bebida de proteína', 'Crema de cacahuate', 'Chocolate amargo 70%', 'Tortilla de nopal'];
function product(i) {
  const layout = LAYOUTS[i % LAYOUTS.length];
  const p = r1(2 + rnd() * 30), f = r1(1 + rnd() * 24), c = r1(8 + rnd() * 60), fiber = r1(rnd() * Math.min(9, c * 0.4)), sugar = r1(rnd() * (c - fiber));
  const kcal = Math.round(4 * p + 4 * c + 9 * f + 2 * fiber);
  const sg = pick([20, 25, 28, 30, 35, 40, 45, 50, 60, 100, 125, 240]);
  const sod = Math.round(rnd() * 600);
  const per100 = { kcal, p, c, f, fiber, sugar, sodium_mg: sod };
  const k = sg / 100;
  const serving = { kcal: Math.round(kcal * k), p: r1(p * k), c: r1(c * k), f: r1(f * k), fiber: r1(fiber * k), sugar: r1(sugar * k), sodium_mg: Math.round(sod * k) };
  return { i, layout, name: NAMES[i % NAMES.length], per100, serving, serving_g: sg, spp: pick([1, 2, 4, 6, 8, 10]), font: FONTS[i % FONTS.length], theme: THEMES[Math.floor(i / 2) % THEMES.length], tableSize: pick([15, 17, 19]) };
}
const kj = (k) => Math.round(k * 4.184);
const num = (v, d = 1) => (Math.round(v * 10 ** d) / 10 ** d).toString();
function table(pr) {
  const { per100: a, serving: b, serving_g: sg, spp, layout } = pr;
  const R = (label, x, y, cls = '') => `<tr class="${cls}"><td class="l">${label}</td><td>${x}</td>${y !== undefined ? `<td>${y}</td>` : ''}</tr>`;
  const g = (v) => `${num(v)} g`;
  if (layout === 'mx3') { const pk = (x) => ({ kcal: x.kcal * spp, p: x.p * spp, f: x.f * spp, c: x.c * spp, sugar: x.sugar * spp, fiber: x.fiber * spp });
    const e = pk(b); return `<h2>INFORMACIÓN NUTRIMENTAL</h2><p>Tamaño de la porción ${sg} g<br>Porciones por envase: ${spp}</p><table><tr class="h"><td></td><td>Por 100 g</td><td>Por porción (${sg} g)</td><td>Por envase</td></tr>
    ${R('Contenido energético', `${kj(a.kcal)} kJ / ${a.kcal} kcal`, `${kj(b.kcal)} kJ / ${b.kcal} kcal`).replace('</tr>', `<td>${kj(e.kcal)} kJ / ${Math.round(e.kcal)} kcal</td></tr>`)}${[['Proteínas', 'p'], ['Grasas totales', 'f'], ['Hidratos de carbono disponibles', 'c'], ['Azúcares', 'sugar'], ['Fibra dietética', 'fiber']].map(([l, k]) => R(l, g(a[k]), g(b[k])).replace('</tr>', `<td>${g(e[k])}</td></tr>`)).join('')}${R('Sodio', `${a.sodium_mg} mg`, `${b.sodium_mg} mg`).replace('</tr>', `<td>${b.sodium_mg * spp} mg</td></tr>`)}</table>`; }
  if (layout === 'mxpar') return `<h2>INFORMACIÓN NUTRIMENTAL</h2><p style="font-size:1.05em;line-height:1.5;text-align:justify">por 100 g: Contenido energético ${kj(a.kcal)} kJ / ${a.kcal} kcal, Proteínas ${num(a.p).replace('.', rnd() < 0.3 ? ',' : '.')} g, Grasas totales ${num(a.f)}g, Hidratos de carbono disponibles ${num(a.c)}g, Azúcares ${g(a.sugar)}, Fibra dietética ${num(a.fiber)}g, Sodio ${a.sodium_mg} mg. Tamaño de la porción: ${sg} g. Contenido energético por porción ${b.kcal} kcal.</p>`;
  if (layout === 'usold') return `<div class="usbox"><h1>Nutrition Facts</h1><p>Serving Size ${sg}g<br>Servings Per Container ${spp}</p><div class="thick"></div><table><tr class="cal"><td class="l"><b>Calories</b> ${b.kcal}</td><td style="font-size:.6em;font-weight:normal">Calories from Fat ${Math.round(b.f * 9)}</td></tr>
    ${R('<b>Total Fat</b>', g(b.f), '', 'bd')}${R('<b>Sodium</b>', `${b.sodium_mg}mg`)}${R('<b>Total Carbohydrate</b>', g(b.c))}${R('&nbsp;&nbsp;Dietary Fiber', g(b.fiber))}${R('&nbsp;&nbsp;Sugars', g(b.sugar))}${R('<b>Protein</b>', g(b.p))}</table>
    <p style="font-size:.7em">* Percent Daily Values are based on a 2,000 calorie diet. Your daily values may be higher or lower depending on your calorie needs:</p><table style="font-size:.7em"><tr><td class="l"></td><td>Calories:</td><td>2,000</td><td>2,500</td></tr><tr><td class="l">Total Fat Less than</td><td>65g</td><td>80g</td></tr><tr><td class="l">Sodium Less than</td><td>2,400mg</td><td>2,400mg</td></tr><tr><td class="l">Total Carbohydrate</td><td>300g</td><td>375g</td></tr><tr><td class="l">Dietary Fiber</td><td>25g</td><td>30g</td></tr></table></div>`;
  if (layout === 'us2') return `<div class="usbox"><h1>Nutrition Facts</h1><p>${spp} servings per container<br><b>Serving size</b> ${sg}g</p><div class="thick"></div><table><tr class="h"><td></td><td>Per serving</td><td>Per container</td></tr>
    ${R('<b>Calories</b>', b.kcal, Math.round(b.kcal * spp))}${R('<b>Total Fat</b>', g(b.f), g(b.f * spp))}${R('<b>Total Carbohydrate</b>', g(b.c), g(b.c * spp))}${R('&nbsp;&nbsp;Dietary Fiber', g(b.fiber), g(b.fiber * spp))}${R('&nbsp;&nbsp;Total Sugars', g(b.sugar), g(b.sugar * spp))}${R('<b>Protein</b>', g(b.p), g(b.p * spp))}</table></div>`;
  if (layout === 'uk') return `<h2>Nutrition</h2><table><tr class="h"><td>Typical values</td><td>per 100g</td><td>Each ${sg}g portion contains</td></tr>
    ${R('Energy', `${kj(a.kcal)}kJ/${a.kcal}kcal`, `${kj(b.kcal)}kJ/${b.kcal}kcal`)}${R('Fat', g(a.f), g(b.f))}${R('Carbohydrate', g(a.c), g(b.c))}${R('of which sugars', g(a.sugar), g(b.sugar))}${R('Fibre', g(a.fiber), g(b.fiber))}${R('Protein', g(a.p), g(b.p))}${R('Salt', `${num(a.sodium_mg * 2.5 / 1000, 2)}g`, `${num(b.sodium_mg * 2.5 / 1000, 2)}g`)}</table>`;
  if (layout === 'mxnom') return `<h2>Información nutrimental</h2><p>Tamaño de la porción: ${sg} g<br>Porciones por envase: ${spp}</p><table><tr class="h"><td></td><td>Por 100 g</td></tr>
    ${R('Contenido energético', `${kj(a.kcal)} kJ (${a.kcal} kcal)`)}${R('Proteínas', `${num(a.p)} g`)}${R('Grasas totales', `${num(a.f)}g`)}${R('Hidratos de carbono disponibles', `${num(a.c)}g`)}${R('Azúcares', g(a.sugar))}${R('Fibra dietética', `${num(a.fiber)}g`)}${R('Sodio', `${a.sodium_mg} mg`)}${R('Contenido energético por envase:', `${Math.round(b.kcal * spp)} kcal`)}</table>`;
  if (layout === 'mxnarrow') return `<h2>INFORMACIÓN NUTRIMENTAL</h2><p>Tamaño de la porción ${sg} g</p><table class="narrow"><tr class="h"><td></td><td>Por 100 g</td><td>Por porción (${sg} g)</td></tr>
    <tr><td class="l">Contenido energético</td><td>${kj(a.kcal)} kJ<br>(${a.kcal}<br>kcal)</td><td>${kj(b.kcal)} kJ<br>(${b.kcal}<br>kcal)</td></tr>${R('Proteínas', `${num(a.p)}g`, `${num(b.p)}g`)}${R('Grasas totales', `${num(a.f)}g`, `${num(b.f)}g`)}${R('Hidratos de carbono disponibles', `${num(a.c)}g`, `${num(b.c)}g`)}${R('Azúcares', `${num(a.sugar)}g`, `${num(b.sugar)}g`)}</table>`;
  if (layout === 'mx2') return `<h2>INFORMACIÓN NUTRIMENTAL</h2><p>Tamaño de la porción ${sg} g<br>Porciones por envase: ${spp}</p><table><tr class="h"><td></td><td>Por 100 g</td><td>Por porción</td></tr>
    ${R('Contenido energético', `${kj(a.kcal)} kJ (${a.kcal} kcal)`, `${kj(b.kcal)} kJ (${b.kcal} kcal)`)}${R('Proteínas', g(a.p), g(b.p))}${R('Grasas totales', g(a.f), g(b.f))}${R('Hidratos de carbono disponibles', g(a.c), g(b.c))}${R('&nbsp;&nbsp;Azúcares', g(a.sugar), g(b.sugar))}${R('Fibra dietética', g(a.fiber), g(b.fiber))}${R('Sodio', `${a.sodium_mg} mg`, `${b.sodium_mg} mg`)}</table>`;
  if (layout === 'mx1') return `<h2>Información nutrimental</h2><p>Tamaño de la porción: 1 pieza (${sg} g)<br>Porciones por envase: ${spp}</p><table>
    ${R('Contenido energético', `${kj(b.kcal)} kJ (${b.kcal} kcal)`)}${R('Proteínas', g(b.p))}${R('Grasas (lípidos) totales', g(b.f))}${R('Hidratos de carbono disponibles', g(b.c))}${R('&nbsp;&nbsp;Azúcares', g(b.sugar))}${R('Fibra dietética', g(b.fiber))}${R('Sodio', `${b.sodium_mg} mg`)}</table>`;
  if (layout === 'us') return `<div class="usbox"><h1>Nutrition Facts</h1><p>${spp} servings per container<br><b>Serving size</b> ${sg}g</p><div class="thick"></div><table><tr class="cal"><td class="l"><b>Calories</b></td><td>${b.kcal}</td></tr>
    ${R('<b>Total Fat</b>', g(b.f), '', 'bd')}${R('<b>Sodium</b>', `${b.sodium_mg}mg`)}${R('<b>Total Carbohydrate</b>', g(b.c))}${R('&nbsp;&nbsp;Dietary Fiber', g(b.fiber))}${R('&nbsp;&nbsp;Total Sugars', g(b.sugar))}${R('<b>Protein</b>', g(b.p))}</table></div>`;
  if (layout === 'eu') return `<h2>Nutrition Information</h2><table><tr class="h"><td>Typical values</td><td>per 100 g</td><td>per ${sg} g serving</td></tr>
    ${R('Energy', `${kj(a.kcal)} kJ`, `${kj(b.kcal)} kJ`)}${R('', `${a.kcal} kcal`, `${b.kcal} kcal`)}${R('Fat', g(a.f), g(b.f))}${R('Carbohydrate', g(a.c), g(b.c))}${R('of which sugars', g(a.sugar), g(b.sugar))}${R('Fibre', g(a.fiber), g(b.fiber))}${R('Protein', g(a.p), g(b.p))}${R('Salt', g(a.sodium_mg * 2.5 / 1000), g(b.sodium_mg * 2.5 / 1000))}</table>`;
  if (layout === 'mxnew') return `<h2>Información nutrimental</h2><p>Contenido neto ${sg} g</p><table><tr class="h"><td></td><td>Por 100 g</td></tr>
    ${R('Contenido energético', `${a.kcal} kcal`)}${R('Proteína', g(a.p))}${R('Grasas totales', g(a.f))}${R('Carbohidratos', g(a.c))}${R('De los cuales azúcares', g(a.sugar))}${R('Fibra', g(a.fiber))}${R('Sodio', `${a.sodium_mg} mg`)}</table>`;
  return `<h2>INFORMACIÓN NUTRIMENTAL<br><small>NUTRITION FACTS</small></h2><p>Tamaño de la porción / Serving size: ${sg} g<br>Porciones por envase / Servings per container: ${spp}</p><table>
    ${R('Contenido energético / Energy', `${kj(b.kcal)} kJ (${b.kcal} kcal)`)}${R('Proteínas / Protein', g(b.p))}${R('Grasas totales / Total fat', g(b.f))}${R('Hidratos de carbono / Carbohydrates', g(b.c))}${R('Azúcares / Sugars', g(b.sugar))}${R('Fibra dietética / Dietary fiber', g(b.fiber))}${R('Sodio / Sodium', `${b.sodium_mg} mg`)}</table>`;
}
function html(pr) {
  const t = pr.theme;
  return `<!doctype html><meta charset=utf-8><style>
  body{margin:0;width:1200px;height:1600px;background:${t.bg};font-family:'${pr.font}',sans-serif;position:relative;overflow:hidden}
  .brand{position:absolute;left:60px;top:50px;font:900 78px 'Anton','Archivo Black',sans-serif;color:${t.pk};letter-spacing:2px}
  .tag{position:absolute;right:60px;top:70px;font-size:34px;color:${t.pk};transform:rotate(-6deg)}
  .panel{position:absolute;left:${120 + Math.floor(rnd() * 80)}px;top:${230 + Math.floor(rnd() * 90)}px;width:${760 + pr.tableSize * 6}px;background:${t.panel};color:${t.fg};padding:36px 40px;border:5px solid ${t.fg};font-size:${pr.tableSize + 14}px}
  h1{font-size:64px;margin:0 0 6px;border-bottom:10px solid ${t.fg}} h2{font-size:44px;margin:0 0 12px;border-bottom:4px solid ${t.fg}} small{font-size:26px} p{margin:8px 0 14px;line-height:1.35}
  table{width:100%;border-collapse:collapse} td{padding:7px 4px;border-bottom:2px solid ${t.fg}77;text-align:right;white-space:nowrap} td.l{text-align:left;white-space:normal} tr.h td{font-weight:bold;border-bottom:4px solid ${t.fg}}
  .thick{border-top:12px solid ${t.fg};margin:4px 0} table.narrow td{white-space:normal;line-height:1.1} tr.cal td{font-size:1.5em;border-bottom:8px solid ${t.fg}} .foot{position:absolute;left:60px;bottom:60px;font-size:30px;color:${t.pk};max-width:1000px}
  </style><div class=brand>${pr.name.split(' ')[0].toUpperCase()}</div><div class=tag>¡Nuevo sabor!</div><div class=panel>${table(pr)}</div>
  <div class=foot>${pr.name} · Consumir preferentemente antes de la fecha indicada · Lote L${100 + pr.i}</div>`;
}
(async () => {
  const b = await pw.chromium.launch(); const pg = await b.newPage({ viewport: { width: 1200, height: 1600 } });
  const truth = [];
  for (let i = 0; i < N; i++) {
    const pr = product(i); await pg.setContent(html(pr)); await pg.waitForTimeout(150);
    const id = `lab${String(i).padStart(2, '0')}_${pr.layout}`; await pg.screenshot({ path: path.join(out, `${id}.png`) });
    const primary = ['mx2', 'eu', 'mxnew', 'mx3', 'mxpar', 'uk', 'mxnom', 'mxnarrow'].includes(pr.layout) ? 'per100' : 'serving';
    truth.push({ id, layout: pr.layout, font: pr.font, primary, per100: pr.per100, serving: pr.serving, serving_g: pr.layout === 'mxnew' ? null : pr.serving_g, spp: pr.spp, shows: ['mx2', 'eu', 'mx3', 'uk', 'mxnarrow'].includes(pr.layout) ? 'both' : primary });
  }
  fs.writeFileSync(path.join(out, 'truth.json'), JSON.stringify(truth, null, 1)); await b.close(); console.log('base', truth.length);
})();
