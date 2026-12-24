import { el, clear } from '../ui.js';
import { playButton } from '../technique.js';
import { buildBodyMap } from '../bodymap.js';
import { weekStatus } from '../stats.js';
import { STATUS_LABEL } from '../recommend.js';
import { fmtNum } from '../ui.js';

export async function render(ctx, root) {
  const status = weekStatus(ctx);
  const byId = Object.fromEntries(status.map((s) => [s.id, s]));
  root.append(el('h2', { text: 'Semana actual (lun–dom)' }), el('p', { class: 'muted small', text: 'Series efectivas de esta semana contra tu objetivo semanal.' }));

  let view = 'front', selected = null;
  const mapHost = el('div', { class: 'map-host' });
  const detail = el('section', { class: 'card', 'aria-live': 'polite' });
  const toggle = el('div', { class: 'seg', role: 'group', 'aria-label': 'Vista' });
  const maps = {};
  const mkMap = (v) => { maps[v] = buildBodyMap(v, ctx.data.muscleById, { onSelect: select, statusOf: (s) => STATUS_LABEL[s], sex: ctx.profile?.sex }); maps[v].paint(byId); return maps[v]; };

  function showMap() {
    clear(mapHost); mapHost.append((maps[view] || mkMap(view)).root);
    [...toggle.children].forEach((b) => { const on = b.dataset.view === view; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    maps[view].select(selected);
  }
  function select(id) {
    selected = id; Object.values(maps).forEach((m) => m.select(id)); showDetail();
  }
  function showDetail() {
    clear(detail);
    if (!selected) { detail.append(el('p', { class: 'muted', text: 'Toca un músculo para ver sus series y ejercicios.' })); return; }
    const s = byId[selected];
    const pct = s.target ? Math.round((s.sets / s.target) * 100) : 0;
    detail.append(el('div', { class: 'row between' }, el('h2', { text: s.name }), el('span', { class: `badge st-${s.status}`, text: STATUS_LABEL[s.status] })),
      el('p', { text: `${fmtNum(s.sets, 1)} de ${s.target} series esta semana (${pct} %)${s.sets < s.target ? ` · te faltan ${fmtNum(s.target - s.sets, 1)}` : ''}` }),
      el('p', { class: 'muted small', text: 'La meta es semanal (lunes a domingo): suma las series de todos tus entrenamientos. Cada serie cuenta 1 si el músculo es el principal del ejercicio y 0.5 si es secundario. Si te falta 1 serie o menos (media serie en metas de 3 o menos), ya cuenta como en meta.' }));
    const exs = Object.entries(s.exercises).sort((a, b) => b[1] - a[1]);
    detail.append(exs.length ? el('ul', { class: 'list' }, exs.map(([id, n]) => { const def = ctx.data.exById[id], main = def?.primary?.includes(s.id); return el('li', { class: 'list-item' }, def ? playButton(id, def.name) : null, el('span', { class: 'grow' }, el('span', { text: def?.name || id }), el('span', { class: 'muted small block', text: main ? 'Músculo principal' : `Secundario: ${fmtNum(n / 0.5)} series × 0.5` })), el('strong', { text: `${fmtNum(n, 1)}` })); }))
      : el('p', { class: 'muted', text: 'Sin series esta semana.' }));
  }

  [['front', 'Frente'], ['back', 'Espalda']].forEach(([v, label]) => toggle.append(el('button', { class: 'seg-btn', type: 'button', dataset: { view: v }, on: { click: () => { view = v; showMap(); } } }, label)));
  root.append(toggle, el('div', { class: 'card' }, mapHost,
    el('ul', { class: 'legend' }, ['green', 'yellow', 'red', 'gray'].map((k) => el('li', {}, el('span', { class: `dot st-${k}` }), `${STATUS_LABEL[k]}${{ green: ' (≥100 %)', yellow: ' (50–99 %)', red: ' (<50 %)', gray: '' }[k]}`)))));
  showMap(); showDetail();
  root.append(detail);

  // Lista accesible de todos los músculos
  // Desglose corto: de qué ejercicios salen las series de cada músculo (p. ej. "Sentadilla en Smith 3 · Prensa 3")
  const breakdown = (st) => Object.entries(st.exercises).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id, n]) => `${ctx.data.exById[id]?.name || id} ${fmtNum(n, 1)}`).join(' · ');
  root.append(el('section', { class: 'card' }, el('h2', { text: 'Todos los músculos' }), el('p', { class: 'muted small', text: 'Series de esta semana contra tu meta semanal. Toca un músculo para ver el detalle.' }), el('ul', { class: 'list', 'data-testid': 'muscle-list' }, status.map((s) =>
    el('li', {}, el('button', { class: 'pick', type: 'button', on: { click: () => { select(s.id); const v = ctx.data.muscleById[s.id].view; if (v !== 'both' && v !== view) { view = v; showMap(); } detail.scrollIntoView({ block: 'nearest' }); } } },
      el('span', { class: `dot st-${s.status}`, 'aria-hidden': 'true' }), el('span', { class: 'grow' }, el('span', { text: s.name }), breakdown(s) ? el('span', { class: 'muted tiny block muscle-from', text: breakdown(s) }) : null),
      el('span', { class: 'muted small', text: `${fmtNum(s.sets, 1)}/${s.target} · ${STATUS_LABEL[s.status]}` })))))));
}
