// Resumen de tus datos para la IA ("Rutina con IA" en Track y "Análisis con IA" en Summary). Funciones puras.
// Privacidad: solo números y nombres de ejercicios del catálogo. Nunca nombre, correo, id de usuario ni nombres de comidas.
import { addDays, weekStart, round, bestE1RM, effectiveSetCount, workoutVolume } from './calc.js';
import { exerciseTrend, phaseFor } from './recommend.js';
import { dayTotals, dayEntries, dayAdheres } from './nutrition.js';
import { weeklyAverages } from './weight.js';

export const MAX_CONTEXT_CHARS = 20_000; // la función acepta hasta 24 000 tras limpiar
const done = (e) => (e?.sets || []).filter((s) => +s.reps > 0);
const r1 = (n) => round(+n || 0, 1);
const setTxt = (s) => `${r1(s.weight_kg)}x${+s.reps}${(s.drops || []).length ? '+drop' : ''}`;

export function profileOf(profile, weights, goal, today) {
  const p = profile || {}, w = weights?.length ? weights[weights.length - 1] : null;
  return {
    sexo: p.sex === 'F' ? 'mujer' : p.sex === 'M' ? 'hombre' : null,
    edad: p.birth_year ? new Date(today).getFullYear() - p.birth_year : null,
    estatura_cm: p.height_cm || null, peso_kg: w ? r1(w.weight_kg) : null, meta_kg: p.goal_weight_kg ? r1(p.goal_weight_kg) : null,
    objetivo: goal === 'gain' ? 'subir de peso (volumen)' : goal === 'lose' ? 'bajar grasa' : 'recomposición', dias_por_semana: p.days_per_week || null,
    unidad_preferida: p.unit === 'lb' ? 'lb' : 'kg',
  };
}
const statusOf = (status) => (status || []).filter((m) => m.target > 0).map((m) => ({ musculo: m.name, series: m.sets, meta: m.target, estado: { green: 'en objetivo', yellow: 'por debajo', red: 'bajo', gray: 'sin datos' }[m.status] || m.status }));

// Tendencias por ejercicio en las últimas `weeks` semanas.
export function exerciseTrends(workouts, byId, today, weeks = 8, max = 25) {
  const from = addDays(today, -7 * weeks), ws = (workouts || []).filter((w) => w.performed_on >= from && w.performed_on <= today);
  const count = {};
  for (const w of ws) for (const e of w.exercises || []) if (done(e).length) count[e.exercise_id] = (count[e.exercise_id] || 0) + 1;
  return Object.keys(count).filter((id) => byId[id]).sort((a, b) => count[b] - count[a] || a.localeCompare(b)).slice(0, max).map((id) => {
    const tr = exerciseTrend(ws, id, today);
    const hist = ws.filter((w) => (w.exercises || []).some((e) => e.exercise_id === id && done(e).length)).sort((a, b) => a.performed_on.localeCompare(b.performed_on));
    const e1 = (w) => bestE1RM(done((w.exercises || []).find((e) => e.exercise_id === id)));
    const first = e1(hist[0]), last = e1(hist[hist.length - 1]);
    return { id, nombre: byId[id].name, grupo: byId[id].group, sesiones: count[id], tendencia: tr.stalled ? 'estancado' : tr.dropped2 ? 'bajó 2 veces' : tr.last,
      e1rm_inicio_kg: r1(first), e1rm_ultimo_kg: r1(last), cambio_pct: first > 0 ? round(((last - first) / first) * 100, 1) : null };
  });
}

// Mantiene el JSON por debajo del límite recortando listas largas (historial primero).
export function fit(obj, lists, max = MAX_CONTEXT_CHARS) {
  for (const path of lists) {
    const [a, b] = path.split('.'); const holder = b ? obj[a] : obj, key = b || a;
    while (JSON.stringify(obj).length > max && Array.isArray(holder?.[key]) && holder[key].length > 1) holder[key].pop();
  }
  return obj;
}

/** Contexto para "Rutina con IA". rt = routine(ctx), status = weekStatus(ctx). */
export function routineContext({ profile, weights, workouts, plan, byId, rt, status, removed = [], goal, today, note = '' }) {
  const next = rt?.next, phase = next ? phaseFor(plan, next.date) : null;
  const groups = (se) => [...new Set((se?.exercises || []).map((e) => byId[e.id]?.group).filter(Boolean))];
  const recent = [...(workouts || [])].filter((w) => w.performed_on <= today).sort((a, b) => b.performed_on.localeCompare(a.performed_on)).slice(0, 12);
  return fit({
    hoy: today, perfil: profileOf(profile, weights, goal, today),
    sesion_de_hoy: next ? { nombre: next.session.name, fecha: next.date, fase: next.phase?.name || null, nota_fase: phase?.note || null, grupos: groups(next.session),
      ejercicios_plan: (next.session.exercises || []).filter((e) => byId[e.id]).map((e) => ({ id: e.id, series: Array.isArray(e.sets) ? e.sets.length : +e.sets || null, reps: e.reps || null })) } : null,
    otras_sesiones_de_la_semana: Object.values(phase?.sessions || {}).filter((se) => se !== next?.session).map((se) => ({ nombre: se.name, grupos: groups(se) })),
    semaforo_semana: statusOf(status),
    rutina_sugerida_por_la_app: (rt?.items || []).map((i) => ({ id: i.exercise.id, series: i.sets, reps: i.reps, motivo: i.reason })),
    tendencias: exerciseTrends(workouts, byId, today),
    quitados_por_el_usuario: removed.filter((id) => byId[id]),
    indicaciones_del_usuario: String(note || '').slice(0, 160) || null,
    historial: recent.map((w) => ({ fecha: w.performed_on, sesion: w.plan_day || null,
      ejercicios: (w.exercises || []).filter((e) => byId[e.exercise_id] && done(e).length).map((e) => ({ id: e.exercise_id, series: done(e).slice(0, 6).map(setTxt) })) })),
  }, ['historial', 'tendencias']);
}

/** Contexto para "Análisis con IA". targets = targetsOf(ctx) o null. */
export function reviewContext({ profile, weights, workouts, foodLogs, byId, status, targets, goal, today }) {
  const ws0 = weekStart(today);
  const weeksBack = (n) => Array.from({ length: n }, (_, i) => addDays(ws0, -7 * (n - 1 - i)));
  const training = weeksBack(8).map((wk) => {
    const ws = (workouts || []).filter((w) => w.performed_on >= wk && w.performed_on <= addDays(wk, 6));
    return { semana: wk, sesiones: new Set(ws.map((w) => w.performed_on)).size,
      series: round(ws.reduce((a, w) => a + (w.exercises || []).reduce((b, e) => b + (e.sets || []).reduce((c, s) => c + effectiveSetCount(s), 0), 0), 0), 1),
      volumen_kg: Math.round(ws.reduce((a, w) => a + workoutVolume(w), 0)), en_curso: wk === ws0 };
  });
  const food = weeksBack(6).map((wk) => {
    const days = Array.from({ length: 7 }, (_, i) => addDays(wk, i)).filter((d) => d <= today && dayEntries(foodLogs || [], d).length);
    const tots = days.map((d) => dayTotals(foodLogs, d));
    const avg = (k) => (tots.length ? Math.round(tots.reduce((a, t) => a + t[k], 0) / tots.length) : null);
    return { semana: wk, dias_registrados: days.length, kcal_prom: avg('kcal'), proteina_prom_g: avg('p'), carbs_prom_g: avg('c'), grasa_prom_g: avg('f'),
      dias_en_meta: targets ? tots.filter((t) => dayAdheres(t, targets)).length : null, en_curso: wk === ws0 };
  });
  const wAvg = weeklyAverages(weights || []).slice(-10);
  return fit({
    hoy: today, perfil: profileOf(profile, weights, goal, today),
    metas_diarias: targets ? { kcal: targets.kcal, proteina_g: targets.p, carbs_g: targets.c, grasa_g: targets.f } : null,
    entrenamiento: { por_semana: training, semaforo_esta_semana: statusOf(status), ejercicios: exerciseTrends(workouts, byId, today, 8, 15) },
    alimentacion: { por_semana: food, regla_dia_en_meta: 'kcal dentro de ±10 % y proteína ≥ 90 % de la meta' },
    peso: { promedio_semanal: wAvg.map((a) => ({ semana: a.week, kg: r1(a.avg), registros: a.n })), meta_kg: profile?.goal_weight_kg ? r1(profile.goal_weight_kg) : null },
  }, ['entrenamiento.ejercicios']);
}
