// Track: único lugar para registrar. Rutina recomendada + buscador + series con "última vez" y sobrecarga.
import { el, clear, icon, toast, fmtDate, confirmDialog, unitToggle, pageHead, emptyState, openModal } from '../ui.js';
import { convertTyped, normUnit, resolveExerciseUnit } from '../units.js';
import { searchExercises } from '../search.js';
import { fromDisplay, toDisplay, validateSet, validateDrops, describeSet, suggestDrop, MAX_DROPS, addDays } from '../calc.js';
import { buildWorkout, lsGet, lsSet, lsDel } from '../api.js';
import { today, routine } from '../stats.js';
import { recordRemoval, sessionFor } from '../recommend.js';
import { matchRoutine, routineGroups } from '../routines.js';
import { openMyRoutines, saveRoutineFlow, myRoutines } from './rutinas.js';
import { fmtWeight } from '../units.js';
import { aiRoutineButton } from './coach.js';
import { setNoGym } from '../unavailable.js';
import { setWorkoutAdder } from '../workoutadder.js';
import { lastTime, overloadSuggestion } from '../overload.js';
import { playButton } from '../technique.js';
import { loadKind, setLabel, isBodyweight, isAssisted, usesBodyweight, currentBodyweight, dumbbellCount } from '../bodyweight.js';
import { renderGrade } from './grade.js';
import { techEvalButton } from './tecnica.js';
import { openExercisePicker } from './picker.js';
import { stepValue, weightStep, parseRest, startRest, restLeft, restAdd, restDone, clock, setProgress, currentExercise } from '../session.js';

const KEY = 'gt_draft';
const MAX_SETS = 50;
const emptySet = () => ({ w: '', r: '', rir: '', drop: false, drops: [], done: false });
const DEFAULT_REST = 90;
export const clearDraft = () => lsDel(KEY);
const loadDraft = (ctx) => {
  const d = lsGet(KEY, null);
  if (d && Array.isArray(d.exercises) && d.exercises.every((e) => ctx.data.exById[e.exercise_id])) return d;
  return null;
};

let routinesHandler = null; // un solo oyente: el del Track que está en pantalla
export async function render(ctx, root) {
  const unit = ctx.profile?.unit === 'lb' ? 'lb' : 'kg';
  let draft = loadDraft(ctx) || { performed_on: today(), plan_day: null, notes: '', unit, exercises: [] };
  // Una sesión vacía guardada otro día (p. ej. al cambiar lb/kg) no debe heredar esa fecha: es de hoy (salvo Time Machine).
  if (!draft.timeMachine && !draft.exercises.length && draft.performed_on !== today()) { draft.performed_on = today(); delete draft.startedAt; }
  let du = normUnit(ctx.profile?.unit || draft.unit);
  draft.exercises.forEach((e) => { e.unit = normUnit(e.unit || draft.unit || du); }); // cada ejercicio tiene su propia unidad
  const persist = () => lsSet(KEY, draft);
  const view = el('div');
  const restHost = el('div', { class: 'rest-host' });
  root.append(view, restHost);
  const rt = routine(ctx);
  const planReps = Object.fromEntries(rt.items.filter((i) => i.reps).map((i) => [i.exercise.id, i.reps]));
  const planRest = Object.fromEntries(rt.items.filter((i) => i.rest).map((i) => [i.exercise.id, i.rest]));
  let rest = null, restDoneAt = 0, timerEl = null, progEl = null;
  const started = () => !!draft.startedAt || draft.exercises.length > 0;
  // Time Machine: la sesión puede ser de un día pasado (draft.timeMachine). dayOf() es el día de la sesión.
  const dayOf = () => (draft.timeMachine && draft.performed_on < today() ? draft.performed_on : today());
  const longDay = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
  const TM_DAYS = 60;

  // La última unidad que elegiste en esta sesión manda sobre el historial: si cambias un ejercicio a lb,
  // los siguientes (aún sin pesos escritos) y los que agregues también quedan en lb.
  // Entre sesiones también se recuerda (en este teléfono) para ejercicios sin historial.
  const LU_KEY = `gt-last-unit:${ctx.api.user?.id || 'anon'}`;
  const storedUnit = () => { try { const v = localStorage.getItem(LU_KEY); return v === 'lb' || v === 'kg' ? v : null; } catch { return null; } };
  const newUnit = (id) => (draft?.lastUnit ? normUnit(draft.lastUnit) : resolveExerciseUnit(ctx.workouts, id, storedUnit() || du));
  const untouched = (e) => !e.unitPinned && e.sets.every((x) => x.w === '' && !(x.drops || []).some((d) => d.w !== ''));
  function setExerciseUnit(ex, u) {
    const conv = (e) => { e.sets.forEach((x) => { x.w = convertTyped(x.w, e.unit, u); (x.drops || []).forEach((d) => { d.w = convertTyped(d.w, e.unit, u); }); }); e.unit = u; };
    conv(ex); ex.unitPinned = true; draft.lastUnit = u; try { localStorage.setItem(LU_KEY, u); } catch { /* sin almacenamiento */ }
    draft.exercises.forEach((e) => { if (e !== ex && e.unit !== u && untouched(e)) conv(e); });
    persist(); draw();
  }

  function numInput(label, value, attrs, onInput) {
    const i = el('input', { class: 'input num', type: 'text', inputmode: attrs.inputmode || 'decimal', 'aria-label': label, value, maxlength: 7, placeholder: attrs.placeholder || '', autocomplete: 'off' });
    i.addEventListener('input', () => { i.value = i.value.replace(',', '.').replace(attrs.int ? /[^0-9]/g : /[^0-9.]/g, ''); onInput(i.value); persist(); });
    return i;
  }
  // Campo con −/+ (pasos de 44 px). Si está vacío, parte del valor de referencia de la última vez.
  function stepper(label, value, { step, base, int, placeholder }, onInput) {
    const inp = numInput(label, value, { int, inputmode: int ? 'numeric' : 'decimal', placeholder }, onInput);
    const go = (dir) => { inp.value = stepValue(inp.value, dir, step, { base }); onInput(inp.value); persist(); };
    return el('div', { class: 'stepper' },
      el('button', { class: 'step-btn', type: 'button', 'aria-label': `Menos ${label}`, on: { click: () => go(-1) } }, icon('minus')), inp,
      el('button', { class: 'step-btn', type: 'button', 'aria-label': `Más ${label}`, on: { click: () => go(1) } }, icon('mas')));
  }

  // ---- Última vez: una línea; al tocar se expande ----
  function lastLine(ex, def) {
    const eu = ex.unit, reps = ex.reps || planReps[def.id] || null;
    const l = lastTime(ctx.workouts, def.id, draft.performed_on);
    const box = el('div', { class: 'last' });
    const kind = loadKind(def);
    if (!l) { box.append(el('p', { class: 'tip-line', text: `Primera vez · ${overloadSuggestion([], reps, eu, kind).replace(/\.$/, '')}` })); return box; }
    const tip = overloadSuggestion(l.sets, reps, eu, kind).replace(/\.$/, '');
    const short = (x) => (kind ? setLabel(def, x, eu).replace(' × ', '×') : `${toDisplay(x.weight_kg, eu)}×${x.reps}`);
    const line = `Última vez: ${l.sets.map((x) => `${short(x)}${x.drops?.length ? '↓' : ''}`).join(', ')} · ${tip}`;
    box.append(el('button', { class: 'last-line', type: 'button', 'aria-expanded': String(!!ex.lastOpen), on: { click: () => { ex.lastOpen = !ex.lastOpen; draw(); } } }, el('span', { text: line }), icon('abajo')));
    if (ex.lastOpen) {
      box.append(el('p', { class: 'muted small', text: fmtDate(l.date) }), el('ul', { class: 'last-sets' }, l.sets.map((x, j) => el('li', { text: `Serie ${j + 1}: ${kind ? [x, ...(x.drops || []).filter((d) => +d.reps > 0)].map((d) => setLabel(def, d, eu)).join(' → ') : describeSet(x, eu, toDisplay)}` }))));
      if (reps) box.append(el('p', { class: 'muted small', text: `Rango del plan: ${reps} reps` }));
    }
    return box;
  }

  // Peso corporal: la carga es tu peso + lastre (o − asistencia en máquinas asistidas).
  function bwNote(def, unit) {
    const bw = currentBodyweight(ctx, draft.performed_on);
    const what = isAssisted(def) ? 'Captura la asistencia de la máquina; se resta de tu peso' : 'Captura solo el peso extra (lastre); vacío = sin lastre';
    return el('p', { class: 'muted small bw-note', 'data-testid': 'bw-note', text: bw
      ? `Tu peso corporal (${fmtWeight(bw, unit, 0.1)}) cuenta como la carga. ${what}.`
      : `${what}. Registra tu peso en Summary para que cuente tu peso corporal en volumen y 1RM.` });
  }
  function restSecFor(ex) { return ex.restSec || parseRest(planRest[ex.exercise_id], DEFAULT_REST); }
  function markDone(ex, s, j, base) {
    if (!s.done) {
      if (s.r === '' && base?.reps) s.r = String(base.reps);
      if (s.w === '' && base?.w !== undefined) s.w = String(base.w);
      if (s.r === '' || Number(s.r) <= 0) return toast('Captura las repeticiones de la serie.', 'bad');
      s.done = true;
      rest = startRest(restSecFor(ex), Date.now()); restDoneAt = 0;
      if (ex.sets.every((x) => x.done)) { // pasa al siguiente ejercicio pendiente
        const nx = draft.exercises.findIndex((e) => e !== ex && e.sets.some((x) => !x.done));
        if (nx >= 0) { draft.exercises.forEach((e) => { e.open = false; }); draft.exercises[nx].open = true; }
      }
    } else s.done = false;
    persist(); draw(); drawRest();
  }

  function setBlock(ex, s, j, l) {
    const def = ctx.data.exById[ex.exercise_id];
    const db = dumbbellCount(def);
    const wLab = isBodyweight(def) ? `Lastre (${ex.unit})` : isAssisted(def) ? `Asistencia (${ex.unit})` : db === 2 ? `Por mancuerna (${ex.unit})` : db === 1 ? `Mancuerna (${ex.unit})` : `Peso (${ex.unit})`;
    const p = l?.sets[j] || l?.sets[l.sets.length - 1];
    const base = p ? { w: toDisplay(p.weight_kg, ex.unit), reps: p.reps } : null;
    s.drops ||= [];
    const rirOn = s.rirOn || s.rir !== '';
    const block = el('div', { class: `set${s.done ? ' done' : ''}`, role: 'group', 'aria-label': `Serie ${j + 1}` });
    block.append(el('div', { class: 'row between' },
      el('strong', { text: `Serie ${j + 1}${s.drop ? ' · drop set' : ''}` }),
      el('button', { class: 'icon-btn', type: 'button', 'aria-label': `Más opciones de la serie ${j + 1}`, 'aria-expanded': String(!!s.menu), on: { click: () => { s.menu = !s.menu; draw(); } } }, icon('mas3'))));
    block.append(el('div', { class: 'set-grid' },
      el('div', {}, el('span', { class: 'set-lab', text: wLab }), stepper(`${wLab.split(' (')[0].toLowerCase()} serie ${j + 1}`, s.w, { step: weightStep(ex.unit), base: base?.w, placeholder: base ? String(base.w) : '0' }, (v) => { s.w = v; })),
      el('div', {}, el('span', { class: 'set-lab', text: 'Reps' }), stepper(`repeticiones serie ${j + 1}`, s.r, { step: 1, int: true, base: base?.reps, placeholder: base ? String(base.reps) : '0' }, (v) => { s.r = v; }))));
    if (rirOn) block.append(el('label', { class: 'rir-line' }, el('span', { class: 'muted small', text: 'RIR (reps en reserva)' }), numInput(`RIR serie ${j + 1}`, s.rir, { int: true, inputmode: 'numeric', placeholder: '–' }, (v) => { s.rir = v; })));
    if (s.menu) block.append(el('div', { class: 'set-menu' },
      el('button', { class: `btn small${rirOn ? ' on' : ''}`, type: 'button', 'aria-pressed': String(rirOn), on: { click: () => { s.rirOn = !rirOn; if (!s.rirOn) s.rir = ''; draw(); } } }, 'RIR'),
      el('button', { class: `btn small${s.drop ? ' on' : ''}`, type: 'button', 'aria-pressed': String(!!s.drop), on: { click: () => { s.drop = !s.drop; if (s.drop && !s.drops.length) s.drops.push({ w: '', r: '' }); persist(); draw(); } } }, 'Drop set'),
      el('button', { class: 'btn small danger-o', type: 'button', on: { click: () => { ex.sets.splice(j, 1); persist(); draw(); } } }, 'Quitar serie')));
    if (s.drop) block.append(dropPanel(ex, s, j));
    block.append(el('button', { class: `btn block done-btn${s.done ? ' on' : ' primary'}`, type: 'button', 'aria-pressed': String(!!s.done), on: { click: () => markDone(ex, s, j, base) } },
      icon('check'), s.done ? 'Hecha (toca para deshacer)' : 'Serie hecha'));
    return block;
  }

  function exerciseCard(ex, idx) {
    const def = ctx.data.exById[ex.exercise_id];
    const l = lastTime(ctx.workouts, def.id, draft.performed_on);
    const open = !!ex.open;
    const doneN = ex.sets.filter((x) => x.done).length;
    const card = el('section', { class: `card ex${open ? ' open' : ''}${doneN === ex.sets.length && doneN ? ' complete' : ''}`, 'data-ex': ex.exercise_id });
    card.append(el('div', { class: 'ex-top' },
      el('button', { class: 'ex-head', type: 'button', 'aria-expanded': String(open), 'aria-label': `${def.name}, ${doneN} de ${ex.sets.length} series. ${open ? 'Contraer' : 'Expandir'}`,
        on: { click: () => { const was = open; draft.exercises.forEach((e) => { e.open = false; }); ex.open = !was; persist(); draw(); } } },
        el('span', { class: 'grow' }, el('strong', { text: def.name }), el('span', { class: 'muted small block', text: `${doneN}/${ex.sets.length} series${doneN === ex.sets.length && doneN ? ' ✓' : ''}` })), icon('abajo')),
      playButton(def.id, def.name)));
    if (!open) return card;
    card.append(lastLine(ex, def));
    if (usesBodyweight(def)) card.append(bwNote(def, ex.unit));
    card.append(el('div', { class: 'row between gap' }, el('span', { class: 'muted small', text: 'Unidad de este ejercicio' }), unitToggle(ex.unit, (u) => setExerciseUnit(ex, u), `Unidad de ${def.name}`)));
    ex.sets.forEach((s, j) => card.append(setBlock(ex, s, j, l)));
    card.append(techEvalButton(ctx, def, () => ex, draft.performed_on)); // IA: evalúa tu técnica con video
    card.append(el('div', { class: 'row gap' },
      el('button', { class: 'btn grow', type: 'button', on: { click: () => {
        if (ex.sets.length >= MAX_SETS) return toast(`Máximo ${MAX_SETS} series por ejercicio`, 'bad');
        ex.sets.push(emptySet()); persist(); draw();
      } } }, '+ Serie'),
      el('button', { class: 'btn danger-o', type: 'button', 'aria-label': `Quitar ${def.name}`, on: { click: async () => {
        if ((doneN || ex.sets.some((x) => x.w || x.r)) && !(await confirmDialog('Quitar ejercicio', `Se borrarán las series de ${def.name} de esta sesión.`, 'Quitar', true))) return;
        draft.exercises.splice(idx, 1); persist(); draw();
        if (rt.items.some((i) => i.exercise.id === def.id)) { // venía de la rutina recomendada: aprender para no volver a sugerirlo
          ctx.profile = { ...ctx.profile, rec_feedback: recordRemoval(ctx.profile?.rec_feedback, def.id, today()) };
          Promise.resolve(ctx.api.saveProfile(ctx.profile)).catch(() => {});
        }
      } } }, 'Quitar ejercicio')),
      el('button', { class: 'link small nogym-link', type: 'button', 'data-testid': 'nogym-card', on: { click: async () => {
        if ((doneN || ex.sets.some((x) => x.w || x.r)) && !(await confirmDialog('No está en mi gym', `Se quitará ${def.name} de esta sesión y ya no te lo recomendaremos. Puedes volver a activarlo desde su ficha (botón de reproducir).`, 'Quitar', true))) return;
        draft.exercises.splice(idx, 1); persist();
        await setNoGym(ctx, def, true); draw();
      } } }, 'No está en mi gym'));
    return card;
  }

  // Drop sets: sub-panel con Drop 1…6 (peso y reps en la unidad del ejercicio)
  function dropPanel(ex, s, j) {
    const panel = el('div', { class: 'drop-panel', role: 'group', 'aria-label': `Drops de la serie ${j + 1}` });
    s.drops.forEach((d, k) => {
      const prev = k === 0 ? s.w : s.drops[k - 1].w;
      const sug = suggestDrop(prev, ex.unit);
      panel.append(el('div', { class: 'drop-row' },
        el('span', { class: 'drop-no', text: `Drop ${k + 1}` }),
        numInput(`Peso drop ${k + 1} serie ${j + 1}`, d.w, { placeholder: sug ? String(sug) : '0' }, (v) => { d.w = v; }),
        numInput(`Repeticiones drop ${k + 1} serie ${j + 1}`, d.r, { int: true, inputmode: 'numeric', placeholder: '0' }, (v) => { d.r = v; }),
        el('button', { class: 'icon-btn', type: 'button', 'aria-label': `Quitar drop ${k + 1} de la serie ${j + 1}`, on: { click: () => { s.drops.splice(k, 1); if (!s.drops.length) s.drop = false; persist(); draw(); } } }, icon('cerrar'))));
    });
    panel.append(el('button', { class: 'btn small', type: 'button', on: { click: () => {
      if (s.drops.length >= MAX_DROPS) return toast(`Máximo ${MAX_DROPS} drops por serie`, 'bad');
      s.drops.push({ w: '', r: '' }); persist(); draw();
    } } }, '+ Drop'));
    return panel;
  }

  function begin() { if (!draft.startedAt) { draft.startedAt = Date.now(); if (!draft.timeMachine) draft.performed_on = today(); persist(); } }
  function addMany(items) {
    begin();
    items.forEach((it) => {
      if (draft.exercises.some((e) => e.exercise_id === it.id)) return;
      draft.exercises.push({ exercise_id: it.id, unit: newUnit(it.id), reps: it.reps || planReps[it.id] || null, sets: Array.from({ length: it.sets || 3 }, emptySet) });
    });
    if (!draft.exercises.some((e) => e.open)) { const c = currentExercise(draft.exercises); if (c >= 0) draft.exercises[c].open = true; }
    persist(); toast(items.length === 1 ? `Agregado: ${ctx.data.exById[items[0].id].name}` : `Se agregaron ${items.length} ejercicios`); draw(); window.scrollTo({ top: 0 });
  }
  // La ficha del ejercicio (botón de reproducir) puede agregarlo a esta sesión mientras Track está en pantalla.
  // active: solo este dibujo de Track (su vista sigue en pantalla). has: la sesión guardada, que siempre está al día.
  setWorkoutAdder({ active: () => view.isConnected, has: (id) => ((loadDraft(ctx)?.exercises) || []).some((e) => e.exercise_id === id),
    // "Ya está en tu entrenamiento": cierra el buscador si está abierto, abre su tarjeta y la muestra.
    show: (id) => {
      document.querySelector('.sheet-root .sheet-head button')?.click();
      const i = draft.exercises.findIndex((e) => e.exercise_id === id); if (i < 0) return;
      draft.exercises.forEach((e, k) => { e.open = k === i; }); persist(); draw();
      setTimeout(() => view.querySelector(`[data-ex="${CSS.escape(id)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
    },
    add: (id) => { // si el buscador está abierto, él agrega este ejercicio junto con su selección
      const ev = new CustomEvent('gt:pick-add', { detail: { id }, cancelable: true });
      const sh = document.querySelector('.sheet-root'); if (sh && !sh.dispatchEvent(ev)) return;
      addMany([{ id }]);
    } });
  function openPicker() {
    const recs = rt.items.map((i) => ({ exercise: i.exercise, sets: i.sets, reps: i.reps, sub: i.source === 'plan' ? `Del plan${i.muscles.length ? ' · ' + i.reason.replace('Del plan · ', '') : ''}` : i.reason }));
    openExercisePicker(ctx, { have: new Set(draft.exercises.map((e) => e.exercise_id)), recs, onAdd: addMany });
  }

  async function useRoutine() {
    if (draft.exercises.length && !(await confirmDialog('Usar esta rutina', 'Se reemplazarán los ejercicios de tu sesión actual.', 'Reemplazar'))) return;
    draft = { performed_on: dayOf(), timeMachine: dayOf() !== today(), plan_day: rt.next?.session?.name || null, notes: '', unit: du, startedAt: Date.now(),
      exercises: rt.items.map((i, k) => ({ exercise_id: i.exercise.id, unit: newUnit(i.exercise.id), reps: i.reps, open: k === 0, sets: Array.from({ length: i.sets }, emptySet) })) };
    persist(); draw();
  }

  // Rutina con IA: reemplaza la sesión (solo se ofrece antes de empezar) con los ejercicios que propuso la IA.
  function useAiRoutine(res) {
    draft = { performed_on: dayOf(), timeMachine: dayOf() !== today(), plan_day: rt.next?.date === today() ? rt.next.session.name : (res.title || null), notes: '', unit: du, startedAt: Date.now(),
      exercises: res.items.map((i, k) => ({ exercise_id: i.exercise_id, unit: newUnit(i.exercise_id), reps: i.reps || planReps[i.exercise_id] || null, ...(i.rest_s ? { restSec: i.rest_s } : {}), open: k === 0, sets: Array.from({ length: i.sets }, emptySet) })) };
    persist(); draw(); return true;
  }

  const dayName = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('es-MX', { weekday: 'long' });

  // ---- Mis rutinas ----
  if (routinesHandler) window.removeEventListener('gt:routines', routinesHandler);
  routinesHandler = () => { if (view.isConnected && !started()) draw(); }; // al guardar/editar/eliminar: contador y rutina sugerida al día
  window.addEventListener('gt:routines', routinesHandler);
  async function useSaved(r) {
    if (draft.exercises.length && !(await confirmDialog('Usar esta rutina', 'Se reemplazarán los ejercicios de tu sesión actual.', 'Reemplazar'))) return false;
    const exs = r.exercises.filter((e) => ctx.data.exById[e.id]);
    draft = { performed_on: dayOf(), timeMachine: !!draft.timeMachine && dayOf() !== today(), plan_day: r.name, notes: '', unit: du, startedAt: Date.now(),
      exercises: exs.map((e, k) => ({ exercise_id: e.id, unit: newUnit(e.id), reps: e.reps || null, ...(e.rest ? { restSec: e.rest } : {}), open: k === 0, sets: Array.from({ length: e.sets }, emptySet) })) };
    persist(); draw(); return true;
  }
  const restSecOf = (txt) => { if (!txt) return null; const n = parseRest(txt, null); return Number.isFinite(n) && n > 0 ? n : null; };
  const saveRecommended = () => saveRoutineFlow(ctx, rt.items.map((i) => ({ id: i.exercise.id, sets: i.sets, reps: i.reps, rest: restSecOf(i.rest) })), { name: rt.next?.session?.name || 'Rutina recomendada', source: 'recomendada' });
  const saveSession = () => saveRoutineFlow(ctx, draft.exercises.map((e) => ({ id: e.exercise_id, sets: Math.max(1, e.sets.length), reps: e.reps || null, rest: e.restSec || null })), { name: draft.plan_day || '', source: 'sesion' });
  // Rutina guardada que coincide con la sesión que toca (mismo nombre o mismos músculos).
  function savedForCard(session, when) {
    const r = matchRoutine(myRoutines(ctx), session, ctx.data.exById); if (!r) return null;
    return el('section', { class: 'card routine saved-match', 'data-testid': 'saved-match' }, el('p', { class: 'eyebrow', text: 'De Mis rutinas' }),
      el('h2', { text: r.name }), el('p', { class: 'muted', text: `${when} toca ${session.name.toLowerCase()} · ${routineGroups(r, ctx.data.exById).join(', ')}` }),
      el('ul', { class: 'list' }, r.exercises.map((e) => { const ex = ctx.data.exById[e.id]; return el('li', { class: 'list-item' }, playButton(ex.id, ex.name),
        el('span', { class: 'grow' }, el('strong', { text: ex.name }), el('span', { class: 'muted small block', text: `${e.sets} series${e.reps ? ` · ${e.reps} reps` : ''}` }))); })),
      el('button', { class: 'btn primary block', type: 'button', 'data-testid': 'saved-use', on: { click: () => useSaved(r) } }, 'Usar mi rutina'));
  }

  // ---- Time Machine: registrar un entrenamiento de un día pasado ----
  function openTimeMachine() {
    const min = addDays(today(), -TM_DAYS), max = addDays(today(), -1);
    const input = el('input', { class: 'input', type: 'date', min, max, value: draft.timeMachine ? draft.performed_on : max, 'data-testid': 'tm-date', 'aria-label': 'Día a registrar' });
    const err = el('p', { class: 'field-err', role: 'alert' });
    const quick = (n, t) => el('button', { class: 'chip', type: 'button', on: { click: () => { input.value = addDays(today(), -n); } } }, t);
    const body = el('div', {}, el('p', { class: 'muted', text: '¿Se te olvidó registrar un entrenamiento? Elige el día y regístralo como si fuera hoy.' }),
      el('div', { class: 'chips' }, quick(1, 'Ayer'), quick(2, 'Antier')), el('label', { class: 'field' }, el('span', { text: 'Día' }), input), err);
    const m = openModal('Time Machine', body);
    body.append(el('button', { class: 'btn primary block', type: 'button', 'data-testid': 'tm-go', on: { click: () => {
      const v = input.value;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || v < min || v > max) { err.textContent = `Elige un día entre los últimos ${TM_DAYS} días (no hoy).`; return; }
      draft.performed_on = v; draft.timeMachine = true; persist(); m.close(); draw(); window.scrollTo({ top: 0 });
    } } }, 'Ir a ese día'));
  }
  function exitTimeMachine() { draft.performed_on = today(); draft.timeMachine = false; persist(); draw(); }
  const tmBanner = () => el('section', { class: 'card tm-banner', 'data-testid': 'tm-banner' },
    el('div', { class: 'row gap' }, icon('tiempo'), el('div', { class: 'grow' }, el('p', { class: 'eyebrow', text: 'Time Machine' }), el('strong', { text: `Registrando el ${longDay(draft.performed_on)}` }))),
    el('div', { class: 'row gap' }, el('button', { class: 'btn small grow', type: 'button', on: { click: openTimeMachine } }, 'Cambiar fecha'),
      el('button', { class: 'btn small grow', type: 'button', 'data-testid': 'tm-exit', on: { click: exitTimeMachine } }, 'Volver a hoy')));
  // Lo que tocaba ese día según el plan (y tu rutina guardada para ese grupo, si hay).
  function tmDayCards() {
    const d = draft.performed_on, s = sessionFor(ctx.plan, d), had = (ctx.workouts || []).some((w) => w.performed_on === d);
    const out = [];
    if (had) out.push(el('p', { class: 'banner warn', text: 'Ya tienes un entrenamiento registrado ese día. Si registras otro, se guardarán los dos.' }));
    if (s) {
      out.push(savedForCard(s.session, 'Ese día'));
      out.push(el('section', { class: 'card routine' }, el('p', { class: 'eyebrow', text: 'Según tu plan' }), el('h2', { text: s.session.name }),
        el('p', { class: 'muted', text: `Esto tocaba el ${longDay(d)}` }),
        el('button', { class: 'btn block', type: 'button', 'data-testid': 'tm-plan', on: { click: () => useSaved({ name: s.session.name, exercises: (s.session.exercises || []).filter((e) => ctx.data.exById[e.id]).map((e) => ({ id: e.id, sets: Array.isArray(e.sets) ? e.sets.length : Math.max(1, Math.min(10, +e.sets || 3)), reps: e.reps || null })) }) } }, 'Usar la rutina de ese día')));
    }
    return out;
  }

  function routineCard() {
    const card = el('section', { class: 'card routine' }, el('p', { class: 'eyebrow', text: 'Rutina recomendada' }));
    if (!rt.next && !rt.items.length) { card.append(el('p', { class: 'muted', text: 'No hay sesión del plan próxima. Empieza un entrenamiento libre y elige tus ejercicios.' })); return card; }
    if (rt.next) {
      const isToday = rt.next.date === today();
      card.append(el('h2', { text: rt.next.session.name }), el('p', { class: 'muted', text: `${isToday ? 'Hoy' : 'Próxima'} · ${fmtDate(rt.next.date)} · ${rt.next.phase.name}` }));
      if (rt.next.movedFrom) card.append(el('p', { class: 'tip-line', 'data-testid': 'moved-note', text: `Pendiente del ${dayName(rt.next.movedFrom)}: ${rt.next.planned.name} ya la hiciste esta semana` }));
    }
    const wk = rt.week;
    if (wk?.complete && rt.next && rt.next.date > addDays(wk.week, 6)) card.append(el('p', { class: 'tip-line', 'data-testid': 'week-done', text: `¡Ya hiciste las ${wk.slots.length} sesiones de esta semana!` }));
    if (rt.needs.length) card.append(el('div', { class: 'needs' }, rt.needs.slice(0, 4).map((n) => el('span', { class: `badge st-${n.status}`, text: n.text }))));
    if (rt.basis) card.append(el('p', { class: 'basis small', text: rt.basis.label }));
    const CHIP = { last: 'Semana pasada', swap: 'Cambio sugerido', deficit: 'Para el semáforo', plan: 'Del plan' };
    card.append(el('ul', { class: 'list' }, rt.items.map((it) => {
      const eu = resolveExerciseUnit(ctx.workouts, it.exercise.id, du);
      const lastTxt = it.last ? `Última vez: ${it.last.sets.map((x) => setLabel(it.exercise, x, eu)).join(', ')}` : '';
      const hint = it.last ? overloadSuggestion(it.last.sets, it.reps, eu, loadKind(it.exercise)) : '';
      const why = it.source === 'swap' ? `${it.reason.replace('Cambio sugerido: ', '')} · en lugar de ${it.swapFor.name}` : it.source === 'deficit' ? it.reason : it.source === 'last' ? it.reason.replace('Semana pasada · ', '') : it.reason;
      return el('li', { class: 'list-item' }, playButton(it.exercise.id, it.exercise.name), el('div', { class: 'grow' },
        el('strong', { text: it.exercise.name }),
        el('div', { class: 'muted small', text: `${it.sets} series${it.reps ? ` · ${it.reps} reps` : ''}${it.rest ? ` · descanso ${it.rest}` : ''}` }),
        lastTxt ? el('div', { class: 'muted small', text: `${lastTxt}${hint ? ' · ' + hint : ''}` }) : null,
        el('div', { class: 'row gap wrap' }, el('span', { class: `chip-tag ${it.source}`, text: CHIP[it.source] || 'Del plan' }), el('span', { class: `chip-src ${it.source}`, text: why }))));
    })));
    if (rt.items.length) card.append(el('button', { class: 'btn block', type: 'button', 'data-testid': 'rec-save', on: { click: saveRecommended } }, 'Guardar en Mis rutinas'));
    return card;
  }

  // ---- Guardar ----
  async function save(btn) {
    const exercises = [];
    for (const ex of draft.exercises) {
      const sets = [];
      for (const s of ex.sets) {
        if (s.r === '' && s.w === '') continue;
        const set = { unit: ex.unit, weight_kg: fromDisplay(s.w === '' ? 0 : s.w, ex.unit), reps: s.r === '' ? 0 : Number(s.r), rir: s.rir === '' ? null : Number(s.rir) };
        if (s.drop) {
          set.drops = [];
          for (const d of s.drops || []) {
            if (d.r === '' && d.w === '') continue;
            set.drops.push({ weight_kg: fromDisplay(d.w === '' ? 0 : d.w, ex.unit), reps: d.r === '' ? 0 : Number(d.r), unit: ex.unit });
          }
          const de = validateDrops(set.drops);
          if (de) return toast(`${ctx.data.exById[ex.exercise_id].name}: ${de}`, 'bad');
          set.drops = set.drops.filter((d) => d.reps > 0);
        }
        const err = validateSet(set);
        if (err) return toast(`${ctx.data.exById[ex.exercise_id].name}: ${err}`, 'bad');
        if (set.reps > 0) sets.push(set);
      }
      if (sets.length) exercises.push({ exercise_id: ex.exercise_id, sets });
    }
    if (!exercises.length) return toast('Agrega al menos una serie con repeticiones.', 'bad');
    btn.disabled = true;
    try {
      const w = buildWorkout({ performed_on: draft.performed_on, plan_day: draft.plan_day, notes: draft.notes, exercises });
      const res = await ctx.api.saveWorkout(w);
      clearDraft(); rest = null; clear(restHost);
      draft = { performed_on: today(), plan_day: null, notes: '', unit: du, exercises: [] }; // la sesión terminada ya no está en curso
      const before = ctx.workouts;
      await ctx.refresh();
      ctx.workouts = ctx.workouts.some((x) => x.id === w.id) ? ctx.workouts : [w, ...before];
      showResult(w, res.queued);
    } catch (e) { toast('No se pudo guardar. Revisa los datos e intenta otra vez.', 'bad'); console.warn(e?.message); }
    finally { btn.disabled = false; }
  }

  function showResult(w, queued) {
    clear(view);
    view.append(...[pageHead('Sesión guardada', `Del ${longDay(w.performed_on)}. Así te fue: calificación por ejercicio y volumen total.`),
      queued ? el('p', { class: 'banner warn', text: 'Sin conexión: se guardó en este dispositivo y se subirá al reconectar.' }) : null,
      el('section', { class: 'card' }, el('h2', { text: 'Tu calificación' }), renderGrade(ctx, w)),
      el('div', { class: 'row gap' },
        el('button', { class: 'btn primary grow', type: 'button', on: { click: () => { location.hash = '#/summary'; } } }, 'Ver Summary'),
        el('button', { class: 'btn grow', type: 'button', on: { click: () => { location.hash = '#/track'; location.reload(); } } }, 'Listo'))].filter(Boolean));
  }

  async function setUnit(u) {
    draft.exercises.forEach((e) => { e.sets.forEach((x) => { x.w = convertTyped(x.w, e.unit, u); (x.drops || []).forEach((d) => { d.w = convertTyped(d.w, e.unit, u); }); }); e.unit = u; });
    du = u; draft.unit = u; draft.lastUnit = u; try { localStorage.setItem(LU_KEY, u); } catch { /* sin almacenamiento */ } persist();
    ctx.profile = { ...ctx.profile, unit: u };
    try { await ctx.api.saveProfile(ctx.profile); } catch { toast('Unidad cambiada (no se pudo guardar la preferencia)', 'bad'); }
    draw();
  }

  // ---- Descanso: hoja inferior con cuenta regresiva ----
  function drawRest() {
    clear(restHost);
    if (!rest) return;
    const ex = draft.exercises.find((e) => e.open);
    const adj = (sec) => { rest = restAdd(rest, sec, Date.now()); if (ex) { ex.restSec = Math.max(15, rest.total); persist(); } drawRest(); };
    const label = el('strong', { class: 'rest-time', 'aria-hidden': 'true' });
    const live = el('span', { class: 'sr-only', role: 'timer', 'aria-live': 'off' });
    const bar = el('div', { class: 'rest-bar' }, el('div', { class: 'rest-fill' }));
    restHost.append(el('div', { class: 'rest-spacer', 'aria-hidden': 'true' }), el('div', { class: 'rest-sheet', role: 'region', 'aria-label': 'Descanso entre series' },
      el('div', { class: 'row between' }, el('span', { class: 'muted', text: 'Descanso' }), label, live),
      bar,
      el('div', { class: 'row gap' },
        el('button', { class: 'btn small', type: 'button', on: { click: () => adj(-15) } }, '−15 s'),
        el('button', { class: 'btn small', type: 'button', on: { click: () => adj(15) } }, '+15 s'),
        el('button', { class: 'btn small primary grow', type: 'button', on: { click: () => { rest = null; drawRest(); } } }, 'Saltar'))));
    progEl = { label, fill: bar.firstChild, live }; updateRest();
  }
  function updateRest() {
    if (!rest || !progEl) return;
    const now = Date.now(), left = restLeft(rest, now);
    progEl.label.textContent = restDone(rest, now) ? '¡Listo!' : clock(left);
    progEl.fill.style.width = `${Math.min(100, Math.max(0, Math.round(100 * (1 - left / Math.max(1, rest.total)))))}%`;
    if (restDone(rest, now)) {
      if (!restDoneAt) { restDoneAt = now; try { navigator.vibrate?.([200, 100, 200]); } catch { /* sin vibración */ } progEl.live.textContent = 'Descanso terminado'; progEl.live.setAttribute('aria-live', 'assertive'); }
      else if (now - restDoneAt > 4000) { rest = null; drawRest(); }
    }
  }
  const tick = setInterval(() => {
    if (!view.isConnected) { clearInterval(tick); return; }
    if (timerEl && draft.startedAt) timerEl.textContent = clock((Date.now() - draft.startedAt) / 1000);
    updateRest();
  }, 1000);

  function draw() {
    clear(view); timerEl = null;
    if (!started()) {
      const myBtn = el('button', { class: 'btn block', type: 'button', 'data-testid': 'my-routines', on: { click: () => openMyRoutines(ctx, { onUse: useSaved }) } }, `Mis rutinas${myRoutines(ctx).length ? ` (${myRoutines(ctx).length})` : ''}`);
      if (draft.timeMachine && draft.performed_on < today()) {
        view.append(pageHead('Track', 'Registra un entrenamiento que olvidaste.'), tmBanner(),
          el('div', { class: 'start-box' },
            el('button', { class: 'btn primary big block', type: 'button', 'data-testid': 'tm-start', on: { click: () => { begin(); draw(); openPicker(); } } }, 'Elegir ejercicios'), myBtn),
          ...tmDayCards().filter(Boolean));
        return;
      }
      view.append(pageHead('Track', 'Registra tu entrenamiento: pesos, repeticiones y descansos.'),
        el('div', { class: 'start-box' },
          el('button', { class: 'btn primary big block', type: 'button', on: { click: () => { begin(); draw(); openPicker(); } } }, 'Empezar entrenamiento'),
          rt.items.length ? el('button', { class: 'btn big block', type: 'button', on: { click: useRoutine } }, 'Usar rutina recomendada') : null,
          aiRoutineButton(ctx, useAiRoutine),
          el('div', { class: 'row gap' }, el('div', { class: 'grow' }, myBtn),
            el('button', { class: 'btn grow tm-btn', type: 'button', 'data-testid': 'tm-open', on: { click: openTimeMachine } }, icon('tiempo'), 'Time Machine')),
          el('p', { class: 'muted center small', text: 'Elige tus ejercicios, marca cada serie como hecha y te avisamos cuando termine el descanso.' })),
        rt.next ? savedForCard(rt.next.session, rt.next.date === today() ? 'Hoy' : 'En tu próxima sesión') : null,
        routineCard());
      return;
    }
    const prog = setProgress(draft.exercises);
    timerEl = el('strong', { class: 'train-time', text: clock((Date.now() - (draft.startedAt || Date.now())) / 1000) });
    const finishBtn = el('button', { class: 'btn primary', type: 'button', on: { click: () => save(finishBtn) } }, 'Terminar');
    const tm = draft.timeMachine && draft.performed_on < today();
    if (tm) { timerEl = null; view.append(tmBanner()); }
    else if (draft.performed_on !== today()) view.append(el('section', { class: 'card tm-banner', 'data-testid': 'date-warn' },
      el('div', { class: 'row gap' }, icon('tiempo'), el('div', { class: 'grow' }, el('p', { class: 'eyebrow', text: 'Revisa la fecha' }), el('strong', { text: `Esta sesión se guardará el ${longDay(draft.performed_on)}` }))),
      el('div', { class: 'row gap' }, el('button', { class: 'btn small grow', type: 'button', 'data-testid': 'date-today', on: { click: () => { draft.performed_on = today(); persist(); draw(); } } }, 'Cambiar a hoy'))));
    view.append(el('div', { class: 'train-bar' },
      tm ? el('div', {}, el('span', { class: 'muted tiny block', text: 'Día' }), el('strong', { text: fmtDate(draft.performed_on) })) : el('div', {}, el('span', { class: 'muted tiny block', text: 'Tiempo' }), timerEl),
      el('div', {}, el('span', { class: 'muted tiny block', text: 'Series' }), el('strong', { text: `${prog.done}/${prog.total}` })),
      finishBtn));
    if (!draft.exercises.some((e) => e.open)) { const c = currentExercise(draft.exercises); if (c >= 0) draft.exercises[c].open = true; }
    if (!draft.exercises.length) view.append(emptyState('Aún no hay ejercicios', 'Agrega ejercicios para empezar a registrar tus series.'));
    draft.exercises.forEach((ex, i) => view.append(exerciseCard(ex, i)));
    view.append(el('button', { class: 'btn block', type: 'button', on: { click: openPicker } }, '+ Agregar ejercicio'));
    if (draft.exercises.length) view.append(el('button', { class: 'btn block', type: 'button', 'data-testid': 'session-save-routine', on: { click: saveSession } }, 'Guardar en Mis rutinas'));
    const notes = el('textarea', { class: 'input', rows: '2', maxlength: '1000', placeholder: 'Notas (opcional)', 'aria-label': 'Notas de la sesión' });
    notes.value = draft.notes || '';
    notes.addEventListener('input', () => { draft.notes = notes.value; persist(); });
    view.append(el('details', { class: 'card details' }, el('summary', { text: 'Detalles de la sesión' }),
      el('label', { class: 'field' }, el('span', { text: 'Fecha' }),
        el('input', { class: 'input', type: 'date', value: draft.performed_on, max: today(), min: '2000-01-01', on: { change: (e) => { if (e.target.value) { draft.performed_on = e.target.value; draft.timeMachine = e.target.value < today(); persist(); draw(); } } } })),
      draft.plan_day ? el('p', {}, el('span', { class: 'badge', text: draft.plan_day })) : null,
      el('div', { class: 'row between gap' }, el('span', { class: 'muted small', text: 'Unidad: aplicar a todos' }), unitToggle(du, setUnit)), notes));
    view.append(el('button', { class: 'link center danger-t', type: 'button', on: { click: async () => {
      if (!(await confirmDialog('Descartar sesión', 'Se perderán los ejercicios y series de esta sesión.', 'Descartar', true))) return;
      draft = { performed_on: today(), plan_day: null, notes: '', unit: du, exercises: [] }; clearDraft(); rest = null; drawRest(); draw();
    } } }, 'Descartar sesión'));
  }
  draw();
}
