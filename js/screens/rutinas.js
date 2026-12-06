// "Mis rutinas" (Track): ver, usar, crear, editar, eliminar y guardar rutinas (propias, recomendadas, de la IA o de una sesión).
import { el, clear, openModal, openSheet, toast, icon, confirmDialog } from '../ui.js';
import { playButton } from '../technique.js';
import { openExercisePicker } from './picker.js';
import { routinesOf, upsertRoutine, removeRoutine, makeRoutine, normRoutine, routineGroups, SOURCES, MAX_ROUTINES, MAX_ROUTINE_EX } from '../routines.js';

const put = (n, ...c) => n.append(...c.flat(Infinity).filter((x) => x != null && x !== false));
export const myRoutines = (ctx) => routinesOf(ctx.profile, ctx.data.exById);
const setsTxt = (e) => `${e.sets} series${e.reps ? ` · ${e.reps} reps` : ''}`;

async function persistRoutines(ctx, list) {
  const prev = ctx.profile?.routines ?? null;
  ctx.profile = { ...ctx.profile, routines: list };
  try { await ctx.api.saveProfile(ctx.profile); window.dispatchEvent(new CustomEvent('gt:routines')); return true; }
  catch { ctx.profile = { ...ctx.profile, routines: prev }; toast('No se pudo guardar. Intenta de nuevo.', 'bad'); return false; }
}

/** Guarda una lista de ejercicios como rutina: pide el nombre (sugerido) y la agrega a Mis rutinas. */
export function saveRoutineFlow(ctx, items, { name = '', source = 'manual', onSaved } = {}) {
  const input = el('input', { class: 'input', maxlength: 60, value: name, 'data-testid': 'routine-name', 'aria-label': 'Nombre de la rutina' });
  const err = el('p', { class: 'field-err', role: 'alert' });
  const body = el('div', {},
    el('label', { class: 'field' }, el('span', { text: 'Nombre de la rutina' }), input, el('span', { class: 'muted tiny', text: 'Por ejemplo: Pecho y bíceps' })),
    el('p', { class: 'muted small', text: `${Math.min(items.length, MAX_ROUTINE_EX)} ejercicios` }), err);
  const m = openModal('Guardar en Mis rutinas', body);
  const save = el('button', { class: 'btn primary block', type: 'button', 'data-testid': 'routine-save', on: { click: async () => {
    const r = makeRoutine(input.value, items, source);
    if (!r) { err.textContent = input.value.trim() ? 'La rutina necesita al menos un ejercicio.' : 'Escribe un nombre.'; input.focus(); return; }
    const list = myRoutines(ctx);
    if (list.length >= MAX_ROUTINES) { err.textContent = `Llegaste al máximo de ${MAX_ROUTINES} rutinas. Elimina alguna para guardar esta.`; return; }
    save.disabled = true;
    if (await persistRoutines(ctx, upsertRoutine(list, r))) { m.close(); toast(`Guardada en Mis rutinas: ${r.name}`); onSaved?.(r); } else save.disabled = false;
  } } }, 'Guardar');
  body.append(save);
  setTimeout(() => { input.focus(); input.select(); }, 50);
  return m;
}

/** Lista de Mis rutinas. onUse(rutina) la carga en la sesión. */
export function openMyRoutines(ctx, { onUse }) {
  const sh = openSheet('Mis rutinas');
  const draw = () => {
    clear(sh.body);
    const list = myRoutines(ctx);
    put(sh.body, el('button', { class: 'btn primary block', type: 'button', 'data-testid': 'routine-new', on: { click: () => { sh.close(); editRoutine(ctx, null, { onDone: () => openMyRoutines(ctx, { onUse }) }); } } }, icon('mas'), ' Nueva rutina'));
    if (!list.length) {
      sh.body.append(el('div', { class: 'empty' }, el('strong', { text: 'Aún no tienes rutinas guardadas' }),
        el('p', { class: 'muted', text: 'Crea una aquí, o guarda la rutina recomendada, la de la IA o tu sesión con "Guardar en Mis rutinas". Cuando toque ese grupo muscular te la recomendaremos.' })));
      return;
    }
    sh.body.append(el('ul', { class: 'list', 'data-testid': 'routine-list' }, list.map((r) => el('li', { class: 'list-item' },
      el('button', { class: 'pick nb grow', type: 'button', on: { click: () => { sh.close(); routineDetail(ctx, r, { onUse, back: () => openMyRoutines(ctx, { onUse }) }); } } },
        el('span', { class: 'grow' }, el('strong', { text: r.name }),
          el('span', { class: 'muted small block', text: `${r.exercises.length} ejercicios · ${routineGroups(r, ctx.data.exById).join(', ')} · ${SOURCES[r.source]}` }))),
      el('button', { class: 'btn small primary', type: 'button', 'aria-label': `Usar ${r.name}`, on: { click: async () => { if (await onUse(r)) sh.close(); } } }, 'Usar')))));
  };
  draw();
  return sh;
}

/** Detalle: ejercicios con su botón de reproducir; Usar, Editar, Eliminar. */
export function routineDetail(ctx, r, { onUse, back }) {
  const body = el('div', {});
  const m = openModal(r.name, body);
  put(body,
    el('p', { class: 'muted small', text: `${routineGroups(r, ctx.data.exById).join(', ')} · ${SOURCES[r.source]}` }),
    el('ul', { class: 'list' }, r.exercises.map((e) => { const ex = ctx.data.exById[e.id]; return el('li', { class: 'list-item' }, playButton(ex.id, ex.name),
      el('span', { class: 'grow' }, el('strong', { text: ex.name }), el('span', { class: 'muted small block', text: setsTxt(e) }))); })),
    el('button', { class: 'btn primary block', type: 'button', 'data-testid': 'routine-use', on: { click: async () => { if (await onUse(r)) m.close(); } } }, 'Usar esta rutina'),
    el('button', { class: 'btn block', type: 'button', 'data-testid': 'routine-edit', on: { click: () => { m.close(); editRoutine(ctx, r, { onDone: back }); } } }, 'Editar'),
    el('button', { class: 'btn block danger-outline', type: 'button', 'data-testid': 'routine-del', on: { click: async () => {
      if (!(await confirmDialog('Eliminar rutina', `Se eliminará "${r.name}" de Mis rutinas.`, 'Eliminar', true))) return back?.();
      if (await persistRoutines(ctx, removeRoutine(myRoutines(ctx), r.id))) { toast('Rutina eliminada'); back?.(); }
    } } }, 'Eliminar'));
  return m;
}

/** Crear (r = null) o editar una rutina: nombre, ejercicios, series y reps. */
export function editRoutine(ctx, r, { onDone } = {}) {
  const st = { id: r?.id, name: r?.name || '', source: r?.source || 'manual', items: (r?.exercises || []).map((e) => ({ ...e })) };
  const pick = () => openExercisePicker(ctx, { title: 'Ejercicios de la rutina', have: new Set(st.items.map((i) => i.id)),
    onAdd: (items) => { items.forEach((it) => { if (!st.items.some((x) => x.id === it.id)) st.items.push({ id: it.id, sets: it.sets || 3, reps: it.reps || '8-12' }); }); form(); },
    onCancel: () => form() });
  function form() {
    const body = el('div', { class: 'routine-edit' });
    const m = openModal(r ? 'Editar rutina' : 'Nueva rutina', body);
    const name = el('input', { class: 'input', maxlength: 60, value: st.name, 'data-testid': 'routine-name', 'aria-label': 'Nombre de la rutina', on: { input: (e) => { st.name = e.target.value; } } });
    const err = el('p', { class: 'field-err', role: 'alert' });
    const rows = el('ul', { class: 'list' });
    const drawRows = () => { clear(rows); st.items.forEach((it, i) => { const ex = ctx.data.exById[it.id]; if (!ex) return;
      rows.append(el('li', { class: 'list-item routine-row' },
        el('span', { class: 'grow' }, el('strong', { text: ex.name }), el('span', { class: 'row gap small' },
          el('label', { class: 'mini' }, el('span', { class: 'muted tiny', text: 'Series' }), el('input', { class: 'input mini-in', type: 'number', inputmode: 'numeric', min: 1, max: 10, value: it.sets, 'aria-label': `Series de ${ex.name}`, on: { input: (e) => { it.sets = Math.max(1, Math.min(10, Math.round(+e.target.value) || 3)); } } })),
          el('label', { class: 'mini' }, el('span', { class: 'muted tiny', text: 'Reps' }), el('input', { class: 'input mini-in', maxlength: 12, value: it.reps || '', 'aria-label': `Repeticiones de ${ex.name}`, on: { input: (e) => { it.reps = e.target.value; } } })))),
        el('button', { class: 'icon-btn', type: 'button', 'aria-label': `Quitar ${ex.name}`, on: { click: () => { st.items.splice(i, 1); drawRows(); } } }, icon('borrar')))); }); };
    drawRows();
    put(body, el('label', { class: 'field' }, el('span', { text: 'Nombre' }), name), rows,
      el('button', { class: 'btn block', type: 'button', 'data-testid': 'routine-add-ex', on: { click: () => { m.close(); pick(); } } }, icon('mas'), ' Agregar ejercicios'), err,
      el('button', { class: 'btn primary block', type: 'button', 'data-testid': 'routine-save', on: { click: async () => {
        const rr = r ? normRoutine({ ...r, name: st.name, exercises: st.items }) : makeRoutine(st.name, st.items, 'manual');
        if (!st.name.trim()) { err.textContent = 'Escribe un nombre.'; name.focus(); return; }
        if (!rr) { err.textContent = 'Agrega al menos un ejercicio.'; return; }
        const list = myRoutines(ctx);
        if (!r && list.length >= MAX_ROUTINES) { err.textContent = `Llegaste al máximo de ${MAX_ROUTINES} rutinas.`; return; }
        if (await persistRoutines(ctx, upsertRoutine(list, rr))) { m.close(); toast(r ? 'Rutina actualizada' : `Guardada en Mis rutinas: ${rr.name}`); onDone?.(rr); }
      } } }, 'Guardar rutina'));
  }
  if (r || st.items.length) form(); else pick();
}
