// Semáforo muscular y recomendaciones para la siguiente sesión.
import { addDays, weekdayOf, weekStart, round } from './calc.js';
import { compareExercise } from './grading.js';
import { lastTime, overloadSuggestion } from './overload.js';
import { loadKind } from './bodyweight.js';

export const SEMAFORO = { green: 1.0, yellow: 0.5 }; // ratio = series efectivas / target_sets
// Margen: quedarte a 1 serie (o a media serie si la meta es de 3 o menos) ya cuenta como en meta.
export const metaMargin = (target) => (target >= 4 ? 1 : 0.5);
export function semaforo(sets, target, hasData = true) {
  if (!hasData) return 'gray';
  if (!(target > 0)) return 'gray';
  const r = sets / target;
  if (r >= SEMAFORO.green || (sets > 0 && sets >= target - metaMargin(target) - 1e-9)) return 'green';
  if (r >= SEMAFORO.yellow) return 'yellow';
  return 'red';
}
export const STATUS_LABEL = { green: 'En objetivo', yellow: 'Por debajo', red: 'Bajo', gray: 'Sin datos' };

export function muscleStatus(muscles, series, hasData) {
  return muscles.map((m) => {
    const sets = round(series[m.id]?.sets || 0, 1);
    return { id: m.id, name: m.name, view: m.view, target: m.target_sets, sets, ratio: m.target_sets ? sets / m.target_sets : 0,
      status: semaforo(sets, m.target_sets, hasData), exercises: series[m.id]?.exercises || {} };
  });
}

export function phaseFor(plan, date) {
  return (plan?.phases || []).find((p) => date >= p.from && date <= p.to) || null;
}
export function sessionFor(plan, date) {
  const wd = String(weekdayOf(date));
  if (!plan?.days?.[wd]) return null;
  const phase = phaseFor(plan, date);
  const session = phase?.sessions?.[wd] || null;
  return session ? { date, weekday: +wd, dayLabel: plan.days[wd], phase, session } : null;
}
// ---- Semana real: qué sesiones del plan ya hiciste (aunque fuera otro día) y cuáles faltan ----
export const MATCH_MIN = 0.5; // fracción de las series del entrenamiento que caen en los músculos de la sesión
const setsDone = (e) => (e?.sets || []).filter((s) => +s.reps > 0).length;
// Qué parte (0-1) de las series de un entrenamiento corresponde a una sesión del plan: mismo ejercicio o mismo músculo principal.
export function sessionMatch(w, session, byId) {
  const xs = (w?.exercises || []).map((e) => ({ id: e.exercise_id, n: setsDone(e) })).filter((x) => x.n);
  const total = xs.reduce((a, x) => a + x.n, 0);
  if (!total || !session) return 0;
  const ids = new Set((session.exercises || []).map((e) => e.id));
  const mus = new Set((session.exercises || []).flatMap((e) => byId?.[e.id]?.primary || []));
  return xs.filter((x) => ids.has(x.id) || (byId?.[x.id]?.primary || []).some((m) => mus.has(m))).reduce((a, x) => a + x.n, 0) / total;
}
/**
 * Plan de la semana de `today` (lunes a domingo) según lo que ya entrenaste:
 * cada entrenamiento se asigna a la sesión del plan que más se le parece (por músculos), aunque la hayas hecho otro día.
 * Los días que quedan reciben su propia sesión si sigue pendiente; si ya la hiciste antes, la que quedó pendiente.
 * Si ya no falta nada, ese día queda libre (null).
 */
export function weekPlan(plan, today, workouts = [], byId = null) {
  const ws = weekStart(today), slots = [];
  for (let i = 0; i < 7; i++) { const s = sessionFor(plan, addDays(ws, i)); if (s) slots.push(s); }
  const done = slots.map(() => null);
  const wk = (workouts || []).filter((w) => w.performed_on >= ws && w.performed_on <= today)
    .sort((a, b) => a.performed_on.localeCompare(b.performed_on) || String(a.created_at || '').localeCompare(String(b.created_at || '')));
  for (const w of wk) {
    let best = -1, bs = -Infinity;
    slots.forEach((sl, i) => {
      if (done[i]) return;
      const base = sessionMatch(w, sl.session, byId), named = !!w.plan_day && w.plan_day === sl.session.name;
      if (base < MATCH_MIN && !(named && base >= 0.25)) return;
      const sc = base + (named ? 0.2 : 0) + (sl.date === w.performed_on ? 0.1 : 0) - i * 0.001;
      if (sc > bs) { bs = sc; best = i; }
    });
    if (best >= 0) done[best] = w;
  }
  const trainedToday = wk.some((w) => w.performed_on === today);
  const days = slots.map((_, i) => i).filter((i) => slots[i].date > today || (slots[i].date === today && !trainedToday));
  const assign = {}, free = slots.map((_, i) => i).filter((i) => !done[i]);
  for (const i of days) if (!done[i]) { assign[slots[i].date] = i; free.splice(free.indexOf(i), 1); }
  for (const i of days) if (done[i]) assign[slots[i].date] = free.length ? free.shift() : null;
  return { today, week: ws, slots, done, assign, pending: slots.filter((_, i) => !done[i]), complete: slots.length > 0 && done.every(Boolean) };
}
// Sesión que toca en `date` tomando en cuenta la semana real (wp = weekPlan). Sin wp, la del día de la semana.
// Si se movió, trae movedFrom (fecha original de esa sesión) y planned (la sesión que el plan tenía para ese día).
export function effectiveSession(plan, date, wp) {
  const own = sessionFor(plan, date);
  if (!own || !wp || weekStart(date) !== wp.week || !(date in wp.assign)) return own;
  const i = wp.assign[date];
  if (i == null) return null;
  const sl = wp.slots[i];
  return sl.date === date ? own : { ...own, session: sl.session, phase: sl.phase, movedFrom: sl.date, planned: own.session };
}
// Próxima sesión del plan. Si ya se entrenó hoy (doneToday) arranca mañana. Con wp respeta los cambios de día de la semana.
export function nextSession(plan, today, doneToday = false, horizon = 60, wp = null) {
  for (let i = doneToday ? 1 : 0; i <= horizon; i++) {
    const s = effectiveSession(plan, addDays(today, i), wp);
    if (s) return s;
  }
  return null;
}

const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
const planSets = (sets) => (Array.isArray(sets) ? sets.length : +sets || 3);

// Ejercicios de la base cuyo músculo principal es muscleId (los más "aislados" primero).
export function pickForMuscle(exercises, muscleId, n = 1, used = new Set(), liked = new Set()) {
  return exercises.filter((e) => !used.has(e.id) && (e.primary || []).includes(muscleId))
    .sort((a, b) => (liked.has(b.id) ? 1 : 0) - (liked.has(a.id) ? 1 : 0) || (a.primary.length + a.secondary.length) - (b.primary.length + b.secondary.length) || a.id.localeCompare(b.id))
    .slice(0, n);
}

// ---- Retroalimentación: ejercicios que el usuario quita de la rutina recomendada ----
export const REC_WINDOW_DAYS = 28, REC_MAX_REMOVALS = 2;
export function recordRemoval(fb, id, date) {
  const cur = fb?.[id];
  const fresh = cur && cur.last_removed_at && cur.last_removed_at >= addDays(date, -REC_WINDOW_DAYS);
  return { ...(fb || {}), [id]: { ...(cur || {}), removed_count: (fresh ? cur.removed_count || 0 : 0) + 1, last_removed_at: date } };
}
// "No disponible en mi gym": permanente hasta que lo vuelvas a marcar como disponible. Se guarda en rec_feedback.
export const isUnavailable = (fb, id) => !!fb?.[id]?.unavailable;
export const unavailableIds = (fb) => Object.entries(fb || {}).filter(([, v]) => v?.unavailable).map(([id]) => id);
// Me gusta / No me gusta (Rutina con IA y ficha del ejercicio). "No me gusta" deja de recomendarlo; "Me gusta" lo prioriza.
export const prefOf = (fb, id) => (fb?.[id]?.pref === 'like' || fb?.[id]?.pref === 'dislike' ? fb[id].pref : null);
export const likedIds = (fb) => Object.entries(fb || {}).filter(([, v]) => v?.pref === 'like').map(([id]) => id);
export const dislikedIds = (fb) => Object.entries(fb || {}).filter(([, v]) => v?.pref === 'dislike').map(([id]) => id);
export function setPref(fb, id, pref, date) {
  const next = { ...(fb || {}) }, cur = next[id] || {};
  if (pref === 'like' || pref === 'dislike') next[id] = { ...cur, pref, pref_at: date };
  else { const { pref: _p, pref_at, ...rest } = cur; if (Object.keys(rest).length) next[id] = rest; else delete next[id]; }
  return next;
}
export function setUnavailable(fb, id, on, date) {
  const next = { ...(fb || {}) }, cur = next[id] || {};
  if (on) next[id] = { ...cur, unavailable: true, unavailable_at: date };
  else { const { unavailable, unavailable_at, ...rest } = cur; if (Object.keys(rest).length) next[id] = rest; else delete next[id]; }
  return next;
}
export function removedIds(fb, today) {
  return Object.entries(fb || {}).filter(([, v]) => (v?.removed_count || 0) >= REC_MAX_REMOVALS && v.last_removed_at >= addDays(today, -REC_WINDOW_DAYS)).map(([id]) => id);
}

// ---- Rutina basada en el historial (semana pasada) ----
const DAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const dateLabel = (d) => `${DAYS[weekdayOf(d)]} ${+d.slice(8)} ${MONTHS[+d.slice(5, 7) - 1]}`;
// Familias de grupos que suelen entrenarse el mismo día (empuje / jalón / pierna).
const FAMILY = { Pecho: 'push', Hombro: 'push', 'Tríceps': 'push', Espalda: 'pull', 'Bíceps': 'pull', Trapecio: 'pull', Antebrazo: 'pull',
  'Cuádriceps': 'legs', 'Femoral y glúteo': 'legs', Pantorrilla: 'legs', Abdomen: 'core' };
const famOf = (g) => FAMILY[g] || g;
const doneSets = (ex) => (ex?.sets || []).filter((s) => +s.reps > 0);
const primSet = (w, byId) => new Set((w.exercises || []).flatMap((e) => byId[e.exercise_id]?.primary || []));

// Músculos y grupos que toca entrenar en la sesión del plan. Sin plan, todo cuenta como "del día".
export function sessionTarget(planSession, byId) {
  const focus = new Set((planSession?.exercises || []).flatMap((e) => byId[e.id]?.primary || []));
  const groups = new Set((planSession?.exercises || []).map((e) => byId[e.id]?.group).filter(Boolean));
  const on = (ex) => !focus.size || (ex?.primary || []).some((m) => focus.has(m)) || groups.has(ex?.group);
  return { focus, groups, on };
}

// Sesión base: misma fecha de la semana pasada (±1 día) si entrenaste lo mismo; si no, la más reciente
// con más ejercicios de los grupos que tocan hoy. Una sesión de otros grupos nunca sirve de base.
export function pickBaseSession(workouts, byId, target, planSession) {
  const ws = (workouts || []).filter((w) => w.performed_on < target && doneSets({ sets: (w.exercises || []).flatMap((e) => e.sets || []) }).length);
  if (!ws.length) return null;
  const T = sessionTarget(planSession, byId);
  const rel = (w) => {
    const xs = (w.exercises || []).filter((e) => doneSets(e).length).map((e) => byId[e.exercise_id]).filter(Boolean);
    return xs.length ? xs.filter(T.on).length / xs.length : 0;
  };
  const ws0 = weekStart(addDays(target, -7)), we0 = addDays(ws0, 6);
  const wd = weekdayOf(target);
  const inWeek = ws.filter((w) => w.performed_on >= ws0 && w.performed_on <= we0);
  const dist = (w) => Math.abs((weekdayOf(w.performed_on) + 6) % 7 - (wd + 6) % 7);
  const near = inWeek.filter((w) => dist(w) <= 1 && rel(w) >= 0.5).sort((a, b) => dist(a) - dist(b) || b.performed_on.localeCompare(a.performed_on));
  if (near.length) return { workout: near[0], how: 'week' };
  const ranked = ws.filter((w) => rel(w) > 0).sort((a, b) => rel(b) - rel(a) || b.performed_on.localeCompare(a.performed_on));
  return ranked.length ? { workout: ranked[0], how: 'similar' } : null;
}

// Historial del ejercicio hasta una fecha (más reciente primero) con su comparación contra la vez anterior.
export function exerciseTrend(workouts, id, upTo) {
  const sess = (workouts || []).filter((w) => w.performed_on <= upTo).sort((a, b) => b.performed_on.localeCompare(a.performed_on))
    .map((w) => ({ date: w.performed_on, ex: (w.exercises || []).find((e) => e.exercise_id === id && doneSets(e).length) })).filter((x) => x.ex)
    .map((x) => ({ date: x.date, ex: { ...x.ex, sets: doneSets(x.ex) } }));
  const cmp = sess.map((x, i) => (sess[i + 1] ? compareExercise(sess[i + 1].ex, x.ex).status : 'new'));
  const stalled = cmp.length >= 3 && cmp.slice(0, 3).every((c) => c === 'same' || c === 'down');
  const dropped2 = cmp[0] === 'down' && cmp[1] === 'down';
  return { sessions: sess.length, last: cmp[0] || 'new', stalled: stalled && !dropped2, dropped2, cmp };
}

function altFor(ex, exercises, taken, usedEquip, liked = new Set()) {
  const same = (c) => c.id !== ex.id && !taken.has(c.id) && (c.primary || []).some((m) => (ex.primary || []).includes(m));
  const named = ex.alt && exercises.find((c) => c.name.toLowerCase() === ex.alt.toLowerCase() && same(c));
  if (named) return named;
  const pool = exercises.filter((c) => same(c) && c.group === ex.group);
  pool.sort((a, b) => (liked.has(b.id) ? 1 : 0) - (liked.has(a.id) ? 1 : 0) || (usedEquip.has(b.equipment) ? 1 : 0) - (usedEquip.has(a.equipment) ? 1 : 0) || (a.primary[0] === ex.primary[0] ? 0 : 1) - (b.primary[0] === ex.primary[0] ? 0 : 1)
    || (a.primary.length + a.secondary.length) - (b.primary.length + b.secondary.length) || a.id.localeCompare(b.id));
  return pool[0] || null;
}

export function recommendFromHistory({ plan, exercises: allEx, status, today, doneToday = false, workouts, maxTotal = 8, maxExtras = 2, removed = [], unavailable = [], disliked = [], liked = [] }) {
  const byId = Object.fromEntries(allEx.map((e) => [e.id, e]));
  const noLike = new Set(disliked), love = new Set(liked), noGym = new Set([...unavailable, ...disliked]), exercises = allEx.filter((e) => !noGym.has(e.id));
  const whyNot = (id) => (noLike.has(id) ? 'no te gusta' : 'no está en tu gym');
  const wp = weekPlan(plan, today, workouts, byId);
  const next = nextSession(plan, today, doneToday, 60, wp);
  const target = next?.date || today;
  const base = pickBaseSession(workouts, byId, target, next?.session);
  if (!base) return null;
  const bw = base.workout, gone = new Set([...removed, ...noGym]);
  const T = sessionTarget(next?.session, byId);
  const planEx = Object.fromEntries((next?.session?.exercises || []).map((e) => [e.id, e]));
  const usedEquip = new Set((workouts || []).flatMap((w) => (w.exercises || []).map((e) => byId[e.exercise_id]?.equipment)).filter(Boolean));
  const nameOf = Object.fromEntries(status.map((m) => [m.id, m.name]));
  const taken = new Set((bw.exercises || []).map((e) => e.exercise_id));
  const items = [];
  for (const be of bw.exercises || []) {
    let ex = byId[be.exercise_id];
    if (!ex || !doneSets(be).length || !T.on(ex)) continue;
    if (noGym.has(ex.id)) { // no está en tu gym: otro del mismo músculo
      const alt = altFor(ex, exercises, taken, usedEquip, love);
      if (alt) { taken.add(alt.id); items.push({ exercise: alt, sets: clamp(doneSets(be).length, 1, 6), reps: planEx[ex.id]?.reps || null, rest: planEx[ex.id]?.rest || null, source: 'swap', reason: `En lugar de ${ex.name} (${whyNot(ex.id)})`, swapFor: ex, muscles: ex.primary || [], good: true }); }
      continue;
    }
    if (gone.has(ex.id)) continue;
    const tr = exerciseTrend(workouts, ex.id, bw.performed_on);
    const pe = planEx[ex.id];
    const planned = pe ? planSets(pe.sets) : 0;
    const completed = !planned || doneSets(be).length >= planned;
    const good = (tr.last === 'up' || tr.last === 'same' || tr.last === 'new') && completed;
    const sets = clamp(doneSets(be).length, 1, 6);
    const reps = pe?.reps || null;
    if (tr.stalled || tr.dropped2) {
      const alt = altFor(ex, exercises, taken, usedEquip);
      if (alt) {
        taken.add(alt.id);
        const why = tr.dropped2 ? 'bajó 2 veces seguidas' : 'estancado 3 sesiones';
        items.push({ exercise: alt, sets, reps, rest: pe?.rest || null, source: 'swap', reason: `Cambio sugerido: ${why}`, swapFor: ex, muscles: ex.primary || [], good: false });
        continue;
      }
    }
    const note = tr.last === 'up' ? 'mejoraste' : tr.last === 'down' ? 'bajaste, repite' : !completed ? 'series incompletas' : tr.last === 'same' ? 'igual' : 'primera vez';
    items.push({ exercise: ex, sets, reps, rest: pe?.rest || null, source: 'last', reason: `Semana pasada · ${note}`, muscles: [], good });
  }
  if (!items.length) return null;
  const covered = () => new Set(items.flatMap((i) => i.exercise.primary || []));
  const histIds = new Set((workouts || []).flatMap((w) => (w.exercises || []).filter((e) => doneSets(e).length).map((e) => e.exercise_id)));
  for (const pe of next?.session?.exercises || []) {
    if (items.length >= maxTotal) break;
    const px = byId[pe.id]; if (!px || (gone.has(px.id) && !noGym.has(px.id))) continue;
    const prim = px.primary || [];
    if (!prim.length || prim.some((m) => covered().has(m))) continue;
    // Preferir un ejercicio que ya hayas hecho para ese mismo músculo.
    const mine = exercises.find((e) => histIds.has(e.id) && !taken.has(e.id) && !gone.has(e.id) && (e.primary || [])[0] === prim[0] && exerciseTrend(workouts, e.id, today).last !== 'down');
    const ex = mine || (noGym.has(px.id) ? altFor(px, exercises, taken, usedEquip, love) : taken.has(px.id) ? null : px);
    if (!ex) continue;
    taken.add(ex.id);
    items.push({ exercise: ex, sets: planSets(pe.sets) || 3, reps: pe.reps || null, rest: pe.rest || null, source: 'plan', reason: 'Del plan · toca hoy', muscles: prim, good: true });
  }
  items.splice(maxTotal);
  // Semáforo: lo que falta esta semana (y no lo cubre otra sesión del plan más adelante).
  const needyAll = status.filter((m) => m.status === 'red' || m.status === 'yellow').map((m) => ({ ...m, deficit: round(m.target - m.sets, 1) })).sort((a, b) => b.deficit - a.deficit);
  const postponed = new Set();
  if (weekStart(target) === weekStart(today)) {
    for (let d = addDays(target, 1); d <= addDays(weekStart(today), 6); d = addDays(d, 1)) {
      for (const pe of effectiveSession(plan, d, wp)?.session?.exercises || []) (byId[pe.id]?.primary || []).forEach((m) => postponed.add(m));
    }
  }
  const groups = new Set(T.groups.size ? [...T.groups].map(famOf) : items.map((i) => famOf((i.swapFor || i.exercise).group)));
  const proj = {};
  for (const i of items) { (i.exercise.primary || []).forEach((m) => { proj[m] = (proj[m] || 0) + i.sets; }); (i.exercise.secondary || []).forEach((m) => { proj[m] = (proj[m] || 0) + i.sets * 0.5; }); }
  const goodIds = new Set();
  for (const w of workouts || []) for (const e of w.exercises || []) if (doneSets(e).length && !taken.has(e.exercise_id)) goodIds.add(e.exercise_id);
  const planIds = new Set(Object.keys(planEx));
  for (const ph of plan?.phases || []) for (const se of Object.values(ph.sessions || {})) for (const pe of se.exercises || []) planIds.add(pe.id);
  const rank = (e) => (love.has(e.id) ? -1 : goodIds.has(e.id) && exerciseTrend(workouts, e.id, today).last !== 'down' ? 0 : planIds.has(e.id) ? 1 : 2);
  // Grupos que tienen su propio día en el plan: no se meten como extra en otro día (p. ej. espalda el día de pecho).
  const ownDay = new Set();
  for (const se of Object.values(phaseFor(plan, target)?.sessions || {})) if (se !== next?.session) for (const pe of se.exercises || []) { const g = byId[pe.id]?.group; if (g && !T.groups.has(g)) ownDay.add(g); }
  let extras = 0;
  for (const m of needyAll) {
    if (extras >= maxExtras || items.length >= maxTotal) break;
    if (postponed.has(m.id) || (m.sets + (proj[m.id] || 0)) >= m.target) continue;
    const cands = exercises.filter((e) => !taken.has(e.id) && !gone.has(e.id) && (e.primary || []).includes(m.id) && groups.has(famOf(e.group)) && (T.on(e) || !ownDay.has(e.group)))
      .sort((a, b) => rank(a) - rank(b) || (a.primary.length + a.secondary.length) - (b.primary.length + b.secondary.length) || a.id.localeCompare(b.id));
    const ex = cands[0];
    if (!ex) continue;
    taken.add(ex.id); extras++;
    items.push({ exercise: ex, sets: clamp(Math.ceil((m.target - m.sets - (proj[m.id] || 0)) || 2), 2, 4), reps: planEx[ex.id]?.reps || null, rest: planEx[ex.id]?.rest || null, source: 'deficit',
      reason: `Falta: ${nameOf[m.id].toLowerCase()} ${m.sets}/${m.target} series`, muscles: [m.id], good: true });
    (ex.primary || []).forEach((x) => { proj[x] = (proj[x] || 0) + 2; });
  }
  // Objetivos desde la última vez.
  for (const it of items) {
    const last = lastTime(workouts, it.exercise.id, addDays(target, -1));
    it.last = last; it.hint = last ? overloadSuggestion(last.sets, it.reps, 'kg', loadKind(it.exercise), { def: it.exercise }) : null;
  }
  const needy = needyAll.filter((m) => !postponed.has(m.id));
  const needs = needy.map((m) => ({ id: m.id, name: m.name, sets: m.sets, target: m.target, status: m.status, text: `Te falta: ${m.name.toLowerCase()} ${m.sets}/${m.target} series` }));
  return { next, week: wp, items, needy, needs, basis: { type: base.how, date: bw.performed_on, label: base.how === 'week' ? `Basada en tu sesión del ${dateLabel(bw.performed_on)}` : `Basada en tu sesión parecida del ${dateLabel(bw.performed_on)}` } };
}

// Rutina recomendada: primero lo que hiciste (historial); si no hay, la sesión del plan ajustada con el semáforo.
export function recommend(args) {
  if (args.workouts?.length) { const r = recommendFromHistory(args); if (r) return r; }
  return recommendFromPlan(args);
}

// Sesión del plan (hoy, o la siguiente) ajustada con el semáforo de la semana.
export function recommendFromPlan({ plan, exercises: allEx, status, today, doneToday = false, maxExtras = 4, workouts = [], unavailable = [], disliked = [], liked = [] }) {
  const byId = Object.fromEntries(allEx.map((e) => [e.id, e]));
  const noLike = new Set(disliked), love = new Set(liked), noGym = new Set([...unavailable, ...disliked]), exercises = allEx.filter((e) => !noGym.has(e.id));
  const whyNot = (id) => (noLike.has(id) ? 'no te gusta' : 'no está en tu gym');
  const wp = weekPlan(plan, today, workouts, byId);
  const next = nextSession(plan, today, doneToday, 60, wp);
  const nameOf = Object.fromEntries(status.map((m) => [m.id, m.name]));
  const needyAll = status.filter((m) => m.status === 'red' || m.status === 'yellow')
    .map((m) => ({ ...m, deficit: round(m.target - m.sets, 1) })).sort((a, b) => b.deficit - a.deficit);
  // Músculos que otra sesión del plan cubrirá más tarde en esta misma semana: no urgen hoy.
  const postponed = new Set();
  if (next && weekStart(next.date) === weekStart(today)) {
    for (let d = addDays(next.date, 1); d <= addDays(weekStart(today), 6); d = addDays(d, 1)) {
      for (const pe of effectiveSession(plan, d, wp)?.session?.exercises || []) (byId[pe.id]?.primary || []).forEach((m) => postponed.add(m));
    }
  }
  const needy = needyAll.filter((m) => !postponed.has(m.id));
  const needIds = new Set(needyAll.map((m) => m.id));
  const items = [], covered = new Set();
  const planIdsHere = new Set((next?.session?.exercises || []).map((pe) => pe.id)), taken = new Set();
  for (const pe of next?.session?.exercises || []) {
    let ex = byId[pe.id];
    if (!ex) continue;
    let swapFor = null;
    if (noGym.has(ex.id)) { // no está en tu gym: otro del mismo músculo
      swapFor = ex; ex = altFor(ex, exercises, new Set([...planIdsHere, ...taken]), new Set(), love);
      if (!ex) continue;
    }
    taken.add(ex.id);
    const hits = (ex.primary || []).filter((m) => needIds.has(m));
    (ex.primary || []).forEach((m) => covered.add(m));
    items.push({ exercise: ex, sets: planSets(pe.sets), reps: pe.reps || null, rest: pe.rest || null, source: swapFor ? 'swap' : 'plan', ...(swapFor ? { swapFor } : {}),
      reason: swapFor ? `En lugar de ${swapFor.name} (${whyNot(swapFor.id)})` : hits.length ? `Del plan · refuerza ${hits.map((m) => nameOf[m]).join(', ')}` : 'Del plan', muscles: hits });
  }
  const used = new Set(items.map((i) => i.exercise.id));
  let extras = 0;
  for (const m of needy) {
    if (extras >= maxExtras) break;
    if (covered.has(m.id)) continue;
    const cands = pickForMuscle(exercises, m.id, m.deficit >= 4 ? 2 : 1, used, love).slice(0, maxExtras - extras);
    for (const ex of cands) {
      used.add(ex.id); extras++;
      items.push({ exercise: ex, sets: clamp(Math.ceil(m.deficit / cands.length), 2, 4), reps: null, rest: null, source: 'deficit',
        reason: `${m.name}: ${m.sets}/${m.target} series esta semana`, muscles: [m.id] });
    }
  }
  const needs = needy.map((m) => ({ id: m.id, name: m.name, sets: m.sets, target: m.target, status: m.status,
    text: `Te falta: ${m.name.toLowerCase()} ${m.sets}/${m.target} series` }));
  return { next, week: wp, items, needy, needs };
}
