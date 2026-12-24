// Silueta humana (frente / espalda) en SVG inline: un <path> por músculo, con lado izquierdo y derecho.
// Los trazos se escriben para un lado (x < 100) y se espejan automáticamente (x -> 200 - x).
import { svg } from './ui.js';

const mirror = (d) => d.replace(/(-?\d+(?:\.\d+)?)[ ,](-?\d+(?:\.\d+)?)/g, (_, x, y) => `${200 - Number(x)} ${y}`);
const both = (d) => `${d} ${mirror(d)}`;

// Contorno (no interactivo)
const BASE = [
  'M100 52 L74 58 C62 62 58 74 58 90 L62 130 C64 150 70 170 72 192 L72 200 C70 230 70 255 76 275 L80 345 L78 372 L96 372 L98 345 L99 275 L99 200 Z', // tronco + pierna
  'M60 70 C50 74 46 90 44 108 L40 132 L38 175 L36 192 L50 194 L56 176 L60 132 L66 100 Z', // brazo
];
const HEAD = { cx: 100, cy: 30, rx: 15, ry: 19 };

const FRONT = {
  trapecio: 'M98 50 L86 56 L74 60 L82 70 L98 66 Z',
  hombro_frontal: 'M70 70 C64 68 58 72 58 80 L58 94 L66 94 C70 86 72 78 70 70 Z',
  hombro_lateral: 'M56 72 C50 76 48 86 50 94 L57 94 C58 86 58 78 56 72 Z',
  pecho: 'M98 70 C88 66 78 68 72 74 C70 84 74 94 84 98 C92 100 98 98 98 92 Z',
  biceps: 'M56 98 C52 102 49 112 50 126 L60 126 C62 116 64 106 62 98 Z',
  antebrazo: 'M46 132 L58 132 L56 174 L44 174 Z',
  abdomen: 'M98 102 L86 102 C84 120 84 140 88 160 L98 168 Z',
  oblicuos: 'M84 102 L74 104 C72 120 72 140 76 160 L86 160 C82 140 82 120 84 102 Z',
  aductores: 'M99 202 L89 200 C91 224 92 244 90 262 L99 248 Z',
  cuadriceps: 'M88 200 L74 196 C72 222 74 248 79 268 L90 268 C93 244 91 222 88 200 Z',
  pantorrilla: 'M80 284 L94 284 L91 340 L83 340 Z',
};
const BACK = {
  trapecio: 'M98 50 L76 60 L84 80 L98 98 Z',
  hombro_posterior: 'M68 66 C60 66 56 72 55 80 L58 94 L68 92 Z',
  hombro_lateral: 'M56 72 C50 76 48 86 50 94 L56 94 C57 86 57 78 56 72 Z',
  espalda_media: 'M98 100 L86 90 L82 106 L88 124 L98 126 Z',
  dorsales: 'M82 108 L72 100 C68 116 70 136 78 152 L88 152 L86 128 Z',
  lumbar: 'M98 128 L88 126 L88 154 L92 168 L98 170 Z',
  triceps: 'M56 98 C52 102 49 112 50 126 L60 126 C62 116 64 106 62 98 Z',
  antebrazo: 'M46 132 L58 132 L56 174 L44 174 Z',
  gluteo: 'M98 172 L76 176 C72 190 76 204 90 206 L98 204 Z',
  femoral: 'M90 210 L75 208 C73 232 75 256 80 272 L92 272 C94 250 94 230 90 210 Z',
  pantorrilla: 'M80 282 C76 300 80 326 84 340 L92 340 C96 320 96 298 94 282 Z',
};

// ---- Figura femenina: hombros más angostos, cintura marcada, cadera más ancha que los hombros,
// muslos y glúteos más llenos, pecho redondeado, brazos y cuello más delgados, y cabello. Mismos músculos (mismos ids).
const BASE_F = [
  'M100 54 L82 59 C70 62 64 71 64 86 L66 116 C68 132 73 146 73 158 C72 172 64 184 62 204 C61 232 65 256 72 276 L79 345 L78 372 L95 372 L97 345 L98 280 L99 214 Z', // tronco + pierna
  'M66 70 C57 74 53 88 51 106 L48 130 L46 172 L45 188 L55 190 L59 172 L63 132 L69 100 Z', // brazo
];
const HEAD_F = { cx: 100, cy: 31, rx: 14, ry: 18 };
// Cabello largo: detrás de la cabeza y el cuello hasta los hombros; al frente, un fleco que deja ver la cara.
const HAIR_F = {
  front: { under: 'M100 9.5 C87 9.5 80.5 18 80.5 30 C80.5 42 79.5 52 76.5 62 C76 66 80 70 86 70 C89.5 70 92 68.5 93.5 66.5 L100 66.5 Z', over: 'M100 12 C89 12 84 17.5 84.3 29.5 C87 22 92 18.6 100 19.6 Z' },
  back: { under: null, over: 'M100 9.5 C87 9.5 80.5 18 80.5 30 C80.5 42 79.5 52 76.5 62 C76 66 80 70.5 86 71.5 C91 72.5 96 72.5 100 72.5 Z' },
};
const FRONT_F = {
  trapecio: 'M98 52 L88 57 L80 61 L86 69 L98 66 Z',
  hombro_frontal: 'M74 70 C68 68 64 72 64 80 L64 92 L70 92 C74 85 76 77 74 70 Z',
  hombro_lateral: 'M63 73 C58 77 56 86 58 93 L63 93 C64 86 64 79 63 73 Z',
  pecho: 'M98 74 C90 70 81 71 76 77 C71 87 73 100 83 105 C91 108 98 103 98 96 Z',
  biceps: 'M61 98 C57 102 54 112 55 124 L63 124 C65 114 67 106 66 98 Z',
  antebrazo: 'M51 130 L61 130 L58 170 L48 170 Z',
  abdomen: 'M98 110 L88 110 C86 126 87 142 90 158 L98 166 Z',
  oblicuos: 'M86 110 L76 112 C74 126 75 142 79 156 L88 158 C85 142 84 126 86 110 Z',
  aductores: 'M99 216 L90 211 C91 232 92 250 90 266 L99 254 Z',
  cuadriceps: 'M89 209 L69 204 C67 228 70 252 77 270 L90 270 C93 248 92 228 89 209 Z',
  pantorrilla: 'M78 286 L93 286 L91 340 L82 340 Z',
};
const BACK_F = {
  trapecio: 'M98 52 L80 61 L87 79 L98 94 Z',
  hombro_posterior: 'M72 67 C66 67 63 72 62 80 L64 92 L72 90 Z',
  hombro_lateral: 'M63 73 C58 77 56 86 58 93 L63 93 C64 86 64 79 63 73 Z',
  espalda_media: 'M98 98 L88 89 L84 104 L89 120 L98 122 Z',
  dorsales: 'M84 106 L76 100 C72 114 73 132 78 146 L88 148 L87 126 Z',
  lumbar: 'M98 124 L89 122 L88 150 L91 162 L98 164 Z',
  triceps: 'M61 98 C57 102 54 112 55 124 L63 124 C65 114 67 106 66 98 Z',
  antebrazo: 'M51 130 L61 130 L58 170 L48 170 Z',
  gluteo: 'M98 168 L77 172 C65 184 66 210 85 217 C93 219 98 213 98 208 Z',
  femoral: 'M89 221 L69 214 C67 238 70 258 77 274 L91 274 C94 254 93 236 89 221 Z',
  pantorrilla: 'M78 284 C74 302 78 326 82 340 L91 340 C95 320 95 298 93 284 Z',
};
const FIGURES = {
  M: { base: BASE, head: HEAD, neck: { x: 92, y: 46, width: 16, height: 12 }, hair: null, shapes: { front: FRONT, back: BACK } },
  F: { base: BASE_F, head: HEAD_F, neck: { x: 94, y: 46, width: 12, height: 12 }, hair: HAIR_F, shapes: { front: FRONT_F, back: BACK_F } },
};

// sex: 'F' dibuja la figura femenina; cualquier otro valor (o sin dato), la masculina.
export function buildBodyMap(view, muscleById, { onSelect, statusOf, sex = 'M' }) {
  const fig = FIGURES[sex === 'F' ? 'F' : 'M'];
  const root = svg('svg', { viewBox: '20 4 160 380', class: `bodymap fig-${sex === 'F' ? 'f' : 'm'}`, role: 'group', 'aria-label': view === 'front' ? 'Cuerpo, vista frontal' : 'Cuerpo, vista posterior' });
  const g = svg('g', { class: 'base' });
  const hair = fig.hair?.[view];
  if (hair?.under) g.append(svg('path', { d: both(hair.under), class: 'silhouette hair' }));
  g.append(svg('rect', { ...fig.neck, class: 'silhouette' }));
  g.append(svg('ellipse', { ...fig.head, class: 'silhouette' }));
  if (hair?.over) g.append(svg('path', { d: both(hair.over), class: 'silhouette hair' }));
  fig.base.forEach((d) => g.append(svg('path', { d: both(d), class: 'silhouette' })));
  root.append(g);
  const parts = svg('g', { class: 'muscles' });
  const nodes = {};
  for (const [id, d] of Object.entries(fig.shapes[view])) {
    const m = muscleById[id];
    if (!m) continue;
    const p = svg('path', { d: both(d), class: 'muscle', 'data-muscle': id, tabindex: '0', role: 'button' });
    const activate = () => onSelect(id);
    p.addEventListener('click', activate);
    p.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(); } });
    p.append(svg('title', {}, m.name));
    nodes[id] = p; parts.append(p);
  }
  root.append(parts);
  const api = {
    root,
    paint(statusMap) {
      for (const [id, p] of Object.entries(nodes)) {
        const s = statusMap[id];
        p.setAttribute('class', `muscle st-${s?.status || 'gray'}`);
        p.setAttribute('aria-label', `${muscleById[id].name}: ${s ? `${s.sets} de ${s.target} series, ${statusOf(s.status)}` : 'sin datos'}`);
      }
    },
    select(id) { for (const [k, p] of Object.entries(nodes)) p.classList.toggle('sel', k === id); },
  };
  return api;
}
export const MAPPED = { front: Object.keys(FRONT), back: Object.keys(BACK) };
export const MAPPED_F = { front: Object.keys(FRONT_F), back: Object.keys(BACK_F) };
