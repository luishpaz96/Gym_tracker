import { el, clear, icon, pageHead } from '../ui.js';
import { searchExercises } from '../search.js';
import { openTechnique, playButton } from '../technique.js';
import { exTags } from '../unavailable.js';
import { whereSwitch, getWhere, fitsWhere, homeConfigured } from '../where.js';
import { allExercises } from '../customex.js';
import { openCustomExerciseForm } from './customex_ui.js';

export async function render(ctx, root) {
  let group = null, query = '', limit = 60;
  root.append(pageHead('Biblioteca', 'Busca un ejercicio y toca el botón de reproducir para ver cómo se hace.'));
  const search = el('input', { class: 'input', type: 'search', placeholder: 'Buscar ejercicio…', 'aria-label': 'Buscar ejercicio', autocomplete: 'off', maxlength: 60 });
  const chips = el('div', { class: 'chips', role: 'group', 'aria-label': 'Grupo muscular' });
  const list = el('ul', { class: 'list' });
  const count = el('p', { class: 'muted small', 'aria-live': 'polite' });
  const groups = [null, ...ctx.data.groups];
  groups.forEach((g) => chips.append(el('button', { class: 'chip', type: 'button', on: { click: () => { group = g; limit = 60; fill(); } } }, g || 'Todos')));
  function fill() {
    [...chips.children].forEach((c, i) => { c.classList.toggle('on', groups[i] === group); c.setAttribute('aria-pressed', String(groups[i] === group)); });
    clear(list);
    const w = getWhere(), res = searchExercises(allExercises(ctx), { query, group }).filter((e) => fitsWhere(e, w));
    count.textContent = `${res.length} ejercicio${res.length === 1 ? '' : 's'} ${w === 'casa' ? (homeConfigured() ? 'con el equipo de tu home gym' : 'para casa (mancuernas, banco, dominadas, fondos, ligas o peso corporal). Configura tu equipo en Cuenta → Home gym') : 'de gym'}`;
    res.slice(0, limit).forEach((e) => list.append(el('li', { class: 'list-item tight' }, playButton(e.id, e.name), el('button', { class: 'pick nb', type: 'button', 'aria-label': `Ficha de ${e.name}`, on: { click: () => openTechnique(e.id) } },
      el('span', { class: 'grow' }, el('strong', { text: e.name }), e.custom ? el('span', { class: 'badge-mine', text: 'Mío' }) : null, el('span', { class: 'muted small block', text: `${e.group} · ${e.equipment}${exTags(ctx, e.id)}` }))))));
    if (res.length > limit) list.append(el('li', {}, el('button', { class: 'btn block', type: 'button', on: { click: () => { limit += 60; fill(); } } }, `Mostrar más (${res.length - limit} restantes)`)));
    if (!res.length) list.append(el('li', { class: 'muted pad', text: w === 'casa' ? 'Sin resultados para casa. Prueba otra palabra o cambia a En el gym.' : 'Sin resultados.' }));
    list.append(el('li', {}, el('button', { class: `btn block${res.length ? '' : ' primary'}`, type: 'button', 'data-testid': 'cx-create', on: { click: () => openCustomExerciseForm(ctx, { name: query, onSaved: () => fill() }) } }, icon('mas'), '¿No está? Crear ejercicio')));
  }
  search.addEventListener('input', () => { query = search.value; limit = 60; fill(); });
  root.append(whereSwitch(() => { limit = 60; fill(); }), el('div', { class: 'search' }, icon('buscar'), search), chips, count, list);
  fill();
}
