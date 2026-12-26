// Selector de ejercicios a pantalla completa: búsqueda, grupos con icono, Recomendados, Recientes y selección múltiple.
import { el, clear, icon, openSheet } from '../ui.js';
import { whereSwitch, getWhere, fitsWhere } from '../where.js';
import { exTags } from '../unavailable.js';
import { searchExercises } from '../search.js';
import { normalize } from '../search.js';
import { playButton } from '../technique.js';
import { allExercises, activeCustom } from '../customex.js';
import { openCustomExerciseForm } from './customex_ui.js';

const PAGE = 40;
export function groupIcon(g) {
  const n = normalize(g || '');
  if (/pecho/.test(n)) return 'g_pecho';
  if (/espalda|trapecio/.test(n)) return 'g_espalda';
  if (/hombro/.test(n)) return 'g_hombro';
  if (/biceps|triceps|antebrazo/.test(n)) return 'g_brazo';
  if (/cuadriceps|femoral|gluteo/.test(n)) return 'g_pierna';
  if (/pantorrilla/.test(n)) return 'g_pantorrilla';
  if (/abdomen|core/.test(n)) return 'g_core';
  return 'g_otro';
}
// Ejercicios usados recientemente (más reciente primero, sin repetir)
export function recentExercises(workouts, limit = 8) {
  const seen = []; 
  for (const w of [...(workouts || [])].sort((a, b) => b.performed_on.localeCompare(a.performed_on))) {
    for (const e of w.exercises || []) { if (!seen.includes(e.exercise_id)) seen.push(e.exercise_id); if (seen.length >= limit) return seen; }
  }
  return seen;
}

// recs: [{exercise, sets, reps, sub}]; onAdd(items) recibe [{id, sets, reps}] en el orden elegido.
export function openExercisePicker(ctx, { have = new Set(), recs = [], onAdd, onCancel, title = 'Agregar ejercicios' }) {
  let query = '', group = null, limit = PAGE;
  const sel = new Map();
  let added = false;
  const sheet = openSheet(title, { onClose: () => { if (!added) onCancel?.(); } });
  const search = el('input', { class: 'input', type: 'search', placeholder: 'Buscar (ej. bíceps, press, sentadilla)', 'aria-label': 'Buscar ejercicio', autocomplete: 'off', maxlength: 60 });
  const chips = el('div', { class: 'chips', role: 'group', 'aria-label': 'Grupo muscular' });
  const groups = [null, ...ctx.data.groups];
  groups.forEach((g) => chips.append(el('button', { class: 'chip', type: 'button', on: { click: () => { group = g; limit = PAGE; fill(); } } }, g ? icon(groupIcon(g)) : null, g || 'Todos')));
  const list = el('div', { class: 'picker-list' });
  const bar = el('div', { class: 'sheet-bar hidden' });
  const addBtn = el('button', { class: 'btn primary big block', type: 'button' });
  bar.append(addBtn);
  sheet.body.append(el('div', { class: 'sheet-top' }, whereSwitch(() => { limit = PAGE; fill(); }), el('div', { class: 'search' }, icon('buscar'), search), chips), list, bar);

  const toggle = (item) => { if (sel.has(item.id)) sel.delete(item.id); else sel.set(item.id, item); refreshBar(); fill(true); };
  function refreshBar() {
    bar.classList.toggle('hidden', !sel.size);
    addBtn.textContent = sel.size === 1 ? 'Agregar 1 ejercicio' : `Agregar ${sel.size} ejercicios`;
  }
  addBtn.addEventListener('click', () => { const items = [...sel.values()]; added = true; sheet.close(); onAdd(items); });
  // "Agregar a mi entrenamiento" desde la ficha (botón de reproducir): agrega ese ejercicio junto con lo ya seleccionado.
  sheet.root.addEventListener('gt:pick-add', (ev) => {
    const id = ev.detail?.id, r = recs.find((x) => x.exercise.id === id);
    if (id && !sel.has(id)) sel.set(id, r ? { id, sets: r.sets, reps: r.reps } : { id });
    ev.preventDefault(); const items = [...sel.values()]; added = true; sheet.close(); onAdd(items);
  });

  const row = (e, sub, item) => {
    const on = sel.has(e.id);
    return el('li', { class: `list-item tight${on ? ' sel' : ''}` }, playButton(e.id, e.name),
      el('button', { class: 'pick nb', type: 'button', 'aria-pressed': String(on), 'aria-label': `${on ? 'Quitar de la selección' : 'Seleccionar'} ${e.name}`, on: { click: () => toggle(item) } },
        el('span', { class: 'grow' }, el('strong', { text: e.name }), el('span', { class: 'muted small block', text: `${sub}${exTags(ctx, e.id)}` })),
        el('span', { class: `plus${on ? ' on' : ''}`, 'aria-hidden': 'true' }, on ? icon('check') : '+')));
  };
  const muscles = (e) => [e.group, (e.primary || []).map((m) => ctx.data.muscleById[m]?.name || m).filter((n) => n !== e.group).join(', '), e.equipment].filter(Boolean).join(' · ');
  const section = (title, rows) => (rows.length ? [el('h3', { class: 'sub', text: title }), el('ul', { class: 'list' }, rows)] : []);

  function fill(keepScroll) {
    [...chips.children].forEach((c, i) => { c.classList.toggle('on', groups[i] === group); c.setAttribute('aria-pressed', String(groups[i] === group)); });
    const y = sheet.body.scrollTop;
    clear(list);
    const plain = !query && !group, w = getWhere();
    if (plain) {
      const recRows = recs.filter((r) => !have.has(r.exercise.id) && fitsWhere(r.exercise, w));
      list.append(...section('Recomendados', recRows.map((r) => row(r.exercise, r.sub || muscles(r.exercise), { id: r.exercise.id, sets: r.sets, reps: r.reps }))));
      const rec = recentExercises(ctx.workouts).filter((id) => ctx.data.exById[id] && fitsWhere(ctx.data.exById[id], w) && !have.has(id) && !recRows.some((r) => r.exercise.id === id));
      list.append(...section('Recientes', rec.map((id) => row(ctx.data.exById[id], muscles(ctx.data.exById[id]), { id }))));
    }
    if (plain) {
      const mine = activeCustom(ctx.profile, { muscles: ctx.data.muscles }).filter((e) => fitsWhere(e, w) && !have.has(e.id));
      list.append(...section('Mis ejercicios', mine.map((e) => row(e, muscles(e), { id: e.id }))));
    }
    const all = searchExercises(plain ? ctx.data.exercises : allExercises(ctx), { query, group }).filter((e) => fitsWhere(e, w));
    list.append(el('h3', { class: 'sub', text: plain ? `Ejercicios ${w === 'casa' ? 'para casa' : 'de gym'} (${all.length})` : `${all.length} resultado${all.length === 1 ? '' : 's'} ${w === 'casa' ? 'para casa' : 'de gym'}` }));
    if (!all.length) list.append(el('p', { class: 'muted pad', text: `Sin resultados ${w === 'casa' ? 'para casa' : 'de gym'}. Prueba otra palabra o crea el ejercicio.` }));
    const create = el('button', { class: `btn block${all.length ? '' : ' primary'} cx-create`, type: 'button', 'data-testid': 'cx-create', on: { click: () => openCustomExerciseForm(ctx, { name: query, onSaved: (ex) => { sel.set(ex.id, { id: ex.id }); query = ''; search.value = ''; group = null; refreshBar(); fill(); } }) } }, icon('mas'), query && !all.length ? `Crear "${query.trim().slice(0, 40)}"` : '¿No está? Crear ejercicio');
    if (!all.length) list.append(create);
    list.append(el('ul', { class: 'list' }, all.slice(0, limit).map((e) => row(e, muscles(e), { id: e.id }))));
    if (all.length > limit) list.append(el('button', { class: 'btn block', type: 'button', on: { click: () => { limit += PAGE; fill(true); } } }, `Mostrar más (${all.length - limit} restantes)`));
    if (all.length) list.append(create);
    if (keepScroll) sheet.body.scrollTop = y;
  }
  search.addEventListener('input', () => { query = search.value; limit = PAGE; fill(); });
  refreshBar(); fill();
  search.focus();
  return sheet;
}
