// Home gym: el equipo que tienes en casa, qué necesita cada ejercicio y qué te conviene comprar primero. Funciones puras.

// Equipo que se puede marcar. prio: orden sugerido de compra (1 = primero) cuando dos opciones desbloquean lo mismo.
export const EQUIPMENT = [
  { id: 'mancuernas', name: 'Mancuernas (un par)', why: 'La base de casa: trabajan casi todos los músculos y puedes subir de peso. Si puedes, ajustables.', prio: 1 },
  { id: 'banco', name: 'Banco inclinable', why: 'Press, aperturas, remos con apoyo y extensiones: multiplica lo que haces con mancuernas.', prio: 2 },
  { id: 'barra_dominadas', name: 'Barra de dominadas', why: 'La mejor forma de entrenar la espalda (dorsales) en casa, y abdomen colgado.', prio: 3 },
  { id: 'ligas', name: 'Ligas de resistencia', why: 'Baratas y ligeras: glúteos, femorales, hombros y tríceps, y te ayudan a hacer dominadas.', prio: 4 },
  { id: 'barras_fondos', name: 'Barras de fondos (paralelas)', why: 'Fondos para pecho y tríceps con tu peso.', prio: 5 },
  { id: 'banco_declinable', name: 'Banco que también se declina', why: 'Press y aperturas declinadas, crunch declinado.', prio: 6 },
  { id: 'kettlebell', name: 'Kettlebell', why: 'Swings y ejercicios de cadera; buen complemento de las mancuernas.', prio: 7 },
  { id: 'barra_olimpica', name: 'Barra y discos', why: 'Para cargar pesado en peso muerto, remo o hip thrust.', prio: 8 },
  { id: 'rack', name: 'Rack o soporte de sentadilla', why: 'Necesario (con barra) para sentadilla, press de banca y press militar.', prio: 9 },
  { id: 'polea', name: 'Polea o estación de poleas', why: 'Jalones, remos y tríceps en polea.', prio: 10 },
  { id: 'trx', name: 'TRX / correas de suspensión', why: 'Remos y zancadas con tu peso.', prio: 11 },
  { id: 'balon', name: 'Balón (fitball o medicinal)', why: 'Curl femoral y puentes en balón, abdomen con balón.', prio: 12 },
  { id: 'rueda', name: 'Rueda abdominal', why: 'Abdomen muy intenso.', prio: 13 },
  { id: 'predicador', name: 'Banco predicador', why: 'Curl predicador.', prio: 14 },
];
const EQ_IDS = new Set(EQUIPMENT.map((q) => q.id));
export const eqName = (id) => EQUIPMENT.find((q) => q.id === id)?.name || id;
/** Lo que marca "En casa" si aún no configuras tu home gym (lo típico). */
export const DEFAULT_HOME = ['mancuernas', 'banco', 'banco_declinable', 'barra_dominadas', 'barras_fondos', 'ligas'];
export const cleanEquipment = (v) => (Array.isArray(v) ? [...new Set(v.filter((x) => EQ_IDS.has(x)))] : null);

const BENCH = new Set(['curl_incl', 'remo_1', 'remo_pecho', 'hip_m', 'hombro', 'y_inclinado', 'inclinado', 'm_aperturas', 'm_banca', 'frances_m', 'aperturas_inclinadas_mancuernas',
  'press_banca_una_mano', 'apertura_una_mano', 'press_banca_mancuernas_neutro', 'pullover_mancuerna', 'pajaros_banco_inclinado', 'pajaros_boca_abajo',
  'elevacion_lateral_banco_inclinado', 'encog_mancuernas_inclinado', 'press_cerrado_mancuernas', 'triceps_sentado_inclinado_mancuernas', 'press_triceps_sentado',
  'elevacion_piernas_banco']);
const DECLINE = new Set(['press_declinado_mancuernas', 'aperturas_declinadas_mancuernas', 'triceps_declinado_mancuerna', 'crunch_declinado']);
const RACK = /sentadilla|press de banca|press militar|banca\b/;
const GYM_ONLY = new Set(['silla_romana', 'hiperextension', 'deslizar_isquios_plataforma', 'peso_muerto_hexagonal', 'rodillo_muneca']);

/**
 * Equipo que necesita un ejercicio (todo lo de la lista). [] = solo tu peso (o algo de casa: silla, toalla, escalón).
 * null = solo en gym (máquinas, Smith, aparatos especiales).
 */
export function requirementsOf(e) {
  if (!e || GYM_ONLY.has(e.id)) return null;
  const n = String(e.name || '').toLowerCase(), id = e.id;
  switch (e.equipment) {
    case 'Máquina': case 'Smith': return null;
    case 'Polea': return ['polea'];
    case 'Ligas': return ['ligas'];
    case 'Barra': return ['barra_olimpica', ...(RACK.test(n) ? ['rack'] : []), ...(/banco|banca/.test(n) && !/sentadilla/.test(n) ? ['banco'] : [])];
    case 'Mancuernas':
      if (id === 'curl_predicador_mancuernas') return ['mancuernas', 'predicador'];
      return ['mancuernas', ...(DECLINE.has(id) ? ['banco_declinable'] : BENCH.has(id) ? ['banco'] : [])];
    case 'Peso corporal':
      if (DECLINE.has(id)) return ['banco_declinable'];
      if (BENCH.has(id)) return ['banco'];
      if (/dominada|colgad/.test(n)) return ['barra_dominadas'];
      if (/paralelas/.test(n)) return ['barras_fondos'];
      return [];
    default: // Otro
      if (/kettlebell/.test(n)) return ['kettlebell'];
      if (/trx|suspendid/.test(n)) return ['trx'];
      if (/bal[oó]n/.test(n)) return ['balon'];
      if (/disco/.test(n)) return ['barra_olimpica'];
      if (/rueda/.test(n)) return ['rueda'];
      if (/banda|liga/.test(n)) return ['ligas'];
      if (id === 'dominadas_con_peso') return ['barra_dominadas', 'mancuernas'];
      if (id === 'caminata_granjero' || id === 'fondos_banco_con_peso') return ['mancuernas'];
      if (id === 'femoral_desl') return [];
      return null;
  }
}
/** Bancos: el declinable también sirve como banco plano/inclinado. */
const have = (owned, req) => req === 'banco' ? owned.has('banco') || owned.has('banco_declinable') : owned.has(req);
export function canDoAtHome(e, owned) {
  const req = requirementsOf(e);
  return !!req && req.every((r) => have(owned, r));
}

/**
 * Qué comprar primero: sigue el orden práctico de un home gym (prio: lo más útil por su costo y espacio primero) entre
 * lo que no tienes y desbloquea al menos 2 ejercicios; de cada uno dice cuántos ejercicios desbloquea y qué músculos
 * que hoy no puedes entrenar en casa empieza a cubrir.
 */
export function shoppingAdvice(exercises, ownedList, muscleName = (m) => m, max = 4) {
  const owned = new Set(ownedList || []);
  const can = (o) => exercises.filter((e) => canDoAtHome(e, o));
  const now = can(owned), nowIds = new Set(now.map((e) => e.id));
  const covered = new Set(now.flatMap((e) => e.primary || []));
  const out = [];
  for (const q of EQUIPMENT) {
    if (owned.has(q.id)) continue;
    const plus = new Set([...owned, q.id]);
    // la barra sin rack (o el rack sin barra) desbloquea poco: se evalúan juntos
    if (q.id === 'rack' && !owned.has('barra_olimpica')) plus.add('barra_olimpica');
    const unlocked = can(plus).filter((e) => !nowIds.has(e.id));
    if (!unlocked.length) continue;
    const newMuscles = [...new Set(unlocked.flatMap((e) => e.primary || []))].filter((m) => !covered.has(m));
    out.push({ id: q.id, name: q.name, why: q.why, prio: q.prio, unlocked: unlocked.length, examples: unlocked.slice(0, 3).map((e) => e.name),
      newMuscles: newMuscles.map(muscleName), needsAlso: q.id === 'rack' && !owned.has('barra_olimpica') ? ['barra_olimpica'] : [] });
  }
  return out.filter((t) => t.unlocked >= 2).sort((a, b) => a.prio - b.prio).slice(0, max);
}
