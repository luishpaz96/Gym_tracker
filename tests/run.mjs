// Ejecutar: node --test tests/run.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as calc from '../js/calc.js';
import * as grading from '../js/grading.js';
import * as rec from '../js/recommend.js';
import { normalize, searchExercises } from '../js/search.js';

const EX = [
  { id: 'banca', name: 'Press de banca con barra', group: 'Pecho', primary: ['pecho'], secondary: ['triceps', 'hombro_frontal'], equipment: 'Barra', where: ['gym'], keywords: ['bench', 'press banca'] },
  { id: 'curl', name: 'Curl de bíceps con mancuernas', group: 'Bíceps', primary: ['biceps'], secondary: ['antebrazo'], equipment: 'Mancuernas', where: ['gym', 'casa'], keywords: ['biceps curl'] },
  { id: 'sentadilla', name: 'Sentadilla', group: 'Cuádriceps', primary: ['cuadriceps'], secondary: ['gluteo'], equipment: 'Barra', where: ['gym'], keywords: ['squat'] },
  { id: 'plancha', name: 'Plancha abdominal', group: 'Abdomen', primary: ['abdomen'], secondary: [], equipment: 'Peso corporal', where: ['casa'], keywords: [] },
];
const BY = Object.fromEntries(EX.map((e) => [e.id, e]));
const S = (w, r) => ({ weight_kg: w, reps: r });

test('volumen = suma peso x reps', () => {
  assert.equal(calc.setVolume(S(100, 5)), 500);
  assert.equal(calc.exerciseVolume({ sets: [S(100, 5), S(80, 10)] }), 1300);
  assert.equal(calc.workoutVolume({ exercises: [{ sets: [S(10, 10)] }, { sets: [S(20, 5), S(0, 12)] }] }), 200);
  assert.equal(calc.workoutVolume({ exercises: [] }), 0);
});

test('Epley e1RM', () => {
  assert.equal(calc.epley(100, 1), 100);
  assert.equal(calc.epley(100, 10), 100 * (1 + 10 / 30));
  assert.equal(calc.epley(0, 10), 0);
  assert.equal(calc.epley(100, 0), 0);
  assert.equal(calc.round(calc.bestE1RM([S(100, 5), S(90, 10)]), 1), 120);
});

test('conversión kg/lb', () => {
  assert.ok(Math.abs(calc.kgToLb(100) - 220.462) < 0.01);
  assert.ok(Math.abs(calc.lbToKg(220.462) - 100) < 0.01);
  assert.equal(calc.toDisplay(100, 'kg'), 100);
});

test('fechas', () => {
  assert.equal(calc.addDays('2026-11-30', 1), '2026-12-01');
  assert.equal(calc.weekdayOf('2026-11-27'), 5);
  assert.equal(calc.weekStart('2026-11-27'), '2026-11-23');
  assert.equal(calc.weekStart('2026-11-29'), '2026-11-23');
  assert.equal(calc.diffDays('2026-11-27', '2026-11-20'), 7);
});

test('series efectivas por músculo: principal 1, secundario 0.5', () => {
  const ws = [
    { performed_on: '2026-11-24', exercises: [{ exercise_id: 'banca', sets: [S(80, 8), S(80, 8), S(80, 8), S(80, 0)] }] },
    { performed_on: '2026-11-26', exercises: [{ exercise_id: 'curl', sets: [S(15, 10), S(15, 10)] }] },
    { performed_on: '2026-10-01', exercises: [{ exercise_id: 'banca', sets: [S(80, 8)] }] },
  ];
  const r = calc.muscleSeries(ws, BY, { from: '2026-11-21', to: '2026-11-27' });
  assert.equal(r.pecho.sets, 3);
  assert.equal(r.triceps.sets, 1.5);
  assert.equal(r.biceps.sets, 2);
  assert.equal(r.antebrazo.sets, 1);
  assert.equal(r.pecho.exercises.banca, 3);
  const wk = calc.weeklySeries(ws, BY, 'pecho', 3, '2026-11-27');
  assert.deepEqual(wk.map((x) => x.sets), [0, 0, 3]);
});

test('validateSet', () => {
  assert.equal(calc.validateSet({ weight_kg: 50, reps: 8, rir: 2 }), null);
  assert.ok(calc.validateSet({ weight_kg: 1001, reps: 8 }));
  assert.ok(calc.validateSet({ weight_kg: -1, reps: 8 }));
  assert.ok(calc.validateSet({ weight_kg: 10, reps: 1.5 }));
  assert.ok(calc.validateSet({ weight_kg: 10, reps: 5, rir: 11 }));
});

test('calificación por ejercicio (umbrales)', () => {
  const prev = { sets: [S(100, 5)] }; // e1rm 116.67, vol 500
  assert.equal(grading.compareExercise(prev, { sets: [S(105, 5)] }).status, 'up');   // +5 % e1rm
  assert.equal(grading.compareExercise(prev, { sets: [S(100, 5)] }).status, 'same');
  assert.equal(grading.compareExercise(prev, { sets: [S(90, 5)] }).status, 'down');
  // más volumen con mismo e1rm aprox: 3 series -> +200 % vol
  assert.equal(grading.compareExercise(prev, { sets: [S(100, 5), S(100, 5), S(100, 5)] }).status, 'up');
  // e1rm cae ligeramente (-2 %) pero volumen no cambia -> igual
  assert.equal(grading.compareExercise({ sets: [S(100, 10)] }, { sets: [S(98, 10)] }).status, 'same');
  assert.equal(grading.compareExercise(null, prev).status, 'new');
});

test('nota global A-D', () => {
  assert.equal(grading.letterFor(1), 'A');
  assert.equal(grading.letterFor(0.75), 'A');
  assert.equal(grading.letterFor(0.74), 'B');
  assert.equal(grading.letterFor(0.5), 'B');
  assert.equal(grading.letterFor(0.3), 'C');
  assert.equal(grading.letterFor(0.29), 'D');
  assert.equal(grading.gradeWorkout([{ status: 'up' }, { status: 'up' }, { status: 'same' }]).letter, 'A');
  assert.equal(grading.gradeWorkout([{ status: 'down' }, { status: 'down' }]).letter, 'D');
  assert.equal(grading.gradeWorkout([{ status: 'new' }]).letter, null);
});

test('gradeSession usa la sesión anterior', () => {
  const old = { id: 'a', performed_on: '2026-11-20', exercises: [{ exercise_id: 'banca', sets: [S(80, 8)] }] };
  const cur = { id: 'b', performed_on: '2026-11-25', exercises: [{ exercise_id: 'banca', sets: [S(85, 8)] }, { exercise_id: 'curl', sets: [S(10, 10)] }] };
  const g = grading.gradeSession([old, cur], cur);
  assert.equal(g.items[0].status, 'up');
  assert.equal(g.items[1].status, 'new');
  assert.equal(g.overall.letter, 'A');
});

test('semáforo: umbrales 100 % / 50 %', () => {
  assert.equal(rec.semaforo(8, 8), 'green');
  assert.equal(rec.semaforo(10, 8), 'green');
  assert.equal(rec.semaforo(7.9, 8), 'green'); // a menos de 1 serie: en meta
  assert.equal(rec.semaforo(7, 8), 'green');   // a 1 serie: en meta
  assert.equal(rec.semaforo(5.5, 6), 'green'); assert.equal(rec.semaforo(5, 6), 'green');
  assert.equal(rec.semaforo(6.9, 8), 'yellow'); // a más de 1 serie: abajo
  assert.equal(rec.semaforo(2.5, 3), 'green'); assert.equal(rec.semaforo(2, 3), 'yellow'); // meta chica: margen de media serie
  assert.equal(rec.semaforo(0.5, 1), 'green'); assert.equal(rec.semaforo(0, 1), 'red');
  assert.equal(rec.semaforo(4, 8), 'yellow');
  assert.equal(rec.semaforo(3.9, 8), 'red');
  assert.equal(rec.semaforo(0, 8), 'red');
  assert.equal(rec.semaforo(0, 8, false), 'gray');
});

const PLAN = { start: '2026-10-19', days: { 1: 'Lunes', 3: 'Miércoles', 5: 'Viernes' }, phases: [{ id: 'F2', name: 'Fase 2', from: '2026-11-16', to: '2026-12-20', sessions: {
  1: { name: 'Pecho y bíceps', exercises: [{ id: 'banca', reps: '6–10', sets: [3, 4, 4], rest: '2–3 min' }, { id: 'curl', reps: '10–12', sets: [3, 3], rest: '90 s' }] },
  3: { name: 'Pierna', exercises: [{ id: 'sentadilla', reps: '6–8', sets: [4, 4], rest: '3 min' }] },
  5: { name: 'Abdomen', exercises: [{ id: 'plancha', reps: '45 s', sets: [3, 3, 3] }] } } }] };
const MUSCLES = [{ id: 'pecho', name: 'Pecho', view: 'front', target_sets: 8 }, { id: 'biceps', name: 'Bíceps', view: 'front', target_sets: 6 },
  { id: 'cuadriceps', name: 'Cuádriceps', view: 'front', target_sets: 10 }, { id: 'abdomen', name: 'Abdomen', view: 'front', target_sets: 6 },
  { id: 'gluteo', name: 'Glúteo', view: 'back', target_sets: 6 }];

test('plan: sesión de un día y próxima sesión', () => {
  assert.equal(rec.sessionFor(PLAN, '2026-11-27').session.name, 'Abdomen'); // viernes
  assert.equal(rec.sessionFor(PLAN, '2026-11-28'), null); // sábado
  assert.equal(rec.nextSession(PLAN, '2026-11-27', true).date, '2026-11-30'); // lunes
  assert.equal(rec.nextSession(PLAN, '2026-11-28').session.name, 'Pecho y bíceps');
  assert.equal(rec.nextSession(PLAN, '2027-06-01'), null);
});

test('recomendaciones: plan primero + extras por déficit', () => {
  const series = { pecho: { sets: 8, exercises: {} }, biceps: { sets: 1, exercises: {} }, abdomen: { sets: 0, exercises: {} }, cuadriceps: { sets: 0, exercises: {} } };
  const status = rec.muscleStatus(MUSCLES, series, true);
  assert.equal(status.find((m) => m.id === 'pecho').status, 'green');
  assert.equal(status.find((m) => m.id === 'biceps').status, 'red');
  const r = rec.recommend({ plan: PLAN, exercises: EX, status, today: '2026-11-28' });
  assert.equal(r.next.session.name, 'Pecho y bíceps');
  assert.deepEqual(r.items.slice(0, 2).map((i) => i.exercise.id), ['banca', 'curl']);
  assert.equal(r.items[0].sets, 3);
  const ids = r.items.map((i) => i.exercise.id);
  assert.ok(ids.includes('sentadilla') && ids.includes('plancha'));   // extras por músculos en rojo no cubiertos
  assert.equal(r.items.find((i) => i.exercise.id === 'sentadilla').source, 'deficit');
  assert.ok(r.items.find((i) => i.exercise.id === 'curl').reason.includes('Bíceps'));
});

test('búsqueda sin acentos', () => {
  assert.equal(normalize('Bíceps  CURL'), 'biceps curl');
  assert.equal(searchExercises(EX, { query: 'biceps' })[0].id, 'curl');
  assert.equal(searchExercises(EX, { query: 'BÍCEPS' })[0].id, 'curl');
  assert.equal(searchExercises(EX, { query: 'bench' })[0].id, 'banca');       // keyword
  assert.equal(searchExercises(EX, { query: 'press banca' })[0].id, 'banca');
  assert.equal(searchExercises(EX, { query: 'curl mancuernas' })[0].id, 'curl'); // todos los tokens
  assert.equal(searchExercises(EX, { query: 'zzz' }).length, 0);
  assert.equal(searchExercises(EX, { group: 'Abdomen' }).length, 1);
  assert.equal(searchExercises(EX, { where: 'casa' }).length, 2);
  assert.equal(searchExercises(EX, {}).length, 4);
});

// ---------- Sobrecarga progresiva ----------
import * as ov from '../js/overload.js';
import { generateTips, sessionsInWeek, weekStreak } from '../js/tips.js';

test('parseRepRange', () => {
  assert.deepEqual(ov.parseRepRange('6–10'), [6, 10]);
  assert.deepEqual(ov.parseRepRange('8-12'), [8, 12]);
  assert.deepEqual(ov.parseRepRange('12'), [12, 12]);
  assert.equal(ov.parseRepRange('45 s'), null);
  assert.equal(ov.parseRepRange(null), null);
});

test('lastTime devuelve fecha y todas las series', () => {
  const ws = [
    { id: 'a', performed_on: '2026-11-16', exercises: [{ exercise_id: 'banca', sets: [S(60, 10), S(60, 9), S(57.5, 8)] }] },
    { id: 'b', performed_on: '2026-11-23', exercises: [{ exercise_id: 'curl', sets: [S(10, 10)] }] },
  ];
  const l = ov.lastTime(ws, 'banca', '2026-11-27');
  assert.equal(l.date, '2026-11-16');
  assert.equal(l.sets.length, 3);
  assert.equal(ov.lastTime(ws, 'banca', '2026-11-10'), null);
  assert.equal(ov.lastTime(ws, 'plancha', '2026-11-27'), null);
});

test('sugerencia de sobrecarga', () => {
  assert.match(ov.overloadSuggestion([S(60, 10), S(60, 10), S(60, 10)], '6–10'), /Sube 2\.5 kg/);
  assert.match(ov.overloadSuggestion([S(60, 10), S(60, 10), S(60, 10)], '6–10', 'lb'), /Sube 5 lb/);
  assert.match(ov.overloadSuggestion([S(60, 10), S(60, 9), S(57.5, 8)], '6–10'), /\+1 rep en la serie 3/);
  assert.match(ov.overloadSuggestion([S(60, 10), S(60, 8), S(60, 9)], '8–12'), /\+1 rep en la serie 1|\+1 rep en la serie 2/);
  assert.match(ov.overloadSuggestion([], '6–10'), /Primera vez/);
  assert.match(ov.overloadSuggestion([S(20, 12), S(20, 12)], null), /\+1 rep/);
});

// ---------- Rutina recomendada ajustada ----------
test('rutina: día no planeado usa la siguiente sesión y marca faltantes con texto', () => {
  const series = { pecho: { sets: 8, exercises: {} }, biceps: { sets: 1, exercises: {} }, abdomen: { sets: 0, exercises: {} }, cuadriceps: { sets: 0, exercises: {} } };
  const status = rec.muscleStatus(MUSCLES, series, true);
  const r = rec.recommend({ plan: PLAN, exercises: EX, status, today: '2026-11-28' });
  assert.equal(r.next.date, '2026-11-30');
  const b = r.needs.find((n) => n.id === 'biceps');
  assert.equal(b.text, 'Te falta: bíceps 1/6 series');
});

test('rutina: músculos que cubre una sesión posterior de la misma semana no se agregan', () => {
  // Lunes 30 nov: hoy toca pecho/bíceps; pierna (miércoles) y abdomen (viernes) vienen después
  const status = rec.muscleStatus(MUSCLES, {}, true); // todo rojo
  const r = rec.recommend({ plan: PLAN, exercises: EX, status, today: '2026-11-30' });
  const ids = r.items.map((i) => i.exercise.id);
  assert.deepEqual(ids, ['banca', 'curl']);               // sin extras de pierna/abdomen
  assert.ok(!r.needs.some((n) => n.id === 'cuadriceps'));
  assert.ok(r.items[0].reason.includes('Pecho'));          // el plan marca qué refuerza
});

test('rutina: si ya entrenaste hoy, propone la siguiente', () => {
  const r = rec.recommend({ plan: PLAN, exercises: EX, status: rec.muscleStatus(MUSCLES, {}, false), today: '2026-11-30', doneToday: true });
  assert.equal(r.next.date, '2026-12-02');
});

// ---------- Tips ----------
test('sesiones de la semana y racha', () => {
  const w = (d) => ({ id: d, performed_on: d, exercises: [] });
  const ws = [w('2026-11-09'), w('2026-11-11'), w('2026-11-13'), w('2026-11-16'), w('2026-11-18'), w('2026-11-20'), w('2026-11-23')];
  assert.equal(sessionsInWeek(ws, '2026-11-25'), 1);
  assert.equal(weekStreak(ws, '2026-11-25', 3), 2); // semana actual no cumple: cuentan las 2 previas
  assert.equal(weekStreak([], '2026-11-25', 3), 0);
  assert.equal(weekStreak([...ws, w('2026-11-25'), w('2026-11-27')], '2026-11-27', 3), 3);
});

test('tips: faltantes, bajaste y estancados, entre 3 y 5', () => {
  const mk = (id, d, ex, sets) => ({ id, performed_on: d, exercises: [{ exercise_id: ex, sets }] });
  const ws = [
    mk('1', '2026-11-02', 'banca', [S(80, 8)]), mk('2', '2026-11-09', 'banca', [S(80, 8)]), mk('3', '2026-11-16', 'banca', [S(80, 8)]),
    mk('4', '2026-11-23', 'curl', [S(15, 10)]), mk('5', '2026-11-25', 'curl', [S(10, 10)]),
  ];
  const series = { pecho: { sets: 3, exercises: {} }, biceps: { sets: 5, exercises: {} }, cuadriceps: { sets: 10, exercises: {} }, abdomen: { sets: 6, exercises: {} }, gluteo: { sets: 6, exercises: {} } };
  const status = rec.muscleStatus(MUSCLES, series, true);
  const tips = generateTips({ status, workouts: ws, exercises: EX, plan: PLAN, today: '2026-11-26' });
  assert.ok(tips.length >= 3 && tips.length <= 5);
  const txt = tips.map((t) => t.text).join('\n');
  assert.match(txt, /Llevas 1 de 3 sesiones|Llevas 2 de 3 sesiones/);
  assert.match(txt, /Pecho va bajo: 3\/8/);
  assert.match(txt, /Bajaste un poco vs la sesión anterior en Curl/);
  assert.ok(tips.some((t) => t.kind === 'streak'));
  const empty = generateTips({ status: rec.muscleStatus(MUSCLES, {}, false), workouts: [], exercises: EX, plan: PLAN, today: '2026-11-26' });
  assert.ok(empty.length >= 3);
});

// ---------- Generador de plan y peso corporal ----------
import * as gen from '../js/plan-generator.js';
import * as wt from '../js/weight.js';
import { readFileSync } from 'node:fs';
const REAL = JSON.parse(readFileSync(new URL('../data/exercises.json', import.meta.url), 'utf8'));
const REALBY = Object.fromEntries(REAL.map((e) => [e.id, e]));

test('goalFor', () => {
  assert.equal(gen.goalFor(70, 75), 'gain');
  assert.equal(gen.goalFor(80, 75), 'lose');
  assert.equal(gen.goalFor(80, 80.3), 'recomp');
});

test('generador: días por semana -> sesiones y días de la semana', () => {
  const expectDays = { 2: [1, 4], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 4, 5, 6], 6: [1, 2, 3, 4, 5, 6] };
  for (const d of [2, 3, 4, 5, 6]) {
    const p = gen.generatePlan({ days: d, goal: 'gain', exercises: REAL, start: '2026-11-25', weeks: 8 });
    assert.deepEqual(Object.keys(p.days).map(Number), expectDays[d]);
    assert.equal(p.phases.length, 8);
    assert.equal(p.start, '2026-11-23');
    for (const ph of p.phases) {
      assert.deepEqual(Object.keys(ph.sessions).map(Number), expectDays[d]);
      for (const s of Object.values(ph.sessions)) {
        assert.ok(s.exercises.length >= 4, `${d} días: sesión con pocos ejercicios`);
        for (const e of s.exercises) assert.ok(REALBY[e.id], `id inexistente ${e.id}`);
        assert.equal(new Set(s.exercises.map((e) => e.id)).size, s.exercises.length);
      }
    }
  }
});

test('generador: fases contiguas y semana de descarga', () => {
  const p = gen.generatePlan({ days: 3, goal: 'gain', exercises: REAL, start: '2026-11-23', weeks: 8 });
  p.phases.forEach((ph, i) => { if (i) assert.equal(calc.addDays(p.phases[i - 1].to, 1), ph.from); });
  const n = (ph) => Object.values(ph.sessions)[0].exercises[0].sets.length;
  assert.equal(n(p.phases[0]), 3);
  assert.ok(n(p.phases[1]) >= n(p.phases[0]));
  assert.ok(n(p.phases[2]) >= 4);
  assert.equal(n(p.phases[3]), 2);        // descarga
  assert.equal(n(p.phases[4]), 3);        // nuevo mesociclo
  assert.match(p.phases[3].name, /Descarga/);
});

test('generador: 3 días = split del dueño', () => {
  const p = gen.generatePlan({ days: 3, goal: 'recomp', exercises: REAL, start: '2026-11-23', weeks: 4 });
  const names = Object.values(p.phases[0].sessions).map((s) => s.name);
  assert.deepEqual(names, ['Pecho, bíceps y abdomen', 'Pierna', 'Espalda, hombro, trapecio y tríceps']);
  const prim = (s) => s.exercises.flatMap((e) => REALBY[e.id].primary);
  const [a, b, c] = Object.values(p.phases[0].sessions);
  assert.ok(prim(a).filter((m) => m === 'pecho').length >= 2 && prim(a).includes('biceps') && prim(a).includes('abdomen'));
  assert.ok(prim(b).filter((m) => m === 'cuadriceps').length >= 2);
  assert.ok(prim(c).includes('trapecio') && prim(c).includes('triceps'));
});

test('generador: reps y notas según meta; prefiere gimnasio', () => {
  const g = gen.generatePlan({ days: 4, goal: 'gain', exercises: REAL, start: '2026-11-23', weeks: 1 });
  const first = Object.values(g.phases[0].sessions)[0].exercises[0];
  assert.equal(first.reps, '6–10');
  assert.ok(gen.goalNotes('lose').join(' ').match(/pasos/) && gen.goalNotes('lose').join(' ').match(/déficit/i));
  assert.ok(gen.goalNotes('gain').join(' ').match(/superávit/i));
  const used = new Set();
  const pick = gen.pickExercises(REAL, 'pecho', 2, used);
  assert.equal(pick.length, 2);
  assert.ok(pick.every((e) => e.where.includes('gym')));
});

test('regenerar con otros días cambia el plan', () => {
  const a = gen.generatePlan({ days: 3, goal: 'gain', exercises: REAL, start: '2026-11-23', weeks: 2 });
  const b = gen.generatePlan({ days: 5, goal: 'gain', exercises: REAL, start: '2026-11-23', weeks: 2 });
  assert.notEqual(Object.keys(a.days).length, Object.keys(b.days).length);
  assert.equal(gen.planEndDate(a), '2026-12-06');
});

test('peso: promedios semanales y ritmo', () => {
  const e = [['2026-11-02', 80], ['2026-11-04', 80.2], ['2026-11-09', 80.5], ['2026-11-11', 80.7]].map(([d, w]) => ({ measured_on: d, weight_kg: w }));
  const w = wt.weeklyAverages(e);
  assert.deepEqual(w.map((x) => x.avg), [80.1, 80.6]);
  assert.equal(wt.weeklyChangePct(e), 0.62);
  assert.match(wt.weightTip(e, 'gain'), /demasiado rápido/);
  assert.match(wt.weightTip(e, 'lose'), /subió/);
  assert.match(wt.weightTip([{ measured_on: '2026-11-02', weight_kg: 80 }], 'gain'), /2 semanas/);
  assert.match(wt.weightTip([], 'gain'), /Registra tu peso/);
  const ok = [['2026-11-02', 80], ['2026-11-09', 80.3]].map(([d, w2]) => ({ measured_on: d, weight_kg: w2 }));
  assert.match(wt.weightTip(ok, 'gain'), /Ritmo ideal/);
  const fast = [['2026-11-02', 80], ['2026-11-09', 79]].map(([d, w2]) => ({ measured_on: d, weight_kg: w2 }));
  assert.match(wt.weightTip(fast, 'lose'), /demasiado rápido/);
});

test('tips incluyen consejo de peso', () => {
  const ws = [{ id: '1', performed_on: '2026-11-25', exercises: [] }];
  const tips = generateTips({ status: rec.muscleStatus(MUSCLES, {}, true), workouts: ws, exercises: EX, plan: PLAN, today: '2026-11-26', weightGoal: 'gain', weights: [] });
  assert.ok(tips.some((t) => t.kind === 'weight'));
  assert.ok(tips.length <= 5);
});

// ---------- Perfil ----------
import * as prof from '../js/profile.js';
test('validación de perfil: rangos', () => {
  const ok = { age: '28', sex: 'M', height_cm: '175', weight_kg: '80', goal_weight_kg: '75', days_per_week: '3' };
  const r = prof.validateProfileInput(ok, 2026);
  assert.ok(r.ok);
  assert.equal(r.values.birth_year, 1998);
  for (const [k, v] of [['age', '12'], ['age', '101'], ['age', '20.5'], ['sex', ''], ['height_cm', '119'], ['height_cm', '231'], ['weight_kg', '29'], ['weight_kg', '301'], ['goal_weight_kg', '10'], ['days_per_week', '1'], ['days_per_week', '7']]) {
    const bad = prof.validateProfileInput({ ...ok, [k]: v }, 2026);
    assert.ok(!bad.ok && bad.errors[k === 'age' ? 'age' : k], `${k}=${v} debería fallar`);
  }
  assert.ok(prof.validateProfileInput({ ...ok, age: '13', height_cm: '120', weight_kg: '30', goal_weight_kg: '300', days_per_week: '6' }, 2026).ok);
  assert.ok(prof.validateProfileInput({ ...ok, weight_kg: '' }, 2026, { needWeight: false }).ok);
  assert.ok(prof.profileComplete({ birth_year: 1998, sex: 'F', height_cm: 160, goal_weight_kg: 60, days_per_week: 4 }));
  assert.ok(!prof.profileComplete({ unit: 'kg' }));
  assert.equal(prof.ageOf({ birth_year: 1998 }, 2026), 28);
});

// ---------- Nutrición ----------
import * as nut from '../js/nutrition.js';
const FOOD = { id: 'pollo', name: 'Pechuga', kcal: 120, p: 22.5, c: 0, f: 2.6, fiber: 0, unit: { name: 'pieza', g: 200 } };
const RECIPE = { id: 'mex_tinga', name: 'Tinga', per_serving: { kcal: 300, p: 30, c: 20, f: 10, fiber: 4 } };

test('metas: Mifflin-St Jeor, factor, ajuste por meta y macros', () => {
  const prof = { sex: 'M', weight_kg: 80, height_cm: 175, age: 30, days_per_week: 3 };
  assert.equal(Math.round(nut.bmr(prof)), 1749);
  const m = nut.computeTargets(prof, 'recomp');
  assert.equal(m.tdee, Math.round(1748.75 * 1.45));
  assert.equal(m.kcal, m.tdee);
  assert.equal(m.p, 160); assert.equal(m.f, 72);
  assert.equal(m.fiber, Math.round(14 * m.kcal / 1000));
  assert.ok(Math.abs((4 * m.p + 4 * m.c + 9 * m.f) - m.kcal) < 15);
  const g = nut.computeTargets(prof, 'gain');
  assert.ok(Math.abs(g.kcal - (m.tdee + Math.min(m.tdee * 0.1, 300))) <= 1);
  const l = nut.computeTargets(prof, 'lose');
  assert.ok(Math.abs(l.kcal - Math.max(m.tdee * 0.8, 1748.75 * 1.1)) <= 1);
  assert.equal(l.p, 176);
  const f = nut.computeTargets({ ...prof, sex: 'F' }, 'recomp');
  assert.equal(f.bmr, Math.round(nut.bmr({ ...prof, sex: 'F' })));
  assert.ok(f.bmr < m.bmr);
  assert.equal(nut.computeTargets({ ...prof, days_per_week: 6 }, 'recomp').factor, 1.7);
  // suelo de TMB x 1.1 al bajar con poca actividad
  const small = nut.computeTargets({ sex: 'F', weight_kg: 50, height_cm: 150, age: 40, days_per_week: 2 }, 'lose');
  assert.ok(small.kcal >= Math.round(small.bmr * 1.1) - 1);
});

test('reparto por comida suma 100 % y respeta nombres', () => {
  for (const n of [3, 4, 5, 6]) assert.ok(Math.abs(nut.MEAL_DEFAULTS[n].shares.reduce((a, b) => a + b, 0) - 1) < 1e-9);
  const plan = nut.mealPlanOf({ meals_per_day: 4 });
  assert.deepEqual(plan.map((m) => m.name), ['Desayuno', 'Colación', 'Comida', 'Cena']);
  const t = nut.computeTargets({ sex: 'M', weight_kg: 80, height_cm: 175, age: 30, days_per_week: 3 }, 'recomp');
  const split = nut.splitMeals(t, plan);
  assert.ok(Math.abs(split.reduce((a, m) => a + m.kcal, 0) - t.kcal) <= 3);
  assert.equal(nut.mealPlanOf({ meals_per_day: 9 }).length, 6);
  assert.equal(nut.mealPlanOf({ meals_per_day: 4, meal_plan: [{ name: 'Almuerzo', time: '09:15' }] })[0].name, 'Almuerzo');
  assert.equal(nut.mealPlanOf({}).length, 4);
});

test('macros de alimento, receta y totales del registro', () => {
  assert.deepEqual(nut.macrosForFood(FOOD, 200), { kcal: 240, p: 45, c: 0, f: 5.2, fiber: 0 });
  assert.equal(nut.unitGrams(FOOD, 1.5), 300);
  assert.equal(nut.unitGrams({ unit: null }, 2), null);
  assert.equal(nut.macrosForRecipe(RECIPE, 1.5).kcal, 450);
  const a = nut.entryFromFood(FOOD, 150, { id: 'a', logged_on: '2026-11-26', meal_slot: 1 });
  const b = nut.entryFromRecipe(RECIPE, 2, { id: 'b', logged_on: '2026-11-26', meal_slot: 3 });
  assert.equal(a.kcal, 180); assert.equal(b.kcal, 600); assert.equal(b.servings, 2);
  const c = nut.rescaleEntry(b, 0.5);
  assert.equal(c.kcal, 300); assert.equal(c.servings, 1);
  const logs = [a, b, { ...a, id: 'c', logged_on: '2026-11-25' }];
  assert.deepEqual(nut.dayTotals(logs, '2026-11-26'), { kcal: 780, p: 93.8, c: 40, f: 23.9, fiber: 8 });
  assert.equal(nut.mealEntries(logs, '2026-11-26', 3).length, 1);
});

test('adherencia: kcal ±10 % y proteína ≥ 90 %', () => {
  const T = { kcal: 2000, p: 150, c: 200, f: 60, fiber: 28 };
  assert.ok(nut.dayAdheres({ kcal: 2100, p: 140 }, T));
  assert.ok(!nut.dayAdheres({ kcal: 2300, p: 150 }, T));
  assert.ok(!nut.dayAdheres({ kcal: 1700, p: 150 }, T));
  assert.ok(!nut.dayAdheres({ kcal: 2000, p: 130 }, T));
  const mk = (d, slot, kcal, p) => ({ id: d + slot, logged_on: d, meal_slot: slot, kcal, p, c: 0, f: 0, fiber: 0 });
  const logs = [mk('2026-11-26', 1, 1000, 80), mk('2026-11-26', 2, 1000, 70), mk('2026-11-25', 1, 800, 40)];
  const a = nut.adherence(logs, T, '2026-11-27', 14);
  assert.equal(a.days.length, 14);
  assert.equal(a.loggedDays, 2); assert.equal(a.okDays, 1); assert.equal(a.pct, 50); assert.equal(a.mealsLogged, 3);
  assert.equal(nut.adherence([], T, '2026-11-27').pct, null);
});

test('consejos de nutrición', () => {
  const T = { kcal: 2000, p: 150, c: 200, f: 60, fiber: 28 };
  const mk = (d, kcal, p) => ({ id: d, logged_on: d, meal_slot: 1, kcal, p, c: 0, f: 0, fiber: 0 });
  const low = [mk('2026-11-25', 2000, 100), mk('2026-11-26', 2000, 90), mk('2026-11-27', 2000, 150)];
  assert.match(nut.nutritionTips({ logs: low, targets: T, today: '2026-11-27', goal: 'gain' })[0].text, /Proteína baja en 2 de 3/);
  const over = [mk('2026-11-26', 2600, 160), mk('2026-11-27', 2500, 160)];
  assert.match(nut.nutritionTips({ logs: over, targets: T, today: '2026-11-27', goal: 'lose' })[0].text, /sobre tu meta/);
  const stuck = [mk('2026-11-26', 2000, 150), mk('2026-11-27', 2050, 150)];
  assert.match(nut.nutritionTips({ logs: stuck, targets: T, today: '2026-11-27', goal: 'lose', weightPct: 0.2 })[0].text, /el peso no baja/);
  assert.match(nut.nutritionTips({ logs: [], targets: T, today: '2026-11-27', goal: 'lose' })[0].text, /Registra lo que comes/);
  const tips = generateTips({ status: rec.muscleStatus(MUSCLES, {}, true), workouts: [{ id: '1', performed_on: '2026-11-25', exercises: [] }], exercises: EX, plan: PLAN, today: '2026-11-27', weights: [], weightGoal: 'lose', nutrition: { logs: over, targets: T } });
  assert.ok(tips.some((t) => t.kind === 'food') && tips.length <= 5);
});

// ---------- Unidades kg / lb ----------
import * as un from '../js/units.js';
test('unidades: conversión, redondeo y paso de sobrecarga', () => {
  assert.equal(un.toDisplay(60, 'kg'), 60);
  assert.equal(un.toDisplay(60, 'lb'), 132.5);            // 132.277 -> 0.5 más cercano
  assert.equal(un.toDisplay(100, 'lb'), 220.5);           // 220.462
  assert.equal(un.toDisplay(82.63, 'kg', 0.1), 82.6);
  assert.equal(un.toDisplay(82.63, 'lb', 0.1), 182.2);
  assert.equal(un.fromDisplay(135, 'lb'), 61.23);         // 2 decimales
  assert.equal(un.fromDisplay('62,5', 'kg'), 62.5);
  assert.equal(un.fromDisplay('', 'kg'), 0);
  // ida y vuelta: kg -> lb (0.5) -> kg se queda a menos de 0.25 lb
  for (const kg of [20, 42.5, 60, 87.5, 100, 142.5]) {
    const back = un.fromDisplay(un.toDisplay(kg, 'lb'), 'lb');
    assert.ok(Math.abs(back - kg) <= 0.25 * un.KG_PER_LB + 0.01, `${kg} -> ${back}`);
  }
  assert.equal(un.convertTyped('135', 'lb', 'kg'), '61');
  assert.equal(un.convertTyped('60', 'kg', 'lb'), '132.5');
  assert.equal(un.convertTyped('', 'kg', 'lb'), '');
  assert.equal(un.convertTyped('abc', 'kg', 'lb'), '');
  assert.equal(un.convertTyped('60', 'kg', 'kg'), '60');
  assert.equal(un.overloadStep('kg'), 2.5); assert.equal(un.overloadStep('lb'), 5);
  assert.equal(un.fmtWeight(60, 'lb'), '132.5 lb');
  assert.equal(un.normUnit('xx'), 'kg');
  assert.match(ov.overloadSuggestion([S(60, 10), S(60, 10)], '6–10', 'lb'), /Sube 5 lb/);
  assert.match(ov.overloadSuggestion([S(60, 10), S(60, 10)], '6–10', 'kg'), /Sube 2\.5 kg/);
});

// ---------- Enlaces de correo (confirmación / recuperación) ----------
import * as al from '../js/authlink.js';
test('parseAuthUrl: query, hash y errores', () => {
  const a = al.parseAuthUrl('?error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired', '');
  assert.equal(a.error.code, 'otp_expired'); assert.equal(a.error.description, 'Email link is invalid or has expired'); assert.ok(a.touched);
  assert.equal(al.parseAuthUrl('?code=abc', '').code, 'abc');
  const h = al.parseAuthUrl('', '#access_token=a&refresh_token=b&type=recovery');
  assert.deepEqual(h.tokens, { access_token: 'a', refresh_token: 'b' }); assert.equal(h.type, 'recovery'); assert.ok(h.authHash);
  const he = al.parseAuthUrl('', '#error=access_denied&error_code=otp_expired&error_description=expired');
  assert.equal(he.error.code, 'otp_expired');
  const none = al.parseAuthUrl('', '#/track');
  assert.ok(!none.touched && !none.error && !none.code);
});
test('classifyAuthError', () => {
  assert.equal(al.classifyAuthError({ code: 'otp_expired' }), 'expired');
  assert.equal(al.classifyAuthError({ message: 'Email link is invalid or has expired' }), 'expired');
  assert.equal(al.classifyAuthError({ message: 'PKCE code verifier not found in storage' }), 'verifier');
  assert.equal(al.classifyAuthError({ message: 'invalid flow state, no valid flow state found' }), 'verifier');
  assert.equal(al.classifyAuthError({ message: 'Failed to fetch' }), 'generic');
  assert.match(al.linkNotice({ message: 'code verifier' }).text, /quedó confirmado/);
});

// ---------- Proteína en polvo ----------
const POWDER = { id: 'on_gold_std_choc', brand: 'Optimum Nutrition', product: 'Gold Standard 100% Whey', serving_g: 30.4, kcal: 120, p: 24, c: 3, f: 1, fiber: 1 };
test('scoops -> macros de proteína en polvo', () => {
  assert.deepEqual(nut.macrosForPowder(POWDER, 1), { kcal: 120, p: 24, c: 3, f: 1, fiber: 1 });
  assert.deepEqual(nut.macrosForPowder(POWDER, 1.5), { kcal: 180, p: 36, c: 4.5, f: 1.5, fiber: 1.5 });
  assert.equal(nut.macrosForPowder(POWDER, 0.5).p, 12);
  assert.equal(nut.macrosForPowder({ ...POWDER, fiber: undefined }, 2).fiber, 0);
  assert.equal(nut.gramsFromScoops(POWDER, 2), 60.8);
  assert.equal(nut.scoopsFromGrams(POWDER, 60.8), 2);
  assert.equal(nut.powderProteinPct(POWDER), 79);
  const e = nut.entryFromPowder(POWDER, 1.5, { id: 'x', logged_on: '2026-11-27', meal_slot: 2 });
  assert.equal(e.source, 'powder'); assert.equal(e.servings, 1.5); assert.equal(e.grams, 45.6); assert.equal(e.p, 36);
  assert.equal(e.label, 'Optimum Nutrition Gold Standard 100% Whey');
  assert.equal(nut.sumEntries([e, e]).p, 72);
  assert.equal(nut.rescaleEntry(e, 2 / 1.5).servings, 2);
});

// ---------- Unidad por ejercicio ----------
test('unidad por defecto de un ejercicio: la última usada, si no la del perfil', () => {
  const w = (id, d, ex, unit) => ({ id, performed_on: d, created_at: d + 'T10:00', exercises: [{ exercise_id: ex, sets: [{ weight_kg: 60, reps: 8, unit }] }] });
  const ws = [w('1', '2026-11-10', 'banca', 'kg'), w('2', '2026-11-17', 'banca', 'lb'), w('3', '2026-11-18', 'curl', 'kg')];
  assert.equal(un.resolveExerciseUnit(ws, 'banca', 'kg'), 'lb');   // la más reciente de banca
  assert.equal(un.resolveExerciseUnit(ws, 'curl', 'lb'), 'kg');
  assert.equal(un.resolveExerciseUnit(ws, 'sentadilla', 'lb'), 'lb'); // sin historial -> perfil
  assert.equal(un.resolveExerciseUnit([], 'x', 'kg'), 'kg');
  assert.equal(un.resolveExerciseUnit([{ id: 'o', performed_on: '2026-01-01', exercises: [{ exercise_id: 'x', sets: [{ weight_kg: 10, reps: 5 }] }] }], 'x', 'lb'), 'lb'); // datos viejos sin unidad
});
test('sin deriva: lb -> kg (2 decimales) -> lb muestra lo tecleado', () => {
  for (let lb = 5; lb <= 1000; lb += 0.5) assert.equal(un.toDisplay(un.fromDisplay(lb, 'lb'), 'lb'), lb, `${lb} lb`);
  assert.equal(un.toDisplay(un.fromDisplay(135, 'lb'), 'lb'), 135);
  assert.equal(un.fromDisplay(135, 'lb'), 61.23);
  for (let kg = 2.5; kg <= 400; kg += 2.5) assert.equal(un.toDisplay(un.fromDisplay(kg, 'kg'), 'kg'), kg);
});

test('validación de proteína personalizada', () => {
  const ok = { brand: 'Birdman', product: 'Falcon', serving_g: '33', kcal: '120', p: '24', c: '3', f: '1.5' };
  const r = nut.validateCustomPowder(ok);
  assert.ok(r.ok); assert.deepEqual(r.value, { brand: 'Birdman', product: 'Falcon', serving_g: 33, kcal: 120, p: 24, c: 3, f: 1.5 });
  for (const [k, v] of [['brand', ''], ['product', 'x'.repeat(61)], ['serving_g', '4'], ['serving_g', '101'], ['kcal', '1001'], ['p', '-1'], ['c', 'abc']]) assert.ok(!nut.validateCustomPowder({ ...ok, [k]: v }).ok, `${k}=${v}`);
  assert.ok(!nut.validateCustomPowder({ ...ok, serving_g: '30', p: '30', c: '10', f: '5' }).ok); // macros > scoop
  assert.equal(nut.MAX_CUSTOM_POWDERS, 10);
});

test('isSchemaError reconoce columnas/tablas ausentes de PostgREST', async () => {
  const { isSchemaError } = await import('../js/api.js').catch(() => ({}));
  if (!isSchemaError) return; // api.js depende del navegador en algunos entornos
  assert.ok(isSchemaError({ code: '42703', message: 'column profiles.custom_powders does not exist' }));
  assert.ok(isSchemaError({ code: 'PGRST205', message: "Could not find the table 'public.food_logs' in the schema cache" }));
  assert.ok(isSchemaError({ code: 'PGRST204', message: "Could not find the 'meal_plan' column of 'profiles' in the schema cache" }));
  assert.ok(!isSchemaError({ message: 'Failed to fetch' }));
});

test('drop sets: volumen, series efectivas, validación y texto', async () => {
  const c = await import('../js/calc.js');
  const s = { weight_kg: 60, reps: 8, drops: [{ weight_kg: 45, reps: 8, unit: 'kg' }, { weight_kg: 35, reps: 6, unit: 'kg' }] };
  assert.equal(c.setVolume(s), 60 * 8 + 45 * 8 + 35 * 6);
  assert.equal(c.setVolume({ weight_kg: 60, reps: 8 }), 480); // sin drops, igual que antes
  assert.equal(c.bestE1RM([s]), c.epley(60, 8)); // e1RM solo con la serie principal
  assert.equal(c.effectiveSetCount({ reps: 8 }), 1);
  assert.equal(c.effectiveSetCount({ reps: 8, drops: [{ reps: 5, weight_kg: 1 }] }), 1.5);
  assert.equal(c.effectiveSetCount(s), 2);
  assert.equal(c.effectiveSetCount({ reps: 8, drops: [1, 2, 3, 4].map(() => ({ reps: 5, weight_kg: 1 })) }), 2); // tope +1
  const exById = { x: { id: 'x', primary: ['m1'], secondary: ['m2'] } };
  const ms = c.muscleSeries([{ performed_on: '2026-01-05', exercises: [{ exercise_id: 'x', sets: [s, { weight_kg: 50, reps: 10 }] }] }], exById);
  assert.equal(ms.m1.sets, 3); assert.equal(ms.m2.sets, 1.5);
  assert.equal(c.validateDrops([]), null);
  assert.ok(c.validateDrops(Array.from({ length: 7 }, () => ({ weight_kg: 1, reps: 1 }))));
  assert.ok(c.validateDrops([{ weight_kg: -1, reps: 5 }]));
  assert.ok(c.validateDrops([{ weight_kg: 10, reps: 2.5 }]));
  assert.equal(c.describeSet(s, 'kg', (kg) => kg), '60 kg × 8 → drop 45 kg × 8 → 35 kg × 6');
  assert.equal(c.suggestDrop(60, 'kg'), 47.5); assert.equal(c.suggestDrop(135, 'lb'), 105); assert.equal(c.suggestDrop('', 'kg'), 0);
});

test('sesión: pasos +/- , descanso y progreso', async () => {
  const s = await import('../js/session.js');
  assert.equal(s.stepValue('60', 1, 2.5), '62.5'); assert.equal(s.stepValue('', 1, 2.5, { base: 57.5 }), '60');
  assert.equal(s.stepValue('0.1', 1, 0.2), '0.3'); assert.equal(s.stepValue('1', -1, 2.5), '0'); assert.equal(s.stepValue('abc', 1, 1), '1');
  assert.equal(s.stepValue('135', 1, s.weightStep('lb')), '140'); assert.equal(s.stepValue('999', 1, 5), '1000'); assert.equal(s.stepValue('1000', 1, 5), '1000');
  assert.equal(s.parseRest('2–3 min'), 150); assert.equal(s.parseRest('90 s'), 90); assert.equal(s.parseRest('2 min'), 120); assert.equal(s.parseRest(null), 90); assert.equal(s.parseRest(75), 75);
  let r = s.startRest(90, 1000);
  assert.equal(s.restLeft(r, 1000), 90); assert.equal(s.restLeft(r, 31000), 60); assert.ok(!s.restDone(r, 50000)); assert.ok(s.restDone(r, 91000));
  r = s.restAdd(r, 15, 31000); assert.equal(s.restLeft(r, 31000), 75); assert.equal(s.restLeft(r, 999999), 0);
  assert.equal(s.clock(75), '1:15'); assert.equal(s.clock(-3), '0:00');
  const ex = [{ sets: [{ done: true }, { done: true }] }, { sets: [{ done: true }, { done: false }] }, { sets: [{}] }];
  assert.deepEqual(s.setProgress(ex), { done: 3, total: 5 }); assert.equal(s.currentExercise(ex), 1);
  assert.equal(s.currentExercise([{ sets: [{ done: true }] }]), 0); assert.equal(s.currentExercise([]), -1);
});

test('buscador: sin espacios encuentra nombres con espacio (facepull)', async () => {
  const { searchExercises } = await import('../js/search.js');
  const list = [{ id: 'facepull', name: 'Face pull con cuerda', group: 'Hombro', equipment: 'Polea', keywords: [] }, { id: 'x', name: 'Press de banca', group: 'Pecho', equipment: 'Barra', keywords: [] }];
  assert.equal(searchExercises(list, { query: 'facepull' })[0]?.id, 'facepull');
  assert.equal(searchExercises(list, { query: 'face pull' })[0]?.id, 'facepull');
  assert.equal(searchExercises(list, { query: 'facepull' }).length, 1);
});

test('fotos de recetas: licencias y elección del resultado', async () => {
  const rp = await import('../js/recipe-photos.js');
  for (const ok of ['CC0', 'Public domain', 'CC BY 4.0', 'CC BY-SA 3.0', 'CC BY-SA 2.0 DE', 'CC-BY-SA-4.0', 'PD']) assert.ok(rp.licenseOk(ok), ok);
  for (const bad of ['CC BY-NC 4.0', 'CC BY-ND 2.0', 'CC BY-NC-SA 3.0', 'Copyrighted free use', 'All rights reserved', '', undefined]) assert.ok(!rp.licenseOk(bad), String(bad));
  const page = (index, mime, lic, extra = {}) => ({ index, imageinfo: [{ mime, thumburl: `https://upload.wikimedia.org/x${index}.jpg`, descriptionshorturl: `https://commons.wikimedia.org/w/index.php?curid=${index}`, extmetadata: { LicenseShortName: { value: lic }, Artist: { value: '<a href="//x">Ana <b>Pérez</b></a>' } }, ...extra }] });
  const json = { query: { pages: { 11: page(3, 'image/jpeg', 'CC BY 4.0'), 12: page(1, 'image/svg+xml', 'CC0'), 13: page(2, 'image/png', 'CC BY-NC 2.0'), 14: page(4, 'image/webp', 'CC0') } } };
  const r = rp.pickPhoto(json); // índice 1 es svg, 2 es NC: gana el 3
  assert.equal(r.thumb, 'https://upload.wikimedia.org/x3.jpg'); assert.equal(r.author, 'Ana Pérez'); assert.equal(r.license, 'CC BY 4.0'); assert.match(r.page, /commons\.wikimedia\.org/);
  assert.equal(rp.pickPhoto({ query: { pages: { 1: page(1, 'image/jpeg', 'CC BY-NC 4.0') } } }), null);
  assert.equal(rp.pickPhoto({}), null);
  assert.equal(rp.pickPhoto({ query: { pages: { 1: { index: 1, imageinfo: [{ mime: 'image/jpeg', thumburl: 'https://evil.example/a.jpg', extmetadata: { LicenseShortName: { value: 'CC0' } } }] } } } }), null);
  assert.match(rp.searchUrl('pozole rojo'), /origin=%2A|origin=\*/); assert.match(rp.searchUrl('pozole rojo'), /gsrsearch=pozole\+rojo\+filetype%3Abitmap/);
});

test('complementos: grupos, orden y chips rápidos', () => {
  const mk = (id, order, extra = {}) => ({ id, name: id, kcal: 100, p: 3, c: 20, f: 1, fiber: 1, unit: { name: 'pieza', g: 30 }, complement: true, complement_order: order, ...extra });
  const foods = [mk('arroz_blanco_cocido', 25), mk('bolillo', 9), mk('tortilla_maiz', 0), mk('galletas_saladas', 20), mk('tamal_masa', 24), mk('tortilla_harina', 3), mk('telera', 12), { id: 'pollo', name: 'Pollo', kcal: 1, p: 1, c: 0, f: 0 }];
  const g = nut.groupComplements(foods);
  assert.deepEqual(g.map((x) => x.group), ['Tortillas', 'Panes', 'Galletas y tostadas', 'Masa', 'Arroz, frijoles y más']);
  assert.deepEqual(g[0].items.map((f) => f.id), ['tortilla_maiz', 'tortilla_harina']); assert.deepEqual(g[1].items.map((f) => f.id), ['bolillo', 'telera']);
  assert.ok(!g.flatMap((x) => x.items).some((f) => f.id === 'pollo'));
  const log = (id, n = 1) => Array.from({ length: n }, () => ({ source: 'food', ref_id: id }));
  assert.deepEqual(nut.topComplements([], foods).map((f) => f.id), ['tortilla_maiz', 'tortilla_harina', 'bolillo']); // predeterminados
  assert.deepEqual(nut.topComplements([...log('telera', 5), ...log('bolillo', 2), ...log('pollo', 9), { source: 'recipe', ref_id: 'telera' }], foods).map((f) => f.id), ['telera', 'bolillo', 'tortilla_maiz']);
  assert.deepEqual(nut.topComplements([...log('telera', 1), ...log('bolillo', 1)], foods, 2).map((f) => f.id), ['bolillo', 'telera']); // empate: por complement_order
  const e = nut.complementEntry(foods[2], 2.5, { id: 'x', logged_on: '2026-01-01', meal_slot: 1 });
  assert.equal(e.grams, 75); assert.equal(e.kcal, 75); assert.equal(e.source, 'food');
  assert.equal(nut.chipLabel({ name: 'Bolillo (pan blanco)' }), '+1 bolillo');
});

test('cantidades en piezas: texto y plurales', () => {
  const tort = { name: 'Tortilla de maíz', unit: { name: 'tortilla', g: 30 } };
  const d = (g, f = tort) => nut.describeFoodAmount({ grams: g }, f);
  assert.equal(d(60), '2 tortillas · 60 g'); assert.equal(d(30), '1 tortilla · 30 g'); assert.equal(d(15), '½ tortilla · 15 g'); assert.equal(d(45), '1½ tortillas · 45 g');
  assert.equal(d(61), '2 tortillas · 61 g'); // dentro de ±3 %
  assert.equal(d(50), '50 g'); assert.equal(d(7), '7 g'); // fuera de múltiplo de 0.5
  assert.equal(d(90, { unit: { name: 'rebanada', g: 30 } }), '3 rebanadas · 90 g');
  assert.equal(d(90, { unit: { name: 'bolillo', g: 60 } }), '1½ bolillos · 90 g');
  assert.equal(d(320, { unit: { name: 'taza', g: 160 } }), '2 tazas · 320 g');
  assert.equal(nut.pluralUnit('tortilla mediana', 2), 'tortillas medianas'); assert.equal(nut.pluralUnit('pieza', 3), 'piezas'); assert.equal(nut.pluralUnit('cucharada', 1), 'cucharada'); assert.equal(nut.pluralUnit('pan', 2), 'panes');
  assert.equal(nut.describeFoodAmount({ grams: 100 }, { name: 'x' }), '100 g');
});

test('sync: fusión LWW, lápidas, idempotencia y bandeja de salida', async () => {
  const m = await import('../js/syncmerge.js');
  const local = [{ id: 'a', v: 1, updated_at: '2026-01-02T00:00:00Z' }, { id: 'b', v: 1, updated_at: '2026-01-02T00:00:00Z' }, { id: 'c', v: 1 }];
  const remote = [{ id: 'a', v: 2, updated_at: '2026-01-01T00:00:00Z' }, { id: 'b', v: 3, updated_at: '2026-01-03T00:00:00Z' }, { id: 'c', v: 9, updated_at: '2026-01-01T00:00:00Z' }, { id: 'd', v: 4, updated_at: '2026-01-01T00:00:00Z' }, { id: 'e', deleted_at: '2026-01-05T00:00:00Z' }];
  let r = m.mergeRows(local, remote);
  assert.deepEqual(r.upsert.map((x) => x.id), ['b', 'c', 'd']); // a: la local es más nueva
  assert.deepEqual(r.remove, []); // e no existe localmente
  r = m.mergeRows([...local, { id: 'e', v: 1 }], remote); assert.deepEqual(r.remove, ['e']); // lápida
  r = m.mergeRows(local, remote, { pending: new Set(['b']) }); assert.ok(!r.upsert.some((x) => x.id === 'b')); // cambio local pendiente gana
  const again = m.mergeRows(local.map((x) => remote.find((y) => y.id === x.id && !y.deleted_at) || x), remote); // aplicar dos veces: sin cambios nuevos de valor
  assert.ok(again.upsert.every((x) => remote.some((y) => y.id === x.id && y.v === x.v)));
  assert.equal(m.maxTs(remote), '2026-01-03T00:00:00Z');
  const ops = [{ seq: 1, table: 't', id: 'x', op: 'upsert', n: 1 }, { seq: 2, table: 't', id: 'y', op: 'upsert' }, { seq: 3, table: 't', id: 'x', op: 'upsert', n: 2 }, { seq: 4, table: 't', id: 'y', op: 'delete' }];
  assert.deepEqual(m.compactOutbox(ops).map((o) => `${o.id}${o.op}${o.n || ''}`), ['xupsert2', 'ydelete']);
  assert.equal(m.backoffMs(1), 2000); assert.equal(m.backoffMs(4), 16000); assert.equal(m.backoffMs(30), 300000);
  // reintentos: error de red detiene y conserva; otros errores cuentan intentos; reintento idempotente (mismo id dos veces = una fila)
  const remoteDb = new Map(); let calls = 0, online = false;
  const handler = async (o) => { calls++; if (!online) throw new TypeError('Failed to fetch'); if (o.id === 'bad') throw new Error('check violation'); remoteDb.set(o.id, o.data); };
  const q = [{ seq: 1, id: 'a', data: 1 }, { seq: 2, id: 'bad', data: 2 }, { seq: 3, id: 'c', data: 3 }];
  let res = await m.runOutbox(q, handler, { isNetwork: (e) => e instanceof TypeError });
  assert.equal(calls, 1); assert.ok(res.stopped); assert.equal(res.keep.length, 3); assert.equal(remoteDb.size, 0);
  online = true; res = await m.runOutbox(res.keep, handler, { isNetwork: (e) => e instanceof TypeError });
  assert.deepEqual(res.done.map((o) => o.id), ['a', 'c']); assert.equal(res.keep.length, 1); assert.equal(res.keep[0].tries, 1);
  let rest = res.keep; for (let i = 0; i < 10; i++) rest = (await m.runOutbox(rest, handler)).keep;
  assert.equal(rest.length, 0); // tras MAX_TRIES se descarta
  await m.runOutbox(q.filter((o) => o.id !== 'bad'), handler); assert.equal(remoteDb.size, 2); // reenviar no duplica
});

test('sw.js: la lista de precaché incluye todos los archivos de la app', async () => {
  const { readFileSync, readdirSync, statSync } = await import('node:fs');
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  const root = new URL('../', import.meta.url).pathname;
  const walk = (d) => readdirSync(root + d).flatMap((f) => (statSync(`${root}${d}/${f}`).isDirectory() ? walk(`${d}/${f}`) : [`${d}/${f}`]));
  const need = ['index.html', 'manifest.webmanifest', ...walk('js').filter((f) => f.endsWith('.js')), ...walk('css'), ...walk('icons'), ...readdirSync(root + 'data').filter((f) => f.endsWith('.json')).map((f) => `data/${f}`)];
  const missing = need.filter((f) => !sw.includes(`'${f}'`));
  assert.deepEqual(missing, [], `Faltan en sw.js (ejecuta: python3 tools/build_sw_manifest.py): ${missing.join(', ')}`);
  assert.match(sw, /const VERSION = 'gt-[0-9a-f]{10}'/);
});

// ---- Rutina basada en la semana pasada ----
const HEX = [...EX,
  { id: 'pressmanc', name: 'Press con mancuernas', group: 'Pecho', primary: ['pecho'], secondary: ['triceps'], equipment: 'Mancuernas', where: ['gym'], keywords: [] },
  { id: 'lateral', name: 'Elevación lateral', group: 'Hombro', primary: ['hombro_lateral'], secondary: [], equipment: 'Mancuernas', where: ['gym'], keywords: [] },
  { id: 'remo', name: 'Remo', group: 'Espalda', primary: ['dorsales'], secondary: [], equipment: 'Barra', where: ['gym'], keywords: [] }];
HEX[0] = { ...HEX[0], alt: 'Press con mancuernas' };
const HM = [...MUSCLES, { id: 'hombro_lateral', name: 'Hombro lateral', view: 'front', target_sets: 4 }, { id: 'dorsales', name: 'Dorsales', view: 'back', target_sets: 8 }];
const WK = (date, ex) => ({ id: 'w' + date, performed_on: date, exercises: ex.map(([id, sets]) => ({ exercise_id: id, sets: sets.map(([w, r]) => S(w, r)) })) });
const flat = [[60, 8], [60, 8], [60, 8]];
const HIST = [
  WK('2026-11-02', [['banca', flat], ['curl', [[10, 10], [10, 10]]]]), WK('2026-11-09', [['banca', flat], ['curl', [[10, 11], [10, 11]]]]),
  WK('2026-11-16', [['banca', flat], ['curl', [[12, 10], [12, 10]]]]), WK('2026-11-23', [['banca', flat], ['curl', [[14, 10], [14, 10]]]]),
  WK('2026-11-25', [['sentadilla', [[80, 8], [80, 8], [80, 8], [80, 8]]]]),
];
const HSTATUS = (over = {}) => rec.muscleStatus(HM, { pecho: { sets: 3, exercises: {} }, hombro_lateral: { sets: 1, exercises: {} }, ...over }, true);
const callH = (o = {}) => rec.recommend({ plan: PLAN, exercises: HEX, status: HSTATUS(), today: '2026-11-30', workouts: HIST, ...o });

test('rutina: usa la sesión del mismo día de la semana pasada, en orden', () => {
  const r = callH();
  assert.equal(r.basis.date, '2026-11-23');
  assert.match(r.basis.label, /lunes 23 nov/);
  assert.deepEqual(r.items.filter((i) => i.source !== 'deficit').map((i) => i.source === 'swap' ? i.swapFor.id : i.exercise.id), ['banca', 'curl']);
});
test('rutina: conserva lo que progresó y cambia lo estancado', () => {
  const r = callH();
  const curl = r.items.find((i) => i.exercise.id === 'curl');
  assert.equal(curl.source, 'last'); assert.equal(curl.sets, 2); assert.ok(curl.last);
  const sw = r.items[0];
  assert.equal(sw.source, 'swap'); assert.equal(sw.exercise.id, 'pressmanc');
  assert.match(sw.reason, /estancado 3 sesiones/);
});
test('rutina: agrega huecos del semáforo sin pasar el máximo', () => {
  const r = callH({ status: HSTATUS({ dorsales: { sets: 8, exercises: {} }, cuadriceps: { sets: 10, exercises: {} }, biceps: { sets: 6, exercises: {} }, abdomen: { sets: 6, exercises: {} }, gluteo: { sets: 6, exercises: {} } }) });
  const ex = r.items.filter((i) => i.source === 'deficit');
  assert.deepEqual(ex.map((i) => i.exercise.id), ['lateral']);
  assert.ok(callH().items.filter((i) => i.source === 'deficit').length <= 2);
  assert.match(ex[0].reason, /Falta: hombro lateral 1\/4 series/);
  const capped = callH({ maxTotal: 2 });
  assert.equal(capped.items.length, 2);
  assert.ok(callH({ maxExtras: 0 }).items.every((i) => i.source !== 'deficit'));
});
test('rutina: no agrega músculos que otra sesión del plan cubrirá esta semana', () => {
  const r = callH({ today: '2026-11-23', workouts: HIST.filter((w) => w.performed_on < '2026-11-16'), plan: { ...PLAN, phases: [{ ...PLAN.phases[0], sessions: { ...PLAN.phases[0].sessions, 3: { name: 'X', exercises: [{ id: 'lateral', sets: [3] }] } } }] } });
  assert.ok(!r.items.some((i) => i.exercise.id === 'lateral' && i.source === 'deficit'));
});
test('rutina: nunca toma ejercicios de otro grupo como base (espalda el día de pecho)', () => {
  // Solo hay una sesión de espalda el viernes; el lunes toca pecho y bíceps.
  const plan = { ...PLAN, phases: [{ ...PLAN.phases[0], sessions: { ...PLAN.phases[0].sessions, 5: { name: 'Espalda', exercises: [{ id: 'remo', sets: [3, 3] }] } } }] };
  const r = callH({ plan, workouts: [WK('2026-11-27', [['remo', [[45, 12], [45, 12], [45, 12]]]])] });
  assert.ok(!r.items.some((i) => i.exercise.group === 'Espalda'), JSON.stringify(r.items.map((i) => i.exercise.id)));
  assert.equal(r.items[0].exercise.id, 'banca');
  // Con historial mixto: conserva lo de pecho/bíceps, descarta la espalda y completa con el plan.
  const r2 = callH({ plan, workouts: [WK('2026-11-23', [['banca', [[60, 8], [60, 8], [60, 8]]], ['remo', [[45, 12], [45, 12]]]])] });
  const ids = r2.items.map((i) => i.exercise.id);
  assert.ok(ids.includes('banca') && ids.includes('curl') && !ids.includes('remo'), ids.join());
  assert.equal(r2.items.find((i) => i.exercise.id === 'curl').source, 'plan');
});
test('rutina: sin historial vuelve al plan', () => {
  const r = callH({ workouts: [] });
  assert.ok(!r.basis); assert.equal(r.items[0].source, 'plan'); assert.equal(r.items[0].exercise.id, 'banca');
});

test('rutina: ejercicios quitados 2+ veces en 4 semanas no se vuelven a sugerir', () => {
  let fb = rec.recordRemoval({}, 'curl', '2026-11-10');
  assert.deepEqual(rec.removedIds(fb, '2026-11-30'), []);           // 1 vez: aún se sugiere
  fb = rec.recordRemoval(fb, 'curl', '2026-11-20');
  assert.equal(fb.curl.removed_count, 2);
  assert.deepEqual(rec.removedIds(fb, '2026-11-30'), ['curl']);
  assert.deepEqual(rec.removedIds(fb, '2027-01-30'), []);           // pasaron más de 4 semanas
  assert.equal(rec.recordRemoval(fb, 'curl', '2027-02-01').curl.removed_count, 1); // el conteo caduca
  const r = callH({ removed: rec.removedIds(fb, '2026-11-30') });
  assert.ok(!r.items.some((i) => i.exercise.id === 'curl'));
});

// ---- Notificaciones (campanita) ----
import * as nt from '../js/notify.js';
{
  const prof = { meals_per_day: 4 }; // Desayuno 08:00, Colación 11:30, Comida 14:30, Cena 20:00
  const T = { kcal: 2600, p: 150, c: 300, f: 75 };
  const at = (h, m = 0) => ({ date: '2026-11-30', minutes: h * 60 + m }); // lunes: toca Pecho y bíceps en PLAN
  const ids = (xs) => xs.map((x) => x.id.split(':')[0]);
  test('notificaciones: día de entrenamiento y comidas 30 min después de su hora', () => {
    const r = nt.buildNotifications({ now: at(8, 29), plan: PLAN, profile: prof, weights: [{ measured_on: '2026-11-29', weight_kg: 74 }], targets: T });
    assert.deepEqual(ids(r), ['mealtime', 'train']); assert.match(r[1].title, /pecho y bíceps/);
    const r2 = nt.buildNotifications({ now: at(8, 30), plan: PLAN, profile: prof, weights: [{ measured_on: '2026-11-29', weight_kg: 74 }], targets: T });
    assert.ok(r2.some((x) => x.id === 'meal:2026-11-30:1' && /desayuno/.test(x.title)));
    const logged = [{ logged_on: '2026-11-30', meal_slot: 1, kcal: 500, p: 30 }];
    const r3 = nt.buildNotifications({ now: at(9), plan: PLAN, profile: prof, foodLogs: logged, weights: [{ measured_on: '2026-11-29', weight_kg: 74 }], targets: T });
    assert.ok(!r3.some((x) => x.kind === 'meal'));
  });
  test('notificaciones: ya entrenó, pesarse cada semana, macros y mañana', () => {
    const w = [{ performed_on: '2026-11-30', exercises: [{ exercise_id: 'banca', sets: [{ reps: 8, weight_kg: 60 }] }] }];
    const r = nt.buildNotifications({ now: at(20, 40), plan: PLAN, profile: prof, workouts: w, weights: [{ measured_on: '2026-11-20', weight_kg: 74 }], targets: T,
      foodLogs: [1, 2, 3].map((s) => ({ logged_on: '2026-11-30', meal_slot: s, kcal: 600, p: 35 })) });
    assert.ok(!r.some((x) => x.kind === 'train'));
    assert.ok(r.some((x) => x.kind === 'weigh'));
    const mac = r.find((x) => x.kind === 'macros'); assert.match(mac.title, /Te faltan 800 kcal y 45 g de proteína/);
    assert.ok(r.some((x) => x.kind === 'meal' && /cena/.test(x.title)));
    assert.ok(!r.some((x) => x.kind === 'plan')); // martes no hay sesión en PLAN
    const r2 = nt.buildNotifications({ now: { date: '2026-11-24', minutes: 19 * 60 + 5 }, plan: PLAN, profile: prof, weights: [{ measured_on: '2026-11-24', weight_kg: 74 }] });
    assert.ok(r2.some((x) => x.kind === 'plan' && /pierna/.test(x.title)));
  });
  test('notificaciones: meta de proteína cumplida y sin datos no truena', () => {
    const r = nt.buildNotifications({ now: at(21), plan: PLAN, profile: prof, weights: [{ measured_on: '2026-11-30', weight_kg: 74 }], targets: T,
      foodLogs: [{ logged_on: '2026-11-30', meal_slot: 1, kcal: 2550, p: 160 }] });
    assert.ok(r.some((x) => x.kind === 'ok'));
    assert.ok(Array.isArray(nt.buildNotifications({ now: at(12), plan: null, profile: {} })));
  });
}
test('notificaciones: hora de ir al gym solo en día de entreno y sin haber entrenado', () => {
  const base = { plan: PLAN, profile: { meals_per_day: 4, train_time: '18:00' }, weights: [{ measured_on: '2026-11-30', weight_kg: 74 }] };
  assert.ok(!nt.buildNotifications({ ...base, now: { date: '2026-11-30', minutes: 17 * 60 + 59 } }).some((x) => x.kind === 'gym'));
  const g = nt.buildNotifications({ ...base, now: { date: '2026-11-30', minutes: 18 * 60 } }).find((x) => x.kind === 'gym');
  assert.equal(g.id, 'gym:2026-11-30'); assert.match(g.text, /pecho y bíceps/);
  assert.ok(!nt.buildNotifications({ ...base, now: { date: '2026-12-01', minutes: 18 * 60 } }).some((x) => x.kind === 'gym')); // martes sin sesión
});
test('notificaciones: "Hora del desayuno" a su hora y luego el recordatorio a los 30 min', () => {
  const base = { plan: PLAN, profile: { meals_per_day: 4 }, weights: [{ measured_on: '2026-11-30', weight_kg: 74 }], targets: { kcal: 2600, p: 150, c: 300, f: 75 } };
  const r = nt.buildNotifications({ ...base, now: { date: '2026-11-30', minutes: 8 * 60 + 5 } });
  const t = r.find((x) => x.id === 'mealtime:2026-11-30:1');
  assert.equal(t.title, 'Hora del desayuno'); assert.equal(t.at, '08:00'); assert.match(t.text, /650 kcal y 38 g de proteína/);
  const r2 = nt.buildNotifications({ ...base, now: { date: '2026-11-30', minutes: 14 * 60 + 40 } });
  assert.ok(r2.some((x) => x.id === 'mealtime:2026-11-30:3' && x.title === 'Hora de la comida'));
  assert.ok(r2.some((x) => x.id === 'meal:2026-11-30:1') && !r2.some((x) => x.id === 'mealtime:2026-11-30:1')); // ya pasó: queda solo el recordatorio
  const done = nt.buildNotifications({ ...base, now: { date: '2026-11-30', minutes: 8 * 60 + 5 }, foodLogs: [{ logged_on: '2026-11-30', meal_slot: 1, kcal: 500, p: 30 }] });
  assert.ok(!done.some((x) => x.id.endsWith(':1') && x.kind.startsWith('meal')));
});
test('platillos: cantidad en su propia porción ("3 tacos", "1 orden de 3 tacos dorados")', async () => {
  const n = await import('../js/nutrition.js');
  assert.equal(n.describeDishAmount(3, { name: 'taco', count: 1 }), '3 tacos');
  assert.equal(n.describeDishAmount(1, { name: 'orden de 3 tacos dorados', count: 1 }), '1 orden de 3 tacos dorados');
  assert.equal(n.describeDishAmount(2, { name: 'bolsa de 45 g', count: 1 }), '2 bolsas de 45 g');
  assert.equal(n.describeDishAmount(2, { name: 'tazón', count: 1 }), '2 tazones');
  assert.equal(n.describeDishAmount(1.5, { name: 'plato', count: 1 }), '1½ platos');
  assert.equal(n.describeDishAmount(1, null), '1 porc.');
});

// ---- IA de entrenador: resumen de datos ----
import * as coach from '../js/coachdata.js';
test('coachdata: tendencias, privacidad y límite de tamaño', () => {
  const W = (d, w, r) => ({ performed_on: d, plan_day: 'Pecho', user_id: 'u-secreto', exercises: [{ exercise_id: 'banca', sets: [S(w, r), S(w, r)] }] });
  const ws = [W('2026-11-10', 60, 8), W('2026-11-17', 62.5, 8), W('2026-11-24', 65, 8)];
  const tr = coach.exerciseTrends(ws, BY, '2026-11-25');
  assert.equal(tr.length, 1); assert.equal(tr[0].tendencia, 'up'); assert.ok(tr[0].cambio_pct > 8);
  const prof = { sex: 'M', birth_year: 1996, height_cm: 175, goal_weight_kg: 80, days_per_week: 4, unit: 'lb', email: 'a@b.com', name: 'Luis' };
  const ctx = coach.routineContext({ profile: prof, weights: [{ measured_on: '2026-11-20', weight_kg: 85 }], workouts: ws, plan: null, byId: BY, rt: { items: [] }, status: [], goal: 'lose', today: '2026-11-25', note: 'x'.repeat(400) });
  const raw = JSON.stringify(ctx);
  assert.ok(!raw.includes('a@b.com') && !raw.includes('Luis') && !raw.includes('u-secreto'));
  assert.equal(ctx.perfil.unidad_preferida, 'lb'); assert.equal(ctx.indicaciones_del_usuario.length, 160); assert.equal(ctx.historial.length, 3);
  const big = { historial: Array.from({ length: 500 }, (_, i) => ({ i, t: 'x'.repeat(100) })) };
  coach.fit(big, ['historial'], 5000); assert.ok(JSON.stringify(big).length <= 5000);
  const rv = coach.reviewContext({ profile: prof, weights: [], workouts: ws, foodLogs: [{ logged_on: '2026-11-24', kcal: 2000, p: 150, c: 200, f: 60, fiber: 20, name: 'Comida secreta' }], byId: BY, status: [], targets: { kcal: 2000, p: 160, c: 200, f: 60 }, goal: 'lose', today: '2026-11-25' });
  assert.ok(!JSON.stringify(rv).includes('Comida secreta'));
  assert.equal(rv.alimentacion.por_semana.at(-1).dias_registrados, 1); assert.equal(rv.alimentacion.por_semana.at(-1).dias_en_meta, 1);
  assert.equal(rv.entrenamiento.por_semana.length, 8);
});

// ---- Semana real: cambiar un grupo de día ----
import { weekPlan, effectiveSession, nextSession, recommend as recommendW } from '../js/recommend.js';
import { buildNotifications as buildN } from '../js/notify.js';
{
  const EX = [
    { id: 'banca', group: 'Pecho', primary: ['pecho'], secondary: ['triceps'], equipment: 'Barra' },
    { id: 'sentadilla', group: 'Pierna', primary: ['cuadriceps', 'gluteo'], secondary: [], equipment: 'Barra' },
    { id: 'prensa', group: 'Pierna', primary: ['cuadriceps'], secondary: [], equipment: 'Máquina' },
    { id: 'remo', group: 'Espalda', primary: ['espalda'], secondary: ['biceps'], equipment: 'Barra' },
    { id: 'jalon', group: 'Espalda', primary: ['espalda'], secondary: ['biceps'], equipment: 'Polea' },
    { id: 'polea_tri', group: 'Brazo', primary: ['triceps'], secondary: [], equipment: 'Polea' },
  ];
  const byId = Object.fromEntries(EX.map((e) => [e.id, e]));
  const ses = (name, ids) => ({ name, exercises: ids.map((id) => ({ id, sets: 3, reps: '8-10' })) });
  // Lun pecho, Mié pierna, Vie espalda y tríceps. Semana del lunes 30 nov 2026.
  const PLAN = { days: { 1: 'Lunes', 3: 'Miércoles', 5: 'Viernes' }, phases: [{ name: 'Base', from: '2026-01-01', to: '2027-12-31',
    sessions: { 1: ses('Pecho', ['banca']), 3: ses('Pierna', ['sentadilla']), 5: ses('Espalda y tríceps', ['remo', 'polea_tri']) } }] };
  const W = (d, ids, plan_day = null) => ({ performed_on: d, plan_day, exercises: ids.map((id) => ({ exercise_id: id, sets: [{ reps: 10, weight_kg: 50 }, { reps: 10, weight_kg: 50 }] })) });
  const MON = '2026-11-30', WED = '2026-12-02', THU = '2026-12-03', FRI = '2026-12-04', NEXT_MON = '2026-12-07';

  test('semana: hiciste espalda el miércoles → el viernes toca pierna', () => {
    // Usó la rutina recomendada (plan_day "Pierna") pero hizo espalda con otros ejercicios del mismo músculo.
    const ws = [W(MON, ['banca'], 'Pecho'), W(WED, ['jalon', 'polea_tri'], 'Pierna')];
    const wp = weekPlan(PLAN, THU, ws, byId);
    assert.equal(effectiveSession(PLAN, FRI, wp).session.name, 'Pierna');
    assert.equal(effectiveSession(PLAN, FRI, wp).movedFrom, WED);
    assert.equal(effectiveSession(PLAN, FRI, wp).planned.name, 'Espalda y tríceps');
    assert.equal(nextSession(PLAN, THU, false, 60, wp).session.name, 'Pierna');
    // El mismo miércoles, ya entrenado: lo próximo es pierna el viernes.
    const wpW = weekPlan(PLAN, WED, ws, byId);
    assert.equal(nextSession(PLAN, WED, true, 60, wpW).session.name, 'Pierna');
    assert.equal(nextSession(PLAN, WED, true, 60, wpW).date, FRI);
  });
  test('semana: sin cambios sigue el plan; día saltado no se arrastra', () => {
    const wp0 = weekPlan(PLAN, WED, [W(MON, ['banca'])], byId);
    assert.equal(nextSession(PLAN, WED, false, 60, wp0).session.name, 'Pierna');
    assert.equal(effectiveSession(PLAN, FRI, wp0).session.name, 'Espalda y tríceps');
    assert.ok(!effectiveSession(PLAN, FRI, wp0).movedFrom);
    // No entrenó el miércoles: el viernes conserva su sesión.
    const wp1 = weekPlan(PLAN, THU, [W(MON, ['banca'])], byId);
    assert.equal(effectiveSession(PLAN, FRI, wp1).session.name, 'Espalda y tríceps');
  });
  test('semana: si ya solo faltaba pierna y la hiciste el jueves, el viernes queda libre', () => {
    const ws = [W(MON, ['banca']), W(WED, ['remo', 'polea_tri']), W(THU, ['sentadilla', 'prensa'])];
    const wp = weekPlan(PLAN, THU, ws, byId);
    assert.ok(wp.complete);
    assert.equal(effectiveSession(PLAN, FRI, wp), null);
    const n = nextSession(PLAN, THU, true, 60, wp);
    assert.equal(n.date, NEXT_MON); assert.equal(n.session.name, 'Pecho');
  });
  test('semana: sin catálogo (notificaciones del servidor) compara por ejercicio', () => {
    const wp = weekPlan(PLAN, THU, [W(MON, ['banca']), W(WED, ['remo', 'polea_tri'])], null);
    assert.equal(effectiveSession(PLAN, FRI, wp).session.name, 'Pierna');
  });
  test('recomendación y notificaciones usan la semana real', () => {
    const ws = [W(MON, ['banca'], 'Pecho'), W(WED, ['jalon', 'polea_tri'])];
    const status = [];
    const r = recommendW({ plan: PLAN, exercises: EX, status, today: THU, doneToday: false, workouts: ws });
    assert.equal(r.next.session.name, 'Pierna'); assert.equal(r.next.date, FRI);
    assert.ok(r.items.every((i) => i.exercise.group === 'Pierna'), r.items.map((i) => i.exercise.id).join());
    const n = buildN({ now: { date: THU, minutes: 20 * 60 }, plan: PLAN, profile: {}, workouts: ws, exercises: EX });
    assert.ok(n.some((x) => x.id === `tomorrow:${THU}` && /pierna/.test(x.title)), JSON.stringify(n.map((x) => x.title)));
    const nf = buildN({ now: { date: FRI, minutes: 10 * 60 }, plan: PLAN, profile: {}, workouts: ws, exercises: EX });
    assert.ok(nf.some((x) => x.id === `train:${FRI}` && /pierna/.test(x.title)));
  });
}

// ---- Receta con IA ----
import * as air from '../js/airecipe.js';
test('airecipe: ingredientes, contexto y macros calculados por la app', () => {
  assert.deepEqual(air.splitIngredients('pollo, arroz y brócoli; <b>queso</b>\nhuevo, pollo'), ['pollo', 'arroz', 'brócoli', 'b queso /b', 'huevo']);
  const c = air.recipeContext({ have: 'pollo, arroz', staples: ['Sal', 'Ajo', 'Caviar'], servings: 20, goal: 'raro', quick: true, perMeal: { kcal: 650.4, p: 45.6 } });
  assert.deepEqual(c.basicos_disponibles, ['Sal', 'Ajo']); assert.equal(c.porciones, 8); assert.equal(c.objetivo, 'balanceada');
  assert.deepEqual(c.metas_por_comida, { kcal: 650, proteina_g: 46 }); assert.equal(c.rapida_menos_de_30_min, true);
  const foodById = { pechuga_pollo: { id: 'pechuga_pollo', name: 'Pechuga de pollo', kcal: 113, p: 22.5, c: 0, f: 2.6, fiber: 0 }, arroz_crudo: { id: 'arroz_crudo', name: 'Arroz crudo', kcal: 360, p: 7, c: 79, f: 0.6, fiber: 1.3 } };
  const r = air.buildRecipe({ name: 'Arroz con pollo', servings: 2, time_min: 30, level: 'fácil', steps: ['a'], tags: [], tips: [], ingredients: [
    { food_id: 'pechuga_pollo', name: 'x', g: 400, note: '', source: 'tuyo', est: null }, { food_id: 'arroz_crudo', name: 'x', g: 150, source: 'tuyo' },
    { food_id: null, name: 'Brócoli', g: 200, source: 'tuyo', est: { kcal: 34, p: 2.8, c: 7, f: 0.4 } }, { food_id: null, name: 'Pimienta', g: 1, source: 'basico', est: null }] }, foodById, 'ai_test1');
  assert.equal(r.per_serving.kcal, Math.round((113 * 4 + 360 * 1.5 + 34 * 2) / 2));
  assert.equal(r.per_serving.p, 53.1); assert.equal(r.ingredients[0].name, 'Pechuga de pollo'); assert.ok(r.estimated); assert.deepEqual(r.unknown, ['Pimienta']);
});
test('airecipe: guardar, listar y borrar (por usuario, máx. 30)', () => {
  const mem = {}; globalThis.localStorage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
  const mk = (i) => ({ id: `ai_r${i}`, name: `R${i}`, per_serving: { kcal: 1, p: 1, c: 1, f: 1 } });
  for (let i = 0; i < 35; i++) air.saveRecipe('u1', mk(i));
  assert.equal(air.listSaved('u1').length, 30); assert.equal(air.listSaved('u1')[0].id, 'ai_r34'); assert.equal(air.listSaved('u2').length, 0);
  air.deleteSaved('u1', 'ai_r34'); assert.equal(air.listSaved('u1')[0].id, 'ai_r33');
  mem['gt-ai-recipes:u3'] = JSON.stringify([{ id: '../evil', per_serving: {} }, { id: 'ai_ok', per_serving: { kcal: 1 } }]); assert.deepEqual(air.listSaved('u3').map((r) => r.id), ['ai_ok']);
  air.rememberStaples('u1', ['Sal', 'Uranio']); assert.deepEqual(air.lastStaples('u1'), ['Sal']);
  delete globalThis.localStorage;
});

// ---- No está en mi gym ----
import { setUnavailable, unavailableIds, isUnavailable, recordRemoval as recRem, removedIds as remIds, recommendFromPlan as recPlan, recommendFromHistory as recHist } from '../js/recommend.js';
test('no está en mi gym: guardar, quitar y sobrevivir a recordRemoval', () => {
  let fb = setUnavailable(null, 'banca', true, '2026-12-03');
  assert.ok(isUnavailable(fb, 'banca')); assert.deepEqual(unavailableIds(fb), ['banca']);
  fb = recRem(fb, 'banca', '2026-12-04'); assert.ok(isUnavailable(fb, 'banca')); assert.equal(fb.banca.removed_count, 1);
  fb = setUnavailable(fb, 'banca', false, '2026-12-05'); assert.ok(!isUnavailable(fb, 'banca')); assert.equal(fb.banca.removed_count, 1);
  assert.deepEqual(setUnavailable(setUnavailable({}, 'x', true, 'd'), 'x', false, 'd'), {});
});
test('no está en mi gym: plan e historial lo sustituyen por otro del mismo músculo', () => {
  const EX = [
    { id: 'banca', name: 'Press banca', group: 'Pecho', primary: ['pecho'], secondary: [], equipment: 'Barra' },
    { id: 'pecho_maq', name: 'Press en máquina', group: 'Pecho', primary: ['pecho'], secondary: [], equipment: 'Máquina' },
    { id: 'remo', name: 'Remo', group: 'Espalda', primary: ['espalda'], secondary: [], equipment: 'Barra' },
  ];
  const PLAN = { days: { 4: 'Jueves' }, phases: [{ name: 'Base', from: '2026-01-01', to: '2027-12-31', sessions: { 4: { name: 'Pecho', exercises: [{ id: 'banca', sets: 3, reps: '8-10' }] } } }] };
  const r = recPlan({ plan: PLAN, exercises: EX, status: [], today: '2026-12-03', unavailable: ['banca'] });
  assert.deepEqual(r.items.map((i) => i.exercise.id), ['pecho_maq']); assert.match(r.items[0].reason, /no está en tu gym/);
  const ws = [{ performed_on: '2026-11-26', exercises: [{ exercise_id: 'banca', sets: [{ reps: 10, weight_kg: 60 }, { reps: 10, weight_kg: 60 }] }] }];
  const h = recHist({ plan: PLAN, exercises: EX, status: [], today: '2026-12-03', workouts: ws, unavailable: ['banca'] });
  assert.ok(h && !h.items.some((i) => i.exercise.id === 'banca') && h.items.some((i) => i.exercise.id === 'pecho_maq'), JSON.stringify(h?.items?.map((i) => i.exercise.id)));
  assert.deepEqual(remIds({ banca: { unavailable: true } }, '2026-12-03'), []); // "quitado" y "no disponible" son cosas distintas
});

// ---- Me gusta / No me gusta ----
import { setPref, prefOf, likedIds as likedI, dislikedIds as dislikedI } from '../js/recommend.js';
test('me gusta / no me gusta: guardar, quitar y aplicar en recomendaciones', () => {
  let fb = setPref({ banca: { unavailable: true } }, 'banca', 'dislike', 'd');
  assert.equal(prefOf(fb, 'banca'), 'dislike'); assert.ok(fb.banca.unavailable); assert.deepEqual(dislikedI(fb), ['banca']);
  fb = setPref(fb, 'banca', null, 'd'); assert.equal(prefOf(fb, 'banca'), null); assert.ok(fb.banca.unavailable);
  assert.deepEqual(setPref(setPref({}, 'x', 'like', 'd'), 'x', null, 'd'), {}); assert.deepEqual(likedI(setPref({}, 'x', 'like', 'd')), ['x']);
  const EX = [
    { id: 'banca', name: 'Press banca', group: 'Pecho', primary: ['pecho'], secondary: [], equipment: 'Barra' },
    { id: 'aperturas', name: 'Aperturas', group: 'Pecho', primary: ['pecho'], secondary: ['hombro'], equipment: 'Mancuernas' },
    { id: 'pecho_maq', name: 'Press en máquina', group: 'Pecho', primary: ['pecho'], secondary: [], equipment: 'Máquina' },
  ];
  const PLAN = { days: { 4: 'Jueves' }, phases: [{ name: 'Base', from: '2026-01-01', to: '2027-12-31', sessions: { 4: { name: 'Pecho', exercises: [{ id: 'banca', sets: 3, reps: '8-10' }] } } }] };
  const r = recPlan({ plan: PLAN, exercises: EX, status: [], today: '2026-12-03', disliked: ['banca'], liked: ['aperturas'] });
  assert.deepEqual(r.items.map((i) => i.exercise.id), ['aperturas']); assert.match(r.items[0].reason, /no te gusta/);
});

// ---- Sin emoji en la app ----
import { readdirSync, readFileSync as readF, statSync } from 'node:fs';
test('la app no usa emoji (código, estilos y páginas)', () => {
  const EMO = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}]/u, bad = [];
  const walk = (d) => readdirSync(d).forEach((f) => { const p = `${d}/${f}`; if (statSync(p).isDirectory()) walk(p); else if (/\.(js|css|html)$/.test(f)) readF(p, 'utf8').split('\n').forEach((l, i) => {
    // se permiten los símbolos de texto ✓ ★ ☆ ▲ ▼ ✕ (no son emoji) y las expresiones que QUITAN emoji
    if (EMO.test(l.replace(/[✓★☆▲▼✕©®™↔]/g, '')) && !/Extended_Pictographic/.test(l)) bad.push(`${p}:${i + 1}`);
  }); });
  ['js', 'css'].forEach(walk); ['index.html'].forEach((f) => readF(f, 'utf8').split('\n').forEach((l, i) => { if (EMO.test(l.replace(/[✓★☆▲▼✕©®™↔]/g, ''))) bad.push(`${f}:${i + 1}`); }));
  assert.deepEqual(bad, []);
});

// ---- Mis rutinas ----
import * as rtn from '../js/routines.js';
test('mis rutinas: validar, guardar y elegir la que corresponde al grupo de hoy', () => {
  const byId = { banca: { id: 'banca', group: 'Pecho', primary: ['pecho'] }, curl: { id: 'curl', group: 'Brazo', primary: ['biceps'] },
    sentadilla: { id: 'sentadilla', group: 'Pierna', primary: ['cuadriceps'] }, remo: { id: 'remo', group: 'Espalda', primary: ['espalda'] } };
  const r = rtn.makeRoutine('  Pecho y <b>bíceps</b> ', [{ id: 'banca', sets: 99, reps: '8-10' }, { id: 'curl', sets: 3, reps: '<12>' }, { id: 'banca' }, { id: '../x' }, { id: 'no_existe' }], 'ia');
  assert.equal(r.name, 'Pecho y b bíceps /b'); assert.equal(r.exercises.length, 3); assert.equal(r.exercises[0].sets, 3); assert.equal(r.source, 'ia');
  assert.deepEqual(rtn.normRoutine(r, byId).exercises.map((e) => e.id), ['banca', 'curl']);
  assert.equal(rtn.makeRoutine('', [{ id: 'banca' }]), null); assert.equal(rtn.makeRoutine('X', []), null); assert.equal(rtn.normRoutine({ id: 'malo', name: 'x', exercises: [{ id: 'banca' }] }), null);
  let list = []; for (let i = 0; i < 35; i++) list = rtn.upsertRoutine(list, rtn.makeRoutine(`R${i}`, [{ id: 'banca' }], 'manual', `r_test${i}`));
  assert.equal(list.length, 30); assert.equal(list[0].name, 'R34'); assert.equal(rtn.removeRoutine(list, 'r_test34')[0].name, 'R33');
  const pechoBi = rtn.makeRoutine('Pecho y bíceps', [{ id: 'banca' }, { id: 'curl' }], 'manual', 'r_pb01');
  const pierna = rtn.makeRoutine('Mi pierna', [{ id: 'sentadilla' }], 'manual', 'r_pi01');
  const saved = [pierna, pechoBi];
  assert.equal(rtn.matchRoutine(saved, { name: 'Pecho y bíceps', exercises: [{ id: 'banca' }, { id: 'curl' }] }, byId).id, 'r_pb01');
  assert.equal(rtn.matchRoutine(saved, { name: 'Pierna', exercises: [{ id: 'sentadilla' }] }, byId).id, 'r_pi01');
  assert.equal(rtn.matchRoutine(saved, { name: 'Espalda', exercises: [{ id: 'remo' }] }, byId), null);
  assert.equal(rtn.matchRoutine(saved, { name: 'PECHO Y BICEPS', exercises: [{ id: 'remo' }] }, byId).id, 'r_pb01'); // mismo nombre
  assert.deepEqual(rtn.routinesOf({ routines: [pechoBi, { id: 'r_bad', name: '' }, null] }, byId).map((x) => x.id), ['r_pb01']);
});

// ---- Comidas para la IA ----
import { recentDays } from '../js/coachdata.js';
test('recentDays: lo que comió cada día, más reciente primero y acotado', () => {
  const L = (d, slot, label, kcal, p) => ({ logged_on: d, meal_slot: slot, label, kcal, p, c: 10, f: 5 });
  const logs = [L('2026-12-06', 1, 'Huevo revuelto', 150, 12), L('2026-12-06', 3, 'Refresco de cola', 140, 0), L('2026-12-07', 2, 'x'.repeat(90), 300, 20), L('2026-11-01', 1, 'Viejo', 100, 5)];
  const r = recentDays(logs, { meals_per_day: 3 }, '2026-12-07');
  assert.deepEqual(r.map((d) => d.fecha), ['2026-12-07', '2026-12-06']);
  assert.equal(r[1].kcal, 290); assert.equal(r[1].alimentos.length, 2);
  assert.match(r[1].alimentos[1], /Refresco de cola · 140 kcal · P 0/);
  assert.ok(r[0].alimentos[0].length < 120);
});

// ---- Calificación con ejercicios nuevos y conteo de músculos ----
test('calificación: con ejercicios nuevos no dice "casi todos"', () => {
  const g = grading.gradeWorkout([{ status: 'up' }, { status: 'new' }, { status: 'new' }, { status: 'new' }, { status: 'new' }]);
  assert.equal(g.letter, 'A'); assert.match(g.text, /el ejercicio que ya habías hecho/); assert.match(g.text, /1 mejoró, 4 son tu primera marca/); assert.doesNotMatch(g.text, /casi todos|0 igual|0 bajaron/);
  const h = grading.gradeWorkout([{ status: 'up' }, { status: 'up' }, { status: 'same' }]);
  assert.match(h.text, /casi todos/); assert.match(h.text, /2 mejoraron, 1 igual\)/);
});
test('catálogo: sentadillas/prensa/zancadas/peso muerto cuentan aductores; remos, hombro posterior', async () => {
  const { readFileSync } = await import('node:fs');
  const ex = JSON.parse(readFileSync(new URL('../data/exercises.json', import.meta.url), 'utf8')), by = Object.fromEntries(ex.map((e) => [e.id, e]));
  for (const id of ['sentadilla_smith', 'prensa', 'sentadilla', 'goblet', 'zancadas', 'bulgara', 'peso_muerto']) assert.ok([...by[id].primary, ...by[id].secondary].includes('aductores'), id);
  for (const id of ['remo_barra', 'remo_polea', 'remo_maq']) assert.ok(by[id].secondary.includes('hombro_posterior'), id);
  for (const id of ['extension', 'curl_femoral_acostado', 'hip_thrust']) assert.ok(!by[id].secondary.includes('aductores'), id);
  for (const e of ex) assert.ok(!e.primary.some((m) => e.secondary.includes(m)), `${e.id}: músculo principal repetido como secundario`);
});

// ---- Gym / Casa ----
test('catálogo: en casa solo mancuernas, banco inclinable, dominadas, fondos, ligas y peso corporal; gym = todo', async () => {
  const { readFileSync } = await import('node:fs');
  const ex = JSON.parse(readFileSync(new URL('../data/exercises.json', import.meta.url), 'utf8')), by = Object.fromEntries(ex.map((e) => [e.id, e]));
  assert.ok(ex.every((e) => e.where.includes('gym')), 'todo se puede en el gym');
  for (const e of ex.filter((x) => x.where.includes('casa'))) assert.ok(['Mancuernas', 'Peso corporal', 'Ligas', 'Otro'].includes(e.equipment), `${e.id}: ${e.equipment} no es de casa`);
  for (const id of ['dom', 'fondos_p', 'flexiones', 'goblet', 'bulgara', 'elevacion_lateral_banda', 'femoral_desl', 'plancha']) assert.ok(by[id].where.includes('casa'), `${id} debería ser de casa`);
  for (const id of ['sentadilla', 'banca', 'prensa', 'remo_suspendido', 'swing_kettlebell_una_mano', 'curl_predicador_mancuernas', 'rueda_abdominal']) assert.ok(!by[id].where.includes('casa'), `${id} no es de casa`);
  for (const id of ['press_declinado_mancuernas', 'aperturas_declinadas_mancuernas', 'triceps_declinado_mancuerna', 'crunch_declinado']) assert.ok(by[id].where.includes('casa'), `${id}: el banco también se declina`);
  const muscles = new Set(ex.filter((e) => e.where.includes('casa')).flatMap((e) => e.primary));
  for (const m of ['pecho', 'dorsales', 'cuadriceps', 'femoral', 'gluteo', 'hombro_lateral', 'biceps', 'triceps', 'pantorrilla', 'abdomen']) assert.ok(muscles.has(m), `sin ejercicios de casa para ${m}`);
});

// ---- Home gym ----
import * as hg from '../js/homegym.js';
test('home gym: qué necesita cada ejercicio, lo típico = etiqueta casa, y qué comprar', async () => {
  const { readFileSync } = await import('node:fs');
  const ex = JSON.parse(readFileSync(new URL('../data/exercises.json', import.meta.url), 'utf8')), by = Object.fromEntries(ex.map((e) => [e.id, e]));
  const req = (id) => hg.requirementsOf(by[id]);
  assert.deepEqual(req('m_banca'), ['mancuernas', 'banco']); assert.deepEqual(req('curl'), ['mancuernas']); assert.deepEqual(req('dom'), ['barra_dominadas']);
  assert.deepEqual(req('fondos_p'), ['barras_fondos']); assert.deepEqual(req('press_declinado_mancuernas'), ['mancuernas', 'banco_declinable']);
  assert.deepEqual(req('sentadilla'), ['barra_olimpica', 'rack']); assert.deepEqual(req('banca'), ['barra_olimpica', 'rack', 'banco']);
  assert.deepEqual(req('flexiones'), []); assert.equal(req('prensa'), null); assert.equal(req('sentadilla_smith'), null);
  assert.deepEqual(req('sentadilla_banda'), ['ligas']); assert.deepEqual(req('swing_kettlebell_una_mano'), ['kettlebell']);
  // lo típico (sin configurar) coincide exactamente con la etiqueta "casa" del catálogo
  const typical = new Set(hg.DEFAULT_HOME);
  assert.deepEqual(ex.filter((e) => hg.canDoAtHome(e, typical)).map((e) => e.id), ex.filter((e) => e.where.includes('casa')).map((e) => e.id));
  // el banco declinable también sirve como banco plano
  assert.ok(hg.canDoAtHome(by.m_banca, new Set(['mancuernas', 'banco_declinable'])));
  assert.ok(!hg.canDoAtHome(by.m_banca, new Set(['mancuernas'])));
  // qué comprar: sin nada → mancuernas primero; con mancuernas → banco; con mancuernas y banco → barra de dominadas
  assert.equal(hg.shoppingAdvice(ex, [])[0].id, 'mancuernas');
  assert.equal(hg.shoppingAdvice(ex, ['mancuernas'])[0].id, 'banco');
  assert.equal(hg.shoppingAdvice(ex, ['mancuernas', 'banco'])[0].id, 'barra_dominadas');
  assert.ok(hg.shoppingAdvice(ex, []).every((t) => t.unlocked >= 2));
  assert.deepEqual(hg.cleanEquipment(['mancuernas', 'x', 'mancuernas']), ['mancuernas']); assert.equal(hg.cleanEquipment('no'), null);
});

test('peso corporal: carga = tu peso + lastre (o − asistencia); volumen, 1RM, calificación y sugerencias', async () => {
  const bwm = await import('../js/bodyweight.js');
  const { overloadSuggestion } = await import('../js/overload.js');
  const { routineContext } = await import('../js/coachdata.js');
  const fs = await import('node:fs');
  const cat = JSON.parse(fs.readFileSync(new URL('../data/exercises.json', import.meta.url), 'utf8'));
  const byId = Object.fromEntries(cat.map((e) => [e.id, e]));
  // Catálogo: dominadas, fondos, flexiones y "con peso" usan peso corporal; plancha (isométrico) no; asistidas restan.
  for (const id of ['dom', 'fondos_p', 'flexiones', 'dominadas_con_peso', 'fondos_banco_con_peso', 'remo_invertido', 'sentadilla_libre']) assert.equal(bwm.isBodyweight(byId[id]), true, id);
  for (const id of ['plancha', 'plancha_lateral', 'banca', 'curl_barra']) if (byId[id]) assert.equal(bwm.usesBodyweight(byId[id]), false, id);
  assert.equal(bwm.isAssisted(byId.dominadas), true);
  assert.equal(bwm.isAssisted(byId.fondos), true);
  // Peso del día: último registro <= fecha; si no hay previo, el primero posterior; si no hay ninguno, el del perfil.
  const weights = [{ measured_on: '2026-01-05', weight_kg: 80 }, { measured_on: '2026-02-01', weight_kg: 78 }];
  assert.equal(bwm.bodyweightOn('2026-01-20', weights), 80);
  assert.equal(bwm.bodyweightOn('2026-02-10', weights), 78);
  assert.equal(bwm.bodyweightOn('2025-12-01', weights), 80);
  assert.equal(bwm.bodyweightOn('2026-01-20', [], 75), 75);
  assert.equal(bwm.bodyweightOn('2026-01-20', []), 0);
  // Sesión: dominadas sin lastre y con 10 kg; banca no cambia; asistida = 80 − 20.
  const w = { id: 'w1', performed_on: '2026-01-20', exercises: [
    { exercise_id: 'dom', sets: [S(0, 8), { ...S(10, 5), drops: [{ weight_kg: 0, reps: 3, unit: 'kg' }] }] },
    { exercise_id: 'banca', sets: [S(60, 8)] },
    { exercise_id: 'dominadas', sets: [S(20, 10)] }] };
  const eff = bwm.effectiveWorkout(w, byId, weights);
  assert.deepEqual(eff.exercises[0].sets.map((s) => s.weight_kg), [80, 90]);
  assert.deepEqual(eff.exercises[0].sets.map((s) => s.added_kg), [0, 10]);
  assert.equal(eff.exercises[0].sets[1].drops[0].weight_kg, 80);
  assert.equal(eff.exercises[1], w.exercises[1]);
  assert.equal(eff.exercises[2].sets[0].weight_kg, 60);
  assert.equal(calc.exerciseVolume(eff.exercises[0]), 80 * 8 + 90 * 5 + 80 * 3);
  assert.equal(calc.round(calc.bestE1RM(eff.exercises[0].sets), 1), 105); // 90 x 5
  assert.equal(w.exercises[0].sets[0].weight_kg, 0, 'no modifica lo guardado');
  assert.equal(bwm.effectiveWorkout(w, byId, []), w, 'sin peso registrado se queda igual');
  // Antes: dominadas sin lastre siempre "Igual" (volumen 0). Ahora más reps = mejoraste.
  const prev = { exercise_id: 'dom', sets: [S(0, 6), S(0, 6)] }, cur = { exercise_id: 'dom', sets: [S(0, 8), S(0, 7)] };
  assert.equal(grading.compareExercise(prev, cur).status, 'same');
  const wA = bwm.effectiveWorkout({ performed_on: '2026-01-10', exercises: [prev] }, byId, weights), wB = bwm.effectiveWorkout({ performed_on: '2026-01-20', exercises: [cur] }, byId, weights);
  assert.equal(grading.compareExercise(wA.exercises[0], wB.exercises[0]).status, 'up');
  // Textos
  assert.equal(bwm.loadLabel(byId.dom, 0, 'kg'), 'PC');
  assert.equal(bwm.loadLabel(byId.dom, 10, 'kg'), 'PC + 10 kg');
  assert.equal(bwm.loadLabel(byId.dominadas, 20, 'kg'), 'PC − 20 kg');
  assert.equal(bwm.setLabel(byId.dom, eff.exercises[0].sets[1], 'kg'), 'PC + 10 kg × 5');
  assert.match(overloadSuggestion([S(0, 12), S(0, 12)], '8-12', 'kg', 'bw'), /Agrega 2\.5 kg de lastre/);
  assert.match(overloadSuggestion([S(0, 10), S(0, 8)], '8-12', 'kg', 'bw'), /serie 2 \(sin lastre\)/);
  assert.match(overloadSuggestion([S(10, 10), S(10, 8)], '8-12', 'kg', 'bw'), /mismo lastre/);
  assert.match(overloadSuggestion([S(20, 12)], '8-12', 'kg', 'assisted'), /Baja 2\.5 kg de asistencia/);
  assert.match(overloadSuggestion([S(60, 12)], '8-12', 'kg'), /Sube 2\.5 kg/);
  // IA: el historial manda la carga real con el desglose
  const c = routineContext({ profile: {}, weights, workouts: [w], byId, rt: null, status: [], today: '2026-01-21' });
  assert.deepEqual(c.historial[0].ejercicios[0].series, ['80(PC+0)x8', '90(PC+10)x5+drop']);
  assert.ok(c.nota_cargas.length <= 160);
});

test('mancuernas: se captura el peso de una; el volumen cuenta las dos solo desde el cambio', async () => {
  const bwm = await import('../js/bodyweight.js');
  const fs = await import('node:fs');
  const cat = JSON.parse(fs.readFileSync(new URL('../data/exercises.json', import.meta.url), 'utf8'));
  const byId = Object.fromEntries(cat.map((e) => [e.id, e]));
  for (const e of cat) if (e.equipment === 'Mancuernas') assert.ok([1, 2].includes(e.db), e.id); else assert.equal(e.db, undefined, e.id);
  for (const id of ['curl', 'm_banca', 'inclinado', 'hombro', 'laterales', 'bulgara', 'rumano_m']) assert.equal(bwm.dumbbellCount(byId[id]), 2, id);
  for (const id of ['goblet', 'remo_1', 'curl_concentrado', 'pullover_mancuerna', 'tri_m']) assert.equal(bwm.dumbbellCount(byId[id]), 1, id);
  const mk = (created_at) => ({ id: 'x', performed_on: '2026-12-20', created_at, exercises: [
    { exercise_id: 'curl', sets: [{ ...S(15, 10), drops: [{ weight_kg: 10, reps: 6, unit: 'kg' }] }] }, { exercise_id: 'goblet', sets: [S(20, 10)] }, { exercise_id: 'banca', sets: [S(60, 5)] }] });
  const nuevo = bwm.effectiveWorkout(mk('2026-12-22T20:00:00.000+00:00'), byId, []);
  assert.equal(calc.exerciseVolume(nuevo.exercises[0]), (15 * 10 + 10 * 6) * 2, 'dos mancuernas: volumen x2 (con drops)');
  assert.equal(calc.bestE1RM(nuevo.exercises[0].sets), calc.epley(15, 10), '1RM por mancuerna');
  assert.equal(calc.exerciseVolume(nuevo.exercises[1]), 200, 'una mancuerna: igual');
  assert.equal(calc.exerciseVolume(nuevo.exercises[2]), 300, 'barra: igual');
  assert.equal(bwm.setLabel(byId.curl, nuevo.exercises[0].sets[0], 'kg'), '15 kg c/u × 10');
  const viejo = mk('2026-12-01T10:00:00Z');
  assert.equal(bwm.effectiveWorkout(viejo, byId, []), viejo, 'lo de antes no se toca');
  assert.equal(calc.workoutVolume(bwm.effectiveWorkout(mk(null), byId, [])), (15 * 10 + 10 * 6) * 2 + 200 + 300, 'sin fecha = sesión nueva');
});

test('técnica: tramo, cuadros parejos y el cuadro más cercano a cada corrección', async () => {
  const VF = await import('../js/videoframes.js');
  assert.deepEqual(VF.defaultTrim(8.4), { start: 0, end: 8.4 });
  assert.deepEqual(VF.defaultTrim(40), { start: 0, end: 12 });
  assert.deepEqual(VF.clampTrim(5, 2, 10), { start: 2, end: 5 });
  assert.deepEqual(VF.clampTrim(0, 50, 60), { start: 0, end: 20 });
  assert.deepEqual(VF.clampTrim(9.8, 9.9, 10), { start: 9, end: 10 });
  const p = VF.framePlan(0, 3); // 3 s -> 9 cuadros a ~3 por segundo
  assert.equal(p.length, 9); assert.ok(p[0] > 0 && p[8] < 3); assert.ok(p.every((t, i) => !i || t > p[i - 1]));
  assert.equal(VF.framePlan(0, 1).length, 6); assert.equal(VF.framePlan(0, 30).length, 12); assert.equal(VF.framePlan(3, 3).length, 0);
  assert.ok(VF.MAX_VIDEOS * VF.MAX_FRAMES_PER_VIDEO <= 40, 'cabe en el máximo del servidor');
  const fr = [{ t: 0.5 }, { t: 1.5 }, { t: 2.5 }];
  assert.equal(VF.nearestFrame(fr, 1.9).t, 1.5); assert.equal(VF.nearestFrame(fr, 9).t, 2.5); assert.equal(VF.nearestFrame([], 1), null);
});

test('técnica: serie para la IA (lastre, mancuerna, carga), ángulos y historial local', async () => {
  const TE = await import('../js/techeval.js');
  const fs = await import('node:fs');
  const cat = JSON.parse(fs.readFileSync(new URL('../data/exercises.json', import.meta.url), 'utf8'));
  const byId = Object.fromEntries(cat.map((e) => [e.id, e]));
  const ex = (sets, unit = 'kg') => ({ unit, sets });
  assert.deepEqual(TE.setForContext(ex([{ w: '60', r: '8', done: true }, { w: '65', r: '6', done: true }, { w: '', r: '', done: false }]), byId.banca), { carga_kg: 65, reps: 6 });
  assert.deepEqual(TE.setForContext(ex([{ w: '', r: '10', done: true }]), byId.dom, 78), { lastre_kg: 0, peso_corporal_kg: 78, reps: 10 });
  assert.deepEqual(TE.setForContext(ex([{ w: '30', r: '10' }], 'lb'), byId.curl), { kg_por_mancuerna: 13.61, reps: 10 });
  assert.equal(TE.setForContext(ex([{ w: '', r: '' }]), byId.curl), null);
  const c = TE.buildTechContext({ ex: ex([{ w: '100', r: '5', done: true }]), def: byId.sentadilla, note: '  me  duele\nla rodilla ', prev: { date: '2026-12-01', score: 6, fixes: [{ title: 'Rodillas adentro' }] } });
  assert.equal(c.nota_del_usuario, 'me duele la rodilla'); assert.deepEqual(c.evaluacion_anterior.correcciones, ['Rodillas adentro']);
  assert.deepEqual(TE.recommendedAngles(byId.sentadilla).angles, ['lado', 'frente']);
  assert.deepEqual(TE.recommendedAngles(byId.banca).angles, ['lado', 'diagonal']);
  assert.equal(TE.angleName('atras'), 'De atrás'); assert.equal(TE.angleName('xx'), 'Otro');
  // historial: solo resultados válidos, máx. 8 por ejercicio, el más nuevo primero
  const store = {}; globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  assert.equal(TE.saveTechResult('u1', 'sentadilla', { matches_exercise: false, score: null }), null);
  for (let i = 1; i <= 10; i++) TE.saveTechResult('u1', 'sentadilla', { matches_exercise: true, score: i, verdict: 'buena', fixes: [] }, { date: '2026-12-22', angles: ['lado'] });
  const h = TE.techHistory('u1', 'sentadilla');
  assert.equal(h.length, 8); assert.equal(h[0].result.score, 10); assert.deepEqual(TE.techHistory('u2', 'sentadilla'), []);
  assert.ok(!JSON.stringify(store).includes('base64'), 'nunca guarda cuadros');
  delete globalThis.localStorage;
});

test('técnica: errores de Supabase (tiempo agotado) se muestran en español', async () => {
  const { gatewayMessage } = await import('../js/techeval.js');
  assert.match(gatewayMessage(504, { message: 'Request idle timeout limit (150s) reached' }), /tardó demasiado/);
  assert.match(gatewayMessage(546, null), /tardó demasiado/);
  assert.match(gatewayMessage(500, { msg: 'Request idle timeout limit (150s) reached' }), /tardó demasiado/);
  assert.equal(gatewayMessage(429, { error: 'quota', message: 'Llegaste al límite diario' }), 'Llegaste al límite diario');
  assert.match(gatewayMessage(500, null), /no respondió/);
});

test('sobrecarga segura: salto según equipo, grupo y sexo; nunca más de 10 %; no subir tras el fallo', async () => {
  const O = await import('../js/overload.js');
  const fs = await import('node:fs');
  const byId = Object.fromEntries(JSON.parse(fs.readFileSync(new URL('../data/exercises.json', import.meta.url), 'utf8')).map((e) => [e.id, e]));
  const st = (def, sex, kg, unit = 'kg') => O.progressionStep(byId[def], { sex, currentKg: kg, unit });
  // mujeres: tren superior en máquina/polea 1.25 kg; hombres 2.5; brazos 1.25 para todos; pierna igual
  const mq = Object.values(byId).find((e) => e.equipment === 'Máquina' && e.group === 'Pecho').id;
  const pierna = Object.values(byId).find((e) => e.equipment === 'Máquina' && e.group === 'Cuádriceps').id;
  const polBi = Object.values(byId).find((e) => e.equipment === 'Polea' && e.group === 'Bíceps').id;
  assert.equal(st(mq, 'F', 30), 1.25); assert.equal(st(mq, 'M', 30), 2.5); assert.equal(st(polBi, 'M', 20), 1.25);
  assert.equal(st(pierna, 'F', 60), 2.5); assert.equal(st(pierna, 'M', 150), 5);
  assert.equal(st(mq, 'F', 30, 'lb'), 2.5);
  // barra: 2.5 (discos de 1.25 por lado); pesado de pierna 5; mancuernas 1 / 2 / 2.5 según el peso
  assert.equal(st('banca', 'F', 30), 2.5); assert.equal(st('sentadilla', 'M', 120), 5); assert.equal(st('sentadilla', 'F', 60), 2.5);
  assert.equal(st('curl', 'F', 6), 1); assert.equal(st('curl', 'M', 14), 2); assert.equal(st('m_banca', 'M', 30), 2.5);
  const sets = (kg, reps, rir = null) => reps.map((r) => ({ weight_kg: kg, reps: r, rir }));
  const sug = (def, kg, reps, sex, rir) => O.overloadSuggestion(sets(kg, reps, rir), '8-12', 'kg', null, { def: byId[def], sex });
  assert.match(sug(mq, 30, [12, 12, 12], 'F'), /^Sube 1\.25 kg/);
  assert.match(sug(mq, 30, [12, 12, 12], 'M'), /^Sube 2\.5 kg/);
  // press militar de 20 kg: 2.5 kg = 12.5 % -> primero más reps; con 14 ya puede subir
  assert.match(sug('press_militar', 20, [12, 12, 12], 'F'), /Primero más reps.*Llega a 14 antes de subir 2\.5 kg \(sería un salto de 13 %\)/);
  assert.match(sug('press_militar', 20, [14, 14, 14], 'F'), /^Sube 2\.5 kg: completaste 14 reps/);
  assert.match(sug('curl', 6, [12, 12], 'F'), /Primero más reps/); // 1 kg sobre 6 kg = 17 %
  // al fallo (RIR 0): mantener
  assert.match(sug(mq, 30, [12, 12, 12], 'M', 0), /^Mantén el peso: llegaste al fallo/);
  assert.match(sug(mq, 30, [10, 9, 8], 'M'), /\+1 rep en la serie 3/);
  // lastre: mujeres tren superior 1.25
  assert.match(O.overloadSuggestion(sets(0, [12, 12]), '8-12', 'kg', 'bw', { def: byId.dom, sex: 'F' }), /Agrega 1\.25 kg de lastre/);
  assert.match(O.overloadSuggestion(sets(0, [12, 12]), '8-12', 'kg', 'bw', { def: byId.dom, sex: 'M' }), /Agrega 2\.5 kg de lastre/);
});

test('si bajaste: se dice sin regañar y se busca algo real que reconocer; constancia', async () => {
  const G = await import('../js/grading.js');
  const ex = (sets) => ({ exercise_id: 'x', sets: sets.map(([w, r]) => ({ weight_kg: w, reps: r })) });
  // más peso pero menos reps (bajó el 1RM y el volumen): se reconoce el peso
  let c = G.compareExercise(ex([[60, 10], [60, 10]]), ex([[62.5, 6], [62.5, 6]]));
  assert.equal(c.status, 'down'); assert.equal(c.label, 'Bajó un poco'); assert.match(c.bright, /Cargaste más peso/);
  // menos 1RM pero más reps totales
  c = G.compareExercise(ex([[60, 8], [60, 8]]), ex([[50, 9], [50, 9]]));
  assert.equal(c.status, 'down'); assert.match(c.bright, /más repeticiones en total \(18 contra 16\)/);
  // más series
  c = G.compareExercise(ex([[60, 10], [60, 10]]), ex([[50, 6], [50, 6], [50, 6]]));
  assert.match(c.bright, /más series \(3 contra 2\)/);
  // sin nada mejor: constancia
  c = G.compareExercise(ex([[60, 10], [60, 10], [60, 10]]), ex([[40, 6]]));
  assert.match(c.bright, /viniste y lo hiciste/);
  assert.equal(G.compareExercise(ex([[60, 10]]), ex([[62.5, 10]])).bright, undefined, 'si mejoró no hay consuelo');
  const g = G.gradeWorkout([{ status: 'down' }, { status: 'down' }]);
  assert.equal(g.letter, 'D'); assert.doesNotMatch(g.text, /floja/); assert.match(g.text, /bajaron un poco/);
  // constancia
  const W = (d, id) => ({ id, performed_on: d, exercises: [] });
  const hist = ['2026-12-01', '2026-12-03', '2026-12-08', '2026-12-15', '2026-12-17'].map((d, i) => W(d, `w${i}`));
  assert.match(G.consistencyNote(hist, W('2026-12-22', 'hoy')), /4 semanas seguidas/);
  assert.match(G.consistencyNote([W('2026-10-01', 'a')], W('2026-12-22', 'hoy')), /eso ya es un logro/);
  assert.match(G.consistencyNote([W('2026-12-20', 'a')], W('2026-12-22', 'hoy')), /número 2 en los últimos 30 días/);
});

test('logros: 14 niveles, Legendario a 2 años y Celestial a 3; multas que crecen; nunca baja de nivel', async () => {
  const A = await import('../js/achievements.js');
  assert.equal(A.LEVELS.length, 14); assert.equal(A.LEVELS[0], 'Madera'); assert.equal(A.LEVELS[11], 'Maestro'); assert.equal(A.LEVELS[12], 'Legendario'); assert.equal(A.LEVELS[13], 'Celestial');
  assert.equal(A.CUM_XP[1], 1000); assert.equal(A.CUM_XP[11], 11000); assert.equal(A.CUM_XP[12], 104 * 250); assert.equal(A.CUM_XP[13], 156 * 250);
  assert.equal(A.CUM_DAYS[1], 30); assert.equal(A.CUM_DAYS[11], 330); assert.equal(A.CUM_DAYS[12], 730); assert.equal(A.CUM_DAYS[13], 1095);
  let s = { level: 0, credit: 0 };
  for (let i = 0; i < 4; i++) s = A.applyCredit(s, 250, A.CUM_XP);
  assert.deepEqual(s, { level: 1, credit: 1000 }, '4 semanas buenas = 1 nivel (~1 mes)');
  s = A.applyCredit({ level: 3, credit: 3050 }, -175, A.CUM_XP);
  assert.deepEqual(s, { level: 3, credit: 3000 }, 'una falla no baja de nivel');
  assert.ok(A.nutritionLoss(13) > A.nutritionLoss(0));
  assert.equal(A.failPenalty(1), 100); assert.equal(A.failPenalty(4), 1000); assert.equal(A.nutritionLoss(0), 1);
  assert.equal(A.levelFor(A.CUM_XP, 25999), 11); assert.equal(A.levelFor(A.CUM_XP, 26000), 12); assert.equal(A.levelFor(A.CUM_DAYS, 1095), 13);
  assert.equal(Math.round(A.progressOf(A.CUM_XP, 11, 18500) * 100), 50);
  assert.equal(A.progressOf(A.CUM_DAYS, 13, 5000), 1, 'Celestial se queda en 100 %');
  assert.deepEqual(A.levelUps({ training: { level: 3 }, nutrition: { level: 1 } }, { training: 2, nutrition: 1 }).map((x) => x.name), ['Hierro']);
});

test('logros: entrenamiento premia constancia (entrenos del plan) y esfuerzo (músculos y series); faltar resta y escala', async () => {
  const A = await import('../js/achievements.js');
  const addD = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
  const T = { pecho: 8, dorsales: 8, espalda_media: 7, hombro_frontal: 6, hombro_lateral: 4, hombro_posterior: 3, biceps: 6, triceps: 6, abdomen: 6, cuadriceps: 8, femoral: 6, gluteo: 6,
    trapecio: 4, antebrazo: 3, pantorrilla: 3, lumbar: 1, oblicuos: 2, aductores: 2 };
  const muscles = Object.entries(T).map(([id, t]) => ({ id, name: id, target_sets: t }));
  const exById = Object.fromEntries(muscles.map((m) => [`e_${m.id}`, { id: `e_${m.id}`, primary: [m.id], secondary: [] }]));
  // una sesión con una fracción de las series de cada músculo
  const S = (d, part, only = null) => ({ id: d, performed_on: d, exercises: muscles.filter((m) => !only || only.includes(m.id)).map((m) => ({ exercise_id: `e_${m.id}`, sets: Array.from({ length: Math.round(m.target_sets * part) }, () => ({ weight_kg: 10, reps: 8 })) })).filter((e) => e.sets.length) });
  const wk = '2026-12-14'; // lunes
  // plan 3 días, los 3 hechos y todo el volumen: 150 + 50 + 100 = 300
  let r = A.trainingWeek([S('2026-12-14', 1 / 3), S('2026-12-16', 1 / 3), S('2026-12-18', 1 / 3)], exById, muscles, wk, 3);
  assert.equal(r.done, 3); assert.equal(r.sessionsXP, 150); assert.equal(r.completeXP, 50); assert.ok(r.effortXP >= 90, String(r.effortXP));
  // más esfuerzo = más XP: mismos 3 días, la mitad del trabajo
  const half = A.trainingWeek([S('2026-12-14', 1 / 6), S('2026-12-16', 1 / 6), S('2026-12-18', 1 / 6)], exById, muscles, wk, 3);
  assert.ok(half.xp < r.xp && half.effortXP < r.effortXP && half.sessionsXP === 150);
  // más músculos = más XP
  const few = A.trainingWeek([S('2026-12-14', 1, ['pecho', 'triceps'])], exById, muscles, wk, 1);
  const many = A.trainingWeek([S('2026-12-14', 1, ['pecho', 'triceps', 'dorsales', 'biceps', 'cuadriceps', 'gluteo'])], exById, muscles, wk, 1);
  assert.ok(many.effortXP > few.effortXP);
  // constancia igual para 3 o 6 días; extras suman poquito
  assert.equal(A.trainingWeek(['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19'].map((d) => S(d, 0.1)), exById, muscles, wk, 6).sessionsXP, 150);
  assert.equal(A.trainingWeek(['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'].map((d) => S(d, 0.1)), exById, muscles, wk, 3).extraXP, 30);
  // dos sesiones el mismo día cuentan como 1
  assert.equal(A.trainingWeek([S('2026-12-14', 0.2), { ...S('2026-12-14', 0.2), id: 'b' }], exById, muscles, wk, 3).done, 1);
  // faltar: toda la semana 100/250/500/1000; una parte en proporción; una semana completa reinicia
  assert.equal(A.missPenalty(3, 3, 1), 100); assert.equal(A.missPenalty(1, 3, 2), 83); assert.equal(A.missPenalty(3, 3, 4), 1000);
  const ws = []; for (let i = 0; i < 12; i++) for (const d of [0, 2, 4]) ws.push(S(addD('2026-01-05', 7 * i + d), 1 / 3)); // 12 semanas completas (lun 5 ene)
  const m = A.trainingMedal({ workouts: ws, exById, muscles, daysPerWeek: 3, today: addD('2026-01-05', 7 * 16) }); // + 4 semanas sin entrenar
  const full = m.history[1].delta;
  assert.ok(full >= 290, String(full));
  assert.deepEqual(m.history.slice(-4).map((h) => h.delta), [-100, -250, -500, -1000]);
  assert.equal(m.fails, 4); assert.equal(m.nextLoss, 1000);
  assert.ok(m.level < m.history[11].level, `bajó de nivel (${m.history[11].level} -> ${m.level})`); assert.equal(m.level, A.levelFor(A.CUM_XP, m.xp));
  // 2 de 3 entrenamientos: suma lo que hizo menos la parte que faltó
  const m2 = A.trainingMedal({ workouts: [...ws.slice(0, 3), S(addD('2026-01-05', 7), 1 / 3), S(addD('2026-01-05', 9), 1 / 3)], exById, muscles, daysPerWeek: 3, today: addD('2026-01-05', 14) });
  const h = m2.history[1]; assert.equal(h.done, 2); assert.equal(h.penalty, 33); assert.equal(h.delta, h.xp - 33); assert.ok(h.delta > 0);
  // semana actual en curso: no resta
  assert.equal(m2.current.done, 0); assert.equal(m2.history.length, 2);
});

test('logros: nutrición diaria (macros al 90 %) y disciplina (racha, falla = 0, entrenamientos por semana)', async () => {
  const A = await import('../js/achievements.js');
  const targets = { kcal: 2000, p: 150, c: 200, f: 60 };
  const F = (d, slot, p, c, f) => ({ logged_on: d, meal_slot: slot, p, c, f, kcal: 0 });
  const good = (d) => [F(d, 0, 70, 90, 30), F(d, 2, 70, 90, 25)];  // p 140 (93 %), c 180 (90 %), f 55 (92 %)
  const logs = [...good('2026-12-01'), ...good('2026-12-02'), F('2026-12-03', 1, 150, 200, 20), ...good('2026-12-04')];
  const n = A.nutritionMedal({ foodLogs: logs, targets, today: '2026-12-05' });
  assert.deepEqual(n.history.map((h) => h.kind), ['ok', 'ok', 'unlogged', 'ok']); // el 3 tiene 1 sola comida
  assert.deepEqual(n.history.map((h) => h.delta), [35, 35, -25, 35]);
  assert.equal(n.xp, 80);
  // día flojo (macros < 70 %) resta 10, 25, 50, 100; sin registrar 25, 60, 125, 250; se acumulan seguidos y se baja de nivel
  assert.deepEqual([1, 2, 3, 4, 5].map((i) => A.nutriPenalty('weak', i)), [10, 25, 50, 100, 100]);
  assert.deepEqual([1, 2, 3, 4].map((i) => A.nutriPenalty('unlogged', i)), [25, 60, 125, 250]);
  const weak = (d) => [F(d, 0, 40, 50, 15), F(d, 1, 40, 50, 15)]; // ~53 %
  assert.equal(A.nutritionDay(A.dayTotals(weak('2026-12-01'))['2026-12-01'], targets).kind, 'weak');
  const many = []; for (let i = 1; i <= 31; i++) many.push(...good(`2026-10-${String(i).padStart(2, '0')}`)); // 31 días = 1085 XP (Piedra)
  const m3 = A.nutritionMedal({ foodLogs: many, targets, today: '2026-11-05' }); // + 4 días sin registrar
  assert.deepEqual(m3.history.slice(-4).map((h) => h.delta), [-25, -60, -125, -250]);
  assert.equal(m3.xp, 1085 - 460); assert.equal(A.LEVELS[m3.level], 'Madera', 'bajó de Piedra a Madera');
  assert.equal(A.nutritionMedal({ foodLogs: logs, targets: null, today: '2026-12-05' }).hasTargets, false);
  // Disciplina: 2 comidas al día; dic-2026: lun 7 ... dom 13
  const d = (day, slots) => slots.map((s) => F(day, s, 1, 1, 1));
  let food = []; for (let i = 7; i <= 16; i++) food.push(...d(`2026-12-${String(i).padStart(2, '0')}`, [0, 2]));
  const wk = ['2026-12-07', '2026-12-09', '2026-12-11'].map((x) => ({ performed_on: x }));
  let m = A.disciplineMedal({ foodLogs: food, workouts: wk, daysPerWeek: 3, today: '2026-12-16' });
  assert.equal(m.streak, 10); assert.equal(m.today.ok, true); assert.equal(m.level, 0); assert.equal(Math.round(m.progress * 30), 10);
  // falta un entrenamiento esa semana -> al cerrar el domingo se reinicia
  m = A.disciplineMedal({ foodLogs: food, workouts: wk.slice(0, 2), daysPerWeek: 3, today: '2026-12-16' });
  assert.equal(m.streak, 3); assert.equal(m.brokeWhy, 'workouts'); // lun 14, mar 15 y hoy 16
  // un día con 1 sola comida -> 0
  food = food.filter((e) => !(e.logged_on === '2026-12-12' && e.meal_slot === 2));
  m = A.disciplineMedal({ foodLogs: food, workouts: wk, daysPerWeek: 3, today: '2026-12-16' });
  assert.equal(m.streak, 4); assert.equal(m.brokeWhy, 'meals');
  // hoy aún sin comidas: la racha de ayer sigue (no se rompe hasta que acabe el día)
  m = A.disciplineMedal({ foodLogs: food.filter((e) => e.logged_on !== '2026-12-16'), workouts: wk, daysPerWeek: 3, today: '2026-12-16' });
  assert.equal(m.streak, 3); assert.equal(m.today.ok, false);
  // 30 días seguidos = Piedra
  const long = []; for (let i = 0; i < 31; i++) { const day = new Date(Date.UTC(2026, 9, 1 + i)).toISOString().slice(0, 10); long.push(...d(day, [0, 1])); }
  const wks = []; for (let i = 0; i < 31; i++) { const day = new Date(Date.UTC(2026, 9, 1 + i)).toISOString().slice(0, 10); wks.push({ performed_on: day }); }
  m = A.disciplineMedal({ foodLogs: long, workouts: wks, daysPerWeek: 3, today: '2026-10-31' });
  assert.equal(m.streak, 31); assert.equal(m.level, 1); assert.equal(A.LEVELS[m.level], 'Piedra');
});


test('ejercicios propios: validación, grupo del músculo, mancuernas/peso corporal, archivar sin perder historial', async () => {
  const C = await import('../js/customex.js');
  const muscles = JSON.parse(readFileSync(new URL('../data/muscles.json', import.meta.url), 'utf8'));
  const opts = { muscles, catalog: REAL, existing: [] };
  assert.match(C.makeCustom({ name: 'a', primary: 'pecho' }, opts).error, /nombre/);
  assert.match(C.makeCustom({ name: 'Press raro', primary: 'nada' }, opts).error, /principal/);
  assert.match(C.makeCustom({ name: REAL[0].name.toUpperCase(), primary: 'pecho' }, opts).error, /Ya existe/);
  const r = C.makeCustom({ name: '  Press <b>landmine</b> 🔥 ', primary: 'pecho', secondary: ['triceps', 'pecho', 'x', 'hombro_frontal', 'biceps', 'antebrazo', 'abdomen'], equipment: 'Mancuernas', home: true }, opts);
  assert.ok(r.ex, r.error);
  assert.match(r.ex.id, /^cx_[a-z0-9]+$/); assert.ok(r.ex.id.length <= 64);
  assert.equal(r.ex.name, 'Press blandmine/b'); // sin < > ni emoji
  assert.ok(!/[<>]/.test(r.ex.name) && !/\p{Extended_Pictographic}/u.test(r.ex.name));
  assert.equal(r.ex.group, 'Pecho'); assert.deepEqual(r.ex.primary, ['pecho']);
  assert.equal(r.ex.secondary.length, 4); assert.ok(!r.ex.secondary.includes('pecho') && !r.ex.secondary.includes('x'));
  assert.equal(r.ex.db, 2); assert.deepEqual(r.ex.where, ['gym', 'casa']);
  assert.equal(C.makeCustom({ name: 'Curl raro', primary: 'biceps', equipment: 'Mancuernas', oneDumbbell: true }, opts).ex.db, 1);
  const bw = C.makeCustom({ name: 'Flexión rara', primary: 'pecho', equipment: 'Peso corporal' }, opts).ex;
  assert.equal(bw.bw, true);
  assert.equal(C.groupForMuscle('femoral', REAL), 'Femoral y glúteo');
  // duplicado entre los tuyos
  assert.match(C.makeCustom({ name: 'flexion RARA', primary: 'pecho' }, { ...opts, existing: [bw] }).error, /Ya tienes/);
  // aplicar al catálogo en memoria y archivar
  const exById = Object.fromEntries(REAL.map((e) => [e.id, e]));
  const ctx = { data: { exById, exercises: REAL, muscles }, profile: { custom_exercises: [r.ex, { ...bw, archived: true }, { id: 'banca', name: 'hack' }, { id: 'cx_<x>', name: 'mal' }] }, api: { saveProfile: async () => {} } };
  C.applyCustomExercises(ctx);
  assert.ok(exById[r.ex.id] && exById[bw.id], 'archivado sigue reconocido en historial');
  assert.notEqual(exById.banca.name, 'hack'); // no pisa el catálogo
  assert.ok(!Object.keys(exById).some((k) => k.includes('<')));
  assert.deepEqual(C.activeCustom(ctx.profile, { muscles }).map((e) => e.id), [r.ex.id]);
  assert.equal(C.allExercises(ctx)[0].id, r.ex.id); assert.equal(C.allExercises(ctx).length, REAL.length + 1);
  await C.saveCustomList(ctx, []);
  assert.ok(!exById[r.ex.id] && exById.banca, 'al quitarlo de la lista sale de exById; el catálogo queda');
});
