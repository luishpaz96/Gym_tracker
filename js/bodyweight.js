// Ejercicios con peso corporal (funciones puras).
// En la base se guarda lo que capturas: el lastre (peso extra) o, en máquinas asistidas, la asistencia.
// Para volumen, 1RM y calificación la carga real es:
//   peso corporal + lastre          (def.bw === true)
//   peso corporal − asistencia      (def.bw === 'assisted')
// El peso corporal es el último registro igual o anterior a la fecha de la sesión.
// Mancuernas: desde DUMBBELL_PER_HAND_SINCE se captura el peso de UNA mancuerna; en ejercicios con dos (def.db === 2)
// el volumen cuenta las dos (vol_x = 2). El 1RM y lo que ves siguen siendo por mancuerna. Lo anterior no se toca.
import { fmtWeight, normUnit } from './units.js';

export const isBodyweight = (def) => def?.bw === true;
export const isAssisted = (def) => def?.bw === 'assisted';
export const usesBodyweight = (def) => isBodyweight(def) || isAssisted(def);
export const DUMBBELL_PER_HAND_SINCE = '2026-12-22T19:01:00Z';
export const dumbbellCount = (def) => (def?.db === 2 ? 2 : def?.db === 1 ? 1 : 0);
const perHand = (w) => { const t = Date.parse(w?.created_at || ''); return !Number.isFinite(t) || t >= Date.parse(DUMBBELL_PER_HAND_SINCE); }; // sin fecha = sesión nueva
// Tipo para las sugerencias de sobrecarga: null | 'bw' | 'assisted'
export const loadKind = (def) => (isBodyweight(def) ? 'bw' : isAssisted(def) ? 'assisted' : null);

const num = (v) => (Number.isFinite(+v) ? +v : 0);

// weights: [{measured_on, weight_kg}] ordenado por fecha. Sin registro previo usa el primero posterior; sin ninguno, fallback.
export function bodyweightOn(date, weights = [], fallback = 0) {
  let best = null;
  for (const r of weights || []) {
    if (!(num(r.weight_kg) > 0)) continue;
    if (r.measured_on <= date) best = r;
    else { if (!best) best = r; break; }
  }
  if (best) return num(best.weight_kg);
  return num(fallback) > 0 ? num(fallback) : 0;
}

// Carga real a partir de lo capturado.
export function loadKg(def, enteredKg, bw) {
  const x = num(enteredKg);
  if (!bw || !usesBodyweight(def)) return x;
  return isAssisted(def) ? Math.max(0, bw - x) : bw + x;
}

// Copia de la sesión con weight_kg = carga real; cada serie guarda added_kg (lo capturado) y bw_kg.
export function effectiveWorkout(w, byId, weights, fallback = 0) {
  let bw = null, changed = false;
  const exercises = (w?.exercises || []).map((e) => {
    const def = byId?.[e.exercise_id];
    if (dumbbellCount(def) === 2 && perHand(w)) {
      changed = true;
      return { ...e, sets: (e.sets || []).map((s) => ({ ...s, vol_x: 2 })) };
    }
    if (!usesBodyweight(def)) return e;
    bw ??= bodyweightOn(w.performed_on, weights, fallback);
    if (!bw) return e;
    changed = true;
    const conv = (s) => ({ ...s, added_kg: num(s.weight_kg), bw_kg: bw, weight_kg: loadKg(def, s.weight_kg, bw) });
    return { ...e, bodyweight_kg: bw, sets: (e.sets || []).map((s) => ({ ...conv(s), drops: Array.isArray(s.drops) ? s.drops.map(conv) : s.drops })) };
  });
  return changed ? { ...w, exercises } : w;
}

export const profileBodyweight = (profile) => (num(profile?.bodyweight) >= 30 && num(profile?.bodyweight) <= 300 ? num(profile.bodyweight) : 0);

export function withBodyweight(workouts, byId, weights, profile) {
  const fb = profileBodyweight(profile);
  return (workouts || []).map((w) => effectiveWorkout(w, byId, weights, fb));
}

// Caché de una entrada: ctx.workouts y ctx.weights se reemplazan (no se mutan) al cambiar.
let memo = null;
export function effectiveWorkouts(ctx) {
  const key = [ctx.workouts, ctx.weights, ctx.data?.exById, profileBodyweight(ctx.profile)];
  if (memo && memo.key.every((k, i) => k === key[i])) return memo.out;
  const out = withBodyweight(ctx.workouts, ctx.data?.exById, ctx.weights, ctx.profile);
  memo = { key, out };
  return out;
}
export const effectiveOne = (ctx, w) => effectiveWorkout(w, ctx.data?.exById, ctx.weights, profileBodyweight(ctx.profile));
export const currentBodyweight = (ctx, date) => bodyweightOn(date, ctx.weights, profileBodyweight(ctx.profile));

// Texto de lo capturado: "PC + 10 kg", "PC", "PC − 20 kg"; en ejercicios normales "60 kg".
export function loadLabel(def, enteredKg, unit) {
  const u = normUnit(unit), x = num(enteredKg);
  if (isBodyweight(def)) return x > 0 ? `PC + ${fmtWeight(x, u)}` : 'PC';
  if (isAssisted(def)) return x > 0 ? `PC − ${fmtWeight(x, u)}` : 'PC';
  return fmtWeight(x, u);
}
// Lo capturado en una serie (cruda o ya convertida con effectiveWorkout).
export const enteredKg = (s) => (s?.added_kg !== undefined ? s.added_kg : num(s?.weight_kg));
export const setLabel = (def, s, unit) => `${loadLabel(def, enteredKg(s), unit)}${s?.vol_x === 2 ? ' c/u' : ''} × ${num(s.reps)}`;
