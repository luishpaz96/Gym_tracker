// Ejercicios propios del usuario (los que no están en el catálogo). Se guardan en profiles.custom_exercises.
// Funcionan como cualquier ejercicio: mapa de músculos, logros, historial e IA. Al "eliminar" uno se archiva:
// deja de aparecer para agregarlo, pero tu historial lo sigue reconociendo.

export const MAX_CUSTOM = 50;          // activos
export const MAX_STORED = 80;          // activos + archivados
export const CUSTOM_PREFIX = 'cx_';
export const isCustomId = (id) => typeof id === 'string' && id.startsWith(CUSTOM_PREFIX);

const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/[\p{Extended_Pictographic}\u200d\ufe0f]/gu, '').replace(/\s+/g, ' ').trim().slice(0, n);
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

// Grupo (como en el catálogo: 'Pecho', 'Femoral y glúteo'...) del músculo principal: el más común en el catálogo.
export function groupForMuscle(muscleId, catalog) {
  const count = {};
  for (const e of catalog || []) if ((e.primary || [])[0] === muscleId) count[e.group] = (count[e.group] || 0) + 1;
  const best = Object.entries(count).sort((a, b) => b[1] - a[1])[0];
  return best ? best[0] : 'Otro';
}
export const equipmentList = (catalog) => [...new Set((catalog || []).map((e) => e.equipment).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));

/** Valida y arma un ejercicio propio. Devuelve { ex } o { error } (en español). */
export function makeCustom(input, { muscles, catalog, existing = [], id = null }) {
  const name = clean(input?.name, 60);
  if (name.length < 2) return { error: 'Escribe el nombre del ejercicio.' };
  const mIds = new Set((muscles || []).map((m) => m.id));
  const primary = String(input?.primary || '');
  if (!mIds.has(primary)) return { error: 'Elige el músculo principal.' };
  const secondary = [...new Set((Array.isArray(input?.secondary) ? input.secondary : []).map(String))].filter((m) => mIds.has(m) && m !== primary).slice(0, 4);
  const eqs = equipmentList(catalog);
  const equipment = eqs.includes(input?.equipment) ? input.equipment : 'Otro';
  const n = norm(name);
  const same = (catalog || []).find((e) => norm(e.name) === n);
  if (same) return { error: `Ya existe "${same.name}" en la lista: búscalo por su nombre.`, existingId: same.id };
  if ((existing || []).some((e) => !e.archived && e.id !== id && norm(e.name) === n)) return { error: 'Ya tienes un ejercicio con ese nombre.' };
  const ex = {
    id: id || `${CUSTOM_PREFIX}${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`,
    name, group: groupForMuscle(primary, catalog), primary: [primary], secondary, equipment,
    where: input?.home ? ['gym', 'casa'] : ['gym'], cues: [], custom: true,
  };
  if (equipment === 'Peso corporal') ex.bw = true;
  if (equipment === 'Mancuernas') ex.db = input?.oneDumbbell ? 1 : 2;
  return { ex };
}

// Lo guardado en el perfil, saneado (por si viene de otra versión o fue manipulado).
export function customList(profile, { muscles = null } = {}) {
  const raw = Array.isArray(profile?.custom_exercises) ? profile.custom_exercises : [];
  const mIds = muscles ? new Set(muscles.map((m) => m.id)) : null;
  return raw.filter((e) => e && isCustomId(e.id) && /^[a-zA-Z0-9_-]{4,40}$/.test(e.id) && typeof e.name === 'string').slice(0, MAX_STORED).map((e) => ({
    id: e.id, name: clean(e.name, 60), group: clean(e.group, 30) || 'Otro',
    primary: (Array.isArray(e.primary) ? e.primary : []).map(String).filter((m) => !mIds || mIds.has(m)).slice(0, 1),
    secondary: (Array.isArray(e.secondary) ? e.secondary : []).map(String).filter((m) => !mIds || mIds.has(m)).slice(0, 4),
    equipment: clean(e.equipment, 30) || 'Otro', where: Array.isArray(e.where) && e.where.includes('casa') ? ['gym', 'casa'] : ['gym'],
    cues: [], custom: true, ...(e.bw === true ? { bw: true } : {}), ...(e.db === 1 || e.db === 2 ? { db: e.db } : {}), ...(e.archived ? { archived: true } : {}),
  })).filter((e) => e.name.length >= 2 && e.primary.length);
}
export const activeCustom = (profile, opts) => customList(profile, opts).filter((e) => !e.archived);

// Mete los ejercicios propios en el catálogo en memoria (exById) para que el historial, el mapa y los logros los reconozcan.
const applied = new Set();
export function applyCustomExercises(ctx) {
  const exById = ctx?.data?.exById;
  if (!exById) return [];
  for (const id of applied) { if (exById[id]?.custom) delete exById[id]; }
  applied.clear();
  const list = customList(ctx.profile, { muscles: ctx.data.muscles });
  for (const e of list) { exById[e.id] = e; applied.add(e.id); }
  return list;
}
// Catálogo + propios activos (los tuyos primero), para buscar y agregar.
export const allExercises = (ctx) => [...activeCustom(ctx.profile, { muscles: ctx.data.muscles }), ...ctx.data.exercises];

/** Guarda la lista nueva en el perfil (con tope) y la aplica. */
export async function saveCustomList(ctx, list) {
  const kept = list.slice(0, MAX_STORED);
  ctx.profile = { ...ctx.profile, custom_exercises: kept };
  applyCustomExercises(ctx);
  await ctx.api.saveProfile(ctx.profile);
}
