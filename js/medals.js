// Dibujo de las medallas (SVG). Cada nivel cambia el material y suma adornos: más ostentosa entre más alto.
// 0 Madera (vetas) · 1 Piedra (motas) · 2 Cobre (bisel) · 3 Hierro (remaches) · 4 Plata (borde dentado)
// 5 Oro (brillo) · 6 Platino (estrella de 12 puntas) · 7 Zafiro (gema) · 8 Rubí (gema + laurel)
// 9 Esmeralda (gema + laurel completo) · 10 Diamante (diamante + destellos) · 11 Maestro (corona, estrella de oro, laurel, gemas)
// 12 Legendario (2 años: oro fundido, alas, doble estrella) · 13 Celestial (3 años: rayos de sol, halo, alas blancas, estrellas)
import { svg } from './ui.js';

// [oscuro, medio, claro, tinta del ícono]
export const MATERIAL = [
  ['#5c3a1e', '#8b5a2b', '#c99a62', '#3b2412'], ['#45484d', '#7d8187', '#bfc3c8', '#2b2d30'],
  ['#7a3416', '#b4532a', '#f0a070', '#4a1e0b'], ['#2b2f35', '#5a616b', '#a3acb6', '#e9edf2'],
  ['#7c8794', '#c3cbd4', '#ffffff', '#4a525c'], ['#8a6100', '#d4a017', '#ffe680', '#5c4000'],
  ['#6d8796', '#c9dde6', '#f7fcff', '#3d5260'], ['#0a2a6b', '#1f5fd6', '#8fb8ff', '#ffffff'],
  ['#5e0518', '#c4163f', '#ff8aa3', '#ffffff'], ['#064d2b', '#13a35c', '#8ff0bf', '#ffffff'],
  ['#4f7fa0', '#bfe6ff', '#ffffff', '#1f4a66'], ['#2e0f6b', '#6d28d9', '#c9a8ff', '#ffd54a'],
  ['#2a0a00', '#c2410c', '#ffb347', '#fff1c2'], ['#0b1240', '#4f6bff', '#eef2ff', '#ffffff'],
];
const TOP_LEVEL = MATERIAL.length - 1;
const SILVER = ['#7f8da8', '#e6ecf7', '#ffffff'];
const GOLD = ['#8a6100', '#e0b02a', '#fff0a0'];
const GEM = { 7: ['#0a2a6b', '#3d7bff', '#cfe0ff'], 8: ['#5e0518', '#ff2b55', '#ffd0da'], 9: ['#064d2b', '#21d07a', '#d4ffe9'], 10: ['#7fb6d6', '#ffffff', '#ffffff'], 11: ['#5e0518', '#ff2b55', '#ffd0da'], 12: ['#5e0518', '#ff2b55', '#ffd0da'], 13: ['#7fb6d6', '#ffffff', '#ffffff'] };
const LOCKED = ['#2a2e36', '#3a3f49', '#4b515c', '#5b6270'];

const ICON = {
  training: 'M3 10h2v4H3zM5 7.5h2.4v9H5zM16.6 7.5H19v9h-2.4zM19 10h2v4h-2zM7.4 11h9.2v2H7.4z',
  nutrition: 'M12 7.6c-1.5-1.2-4-1.4-5.6.2C4.6 9.6 5 13 6.6 15.6c1.2 2 2.8 3.8 4.4 3.4.5-.1.7-.4 1-.4s.5.3 1 .4c1.6.4 3.2-1.4 4.4-3.4 1.6-2.6 2-6-.2-7.8-1.6-1.6-4.1-1.4-5.6-.2zM12 7.4c0-2.2 1.3-3.8 3.3-4.3-.1 2.2-1.3 3.9-3.3 4.3z',
  discipline: 'M12 2.5c.6 2.6 2.4 4 3.8 5.8 1.2 1.6 1.7 3 1.7 4.6a5.5 5.5 0 0 1-11 0c0-2 .9-3.6 2.4-4.8-.1 1.6.6 2.8 1.6 3.3-.4-3.4.5-6.3 1.5-8.9z',
};

let uid = 0;
const pt = (r, a) => [50 + r * Math.cos(a), 50 + r * Math.sin(a)];
const poly = (pts) => pts.map((p) => p.map((n) => n.toFixed(2)).join(',')).join(' ');
function star(points, rOut, rIn, rot = -Math.PI / 2) {
  const out = [];
  for (let i = 0; i < points * 2; i++) out.push(pt(i % 2 ? rIn : rOut, rot + (i * Math.PI) / points));
  return poly(out);
}
function gemShape(cx, cy, r, colors, diamond = false) {
  const g = svg('g', { class: 'm-gem' });
  const [dk, md, lt] = colors;
  if (diamond) { // brillante: corona y pabellón
    g.append(svg('polygon', { points: `${cx - r},${cy - r * 0.25} ${cx - r * 0.55},${cy - r * 0.8} ${cx + r * 0.55},${cy - r * 0.8} ${cx + r},${cy - r * 0.25} ${cx},${cy + r}`, fill: md, stroke: dk, 'stroke-width': 0.8 }));
    g.append(svg('polyline', { points: `${cx - r},${cy - r * 0.25} ${cx + r},${cy - r * 0.25}`, stroke: dk, 'stroke-width': 0.6, fill: 'none' }));
    g.append(svg('polyline', { points: `${cx - r * 0.55},${cy - r * 0.8} ${cx - r * 0.2},${cy - r * 0.25} ${cx},${cy + r} ${cx + r * 0.2},${cy - r * 0.25} ${cx + r * 0.55},${cy - r * 0.8}`, stroke: dk, 'stroke-width': 0.5, fill: 'none', opacity: 0.7 }));
  } else { // talla oval facetada
    g.append(svg('ellipse', { cx, cy, rx: r, ry: r * 0.82, fill: md, stroke: dk, 'stroke-width': 0.8 }));
    g.append(svg('polygon', { points: `${cx},${cy - r * 0.55} ${cx + r * 0.55},${cy} ${cx},${cy + r * 0.45} ${cx - r * 0.55},${cy}`, fill: lt, opacity: 0.55 }));
  }
  g.append(svg('circle', { cx: cx - r * 0.35, cy: cy - r * 0.3, r: r * 0.18, fill: '#fff', opacity: 0.85 }));
  return g;
}
function laurel(color, full) {
  const g = svg('g', { class: 'm-laurel' });
  const n = full ? 8 : 5;
  for (const side of [-1, 1]) {
    for (let i = 0; i < n; i++) {
      const a = Math.PI / 2 + side * (0.35 + i * (full ? 0.27 : 0.33)); // de abajo hacia arriba por cada lado
      const [x, y] = pt(37.5, a);
      const deg = (a * 180) / Math.PI + (side > 0 ? -60 : 60) + 90;
      g.append(svg('ellipse', { cx: x.toFixed(2), cy: y.toFixed(2), rx: 2.4, ry: 5.2, fill: color[1], stroke: color[0], 'stroke-width': 0.6, transform: `rotate(${deg.toFixed(1)} ${x.toFixed(2)} ${y.toFixed(2)})` }));
    }
  }
  return g;
}
const mirrorX = (d) => d.replace(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g, (_, x, y) => `${(100 - Number(x)).toFixed(2)} ${y}`);
const WING = 'M30 38 C20 26 6 20 -9 20 C-2 25 4 28 8 31 C-2 31 -7 35 -10 41 C-2 39 4 39 9 40 C1 43 -4 48 -6 54 C2 50 9 48 14 48 C8 52 4 57 3 63 C12 57 20 55 28 56 Z';
function wings(c) {
  const g = svg('g', { class: 'm-wings' });
  for (const d of [WING, mirrorX(WING)]) {
    g.append(svg('path', { d, fill: c[1], stroke: c[0], 'stroke-width': 0.8 }));
  }
  ['M26 36 C16 29 6 26 -2 25', 'M24 40 C14 37 4 36 -4 37', 'M24 45 C14 44 4 46 -2 49', 'M25 50 C17 51 10 54 6 58'].forEach((d) => { // plumas
    g.append(svg('path', { d, fill: 'none', stroke: c[0], 'stroke-width': 0.6, opacity: 0.7 }));
    g.append(svg('path', { d: mirrorX(d), fill: 'none', stroke: c[0], 'stroke-width': 0.6, opacity: 0.7 }));
  });
  return g;
}
function rays(n, rIn, rOut, color, dark) {
  const g = svg('g', { class: 'm-rays' });
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n, w = Math.PI / n * 0.55, ro = i % 2 ? rOut * 0.9 : rOut;
    g.append(svg('polygon', { points: poly([pt(rIn, a - w), pt(ro, a), pt(rIn, a + w)]), fill: color, stroke: dark, 'stroke-width': 0.3 }));
  }
  return g;
}
const sparkle = (x, y, r) => svg('path', { d: `M${x} ${y - r}L${x + r * 0.25} ${y - r * 0.25}L${x + r} ${y}L${x + r * 0.25} ${y + r * 0.25}L${x} ${y + r}L${x - r * 0.25} ${y + r * 0.25}L${x - r} ${y}L${x - r * 0.25} ${y - r * 0.25}Z`, fill: '#fff', class: 'm-sparkle' });

/** La medalla sola (viewBox 0 0 100 100). locked: en gris (niveles aún no alcanzados). */
export function medalArt(kind, level, { locked = false } = {}) {
  const L = Math.max(0, Math.min(TOP_LEVEL, level | 0));
  const [dk, md, lt, ink] = locked ? LOCKED : MATERIAL[L];
  const id = `md${++uid}`;
  const g = svg('g', { class: `medal-art lvl-${L}${locked ? ' locked' : ''}` });
  const defs = svg('defs', {},
    svg('radialGradient', { id: `${id}g`, cx: '38%', cy: '32%', r: '75%' }, svg('stop', { offset: '0%', 'stop-color': lt }), svg('stop', { offset: '55%', 'stop-color': md }), svg('stop', { offset: '100%', 'stop-color': dk })),
    svg('linearGradient', { id: `${id}r`, x1: '0', y1: '0', x2: '1', y2: '1' }, svg('stop', { offset: '0%', 'stop-color': lt }), svg('stop', { offset: '100%', 'stop-color': dk })));
  g.append(defs);
  const gold = locked ? LOCKED : L === 13 ? SILVER : GOLD;
  // Celestial: rayos de sol; Legendario y Celestial: alas
  if (L === 13) g.append(rays(32, 33, 50, locked ? LOCKED[2] : '#dfe8ff', locked ? LOCKED[0] : '#7f8da8'));
  if (L >= 12) g.append(wings(locked ? LOCKED : L === 13 ? SILVER : ['#7a3a00', '#ffb347', '#fff1c2']));
  // Fondo: estrella (Platino, Maestro y arriba) o borde dentado (Plata en adelante)
  if (L === 12) g.append(svg('polygon', { points: star(20, 46, 35, -Math.PI / 2 + Math.PI / 20), fill: locked ? LOCKED[1] : '#c2410c', stroke: locked ? LOCKED[0] : '#5a1a00', 'stroke-width': 0.6 }));
  if (L >= 11) g.append(svg('polygon', { points: star(16, 45, 34), fill: gold[1], stroke: gold[0], 'stroke-width': 0.8 }));
  else if (L >= 6 && L <= 7) g.append(svg('polygon', { points: star(12, 42, 33), fill: md, stroke: dk, 'stroke-width': 0.8 }));
  if (L >= 4 && L < 11) g.append(svg('polygon', { points: star(24, 34.5, 32.2, 0), fill: dk }));
  if (L >= 8) g.append(laurel(gold, L >= 9));
  // Disco
  g.append(svg('circle', { cx: 50, cy: 50, r: 31, fill: `url(#${id}g)`, stroke: dk, 'stroke-width': 1.6 }));
  if (L === 0) ['M28 42 C40 38 60 46 72 40', 'M26 52 C42 48 58 56 74 51', 'M29 62 C42 58 58 66 71 61'].forEach((d) => g.append(svg('path', { d, fill: 'none', stroke: dk, 'stroke-width': 1.1, opacity: 0.45 })));
  if (L === 1) [[36, 36, 1.6], [62, 34, 1.2], [70, 55, 1.8], [33, 62, 1.3], [55, 70, 1.5], [44, 48, 0.9]].forEach(([cx, cy, r]) => g.append(svg('circle', { cx, cy, r, fill: dk, opacity: 0.4 })));
  if (L >= 2) g.append(svg('circle', { cx: 50, cy: 50, r: 26.5, fill: 'none', stroke: `url(#${id}r)`, 'stroke-width': 1.6, opacity: 0.9 }));
  if (L >= 3) for (let i = 0; i < 4; i++) { const [x, y] = pt(28.8, Math.PI / 4 + (i * Math.PI) / 2); g.append(svg('circle', { cx: x.toFixed(2), cy: y.toFixed(2), r: 1.3, fill: lt, stroke: dk, 'stroke-width': 0.5 })); }
  if (L >= 5 && !locked) g.append(svg('ellipse', { cx: 40, cy: 37, rx: 13, ry: 6, fill: '#fff', opacity: 0.22, transform: 'rotate(-35 40 37)' }));
  // Ícono del logro
  g.append(svg('path', { d: ICON[kind] || ICON.training, fill: ink, transform: `translate(${50 - 12 * 1.45} ${(L >= 7 ? 53.5 : 50) - 12 * 1.45}) scale(1.45)`, opacity: locked ? 0.7 : 0.95 }));
  // Gema arriba (Zafiro en adelante)
  if (L >= 7) g.append(gemShape(50, 30.5, L === 10 ? 6.2 : 5.4, locked ? LOCKED.slice(1) : GEM[L], L === 10));
  // Halo (Celestial)
  if (L === 13) g.append(svg('ellipse', { cx: 50, cy: 5, rx: 13, ry: 3.2, fill: 'none', stroke: locked ? LOCKED[2] : '#fff6c9', 'stroke-width': 1.6, class: 'm-halo' }));
  // Corona (Maestro y arriba)
  if (L >= 11) {
    g.append(svg('path', { d: 'M36 16 L40 4 L45 12 L50 1.5 L55 12 L60 4 L64 16 Z', fill: gold[1], stroke: gold[0], 'stroke-width': 0.9 }));
    g.append(svg('rect', { x: 35.5, y: 15, width: 29, height: 4.2, rx: 1, fill: gold[1], stroke: gold[0], 'stroke-width': 0.9 }));
    if (!locked) (L === 13 ? [[40, 4, '#9ec5ff'], [50, 2, '#ffffff'], [60, 4, '#9ec5ff']] : [[40, 4, '#3d7bff'], [50, 2, '#ff2b55'], [60, 4, '#21d07a']]).forEach(([cx, cy, c]) => g.append(svg('circle', { cx, cy, r: 1.6, fill: c, stroke: gold[0], 'stroke-width': 0.4 })));
  }
  if (L >= 10 && !locked) [[20, 22, 3.6], [82, 26, 3], [80, 80, 3.4], [18, 76, 2.6], ...(L === 13 ? [[90, 52, 2.6], [10, 54, 2.4], [70, 92, 2.2], [30, 93, 2]] : [])].forEach(([x, y, r]) => g.append(sparkle(x, y, r)));
  return g;
}

/** Medalla con su contador radial alrededor. progress 0-1. */
export function medalWithRing(kind, level, progress, { size = 96, label = '' } = {}) {
  const L = Math.max(0, Math.min(TOP_LEVEL, level | 0));
  const C = 2 * Math.PI * 46.5;
  const p = Math.max(0, Math.min(1, progress || 0));
  const root = svg('svg', { viewBox: '0 0 100 100', width: size, height: size, class: 'medal-svg', role: 'img', 'aria-label': label });
  root.append(svg('circle', { cx: 50, cy: 50, r: 46.5, class: 'medal-track', fill: 'none', 'stroke-width': 4.5 }));
  root.append(svg('circle', { cx: 50, cy: 50, r: 46.5, fill: 'none', stroke: MATERIAL[L][L === 10 || L === 11 ? 0 : 1], 'stroke-width': 4.5, 'stroke-linecap': 'round',
    'stroke-dasharray': `${(C * p).toFixed(2)} ${C.toFixed(2)}`, transform: 'rotate(-90 50 50)', class: 'medal-progress' }));
  const inner = svg('g', { transform: 'translate(50 50) scale(0.8) translate(-50 -50)' }, medalArt(kind, L));
  root.append(inner);
  return root;
}
