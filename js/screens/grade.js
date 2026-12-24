// Muestra la calificación de una sesión (nota global + por ejercicio).
import { el, fmtNum } from '../ui.js';
import { gradeSession } from '../grading.js';
import { workoutVolume, toDisplay } from '../calc.js';
import { effectiveWorkouts, effectiveOne } from '../bodyweight.js';

const ICON = { up: '▲', same: '＝', down: '▼', new: '★' };

export function renderGrade(ctx, raw, { compact = false } = {}) {
  const workout = effectiveOne(ctx, raw); // peso corporal + lastre en ejercicios de peso corporal
  const g = gradeSession(effectiveWorkouts(ctx), workout);
  const unit = ctx.profile?.unit === 'lb' ? 'lb' : 'kg';
  const head = el('div', { class: 'grade-head' },
    el('div', { class: `grade-letter g-${g.overall.letter || 'none'}`, 'aria-label': g.overall.letter ? `Nota ${g.overall.letter}` : 'Sin nota' }, g.overall.letter || '–'),
    el('div', {}, el('strong', { text: `Volumen: ${fmtNum(toDisplay(workoutVolume(workout), unit))} ${unit}` }), el('p', { class: 'muted small', text: g.overall.text }),
      g.overall.down || g.overall.letter === 'C' || g.overall.letter === 'D' ? el('p', { class: 'small grade-cheer', 'data-testid': 'grade-cheer', text: g.consistency }) : null));
  if (compact) return head;
  return el('div', {}, head, el('ul', { class: 'list' }, g.items.map((it) => {
    const name = ctx.data.exById[it.exercise_id]?.name || it.exercise_id;
    const detail = it.status === 'new' ? `1RM est. ${fmtNum(toDisplay(it.e1rm, unit), 1)} ${unit}`
      : `1RM est. ${fmtNum(toDisplay(it.prevE1rm, unit), 1)} → ${fmtNum(toDisplay(it.e1rm, unit), 1)} ${unit} · vol. ${fmtNum(toDisplay(it.prevVolume, unit))} → ${fmtNum(toDisplay(it.volume, unit))}`;
    return el('li', { class: 'list-item' }, el('span', { class: `badge s-${it.status}`, text: `${ICON[it.status]} ${it.label}` }),
      el('div', { class: 'grow' }, el('strong', { text: name }), el('div', { class: 'muted small', text: detail }),
        it.bright ? el('div', { class: 'small grade-bright', 'data-testid': 'grade-bright', text: it.bright }) : null));
  })));
}
