// Calificación de la sesión: compara cada ejercicio contra su sesión anterior.
import { bestE1RM, exerciseVolume, round } from './calc.js';

export const THRESHOLDS = {
  e1rmUp: 0.01,   // +1 % de 1RM estimado  -> mejoraste
  volUp: 0.03,    // +3 % de volumen (sin caer 1RM más de 3 %) -> mejoraste
  e1rmDown: -0.03, // -3 % de 1RM  -> bajaste
  volDown: -0.05,  // -5 % de volumen -> bajaste
};
export const GRADE_CUTS = { A: 0.75, B: 0.5, C: 0.3 }; // puntaje = (mejoras + 0.5*iguales) / comparables

const pct = (cur, prev) => (prev > 0 ? (cur - prev) / prev : null);

export function compareExercise(prevEx, currEx) {
  const cE = bestE1RM(currEx.sets), cV = exerciseVolume(currEx);
  if (!prevEx) return { status: 'new', label: 'Primera vez', e1rm: round(cE), volume: round(cV, 0) };
  const pE = bestE1RM(prevEx.sets), pV = exerciseVolume(prevEx);
  const dE = pct(cE, pE), dV = pct(cV, pV);
  let status = 'same';
  if (dE !== null && dE >= THRESHOLDS.e1rmUp) status = 'up';
  else if (dV !== null && dV >= THRESHOLDS.volUp && (dE === null || dE > THRESHOLDS.e1rmDown)) status = 'up';
  else if ((dE !== null && dE <= THRESHOLDS.e1rmDown) || (dV !== null && dV <= THRESHOLDS.volDown)) status = 'down';
  const label = { up: 'Mejoraste', same: 'Igual', down: 'Bajó un poco' }[status];
  const out = { status, label, e1rm: round(cE), prevE1rm: round(pE), volume: round(cV, 0), prevVolume: round(pV, 0), dE, dV };
  if (status === 'down') out.bright = brightSide(prevEx, currEx, dE, dV);
  return out;
}

// Cuando un ejercicio baja: se dice, pero se busca algo real que reconocer (sin inventar).
const totalReps = (ex) => (ex.sets || []).reduce((a, s) => a + (+s.reps || 0), 0);
const topKg = (ex) => Math.max(0, ...(ex.sets || []).map((s) => +s.weight_kg || 0));
export function brightSide(prevEx, currEx, dE, dV) {
  const rC = totalReps(currEx), rP = totalReps(prevEx), sC = (currEx.sets || []).length, sP = (prevEx.sets || []).length;
  if (dV !== null && dV > 0) return 'Moviste más volumen total que la vez pasada.';
  if (rC > rP) return `Hiciste más repeticiones en total (${rC} contra ${rP}).`;
  if (sC > sP) return `Hiciste más series (${sC} contra ${sP}).`;
  if (topKg(currEx) > topKg(prevEx)) return 'Cargaste más peso que la vez pasada, aunque salieron menos reps.';
  if (dE !== null && dE > -0.06 && dV !== null && dV > -0.1) return 'Fue una baja pequeña: es normal que algunos días rindas un poco menos.';
  return 'Lo importante: viniste y lo hiciste. La constancia también es progreso.';
}

export function letterFor(score) {
  if (score >= GRADE_CUTS.A) return 'A';
  if (score >= GRADE_CUTS.B) return 'B';
  if (score >= GRADE_CUTS.C) return 'C';
  return 'D';
}

const EXPLAIN = {
  A: 'Excelente: superaste tus marcas en casi todos los ejercicios.',
  B: 'Buena sesión: mejoraste en varios ejercicios y mantuviste el resto.',
  C: 'Sesión regular: te mantuviste, pero hubo pocas mejoras.',
  D: 'Hoy rendiste menos que la vez anterior, y pasa: no todos los días son iguales. Cuida descanso, sueño y comida, y la próxima vas por más.',
};

// results: [{status}] ; devuelve {letter, score, text} o null si no hay con qué comparar.
export function gradeWorkout(results) {
  const comparable = results.filter((r) => r.status !== 'new');
  if (!comparable.length) return { letter: null, score: null, text: 'Primera vez con estos ejercicios: aún no hay con qué comparar.' };
  const up = comparable.filter((r) => r.status === 'up').length;
  const same = comparable.filter((r) => r.status === 'same').length;
  const down = comparable.filter((r) => r.status === 'down').length;
  const score = (up + 0.5 * same) / comparable.length;
  const letter = letterFor(score);
  const fresh = results.length - comparable.length;
  // Si hubo ejercicios nuevos, la calificación habla solo de los que ya habías hecho (no "casi todos").
  const which = comparable.length === 1 ? 'el ejercicio que ya habías hecho' : 'los ejercicios que ya habías hecho';
  const head = !fresh ? EXPLAIN[letter] : {
    A: `Excelente: superaste tu marca en ${which}.`,
    B: `Buena sesión: mejoraste en ${which} o te mantuviste.`,
    C: `Sesión regular: en ${which} te mantuviste, con pocas mejoras.`,
    D: `Hoy rendiste menos en ${which}, y pasa. Cuida descanso, sueño y comida.`,
  }[letter];
  const parts = [up && `${up} ${up === 1 ? 'mejoró' : 'mejoraron'}`, same && `${same} igual`, down && `${down} ${down === 1 ? 'bajó un poco' : 'bajaron un poco'}`,
    fresh && `${fresh} ${fresh === 1 ? 'es tu primera marca' : 'son tu primera marca'}`].filter(Boolean);
  return { letter, score: round(score, 2), up, same, down, fresh, text: `${head} (${parts.join(', ')}).` };
}

// Última sesión anterior que contiene el ejercicio (antes de la fecha dada, o misma fecha con otro id).
export function previousExercise(workouts, exerciseId, beforeDate, excludeId) {
  const cand = (workouts || [])
    .filter((w) => w.id !== excludeId && w.performed_on <= beforeDate)
    .sort((a, b) => (b.performed_on === a.performed_on ? String(b.created_at || '').localeCompare(String(a.created_at || '')) : b.performed_on.localeCompare(a.performed_on)));
  for (const w of cand) {
    const ex = (w.exercises || []).find((e) => e.exercise_id === exerciseId && (e.sets || []).some((s) => +s.reps > 0));
    if (ex) return ex;
  }
  return null;
}

export function gradeSession(workouts, workout) {
  const items = (workout.exercises || []).filter((e) => (e.sets || []).some((s) => +s.reps > 0)).map((ex) => {
    const prev = previousExercise(workouts, ex.exercise_id, workout.performed_on, workout.id);
    return { exercise_id: ex.exercise_id, ...compareExercise(prev, ex) };
  });
  return { items, overall: gradeWorkout(items), consistency: consistencyNote(workouts, workout) };
}

// La disciplina también es un logro: cuántas veces has entrenado en los últimos 30 días (contando esta) y semanas seguidas.
export function consistencyNote(workouts, workout) {
  const day = workout.performed_on, d0 = new Date(`${day}T12:00:00`);
  const minus = (n) => { const d = new Date(d0); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };
  const all = [...(workouts || []).filter((w) => w.id !== workout.id), workout].filter((w) => w.performed_on <= day);
  const last30 = all.filter((w) => w.performed_on > minus(30)).length;
  let weeks = 0; // semanas seguidas (de 7 días hacia atrás) con al menos un entrenamiento
  while (weeks < 52 && all.some((w) => w.performed_on > minus(7 * (weeks + 1)) && w.performed_on <= minus(7 * weeks))) weeks++;
  if (weeks >= 3) return `Llevas ${weeks} semanas seguidas entrenando. Esa constancia es lo que más resultados da.`;
  if (last30 >= 2) return `Es tu entrenamiento número ${last30} en los últimos 30 días. La constancia también es un logro.`;
  return 'Viniste y entrenaste: eso ya es un logro.';
}
