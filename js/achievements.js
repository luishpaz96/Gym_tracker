// Logros por constancia (funciones puras). Se calculan desde tu historial, así que son iguales en todos tus dispositivos.
//
// 14 niveles: Madera -> Maestro (~1 mes cada uno), Legendario (2 años) y Celestial (3 años) manteniendo el progreso.
// El progreso se lleva en la unidad de cada medalla (semanas o días cumplidos); una falla resta de esa unidad,
// más entre más alto el nivel, pero nunca por debajo del inicio de tu nivel actual (no bajas de nivel).
// - Entrenamiento (semanal, en XP). Premia la constancia y el esfuerzo:
//   · Constancia: cumplir los entrenamientos de tu plan (días por semana) da hasta 150 XP, igual entrenes 3 o 6 días;
//     completar la semana da +50 de bono; cada entrenamiento extra +15 (máx. 2).
//   · Esfuerzo: hasta 100 XP según cuántos músculos trabajas y cuántas series les das contra su meta (grandes pesan doble).
//   · Faltar a entrenamientos es lo que resta: faltar toda la semana resta 100, 250, 500 y 1000 si se repite seguido;
//     faltar una parte resta en proporción. Lo que sí hiciste esa semana se suma. Una semana completa reinicia la cuenta.
//   Semana completa y bien trabajada ≈ 280 XP; 1 nivel = 1000 XP (~1 mes). El nivel sale del XP: se puede bajar.
// - Nutrición (diaria, en XP): cada día da hasta 35 XP según qué tan cerca están proteína, carbohidratos y grasa del 90 %
//   de su meta (~1 mes de buenos días = 1 nivel). Día flojo (macros por debajo del 70 %): no suma y resta 10/25/50/100 XP
//   si se repite. No registrar al menos 2 comidas resta más: 25/60/125/250. El nivel sale del XP: se puede bajar.
// - Disciplina (racha): un día cuenta si registras al menos 2 comidas; y cada semana debes registrar tus
//   entrenamientos del plan (días por semana). Una falla reinicia la racha a 0. Cada 30 días seguidos = 1 nivel;
//   Legendario a los 730 días y Celestial a los 1095.
// El día de hoy y la semana actual van "en curso": cuentan cuando terminan (si hoy ya cumples la disciplina, ya suma).
import { addDays, weekStart, muscleSeries } from './calc.js';

export const LEVELS = ['Madera', 'Piedra', 'Cobre', 'Hierro', 'Plata', 'Oro', 'Platino', 'Zafiro', 'Rubí', 'Esmeralda', 'Diamante', 'Maestro', 'Legendario', 'Celestial'];
export const MAX_LEVEL = LEVELS.length - 1;
// Lo acumulado para llegar a cada nivel: semanas (entrenamiento) o días (nutrición y disciplina).
export const CUM_XP = [...Array.from({ length: 12 }, (_, i) => 1000 * i), 26000, 39000]; // Legendario ~2 años y Celestial ~3 de buen entrenamiento (~280 XP/semana)
export const XP = { sessions: 150, complete: 50, extra: 15, maxExtra: 2, effort: 100 };
export const FAIL_STEPS = [100, 250, 500, 1000]; // semanas flojas seguidas: 1.ª, 2.ª, 3.ª, 4.ª y más
export const failPenalty = (n) => FAIL_STEPS[Math.min(Math.max(1, n), FAIL_STEPS.length) - 1];
export const BIG = ['pecho', 'dorsales', 'espalda_media', 'hombro_frontal', 'hombro_lateral', 'hombro_posterior', 'biceps', 'triceps', 'abdomen', 'cuadriceps', 'femoral', 'gluteo'];
export const CUM_DAYS = [...Array.from({ length: 12 }, (_, i) => 30 * i), 730, 1095];
export const CUM_XP_NUTRI = [...Array.from({ length: 12 }, (_, i) => 1000 * i), 24000, 36000]; // Legendario ~2 años y Celestial ~3 de buenos días
export const NUTRI = { day: 35, weakBelow: 0.7, weak: [10, 25, 50, 100], unlogged: [25, 60, 125, 250] };
export const nutriPenalty = (kind, n) => { const l = NUTRI[kind]; return l[Math.min(Math.max(1, n), l.length) - 1]; };
export const GOAL = 0.9;              // 90 %

export const MIN_MEALS = 2;           // disciplina: comidas (distintas) registradas al día
const MAX_DAYS = 730;                 // historial que se repasa (2 años)

// Cuánto se pierde por una falla (en semanas o días de progreso): crece con el nivel.
export const nutritionLoss = (level) => Math.round((1 + 0.3 * level) * 100) / 100;    // Madera 1 día ... Maestro 4.3 ... Celestial 4.9

export const levelFor = (cum, credit) => { let l = 0; while (l < cum.length - 1 && credit >= cum[l + 1] - 1e-9) l++; return l; };
export const progressOf = (cum, level, credit) => (level >= cum.length - 1 ? 1 : Math.max(0, Math.min(1, (credit - cum[level]) / (cum[level + 1] - cum[level]))));
// Suma o resta progreso. Subes de nivel al alcanzar lo acumulado del siguiente; una resta nunca te baja del inicio de tu nivel.
// demote: el nivel sale del XP (puedes bajar). Si no, una resta nunca te baja del inicio de tu nivel.
export function applyCredit(state, delta, cum, { demote = false } = {}) {
  let credit = Math.max(0, state.credit + delta);
  const level = demote ? levelFor(cum, credit) : Math.max(state.level, levelFor(cum, credit));
  if (!demote) credit = Math.max(credit, cum[level]);
  return { level, credit: Math.round(credit * 1e6) / 1e6 };
}

const r1 = (n) => Math.round(n * 10) / 10;
const r2 = (n) => Math.round(n * 100) / 100;
const firstOf = (dates) => dates.reduce((m, d) => (!m || d < m ? d : m), null);
const clampStart = (d, today) => (d && d > addDays(today, -MAX_DAYS) ? d : addDays(today, -MAX_DAYS));

// ---- Entrenamiento ----
const sessionDays = (workouts, from, to) => new Set(workouts.filter((w) => w.performed_on >= from && w.performed_on <= to && (w.exercises || []).some((e) => (e.sets || []).length)).map((w) => w.performed_on));
export function trainingWeek(workouts, exById, muscles, wk, plan, upTo = addDays(wk, 6)) {
  const done = sessionDays(workouts, wk, upTo).size;
  const series = muscleSeries(workouts, exById, { from: wk, to: upTo });
  const big = new Set(BIG);
  const rows = muscles.map((m) => { const sets = series[m.id]?.sets || 0; return { id: m.id, name: m.name, sets: r1(sets), target: m.target_sets, big: big.has(m.id), frac: m.target_sets > 0 ? Math.min(1, sets / m.target_sets) : 1 }; });
  const wsum = rows.reduce((a, r) => a + (r.big ? 2 : 1), 0);
  const effort = wsum ? rows.reduce((a, r) => a + r.frac * (r.big ? 2 : 1), 0) / wsum : 0;
  const counted = Math.min(done, plan), missed = Math.max(0, plan - done), extra = Math.min(XP.maxExtra, Math.max(0, done - plan));
  const sessionsXP = Math.round((XP.sessions * counted) / plan), completeXP = missed ? 0 : XP.complete, extraXP = extra * XP.extra, effortXP = Math.round(XP.effort * effort);
  return { done, plan, missed, extra, sessionsXP, completeXP, extraXP, effortXP, effort: Math.round(effort * 1000) / 1000, rows, xp: sessionsXP + completeXP + extraXP + effortXP };
}
// Multa por faltar: la de la semana completa (100/250/500/1000 según las semanas seguidas con faltas) en proporción a lo que faltó.
export const missPenalty = (missed, plan, streak) => Math.round((failPenalty(streak) * missed) / plan);
export function trainingMedal({ workouts = [], exById = {}, muscles = [], daysPerWeek = 3, today }) {
  const plan = Math.max(1, Math.min(7, Math.round(daysPerWeek) || 3));
  const first = firstOf(workouts.map((w) => w.performed_on).filter((d) => d <= today));
  const current = trainingWeek(workouts, exById, muscles, weekStart(today), plan, today);
  let state = { level: 0, credit: 0 }, fails = 0;
  const history = [];
  if (first) {
    const firstWeek = weekStart(clampStart(first, today));
    for (let wk = firstWeek; wk < weekStart(today); wk = addDays(wk, 7)) {
      const r = trainingWeek(workouts, exById, muscles, wk, plan);
      const before = state.credit;
      let penalty = 0;
      if (!r.missed) fails = 0;
      else if (wk !== firstWeek) { fails++; penalty = missPenalty(r.missed, plan, fails); } // la primera semana (empezaste a mitad) no castiga
      state = applyCredit(state, r.xp - penalty, CUM_XP, { demote: true });
      history.push({ week: wk, ok: !r.missed, done: r.done, plan, xp: r.xp, penalty, delta: Math.round(state.credit - before), level: state.level });
    }
  }
  return { kind: 'training', unit: 'xp', level: state.level, credit: state.credit, xp: Math.round(state.credit), progress: progressOf(CUM_XP, state.level, state.credit),
    started: !!first, history, current, plan, fails, nextLoss: failPenalty(fails + 1) };
}

// ---- Nutrición ----
export function dayTotals(foodLogs) {
  const days = {};
  for (const e of foodLogs || []) {
    const d = (days[e.logged_on] ||= { p: 0, c: 0, f: 0, kcal: 0, slots: new Set(), n: 0 });
    d.p += +e.p || 0; d.c += +e.c || 0; d.f += +e.f || 0; d.kcal += +e.kcal || 0; d.n++;
    if (e.meal_slot !== null && e.meal_slot !== undefined && e.meal_slot !== '') d.slots.add(String(e.meal_slot)); // el tiempo de comida puede ser 0
  }
  return days;
}
export function macroCheck(day, targets) {
  const pct = (k) => (targets?.[k] > 0 ? (day?.[k] || 0) / targets[k] : 0);
  const p = pct('p'), c = pct('c'), f = pct('f');
  return { p, c, f, ok: !!targets && p >= GOAL - 1e-9 && c >= GOAL - 1e-9 && f >= GOAL - 1e-9 };
}
const mealsOf = (day) => (day ? day.slots.size || (day.n ? 1 : 0) : 0); // comidas distintas registradas
// Un día: XP según los macros (cada uno topado al llegar al 90 %); flojo si el promedio no llega al 70 %; sin registrar si < 2 comidas.
export function nutritionDay(day, targets) {
  const c = macroCheck(day, targets), meals = mealsOf(day);
  const fr = [c.p, c.c, c.f].map((v) => Math.min(1, v / GOAL));
  const score = (fr[0] + fr[1] + fr[2]) / 3;
  const kind = meals < MIN_MEALS ? 'unlogged' : score < NUTRI.weakBelow - 1e-9 ? 'weak' : 'ok';
  return { ...c, meals, score: Math.round(score * 1000) / 1000, kind, xp: kind === 'ok' ? Math.round(NUTRI.day * score) : 0 };
}
export function nutritionMedal({ foodLogs = [], targets = null, today }) {
  const days = dayTotals(foodLogs);
  const first = firstOf(Object.keys(days).filter((d) => d <= today));
  const now = nutritionDay(days[today], targets);
  let state = { level: 0, credit: 0 }, fails = 0, lastKind = 'ok';
  const history = [];
  if (first && targets) {
    for (let d = clampStart(first, today); d < today; d = addDays(d, 1)) {
      const r = nutritionDay(days[d], targets);
      const before = state.credit;
      let delta;
      if (r.kind === 'ok') { delta = r.xp; fails = 0; } else { fails++; delta = -nutriPenalty(r.kind, fails); }
      lastKind = r.kind;
      state = applyCredit(state, delta, CUM_XP_NUTRI, { demote: true });
      history.push({ date: d, ok: r.kind === 'ok', kind: r.kind, p: r.p, c: r.c, f: r.f, meals: r.meals, xp: r.xp, delta: Math.round(state.credit - before) });
    }
  }
  return { kind: 'nutrition', unit: 'xp', level: state.level, credit: state.credit, xp: Math.round(state.credit), progress: progressOf(CUM_XP_NUTRI, state.level, state.credit),
    started: !!first, hasTargets: !!targets, history: history.slice(-30), today: { ...now, ok: now.kind === 'ok' && now.score >= 1 - 1e-9 }, fails,
    nextLoss: { weak: nutriPenalty('weak', fails + 1), unlogged: nutriPenalty('unlogged', fails + 1) } };
}

// ---- Disciplina (racha) ----
export function disciplineMedal({ foodLogs = [], workouts = [], daysPerWeek = 3, today }) {
  const days = dayTotals(foodLogs);
  const meals = (d) => (days[d] ? days[d].slots.size || (days[d].n ? 1 : 0) : 0); // comidas distintas (desayuno, comida, cena...)
  const need = Math.max(1, Math.min(7, Math.round(daysPerWeek) || 3));
  const trainedOn = new Set(workouts.map((w) => w.performed_on));
  const weekWorkouts = (wk, upTo) => { let n = 0; for (let i = 0; i < 7; i++) { const d = addDays(wk, i); if (d <= upTo && trainedOn.has(d)) n++; } return n; };
  const first = firstOf([...Object.keys(days), ...trainedOn].filter((d) => d <= today));
  let streak = 0, best = 0, brokeOn = null, brokeWhy = null;
  if (first) {
    const start = clampStart(first, today);
    for (let d = start; d < today; d = addDays(d, 1)) {
      if (meals(d) >= MIN_MEALS) streak++;
      else { if (streak) { brokeOn = d; brokeWhy = 'meals'; } streak = 0; }
      // Al cerrar la semana (domingo): ¿registraste tus entrenamientos? La primera semana se pide en proporción.
      if (addDays(d, 1) === addDays(weekStart(d), 7)) {
        const wk = weekStart(d), daysIn = Math.min(7, Math.round((Date.parse(d) - Date.parse(wk > start ? wk : start)) / 864e5) + 1);
        const needWk = wk >= start ? need : Math.ceil((need * daysIn) / 7);
        if (weekWorkouts(wk, d) < needWk) { if (streak) { brokeOn = d; brokeWhy = 'workouts'; } streak = 0; }
      }
      best = Math.max(best, streak);
    }
  }
  const todayMeals = meals(today), todayOk = todayMeals >= MIN_MEALS;
  const total = streak + (todayOk ? 1 : 0);
  best = Math.max(best, total);
  const level = levelFor(CUM_DAYS, total);
  const wkNow = weekStart(today);
  return { kind: 'discipline', unit: 'days', level, credit: total, progress: progressOf(CUM_DAYS, level, total), toNext: level < MAX_LEVEL ? CUM_DAYS[level + 1] - total : 0,
    streak: total, best, started: !!first, brokeOn, brokeWhy, today: { meals: todayMeals, need: MIN_MEALS, ok: todayOk }, week: { done: weekWorkouts(wkNow, today), need } };
}

export function allMedals({ workouts, foodLogs, exById, muscles, targets, daysPerWeek, today }) {
  return {
    training: trainingMedal({ workouts, exById, muscles, daysPerWeek, today }),
    nutrition: nutritionMedal({ foodLogs, targets, today }),
    discipline: disciplineMedal({ foodLogs, workouts, daysPerWeek, today }),
  };
}

// ¿Subiste de nivel desde la última vez que lo viste? seen = { training: 2, ... }
export function levelUps(medals, seen = {}) {
  return Object.entries(medals).filter(([k, m]) => Number.isInteger(seen[k]) && m.level > seen[k]).map(([k, m]) => ({ kind: k, level: m.level, name: LEVELS[m.level] }));
}
