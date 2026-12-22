// Resumen de tus datos para la IA ("Rutina con IA" en Track y "Análisis con IA" en Summary). Funciones puras.
// Privacidad: números, nombres de ejercicios del catálogo y, para el análisis, lo que registraste en Comida
// (nombre del alimento y sus macros). Nunca nombre, correo ni id de usuario.
import { addDays, weekStart, round, bestE1RM, effectiveSetCount, workoutVolume } from './calc.js';
import { exerciseTrend, phaseFor } from './recommend.js';
import { dayTotals, dayEntries, dayAdheres, mealPlanOf, sumEntries } from './nutrition.js';
import { weeklyAverages } from './weight.js';
import { withBodyweight } from './bodyweight.js';

export const MAX_CONTEXT_CHARS = 20_000; // la función acepta hasta 24 000 tras limpiar
const done = (e) => (e?.sets || []).filter((s) => +s.reps > 0);
const r1 = (n) => round(+n || 0, 1);
// En ejercicios de peso corporal: carga real y entre paréntesis PC (peso corporal) + lastre o − asistencia.
const setTxt = (s) => `${r1(s.weight_kg)}${s.vol_x === 2 ? 'c/u' : ''}${s.bw_kg ? `(PC${r1(s.weight_kg) >= r1(s.bw_kg) ? '+' : '-'}${r1(Math.abs(s.weight_kg - s.bw_kg))})` : ''}x${+s.reps}${(s.drops || []).length ? '+drop' : ''}`;
export const NOTA_CARGAS = 'Cargas en kg. Peso corporal: carga = PC + lastre, o PC - asistencia. c/u = peso de cada mancuerna (son dos).';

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
export function routineContext({ profile, weights, workouts: raw, plan, byId, rt, status, removed = [], unavailable = [], liked = [], disliked = [], goal, today, note = '' }) {
  const workouts = withBodyweight(raw, byId, weights, profile);
  const next = rt?.next, phase = next ? phaseFor(plan, next.date) : null;
  const groups = (se) => [...new Set((se?.exercises || []).map((e) => byId[e.id]?.group).filter(Boolean))];
  const recent = [...(workouts || [])].filter((w) => w.performed_on <= today).sort((a, b) => b.performed_on.localeCompare(a.performed_on)).slice(0, 12);
  return fit({
    hoy: today, perfil: profileOf(profile, weights, goal, today), nota_cargas: NOTA_CARGAS,
    sesion_de_hoy: next ? { nombre: next.session.name, fecha: next.date, fase: next.phase?.name || null, nota_fase: phase?.note || null, grupos: groups(next.session),
      ejercicios_plan: (next.session.exercises || []).filter((e) => byId[e.id]).map((e) => ({ id: e.id, series: Array.isArray(e.sets) ? e.sets.length : +e.sets || null, reps: e.reps || null })) } : null,
    otras_sesiones_de_la_semana: Object.values(phase?.sessions || {}).filter((se) => se !== next?.session).map((se) => ({ nombre: se.name, grupos: groups(se) })),
    semaforo_semana: statusOf(status),
    rutina_sugerida_por_la_app: (rt?.items || []).map((i) => ({ id: i.exercise.id, series: i.sets, reps: i.reps, motivo: i.reason })),
    tendencias: exerciseTrends(workouts, byId, today),
    quitados_por_el_usuario: removed.filter((id) => byId[id]),
    no_disponibles_en_su_gym: unavailable.filter((id) => byId[id]).map((id) => ({ id, nombre: byId[id].name })),
    no_le_gustan: disliked.filter((id) => byId[id]).map((id) => ({ id, nombre: byId[id].name })),
    le_gustan: liked.filter((id) => byId[id]).map((id) => ({ id, nombre: byId[id].name })),
    indicaciones_del_usuario: String(note || '').slice(0, 160) || null,
    historial: recent.map((w) => ({ fecha: w.performed_on, sesion: w.plan_day || null,
      ejercicios: (w.exercises || []).filter((e) => byId[e.exercise_id] && done(e).length).map((e) => ({ id: e.exercise_id, series: done(e).slice(0, 6).map(setTxt) })) })),
  }, ['historial', 'tendencias']);
}

// Músculos con pocas series esta semana y ejercicios disponibles para cada uno (primero los que ya hace).
export function lowMuscles(status, exercises, workouts, unavailable = [], max = 6) {
  const noGym = new Set(unavailable), done = {};
  for (const w of workouts || []) for (const e of w.exercises || []) if ((e.sets || []).some((s) => +s.reps > 0)) done[e.exercise_id] = (done[e.exercise_id] || 0) + 1;
  return (status || []).filter((m) => m.target > 0 && (m.status === 'red' || m.status === 'yellow')).sort((a, b) => (b.target - b.sets) - (a.target - a.sets)).slice(0, max).map((m) => ({
    musculo: m.name, series_semana: m.sets, meta_semana: m.target,
    opciones_de_ejercicio: (exercises || []).filter((e) => !noGym.has(e.id) && (e.primary || []).includes(m.id))
      .sort((a, b) => (done[b.id] || 0) - (done[a.id] || 0) || (a.primary.length + a.secondary.length) - (b.primary.length + b.secondary.length) || a.id.localeCompare(b.id))
      .slice(0, 4).map((e) => (done[e.id] ? `${e.name} (ya lo haces)` : e.name)),
  }));
}
// Promedios por comida del día y alimentos del catálogo que más registra (últimos `days` días).
const CATALOG_SOURCES = new Set(['food', 'dish', 'recipe', 'powder']);
export function foodHabits(foodLogs, profile, today, days = 14) {
  const from = addDays(today, -days + 1), logs = (foodLogs || []).filter((e) => e.logged_on >= from && e.logged_on <= today);
  const logged = new Set(logs.map((e) => e.logged_on));
  const meals = mealPlanOf(profile).map((m) => {
    const ds = [...logged].filter((d) => logs.some((e) => e.logged_on === d && +e.meal_slot === m.slot));
    const tot = sumEntries(logs.filter((e) => +e.meal_slot === m.slot));
    return { comida: m.name, hora: m.time, dias_registrada: ds.length, de_dias_con_registro: logged.size,
      kcal_prom: ds.length ? Math.round(tot.kcal / ds.length) : null, proteina_prom_g: ds.length ? round(tot.p / ds.length, 0) : null };
  });
  const freq = {};
  for (const e of logs) if (CATALOG_SOURCES.has(e.source) && e.label) { const f = (freq[e.label] ||= { veces: 0, p: 0, kcal: 0 }); f.veces++; f.p += +e.p || 0; f.kcal += +e.kcal || 0; }
  const top = Object.entries(freq).sort((a, b) => b[1].veces - a[1].veces).slice(0, 10)
    .map(([n, f]) => ({ alimento: String(n).slice(0, 60), veces: f.veces, proteina_prom_g: round(f.p / f.veces, 0), kcal_prom: Math.round(f.kcal / f.veces) }));
  return { por_comida_ultimas_2_semanas: meals, alimentos_frecuentes: top };
}

// Lo que comió cada día (más reciente primero): totales y cada alimento con su comida y macros.
// Formato plano (texto corto por alimento) para que quepa y la función no lo recorte por profundidad.
export function recentDays(foodLogs, profile, today, days = 14, perDay = 18) {
  const from = addDays(today, -days + 1), names = Object.fromEntries(mealPlanOf(profile).map((m) => [m.slot, m.name]));
  const byDay = {};
  for (const e of foodLogs || []) if (e.logged_on >= from && e.logged_on <= today) (byDay[e.logged_on] ||= []).push(e);
  const wd = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('es-MX', { weekday: 'short' });
  return Object.keys(byDay).sort().reverse().map((d) => {
    const xs = byDay[d].sort((a, b) => (+a.meal_slot || 0) - (+b.meal_slot || 0)), t = sumEntries(xs);
    return { fecha: d, dia: wd(d), kcal: Math.round(t.kcal), proteina_g: round(t.p, 0), carbs_g: round(t.c, 0), grasa_g: round(t.f, 0),
      alimentos: xs.slice(0, perDay).map((e) => `${names[e.meal_slot] || 'Comida'}: ${String(e.label || 'Alimento').slice(0, 50)} · ${Math.round(+e.kcal || 0)} kcal · P ${round(+e.p || 0, 0)} C ${round(+e.c || 0, 0)} G ${round(+e.f || 0, 0)}`) };
  });
}

/** Contexto para "Análisis con IA". targets = targetsOf(ctx) o null. */
export function reviewContext({ profile, weights, workouts: raw, foodLogs, byId, exercises = Object.values(byId || {}), status, targets, goal, today, unavailable = [] }) {
  const workouts = withBodyweight(raw, byId, weights, profile);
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
    hoy: today, perfil: profileOf(profile, weights, goal, today), nota_cargas: NOTA_CARGAS,
    metas_diarias: targets ? { kcal: targets.kcal, proteina_g: targets.p, carbs_g: targets.c, grasa_g: targets.f } : null,
    entrenamiento: { por_semana: training, semaforo_esta_semana: statusOf(status), musculos_con_pocas_series: lowMuscles(status, exercises, workouts, unavailable),
      ejercicios: exerciseTrends(workouts, byId, today, 8, 15), no_disponibles_en_su_gym: unavailable.filter((id) => byId[id]).map((id) => byId[id].name) },
    alimentacion: { por_semana: food, regla_dia_en_meta: 'kcal dentro de ±10 % y proteína ≥ 90 % de la meta', ...foodHabits(foodLogs, profile, today), dias_recientes: recentDays(foodLogs, profile, today) },
    peso: { promedio_semanal: wAvg.map((a) => ({ semana: a.week, kg: r1(a.avg), registros: a.n })), meta_kg: profile?.goal_weight_kg ? r1(profile.goal_weight_kg) : null },
  }, ['alimentacion.dias_recientes', 'entrenamiento.ejercicios', 'alimentacion.alimentos_frecuentes']);
}
