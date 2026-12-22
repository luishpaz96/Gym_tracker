import { el, fmtDate, fmtNum, openModal, toast } from '../ui.js';
import { drawChart } from '../charts.js';
import { workoutVolume, bestE1RM, toDisplay, weeklySeries, exerciseVolume } from '../calc.js';
import { sessionsByDateAsc, today } from '../stats.js';
import { renderGrade } from './grade.js';
import { effectiveWorkouts, effectiveOne, setLabel, usesBodyweight } from '../bodyweight.js';

const chartBox = (title, canvasLabel) => {
  const canvas = el('canvas', { role: 'img', 'aria-label': canvasLabel });
  return { canvas, node: el('section', { class: 'card' }, el('h2', { text: title }), el('div', { class: 'chart-wrap' }, canvas)) };
};
const shortDate = (s) => s.slice(8) + '/' + s.slice(5, 7);

export async function render(ctx, root) {
  const unit = ctx.profile?.unit === 'lb' ? 'lb' : 'kg';
  root.append(el('h2', { text: 'Gráficas' }));
  if (!ctx.workouts.length) { root.append(el('p', { class: 'card muted', text: 'Registra tu primera sesión para ver tus gráficas.' })); return; }
  const asc = sessionsByDateAsc(effectiveWorkouts(ctx)); // carga real (peso corporal + lastre)

  // 1. Volumen por sesión
  const c1 = chartBox('Volumen por sesión', 'Gráfica de volumen por sesión');
  root.append(c1.node);
  const last = asc.slice(-20);

  // 2. 1RM estimado por ejercicio
  const used = [...new Set(asc.flatMap((w) => w.exercises.map((e) => e.exercise_id)))].filter((id) => ctx.data.exById[id])
    .sort((a, b) => ctx.data.exById[a].name.localeCompare(ctx.data.exById[b].name, 'es'));
  const exSel = el('select', { class: 'input', 'aria-label': 'Ejercicio' }, used.map((id) => el('option', { value: id, text: ctx.data.exById[id].name })));
  const c2 = chartBox('1RM estimado (Epley)', 'Gráfica de 1RM estimado por ejercicio');
  c2.node.insertBefore(exSel, c2.node.children[1]);
  root.append(c2.node);

  // 3. Series semanales por músculo
  const mSel = el('select', { class: 'input', 'aria-label': 'Músculo' }, ctx.data.muscles.map((m) => el('option', { value: m.id, text: m.name })));
  const c3 = chartBox('Series semanales por músculo', 'Gráfica de series semanales por músculo');
  c3.node.insertBefore(mSel, c3.node.children[1]);
  root.append(c3.node);

  const d1 = () => drawChart(c1.canvas, { type: 'bar', labels: last.map((w) => shortDate(w.performed_on)), yTitle: unit,
    datasets: [{ label: `Volumen (${unit})`, data: last.map((w) => Math.round(toDisplay(workoutVolume(w), unit))) }] });
  const d2 = () => {
    const rows = asc.map((w) => ({ w, ex: w.exercises.find((e) => e.exercise_id === exSel.value) })).filter((r) => r.ex);
    drawChart(c2.canvas, { type: 'line', labels: rows.map((r) => shortDate(r.w.performed_on)), yTitle: unit,
      datasets: [{ label: `1RM est. (${unit})`, data: rows.map((r) => toDisplay(bestE1RM(r.ex.sets), unit)) }] });
  };
  const d3 = () => {
    const m = ctx.data.muscleById[mSel.value];
    const rows = weeklySeries(ctx.workouts, ctx.data.exById, m.id, 8, today());
    drawChart(c3.canvas, { type: 'bar', labels: rows.map((r) => shortDate(r.week)), yTitle: 'series',
      datasets: [{ label: 'Series efectivas', data: rows.map((r) => r.sets) }, { label: `Objetivo (${m.target_sets})`, type: 'line', data: rows.map(() => m.target_sets), pointRadius: 0, borderDash: [6, 4] }] });
  };
  exSel.addEventListener('change', d2); mSel.addEventListener('change', d3);
  requestAnimationFrame(() => { d1(); d2(); d3(); });

  // Historial
  const hist = el('ul', { class: 'list' });
  [...ctx.workouts].slice(0, 30).forEach((w) => {
    hist.append(el('li', {}, el('button', { class: 'pick', type: 'button', on: { click: () => openSession(ctx, w, unit) } },
      el('span', { class: 'grow' }, el('strong', { text: `${fmtDate(w.performed_on)}${w.pending ? ' · pendiente de subir' : ''}` }),
        el('span', { class: 'muted small block', text: `${w.plan_day || 'Sesión libre'} · ${w.exercises.length} ejercicios · ${fmtNum(toDisplay(workoutVolume(effectiveOne(ctx, w)), unit))} ${unit}` })),
      el('span', { class: 'plus', 'aria-hidden': 'true', text: '›' }))));
  });
  root.append(el('section', { class: 'card' }, el('h2', { text: 'Historial' }), hist));
}

function openSession(ctx, w, unit) {
  const eff = effectiveOne(ctx, w);
  const anyBw = w.exercises.some((e) => usesBodyweight(ctx.data.exById[e.exercise_id]));
  const body = el('div', {}, renderGrade(ctx, w), el('h3', { text: 'Series' }),
    w.exercises.map((e, i) => { const def = ctx.data.exById[e.exercise_id];
      return el('div', { class: 'detail-ex' }, el('strong', { text: def?.name || e.exercise_id }),
        el('div', { class: 'muted small', text: eff.exercises[i].sets.map((s) => `${setLabel(def, s, unit)}${s.rir !== null ? ` (RIR ${s.rir})` : ''}`).join('  ·  ') + `  —  vol. ${fmtNum(toDisplay(exerciseVolume(eff.exercises[i]), unit))} ${unit}` })); }),
    anyBw ? el('p', { class: 'muted small', text: `PC = tu peso corporal${eff.exercises.find((e) => e.bodyweight_kg) ? ` (${fmtNum(toDisplay(eff.exercises.find((e) => e.bodyweight_kg).bodyweight_kg, unit, 0.1), 1)} ${unit} ese día)` : ''}. Lo que capturas es el lastre (o la asistencia en máquinas asistidas).` }) : null,
    w.notes ? el('p', { class: 'muted', text: `Notas: ${w.notes}` }) : null);
  // Cambiar la fecha de una sesión guardada (p. ej. si se registró en el día equivocado).
  const date = el('input', { class: 'input', type: 'date', value: w.performed_on, max: today(), min: '2000-01-01', 'data-testid': 'session-date', 'aria-label': 'Fecha de la sesión' });
  const save = el('button', { class: 'btn block', type: 'button', 'data-testid': 'session-date-save', on: { click: async () => {
    const v = date.value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || v > today()) return toast('Elige una fecha válida (no futura).', 'bad');
    if (v === w.performed_on) return m.close();
    save.disabled = true;
    try {
      const { pending, ...clean } = w; void pending;
      await ctx.api.saveWorkout({ ...clean, performed_on: v });
      await ctx.refresh(); m.close(); toast(`Sesión movida al ${fmtDate(v)}`);
      window.dispatchEvent(new CustomEvent('gt:workouts')); // Summary se vuelve a dibujar
    } catch { save.disabled = false; toast('No se pudo cambiar la fecha. Intenta de nuevo.', 'bad'); }
  } } }, 'Cambiar fecha');
  body.append(el('div', { class: 'session-date' }, el('label', { class: 'field' }, el('span', { text: 'Fecha de la sesión' }), date), save));
  const m = openModal(`Sesión del ${fmtDate(w.performed_on)}`, body);
}
