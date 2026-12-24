// Última vez que se hizo un ejercicio y sugerencia de sobrecarga progresiva (funciones puras).

// Última sesión anterior con el ejercicio -> { date, sets } o null.
export function lastTime(workouts, exerciseId, beforeDate, excludeId) {
  const cand = (workouts || []).filter((w) => w.id !== excludeId && w.performed_on <= beforeDate)
    .sort((a, b) => (b.performed_on === a.performed_on ? String(b.created_at || '').localeCompare(String(a.created_at || '')) : b.performed_on.localeCompare(a.performed_on)));
  for (const w of cand) {
    const ex = (w.exercises || []).find((e) => e.exercise_id === exerciseId && (e.sets || []).some((s) => +s.reps > 0));
    if (ex) return { date: w.performed_on, sets: ex.sets.filter((s) => +s.reps > 0) };
  }
  return null;
}

// '6–10' | '6-10' | '12' -> [6, 10]; '45 s', '' -> null
export function parseRepRange(txt) {
  const m = String(txt ?? '').trim().match(/^(\d{1,3})\s*(?:[–—-]\s*(\d{1,3}))?$/);
  if (!m) return null;
  const lo = +m[1], hi = m[2] ? +m[2] : lo;
  return lo <= hi ? [lo, hi] : [hi, lo];
}

import { overloadStep, normUnit } from './units.js';
export const STEP = { kg: 2.5, lb: 5 };

// ---- Cuánto subir: el salto más chico que se puede hacer en la práctica, nunca un brinco brusco ----
const UPPER = new Set(['Pecho', 'Espalda', 'Hombro', 'Bíceps', 'Tríceps', 'Antebrazo', 'Trapecio']);
const SMALL = new Set(['Bíceps', 'Tríceps', 'Antebrazo']);
export const MAX_JUMP = 0.10; // un salto de más del 10 % de la carga se cambia por "primero más reps"
const LB = 0.45359237;
// Salto sugerido (en la unidad mostrada) según equipo, grupo muscular, sexo y carga actual (kg).
// Barra/Smith: 2.5 kg (discos de 1.25 por lado). Mancuernas: 1, 2 o 2.5 kg según el peso. Máquinas y poleas: 2.5 kg,
// 1.25 kg en tren superior para mujeres y en brazos/antebrazos para todos. Pierna pesada (100 kg o más): 5 kg.
export function progressionStep(def, { unit = 'kg', sex = null, currentKg = 0 } = {}) {
  const lb = normUnit(unit) === 'lb', eq = def?.equipment || '', upper = UPPER.has(def?.group);
  const cur = lb ? currentKg / LB : currentKg, heavy = !upper && cur >= (lb ? 220 : 100);
  if (eq === 'Mancuernas') return lb ? (cur < 15 ? 2.5 : 5) : cur < 10 ? 1 : cur < 24 ? 2 : 2.5;
  if (eq === 'Barra' || eq === 'Smith') return heavy ? (lb ? 10 : 5) : lb ? 5 : 2.5;
  if (upper && (sex === 'F' || SMALL.has(def?.group))) return lb ? 2.5 : 1.25;
  return heavy ? (lb ? 10 : 5) : lb ? 5 : 2.5;
}
const fmtStep = (n) => String(Math.round(n * 100) / 100);
const hasRir0 = (s) => s.rir !== null && s.rir !== undefined && s.rir !== '' && Number(s.rir) === 0;

// sets: [{weight_kg, reps, rir?}] de la última vez. kind: null | 'bw' (peso corporal + lastre) | 'assisted' (máquina asistida).
// opts: { def, sex } para escoger un salto seguro. Prioridad: progresar siempre, pero sin brincos que expongan a lesión.
export function overloadSuggestion(sets, repRange, unit = 'kg', kind = null, { def = null, sex = null } = {}) {
  if (!sets || !sets.length) {
    if (kind === 'bw') return 'Primera vez: haz las reps que puedas con buena técnica, dejando 2–3 en reserva.';
    if (kind === 'assisted') return 'Primera vez: elige una asistencia con la que te queden 2–3 repeticiones en reserva.';
    return 'Primera vez: elige un peso con el que te queden 2–3 repeticiones en reserva.';
  }
  const range = parseRepRange(repRange);
  const added = (s) => (s.added_kg !== undefined ? +s.added_kg : +s.weight_kg) || 0;
  const top = Math.max(0, ...sets.map((s) => +s.weight_kg || 0));
  const small = def && UPPER.has(def.group) && (sex === 'F' || SMALL.has(def.group));
  const step = kind ? (small ? (normUnit(unit) === 'lb' ? 2.5 : 1.25) : overloadStep(unit)) : def ? progressionStep(def, { unit, sex, currentKg: top }) : overloadStep(unit);
  const s1 = fmtStep(step);
  if (range) {
    const hi = range[1], minReps = Math.min(...sets.map((s) => +s.reps || 0));
    if (minReps >= hi) {
      // Llegó al fallo (RIR 0): primero repetir con margen; subir encima del fallo es donde se cuelan las lesiones.
      if (sets.some(hasRir0)) return `Mantén ${kind === 'bw' ? 'el lastre' : kind === 'assisted' ? 'la asistencia' : 'el peso'}: llegaste al fallo. Repite ${hi} reps dejando 1 en reserva y luego sube.`;
      if (kind === 'bw') return `Agrega ${s1} ${unit} de lastre: completaste ${hi} reps en todas las series.`;
      if (kind === 'assisted') return sets.some((s) => added(s) > 0) ? `Baja ${s1} ${unit} de asistencia: completaste ${hi} reps en todas las series.` : `Ya no necesitas asistencia: completaste ${hi} reps en todas las series.`;
      const pct = top > 0 ? (normUnit(unit) === 'lb' ? step * LB : step) / top : 0;
      if (def && pct > MAX_JUMP && minReps < hi + 2) return `Primero más reps: completaste ${hi} en todas las series. Llega a ${hi + 2} antes de subir ${s1} ${unit} (sería un salto de ${Math.round(pct * 100)} %).`;
      return `Sube ${s1} ${unit}: completaste ${minReps >= hi + 2 && pct > MAX_JUMP ? hi + 2 : hi} reps en todas las series.`;
    }
  }
  let idx = 0;
  sets.forEach((s, i) => { if (+s.reps < +sets[idx].reps) idx = i; });
  if (!range && sets.every((s) => +s.reps === +sets[0].reps)) idx = sets.length - 1;
  const same = kind === 'bw' ? (added(sets[idx]) > 0 ? 'mismo lastre' : 'sin lastre') : kind === 'assisted' ? 'misma asistencia' : 'mismo peso';
  return `Intenta +1 rep en la serie ${idx + 1} (${same}).`;
}
